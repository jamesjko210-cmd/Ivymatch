'use strict';
// Live run against the configured model (free on local Ollama, paid on the Claude API).
// Prints each answer and whether the source check passed, for a person to grade.

const fs = require('node:fs');
const path = require('node:path');
const { loadSchools } = require('../src/tools');
const { ask } = require('../src/advisor');
const { pickModel } = require('../src/model');

async function main() {
  const qs = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions.json'), 'utf8'));
  const schools = loadSchools();
  const model = pickModel();
  const rows = [];
  for (const item of qs) {
    const r = await ask({ question: item.q, schools, model });
    rows.push({ ...item, answer: r.answer, blocked: r.blocked, retried: r.trace.some((t) => t.guard === 'retry'), lookups: r.trace.filter((t) => t.tool).length,
      rejected: r.trace.filter((t) => t.guard).map((t) => ({ unsupported: t.unsupported, draft: t.draft })) });
    console.log(`\n[${rows.length}/${qs.length}] ${item.q}\n  expect: ${item.expect}  blocked: ${r.blocked}\n  ${r.answer.replace(/\n/g, '\n  ')}`);
  }
  const out = path.join(__dirname, `results-${new Date().toISOString().slice(0, 10)}.json`);
  fs.writeFileSync(out, JSON.stringify(rows, null, 2));
  const blocked = rows.filter((r) => r.blocked).length;
  const retried = rows.filter((r) => r.retried).length;
  console.log(`\n${rows.length} questions, ${blocked} blocked, ${retried} needed a retry. Saved ${path.basename(out)}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
