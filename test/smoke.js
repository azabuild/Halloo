'use strict';
/* Smoke test: two simulated clients match, signal, report, leave. */
process.env.PORT = '0';
process.env.TOPIC_FALLBACK_MS = '400';
const { server } = require('../server.js');

let failures = 0;
const check = (name, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + name); if (!ok) failures++; };

server.listen(0, async () => {
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = async (p, body) => {
    const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, json: await r.json() };
  };
  const get = async (p) => (await fetch(base + p)).json();

  // homepage + static
  const home = await (await fetch(base + '/')).text();
  check('homepage serves HALLOO', home.includes('HALLOO') && home.includes('Start video chat'));
  check('path traversal blocked', (await fetch(base + '/../server.js')).status !== 200);

  // client A waits, client B matches by shared interest
  const a1 = await post('/api/match', { id: 'aaaa1111', interests: ['music', 'coding'], topic: 'fun' });
  check('A waits first', a1.json.state === 'waiting');
  const b1 = await post('/api/match', { id: 'bbbb2222', interests: ['football', 'music'], topic: 'fun' });
  check('B matched with A as initiator', b1.json.state === 'match' && b1.json.peer === 'aaaa1111' && b1.json.initiator === true);
  check('shared interest detected', b1.json.shared === 'music');
  const a2 = await post('/api/match', { id: 'aaaa1111', interests: ['music'] });
  check('A sees match, not initiator', a2.json.state === 'match' && a2.json.peer === 'bbbb2222' && a2.json.initiator === false);

  // signalling relay offer -> A, answer -> B
  await post('/api/signal', { from: 'bbbb2222', to: 'aaaa1111', type: 'offer', payload: { type: 'offer', sdp: 'x' } });
  const sigA = await get('/api/signal?id=aaaa1111');
  check('offer relayed to A', sigA.signals.length === 1 && sigA.signals[0].type === 'offer');
  const sigA2 = await get('/api/signal?id=aaaa1111');
  check('signal box drained', sigA2.signals.length === 0);
  await post('/api/signal', { from: 'aaaa1111', to: 'bbbb2222', type: 'answer', payload: { type: 'answer', sdp: 'y' } });
  const sigB = await get('/api/signal?id=bbbb2222');
  check('answer relayed to B', sigB.signals.length === 1 && sigB.signals[0].type === 'answer');

  // stats + report + leave
  const stats = await get('/api/stats');
  check('online count = 2', stats.online === 2);
  const rep = await post('/api/report', { from: 'aaaa1111', peer: 'bbbb2222', reason: 'spam' });
  check('report accepted', rep.json.ok === true);
  await post('/api/leave', { id: 'aaaa1111' });
  const b2 = await post('/api/match', { id: 'bbbb2222', interests: [] });
  check('after A leaves, B waits again', b2.json.state === 'waiting');

  // skipped stranger is not instantly rematched
  await post('/api/match', { id: 'cccc3333', interests: [] }); // pairs with B
  await post('/api/leave', { id: 'cccc3333' });
  const c2 = await post('/api/match', { id: 'cccc3333', interests: [], skipped: 'bbbb2222' });
  check('skipped peer avoided', c2.json.state === 'waiting');

  // topic auto-match: coder waits, fun person does NOT steal the match,
  // second coder matches the first; cross-topic only after fallback wait
  await post('/api/leave', { id: 'bbbb2222' });
  await post('/api/leave', { id: 'cccc3333' });
  const t1 = await post('/api/match', { id: 'dddd4444', interests: [], topic: 'coding' });
  check('coder waits', t1.json.state === 'waiting');
  const t2 = await post('/api/match', { id: 'eeee5555', interests: [], topic: 'fun' });
  check('fun person not matched with coder instantly', t2.json.state === 'waiting');
  const t3 = await post('/api/match', { id: 'ffff6666', interests: [], topic: 'coding' });
  check('coder matched with coder', t3.json.state === 'match' && t3.json.peer === 'dddd4444' && t3.json.sameTopic === true && t3.json.topic === 'coding');
  await new Promise((r) => setTimeout(r, 500));
  const t4 = await post('/api/match', { id: 'gggg7777', interests: [], topic: 'ai' });
  check('cross-topic fallback after wait', t4.json.state === 'match' && t4.json.peer === 'eeee5555' && t4.json.sameTopic === false);

  console.log(failures === 0 ? '\nALL TESTS PASSED' : '\n' + failures + ' FAILURES');
  server.close();
  process.exit(failures ? 1 : 0);
});
