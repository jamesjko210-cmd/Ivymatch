# IvyMatch AI advisor

Web chat for IvyMatch. Students ask about US colleges in Korean or English. The model can only look things up through two tools over the app's `schools.json`, and every number and date in its answer has to match a tool result before the student sees it. A failed check gets one retry, then the answer is blocked.

## Files
- `src/tools.js`: `search_schools` and `get_school`, same filters as the Unity app's SchoolQuery
- `src/guard.js`: pulls every number and date out of an answer and checks it against what the tools returned
- `src/advisor.js`: the tool loop with the source check
- `src/openai_compat.js`: adapter for local Ollama (free) or any OpenAI-style chat API
- `src/claude.js`: Claude Messages API adapter (default) (`claude-opus-5-5`, low effort, server-side fallback on refusals)
- `src/model.js`: picks the adapter from `IVYMATCH_PROVIDER`
- `src/server.js` + `public/index.html`: the web demo. The API key stays on the server
- `test/`: 23 tests, no model calls

## Run with the Claude API (default)
The key is read only from your terminal's environment. Never paste it into a file in this repo or into a chat.
```
cd chatbot
npm install --no-bin-links
npm test                                       # offline, no key needed
read -s "ANTHROPIC_API_KEY?Key: " && export ANTHROPIC_API_KEY   # zsh; typing is hidden, nothing saved
npm run eval                                   # 20 test questions, saves eval/results-DATE.json
npm start                                      # demo at http://localhost:8787
```
In bash, use `read -s -p "Key: " ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY`. The key lasts until you close that terminal window.

The default model is `claude-opus-5-5` at low effort. `IVYMATCH_CLAUDE_MODEL=claude-haiku-5-5` is much cheaper.

The demo server caps questions so a public link can't run up the bill: 200 a day for the whole site and 30 per visitor, reset at midnight UTC. Change them with `IVYMATCH_DAILY_LIMIT` and `IVYMATCH_PER_IP_LIMIT`.

## Run free on a local model
`IVYMATCH_PROVIDER=ollama` uses Ollama (`ollama pull qwen3:8b` first; `IVYMATCH_MODEL` picks another model). In our Dec 26 test runs Qwen3 8B gave no wrong numbers but blocked or mislabeled too many answers for a demo.

`IVYMATCH_PROVIDER=openai` with `IVYMATCH_BASE_URL`, `IVYMATCH_MODEL` and `IVYMATCH_API_KEY` points it at any OpenAI-style chat API.

## Host a demo link (Render, free plan)
`render.yaml` in the repo root sets up a free Render web service from the `chatbot` branch.
1. Sign in to Render with GitHub and give it access to this repo.
2. New > Blueprint, pick this repo. Render asks for `ANTHROPIC_API_KEY`: paste the key there, nowhere else.
3. Deploy. The link looks like `https://ivymatch-advisor.onrender.com`.

The free plan sleeps after 15 minutes without visitors, so the first question after a break waits about a minute. The question caps reset when the service restarts, so keep a spend limit on the API account too.

## Data
The chatbot reads the app's own `Assets/StreamingAssets/schools.json` (data checked 2026-10-21 to 23).

