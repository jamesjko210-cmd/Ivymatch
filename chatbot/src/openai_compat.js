'use strict';
// Model adapter for any OpenAI-style chat API: a local Ollama model (default, free),
// or a hosted free tier that speaks the same format. Uses Node's built-in fetch.

const BASE_URL = process.env.IVYMATCH_BASE_URL || 'http://localhost:11434/v1';
const MODEL = process.env.IVYMATCH_MODEL || 'qwen3:8b';
const API_KEY = process.env.IVYMATCH_API_KEY || 'ollama';

function toTools(defs) {
  return defs.map((d) => ({ type: 'function', function: { name: d.name, description: d.description, parameters: d.input_schema } }));
}

function toApiMessages(system, messages) {
  const out = [{ role: 'system', content: system }];
  for (const m of messages) {
    if (m.role === 'tool') {
      out.push({ role: 'tool', tool_call_id: m.toolCallId, content: JSON.stringify(m.content) });
    } else if (m.role === 'assistant' && m.toolCalls) {
      out.push({
        role: 'assistant',
        content: m.raw?.content ?? '',
        tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) } })),
      });
    } else {
      out.push({ role: m.role, content: m.content });
    }
  }
  return out;
}

// Qwen3 and similar models may wrap reasoning in <think> tags; students shouldn't see it.
const stripThinking = (t) => String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();

function parseArgs(a) {
  if (a && typeof a === 'object') return a;
  try { return JSON.parse(a || '{}'); } catch { return {}; }
}

function openaiCompatModel({ baseUrl = BASE_URL, model = MODEL, apiKey = API_KEY, fetchImpl = fetch } = {}) {
  let n = 0;
  return async ({ system, messages, tools }) => {
    const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: toApiMessages(system, messages), tools: toTools(tools), temperature: 0 }),
    }).catch((e) => {
      throw new Error(`can't reach the model at ${baseUrl} (${e.cause?.code || e.message}). Is Ollama running?`);
    });
    if (!res.ok) throw new Error(`Model API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    const msg = data.choices?.[0]?.message ?? {};
    if (msg.tool_calls && msg.tool_calls.length) {
      const toolCalls = msg.tool_calls.map((c) => ({ id: c.id || `call_${++n}`, name: c.function?.name, input: parseArgs(c.function?.arguments) }));
      return { toolCalls, raw: { content: msg.content ?? '' } };
    }
    return { text: stripThinking(msg.content), raw: { content: msg.content ?? '' } };
  };
}

module.exports = { openaiCompatModel, toApiMessages, stripThinking };
