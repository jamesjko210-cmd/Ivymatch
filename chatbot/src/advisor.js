'use strict';
// Advisor loop. The model is passed in, so the same loop runs with a real LLM
// or with a scripted fake in tests. The model only ever sees tool results;
// its final answer must pass the source guard before the student sees it.

const { TOOL_DEFS, runTool } = require('./tools');
const { checkAnswer } = require('./guard');

const SYSTEM = `You are IvyMatch's admissions data assistant for students applying to US colleges.
Rules:
- Use only numbers and dates that the tools returned. Never estimate or recall figures from memory.
- Copy numbers exactly as the tools give them. Don't round or recompute them.
- Label each rate by its field: rateOverall is the overall rate, rateEarly the early round, rateRegular the regular round. Never call one of them another.
- If a value is null, say which value is missing from IvyMatch's data (for example "Harvard's SAT range isn't in my data"), and still give the related values the tools did return. Never say a school doesn't publish something, because it may publish it somewhere else.
- Name only the sources the tools returned for each figure, and suggest no other pages or offices.
- If a school isn't among IvyMatch's 50 US colleges, say so.
- Questions about what share of students or graduates study a field mean bachelor's degrees awarded: read get_school's majors section.
- "cycle" (for example "Class of 2029") is the class the CDS numbers describe. It is not the year a test policy starts.
- For test policy, give testPolicyNote in your own words. It says which entry year each policy applies to.
- "Ivy League" means group "ivy" in search_schools. Use sort "rate" to find the lowest acceptance rate.
- Name the source (e.g. "Harvard CDS 2025-26") for each figure you give.
- Never mention tools, functions, field names, CDS section codes or JSON to the student. No emoji.
- Answer in the student's language (Korean or English). Keep it short.
- You give data, not admission predictions. Don't tell a student their chances.`;

const MAX_STEPS = 6;

// Numbers the prompt itself states (50 schools, 8 Ivies, 7 Ivy+ peers), so a plain
// "IvyMatch covers 50 colleges" isn't treated as made up.
const FIXED_FACTS = { schools: 50, ivy: 8, ivyPlus: 7 };

// Data field names a student should never see, e.g. "(rateOverall)" or "*needBlindIntl*".
const FIELD_NAMES = ['rateOverall', 'rateEarly', 'rateRegular', 'earlyType', 'satMid50', 'actMid50', 'testPolicy',
  'testPolicyNote', 'supplementEssays', 'applicationUrl', 'costOfAttendance', 'needBlindIntl', 'meetsFullNeedIntl',
  'cssProfile', 'intlAidShare', 'intlShare', 'koreanStudents', 'toeflMin', 'undergradCount', 'majorShare',
  'search_schools', 'get_school', 'hiddenForMissingData'];
const FIELD_RE = new RegExp(`\\b(${FIELD_NAMES.join('|')})\\b`, 'g');

const leaks = (t) => [...new Set(String(t).match(FIELD_RE) || [])];

function tidy(t) {
  return String(t)
    .replace(new RegExp(`\\s*[(\\[]\\s*[*_\`]*(${FIELD_NAMES.join('|')})[^)\\]]{0,20}[*_\`]*\\s*[)\\]]`, 'g'), '')
    .replace(new RegExp(`[*_\`]+(${FIELD_NAMES.join('|')})[*_\`]+`, 'g'), '')
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

const languageOf = (q) => (/[\uAC00-\uD7A3]/.test(q) ? 'Korean' : 'English');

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
  const lang = languageOf(question);
  const system = `${SYSTEM}\n- The student wrote in ${lang}. Answer only in ${lang}.`;

  for (let step = 0; step < MAX_STEPS; step++) {
    const out = await model({ system, messages, tools: TOOL_DEFS });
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
    const verdict = checkAnswer(out.text, [...seen, FIXED_FACTS], question);
    if (verdict.ok) {
      const leaked = leaks(out.text);
      if (leaked.length && !retried) {
        retried = true;
        trace.push({ guard: 'retry-leak', leaked, draft: out.text });
        messages.push({ role: 'assistant', content: out.text, raw: out.raw });
        messages.push({ role: 'user', content: `Rewrite without these internal names: ${leaked.join(', ')}. Use plain words a student would use.` });
        continue;
      }
      return { answer: tidy(out.text), blocked: false, trace };
    }
    if (!retried) {
      retried = true;
      trace.push({ guard: 'retry', unsupported: verdict.unsupported, draft: out.text });
      messages.push({ role: 'assistant', content: out.text, raw: out.raw });
      messages.push({
        role: 'user',
        content: `Source check failed: ${verdict.unsupported.join(', ')} did not come from any tool result. ` +
          'Rewrite the answer using only tool results, or call a tool first.',
      });
      continue;
    }
    trace.push({ guard: 'blocked', unsupported: verdict.unsupported, draft: out.text });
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

module.exports = { ask, SYSTEM, tidy, leaks, languageOf };
