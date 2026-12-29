// Studio 3D: karakter anak tanpa wajah, rangka 27 joint, mesh mulus + animasi.
import * as THREE from './three.min.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

/* ---------- Rangka (27 joint), pose T, satuan meter, menghadap +Z ---------- */
const JOINTS = [
  ['pelvis', null, V(0, .545)],
  ['spine1', 'pelvis', V(0, .590)],
  ['spine2', 'spine1', V(0, .645)],
  ['spine3', 'spine2', V(0, .710)],
  ['chest', 'spine3', V(0, .790)],
  ['neck', 'chest', V(0, .850)],
  ['head', 'neck', V(0, .915)],
];
for (const [s, k] of [['L', 1], ['R', -1]]) {
  JOINTS.push(
    [`shoulder${s}`, 'chest', V(.095 * k, .795)],
    [`elbow${s}`, `shoulder${s}`, V(.218 * k, .793)],
    [`wrist${s}`, `elbow${s}`, V(.345 * k, .793)],
    [`hand${s}`, `wrist${s}`, V(.392 * k, .793)],
    [`thumb${s}`, `wrist${s}`, V(.372 * k, .776, .026)],
    [`hip${s}`, 'pelvis', V(.062 * k, .525)],
    [`knee${s}`, `hip${s}`, V(.070 * k, .318)],
    [`ankle${s}`, `knee${s}`, V(.078 * k, .095, -.004)],
    [`heel${s}`, `ankle${s}`, V(.078 * k, .032, -.028)],
    [`toe${s}`, `heel${s}`, V(.081 * k, .026, .085)],
  );
}
export const JOINT_COUNT = JOINTS.length;
const INDEX = Object.fromEntries(JOINTS.map((j, i) => [j[0], i]));
const REST = Object.fromEntries(JOINTS.map(j => [j[0], j[2]]));

/* ---------- Bentuk: SDF (kerucut membulat) → surface nets ---------- */
function cone(a, b, ra, rb, zs = 1) { // zs > 1 = lebih pipih depan-belakang
  return { a, b: V(b.x, b.y, b.z), ra, rb, zs };
}
function dist(p, c) {
  const { a, b, ra, rb, zs } = c;
  const bx = b.x - a.x, by = b.y - a.y, bz = (b.z - a.z) * zs;
  const px = p.x - a.x, py = p.y - a.y, pz = (p.z - a.z) * zs;
  const len = bx * bx + by * by + bz * bz;
  const t = len ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / len)) : 0;
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
}
const smin = (a, b, k) => {
  const h = Math.max(0, Math.min(1, .5 + .5 * (b - a) / k));
  return b * (1 - h) + a * h - k * h * (1 - h);
};
function field(shapes, k, cut) {
  return p => {
    let d = 1e3;
    for (const s of shapes) d = smin(d, dist(p, s), k);
    return cut ? Math.max(d, cut(p)) : d;
  };
}

