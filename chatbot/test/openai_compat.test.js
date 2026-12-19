'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { openaiCompatModel, stripThinking } = require('../src/openai_compat');
const { loadSchools } = require('../src/tools');
const { ask } = require('../src/advisor');

function fakeFetch(replies) {
  const bodies = [];
  const f = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    const message = replies.shift();
    return { ok: true, json: async () => ({ choices: [{ message }] }) };
  };
  f.bodies = bodies;
  return f;
}

test('Ollama-style loop: tool call with string arguments, then grounded answer', async () => {
  const fetchImpl = fakeFetch([
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_school', arguments: '{"school":"하버드","sections":["stats"]}' } }] },
    { role: 'assistant', content: '<think>check numbers</think>하버드 CDS 2025-26 기준 합격률은 4.2%입니다.' },
  ]);
  const r = await ask({ question: '하버드 합격률?', schools: loadSchools(), model: openaiCompatModel({ fetchImpl }) });
  assert.equal(r.blocked, false);
  assert.ok(!r.answer.includes('<think>'));
  const second = fetchImpl.bodies[1].messages;
  assert.equal(second[0].role, 'system');
  assert.equal(second[2].tool_calls[0].function.name, 'get_school');
  assert.equal(second[3].role, 'tool');
  assert.equal(second[3].tool_call_id, 'c1');
});

test('object arguments (Ollama native) are accepted', async () => {
  const fetchImpl = fakeFetch([
    { role: 'assistant', content: '', tool_calls: [{ function: { name: 'get_school', arguments: { school: 'MIT' } } }] },
    { role: 'assistant', content: 'MIT CDS: 4.6%.' },
  ]);
  const r = await ask({ question: 'MIT rate', schools: loadSchools(), model: openaiCompatModel({ fetchImpl }) });
  assert.equal(r.trace[0].input.school, 'MIT');
  assert.equal(r.blocked, false);
});

test('think tags are removed', () => {
  assert.equal(stripThinking('<think>x</think> hi'), 'hi');
});
