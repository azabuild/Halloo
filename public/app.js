'use strict';
/* HALLOO client — matchmaking + WebRTC peer-to-peer video/chat.
   Founder & Developer: Aza Ashraful */
const $ = (s) => document.querySelector(s);

/* ---------- tabs ---------- */
function showTab(name) {
  if (!['chat', 'rules', 'about'].includes(name)) name = 'chat';
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + name));
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === name));
}
addEventListener('hashchange', () => showTab(location.hash.slice(1)));
showTab(location.hash.slice(1));
document.querySelectorAll('[data-tab]').forEach((a) => a.addEventListener('click', () => setTimeout(() => showTab(location.hash.slice(1)), 0)));

/* ---------- dot field ---------- */
(() => {
  const cv = $('#dots'), cx = cv.getContext('2d');
  let W = 0, H = 0, mx = -999, my = -999;
  const size = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; };
  size(); addEventListener('resize', size);
  addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  (function frame() {
    cx.clearRect(0, 0, W, H);
    const g = W < 600 ? 20 : 24;
    for (let y = g / 2; y < H + g; y += g) for (let x = g / 2; x < W + g; x += g) {
      const d = Math.hypot(x - mx, y - my);
      const near = d < 140;
      cx.globalAlpha = near ? 0.5 : 0.16;
      cx.fillStyle = near ? '#22C55E' : '#8C8C86';
      cx.beginPath(); cx.arc(x, y, near ? 2 : 1.25, 0, 6.283); cx.fill();
    }
    requestAnimationFrame(frame);
  })();
})();

/* ---------- toast + live count ---------- */
let toastT;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3200);
}
async function refreshLive() {
  try {
    const j = await (await fetch('/api/stats')).json();
    $('#liveTxt').textContent = j.online > 0 ? j.online + ' online' : 'Live';
  } catch { $('#liveTxt').textContent = 'Live'; }
}
refreshLive(); setInterval(refreshLive, 5000);

/* ---------- state ---------- */
const myId = 'rv' + Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('');
let localStream = null, pc = null, dc = null, partner = null, lastSkipped = null;
let state = 'idle'; // idle | searching | dialing | connected | left
let matchTimer = null, signalTimer = null, gen = 0;

let myTopic = 'fun';
const TOPIC_LABELS = { coding: 'Coding', ai: 'AI', crypto: 'Crypto & Investing', fun: 'Just fun', friends: 'New friends', relationship: 'Relationship', english: 'English practice', gaming: 'Gaming', business: 'Business', study: 'Study partner' };
document.querySelectorAll('.topic').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.topic').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); });
  b.classList.add('on'); b.setAttribute('aria-checked', 'true');
  myTopic = b.dataset.topic;
}));
const interests = () => $('#interests').value.split(/[,\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 5);
async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('api ' + r.status);
  return r.json();
}
const signal = (type, payload) => partner && api('/api/signal', { from: myId, to: partner, type, payload }).catch(() => {});

function setStatus(txt, cls) {
  $('#status').textContent = txt;
  $('#status').parentElement.className = 'status' + (cls ? ' ' + cls : '');
}
function overlay(txt, mode, sub) {
  const ov = $('#ov');
  if (mode === 'hide') { ov.classList.add('hid'); return; }
  ov.classList.remove('hid');
  ov.classList.toggle('idle', mode === 'idle');
  $('#ovTxt').textContent = txt;
  $('#ovSub').textContent = sub || '';
}
function sys(txt) { line('sys', txt); }
function line(cls, txt) {
  const p = document.createElement('p');
  p.className = cls; p.textContent = txt;
  const log = $('#log'); log.append(p); log.scrollTop = log.scrollHeight;
}
function chatEnabled(on) {
  $('#msg').disabled = !on; $('#sendBtn').disabled = !on; $('#reportBtn').disabled = !on;
}

/* ---------- media ---------- */
async function getMedia() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch {
    try { localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); }
    catch { throw new Error('Camera or mic blocked. Allow them in your browser and try again.'); }
  }
  $('#local').srcObject = localStream;
}

