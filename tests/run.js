/* Checks the solver against textbook answers and runs every example and lab.
 * Usage: node tests/run.js */
const CB = require('./load.js'); let bad = 0, n = 0;
const ok = (name, got, want, tol) => { n++; const e = Math.abs(got - want) / (Math.abs(want) || 1); if (!(e <= tol)) { bad++; console.log('FAIL', name, 'got', got, 'expected', want); } };
const ex = id => CB.examples.find(e => e.id === id).make();
const src = (id, p) => [id, 'VS', 0, 0, 0, p];
const mk = (parts, wires, sim) => CB.build({ title: 't', parts: [...parts, ['G1', 'GND', 0, 3]], wires, sim });

// linear circuits
let c = ex('rc'), a = CB.probe(c); ok('RC after one time constant', a.at('V(vc)', 2e-3), 5 * (1 - Math.exp(-1)), 1e-3);
a = CB.probe(ex('divider')); ok('divider', a.dc('V(out)'), 8, 1e-6); ok('divider power', a.dc('P(R1)'), 0.016, 1e-6);
a = CB.probe(ex('lowpass')); ok('low-pass at 1 kHz', a.gain('V(out)', 1000), 1 / Math.hypot(1, 2 * Math.PI * 1000 * 1.6e-4), 1e-4);
c = ex('rlc'); a = CB.probe(c); { const f = 1 / (2 * Math.PI * Math.sqrt(1e-2 * 1e-7)); ok('RLC at resonance', a.gain('V(out)', f), 1, 1e-3); }
{ // energy of a lossless LC tank after 20 cycles
  const T = 2 * Math.PI * Math.sqrt(1e-9), k = CB.build({ title: 'lc', parts: [['L1', 'L', 0, 0, 1, { l: '1m' }], ['C1', 'C', 6, 0, 1, { c: '1u', ic: '1' }], ['G1', 'GND', 0, 3], ['o', 'PROBE', 6, -3]], wires: ['L1.0 C1.0', 'L1.1 C1.1'], sim: { stop: String(20 * T) } }), r = CB.run(k, 'tran')[0]; ok('LC tank, 20 cycles', r.get('V(o)').re[r.n - 1], 1, 2e-3);
}
// AC against transient on the same circuit
c = ex('sallen'); { const g = CB.probe(c).gain('V(out)', 1000); c.sim.stop = '20m'; const s = CB.probe(c).span('V(out)', 0.015, 0.02); ok('Sallen-Key: time and frequency runs agree', s.pp / 2, g, 5e-3); }
// diode: I = Is exp(V/nVt)
c = mk([['V1', 'BAT', 0, 0, 0, { v: '0.6' }], ['D1', 'D', 6, 0, 1]], ['V1.0 D1.0', 'D1.1 V1.1']); ok('diode law', CB.probe(c).dc('I(D1)'), 1e-14 * (Math.exp(0.6 / 0.025852) - 1), 1e-4);
// transistor currents obey Kirchhoff
c = ex('ce'); { const r = CB.run(c, 'dc')[0], o = r.off.Q1, s = r.C[o] + r.C[o + 1] + r.C[o + 2]; ok('BJT currents sum to zero', 1 + s, 1, 1e-9); ok('BJT beta', r.C[o] / r.C[o + 1], 256, 0.12); }
// op-amp gain and bandwidth
a = CB.probe(ex('inv')); ok('inverting gain', a.gain('V(out)', 100), 10, 2e-3); ok('gain-bandwidth', a.gain('V(out)', 1e6 / 11), 10 / Math.SQRT2, 5e-3);
// 555: 0.693 (R1 + 2 R2) C
c = ex('555'); c.sim.stop = '4'; { const r = CB.run(c, 'tran')[0], y = r.get('V(out)').re, up = []; for (let i = 1; i < r.n; i++) if (y[i] > 4 && y[i - 1] <= 4 && r.t[i] > 0.1) up.push(r.t[i]); ok('555 period', (up[up.length - 1] - up[0]) / (up.length - 1), Math.LN2 * 76e3 * 1e-5, 0.01); }
// cable
a = CB.probe(ex('line')); ok('incident wave', a.at('V(near)', 30e-9), 1, 1e-3); ok('after reflection', a.at('V(near)', 60e-9), 1.5, 1e-3);
// motor steady state: V = R I + K w, K I = B w + TL
a = CB.probe(ex('motor')); { const K = 0.05, B = 2e-5, w = (12 * K - 0.1) / (K * K + B); ok('loaded motor speed', a.at('W(M1)', 0.3), w, 2e-3); }
// second-order step: overshoot exp(-pi z / sqrt(1 - z^2))
a = CB.probe(ex('msd')); { const z = 0.1; ok('mass-spring overshoot', a.span('V(x)', 0, 5).hi, 0.1 * (1 + Math.exp(-Math.PI * z / Math.sqrt(1 - z * z))), 3e-3); }
// AM sidebands
a = CB.probe(ex('am')); ok('AM sideband', a.line('V(am)', 19000), 0.4, 0.01);
// regulator, counter + DAC, math source, bridge
a = CB.probe(ex('supply')); ok('regulator', a.at('V(out)', 0.1), 5, 5e-3); a = CB.probe(ex('stair')); ok('DAC step 7', a.at('V(out)', 7.25e-3, '32m'), 5 * 8 / 16, 0.01);
a = CB.probe(ex('math')); ok('math source', a.span('V(out)', 0, 4e-3).hi, 4, 1e-3); ok('strain bridge', (() => { const r = CB.run(ex('strain'), 'dc')[0]; return r.get('V(out)').re[0]; })(), 0.5, 2e-3);

