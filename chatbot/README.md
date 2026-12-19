# IvyMatch AI advisor

Web chat for IvyMatch. Students ask about US colleges in Korean or English. The model can only look things up through two tools over `data/schools.json`, and every number and date in its answer has to match a tool result before the student sees it. A failed check gets one retry, then the answer is blocked.

## Files
- `src/tools.js`: `search_schools` and `get_school`, same filters as the Unity app's SchoolQuery
- `src/guard.js`: pulls every number and date out of an answer and checks it against what the tools returned
- `src/advisor.js`: the tool loop with the source check
- `src/claude.js`: Claude Messages API adapter (`claude-opus-5-5`, low effort, server-side fallback on refusals)
- `src/server.js` + `public/index.html`: the web demo. The API key stays on the server
- `test/`: 13 tests, no API calls

## Run
```
npm install --no-bin-links
npm test
ant auth login   # or set ANTHROPIC_API_KEY
npm start        # http://localhost:8787
```
`npm run eval` runs the 20 questions in `eval/questions.json` against the live model and saves the answers for grading. Each run costs money.

`IVYMATCH_MODEL` picks another model. A hosted demo needs `ANTHROPIC_API_KEY` set on the host.

## Data
The chatbot reads the app's own `Assets/StreamingAssets/schools.json` (data checked 2026-10-21 to 23).

