// A human head and shoulders, cut into flat plates like a laser-cut stack.
// Each plate is one horizontal slice, traced from the side profile below. Units: chin to crown is 1.
import * as THREE from "./vendor/three.module.min.js";

// [height, front of the face, front without nose, lips and chin, back, half width]
const SLICES = [
  [1.0, -0.06, -0.06, -0.14, 0.05], [0.985, 0.06, 0.06, -0.23, 0.13], [0.96, 0.15, 0.15, -0.31, 0.19], [0.92, 0.235, 0.235, -0.38, 0.24],
  [0.86, 0.315, 0.315, -0.44, 0.285], [0.79, 0.36, 0.36, -0.478, 0.314], [0.71, 0.385, 0.38, -0.497, 0.33], [0.64, 0.398, 0.388, -0.5, 0.336],
  [0.585, 0.412, 0.388, -0.493, 0.336], [0.555, 0.408, 0.38, -0.486, 0.334], [0.525, 0.38, 0.366, -0.476, 0.331], [0.495, 0.382, 0.356, -0.464, 0.328],
  [0.455, 0.412, 0.352, -0.446, 0.322], [0.415, 0.448, 0.35, -0.426, 0.315], [0.375, 0.487, 0.348, -0.404, 0.307], [0.35, 0.5, 0.347, -0.39, 0.301],
  [0.332, 0.492, 0.346, -0.38, 0.296], [0.315, 0.446, 0.345, -0.371, 0.291], [0.298, 0.42, 0.344, -0.362, 0.286], [0.276, 0.428, 0.343, -0.352, 0.279],
  [0.256, 0.447, 0.341, -0.343, 0.272], [0.243, 0.438, 0.34, -0.338, 0.268], [0.233, 0.412, 0.338, -0.334, 0.264], [0.222, 0.432, 0.336, -0.33, 0.26],
  [0.205, 0.436, 0.333, -0.324, 0.254], [0.18, 0.4, 0.328, -0.317, 0.245], [0.15, 0.386, 0.32, -0.31, 0.233], [0.115, 0.402, 0.31, -0.304, 0.219],
  [0.075, 0.404, 0.292, -0.299, 0.204], [0.04, 0.378, 0.262, -0.295, 0.192], [0.012, 0.315, 0.215, -0.292, 0.186], [-0.012, 0.225, 0.165, -0.29, 0.184],
  [-0.045, 0.13, 0.115, -0.289, 0.184], [-0.09, 0.075, 0.075, -0.288, 0.185], [-0.16, 0.058, 0.058, -0.29, 0.187], [-0.25, 0.056, 0.056, -0.3, 0.191],
  [-0.33, 0.066, 0.066, -0.322, 0.204], [-0.39, 0.092, 0.092, -0.35, 0.25], [-0.44, 0.13, 0.13, -0.375, 0.37], [-0.49, 0.168, 0.168, -0.398, 0.53],
  [-0.55, 0.205, 0.205, -0.418, 0.66], [-0.62, 0.238, 0.238, -0.434, 0.73], [-0.7, 0.262, 0.262, -0.445, 0.765], [-0.8, 0.28, 0.28, -0.45, 0.785],
];
export const TOP = 1.0, BOTTOM = -0.8, COUNT = 86, PITCH = (TOP - BOTTOM) / COUNT;

