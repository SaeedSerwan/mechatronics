/*! Circuit Bench: guided labs. Every step is checked against a real run of the student's circuit.
 *  q  = question with a number: ans, tol (fraction), unit
 *  do = change to make on the bench: test(a) looks at the student's circuit
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  /** measurements on a circuit, used by the step checks */
  CB.probe = function (c) {
    const cache = {};
    const run = (mode, over) => { const k = mode + JSON.stringify(over || {}); return cache[k] || (cache[k] = CB.run(Object.assign({}, c, { sim: Object.assign({}, c.sim, { mode, pid: '', step: '' }, over) }), mode)[0]); };
    const a = {
      c, run, val: (id, k) => { const p = c.parts.find(q => q.id === id); return p ? CB.parse(CB.vals(p)[k]) : NaN; },
      dc: s => run('dc').get(s).re[0],
      at: (s, t, stop) => { const r = run('tran', stop && { stop }), y = r.get(s).re; return y[Math.min(r.n - 1, Math.round(t / r.dt))]; },
      span: (s, t0, t1, stop) => { const r = run('tran', stop && { stop }), y = r.get(s).re; let lo = Infinity, hi = -Infinity; for (let i = 0; i < r.n; i++) if (r.t[i] >= t0 && r.t[i] <= t1) { lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i]); } return { lo, hi, pp: hi - lo }; },
      gain: (s, f) => { const r = run('ac', { f0: String(f), f1: String(f * 1.5) }), g = r.get(s); return Math.hypot(g.re[0], g.im[0]); },
      line: (s, f) => { const r = run('tran', { stop: '5m' }), F = CB.fft(r.get(s).re, r.dt); let m = 0; for (let i = 0; i < F.f.length; i++) if (Math.abs(F.f[i] - f) < 500) m = Math.max(m, F.m[i]); return m; },
    }; return a;
  };
  const near = (x, y, tol) => Math.abs(x - y) <= Math.abs(y) * tol;
  CB.labs = [
    { id: 'divider', area: 'ee', ex: 'divider', title: 'Voltage divider and loading', time: '15 min', goal: 'Predict a divider voltage, then see why a load changes it.', steps: [
      { t: 'R1 is 1 kΩ and R2 is 2 kΩ, fed from 12 V. Work out the voltage at <b>out</b> before you run anything.', q: { ask: 'V(out)', ans: 8, tol: 0.01, unit: 'V' }, hint: 'V(out) = 12 × R2 / (R1 + R2).' },
      { t: 'Now connect a load. Place a new resistor of <b>2 kΩ</b> between <b>out</b> and ground, next to R2.', do: { test: a => near(a.dc('V(out)'), 6, 0.01) && a.c.parts.filter(p => p.t === 'R').length >= 3, yes: 'V(out) fell from 8 V to 6 V, because R2 and the load in parallel are only 1 kΩ.', no: 'V(out) should become 6 V. Check that the new resistor is 2k and touches both out and ground.' }, hint: 'Press R, click to place, press R again to rotate it, and drag from its pins to wire it.' },
      { t: 'How much current does V1 deliver with the load connected?', q: { ask: 'Supply current', ans: 6e-3, tol: 0.02, unit: 'A' }, hint: 'The total resistance is 1 kΩ + 1 kΩ. You can type 6m for 6 mA style answers.' },
      { t: 'Leave the load in place and change <b>R1</b> so that the output is 8 V again, within 1 %.', do: { test: a => near(a.dc('V(out)'), 8, 0.01) && near(a.val('R2', 'r'), 2000, 0.01) && near(a.val('V1', 'v'), 12, 0.01) && a.c.parts.filter(p => p.t === 'R').length >= 3, yes: 'R1 has to be half of the 1 kΩ below it, so 500 Ω.', no: 'V(out) is not at 8 V yet. Keep V1, R2 and the load as they are.' }, hint: 'The lower part is now 1 kΩ. Which R1 leaves two thirds of 12 V across it?' }] },
    { id: 'rc', area: 'ee', ex: 'rc', title: 'The RC time constant', time: '20 min', goal: 'Connect the shape of a charging curve with R and C.', steps: [
      { t: 'With R1 = 1 kΩ and C1 = 1 µF, what is the time constant?', q: { ask: 'τ', ans: 1e-3, tol: 0.02, unit: 's' }, hint: 'τ = R × C. Type 1m for one millisecond.' },
      { t: 'Run the time simulation. The switch closes at 1 ms. Click on the plot one time constant later and read <b>vc</b>.', q: { ask: 'V(vc) at t = 2 ms', ans: 5 * (1 - Math.exp(-1)), tol: 0.02, unit: 'V' }, hint: 'It is 63.2 % of the final value.' },
      { t: 'How much current flows into C1 just after the switch closes?', q: { ask: 'Peak I(C1)', ans: 5e-3, tol: 0.03, unit: 'A' }, hint: 'An empty capacitor behaves like a short circuit, so all 5 V are across R1.' },
      { t: 'Change <b>R1</b> or <b>C1</b> so that the time constant becomes 2.2 ms.', do: { test: a => near(a.at('V(vc)', 3.2e-3, '8m'), 5 * (1 - Math.exp(-1)), 0.015), yes: 'The curve now reaches 3.16 V at 2.2 ms after the switch closes.', no: 'The voltage 2.2 ms after switching is not 63 % of 5 V yet.' }, hint: 'R × C must be 0.0022.' }] },
    { id: 'rectifier', area: 'ee', ex: 'rectifier', title: 'Rectifier and ripple', time: '25 min', goal: 'Turn AC into DC and size the smoothing capacitor.', steps: [
      { t: 'The source is 50 Hz. Run the simulation. What is the frequency of the ripple at <b>out</b>?', q: { ask: 'Ripple frequency', ans: 100, tol: 0.02, unit: 'Hz' }, hint: 'A bridge uses both half waves.' },
      { t: 'Read the highest value of <b>out</b>. It is lower than 12 V because the current passes two diodes.', q: { ask: 'Peak V(out)', ans: a => a.span('V(out)', 0.04, 0.08).hi, tol: 0.03, unit: 'V' }, hint: 'Look at the Max column below the plot.' },
      { t: 'Choose <b>C1</b> so that the ripple is less than 0.3 V peak to peak. Do not change the load.', do: { test: a => a.span('V(out)', 0.18, 0.22, '0.22').pp < 0.3 && near(a.val('RL', 'r'), 220, 0.01), yes: 'The ripple is about I / (2 f C), so more capacitance means less ripple.', no: 'The ripple is still above 0.3 V.' }, hint: 'The present 470 µF gives several hundred millivolts. Ripple falls in proportion to C.' }] },
    { id: 'opamp', area: 'ee', ex: 'inv', title: 'Op-amp gain and clipping', time: '20 min', goal: 'Set a gain with two resistors and find the limit of the output.', steps: [
      { t: 'What is the gain of this amplifier? Include the sign.', q: { ask: 'Gain', ans: -10, tol: 0.01, unit: '' }, hint: 'Gain = −R2 / R1.' },
      { t: 'The output cannot go beyond ±14 V. What is the largest input amplitude without clipping?', q: { ask: 'Largest amplitude', ans: 1.4, tol: 0.03, unit: 'V' }, hint: 'Divide the output limit by the size of the gain.' },
      { t: 'Change <b>R2</b> so that a 0.5 V input gives a 2.35 V output amplitude.', do: { test: a => near(a.span('V(out)', 1e-3, 4e-3, '4m').hi, 2.35, 0.02) && near(a.val('V1', 'amp'), 0.5, 0.01), yes: 'The gain is now −4.7.', no: 'The output amplitude is not 2.35 V yet.' }, hint: '2.35 / 0.5 = 4.7.' }] },
    { id: 'lowpass', area: 'tel', ex: 'lowpass', title: 'Low-pass filter for speech', time: '20 min', goal: 'Read a Bode plot and design a filter for a telephone channel.', steps: [
      { t: 'Work out the cut-off frequency for R1 = 1.6 kΩ and C1 = 100 nF.', q: { ask: 'Cut-off frequency', ans: 1 / (2 * Math.PI * 1.6e-4), tol: 0.02, unit: 'Hz' }, hint: 'f = 1 / (2πRC).' },
      { t: 'Run the frequency sweep and click the curve near 10 kHz, ten times the cut-off. What is the gain in dB?', q: { ask: 'Gain at 10 kHz', ans: a => 20 * Math.log10(a.gain('V(out)', 1e4)), tol: 0.03, unit: 'dB' }, hint: 'A first-order filter loses 20 dB per decade.' },
      { t: 'Telephone speech ends at 3.4 kHz. Change <b>R1</b> or <b>C1</b> so that the gain is −3 dB there.', do: { test: a => near(a.gain('V(out)', 3400), Math.SQRT1_2, 0.02), yes: 'The cut-off is at 3.4 kHz.', no: 'The gain at 3.4 kHz should be 0.707.' }, hint: 'Keep 100 nF and solve R = 1 / (2πfC).' }] },
    { id: 'am', area: 'tel', ex: 'am', title: 'AM and its sidebands', time: '25 min', goal: 'Relate the shape of an AM signal to the lines in its spectrum.', steps: [
      { t: 'The carrier is 20 kHz and the message is 1 kHz. At which frequency is the <b>lower</b> sideband?', q: { ask: 'Lower sideband', ans: 19000, tol: 0.005, unit: 'Hz' }, hint: 'fc − fm.' },
      { t: 'Run the simulation and choose Spectrum. Zoom in around 20 kHz. How tall is one sideband?', q: { ask: 'Sideband amplitude', ans: 0.4, tol: 0.06, unit: 'V' }, hint: 'With modulation index m = 0.8 each sideband is m/2 of the carrier.' },
      { t: 'How much bandwidth does the AM signal need?', q: { ask: 'Bandwidth', ans: 2000, tol: 0.02, unit: 'Hz' }, hint: 'From the lower to the upper sideband.' },
      { t: 'The carrier line holds no information. Change the source <b>VM</b> so that the carrier disappears and the sidebands stay.', do: { test: a => a.line('V(am)', 20000) < 0.45 && a.line('V(am)', 19000) > 0.05 && Math.abs(a.val('VM', 'off')) < 0.01, yes: 'This is double-sideband suppressed-carrier modulation.', no: 'The carrier line at 20 kHz is still there.' }, hint: 'The carrier comes from the constant part of the message.' }] },
    { id: 'line', area: 'tel', ex: 'line', title: 'Reflections on a cable', time: '25 min', goal: 'Measure a reflection and remove it by matching the load.', steps: [
      { t: 'The cable has Z₀ = 50 Ω and the load is 150 Ω. Work out the reflection coefficient at the load.', q: { ask: 'Γ', ans: 0.5, tol: 0.02, unit: '' }, hint: 'Γ = (RL − Z₀) / (RL + Z₀).' },
      { t: 'The step starts at 5 ns and one trip takes 20 ns. When does the reflection arrive back at <b>near</b>?', q: { ask: 'Arrival time', ans: 45e-9, tol: 0.03, unit: 's' }, hint: '5 ns plus there and back. Type 45n for nanoseconds.' },
      { t: 'Run the simulation. What voltage does <b>near</b> show between 10 ns and 40 ns, before the reflection returns?', q: { ask: 'V(near)', ans: 1, tol: 0.02, unit: 'V' }, hint: 'RS and the cable form a divider of 50 Ω and 50 Ω.' },
      { t: 'Change <b>RL</b> so that nothing is reflected.', do: { test: a => a.span('V(near)', 30e-9, 140e-9, '150n').pp < 0.01 && near(a.val('T1', 'z0'), 50, 0.01), yes: 'The load equals Z₀, so all the power is absorbed.', no: 'V(near) still changes when the reflection arrives.' }, hint: 'The reflection coefficient must be zero.' }] },
    { id: 'motor', area: 'mec', ex: 'motor', title: 'DC motor: speed, current and load', time: '25 min', goal: 'Explain the starting current and predict the effect of a load.', steps: [
      { t: 'The motor has K = 0.05 V·s/rad. Ignoring losses, how fast does it turn at 12 V?', q: { ask: 'Ideal speed', ans: 240, tol: 0.02, unit: 'rad/s' }, hint: 'At full speed the back-EMF K·ω equals the supply voltage.' },
      { t: 'What current would flow if the rotor were held still? The armature resistance is 1 Ω.', q: { ask: 'Stall current', ans: 12, tol: 0.02, unit: 'A' }, hint: 'Without rotation there is no back-EMF, so I = V / R.' },
      { t: 'Run the simulation. A load of 0.1 N·m arrives at 0.15 s. Read the current at the end.', q: { ask: 'I(M1) at 0.3 s', ans: a => a.at('I(M1)', 0.3, '0.3'), tol: 0.04, unit: 'A' }, hint: 'Torque = K × I, so the load needs 2 A and friction adds a little.' },
      { t: 'Change <b>V1</b> so that the unloaded motor turns at 100 rad/s just before the load arrives.', do: { test: a => near(a.at('W(M1)', 0.149, '0.3'), 100, 0.03) && near(a.val('M1', 'k'), 0.05, 0.01), yes: 'Speed follows voltage almost in proportion.', no: 'The speed at 0.149 s is not within 3 rad/s of 100.' }, hint: 'About 12 V gives 238 rad/s. Scale it.' }] },
    { id: 'pid', area: 'mec', ex: 'speed', title: 'Tuning a speed controller', time: '30 min', goal: 'See what P and I do, then tune the controller.', steps: [
      { t: 'The speed sensor gives 0.01 V per rad/s and the setpoint is 1.5 V. Which speed is wanted?', q: { ask: 'Target speed', ans: 150, tol: 0.01, unit: 'rad/s' }, hint: 'Divide the setpoint by the sensor constant.' },
      { t: 'Set <b>Ki to 0</b> in PID1 and run. The motor never quite reaches the target.', do: { test: a => a.val('PID1', 'ki') === 0 && a.at('V(speed)', 0.29, '0.5') < 1.45, yes: 'A proportional controller needs an error to produce an output, so some error always remains.', no: 'Set only Ki to 0 and keep Kp at 10.' }, hint: 'Click PID1 and edit the integral gain.' },
      { t: 'Now tune it: less than 5 % overshoot, and within 2 % of the target both at 0.29 s and at 0.5 s, after the load has arrived.', do: { test: a => a.span('V(speed)', 0, 0.3, '0.5').hi < 1.575 && near(a.at('V(speed)', 0.29, '0.5'), 1.5, 0.02) && near(a.at('V(speed)', 0.499, '0.5'), 1.5, 0.02) && near(a.val('SP', 'amp'), 1.5, 0.001) && near(a.val('M1', 'tl'), 0.15, 0.01), yes: 'The integral term removes the remaining error, even with the load.', no: 'Not yet. Look at the overshoot first, then at the value at 0.5 s.' }, hint: 'Start with Kp = 10 and raise Ki in steps: 100, 200, 500.' }] },
    { id: 'servo', area: 'mec', ex: 'servo', title: 'A robot joint that stops in place', time: '25 min', goal: 'Use derivative action to damp a position servo.', steps: [
      { t: 'The command is 1.57 V and one volt stands for one radian. How many degrees is that?', q: { ask: 'Angle', ans: 90, tol: 0.01, unit: '°' }, hint: 'Multiply by 180/π.' },
      { t: 'Set <b>Kd to 0</b>, run, and press play to watch the rotor.', do: { test: a => a.val('PID1', 'kd') === 0 && a.span('V(angle)', 0, 0.4, '0.4').hi > 1.57 * 1.1, yes: 'Without damping the joint overshoots the target and swings back.', no: 'Set only Kd to 0 and keep Kp at 20.' }, hint: 'Click PID1 and edit the derivative gain.' },
      { t: 'Bring the overshoot below 2 % and settle within 2 % of the target by 0.12 s.', do: { test: a => { const s = a.span('V(angle)', 0, 0.4, '0.4'), e = a.span('V(angle)', 0.12, 0.4, '0.4'); return s.hi < 1.57 * 1.02 && e.lo > 1.57 * 0.98 && near(a.val('SP', 'amp'), 1.57, 0.001); }, yes: 'The derivative term brakes the motor before it reaches the target.', no: 'It is still too slow or overshoots too much.' }, hint: 'Try Kd between 0.2 and 1. If it becomes too slow, raise Kp as well.' }] },
  ];
})(typeof window !== 'undefined' ? window : globalThis);
