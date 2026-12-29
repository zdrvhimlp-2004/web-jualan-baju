// Bentuk karakter low-poly (tanpa wajah), diukur dari foto referensi.
// userData.part: skin | head | top | skirt | bottom | shoe  — dipakai studio.js untuk bahan dan bobot.
// Satuan = piksel foto referensi:
// X = px - pusatDepan, Y = lantai - py, Z = pusatSamping - sx
import * as THREE from './three.min.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const hairMat = new THREE.MeshStandardMaterial({ color: 0xccccd5, roughness: .82, flatShading: true, side: THREE.DoubleSide });
export const clay = new THREE.MeshStandardMaterial({ color: 0xd8d8de, roughness: .82, flatShading: true, side: THREE.DoubleSide });

// normal dirata-rata hanya antar-muka yang sudutnya kecil: halus, tapi lipatan tetap tegas
function crease(g, deg = 38) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, map = new Map(), lim = Math.cos(deg * Math.PI / 180);
  const key = i => `${p.getX(i).toFixed(1)},${p.getY(i).toFixed(1)},${p.getZ(i).toFixed(1)}`;
  const face = [];
  for (let i = 0; i < p.count; i++) {
    face.push(V(n.getX(i), n.getY(i), n.getZ(i)));
    const k = key(i); (map.get(k) ?? map.set(k, []).get(k)).push(i);
  }
  for (const list of map.values()) for (const i of list) {
    const sum = V(0, 0, 0);
    for (const j of list) if (face[i].dot(face[j]) > lim) sum.add(face[j]);
    sum.normalize(); n.setXYZ(i, sum.x, sum.y, sum.z);
  }
  return g;
}
function smooth(rings, sub) {
  const at = (i, k) => rings[Math.max(0, Math.min(rings.length - 1, i))][k];
  const out = [];
  for (let i = 0; i < rings.length - 1; i++) for (let s = 0; s < sub; s++) {
    const t = s / sub;
    out.push([0, 1, 2].map(k => {
      const [p0, p1, p2, p3] = [at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k)];
      const f = a => .5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t);
      return V(f('x'), f('y'), f('z'));
    }));
  }
  out.push(rings.at(-1));
  return out;
}
// cincin: [pusat, sumbuA, sumbuB]; dijahit menjadi permukaan
function skin(input, n, caps = true, phase = 0, pw = 1, wave = null, sides = 2, sub = 3, mat = clay) {
  const rings = smooth(input, sub);
  n *= sides;
  const pts = rings.map(([c, a, b], j) => Array.from({ length: n }, (_, i) => {
    const t = (i + phase) / n * Math.PI * 2, w = wave ? wave(j / (rings.length - 1), t) : 1;
    const f = v => Math.sign(v) * Math.pow(Math.abs(v), pw) * w;
    return c.clone().addScaledVector(a, f(Math.sin(t))).addScaledVector(b, f(Math.cos(t)));
  }));
  const p = [], tri = (a, b, c) => p.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    tri(pts[j][i], pts[j + 1][i], pts[j + 1][k]); tri(pts[j][i], pts[j + 1][k], pts[j][k]);
  }
  if (caps) for (const j of [0, pts.length - 1])
    for (let i = 0; i < n; i++) tri(rings[j][0], pts[j][i], pts[j][(i + 1) % n]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return new THREE.Mesh(crease(g), mat);
}