function surfaceNets(f, shapes, step) {
  const box = new THREE.Box3();
  for (const s of shapes) {
    const r = Math.max(s.ra, s.rb) + step * 3;
    for (const c of [s.a, s.b]) box.expandByPoint(V(c.x + r, c.y + r, c.z + r)).expandByPoint(V(c.x - r, c.y - r, c.z - r));
  }
  const size = box.getSize(V(0, 0));
  const nx = Math.ceil(size.x / step) + 1, ny = Math.ceil(size.y / step) + 1, nz = Math.ceil(size.z / step) + 1;
  const val = new Float32Array(nx * ny * nz), p = V(0, 0);
  const at = (x, y, z) => x + nx * (y + ny * z);
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++)
    val[at(x, y, z)] = f(p.set(box.min.x + x * step, box.min.y + y * step, box.min.z + z * step));
  const cell = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let e = 0; e < 8; e++) for (const bit of [1, 2, 4]) {
      if (e & bit) continue;
      const g = e | bit;
      const va = val[at(x + (e & 1), y + (e >> 1 & 1), z + (e >> 2 & 1))];
      const vb = val[at(x + (g & 1), y + (g >> 1 & 1), z + (g >> 2 & 1))];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += (e & 1) + ((g & 1) - (e & 1)) * t;
      sy += (e >> 1 & 1) + ((g >> 1 & 1) - (e >> 1 & 1)) * t;
      sz += (e >> 2 & 1) + ((g >> 2 & 1) - (e >> 2 & 1)) * t;
      n++;
    }
    if (!n) continue;
    cell[at(x, y, z)] = pos.length / 3;
    pos.push(box.min.x + (x + sx / n) * step, box.min.y + (y + sy / n) * step, box.min.z + (z + sz / n) * step);
  }
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d);
  };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const inside = val[at(x, y, z)] < 0;
    if (inside !== val[at(x + 1, y, z)] < 0)
      quad(cell[at(x, y - 1, z - 1)], cell[at(x, y, z - 1)], cell[at(x, y, z)], cell[at(x, y - 1, z)], !inside);
    if (inside !== val[at(x, y + 1, z)] < 0)
      quad(cell[at(x - 1, y, z - 1)], cell[at(x - 1, y, z)], cell[at(x, y, z)], cell[at(x, y, z - 1)], !inside);
    if (inside !== val[at(x, y, z + 1)] < 0)
      quad(cell[at(x - 1, y - 1, z)], cell[at(x, y - 1, z)], cell[at(x, y, z)], cell[at(x - 1, y, z)], !inside);
  }
  const normals = [], e = step * .5;
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
    const g = (dx, dy, dz) => f(p.set(x + dx, y + dy, z + dz));
    const n = V(g(e, 0, 0) - g(-e, 0, 0), g(0, e, 0) - g(0, -e, 0), g(0, 0, e) - g(0, 0, -e)).normalize();
    normals.push(n.x, n.y, n.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(idx);
  return geo;
}

/* ---------- Bobot kulit: tiap vertex ikut maksimal 4 tulang terdekat ---------- */
// bones: [nama joint pemilik, ujung segmen]
const BONES = [['pelvis', 'spine1'], ['spine1', 'spine2'], ['spine2', 'spine3'], ['spine3', 'chest'], ['chest', 'neck'], ['neck', 'head']];
for (const s of ['L', 'R']) BONES.push(
  [`shoulder${s}`, `elbow${s}`], [`elbow${s}`, `wrist${s}`], [`wrist${s}`, `hand${s}`], [`thumb${s}`, `hand${s}`],
  [`hip${s}`, `knee${s}`], [`knee${s}`, `ankle${s}`], [`ankle${s}`, `toe${s}`]);
const SEGS = BONES.map(([o, e]) => ({ o, c: cone(REST[o], REST[e], 0, 0) }));

function autoSkin(geo, allow) {
  const pos = geo.attributes.position, p = V(0, 0), si = [], sw = [];
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const list = [];
    for (const s of SEGS) {
      const side = s.o.endsWith('L') ? 1 : s.o.endsWith('R') ? -1 : 0;
      if (side * p.x < -.004 || (allow && !allow(s.o, p))) continue;
      list.push([INDEX[s.o], 1 / (dist(p, s.c) ** 6 + 1e-12)]);
    }
    list.sort((a, b) => b[1] - a[1]).length = Math.min(4, list.length);
    const sum = list.reduce((t, l) => t + l[1], 0);
    for (let k = 0; k < 4; k++) { si.push(list[k]?.[0] ?? 0); sw.push(list[k] ? list[k][1] / sum : 0); }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return geo;
}

/* ---------- Material ---------- */
const solid = (color, rough = .75) => new THREE.MeshStandardMaterial({ color, roughness: rough });

// Motif kain ditempel triplanar pada posisi pose dasar, jadi ikut bergerak bersama badan.
function fabric(tex, scale = 4.6, color = 0xffffff) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: .92, side: THREE.DoubleSide });
  if (!tex) return m;
  m.customProgramCacheKey = () => `kain${scale}`;
  m.onBeforeCompile = sh => {
    sh.uniforms.kain = { value: tex };
    sh.vertexShader = 'varying vec3 vBind; varying vec3 vBindN;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvBind = position; vBindN = normal;');
    sh.fragmentShader = 'uniform sampler2D kain; varying vec3 vBind; varying vec3 vBindN;\n' + sh.fragmentShader.replace(
      '#include <map_fragment>', `
      vec3 w = pow(abs(normalize(vBindN)), vec3(6.0)); w /= (w.x + w.y + w.z);
      const float S = ${scale.toFixed(1)};
      diffuseColor.rgb *= texture2D(kain, vBind.zy * S).rgb * w.x
        + texture2D(kain, vBind.xz * S).rgb * w.y + texture2D(kain, vBind.xy * S + 0.5).rgb * w.z;`);
  };
  return m;
}

