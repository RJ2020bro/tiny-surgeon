import * as THREE from 'three';

// Endothelium: a sheet of cells stretched along the flow, each with a raised nucleus.
// Built once at load as a tileable height field, then turned into normal + colour maps.
// With pbr, it also returns an ORM map (R = ambient occlusion, G = roughness, B = metalness, as three reads them):
// nuclei are wet and glossy, cell borders sit in rough, shadowed creases.
export function makeCellNormalMap(S = 512, pbr = false) {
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
  if (!pbr) return { normal, color };
  const oc = document.createElement('canvas'); oc.width = oc.height = S;
  const octx = oc.getContext('2d'), oimg = octx.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const b = Math.min(1, Math.max(0, (H[i] - Nu[i] * 0.55) / 0.6)); // 0 in a border crease, 1 on a cell body
    const ao = 0.58 + 0.42 * b;
    const rough = 0.66 - 0.2 * b - 0.24 * Nu[i] + (C[i] - 0.5) * 0.08;
    oimg.data[i * 4] = ao * 255; oimg.data[i * 4 + 1] = Math.min(1, Math.max(0.05, rough)) * 255; oimg.data[i * 4 + 2] = 0; oimg.data[i * 4 + 3] = 255;
  }
  octx.putImageData(oimg, 0, 0);
  return { normal, color, orm: new THREE.CanvasTexture(oc) };
}

// Robot shell: one Kresling panel per texture tile. Fine brushing along the panel, worn creases at its edges
// (a touch rougher and occluded). Kept faint: rough or non-metal edges catch the headlight and read as a wire cage. Normal + ORM maps; the finish sets the base colour, metal and gloss.
export const METAL_ROUGH_BASE = 0.6; // G of a clean brushed panel: material.roughness = finish roughness / this
export function makeMetalMaps(S = 128) {
  let seed = 2027;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const lines = new Float32Array(S);
  for (let y = 0; y < S; y++) lines[y] = rnd();
  const H = new Float32Array(S * S), E = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const edge = Math.min(u, 1 - u, v, 1 - v, Math.abs(u + v - 1) * 0.7); // panel border and its diagonal crease (b to c)
    const wear = 1 - Math.min(1, edge / 0.04);
    const brush = (lines[y] - 0.5) * 0.35 + (lines[(y + 3) % S] - 0.5) * 0.2 + Math.sin(u * 40 + lines[y] * 6) * 0.04;
    H[y * S + x] = brush * 0.12 - wear * wear * 0.05;
    E[y * S + x] = wear;
  }
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); return [c, x, x.createImageData(S, S)]; };
  const [nc, nctx, nimg] = mk(), [oc, octx, oimg] = mk();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    const hx = H[y * S + Math.min(S - 1, x + 1)] - H[y * S + Math.max(0, x - 1)], hy = H[Math.min(S - 1, y + 1) * S + x] - H[Math.max(0, y - 1) * S + x];
    let nx = -hx * 2.2, ny = -hy * 2.2, nz = 1; const l = Math.hypot(nx, ny, nz);
    nimg.data[i * 4] = (nx / l * 0.5 + 0.5) * 255; nimg.data[i * 4 + 1] = (ny / l * 0.5 + 0.5) * 255; nimg.data[i * 4 + 2] = (nz / l * 0.5 + 0.5) * 255; nimg.data[i * 4 + 3] = 255;
    const w = E[i], g = METAL_ROUGH_BASE + (lines[y] - 0.5) * 0.08 + w * 0.08;
    oimg.data[i * 4] = (1 - w * 0.1) * 255; oimg.data[i * 4 + 1] = Math.min(1, g) * 255; oimg.data[i * 4 + 2] = 255; oimg.data[i * 4 + 3] = 255;
  }
  nctx.putImageData(nimg, 0, 0); octx.putImageData(oimg, 0, 0);
  const normal = new THREE.CanvasTexture(nc), orm = new THREE.CanvasTexture(oc);
  for (const t of [normal, orm]) { t.anisotropy = 4; t.generateMipmaps = true; }
  return { normal, orm };
}

