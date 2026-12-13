# halloo

no account, no app download. open the site, pick a topic, say halloo to a stranger.

i missed random conversations on the internet, so i built this. you pick what you want to talk about — coding, ai, gaming, business, just fun — and it matches you with someone who picked the same thing. camera on, talk, hit next when you're done.

**live:** https://halloo-anonta.vercel.app

## how it works

- pick a topic, press start, get matched with a stranger
- video and voice go peer to peer, they never pass through the server
- text chat next to the video if you don't feel like talking
- next / stop / mic / cam controls, esc also skips
- 18+ only. report button on every call, repeat offenders get banned

no sign up, no tracking, nothing to install.

## run it yourself

```bash
node server.js
```

then open http://localhost:3000 in two tabs and try matching with yourself. camera needs https in production, localhost is fine without it.

tests: `node test/smoke.js`

---

built by **Aza Ashraful** · Founder & Developer
