# HALLOO

Random one-on-one video chat. Press Start, meet a stranger, press Next to meet another. No sign-up, 18+.

**Aza Ashraful — Founder & Developer**

## Features

- Topic auto-matching: pick Coding, AI, Crypto & Investing, Just fun, New friends, or Relationship and get matched with someone here for the same thing (cross-topic fallback after 10s so nobody waits forever)
- Optional shared-interest matching inside your topic
- Peer-to-peer WebRTC video + voice (1280×720 ideal, echo cancellation, noise suppression)
- Text chat beside the video over a WebRTC data channel
- Next (or Esc), Stop, Mic/Cam toggles, Report-and-skip
- Real online count in the header
- Safety: 18+ rules gate, report reasons, automatic 24h ban after 3 reports, last-skipped stranger is not rematched immediately
- Zero dependencies: one Node.js server serves the site, matchmaking, and WebRTC signalling. Media and chat never touch the server.

## Run

```bash
node server.js        # http://localhost:3000
PORT=8080 node server.js
```

Camera/mic require HTTPS in production (localhost works without it). Put it behind any HTTPS host or reverse proxy to go live. For users behind strict NATs, add a TURN server to the `iceServers` list in `public/app.js`.

## Test

```bash
node test/smoke.js
```

Simulates two clients matching by shared interest, relaying WebRTC signals, reporting, and leaving.

## Structure

- `server.js` — static files + `/api/match`, `/api/signal`, `/api/report`, `/api/leave`, `/api/stats`
- `public/index.html` — home, room, rules, about
- `public/style.css` — neo-brutalist design system (off-white, ink, one green accent, hard shadows)
- `public/app.js` — matchmaking loop, WebRTC, chat, controls

Domain: halloo.com / halloo.io / halloo.live were available on 2026-12-13 (Porkbun: .com $11.81/yr, .io $28.12 first year, .live $2.57 first year). Not yet purchased.

Live: https://halloo-anonta.vercel.app (Vercel production, deployed 2026-12-13). Matchmaking state is in-memory per function instance — fine for beta traffic; move to Redis/Durable Objects before scaling.