function maker(fx, sx, floor) {
  const Y = py => floor - py, Z = x => sx - x;
  return {
    fx, sx, floor, Y, Z,
    // cincin mendatar: [py, setengahLebar, sxDepan, sxBelakang, offsetX]
    body(list, n = 10, caps = true, pw = 1, wave = null) {
      return skin(list.map(([py, rx, a, b, ox = 0]) => [V(ox, Y(py), (Z(a) + Z(b)) / 2), V(rx, 0, 0), V(0, 0, (b - a) / 2)]), n, caps, .5, pw, wave);
    },
    // cincin sepanjang lengan: [offsetX, py, radiusTegak, radiusDepan, z]
    arm(k, list, n = 8) {
      return skin(list.map(([ox, py, ry, rz, z = 0]) => [V(ox * k, Y(py), z), V(0, ry, 0), V(0, 0, rz)]), n, true, .5);
    },
    // cincin sepanjang kaki (depan-belakang): [sx, pyAtas, pyBawah, setengahLebar, offsetX]
    foot(k, list, n = 10, pw = .75) {
      return skin(list.map(([x, top, bot, w, ox]) => [V(ox * k, (Y(top) + Y(bot)) / 2, Z(x)), V(w, 0, 0), V(0, (bot - top) / 2, 0)]), n, true, .5, pw);
    },
    // helai rambut: [offsetX, py, sx]; lebar menyamping, tebal menjauhi kepala
    lock(pts, w, th = w * .34, k = 1) {
      const head = V(0, Y(230), Z(915));
      const c = pts.map(([ox, py, x]) => V(ox * k, Y(py), Z(x)));
      const prof = [.55, 1, .72, .06];
      return skin(c.map((p, i) => {
        const d = c[Math.min(i + 1, c.length - 1)].clone().sub(c[Math.max(i - 1, 0)]).normalize();
        const out = p.clone().sub(head).normalize();
        const a = new THREE.Vector3().crossVectors(d, out).normalize();
        const b = new THREE.Vector3().crossVectors(a, d).normalize();
        const f = prof[Math.round(i / (c.length - 1) * 3)];
        return [p, a.multiplyScalar(w * f), b.multiplyScalar(th * f)];
      }), 6, true, 0, 1, null, 1, 5, hairMat);
    },
    // jalur bebas: [offsetX, py, sx, radiusX, radiusZ] — untuk rambut dan jari
    path(list, n = 6, k = 1) {
      const c = list.map(([ox, py, x]) => V(ox * k, Y(py), Z(x)));
      return skin(list.map((r, i) => {
        const d = c[Math.min(i + 1, c.length - 1)].clone().sub(c[Math.max(i - 1, 0)]).normalize();
        const ref = Math.abs(d.z) > .9 ? V(0, 1, 0) : V(0, 0, 1);
        const a = new THREE.Vector3().crossVectors(d, ref).normalize();
        const b = new THREE.Vector3().crossVectors(a, d).normalize();
        return [c[i], a.multiplyScalar(r[3]), b.multiplyScalar(r[4] ?? r[3])];
      }), n, true);
    },
  };
}

const tag = (part, ...list) => list.map(x => (x.userData.part = part, x));
const hair = mesh => { mesh.material = hairMat; return mesh; };

function shell(m, rings, line, grow = 9, jag = 0) {
  const n = 44, rows = 14, pos = [], idx = [];
  const at = py => {
    let i = 0; while (i < rings.length - 2 && py > rings[i + 1][0]) i++;
    const a = rings[i], b = rings[i + 1], t = Math.max(0, Math.min(1, (py - a[0]) / (b[0] - a[0])));
    return a.map((v, k) => v + (b[k] - v) * t);
  };
  const edge = deg => {
    let i = 0; while (i < line.length - 2 && deg > line[i + 1][0]) i++;
    const [a, x] = line[i], [b, y] = line[i + 1];
    return x + (y - x) * (deg - a) / (b - a);
  };
  const top = rings[0][0] - grow - 4;
  for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) {
    const t = i / n * Math.PI * 2, deg = Math.abs(t > Math.PI ? t - Math.PI * 2 : t) * 180 / Math.PI;
    const u = Math.sin(j / rows * Math.PI / 2 * .92 + .08);
    const py = top + (edge(deg) + (i % 4 < 2 ? jag : -jag) * (j === rows) - top) * (j / rows);
    const [, rx, a, b] = at(Math.max(py, rings[0][0]));
    const g = j ? grow : -rings[0][1] * .5, cz = m.Z((a + b) / 2);
    pos.push(Math.sin(t) * (rx + g), m.Y(py), cz + Math.cos(t) * ((b - a) / 2 + g));
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const a = j * n + i, b = j * n + (i + 1) % n;
    idx.push(a, a + n, b + n, a, b + n, b);
  }
  const c = pos.length / 3; pos.push(0, m.Y(top - 9), m.Z((rings[0][2] + rings[0][3]) / 2));
  for (let i = 0; i < n; i++) idx.push(c, i, (i + 1) % n);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const flat = crease(geo.toNonIndexed());
  return new THREE.Mesh(flat, hairMat);
}