// new parts
ok('stepper: one full step', (() => { const k = CB.build({ title: 's', parts: [['VA', 'VS', 0, 0, 0, { wave: 'bits', amp: '5', freq: '50', polar: true, bits: '1100' }], ['VB', 'VS', 0, 10, 0, { wave: 'bits', amp: '5', freq: '50', polar: true, bits: '0110' }], ['M', 'STEP', 12, 4], ['G1', 'GND', 0, 3], ['G2', 'GND', 0, 13]], wires: ['VA.0 4,-3 4,1 M.0', 'VA.1 5,3 M.1', 'VB.0 5,7 5,5 M.2', 'VB.1 7,13 7,7 M.3'], sim: { stop: '0.4' } }), q = CB.probe(k); return (q.at('TH(M)', 0.39) - q.at('TH(M)', 0.19)) * 180 / Math.PI; })(), 18, 0.01);
ok('three-phase line voltage', (() => { const k = CB.build({ title: '3', parts: [['V', 'V3', 0, 0], ['RA', 'R', 8, -2], ['RB', 'R', 8, 0], ['RC', 'R', 8, 2], ['G1', 'GND', 0, 6], ['a', 'PROBE', 4, -2], ['b', 'PROBE', 4, 0]], wires: ['V.0 RA.0', 'V.1 RB.0', 'V.2 RC.0', 'RA.1 14,-2 14,0 RB.1', '14,0 14,2 RC.1', 'V.3 G1.0'], sim: { stop: '40m' } }); return CB.probe(k).span('V(a,b)', 0, 0.04).hi; })(), 230 * Math.sqrt(6), 1e-3);
ok('integral of a current', (() => { const k = ex('rc'), r = CB.run(k, 'tran')[0], y = r.get('integ(I(C1))').re; return y[r.n - 1]; })(), 5e-6, 5e-3);