/* ---------- peer connection ---------- */
function makePc(my) {
  pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
  pc.onicecandidate = (e) => { if (e.candidate) signal('ice', e.candidate.toJSON()); };
  pc.ontrack = (e) => {
    const v = $('#remote');
    if (v.srcObject !== e.streams[0]) { v.srcObject = e.streams[0]; v.play().catch(() => {}); }
    overlay('', 'hide');
  };
  pc.oniceconnectionstatechange = () => {
    if (my === gen && pc && pc.iceConnectionState === 'failed' && state === 'connected') left(my, 'Connection dropped.');
  };
  return pc;
}
function wireDc(my) {
  dc.onmessage = (e) => {
    let d; try { d = JSON.parse(e.data); } catch { return; }
    if (my !== gen || !d) return;
    if (d.t === 'msg' && typeof d.s === 'string') line('them', d.s.slice(0, 500));
    else if (d.t === 'bye') left(my, 'Stranger left.');
  };
  dc.onopen = () => { if (my === gen) chatEnabled(true); };
  dc.onclose = () => { if (my === gen && state === 'connected') left(my, 'Stranger left.'); };
}
async function dial(my) {
  state = 'dialing';
  setStatus('Connecting…');
  overlay('Connecting…', '', 'Setting up the video between you two.');
  makePc(my);
  dc = pc.createDataChannel('chat');
  wireDc(my);
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  signal('offer', pc.localDescription.toJSON());
  connected(my);
}
async function answer(my, offer) {
  state = 'dialing';
  makePc(my);
  pc.ondatachannel = (e) => { dc = e.channel; wireDc(my); };
  await pc.setRemoteDescription(offer);
  const ans = await pc.createAnswer();
  await pc.setLocalDescription(ans);
  signal('answer', pc.localDescription.toJSON());
  connected(my);
}
function connected(my) {
  if (my !== gen || state === 'connected') return;
  state = 'connected';
  setStatus('Connected', 'ok');
  overlay('Connecting video…', '', 'Setting up the video between you two.');
  $('#log').innerHTML = '';
  sys('You are now talking to a random stranger. Say hi.');
  const v = document.querySelector('.vid.them');
  v.classList.remove('hit'); void v.offsetWidth; v.classList.add('hit');
}
function teardownPeer() {
  try { dc && dc.close(); } catch {}
  try { pc && pc.close(); } catch {}
  dc = null; pc = null;
  $('#remote').srcObject = null;
  $('#shared').hidden = true;
  chatEnabled(false);
}
function left(my, why) {
  if (my !== gen || state === 'left') return;
  lastSkipped = partner;
  teardownPeer();
  partner = null; state = 'left';
  setStatus('Stranger left', 'bad');
  overlay(why, 'idle', 'Press Next or hit Esc to meet someone new.');
  sys(why);
}

/* ---------- matchmaking + signalling loops ---------- */
async function pollMatch(my) {
  if (my !== gen || state !== 'searching') return;
  let j;
  try { j = await api('/api/match', { id: myId, interests: interests(), topic: myTopic, skipped: lastSkipped }); }
  catch (e) {
    if (String(e.message).includes('403')) { setStatus('Banned', 'bad'); overlay('You are banned.', 'idle', 'Too many reports. Try again tomorrow.'); return; }
    matchTimer = setTimeout(() => pollMatch(my), 3000); return;
  }
  lastSkipped = null;
  if (my !== gen || state !== 'searching') return;
  if (j.state === 'match' && j.peer) {
    partner = j.peer;
    if (j.shared) { $('#shared').textContent = 'You both like ' + j.shared; $('#shared').hidden = false; }
    else if (j.sameTopic) { $('#shared').textContent = 'Both here for ' + (TOPIC_LABELS[j.topic] || j.topic); $('#shared').hidden = false; }
    if (j.initiator) dial(my).catch(() => search());
    else { state = 'dialing'; setStatus('Connecting…'); overlay('Connecting…', '', 'Setting up the video between you two.'); }
  } else {
    matchTimer = setTimeout(() => pollMatch(my), 1500);
  }
}
async function pollSignals(my) {
  if (my !== gen) return;
  try {
    const j = await (await fetch('/api/signal?id=' + myId)).json();
    for (const s of j.signals || []) {
      if (my !== gen) return;
      if (s.type === 'offer' && state === 'dialing' && s.from === partner) await answer(my, s.payload);
      else if (s.type === 'answer' && pc) await pc.setRemoteDescription(s.payload).catch(() => {});
      else if (s.type === 'ice' && pc) await pc.addIceCandidate(s.payload).catch(() => {});
      else if (s.type === 'bye' && s.from === partner) left(my, 'Stranger left.');
    }
  } catch {}
  signalTimer = setTimeout(() => pollSignals(my), 400);
}
function search() {
  const my = ++gen;
  clearTimeout(matchTimer); clearTimeout(signalTimer);
  teardownPeer();
  partner = null; state = 'searching';
  setStatus('Looking for someone…');
  overlay('Looking for someone…', '', 'Finding someone here for ' + (TOPIC_LABELS[myTopic] || myTopic) + '…');
  pollMatch(my);
  pollSignals(my);
}
function bye() {
  if (dc && dc.readyState === 'open') { try { dc.send(JSON.stringify({ t: 'bye' })); } catch {} }
  signal('bye', null);
}
function next() {
  if (!localStream) return;
  if (state === 'connected' || state === 'dialing') lastSkipped = partner;
  bye();
  api('/api/leave', { id: myId }).catch(() => {});
  const skipped = lastSkipped;
  search();
  lastSkipped = skipped;
}
function stop() {
  bye(); gen++;
  clearTimeout(matchTimer); clearTimeout(signalTimer);
  teardownPeer();
  partner = null; state = 'idle';
  api('/api/leave', { id: myId }).catch(() => {});
  setStatus('Stopped');
  overlay('You stopped.', 'idle', 'Press Next when you are ready again.');
  sys('You stopped.');
}

