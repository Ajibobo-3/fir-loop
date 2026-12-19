/*
 * Fir Loop language: one expression, evaluated once per light per frame.
 *
 * Gift links carry other people's code, so nothing here ever reaches eval().
 * Source is tokenised, parsed to a typed tree, then turned into either
 * JavaScript closures (for the browser) or C++ (for a real strip of lights).
 */
(function (root) {
  'use strict';

  const MAX_LENGTH = 400;
  const MAX_NODES = 250;
  const MAX_DEPTH = 40;

  // ---------- shared maths ----------
  const fract = v => v - Math.floor(v);
  const f32 = Math.fround; // match the 32-bit floats on a microcontroller
  const rand = v => fract(f32(f32(Math.sin(f32(f32(f32(v) * f32(12.9898)) + f32(4.1)))) * f32(43758.5453)));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smooth = (lo, hi, v) => {
    const k = clamp((v - lo) / (hi - lo || 1e-6), 0, 1);
    return k * k * (3 - 2 * k);
  };
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const at = (a, b) => rand(a + b * 57);
    const low = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
    const high = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
    return low * (1 - fy) + high * fy;
  }
  function hsl(h, s, l) {
    h = fract(h); s = clamp(s, 0, 1); l = clamp(l, 0, 1);
    const c = s * Math.min(l, 1 - l);
    const f = n => {
      const k = (n + h * 12) % 12;
      return l - c * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return [f(0), f(8), f(4)];
  }
  const white = v => [v, v * 0.86, v * 0.66]; // a plain number means warm white

  // ---------- what a program can use ----------
  const VARS = {
    t: 'seconds since the start',
    i: 'this light’s number',
    n: 'how many lights there are',
    x: 'left to right, −1 to 1',
    y: 'bottom to top, 0 to 1',
    z: 'back to front, −1 to 1',
    a: 'angle round the tree, 0 to 1',
    rnd: 'a fixed random number per light',
    beat: 'jumps to 1 on each beat, then fades',
    hit: 'jumps to 1 on each note, then fades',
    note: 'pitch of the current note, 0 to 1',
  };
  const CONSTS = { pi: Math.PI };

  // name: [argument types, result type, function]. n = number, c = colour
  const FUNCS = {
    sin: ['n', 'n', Math.sin], cos: ['n', 'n', Math.cos],
    abs: ['n', 'n', Math.abs], floor: ['n', 'n', Math.floor],
    fract: ['n', 'n', fract], sqrt: ['n', 'n', v => Math.sqrt(Math.max(0, v))],
    pow: ['nn', 'n', (b, e) => Math.pow(Math.max(0, b), e)],
    min: ['nn', 'n', Math.min], max: ['nn', 'n', Math.max],
    clamp: ['nnn', 'n', clamp], smooth: ['nnn', 'n', smooth],
    rand: ['n', 'n', rand], noise: ['nn', 'n', noise],
    hsl: ['nnn', 'c', hsl], rgb: ['nnn', 'c', (r, g, b) => [r, g, b]],
    mix: ['ccn', 'c', (p, q, k) => p.map((v, j) => v + (q[j] - v) * k)],
  };

  class LangError extends Error {
    constructor(message, pos) { super(message); this.pos = pos; }
  }

  // ---------- tokens ----------
  function tokenize(src) {
    const re = /\s+|(\d+\.?\d*|\.\d+)|([a-zA-Z_]\w*)|(<=|>=|==|!=|&&|\|\||[-+*/%<>?:(),!])|(.)/gsu;
    const out = [];
    for (let m; (m = re.exec(src));) {
      const pos = m.index, text = m[0];
      if (m[1] !== undefined) out.push({ kind: 'num', text, pos });
      else if (m[2]) out.push({ kind: 'id', text, pos });
      else if (m[3]) out.push({ kind: 'op', text, pos });
      else if (m[4]) out.push({ kind: 'bad', text, pos });
    }
    return out;
  }

  // ---------- parser ----------
  const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];

  function parse(src) {
    if (src.length > MAX_LENGTH) throw new LangError(`Keep it under ${MAX_LENGTH} characters`, MAX_LENGTH);
    const toks = tokenize(src);
    let p = 0, nodes = 0, depth = 0;
    const end = { kind: 'end', text: '', pos: src.length };
    const peek = () => toks[p] || end;
    const isOp = text => peek().kind === 'op' && peek().text === text;
    const fail = (msg, tok = peek()) => { throw new LangError(msg, tok.pos); };
    const make = node => { if (++nodes > MAX_NODES) fail('That program is too big'); return node; };
    const expect = text => {
      if (!isOp(text)) fail(peek().kind === 'end' ? `Missing “${text}” at the end` : `Expected “${text}” before “${peek().text}”`);
      p++;
    };
    const toColour = node => node.type === 'c' ? node : make({ op: 'white', type: 'c', args: [node] });
    const needNumber = (node, tok, what) => { if (node.type !== 'n') fail(`${what} needs a number, not a colour`, tok); };

    function ternary() {
      if (++depth > MAX_DEPTH) fail('Too many nested brackets');
      const tok = peek(), cond = binary(0);
      let node = cond;
      if (isOp('?')) {
        p++;
        needNumber(cond, tok, '“?”');
        let yes = ternary();
        expect(':');
        let no = ternary();
        if (yes.type !== no.type) { yes = toColour(yes); no = toColour(no); }
        node = make({ op: '?', type: yes.type, args: [cond, yes, no] });
      }
      depth--;
      return node;
    }

    function binary(level) {
      if (level === LEVELS.length) return unary();
      let left = binary(level + 1);
      while (peek().kind === 'op' && LEVELS[level].includes(peek().text)) {
        const tok = peek(); p++;
        let right = binary(level + 1);
        let type = 'n';
        if (left.type === 'c' || right.type === 'c') {
          type = 'c';
          if (tok.text === '+' || tok.text === '-') { left = toColour(left); right = toColour(right); }
          else if (tok.text === '/') needNumber(right, tok, 'Dividing a colour');
          else if (tok.text !== '*') fail(`“${tok.text}” works on numbers, not colours`, tok);
        }
        left = make({ op: tok.text, type, args: [left, right] });
      }
      return left;
    }

    function unary() {
      if (isOp('-') || isOp('!')) {
        const tok = peek(); p++;
        if (++depth > MAX_DEPTH) fail('Too many signs in a row');
        const arg = unary();
        depth--;
        needNumber(arg, tok, `“${tok.text}”`);
        return make({ op: tok.text === '-' ? 'neg' : '!', type: 'n', args: [arg] });
      }
      return atom();
    }

    function atom() {
      const tok = peek();
      if (tok.kind === 'end') fail(src.trim() ? 'It stops too early. Something should follow' : 'Type a line of code to light the tree');
      if (tok.kind === 'bad') fail(`“${tok.text}” isn’t part of the language`);
      p++;
      if (tok.kind === 'num') return make({ op: 'num', type: 'n', value: parseFloat(tok.text) });
      if (tok.text === '(') { const node = ternary(); expect(')'); return node; }
      if (tok.kind !== 'id') fail(`Didn’t expect “${tok.text}” here`, tok);
      if (isOp('(')) {
        if (!Object.hasOwn(FUNCS, tok.text)) fail(`There’s no function called “${tok.text}”`, tok);
        p++;
        const [sig, type] = FUNCS[tok.text], args = [];
        if (!isOp(')')) for (;;) {
          args.push(ternary());
          if (!isOp(',')) break;
          p++;
        }
        expect(')');
        if (args.length !== sig.length) fail(`${tok.text}() takes ${sig.length} value${sig.length > 1 ? 's' : ''}, and this has ${args.length}`, tok);
        const typed = args.map((arg, j) => {
          if (sig[j] === 'c') return toColour(arg);
          needNumber(arg, tok, `${tok.text}()`);
          return arg;
        });
        return make({ op: 'call', name: tok.text, type, args: typed });
      }
      if (Object.hasOwn(VARS, tok.text)) return make({ op: 'var', name: tok.text, type: 'n' });
      if (Object.hasOwn(CONSTS, tok.text)) return make({ op: 'num', type: 'n', value: CONSTS[tok.text] });
      if (Object.hasOwn(FUNCS, tok.text)) fail(`${tok.text} needs brackets, like ${tok.text}(…)`, tok);
      return fail(`There’s nothing called “${tok.text}”`, tok);
    }

    const tree = ternary();
    if (peek().kind !== 'end') fail(`Didn’t expect “${peek().text}” here`);
    return toColour(tree);
  }

  // ---------- target 1: closures ----------
  const NUM_OPS = {
    '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b,
    '/': (a, b) => (b === 0 ? 0 : a / b), '%': (a, b) => (b === 0 ? 0 : a - b * Math.floor(a / b)),
    '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b),
    '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b),
    '&&': (a, b) => +(!!a && !!b), '||': (a, b) => +(!!a || !!b),
  };

  function toClosure(node) {
    if (node.op === 'num') { const v = node.value; return () => v; }
    if (node.op === 'var') { const k = node.name; return e => e[k]; }
    const f = node.args.map(toClosure), [A, B, D] = f;
    switch (node.op) {
      case 'white': return e => white(A(e));
      case 'neg': return e => -A(e);
      case '!': return e => +!A(e);
      case '?': return e => (A(e) ? B(e) : D(e));
      case 'call': {
        const fn = FUNCS[node.name][2];
        if (f.length === 1) return e => fn(A(e));
        if (f.length === 2) return e => fn(A(e), B(e));
        return e => fn(A(e), B(e), D(e));
      }
    }
    const op = NUM_OPS[node.op];
    if (node.type === 'n') return e => op(A(e), B(e));
    const ca = node.args[0].type === 'c', cb = node.args[1].type === 'c';
    if (ca && cb) return e => { const p = A(e), q = B(e); return [op(p[0], q[0]), op(p[1], q[1]), op(p[2], q[2])]; };
    if (ca) return e => { const p = A(e), k = B(e); return [op(p[0], k), op(p[1], k), op(p[2], k)]; };
    return e => { const k = A(e), q = B(e); return [op(k, q[0]), op(k, q[1]), op(k, q[2])]; };
  }

  /** Compile source to a function (env) => [r, g, b]. Throws LangError. */
  const compile = src => toClosure(parse(src));

  // ---------- target 2: C++ ----------
  function toCpp(node) {
    if (node.op === 'num') {
      const s = String(+node.value.toFixed(6));
      return (s.includes('.') ? s : s + '.0') + 'f';
    }
    if (node.op === 'var') return node.name;
    const [A, B, D] = node.args.map(toCpp);
    switch (node.op) {
      case 'white': return `warm(${A})`;
      case 'neg': return `(-${A})`;
      case '!': return `(${A} == 0 ? 1.0f : 0.0f)`;
      case '?': return `(${A} != 0 ? ${B} : ${D})`;
      case '%': return `f_mod(${A}, ${B})`;
      case '&&': case '||': return `((${A} != 0 ${node.op} ${B} != 0) ? 1.0f : 0.0f)`;
      case '<': case '>': case '<=': case '>=': case '==': case '!=': return `(${A} ${node.op} ${B} ? 1.0f : 0.0f)`;
      case 'call': return `f_${node.name}(${node.args.map(toCpp).join(', ')})`;
      case '/': return node.type === 'c' ? `(${A} * f_div(1.0f, ${B}))` : `f_div(${A}, ${B})`;
    }
    return `(${A} ${node.op} ${B})`;
  }

  /** The same program as a complete FastLED sketch for an ESP32 or Arduino. */
  function toSketch(src) {
    const body = toCpp(parse(src));
    return `// Made with Fir Loop
// ${src.replace(/\s+/g, ' ').replace(/\\/g, '')}
//
// Needs the FastLED library. Wind the lights in a spiral from the
// bottom of the tree to the top, then set the four values below.
#include <FastLED.h>

#define LED_PIN 5
#define NUM_LEDS 200
#define TURNS 14          // times the string goes round the tree
#define MAX_MILLIAMPS 2000 // what your 5 V power supply can give

CRGB leds[NUM_LEDS];

struct Col { float r, g, b; };
Col operator+(Col p, Col q) { return {p.r + q.r, p.g + q.g, p.b + q.b}; }
Col operator-(Col p, Col q) { return {p.r - q.r, p.g - q.g, p.b - q.b}; }
Col operator*(Col p, Col q) { return {p.r * q.r, p.g * q.g, p.b * q.b}; }
Col operator*(Col p, float k) { return {p.r * k, p.g * k, p.b * k}; }
Col operator*(float k, Col p) { return p * k; }

float f_sin(float v) { return sinf(v); }
float f_cos(float v) { return cosf(v); }
float f_abs(float v) { return fabsf(v); }
float f_floor(float v) { return floorf(v); }
float f_fract(float v) { return v - floorf(v); }
float f_sqrt(float v) { return v > 0 ? sqrtf(v) : 0; }
float f_pow(float v, float e) { return powf(v > 0 ? v : 0, e); }
float f_min(float p, float q) { return p < q ? p : q; }
float f_max(float p, float q) { return p > q ? p : q; }
float f_div(float p, float q) { return q == 0 ? 0 : p / q; }
float f_mod(float p, float q) { return q == 0 ? 0 : p - q * floorf(p / q); }
float f_clamp(float v, float lo, float hi) { return f_min(hi, f_max(lo, v)); }
float f_smooth(float lo, float hi, float v) {
  float k = f_clamp(f_div(v - lo, hi - lo), 0, 1);
  return k * k * (3 - 2 * k);
}
float f_rand(float v) { return f_fract(sinf(v * 12.9898f + 4.1f) * 43758.5453f); }
float f_noise(float px, float py) {
  float ix = floorf(px), iy = floorf(py), fx = px - ix, fy = py - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  float lo = f_rand(ix + iy * 57) * (1 - fx) + f_rand(ix + 1 + iy * 57) * fx;
  float hi = f_rand(ix + (iy + 1) * 57) * (1 - fx) + f_rand(ix + 1 + (iy + 1) * 57) * fx;
  return lo * (1 - fy) + hi * fy;
}
Col f_rgb(float r, float g, float b) { return {r, g, b}; }
float hslPart(float k, float h, float s, float l) {
  k = f_mod(k + h * 12, 12);
  return l - s * f_min(l, 1 - l) * f_max(-1, f_min(f_min(k - 3, 9 - k), 1));
}
Col f_hsl(float h, float s, float l) {
  h = f_fract(h); s = f_clamp(s, 0, 1); l = f_clamp(l, 0, 1);
  return {hslPart(0, h, s, l), hslPart(8, h, s, l), hslPart(4, h, s, l)};
}
Col f_mix(Col p, Col q, float k) { return p + (q - p) * k; }
Col warm(float v) { return {v, v * 0.86f, v * 0.66f}; }

Col light(float i, float n, float t, float x, float y, float z, float a,
          float rnd, float beat, float hit, float note) {
  return ${body};
}

uint8_t level(float v) { // gamma-corrected, so colours match the screen
  v = f_clamp(v, 0, 1);
  return (uint8_t)(v * v * 255);
}

void setup() {
  FastLED.addLeds<WS2812B, LED_PIN, GRB>(leds, NUM_LEDS);
  FastLED.setMaxPowerInVoltsAndMilliamps(5, MAX_MILLIAMPS);
}

void loop() {
  float t = millis() / 1000.0f;
  float beat = expf(-5 * f_fract(t * 100 / 60)); // a steady 100 beats a minute
  for (int i = 0; i < NUM_LEDS; i++) {
    float y = 1 - sqrtf(1 - (float)i / (NUM_LEDS - 1));
    float a = f_fract(y * TURNS);
    float x = sinf(a * 6.28318f) * (1 - y), z = cosf(a * 6.28318f) * (1 - y);
    Col c = light(i, NUM_LEDS, t, x, y, z, a, f_rand(i), beat, beat, 0.5f);
    leds[i] = CRGB(level(c.r), level(c.g), level(c.b));
  }
  FastLED.show();
}
`;
  }

  const api = { compile, toSketch, tokenize, rand, VARS, CONSTS, FUNCS, MAX_LENGTH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Lang = api;
})(typeof self !== 'undefined' ? self : globalThis);