/* ---------- Bagian tubuh ---------- */
function bodyShapes(girl) {
  const J = REST;
  const torso = [
    cone(V(0, .545), V(0, .66), .082, .066, 1.35),
    cone(V(0, .66), V(0, .775), .066, .082, 1.4),
    cone(V(-.07, .79), V(.07, .79), .036, .036, 1.1),
    cone(V(0, .80), V(0, .90, .004), .031, .029),
  ];
  const limbs = [];
  for (const s of ['L', 'R']) {
    const k = s === 'L' ? 1 : -1;
    limbs.push(
      cone(J[`shoulder${s}`], J[`elbow${s}`], .034, .025),
      cone(J[`elbow${s}`], J[`wrist${s}`], .025, .018),
      cone(J[`wrist${s}`], V(.385 * k, .793), .017, .021, 2),
      cone(V(.385 * k, .793, .006), V(.418 * k, .792, .006), .014, .009, 1.5),
      cone(V(.360 * k, .785, .012), J[`thumb${s}`], .010, .008),
      cone(J[`hip${s}`], J[`knee${s}`], .052, .033),
      cone(J[`knee${s}`], V(.072 * k, .25, -.006), .031, .032),
      cone(V(.072 * k, .25, -.006), J[`ankle${s}`], .032, .021),
    );
  }
  return [...torso, ...limbs];
}
const headShapes = () => [
  cone(V(0, .975, -.004), V(0, .955, .004), .100, .095, 1.02),
  cone(V(0, .945, .012), V(0, .925, .024), .074, .048),
  cone(V(-.096, .952, -.006), V(-.098, .968, -.008), .016, .020, 1.6),
  cone(V(.096, .952, -.006), V(.098, .968, -.008), .016, .020, 1.6),
];

function hairShapes(girl) {
  const list = [cone(V(0, .992, -.022), V(0, 1.002, .004), .108, .100)];
  if (girl) {
    for (const k of [-1, 1]) list.push(
      cone(V(.095 * k, 1.015, -.03), V(.148 * k, .965, -.035), .030, .040),
      cone(V(.148 * k, .965, -.035), V(.152 * k, .885, -.03), .040, .026),
      cone(V(.152 * k, .885, -.03), V(.135 * k, .835, -.025), .026, .006),
      cone(V(.006 * k, 1.085, .03), V(.07 * k, 1.025, .082), .030, .012),
      cone(V(.07 * k, 1.04, .035), V(.098 * k, .96, .03), .030, .010),
    );
  } else {
    const tuft = (x, y, z, x2, y2, z2) => list.push(cone(V(x, y, z), V(x2, y2, z2), .032, .002));
    tuft(0, 1.07, .02, .065, 1.135, .045); tuft(-.02, 1.07, -.02, -.035, 1.14, -.015);
    tuft(.02, 1.06, -.05, .06, 1.115, -.085); tuft(-.03, 1.05, -.06, -.085, 1.09, -.09);
    tuft(.0, 1.07, .06, -.055, 1.035, .11); tuft(.02, 1.075, .06, .03, 1.02, .112);
    tuft(.05, 1.055, .05, .09, 1.01, .085); tuft(-.06, 1.05, .04, -.105, 1.01, .06);
    tuft(0, 1.02, -.09, .01, .935, -.11); tuft(.06, 1.01, -.07, .08, .93, -.08); tuft(-.06, 1.01, -.07, -.08, .93, -.08);
  }
  return list;
}
// Bagian wajah dibiarkan polos: rambut dipotong di depan kepala.
const faceCut = p => Math.min(p.z - .045, 1.035 - p.y - p.x * p.x * 2.2);

