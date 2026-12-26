'use strict';
// Model adapter for advisor.ask(), backed by the Claude Messages API.
// The key comes only from the environment (ANTHROPIC_API_KEY). Never put it in a file in this repo.

const Anthropic = require('@anthropic-ai/sdk');

const MODEL = process.env.IVYMATCH_CLAUDE_MODEL || 'claude-opus-5-5';

// Haiku has no server-side refusal fallback, so the fallback beta is only sent for other models.
const supportsFallback = (m) => !m.includes('haiku');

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
    const params = {
      model,
      max_tokens: 16000,
      output_config: { effort: 'low' },
      system,
      tools,
      messages: toApiMessages(messages),
    };
    if (supportsFallback(model)) {
      params.betas = ['server-side-fallback-2026-07-01'];
      params.fallbacks = 'default';
    }
    const response = await client.beta.messages.create(params);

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
