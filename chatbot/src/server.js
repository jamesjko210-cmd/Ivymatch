'use strict';
// Web demo: serves the chat page and POST /api/chat. The API key stays on the server.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { loadSchools } = require('./tools');
const { ask } = require('./advisor');
const { pickModel } = require('./model');

const schools = loadSchools();
const model = pickModel();
const page = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'));
const MAX_BODY = 8 * 1024;
const MAX_TURNS = 10;
// Every question costs money on the Claude API, so a public link gets a daily cap
// for the whole site and a per-visitor cap. Both reset at midnight UTC.
const DAILY_LIMIT = Number(process.env.IVYMATCH_DAILY_LIMIT) || 200;
const PER_IP_LIMIT = Number(process.env.IVYMATCH_PER_IP_LIMIT) || 30;
let day = '';
let total = 0;
let perIp = new Map();

function overLimit(ip) {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; total = 0; perIp = new Map(); }
  const mine = perIp.get(ip) || 0;
  if (total >= DAILY_LIMIT || mine >= PER_IP_LIMIT) return true;
  total++;
  perIp.set(ip, mine + 1);
  return false;
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'content-type': type });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) return send(res, 200, page, 'text/html; charset=utf-8');
  if (req.method !== 'POST' || req.url !== '/api/chat') return send(res, 404, { error: 'not found' });
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (overLimit(ip)) return send(res, 429, { error: 'The demo has hit its question limit for today. Try again tomorrow.' });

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
