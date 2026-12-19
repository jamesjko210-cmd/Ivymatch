'use strict';
// Advisor loop. The model is passed in, so the same loop runs with a real LLM
// or with a scripted fake in tests. The model only ever sees tool results;
// its final answer must pass the source guard before the student sees it.

const { TOOL_DEFS, runTool } = require('./tools');
const { checkAnswer } = require('./guard');

const SYSTEM = `You are IvyMatch's admissions data assistant for students applying to US colleges.
Rules:
- Use only numbers and dates that the tools returned. Never estimate or recall figures from memory.
- If a value is null or a school isn't in the data, say it isn't in IvyMatch's verified data.
- Name the source (e.g. "Harvard CDS 2025-26") for each figure you give.
- Answer in the student's language (Korean or English). Keep it short.
- You give data, not admission predictions. Don't tell a student their chances.`;

const MAX_STEPS = 6;

/**
 * @param {object} o
 * @param {string} o.question student's message
 * @param {Array} o.schools from loadSchools()
 * @param {Function} o.model async ({system, messages, tools}) =>
 *        {text} | {toolCalls: [{id, name, input}]}
 */
async function ask({ question, schools, model, history = [] }) {
  const messages = [...history, { role: 'user', content: question }];
  const seen = [];
  const trace = [];
  let retried = false;

  for (let step = 0; step < MAX_STEPS; step++) {
    const out = await model({ system: SYSTEM, messages, tools: TOOL_DEFS });
    if (out.toolCalls && out.toolCalls.length) {
      messages.push({ role: 'assistant', toolCalls: out.toolCalls, raw: out.raw });
      for (const c of out.toolCalls) {
        const result = runTool(schools, c.name, c.input || {});
        seen.push(result);
        trace.push({ tool: c.name, input: c.input });
        messages.push({ role: 'tool', toolCallId: c.id, content: result });
      }
      continue;
    }
    if (out.refused) return { answer: out.text, blocked: true, trace };
    const verdict = checkAnswer(out.text, seen, question);
    if (verdict.ok) return { answer: out.text, blocked: false, trace };
    if (!retried) {
      retried = true;
      trace.push({ guard: 'retry', unsupported: verdict.unsupported });
      messages.push({ role: 'assistant', content: out.text, raw: out.raw });
      messages.push({
        role: 'user',
        content: `Source check failed: ${verdict.unsupported.join(', ')} did not come from any tool result. ` +
          'Rewrite the answer using only tool results, or call a tool first.',
      });
      continue;
    }
    trace.push({ guard: 'blocked', unsupported: verdict.unsupported });
    return {
      answer: 'I couldn\'t back every number in my answer with IvyMatch\'s verified data, so I\'m not showing it. ' +
        'Try asking about one school, or open its card for the sourced figures.',
      blocked: true,
      unsupported: verdict.unsupported,
      trace,
    };
  }
  return { answer: 'That took too many lookups. Try a narrower question.', blocked: true, trace };
}

module.exports = { ask, SYSTEM };
