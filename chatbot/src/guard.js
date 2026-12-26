'use strict';
// Source guard: every number in the advisor's answer must appear in the tool
// results it was given (or in the student's own question). Anything else is
// treated as made up and the answer is blocked.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

// Pull numbers out of free text: "$91,634", "4.2%", "47,893", "$85k", "33-35", "2026-11-01".
function numbersIn(text) {
  const out = [];
  const re = /(\$)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k\b|천|만)?/gi;
  let m;
  while ((m = re.exec(String(text))) !== null) {
    let v = parseFloat(m[2].replace(/,/g, ''));
    const unit = (m[3] || '').toLowerCase();
    if (unit === 'k' || unit === '천') v *= 1000;
    if (unit === '만') v *= 10000;
    out.push({ raw: m[0].trim(), value: v, money: Boolean(m[1]) || unit !== '' });
  }
  return out;
}

// Every number the model was allowed to see, from tool results (any depth).
function allowedNumbers(results) {
  const set = [];
  const walk = (x) => {
    if (x == null) return;
    if (typeof x === 'number') { set.push(x); return; }
    if (typeof x === 'string') {
      if (/^https?:\/\//.test(x)) return;
      for (const n of numbersIn(x)) set.push(n.value);
      const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(x);
      if (d) set.push(+d[1], +d[2], +d[3]);
      return;
    }
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (typeof x === 'object') Object.values(x).forEach(walk);
  };
  walk(results);
  return set;
}

function supported(n, allowed) {
  return allowed.some((a) => {
    if (a === n.value) return true;
    if (Math.abs(a - n.value) < 1e-9) return true;
    // "$91.6k" or "about $92k" for 91,634: within 1% for money written short
    if (n.money && a >= 1000 && Math.abs(a - n.value) / a <= 0.01) return true;
    // "5.2%" for 5.19: one-decimal rounding of a longer fact
    if (!Number.isInteger(a) && Math.round(a * 10) / 10 === n.value) return true;
    // "about 4%" for 4.2: integer rounding of a decimal fact
    if (Number.isInteger(n.value) && !Number.isInteger(a) && Math.round(a) === n.value) return true;
    return false;
  });
}

// Small counting words like "1 of 3 schools" or list numbering are fine only if they
// are also counts the tools returned; we don't whitelist them blindly.
function checkAnswer(answer, toolResults, question = '') {
  const allowed = allowedNumbers(toolResults).concat(numbersIn(question).map((n) => n.value));
  // Dates written as "Nov 1" match the day part of a YYYY-MM-DD fact.
  const text = String(answer).replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/gi,
    (_, mon, day) => ` __date_${MONTHS[mon.toLowerCase().slice(0, 3)]}_${day}__ `);
  const unsupported = [];
  for (const n of numbersIn(text.replace(/__date_\d+_\d+__/g, ''))) {
    if (!supported(n, allowed)) unsupported.push(n.raw);
  }
  // check written-out dates against facts
  const dateRe = /__date_(\d+)_(\d+)__/g;
  let m;
  const dates = allowedDates(toolResults);
  while ((m = dateRe.exec(text)) !== null) {
    if (!dates.has(`${+m[1]}-${+m[2]}`)) unsupported.push(`date ${m[1]}/${m[2]}`);
  }
  return { ok: unsupported.length === 0, unsupported };
}

function allowedDates(results) {
  const s = new Set();
  JSON.stringify(results ?? null).replace(/"(\d{4})-(\d{2})-(\d{2})"/g, (_, y, mo, d) => { s.add(`${+mo}-${+d}`); return _; });
  return s;
}

module.exports = { numbersIn, allowedNumbers, checkAnswer };
