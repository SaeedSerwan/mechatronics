/*! Circuit Bench: the part library. Symbols, editable values and the model behind each part.
 *  Pins are in grid squares, drawings in pixels (1 square = 10 px).
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  const p = (d, c) => `<path d="${d}"${c ? ` class="${c}"` : ''}/>`;
  const circ = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}"${c ? ` class="${c}"` : ''}/>`;
  const box = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${c ? ` class="${c}"` : ''}/>`;
  const H = [[-3, 0], [3, 0]], VP = [[0, -3], [0, 3]];
  const num = (k, label, unit, def, o) => Object.assign({ k, label, unit, def: String(def) }, o);
  const sel = (k, label, def, opts, o) => Object.assign({ k, label, def, type: 'select', opts }, o);
  const bool = (k, label, def, o) => Object.assign({ k, label, def, type: 'bool' }, o);
  const is = (...w) => q => w.includes(q.wave);
  const ZIG = 'M-30 0H-18L-15-6L-9 6L-3-6L3 6L9-6L15 6L18 0H30';
  const val = (q, k, u) => CB.fmt(CB.parse(q[k]), u.trim());
  const n = CB.parse;

  const WAVES = [
    num('amp', 'Amplitude', 'V', '1', { when: q => q.wave !== 'noise', tip: 'Peak value, measured from the offset.' }),
    num('amp', 'RMS level', 'V', '1', { when: is('noise') }),
    num('off', 'Offset', 'V', '0', { when: q => q.wave !== 'pwm' }),
    num('freq', 'Frequency', 'Hz', '1k', { when: is('sine', 'square', 'pwm', 'triangle') }),
    num('freq', 'Carrier frequency', 'Hz', '1k', { when: is('am', 'fm') }),
    num('freq', 'Start frequency', 'Hz', '1k', { when: is('chirp') }),
    num('freq', 'Bit rate', 'bit/s', '1k', { when: is('bits') }),
    num('freq', 'Bandwidth', 'Hz', '1k', { when: is('noise') }),
    num('phase', 'Phase', '°', '0', { when: is('sine', 'square', 'triangle', 'am', 'fm', 'pwm') }),
    num('duty', 'Duty cycle (0 to 1)', '', '0.5', { when: is('square', 'pwm'), min: 0, max: 1 }),
    num('fm', 'Message frequency', 'Hz', '100', { when: is('am', 'fm') }),
    num('depth', 'Modulation index', '', '0.8', { when: is('am'), min: 0, max: 2 }),
    num('dev', 'Frequency deviation', 'Hz', '500', { when: is('fm') }),
    num('f2', 'End frequency', 'Hz', '10k', { when: is('chirp') }),
    num('dur', 'Sweep time', 's', '10m', { when: is('chirp') }),
    num('delay', 'Starts at', 's', '1m', { when: is('step', 'pulse') }),
    num('width', 'Pulse width', 's', '1m', { when: is('pulse') }),
    { k: 'bits', label: 'Bit pattern (empty = random)', def: '', type: 'text', when: is('bits') },
    bool('polar', 'Polar (+A and −A)', false, { when: is('bits') }),
    num('ac', 'Level for frequency sweeps', 'V', '1', { tip: 'Used by the Frequency tab only. Keep it at 1 so that the plot reads directly as gain.' }),
  ];
  const srcP = q => ({ wave: q.wave, amp: n(q.amp), off: n(q.off), freq: n(q.freq), phase: n(q.phase), duty: n(q.duty), fm: n(q.fm), depth: n(q.depth), dev: n(q.dev), f2: n(q.f2), dur: n(q.dur), delay: n(q.delay), width: n(q.width), bits: String(q.bits || '').replace(/[^01]/g, ''), polar: q.polar === true || q.polar === 'true', ac: n(q.ac), rs: 0 });
  const GLYPH = { sine: 'M-8 0C-5-9-2-9 0 0S5 9 8 0', square: 'M-8 4V-4H0V4H8V-4', pwm: 'M-8 4V-4H-2V4H3V-4H8', triangle: 'M-8 0L-4-6L4 6L8 0', step: 'M-8 5H0V-5H8', pulse: 'M-8 5H-3V-5H3V5H8', am: 'M-9 0L-7-3L-5 3L-3-7L0 7L3-7L5 3L7-3L9 0', fm: 'M-9 0C-7-8-6-8-4 0S-2 8-1 0S1-8 2 0S4 8 5 0S7-8 9 0', chirp: 'M-9 0C-6-9-4-9-2 0S1 9 3 0S5-9 6 0S8 7 9 0', bits: 'M-9 4H-6V-4H-1V4H2V-4H5V4H9', noise: 'M-9 1L-7-5L-5 4L-3-2L-1 6L1-7L3 3L5-3L7 5L9-1' };

  const LEDC = { red: [1.8, '#e5322d'], green: [2.2, '#1f9d4d'], blue: [3.1, '#2a6fd6'], white: [3.1, '#c9c4b0'], yellow: [2.0, '#e0a100'] };
  const diodeSym = p('M-30 0H-8M8 0H30M-8-9V9L8 0Z') + p('M8-9V9');
  const gate = (fn, name, body, two) => ({
    name, cat: 'Logic', pre: 'U', pins: two ? [[-4, -1], [-4, 1], [4, 0]] : [[-3, 0], [3, 0]], pn: two ? ['A', 'B', 'Y'] : ['A', 'Y'],
    box: two ? [-30, -20, 30, 20] : [-20, -15, 20, 15], params: [num('vh', 'Logic high level', 'V', '5')], draw: () => body, m: q => ['GATE', { fn, vh: n(q.vh) }],
  });
  const AND = 'M-20-18H0A18 18 0 0 1 0 18H-20Z', OR = 'M-22-18H-6C6-18 16-10 20 0C16 10 6 18-6 18H-22C-16 8-16-8-22-18Z';
  const IN2 = 'M-40-10H-20M-40 10H-20';
  const inOR = 'M-40-10H-18M-40 10H-18';
  const block = (w, h) => box(-w, -h, 2 * w, 2 * h, 'body');

  function tf(numT, denT) {                              // highest power first, as in MATLAB
    const rd = s => String(s).trim().split(/[\s,]+/).filter(Boolean).map(n);
    let b = rd(numT), a = rd(denT);
    if (!a.length || !b.length || a.concat(b).some(v => !isFinite(v))) throw new CB.CircuitError('A transfer function needs numbers separated by spaces, highest power of s first. For 1/(s² + 2s + 1) write 1 and 1 2 1.');
    while (a.length > 1 && a[0] === 0) a.shift(); while (b.length > 1 && b[0] === 0) b.shift();
    if (b.length > a.length) throw new CB.CircuitError('The numerator of a transfer function cannot have a higher power of s than the denominator.');
    a.reverse(); b.reverse(); while (b.length < a.length) b.push(0);
    const k = a.length - 1, w = k && a[0] !== 0 ? Math.pow(Math.abs(a[0] / a[k]), 1 / k) : 1;
    a = a.map((v, i) => v * Math.pow(w, i)); b = b.map((v, i) => v * Math.pow(w, i));
    const L = a[k]; return { a: a.map(v => v / L), b: b.map(v => v / L), w };
  }
  const poly = s => {
    const c = String(s).trim().split(/[\s,]+/).filter(Boolean), k = c.length - 1;
    return c.map((v, i) => { const e = k - i, x = n(v); if (!x) return ''; const t = e ? 's' + (e > 1 ? '⁰¹²³⁴⁵⁶'[e] || '^' + e : '') : ''; return (x === 1 && e ? '' : CB.short(x)) + t; }).filter(Boolean).join('+') || '0';
  };

  const D = CB.parts = {
    /* ------------------------------------------------------------ sources */
    BAT: { name: 'DC voltage', cat: 'Sources', lab: 'src', key: 'V', pre: 'V', pins: VP, pn: ['+', '−'], box: [-14, -12, 14, 12], params: [num('v', 'Voltage', 'V', '5')],
      draw: () => p('M0-30V-5M0 5V30M-14-5H14M-7 5H7') + p('M-13-15H-7M-10-18V-12', 'thin'), label: q => val(q, 'v', ' V'), m: q => ['V', { wave: 'dc', v: n(q.v), rs: 0, ac: 0 }] },
    VS: { name: 'Signal generator', cat: 'Sources', lab: 'src', key: 'S', pre: 'V', pins: VP, pn: ['+', '−'], box: [-16, -16, 16, 16],
      params: [sel('wave', 'Waveform', 'sine', [['sine', 'Sine'], ['square', 'Square'], ['triangle', 'Triangle'], ['pwm', 'PWM (0 to A)'], ['step', 'Step'], ['pulse', 'Single pulse'], ['am', 'AM signal'], ['fm', 'FM signal'], ['bits', 'Data bits (NRZ)'], ['chirp', 'Chirp'], ['noise', 'Noise']]), ...WAVES],
      draw: q => p('M0-30V-16M0 16V30') + circ(0, 0, 16, 'body') + p('M8-23H14M11-26V-20', 'thin'), up: q => p(GLYPH[q.wave] || GLYPH.sine, 'thin'),
      label: q => q.wave === 'step' || q.wave === 'pulse' ? val(q, 'amp', 'V') + ' ' + q.wave : val(q, 'amp', 'V') + ' ' + (q.wave === 'bits' ? val(q, 'freq', 'bit/s') : val(q, 'freq', 'Hz')), m: q => ['V', srcP(q)] },
    IS: { name: 'DC current', cat: 'Sources', lab: 'src', pre: 'I', pins: VP, pn: ['in', 'out'], box: [-16, -16, 16, 16], params: [num('i', 'Current', 'A', '1m')],
      draw: () => p('M0-30V-16M0 16V30') + circ(0, 0, 16, 'body') + p('M0-9V8M-4 3L0 9L4 3'), label: q => val(q, 'i', 'A'), m: q => ['I', { wave: 'dc', v: n(q.i), ac: 0 }] },
    VCC: { name: 'Supply rail', cat: 'Sources', key: 'P', pre: 'VCC', pins: [[0, 0]], gnd: true, box: [-10, -16, 10, 0], params: [num('v', 'Voltage', 'V', '5')],
      draw: () => p('M0 0V-12M-10-12H10'), lab: 'top', label: q => val(q, 'v', ' V'), hideName: true, m: q => ['V', { wave: 'dc', v: n(q.v), rs: 0, ac: 0 }] },
    GND: { name: 'Ground', cat: 'Sources', key: 'G', pre: 'G', pins: [[0, 0]], box: [-12, 0, 12, 18], params: [], draw: () => p('M0 0V8M-12 8H12M-7 13H7M-2.5 18H2.5'), hideName: true, ground: true },

    /* ----------------------------------------------------------- passives */
    R: { name: 'Resistor', cat: 'Passive', key: 'R', pre: 'R', pins: H, box: [-18, -7, 18, 7], params: [num('r', 'Resistance', 'Ω', '1k')], draw: () => p(ZIG), label: q => val(q, 'r', 'Ω'), m: q => ['R', { r: n(q.r) }] },
    C: { name: 'Capacitor', cat: 'Passive', key: 'C', pre: 'C', pins: H, box: [-6, -12, 6, 12], params: [num('c', 'Capacitance', 'F', '1u'), num('ic', 'Starting voltage', 'V', '0')], draw: () => p('M-30 0H-4M4 0H30M-4-12V12M4-12V12'), label: q => val(q, 'c', 'F'), m: q => ['C', { c: n(q.c), ic: n(q.ic) }] },
    L: { name: 'Inductor', cat: 'Passive', key: 'L', pre: 'L', pins: H, box: [-20, -8, 20, 4], params: [num('l', 'Inductance', 'H', '1m'), num('rs', 'Winding resistance', 'Ω', '0'), num('ic', 'Starting current', 'A', '0')], draw: () => p('M-30 0H-20A5 6 0 0 1-10 0A5 6 0 0 1 0 0A5 6 0 0 1 10 0A5 6 0 0 1 20 0H30'), label: q => val(q, 'l', 'H'), m: q => ['L', { l: n(q.l), rs: n(q.rs), ic: n(q.ic) }] },
    POT: { name: 'Potentiometer', cat: 'Passive', pre: 'RV', pins: [[-3, 0], [3, 0], [0, 3]], pn: ['A', 'B', 'wiper'], box: [-18, -7, 18, 14], params: [num('r', 'Total resistance', 'Ω', '10k'), num('pos', 'Wiper position (0 to 1)', '', '0.5', { min: 0, max: 1 })], draw: () => p(ZIG) + p('M0 30V9M-4 14L0 8L4 14'), lab: 'top', label: q => val(q, 'r', 'Ω'), m: q => ['POT', { r: n(q.r), pos: n(q.pos) }] },
    XFMR: { name: 'Transformer', cat: 'Passive', pre: 'T', pins: [[-3, -2], [-3, 2], [3, -2], [3, 2]], pn: ['P1', 'P2', 'S1', 'S2'], box: [-18, -22, 18, 22], params: [num('ratio', 'Turns ratio, secondary / primary', '', '0.1'), num('l', 'Primary inductance', 'H', '10')], draw: () => p('M-30-20H-12A6 5 0 0 1-12-10A6 5 0 0 1-12 0A6 5 0 0 1-12 10A6 5 0 0 1-12 20H-30M30-20H12A6 5 0 0 0 12-10A6 5 0 0 0 12 0A6 5 0 0 0 12 10A6 5 0 0 0 12 20H30M-2-20V20M2-20V20') + circ(-18, -25, 1.8, 'fill') + circ(18, -25, 1.8, 'fill'), label: q => '1 : ' + n(q.ratio), m: q => ['XFMR', { l: n(q.l), ratio: n(q.ratio) }] },
    LAMP: { name: 'Lamp', cat: 'Passive', pre: 'LA', pins: H, box: [-14, -14, 14, 14], params: [num('r', 'Resistance', 'Ω', '100'), num('pw', 'Rated power', 'W', '1')], draw: (q, L) => p('M-30 0H-14M14 0H30') + `<circle r="14" class="body" style="fill:${L ? `rgba(255,190,40,${Math.min(1, Math.sqrt(Math.abs(L.v * L.i[0]) / n(q.pw))).toFixed(2)})` : ''}"/>` + p('M-10-10L10 10M-10 10L10-10', 'thin'), label: q => val(q, 'r', 'Ω'), m: q => ['R', { r: n(q.r) }] },

    /* ----------------------------------------------------- semiconductors */
    D: { name: 'Diode', cat: 'Semiconductors', key: 'D', pre: 'D', pins: H, pn: ['anode', 'cathode'], box: [-8, -10, 8, 10], params: [num('is', 'Saturation current', 'A', '1e-14'), num('n', 'Ideality factor', '', '1')], draw: () => diodeSym, label: () => '', m: q => ['D', { is: n(q.is), n: n(q.n) }] },
    Z: { name: 'Zener diode', cat: 'Semiconductors', pre: 'D', pins: H, pn: ['anode', 'cathode'], box: [-8, -12, 12, 12], params: [num('bv', 'Zener voltage', 'V', '5.1')], draw: () => p('M-30 0H-8M8 0H30M-8-9V9L8 0Z') + p('M3-12L8-9V9L13 12'), label: q => val(q, 'bv', ' V'), m: q => ['D', { is: 1e-14, n: 1, bv: n(q.bv) }] },
    LED: { name: 'LED', cat: 'Semiconductors', pre: 'D', pins: H, pn: ['anode', 'cathode'], box: [-10, -20, 14, 10], params: [sel('col', 'Colour', 'red', Object.keys(LEDC).map(k => [k, k[0].toUpperCase() + k.slice(1)]))], draw: (q, L) => { const c = LEDC[q.col][1], g = L ? Math.min(1, Math.sqrt(Math.max(0, L.i[0]) / 0.015)) : 0; return (g > 0.02 ? `<circle r="22" style="fill:${c};opacity:${(g * 0.35).toFixed(2)};stroke:none"/>` : '') + p('M-30 0H-8M8 0H30') + `<path d="M-8-9V9L8 0Z" style="fill:${c};fill-opacity:${L ? (0.15 + 0.85 * g).toFixed(2) : 0.75}"/>` + p('M8-9V9') + p('M2-12L8-19M8-19L4-18M8-19L8-15M9-9L15-16M15-16L11-15M15-16L15-12', 'thin'); }, label: q => q.col, m: q => ['D', { is: 0.01 / Math.exp(LEDC[q.col][0] / (1.8 * 0.025852)), n: 1.8 }] },
    NPN: { name: 'NPN transistor', cat: 'Semiconductors', key: 'Q', pre: 'Q', pins: [[2, -3], [-3, 0], [2, 3]], pn: ['collector', 'base', 'emitter'], box: [-12, -20, 24, 20], params: [num('bf', 'Current gain β', '', '200'), num('va', 'Early voltage', 'V', '100'), num('is', 'Saturation current', 'A', '1e-14'), num('cbe', 'B–E capacitance', 'F', '20p'), num('cbc', 'B–C capacitance', 'F', '4p')], lab: 'right', draw: () => circ(5, 0, 19, 'body') + p('M-30 0H-4M-4-11V11', 'heavy') + p('M-4-5L20-17V-30M-4 5L20 17V30') + p('M12 9.5L18 16L9.5 14.5Z', 'fill'), label: q => 'β ' + n(q.bf), m: q => ['BJT', { is: n(q.is), bf: n(q.bf), br: 1, va: n(q.va), cbe: n(q.cbe), cbc: n(q.cbc) }] },
    PNP: { name: 'PNP transistor', cat: 'Semiconductors', pre: 'Q', pins: [[2, 3], [-3, 0], [2, -3]], pn: ['collector', 'base', 'emitter'], box: [-12, -20, 24, 20], params: null, lab: 'right', draw: () => circ(5, 0, 19, 'body') + p('M-30 0H-4M-4-11V11', 'heavy') + p('M-4-5L20-17V-30M-4 5L20 17V30') + p('M4-9L9.5-14.5L13-10.5Z', 'fill'), label: q => 'β ' + n(q.bf), m: q => ['BJT', { pnp: true, is: n(q.is), bf: n(q.bf), br: 1, va: n(q.va), cbe: n(q.cbe), cbc: n(q.cbc) }] },
    NMOS: { name: 'NMOS transistor', cat: 'Semiconductors', key: 'M', pre: 'M', pins: [[2, -3], [-3, 0], [2, 3]], pn: ['drain', 'gate', 'source'], box: [-10, -20, 24, 20], params: [num('vt', 'Threshold voltage', 'V', '2'), num('k', 'Transconductance K', 'A/V²', '0.5'), num('lam', 'Channel-length modulation λ', '1/V', '0.01'), num('cgs', 'Gate–source capacitance', 'F', '100p'), num('cgd', 'Gate–drain capacitance', 'F', '20p')], lab: 'right', draw: () => p('M-30 0H-6M-6-11V11') + p('M0-15V-6M0-4V4M0 6V15', 'heavy') + p('M0-11H20V-30M0 11H20V30M0 0H20V11') + p('M1 0L9-4V4Z', 'fill'), label: q => 'Vt ' + val(q, 'vt', ' V'), m: q => ['MOS', { vt: n(q.vt), k: n(q.k), lam: n(q.lam), cgs: n(q.cgs), cgd: n(q.cgd) }] },
    PMOS: { name: 'PMOS transistor', cat: 'Semiconductors', pre: 'M', pins: [[2, 3], [-3, 0], [2, -3]], pn: ['drain', 'gate', 'source'], box: [-10, -20, 24, 20], params: null, lab: 'right', draw: () => p('M-30 0H-6M-6-11V11') + p('M0-15V-6M0-4V4M0 6V15', 'heavy') + p('M0-11H20V-30M0 11H20V30M0 0H20V-11') + p('M19 0L11-4V4Z', 'fill'), label: q => 'Vt −' + val(q, 'vt', ' V'), m: q => ['MOS', { pmos: true, vt: Math.abs(n(q.vt)), k: n(q.k), lam: n(q.lam), cgs: n(q.cgs), cgd: n(q.cgd) }] },

    NJF: { name: 'JFET (N-channel)', cat: 'Semiconductors', pre: 'J', pins: [[2, -3], [-3, 0], [2, 3]], pn: ['drain', 'gate', 'source'], box: [-10, -20, 24, 20], params: [num('vp', 'Pinch-off voltage', 'V', '-2'), num('idss', 'Current at zero gate voltage', 'A', '10m'), num('lam', 'Channel-length modulation λ', '1/V', '0.01')], lab: 'right', draw: () => circ(5, 0, 19, 'body') + p('M-30 0H0M0-10H20V-30M0 10H20V30') + p('M0-14V14', 'heavy') + p('M-1 0L-8-4V4Z', 'fill'), label: q => val(q, 'idss', 'A'), m: q => ['MOS', { jf: true, vt: -Math.abs(n(q.vp)), k: 2 * n(q.idss) / (n(q.vp) * n(q.vp)), lam: n(q.lam), cgs: 4e-12, cgd: 4e-12 }] },

    /* ----------------------------------------------- amplifiers and timers */
    OPA: { name: 'Op-amp', cat: 'Amplifiers and ICs', key: 'O', pre: 'U', pins: [[-4, -2], [-4, 2], [4, 0]], pn: ['+', '−', 'out'], box: [-28, -32, 28, 32], params: [num('vp', 'Upper output limit', 'V', '14'), num('vn', 'Lower output limit', 'V', '-14'), num('gain', 'Open-loop gain', '', '200k'), num('gbw', 'Gain-bandwidth product', 'Hz', '1M'), num('sr', 'Slew rate', 'V/s', '500k')], draw: () => `<path d="M-28-32V32L28 0Z" class="body"/>` + p('M-40-20H-28M-40 20H-28M28 0H40') + p('M-23-20H-15M-19-24V-16M-23 20H-15', 'thin'), lab: 'topright', label: () => '', m: q => ['OPA', { vp: n(q.vp), vn: n(q.vn), gain: n(q.gain), gbw: n(q.gbw), sr: n(q.sr) }] },
    CMP: { name: 'Comparator', cat: 'Amplifiers and ICs', pre: 'U', pins: [[-4, -2], [-4, 2], [4, 0]], pn: ['+', '−', 'out'], box: [-28, -32, 28, 32], params: [num('vp', 'Output when + is higher', 'V', '5'), num('vn', 'Output when − is higher', 'V', '0'), num('hys', 'Hysteresis', 'V', '10m')], draw: () => `<path d="M-28-32V32L28 0Z" class="body"/>` + p('M-40-20H-28M-40 20H-28M28 0H40') + p('M-23-20H-15M-19-24V-16M-23 20H-15M-8 5H-3V-5H2', 'thin'), lab: 'topright', label: () => '', m: q => ['CMP', { vp: n(q.vp), vn: n(q.vn), hys: n(q.hys) }] },
    T555: { name: '555 timer', cat: 'Amplifiers and ICs', pre: 'U', pins: [[0, 6], [-5, 3], [5, 0], [-2, -6], [5, 3], [-5, 0], [-5, -3], [2, -6]], pn: ['GND', 'TRIG', 'OUT', 'RST', 'CTRL', 'THR', 'DIS', 'VCC'], box: [-40, -50, 40, 50], params: [], draw: () => block(40, 50) + p('M0 60V50M-50 30H-40M50 0H40M-20-60V-50M50 30H40M-50 0H-40M-50-30H-40M20-60V-50'), txt: () => [[0, 43, 'GND'], [-36, 30, 'TRIG', 's'], [36, 0, 'OUT', 'e'], [-20, -43, 'RST'], [36, 30, 'CTRL', 'e'], [-36, 0, 'THR', 's'], [-36, -30, 'DIS', 's'], [20, -43, 'VCC'], [2, -18, '555', 'b']], label: () => '', lab: 'topright', m: () => ['T555', {}] },
    REG: { name: 'Voltage regulator', cat: 'Amplifiers and ICs', pre: 'U', pins: [[-4, 0], [0, 4], [4, 0]], pn: ['in', 'ground', 'out'], box: [-28, -18, 28, 20], params: [num('v', 'Output voltage', 'V', '5'), num('drop', 'Dropout voltage', 'V', '2', { tip: 'The input must be at least this much higher than the output. A 7805 needs about 2 V.' })], draw: () => box(-28, -18, 56, 38, 'body') + p('M-40 0H-28M28 0H40M0 40V20'), txt: q => [[-24, 0, 'IN', 's'], [24, 0, 'OUT', 'e'], [0, 13, 'GND'], [0, -8, n(q.v) + ' V']], label: () => '', m: q => ['REG', { v: n(q.v), drop: n(q.drop) }] },
    BV: { name: 'Math source', cat: 'Sources', key: 'E', pre: 'B', pins: VP, pn: ['+', '−'], box: [-16, -16, 16, 16], lab: 'src', params: [{ k: 'expr', label: 'Voltage as a formula', def: 'V(in)^2', type: 'text', tip: 'Use the names of probes and labels, and t for time. Examples: 2*V(in)+1, max(V(a),V(b)), 5*sin(2*pi*50*t), exp(-t/1m).' }], draw: () => p('M0-30V-16M0 16V30') + `<path d="M0-16L16 0L0 16L-16 0Z" class="body"/>` + p('M8-23H14M11-26V-20', 'thin'), up: () => '<text y="4" text-anchor="middle" class="in it">f(x)</text>', label: q => String(q.expr).length > 16 ? String(q.expr).slice(0, 15) + '…' : q.expr, m: q => ['EXP', { expr: q.expr }] },
    VCVS: { name: 'Voltage amplifier', cat: 'Amplifiers and ICs', pre: 'E', pins: [[-4, -2], [-4, 2], [4, -2], [4, 2]], pn: ['in+', 'in−', 'out+', 'out−'], box: [-28, -28, 28, 28], params: [num('g', 'Gain', 'V/V', '10')], draw: () => block(28, 28) + p('M-40-20H-28M-40 20H-28M28-20H40M28 20H40') + p('M-23-20H-17M-20-23V-17M-23 20H-17M17-20H23M20-23V-17M17 20H23', 'thin'), txt: q => [[0, 0, '×' + CB.short(n(q.g)), 'b']], label: () => '', m: q => ['VCVS', { g: n(q.g) }] },
    VCCS: { name: 'Voltage to current', cat: 'Amplifiers and ICs', pre: 'G', pins: [[-4, -2], [-4, 2], [4, -2], [4, 2]], pn: ['in+', 'in−', 'sinks', 'sources'], box: [-28, -28, 28, 28], params: [num('g', 'Transconductance', 'A/V', '1m')], draw: () => block(28, 28) + p('M-40-20H-28M-40 20H-28M28-20H40M28 20H40') + p('M-23-20H-17M-20-23V-17M-23 20H-17M21-14V12M17 7L21 13L25 7', 'thin'), txt: q => [[0, 0, CB.short(n(q.g)) + 'S', 'b']], label: () => '', m: q => ['VCCS', { g: n(q.g) }] },

    /* ----------------------------------------------------------- switches */
    SW: { name: 'Switch', cat: 'Switches', key: 'K', pre: 'S', pins: H, box: [-16, -16, 16, 6], params: [bool('on', 'Closed at the start', false), num('at', 'Changes over at (0 = never)', 's', '0')], draw: q => { const c = q.on === true || q.on === 'true'; return p('M-30 0H-13M13 0H30') + circ(-11, 0, 2.5, 'body') + circ(11, 0, 2.5, 'body') + p(c ? 'M-9-1L9-1' : 'M-9-1L9-13'); }, label: q => n(q.at) > 0 ? 'at ' + val(q, 'at', 's') : (q.on === true || q.on === 'true' ? 'closed' : 'open'), m: q => ['SW', { on: q.on === true || q.on === 'true', at: n(q.at) }] },
    VSW: { name: 'Electronic switch', cat: 'Switches', pre: 'S', pins: [[-3, -1], [3, -1], [-3, 2], [3, 2]], pn: ['A', 'B', 'control +', 'control −'], box: [-20, -26, 20, 26], params: [num('vt', 'Turns on above', 'V', '2.5'), num('ron', 'On resistance', 'Ω', '0.05')], draw: (q, L) => box(-20, -26, 40, 52, 'body') + p('M-30-10H-11M11-10H30M-30 20H-20M20 20H30') + p(L && L.d ? 'M-11-10H11' : 'M-11-10L10-21') + p('M-14 20H-8M-11 17V23M8 20H14M0 14V-4', 'thin'), label: q => '> ' + val(q, 'vt', ' V'), m: q => ['VSW', { vt: n(q.vt), ron: n(q.ron) }] },
    RELAY: { name: 'Relay', cat: 'Switches', pre: 'K', pins: [[-4, -2], [-4, 2], [4, 0], [4, -2], [4, 2]], pn: ['coil +', 'coil −', 'common', 'NO', 'NC'], box: [-30, -30, 30, 30], params: [num('r', 'Coil resistance', 'Ω', '100'), num('l', 'Coil inductance', 'H', '50m'), num('pull', 'Pull-in current', 'A', '30m')], draw: (q, L) => block(30, 30) + p('M-40-20H-18M-40 20H-18') + box(-24, -20, 12, 40) + p('M-24 8L-12-8', 'thin') + p('M40 0H26M40-20H12M40 20H12') + p(L && L.d ? 'M26 0L10-19' : 'M26 0L10 19') + p('M-10 0H15', 'dash'), label: q => val(q, 'r', 'Ω'), m: q => ['RELAY', { r: n(q.r), l: n(q.l), pull: n(q.pull) }] },

    /* -------------------------------------------------------------- logic */
    LIN: { name: 'Logic input', cat: 'Logic', pre: 'IN', pins: [[2, 0]], gnd: true, box: [-14, -10, 12, 10], params: [bool('on', 'High (1)', false), num('vh', 'Logic high level', 'V', '5')], draw: q => box(-14, -10, 24, 20, 'body') + p('M10 0H20'), txt: q => [[-2, 0, q.on === true || q.on === 'true' ? '1' : '0', 'b']], label: () => '', m: q => ['V', { wave: 'dc', v: q.on === true || q.on === 'true' ? n(q.vh) : 0, rs: 0, ac: 0 }] },
    NOT: gate('NOT', 'NOT gate', p('M-30 0H-15M19 0H30') + `<path d="M-15-13V13L12 0Z" class="body"/>` + circ(15.5, 0, 3.5, 'body')),
    AND: gate('AND', 'AND gate', p(IN2 + 'M18 0H40') + `<path d="${AND}" class="body"/>`, true),
    OR: gate('OR', 'OR gate', p(inOR + 'M20 0H40') + `<path d="${OR}" class="body"/>`, true),
    NAND: gate('NAND', 'NAND gate', p(IN2 + 'M25 0H40') + `<path d="${AND}" class="body"/>` + circ(21.5, 0, 3.5, 'body'), true),
    NOR: gate('NOR', 'NOR gate', p(inOR + 'M27 0H40') + `<path d="${OR}" class="body"/>` + circ(23.5, 0, 3.5, 'body'), true),
    XOR: gate('XOR', 'XOR gate', p(inOR + 'M20 0H40') + `<path d="${OR}" class="body"/>` + p('M-27-18C-21-8-21 8-27 18'), true),
    DFF: { name: 'D flip-flop', cat: 'Logic', pre: 'U', pins: [[-4, -2], [-4, 2], [4, -2], [4, 2]], pn: ['D', 'clock', 'Q', 'not Q'], box: [-28, -32, 28, 32], params: [num('vh', 'Logic high level', 'V', '5')], draw: () => block(28, 32) + p('M-40-20H-28M-40 20H-28M28-20H40M28 20H40M-28 14L-19 20L-28 26'), txt: () => [[-24, -20, 'D', 's'], [24, -20, 'Q', 'e'], [24, 20, 'Q̄', 'e']], label: () => '', m: q => ['DFF', { vh: n(q.vh) }] },

    CNT: { name: '4-bit counter', cat: 'Logic', pre: 'U', pins: [[-4, -3], [-4, 3], [4, -3], [4, -1], [4, 1], [4, 3]], pn: ['clock', 'reset', 'Q0', 'Q1', 'Q2', 'Q3'], box: [-28, -40, 28, 40], params: [num('vh', 'Logic high level', 'V', '5')], draw: () => block(28, 40) + p('M-40-30H-28M-40 30H-28M28-30H40M28-10H40M28 10H40M28 30H40M-28-36L-19-30L-28-24'), txt: () => [[-24, 30, 'RST', 's'], [24, -30, 'Q0', 'e'], [24, -10, 'Q1', 'e'], [24, 10, 'Q2', 'e'], [24, 30, 'Q3', 'e']], label: () => '', m: q => ['CNT', { vh: n(q.vh) }] },
    DAC: { name: '4-bit DAC', cat: 'Logic', pre: 'U', pins: [[-4, -3], [-4, -1], [-4, 1], [-4, 3], [4, 0]], pn: ['D0', 'D1', 'D2', 'D3', 'out'], box: [-28, -40, 28, 40], params: [num('ref', 'Reference voltage', 'V', '5'), num('vh', 'Logic high level', 'V', '5')], draw: () => block(28, 40) + p('M-40-30H-28M-40-10H-28M-40 10H-28M-40 30H-28M28 0H40'), txt: () => [[-24, -30, 'D0', 's'], [-24, -10, 'D1', 's'], [-24, 10, 'D2', 's'], [-24, 30, 'D3', 's'], [12, 0, 'DAC', 'b']], label: () => '', m: q => ['DAC', { ref: n(q.ref), vh: n(q.vh) }] },

    /* ------------------------------------------------------ signal blocks */
    SUM: { name: 'Adder', cat: 'Signal blocks', pre: 'B', pins: [[-3, -1], [-3, 1], [3, 0]], pn: ['A', 'B', 'out'], box: [-18, -18, 18, 18], params: [num('k1', 'Gain of A', '', '1'), num('k2', 'Gain of B', '', '1')], draw: () => circ(0, 0, 18, 'body') + p('M-30-10H-15M-30 10H-15M18 0H30') + p('M-6 0H6M0-6V6'), label: q => n(q.k1) === 1 && n(q.k2) === 1 ? 'A + B' : `${n(q.k1)}·A ${n(q.k2) < 0 ? '−' : '+'} ${Math.abs(n(q.k2))}·B`, m: q => ['SUM', { k1: n(q.k1), k2: n(q.k2) }] },
    MUL: { name: 'Mixer (multiplier)', cat: 'Signal blocks', key: 'X', pre: 'X', pins: [[-3, -1], [-3, 1], [3, 0]], pn: ['A', 'B', 'out'], box: [-18, -18, 18, 18], params: [num('k', 'Gain', '1/V', '1')], draw: () => circ(0, 0, 18, 'body') + p('M-30-10H-15M-30 10H-15M18 0H30') + p('M-7-7L7 7M-7 7L7-7'), label: q => n(q.k) === 1 ? 'A × B' : n(q.k) + '·A × B', m: q => ['MUL', { k: n(q.k) }] },
    FILT: { name: 'Filter', cat: 'Signal blocks', key: 'F', pre: 'F', pins: [[-4, 0], [4, 0]], pn: ['in', 'out'], box: [-28, -20, 28, 20], params: [sel('kind', 'Type', 'lp', [['lp', 'Low-pass'], ['hp', 'High-pass'], ['bp', 'Band-pass']]), num('fc', 'Cut-off or centre frequency', 'Hz', '1k'), num('qf', 'Quality factor Q', '', '0.707')], draw: () => block(28, 20) + p('M-40 0H-28M28 0H40'), up: q => p({ lp: 'M-18-7H0C6-7 8 2 14 10', hp: 'M-14 10C-8 2-6-7 0-7H18', bp: 'M-18 10C-10 8-6-8 0-8S10 8 18 10' }[q.kind], 'thin'), label: q => val(q, 'fc', 'Hz'), m: q => { const w = 2 * Math.PI * n(q.fc), z = w / n(q.qf); return ['TF', tf({ lp: `${w * w}`, hp: '1 0 0', bp: `${z} 0` }[q.kind], `1 ${z} ${w * w}`)]; } },
    TF: { name: 'Transfer function H(s)', cat: 'Signal blocks', key: 'H', pre: 'H', pins: [[-5, 0], [5, 0]], pn: ['in', 'out'], box: [-40, -22, 40, 22], params: [{ k: 'num', label: 'Numerator', def: '1', type: 'text', tip: 'Coefficients, highest power of s first. "1 0" means s.' }, { k: 'den', label: 'Denominator', def: '0.001 1', type: 'text', tip: '"1 2 5" means s² + 2s + 5.' }], draw: () => block(40, 22) + p('M-50 0H-40M40 0H50') + p('M-34 0H34', 'thin'), txt: q => [[0, -10, poly(q.num)], [0, 11, poly(q.den)]], label: () => '', m: q => ['TF', tf(q.num, q.den)] },
    TLINE: { name: 'Transmission line', cat: 'Signal blocks', key: 'T', pre: 'T', pins: [[-5, 0], [5, 0], [0, 2]], pn: ['near end', 'far end', 'shield'], box: [-40, -10, 40, 10], params: [num('z0', 'Characteristic impedance', 'Ω', '50'), num('td', 'One-way delay', 's', '5n'), num('loss', 'One-way loss', 'dB', '0')], draw: () => p('M-50 0H-34M34 0H50M0 20V10') + `<path d="M-34-10H34A5 10 0 0 1 34 10H-34A5 10 0 0 1-34-10Z" class="body"/>` + p('M34-10A5 10 0 0 0 34 10', 'thin'), lab: 'top', label: q => val(q, 'z0', 'Ω') + ', ' + val(q, 'td', 's'), m: q => ['TLINE', { z0: n(q.z0), td: n(q.td), att: Math.pow(10, -Math.abs(n(q.loss)) / 20) }] },
    PID: { name: 'PID controller', cat: 'Signal blocks', pre: 'PID', pins: [[-5, -2], [-5, 2], [5, 0]], pn: ['setpoint', 'feedback', 'out'], box: [-40, -32, 40, 32], params: [num('kp', 'Proportional gain Kp', '', '1'), num('ki', 'Integral gain Ki', '1/s', '0'), num('kd', 'Derivative gain Kd', 's', '0'), num('max', 'Upper output limit', 'V', '12'), num('min', 'Lower output limit', 'V', '-12'), num('tf', 'Derivative filter time', 's', '1m')], draw: () => block(40, 32) + p('M-50-20H-40M-50 20H-40M40 0H50'), txt: () => [[-36, -20, 'SP', 's'], [-36, 20, 'FB', 's'], [4, 0, 'PID', 'b']], lab: 'top', label: q => `Kp ${CB.short(n(q.kp))}  Ki ${CB.short(n(q.ki))}  Kd ${CB.short(n(q.kd))}`, m: q => ['PID', { kp: n(q.kp), ki: n(q.ki), kd: n(q.kd), max: n(q.max), min: n(q.min), tf: Math.max(1e-9, n(q.tf)) }] },

    /* ------------------------------------------------- motors and sensors */
    MOTOR: { name: 'DC motor', cat: 'Motors and sensors', pre: 'M', pins: [[0, -4], [0, 4], [5, -1], [5, 2]], pn: ['+', '−', 'speed', 'angle'], box: [-26, -26, 40, 26], lab: 'left',
      params: [num('k', 'Motor constant K', 'V·s/rad', '0.05', { tip: 'Back-EMF per rad/s. The same number is the torque per ampere (N·m/A).' }), num('r', 'Armature resistance', 'Ω', '1'), num('l', 'Armature inductance', 'H', '1m'), num('j', 'Rotor and load inertia J', 'kg·m²', '50u'), num('b', 'Viscous friction B', 'N·m·s', '20u'), num('tl', 'Load torque', 'N·m', '0'), num('tlat', 'Load applied at', 's', '0'), num('kw', 'Speed sensor', 'V per rad/s', '0.01'), num('kth', 'Angle sensor', 'V per rad', '1')],
      draw: (q, L) => p('M0-40V-24M0 24V40M30-10H50M30 20H50') + box(20, -24, 10, 48, 'body') + circ(0, 0, 24, 'body') + (L ? `<g transform="rotate(${(L.th * 180 / Math.PI % 360).toFixed(1)})">` + p('M0-17V17M-17 0H17', 'spin') + circ(0, -17, 3, 'fill') + circ(0, 0, 5, 'fill') + '</g>' : ''),
      txt: (q, L) => [[37, -15, 'ω', 'i'], [37, 14, 'θ', 'i']].concat(L ? [] : [[0, 0, 'M', 'b']]), label: () => '',
      m: q => ['MOTOR', { k: n(q.k), r: n(q.r), l: n(q.l), j: n(q.j), b: n(q.b), tl: n(q.tl), tlat: n(q.tlat), kw: n(q.kw), kth: n(q.kth) }] },
    LDR: { name: 'Light sensor (LDR)', cat: 'Motors and sensors', pre: 'R', pins: H, box: [-18, -20, 18, 8], params: [num('lux', 'Light level', 'lux', '100'), num('r10', 'Resistance at 10 lux', 'Ω', '20k'), num('gam', 'Slope γ', '', '0.7')], draw: () => p(ZIG) + p('M-14-22L-6-12M-6-12L-7-17M-6-12L-11-14M-2-22L6-12M6-12L5-17M6-12L1-14', 'thin'), label: q => val(q, 'lux', ' lux'), m: q => ['R', { r: n(q.r10) * Math.pow(Math.max(0.01, n(q.lux)) / 10, -n(q.gam)) }] },
    NTC: { name: 'Temperature sensor (NTC)', cat: 'Motors and sensors', pre: 'R', pins: H, box: [-18, -12, 18, 12], params: [num('temp', 'Temperature', '°C', '25'), num('r25', 'Resistance at 25 °C', 'Ω', '10k'), num('beta', 'B constant', 'K', '3950')], draw: () => p(ZIG) + p('M-18 12H-12L12-12', 'thin'), label: q => n(q.temp) + ' °C', m: q => ['R', { r: n(q.r25) * Math.exp(n(q.beta) * (1 / (n(q.temp) + 273.15) - 1 / 298.15)) }] },
    STR: { name: 'Strain gauge', cat: 'Motors and sensors', pre: 'R', pins: H, box: [-18, -12, 18, 12], params: [num('eps', 'Strain', 'ε', '500u'), num('r0', 'Resistance at rest', 'Ω', '350'), num('gf', 'Gauge factor', '', '2')], draw: () => box(-18, -11, 36, 22, 'body') + p('M-30 0H-18M18 0H30M-18 0H-12V-7H-7V7H-2V-7H3V7H8V-7H12V0H18', 'thin'), label: q => val(q, 'eps', 'ε'), m: q => ['R', { r: n(q.r0) * (1 + n(q.gf) * n(q.eps)) }] },

    /* ------------------------------------------------- meters and drawing */
    PROBE: { name: 'Voltage probe', cat: 'Meters and labels', key: 'B', pre: 'out', pins: [[0, 0]], box: [0, -22, 30, 0], params: [], draw: () => '', probe: true, net: true, hideName: true },
    LABEL: { name: 'Net label', cat: 'Meters and labels', key: 'N', pre: 'net', pins: [[0, 0]], box: [0, -10, 30, 10], params: [], draw: () => '', net: true, hideName: true, tip: 'Points with the same label are connected.' },
    AM: { name: 'Ammeter', cat: 'Meters and labels', key: 'A', pre: 'A', pins: H, box: [-14, -14, 14, 14], params: [], draw: () => p('M-30 0H-14M14 0H30') + circ(0, 0, 14, 'body'), txt: () => [[0, 0, 'A', 'b']], label: () => '', m: () => ['V', { wave: 'dc', v: 0, rs: 1e-6, ac: 0 }] },
    VM: { name: 'Voltmeter', cat: 'Meters and labels', pre: 'VM', pins: H, box: [-14, -14, 14, 14], params: [], draw: () => p('M-30 0H-14M14 0H30') + circ(0, 0, 14, 'body') + p('M-23-7H-17M-20-10V-4', 'thin'), txt: () => [[0, 0, 'V', 'b']], label: () => '', m: () => ['R', { r: 1e7 }] },
    TEXT: { name: 'Text note', cat: 'Meters and labels', pre: 'note', pins: [], box: [0, -10, 60, 6], params: [{ k: 'text', label: 'Text', def: 'Note', type: 'text' }], draw: () => '', hideName: true, note: true },
  };
  D.PNP.params = D.NPN.params; D.PMOS.params = D.NMOS.params;
  CB.cats = ['Sources', 'Passive', 'Semiconductors', 'Amplifiers and ICs', 'Switches', 'Logic', 'Signal blocks', 'Motors and sensors', 'Meters and labels'];
  /** complete set of values for a part, with defaults filled in */
  CB.vals = part => { const d = D[part.t], o = {}; for (const q of d.params) if (!(q.k in o)) o[q.k] = q.def; return Object.assign(o, part.p); };
})(typeof window !== 'undefined' ? window : globalThis);
