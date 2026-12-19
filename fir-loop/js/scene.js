/*
 * The tree, in plain WebGL 2 with no libraries.
 *
 * The lights are real light sources: each of the ~50,000 needles knows its
 * three nearest bulbs and reads their colours from a texture every frame.
 * Snow, presents and trunk are lit by 24 averaged groups of bulbs.
 */
(function () {
  'use strict';

  const LIGHTS = 600, TURNS = 14, GROUPS = 24;
  const BASE = 0.42, HEIGHT = 2.75, RADIUS = 1.12;
  const TAU = Math.PI * 2;

  // ---------- small matrix kit ----------
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const unit = p => { const l = Math.hypot(...p) || 1; return p.map(k => k / l); };

  // Seeded, so the tree is the same tree for everyone.
  let seed = 20261225;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let k = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    k = (k + Math.imul(k ^ (k >>> 7), 61 | k)) ^ k;
    return ((k ^ (k >>> 14)) >>> 0) / 4294967296;
  };
  const between = (lo, hi) => lo + rnd() * (hi - lo);
  const coneRadius = v => RADIUS * (1 - v) ** 0.92 + 0.02;

  // ---------- bulbs, wound in an even spiral ----------
  const bulbs = Array.from({ length: LIGHTS }, (_, i) => {
    const y = 1 - Math.sqrt(1 - i / (LIGHTS - 1)) * 0.985;
    const a = (y * TURNS) % 1;
    const s = Math.sin(a * TAU), c = Math.cos(a * TAU);
    const R = coneRadius(y) * between(0.94, 1.04) + 0.02;
    return {
      env: { i, n: LIGHTS, x: s * (1 - y), y, z: c * (1 - y), a, rnd: Lang.rand(i), t: 0, beat: 0, hit: 0, note: 0 },
      pos: [s * R, BASE + y * HEIGHT + between(-0.02, 0.02), c * R],
    };
  });

  // ---------- needles ----------
  function growNeedles() {
    const BRANCHES = 1500, PER = 34;
    const data = new Float32Array(BRANCHES * PER * 14);
    let o = 0;
    for (let b = 0; b < BRANCHES; b++) {
      const v = 1 - Math.sqrt(rnd()) * 0.995;
      const ang = b * 2.399963 + between(-0.2, 0.2);
      const R = coneRadius(v) * between(0.84, 1.1);
      const sx = Math.sin(ang), cz = Math.cos(ang);
      const droop = 0.2 * R, y0 = BASE + v * HEIGHT + droop * 0.6;
      for (let k = 0; k < PER; k++) {
        const s = between(0.28, 1), spread = 0.05 * (1.2 - s);
        const px = sx * R * s + between(-spread, spread);
        const pz = cz * R * s + between(-spread, spread);
        const py = y0 - droop * s * s + between(-spread, spread) * 0.6;
        let dx = sx * 0.8 + between(-0.8, 0.8), dy = between(-0.45, 0.65), dz = cz * 0.8 + between(-0.8, 0.8);
        const len = between(0.055, 0.105) * (0.55 + 0.45 * R) / Math.hypot(dx, dy, dz);
        dx *= len; dy *= len; dz *= len;
        // three nearest bulbs
        const mx = px + dx / 2, my = py + dy / 2, mz = pz + dz / 2;
        let i0 = 0, i1 = 0, i2 = 0, d0 = 9, d1 = 9, d2 = 9;
        for (let j = 0; j < LIGHTS; j++) {
          const p = bulbs[j].pos, ex = p[0] - mx, ey = p[1] - my, ez = p[2] - mz;
          const d = ex * ex + ey * ey + ez * ez;
          if (d < d0) { d2 = d1; i2 = i1; d1 = d0; i1 = i0; d0 = d; i0 = j; }
          else if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = j; }
          else if (d < d2) { d2 = d; i2 = j; }
        }
        const w = d => 0.011 / (d + 0.011);
        const snowy = s > 0.6 && dy > 0 && rnd() < 0.34 ? 1 : 0;
        data.set([px, py, pz, dx, dy, dz, i0, i1, i2, w(d0), w(d1), w(d2), snowy, 0.25 + 0.75 * s * s], o);
        o += 14;
      }
    }
    return data;
  }

  // ---------- solids: trunk, presents, star ----------
  function solids() {
    const out = [];
    const tri = (p, q, r, col) => {
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
      const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(...n) || 1;
      n = n.map(k => k / l);
      for (const pt of [p, q, r]) out.push(...pt, ...n, ...col);
    };
    const quad = (p, q, r, s, col) => { tri(p, q, r, col); tri(p, r, s, col); };
    const box = (cx, cz, y0, w, h, d, turn, col) => {
      const s = Math.sin(turn), c = Math.cos(turn);
      const at = (x, y, z) => [cx + x * c + z * s, y0 + y, cz - x * s + z * c];
      const X = w / 2, Z = d / 2;
      const A = at(-X, 0, Z), B = at(X, 0, Z), C = at(X, 0, -Z), D = at(-X, 0, -Z);
      const E = at(-X, h, Z), F = at(X, h, Z), G = at(X, h, -Z), H = at(-X, h, -Z);
      quad(A, B, F, E, col); quad(B, C, G, F, col); quad(C, D, H, G, col); quad(D, A, E, H, col); quad(E, F, G, H, col);
    };
    const loop = (cx, cy, cz, turn, size, col) => { // one half of a bow
      const s = Math.sin(turn), c = Math.cos(turn), N = 14, half = size * 0.2;
      const pt = (k, off) => {
        const u = k / N * TAU, rad = size * (0.5 - 0.5 * Math.cos(u)), lift = size * 0.42 * Math.sin(u) + size * 0.28 * (rad / size);
        return [cx + rad * c + off * s, cy + Math.max(0, lift), cz - rad * s + off * c];
      };
      for (let k = 0; k < N; k++) {
        quad(pt(k, half), pt(k + 1, half), pt(k + 1, -half), pt(k, -half), col);
      }
    };
    const present = (ang, dist, w, h, d, turn, paper, ribbon) => {
      const cx = Math.sin(ang) * dist, cz = Math.cos(ang) * dist, e = 0.008, band = 0.055;
      box(cx, cz, 0, w, h * 0.8, d, turn, paper);
      box(cx, cz, h * 0.8, w + 0.025, h * 0.2, d + 0.025, turn, paper.map(k => Math.min(1, k * 1.12)));
      box(cx, cz, 0, band, h + e, d + 0.025 + 2 * e, turn, ribbon);
      box(cx, cz, 0, w + 0.025 + 2 * e, h + e, band, turn, ribbon);
      const size = Math.min(w, d) * 0.42;
      for (const k of [0.5, 0.5 + Math.PI, 2.2, 2.2 + Math.PI]) loop(cx, h + e, cz, turn + k, size, ribbon);
    };
    const cabin = (cx, cz, turn, k, wall) => {
      const s = Math.sin(turn), c = Math.cos(turn);
      const at = (x, y, z) => [cx + (x * c + z * s) * k, y * k, cz + (-x * s + z * c) * k];
      const W = 0.8, D = 0.65, H = 0.75, T = 1.42, snow = [0.9, 0.92, 1], lamp = [2.3, 1.55, 0.75], door = [0.3, 0.14, 0.2];
      const face = (x0, x1, y0, y1, z, col) => quad(at(x0, y0, z), at(x1, y0, z), at(x1, y1, z), at(x0, y1, z), col);
      for (const z of [D, -D]) { face(-W, W, 0, H, z, wall); tri(at(-W, H, z), at(W, H, z), at(0, T, z), wall); }
      for (const x of [W, -W]) quad(at(x, 0, D), at(x, 0, -D), at(x, H, -D), at(x, H, D), wall);
      for (const m of [1, -1]) { // a thick layer of snow on each side of the roof
        const a = [1.0 * m, 0.62], b = [0, 1.5], lift = 0.15, Z = D + 0.16;
        quad(at(a[0], a[1] + lift, Z), at(b[0], b[1] + lift, Z), at(b[0], b[1] + lift, -Z), at(a[0], a[1] + lift, -Z), snow);
        for (const z of [Z, -Z]) quad(at(a[0], a[1], z), at(b[0], b[1], z), at(b[0], b[1] + lift, z), at(a[0], a[1] + lift, z), snow);
        quad(at(a[0], a[1], Z), at(a[0], a[1], -Z), at(a[0], a[1] + lift, -Z), at(a[0], a[1] + lift, Z), snow);
      }
      const e = D + 0.015;
      face(-0.14, 0.14, 0, 0.5, e, door);
      for (const x of [-0.48, 0.48]) face(x - 0.15, x + 0.15, 0.24, 0.54, e, lamp);
      face(-0.1, 0.1, 0.78, 0.98, e, lamp);
      for (const x of [W + 0.015, -W - 0.015]) quad(at(x, 0.25, 0.2), at(x, 0.25, -0.2), at(x, 0.55, -0.2), at(x, 0.55, 0.2), lamp);
      const q = [0.42, 0.3, 0.4];
      for (const z of [0.12, -0.12]) quad(at(0.32, 1, z), at(0.56, 1, z), at(0.56, 1.72, z), at(0.32, 1.72, z), q);
      for (const x of [0.32, 0.56]) quad(at(x, 1, 0.12), at(x, 1, -0.12), at(x, 1.72, -0.12), at(x, 1.72, 0.12), q);
      quad(at(0.28, 1.74, 0.16), at(0.6, 1.74, 0.16), at(0.6, 1.74, -0.16), at(0.28, 1.74, -0.16), snow);
    };
    const bark = [0.30, 0.19, 0.16];
    for (let k = 0; k < 12; k++) {
      const p = k / 12 * TAU, q = (k + 1) / 12 * TAU, lo = 0.12, hi = 0.07;
      quad([Math.sin(p) * lo, 0, Math.cos(p) * lo], [Math.sin(q) * lo, 0, Math.cos(q) * lo],
        [Math.sin(q) * hi, 1, Math.cos(q) * hi], [Math.sin(p) * hi, 1, Math.cos(p) * hi], bark);
    }
    const berry = [0.72, 0.10, 0.22], snow = [0.94, 0.95, 1], pine = [0.10, 0.38, 0.33], gold = [0.95, 0.72, 0.30], plum = [0.36, 0.20, 0.52], sky = [0.45, 0.62, 0.92];
    present(0.45, 0.98, 0.46, 0.34, 0.40, 0.3, berry, snow);
    present(-0.35, 1.05, 0.36, 0.26, 0.36, -0.4, snow, berry);
    present(1.35, 0.95, 0.38, 0.46, 0.34, 0.9, pine, gold);
    present(-1.2, 0.98, 0.50, 0.24, 0.36, -0.9, plum, gold);
    present(2.4, 0.98, 0.42, 0.36, 0.42, 0.2, sky, snow);
    present(-2.3, 0.98, 0.40, 0.42, 0.36, 0.7, berry, gold);
    present(3.2, 1.05, 0.34, 0.24, 0.48, 0.5, gold, berry);
    const near = out.length / 9, parts = [];
    for (const [ang, dist, k, wall] of CABINS) {
      const from = out.length / 9;
      cabin(Math.sin(ang) * dist, Math.cos(ang) * dist, ang + Math.PI + 0.35, k, wall);
      parts.push({ from, count: out.length / 9 - from, x: Math.sin(ang), z: Math.cos(ang) });
    }
    return { data: new Float32Array(out), near, cabins: parts };
  }
  const CABINS = [
    [3.06, 11, 1.25, [0.5, 0.2, 0.26]], [3.95, 11.5, 1.0, [0.3, 0.27, 0.46]], [4.9, 10.5, 1.2, [0.46, 0.25, 0.22]],
    [0.2, 11.5, 1.2, [0.5, 0.2, 0.26]], [1.25, 10.8, 1.0, [0.3, 0.27, 0.46]], [2.3, 11.8, 1.15, [0.46, 0.25, 0.22]],
  ];

  // ---------- Santa, his sleigh and a reindeer. Forward is +z. ----------
  function modeller() {
    const out = [];
    const vert = (p, n, c, leg) => out.push(...p, ...n, ...c, leg ? leg[0] : 0, leg ? (leg[1] - p[1]) : 0);
    const ball = (c, r, col) => {
      const A = 10, B = 7, at = (i, j) => {
        const u = i / A * TAU, v = j / B * Math.PI;
        return [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
      };
      for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) {
        for (const [p, q] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) {
          const n = at(p, q);
          vert(n.map((k, m) => c[m] + k * r[m]), unit(n.map((k, m) => k / r[m])), col);
        }
      }
    };
    const rod = (p, q, r0, r1, col, leg) => {
      const d = unit(sub(q, p)), a = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(d, a), N = 6;
      const ring = (o, r, k) => { const u = k / N * TAU, n = a.map((v, m) => v * Math.cos(u) + b[m] * Math.sin(u)); return [o.map((v, m) => v + n[m] * r), n]; };
      for (let k = 0; k < N; k++) {
        const A = ring(p, r0, k), B = ring(p, r0, k + 1), C = ring(q, r1, k + 1), D = ring(q, r1, k);
        for (const v of [A, B, C, A, C, D]) vert(v[0], v[1], col, leg);
      }
    };
    return { out, ball, rod };
  }
  function reindeer(lead) {
    const { out, ball, rod } = modeller();
    const fur = [0.62, 0.40, 0.28], pale = [0.86, 0.72, 0.58], horn = [0.93, 0.80, 0.60], red = [0.85, 0.12, 0.22];
    ball([0, 0, 0], [0.062, 0.07, 0.135], fur);
    ball([0, -0.018, 0.02], [0.05, 0.06, 0.1], pale);
    ball([0, 0.03, -0.135], [0.02, 0.028, 0.03], pale);
    rod([0, 0.02, 0.09], [0, 0.135, 0.165], 0.044, 0.03, fur);
    ball([0, 0.155, 0.19], [0.034, 0.036, 0.058], fur);
    ball([0, 0.145, 0.235], [0.022, 0.022, 0.028], pale);
    ball([0, 0.152, 0.262], lead ? [0.02, 0.02, 0.02] : [0.011, 0.011, 0.011], lead ? [2.6, 0.35, 0.3] : [0.15, 0.1, 0.15]);
    rod([0, 0.072, -0.02], [0, -0.075, -0.02], 0.066, 0.066, red);
    for (const m of [1, -1]) {
      ball([m * 0.042, 0.175, 0.165], [0.026, 0.01, 0.014], fur);
      const A = [m * 0.018, 0.185, 0.175], B = [m * 0.055, 0.25, 0.14], C = [m * 0.07, 0.32, 0.165];
      rod(A, B, 0.009, 0.008, horn); rod(B, C, 0.008, 0.004, horn);
      rod(B, [m * 0.095, 0.29, 0.12], 0.007, 0.003, horn); rod([m * 0.036, 0.217, 0.157], [m * 0.04, 0.262, 0.2], 0.006, 0.003, horn);
      for (const [z, phase] of [[0.09, 0.4], [-0.09, 3.2]]) {
        const leg = [phase + m * 0.5 + 0.01, -0.03], knee = [m * 0.038, -0.12, z + (z > 0 ? 0.05 : -0.04)];
        rod([m * 0.036, -0.03, z], knee, 0.02, 0.012, fur, leg);
        rod(knee, [m * 0.038, -0.205, z + (z > 0 ? 0.01 : -0.1)], 0.011, 0.009, pale, leg);
      }
      rod([m * 0.062, 0.0, 0.05], [m * 0.062, 0.02, -0.46], 0.004, 0.004, [1.0, 0.72, 0.3]);
    }
    return new Float32Array(out);
  }
  function sleigh() {
    const { out, ball, rod } = modeller();
    const red = [0.82, 0.08, 0.18], gold = [1.1, 0.78, 0.32], white = [0.96, 0.96, 1], skin = [0.95, 0.70, 0.58], sack = [0.42, 0.30, 0.22];
    // the hull, as ribs from back to front
    const ribs = [[-0.3, 0.2, -0.02, 0.15], [-0.26, 0.17, -0.07, 0.17], [-0.1, 0.05, -0.1, 0.18], [0.1, 0.04, -0.1, 0.17], [0.24, 0.13, -0.05, 0.15], [0.32, 0.2, 0.05, 0.12]];
    for (let k = 0; k < ribs.length - 1; k++) {
      const [z0, t0, b0, w0] = ribs[k], [z1, t1, b1, w1] = ribs[k + 1];
      for (const m of [1, -1]) {
        for (let j = 0; j <= 5; j++) rod([m * w0, b0 + (t0 - b0) * j / 5, z0], [m * w1, b1 + (t1 - b1) * j / 5, z1], 0.024, 0.024, red);
        rod([m * w0, t0 + 0.02, z0], [m * w1, t1 + 0.02, z1], 0.015, 0.015, gold);
      }
      for (let j = 0; j <= 6; j++) { const q = j / 3 - 1; rod([q * w0, b0, z0], [q * w1, b1, z1], 0.028, 0.028, red); }
    }
    for (let j = 0; j <= 6; j++) { const x = (j / 3 - 1) * 0.15; rod([x, 0, -0.3], [x, 0.24, -0.31], 0.028, 0.028, red); rod([x * 0.8, 0, 0.3], [x * 0.8, 0.2, 0.33], 0.024, 0.024, red); }
    for (const m of [1, -1]) {
      const run = [[-0.36, -0.19], [0.2, -0.19], [0.36, -0.14], [0.43, -0.04], [0.4, 0.04]];
      for (let k = 0; k < 4; k++) rod([m * 0.15, run[k][1], run[k][0]], [m * 0.15, run[k + 1][1], run[k + 1][0]], 0.013, 0.013, gold);
      for (const z of [-0.2, 0.12]) rod([m * 0.15, -0.19, z], [m * 0.14, -0.08, z], 0.011, 0.011, gold);
    }
    ball([0, 0.13, -0.17], [0.14, 0.17, 0.12], sack); ball([0.02, 0.31, -0.18], [0.05, 0.05, 0.05], sack);
    for (const [x, y, z, c] of [[-0.08, 0.28, -0.15, [0.2, 0.5, 0.85]], [0.09, 0.27, -0.13, [0.2, 0.62, 0.4]], [0, 0.31, -0.11, [0.95, 0.75, 0.3]]]) ball([x, y, z], [0.045, 0.045, 0.045], c);
    ball([0, 0.13, 0.06], [0.105, 0.13, 0.1], red); ball([0, 0.1, 0.06], [0.109, 0.022, 0.104], [0.12, 0.1, 0.16]);
    ball([0, 0.285, 0.07], [0.058, 0.062, 0.058], skin); ball([0, 0.25, 0.105], [0.06, 0.07, 0.042], white); ball([0, 0.285, 0.13], [0.013, 0.013, 0.013], [0.95, 0.5, 0.45]);
    ball([0, 0.325, 0.065], [0.066, 0.02, 0.066], white); rod([0, 0.325, 0.06], [0, 0.42, -0.01], 0.056, 0.012, red); ball([0, 0.42, -0.03], [0.024, 0.024, 0.024], white);
    for (const m of [1, -1]) { rod([m * 0.09, 0.19, 0.07], [m * 0.075, 0.15, 0.2], 0.036, 0.03, red); ball([m * 0.072, 0.15, 0.22], [0.032, 0.032, 0.032], white); rod([m * 0.07, 0.15, 0.22], [m * 0.13, 0.04, 0.72], 0.004, 0.004, gold); }
    return new Float32Array(out);
  }

  // ---------- flight paths, measured by distance so the team stays evenly spaced ----------
  const HOME_YAW = 0.35;
  function route(points) { // points are [right, up, towards the viewer, how much of the tree is lit]
    const s = Math.sin(HOME_YAW), c = Math.cos(HOME_YAW);
    const pts = points.map(([x, y, z, lit]) => [x * c + z * s, y, -x * s + z * c, lit]), out = [];
    let length = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const P = [pts[Math.max(0, k - 1)], pts[k], pts[k + 1], pts[Math.min(pts.length - 1, k + 2)]];
      for (let j = 0; j < 24; j++) {
        const u = j / 24, p = [0, 1, 2].map(m => 0.5 * (2 * P[1][m] + (P[2][m] - P[0][m]) * u + (2 * P[0][m] - 5 * P[1][m] + 4 * P[2][m] - P[3][m]) * u * u + (3 * P[1][m] - P[0][m] - 3 * P[2][m] + P[3][m]) * u * u * u));
        if (out.length) length += Math.hypot(...sub(p, out[out.length - 1].p));
        out.push({ p, at: length, lit: P[1][3] + (P[2][3] - P[1][3]) * u });
      }
    }
    const find = d => {
      d = Math.min(length, Math.max(0, d));
      let lo = 0, hi = out.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (out[mid].at <= d) lo = mid; else hi = mid; }
      const A = out[lo], B = out[hi], k = (d - A.at) / (B.at - A.at || 1);
      return { p: A.p.map((v, m) => v + (B.p[m] - v) * k), lit: A.lit + (B.lit - A.lit) * k, f: unit(sub(B.p, A.p)) };
    };
    return { length, find };
  }
  const spiral = [];
  for (let k = 0; k <= 27; k++) {
    const u = k / 27, ang = u * 2.25 * TAU, r = 2.15 - 1.1 * u;
    spiral.push([Math.cos(ang) * r, 0.7 + 2.95 * u, Math.sin(ang) * r, u]);
  }
  const FLIGHTS = {
    arrive: route([[-16, 5.0, -12, 0], [-9, 5.6, -11, 0], [-3.5, 5.3, -10, 0], [1.5, 4.3, -8, 0], [4.2, 2.4, -4.4, 0], [3.4, 0.95, -1.6, 0], ...spiral, [-1.9, 4.2, 1.6, 1], [-5, 5.2, -0.4, 1], [-10, 7.4, -5, 1], [-17, 10, -12, 1]]),
    circle: route([[7, 2.4, -6, 0], [3.8, 1.1, -2.2, 0], ...spiral, [-1.9, 4.2, 1.6, 1], [-5, 5.2, -0.4, 1], [-10, 7.4, -5, 1], [-17, 10, -12, 1]]),
    pass: route([[-18, 4.6, -13, 1], [-9, 5.7, -12, 1], [-2, 5.4, -12, 1], [6, 5.8, -13, 1], [18, 7.5, -16, 1]]),
  };

  function starMesh() {
    const out = [], rim = [];
    for (let k = 0; k < 10; k++) {
      const r = k % 2 ? 0.075 : 0.185, u = k / 10 * TAU;
      rim.push([Math.sin(u) * r, Math.cos(u) * r, 0]);
    }
    for (let k = 0; k < 10; k++) {
      const p = rim[k], q = rim[(k + 1) % 10], shade = k % 2 ? 1 : 0.72;
      out.push(...p, shade, ...q, shade, 0, 0, 0.06, shade);
      out.push(...q, shade, ...p, shade, 0, 0, -0.06, shade);
    }
    return new Float32Array(out);
  }

  // ---------- shaders ----------
  const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const HASH = 'float h1(float v){return fract(sin(v*91.17)*43758.5);}\nfloat h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}\nfloat vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}\n';
  const GLOW = `uniform vec3 Lp[${GROUPS}];uniform vec3 Lc[${GROUPS}];
vec3 lit(vec3 p,vec3 n){vec3 s=vec3(0);for(int k=0;k<${GROUPS};k++){vec3 d=Lp[k]-p;float q=dot(d,d);s+=Lc[k]*max(dot(n,d)/sqrt(q)*.8+.2,0.)/(.35+q*1.5);}return s;}\n`;

  const SHADERS = {
    sky: [`out vec2 q;void main(){q=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(q,.9999,1);}`,
      `${HASH}in vec2 q;out vec4 o;uniform vec3 F,R,U;uniform vec2 T,O;uniform vec3 Mo;uniform float t;
float ridge(float az,float f,float amp,float s){vec2 c=vec2(sin(az),cos(az))*f+s;return amp*(vn(c)*.7+vn(c*2.3)*.3);}
bool pine(float az,float e,float den,float s,float amp){float c=az*den,k=floor(c),u=abs(fract(c)-.5)*2.,v=e/(amp*(.45+.55*h1(k+s)));return v<1.&&u<.06+(1.-max(v,0.))*(1.-.42*fract(max(v,0.)*5.))*.86;}
void main(){vec3 d=normalize(F+R*(q.x-O.x)*T.x+U*(q.y-O.y)*T.y);float e=d.y,az=atan(d.x,d.z);
 vec3 c=mix(vec3(.93,.60,.56),vec3(.56,.38,.62),smoothstep(0.,.10,e));
 c=mix(c,vec3(.22,.23,.51),smoothstep(.07,.30,e));c=mix(c,vec3(.075,.10,.30),smoothstep(.26,.75,e));
 vec2 g=vec2(az*46.,e*60.);vec2 id=floor(g);float st=h2(id);
 if(st>.93){vec2 f=fract(g)-.5-(vec2(h1(st*7.),h1(st*13.))-.5)*.6;c+=vec3(.9,.92,1.)*smoothstep(.10,.0,length(f))*smoothstep(.12,.45,e)*(.55+.45*sin(t*1.3+st*600.));}
 float m=acos(clamp(dot(d,Mo),-1.,1.));c+=vec3(.55,.46,.50)*exp(-m*9.)*.55+vec3(.9,.8,.7)*exp(-m*34.)*.5;
 if(m<.062){vec2 mq=vec2(dot(d,normalize(cross(Mo,vec3(0,1,0)))),d.y-Mo.y)/.062;float sea=smoothstep(.45,.75,vn(mq*2.1+7.))*.16+smoothstep(.5,.8,vn(mq*5.+3.))*.07;c=mix(c,vec3(1.,.95,.86)*(1.-sea)*(1.-.18*dot(mq,mq)),smoothstep(.062,.0605,m));}
 float a1=.02+ridge(az,2.2,.11,11.);
 if(e<a1)c=mix(vec3(.50,.36,.58),vec3(.40,.31,.56),clamp(e/a1,0.,1.));
 float a2=.008+ridge(az,3.1,.035,9.);if(e<a2||pine(az,e-a2,31.,3.,.036))c=mix(vec3(.30,.27,.50),vec3(.36,.31,.54),clamp((e-a2)*30.,0.,1.));
 float a3=.001+ridge(az,2.,.014,21.);if(e<a3||pine(az,e-a3,15.,8.,.072))c=mix(vec3(.15,.155,.36),vec3(.21,.21,.44),clamp((e-a3)*14.,0.,1.));
 o=vec4(c,1);}`],

    ground: [`uniform mat4 M;out vec3 p;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;p=vec3(c.x*30.,0,c.y*30.);gl_Position=M*vec4(p,1);}`,
      `${HASH}${GLOW}in vec3 p;out vec4 o;uniform vec3 E;uniform float t,far;
void main(){float r=length(p.xz);
 float e=.06;float b=vn(p.xz*1.6)+vn(p.xz*5.)*.18;float bx=vn((p.xz+vec2(e,0))*1.6)+vn((p.xz+vec2(e,0))*5.)*.18;float bz=vn((p.xz+vec2(0,e))*1.6)+vn((p.xz+vec2(0,e))*5.)*.18;
 vec3 n=normalize(vec3((b-bx)*1.6,1.,(b-bz)*1.6));
 vec3 amb=mix(vec3(.25,.27,.52),vec3(.40,.38,.64),clamp(n.x*1.4+.5,0.,1.));
 amb*=1.-.62*exp(-r*r*1.1);
 vec3 c=amb+vec3(.86,.88,1.)*lit(p,n)*1.15;
 float s=h2(floor(p.xz*70.));float tw=step(.9965,s)*exp(-r*.35)*pow(.5+.5*sin(t*2.+s*9000.),4.);
 c+=tw*(.25+lit(p,n)*2.);
 c=mix(c,vec3(.145,.145,.34)*1.5,smoothstep(6.,20.,length(p-E)-far));
 o=vec4(c,1);}`],

    solid: [`layout(location=0)in vec3 P;layout(location=1)in vec3 N;layout(location=2)in vec3 C;layout(location=3)in vec2 L;uniform mat4 M,W;uniform float run;out vec3 p,n,c;
void main(){vec3 q=P;if(L.x!=0.){float a=sin(run+L.x)*L.y;q.z+=a*.85;q.y+=abs(a)*.2;}p=(W*vec4(q,1)).xyz;n=mat3(W)*N;c=C;gl_Position=M*vec4(p,1);}`,
      `${GLOW}in vec3 p,n,c;out vec4 o;uniform vec3 E;uniform float far,air;void main(){if(c.r>2.){o=vec4(min(c*.48,vec3(1.1)),1);return;}vec3 m=normalize(dot(n,E-p)>0.?n:-n);
 vec3 a=mix(vec3(.16,.17,.36),vec3(.50,.50,.80),m.y*.5+.5)*mix(.5+.5*smoothstep(0.,.25,p.y),1.15,air);
 a+=vec3(.50,.42,.36)*max(dot(m,normalize(vec3(-.5,.6,.3))),0.)*air;
 vec3 k=c*(a+lit(p,m)*1.5);o=vec4(mix(k,vec3(.30,.27,.50),.42*smoothstep(8.,22.,length(p-E)-far)*(1.-air)),1);}`],

    needle: [`layout(location=0)in vec3 P;layout(location=1)in vec3 D;layout(location=2)in vec3 I;layout(location=3)in vec3 W;layout(location=4)in vec2 K;
uniform mat4 M;uniform vec3 E;uniform sampler2D S;uniform float t;uniform float px;out vec3 c;
void main(){float e=float(gl_VertexID>>1),s=float(gl_VertexID&1)*2.-1.;
 vec3 p=P+D*e;p.x+=sin(t*.9+P.y*2.+P.z)*.006*K.y;
 vec3 v=E-p;float dist=length(v);vec3 side=normalize(cross(D,v));
 float w=max(mix(.0062,.0022,e)*(1.+K.x*.5),px*dist*.55);p+=side*s*w;
 vec3 l=texelFetch(S,ivec2(int(I.x),0),0).rgb*W.x+texelFetch(S,ivec2(int(I.y),0),0).rgb*W.y+texelFetch(S,ivec2(int(I.z),0),0).rgb*W.z;
 vec3 al=mix(mix(vec3(.17,.38,.33),vec3(.27,.50,.40),e),vec3(.86,.90,1.),K.x);
 vec3 am=mix(vec3(.10,.15,.28),vec3(.34,.40,.62),clamp(D.y*9.+.5,0.,1.));
 c=al*(am*K.y*mix(1.,.75,K.x)+l*(.35+.65*K.y)*1.25);
 gl_Position=M*vec4(p,1);}`,
      `in vec3 c;out vec4 o;void main(){o=vec4(c,1);}`],

    bulb: [`layout(location=0)in vec3 P;uniform mat4 M;uniform vec3 R,U,E;uniform sampler2D S;uniform float big;out vec2 q;out vec3 c;
void main(){q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;c=texelFetch(S,ivec2(gl_InstanceID,0),0).rgb;
 vec3 v=normalize(E-P);gl_Position=M*vec4(P+v*(big>.5?.16:.07)+(R*q.x+U*q.y)*(big>.5?.34:.085),1);}`,
      `in vec2 q;in vec3 c;out vec4 o;uniform float big;void main(){float d=length(q);if(d>1.)discard;float k=1.-d;
 if(big>.5){o=vec4(c*k*k*k*.13,1);return;}
 float m=max(c.r,max(c.g,c.b));vec3 hot=mix(c,vec3(m),.55);
 o=vec4(c*k*k*.75+hot*smoothstep(.42,.20,d),1);}`],

    star: [`layout(location=0)in vec4 P;uniform mat4 M;uniform vec3 R;uniform float y;out float s;void main(){s=P.w;vec3 f=vec3(-R.z,0,R.x);gl_Position=M*vec4(vec3(0,y,0)+normalize(vec3(R.x,0,R.z))*P.x+vec3(0,P.y,0)+f*P.z,1);}`,
      `in float s;out vec4 o;uniform float g;void main(){o=vec4(mix(vec3(.34,.27,.36),vec3(1.,.86,.52)*1.1,g)*s+g*.12,1);}`],

    flare: [`uniform mat4 M;uniform vec3 R,U,E;uniform float y,size;out vec2 q;void main(){q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec3 P=vec3(0,y,0);gl_Position=M*vec4(P+normalize(E-P)*.3+(R*q.x+U*q.y)*size,1);}`,
      `in vec2 q;out vec4 o;uniform float g;void main(){float d=length(q),k=max(0.,1.-d);float ray=max(0.,1.-abs(q.x)*26.)*max(0.,1.-abs(q.y))+max(0.,1.-abs(q.y)*26.)*max(0.,1.-abs(q.x));o=vec4(vec3(1.,.80,.50)*(k*k*k*.55+ray*k*.4)*g,1);}`],

    spark: [`layout(location=0)in vec4 P;layout(location=1)in float A;uniform mat4 M;uniform float ps;out float al;out float hot;void main(){gl_Position=M*vec4(P.xyz,1);gl_PointSize=clamp(ps*P.w/gl_Position.w,1.,40.);al=A;hot=P.w;}`,
      `in float al,hot;out vec4 o;void main(){vec2 q=abs(gl_PointCoord-.5)*2.;float d=length(q),k=max(0.,1.-d);float r=max(0.,1.-q.x*7.)*max(0.,1.-q.y)+max(0.,1.-q.y*7.)*max(0.,1.-q.x);o=vec4((mix(vec3(1.,.66,.28),vec3(1.,.95,.8),k)*k*k*1.1+r*.5)*al,1);}`],

    snow: [`${HASH}uniform mat4 M;uniform float t,ps;out float al;void main(){float k=float(gl_VertexID);vec3 s=vec3(h1(k+1.),h1(k+77.),h1(k+191.));
 vec3 p=vec3(mod(s.x*9.+t*.12+sin(t*.6+k)*.16,9.)-4.5,5.2-mod(s.y*5.2+t*(.28+s.z*.22),5.2),mod(s.z*9.,9.)-4.5);
 gl_Position=M*vec4(p,1);gl_PointSize=clamp(ps*(.6+s.x*.8)/gl_Position.w,1.,18.);al=(.45+.5*s.y)*smoothstep(.6,1.8,gl_Position.w);}`,
      `in float al;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;o=vec4(.93,.94,1.,smoothstep(1.,.3,d)*al);}`],
  };

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    const build = name => {
      const prog = gl.createProgram();
      SHADERS[name].forEach((src, k) => {
        const sh = gl.createShader(k ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
        gl.shaderSource(sh, HEAD + src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(sh)}`);
        gl.attachShader(prog, sh);
      });
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getProgramInfoLog(prog)}`);
      const at = {};
      return { prog, u: k => (k in at ? at[k] : (at[k] = gl.getUniformLocation(prog, k))) };
    };
    const mesh = (data, sizes, divisor) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const stride = sizes.reduce((p, q) => p + q, 0);
      let off = 0;
      sizes.forEach((size, k) => {
        gl.enableVertexAttribArray(k);
        gl.vertexAttribPointer(k, size, gl.FLOAT, false, stride * 4, off * 4);
        gl.vertexAttribDivisor(k, divisor);
        off += size;
      });
      return { vao, count: data.length / stride };
    };

    const needleData = growNeedles(), solid = solids(), starData = starMesh();
    const deerData = [reindeer(true), reindeer(false)], sleighData = sleigh();
    const SPARKS = 900, sparkData = new Float32Array(SPARKS * 5);
    const EYE4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const bulbData = new Float32Array(bulbs.flatMap(b => b.pos));
    let P, needles, boxes, star, points, empty, tex, deer, sled, sparks, sparkBuffer;
    function init() {
      P = Object.fromEntries(Object.keys(SHADERS).map(k => [k, build(k)]));
      needles = mesh(needleData, [3, 3, 3, 3, 2], 1);
      boxes = mesh(solid.data, [3, 3, 3], 0);
      deer = deerData.map(d => mesh(d, [3, 3, 3, 2], 0));
      sled = mesh(sleighData, [3, 3, 3, 2], 0);
      sparks = mesh(sparkData, [4, 1], 0);
      sparkBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      star = mesh(starData, [4], 0);
      points = mesh(bulbData, [3], 1);
      empty = gl.createVertexArray();
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, LIGHTS, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    }
    init();
    let lost = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { init(); lost = false; });

    // Bulbs are averaged into 12 directions at 2 heights to light the surroundings.
    const groupOf = bulbs.map(b => Math.floor(b.env.a * 12) % 12 + (b.env.y > 0.3 ? 12 : 0));
    const groupPos = new Float32Array(GROUPS * 3), groupCol = new Float32Array(GROUPS * 3), groupSize = new Float32Array(GROUPS);
    bulbs.forEach((b, k) => { const g = groupOf[k]; groupSize[g]++; b.pos.forEach((v, j) => { groupPos[g * 3 + j] += v; }); });
    for (let g = 0; g < GROUPS; g++) for (let j = 0; j < 3; j++) groupPos[g * 3 + j] /= groupSize[g];

    const pixels = new Uint8Array(LIGHTS * 4);
    // `w` and `h` are the share of the screen the tree may fill; `x` and `y` are that area's centre.
    const cam = { yaw: HOME_YAW, pitch: 0.075, zoom: 1, w: 1, h: 1, x: 0, y: 0 };
    const moon = (() => { // fixed in the sky, up and to the left of the tree from the opening view
      const s = Math.sin(HOME_YAW), c = Math.cos(HOME_YAW), x = -0.27, z = -1;
      return unit([x * c + z * s, 0.185, -x * s + z * c]);
    })();
    let flight = null, burst = -1;
    /** Put the sleigh `d` metres along a route, or pass null to send it away. */
    function fly(name, d) { flight = name ? { path: FLIGHTS[name], d } : null; }

    function frame(path, d, side) {
      const { p, f } = path.find(d), ahead = path.find(d + 0.9).f;
      const turn = f[0] * ahead[2] - f[2] * ahead[0]; // lean into corners
      const flat = unit(cross([0, 1, 0], f));
      const up = unit(cross(f, flat).map((v, m) => v - flat[m] * turn * 0.9)), right = unit(cross(up, f));
      return new Float32Array([...right, 0, ...up, 0, ...f, 0, ...p.map((v, m) => v + right[m] * side), 1]);
    }

    function fillSparks() {
      let n = 0;
      const add = (x, y, z, size, a) => { if (n < SPARKS) sparkData.set([x, y, z, size, a], 5 * n++); };
      if (flight) {
        const { path, d } = flight, tail = d - 1.75, LIFE = 9, gap = 0.014;
        for (let k = Math.floor(tail / gap); k > (tail - LIFE) / gap && n < 700; k--) {
          const at = k * gap;
          if (at < 0 || at > path.length - 0.1) continue;
          const age = (tail - at) / LIFE, { p } = path.find(at), r = j => Lang.rand(k * 3.1 + j) - 0.5, wide = 0.12 + age * 0.75;
          add(p[0] + r(1) * wide, p[1] - 0.1 + r(2) * wide - age * age * 0.9, p[2] + r(3) * wide, 0.5 + r(4) * 0.7, (1 - age) ** 1.6 * (0.6 + 0.4 * Math.sin(d * 6 + k)));
        }
      }
      if (burst >= 0 && burst < 2.2) {
        const q = burst / 2.2, reach = 1.9 * (1 - (1 - q) ** 3);
        for (let k = 0; k < 190; k++) {
          const u = Lang.rand(k) * TAU, v = Lang.rand(k + 400) * 2 - 1, r = Math.sqrt(1 - v * v) * reach * (0.35 + 0.65 * Lang.rand(k + 900));
          add(Math.cos(u) * r, BASE + HEIGHT + 0.19 + v * reach * 0.8 - q * q * 0.7, Math.sin(u) * r, 0.75, (1 - q) ** 1.3);
        }
      }
      return n;
    }

    /** Run the program for every bulb. `power` climbs from 0 to 1 as the tree is switched on. */
    function shade(program, t, pulse, power) {
      groupCol.fill(0);
      for (let k = 0; k < LIGHTS; k++) {
        const e = bulbs[k].env;
        e.t = t; e.beat = pulse.beat; e.hit = pulse.hit; e.note = pulse.note;
        const c = program(e);
        const on = power >= 1 ? 1 : Math.min(1, Math.max(0, (power * 1.15 - e.y) * 9));
        const g = groupOf[k];
        // White adds up across three channels, so ease it off or it burns out.
        const r0 = Math.min(1, Math.max(0, c[0])), g0 = Math.min(1, Math.max(0, c[1])), b0 = Math.min(1, Math.max(0, c[2]));
        const ease = on * (1 - 0.48 * Math.min(r0, g0, b0) / (Math.max(r0, g0, b0) || 1));
        for (let j = 0; j < 3; j++) {
          const v = Math.min(1, Math.max(0, c[j])) * ease || 0;
          pixels[k * 4 + j] = v * 255;
          groupCol[g * 3 + j] += v / groupSize[g] * (g < 12 ? 0.34 : 0.26);
        }
        pixels[k * 4 + 3] = 255;
      }
    }

    function draw(t, starGlow, drift) {
      if (lost) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);

      const aspect = w / h, ty = Math.tan(0.31), tx = ty * aspect;
      const dist = Math.max(2.12 / (ty * cam.h), 1.5 / (tx * cam.w)) * cam.zoom, far0 = dist - 6.8;
      const target = [0, 1.57, 0];
      const E = [Math.sin(cam.yaw) * Math.cos(cam.pitch) * dist, target[1] + Math.sin(cam.pitch) * dist, Math.cos(cam.yaw) * Math.cos(cam.pitch) * dist];
      const F = unit(sub(target, E)), R = unit(cross(F, [0, 1, 0])), U = cross(R, F);
      const near = 0.1, far = 70, A = (far + near) / (near - far), B = 2 * far * near / (near - far);
      const row = (v, s) => [v[0] * s, v[1] * s, v[2] * s, -dot(v, E) * s];
      const X = row(R, 1 / tx), Y = row(U, 1 / ty), Z = row(F, -A), W = row(F, 1);
      Z[3] += B;
      for (let k = 0; k < 4; k++) { X[k] += W[k] * cam.x; Y[k] += W[k] * cam.y; }
      const M = new Float32Array(16);
      for (let k = 0; k < 4; k++) { M[k * 4] = X[k]; M[k * 4 + 1] = Y[k]; M[k * 4 + 2] = Z[k]; M[k * 4 + 3] = W[k]; }

      const use = (p, vao) => {
        gl.useProgram(p.prog);
        gl.bindVertexArray(vao);
        gl.uniformMatrix4fv(p.u('M'), false, M);
        gl.uniform3fv(p.u('E'), E); gl.uniform3fv(p.u('F'), F); gl.uniform3fv(p.u('R'), R); gl.uniform3fv(p.u('U'), U);
        gl.uniform1f(p.u('t'), drift);
        if (p.u('far')) gl.uniform1f(p.u('far'), far0);
        if (p.u('Lc')) { gl.uniform3fv(p.u('Lp'), groupPos); gl.uniform3fv(p.u('Lc'), groupCol); }
      };
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LIGHTS, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      use(P.needle, needles.vao);
      gl.uniform1f(P.needle.u('px'), 2 * ty / h);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, needles.count);
      use(P.solid, boxes.vao);
      gl.uniformMatrix4fv(P.solid.u('W'), false, EYE4);
      gl.uniform1f(P.solid.u('air'), 0);
      gl.vertexAttrib2f(3, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, solid.near);
      // Only cabins beyond the tree: one behind the viewer must never block the view.
      for (const c of solid.cabins) if (c.x * F[0] + c.z * F[2] > 0.1) gl.drawArrays(gl.TRIANGLES, c.from, c.count);
      if (flight) {
        const { path, d } = flight;
        gl.uniform1f(P.solid.u('air'), 1);
        gl.uniform1f(P.solid.u('run'), d * 1.9);
        const put = (m, at, side) => {
          if (at <= 0 || at >= path.length) return;
          gl.bindVertexArray(m.vao);
          gl.uniformMatrix4fv(P.solid.u('W'), false, frame(path, at, side));
          gl.drawArrays(gl.TRIANGLES, 0, m.count);
        };
        put(deer[0], d, 0);
        for (const k of [1, 2]) for (const side of [-0.12, 0.12]) put(deer[1], d - k * 0.47, side);
        put(sled, d - 1.65, 0);
      }
      const topY = BASE + HEIGHT + 0.19;
      use(P.star, star.vao);
      gl.uniform1f(P.star.u('y'), topY); gl.uniform1f(P.star.u('g'), starGlow);
      gl.drawArrays(gl.TRIANGLES, 0, star.count);
      use(P.ground, empty);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      use(P.sky, empty);
      gl.uniform2f(P.sky.u('T'), tx, ty); gl.uniform2f(P.sky.u('O'), cam.x, cam.y); gl.uniform3fv(P.sky.u('Mo'), moon);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      use(P.bulb, points.vao);
      for (const big of [1, 0]) {
        gl.uniform1f(P.bulb.u('big'), big);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, LIGHTS);
      }
      use(P.flare, empty);
      gl.uniform1f(P.flare.u('y'), topY); gl.uniform1f(P.flare.u('g'), starGlow);
      gl.uniform1f(P.flare.u('size'), 0.62 + (burst >= 0 ? 1.5 * Math.exp(-burst * 2.2) : 0));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const count = fillSparks();
      if (count) {
        use(P.spark, sparks.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparkData, 0, count * 5);
        gl.uniform1f(P.spark.u('ps'), h * 0.15);
        gl.drawArrays(gl.POINTS, 0, count);
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      use(P.snow, empty);
      gl.uniform1f(P.snow.u('ps'), h * 0.032);
      gl.drawArrays(gl.POINTS, 0, 420);
    }

    return { cam, shade, draw, fly, setBurst(age) { burst = age; } };
  }

  self.Scene = { create, bulbs, LIGHTS, FLIGHTS, HOME_YAW };
})();
