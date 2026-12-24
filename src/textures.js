import * as THREE from 'three';

// Endothelium: a sheet of cells stretched along the flow, each with a raised nucleus.
// Built once at load as a tileable height field, then turned into normal + colour maps.
export function makeCellNormalMap(S = 512) {
  const GX = 12, GY = 5; // more cells across than along: cells elongate along the flow (v)
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pts = [];
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) pts.push([(i + 0.15 + rnd() * 0.7) / GX, (j + 0.15 + rnd() * 0.7) / GY, rnd()]);
  const H = new Float32Array(S * S), C = new Float32Array(S * S), Nu = new Float32Array(S * S);
  const ax = GX, ay = GY; // anisotropy: measure distance in cell units
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const ci = Math.floor(u * GX), cj = Math.floor(v * GY);
    let d1 = 9, d2 = 9, id = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = (ci + di + GX) % GX, jj = (cj + dj + GY) % GY;
      const p = pts[jj * GX + ii];
      const px = p[0] + Math.floor((ci + di) / GX) * 1 + (ci + di < 0 ? 0 : 0), py = p[1] + Math.floor((cj + dj) / GY);
      const dx = (px - u) * ax, dy = (py - v) * ay;
      const d = dx * dx + dy * dy * 1.0;
      if (d < d1) { d2 = d1; d1 = d; id = jj * GX + ii; } else if (d < d2) d2 = d;
    }
    const e = Math.sqrt(d2) - Math.sqrt(d1); // distance to cell border
    const border = Math.pow(Math.min(1, e / 0.2), 0.7);
    const nucleus = Math.exp(-d1 / 0.035);
    const fine = Math.sin(u * 230 + Math.sin(v * 41) * 3) * 0.04 + Math.sin(v * 170 + u * 60) * 0.03;
    H[y * S + x] = border * 0.6 + nucleus * 0.55 + fine;
    C[y * S + x] = pts[id][2];
    Nu[y * S + x] = nucleus;
  }
  const nc = document.createElement('canvas'); nc.width = nc.height = S;
  const cc = document.createElement('canvas'); cc.width = cc.height = S;
  const nctx = nc.getContext('2d'), cctx = cc.getContext('2d');
  const nimg = nctx.createImageData(S, S), cimg = cctx.createImageData(S, S);
  const k = 1.1;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    const hl = H[y * S + ((x - 1 + S) % S)], hr = H[y * S + ((x + 1) % S)];
    const hd = H[((y - 1 + S) % S) * S + x], hu = H[((y + 1) % S) * S + x];
    let nx = (hl - hr) * k, ny = (hd - hu) * k, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    nimg.data[i * 4] = (nx * 0.5 + 0.5) * 255; nimg.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255; nimg.data[i * 4 + 2] = (nz * 0.5 + 0.5) * 255; nimg.data[i * 4 + 3] = 255;
    // colour: subtle per-cell variation, darker borders, faintly purple nuclei
    const b = Math.min(1, (H[i] - Nu[i] * 0.55) / 0.6);
    const base = 0.86 + C[i] * 0.14;
    const r = base * (0.82 + 0.18 * b) - Nu[i] * 0.12;
    const g = base * (0.80 + 0.2 * b) - Nu[i] * 0.16;
    const bl = base * (0.82 + 0.18 * b) + Nu[i] * 0.04;
    cimg.data[i * 4] = Math.min(255, r * 255); cimg.data[i * 4 + 1] = Math.min(255, g * 255); cimg.data[i * 4 + 2] = Math.min(255, bl * 255); cimg.data[i * 4 + 3] = 255;
  }
  nctx.putImageData(nimg, 0, 0); cctx.putImageData(cimg, 0, 0);
  const normal = new THREE.CanvasTexture(nc);
  const color = new THREE.CanvasTexture(cc);
  return { normal, color };
}
