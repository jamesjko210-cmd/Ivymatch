'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { loadSchools, searchSchools, getSchool } = require('../src/tools');
const { checkAnswer } = require('../src/guard');
const { ask, tidy, languageOf } = require('../src/advisor');

const schools = loadSchools();

test('get_school finds Harvard by Korean name and returns sources', () => {
  const r = getSchool(schools, { school: '하버드', sections: ['stats'] });
  assert.equal(r.id, 'harvard');
  assert.equal(r.stats.rateOverall, 4.2);
  assert.ok(r.sources.length > 0);
});

test('unknown school returns an error, not a guess', () => {
  assert.ok(getSchool(schools, { school: 'Hogwarts' }).error);
});

test('search: CS + west + cost under 85k matches the app manual example', () => {
  const r = searchSchools(schools, { major: 'cs', region: 'west', maxCost: 85000, limit: 50 });
  const ids = r.schools.map((s) => s.id);
  assert.ok(ids.length >= 1);
  for (const s of r.schools) {
    assert.ok(s.costOfAttendance <= 85000);
    assert.ok(s.majorShare >= 5);
  }
});

test('search counts schools hidden for missing data', () => {
  const r = searchSchools(schools, { major: 'cs', limit: 50 });
  assert.equal(r.matched + r.hiddenForMissingData <= 50, true);
});

test('guard passes numbers taken from tool results', () => {
  const facts = getSchool(schools, { school: 'harvard' });
  const v = checkAnswer('Harvard admitted 2,003 of 47,893 applicants (4.2%). REA closes Nov 1. Cost is about $91.6k.', [facts]);
  assert.deepEqual(v.unsupported, []);
});

test('guard blocks a made-up figure', () => {
  const facts = getSchool(schools, { school: 'harvard' });
  const v = checkAnswer('Harvard\'s acceptance rate is 3.4% and its average SAT is 1580.', [facts]);
  assert.equal(v.ok, false);
  assert.ok(v.unsupported.includes('3.4'));
  assert.ok(v.unsupported.includes('1580'));
});

test('guard blocks a wrong deadline date', () => {
  const facts = getSchool(schools, { school: 'harvard' });
  assert.equal(checkAnswer('REA closes Nov 15.', [facts]).ok, false);
});

// Scripted fake model: first calls a tool, then answers.
function fakeModel(answers) {
  let i = 0;
  return async () => answers[i++];
}

test('advisor returns a grounded answer', async () => {
  const model = fakeModel([
    { toolCalls: [{ id: 't1', name: 'get_school', input: { school: 'Harvard', sections: ['stats'] } }] },
    { text: 'Harvard CDS 2025-26: 4.2% (2,003 admitted of 47,893).' },
  ]);
  const r = await ask({ question: 'Harvard 합격률?', schools, model });
  assert.equal(r.blocked, false);
});

test('advisor retries once, then blocks a hallucinated answer', async () => {
  const model = fakeModel([
    { text: 'Harvard accepts about 3% of applicants.' },
    { text: 'Harvard accepts 3.1%.' },
  ]);
  const r = await ask({ question: 'Harvard acceptance rate?', schools, model });
  assert.equal(r.blocked, true);
  assert.ok(r.trace.some((t) => t.guard === 'retry'));
});

test('advisor accepts a fixed answer after the retry', async () => {
  const model = fakeModel([
    { text: 'Harvard accepts about 3% of applicants.' },
    { toolCalls: [{ id: 't1', name: 'get_school', input: { school: 'Harvard' } }] },
    { text: 'Per Harvard CDS 2025-26, 4.2%.' },
  ]);
  const r = await ask({ question: 'Harvard acceptance rate?', schools, model });
  assert.equal(r.blocked, false);
});

test('guard accepts one-decimal rounding of a longer fact', () => {
  const v = checkAnswer('UC Davis: 5.2% of degrees in CS.', [{ majorShare: 5.19 }]);
  assert.equal(v.ok, true);
});

test('search filters the 8 Ivy League schools and sorts by rate', () => {
  const r = searchSchools(schools, { group: 'ivy', sort: 'rate', limit: 50 });
  assert.equal(r.schools.length, 8);
  assert.equal(r.schools[0].id, 'harvard');
});

test('"50 colleges" from the prompt is not treated as made up', async () => {
  const model = fakeModel([{ text: "Hogwarts isn't one of IvyMatch's 50 US colleges." }]);
  const r = await ask({ question: 'Hogwarts admissions?', schools, model });
  assert.equal(r.blocked, false);
});

test('field names and emoji are removed from answers', () => {
  assert.equal(tidy('Overall rate: 4.6% (rateOverall) 🔗'), 'Overall rate: 4.6%');
  assert.equal(tidy('aid data (*needBlindIntl*) is missing'), 'aid data is missing');
});

test('a leaked field name gets one rewrite', async () => {
  const model = fakeModel([
    { toolCalls: [{ id: 't1', name: 'get_school', input: { school: 'MIT' } }] },
    { text: 'MIT: 4.6% (rateOverall).' },
    { text: 'MIT accepted 4.6% of applicants (MIT CDS 2025-26).' },
  ]);
  const r = await ask({ question: 'MIT rate', schools, model });
  assert.equal(r.answer, 'MIT accepted 4.6% of applicants (MIT CDS 2025-26).');
  assert.ok(r.trace.some((t) => t.guard === 'retry-leak'));
});

test('language follows the question', () => {
  assert.equal(languageOf('Yale early action deadline'), 'English');
  assert.equal(languageOf('하버드 합격률'), 'Korean');
});
