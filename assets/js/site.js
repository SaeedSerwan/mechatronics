/*! Circuit Bench: home page demonstration, example gallery, lab list and part reference
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function () {
  'use strict';
  const CB = window.CB, $ = id => document.getElementById(id), esc = CB.esc, ex = id => CB.examples.find(e => e.id === id);
  const pic = id => CB.picture(ex(id).make(), { css: false, margin: 4 });

  /* ------------------------------------------------ demonstration (home) */
  if ($('demo')) {
    const both = (d, x) => { d.put('VA.amp', x / 2); d.put('VA.off', x / 2); d.put('VB.amp', x / 2); d.put('VB.off', x / 2); };
    const DEMOS = [
      { name: 'Reversing motor', ex: 'hbridge', sig: ['W(M1)', 'I(M1)'], names: ['Speed', 'Current'], knobs: [{ at: 'VS.v', also: both, label: 'Supply voltage', unit: 'V', lo: 6, hi: 12, step: 0.5, v: 12 }], secs: 9 },
      { name: 'LED flasher', ex: '555', sig: ['V(cap)', 'V(out)'], names: ['Capacitor voltage', 'Timer output'], knobs: [{ at: 'R2.r', label: 'Resistor R2', unit: 'Ω', lo: 10000, hi: 60000, step: 1000, v: 33000 }], secs: 7 },
      { name: 'AM receiver', ex: 'envelope', sig: ['V(rf)', 'V(out)'], names: ['Received signal', 'Recovered message'], knobs: [{ at: 'C1.c', label: 'Capacitor C1', unit: 'F', lo: 2e-9, hi: 6e-8, step: 1e-9, v: 1e-8 }], secs: 9 }];
    const pick = $('pick'); let cur = null; pick.innerHTML = DEMOS.map((d, i) => `<button role="tab" data-i="${i}">${d.name}</button>`).join('');
    const show = i => { if (cur) cur.end(); pick.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-selected', j === i)); const e = document.createElement('div'); $('demo').replaceChildren(e); cur = new CB.Demo(e, Object.assign({ h: 262, sh: 128 }, DEMOS[i])); };
    pick.onclick = e => { if (e.target.dataset.i) show(+e.target.dataset.i); }; show(0);
  }
  if ($('subjects')) {
    const T = { ee: ['rectifier', 'Resistors, capacitors, diodes, transistors, op-amps, timers and logic.'], tel: ['demod', 'Filters, AM and FM, receivers, noise, data links and reflections on cables.'], mec: ['servo', 'Motors, PWM and H-bridges, relays, sensors, power converters and PID control.'], ard: ['blink', 'Real sketches that switch LEDs, read sensors and control motors.'] };
    $('subjects').innerHTML = Object.keys(T).map(a => `<div><div class="pic">${pic(T[a][0])}</div><h3>${CB.areas[a]}</h3><p>${T[a][1]}</p><ul>${CB.lessons.filter(l => l.area === a).map(l => `<li><a href="lesson.html?l=${l.id}">${esc(l.title)}</a></li>`).join('')}</ul><p class="more"><a href="examples.html#${a}">${CB.examples.filter(e => e.area === a).length} example circuits</a></p></div>`).join('');
  }

  /* -------------------------------------------------------------- lessons */
  const read = () => { try { return JSON.parse(localStorage.getItem('cb:lessons')) || {}; } catch (e) { return {}; } };
  if ($('lessonlist')) {
    const R = read(); let n = 0; $('lessonlist').innerHTML = Object.keys(CB.areas).map(a => `<h2>${CB.areas[a]}</h2><ol class="lessons" start="${n + 1}">${CB.lessons.filter(l => l.area === a).map(l => `<li><a href="lesson.html?l=${l.id}"><i>${++n}</i><span><b>${esc(l.title)}</b><small>${esc(l.intro)}</small></span><em>${R[l.id] ? 'Done' : l.time}</em></a></li>`).join('')}</ol>`).join('');
  }
  if ($('lesson')) {
    const i = Math.max(0, CB.lessons.findIndex(l => l.id === new URLSearchParams(location.search).get('l'))), L = CB.lessons[i], nx = CB.lessons[i + 1], pv = CB.lessons[i - 1], hs = L.body.filter(b => b.h);
    document.title = L.title + ' · UTB Circuit Bench'; $('l-area').textContent = `Lesson ${i + 1} of ${CB.lessons.length}, ${CB.areas[L.area]}`; $('l-title').textContent = L.title; $('l-intro').textContent = L.intro;
    $('l-toc').innerHTML = hs.map((b, k) => `<a href="#s${k}">${esc(b.h)}</a>`).join('') + '<a href="#check">Check yourself</a>'; let h = 0;
    $('lesson').innerHTML = L.body.map((b, k) => (b.h ? `<h2 id="s${h++}">${esc(b.h)}</h2>` : '') + (b.p ? `<p>${b.p}</p>` : '') + (b.eq ? `<div class="eq">${b.eq}</div>` + (b.note ? `<p class="note">${b.note}</p>` : '') : '') + (b.table ? `<table>${b.table.map((r, j) => `<tr>${r.map(x => j ? `<td>${x}</td>` : `<th>${x}</th>`).join('')}</tr>`).join('')}</table>` : '') + (b.code ? `<pre class="code">${CB.highlight(b.code)}</pre>` : '') + (b.demo ? `<div data-demo="${k}"></div>` : '') + (b.ask ? `<h2 id="check">Check yourself</h2><fieldset data-ask="${k}"><legend>${b.ask}</legend>${b.opts.map((o, j) => `<button data-j="${j}">${o}</button>`).join('')}<p role="status"></p></fieldset>` : '')).join('')
      + `<div class="next">${L.lab ? `<a class="btn" href="bench.html?lab=${L.lab}">Do the lab for this lesson</a>` : `<a class="btn" href="examples.html#${L.area}">See related examples</a>`}${nx ? `<a class="btn ghost" href="lesson.html?l=${nx.id}">Next: ${esc(nx.title)}</a>` : `<a class="btn ghost" href="bench.html?new">Build your own circuit</a>`}${pv ? `<a class="back" href="lesson.html?l=${pv.id}">Previous: ${esc(pv.title)}</a>` : ''}</div>`;
    $('lesson').querySelectorAll('[data-demo]').forEach(e => { const b = L.body[+e.dataset.demo]; new CB.Demo(e, b.demo); });
    $('lesson').querySelectorAll('[data-ask]').forEach(f => { const b = L.body[+f.dataset.ask], m = f.querySelector('p'); f.onclick = e => { const j = e.target.dataset.j; if (j === undefined) return; const ok = +j === b.a; f.querySelectorAll('button').forEach(q => q.classList.remove('yes', 'no')); e.target.classList.add(ok ? 'yes' : 'no'); m.textContent = ok ? 'Correct. ' + b.why : 'Not quite. Try another answer.'; if (ok) { const R = read(); R[L.id] = 1; try { localStorage.setItem('cb:lessons', JSON.stringify(R)); } catch (x) { /* storage off */ } } }; });
  }

  /* -------------------------------------------------------------- gallery */
  if ($('gallery')) {
    const show = a => { if (!CB.areas[a]) a = ''; $('filter').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.a === a); b.setAttribute('aria-pressed', b.dataset.a === a); }); $('gallery').innerHTML = Object.keys(CB.areas).filter(k => !a || k === a).map(k => `<h2>${CB.areas[k]}</h2><div class="gal">${CB.examples.filter(e => e.area === k).map(e => `<a href="bench.html?ex=${e.id}"><div class="pic">${pic(e.id)}</div><b>${esc(e.title)}</b><p>${esc(e.desc)}</p></a>`).join('')}</div>`).join(''); };
    $('filter').innerHTML = `<button data-a="">All subjects</button>` + Object.entries(CB.areas).map(([k, v]) => `<button data-a="${k}">${v}</button>`).join('');
    $('filter').onclick = e => { const a = e.target.dataset.a; if (a !== undefined) { history.replaceState(null, '', a ? '#' + a : location.pathname + location.search); show(a); } }; show(location.hash.slice(1)); window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  }

  /* ----------------------------------------------------------------- labs */
  if ($('lablist')) {
    const done = l => { try { return (JSON.parse(localStorage.getItem('cb:lab:' + l.id)) || { done: [] }).done.filter(Boolean).length; } catch (e) { return 0; } };
    $('lablist').innerHTML = Object.keys(CB.areas).map(a => `<h3 class="labgroup">${CB.areas[a]}</h3><div>${CB.labs.filter(l => l.area === a).map(l => { const d = done(l), n = l.steps.length; return `<a class="labrow" href="bench.html?lab=${l.id}"><div class="pic">${pic(l.ex)}</div><div><b>${esc(l.title)}</b><p>${esc(l.goal)}</p></div><div class="st"><em>${d === n ? 'Complete' : d ? `${d} of ${n} done` : 'Start'}</em><span>${n} steps, ${l.time}</span></div></a>`; }).join('')}</div>`).join('');
  }

  /* ------------------------------------------------------- part reference */
  if ($('partlist')) {
    const P = CB.parts; $('partlist').innerHTML = CB.cats.map(k => `<h3>${k}</h3><table>${Object.keys(P).filter(t => P[t].cat === k).map(t => { const d = P[t], p = { id: d.probe ? 'V' : 'net', t, x: 0, y: 0, p: {} }, m = d.pins.length ? Math.max(...d.pins.flat().map(v => Math.abs(v) * 10), ...d.box.map(Math.abs)) + 3 : 20;
      const g = d.note ? '<text y="5" text-anchor="middle" style="font-size:18px">T</text>' : d.net ? CB.drawPart(p) : d.draw(CB.vals(p)) + (d.up ? d.up(CB.vals(p)) : ''), vb = d.net ? `-12 ${d.probe ? -32 : -21} 56 42` : `${-m} ${-m} ${2 * m} ${2 * m}`;
      const l = [...new Set(d.params.filter(q => !q.when).map(q => q.label.toLowerCase()))].join(', '); return `<tr><td><svg class="sch" viewBox="${vb}" aria-hidden="true">${g}</svg></td><td><b>${esc(d.name)}</b><small>${d.t === 'x' ? '' : esc(d.tip || (l ? 'Values: ' + l : d.probe ? 'Plots the voltage at the point it touches' : d.ground ? 'The 0 V reference' : t === 'AM' ? 'Measures the current through it' : t === 'VM' ? 'Shows the voltage between its pins' : t === 'BRIDGE' ? 'Four diodes in one case' : 'Needs a supply between VCC and GND'))}</small></td><td>${d.key ? `<kbd>${d.key}</kbd>` : ''}</td></tr>`; }).join('')}</table>`).join('');
  }
})();