function shoeShapes() {
  const list = [];
  for (const k of [-1, 1]) list.push(
    cone(V(.079 * k, .036, -.022), V(.082 * k, .030, .068), .034, .032),
    cone(V(.078 * k, .085, -.006), V(.079 * k, .045, .008), .027, .033),
  );
  return list;
}

/* Rok: permukaan putar berkerut, bobot sebagian ke paha agar kaki tak menembus. */
function skirt(top, bottom, rTop, rBot, ruffle) {
  const RAD = 96, RINGS = 16, pos = [], si = [], sw = [], idx = [];
  for (let j = 0; j <= RINGS; j++) {
    const t = j / RINGS, y = top + (bottom - top) * t;
    for (let i = 0; i <= RAD; i++) {
      const a = i / RAD * Math.PI * 2;
      const band = ruffle && t > .76;
      const wave = Math.sin(a * (band ? 26 : 17)) * (.002 + t * (band ? .008 : .006));
      const r = rTop + (rBot - rTop) * Math.pow(t, .8) + wave + (band ? (t - .76) * .045 : 0);
      const x = Math.sin(a) * r, z = Math.cos(a) * r * .88;
      pos.push(x, y, z);
      const leg = Math.pow(t, 1.2) * .72, left = THREE.MathUtils.smoothstep(x, -.06, .06);
      si.push(INDEX.pelvis, INDEX.hipL, INDEX.hipR, INDEX.spine1);
      const up = Math.max(0, .25 - t);
      sw.push(1 - leg - up, leg * left, leg * (1 - left), up);
    }
  }
  for (let j = 0; j < RINGS; j++) for (let i = 0; i < RAD; i++) {
    const a = j * (RAD + 1) + i, b = a + RAD + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* ---------- Karakter ---------- */
// look: {model:'boy'|'girl', top:'shirt'|'puff'|'flutter', texture, bottomColor, mannequin}
export function buildCharacter(look, tex) {
  const girl = look.model === 'girl', dummy = !!look.mannequin;
  const root = new THREE.Group();
  const bones = JOINTS.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
  JOINTS.forEach(([name, parent, p], i) => {
    bones[i].position.copy(p);
    if (parent) { bones[i].position.sub(REST[parent]); bones[INDEX[parent]].add(bones[i]); }
  });
  root.add(bones[0]); root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const add = (geo, mat) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false;
    root.add(m); return m;
  };
  const rigid = (geo, bone) => autoRigid(geo, INDEX[bone]);
  const part = (shapes, k, step, cut) => surfaceNets(field(shapes, k, cut), shapes, step);

  const skin = solid(dummy ? 0xc9ccd6 : 0xe9c3a8, .65);
  add(autoSkin(part(bodyShapes(girl), .022, .0085)), skin);
  add(rigid(part(headShapes(), .016, .0075), 'head'), skin);

  if (!dummy) add(rigid(part(hairShapes(girl), .014, .0065, faceCut), 'head'), solid(girl ? 0x4a2f25 : 0x3a2a22, .8));
  if (girl && !dummy) for (const k of [-1, 1]) {
    const t = new THREE.TorusGeometry(.027, .009, 8, 20);
    t.rotateY(Math.PI / 2); t.rotateZ(.7 * k); t.translate(.108 * k, 1.003, -.031);
    add(rigid(t, 'head'), solid(0xd9778f, .5));
  }
  add(autoSkin(part(shoeShapes(), .012, .0065)), dummy ? skin : solid(girl ? 0xf3e6dc : 0x2f3b55, .5));

  const cloth = fabric(tex, look.scale);
  const sleeveEnd = { shirt: .185, puff: .158, flutter: .112 }[look.top] ?? .175;
  const hem = girl ? .66 : .535;
  const top = [
    cone(V(0, hem + .04), V(0, .66), girl ? .074 : .092, .079, 1.35),
    cone(V(0, .66), V(0, .775), .079, .092, 1.38),
    cone(V(-.072, .788), V(.072, .788), .047, .047, 1.1),
  ];
  for (const k of [-1, 1]) {
    if (look.top === 'puff') top.push(cone(V(.092 * k, .80), V(.138 * k, .798), .048, .054), cone(V(.138 * k, .798), V(.16 * k, .793), .050, .032));
    else top.push(cone(V(.085 * k, .795), V((sleeveEnd + .02) * k, .793), .047, look.top === 'shirt' ? .037 : .040));
  }
  const cut = p => Math.max(hem - p.y, Math.abs(p.x) - sleeveEnd,
    Math.min(.036 - Math.hypot(p.x, (p.z - .008) * 1.1), p.y - .815), p.y - .852);
  add(autoSkin(part(top, .02, .0075, cut)), cloth);

  if (girl) {
    add(skirt(.675, .355, .087, look.top === 'puff' ? .19 : .172, look.top === 'puff'), cloth);
  } else {
    const shorts = [cone(V(0, .50), V(0, .575), .086, .086, 1.3)];
    for (const k of [-1, 1]) shorts.push(cone(V(.060 * k, .53), V(.072 * k, .365), .062, .046, 1.05));
    add(autoSkin(part(shorts, .014, .0075, p => Math.max(.375 - p.y, p.y - .575))), solid(look.bottomColor ?? 0x31476b, .9));
  }

  // Detail: kerah, kancing, pita
  const front = y => surfaceZ(field(top, .02), y);
  const button = (y, color, r = .0075) => {
    const g = new THREE.CylinderGeometry(r, r, .005, 16); g.rotateX(Math.PI / 2);
    g.translate(0, y, front(y) + .002);
    add(autoSkin(g, o => o.startsWith('spine') || o === 'chest' || o === 'pelvis'), solid(color, .4));
  };
  if (look.top === 'shirt') {
    [.79, .73, .67, .61].forEach(y => button(y, 0xf7f7f2));
    for (const k of [-1, 1]) {
      const g = new THREE.BufferGeometry();
      const a = [.030 * k, .850, .028], b = [.004 * k, .818, front(.818) + .006], c = [.066 * k, .812, front(.812) + .002], d = [.056 * k, .846, .040];
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
      g.computeVertexNormals();
      add(rigid(g, 'chest'), fabric(tex, look.scale, 0xf2f2f2));
    }
  } else if (look.top === 'flutter') {
    [.795, .755, .715, .675].forEach(y => button(y, 0x9a6b3f, .0085));
    for (const k of [-1, 1]) {
      const g = new THREE.RingGeometry(.043, .082, 40, 3, -.3, Math.PI + .6);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getY(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getY(i));
        p.setZ(i, Math.sin(a * 14) * (r - .043) * .22);
      }
      g.computeVertexNormals(); g.rotateY(Math.PI / 2); g.translate(.104 * k, .792, 0);
      add(autoSkin(g, o => o === 'chest' || o.startsWith('shoulder')), cloth);
    }
  } else {
    const lace = solid(0xf6ecdd, .9);
    for (const y of [.775, .725]) for (const k of [-1, 0, 1]) {
      const g = k ? new THREE.TorusGeometry(.011, .0032, 8, 18) : new THREE.SphereGeometry(.006, 10, 8);
      if (k) { g.scale(1.25, .75, 1); g.rotateZ(.3 * k); }
      g.translate(.013 * k, y, front(y) + .004);
      add(rigid(g, y > .75 ? 'chest' : 'spine3'), lace);
    }
    for (const k of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([.82, .78, .74, .69].map(y => V(.036 * k, y, surfaceZ(field(top, .02), y, .036) + .001)));
      add(autoSkin(new THREE.TubeGeometry(curve, 24, .0045, 6), o => o === 'chest' || o.startsWith('spine')), lace);
    }
  }
  return { root, bones, skeleton };
}
function surfaceZ(f, y, x = 0) {
  const p = V(x, y, .2);
  while (p.z > 0 && f(p) > 0) p.z -= .002;
  return p.z;
}
function autoRigid(geo, bone) {
  const n = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array(n).fill([bone, 0, 0, 0]).flat(), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array(n).fill([1, 0, 0, 0]).flat(), 4));
  return geo;
}