// Gut lining and tooth dentin, built the same way (tileable height field -> normal + colour maps).
// mucosa: smooth wet surface pitted with crypt openings and a faint capillary net.
// dentin: ivory with fine tubules running along the canal and growth lines across it.
export function makeTissueMaps(kind, S = 512) {
  let seed = kind === 'mucosa' ? 911 : 4242;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const GX = kind === 'mucosa' ? 22 : 40, GY = kind === 'mucosa' ? 14 : 26;
  const pts = [];
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) pts.push([(i + 0.2 + rnd() * 0.6) / GX, (j + 0.2 + rnd() * 0.6) / GY, rnd()]);
  const H = new Float32Array(S * S), C = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, ci = Math.floor(u * GX), cj = Math.floor(v * GY);
    let d1 = 9, id = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = (ci + di + GX) % GX, jj = (cj + dj + GY) % GY, p = pts[jj * GX + ii];
      const px = p[0] + Math.floor((ci + di) / GX), py = p[1] + Math.floor((cj + dj) / GY);
      const dx = (px - u) * GX, dy = (py - v) * GY, d = dx * dx + dy * dy;
      if (d < d1) { d1 = d; id = jj * GX + ii; }
    }
    const T = Math.PI * 2;
    if (kind === 'mucosa') {
      const pit = Math.exp(-d1 / 0.05);
      const cap = Math.pow(Math.abs(Math.sin(u * T * 7 + Math.sin(v * T * 3) * 2.2) * Math.sin(v * T * 5 + Math.sin(u * T * 4) * 1.7)), 0.25);
      H[y * S + x] = -pit * 0.7 + Math.sin(u * T * 3 + v * T * 2) * 0.05;
      C[y * S + x] = 1 - pit * 0.35 - (1 - cap) * 0.12 + pts[id][2] * 0.05;
    } else {
      const tub = Math.sin(u * T * 64 + Math.sin(v * T * 2) * 3) * 0.5 + 0.5;
      const growth = Math.sin(v * T * 9 + Math.sin(u * T * 3) * 1.5) * 0.5 + 0.5;
      const dot = Math.exp(-d1 / 0.02);
      H[y * S + x] = tub * 0.08 + growth * 0.12 - dot * 0.4;
      C[y * S + x] = 0.9 + growth * 0.08 - dot * 0.25 + pts[id][2] * 0.04 - tub * 0.03;
    }
  }
  const nc = document.createElement('canvas'); nc.width = nc.height = S;
  const cc = document.createElement('canvas'); cc.width = cc.height = S;
  const nctx = nc.getContext('2d'), cctx = cc.getContext('2d');
  const nimg = nctx.createImageData(S, S), cimg = cctx.createImageData(S, S);
  const k = kind === 'mucosa' ? 1.6 : 1.2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    let nx = (H[y * S + ((x - 1 + S) % S)] - H[y * S + ((x + 1) % S)]) * k, ny = (H[((y - 1 + S) % S) * S + x] - H[((y + 1) % S) * S + x]) * k, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    nimg.data[i * 4] = (nx / l * 0.5 + 0.5) * 255; nimg.data[i * 4 + 1] = (ny / l * 0.5 + 0.5) * 255; nimg.data[i * 4 + 2] = (nz / l * 0.5 + 0.5) * 255; nimg.data[i * 4 + 3] = 255;
    const c = Math.min(1, Math.max(0, C[i]));
    const r = kind === 'mucosa' ? c : c, g = kind === 'mucosa' ? c * (0.92 + 0.08 * c) : c * 0.98, b = kind === 'mucosa' ? c * (0.9 + 0.1 * c) : c * 0.94;
    cimg.data[i * 4] = r * 255; cimg.data[i * 4 + 1] = g * 255; cimg.data[i * 4 + 2] = b * 255; cimg.data[i * 4 + 3] = 255;
  }
  nctx.putImageData(nimg, 0, 0); cctx.putImageData(cimg, 0, 0);
  return { normal: new THREE.CanvasTexture(nc), color: new THREE.CanvasTexture(cc) };
}
