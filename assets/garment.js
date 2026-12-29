// Membentuk baju dari ukuran foto produk (look.cut di products.json):
// bagian depan memakai foto asli, belakang memakai potongan kain, lipatan dibentuk 3D.
// Koordinat badan = piksel foto referensi (lihat model.js).
import * as THREE from './three.min.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;

function interp(rows, key, value) {
  let i = 0;
  while (i < rows.length - 2 && value > rows[i + 1][key]) i++;
  const a = rows[i], b = rows[i + 1], t = clamp((value - a[key]) / (b[key] - a[key]), 0, 1);
  return a.map((v, k) => lerp(v, b[k], t));
}
// jalur beberapa titik, t = 0..1
function along(points, t) {
  const f = clamp(t, 0, 1) * (points.length - 1), i = Math.min(points.length - 2, Math.floor(f));
  return points[i].map((v, k) => lerp(v, points[i + 1][k], f - i));
}

function grid(cols, rows, vertex) {
  const pos = [], uv = [], back = [], idx = [], isBack = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const v = vertex(i / cols, j / rows);
    pos.push(...v.p); uv.push(...v.uv); back.push(...v.back); isBack.push(v.isBack);
  }
  const front = [], rear = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    (isBack[a] && isBack[a + 1] ? rear : front).push(a, b, a + 1, b, b + 1, a + 1);
  }
  const make = (index, coords) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
    g.setIndex(index); g.computeVertexNormals();
    return g;
  };
  return [make(front, uv), make(rear, back)];
}

