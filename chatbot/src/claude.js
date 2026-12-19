'use strict';
// Model adapter for advisor.ask(), backed by the Claude Messages API.
// Credentials come from the environment (ANTHROPIC_API_KEY or an `ant auth login` profile).

const Anthropic = require('@anthropic-ai/sdk');

const MODEL = process.env.IVYMATCH_MODEL || 'claude-opus-5-5';

// Advisor history -> Messages API history. Consecutive tool results go in one user turn.
function toApiMessages(messages) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'tool') {
      const block = { type: 'tool_result', tool_use_id: m.toolCallId, content: JSON.stringify(m.content) };
      const last = out[out.length - 1];
      if (last && last.role === 'user' && Array.isArray(last.content) && last.content[0]?.type === 'tool_result') {
        last.content.push(block);
      } else {
        out.push({ role: 'user', content: [block] });
      }
    } else if (m.role === 'assistant') {
      out.push({ role: 'assistant', content: m.raw ?? m.content });
    } else {
      out.push({ role: 'user', content: m.content });
    }
  }
  return out;
}

function claudeModel({ client = new Anthropic(), model = MODEL } = {}) {
  return async ({ system, messages, tools }) => {
    const response = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system,
      tools,
      messages: toApiMessages(messages),
    });

    if (response.stop_reason === 'refusal') {
      return { text: 'I can\'t help with that question. Try asking about a school\'s admissions data.', refused: true };
    }
    const toolCalls = response.content
      .filter((b) => b.type === 'tool_use')
      .map((b) => ({ id: b.id, name: b.name, input: b.input }));
    if (toolCalls.length) return { toolCalls, raw: response.content };
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    return { text, raw: response.content };
  };
}

module.exports = { claudeModel, toApiMessages, MODEL };
