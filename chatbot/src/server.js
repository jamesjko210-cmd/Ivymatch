'use strict';
// Web demo: serves the chat page and POST /api/chat. The API key stays on the server.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { loadSchools } = require('./tools');
const { ask } = require('./advisor');
const { claudeModel } = require('./claude');

const schools = loadSchools();
const model = claudeModel();
const page = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'));
const MAX_BODY = 8 * 1024;
const MAX_TURNS = 10;

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'content-type': type });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) return send(res, 200, page, 'text/html; charset=utf-8');
  if (req.method !== 'POST' || req.url !== '/api/chat') return send(res, 404, { error: 'not found' });

  let body = '';
  req.on('data', (c) => {
    body += c;
    if (body.length > MAX_BODY) req.destroy();
  });
  req.on('end', async () => {
    try {
      const { question, history } = JSON.parse(body || '{}');
      if (typeof question !== 'string' || !question.trim()) return send(res, 400, { error: 'question required' });
      // Only plain user/assistant text from the page goes back in; tool data is fetched fresh each turn.
      const past = (Array.isArray(history) ? history : [])
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .slice(-MAX_TURNS * 2)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
      const r = await ask({ question: question.slice(0, 1000), schools, model, history: past });
      send(res, 200, { answer: r.answer, blocked: r.blocked, lookups: r.trace.filter((t) => t.tool).length });
    } catch (e) {
      console.error(e);
      send(res, 500, { error: 'Something went wrong. Try again.' });
    }
  });
});

const port = Number(process.env.PORT) || 8787;
server.listen(port, () => console.log(`IvyMatch advisor on http://localhost:${port}`));
