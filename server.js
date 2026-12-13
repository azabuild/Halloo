'use strict';
/*
 * HALLOO — random 1-on-1 video chat.
 * Zero-dependency Node server: static files + matchmaking + WebRTC
 * signalling relay + reports. Video/audio/chat flow peer-to-peer;
 * this server never sees media or message content.
 *
 * Founder & Developer: Aza Ashraful
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

const sessions = new Map(); // id -> { interests, partner, initiator, shared, lastSeen, ipHash }
const queue = [];           // waiting session ids, FIFO
const signals = new Map();  // toId -> [ { from, type, payload } ]
const reportCounts = new Map(); // ipHash -> count
const bans = new Map();     // ipHash -> until (ms)
const REPORT_LIMIT = 3;
const BAN_MS = 24 * 60 * 60 * 1000;
const STALE_MS = 20000;
const TOPICS = ['coding','ai','crypto','fun','friends','relationship','english','gaming','business','study'];
const TOPIC_FALLBACK_MS = Number(process.env.TOPIC_FALLBACK_MS || 10000);

const ipHash = (req) => crypto.createHash('sha256').update(String(req.socket.remoteAddress || '')).digest('hex').slice(0, 16);
const cleanInterests = (v) => (Array.isArray(v) ? v : []).map((s) => String(s).trim().toLowerCase().slice(0, 24)).filter(Boolean).slice(0, 5);
const sharedInterest = (a, b) => a.find((i) => b.includes(i)) || null;

function dequeue(id) {
  const i = queue.indexOf(id);
  if (i >= 0) queue.splice(i, 1);
}
function unpair(id) {
  const s = sessions.get(id);
  if (s && s.partner) {
    const p = sessions.get(s.partner);
    if (p && p.partner === id) { p.partner = null; p.initiator = false; p.shared = null; }
    s.partner = null; s.initiator = false; s.shared = null;
  }
}
function cleanup() {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.lastSeen > STALE_MS) { unpair(id); dequeue(id); sessions.delete(id); signals.delete(id); }
  }
}
setInterval(cleanup, 5000).unref();

function onlineCount() {
  const now = Date.now();
  let n = 0;
  for (const s of sessions.values()) if (now - s.lastSeen <= STALE_MS) n++;
  return n;
}

function match(req, body) {
  const id = String(body.id || '');
  if (!/^[a-z0-9]{8,32}$/.test(id)) return [400, { error: 'bad id' }];
  const hash = ipHash(req);
  if ((bans.get(hash) || 0) > Date.now()) return [403, { error: 'banned' }];

  let me = sessions.get(id);
  if (!me) { me = { interests: [], topic: 'fun', queuedAt: 0, partner: null, initiator: false, shared: null, lastSeen: 0, ipHash: hash }; sessions.set(id, me); }
  me.lastSeen = Date.now();
  me.ipHash = hash;
  me.interests = cleanInterests(body.interests);
  me.topic = TOPICS.includes(body.topic) ? body.topic : 'fun';

  if (me.partner && sessions.has(me.partner)) {
    return [200, { state: 'match', peer: me.partner, initiator: me.initiator, shared: me.shared, topic: me.topic, sameTopic: me.sameTopic, online: onlineCount() }];
  }
  me.partner = null;

  const skipped = String(body.skipped || '');
  // Auto-match by topic first (coding with coding, AI with AI...),
  // shared interest breaks ties. Cross-topic only after a wait,
  // so nobody sits in an empty room forever.
  const now = Date.now();
  let pick = null, shared = null, pickScore = -1;
  for (const qid of queue) {
    if (qid === id || qid === skipped) continue;
    const q = sessions.get(qid);
    if (!q || q.partner) continue;
    const s = sharedInterest(me.interests, q.interests);
    const sameTopic = q.topic === me.topic;
    const waitedLong = (me.queuedAt && now - me.queuedAt > TOPIC_FALLBACK_MS) ||
                       (q.queuedAt && now - q.queuedAt > TOPIC_FALLBACK_MS);
    if (!sameTopic && !waitedLong) continue;
    const score = (sameTopic ? 2 : 0) + (s ? 1 : 0);
    if (score > pickScore) { pick = qid; shared = s; pickScore = score; if (score === 3) break; }
  }
  if (pick) {
    const other = sessions.get(pick);
    dequeue(pick); dequeue(id);
    const sameTopic = other.topic === me.topic;
    me.partner = pick; me.initiator = true; me.shared = shared; me.sameTopic = sameTopic; me.queuedAt = 0;
    other.partner = id; other.initiator = false; other.shared = shared; other.sameTopic = sameTopic; other.queuedAt = 0;
    return [200, { state: 'match', peer: pick, initiator: true, shared, topic: me.topic, sameTopic, online: onlineCount() }];
  }
  if (!queue.includes(id)) { queue.push(id); me.queuedAt = now; }
  return [200, { state: 'waiting', online: onlineCount() }];
}

function readJson(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 65536) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
const sendJson = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
};

async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  if (p === '/api/stats') return sendJson(res, 200, { online: onlineCount(), waiting: queue.length });

  if (p === '/api/match' && req.method === 'POST') {
    const [code, obj] = match(req, await readJson(req));
    return sendJson(res, code, obj);
  }
  if (p === '/api/leave' && req.method === 'POST') {
    const { id } = await readJson(req);
    unpair(String(id || '')); dequeue(String(id || ''));
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/api/signal' && req.method === 'POST') {
    const { from, to, type, payload } = await readJson(req);
    if (!from || !to || !['offer', 'answer', 'ice', 'bye'].includes(type)) return sendJson(res, 400, { error: 'bad signal' });
    if (!signals.has(to)) signals.set(to, []);
    const box = signals.get(to);
    if (box.length < 100) box.push({ from, type, payload });
    const s = sessions.get(String(from)); if (s) s.lastSeen = Date.now();
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/api/signal' && req.method === 'GET') {
    const id = url.searchParams.get('id') || '';
    const box = signals.get(id) || [];
    signals.set(id, []);
    const s = sessions.get(id); if (s) s.lastSeen = Date.now();
    return sendJson(res, 200, { signals: box });
  }
  if (p === '/api/report' && req.method === 'POST') {
    const { peer, reason } = await readJson(req);
    const target = sessions.get(String(peer || ''));
    if (target) {
      const n = (reportCounts.get(target.ipHash) || 0) + 1;
      reportCounts.set(target.ipHash, n);
      if (n >= REPORT_LIMIT) bans.set(target.ipHash, Date.now() + BAN_MS);
      console.log(`[report] peer=${peer} reason=${String(reason || 'other').slice(0, 32)} count=${n}`);
    }
    return sendJson(res, 200, { ok: true });
  }
  if (p.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });

  // Static files (path-traversal safe)
  const file = p === '/' ? 'index.html' : p.slice(1);
  const full = path.normalize(path.join(PUBLIC, file));
  if (!full.startsWith(PUBLIC)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(full)] || 'application/octet-stream',
      'Permissions-Policy': 'camera=(self), microphone=(self)',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  });
}

const server = http.createServer(handler);
if (require.main === module) {
  server.listen(PORT, () => console.log(`HALLOO live on http://localhost:${PORT}`));
}
module.exports = { server, handler, sessions, queue, signals, bans, reportCounts };
