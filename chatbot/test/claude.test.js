'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { claudeModel, toApiMessages } = require('../src/claude');
const { loadSchools } = require('../src/tools');
const { ask } = require('../src/advisor');

function fakeClient(responses) {
  const calls = [];
  return { calls, beta: { messages: { create: async (p) => { calls.push(JSON.parse(JSON.stringify(p))); return responses.shift(); } } } };
}

test('tool results from one turn go back in one user message', () => {
  const m = toApiMessages([
    { role: 'user', content: 'q' },
    { role: 'assistant', raw: [{ type: 'tool_use', id: 'a', name: 'get_school', input: {} }, { type: 'tool_use', id: 'b', name: 'get_school', input: {} }] },
    { role: 'tool', toolCallId: 'a', content: { x: 1 } },
    { role: 'tool', toolCallId: 'b', content: { x: 2 } },
  ]);
  assert.equal(m.length, 3);
  assert.equal(m[2].content.length, 2);
});

test('full loop through the Claude adapter with a fake client', async () => {
  const client = fakeClient([
    { stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 't1', name: 'get_school', input: { school: 'Harvard', sections: ['stats'] } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Harvard CDS 2025-26: 4.2% (2,003 of 47,893).' }] },
  ]);
  const r = await ask({ question: 'Harvard rate?', schools: loadSchools(), model: claudeModel({ client }) });
  assert.equal(r.blocked, false);
  const second = client.calls[1];
  assert.equal(second.model, 'claude-opus-5-5');
  assert.deepEqual(second.fallbacks, 'default');
  assert.equal(second.messages[1].content[0].type, 'thinking');
  assert.equal(second.messages[2].content[0].type, 'tool_result');
});

test('refusal is passed through as blocked', async () => {
  const client = fakeClient([{ stop_reason: 'refusal', content: [] }]);
  const r = await ask({ question: 'x', schools: loadSchools(), model: claudeModel({ client }) });
  assert.equal(r.blocked, true);
});

test('Haiku requests skip the fallback beta', async () => {
  const client = fakeClient([{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Hogwarts is not in the data.' }] }]);
  await ask({ question: 'Hogwarts?', schools: loadSchools(), model: claudeModel({ client, model: 'claude-haiku-5-5' }) });
  assert.equal(client.calls[0].fallbacks, undefined);
  assert.equal(client.calls[0].betas, undefined);
});
