'use strict';
// ecgpaper/digitize.py와 measure.py를 브라우저로 옮긴 것. 사진은 이 컴퓨터 밖으로 나가지 않는다.
// 치수와 문턱값은 파이썬 쪽과 같다. 닫힘 연산의 모양(원 대신 네모)과 모서리 찾기만 조금 다르다(test/port_check.py로 견준다).
var ecgpaper = () => {
  const GW = 270, GH = 180, W = 297, H = 210, GX = 13.5, GY = 20, ROWS = [25, 70, 115, 160], X0 = 15, FS = 500, Q = 10, PAD = 27, TAU = 2 * Math.PI;
  const GRID = [['I', 'aVR', 'V1', 'V4'], ['II', 'aVL', 'V2', 'V5'], ['III', 'aVF', 'V3', 'V6']];
  const SEG = GRID.flatMap((row, r) => row.map((n, c) => [n, r, 2.5 * c, 2.5 * (c + 1)])).concat([['R', 3, 0, 10]]);
  const N1 = GW + 2 * PAD, M1 = GH + 2 * PAD;
  class Fail extends Error {}
  const img = (w, h) => ({ w, h, d: new Float32Array(w * h) });
  const map = (a, f) => { const o = img(a.w, a.h); for (let i = 0; i < o.d.length; i++) o.d[i] = f(a.d[i], i); return o; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const pct = (v, p) => { const a = Float32Array.from(v).sort(); if (!a.length) return NaN; const i = (a.length - 1) * p / 100, k = Math.floor(i); return a[k] + (a[Math.min(k + 1, a.length - 1)] - a[k]) * (i - k); };
  const some = (d, n) => { const st = Math.max(1, Math.floor(d.length / n)), o = []; for (let i = 0; i < d.length; i += st) o.push(d[i]); return o; };

  function blur(a, s) {                                       // 가우시안, 가장자리는 되비침
    if (s <= 0) return a;
    const r = Math.max(1, Math.ceil(s * 3.5)), k = new Float32Array(2 * r + 1); let t = 0;
    for (let i = -r; i <= r; i++) t += k[i + r] = Math.exp(-i * i / 2 / s / s); for (let i = 0; i < k.length; i++) k[i] /= t;
    const { w, h } = a, b = img(w, h), c = img(w, h), pad = new Float32Array(w + 2 * r);
    for (let y = 0; y < h; y++) {
      const o = y * w; for (let x = -r; x < w + r; x++) { let i = x < 0 ? -x : x >= w ? 2 * w - 2 - x : x; pad[x + r] = a.d[o + clamp(i, 0, w - 1)]; }
      for (let x = 0; x < w; x++) { let v = pad[x + r] * k[r]; for (let j = 1; j <= r; j++) v += k[r + j] * (pad[x + r - j] + pad[x + r + j]); b.d[o + x] = v; }
    }
    for (let y = 0; y < h; y++) {
      const o = y * w; for (let x = 0; x < w; x++) c.d[o + x] = b.d[o + x] * k[r];
      for (let j = 1; j <= r; j++) { let u = y - j, v = y + j; u = clamp(u < 0 ? -u : u, 0, h - 1); v = clamp(v >= h ? 2 * h - 2 - v : v, 0, h - 1); const p = u * w, q = v * w, g = k[r + j]; for (let x = 0; x < w; x++) c.d[o + x] += g * (b.d[p + x] + b.d[q + x]); }
    }
    return c;
  }
  function shrink(a, w, h) {                                  // 넓이 평균으로 줄이기
    const o = img(w, h), fx = a.w / w, fy = a.h / h, tmp = img(w, a.h);
    const line = (src, so, ss, n, dst, dof, ds, m, f) => { for (let i = 0; i < m; i++) { const p = i * f, q = Math.min(n, p + f); let v = 0; for (let j = Math.floor(p); j < q; j++) v += src[so + j * ss] * (Math.min(j + 1, q) - Math.max(j, p)); dst[dof + i * ds] = v / (q - p); } };
    for (let y = 0; y < a.h; y++) line(a.d, y * a.w, 1, a.w, tmp.d, y * w, 1, w, fx);
    for (let x = 0; x < w; x++) line(tmp.d, x, w, a.h, o.d, x, w, h, fy);
    return o;
  }
  function at(a, x, y) {                                      // 두 방향 직선 보간, 밖은 가장자리 값
    x = clamp(x, 0, a.w - 1); y = clamp(y, 0, a.h - 1); const i = Math.min(x | 0, a.w - 2), j = Math.min(y | 0, a.h - 2), u = x - i, v = y - j, o = j * a.w + i;
    return (a.d[o] * (1 - u) + a.d[o + 1] * u) * (1 - v) + (a.d[o + a.w] * (1 - u) + a.d[o + a.w + 1] * u) * v;
  }
  function grow(a, w, h) {
    const o = img(w, h), X = new Int32Array(w), U = new Float32Array(w); for (let x = 0; x < w; x++) { const u = clamp((x + .5) * a.w / w - .5, 0, a.w - 1); X[x] = Math.min(u | 0, a.w - 2); U[x] = u - X[x]; }
    for (let y = 0, i = 0; y < h; y++) { const v = clamp((y + .5) * a.h / h - .5, 0, a.h - 1), j = Math.min(v | 0, a.h - 2), t = v - j, p = j * a.w, q = p + a.w; for (let x = 0; x < w; x++, i++) { const m = X[x], u = U[x]; o.d[i] = (a.d[p + m] * (1 - u) + a.d[p + m + 1] * u) * (1 - t) + (a.d[q + m] * (1 - u) + a.d[q + m + 1] * u) * t; } } return o;
  }
  function ext(v, n, r, st, off, max) {                        // 길이 2r+1 창의 최댓값/최솟값 (제자리)
    const x = new Float32Array(n), q = new Int32Array(n + 1); let a = 0, b = 0; for (let i = 0; i < n; i++) x[i] = max ? v[off + i * st] : -v[off + i * st];
    for (let i = 0, j = 0; i < n; i++) { for (; j < n && j <= i + r; j++) { while (b > a && x[q[b - 1]] <= x[j]) b--; q[b++] = j; } while (q[a] < i - r) a++; v[off + i * st] = max ? x[q[a]] : -x[q[a]]; }
  }
  function morph(a, r, max) { const o = { w: a.w, h: a.h, d: a.d.slice() }; if (r < 1) return o; for (let y = 0; y < a.h; y++) ext(o.d, a.w, r, 1, y * a.w, max); for (let x = 0; x < a.w; x++) ext(o.d, a.h, r, a.w, x, max); return o; }
  const close = (a, r) => morph(morph(a, r, true), r, false), open = (a, r) => morph(morph(a, r, false), r, true);
  const wide = (a, s) => { const n = Math.max(1, Math.floor(s / 4)); return n < 2 ? blur(a, s) : grow(blur(shrink(a, Math.round(a.w / n), Math.round(a.h / n)), s / n), a.w, a.h); };
  const logOf = c => map(blur(c, .6), v => Math.log(v + 6));

  function lines(im, s) { const g = logOf(im.g), b = wide(g, s); return map(g, (v, i) => clamp(b.d[i] - v, -.25, .25)); }
  function gridLines(im, s) {
    const g = logOf(im.g), r = logOf(im.r), paper = a => blur(close(blur(a, 1), Math.round((Math.floor(s * .8) | 1) * .45)), s / 6), pg = paper(g), pr = paper(r), dr = map(r, (v, i) => pr.d[i] - v);
    let dg = map(g, (v, i) => pg.d[i] - v); let on = [], red = 0; for (let i = 0; i < dg.d.length; i++) if (dg.d[i] > .06) { on.push(dr.d[i]); red += dr.d[i] < .5 * dg.d[i]; }
    const T = on.length && red < .15 * on.length ? Math.max(.25, 1.35 * pct(some(on, 100000), 85)) : .25, m = Math.max(3, Math.floor(s / 5)) | 1;
    const ink = morph(map(dr, (v, i) => +(v > T && v > .55 * dg.d[i])), (m - 1) / 2, true), w = map(ink, v => 1 - v); dg = map(dg, v => clamp(v, 0, .3));
    const a = wide(map(dg, (v, i) => v * w.d[i]), s), b = wide(w, s); return map(dg, (v, i) => (v - a.d[i] / (b.d[i] + 1e-3)) * w.d[i]);
  }

  function homo(q) {                                          // 격자 네모(mm) -> 네 점
    const src = [[0, 0], [GW, 0], [GW, GH], [0, GH]], A = []; src.forEach(([x, y], i) => { const [u, v] = q[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
    for (let i = 0; i < 8; i++) { let p = i; for (let j = i; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; if (Math.abs(A[i][i]) < 1e-12) return null; for (let j = 0; j < 8; j++) if (j !== i) { const f = A[j][i] / A[i][i]; for (let k = i; k < 9; k++) A[j][k] -= f * A[i][k]; } }
    return A.map((r, i) => r[8] / r[i]).concat([1]);
  }
  const app = (h, x, y) => { const w = h[6] * x + h[7] * y + h[8]; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
  const area = q => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;

  function biggest(m, all) {                                  // 이어진 덩어리
    const { w, h } = m, lab = new Int32Array(w * h), st = new Int32Array(w * h), out = []; let n = 0;
    for (let i = 0; i < lab.length; i++) if (m.d[i] && !lab[i]) {
      let t = 0, c = { n: ++n, a: 0, x0: w, x1: 0, y0: h, y1: 0 }; st[t++] = i; lab[i] = n;
      while (t) { const p = st[--t], x = p % w, y = (p - x) / w; c.a++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        if (x && m.d[p - 1] && !lab[p - 1]) { lab[p - 1] = n; st[t++] = p - 1; } if (x < w - 1 && m.d[p + 1] && !lab[p + 1]) { lab[p + 1] = n; st[t++] = p + 1; } if (y && m.d[p - w] && !lab[p - w]) { lab[p - w] = n; st[t++] = p - w; } if (y < h - 1 && m.d[p + w] && !lab[p + w]) { lab[p + w] = n; st[t++] = p + w; } }
      out.push(c);
    }
    out.sort((a, b) => b.a - a.a); return { lab, list: all ? out : out.slice(0, 1) };
  }
  function quad(m) {                                          // 덩어리의 네 모서리: 가장 좁게 감싸는 기울기에서 네 구석의 끝점
    const { lab, list: [c] } = biggest(m); if (!c || c.a < .15 * m.d.length) return null;
    const P = []; for (let y = c.y0; y <= c.y1; y++) { let a = -1, b = -1; for (let x = c.x0; x <= c.x1; x++) if (lab[y * m.w + x] === c.n) { if (a < 0) a = x; b = x; } if (a >= 0) P.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]); }
    let best = [Infinity, 0]; for (let t = -45; t < 45; t += 1.5) { const u = Math.cos(t * TAU / 360), v = Math.sin(t * TAU / 360); let a = 1e9, b = -1e9, e = 1e9, f = -1e9; for (const [x, y] of P) { const p = x * u + y * v, q = y * u - x * v; if (p < a) a = p; if (p > b) b = p; if (q < e) e = q; if (q > f) f = q; } if ((b - a) * (f - e) < best[0]) best = [(b - a) * (f - e), t]; }
    const u = Math.cos(best[1] * TAU / 360), v = Math.sin(best[1] * TAU / 360), pick = (sx, sy) => P.reduce((o, [x, y]) => { const s = sx * (x * u + y * v) + sy * (y * u - x * v); return s > o[0] ? [s, x, y] : o; }, [-1e9]).slice(1);
    const q = [pick(-1, -1), pick(1, -1), pick(1, 1), pick(-1, 1)], d = q.map((p, i) => Math.hypot(p[0] - q[(i + 1) % 4][0], p[1] - q[(i + 1) % 4][1]));
    return d[0] + d[2] < d[1] + d[3] ? [q[1], q[2], q[3], q[0]] : q;
  }
  function otsu(e, m) {
    const t = Math.max(pct(some(e.d, 100000), 95), 1e-6), h = new Float64Array(256), v = map(e, x => Math.floor(clamp(x / t * 200, 0, 255))); let n = 0, s = 0; for (let i = 0; i < v.d.length; i++) if (!m || m.d[i]) { h[v.d[i]]++; n++; s += v.d[i]; }
    let w = 0, a = 0, best = [-1, 0]; for (let k = 0; k < 256; k++) { w += h[k]; a += k * h[k]; if (!w || w === n) continue; const d = a / w - (s - a) / (n - w), g = w * (n - w) * d * d; if (g > best[0]) best = [g, k]; }
    return map(v, (x, i) => +(x > best[1] && (!m || m.d[i] > 0)));
  }
  function findGrid(im) {
    const w = 700, h = Math.round(im.g.h * 700 / im.g.w), k = w / im.g.w, sm = { r: shrink(im.r, w, h), g: shrink(im.g, w, h) }, solid = m => open(close(m, 6), 15), cand = [];
    const pk0 = map(sm.r, (v, i) => (v - sm.g.d[i]) / (v + sm.g.d[i] + 8)), pb = blur(pk0, 3); cand.push(quad(solid(otsu(map(blur(map(pk0, (v, i) => clamp(v - pb.d[i], -.08, .08) ** 2), 4.5), Math.sqrt)))));
    const l = lines(sm, 3), e = blur(map(l, v => clamp(v, 0, .06)), 4.5); cand.push(quad(solid(otsu(e))));
    const edge = map(blur(map(l, v => v * v), 3.5), Math.sqrt), top = pct(some(edge.d, 100000), 99);
    for (const t of [.35, .5]) {
      const inner = close(map(edge, v => +(v < t * top)), 2), { lab, list } = biggest(inner, true);
      for (const c of list) {
        if (c.a < .2 * w * h) break; if ((c.x0 === 0) + (c.y0 === 0) + (c.x1 === w - 1) + (c.y1 === h - 1) > 1) continue;
        const m = close(map(inner, (v, i) => +(lab[i] === c.n)), 15); cand.push(quad(solid(otsu(e, morph(m, 2, false))))); const q = quad(m);
        if (q) { const f = homo(q); if (f) cand.push([[GX, GY], [GX + GW, GY], [GX + GW, GY + GH], [GX, GY + GH]].map(([x, y]) => app(f, x * GW / W, y * GH / H))); }
      }
    }
    let best = [.003, null];
    for (const q of cand) {
      if (!q || area(q) < .1 * w * h) continue; const f = homo(q); if (!f) continue; const p = img(GW * 3, GH * 3); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const [u, v] = app(f, (x + .5) / 3, (y + .5) / 3); p.d[y * p.w + x] = at(l, u - .5, v - .5); }
      const b = blur(shrink(p, GW, GH), 3), B = grow(b, p.w, p.h); let den = 0; const z = map(p, (v, i) => { v -= B.d[i]; den += v * v; return v; }); den = Math.sqrt(den / z.d.length) + 1e-9; let sc = 1;
      for (const ax of [0, 1]) { const [c, s] = wave(z, 5, ax, 3, 0, GW, GH, 6); let t = 0; for (let i = 0; i < c.d.length; i++) t += Math.hypot(c.d[i], s.d[i]); sc *= t / c.d.length / den; }
      if (sc > best[0]) best = [sc, q];
    }
    if (!best[1]) throw new Fail('격자를 찾지 못함'); return best[1].map(p => p.map(v => v / k));
  }
  function wave(p, period, ax, k, pad, w, h, s) {              // 격자 간격의 물결과 곱해 1 mm 눈금으로
    const n = ax ? p.h : p.w, C = new Float32Array(n), S = new Float32Array(n); for (let i = 0; i < n; i++) { const t = ((i + .5) / k - pad) * TAU / period; C[i] = Math.cos(t); S[i] = Math.sin(t); }
    const f = T => { const o = img(p.w, p.h); for (let y = 0, i = 0; y < p.h; y++) for (let x = 0; x < p.w; x++, i++) o.d[i] = p.d[i] * T[ax ? y : x]; return blur(shrink(o, w, h), s); }; return [f(C), f(S)];
  }
  function warp(l, f, pad, k) { const w = (GW + 2 * pad) * k, p = img(w, (GH + 2 * pad) * k); for (let y = 0; y < p.h; y++) { const gy = (y + .5) / k - pad; for (let x = 0; x < w; x++) { const gx = (x + .5) / k - pad, z = f[6] * gx + f[7] * gy + 1; p.d[y * w + x] = at(l, (f[0] * gx + f[1] * gy + f[2]) / z, (f[3] * gx + f[4] * gy + f[5]) / z); } } return p; }
  function fitLine(P) {                                       // 절댓값 오차에 가까운 직선: 가중 최소제곱을 되풀이
    let W0 = P.map(() => 1), L; for (let t = 0; t < 25; t++) { let s = 0, a = 0, b = 0; P.forEach(([x, y], i) => { s += W0[i]; a += W0[i] * x; b += W0[i] * y; }); a /= s; b /= s; let xx = 0, xy = 0, yy = 0; P.forEach(([x, y], i) => { xx += W0[i] * (x - a) ** 2; xy += W0[i] * (x - a) * (y - b); yy += W0[i] * (y - b) ** 2; }); const th = .5 * Math.atan2(2 * xy, xx - yy), c = Math.cos(th), n = Math.sin(th); L = [-n, c, n * a - c * b]; W0 = P.map(([x, y]) => 1 / Math.max(.05, Math.abs(L[0] * x + L[1] * y + L[2]))); } return L;
  }
  const cross = (a, b) => { const z = a[0] * b[1] - a[1] * b[0]; return [(a[1] * b[2] - a[2] * b[1]) / z, (a[2] * b[0] - a[0] * b[2]) / z]; };
  function refine(im, q, l) {
    const pad = 40, w = GW + 80, h = GH + 80;
    for (let t = 0; t < 3; t++) {
      const f = homo(q); if (!f) return q; const p = warp(l, f, pad, 4), [a, b] = wave(p, 5, 0, 4, pad, w, h, 3.5), [c, d] = wave(p, 5, 1, 4, pad, w, h, 3.5); let e = map(a, (v, i) => Math.min(Math.hypot(v, b.d[i]), Math.hypot(c.d[i], d.d[i])));
      const mid = []; for (let y = 60; y < h - 60; y++) for (let x = 60; x < w - 60; x++) mid.push(e.d[y * w + x]); const md = pct(mid, 50); e = blur(map(e, v => Math.min(v, md)), 2.5);
      const { lab, list: [g] } = biggest(open(map(e, v => +(v > .45 * md)), 7)); if (!g) return q; const on = (x, y) => lab[y * w + x] === g.n, side = [];
      for (const [ax, last] of [[0, 0], [1, 1], [0, 1], [1, 0]]) {
        const n = ax ? h : w, m = ax ? w : h; let ok = []; const pos = []; for (let i = 0; i < n; i++) { let c0 = 0, a0 = -1, b0 = -1; for (let j = 0; j < m; j++) if (ax ? on(j, i) : on(i, j)) { c0++; if (a0 < 0) a0 = j; b0 = j + 1; } if (c0 > 40) { ok.push(i); pos[i] = last ? b0 : a0; } }
        if (ok.length) { const i0 = ok[0] + 15, i1 = ok[ok.length - 1] - 15; ok = ok.filter(i => i > i0 && i < i1); } if (ok.length < 60) return q; side.push(fitLine(ok.map(i => ax ? [pos[i], i + .5] : [i + .5, pos[i]])));
      }
      const c4 = [0, 1, 2, 3].map(i => cross(side[(i + 3) % 4], side[i]).map(v => v - pad)); if (c4.some(([x, y], i) => Math.max(Math.abs(x - [0, GW, GW, 0][i]), Math.abs(y - [0, 0, GH, GH][i])) > 40 || !isFinite(x + y))) return q;
      q = c4.map(([x, y]) => app(f, x, y));
    }
    return q;
  }
  function unwrap(ph, c, inside) {                            // 또렷한 곳부터 번져 나가며 2파이 뜀을 없앤다
    const n = ph.length, B = Array.from({ length: 65 }, () => []), done = new Uint8Array(n); let s = -1; for (let i = 0; i < n; i++) if (inside[i] && (s < 0 || c[i] > c[s])) s = i; const top = c[s] || 1, put = (i, v) => B[clamp(Math.floor(c[i] / top * 64), 0, 64)].push([i, v]); put(s, ph[s]);
    for (let b = 64; b >= 0;) { if (!B[b].length) { b--; continue; } const [i, v] = B[b].pop(); if (done[i]) continue; done[i] = 1; ph[i] += TAU * Math.round((v - ph[i]) / TAU); for (const j of [i - 1, i + 1, i - N1, i + N1]) if (j >= 0 && j < n && inside[j] && !done[j]) { put(j, ph[i]); b = 64; } }
  }
  function flatten(im, q, pk) {
    const f = homo(q); let sx = img(N1, M1), sy = img(N1, M1); const inside = new Uint8Array(N1 * M1); for (let y = PAD; y < PAD + GH; y++) inside.fill(1, y * N1 + PAD, y * N1 + PAD + GW);
    const point = (gx, gy) => { const u = gx + PAD - .5, v = gy + PAD - .5; return app(f, gx + at(sx, u, v), gy + at(sy, u, v)); };
    const full = (k, src = pk) => {                            // 한 줄씩 미리 섞어 두고 펴기(point()를 점마다 부르는 것과 같다)
      const w = N1 * k, p = img(w, M1 * k), h = p.h, ux = new Float32Array(N1), uy = new Float32Array(N1), S = src.d, sw = src.w, xm = sw - 1, ym = src.h - 1;
      for (let y = 0; y < h; y++) {
        const gy = (y + .5) / k - PAD, v = clamp((y + .5) / k - .5, 0, M1 - 1), j = Math.min(v | 0, M1 - 2), t = v - j, o = j * N1; for (let i = 0; i < N1; i++) { ux[i] = sx.d[o + i] * (1 - t) + sx.d[o + i + N1] * t; uy[i] = sy.d[o + i] * (1 - t) + sy.d[o + i + N1] * t; }
        for (let x = 0; x < w; x++) {
          let u = (x + .5) / k - .5; u = u < 0 ? 0 : u > N1 - 1 ? N1 - 1 : u; const i = u >= N1 - 1 ? N1 - 2 : u | 0, e = u - i, X = (x + .5) / k - PAD + ux[i] * (1 - e) + ux[i + 1] * e, Y = gy + uy[i] * (1 - e) + uy[i + 1] * e, z = 1 / (f[6] * X + f[7] * Y + 1);
          let a = (f[0] * X + f[1] * Y + f[2]) * z, b = (f[3] * X + f[4] * Y + f[5]) * z; a = a < 0 ? 0 : a > xm ? xm : a; b = b < 0 ? 0 : b > ym ? ym : b; const m = a >= xm ? xm - 1 : a | 0, n = b >= ym ? ym - 1 : b | 0, c = a - m, d = b - n, q = n * sw + m;
          p.d[y * w + x] = (S[q] * (1 - c) + S[q + 1] * c) * (1 - d) + (S[q + sw] * (1 - c) + S[q + sw + 1] * c) * d;
        }
      }
      return p;
    };
    const compose = (dx, dy) => { const m = s => { const o = img(N1, M1); for (let y = 0, i = 0; y < M1; y++) for (let x = 0; x < N1; x++, i++) o.d[i] = at(s, x + dx.d[i], y + dy.d[i]); return o; }, a = m(sx), b = m(sy); sx = map(a, (v, i) => v + dx.d[i]); sy = map(b, (v, i) => v + dy.d[i]); };
    const smooth = (d, w, s) => { const a = blur(map(d, (v, i) => v * w.d[i]), s), b = blur(w, s); return map(a, (v, i) => v / (b.d[i] + 1e-4)); };
    [[5, 5], [5, 3.5], [5, 3], [1, 2], [1, 1.5]].forEach(([period, sig], n) => {
      const kk = period === 5 ? 4 : 8, p = full(kk), pw = blur(shrink(map(p, v => v * v), N1, M1), sig), D = [];
      for (const ax of [0, 1]) {
        const [c, s] = wave(p, period, ax, kk, PAD, N1, M1, sig), coh = map(c, (v, i) => Math.hypot(v, s.d[i]) / Math.sqrt(pw.d[i] + 1e-9)), a = map(c, (v, i) => Math.atan2(-s.d[i], v));
        if (n === 0 && pct(coh.d.filter((v, i) => inside[i]), 50) < .06) throw new Fail('격자선을 따라가지 못함');
        if (n < 3) { unwrap(a.d, coh.d, inside); const t = TAU * Math.round(pct(a.d.filter((v, i) => inside[i]), 50) / TAU); for (let i = 0; i < a.d.length; i++) a.d[i] = inside[i] ? a.d[i] - t : 0; }
        const w = map(coh, (v, i) => inside[i] ? clamp(v - (period === 5 ? .08 : .12), 0, 1) ** 2 : 0); let g = smooth(map(a, v => -v * period / TAU), w, n < 3 ? 2 : 1.2);
        if (period === 1) { let on = 0; for (const v of w.d) on += v > 0; if (on > .3 * w.d.length) { const t = smooth(map(w, () => 1), w, 4); g = map(g, (v, i) => v * clamp(t.d[i], 0, 1)); } else g = img(N1, M1); }
        D.push(g);
      }
      compose(D[0], D[1]); if (n === 2) { const [bx, by] = border(full(4), 4); compose(map(sx, () => bx), map(sy, () => by)); }
    });
    return { point, full };
  }
  function border(p, k) {
    const c = 5 * k, m = (PAD - 3) / 5 | 0, o = PAD * k - m * c - c / 2, nx = Math.floor((p.w - o) / c), ny = Math.floor((p.h - o) / c), e = [img(nx, ny), img(nx, ny)];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const s = [0, 0, 0, 0], n = [0, 0, 0, 0]; for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) { const v = p.d[(o + j * c + y) * p.w + o + i * c + x]; [x, y].forEach((t, a) => { t = Math.abs((t + .5) / k - 2.5); if (t < .5) { s[2 * a] += v; n[2 * a]++; } else if (t > 1 && t < 2) { s[2 * a + 1] += v; n[2 * a + 1]++; } }); } e[0].d[j * nx + i] = s[0] / n[0] - s[1] / n[1]; e[1].d[j * nx + i] = s[2] / n[2] - s[3] / n[3]; }
    return [GW, GH].map((L, ax) => { const n = L / 5, N = ax ? ny : nx, O = ax ? nx : ny, pr = []; for (let i = 0; i < N; i++) { const v = []; for (let j = m + 4; j < O - m - 4; j++) v.push(ax ? e[1].d[i * nx + j] : e[0].d[j * nx + i]); pr.push(pct(v, 50)); } const ref = pct(pr.slice(m, m + n + 1), 50), on = k => m + k >= 0 && m + k < N ? clamp(pr[m + k] / ref, 0, 1) : .5; let b = [-9, 0]; for (let s = -3; s <= 3; s++) { const v = on(s) + on(n + s) - on(s - 1) - on(n + 1 + s) - .2 * Math.abs(s); if (v > b[0]) b = [v, s]; } return 5 * b[1]; });
  }
  function inkMap(im, full) {
    const s = blur(im.r, 1.5), r = full(Q, map(im.r, (v, i) => clamp(v + 2.5 * (v - s.d[i]), 0, 255)));
    const bg = grow(blur(close(blur(shrink(r, r.w / 4, r.h / 4), 1), 4), 2), r.w, r.h); return map(r, (v, i) => clamp(1 - v / Math.max(bg.d[i], 8), 0, 1));
  }
  const flip = a => { const d = a.d.slice().reverse(); return { w: a.w, h: a.h, d }; };
  function upside(ink) {
    const score = a => pct(ROWS.map(y => { const f = (x, y) => { const X = Math.floor((x + PAD) * Q), Y = Math.floor((y + PAD) * Q); let v = 0; for (let j = -8; j <= 8; j++) v = Math.max(v, a.d[(Y + j) * a.w + X]); return v; }, mean = L => L.reduce((s, v) => s + v, 0) / L.length; return mean([7.5, 8.5, 9.5, 10.5].map(x => f(x, y - 10)).concat([4.7, 5.5, 12.5, 13.3].map(x => f(x, y)))) - mean([8.5, 9.5].map(x => f(x, y - 5)).concat([2.5, 14.5].map(x => f(x, y - 10)))); }), 50); return score(flip(ink)) > score(ink) + .05;
  }
  function track(ink, row, x0, x1, th) {
    const a = Math.round((x0 + PAD) * Q), b = Math.round((x1 + PAD) * Q), y0 = Math.max(0, (row - 36 + PAD) * Q), y1 = Math.min(ink.h, (row + 30 + PAD) * Q), base = (row + PAD) * Q - y0, n = y1 - y0; let S = [[0, base, base, null]];
    for (let x = a; x < b; x++) {
      const v = y => ink.d[(y0 + y) * ink.w + x], N = [];
      for (let y = 0; y < n; y++) if (v(y) > th) {
        const s = y; while (y < n && v(y) > th) y++; const t = s ? s - (v(s) - th) / Math.max(v(s) - v(s - 1), 1e-6) : s, u = y < n ? y - 1 + (v(y - 1) - th) / Math.max(v(y - 1) - v(y), 1e-6) : y - 1; if (u - t < .8) continue;
        let m = Infinity, j = null; for (const p of S) { const c = p[0] + Math.max(t - p[2], p[1] - u, 0); if (c < m) { m = c; j = p; } } N.push([m + .004 * Math.abs(clamp(base, t, u) - base), t, u, [j[3], t, u]]);
      }
      for (const p of S) N.push([p[0] + 4 + .004 * Math.abs((p[1] + p[2]) / 2 - base), p[1], p[2], [p[3], NaN, NaN]]); S = N.sort((p, q) => p[0] - q[0]).slice(0, 10);
    }
    const top = [], bot = []; for (let p = S[0][3]; p; p = p[0]) { top.push(p[1] + y0); bot.push(p[2] + y0); } return [top.reverse(), bot.reverse()];
  }
  function fillGaps(v) { const n = v.length, o = Float64Array.from(v); let p = -1; for (let i = 0; i <= n; i++) if (i === n || isFinite(o[i])) { for (let j = p + 1; j < i; j++) o[j] = p < 0 ? (i < n ? v[i] : NaN) : i === n ? v[p] : v[p] + (v[i] - v[p]) * (j - p) / (i - p); p = i; } return o; }
  const win = (v, w, max) => { const o = v.slice(); ext(o, o.length, (w - 1) / 2, 1, 0, max); return o; };
  function tips(C, U, w) {
    C = C.slice(); const h = Math.floor(w * .3) + 1, n = C.length; for (let i = 0; i < n; i++) if (U[i] - C[i] > 2) {
      let j = i, m = -1e9; for (; j < n && U[j] - C0(j) > 2; j++) m = Math.max(m, U[j]); let s = 0, c = 0; for (let t = i; t < j; t++) if (U[t] >= m - .5) { s += t; c++; } const a = Math.round(s / c), l = Math.max(a - h, 0), r = Math.min(a + h, n - 1);
      if (m - C[a] >= 2 && c <= 1.3 * w) { const cl = C[l], cr = C[r]; for (let x = l; x <= r; x++) { const v = x < a ? cl + (m - cl) * (x - l) / (a - l) : x > a ? m + (cr - m) * (x - a) / (r - a) : m; C[x] = Math.max(C[x], Math.min(U[x], v)); } } i = Math.max(i, j);
    }
    function C0(j) { return C[j]; } return C;
  }
  function toCurve(top, bot) {
    const n = top.length, good = top.filter(isFinite).length; if (good < .5 * n) return new Float64Array(n).fill(NaN);
    const t = fillGaps(top), b = fillGaps(bot), pen = pct(top.map((v, i) => bot[i] - v).filter(isFinite), 20), up = t.map(v => -(v + pen / 2)), lo = b.map((v, i) => Math.min(-(v - pen / 2), up[i])), K = 4, m = (n - 1) * K + 1, fine = v => Float64Array.from({ length: m }, (_, i) => { const j = Math.min(i / K | 0, n - 2), u = i / K - j; return v[j] * (1 - u) + v[j + 1] * u; }), U = fine(up), L = fine(lo), w = Math.max(1, Math.round(pen * .85 * K) | 1);
    let C = win(U, w, false).map((v, i) => Math.max(v, L[i])), O = win(L, w, true).map((v, i) => Math.min(v, U[i])); C = tips(C, U, w); O = tips(O.map(v => -v), L.map(v => -v), w).map(v => -v);
    const y = new Float64Array(n), mid = up.map((v, i) => (v + lo[i]) / 2); for (let i = 0; i < n; i++) { const s = []; for (let j = -20; j <= 20; j++) s.push(mid[clamp(i + j, 0, n - 1)]); const md = pct(s, 50), c = C[i * K], o = O[i * K]; y[i] = -(Math.abs(c - o) < 1.5 ? (c + o) / 2 : c - md > md - o ? c : o); }
    for (let i = 0; i < n; i++) if (!isFinite(top[i])) { let j = i; while (j < n && !isFinite(top[j])) j++; if (j - i > 4) y.fill(NaN, i, j); i = j; } return y;
  }

  // im: {data: RGBA, width, height}. 돌려주는 것: {leads, px, quad, blank: 빈칸으로 본 유도}
  async function digitize(im, step = async () => {}) {
    const n = im.width * im.height, r = img(im.width, im.height), g = img(im.width, im.height); for (let i = 0; i < n; i++) { r.d[i] = im.data[4 * i]; g.d[i] = im.data[4 * i + 1]; } const ch = { r, g };
    await step('격자를 찾는 중'); let q = findGrid(ch); await step('네 변을 맞추는 중'); const pk = gridLines(ch, 3 * Math.sqrt(area(q) / GW / GH)); q = refine(ch, q, pk); await step('구김을 펴는 중'); let { point, full } = flatten(ch, q, pk); await step('파형을 나누는 중'); let ink = inkMap(ch, full);
    if (upside(ink)) { ink = flip(ink); const p = point; point = (x, y) => p(GW - x, GH - y); }
    const v = (x, y) => ink.d[Math.floor((y + PAD) * Q) * ink.w + Math.floor((x + PAD) * Q)]; let peak = pct(ROWS.map(y => { const o = []; for (let x = X0; x < X0 + 250 - 1e-6; x += 1 / Q) { let m = 0; for (let t = -12; t < 12; t += 1 / Q) m = Math.max(m, v(x + .01, y + t + .01)); o.push(m); } return pct(o, 50); }), 50);
    // 재지 않은 유도가 빈칸으로 있으면 격자의 진하기가 섞인다. 리듬 유도의 .6배보다 옅은 토막은 빈칸으로 보고 뺀다
    const dark = SEG.map(([, row, a, b]) => { const o = [], y0 = Math.round((ROWS[row] - 12 + PAD) * Q), x1 = Math.round((X0 + b * 25 + PAD) * Q); for (let x = Math.round((X0 + a * 25 + PAD) * Q); x < x1; x++) { let m = 0; for (let y = y0; y < y0 + 24 * Q; y++) m = Math.max(m, ink.d[y * ink.w + x]); o.push(m); } return pct(o, 50); }), rd = dark[SEG.findIndex(s => s[0] === 'R')], blank = SEG.filter((_, i) => dark[i] < .6 * rd).map(s => s[0]);
    if (blank.length) peak = pct(dark.filter(d => d >= .6 * rd), 50); if (peak < .15) throw new Fail('파형을 찾지 못함');
    const gr = []; for (let y = 5; y < 180; y += 5) if (Math.min(...ROWS.map(r => Math.abs(r - y))) > 12) for (let x = 22.5; x < 264; x += 5) gr.push(Math.max(v(x, y - .05), v(x, y + .05), v(x, y + .15))); const grid = pct(gr, 50), th = Math.max(.45 * peak, grid + .2 * (peak - grid));
    await step('유도마다 선을 따라가는 중'); const leads = {}, px = {};
    for (const [name, row, a, b] of SEG) {
      const x0 = X0 + a * 25, x1 = X0 + b * 25, t = toCurve(...track(ink, ROWS[row], x0, x1, th)), c = blank.includes(name) ? t.fill(NaN) : t, m = c.length, gy = c.map(v => (v + .5) / Q - PAD), out = new Float64Array(Math.round((b - a) * FS));
      for (let i = 0; i < out.length; i++) { const u = clamp(i / FS * 25 * Q - .5, 0, m - 1), j = Math.min(u | 0, m - 2), w = u - j; out[i] = (ROWS[row] - (w < 1e-9 ? gy[j] : gy[j] * (1 - w) + gy[j + 1] * w)) / 10; }
      leads[name] = out; px[name] = Array.from(gy, (y, i) => isFinite(y) ? point(x0 + (i + .5) / Q, y) : null);
    }
    // 검게 나온 복사본은 격자도 진하다. 선이 하나도 잡히지 않고 리듬 유도보다 옅은 토막도 빈칸으로 본다
    return { leads, px, quad: q, blank: SEG.filter(([k], i) => blank.includes(k) || dark[i] < .85 * rd && !leads[k].some(isFinite)).map(s => s[0]) };
  }

  // ---- 측정 (measure.py와 같다) ----
  const BP = [[[0.009884183769069532, 0.019768367538139063, 0.009884183769069532, -1.738070250524083, 0.8074498208819249], [0.5599771582997544, -0.45025025481193565]], [[1, -2, 1, -1.9031643937077067, 0.9155541480081073], [-0.5698613420688239, 0.5698613420688239]]];
  const LP = [[[0.04613180209331293, 0.09226360418662587, 0.04613180209331293, -1.3072850288493236, 0.4918122372225753], [0.9538681979066875, -0.4456804351292626]]];
  function filtfilt(sos, x) {
    const n = x.length, zeros = Math.min(sos.filter(([c]) => c[2] === 0).length, sos.filter(([c]) => c[4] === 0).length), e = 3 * (2 * sos.length + 1 - zeros); let y = new Float64Array(n + 2 * e); for (let i = 0; i < e; i++) { y[i] = 2 * x[0] - x[e - i]; y[n + e + i] = 2 * x[n - 1] - x[n - 2 - i]; } y.set(x, e);
    const run = y => { const x0 = y[0]; for (const [[b0, b1, b2, a1, a2], z] of sos) { let u = z[0] * x0, v = z[1] * x0; for (let i = 0; i < y.length; i++) { const s = y[i], o = b0 * s + u; u = b1 * s - a1 * o + v; v = b2 * s - a2 * o; y[i] = o; } } return y; }; y = run(run(y).reverse()).reverse(); return y.slice(e, e + n);
  }
  const grad = x => Float64Array.from(x, (v, i) => i === 0 ? x[1] - x[0] : i === x.length - 1 ? x[i] - x[i - 1] : (x[i + 1] - x[i - 1]) / 2);
  const median = v => pct64(v, 50); function pct64(v, p) { const a = Float64Array.from(v).sort(), i = (a.length - 1) * p / 100, k = Math.floor(i); return a[k] + (a[Math.min(k + 1, a.length - 1)] - a[k]) * (i - k); }
  const refl = (i, n) => { while (i < 0 || i >= n) i = i < 0 ? -1 - i : 2 * n - 1 - i; return i; };
  function g1(x, s) { const r = Math.floor(4 * s + .5), k = []; let t = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / 2 / s / s); k.push(v); t += v; } return Float64Array.from(x, (_, i) => { let v = 0; for (let j = -r; j <= r; j++) v += k[j + r] * x[refl(i + j, x.length)]; return v / t; }); }
  function peaks(e, h, dist, prom) {
    const n = e.length; let p = []; for (let i = 1; i < n - 1; i++) if (e[i] > e[i - 1]) { let j = i; while (j < n - 1 && e[j + 1] === e[i]) j++; if (j < n - 1 && e[j + 1] < e[i]) p.push((i + j) >> 1); i = j; } p = p.filter(i => e[i] >= h);
    const keep = p.map(() => true), ord = p.map((_, i) => i).sort((a, b) => e[p[a]] - e[p[b]]); for (let t = ord.length - 1; t >= 0; t--) { const i = ord[t]; if (!keep[i]) continue; for (let j = i - 1; j >= 0 && p[i] - p[j] < dist; j--) keep[j] = false; for (let j = i + 1; j < p.length && p[j] - p[i] < dist; j++) keep[j] = false; }
    return p.filter((_, i) => keep[i]).filter(i => { let a = e[i], b = e[i]; for (let j = i; j >= 0 && e[j] <= e[i]; j--) a = Math.min(a, e[j]); for (let j = i; j < n && e[j] <= e[i]; j++) b = Math.min(b, e[j]); return e[i] - Math.max(a, b) >= prom; });
  }
  function measure(leads, total = 13) {                        // total: 종이에 찍힌 토막의 수. 재지 않은 유도가 있으면 13보다 적다
    const L = {}; for (const [k] of SEG) { const v = leads[k]; let ok = 0; for (const x of v) ok += isFinite(x); if (ok >= .95 * v.length) L[k] = fillGaps(v); } const no = (why, hr = null) => ({ hr, qrs: null, why }); if (!L.R) return no('리듬 유도를 읽지 못함');
    let e = new Float64Array(5000); const w = new Float64Array(5000); for (const [k, , a] of SEG) if (L[k]) { const d = grad(filtfilt(BP, L[k])).map(Math.abs), q = pct64(d, 98), o = Math.round(a * FS); if (q > 0) d.forEach((v, i) => { const u = k === 'R' ? 2 : 1; e[o + i] += Math.min(v / q, 1.5) * u; w[o + i] += u; }); } if (total < 13) e = e.map((v, i) => v * 5 / Math.max(w[i], 1));
    { const c = new Float64Array(5000), m = 45; let s = 0; for (let j = -22; j <= 22; j++) s += e[refl(j, 5000)]; for (let i = 0; i < 5000; i++) { c[i] = s / m; s += e[refl(i + 23, 5000)] - e[refl(i - 22, 5000)]; } e = c; }
    const tops = []; for (let i = 0; i + 750 <= 5000; i += 750) tops.push(Math.max(...e.slice(i, i + 750))); const top = median(tops); let pk = top > 0 ? peaks(e, .45 * top, 120, .25 * top) : []; if (pk.length < 4) return no('박동을 4개 넘게 찾지 못함');
    const hr = 60 * FS * (pk.length - 1) / (pk[pk.length - 1] - pk[0]); if (hr < 25 || hr > 250) return no('심박수가 25~250 밖'); if (Object.keys(L).length < Math.round(11 / 13 * total)) return no('읽은 유도가 모자람', hr);
    const h = 100, F = {}; for (const k in L) F[k] = filtfilt(LP, L[k]); pk = pk.filter(p => h + 25 <= p && p < 5000 - h - 25); if (pk.length < 3) return no('평균 낼 박동이 모자람', hr);
    const T = grad(F.R), med = P => Float64Array.from({ length: 2 * h }, (_, i) => median(P.map(p => T[p - h + i]))); let ref = med(pk), good;
    for (let t = 0; t < 3; t++) { const rm = ref.reduce((s, v) => s + v, 0) / 200, z = ref.map(v => v - rm), zn = Math.hypot(...z), al = pk.map(p => { let b = [-9, 0]; for (let k = -25; k <= 25; k++) { let s = 0, m = 0, d = 0; for (let i = 0; i < 200; i++) m += T[p + k - h + i]; m /= 200; for (let i = 0; i < 200; i++) { const v = T[p + k - h + i] - m; s += v * z[i]; d += v * v; } const c = s / (Math.sqrt(d) * zn + 1e-12); if (c > b[0]) b = [c, p + k]; } return b; }), lim = Math.max(.5, median(al.map(a => a[0])) - .2); good = al.filter(a => a[0] >= lim).map(a => a[1]); if (good.length < 3) return no('같은 모양 박동이 모자람', hr); ref = med(good); }
    const V = []; for (const [k, , a] of SEG) if (F[k]) { const o = Math.round(a * FS), d = grad(g1(F[k], 3)).map(v => v * FS), b = good.filter(p => p - o - h >= 0 && p - o + h <= d.length).map(p => d.slice(p - o - h, p - o + h)); if (b.length) V.push(b[0].map((_, i) => b.length > 2 ? median(b.map(x => x[i])) : b.reduce((s, x) => s + x[i], 0) / b.length)); } if (V.length < Math.round(8 / 13 * total)) return no('박동이 들어 있는 유도가 모자람', hr);
    const v = V[0].map((_, i) => Math.sqrt(V.reduce((s, x) => s + x[i] * x[i], 0) / V.length)); let c = 0, cm = -1; for (let i = 0; i < 200; i++) if (Math.abs(i - h) < 45 && v[i] > cm) { cm = v[i]; c = i; } const n0 = pct64(v, 20);
    const edge = (st, fr) => { const th = n0 + fr * (v[c] - n0); let i = c, k = 0, last = c; while (i > 0 && i < 199) { i += st; if (v[i] < th) { if (++k >= 6) return last; } else { k = 0; last = i; } } return null; }, a = edge(-1, .055), b = edge(1, .05); if (a === null || b === null) return no('QRS의 끝을 찾지 못함', hr); const qrs = (b - a) * 2; if (qrs < 40 || qrs > 240) return no('QRS 폭이 40~240 ms 밖', hr);
    return { hr, qrs, why: '', beats: good, h, a, b };
  }
  // 원래 신호 없이 알 수 있는 어긋남 (measure.py의 mismatch)
  function mismatch(leads) {
    const L = {}; for (const [k] of SEG) { const v = leads[k]; let ok = 0; for (const x of v) ok += isFinite(x); if (ok >= .95 * v.length) { const f = fillGaps(v), m = median(f); L[k] = f.map(x => x - m); } } if (['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'R'].some(k => !L[k])) return null;
    const rms = f => { const v = Float64Array.from({ length: 1250 }, (_, i) => f(i)), m = median(v); return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / 1250); }, size = median(Object.values(L).map(v => pct64(v.map(Math.abs), 98)));
    return (rms(i => L.II[i] - L.R[i]) + rms(i => L.I[i] + L.III[i] - L.II[i]) + rms(i => L.aVR[i] + L.aVL[i] + L.aVF[i])) / Math.max(size, .05);
  }
  return { digitize, measure, mismatch, Fail, SEG };
};
var ECGPAPER = ecgpaper();
if (typeof module !== 'undefined') module.exports = ECGPAPER;
