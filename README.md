# Parkarr

A car-screen-friendly, self-hosted Plex web player: one URL to bookmark inside **Fermata Auto's Web tab** on an Android Auto screen, with huge touch targets, dark OLED styling and none of the `app.plex.tv` clutter.

- **Zero npm dependencies** — plain Node.js 20+ built-ins (`http`, `fetch`, `fs`, `crypto`). Docker image is `node:20-alpine` + ~200 KB of app files; builds in seconds.
- **Token never reaches the browser.** Plex artwork, HLS playlists/segments and direct streams are all proxied through the server, same-origin, so nothing leaks and nothing breaks mixed-content rules when Parkarr itself is served over HTTPS (e.g. Tailscale).
- **First-run Setup in the browser** — either **Sign in with Plex** (big 4-character link code + scannable QR for `https://plex.tv/link`, no password typed on the car screen) or paste **server URL + X-Plex-Token**.
- **Universal transcoder HLS** (720p/1080p, h264/aac) for anything the WebView can't direct-play, with **hls.js** loaded from CDN (native HLS fallback if the CDN is unreachable).
- **Direct play** for MP4 (h264 + aac/mp3) — instant start, no transcoding CPU, native seeking via Range requests.
- **Continue Watching stays in sync**: playback progress is reported back to Plex via `POST /api/timeline` (play / pause / stop).
- **Next episode**, resume from last position, −15s / +30s / fullscreen controls, auto-hiding controls (4 s), keyboard + D-pad focus navigation, "Parked only" reminder badge.
- **Demo preview** (`DEMO_MODE=1` or `?demo=1`) with sample cards, generated SVG covers and a bundled preview clip — for trying the UI without connecting Plex.

Preview screenshots (generated in demo mode): `downloads/parkarr-preview-home.png`, `downloads/parkarr-preview-player.png`.

---

## Files

| File | Purpose |
| --- | --- |
| `server.js` | Zero-dependency HTTP server: static files, Plex API proxy, PIN auth, thumbnails, HLS/direct streaming proxy, timeline. |
| `qr.js` | Tiny dependency-free QR encoder + SVG generator (used for the static `https://plex.tv/link` QR on the Setup screen). |
| `demo.js` | Demo catalogue + generated SVG poster/still art (demo mode only). |
| `demo/sample.mp4` | 40 s preview clip played in demo mode. |
| `public/index.html`, `public/app.js`, `public/styles.css` | Front-end (vanilla JS, no build step). |
| `public/fonts/` | Bundled Inter variable font (latin subset, SIL OFL — see `OFL.txt`). |
| `Dockerfile`, `docker-compose.yml`, `.env.example`, `.dockerignore` | Container + Komodo-ready compose stack. |

---

## Quick start

### Docker Compose / Komodo

```bash
cd parkarr
cp .env.example .env      # optional — can leave blank and use the Setup screen
docker compose up -d --build
```

Open `http://<server-ip>:8787` and follow the Setup screen.

**Komodo (v2) stack:** create a new stack (e.g. `parkarr`) pointing at this folder on the server (or paste `docker-compose.yml` and add the files as stack files), then **Deploy**. The compose file uses:

- service `parkarr`, `build: .`, `image: parkarr:latest`
- `ports: ["${PORT:-8787}:8787"]`
- `volumes: ["./data:/data"]` — `data/config.json` holds the Plex token, written with `0600` perms
- `restart: unless-stopped`
- a container healthcheck on `/api/health`
- env vars `PORT`, `DATA_DIR`, `PLEX_URL`, `PLEX_TOKEN`, `PLEX_SERVER_NAME`, `DEMO_MODE` (all optional)

If you prefer not to build in Komodo, build locally (`docker build -t parkarr .`) and push the image wherever your server pulls from, then swap `build: .` for that `image:`.

### Without Docker

```bash
node server.js            # needs Node 20+
# PORT=8787 DATA_DIR=./data node server.js
```

---

## First-run Setup

1. Open Parkarr → **Setup** tab (shown automatically until connected).
2. **Sign in with Plex** → a big **4-character code** appears, with a **QR code for `https://plex.tv/link`** right beside it.
   - Scan the QR with your phone (or open `plex.tv/link`), sign in to Plex, type the code.
   - Parkarr polls `plex.tv` every 2 s; once approved it discovers your server (prefers the server named `TMD`, configurable via `PLEX_SERVER_NAME`), tests its connections and saves the token to `/data/config.json` (`0600`).