/* ---------- Animasi: rotasi joint per waktu ---------- */
export const ACTIONS = {
  idle: { label: 'Diam', period: 2.4 },
  walk: { label: 'Jalan', period: 1.2 },
  run: { label: 'Lari', period: .72 },
  jump: { label: 'Lompat', period: 1.5 },
  wave: { label: 'Dadah', period: 1.8 },
  spin: { label: 'Putar', period: 2.4 },
};
const ease = t => t * t * (3 - 2 * t);
function pose(rig, action, time) {
  const { bones, root } = rig;
  const b = n => bones[INDEX[n]].rotation;
  bones.forEach(x => x.rotation.set(0, 0, 0));
  bones[0].position.y = REST.pelvis.y; root.rotation.y = 0;
  const u = (time / ACTIONS[action].period) % 1, w = u * Math.PI * 2;
  let air = 0;
  const arm = (s, down, swing = 0, bend = .15) => {
    const k = s === 'L' ? 1 : -1;
    b(`shoulder${s}`).set(swing, 0, -down * k);
    b(`elbow${s}`).set(0, -bend * k, 0);
  };
  arm('L', 1.3); arm('R', 1.3);
  if (action === 'idle') {
    b('spine2').x = Math.sin(w) * .015; b('head').y = Math.sin(w) * .14;
    arm('L', 1.3 + Math.sin(w) * .03); arm('R', 1.3 + Math.sin(w) * .03);
  } else if (action === 'walk' || action === 'run') {
    const run = action === 'run';
    for (const [s, ph] of [['L', 0], ['R', Math.PI]]) {
      const a = w + ph;
      b(`hip${s}`).x = -Math.sin(a) * (run ? .8 : .45) - (run ? .18 : 0);
      b(`knee${s}`).x = .08 + Math.max(0, Math.cos(a)) * (run ? 1.6 : .85);
      b(`ankle${s}`).x = -Math.cos(a) * .12;
      arm(s, 1.32, Math.sin(a) * (run ? .9 : .4), run ? 1.5 : .3);
    }
    b('spine1').x = run ? .16 : .03;
    b('chest').y = Math.sin(w) * .1; b('pelvis').y = -Math.sin(w) * .07;
    if (run) air = Math.abs(Math.sin(w)) * .035;
  } else if (action === 'jump') {
    let crouch = 0, lift = 0;
    if (u < .25) crouch = ease(u / .25);
    else if (u < .72) { const t = (u - .25) / .47; air = 4 * t * (1 - t) * .24; crouch = Math.max(0, 1 - t * 6); lift = Math.sin(Math.PI * t); }
    else crouch = Math.sin(Math.PI * (u - .72) / .28) * .8;
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      b(`hip${s}`).x = -crouch * .85 - lift * .35;
      b(`knee${s}`).x = crouch * 1.5 + lift * .7;
      b(`ankle${s}`).x = -crouch * .6 + lift * .4;
      arm(s, 1.3 - lift * 2.1, crouch * .7, .25);
      b(`hip${s}`).z = lift * .1 * k;
    }
    b('spine1').x = crouch * .3; b('head').x = -crouch * .15;
  } else if (action === 'wave') {
    arm('R', -.35);
    b('elbowR').set(0, 0, -1.25 - Math.sin(w * 2) * .4);
    b('head').z = .1; b('spine3').z = Math.sin(w) * .03;
  } else if (action === 'spin') {
    root.rotation.y = w;
    arm('L', .55 + Math.sin(w * 2) * .08); arm('R', .55 + Math.sin(w * 2) * .08);
    b('hipL').z = .06; b('hipR').z = -.06;
  }
  // Tempelkan kaki terendah ke lantai, lalu tambahkan tinggi lompatan.
  root.updateMatrixWorld(true);
  const p = V(0, 0);
  let low = 9;
  for (const n of ['heelL', 'heelR', 'toeL', 'toeR']) low = Math.min(low, bones[INDEX[n]].getWorldPosition(p).y - REST[n].y);
  bones[0].position.y += air - low;
}

