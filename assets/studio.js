// Studio 3D: karakter low-poly tanpa wajah, rangka 27 joint, baju bermotif, animasi.
import * as THREE from './three.min.js';
import * as MODEL from './model.js';
import { buildGarment } from './garment.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const S = .00114; // piksel foto referensi → meter

/* ---------- Rangka (27 joint) ---------- */
const PARENTS = [['pelvis', null], ['spine1', 'pelvis'], ['spine2', 'spine1'], ['spine3', 'spine2'], ['chest', 'spine3'], ['neck', 'chest'], ['head', 'neck']];
for (const s of ['L', 'R']) PARENTS.push(
  [`shoulder${s}`, 'chest'], [`elbow${s}`, `shoulder${s}`], [`wrist${s}`, `elbow${s}`], [`hand${s}`, `wrist${s}`], [`thumb${s}`, `wrist${s}`],
  [`hip${s}`, 'pelvis'], [`knee${s}`, `hip${s}`], [`ankle${s}`, `knee${s}`], [`heel${s}`, `ankle${s}`], [`toe${s}`, `heel${s}`]);
export const JOINT_COUNT = PARENTS.length;
const INDEX = Object.fromEntries(PARENTS.map((j, i) => [j[0], i]));

// Posisi joint diambil dari ukuran tiap karakter.
function restPose({ m, joints: J }) {
  const at = (ox, py, z = 0) => V(ox * S, (m.floor - py) * S, z * S);
  const rest = {};
  PARENTS.slice(0, 7).forEach(([name], i) => { rest[name] = at(0, J.spine[i], J.spineZ[i]); });
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const [sh, el, wr, tip, th] = J.arm.map(([ox, py]) => at(ox * k, py));
    th.z = 22 * S;
    Object.assign(rest, { [`shoulder${s}`]: sh, [`elbow${s}`]: el, [`wrist${s}`]: wr, [`hand${s}`]: tip, [`thumb${s}`]: th });
    const [hip, knee, ankle, foot] = J.leg;
    Object.assign(rest, {
      [`hip${s}`]: at(hip[0] * k, hip[1], -2), [`knee${s}`]: at(knee[0] * k, knee[1], -10), [`ankle${s}`]: at(ankle[0] * k, ankle[1], -24),
      [`heel${s}`]: at(foot[0] * k, foot[1] - 22, -27), [`toe${s}`]: at((foot[0] + 1) * k, foot[1], 63),
    });
  }
  return rest;
}

/* ---------- Bobot kulit: tiap vertex ikut maksimal 4 tulang terdekat ---------- */
const BONES = [['pelvis', 'spine1'], ['spine1', 'spine2'], ['spine2', 'spine3'], ['spine3', 'chest'], ['chest', 'neck'], ['neck', 'head']];
for (const s of ['L', 'R']) BONES.push(
  [`shoulder${s}`, `elbow${s}`], [`elbow${s}`, `wrist${s}`], [`wrist${s}`, `hand${s}`], [`thumb${s}`, `hand${s}`],
  [`hip${s}`, `knee${s}`], [`knee${s}`, `ankle${s}`], [`ankle${s}`, `toe${s}`]);

function distance(p, a, b) {
  const ab = b.clone().sub(a);
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return p.distanceTo(ab.multiplyScalar(t).add(a));
}