3. Or expand **Or use URL + token** and paste your server URL (e.g. `http://192.168.1.50:32400`) and an `X-Plex-Token` (in Plex Web: any item's *Get Info → View XML* link contains `X-Plex-Token=…`).
4. **Preview with demo cards** lets you look around before connecting anything.

Environment variables `PLEX_URL` / `PLEX_TOKEN`, when set, take priority over the stored config (the Setup screen says so when they are in use).

---

## Using it in the car (Fermata Auto → Web tab)

- Bookmark the Parkarr URL (e.g. `http://<server>:8787/`) inside **Fermata Auto's Web tab**.
- **Playback mode** is chosen automatically per title:
  - MP4 (h264 + aac/mp3) → direct stream through `/api/direct/<session>` (Range requests, resume + native seek).
  - Everything else (MKV, HEVC, DTS, etc.) → Plex universal transcoder HLS at 720p (`?quality=1080` supported), proxied through `/api/hls/<session>/…`.
  - −15s / +30s / progress-bar seeks on HLS restart the transcode at the new offset. hls.js is fetched from jsDelivr/unpkg on first HLS playback (native HLS is used if the CDN can't be reached).
- **Parked only** badge in the top bar: keep video for when the car is parked.
- **HTTP vs HTTPS:** plain `http://<ip>:8787` works on a home LAN. For anything outside the LAN use **Tailscale** (`tailscale serve` gives an HTTPS URL for the same app) or an HTTPS reverse proxy. Because all artwork and video are proxied same-origin by Parkarr, an HTTPS Parkarr URL never hits mixed-content blocks, even though Plex itself is on `http://…:32400`.
- The UI loads **hls.js from a CDN**; everything else (fonts, icons, demo art) is served locally.

---

## API overview

| Endpoint | Notes |
| --- | --- |
| `GET /api/health` | `{ ok: true }` |
| `GET /api/config` | `{ configured, demoMode, serverName, version, source }` — never includes the token |
| `POST /api/pin` | Creates a Plex.tv v2 PIN (4-char code via `plex.tv/api/v2/pins`) → `{ id, code, expiresIn, linkUrl, authUrl }` |
| `GET /api/pin/:id` | Polls the PIN; on approval discovers the server, saves config, returns `{ authorized: true, serverName }` |
| `POST /api/setup` | Body `{ url, token }` — validates against the server and saves config |
| `POST /api/logout` | Removes the stored token/URL (keeps the client identifier) |
| `GET /api/qr/link.svg` | Static QR code for `https://plex.tv/link` (generated locally by `qr.js`) |
| `GET /api/hubs` | Continue Watching + Recently Added Movies + Recently Added Shows (Plex `/hubs/continueWatching`, `/library/recentlyAdded`) |
| `GET /api/search?q=` | Plex `/hubs/search`, grouped Movies / Shows / Episodes |
| `GET /api/metadata/:ratingKey` | Item details; for shows returns seasons, the default season (the one with your in-progress episode) and its episodes |
| `GET /api/thumb?path=…&w=&h=` | Artwork proxy. Path must start with `/library/` or `/photo/` (strict validation, no SSRF); uses Plex's photo transcoder for resizing |
| `GET /api/play/:ratingKey` | Starts a playback session → `{ mode: 'direct'|'hls', playUrl, offset, duration, next, directAvailable, sessionId }`. Accepts `offset` (ms), `mode=direct|hls`, `quality=720|1080` |
| `GET /api/hls/:sid/…` | HLS proxy: re-issues `start.m3u8` with the stored transcode parameters, rewrites every playlist URI to `/api/hls/:sid/…`, strips `X-Plex-Token` from everything the browser sees |
| `GET /api/direct/:sid` | Range-aware proxy for direct-play MP4 parts |
| `POST /api/timeline` | Body `{ ratingKey, state: playing|paused|stopped, time (s), duration (s), sessionId }` → Plex `/:/timeline` (ms) so Continue Watching stays in sync |
| `POST /api/stop` | Body `{ sessionId }` → stops the Plex transcode session |

All Plex requests are tried against each candidate connection URL stored at sign-in (LAN HTTPS → LAN HTTP → WAN → relay), remembering the first one that answers.

---

## Security notes

- **Parkarr has no login of its own.** Anyone who can reach the port can browse and play your library as the token owner. Keep it on your home LAN, behind **Tailscale/VPN**, or behind an authenticated reverse proxy. Don't port-forward it to the open internet.
- The Plex token lives only on the server in `/data/config.json` (mode `0600`, in a `700`-ish data volume). It is never sent to the browser; playlist rewriting removes it from every URL the page receives.
- Image proxy paths are validated (`/library/…` or `/photo/…` only, no traversal/absolute URLs). Stream proxies only accept paths under the Plex universal-transcoder namespace or `/library/` for the active session.
- `POST /api/setup` accepts any reachable `http(s)` URL so you can point it at your own Plex; treat the Setup screen as admin access (same trust boundary as the rest of the app).
- The PIN sign-in creates an anonymous PIN at `plex.tv`; the link code + QR only authorize *your* Plex account when you enter the code while logged in.

---

## Demo / preview mode

- `DEMO_MODE=1` (env) or `?demo=1` (URL) serves sample cards ("Continue Watching", "Recently Added Movies/Shows"), locally generated SVG artwork and a 40-second preview clip, without touching Plex.
- In the Setup screen you can toggle **Preview with demo cards** to try the UI before connecting.
- Demo items live in `demo.js`; nothing in demo mode uses real credentials or library data.

---

## Notes on testing

- `npm run check` runs `node --check` over `server.js`, `demo.js`, `qr.js` and `public/app.js`.
- Verified locally with a headless Chromium at 1280×720: home view, search, movie/show detail sheets (season switching), player controls (resume, skip ±, pause, 4 s auto-hide, next episode, back), and the Setup flow.
- Real Plex wiring (setup, hubs, search, metadata, thumbnail proxy, direct play with Range, HLS transcode + playlist rewriting, timeline, stop) was exercised end-to-end against a mock Plex server implementing the same endpoints. It has not yet been run against TMD itself — that happens on first connect.
