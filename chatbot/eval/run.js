'use strict';
// Live run against the configured model (free on local Ollama, paid on the Claude API).
// Saves after every question, retries a dropped connection, and keeps going.

const fs = require('node:fs');
const path = require('node:path');
const { loadSchools } = require('../src/tools');
const { ask } = require('../src/advisor');
const { pickModel } = require('../src/model');

const WAITS_MS = [5000, 15000];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function askWithRetry(args) {
  for (let i = 0; ; i++) {
    try {
      return await ask(args);
    } catch (e) {
      if (i >= WAITS_MS.length) throw e;
      console.log(`  connection problem (${e.message}), retrying in ${WAITS_MS[i] / 1000}s`);
      await sleep(WAITS_MS[i]);
    }
  }
}

async function main() {
  const qs = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions.json'), 'utf8'));
  const schools = loadSchools();
  const model = pickModel();
  const out = path.join(__dirname, `results-${new Date().toISOString().slice(0, 10)}.json`);
  const rows = [];
  for (const item of qs) {
    let row;
    try {
      const r = await askWithRetry({ question: item.q, schools, model });
      row = {
        ...item, answer: r.answer, blocked: r.blocked,
        retried: r.trace.some((t) => t.guard && t.guard.startsWith('retry')),
        lookups: r.trace.filter((t) => t.tool).length,
        rejected: r.trace.filter((t) => t.guard).map((t) => ({ guard: t.guard, unsupported: t.unsupported, leaked: t.leaked, draft: t.draft })),
      };
    } catch (e) {
      row = { ...item, error: e.message };
    }
    rows.push(row);
    fs.writeFileSync(out, JSON.stringify(rows, null, 2));
    const head = `\n[${rows.length}/${qs.length}] ${item.q}\n  expect: ${item.expect}`;
    console.log(row.error ? `${head}  ERROR: ${row.error}` : `${head}  blocked: ${row.blocked}\n  ${row.answer.replace(/\n/g, '\n  ')}`);
  }
  const done = rows.filter((r) => !r.error);
  console.log(`\n${done.length}/${rows.length} answered, ${done.filter((r) => r.blocked).length} blocked, ` +
    `${done.filter((r) => r.retried).length} needed a retry, ${rows.length - done.length} errors. Saved ${path.basename(out)}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
