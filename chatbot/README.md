# IvyMatch AI advisor

Web chat for IvyMatch. Students ask about US colleges in Korean or English. The model can only look things up through two tools over the app's `schools.json`, and every number and date in its answer has to match a tool result before the student sees it. A failed check gets one retry, then the answer is blocked.

## Files
- `src/tools.js`: `search_schools` and `get_school`, same filters as the Unity app's SchoolQuery
- `src/guard.js`: pulls every number and date out of an answer and checks it against what the tools returned
- `src/advisor.js`: the tool loop with the source check
- `src/openai_compat.js`: adapter for local Ollama (default, free) or any OpenAI-style chat API
- `src/claude.js`: optional Claude Messages API adapter (`claude-opus-5-5`, low effort, server-side fallback on refusals)
- `src/model.js`: picks the adapter from `IVYMATCH_PROVIDER`
- `src/server.js` + `public/index.html`: the web demo. The API key stays on the server
- `test/`: 16 tests, no model calls

## Run (free, on your own computer)
1. Install Ollama from ollama.com, then get a model that can call tools and read Korean:
   ```
   ollama pull qwen3:8b
   ```
   On a Mac with 8 GB of memory, use `qwen3:4b` and set `IVYMATCH_MODEL=qwen3:4b`.
2. Start the chatbot:
   ```
   npm install --no-bin-links
   npm test
   npm start        # http://localhost:8787
   ```
3. Run the 20 test questions in `eval/questions.json` and save the answers for grading:
   ```
   npm run eval
   ```

## Other models
- `IVYMATCH_PROVIDER=openai` with `IVYMATCH_BASE_URL`, `IVYMATCH_MODEL` and `IVYMATCH_API_KEY` points it at any OpenAI-style chat API.
- `IVYMATCH_PROVIDER=claude` uses the Claude API (`claude-opus-5-5`). Sign in with `ant auth login`, or set `ANTHROPIC_API_KEY`. This one costs money.

## Data
The chatbot reads the app's own `Assets/StreamingAssets/schools.json` (data checked 2026-10-21 to 23).