// Arduino
const sketch = (code, stop) => { const k = CB.build({ title: 'a', parts: [['U', 'UNO', 0, 0, 0, { code }], ['G1', 'GND', -12, -7]], wires: ['U.1 G1.0'], sim: { stop: stop || '0.1' } }); try { return CB.run(k, 'tran')[0].boards.U.log.map(q => q[1]).join('').trim(); } catch (e) { return e.message; } };
const says = (name, body, want, pre) => { n++; const g = sketch(`${pre || ''}\nvoid setup(){Serial.begin(9600);${body}}\nvoid loop(){}`); if (g !== want) { bad++; console.log('FAIL sketch', name, JSON.stringify(g), 'expected', JSON.stringify(want)); } };
says('integer division', 'Serial.print(7/2);Serial.print(" ");Serial.print(7/2.0);', '3 3.50'); says('16-bit overflow', 'int a=32767;a++;Serial.print(a);', '-32768'); says('byte', 'byte c=250;c+=10;Serial.print(c);', '4'); says('unsigned long', 'unsigned long u=0;u--;Serial.print(u);', '4294967295');
says('recursion and map', 'Serial.print(f(5));Serial.print(" ");Serial.print(map(512,0,1023,0,255));', '120 127', 'long f(int n){return n<2?1:n*f(n-1);}'); says('arrays and sizeof', 'int a[]={3,1,2};int s=0;for(int i=0;i<sizeof(a)/sizeof(a[0]);i++)s+=a[i];Serial.print(s);', '6'); says('switch and define', 'switch(X){case 1:Serial.print("a");case 2:Serial.print("b");break;default:Serial.print("c");}', 'ab', '#define X 1');
says('missing semicolon', 'int x=1 int y;', 'Line 2: A ; is missing at the end of this line.'); says('wrong capital letters', 'digitalwrite(13,1);', 'Line 2: digitalwrite is not known. Did you mean digitalWrite?'); for (const w of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'window', 'globalThis', 'eval', 'Function']) says('no way out: ' + w, w + '();', `Line 2: ${w} is not declared.`); says('no way out of text', 'String s="a"; s.constructor(1);', 'Line 2: Text has no function .constructor().');
ok('sketch: blink timing', (() => { const k = ex('blink'), r = CB.run(k, 'tran')[0], y = r.get('V(led)').re, up = []; for (let i = 1; i < r.n; i++) if (y[i] > 2.5 && y[i - 1] <= 2.5) up.push(r.t[i]); return up[1] - up[0]; })(), 1, 3e-3);
ok('sketch: LED current', (() => { const r = CB.run(ex('blink'), 'tran')[0]; return Math.max(...r.get('I(D1)').re); })(), 0.013, 0.05);
ok('sketch: distance', parseFloat(CB.run(ex('distance'), 'tran')[0].boards.UNO1.log[0][1]), 150, 0.01); ok('sketch: interrupt counter', parseFloat(CB.run(ex('tacho'), 'tran')[0].boards.UNO1.log[0][1]), 3000, 0.001);
ok('sketch: PID holds the speed', CB.probe(ex('pidcode')).at('W(M1)', 0.45, '1'), 150, 0.04);

// automatic measurements
{ const k = ex('msd'), r = CB.run(k, 'tran')[0], m = CB.stepInfo(r.t, r.get('V(x)').re, 0, 5), z = 0.1; ok('measured overshoot', m.over, 100 * Math.exp(-Math.PI * z / Math.sqrt(1 - z * z)), 0.02); }
{ const k = ex('rc'); k.sim.stop = '12m'; const r = CB.run(k, 'tran')[0], m = CB.stepInfo(r.t, r.get('V(vc)').re, 0, 0.012); ok('measured rise time of RC', m.rise, Math.log(9) * 1e-3, 0.01); ok('measured settling of RC', m.settle, Math.log(50) * 1e-3, 0.02); }
{ const k = ex('lowpass'), r = CB.run(k, 'ac')[0], g = r.get('V(out)'), db = g.re.map((v, i) => 20 * Math.log10(Math.hypot(v, g.im[i]))); ok('measured cut-off', CB.band(r.f, db, 0, 1e9).hi, 994.7, 2e-3); }
{ const k = CB.build({ title: 'sq', parts: [['V1', 'VS', 0, 0, 0, { wave: 'square', amp: '1', freq: '1k' }], ['R1', 'R', 6, 0, 1], ['G1', 'GND', 0, 3], ['o', 'PROBE', 6, -3]], wires: ['V1.0 R1.0', 'R1.1 V1.1'], sim: { stop: '20m' } }), r = CB.run(k, 'tran')[0], F = CB.fft(r.get('V(o)').re, r.dt); ok('THD of a square wave, to the 9th', CB.thd(F.f, F.m), 100 * Math.sqrt(1 / 9 + 1 / 25 + 1 / 49 + 1 / 81), 0.03); }

