# Contributing to HALLOO

Thanks for looking at the code. HALLOO is a random one-on-one video chat web app, built and maintained by Aza Ashraful. Pull requests are not open yet, but issues and ideas are welcome.
Founder & Developer: Aza Ashraful (GitHub: azabuild). Keep this credit in the
site footer/about. Keep the writing human and natural.

## Ground rules
- This project is NOT crypto-related. No token, no contract address, no wallet,
  no Pump.fun elements. Ever, unless Aza explicitly reverses this.
- 18+ only. No nudity/sexual content in any topic, including Relationship.
  Report + ban flow must keep working.
- Never fake metrics, user counts, or claims. The online count is real.
- Run `node test/smoke.js` before and after every change. All tests must pass.
- Talk to Aza before big changes. Small fixes with tests are easiest to review.

## Architecture (zero dependencies, Node >= 18)
- `server.js` — HTTP server + API + in-memory state. Exports `handler`
  (used by Vercel) and listens when run directly (`node server.js`, PORT env).
  APIs: POST /api/match, /api/signal, /api/report, /api/leave; GET /api/stats.
- `api/[...path].js` — Vercel serverless entry, re-exports the handler.
- `public/index.html` / `style.css` / `app.js` — vanilla frontend.
  WebRTC peer-to-peer video/voice, data-channel text chat (500 char cap).
  Google STUN only; add TURN to `iceServers` in app.js for strict NATs.
- `test/smoke.js` — simulated-client tests (matchmaking, signalling, report,
  topic auto-matching with fallback). TOPIC_FALLBACK_MS env shortens fallback.

## Matching logic
10 topics (coding, ai, crypto, fun, friends, relationship, english, gaming,
business, study). Same topic first, shared interest breaks ties, cross-topic
fallback after ~10s so nobody waits forever. Last-skipped peer is avoided.
3 reports = 24h ban by hashed IP.

## Known limits (fix in this order when scaling)
1. State is in-memory per serverless instance (beta-grade). Move queue/sessions
   to Redis or a persistent Node host (Railway/Render/VPS) before real traffic.
2. No TURN server — some networks cannot connect peer-to-peer.
3. Moderation is report-only. Public launch needs a stronger safety plan.
4. Camera/mic require HTTPS in production (localhost is exempt).

## Deploy
- Live: https://halloo-anonta.vercel.app (Vercel project `halloo`, team Anonta,
  production, deployment protection OFF — keep it off or the site goes private).
- Deploy with Vercel CLI (`vercel --prod`) from this folder, or connect
  the GitHub repo to the Vercel project for auto-deploy on push.
- Framework preset must stay "Other"/null. If Vercel detects "node" framework
  from package.json, the site 500s. package.json must not gain a `main` field.
- halloo.com was available at Porkbun ($11.81/yr) on 2026-12-13, not purchased.

## Design
Warm paper #F6F4EE, ink #0E0E0C, one green accent #22C55E. Bricolage Grotesque
display, Hanken Grotesk body, Caveat handwritten note. Logo: lowercase
"halloo" wordmark, green "oo" with pupils (header/footer); bubble icon for
favicon (public/logo.svg). UI must feel hand-crafted and human.
