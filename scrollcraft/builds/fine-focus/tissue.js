/* ============================================================================
   tissue.js: a procedural H&E lung section, rendered in WebGL2.

   One world, measured in micrometres. Alveoli are a warped Voronoi field whose
   borders are the septa; some neighbouring alveoli merge into ducts. Septa
   carry capillaries with red cells, flattened type I nuclei, interstitial
   nuclei, type II pneumocytes at their junctions, and alveolar macrophages sit
   in the air spaces. A bronchovascular bundle lives off to one side so the
   low-power view reads as lung, not as a honeycomb.

   Colour is Beer-Lambert: each stain contributes optical density, and the
   lamp is attenuated by the sum. That is why overlaps darken the way real
   sections do instead of painting over each other.

   Three uses:
     renderMacro(w, h)   the whole section as it looks on the glass, once
     findTarget()        GPU-rendered id maps locate a type I nucleus, a type II
                         cell and a macrophage close together for the labels
     view / draw         the eyepiece: field pass into a mip-mapped texture,
                         composite pass adds defocus, chromatic fringe,
                         illumination falloff and the field stop
   ========================================================================== */
(function (global) {
  'use strict';

  var FIELD_FS = [
    '#version 300 es',
    'precision highp float;',
    'precision highp int;',
    'uniform vec2  uRes;',
    'uniform vec2  uCenter;',
    'uniform float uScale;',
    'uniform int   uMode;',
    'uniform int   uSS;',
    'uniform vec4  uStruct[8];',
    'uniform int   uNStruct;',
    'uniform vec2  uSection;',
    'out vec4 outColor;',
    '',
    '#define CELL 158.0',
    'const float INV = 1.0 / 4294967296.0;',
    '',
    'uvec2 pcg2d(uvec2 v){ v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u;',
    '  v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }',
    'uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }',
    'vec2 h22(ivec2 c, uint s){ return vec2(pcg2d(uvec2(c + 40000) ^ uvec2(s * 0x9E3779B9u, s * 0x85EBCA6Bu + 1u))) * INV; }',
    'float h1(uint v){ return float(pcg(v)) * INV; }',
    'uint key2(ivec2 c){ return uint(c.x + 40000) * 73856093u ^ uint(c.y + 40000) * 19349663u; }',
    '',
    'float vnoise(vec2 p, uint s){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); ivec2 c = ivec2(i);',
    '  float a = h22(c, s).x, b = h22(c + ivec2(1, 0), s).x, d = h22(c + ivec2(0, 1), s).x, e = h22(c + ivec2(1, 1), s).x;',
    '  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y); }',
    'float fbm3(vec2 p, uint s){ return 0.5 * vnoise(p, s) + 0.25 * vnoise(p * 2.03 + 17.1, s + 1u) + 0.125 * vnoise(p * 4.11 + 3.7, s + 2u); }',
    '',
    'vec2 warp(vec2 p){ vec2 q = p / 540.0;',
    '  vec2 w = vec2(fbm3(q, 11u), fbm3(q + 31.7, 12u)) - 0.4375;',
    '  vec2 q2 = p / 150.0; vec2 w2 = vec2(vnoise(q2, 21u), vnoise(q2 + 9.3, 22u)) - 0.5;',
    '  vec2 q3 = p / 62.0; vec2 w3 = vec2(vnoise(q3, 23u), vnoise(q3 + 5.1, 24u)) - 0.5;',
    '  return p + w * 120.0 + w2 * 40.0 + w3 * 9.0; }',
    '',
    'vec2 seedOf(ivec2 c){ return vec2(c) + 0.5 + (h22(c, 3u) - 0.5) * 0.84; }',
    'uint pairKey(ivec2 a, ivec2 b){ bool sw = a.x > b.x || (a.x == b.x && a.y > b.y); ivec2 lo = sw ? b : a; ivec2 hi = sw ? a : b;',
    '  return pcg(key2(lo) ^ pcg(key2(hi) + 0x68e31da4u)); }',
    'bool merged(ivec2 a, ivec2 b){ vec2 mid = 0.5 * (seedOf(a) + seedOf(b)) * CELL;',
    '  return h1(pairKey(a, b) ^ 0x5bd1e995u) < 0.12 + 0.34 * smoothstep(0.3, 0.75, vnoise(mid / 820.0, 91u)); }',
    '',
    'float wgt(ivec2 c){ return 0.76 + 0.5 * h22(c, 5u).x; }',
    'struct Vor { float d1; float d2; vec2 mr; ivec2 cA; vec2 r1; ivec2 c1; vec2 r2; ivec2 c2; vec2 u1; vec2 u2; };',
    '// Multiplicatively weighted Voronoi: borders are arcs, cells vary in size.',
    '// Distance to a border is the first-order estimate f / |grad f|.',
    'Vor voronoi(vec2 x){',
    '  ivec2 n = ivec2(floor(x)); vec2 f = fract(x);',
    '  vec2 mr = vec2(0.0); ivec2 mg = ivec2(0); float md = 8.0; float wA = 1.0;',
    '  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {',
    '    ivec2 g = ivec2(i, j); vec2 r = seedOf(n + g) - vec2(n) - f; float w = wgt(n + g); float d = length(r) / w;',
    '    if (d < md) { md = d; mr = r; mg = g; wA = w; } }',
    '  Vor v; v.d1 = 8.0; v.d2 = 8.0; v.mr = mr; v.cA = n + mg; v.r1 = vec2(9.0); v.r2 = vec2(9.0); v.c1 = v.cA; v.c2 = v.cA;',
    '  v.u1 = vec2(1.0, 0.0); v.u2 = vec2(0.0, 1.0);',
    '  float lA = max(length(mr), 1e-4); vec2 gA = mr / (lA * wA);',
    '  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {',
    '    ivec2 cB = n + mg + ivec2(i, j); if (cB == v.cA) continue;',
    '    vec2 r = seedOf(cB) - vec2(n) - f; float wB = wgt(cB); float lB = max(length(r), 1e-4);',
    '    float fv = lB / wB - lA / wA;',
    '    vec2 gr = gA - r / (lB * wB);',
    '    float gl = max(length(gr), 1e-3);',
    '    float d = fv / gl; vec2 u = gr / gl;',
    '    if (d >= v.d2) continue;',
    '    if (merged(v.cA, cB)) continue;',
    '    if (d < v.d1) { v.d2 = v.d1; v.r2 = v.r1; v.c2 = v.c1; v.u2 = v.u1; v.d1 = d; v.r1 = r; v.c1 = cB; v.u1 = u; }',
    '    else if (d < v.d2) { v.d2 = d; v.r2 = r; v.c2 = cB; v.u2 = u; } }',
    '  return v; }',
    '',
    '// Edge frame: (s along the septum, n across it) in micrometres, identical',
    '// from both sides because it is oriented by the cell ids.',
    'vec2 edgeFrame(ivec2 cA, vec2 mr, ivec2 cB, vec2 r, float d){',
    '  vec2 m = 0.5 * (mr + r); vec2 N = normalize(r - mr);',
    '  bool flip = cA.x > cB.x || (cA.x == cB.x && cA.y > cB.y);',
    '  if (flip) N = -N;',
    '  vec2 T = vec2(-N.y, N.x);',
    '  return vec2(dot(-m, T) * CELL, (flip ? d : -d) * CELL); }',
    '',
    'float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }',
    'mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }',
    '',
    'struct D { float E; float H; float R; float B; float t1; float t2; float mac; float sec; };',
    '',
    'void rbcEdge(vec2 sn, uint ek, float tH, float aa, inout float rbc, inout float body){',
    '  float cong = h1(ek ^ 0x27d4eb2du);',
    '  float sp = 8.6; float k0 = floor(sn.x / sp);',
    '  for (int i = -1; i <= 1; i++) {',
    '    float k = k0 + float(i); uint kk = pcg(ek + uint(int(k) + 100000) * 2654435761u);',
    '    float run = vnoise(vec2((k + 0.5) * sp / 34.0, float(ek & 4095u) * 0.37), 29u);',
    '    if (run < 0.66 - 0.16 * cong || h1(kk) > 0.62) continue;',
    '    vec2 c = vec2((k + 0.5 + (h1(kk ^ 0xA511E9B3u) - 0.5) * 0.5) * sp, (h1(kk ^ 0x63D83595u) - 0.5) * tH * 0.9);',
    '    vec2 d = rot((h1(kk ^ 0x1B873593u) - 0.5) * 1.6) * (sn - c);',
    '    float asp = mix(0.5, 1.0, h1(kk ^ 0x2C1B3C6Du));',
    '    vec2 rad = vec2(3.75, 3.75 * asp);',
    '    float e = length(d / rad); float sdf = (e - 1.0) * rad.y;',
    '    float m = smoothstep(aa, -aa, sdf);',
    '    float pal = 1.0 - 0.42 * smoothstep(0.62, 0.0, e) * step(0.82, asp);',
    '    rbc = max(rbc, m * pal);',
    '    body = max(body, smoothstep(aa, -aa, sdf - 1.3)); } }',
    '',
    'void nucEdge(vec2 sn, uint ek, float tH, float aa, inout float nuc, inout float rim, inout float t1){',
    '  float sp = 16.0; float k0 = floor(sn.x / sp);',
    '  for (int i = -1; i <= 1; i++) {',
    '    float k = k0 + float(i); uint kk = pcg(ek * 7u + uint(int(k) + 100000) * 0x9E3779B1u);',
    '    if (h1(kk) > 0.68) continue;',
    '    float side = h1(kk ^ 0x01234567u);',
    '    bool typeI = side < 0.62;',
    '    float across = typeI ? (side < 0.31 ? -1.0 : 1.0) * (tH - 0.4) : (side - 0.81) * tH * 0.9;',
    '    vec2 c = vec2((k + 0.5 + (h1(kk ^ 0xBEEFu) - 0.5) * 0.55) * sp, across);',
    '    vec2 d = rot((h1(kk ^ 0xCAFEu) - 0.5) * 0.3) * (sn - c);',
    '    vec2 rad = typeI ? vec2(6.4, 1.7) : (side > 0.86 ? vec2(3.6, 2.6) : vec2(5.2, 2.0));',
    '    rad *= 0.85 + 0.3 * h1(kk ^ 0xF00Du);',
    '    d.y += (typeI ? sign(across) : 0.0) * 0.045 * d.x * d.x / rad.x;',
    '    float e = length(d / rad); float sdf = (e - 1.0) * rad.y;',
    '    float m = smoothstep(aa, -aa, sdf);',
    '    nuc = max(nuc, m); rim = max(rim, m * smoothstep(0.45, 1.0, e));',
    '    if (typeI) t1 = max(t1, smoothstep(0.0, -0.6, sdf)); } }',
    '',
    'D tissue(vec2 p, float aa){',
    '  D o; o.E = 0.0; o.H = 0.0; o.R = 0.0; o.B = 0.0; o.t1 = 0.0; o.t2 = 0.0; o.mac = 0.0; o.sec = 1.0;',
    '  vec2 wp = warp(p);',
    '  // large structures suppress the parenchyma around them',
    '  float paren = 1.0;',
    '  for (int s = 0; s < 8; s++) {',
    '    if (s >= uNStruct) break;',
    '    vec4 S = uStruct[s]; vec2 dv = p - S.xy; float r = length(dv); float R = S.z; int ty = int(S.w + 0.5);',
    '    dv = rot(S.x * 0.001) * dv; dv.x /= 1.22; r = length(dv);',
    '    float outer = ty == 0 ? R * 1.22 + 70.0 : (ty == 1 ? R * 1.28 + 30.0 : R * 1.12 + 14.0);',
    '    if (r > outer + 60.0) continue;',
    '    vec2 dir = dv / max(r, 0.001);',
    '    dir = dv / max(r, 0.001);',
    '    float wob = (vnoise(dir * 1.7 + S.xy * 0.0013, 51u) - 0.5) * 0.3 + (vnoise(dir * 4.1 + 7.0, 52u) - 0.5) * 0.08;',
    '    float Rl = R * (1.0 + wob);',
    '    float arc = atan(dv.y, dv.x) * R;',
    '    float ragged = (vnoise(dir * 5.0 + 11.0, 50u) - 0.5) * 60.0;',
    '    paren = min(paren, smoothstep(outer - 10.0 + ragged, outer + 16.0 + ragged, r));',
    '    outer += ragged;',
    '    if (ty == 0) {',
    '      float fold = R * 0.085 * abs(sin(atan(dv.y, dv.x) * 9.0 + 2.6 * vnoise(dir * 2.0, 53u)));',
    '      float rl = Rl - fold;',
    '      float epi = smoothstep(rl - aa, rl + aa, r) * smoothstep(rl + 26.0 + aa, rl + 26.0 - aa, r);',
    '      float apical = smoothstep(rl - aa, rl + aa, r) * smoothstep(rl + 4.0 + aa, rl + 4.0 - aa, r);',
    '      float mus = smoothstep(rl + 24.0, rl + 28.0, r) * smoothstep(rl + 62.0, rl + 54.0, r);',
    '      float adv = smoothstep(rl + 54.0, rl + 64.0, r) * smoothstep(outer, outer - 24.0, r);',
    '      float epN = smoothstep(0.42, 0.62, vnoise(vec2(arc / 3.2, r / 3.0), 54u));',
    '      o.H += epi * (0.35 + 1.25 * epN); o.E += epi * 0.32 + apical * 0.55;',
    '      float fib = 0.75 + 0.5 * vnoise(vec2(arc / 9.0, r / 1.6), 55u);',
    '      float coll = smoothstep(0.35, 0.75, vnoise(vec2(arc / 14.0, r / 3.0), 56u));',
    '      o.E += mus * 0.78 * fib + adv * (0.12 + 0.5 * coll);',
    '      o.H += mus * 1.3 * smoothstep(0.74, 0.86, vnoise(vec2(arc / 7.0, r / 1.8), 57u));',
    '      o.H += adv * 1.2 * smoothstep(0.80, 0.9, vnoise(p / 4.5, 58u));',
    '      o.E += smoothstep(rl - 4.0, rl - 30.0, r) * 0.07 * vnoise(p / 30.0, 59u);',
    '    } else {',
    '      float wall = ty == 1 ? 0.17 * R + 6.0 : 0.05 * R + 4.0;',
    '      float iel = smoothstep(Rl - aa, Rl + aa, r) * smoothstep(Rl + 3.5 + aa, Rl + 3.5 - aa, r + 1.6 * sin(arc / 4.0));',
    '      float med = smoothstep(Rl, Rl + 2.0, r) * smoothstep(Rl + wall + 2.0, Rl + wall - 2.0, r);',
    '      float adv = smoothstep(Rl + wall - 2.0, Rl + wall + 4.0, r) * smoothstep(outer, outer - 22.0, r);',
    '      float coll = smoothstep(0.35, 0.75, vnoise(vec2(arc / 14.0, r / 3.0), 62u));',
    '      o.E += iel * 0.95 + med * 0.8 * (0.8 + 0.4 * vnoise(vec2(arc / 10.0, r / 1.5), 61u)) + adv * (0.1 + 0.45 * coll);',
    '      o.H += med * 1.35 * smoothstep(0.74, 0.86, vnoise(vec2(arc / 8.0, r / 1.7), 63u));',
    '      o.H += adv * 1.1 * smoothstep(0.80, 0.9, vnoise(p / 4.5, 64u));',
    '      float lumen = smoothstep(Rl + aa, Rl - aa, r);',
    '      vec2 cOff = (vec2(vnoise(S.xy * 0.01, 68u), vnoise(S.xy * 0.01 + 3.0, 69u)) - 0.5) * R * 0.35;',
    '      vec2 dcl = p - S.xy - cOff; vec2 dcd = dcl / max(length(dcl), 0.001);',
    '      float cr = Rl * (0.62 + 0.22 * vnoise(dcd * 2.2 + S.xy * 0.002, 65u));',
    '      float clot = smoothstep(cr + 2.0, cr - 2.0, length(dcl));',
    '      float cells = smoothstep(0.25, 0.7, vnoise(p / 3.4, 66u));',
    '      o.R += lumen * clot * (0.6 + 0.45 * cells);',
    '      o.E += lumen * clot * 0.12;',
    '      o.E += lumen * (0.04 + 0.05 * vnoise(p / 12.0, 67u));',
    '    }',
    '  }',
    '',
    '  // the parenchyma',
    '  if (paren > 0.001) {',
    '    Vor v = voronoi(wp / CELL);',
    '    float pmod = vnoise(p / 95.0, 31u);',
    '    float dense = smoothstep(0.55, 0.85, fbm3(p / 700.0, 92u) / 0.875);',
    '    pmod += dense * 1.4 + (uMode == 1 ? 1.1 : 0.0);',
    '    uint ek1 = pairKey(v.cA, v.c1), ek2 = pairKey(v.cA, v.c2);',
    '    vec2 f1 = edgeFrame(v.cA, v.mr, v.c1, v.r1, v.d1);',
    '    vec2 f2 = edgeFrame(v.cA, v.mr, v.c2, v.r2, v.d2);',
    '    float tH1 = 2.7 * (0.72 + 0.62 * h1(ek1 ^ 0x9u)) * (0.82 + 0.4 * pmod);',
    '    float tH2 = 2.7 * (0.72 + 0.62 * h1(ek2 ^ 0x9u)) * (0.82 + 0.4 * pmod);',
    '    float w1 = (vnoise(vec2(f1.x / 14.0, float(ek1 & 1023u)), 33u) - 0.5) * 3.0;',
    '    float w2 = (vnoise(vec2(f2.x / 14.0, float(ek2 & 1023u)), 33u) - 0.5) * 3.0;',
    '    tH1 *= 0.75 + 0.5 * vnoise(vec2(f1.x / 26.0, float(ek1 & 511u) + 0.5), 32u);',
    '    tH2 *= 0.75 + 0.5 * vnoise(vec2(f2.x / 26.0, float(ek2 & 511u) + 0.5), 32u);',
    '    float d1 = v.d1 * CELL - tH1 + w1, d2 = v.d2 * CELL - tH2 + w2;',
    '    float dd = smin(d1, d2, 26.0);',
    '    float sept = smoothstep(aa, -aa, dd);',
    '    float rbc = 0.0, body = 0.0;',
    '    vec2 sn1 = vec2(f1.x, f1.y + w1), sn2 = vec2(f2.x, f2.y + w2);',
    '    if (abs(sn1.y) < tH1 + 9.0) rbcEdge(sn1, ek1, tH1, aa, rbc, body);',
    '    if (abs(sn2.y) < tH2 + 9.0) rbcEdge(sn2, ek2, tH2, aa, rbc, body);',
    '    float nuc = 0.0, rim = 0.0, t1 = 0.0;',
    '    if (abs(sn1.y) < tH1 + 6.0) nucEdge(sn1, ek1, tH1, aa, nuc, rim, t1);',
    '    if (abs(sn2.y) < tH2 + 6.0) nucEdge(sn2, ek2, tH2, aa, nuc, rim, t1);',
    '    float tissueM = max(sept, body);',
    '    float capL = clamp(body - rbc * 1.4, 0.0, 1.0);',
    '    float fib = (0.72 + 0.5 * vnoise(vec2(f1.x / 3.5, f1.y / 0.9) + float(ek1 & 255u), 34u)) * (0.85 + 0.3 * vnoise(p / 2.2, 30u));',
    '    fib *= 1.0 - 0.55 * capL;',
    '    float eo = 0.58 * (0.85 + 0.3 * vnoise(p / 260.0, 35u));',
    '    o.E += paren * (tissueM * eo * fib + nuc * 0.25);',
    '    o.H += paren * tissueM * 0.07;',
    '    float chrom = 0.72 + 0.5 * vnoise(p / 0.9, 36u);',
    '    o.H += paren * (nuc * 1.45 * chrom + rim * 0.45);',
    '    o.R += paren * rbc;',
    '    o.t1 = max(o.t1, paren * t1 * (1.0 - smoothstep(0.1, 0.4, rbc)));',
    '',
    '    // type II pneumocyte where the two nearest septa meet',
    '    vec2 N1 = v.u1, N2 = v.u2;',
    '    float det = N1.x * N2.y - N1.y * N2.x;',
    '    if (abs(det) > 0.15 && v.d2 * CELL < 32.0) {',
    '      float b1 = -v.d1, b2 = -v.d2;',
    '      vec2 V = vec2(b1 * N2.y - N1.y * b2, N1.x * b2 - b1 * N2.x) / det;',
    '      uint tk = pcg(pcg(key2(v.cA)) + pcg(key2(v.c1)) + pcg(key2(v.c2)));',
    '      if (h1(tk) < 0.42) {',
    '        uint oa = pcg(key2(v.cA) ^ tk), ob = pcg(key2(v.c1) ^ tk), oc = pcg(key2(v.c2) ^ tk);',
    '        if (oa <= ob && oa <= oc) {',
    '          vec2 into = normalize(N1 + N2);',
    '          vec2 C = (V + into * (10.5 / CELL)) * CELL;',
    '          vec2 dc = (-C);',
    '          float ang = atan(dc.y, dc.x);',
    '          vec2 dl = rot(-atan(into.y, into.x)) * dc;',
    '          float body2 = length(dl / vec2(8.4, 7.6)) - 1.0;',
    '          body2 += 0.06 * (vnoise(vec2(cos(ang), sin(ang)) * 2.0 + float(tk & 63u), 37u) - 0.5);',
    '          float cm = smoothstep(aa, -aa, body2 * 7.6);',
    '          float nr = length(dc - into * 1.4) - 3.6;',
    '          float nm = smoothstep(aa, -aa, nr);',
    '          float vac = smoothstep(0.5, 0.66, vnoise(p / 1.15, 38u));',
    '          float nucleolus = smoothstep(aa + 0.6, -aa, length(dc - into * 0.8 + vec2(0.7, -0.4)) - 0.55);',
    '          float cyto = cm * (1.0 - nm) * (1.0 - 0.75 * vac);',
    '          o.E += paren * cyto * 0.34;',
    '          o.H += paren * (cyto * 0.16 + nm * (1.05 + 0.45 * vnoise(p / 0.8, 39u)) + nucleolus * 0.9 + nm * smoothstep(-1.2, 0.0, nr) * 0.4);',
    '          o.t2 = max(o.t2, paren * cm);',
    '        }',
    '      }',
    '    }',
    '',
    '    // alveolar macrophage in the air space',
    '    uint ck = pcg(key2(v.cA) ^ 0x7F4A7C15u);',
    '    if (h1(ck) < 0.2) {',
    '      vec2 off = (vec2(h1(ck ^ 1u), h1(ck ^ 2u)) - 0.5) * 0.34;',
    '      vec2 dc = -(v.mr + off) * CELL;',
    '      float rr = length(dc); vec2 dir = dc / max(rr, 0.001);',
    '      float R = 12.5 + 5.0 * h1(ck ^ 3u);',
    '      R *= 1.0 + 0.16 * (vnoise(dir * 1.6 + float(ck & 255u), 41u) - 0.5) + 0.05 * (vnoise(dir * 4.0 + 3.0, 42u) - 0.5);',
    '      float cm = smoothstep(aa, -aa, rr - R);',
    '      float a = h1(ck ^ 5u) * 6.2832; vec2 nd = vec2(cos(a), sin(a));',
    '      vec2 nc = dc - nd * R * 0.34;',
    '      vec2 nl = rot(-a) * nc;',
    '      float kid = length(nl / vec2(3.6, 5.0)) - 1.0;',
    '      float notch = 1.0 - length((nl - vec2(3.0, 0.0)) / vec2(1.8, 2.3));',
    '      float nm = smoothstep(0.08, -0.08, max(kid, notch * 0.6)) * cm;',
    '      float gran = vnoise(p / 0.7, 43u);',
    '      float pig = smoothstep(0.64, 0.8, gran) * smoothstep(0.35, 0.65, vnoise(p / 4.0, 44u)) * (0.25 + 0.7 * h1(ck ^ 6u));',
    '      o.E += cm * (0.22 + 0.12 * vnoise(p / 1.6, 45u)) * (1.0 - nm);',
    '      o.H += cm * 0.08 + nm * (1.15 + 0.35 * vnoise(p / 0.8, 46u));',
    '      o.B += cm * pig * (1.0 - nm) * 0.9;',
    '      o.mac = max(o.mac, cm);',
    '    }',
    '  }',
    '',
    '  // a whisper of protein in the air spaces, and uneven staining overall',
    '  o.E += 0.012 + 0.025 * vnoise(p / 60.0, 71u);',
    '  float stain = 0.88 + 0.24 * vnoise(p / 1400.0, 72u);',
    '  o.E *= stain; o.H *= 0.92 + 0.16 * vnoise(p / 1700.0, 73u);',
    '',
    '  if (uMode == 1) {',
    '    // the section outline on the glass',
    '    vec2 q = p / uSection; float r = length(q); vec2 dir = q / max(r, 0.0001);',
    '    float edge = 1.0 + 0.16 * (fbm3(dir * 1.5 + 4.0, 81u) - 0.44) * 2.0 + 0.045 * (vnoise(dir * 7.0, 82u) - 0.5);',
    '    float sdfMm = (r - edge) * min(uSection.x, uSection.y);',
    '    o.sec = smoothstep(aa * 1.2, -aa * 1.2, sdfMm);',
    '    float rimDark = smoothstep(-260.0, 0.0, sdfMm) * o.sec;',
    '    o.E += rimDark * 0.35; o.H += rimDark * 0.12;',
    '  }',
    '  return o; }',
    '',
    'void main(){',
    '  vec3 lamp = vec3(0.992, 0.978, 0.982);',
    '  vec3 odE = vec3(0.19, 0.76, 0.42);',
    '  vec3 odH = vec3(0.80, 1.08, 0.40);',
    '  vec3 odR = vec3(0.12, 1.42, 1.02);',
    '  vec3 odB = vec3(1.05, 1.25, 1.55);',
    '  vec3 acc = vec3(0.0); float sec = 0.0; vec3 ids = vec3(0.0);',
    '  int ss = max(uSS, 1); float sub = uScale / float(ss);',
    '  float aa = max(sub * 0.75, 0.35);',
    '  for (int j = 0; j < 4; j++) { if (j >= ss) break;',
    '    for (int i = 0; i < 4; i++) { if (i >= ss) break;',
    '      vec2 px = gl_FragCoord.xy - 0.5 + (vec2(float(i), float(j)) + 0.5) / float(ss);',
    '      vec2 p = uCenter + (px - 0.5 * uRes) * vec2(1.0, -1.0) * uScale;',
    '      D d = tissue(p, aa);',
    '      vec3 od = d.E * odE + d.H * odH + d.R * odR + d.B * odB;',
    '      acc += lamp * exp(-od * 1.0) * d.sec; sec += d.sec;',
    '      ids = max(ids, vec3(d.t1, d.t2, d.mac));',
    '    } }',
    '  float n = float(ss * ss);',
    '  if (uMode == 2) { outColor = vec4(step(0.5, ids), 1.0); return; }',
    '  outColor = vec4(acc / n, sec / n);',
    '}'
  ].join('\n');

  var COMP_FS = [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D uA;',
    'uniform sampler2D uB;',
    'uniform float uMix;',
    'uniform vec2  uRes;',
    'uniform float uBlur;',
    'uniform float uSeed;',
    'uniform float uZoom;',
    'out vec4 outColor;',
    'vec3 tap(vec2 uv, float lod){ return mix(textureLod(uA, uv, lod).rgb, textureLod(uB, uv, lod).rgb, uMix); }',
    'vec3 blurred(vec2 uv, float rad){',
    '  if (rad < 0.4) return tap(uv, 0.0);',
    '  float lod = clamp(log2(rad * 0.45), 0.0, 6.0);',
    '  vec3 c = tap(uv, lod) * 0.6; float w = 0.6;',
    '  for (int i = 0; i < 14; i++) {',
    '    float fi = float(i); float a = fi * 2.39996 + uSeed; float rr = rad * sqrt((fi + 0.5) / 14.0);',
    '    c += tap(uv + vec2(cos(a), sin(a)) * rr / uRes, lod); w += 1.0; }',
    '  return c / w; }',
    'void main(){',
    '  vec2 uv = 0.5 + (gl_FragCoord.xy / uRes - 0.5) / uZoom;',
    '  vec2 q = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * min(uRes.x, uRes.y));',
    '  float r = length(q);',
    '  float b = uBlur * (1.0 + 0.35 * r * r);',
    '  vec2 radial = q / max(r, 0.001);',
    '  float ca = (0.25 + b * 0.22) * r;',
    '  vec3 col;',
    '  col.r = blurred(uv + radial * ca / uRes, b).r;',
    '  col.g = blurred(uv, b).g;',
    '  col.b = blurred(uv - radial * ca / uRes, b).b;',
    '  // defocus lifts the blacks and flattens the stain a little',
    '  float soft = clamp(uBlur / 14.0, 0.0, 1.0);',
    '  col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))), soft * 0.12) + soft * 0.02;',
    '  col *= 1.0 - 0.07 * r * r;',
    '  col *= mix(0.30, 1.0, smoothstep(1.0, 0.94, r));',
    '  // the eyepiece is not perfectly clean',
    '  float dust = 0.0;',
    '  dust += smoothstep(0.05, 0.0, abs(length(q - vec2(0.38, -0.22)) - 0.05)) * 0.035;',
    '  dust += smoothstep(0.022, 0.0, length(q - vec2(-0.47, 0.31))) * 0.05;',
    '  dust += smoothstep(0.03, 0.0, abs(length(q - vec2(-0.12, -0.56)) - 0.028)) * 0.03;',
    '  col *= 1.0 - dust;',
    '  float a = smoothstep(1.0, 0.988, r);',
    '  vec3 fringe = vec3(0.25, 0.32, 0.55) * smoothstep(0.95, 1.0, r) * a * 0.35;',
    '  col = col + fringe;',
    '  outColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  var VS = '#version 300 es\nin vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error('shader: ' + log);
    }
    return s;
  }
  function program(gl, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    var u = {};
    var n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var info = gl.getActiveUniform(p, i);
      var name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, info.name);
    }
    return { p: p, u: u };
  }

  function create(canvas) {
    var gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true });
    if (!gl) return null;
    var field, comp;
    try {
      field = program(gl, FIELD_FS);
      comp = program(gl, COMP_FS);
    } catch (e) {
      console.warn('[tissue] ' + e.message);
      return null;
    }
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    var structs = new Float32Array(32);
    var nStruct = 0;

    function makeTarget(w, h) {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      var levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
      gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      var fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { tex: t, fb: fb, w: w, h: h };
    }
    function freeTarget(T) {
      if (!T) return;
      gl.deleteTexture(T.tex);
      gl.deleteFramebuffer(T.fb);
    }

    function drawField(target, w, h, center, scale, mode, ss, section) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
      gl.viewport(0, 0, w, h);
      gl.useProgram(field.p);
      gl.uniform2f(field.u.uRes, w, h);
      gl.uniform2f(field.u.uCenter, center[0], center[1]);
      gl.uniform1f(field.u.uScale, scale);
      gl.uniform1i(field.u.uMode, mode);
      gl.uniform1i(field.u.uSS, ss || 1);
      gl.uniform4fv(field.u.uStruct, structs);
      gl.uniform1i(field.u.uNStruct, nStruct);
      gl.uniform2f(field.u.uSection, section ? section[0] : 1, section ? section[1] : 1);
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (target) {
        gl.bindTexture(gl.TEXTURE_2D, target.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    }

    var api = { gl: gl, canvas: canvas, software: false };
    // A software rasteriser (SwiftShader, llvmpipe) runs this shader on the CPU:
    // the page keeps the look but renders the field at a coarser backing size.
    try {
      var dbg = gl.getExtension('WEBGL_debug_renderer_info');
      var rn = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      api.software = /swiftshader|llvmpipe|software|softpipe/i.test(String(rn));
    } catch (e) {}
    var W = 0, H = 0;

    api.setStructures = function (list) {
      structs.fill(0);
      nStruct = Math.min(list.length, 8);
      for (var i = 0; i < nStruct; i++) {
        structs[i * 4] = list[i][0];
        structs[i * 4 + 1] = list[i][1];
        structs[i * 4 + 2] = list[i][2];
        structs[i * 4 + 3] = list[i][3];
      }
    };

    // The whole section, as the glass sees it. Rendered into the default
    // framebuffer at the requested size and copied out by the caller.
    api.renderMacro = function (w, h, umPerPx, section, ss) {
      canvas.width = w; canvas.height = h;
      drawField(null, w, h, [0, 0], umPerPx, 1, ss || 2, section);
      gl.finish();
      var out = document.createElement('canvas');
      out.width = w; out.height = h;
      out.getContext('2d').drawImage(canvas, 0, 0);
      W = 0; H = 0;
      return out;
    };

    // Render an id map at high power and return the pixel buffer.
    api.idMap = function (center, umPerPx, size) {
      var T = makeTarget(size, size);
      drawField(T, size, size, center, umPerPx, 2, 1, null);
      var px = new Uint8Array(size * size * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, px);
      freeTarget(T);
      return px;
    };

    // ---- eyepiece --------------------------------------------------------
    var live = null, lo = null, stills = [], src = null;
    api.resize = function (w, h) {
      w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
      if (w === W && h === H) return false;
      W = w; H = h;
      canvas.width = w; canvas.height = h;
      freeTarget(live); live = makeTarget(w, h);
      freeTarget(lo); lo = makeTarget(Math.ceil(w / 2), Math.ceil(h / 2));
      stills.forEach(freeTarget); stills = [];
      src = live;
      return true;
    };
    // scale is micrometres per canvas pixel; the low target covers the same
    // field at half the resolution, for frames that will be blurred anyway.
    api.renderLive = function (center, scale, low) {
      if (low) { drawField(lo, lo.w, lo.h, center, scale * W / lo.w, 0, 1, null); src = lo; }
      else { drawField(live, W, H, center, scale, 0, 1, null); src = live; }
    };
    api.renderStill = function (i, center, scale) {
      if (!stills[i]) stills[i] = makeTarget(W, H);
      drawField(stills[i], W, H, center, scale, 0, 1, null);
    };
    api.hasStill = function (i) { return !!stills[i]; };
    api.composite = function (blur, a, b, mix, seed, zoom) {
      var A = a == null ? src : stills[a];
      var B = b == null ? A : stills[b];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(comp.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.tex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B.tex);
      gl.uniform1i(comp.u.uA, 0);
      gl.uniform1i(comp.u.uB, 1);
      gl.uniform1f(comp.u.uMix, mix || 0);
      gl.uniform2f(comp.u.uRes, W, H);
      gl.uniform1f(comp.u.uBlur, blur);
      gl.uniform1f(comp.u.uSeed, seed || 0);
      gl.uniform1f(comp.u.uZoom, zoom || 1);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0);
    };
    return api;
  }

  global.Tissue = { create: create };
})(window);
