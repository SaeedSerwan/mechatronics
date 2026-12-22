/*! Circuit Bench: engineering numbers ("4.7k", "10u", "1meg")
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  const MULT = { f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 };

  /** Parse an engineering value. Returns NaN when the text is not a number. */
  CB.parse = function (txt) {
    if (typeof txt === 'number') return txt;
    let s = String(txt == null ? '' : txt).trim().replace(/\s+/g, '').replace(/−/g, '-');
    let m = s.match(/^([+-]?\d+)([kKMRGmunpµμ])(\d+)[^\d]*$/);            // 4k7, 2R2
    if (m) return parseFloat(m[1] + '.' + m[3]) * (m[2] === 'R' ? 1 : MULT[m[2]]);
    m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(.*)$/);
    if (!m) return NaN;
    const v = parseFloat(m[1]), u = m[2];
    if (!u) return v;
    if (/^meg/i.test(u)) return v * 1e6;
    if (/^(Hz|V|A|Ω|ohm|F|H|s|rad|deg|N|W|bit)/.test(u)) return v;
    if (u === '%') return v / 100;
    if (MULT[u[0]] !== undefined) return v * MULT[u[0]];
    return /^[a-zA-Z°Ω]/.test(u) ? NaN : v;
  };

  const PRE = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
  /** Format a number with an SI prefix. */
  CB.fmt = function (v, unit, digits) {
    unit = unit || ''; digits = digits || 4;
    if (v === Infinity || v === -Infinity) return (v < 0 ? '−' : '') + '∞';
    if (!isFinite(v)) return '–';
    const a = Math.abs(v);
    if (a < 1e-16) return '0' + (unit ? ' ' + unit : '');
    if (unit === 'rpm' || unit === 'kg·m²' || unit === '%' || unit === '°') return (a < 1e-3 ? v.toExponential(1).replace('e-', ' × 10⁻').replace(/\d+$/, d => [...d].map(q => '⁰¹²³⁴⁵⁶⁷⁸⁹'[q]).join('')) : String(parseFloat(v.toPrecision(digits)))).replace('-', '−') + ' ' + unit;
    let p = PRE[PRE.length - 1];
    for (const q of PRE) if (a >= q[0] * 0.99999) { p = q; break; }
    let s = parseFloat((v / p[0]).toPrecision(digits)).toString().replace('-', '−');
    return s + (unit || p[1] ? ' ' + p[1] + unit : '');
  };
  /** Short form for text boxes and schematic labels: 4700 becomes 4.7k */
  CB.short = function (v) { return CB.fmt(v, '', 6).replace(' ', '').replace('−', '-'); };
})(typeof window !== 'undefined' ? window : globalThis);