// tangan: telapak + 4 jari + jempol
function hand(m, k, y, from) {
  const out = [m.arm(k, [[from, y, 12, 14], [from + 14, y + 1, 12, 20], [from + 36, y + 3, 9, 20]])];
  for (const [z, len] of [[14, 34], [5, 45], [-4, 42], [-13, 32]])
    out.push(m.arm(k, [[from + 32, y + 3, 7, 5, z], [from + 34 + len * .55, y + 5, 6, 4.6, z * 1.1], [from + 34 + len, y + 8, 4, 3.4, z * 1.15]], 6));
  out.push(m.path([[from + 8, y + 6, m.sx - 14, 9], [from + 22, y + 19, m.sx - 22, 7.5], [from + 33, y + 29, m.sx - 25, 5]], 6, k));
  return out;
}
function ear(m, k, ox, py, x) {
  const rim = ring(m, py + 2, x + 2, 20, 13, 4.5, (ox + 12) * k, 'x');
  return [rim, m.path([[ox - 6, py + 26, x, 7, 9], [ox + 6, py + 14, x, 10, 17], [ox + 8, py - 8, x + 2, 11, 20], [ox - 2, py - 24, x + 2, 7, 11]], 8, k)];
}
// sepatu kets: badan, sol, dua tali
const ring = (m, py, sx, rx, rz, tube, ox = 0, axis = 'y') => {
  const c = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32 * Math.PI * 2;
    c.push(axis === 'y' ? V(ox + Math.sin(t) * rx, m.Y(py), m.Z(sx) + Math.cos(t) * rz)
      : V(ox, m.Y(py) + Math.sin(t) * rx, m.Z(sx) + Math.cos(t) * rz));
  }
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c.slice(0, -1), true), 48, tube, 8, true), clay);
};
const seam = (m, pts, tube) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([ox, py, x]) => V(ox, m.Y(py), m.Z(x)))), 30, tube, 6), clay);
function sneaker(m, k, ox, d) {
  const out = [
    m.foot(k, [[d + 4, 1052, 1062, 6, ox + 3], [d + 12, 1040, 1066, 28, ox + 3], [d + 30, 1026, 1064, 43, ox + 2], [d + 62, 1008, 1064, 46, ox], [d + 95, 990, 1064, 41, ox - 5],
      [d + 118, 974, 1064, 37, ox - 10], [d + 145, 978, 1064, 36, ox - 13], [d + 166, 996, 1064, 30, ox - 13]]),
    m.foot(k, [[d - 4, 1060, 1068, 6, ox + 3], [d + 2, 1054, 1072, 26, ox + 3], [d + 14, 1050, 1077, 44, ox + 3], [d + 62, 1052, 1077, 49, ox], [d + 120, 1052, 1077, 40, ox - 9], [d + 162, 1048, 1077, 37, ox - 12], [d + 173, 1052, 1072, 24, ox - 12]], 12, .7),
  ];
  for (const [a, py] of [[50, 1013], [68, 1001], [86, 992]])
    out.push(m.path([[ox - 34, py + 12, d + a, 7, 5], [ox - 3, py - 3, d + a + 2, 8, 5], [ox + 28, py + 12, d + a, 7, 5]], 6, k));
  return out;
}