/* ---------- wiring ---------- */
const age = $('#age'), agree = $('#agree'), startBtn = $('#startBtn');
const syncStart = () => { startBtn.disabled = !(age.checked && agree.checked); };
age.addEventListener('change', syncStart);
agree.addEventListener('change', syncStart);

$('#startForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!(age.checked && agree.checked)) return;
  startBtn.disabled = true;
  try {
    await getMedia();
    document.body.dataset.view = 'room';
    $('#home').hidden = true; $('#room').hidden = false;
    search();
  } catch (err) {
    toast(err.message);
  } finally { syncStart(); }
});
$('#nextBtn').addEventListener('click', () => (state === 'idle' && localStream ? search() : next()));
$('#stopBtn').addEventListener('click', stop);
$('#msgForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const s = $('#msg').value.trim();
  if (!s || !dc || dc.readyState !== 'open') return;
  dc.send(JSON.stringify({ t: 'msg', s: s.slice(0, 500) }));
  line('me', s); $('#msg').value = '';
});
function toggle(kind, btn) {
  if (!localStream) return;
  const tracks = kind === 'mic' ? localStream.getAudioTracks() : localStream.getVideoTracks();
  const on = !(tracks[0] && tracks[0].enabled);
  tracks.forEach((t) => { t.enabled = on; });
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = (kind === 'mic' ? 'Mic ' : 'Cam ') + (on ? 'on' : 'off');
  if (kind === 'cam') $('#camOff').hidden = on;
}
$('#micBtn').addEventListener('click', (e) => toggle('mic', e.currentTarget));
$('#camBtn').addEventListener('click', (e) => toggle('cam', e.currentTarget));

const dlg = $('#repDlg');
$('#reportBtn').addEventListener('click', () => { if (partner) { dlg.dataset.peer = partner; dlg.showModal(); } });
dlg.addEventListener('close', async () => {
  if (dlg.returnValue !== 'send') return;
  const reason = (dlg.querySelector('input[name=r]:checked') || {}).value || 'other';
  try {
    await api('/api/report', { from: myId, peer: dlg.dataset.peer, reason });
    toast('Reported. Thanks for keeping HALLOO clean.');
  } catch { toast('Report failed. We skipped them anyway.'); }
  next();
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.dataset.view === 'room' && !dlg.open) { e.preventDefault(); next(); }
});
addEventListener('pagehide', () => {
  bye();
  try { navigator.sendBeacon('/api/leave', new Blob([JSON.stringify({ id: myId })], { type: 'application/json' })); } catch {}
});

/* preview status cycle (home mock) */
(() => {
  const el = document.getElementById('pvStatus');
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const lines = ['Looking for someone…', 'Connected', 'Say hi', 'Next?'];
  let i = 0;
  setInterval(() => { i = (i + 1) % lines.length; el.textContent = lines[i]; }, 2600);
})();
