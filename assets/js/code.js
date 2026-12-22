/*! Circuit Bench: code colouring and the sketch editor
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB, esc = CB.esc;
  const KEY = /^(void|bool|boolean|char|byte|word|int|short|long|float|double|unsigned|signed|String|Servo|const|static|volatile|if|else|for|while|do|switch|case|default|break|continue|return|uint8_t|int8_t|uint16_t|int16_t|uint32_t|int32_t)$/, LIT = /^(HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|LED_BUILTIN|A[0-5]|true|false|RISING|FALLING|CHANGE|PI)$/;
  CB.highlight = src => String(src).replace(/(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(#\s*\w+)|(\b\d[\w.]*)|([A-Za-z_]\w*)|([\s\S])/g, (m, c, s, h, n, w, o, i, all) => c ? `<i class="cm">${esc(c)}</i>` : s ? `<i class="st">${esc(s)}</i>` : h ? `<i class="kw">${esc(h)}</i>` : n ? `<i class="nu">${n}</i>` : w ? (KEY.test(w) ? `<i class="kw">${w}</i>` : LIT.test(w) ? `<i class="nu">${w}</i>` : /^\s*\(/.test(all.slice(i + w.length, i + w.length + 4)) ? `<i class="fn">${w}</i>` : w) : esc(o));
  class Editor {
    constructor(el, onchange) {
      el.innerHTML = '<div class="ed"><div class="gut" aria-hidden="true"></div><div class="ed-in"><pre aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Arduino sketch"></textarea></div></div>';
      this.el = el; this.gut = el.querySelector('.gut'); this.pre = el.querySelector('pre'); this.ta = el.querySelector('textarea'); this.bad = 0;
      this.ta.addEventListener('input', () => { this.bad = 0; this.paint(); onchange(this.ta.value); });
      this.ta.addEventListener('keydown', e => {
        const t = this.ta, a = t.selectionStart, ins = s => { t.setRangeText(s, a, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input')); };
        if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey) { e.preventDefault(); ins('  '); } else if (e.key === 'Escape') { t.blur(); } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); const line = t.value.slice(t.value.lastIndexOf('\n', a - 1) + 1, a), pad = line.match(/^\s*/)[0]; ins('\n' + pad + (/\{\s*$/.test(line) ? '  ' : '')); this.see(); } else if (e.key === '}' && /^\s+$/.test(t.value.slice(t.value.lastIndexOf('\n', a - 1) + 1, a))) { e.preventDefault(); const b = t.value.lastIndexOf('\n', a - 1) + 1; t.setRangeText(t.value.slice(b, a).replace(/ {1,2}$/, '') + '}', b, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input')); }
      });
    }
    set(v) { if (this.ta.value !== v) this.ta.value = v; this.paint(); }
    mark(n) { this.bad = n; this.paint(); if (n) { const b = this.el.querySelector('.ed'), y = (n - 1) * 20; if (y < b.scrollTop || y > b.scrollTop + b.clientHeight - 40) b.scrollTop = Math.max(0, y - 60); } }
    see() { const n = this.ta.value.slice(0, this.ta.selectionStart).split('\n').length, b = this.el.querySelector('.ed'), y = n * 20; if (y > b.scrollTop + b.clientHeight - 24) b.scrollTop = y - b.clientHeight + 24; }
    paint() { const L = this.ta.value.split('\n'), w = Math.max(...L.map(l => l.length)) + 4; this.pre.innerHTML = CB.highlight(this.ta.value) + '\n'; this.gut.innerHTML = L.map((l, i) => `<span${i + 1 === this.bad ? ' class="bad"' : ''}>${i + 1}</span>`).join(''); this.ta.style.height = this.pre.style.height = L.length * 20 + 20 + 'px'; this.ta.style.width = `max(100%, ${w}ch)`; }
  }
  CB.Editor = Editor;
})(window);
