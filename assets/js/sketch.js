/*! Circuit Bench: runs Arduino sketches inside a circuit simulation
 *  A sketch is translated into a resumable program. Integers behave as on an Uno (int has 16 bits).
 *  Only names, numbers and strings that this parser has recognised reach the translated program.
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  class SketchError extends CB.CircuitError { constructor(msg, line) { super(line ? `Line ${line}: ${msg}` : msg); this.line = line || 0; this.plain = msg; } }
  CB.SketchError = SketchError;

  /* ----------------------------------------------------------- tokens */
  const LIBS = ['Servo.h', 'LiquidCrystal.h', 'Arduino.h', 'math.h', 'stdlib.h'];
  function lex(src) {
    const out = [], defs = Object.create(null); let i = 0, line = 1, bol = true; const n = src.length;
    const push = (k, v, extra) => out.push(Object.assign({ k, v, line }, extra));
    while (i < n) {
      const c = src[i];
      if (c === '\n') { line++; i++; bol = true; continue; } if (/\s/.test(c)) { i++; continue; }
      if (src.startsWith('//', i)) { while (i < n && src[i] !== '\n') i++; continue; }
      if (src.startsWith('/*', i)) { const j = src.indexOf('*/', i + 2); if (j < 0) throw new SketchError('This comment is never closed. Add */', line); line += src.slice(i, j).split('\n').length - 1; i = j + 2; continue; }
      if (c === '#' && bol) {
        let j = src.indexOf('\n', i); if (j < 0) j = n; const t = src.slice(i, j).replace(/\/\/.*$/, '').trim(); let m;
        if ((m = t.match(/^#\s*include\s*[<"]([^>"]+)[>"]/))) { if (!LIBS.includes(m[1])) throw new SketchError(`The library ${m[1]} is not available here. Servo.h and LiquidCrystal.h are.`, line); }
        else if ((m = t.match(/^#\s*define\s+([A-Za-z_]\w*)(\()?\s*(.*)$/))) { if (m[2]) throw new SketchError('#define with parameters is not supported. Write a function instead.', line); const l = line; defs[m[1]] = m[3] ? lex(m[3]).toks.map(q => Object.assign(q, { line: l })) : []; }
        else throw new SketchError(`"${t.split(/\s/)[0]}" is not supported. #define and #include are.`, line);
        i = j; continue;
      }
      bol = false; let m; const rest = src.slice(i, i + 64);
      if ((m = rest.match(/^0[xX][0-9a-fA-F]+|^0[bB][01]+|^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/))) {
        let s = m[0]; i += s.length; const suf = src.slice(i).match(/^[uUlLfF]*/)[0]; i += suf.length; const fl = !/^0[xXbB]/.test(s) && (/[.eE]/.test(s) || /[fF]/.test(suf)); if (/^0\d+$/.test(s)) s = '0o' + s.slice(1); const v = Number(s);
        if (!isFinite(v)) throw new SketchError(`"${m[0]}" is not a valid number.`, line); push('num', v, { t: fl ? 'f' : /[uU]/.test(suf) ? (/[lL]/.test(suf) || v > 65535 ? 'U' : 'u') : /[lL]/.test(suf) || v > 32767 ? (v > 2147483647 ? 'U' : 'l') : 'i' }); if (/^[A-Za-z_]/.test(src.slice(i))) throw new SketchError(`"${m[0]}${src.slice(i).match(/^\w+/)[0]}" is not a valid number or name.`, line); continue;
      }
      if (/[A-Za-z_]/.test(c)) { m = src.slice(i).match(/^\w+/)[0]; i += m.length; push('id', m); continue; }
      if (c === '"' || c === "'") {
        let s = '', j = i + 1; while (j < n && src[j] !== c) { if (src[j] === '\n') break; if (src[j] === '\\') { j++; s += { n: '\n', t: '\t', r: '\r', 0: '\0' }[src[j]] || src[j]; } else s += src[j]; j++; }
        if (src[j] !== c) throw new SketchError(`This text is never closed. Add ${c}`, line); i = j + 1; if (c === "'") { if (s.length !== 1) throw new SketchError("Single quotes hold exactly one character. Use double quotes for text.", line); push('num', s.charCodeAt(0), { t: 'c' }); } else push('str', s); continue;
      }
      m = src.slice(i, i + 3).match(/^(<<=|>>=|\+\+|--|&&|\|\||==|!=|<=|>=|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|<<|>>|::|->|[-+*/%=<>!&|^~?:;,.(){}[\]])/); if (!m) throw new SketchError(`The character ${c} does not belong here.`, line); push('op', m[0]); i += m[0].length;
    }
    return { toks: out, defs, line };
  }
  function expand(toks, defs) {
    const go = (list, off) => list.flatMap(q => q.k === 'id' && defs[q.v] && !off.includes(q.v) ? go(defs[q.v].map(z => Object.assign({}, z, { line: q.line })), off.concat(q.v)) : [q]); return go(toks, []);
  }

  /* ------------------------------------------------------------ types
   * v void, b bool, c char, y byte, i int, u unsigned int, l long, U unsigned long, f float, s text, S Servo, D display; {a: type, n: length} array */
  const table = o => Object.assign(Object.create(null), o);      // no inherited names such as constructor
  const TW = table({ void: 'v', bool: 'b', boolean: 'b', char: 'c', byte: 'y', word: 'u', int: 'i', short: 'i', long: 'l', float: 'f', double: 'f', unsigned: 'u', signed: 'i', String: 's', Servo: 'S', LiquidCrystal: 'D', uint8_t: 'y', int8_t: 'c', uint16_t: 'u', int16_t: 'i', uint32_t: 'U', int32_t: 'l', size_t: 'u' });
  const SIZE = { b: 1, c: 1, y: 1, i: 2, u: 2, l: 4, U: 4, f: 4, s: 6 }, NAME = { v: 'void', b: 'bool', c: 'char', y: 'byte', i: 'int', u: 'unsigned int', l: 'long', U: 'unsigned long', f: 'float', s: 'text', S: 'Servo', D: 'LiquidCrystal' };
  const QUAL = ['const', 'static', 'volatile', 'constexpr', 'extern', 'inline'], NO = ['struct', 'class', 'typedef', 'enum', 'template', 'new', 'delete', 'goto', 'union', 'namespace', 'using', 'auto', 'try', 'throw'];
  const isNum = t => typeof t === 'string' && 'bcyiulUf'.includes(t), prom = t => 'bcy'.includes(t) ? 'i' : t, common = (a, b) => { a = prom(a); b = prom(b); for (const k of 'fUlu') if (a === k || b === k) return k; return 'i'; };
  const wrap = (js, t) => ({ i: `(${js}<<16>>16)`, u: `(${js}&65535)`, l: `(${js}|0)`, U: `(${js}>>>0)`, y: `(${js}&255)`, c: `(${js}<<24>>24)`, b: `(${js}?1:0)`, f: `Math.fround(${js})` }[t]);
  const FITS = { b: 'cyiulU', c: 'il', y: 'iulU', i: 'l', u: 'lU', l: '', U: '', f: '' };
  function conv(e, t, line) {
    if (e.t === t) return e.js; if (typeof e.t !== 'string' || typeof t !== 'string') { if (e.t && t && e.t.a && t.a && e.t.a === t.a) return e.js; throw new SketchError('An array cannot be used here. Pick one element with [ ].', line); }
    if (t === 's') return `m.str(${e.js},"${e.t}")`; if (e.t === 's') throw new SketchError(`Text cannot be stored as ${NAME[t]}. Use .toInt() or .toFloat().`, line); if (e.t === 'v') throw new SketchError('This function does not return a value.', line); if (!isNum(e.t) || !isNum(t)) throw new SketchError(`${NAME[e.t]} cannot be used as ${NAME[t]}.`, line);
    if (t === 'f') return e.js; return FITS[e.t].includes(t) ? e.js : wrap(e.js, t);
  }

  /* --------------------------------------------------------- functions
   * a: argument types ('p' = pin or number as int), r: result, g: may wait */
  const F = table({
    pinMode: { a: 'ii', r: 'v' }, digitalWrite: { a: 'ii', r: 'v', g: 1 }, digitalRead: { a: 'i', r: 'i', g: 1 }, analogRead: { a: 'i', r: 'i', g: 1 }, analogWrite: { a: 'ii', r: 'v', g: 1 }, delay: { a: 'U', r: 'v', g: 1 }, delayMicroseconds: { a: 'U', r: 'v', g: 1 }, millis: { a: '', r: 'U' }, micros: { a: '', r: 'U' },
    map: { a: 'lllll', r: 'l' }, sqrt: { a: 'f', r: 'f' }, pow: { a: 'ff', r: 'f' }, sin: { a: 'f', r: 'f' }, cos: { a: 'f', r: 'f' }, tan: { a: 'f', r: 'f' }, atan: { a: 'f', r: 'f' }, atan2: { a: 'ff', r: 'f' }, asin: { a: 'f', r: 'f' }, acos: { a: 'f', r: 'f' }, exp: { a: 'f', r: 'f' }, log: { a: 'f', r: 'f' }, log10: { a: 'f', r: 'f' }, fabs: { a: 'f', r: 'f' }, floor: { a: 'f', r: 'f' }, ceil: { a: 'f', r: 'f' }, round: { a: 'f', r: 'l' }, isnan: { a: 'f', r: 'b' },
    random: { a: 'll', r: 'l', min: 1 }, randomSeed: { a: 'U', r: 'v' }, tone: { a: 'iUU', r: 'v', min: 2, g: 1 }, noTone: { a: 'i', r: 'v', g: 1 }, pulseIn: { a: 'iiU', r: 'U', min: 2, g: 1 }, digitalPinToInterrupt: { a: 'i', r: 'i' }, detachInterrupt: { a: 'i', r: 'v' }, interrupts: { a: '', r: 'v' }, noInterrupts: { a: '', r: 'v' },
    bitRead: { a: 'Ui', r: 'i' }, lowByte: { a: 'U', r: 'y' }, highByte: { a: 'U', r: 'y' }, bit: { a: 'i', r: 'l' }, shiftOut: { a: 'iiiy', r: 'v', g: 1 }, isDigit: { a: 'i', r: 'b' },
  });
  const CONST = table({ HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, LED_BUILTIN: 13, A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, true: 1, false: 0, CHANGE: 1, FALLING: 2, RISING: 3, DEC: 10, HEX: 16, BIN: 2, OCT: 8, LSBFIRST: 0, MSBFIRST: 1 });
  const STR = table({ length: ['', 'i'], charAt: ['i', 'c'], toInt: ['', 'l'], toFloat: ['', 'f'], indexOf: ['s', 'i'], substring: ['ii', 's', 1], equals: ['s', 'b'], trim: ['', 'v'], toUpperCase: ['', 'v'] });
  const STEP = 'if((m.now+=1e-6)>m.lim)yield;';

  /** translate a sketch. Returns {make(m) → generator, uses: Set of function names} */
  function compile(src) {
    const L = lex(String(src)), T = expand(L.toks, L.defs), uses = new Set(); let p = 0, temps = 0, fn = null, loops = 0, switches = 0; const EOF = { k: 'eof', v: '', line: L.line };
    const at = (o = 0) => T[p + o] || EOF, is = v => at().v === v && at().k !== 'str', prev = () => T[p - 1] || at();
    const bad = (msg, line) => { throw new SketchError(msg, line || at().line); };
    const eat = (v, why) => { if (!is(v)) { const a = at(); if (v === ';' || v === ')') bad(`A ${v} is missing${why || ''}${v === ';' ? ' at the end of this line' : ''}.`, prev().line); bad(a.k === 'eof' ? `The sketch ends too early: ${v} is missing.` : `Expected ${v} but found ${a.v}.`); } p++; };
    const opt = v => is(v) ? (p++, true) : false, name = () => { const a = at(); if (a.k !== 'id') bad(`A name is expected here, not ${a.v || 'the end of the sketch'}.`); if (TW[a.v] || NO.includes(a.v)) bad(`${a.v} cannot be used as a name.`); p++; return a.v; };
    const tmp = () => 'T' + temps++;
    const isType = (o = 0) => at(o).k === 'id' && (TW[at(o).v] !== undefined || QUAL.includes(at(o).v));
    function type() {
      let base = null, uns = false, lng = 0, q = {}; for (;;) { const a = at(); if (a.k !== 'id') break; if (QUAL.includes(a.v)) { q[a.v] = true; p++; continue; } if (NO.includes(a.v)) bad(`${a.v} is not supported in this simulator.`); if (TW[a.v] === undefined) break; if (a.v === 'unsigned') uns = true; else if (a.v === 'long') lng++; else if (a.v !== 'signed') { if (base) break; base = TW[a.v]; } else base = base || 'i'; p++; }
      let t = lng ? (base === 'f' ? 'f' : uns ? 'U' : 'l') : uns ? (base === 'c' ? 'y' : 'u') : base; if (!t) { if (q.const) t = 'i'; else bad('A type such as int is expected here.'); } return { t, q };
    }
    /* names */
    const fns = Object.create(null); let scope = Object.create(null); const G = scope;
    const declare = (n, t, q, js) => { if (Object.prototype.hasOwnProperty.call(scope, n)) bad(`${n} is declared twice.`, prev().line); return (scope[n] = { t, js: js || '$' + n, k: q && q.const }); };
    const look = (n, line) => { if (scope[n]) return scope[n]; if (fns[n]) bad(`${n} is a function. Add ( ) to call it.`, line); const near = Object.keys(F).concat(Object.keys(fns), Object.keys(CONST), (() => { const a = []; for (const k in scope) a.push(k); return a; })()).find(k => k.toLowerCase() === n.toLowerCase()); bad(near ? `${n} is not known. Did you mean ${near}?` : `${n} is not declared.`, line); };
    /* first pass: function headers, so that functions can be called before they are written */
    { let d = 0; const open = []; for (let i = 0; i < T.length; i++) { const v = T[i].k === 'op' ? T[i].v : ''; if (v === '{') { d++; open.push(T[i].line); } else if (v === '}') { d--; open.pop(); } else if (d === 0 && T[i].k === 'id' && T[i + 1] && T[i + 1].v === '(' && i > 0 && T[i - 1].k === 'id' && TW[T[i - 1].v] && !TW[T[i].v]) {
      const keep = p; let j = i - 1; while (j > 0 && T[j - 1].k === 'id' && (TW[T[j - 1].v] || QUAL.includes(T[j - 1].v))) j--; p = j; const r = type().t; p = i + 2; const a = []; while (!is(')') && p < T.length) { if (is('void') && at(1).v === ')') { p++; break; } if (!isType()) { a.length = 0; a.bad = true; break; } const y = type(); if (is('&') || is('*')) bad('Pointers and references are not supported. Use a global variable.'); if (at().k === 'id') p++; let t = y.t; while (opt('[')) { if (!is(']')) p++; eat(']'); t = { a: t }; } a.push(t); if (!opt(',')) break; }
      if (!a.bad && is(')') && at(1).v === '{') { if (fns[T[i].v]) bad(`The function ${T[i].v} is written twice.`, T[i].line); fns[T[i].v] = { r, a, line: T[i].line }; } p = keep; } }
      if (open.length) bad(`The { from line ${open[open.length - 1]} is never closed. Add a }.`, open[open.length - 1]); }
    if (!fns.setup) bad('The function void setup() is missing.', 1); if (!fns.loop) bad('The function void loop() is missing.', 1);

    /* ----------------------------------------------------- expressions */
    const num = (e, line) => { if (!isNum(e.t)) bad(typeof e.t !== 'string' ? 'An array cannot be used in a calculation. Pick one element with [ ].' : e.t === 'v' ? 'This function does not return a value.' : `${NAME[e.t]} cannot be used in a calculation.`, line); return e; };
    const truth = (e, line) => { if (e.t === 's') bad('Text cannot be used as a condition.', line); return num(e, line).js; };
    function bin(o, a, b, line) {
      if (a.t === 's' || b.t === 's') { if (o === '+') return { js: `(${conv(a, 's', line)}+${conv(b, 's', line)})`, t: 's' }; if ((o === '==' || o === '!=') && a.t === b.t) return { js: `(${a.js}${o}=${b.js}?1:0)`, t: 'b' }; bad(`Text cannot be used with ${o}.`, line); }
      num(a, line); num(b, line); if (o === '&&' || o === '||') return { js: `((${a.js})${o}(${b.js})?1:0)`, t: 'b' };
      if (o === '<<' || o === '>>') { const t = prom(a.t); if (t === 'f') bad(`${o} needs whole numbers.`, line); return { js: wrap(`(${a.js}${o === '>>' && t === 'U' ? '>>>' : o}${b.js})`, t), t }; }
      const t = common(a.t, b.t), x = conv(a, t, line), y = conv(b, t, line);
      if (/^(==|!=|<|>|<=|>=)$/.test(o)) return { js: `(${x}${o === '==' ? '===' : o === '!=' ? '!==' : o}${y}?1:0)`, t: 'b' };
      if (t === 'f') { if (/[%&|^]/.test(o)) bad(`${o} needs whole numbers. ${o === '%' ? 'Convert with int( ).' : ''}`, line); return { js: o === '/' ? `(${x}/${y})` : `(${x}${o}${y})`, t }; }
      if (o === '/') return { js: wrap(`m.div(${x},${y},${line})`, t), t }; if (o === '%') return { js: wrap(`m.mod(${x},${y},${line})`, t), t }; if (o === '*') return { js: wrap(t === 'i' ? `(${x}*${y})` : `Math.imul(${x},${y})`, t), t }; return { js: wrap(`(${x}${o}${y})`, t), t };
    }
    const PREC = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    const level = k => { if (k === PREC.length) return unary(); let a = level(k + 1); while (at().k === 'op' && PREC[k].includes(at().v)) { const o = at(); p++; a = bin(o.v, a, level(k + 1), o.line); } return a; };
    function expr() {
      const line = at().line, a = level(0);
      if (is('?')) { p++; const b = expr(); eat(':'); const c = expr(), t = b.t === c.t ? b.t : b.t === 's' || c.t === 's' ? 's' : common(num(b, line).t, num(c, line).t); return { js: `(${truth(a, line)}?${conv(b, t, line)}:${conv(c, t, line)})`, t }; }
      if (at().k === 'op' && /^(=|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|<<=|>>=)$/.test(at().v)) {
        const o = at().v; p++; if (!a.lv) bad(a.con ? `${a.con} is a constant and cannot be changed.` : 'The left side of = must be a variable. Use == to compare.', line); if (typeof a.t !== 'string') bad('A whole array cannot be assigned. Change its elements one by one.', line); const b = expr();
        if (o === '=') return { js: `(${a.pre || ''}${a.lv}=${conv(b, a.t, line)})`, t: a.t }; const r = bin(o.slice(0, -1), { js: a.lv, t: a.t }, b, line); return { js: `(${a.pre || ''}${a.lv}=${conv(r, a.t, line)})`, t: a.t };
      }
      return a;
    }
    const inc = (a, o, post, line) => { if (!a.lv) bad(a.con ? `${a.con} is a constant and cannot be changed.` : `${o} needs a variable.`, line); num(a, line); const r = conv(bin(o[0], { js: a.lv, t: a.t }, { js: '1', t: 'i' }, line), a.t, line); if (!post) return { js: `(${a.pre || ''}${a.lv}=${r})`, t: a.t }; const t = tmp(); return { js: `(${a.pre || ''}${t}=${a.lv},${a.lv}=${r},${t})`, t: a.t }; };
    function unary() {
      const a = at(); if (a.k === 'op') {
        if (a.v === '!') { p++; return { js: `(${truth(unary(), a.line)}?0:1)`, t: 'b' }; } if (a.v === '-') { p++; const e = num(unary(), a.line), t = prom(e.t); return { js: t === 'f' ? `(-${e.js})` : wrap(`(-${e.js})`, t), t }; } if (a.v === '+') { p++; return num(unary(), a.line); } if (a.v === '~') { p++; const e = num(unary(), a.line), t = prom(e.t); return { js: wrap(`(~${e.js})`, t), t }; }
        if (a.v === '++' || a.v === '--') { p++; return inc(unary(), a.v, false, a.line); } if (a.v === '&' || a.v === '*') bad('Pointers are not supported.'); if (a.v === '(' && isType(1)) { p++; const t = type().t; eat(')'); const e = unary(); return { js: conv(e, t, a.line), t }; }
      }
      let e = primary(); while (at().k === 'op') { const o = at(); if (o.v === '[') { p++; if (e.t === 's') { const i = num(expr(), o.line); eat(']'); e = { js: `m.ch(${e.js},${i.js})`, t: 'c' }; continue; } if (!e.t || !e.t.a) bad('[ ] works on arrays only.', o.line); const i = num(expr(), o.line); eat(']'); const x = tmp(), y = tmp(), base = `${y}=${e.js},${x}=m.ix(${y},${conv(i, 'l', o.line)},${o.line})`; e = { js: `(${base},${y}[${x}])`, t: e.t.a, lv: `${y}[${x}]`, pre: base + ',' }; } else if (o.v === '++' || o.v === '--') { p++; e = inc(e, o.v, true, o.line); } else if (o.v === '.') { p++; e = method(e, name(), o.line); } else break; }
      return e;
    }
    const args = () => { const r = []; eat('('); while (!is(')')) { if (at().k === 'eof') eat(')'); r.push(expr()); if (!opt(',')) break; } eat(')', ' after the arguments'); return r; };
    function method(e, n, line) {
      const a = args();
      if (e.t === 's') { const q = STR[n]; if (!q) bad(`Text has no function .${n}().`, line); if (a.length > q[0].length || a.length < (q[2] || q[0].length)) bad(`.${n}() needs ${vals(q[0].length)}.`, line); if (q[1] === 'v') { if (!e.lv) bad(`.${n}() needs a variable.`, line); return { js: `(${e.lv}=m.s_${n}(${e.lv}))`, t: 'v' }; } return { js: `m.s_${n}(${[e.js, ...a.map((x, i) => conv(x, q[0][i], line))].join(',')})`, t: q[1] }; }
      if (e.t === 'S') { uses.add('Servo'); const q = table({ attach: ['iii', 'i', 1], write: ['i', 'v'], writeMicroseconds: ['i', 'v'], read: ['', 'i'], detach: ['', 'v'], attached: ['', 'b'] })[n]; if (!q) bad(`Servo has no function .${n}().`, line); if (a.length > q[0].length || a.length < (q[2] || q[0].length)) bad(`.${n}() needs ${vals(q[2] || q[0].length)}.`, line); return { js: `${e.js}.${n}(${a.map((x, i) => conv(x, q[0][i], line)).join(',')})`, t: q[1] }; }
      if (e.t === 'D') {
        uses.add('LiquidCrystal'); if (n === 'print' || n === 'write') { if (a.length < 1 || a.length > 2) bad(`.${n}() needs something to show.`, line); if (typeof a[0].t !== 'string' || a[0].t === 'v') bad(`This cannot be shown on the display.`, line); return { js: `(yield* ${e.js}.text(${n === 'write' && a[0].t !== 's' ? `String.fromCharCode(${num(a[0], line).js}&255)` : `m.str(${a[0].js},"${a[0].t}"${a[1] ? ',' + num(a[1], line).js : ''})`}))`, t: 'v' }; }
        const q = table({ begin: 'iii', setCursor: 'ii', clear: '', home: '', display: '', noDisplay: '', cursor: '', noCursor: '', blink: '', noBlink: '', scrollDisplayLeft: '', scrollDisplayRight: '' })[n], min = n === 'begin' ? 2 : q && q.length; if (q === undefined) bad(`LiquidCrystal has no function .${n}() here.`, line); if (a.length > q.length || a.length < min) bad(`.${n}() needs ${vals(min)}.`, line); return { js: `(yield* ${e.js}.${n}(${a.map((x, i) => conv(x, q[i], line)).join(',')}))`, t: 'v' };
      }
      bad(`.${n}() cannot be used on ${typeof e.t === 'string' ? NAME[e.t] : 'an array'}.`, line);
    }
    function serial(line) {
      eat('.'); const n = name(); const a = args(); uses.add('Serial'); if (n === 'begin') return { js: `m.begin(${a[0] ? num(a[0], line).js : 0})`, t: 'v' }; if (n === 'end' || n === 'flush') return { js: '0', t: 'v' }; if (n === 'setTimeout') return { js: `m.setTimeout(${a[0] ? num(a[0], line).js : 1000})`, t: 'v' };
      if (n === 'available' || n === 'read' || n === 'peek') return { js: `m.rx_${n}()`, t: 'i' }; if (n === 'parseInt' || n === 'parseFloat') return { js: `(yield* m.rx_num(${n === 'parseInt' ? 0 : 1}))`, t: n === 'parseInt' ? 'l' : 'f' }; if (n === 'readString') return { js: '(yield* m.rx_str(-1))', t: 's' }; if (n === 'readStringUntil') { if (a.length !== 1) bad("Serial.readStringUntil() needs 1 value, for example '\\n'.", line); return { js: `(yield* m.rx_str(${num(a[0], line).js}))`, t: 's' }; } if (n === 'print' || n === 'println' || n === 'write') { if (!a.length && n !== 'println') bad(`Serial.${n}() needs something to print.`, line); if (a[0] && typeof a[0].t !== 'string') bad('An array cannot be printed. Print its elements one by one.', line); if (a[0] && a[0].t === 'v') bad('This function does not return a value.', line); const s = a[0] ? (n === 'write' && a[0].t !== 's' ? `String.fromCharCode(${a[0].js})` : `m.str(${a[0].js},"${a[0].t}"${a[1] ? ',' + num(a[1], line).js : ''})`) : '""'; return { js: `m.print(${s}${n === 'println' ? '+"\\n"' : ''})`, t: 'v' }; }
      bad(`Serial.${n}() is not available here. The guide lists the functions you can use.`, line);
    }
    function primary() {
      const a = at(), line = a.line; if (a.k === 'num') { p++; return { js: String(a.v), t: a.t }; } if (a.k === 'str') { let s = ''; while (at().k === 'str') { s += at().v; p++; } return { js: JSON.stringify(s).replace(/\u2028|\u2029/g, ' '), t: 's' }; }
      if (is('(')) { p++; const e = expr(); eat(')'); return { js: `(${e.js})`, t: e.t }; }
      if (is('{')) bad('A list in { } is allowed only where an array is declared.');
      if (a.k !== 'id') bad(a.k === 'eof' ? 'The sketch ends too early. A } may be missing.' : `Something is missing before ${a.v}.`);
      if (a.v === 'sizeof') { p++; eat('('); let r; if (isType()) r = String(SIZE[type().t] || 2); else { const e = unary(); r = e.t && e.t.a ? `m.size(${e.js},${SIZE[e.t.a] || 2})` : String(SIZE[e.t] || 2); } eat(')'); return { js: r, t: 'u' }; }
      if (TW[a.v] && at(1).v === '(') { const t = TW[a.v]; p++; eat('('); const e = expr(); let d = null; if (opt(',')) d = expr(); eat(')'); if (t === 's' && d) return { js: `m.str(${e.js},"${e.t}",${num(d, line).js})`, t: 's' }; return { js: conv(e, t, line), t }; }
      if (NO.includes(a.v)) bad(`${a.v} is not supported in this simulator.`); p++;
      if (a.v === 'F' && is('(')) { const r = args(); return r[0]; } if (a.v === 'Serial') return serial(line); if (a.v === 'Math' || a.v === 'Wire' || a.v === 'SPI') bad(`${a.v} is not available here.`, line);
      if (is('(') && !scope[a.v]) {
        const n = a.v; if (n === 'attachInterrupt') { uses.add(n); eat('('); const q = conv(num(expr(), line), 'i', line); eat(','); const f = name(); if (!fns[f]) bad(`${f} is not a function of this sketch.`, line); if (fns[f].a.length) bad(`The interrupt function ${f} must not have parameters.`, line); eat(','); const md = conv(num(expr(), line), 'i', line); eat(')'); return { js: `m.attach(${q},f$${f},${md})`, t: 'v' }; }
        const r = args(); if (fns[n]) { const f = fns[n]; if (r.length !== f.a.length) bad(`${n}() needs ${vals(f.a.length)}, but it gets ${r.length}.`, line); return { js: `(yield* f$${n}(${r.map((x, i) => conv(x, f.a[i], line)).join(',')}))`, t: f.r }; }
        if (n === 'min' || n === 'max') { if (r.length !== 2) bad(`${n}() needs 2 values.`, line); const t = common(num(r[0], line).t, num(r[1], line).t); return { js: `Math.${n}(${conv(r[0], t)},${conv(r[1], t)})`, t }; } if (n === 'abs' || n === 'sq') { if (r.length !== 1) bad(`${n}() needs 1 value.`, line); const t = prom(num(r[0], line).t); return { js: n === 'abs' ? `Math.abs(${r[0].js})` : `m.sq(${r[0].js},"${t}")`, t }; }
        if (n === 'constrain') { if (r.length !== 3) bad('constrain() needs 3 values.', line); r.forEach(x => num(x, line)); const t = common(common(r[0].t, r[1].t), r[2].t); return { js: `m.constrain(${r.map(x => conv(x, t)).join(',')})`, t }; } if (n === 'bitSet' || n === 'bitClear' || n === 'bitWrite') bad(`${n}() is not supported. Use |, & and <<.`, line);
        const f = F[n]; if (!f) { look(n, line); } uses.add(n); if (r.length > f.a.length || r.length < (f.min || f.a.length)) bad(`${n}() needs ${f.min ? f.min + ' or ' : ''}${vals(f.a.length)}, but it gets ${r.length}.`, line); const c = r.map((x, i) => conv(x, f.a[i], line)).join(','); return { js: f.g ? `(yield* m.${n}(${c}))` : `m.${n}(${c})`, t: f.r };
      }
      if (!scope[a.v]) { if (CONST[a.v] !== undefined) return { js: String(CONST[a.v]), t: a.v === 'true' || a.v === 'false' ? 'b' : 'i', con: a.v }; if (a.v === 'PI') return { js: String(Math.PI), t: 'f', con: a.v }; if (a.v === 'TWO_PI') return { js: String(2 * Math.PI), t: 'f', con: a.v }; if (a.v === 'NAN') return { js: 'NaN', t: 'f' }; }
      const s = look(a.v, line); return s.k ? { js: s.js, t: s.t, con: a.v } : { js: s.js, t: s.t, lv: typeof s.t === 'string' && s.t !== 'S' && s.t !== 'D' ? s.js : null };
    }

    /* ------------------------------------------------------ statements */
    const zero = t => t === 's' ? '""' : t === 'S' ? 'm.servo()' : t === 'D' ? 'null' : '0';
    function list(t, dims, line) {                          // { … } of an array
      eat('{'); const r = []; while (!is('}')) { r.push(dims.length > 1 ? list(t, dims.slice(1), line) : conv(expr(), t, line)); if (!opt(',')) break; } eat('}'); const n = dims[0]; if (n !== null && r.length > n) bad(`The list has ${r.length} values, but the array has room for ${n}.`, line); if (n === null) dims[0] = r.length; const el = dims.length > 1 ? `m.arr([${dims.slice(1).join(',')}],${zero(t)})` : zero(t); while (r.length < dims[0]) r.push(el); return `[${r.join(',')}]`;
    }
    function variable(glob) {                               // after the type has been recognised
      const line = at().line, { t, q } = type(); if (t === 'v') bad('A variable cannot have the type void.', line); let out = '';
      do {
        if (is('*') || is('&')) bad(t === 'c' ? 'Use String instead of char*.' : 'Pointers and references are not supported.'); const n = name(); let ty = t, init = null; const dims = [];
        while (opt('[')) { if (is(']')) dims.push(null); else { const e = expr(); let v; if (!/^[-\d+*/()|<>&\s.a-zA-Z,"]*$/.test(e.js)) bad('The size of an array must be a fixed number.', line); const c = Object.values(consts).length ? e.js.replace(/\$\w+/g, z => consts[z] !== undefined ? consts[z] : z) : e.js; v = fixed(c); if (!(v > 0 && v <= 2000)) bad('The size of an array must be a fixed number from 1 to 2000.', line); dims.push(v); } eat(']'); }
        if (dims.length) { if (t === 'D') bad('An array of displays is not supported.', line); if (dims.length > 2) bad('Arrays can have at most two dimensions.', line); if (t === 'c' && dims.length === 1 && is('=') && at(1).k === 'str') { p++; init = expr().js; ty = 's'; } else { if (opt('=')) init = list(t, dims, line); if (dims.includes(null)) bad('Give the array a size or a list of values.', line); if (!init) init = `m.arr([${dims.join(',')}],${zero(t)})`; ty = dims.length > 1 ? { a: { a: t } } : { a: t }; } }
        else if (t === 'D') { if (!is('(')) bad('LiquidCrystal needs its pins, for example LiquidCrystal lcd(12, 11, 5, 4, 3, 2);', line); const r = args(); if (r.length !== 6) bad(`LiquidCrystal needs 6 pins (RS, E, D4, D5, D6, D7), but it gets ${r.length}.`, line); init = `m.lcd(${r.map(x => conv(num(x, line), 'i', line)).join(',')})`; }
        else if (opt('=')) { if (t === 'S') bad('A Servo cannot be assigned.', line); init = conv(expr(), t, line); } else if (is('(') && t !== 'S') { p++; init = conv(expr(), t, line); eat(')'); } else init = zero(t);
        const js = q.static && !glob ? `Z${statics.length}` : '$' + n + (glob ? '' : '_' + ++uid); declare(n, ty, q, js); if (q.const && /^-?[\d.]+$/.test(init)) consts[js] = init;
        if (q.static && !glob) statics.push(`let ${js}=${init};`); else out += `let ${js}=${init};`;
      } while (opt(',')); eat(';'); return out;
    }
    const consts = Object.create(null), statics = []; let uid = 0;
    const fixed = s => { if (!/^[\d+\-*/() |<>&.]*$/.test(s)) return NaN; let i = 0; const S = s.replace(/<<16>>16|\|0|>>>0|&65535/g, ''); const at = () => { while (S[i] === ' ') i++; return S[i]; }; const A = () => { let a = M(); while (at() === '+' || at() === '-') { const o = S[i++], b = M(); a = o === '+' ? a + b : a - b; } return a; }, M = () => { let a = U(); while (at() === '*' || at() === '/') { const o = S[i++], b = U(); a = o === '*' ? a * b : Math.trunc(a / b); } return a; }, U = () => { if (at() === '(') { i++; const a = A(); if (at() === ')') i++; return a; } if (at() === '-') { i++; return -U(); } const m = S.slice(i).match(/^\d+/); if (!m) return NaN; i += m[0].length; return +m[0]; }; const r = A(); return at() === undefined ? r : NaN; };
    const inner = f => { const keep = scope; scope = Object.create(keep); const r = f(); scope = keep; return r; };
    const body = () => is('{') ? block() : inner(() => stmt());
    function block() { const open = at().line; eat('{'); return inner(() => { let s = ''; while (!is('}')) { if (at().k === 'eof') bad(`The { from line ${open} is never closed. Add a }.`, open); s += stmt(); } eat('}'); return `{${s}}`; }); }
    function stmt() {
      const a = at(), line = a.line; if (is('{')) return block(); if (opt(';')) return ''; if (isType() && !(TW[a.v] && at(1).v === '(')) return STEP + variable(false);
      if (a.k === 'id') switch (a.v) {
        case 'if': { p++; eat('('); const c = truth(expr(), line); eat(')', ' after the condition'); if (is(';')) bad('Remove the ; after if ( ). It would end the statement here.', line); const x = body(); let s = `${STEP}if(${c}){${x}}`; if (opt('else')) s += `else{${body()}}`; return s; }
        case 'else': bad('This else has no matching if. Check the { } before it.');
        case 'while': { p++; eat('('); const c = truth(expr(), line); eat(')'); loops++; const b = body(); loops--; return `while(${c}){${STEP}${b}}`; }
        case 'do': { p++; loops++; const b = body(); loops--; if (!opt('while')) bad('while is missing after do { }.'); eat('('); const c = truth(expr(), line); eat(')'); eat(';'); return `do{${STEP}${b}}while(${c});`; }
        case 'for': { p++; eat('('); return inner(() => { let i = ''; if (isType()) i = variable(false); else { if (!is(';')) i = exprs() + ';'; eat(';'); } const c = is(';') ? '1' : truth(expr(), line); eat(';'); const s = is(')') ? '' : exprs(); eat(')', ' after for ( )'); loops++; const b = body(); loops--; return `{${i}for(;${c};${s}){${STEP}${b}}}`; }); }
        case 'switch': { p++; eat('('); const e = num(expr(), line); eat(')'); eat('{'); switches++; const s = inner(() => { let r = ''; while (!is('}')) { if (at().k === 'eof') bad('This switch is never closed. Add a }.', line); if (opt('case')) { const v = num(expr(), line); eat(':'); r += `case ${v.js}:`; } else if (opt('default')) { eat(':'); r += 'default:'; } else { if (!r) bad('A switch starts with case.'); r += stmt(); } } return r; }); eat('}'); switches--; return `${STEP}switch(${e.js}){${s}}`; }
        case 'case': case 'default': bad(`${a.v} belongs inside a switch.`);
        case 'break': p++; eat(';'); if (!loops && !switches) bad('break belongs inside a loop or a switch.', line); return 'break;'; case 'continue': p++; eat(';'); if (!loops) bad('continue belongs inside a loop.', line); return 'continue;';
        case 'return': { p++; if (opt(';')) { if (fn.r !== 'v') bad(`This function must return a value of type ${NAME[fn.r]}.`, line); return 'return;'; } if (fn.r === 'v') bad('A void function cannot return a value.', line); const e = expr(); eat(';'); return `return ${conv(e, fn.r, line)};`; }
      }
      const e = exprs(); eat(';'); return `m.ln=${line};${STEP}${e};`;
    }
    const exprs = () => { const r = []; do { const line = at().line, a = p, e = expr(); if (p - a === 1 && at(-1).k === 'id' && e.t !== 'v') { if (at().k === 'id') bad(`${T[a].v} is not known as a type or command.`, line); } r.push(e.js); } while (opt(',')); return r.join(','); };

    /* ------------------------------------------------------ whole file */
    let globals = '', code = '';
    while (at().k !== 'eof') {
      if (opt(';')) continue; const line = at().line; if (!isType()) { if (is('}')) bad('There is one } too many.'); if (NO.includes(at().v)) bad(`${at().v} is not supported in this simulator.`); bad(at(1).v === '(' ? `Commands must stand inside a function such as setup() or loop(). Or is the type missing before ${at().v}?` : `${at().v} is not expected here, outside every function.`); }
      let j = p; while (T[j] && T[j].k === 'id' && (TW[T[j].v] || QUAL.includes(T[j].v))) j++;
      if (T[j] && T[j].k === 'id' && T[j + 1] && T[j + 1].v === '(' && (fns[T[j].v] || (() => { let k = j + 2; while (T[k] && T[k].v !== ')') k++; return T[k + 1] && T[k + 1].v === ';' && (T[j + 2].v === ')' || TW[T[j + 2].v]); })())) {
        const r = type().t, n = name(); eat('('); const params = []; const proto = !fns[n];
        const res = inner(() => { while (!is(')')) { if (is('void')) { p++; break; } const y = type(), q = at().k === 'id' ? name() : ''; let t = y.t; while (opt('[')) { if (!is(']')) p++; eat(']'); t = { a: t }; } if (q) { const js = '$' + q + '_' + ++uid; declare(q, t, {}, js); params.push(js); } if (!opt(',')) break; } eat(')'); if (opt(';')) return null; if (proto) bad(`The function ${n} could not be read.`, line); if (F[n] || CONST[n] !== undefined) bad(`${n} is already the name of an Arduino function.`, line); fn = { r }; const t0 = temps, b = block(); let t = ''; for (let k = t0; k < temps; k++) t += (t ? ',' : 'let ') + 'T' + k; return `function* f$${n}(${params.join(',')}){${t ? t + ';' : ''}if(++m.depth>200)m.deep();try{${b}}finally{m.depth--}${r !== 'v' ? `return ${zero(r)};` : ''}}`; });
        if (res) code += res;
      } else { const t0 = temps, s = variable(true); let t = ''; for (let k = t0; k < temps; k++) t += (t ? ',' : 'let ') + 'T' + k; globals += (t ? t + ';' : '') + s; }
    }
    const js = `"use strict";return function*(){${globals}${statics.join('')}${code}yield* f$setup();for(;;){${STEP}yield* f$loop();}}`;
    return { make: m => new Function('m', js)(m)(), uses, js };
  }
  const vals = k => k === 1 ? '1 value' : k === 0 ? 'no value' : k + ' values', cache = new Map();
  CB.compileSketch = src => { let r = cache.get(src); if (!r) { try { r = { ok: compile(src) }; } catch (e) { if (!(e instanceof SketchError)) throw e; r = { err: e }; } if (cache.size > 60) cache.clear(); cache.set(src, r); } if (r.err) throw r.err; return r.ok; };

  /* ----------------------------------------------------------- the board
   * terminals: 0 = 5V, 1 = GND, 2..7 = A0..A5, 8..19 = D2..D13 */
  const term = n => n >= 14 && n <= 19 ? n - 12 : n >= 2 && n <= 13 ? n + 6 : -1;
  class Board {
    constructor(prog, slack) { this.prog = prog; this.slack = slack; this.now = 0; this.t = 0; this.lim = slack; this.wake = 0; this.poll = false; this.pins = Array.from({ length: 20 }, () => ({ mode: 0, lv: 0, gen: null })); this.log = []; this.chars = 0; this.levels = 0; this.isr = {}; this.queue = []; this.depth = 0; this.seed = 1; this.changed = false; this.tc = -1; this.volt = () => 0; this.read = new Set(); this.wrote = new Set(); this.rx = []; this.ri = 0; this.tmo = 1; this.gen = prog.make(this); }
    err(msg, line) { throw new SketchError(msg, line || this.ln); }
    deep() { this.err('The functions call each other without end.'); }
    pin(n) { const k = term(n); if (k < 0) this.err(n === 0 || n === 1 ? 'Pins 0 and 1 are reserved for Serial. Use pins 2 to 13.' : `There is no pin ${n}. Use 2 to 13 or A0 to A5.`); return this.pins[k]; }
    set(P, lv, gen) { if (P.lv !== lv || P.gen || gen) { P.lv = lv; P.gen = gen || null; if (P.mode === 1 || P.mode === 2) this.changed = true; } }
    /** a reading right after an output has changed waits until the circuit has followed */
    *settle() { if (this.now > this.lim) yield; if (this.changed) this.tc = this.t; while (this.t <= this.tc) { this.now = Math.max(this.now, this.tc + 8e-6); yield; } }
    pinMode(n, md) { const P = this.pin(n); this.now += 4e-6; if (P.mode !== md) { P.mode = md; if (md === 2) P.gen = null; this.changed = true; } }
    *digitalWrite(n, v) { const P = this.pin(n); this.now += 4e-6; if (this.now > this.lim) yield; this.wrote.add(n); if (P.mode === 0) { P.mode = v ? 2 : 0; if (v) this.changed = true; return; } if (P.mode === 2) { if (!v) { P.mode = 0; this.changed = true; } return; } this.set(P, v ? 1 : 0, null); }
    *digitalRead(n) { const P = this.pin(n); this.now += 4e-6; yield* this.settle(); this.read.add(n); if (P.mode === 1) return P.gen ? this.level(P, this.t) : P.lv; return this.levels >> term(n) & 1; }
    *analogRead(n) { if (n >= 0 && n < 6) n += 14; const P = this.pin(n); if (n < 14) this.err(`Pin ${n} cannot measure voltages. Use A0 to A5.`); void P; this.now += 112e-6; yield* this.settle(); this.read.add(n); return Math.max(0, Math.min(1023, Math.floor(this.volt(term(n)) / 5 * 1024))); }
    *analogWrite(n, v) { const P = this.pin(n); this.now += 6e-6; if (this.now > this.lim) yield; this.wrote.add(n); if (P.mode !== 1) { P.mode = 1; this.changed = true; } v = Math.max(0, Math.min(255, v)); if (![3, 5, 6, 9, 10, 11].includes(n)) { this.noPwm = n; this.set(P, v > 127 ? 1 : 0, null); return; } if (v === 0 || v === 255) { this.set(P, v ? 1 : 0, null); return; } const f = n === 5 || n === 6 ? 976.6 : 490.2; if (P.gen && P.gen.f === f) { if (P.gen.d !== v / 255) { P.gen = { f, d: v / 255, t0: P.gen.t0 }; this.changed = true; } } else this.set(P, 0, { f, d: v / 255, t0: this.t }); }
    *tone(n, f, dur) { const P = this.pin(n); this.now += 10e-6; if (this.now > this.lim) yield; this.wrote.add(n); if (f < 31) f = 31; if (P.mode !== 1) P.mode = 1; if (!P.gen || P.gen.f !== f) this.set(P, 0, { f, d: 0.5, t0: this.t }); if (dur) P.gen.end = this.t + dur / 1000; }
    *noTone(n) { const P = this.pin(n); if (this.now > this.lim) yield; this.set(P, 0, null); }
    *delay(ms) { this.now += ms / 1000; while (this.t < this.now - 1e-9) yield; }
    *delayMicroseconds(us) { this.now += us * 1e-6; while (this.t < this.now - 1e-9) yield; }
    millis() { this.now += 2e-6; return Math.floor(this.now * 1000 + 1e-6) >>> 0; }
    micros() { this.now += 3e-6; return Math.floor(this.now * 1e6 / 4 + 1e-6) * 4 >>> 0; }
    *pulseIn(n, v, to) { const P = this.pin(n), k = term(n), end = this.now + (to === undefined ? 1e6 : to) * 1e-6, lv = () => (this.levels >> k & 1) === (v ? 1 : 0); void P; this.read.add(n); let t0 = 0; for (const stage of [0, 1, 2]) { while (stage === 0 ? lv() : stage === 1 ? !lv() : lv()) { if (this.t >= end) { this.now = Math.max(this.now, this.t); return 0; } this.now = Math.max(this.now, this.t); this.poll = true; this.until = end; yield; } this.now = Math.max(this.now, this.t); if (stage === 1) t0 = this.t; } return Math.round((this.t - t0) * 1e6) >>> 0; }
    *shiftOut(d, c, order, v) { for (let i = 0; i < 8; i++) { const b = order ? v >> (7 - i) & 1 : v >> i & 1; yield* this.digitalWrite(d, b); this.now = Math.max(this.now, this.lim + 1e-9); yield; yield* this.digitalWrite(c, 1); this.now = Math.max(this.now, this.lim + 1e-9); yield; yield* this.digitalWrite(c, 0); } }
    digitalPinToInterrupt(n) { if (n !== 2 && n !== 3) this.err('On an Uno only pins 2 and 3 can trigger an interrupt.'); return n - 2; }
    attach(k, f, mode) { if (k !== 0 && k !== 1) this.err('Use digitalPinToInterrupt(2) or digitalPinToInterrupt(3).'); this.isr[k] = { f, mode }; this.read.add(k + 2); }
    detachInterrupt(k) { delete this.isr[k]; } interrupts() { this.off = false; } noInterrupts() { this.off = true; }
    /* typed input. Characters arrive 1 ms apart */
    typed(src) { for (const l of String(src || '').split('\n')) { const m = l.match(/^\s*([\d.]+)\|(.*)$/); if (m && isFinite(+m[1])) [...m[2] + '\n'].forEach((c, i) => this.rx.push({ t: +m[1] + i * 1e-3, c: c.charCodeAt(0) & 255 })); } this.rx.sort((a, b) => a.t - b.t); }
    setTimeout(ms) { this.tmo = Math.max(0, ms) / 1000; }
    rx_available() { this.now += 2e-6; let k = this.ri; while (this.serial && k < this.rx.length && this.rx[k].t <= this.now) k++; return k - this.ri; }
    rx_peek() { return this.rx_available() ? this.rx[this.ri].c : -1; } rx_read() { return this.rx_available() ? this.rx[this.ri++].c : -1; }
    *rx_wait() { const q = this.rx[this.ri], end = this.now + this.tmo, ok = this.serial && q && q.t <= end; this.now = Math.max(this.now, ok ? q.t : end); while (this.t < this.now - 1e-9) yield; return ok ? q.c : -1; }
    *rx_num(fl) { let s = ''; for (;;) { const c = yield* this.rx_wait(); if (c < 0) break; const k = String.fromCharCode(c); if (/\d/.test(k) || (k === '-' && !s) || (fl && k === '.' && !s.includes('.'))) { s += k; this.ri++; } else if (!s || s === '-') { s = ''; this.ri++; } else break; } return fl ? parseFloat(s) || 0 : parseInt(s, 10) | 0; }
    *rx_str(end) { let s = ''; for (;;) { const c = yield* this.rx_wait(); if (c < 0) break; this.ri++; if (c === end) break; s += String.fromCharCode(c); } return s; }
    /* HD44780 display on six pins. The library only switches pins; the display part reads them */
    lcd(rs, en, ...d) {
      const m = this; let mode = 0x0c; [rs, en, ...d].forEach(n => m.pin(n)); const put = (n, v) => m.set(m.pin(n), v, null);
      const nib = function* (r, v) { m.now = Math.max(m.now, m.t); while (m.t < m.now - 1e-9) yield; put(rs, r); d.forEach((n, i) => put(n, v >> i & 1)); put(en, 1); yield* m.delayMicroseconds(2); put(en, 0); yield* m.delayMicroseconds(40); };
      const byte = function* (r, v) { yield* nib(r, v >> 4); yield* nib(r, v & 15); }, cmd = v => byte(0, v), set = function* (b, on) { mode = on ? mode | b : mode & ~b; yield* cmd(mode); };
      return {
        *begin() { for (const n of [rs, en, ...d]) { m.pinMode(n, 1); m.wrote.add(n); put(n, 0); } yield* m.delay(50); for (const v of [3, 3, 3, 2]) { yield* nib(0, v); yield* m.delayMicroseconds(4500); } yield* cmd(0x28); yield* cmd(mode); yield* cmd(1); yield* m.delayMicroseconds(1600); yield* cmd(6); },
        *text(s) { for (const c of s) yield* byte(1, c.charCodeAt(0) & 255); }, *setCursor(c, r) { yield* cmd(0x80 | (r ? 0x40 : 0) + (c & 63)); }, *clear() { yield* cmd(1); yield* m.delayMicroseconds(1600); }, *home() { yield* cmd(2); yield* m.delayMicroseconds(1600); },
        display: () => set(4, 1), noDisplay: () => set(4, 0), cursor: () => set(2, 1), noCursor: () => set(2, 0), blink: () => set(1, 1), noBlink: () => set(1, 0), scrollDisplayLeft: () => cmd(0x18), scrollDisplayRight: () => cmd(0x1c),
      };
    }
    begin() { this.serial = true; } print(s) { this.now += 20e-6; if (!this.serial) this.noBegin = true; if (this.chars < 200000) { this.chars += s.length + 8; this.log.push([this.now, s]); } }
    str(v, t, d) { if (t === 's') return v; if (t === 'c') return d === undefined ? String.fromCharCode(v & 255) : String(v); if (t === 'f') { if (isNaN(v)) return 'nan'; if (!isFinite(v)) return 'inf'; return v.toFixed(d === undefined ? 2 : Math.max(0, Math.min(8, d))); } return d && d !== 10 ? (v >>> 0).toString(Math.max(2, Math.min(36, d))).toUpperCase() : String(v); }
    div(a, b, l) { if (b === 0) this.err('Division by zero.', l); return Math.trunc(a / b); } mod(a, b, l) { if (b === 0) this.err('Division by zero.', l); return a % b; }
    ix(a, i, l) { if (i < 0 || i >= a.length) this.err(`The array has elements 0 to ${a.length - 1}, but the sketch asks for ${i}.`, l); return i; } arr(d, z) { const n = d[0]; return Array.from({ length: n }, () => d.length > 1 ? this.arr(d.slice(1), z) : z); } size(a, s) { return a.length * (Array.isArray(a[0]) ? a[0].length : 1) * s; } ch(s, i) { return s.charCodeAt(i) || 0; }
    map(x, a, b, c, d) { if (b === a) this.err('map() needs two different input limits.'); return (Math.trunc((x - a) * (d - c) / (b - a)) + c) | 0; } constrain(x, a, b) { return x < a ? a : x > b ? b : x; } sq(x, t) { return t === 'f' ? x * x : t === 'i' ? x * x << 16 >> 16 : Math.imul(x, x); }
    round(x) { return Math.sign(x) * Math.floor(Math.abs(x) + 0.5) | 0; } isnan(x) { return isNaN(x) ? 1 : 0; } fabs(x) { return Math.abs(x); }
    random(a, b) { if (b === undefined) { b = a; a = 0; } if (b <= a) return a; this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0; return a + (this.seed >>> 8) % (b - a); } randomSeed(s) { this.seed = s || 1; }
    bitRead(x, n) { return x >>> n & 1; } bit(n) { return 1 << n; } lowByte(x) { return x & 255; } highByte(x) { return x >>> 8 & 255; } isDigit(c) { return c >= 48 && c <= 57 ? 1 : 0; }
    s_length(s) { return s.length; } s_charAt(s, i) { return s.charCodeAt(i) || 0; } s_toInt(s) { return parseInt(s, 10) | 0; } s_toFloat(s) { return parseFloat(s) || 0; } s_indexOf(s, q) { return s.indexOf(q); } s_substring(s, a, b) { return s.slice(a, b); } s_equals(s, q) { return s === q ? 1 : 0; } s_trim(s) { return s.trim(); } s_toUpperCase(s) { return s.toUpperCase(); }
    servo() { const m = this, o = { P: null, lo: 1000, hi: 2000, w: 1500, attach(n, lo, hi) { o.P = m.pin(n); m.wrote.add(n); o.P.mode = 1; if (lo) o.lo = lo; if (hi) o.hi = hi; o.out(); return 0; }, out() { if (o.P) { const t0 = o.P.gen ? o.P.gen.t0 : m.t; o.P.gen = { f: 50, d: o.w * 5e-5, t0 }; o.P.lv = 0; m.changed = true; } }, write(a) { m.now += 4e-6; if (a >= 200) return o.writeMicroseconds(a); a = Math.max(0, Math.min(180, a)); o.ang = a; const w = o.lo + (o.hi - o.lo) * a / 180; if (w !== o.w) { o.w = w; o.out(); } }, writeMicroseconds(w) { w = Math.max(400, Math.min(2600, w)); o.ang = Math.round((w - o.lo) / (o.hi - o.lo) * 180); if (w !== o.w) { o.w = w; o.out(); } }, read() { return o.ang === undefined ? 90 : o.ang; }, detach() { if (o.P) { m.set(o.P, 0, null); o.P = null; } }, attached() { return o.P ? 1 : 0; } }; return o; }
    level(P, t) { const g = P.gen; if (!g) return P.lv; if (g.end && t >= g.end - 1e-12) return 0; const c = (t - g.t0) * g.f; return c - Math.floor(c + 1e-9) < g.d ? 1 : 0; }
    next(t) { let m = this.poll ? this.until : this.wake; this.own = true; for (const P of this.pins) if (P.gen && P.mode === 1) { const g = P.gen; let e; if (g.end && t >= g.end - 1e-12) continue; const c = (t - g.t0) * g.f + 1e-6, k = Math.floor(c); e = g.t0 + (c - k < g.d ? k + g.d : k + 1) / g.f; if (g.end) e = Math.min(e, g.end); if (e <= t * (1 + 1e-9)) e = t + 1e-9; if (e < m) { m = e; this.own = false; } } return m; }
    /** continue the sketch at time t. Returns true if an output has changed. */
    tick(t) {
      this.t = t; this.lim = t + this.slack; this.changed = false;
      while (this.queue.length && !this.off) { const [k, up] = this.queue.shift(), q = this.isr[k]; if (q && (q.mode === 1 || (q.mode === 3 && up) || (q.mode === 2 && !up))) { const keep = this.now; this.now = Math.max(this.now, t); const lim = this.lim; this.lim = Infinity; const g = q.f(); let n = 0; while (!g.next().done) if (++n > 1e5) this.err('The interrupt function takes too long. Do not use delay() in it.'); this.lim = lim; this.now = Math.max(keep, 0); } }
      if (this.poll || t >= this.wake - 1e-9) { this.poll = false; this.gen.next(); if (!this.poll) this.wake = this.now > t + 1e-9 ? this.now : t + this.slack; }
      if (this.changed) this.tc = t; return this.changed;
    }
  }
  CB.Board = Board; CB.unoTerm = term;
  /** what a display shows at time t */
  CB.lcdAt = (log, t) => { let lo = 0, hi = (log || []).length; while (lo < hi) { const m = (lo + hi) >> 1; if (log[m].t <= t + 1e-9) lo = m + 1; else hi = m; } return lo ? log[lo - 1] : null; };

  const M = CB.models;
  M.UNO = { pins: 20, d: 0, stamp(s, e) {
    const b = e.board; G(s, e, 0, 20); if (!b) { for (let k = 2; k < 20; k++) g(s, e, k, 1e-8, 0); return; }
    for (let k = 2; k < 20; k++) { const P = b.pins[k]; if (P.mode === 1) g(s, e, k, 0.04, b.level(P, s.ts) * 5); else if (P.mode === 2) g(s, e, k, 1 / 35000, 5); else g(s, e, k, 1e-8, 0); }
  }, event(s, e) { const b = e.board; let m = 0; if (!b) return 0; for (let k = 2; k < 20; k++) if (b.pins[k].mode !== 1) { const v = s.v(e, k) - s.v(e, 1); if (v > (e.d >> k & 1 ? 2 : 3)) m |= 1 << k; } return m; },
  commit(s, e, old) { const b = e.board; if (!b) return; b.levels = e.d; for (const k of [0, 1]) { const q = 1 << (8 + k); if ((old ^ e.d) & q && b.pins[8 + k].mode !== 1 && b.isr[k]) b.queue.push([k, e.d & q ? 1 : 0]); } },
  edge: (p, t, e) => e.board ? e.board.next(t) : Infinity,
  boot(s, e, dt) { e.board = new Board(CB.compileSketch(e.p.code), Math.min(dt / 2, 2e-4)); e.board.typed(e.p.rx); }, tick(s, e, t) { e.board.volt = k => s.v(e, k) - s.v(e, 1); try { return e.board.tick(t); } catch (x) { if (x instanceof SketchError || x instanceof CB.CircuitError) { x.ids = [e.id]; x.sketch = e.id; throw x; } throw x; } } };
  function g(s, e, k, y, v) { s.A(e, k, k, y); s.A(e, 1, 1, y); s.A(e, k, 1, -y); s.A(e, 1, k, -y); if (v) { s.B(e, k, y * v); s.B(e, 1, -y * v); } }
  function G(s, e, k, y) { g(s, e, k, y, 5); }

  /* ultrasonic distance sensor: supply, trigger, echo, ground */
  M.SONAR = { pins: 4, d: 0, stamp(s, e) { g4(s, e, 0, 1e-3, 0); g4(s, e, 1, 1e-6, 0); const on = e.up && s.ts >= e.up && s.ts < e.dn; g4(s, e, 2, 0.01, on ? 5 : 0); },
    event(s, e) { return s.v(e, 1) - s.v(e, 3) > (e.d ? 2 : 3) ? 1 : 0; }, commit(s, e) { if (e.d) e.t0 = s.t; else if (e.t0 !== undefined && s.mode === 'tran' && s.v(e, 0) - s.v(e, 3) > 4 && !(e.dn > s.t)) { if (s.t - e.t0 >= 7e-6) { e.up = s.t + 450e-6; e.dn = e.up + (e.p.cm > 400 || e.p.cm < 2 ? 38e-3 : e.p.cm * 58.31e-6); } } },
    edge: (p, t, e) => e.up > t * (1 + 1e-9) ? e.up : e.dn > t * (1 + 1e-9) ? e.dn : Infinity };
  /* 16x2 character display with an HD44780: GND, 5V, RS, E, D4..D7. It takes four bits at every falling edge of E */
  const GLY = { 223: '°', 126: '→', 127: '←', 92: '¥', 228: 'µ', 244: 'Ω', 255: '█' };
  M.LCD = { pins: 8, d: 0, stamp(s, e) { const f = (k, y) => { s.A(e, k, k, y); s.A(e, 0, 0, y); s.A(e, k, 0, -y); s.A(e, 0, k, -y); }; f(1, 1.5e-3); for (let k = 2; k < 8; k++) f(k, 1e-7); },
    event(s, e) { return s.v(e, 3) - s.v(e, 0) > (e.d ? 2 : 2.8) ? 1 : 0; },
    commit(s, e) {
      if (s.mode !== 'tran') return; const L = e.lcd || (e.lcd = { log: [], ram: new Uint8Array(128).fill(32), ad: 0, on: 0, sh: 0, eight: true, hi: -1 }); if (e.d || s.v(e, 1) - s.v(e, 0) < 4) return;
      let v = 0; for (let k = 0; k < 4; k++) if (s.v(e, 4 + k) - s.v(e, 0) > 2.4) v |= 1 << k; const rs = s.v(e, 2) - s.v(e, 0) > 2.4;
      if (L.eight) { if (!rs && v === 2) L.eight = false; return; } if (L.hi < 0) { L.hi = v; return; } v |= L.hi << 4; L.hi = -1;
      if (rs) { L.ram[L.ad] = v; L.ad = L.ad === 0x27 ? 0x40 : L.ad === 0x67 ? 0 : L.ad + 1 & 127; } else if (v & 128) L.ad = v & 127; else if (v & 64) return; else if (v & 32) return; else if (v & 16) { if (v & 8) L.sh = (L.sh + (v & 4 ? 39 : 1)) % 40; } else if (v & 8) L.on = v & 7; else if (v & 4) return; else if (v & 2) { L.ad = 0; L.sh = 0; } else if (v & 1) { L.ram.fill(32); L.ad = 0; L.sh = 0; }
      const row = r => { let t = ''; for (let c = 0; c < 16; c++) { const k = L.ram[r + (c + L.sh) % 40]; t += GLY[k] || (k > 31 && k < 126 ? String.fromCharCode(k) : '?'); } return t; }; if (L.log.length < 40000) L.log.push({ t: s.t, on: L.on >> 2 & 1, a: row(0), b: row(64) });
    } };
  function g4(s, e, k, y, v) { s.A(e, k, k, y); s.A(e, 3, 3, y); s.A(e, k, 3, -y); s.A(e, 3, k, -y); if (v) { s.B(e, k, y * v); s.B(e, 3, -y * v); } }
})(typeof window !== 'undefined' ? window : globalThis);