// margins, eye, tolerance, display and typed input
{ const r = CB.run(ex('margin'), 'ac')[0], g = r.get('V(loop)'), db = g.re.map((v, i) => 20 * Math.log10(Math.hypot(v, g.im[i]))); let q = 0; const ph = g.re.map((v, i) => { let a = Math.atan2(g.im[i], v) * 180 / Math.PI; while (i && a - q > 180) a -= 360; while (i && a - q < -180) a += 360; return q = a; }); const m = CB.margins(r.f, db, ph, 0, 1e9);
  ok('gain margin', m.gm, 20 * Math.log10(120 / 20), 5e-3); ok('phase crossing', m.fp, Math.sqrt(2000) / 2 / Math.PI, 5e-3); let w = 1, z = 100; for (let i = 0; i < 60; i++) { const c = (w + z) / 2; 20 / (c * Math.hypot(1, c * 0.05) * Math.hypot(1, c * 0.01)) > 1 ? w = c : z = c; } ok('phase margin', m.pm, 90 - (Math.atan(w * 0.05) + Math.atan(w * 0.01)) * 180 / Math.PI, 5e-3); }
{ const t = Float64Array.from({ length: 8001 }, (_, i) => i / 1000), y = t.map(v => [1, 0, 1, 1, 0, 0, 1, 0, 1][Math.floor(v + 1e-9)] ? 1 : -1), e = CB.eye(t, y, 1, 0); ok('eye of clean bits', e.open, 2, 1e-6); ok('eye decides in the middle', e.at, 0.5, 0.05); }
{ const k = ex('divider'); k.sim.mc = '100'; k.sim.tolr = '5'; const v = CB.run(k, 'dc').map(r => r.get('V(out)').re[0]); ok('tolerance keeps the drawn value', v[0], 8, 1e-6); n++; const hi = 12 * 2.1 / 3.05, lo = 12 * 1.9 / 2.95; if (v.length !== 101 || Math.max(...v) > hi || Math.min(...v) < lo || Math.max(...v) - Math.min(...v) < 0.5 * (hi - lo)) { bad++; console.log('FAIL tolerance spread', Math.min(...v), Math.max(...v)); } }
{ const r = CB.run(ex('lcd'))[0], q = CB.lcdAt(r.lcds.LCD1, 2.4), want = 25 + 6 * Math.sin(2 * Math.PI * 0.1 * 2.1); n++; if (!q || q.a.trim() !== 'Temperature' || !/°C/.test(q.b) || Math.abs(parseFloat(q.b) - want) > 1.2) { bad++; console.log('FAIL lcd', q, want); } }
{ const b = CB.run(ex('command'))[0].boards.UNO1, s = b.log.map(q => q[1]).join(''); n++; if (s !== 'Brightness in percent?\nSet to 20\nSet to 100\nSet to 50\n') { bad++; console.log('FAIL typed input', s); } }