export function boy() {
  const m = maker(443, 910, 1077), o = [];
  const head = [[148, 45, 868, 962], [172, 80, 838, 995], [208, 96, 824, 1008], [250, 99, 822, 1002], [288, 92, 822, 985], [312, 74, 828, 958], [330, 46, 840, 925], [338, 24, 852, 892]];
  o.push(...tag('head', m.body(head, 16)));
  o.push(m.body([[315, 27, 890, 936], [362, 28, 892, 942]], 8));
  // kaos + kerah
  o.push(...tag('top', m.body([[351, 40, 890, 945], [362, 72, 877, 954], [392, 88, 858, 964], [440, 82, 850, 964], [505, 79, 845, 960], [560, 89, 845, 966], [596, 98, 841, 976], [604, 96, 843, 974]], 12)));
  o.push(...tag('top', m.body([[343, 33, 884, 944], [357, 40, 878, 950]], 10, false)));
  for (const k of [-1, 1]) {
    o.push(...tag('top', m.arm(k, [[66, 388, 30, 30], [100, 392, 35, 33], [146, 397, 41, 34], [152, 397, 42, 35]], 10)));
    o.push(m.arm(k, [[138, 386, 27, 26], [190, 386, 24, 23], [198, 386, 22, 21]]), m.arm(k, [[193, 386, 24, 23], [235, 386, 21, 20], [308, 386, 13, 14]]));
    o.push(...hand(m, k, 385, 306), ...tag('head', ...ear(m, k, 99, 270, 926)));
    // celana pendek + lipatan bawah
    o.push(...tag('bottom', m.body([[622, 48, 860, 970, 49 * k], [690, 52, 860, 966, 59 * k], [738, 54, 858, 968, 64 * k]], 10, true, .85)));
    o.push(...tag('bottom', m.body([[736, 59, 854, 976, 65 * k], [773, 57, 857, 974, 68 * k]], 10, true, .85)));
    // kaki
    o.push(m.body([[755, 34, 890, 950, 64 * k], [797, 30, 890, 946, 66 * k], [815, 31, 892, 952, 68 * k]], 8));
    o.push(m.body([[792, 29, 894, 946, 67 * k], [812, 30, 893, 950, 68 * k], [862, 39, 897, 974, 76 * k], [910, 33, 906, 970, 80 * k], [960, 21, 920, 962, 84 * k], [995, 22, 916, 966, 85 * k]], 8));
    o.push(m.body([[972, 27, 912, 968, 87 * k], [995, 29, 908, 970, 89 * k]], 10, false));
    o.push(...tag('shoe', ...sneaker(m, k, 103, 816)));
  }
  o.push(...tag('bottom', m.body([[596, 96, 850, 970], [625, 101, 856, 976], [652, 78, 862, 966], [668, 30, 880, 945]], 12, true, .85)));
  // detail pakaian
  o.push(...tag('top', ring(m, 348, 915, 34, 30, 5.5), ring(m, 599, 909, 96, 67, 2.4)), ...tag('bottom', ring(m, 626, 913, 99, 62, 2.6)));
  o.push(...tag('bottom', seam(m, [[0, 628, 857], [2, 650, 858], [0, 668, 872]], 2.6)));
  for (const k of [-1, 1]) {
    o.push(...tag('top', ring(m, 397, 915, 40, 34, 2.4, 149 * k, 'x')), ...tag('bottom', ring(m, 737, 916, 59, 61, 2, 65 * k), ring(m, 773, 916, 57, 59, 2, 68 * k)));
    o.push(...tag('bottom', seam(m, [[34 * k, 620, 860], [62 * k, 640, 866], [88 * k, 645, 882]], 1.8)));
  }
  // rambut: tempurung + helai berlapis
  o.push(...tag('head', shell(m, head, [[0, 172], [30, 180], [55, 196], [72, 255], [95, 232], [120, 280], [180, 298]], 9, 6)));
  const L = (pts, w, k) => o.push(...tag('head', m.lock(pts, w, w * .36, k)));
  L([[40,128,905],[2,146,838],[-38,182,819],[-72,226,826]], 34);
  L([[46,128,890],[36,158,826],[16,192,815],[-2,224,820]], 25);
  L([[30,124,900],[60,146,838],[78,178,826],[82,212,840]], 29);
  L([[34,126,925],[88,154,862],[110,192,862],[108,240,882]], 30);
  L([[20,122,890],[-40,130,842],[-90,165,846],[-116,218,872]], 36);
  L([[-45,135,915],[-98,160,895],[-112,208,900],[-106,258,922]], 27);
  L([[12,150,930],[4,116,918],[-12,102,925],[-34,94,942]], 27);
  L([[24,140,940],[52,114,955],[70,116,985],[78,140,1010]], 31);
  L([[-5,135,930],[-34,112,905],[-58,112,862],[-78,116,812]], 25);
  L([[40,142,930],[82,130,945],[104,140,965],[116,164,992]], 27);
  L([[-30,140,950],[-70,128,975],[-90,136,1000],[-94,158,1024]], 27);
  L([[2,122,935],[0,145,1006],[4,196,1032],[14,240,1034]], 42);
  for (const k of [-1, 1]) {
    L([[34,132,945],[70,168,998],[84,218,1010],[80,268,998]], 36, k);
    L([[14,170,1010],[34,226,1024],[44,268,1008],[38,300,986]], 31, k);
    L([[78,142,930],[108,178,955],[110,224,982],[100,258,1008]], 30, k);
  }
  return { m, meshes: o, joints: { spine: [597, 563, 510, 451, 374, 328, 262, 184], spineZ: [-2, 0, 0, 0, -2, 2, 4, 6],
    arm: [[78, 376], [190, 379], [311, 384], [368, 392], [342, 411]], leg: [[53, 606], [67, 797], [84, 978], [97, 1045], [128, 1051], [83, 1050]] } };
}