/** m: pemetaan model; S: skala ke meter; put(geo, bahan) */
export function buildGarment(look, m, S, put) {
  const c = look.cut, [W, H] = c.size, rows = c.rows;
  const uvOf = (px, py) => [px / W, 1 - py / H];
  const world = (x, py, z) => [x * S, (m.floor - py) * S, z * S];
  // skala kain belakang disamakan dengan skala foto
  const ref = rows[Math.floor(rows.length / 2)];
  const bodyPerPhoto = 2 * ref[4] / (ref[2] - ref[1]);
  const tile = c.swatch * bodyPerPhoto;
  const first = rows[0][0], last = rows.at(-1)[0];

  // lipatan kain: pengali jari-jari menurut sudut t dan posisi foto
  const fold = (t, py, photoY) => {
    if (c.seam && py > c.seam) {
      const d = clamp((py - c.seam) / (rows.at(-1)[3] - c.seam), 0, 1);
      let f = Math.sin(t * 24 + Math.sin(t * 5)) * .028 * (1 - smooth(d, 0, .5))    // kerut di sambungan
        + (Math.sin(t * 9 + 1.3) * .6 + Math.sin(t * 14) * .4) * .075 * d;          // jatuhan rok
      if (c.tier && photoY > c.tier[0]) f += .04 + Math.sin(t * 30) * .045;          // rumbai bawah
      return 1 + f;
    }
    const waist = Math.exp(-(((py - 500) / 45) ** 2));
    return 1 + Math.sin(t * 7 + py * .05) * .014 * waist + Math.sin(t * 3 - py * .09) * .008;
  };

  // titik pada permukaan badan baju; t = sudut (0 = depan)
  const surface = (t, photoY, lift = 0) => {
    const [, l, r, py, hw, a, b] = interp(rows, 0, photoY);
    const cz = m.Z((a + b) / 2), rz = (b - a) / 2, f = fold(t, py, photoY);
    const sq = v => Math.sign(v) * Math.abs(v) ** .85;
    // bahu melandai: sisi lebih rendah daripada dekat leher
    const slope = 14 * Math.sin(t) ** 2 * (1 - smooth(photoY, first, first + 260));
    return { x: sq(Math.sin(t)) * hw * f, py: py + slope, z: cz + sq(Math.cos(t)) * (rz * f + lift), l, r, hw };
  };
  // bagian bawah foto melengkung: tengah lebih rendah dari sisi
  const bowed = (px, photoY, l, r) => {
    const n = clamp((px - (l + r) / 2) / ((r - l) / 2), -1, 1);
    return photoY + c.hemBow * smooth((photoY - first) / (last - first), .6, 1) * (1 - n * n);
  };

  // ---- badan baju
  const [front, back] = grid(144, 110, (u, v) => {
    const t = (u - .5) * Math.PI * 2;
    const half = clamp(t / (Math.PI / 2), -1, 1);
    const frac = lerp(half, Math.sin(clamp(t, -Math.PI / 2, Math.PI / 2)), .55);
    const photoY = lerp(first, last, v), s = surface(t, photoY);
    const px = (s.l + s.r) / 2 + frac * ((s.r - s.l) / 2 - 9);
    const hem = v > .985 ? 1 : 0;
    return {
      p: world(s.x * (1 - hem * .015), s.py + (c.seam ? Math.sin(t * 9) * 3 * smooth(v, .9, 1) : 0), s.z),
      uv: uvOf(px, bowed(px, Math.min(photoY, last - 6), s.l, s.r)),
      back: [t * s.hw / tile, -s.py / tile],
      isBack: Math.abs(t) > Math.PI / 2 + .02,
    };
  });
  put(front, 'foto'); put(back, 'kain');
  // bisban leher
  const collar = Array.from({ length: 32 }, (_, i) => {
    const s = surface(i / 32 * Math.PI * 2 - Math.PI, first);
    return new THREE.Vector3(...world(s.x, s.py, s.z));
  });
  put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(collar, true), 64, .0042, 8, true), 'kain');

  // ---- lengan: memakai potongan kain
  const sl = c.sleeve;
  for (const k of [-1, 1]) {
    const profile = sl.r, from = profile[0][0], to = profile.at(-1)[0];
    const parts = grid(56, 28, (u, v) => {
      const a = u * Math.PI * 2, offset = lerp(from, to, v);
      const [, py, radius] = interp(profile, 0, offset);
      const gather = Math.sin(a * (sl.ruffle ? 13 : 17)) * (sl.ruffle ? .13 * v * v : .045 * (v > .7 ? 1 : .35));
      const rr = radius * (1 + gather);
      return {
        p: world(offset * k, py - Math.cos(a) * rr, Math.sin(a) * rr * k),
        uv: [offset / tile, rr * a / tile], back: [offset / tile, rr * a / tile],
        isBack: Math.sin(a) * k < -.15,
      };
    });
    put(parts[0], 'kain', true); put(parts[1], 'kain', true); // motif utuh, tanpa coreng
  }

  // ---- detail timbul
  // posisi foto → titik di permukaan depan
  const onFront = (px, py, lift) => {
    let t = 0;
    for (let n = 0; n < 6; n++) {
      const s = surface(t, py);
      const frac = clamp((px - (s.l + s.r) / 2) / ((s.r - s.l) / 2 - 9), -1, 1);
      // kebalikan campuran linear/sinus di atas
      let lo = -Math.PI / 2, hi = Math.PI / 2;
      for (let i = 0; i < 20; i++) {
        t = (lo + hi) / 2;
        if (lerp(t / (Math.PI / 2), Math.sin(t), .55) < frac) lo = t; else hi = t;
      }
    }
    const s = surface(t, py, lift);
    return world(s.x, s.py, s.z);
  };
  const patch = (poly, lift, mat = 'foto') => {
    const center = poly.reduce((a, q) => [a[0] + q[0] / poly.length, a[1] + q[1] / poly.length], [0, 0]);
    const pos = [], uv = [], steps = 6, ring = [];
    poly.forEach((q, i) => {
      for (let n = 0; n < steps; n++) ring.push(along([q, poly[(i + 1) % poly.length]], n / steps));
    });
    const point = (q, level) => {
      const px = lerp(center[0], q[0], level), py = lerp(center[1], q[1], level);
      return [onFront(px, py, level === 1 ? lift * .35 : lift), uvOf(px, py)];
    };
    // urutan titik dibalik bila segitiganya menghadap ke dalam
    const tri = (a, b, d) => {
      const nz = (b[0][0] - a[0][0]) * (d[0][1] - a[0][1]) - (b[0][1] - a[0][1]) * (d[0][0] - a[0][0]);
      for (const [p, t] of nz < 0 ? [a, d, b] : [a, b, d]) { pos.push(...p); uv.push(...t); }
    };
    const levels = [.02, .25, .5, .75, .92, 1];
    for (let l = 0; l < levels.length - 1; l++) ring.forEach((q, i) => {
      const n = ring[(i + 1) % ring.length];
      const a = point(q, levels[l]), b = point(q, levels[l + 1]), d = point(n, levels[l + 1]), e = point(n, levels[l]);
      tri(a, b, d); tri(a, d, e);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    put(g, mat);
  };
  const tube = (points, radius, mat) => put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(q => new THREE.Vector3(...q))), 32, radius, 8), mat);
  // kerah: dua daun kerah timbul dengan motif dari kerah di foto
  c.collar?.forEach((quad, i) => {
    const k = i ? 1 : -1; // 0 = kiri foto
    const shape = [[3, 347], [40, 348], [43, 392], [7, 376]];
    const order = i ? [3, 2, 1, 0] : [0, 1, 2, 3];
    const corners = order.map((n, j) => ({ body: shape[j], photo: quad[n] }));
    const mix = (u, v, key) => along([along([corners[0][key], corners[1][key]], u), along([corners[3][key], corners[2][key]], u)], v);
    const [geo] = grid(8, 8, (u, v) => {
      const [x, py] = mix(u, v, 'body');
      let lo = first, hi = last;
      for (let n = 0; n < 20; n++) { const mid = (lo + hi) / 2; if (interp(rows, 0, mid)[3] < py) lo = mid; else hi = mid; }
      const hw = interp(rows, 0, lo)[4];
      const t = Math.asin(Math.min(1, (Math.abs(x) / hw) ** (1 / .85)));
      const s = surface(t, lo, 5 + 6 * u);
      const at = uvOf(...mix(u, v, 'photo'));
      return { p: world(x * k, py, s.z), uv: at, back: at, isBack: false };
    });
    put(geo, 'foto');
    // jahitan tepi kerah supaya bentuknya tegas
    const edge = [];
    for (const [a, b] of [[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 1], [0, 1]]]) for (let n = 0; n < 8; n++) {
      const [u, v] = along([a, b], n / 8), at = geo.attributes.position, i = Math.round(v * 8) * 9 + Math.round(u * 8);
      edge.push([at.getX(i), at.getY(i), at.getZ(i) + .001]);
    }
    tube(edge, .0017, 'kancing');
  });
  if (c.pocket) {
    patch(c.pocket, 2.6);
    const line = c.pocket.flatMap((q, i) => Array.from({ length: 6 }, (_, n) => along([q, c.pocket[(i + 1) % c.pocket.length]], n / 6)));
    tube([...line, line[0]].map(([x, y]) => onFront(x, y, 3)), .0011, 'kancing');
  }
  for (const [px, py, r] of c.buttons ?? []) {
    const [x, y, z] = onFront(px, py, 3.5), radius = r * bodyPerPhoto * S;
    const disc = new THREE.CylinderGeometry(radius, radius * 1.05, .006, 20).rotateX(Math.PI / 2).translate(x, y, z);
    put(disc, 'kancing');
    for (const dx of [-1, 1]) for (const dy of [-1, 1])
      put(new THREE.SphereGeometry(radius * .13, 6, 5).translate(x + dx * radius * .28, y + dy * radius * .28, z + .0032), 'lubang');
  }
  for (const line of c.lace ?? []) {
    const pts = Array.from({ length: 24 }, (_, i) => along(line, i / 23));
    tube(pts.map(([x, y], i) => onFront(x + (i % 2 ? 5 : -5), y, 2)), .0024, 'pita');
    tube(pts.map(([x, y]) => onFront(x, y, 1.5)), .0028, 'pita');
  }
  for (const [x, y] of c.bows ?? []) {
    for (const k of [-1, 1]) {
      tube([[0, 0], [24, -20], [50, -16], [44, 6], [0, 0]].map(([dx, dy]) => onFront(x + dx * k, y + dy, 6)), .002, 'pita');
      tube([[0, 4], [24, 30], [46, 58]].map(([dx, dy]) => onFront(x + dx * k, y + dy, 5)), .002, 'pita');
    }
    put(new THREE.SphereGeometry(.0055, 10, 8).translate(...onFront(x, y, 7)), 'pita');
  }
}