// the checker: sound examples are clean, broken ones are recognised
for (const e of CB.examples) { n++; const q = CB.check(e.make()).filter(o => o.level !== 'tip'); if (q.length) { bad++; console.log('FAIL checker on', e.id, q.map(o => o.text)); } }
const finds = (name, id, change, re) => { n++; const k = ex(id); change(k); const q = CB.check(k); if (!q.some(o => re.test(o.text))) { bad++; console.log('FAIL checker misses', name, q.map(o => o.text)); } }, par = (k, id) => k.parts.find(p => p.id === id);
finds('missing ground', 'divider', k => { k.parts = k.parts.filter(p => p.t !== 'GND'); }, /no ground/);
finds('loose pin', 'divider', k => { k.wires = k.wires.slice(1); }, /not connected/);
finds('short circuit', 'divider', k => { k.wires.push([0, -3, -3, -3], [-3, -3, -3, 3], [-3, 3, 0, 3]); }, /short-circuited/);
finds('reversed LED', '555', k => { par(k, 'D1').r = 3; }, /wrong way round/);
finds('LED current', '555', k => { par(k, 'R3').p.r = '10'; }, /LEDs allow/);
finds('hot resistor', 'divider', k => { par(k, 'R1').p.r = '10'; par(k, 'R2').p.r = '20'; }, /overheat/);
finds('missing flyback diode', 'relay', k => { k.parts = k.parts.filter(p => p.id !== 'D1'); }, /no diode across/);
finds('swapped op-amp inputs', 'inv', k => { const u = par(k, 'U1'); u.r = 0; u.f = 0; }, /\+ input only/);
finds('clipping', 'inv', k => { par(k, 'V1').p.amp = '3'; }, /clipped/);
finds('weak relay drive', 'relay', k => { par(k, 'V1').p.v = '2'; }, /never switches/);
finds('floating part', 'envelope', k => { k.parts.push({ id: 'R9', t: 'R', x: 40, y: 0, r: 1, f: 0, p: {} }, { id: 'V9', t: 'BAT', x: 34, y: 0, r: 0, f: 0, p: {} }); k.wires.push([34, -3, 40, -3], [34, 3, 40, 3]); }, /direct-current path/);

{ const u = c => c.parts.find(p => p.t === 'UNO').p, sw = (a, b) => k => { u(k).code = u(k).code.replace(a, b); };
finds('pin without pinMode', 'blink', sw('pinMode(13, OUTPUT);', ''), /not set as an output/); finds('Serial not started', 'dimmer', sw('Serial.begin(9600);', ''), /Serial has not been started/); finds('unconnected input', 'dimmer', sw('analogRead(A0)', 'analogRead(A3)'), /reads A3/); finds('LED without resistor', 'blink', k => { par(k, 'R1').p.r = '1'; }, /allows 40 mA/); finds('PWM on the wrong pin', 'dimmer', k => { u(k).code = u(k).code.replace(/9(?=[,)])/g, '8'); }, /no PWM/); }

for (const e of CB.examples) { const k = e.make(); for (const m of new Set(k.parts.some(p => p.t === 'UNO') ? ['tran'] : [k.sim.mode, 'dc'])) { n++; try { for (const r of CB.run(k, m)) for (const s of CB.signals(k)) if (r.get(s).re.some(v => !isFinite(v))) throw new Error('not finite: ' + s); } catch (x) { bad++; console.log('FAIL example', e.id, m, x.message); } } }
for (const L of CB.lessons) for (const b of L.body) if (b.demo) { n++; const d = b.demo; try { const k = d.build ? CB.build(d.build) : ex(d.ex); for (const q of (d.knobs || []).filter(q => q.at)) for (const v of [q.lo, q.hi]) { let m = k; for (const at of [].concat(q.at)) { const [id, key] = at.split('.'); m = CB.withVal(m, id, key, q.map ? q.map(v) : String(v)); } const r = CB.run(m, d.mode || 'tran')[0]; for (const s of d.sig || []) r.get(s); } } catch (x) { bad++; console.log('FAIL lesson', L.id, x.message); } }
for (const L of CB.labs) for (const s of L.steps) if (s.q) { n++; const w = typeof s.q.ans === 'function' ? s.q.ans(CB.probe(ex(L.ex))) : s.q.ans; if (!isFinite(w)) { bad++; console.log('FAIL lab', L.id); } }
console.log(`${n - bad} of ${n} checks passed`); process.exit(bad ? 1 : 0);