export function girl(style = 'plain') {
  const m = maker(436, 910, 1070), o = [];
  const head = [[140, 40, 865, 955], [168, 76, 832, 978], [210, 90, 821, 982], [250, 93, 820, 975], [285, 84, 822, 962], [308, 64, 830, 942], [324, 40, 842, 918], [330, 20, 855, 890]];
  o.push(...tag('head', m.body(head, 16)));
  o.push(...tag('head', shell(m, head, [[0, 160], [16, 190], [38, 215], [58, 238], [78, 250], [95, 236], [120, 268], [150, 300], [180, 305]], 12)));
  o.push(m.body([[310, 23, 892, 932], [358, 24, 893, 938]], 8));
  // gaun: badan atas, pinggang, rok melebar
  o.push(...tag('top', m.body([[345, 36, 890, 942], [358, 66, 878, 950], [385, 80, 865, 958], [430, 72, 852, 958], [475, 68, 856, 952], [516, 70, 860, 950]], 12)));
  o.push(...tag('skirt', m.body([[516, 74, 857, 953], [560, 90, 848, 965], [620, 110, 835, 980], [672, 130, 820, 998], [712, 152, 803, 1012], [728, 110, 815, 1000]], 14, false, 1, (u, t) => 1 + Math.sin(t * 9) * .035 * u * u)));
  for (const k of [-1, 1]) {
    if (style === 'puff') o.push(...tag('top', m.arm(k, [[62, 386, 28, 30], [86, 388, 50, 46], [112, 390, 50, 45], [128, 388, 30, 28], [138, 386, 27, 27]], 10)));
    else if (style === 'flutter') o.push(...tag('top', m.arm(k, [[62, 386, 28, 30], [88, 388, 33, 32], [118, 388, 25, 25]], 10)));
    else o.push(...tag('top', m.arm(k, [[62, 386, 28, 30], [92, 388, 34, 32], [122, 390, 37, 32]], 10)));
    o.push(m.arm(k, [[110, 381, 23, 23], [188, 381, 19, 19], [196, 381, 18, 18]]), m.arm(k, [[191, 381, 20, 20], [232, 381, 18, 18], [308, 382, 11, 12]]));
    o.push(...hand(m, k, 381, 305), ...tag('head', ...ear(m, k, 89, 268, 924)));
    o.push(m.body([[660, 36, 874, 958, 52 * k], [740, 37, 877, 952, 55 * k], [800, 28, 892, 942, 59 * k], [815, 29, 893, 944, 60 * k]], 8));
    o.push(m.body([[791, 27, 895, 942, 59 * k], [810, 29, 893, 946, 60 * k], [865, 35, 896, 968, 68 * k], [915, 29, 906, 964, 72 * k], [968, 19, 920, 956, 76 * k], [1000, 21, 914, 962, 77 * k]], 8));
    o.push(m.body([[975, 26, 910, 966, 79 * k], [1000, 28, 906, 968, 80 * k]], 10, false));
    o.push(...tag('shoe', ...sneaker(m, k, 93, 808).map(x => { x.position.y = -5; return x; })));
    // ikat rambut + kuncir
    o.push(...tag('head', hair(ring(m, 171, 960, 17, 17, 8, 98 * k))));
    o.push(...tag('head', hair(m.path([[88, 176, 955, 15], [122, 174, 982, 31, 40], [140, 212, 1004, 40, 45], [140, 252, 1016, 34, 40], [126, 290, 1022, 25, 28], [112, 328, 1032, 3]], 6, k))));
    o.push(...tag('head', hair(m.path([[128, 190, 1005, 14], [152, 228, 1024, 20], [150, 270, 1038, 15], [146, 306, 1052, 2]], 4, k))));
    o.push(...tag('head', m.lock([[3,128,905],[36,142,842],[72,176,824],[94,236,852]], 41, 13, k)));
    o.push(...tag('head', m.lock([[2,134,878],[16,156,826],[46,178,816],[80,206,828]], 25, 9, k)));
    o.push(...tag('head', m.lock([[82,172,855],[98,218,868],[96,264,882],[82,296,880]], 16, 7, k)));
    o.push(...tag('head', m.lock([[14,130,935],[48,140,980],[76,158,985],[92,172,968]], 34, 12, k)));
    if (style === 'plain') o.push(...tag('top', ring(m, 387, 915, 36, 31, 2.2, 122 * k, 'x')));
  }
  o.push(...tag('top', ring(m, 351, 914, 30, 27, 4)), ...tag('skirt', ring(m, 516, 905, 73, 49, 2.6)));
  o.push(...tag('bottom', m.body([[622, 74, 862, 955], [650, 40, 875, 945]], 10)));
  return { m, meshes: o, joints: { spine: [604, 566, 512, 452, 373, 322, 245, 152], spineZ: [-2, 0, 0, 0, -2, 2, 4, 6],
    arm: [[76, 374], [193, 379], [313, 381], [366, 389], [339, 409]], leg: [[52, 612], [61, 802], [77, 982], [90, 1043], [115, 1052], [75, 1048]] } };
}