function addWeights(geo, part, rest) {
  const pos = geo.attributes.position, p = V(0, 0), si = [], sw = [], cache = new Map();
  const waist = rest.spine1.y + .015;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const key = `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
    let w = cache.get(key);
    if (!w) {
      if (part === 'head') w = [[INDEX.head, 1]];
      else if (part === 'skirt' || (part === 'dress' && p.y < waist)) { // sebagian ikut paha supaya kaki tidak menembus rok
        const t = THREE.MathUtils.clamp((waist - p.y) / .26, 0, 1), leg = Math.pow(t, 1.2) * .72;
        const left = THREE.MathUtils.smoothstep(p.x, -.06, .06), up = Math.max(0, .25 - t);
        w = [[INDEX.pelvis, 1 - leg - up], [INDEX.hipL, leg * left], [INDEX.hipR, leg * (1 - left)], [INDEX.spine1, up]];
      } else {
        const list = [];
        for (const [o, e] of BONES) {
          const side = o.endsWith('L') ? 1 : o.endsWith('R') ? -1 : 0;
          if (side * p.x < -.004) continue;
          const arm = /^(shoulder|elbow|wrist|thumb)/.test(o), leg = /^(hip|knee|ankle)/.test(o);
          // badan baju tidak ikut tulang lengan, supaya bahunya tidak tertarik ke atas
          if (arm && (part === 'dress' || part === 'shirt' || p.y < rest.shoulderL.y - .08)) continue;
          if (leg && p.y > rest.pelvis.y + .045) continue;
          if (part === 'shoe' && !/^(knee|ankle)/.test(o)) continue;
          list.push([INDEX[o], 1 / (distance(p, rest[o], rest[e]) ** 7 + 1e-14)]);
        }
        list.sort((a, b) => b[1] - a[1]).length = Math.min(4, list.length);
        const sum = list.reduce((t, l) => t + l[1], 0);
        w = list.map(([b, v]) => [b, v / sum]);
      }
      cache.set(key, w);
    }
    for (let k = 0; k < 4; k++) { si.push(w[k]?.[0] ?? 0); sw.push(w[k]?.[1] ?? 0); }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
}

/* ---------- Bahan ---------- */
const solid = (color, rough = .82) => new THREE.MeshStandardMaterial({ color, roughness: rough, side: THREE.DoubleSide });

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

/* ---------- Karakter ---------- */
// look: {model:'boy'|'girl', top:'shirt'|'puff'|'flutter', texture, scale, mannequin}
export function buildCharacter(look, tex, photo, swatch) {
  const dummy = !!look.mannequin;
  const data = dummy ? MODEL.mannequin() : look.model === 'girl' ? MODEL.girl(look.top) : MODEL.boy();
  const rest = restPose(data), { m } = data;

  const mats = {
    skin: solid(0xd9a47e, .7), head: solid(0xd9a47e, .7), hair: solid(0x17151a, .55), shoe: solid(0xe6e6ea, .6),
    bottom: solid(0x8f97b0), top: fabric(tex, look.scale), lace: solid(0xf6ecdd, .9),
    white: solid(0xf7f7f2, .4), wood: solid(0x9a6b3f, .5),
  };
  mats.skirt = mats.top;
  const cloth = map => new THREE.MeshStandardMaterial({ map, roughness: .93, side: THREE.DoubleSide });
  const cut = !dummy && look.cut && photo;
  if (cut) Object.assign(mats, {
    foto: cloth(photo), kain: cloth(swatch), pita: solid(0xf5ead8, .8),
    kancing: solid(look.cut.buttonColor ?? '#f4f3ee', .35), lubang: solid(0x5a4a3a, .6),
  });

  // Kumpulkan geometri (dalam meter) per bahan dan cara bobotnya.
  const groups = new Map();
  const put = (geo, mat, part) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const key = `${mat}|${part}`;
    if (!groups.has(key)) groups.set(key, { mat, part, list: [] });
    groups.get(key).list.push(g);
  };
  const topMeshes = [];
  for (const mesh of data.meshes) {
    const part = mesh.userData.part ?? 'skin';
    if (cut && (part === 'top' || part === 'skirt')) continue; // diganti baju dari foto
    mesh.updateMatrix();
    const g = mesh.geometry.applyMatrix4(mesh.matrix).scale(S, S, S);
    const isHair = mesh.material === MODEL.hairMat;
    put(g, isHair ? 'hair' : part, part);
    if (part === 'top') topMeshes.push(new THREE.Mesh(g, mats.top));
  }

  if (cut) buildGarment(look, m, S, (geo, mat, sleeve) => put(geo, mat, sleeve ? 'top' : look.model === 'girl' ? 'dress' : 'shirt'));
  else if (!dummy) details(look, m, topMeshes, put);

  const root = new THREE.Group();
  const bones = PARENTS.map(([name]) => Object.assign(new THREE.Bone(), { name }));
  PARENTS.forEach(([name, parent], i) => {
    bones[i].position.copy(rest[name]);
    if (parent) { bones[i].position.sub(rest[parent]); bones[INDEX[parent]].add(bones[i]); }
  });
  root.add(bones[0]); root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  for (const { mat, part, list } of groups.values()) {
    const geo = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      if (name === 'uv' && !mats[mat].map) continue;
      const all = new Float32Array(list.reduce((n, g) => n + g.attributes.position.count * size, 0));
      let at = 0;
      for (const g of list) {
        if (g.attributes[name]) all.set(g.attributes[name].array, at);
        at += g.attributes.position.count * size;
      }
      geo.setAttribute(name, new THREE.BufferAttribute(all, size));
    }
    list.forEach(g => g.dispose());
    addWeights(geo, part, rest);
    const mesh = new THREE.SkinnedMesh(geo, mats[mat]);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
  // bahan yang tidak terpakai tetap dibuang saat ganti karakter
  return { root, bones, skeleton, rest, mats, girl: look.model === 'girl' && !dummy };
}

// Kancing, pita, renda, kerah dan kepak lengan sesuai jenis baju.
function details(look, m, topMeshes, put) {
  const ray = new THREE.Raycaster();
  const Y = py => (m.floor - py) * S;
  const front = (py, x = 0) => {
    ray.set(V(x, Y(py), 1), V(0, 0, -1));
    return ray.intersectObjects(topMeshes)[0]?.point.z ?? .06;
  };
  const button = (py, mat, r) => {
    const g = new THREE.CylinderGeometry(r, r, .006, 14).rotateX(Math.PI / 2);
    g.translate(0, Y(py), front(py) + .002);
    put(g, mat, 'top');
  };
  const tube = (points, radius) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, radius, 6);
  if (look.top === 'shirt') {
    [400, 448, 496, 544].forEach(py => button(py, 'white', .0075));
    for (const k of [-1, 1]) {
      const at = (x, py) => [x * k, Y(py), front(py, x * k) + .007];
      const [a, b, c, d] = [at(.028, 352), at(.004, 386), at(.062, 392), at(.05, 355)];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
      g.computeVertexNormals();
      put(g, 'top', 'top');
    }
  } else if (look.top === 'flutter') {
    [382, 418, 454, 490].forEach(py => button(py, 'wood', .0085));
    for (const k of [-1, 1]) {
      const g = new THREE.RingGeometry(.036, .082, 40, 3, -.3, Math.PI + .6);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getY(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getY(i));
        p.setZ(i, Math.sin(a * 14) * (r - .036) * .22);
      }
      g.computeVertexNormals(); g.rotateY(Math.PI / 2); g.translate(.092 * k, Y(388), 0);
      put(g, 'top', 'top');
    }
  } else if (look.top === 'puff') {
    for (const k of [-1, 1]) {
      const line = [360, 390, 425, 460, 500].map(py => V(.04 * k, Y(py), front(py, .04 * k) + .002));
      put(tube(line, .0045), 'lace', 'top');
    }
    for (const py of [392, 446]) for (const k of [-1, 0, 1]) {
      const g = k ? new THREE.TorusGeometry(.012, .0034, 8, 18).scale(1.25, .75, 1).rotateZ(.3 * k) : new THREE.SphereGeometry(.0065, 10, 8);
      g.translate(.014 * k, Y(py), front(py) + .004);
      put(g, 'lace', 'top');
    }
  }
}

/* ---------- Animasi: rotasi joint per waktu ---------- */
export const ACTIONS = {
  idle: { label: 'Diam', period: 2.4 },
  walk: { label: 'Jalan', period: 1.2 },
  run: { label: 'Lari', period: .72 },
  jump: { label: 'Lompat', period: 1.5 },
  wave: { label: 'Dadah', period: 1.8 },
  spin: { label: 'Putar', period: 2.4 },
  tpose: { label: 'Pose T', period: 1 },
};
const ease = t => t * t * (3 - 2 * t);
function pose(rig, action, time) {
  const { bones, root, rest: REST } = rig;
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
  const hang = rig.girl ? 1.02 : 1.2; // sudut lengan turun; rok butuh sedikit lebih lebar
  arm('L', hang); arm('R', hang);
  if (action === 'tpose') {
    arm('L', 0, 0, 0); arm('R', 0, 0, 0);
  } else if (action === 'idle') {
    b('spine2').x = Math.sin(w) * .015; b('head').y = Math.sin(w) * .14;
    arm('L', hang + Math.sin(w) * .03); arm('R', hang + Math.sin(w) * .03);
  } else if (action === 'walk' || action === 'run') {
    const run = action === 'run';
    for (const [s, ph] of [['L', 0], ['R', Math.PI]]) {
      const a = w + ph;
      b(`hip${s}`).x = -Math.sin(a) * (run ? .8 : .45) - (run ? .18 : 0);
      b(`knee${s}`).x = .08 + Math.max(0, Math.cos(a)) * (run ? 1.6 : .85);
      b(`ankle${s}`).x = -Math.cos(a) * .12;
      arm(s, hang, Math.sin(a) * (run ? .9 : .4), run ? 1.5 : .3);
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
      arm(s, hang - lift * 2, crouch * .7, .25);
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
const loadTexture = (url, isPhoto = false) => {
  if (!textures.has(url)) textures.set(url, new THREE.TextureLoader().loadAsync(url).then(t => {
    t.wrapS = t.wrapT = isPhoto ? THREE.ClampToEdgeWrapping : THREE.MirroredRepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }));
  return textures.get(url);
};

export function createViewer(canvas, { interactive = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !interactive });
  renderer.setPixelRatio(interactive ? Math.min(devicePixelRatio, 1.75) : 1);
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf4efe9);
  const camera = new THREE.PerspectiveCamera(28, 1, .1, 20);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb4b4c2, 2.3));
  const sun = new THREE.DirectionalLight(0xfffaf4, 1.3);
  sun.position.set(-.6, 2.2, 1.8); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 4; sun.shadow.bias = -.0006; sun.shadow.normalBias = .006;
  Object.assign(sun.shadow.camera, { left: -.9, right: .9, top: 1.5, bottom: -.6 });
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xe4e8ff, .35);
  fill.position.set(1, .2, .6); scene.add(fill);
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
      shadow.scale.setScalar(Math.max(.5, 1 - Math.max(0, rig.bones[0].position.y - rig.rest.pelvis.y) * 2));
    }
    if (helper) helper.update();
    renderer.render(scene, camera);
  }
  function loop(now) {
    clock += Math.min(.05, (now - last) / 1000 || 0); last = now;
    frame(); raf = requestAnimationFrame(loop);
  }

  // Penampil kerangka seperti foto referensi: bola di joint, tulang belah ketupat.
  function makeHelper() {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x78aaf5, emissive: 0x1c3f7a, flatShading: true, transparent: true, opacity: .92, depthTest: false });
    const add = geo => { const x = new THREE.Mesh(geo, mat); x.renderOrder = 9; group.add(x); return x; };
    const radius = n => /^(chest)$|^(shoulder|elbow|wrist|hip|knee)/.test(n) ? .0135 : .0095;
    const dots = rig.bones.map(b => add(new THREE.SphereGeometry(radius(b.name), 14, 10)));
    const shape = [[0, 0], [1, .18], [.15, 1], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y));
    const links = rig.bones.slice(1).map(() => add(new THREE.LatheGeometry(shape, 6)));
    const tip = add(new THREE.LatheGeometry(shape, 6));
    const a = V(0, 0), c = V(0, 0), up = V(0, 1);
    const stretch = (link, from, to) => {
      link.position.copy(from);
      c.copy(to).sub(from);
      const len = c.length(), w = Math.min(.011, len * .16);
      link.scale.set(w, len, w);
      link.quaternion.setFromUnitVectors(up, c.normalize());
    };
    const to = V(0, 0);
    group.update = () => {
      rig.bones.forEach((bone, i) => bone.getWorldPosition(dots[i].position));
      rig.bones.slice(1).forEach((bone, i) => stretch(links[i], bone.parent.getWorldPosition(a), bone.getWorldPosition(to)));
      const head = rig.bones[INDEX.head];
      stretch(tip, head.getWorldPosition(a), head.localToWorld(to.set(0, .09, .006)));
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
      const [tex, photo, swatch] = await Promise.all([look.texture, look.cut && look.photo, look.cut && look.texture]
        .map((url, i) => url ? loadTexture(url, i === 1) : null));
      if (mine !== token) return;
      if (rig) {
        scene.remove(rig.root);
        rig.root.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
        Object.values(rig.mats).forEach(x => x.dispose());
        rig.skeleton.dispose();
      }
      rig = buildCharacter(look, tex, photo, swatch);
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
