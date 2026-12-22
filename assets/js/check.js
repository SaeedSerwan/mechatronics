/*! Circuit Bench: looks for common mistakes in a circuit
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {}, F = CB.fmt;
  /* pins that may stay open */
  const FREE = { MOTOR: [2, 3], T555: [4], RELAY: [3, 4], DFF: [2, 3], SRL: [2, 3], TFF: [2, 3], JK: [3, 4], CNT: [1, 2, 3, 4, 5], ADC: [1, 2, 3, 4], SPDT: [1, 2], ROT: [1, 2, 3, 4], UNO: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], DAC: [0, 1, 2, 3], SEG: [0, 1, 2, 3] };
  /* which pins are joined for direct current; 'g' = held by the part itself */
  const PATH = { C: [], XFMR: [[0, 1], [2, 3]], POT: [[0, 1, 2]], NMOS: [[0, 2]], PMOS: [[0, 2]], NPN: [[0, 1, 2]], PNP: [[0, 1, 2]], NJF: [[0, 1, 2]], PJF: [[0, 1, 2]], BRIDGE: [[0, 1, 2, 3]], VCVS: [[2, 3]], VCCS: [[2, 3]], VSW: [[0, 1]], RELAY: [[0, 1], [2, 3, 4]], MOTOR: [[0, 1], [2, 'g'], [3, 'g']], STEP: [[0, 1], [2, 3]], V3: [[0, 1, 2, 3]], SPDT: [[0, 1, 2]], ROT: [[0, 1, 2, 3, 4]], T555: [[0, 2, 4, 6, 7]], REG: [[1, 2]], TLINE: [[0, 1]], OPS: [[2, 'g'], [3, 4]], UNO: [Array.from({ length: 20 }, (_, i) => i)], SONAR: [[0, 1, 2, 3]], LCD: [[0, 1, 2, 3, 4, 5, 6, 7]], SERVO: [[0, 1]] };
  const PASSIVE = { R: 1, C: 1, L: 1, D: 1, Z: 1, LED: 1, POT: 1, LDR: 1, NTC: 1, RTD: 1, STR: 1, AM: 1, SW: 1, NPN: 1, PNP: 1, NMOS: 1, PMOS: 1, LAMP: 1 };

  CB.check = function (c) {
    const out = [], add = (level, text, fix, ids) => out.push({ level, text, fix, ids: ids || [] }), P = CB.parts;
    const real = c.parts.filter(p => P[p.t].m); if (!real.length) { add('error', 'The sheet is empty.', 'Place a source, some parts and a ground.'); return out; }
    const N = CB.nets(c), list = a => a.length > 4 ? a.slice(0, 4).join(', ') + ` and ${a.length - 4} more` : a.join(', ').replace(/, ([^,]*)$/, ' and $1');
    if (!N.ground) add('error', 'There is no ground.', 'Add a ground symbol (key G) to the wire that should be 0 V. Every voltage is measured from it.');
    const cnt = {}; for (const p of c.parts) for (const k of N.net[p.id]) cnt[k] = (cnt[k] || 0) + 1;

    /* pins and wires that lead nowhere */
    for (const p of c.parts) {
      const d = P[p.t], pn = d.pn; if (d.note || d.probe || (d.net && cnt[N.net[p.id][0]] > 1)) { if (d.probe && cnt[N.net[p.id][0]] < 2) add('warn', `The probe ${p.id} does not touch anything.`, 'Move its tip onto a wire or a pin.', [p.id]); continue; }
      const open = N.net[p.id].map((k, i) => cnt[k] < 2 && !(FREE[p.t] || []).includes(i) ? i : -1).filter(i => i >= 0);
      if (d.net) add('warn', `The label ${p.id.replace(/~\d+$/, '')} is used only once.`, 'Give a second label the same name to connect the two places.', [p.id]);
      else if (open.length) add('warn', open.length === d.pins.length ? `${d.ground ? 'A ground symbol' : p.id} is not connected.` : `${p.id}: ${pn ? `the ${pn[open[0]]} pin is` : 'one end is'} not connected.`, 'Drag from the pin to a wire. A wire that only passes by does not connect.', [p.id]);
      if (d.pins.length === 2 && N.net[p.id][0] === N.net[p.id][1]) { if (/^(BAT|VS|BV)$/.test(p.t)) add('error', `${p.id} is short-circuited: a wire joins its two ends.`, 'Remove the wire across it.', [p.id]); else add('warn', `${p.id} has no effect, because a wire joins its two ends.`, 'Remove the wire across it, or delete the part.', [p.id]); }
    }
    let ends = 0; for (const w of c.wires) for (const [x, y] of [[w[0], w[1]], [w[2], w[3]]]) { const pin = Object.values(N.pin).some(a => a.includes(x + ',' + y)), j = c.wires.filter(q => CB.onWire(q, x, y)).length; if (!pin && j < 2) ends++; }
    if (ends) add('tip', ends === 1 ? 'One wire ends in the air.' : `${ends} wire ends are in the air.`, 'Connect them or delete them.');

    /* direct-current path to ground */
    if (N.ground) {
      const par = {}, find = a => { while (par[a] !== undefined && par[a] !== a) a = par[a]; return a; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
      for (const p of real) { const n = N.net[p.id], g = PATH[p.t] || (n.length === 2 && !/^(FILT|TF|NOT|BUF|SCH)$/.test(p.t) ? [[0, 1]] : P[p.t].gnd ? [[0, 'g']] : /^(SEG)$/.test(p.t) ? [] : /^(FILT|TF|NOT|BUF|SCH)$/.test(p.t) ? [[1, 'g']] : n.map((k, i) => [i, 'g']).filter((q, i) => /out|Q|D\d|Y/.test((P[p.t].pn || [])[i] || ''))); for (const s of g) for (let i = 1; i < s.length; i++) join(s[i] === 'g' ? 0 : n[s[i]], n[s[0]]); }
      const iso = new Set(); for (const p of real) if (p.t === 'XFMR') for (const k of N.net[p.id]) iso.add(find(k));   // the mains side of a transformer is isolated on purpose
      const fl = real.filter(p => N.net[p.id].some((k, i) => cnt[k] > 1 && !(FREE[p.t] || []).includes(i) && find(k) !== find(0) && !iso.has(find(k)))).map(p => p.id);
      if (fl.length) add('warn', `${list(fl)}: some pins have no direct-current path to ground, so their voltage is not defined.`, 'Connect that part of the circuit to ground, for example through a resistor of 1 MΩ.', fl);
    }

    const held0 = new Set([0]);
    /* a coil that is switched needs a diode */
    const at = k => c.parts.flatMap(p => N.net[p.id].map((q, i) => q === k ? [p, i] : null).filter(Boolean));
    for (const p of c.parts) if (p.t === 'RELAY' || p.t === 'MOTOR') for (const k of N.net[p.id].slice(0, 2)) {
      const q = at(k), sw = q.filter(([z, i]) => /^(NPN|PNP|NMOS|PMOS|NJF|PJF)$/.test(z.t) ? i !== 1 : /^(SW|VSW|BTN|SPDT)$/.test(z.t) ? i < 3 : false); if (!sw.length || q.some(([z]) => /^(D|Z|BRIDGE)$/.test(z.t)) || (sw.some(([z]) => z.t === 'NMOS') && sw.some(([z]) => z.t === 'PMOS')) || N.net[p.id].slice(0, 2).every(z => held0.has(z))) continue;
      add('warn', `${sw[0][0].id} switches the coil of ${p.id}, and there is no diode across it.`, 'A coil pushes the voltage up sharply when it is switched off. Place a diode across it, with the cathode at the + supply.', [p.id, sw[0][0].id]); break;
    }

    /* op-amp feedback */
    const adj = {}; const held = new Set([0]); for (const p of c.parts) { const n = N.net[p.id]; if (/^(BAT|VS|BV)$/.test(p.t) && n.includes(0)) n.forEach(k => held.add(k)); if (P[p.t].gnd) held.add(n[0]); if (PASSIVE[p.t]) for (const a of n) for (const b of n) if (a !== b) (adj[a] = adj[a] || new Set()).add(b); }
    const amps = {}; for (const p of c.parts) if (p.t === 'OPA' || p.t === 'OPS') {
      const n = N.net[p.id], seen = new Set([n[2]]), st = [n[2]]; while (st.length) { const k = st.pop(); if (held.has(k)) continue; for (const b of adj[k] || []) if (!seen.has(b) && !held.has(b)) { seen.add(b); st.push(b); } }
      const neg = seen.has(n[1]), pos = seen.has(n[0]); amps[p.id] = neg && !pos;
      if (!neg && pos) add('tip', `${p.id}: the feedback goes to the + input only.`, 'This is right for a Schmitt trigger or an oscillator. For an amplifier, swap the two inputs.', [p.id]);
      else if (!neg && cnt[n[2]] > 1) add('tip', `${p.id} has no feedback to its − input, so its output will sit at a limit.`, 'This is right for a comparator. An amplifier needs a resistor from the output to the − input.', [p.id]);
    }
    if (out.some(o => o.level === 'error')) return out;

    /* run it and compare with the ratings */
    const mode = (c.sim && c.sim.mode === 'tran') || c.parts.some(p => p.t === 'UNO') ? 'tran' : 'dc'; let r;
    try { r = CB.run(Object.assign({}, c, { sim: Object.assign({}, c.sim, { pid: '' }) }), mode)[0]; } catch (e) { add('error', e.message, 'Correct this first, then check again.', e.ids); return out; }
    const n = r.n, stat = f => { let m = 0, hi = -Infinity, lo = Infinity; for (let i = 0; i < n; i++) { const v = f(i); m += v; if (v > hi) hi = v; if (v < lo) lo = v; } return { mean: m / n, hi, lo, max: Math.max(Math.abs(hi), Math.abs(lo)) }; };
    const when = mode === 'tran' ? ' on average' : '';
    for (const p of real) {
      const e = r.comp.els.find(q => q.id === p.id), o = r.off[p.id], v = CB.vals(p), V = (k, i) => e.n[k] ? r.X[i * r.N + e.n[k] - 1] : 0, I = (k, i) => r.C[i * r.np + o + k], rate = (P[p.t].models && P[p.t].models[v.model] || {}).rate;
      const pw = () => stat(i => { let s = 0; for (let k = 0; k < e.n.length; k++) s += V(k, i) * I(k, i); return s; });
      if (p.t === 'R' || p.t === 'LAMP') { const lim = CB.parse(p.t === 'R' ? v.pmax : v.pw) * (p.t === 'R' ? 1 : 1.3), w = pw().mean; if (w > lim) add('warn', `${p.id} would overheat: ${F(w, 'W', 3)}${when}, but it is rated for ${F(CB.parse(p.t === 'R' ? v.pmax : v.pw), 'W', 3)}.`, p.t === 'R' ? 'Raise its resistance, or use a part with a higher power rating.' : 'Lower the voltage, or use a lamp with a higher rating.', [p.id]); }
      if (p.t === 'LED') { const i = stat(k => I(0, k)), u = stat(k => V(0, k) - V(1, k)); if (i.mean > 0.03 || i.hi > 0.1) add('warn', `${p.id} gets ${F(i.hi, 'A', 3)}. Most LEDs allow about 20 mA.`, 'Put a resistor in series, or make the present one larger.', [p.id]); else if (i.hi < 1e-6 && u.hi < 0.1 && u.lo < -0.5) add('warn', `${p.id} never lights, because it is the wrong way round.`, 'Select it and press F to mirror it.', [p.id]); }
      if (rate && /^(D|Z)$/.test(p.t)) { const i = stat(k => I(0, k)), u = stat(k => V(1, k) - V(0, k)), a = p.t === 'Z' ? -i.lo : i.mean; if (a > rate.i) add('warn', `${p.id} (${v.model}) carries ${F(a, 'A', 3)}, more than its limit of ${F(rate.i, 'A', 3)}.`, 'Reduce the current or choose a stronger part.', [p.id]); if (p.t === 'D' && u.hi > rate.v) add('warn', `${p.id} (${v.model}) blocks ${F(u.hi, 'V', 3)}, more than its limit of ${F(rate.v, 'V', 3)}.`, 'Choose a diode for a higher voltage.', [p.id]); }
      if (rate && /^(NPN|PNP|NMOS|PMOS|NJF|PJF)$/.test(p.t)) { const i = stat(k => I(0, k)), u = stat(k => V(0, k) - V(2, k)), w = pw().mean; if (i.max > rate.i) add('warn', `${p.id} (${v.model}) carries ${F(i.max, 'A', 3)}, more than its limit of ${F(rate.i, 'A', 3)}.`, 'Reduce the current or choose a stronger transistor.', [p.id]); if (u.max > rate.v) add('warn', `${p.id} (${v.model}) sees ${F(u.max, 'V', 3)}, more than its limit of ${F(rate.v, 'V', 3)}.`, 'A coil that is switched off causes such peaks. Add a diode across it, or choose a transistor for a higher voltage.', [p.id]); if (w > rate.p) add('warn', `${p.id} (${v.model}) turns ${F(w, 'W', 3)} into heat${when}. Without a heat sink it can take about ${F(rate.p, 'W', 3)}.`, 'Switch it fully on and off, reduce the current, or add a heat sink.', [p.id]); }
      if (p.t === 'OPA' || p.t === 'OPS') {
        const y = i => V(2, i); let hit = 0; for (let i = 0; i < n; i++) { const hi = p.t === 'OPA' ? e.p.vp : V(3, i) - e.p.hp, lo = p.t === 'OPA' ? e.p.vn : V(4, i) + e.p.hn; if (y(i) > hi - 1e-3 || y(i) < lo + 1e-3) hit++; }
        if (amps[p.id] && hit > n * 0.03) add('tip', `${p.id} reaches its output limit${mode === 'tran' ? ` for ${Math.round(hit / n * 100)} % of the time` : ''}, so the signal is clipped.`, 'Lower the input or the gain, or raise the supply.', [p.id]);
        const i = stat(k => I(2, k)); if (rate && i.max > rate.i * 1.2) add('warn', `${p.id} (${v.model}) should deliver ${F(i.max, 'A', 3)}, but it can give about ${F(rate.i, 'A', 3)}.`, 'Use a larger load resistance or add a transistor.', [p.id]);
        if (p.t === 'OPS') { const s = stat(k => V(3, k) - V(4, k)); if (s.hi < 1.5) add('warn', `${p.id} has no supply voltage.`, 'Connect V+ and V− to a supply. V+ must be the higher one.', [p.id]); else if (rate && rate.v && s.hi > rate.v) add('warn', `${p.id} (${v.model}) has a supply of ${F(s.hi, 'V', 3)}, more than its limit of ${F(rate.v, 'V', 3)}.`, 'Lower the supply or choose another op-amp.', [p.id]); }
      }
      if (/^(BAT|VS|VCC|BV)$/.test(p.t)) { const i = stat(k => I(0, k)); if (i.max > 100) add('warn', `${p.id} delivers ${F(i.max, 'A', 3)}. This looks like a short circuit.`, 'Follow the wires from its + pin to the − pin. There should be a load on the way.', [p.id]); }
      if (p.t === 'UNO') {
        const b = r.boards[p.id], nm = n => n >= 14 ? 'A' + (n - 14) : 'pin ' + n, used = n => cnt[N.net[p.id][CB.unoTerm(n)]] > 1;
        for (let k = 2; k < 20; k++) { if (!(cnt[N.net[p.id][k]] > 1)) continue; const n = k < 8 ? 'A' + (k - 2) : 'Pin ' + (k - 6), i = stat(q => I(k, q)), u = stat(q => V(k, q) - V(1, q)); if (i.max > 0.04) add('warn', `${n} of ${p.id} carries ${F(i.max, 'A', 3)}. An Uno pin allows 40 mA, and 20 mA is a safe value.`, 'Use a larger series resistor. For motors, relays and lamps, let the pin drive a transistor.', [p.id]); if (u.hi > 5.6 || u.lo < -0.6) add('warn', `${n} of ${p.id} sees ${F(u.hi > 5.6 ? u.hi : u.lo, 'V', 3)}. The limits are 0 V and 5 V.`, 'Reduce the voltage with a divider before it reaches the board.', [p.id]); }
        const i5 = stat(q => -I(0, q)); if (i5.hi > 0.5) add('warn', `The 5V pin of ${p.id} delivers ${F(i5.hi, 'A', 3)}, but USB allows about 0.5 A.`, 'Give motors and servos their own supply, and connect the grounds.', [p.id]);
        for (const n of b.read) if (!used(n) && b.pins[CB.unoTerm(n)].mode !== 2) add('warn', `The sketch reads ${nm(n)}, but nothing is connected to it.`, 'Connect the sensor, or correct the pin number in the sketch.', [p.id]);
        for (const n of b.wrote) { if (!used(n) && n !== 13) add('tip', `The sketch switches ${nm(n)}, but nothing is connected to it.`, 'Check the pin number.', [p.id]); if (b.pins[CB.unoTerm(n)].mode !== 1) add('warn', `The sketch writes to ${nm(n)}, which is not set as an output.`, `Add pinMode(${n >= 14 ? nm(n) : n}, OUTPUT); to setup().`, [p.id]); }
        if (b.noPwm) add('tip', `Pin ${b.noPwm} of an Uno has no PWM, so analogWrite() only switches it on or off.`, 'Use one of the pins marked with ~: 3, 5, 6, 9, 10 or 11.', [p.id]);
        if (b.noBegin) add('warn', 'The sketch prints, but Serial has not been started.', 'Add Serial.begin(9600); to setup().', [p.id]);
      }
      if (p.t === 'LCD' && mode === 'tran') { const s = stat(k => V(1, k) - V(0, k)), l = r.lcds[p.id]; if (s.hi < 4) add('warn', `${p.id} has no supply voltage.`, 'Connect its 5V and GND pins.', [p.id]); else if (!(l && l.some(q => q.on && (q.a + q.b).trim()))) add('warn', `${p.id} shows nothing.`, 'Compare the order of the pins in LiquidCrystal lcd(RS, E, D4, D5, D6, D7) with the wires, and call lcd.begin(16, 2) in setup().', [p.id]); }
      if (p.t === 'RELAY') { const i = stat(k => I(0, k)), q = CB.parse(v.pull); if (i.max > 1e-4 && i.max < q) add('warn', `${p.id} never switches: its coil gets ${F(i.max, 'A', 3)} and needs ${F(q, 'A', 3)}.`, 'Raise the coil voltage or choose a relay with a more sensitive coil.', [p.id]); }
    }
    if (mode === 'tran' && !CB.signals(c).length) add('tip', 'There is nothing to plot.', 'Place a voltage probe (key B) on a wire.');
    const rank = { error: 0, warn: 1, tip: 2 }; return out.sort((a, b) => rank[a.level] - rank[b.level]);
  };

  /* ------------------------------------------------ automatic measurements */
  /** step response of the visible part of a trace: rise time 10–90 %, overshoot, settling time to 2 % */
  CB.stepInfo = function (x, y, a, b) {
    let i0 = 0, i1 = x.length - 1; while (i0 < i1 && x[i0] < a) i0++; while (i1 > i0 && x[i1] > b) i1--; const n = i1 - i0; if (n < 20) return null;
    const y0 = y[i0]; let y1 = 0, m = 0, lo = Infinity, hi = -Infinity; for (let i = i1 - Math.floor(n * 0.03); i <= i1; i++) { y1 += y[i]; m++; } y1 /= m; for (let i = i0; i <= i1; i++) { lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i]); }
    const d = y1 - y0; if (Math.abs(d) < 0.2 * (hi - lo) || hi - lo < 1e-12) return null; const f = i => (y[i] - y0) / d; let s = null, t1 = null, t9 = null, set = null, top = -Infinity, turns = 0, side = 0;
    for (let i = i0; i <= i1; i++) { const q = f(i); if (s === null && q > 0.01) s = x[i]; if (t1 === null && q >= 0.1) t1 = x[i]; if (t9 === null && q >= 0.9) t9 = x[i]; if (Math.abs(q - 1) > 0.02) set = x[Math.min(i + 1, i1)]; top = Math.max(top, q); const z = q > 1.05 ? 1 : q < 0.5 ? -1 : 0; if (z && z !== side) { if (side) turns++; side = z; } }
    if (turns > 6 || t9 === null) return null; return { rise: t9 - t1, over: Math.max(0, top - 1) * 100, settle: set === x[i1] ? null : Math.max(0, set - s) };
  };
  /** −3 dB points around the highest gain */
  CB.band = function (f, db, a, b) {
    let k = -1; for (let i = 0; i < f.length; i++) if (f[i] >= a && f[i] <= b && (k < 0 || db[i] > db[k])) k = i; if (k < 0) return null; const L = db[k] - 3.0103, at = (i, j) => { const u = (L - db[i]) / (db[j] - db[i]); return f[i] * Math.pow(f[j] / f[i], u); };
    let lo = null, hi = null; for (let i = k; i > 0; i--) if (db[i - 1] < L) { lo = at(i - 1, i); break; } for (let i = k; i < f.length - 1; i++) if (db[i + 1] < L) { hi = at(i, i + 1); break; } return { lo, hi, peak: f[k] };
  };
  /** total harmonic distortion from a spectrum, in percent */
  /** margins of an open loop: gain margin in dB, phase margin in degrees. ph is the unwrapped phase */
  CB.margins = function (f, db, ph, a, b) {
    const n = f.length, wrap = x => x - 360 * Math.floor((x + 180) / 360); let r = { fc: null, pm: null, fp: null, gm: null };
    for (let i = 1; i < n; i++) { if (f[i - 1] < a * (1 - 1e-9) || f[i] > b * (1 + 1e-9)) continue;
      if ((db[i - 1] > 0) !== (db[i] > 0)) { const q = db[i - 1] / (db[i - 1] - db[i]), pm = wrap(180 + ph[i - 1] + q * (ph[i] - ph[i - 1])); if (r.pm === null || Math.abs(pm) < Math.abs(r.pm)) { r.pm = pm; r.fc = f[i - 1] * Math.pow(f[i] / f[i - 1], q); } }
      const u = (ph[i - 1] + 180) / 360, v = (ph[i] + 180) / 360, k = Math.round((u + v) / 2); if ((u - k > 0) !== (v - k > 0) && Math.abs(u - v) < 0.5) { const q = (u - k) / (u - v), g = -(db[i - 1] + q * (db[i] - db[i - 1])); if (r.gm === null || Math.abs(g) < Math.abs(r.gm)) { r.gm = g; r.fp = f[i - 1] * Math.pow(f[i] / f[i - 1], q); } }
    } return r;
  };
  /** eye diagram: the signal cut into pieces of two symbols. NaN separates the pieces */
  CB.eye = function (t, y, T, t0) {
    const X = [], Y = []; let last = -1, lo = Infinity, hi = -Infinity; const B = 100, up = new Float64Array(B).fill(Infinity), dn = new Float64Array(B).fill(-Infinity);
    for (let i = 0; i < t.length; i++) if (t[i] >= t0) { lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i]); } const mid = (lo + hi) / 2; let n = 0;
    for (let i = 0; i < t.length; i++) {
      if (t[i] < t0) continue; const u = (t[i] - t0) / T + 1e-9, k = Math.floor(u), b = Math.min(B - 1, Math.floor((u - k) * B)); if (y[i] > mid) up[b] = Math.min(up[b], y[i]); else dn[b] = Math.max(dn[b], y[i]); n = k + 1;
      const s = Math.floor(u / 2); if (s !== last && last >= 0) { X.push(2 * T, NaN); Y.push(y[i], NaN); } last = s; X.push((u - 2 * s) * T); Y.push(y[i]);
    }
    let best = 0, h = -Infinity; const op = b => up[b] - dn[b]; for (let b = 0; b < B; b++) if (isFinite(op(b)) && op(b) > h) { h = op(b); best = b; } let w = 1; for (let k = 1; k < B && op((best + k) % B) > 0.1 * h; k++) w++; for (let k = 1; k < B && w < B && op((best - k + B) % B) > 0.1 * h; k++) w++;
    // the middle of the flat top is the best moment to decide
    let a = best, z = best; while (z - a < B - 1 && op((z + 1) % B) > 0.98 * h) z++; while (z - a < B - 1 && op((a - 1 + B) % B) > 0.98 * h) a--; const at = (((a + z + 1) / 2) % B + B) % B / B * T;
    return { x: Float64Array.from(X), y: Float64Array.from(Y), open: isFinite(h) ? h : 0, size: hi - lo, width: w / B * T, at, symbols: n };
  };
  /** values of a trace at t0, t0 + T, t0 + 2T … */
  CB.every = function (t, y, T, t0) { const r = []; let i = 0; for (let k = 0, q = t0; q <= t[t.length - 1] * (1 + 1e-9) && k < 20000; q = t0 + ++k * T) { while (i < t.length - 2 && t[i + 1] < q) i++; const f = (q - t[i]) / (t[i + 1] - t[i]); r.push(y[i] + Math.max(0, Math.min(1, f)) * (y[i + 1] - y[i])); } return Float64Array.from(r); };
  CB.thd = function (f, m) {
    let k = 3; for (let i = 3; i < f.length; i++) if (m[i] > m[k]) k = i; if (!(m[k] > 1e-9)) return null; const near = q => { let v = 0; for (let i = Math.max(0, Math.round(q) - 2); i <= Math.min(f.length - 1, Math.round(q) + 2); i++) v = Math.max(v, m[i]); return v; };
    let s = 0; for (let h = 2; h <= 10 && h * k < f.length; h++) s += near(h * k) ** 2; return Math.sqrt(s) / m[k] * 100;
  };
})(typeof window !== 'undefined' ? window : globalThis);