// Monotone cubic interpolation keeps the profile smooth without overshooting the lips and nose
function curve(k) {
  const p = SLICES.map((s) => [s[0], s[k]]).reverse(), n = p.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (y) => {
    y = Math.min(p[n - 1][0], Math.max(p[0][0], y)); let i = 0; while (i < n - 2 && y > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (y - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
const front = curve(1), base = curve(2), back = curve(3), half = curve(4);
const bell = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

/** Outline of the head at one height, as [x, z] points. */
export function outline(y, points = 144) {
  const f = front(y), b = base(y), k = back(y), w = half(y), mid = k + (b - k) * (y > 0.02 ? 0.43 : 0.5), out = [];
  const sides = y > 0.02 ? 0.84 : 1;
  for (let i = 0; i < points; i++) {
    const u = (i / points) * Math.PI * 2, a = u - 0.62 * Math.sin(u), s = Math.sin(a), c = Math.cos(a), e = c > 0 ? sides : 0.94;
    let x = w * Math.sign(s) * Math.abs(s) ** e, z = mid + (c > 0 ? (b - mid) * c ** 0.94 : (k - mid) * Math.abs(c) ** 0.96 * -Math.sign(c));
    if (c > 0) {
      const ax = Math.abs(x), spread = 0.06 + 0.075 * bell(y, 0.24, 0.06) + 0.11 * bell(y, 0.08, 0.06) + 0.12 * bell(y, 0.59, 0.05) + 0.02 * bell(y, 0.33, 0.025);
      z += (f - b) * bell(ax, 0, spread);
      z -= 0.03 * bell(ax, 0.13, 0.085) * bell(y, 0.505, 0.05); // eye sockets
      z += 0.016 * bell(ax, 0.2, 0.06) * bell(y, 0.41, 0.06); // cheekbones
    }
    const ear = bell(y, 0.45, 0.085) * bell(a, 1.68, 0.16) + bell(y, 0.45, 0.085) * bell(a, Math.PI * 2 - 1.68, 0.16);
    x += Math.sign(s) * 0.045 * ear; z -= 0.03 * ear;
    out.push([x, z]);
  }
  return out;
}

/** One plate per slice. `flat` is the same plate as a plain disc, for details swapped for something general. */
export function plates() {
  const list = [], H = PITCH * 0.84, BEV = PITCH * 0.16, N = 144;
  for (let i = 0; i < COUNT; i++) {
    const y = TOP - PITCH * (i + 0.5), ring = outline(Math.min(0.992, y), N), pos = [], plain = [], edge = [], idx = [];
    const area = Math.abs(ring.reduce((sum, [x, z], j) => { const [x2, z2] = ring[(j + 1) % N]; return sum + x * z2 - x2 * z; }, 0)) / 2, R = Math.min(0.42, Math.sqrt(area / Math.PI));
    const cz = ring.reduce((s, p) => s + p[1], 0) / N, scale = (p, inset) => { const dx = p[0], dz = p[1] - cz, l = Math.hypot(dx, dz) || 1, r = Math.max(0, l - inset) / l; return [dx * r, cz + dz * r]; };
    // Rows from the middle of the top face, over the rounded edge, to the middle of the bottom face
    const rows = [[H / 2, 1, 0], [H / 2, 0.5, 0.5], [H / 2, BEV, 0.94], [H / 2 - BEV * 0.3, BEV * 0.3, 1], [H / 2 - BEV, 0, 1], [-H / 2 + BEV, 0, 1], [-H / 2 + BEV * 0.3, BEV * 0.3, 1], [-H / 2, BEV, 0.94], [-H / 2, 0.5, 0.5], [-H / 2, 1, 0]];
    rows.forEach(([h, inset, e]) => ring.forEach((p, j) => {
      const deep = e < 0.9, [x, z] = deep ? [p[0] * e, cz + (p[1] - cz) * e] : scale(p, inset), a = (j / N) * Math.PI * 2, r = deep ? R * e : R - inset;
      pos.push(x, h, z); plain.push(Math.sin(a) * r, h, cz * 0.4 + Math.cos(a) * r); edge.push(e);
    }));
    for (let r = 0; r < rows.length - 1; r++) for (let j = 0; j < N; j++) { const a = r * N + j, b = r * N + ((j + 1) % N), c = a + N, d = b + N; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setIndex(idx);
    g.setAttribute("position", new THREE.Float32BufferAttribute(plain, 3)); g.computeVertexNormals(); const plainNormal = g.attributes.normal.clone();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    g.setAttribute("plain", new THREE.Float32BufferAttribute(plain, 3)); g.setAttribute("plainNormal", plainNormal); g.setAttribute("edge", new THREE.Float32BufferAttribute(edge, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.2); list.push({ geometry: g, y, cz, radius: R });
  }
  return list;
}