export function mannequin() {
  const m = maker(434, 910, 1085), o = [];
  o.push(m.body([[90, 6, 880, 902], [104, 52, 846, 950], [155, 77, 828, 978], [212, 75, 826, 968], [247, 52, 836, 956], [268, 32, 858, 930]], 8));
  o.push(m.body([[262, 25, 890, 938], [296, 27, 892, 942]], 8));
  o.push(m.body([[287, 30, 890, 945], [301, 80, 880, 958], [330, 88, 866, 968], [362, 76, 861, 971], [402, 66, 863, 966], [478, 58, 869, 948]], 10));
  o.push(m.body([[478, 60, 868, 949], [530, 72, 866, 960], [574, 90, 864, 972], [602, 70, 872, 964], [622, 22, 890, 940]], 10));
  for (const k of [-1, 1]) {
    o.push(m.arm(k, [[78, 331, 25, 25], [95, 338, 34, 30], [130, 340, 28, 27], [210, 344, 23, 23]]));
    o.push(m.arm(k, [[212, 345, 25, 24], [250, 347, 24, 23], [328, 350, 12, 13]]), ...hand(m, k, 350, 326));
    o.push(m.body([[585, 41, 866, 955, 55 * k], [650, 47, 863, 956, 57 * k], [720, 40, 874, 955, 60 * k], [770, 31, 886, 946, 64 * k], [790, 29, 890, 944, 66 * k]], 8));
    o.push(m.body([[778, 31, 890, 944, 66 * k], [796, 33, 889, 947, 67 * k], [860, 40, 900, 982, 73 * k], [915, 32, 910, 972, 78 * k], [970, 23, 916, 960, 85 * k], [1006, 21, 915, 960, 87 * k]], 8));
    o.push(m.foot(k, [[820, 1066, 1083, 24, 108], [846, 1056, 1085, 42, 107], [895, 1038, 1085, 41, 101], [925, 1008, 1085, 30, 92], [955, 1006, 1085, 27, 90], [981, 1050, 1083, 27, 90]], 8, .8));
  }
  return { m, meshes: o, joints: { spine: [561, 523, 465, 401, 320, 268, 193, 100], spineZ: [-2, 0, 0, 0, -2, 2, 6, 8],
    arm: [[83, 322], [213, 341], [331, 349], [382, 356], [359, 375]], leg: [[53, 578], [66, 789], [87, 995], [99, 1061], [126, 1066], [87, 1066]] } };
}