/* ---------- Penampil ---------- */
const textures = new Map();
const loadTexture = url => {
  if (!textures.has(url)) textures.set(url, new THREE.TextureLoader().loadAsync(url).then(t => {
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }));
  return textures.get(url);
};

export function createViewer(canvas, { interactive = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !interactive });
  renderer.setPixelRatio(interactive ? Math.min(devicePixelRatio, 1.75) : 1);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf4efe9);
  const camera = new THREE.PerspectiveCamera(28, 1, .1, 20);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9a89a, 1.9));
  const sun = new THREE.DirectionalLight(0xfff4e8, 1.7);
  sun.position.set(.8, 2.4, 1.8);
  scene.add(sun);
  // Bayangan lembut dari gradasi: jauh lebih ringan di HP daripada shadow map.
  const g2d = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }).getContext('2d');
  const grad = g2d.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(60,40,30,.38)'); grad.addColorStop(1, 'rgba(60,40,30,0)');
  g2d.fillStyle = grad; g2d.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(.46, .34),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(g2d.canvas), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  let rig, helper, action = 'idle', yaw = .35, pitch = .05, zoom = 1, showBones = false, token = 0, raf = 0, last = 0, clock = 0;

  function frame() {
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    const size = renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const d = Math.max(3.15, 2.3 / camera.aspect) * zoom;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, .67 + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
    camera.lookAt(0, .65, 0);
    if (rig) {
      pose(rig, action, clock);
      shadow.scale.setScalar(Math.max(.5, 1 - Math.max(0, rig.bones[0].position.y - REST.pelvis.y) * 2));
    }
    if (helper) helper.update();
    renderer.render(scene, camera);
  }
  function loop(now) {
    clock += Math.min(.05, (now - last) / 1000 || 0); last = now;
    frame(); raf = requestAnimationFrame(loop);
  }

  // Penampil kerangka: bola biru di tiap joint seperti gambar referensi.
  function makeHelper() {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x4f8ff0, depthTest: false, transparent: true });
    const dots = rig.bones.map(() => new THREE.Mesh(new THREE.SphereGeometry(.011, 12, 8), mat));
    const links = rig.bones.slice(1).map(() => new THREE.Mesh(new THREE.CylinderGeometry(.0015, .006, 1, 6).translate(0, .5, 0), mat));
    [...dots, ...links].forEach(m => { m.renderOrder = 9; group.add(m); });
    const a = V(0, 0), c = V(0, 0), up = V(0, 1);
    group.update = () => {
      rig.bones.forEach((bone, i) => bone.getWorldPosition(dots[i].position));
      rig.bones.slice(1).forEach((bone, i) => {
        bone.parent.getWorldPosition(a); bone.getWorldPosition(c);
        links[i].position.copy(a); c.sub(a); links[i].scale.y = c.length();
        links[i].quaternion.setFromUnitVectors(up, c.normalize());
      });
    };
    return group;
  }
  function syncHelper() {
    if (helper) scene.remove(helper);
    helper = showBones && rig ? makeHelper() : null;
    if (helper) scene.add(helper);
  }

  if (interactive) {
    const pts = new Map();
    let pinch = 0;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); pinch = 0; });
    canvas.addEventListener('pointermove', e => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      pts.set(e.pointerId, e);
      if (pts.size === 1) {
        yaw -= (e.clientX - prev.clientX) * .01;
        pitch = Math.max(-.1, Math.min(.6, pitch + (e.clientY - prev.clientY) * .005));
      } else {
        const [p, q] = [...pts.values()], d = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY);
        if (pinch) zoom = Math.max(.6, Math.min(1.5, zoom * pinch / d));
        pinch = d;
      }
    });
    const up = e => pts.delete(e.pointerId);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(.6, Math.min(1.5, zoom + e.deltaY * .001)); }, { passive: false });
  }

  return {
    async load(look) {
      const mine = ++token;
      const tex = look.texture ? await loadTexture(look.texture) : null;
      if (mine !== token) return;
      if (rig) {
        scene.remove(rig.root);
        rig.root.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
        rig.skeleton.dispose();
      }
      rig = buildCharacter(look, tex);
      scene.add(rig.root); syncHelper();
    },
    play(a) { action = a; clock = 0; },
    bones(v) { showBones = v; syncHelper(); },
    start() { if (!raf) { last = 0; raf = requestAnimationFrame(loop); } },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    // untuk perekaman video: gambar satu frame pada waktu tertentu
    renderAt(t, angle = .35) { clock = t; yaw = angle; frame(); },
  };
}
