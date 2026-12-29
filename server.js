#!/usr/bin/env node
'use strict';
/*
 * Parkarr — a car-screen friendly, self-hosted Plex web player.
 *
 * Zero npm dependencies: Node 20+ built-ins only (http, fetch, fs, crypto).
 *
 * Designs notes:
 *  - The Plex token never leaves the server. The browser only talks to this app.
 *  - Posters, HLS playlists/segments and direct streams are all proxied through
 *    this server (same-origin, no token in URLs the browser sees, no mixed
 *    content when Parkarr itself is served over HTTPS/Tailscale).
 *  - Configuration lives in $DATA_DIR/config.json (0600). PLEX_URL / PLEX_TOKEN
 *    env vars take priority over the stored config.
 *  - DEMO_MODE=1 (or ?demo=1 on any API call) serves the sample catalogue from
 *    demo.js for visual previews only.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const demo = require('./demo.js');
const qr = require('./qr.js');

// Static QR code for the Plex link page, shown next to the 4-character code on
// the Setup screen. Generated locally (see qr.js) — no external QR service.
const LINK_QR_SVG = qr.toSvg(qr.makeMatrix('https://plex.tv/link', 'M'), { border: 4, dark: '#0b0e14', light: '#ffffff' });

const APP_NAME = 'Parkarr';
const APP_VERSION = '1.0.0';
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SAMPLE_VIDEO = path.join(ROOT_DIR, 'demo', 'sample.mp4');

const PORT = parseInt(process.env.PORT || '8787', 10);
const HOST = process.env.HOST || '0.0.0.0';
const DEMO_ENV = /^(1|true|yes)$/i.test(process.env.DEMO_MODE || '');
const PREFERRED_SERVER_NAME = (process.env.PLEX_SERVER_NAME || 'TMD').trim().toLowerCase();
const PLEX_TV = 'https://plex.tv';
const PRODUCT = 'Parkarr';
const PLATFORM = 'Web';
const DEVICE = 'Parkarr';
const DEFAULT_QUALITY = '720';

/* ------------------------------------------------------------------ */
/* Data dir & config                                                   */
/* ------------------------------------------------------------------ */

function resolveDataDir() {
  if (process.env.DATA_DIR) return path.resolve(process.env.DATA_DIR);
  try {
    fs.accessSync('/data', fs.constants.W_OK);
    return '/data';
  } catch {
    return path.join(ROOT_DIR, 'data');
  }
}

const DATA_DIR = resolveDataDir();
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

function readConfig() {
  let c = {};
  try {
    c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) || {};
  } catch {
    c = {};
  }
  if (!c.clientIdentifier) c.clientIdentifier = crypto.randomUUID();
  return c;
}

let config = readConfig();

function writeConfig(next) {
  config = next;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${CONFIG_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
    try { fs.chmodSync(tmp, 0o600); } catch {}
    fs.renameSync(tmp, CONFIG_FILE);
    try { fs.chmodSync(CONFIG_FILE, 0o600); } catch {}
  } catch (err) {
    console.error('[parkarr] Could not write config file:', err.message);
  }
}

// Persist a stable client identifier on first boot.
if (!fs.existsSync(CONFIG_FILE)) writeConfig(config);

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

class PlexError extends Error {
  constructor(status, message, opts = {}) {
    super(message);
    this.status = status;
    this.fatal = !!opts.fatal;
  }
}

function asArray(x) {
  if (x == null) return [];
  return Array.isArray(x) ? x : [x];
}

function containerOf(json) {
  return (json && json.MediaContainer) || {};
}

function extractItems(json) {
  const mc = containerOf(json);
  const out = [];
  if (Array.isArray(mc.Metadata)) out.push(...mc.Metadata);
  if (Array.isArray(mc.Hub)) {
    for (const hub of mc.Hub) if (hub && Array.isArray(hub.Metadata)) out.push(...hub.Metadata);
  }
  if (Array.isArray(mc.Directory)) out.push(...mc.Directory);
  return out;
}

function truncate(str, n) {
  const s = String(str || '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function clampInt(value, min, max) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return 0;
  return Math.max(min, Math.min(max, n));
}

function isDemoRequest(url) {
  return DEMO_ENV || url.searchParams.get('demo') === '1';
}

function redact(text) {
  let s = String(text == null ? '' : text);
  const secrets = [process.env.PLEX_TOKEN, config.token].filter((t) => typeof t === 'string' && t.length >= 4);
  for (const t of secrets) s = s.split(t).join('***');
  return s.replace(/X-Plex-Token=[^&\s'"]+/gi, 'X-Plex-Token=***');
}

function sendJson(res, status, obj) {
  if (res.headersSent) {
    try { res.end(); } catch {}
    return;
  }
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new PlexError(413, 'Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new PlexError(400, 'Invalid JSON body'));
      }
    });
    req.on('error', (err) => reject(new PlexError(400, err.message)));
  });
}

/* ------------------------------------------------------------------ */
/* Plex connection management                                          */
/* ------------------------------------------------------------------ */

function normalizeBaseUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    u.hash = '';
    return u.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function connectionInfo() {
  const envUrl = normalizeBaseUrl(process.env.PLEX_URL);
  const envToken = (process.env.PLEX_TOKEN || '').trim();
  const token = envToken || String(config.token || '').trim();
  const candidates = [];
  const add = (u) => {
    const n = normalizeBaseUrl(u);
    if (n && !candidates.includes(n)) candidates.push(n);
  };
  add(envUrl);
  add(config.plexUrl);
  for (const c of Array.isArray(config.connections) ? config.connections : []) {
    add(typeof c === 'string' ? c : c && c.uri);
  }
  return { token, candidates, fromEnv: !!(envUrl || envToken) };
}

let activeBase = null;
let serverNameCache = null; // { name, at }

function isLocalUrl(u) {
  return /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(u || '');
}

function plexHeaders(token, extra) {
  return Object.assign({
    Accept: 'application/json',
    'X-Plex-Token': token,
    'X-Plex-Client-Identifier': config.clientIdentifier,
    'X-Plex-Product': PRODUCT,
    'X-Plex-Version': APP_VERSION,
    'X-Plex-Device': DEVICE,
    'X-Plex-Device-Name': APP_NAME,
    'X-Plex-Platform': PLATFORM,
    'X-Plex-Platform-Version': '1.0',
    'X-Plex-Model': 'Parkarr Web',
    'X-Plex-Language': 'en'
  }, extra || {});
}

function plexTvHeaders(token) {
  const h = {
    Accept: 'application/json',
    'X-Plex-Product': PRODUCT,
    'X-Plex-Client-Identifier': config.clientIdentifier,
    'X-Plex-Version': APP_VERSION,
    'X-Plex-Device': DEVICE,
    'X-Plex-Device-Name': APP_NAME,
    'X-Plex-Platform': PLATFORM,
    'X-Plex-Model': 'Parkarr Web'
  };
  if (token) h['X-Plex-Token'] = token;
  return h;
}

/**
 * Fetch a path from the Plex Media Server using the stored token.
 * Tries the candidate server URLs in order and remembers the first one that
 * answers (self-healing when a LAN IP changes or is unreachable from Docker).
 */
async function plexFetch(plexPath, opts = {}) {
  const { method = 'GET', headers = {}, timeout = 15000, preferBase = null, signal = null, tokenQuery = false } = opts;
  const conn = connectionInfo();
  const token = opts.token || conn.token;
  if (!token) throw new PlexError(503, 'Plex is not connected. Open Setup to connect.');
  let bases = conn.candidates.slice();
  if (preferBase && bases.includes(preferBase)) bases = [preferBase, ...bases.filter((b) => b !== preferBase)];
  if (activeBase && bases.includes(activeBase)) bases = [activeBase, ...bases.filter((b) => b !== activeBase)];
  if (!bases.length) throw new PlexError(503, 'No Plex server URL is configured. Open Setup to connect.');

  let lastErr = null;
  for (const base of bases) {
    let target = base + plexPath;
    if (tokenQuery) target += (plexPath.includes('?') ? '&' : '?') + 'X-Plex-Token=' + encodeURIComponent(token);
    const controller = new AbortController();
    const timer = setTimeout(() => { try { controller.abort(new Error('timeout')); } catch {} }, timeout);
    const onAbort = () => { try { controller.abort(new Error('cancelled')); } catch {} };
    let keepListener = false;
    if (signal) {
      if (signal.aborted) controller.abort(new Error('cancelled'));
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      const res = await fetch(target, { method, headers: plexHeaders(token, headers), redirect: 'follow', signal: controller.signal });
      clearTimeout(timer);
      if (res.status === 401 || res.status === 403) {
        try { await res.body?.cancel(); } catch {}
        throw new PlexError(401, 'Plex rejected the token. Reconnect in Setup.', { fatal: true });
      }
      if (res.status >= 500) {
        lastErr = new PlexError(502, `Plex server error (${res.status})`);
        try { await res.body?.cancel(); } catch {}
        if (signal) signal.removeEventListener('abort', onAbort);
        continue;
      }
      activeBase = base;
      keepListener = !!signal; // streaming callers keep the abort hook
      if (!keepListener && signal) signal.removeEventListener('abort', onAbort);
      return res;
    } catch (err) {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (err instanceof PlexError && err.fatal) throw err;
      if (signal && signal.aborted) throw new PlexError(499, 'Request cancelled');
      lastErr = err;
    }
  }
  if (lastErr instanceof PlexError) throw lastErr;
  throw new PlexError(502, `Could not reach the Plex server (${lastErr && lastErr.message ? lastErr.message : 'no response'}).`);
}

async function plexJson(plexPath, opts) {
  const res = await plexFetch(plexPath, opts);
  if (!res.ok) {
    try { await res.body?.cancel(); } catch {}
    throw new PlexError(res.status === 404 ? 404 : 502, `Plex returned ${res.status} for ${plexPath.split('?')[0]}`);
  }
  return res.json();
}

async function resolveServerName() {
  const now = Date.now();
  if (serverNameCache && now - serverNameCache.at < (serverNameCache.name ? 5 * 60 * 1000 : 20 * 1000)) {
    return serverNameCache.name;
  }
  let name = config.serverName || null;
  try {
    const j = await plexJson('/', { timeout: 4000 });
    const fn = containerOf(j).friendlyName;
    if (fn) name = fn;
  } catch {}
  serverNameCache = { name, at: now };
  return name;
}

/* ------------------------------------------------------------------ */
/* Plex JSON normalisers                                               */
/* ------------------------------------------------------------------ */

/**
 * Only allow Plex artwork paths that point at library/photo metadata.
 * Strips any token query parameter and rejects traversal/absolute URLs.
 */
function cleanArtPath(p) {
  if (!p || typeof p !== 'string') return null;
  let s = p.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      s = u.pathname + u.search;
    } catch {
      return null;
    }
  }
  if (!s.startsWith('/')) return null;
  const qIdx = s.indexOf('?');
  const base = qIdx === -1 ? s : s.slice(0, qIdx);
  let qs = qIdx === -1 ? '' : s.slice(qIdx + 1);
  if (base.includes('..') || base.includes('//') || base.includes('\\') || /%2e/i.test(base)) return null;
  if (!/^\/(library|photo)\/[A-Za-z0-9_\-/.:]+$/.test(base)) return null;
  if (qs) {
    const params = new URLSearchParams(qs);
    params.delete('X-Plex-Token');
    params.delete('x-plex-token');
    qs = params.toString();
  }
  return base + (qs ? '?' + qs : '');
}

function normalizeItem(m) {
  if (!m || typeof m !== 'object') return null;
  const ratingKey = m.ratingKey != null ? String(m.ratingKey) : null;
  if (!ratingKey) return null;
  const type = m.type || 'movie';
  return {
    ratingKey,
    key: `/library/metadata/${ratingKey}`,
    type,
    title: m.title || '',
    showTitle: m.grandparentTitle || null,
    showRatingKey: m.grandparentRatingKey != null ? String(m.grandparentRatingKey) : null,
    seasonRatingKey: m.parentRatingKey != null ? String(m.parentRatingKey) : null,
    season: m.parentIndex != null ? m.parentIndex : null,
    episode: m.index != null ? m.index : null,
    year: m.year != null ? m.year : null,
    thumb: cleanArtPath(m.thumb),
    parentThumb: cleanArtPath(m.parentThumb),
    grandparentThumb: cleanArtPath(m.grandparentThumb),
    art: cleanArtPath(m.art),
    duration: Number.isFinite(m.duration) ? m.duration : null,
    viewOffset: Number.isFinite(m.viewOffset) && m.viewOffset > 0 ? m.viewOffset : 0,
    viewCount: Number.isFinite(m.viewCount) ? m.viewCount : 0,
    addedAt: Number.isFinite(m.addedAt) ? m.addedAt : null,
    summary: typeof m.summary === 'string' ? m.summary : '',
    contentRating: m.contentRating || null,
    rating: typeof m.rating === 'number' ? m.rating : (typeof m.audienceRating === 'number' ? m.audienceRating : null),
    originallyAvailableAt: m.originallyAvailableAt || null,
    leafCount: Number.isFinite(m.leafCount) ? m.leafCount : null,
    viewedLeafCount: Number.isFinite(m.viewedLeafCount) ? m.viewedLeafCount : null,
    index: m.index != null ? m.index : null,
    parentIndex: m.parentIndex != null ? m.parentIndex : null
  };
}

function normalizeDetail(m) {
  const base = normalizeItem(m);
  if (!base) return null;
  base.genres = asArray(m.Genre).map((g) => g && g.tag).filter(Boolean);
  base.directors = asArray(m.Director).map((d) => d && d.tag).filter(Boolean);
  base.roles = asArray(m.Role).slice(0, 4).map((r) => r && r.tag).filter(Boolean);
  return base;
}

function normalizeSeasonItem(s) {
  return {
    ratingKey: s.ratingKey != null ? String(s.ratingKey) : null,
    key: `/library/metadata/${s.ratingKey}`,
    type: 'season',
    index: s.index != null ? s.index : null,
    title: s.title || '',
    showTitle: s.grandparentTitle || null,
    showRatingKey: s.grandparentRatingKey != null ? String(s.grandparentRatingKey) : null,
    year: s.year != null ? s.year : null,
    thumb: cleanArtPath(s.thumb || s.parentThumb || s.grandparentThumb),
    episodeCount: Number.isFinite(s.leafCount) ? s.leafCount : null,
    viewedCount: Number.isFinite(s.viewedLeafCount) ? s.viewedLeafCount : null,
    summary: ''
  };
}

function listItem(item) {
  return { ...item, summary: truncate(item.summary, 220) };
}

/* ------------------------------------------------------------------ */
/* Transcode / playback sessions                                       */
/* ------------------------------------------------------------------ */

const sessions = new Map(); // sid -> { id, mode, ratingKey, base, partKey, master, startQuery, createdAt, lastSeen, duration }
const pendingStops = new Map(); // sid -> Promise of a Plex transcode stop still in flight
const MAX_SESSIONS = 24;

function rememberSession(session) {
  sessions.set(session.id, session);
  if (sessions.size > MAX_SESSIONS) {
    const oldest = [...sessions.values()].sort((a, b) => a.lastSeen - b.lastSeen)[0];
    if (oldest) stopSession(oldest.id).catch(() => {});
  }
}

function isDirectPlayable(media, part) {
  if (!media || !part) return false;
  const container = String(part.container || media.container || '').toLowerCase();
  const partKey = String(part.key || '').toLowerCase();
  const containerOk = ['mp4', 'm4v'].includes(container) || /\.(mp4|m4v)$/.test(partKey);
  if (!containerOk) return false;
  const streams = asArray(part.Stream);
  const video = streams.find((s) => s && s.streamType === 1);
  const audio = streams.find((s) => s && s.streamType === 2);
  const vc = String((video && video.codec) || '').toLowerCase();
  const ac = String((audio && audio.codec) || '').toLowerCase();
  const videoOk = ['h264', 'avc1'].includes(vc);
  const audioOk = !audio || ['aac', 'mp3'].includes(ac);
  return videoOk && audioOk;
}

function buildTranscodeParams(sid, ratingKey, offsetMs, quality) {
  const is1080 = quality === '1080';
  return new URLSearchParams({
    path: `/library/metadata/${ratingKey}`,
    mediaIndex: '0',
    partIndex: '0',
    protocol: 'hls',
    fastSeek: '1',
    directPlay: '0',
    directStream: '1',
    directStreamAudio: '1',
    videoResolution: is1080 ? '1920x1080' : '1280x720',
    videoQuality: '100',
    maxVideoBitrate: is1080 ? '12000' : '8000',
    videoCodec: 'h264',
    audioCodec: 'aac',
    audioChannels: '2',
    audioBoost: '100',
    subtitleSize: '100',
    includeSubtitles: '1',
    location: 'local',
    session: sid,
    // Always transcode from the start of the file and seek on the client.
    // Plex HLS with a non-zero offset serves 188-byte PAT-only placeholder
    // segments for the first fragments, so hls.js would get zero video.
    offset: '0',
    autoAdjustQuality: '0'
  });
}

async function startTranscode(sid, ratingKey, offsetMs, quality) {
  const params = buildTranscodeParams(sid, ratingKey, offsetMs, quality);
  const query = params.toString();
  const plexPath = '/video/:/transcode/universal/start.m3u8?' + query;
  const reqOpts = {
    headers: { Accept: '*/*', 'X-Plex-Session-Identifier': sid },
    timeout: 30000,
    tokenQuery: true
  };
  let res = await plexFetch(plexPath, reqOpts);
  if (res.status === 400) {
    // Plex's universal transcoder answers HTTP 400 while a previous transcode
    // session is still releasing the transcoder: stop this session id, give
    // Plex a moment, then retry once.
    try { await res.body?.cancel(); } catch {}
    try {
      const stopRes = await plexFetch(`/video/:/transcode/universal/stop?session=${encodeURIComponent(sid)}`, {
        headers: { Accept: '*/*', 'X-Plex-Session-Identifier': sid },
        timeout: 5000,
        tokenQuery: true
      });
      try { await stopRes.body?.cancel(); } catch {}
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
    res = await plexFetch(plexPath, reqOpts);
  }
  if (!res.ok) {
    try { await res.body?.cancel(); } catch {}
    throw new PlexError(502, `Plex transcoder could not start this title (HTTP ${res.status}).`);
  }
  const text = await res.text();
  if (!/^\s*#EXTM3U/.test(text)) {
    throw new PlexError(502, 'Plex transcoder returned an unexpected response.');
  }
  return { base: activeBase, master: text, startQuery: query };
}

async function stopSession(sid) {
  const id = String(sid || '');
  const session = sessions.get(id);
  if (!session) {
    // A stop for this id may already be on its way to Plex; wait for it so a
    // new transcode never races an unreleased one.
    const inFlight = pendingStops.get(id);
    if (inFlight) { try { await inFlight; } catch {} }
    return { ok: true };
  }
  sessions.delete(id);
  if (session.mode === 'hls' && !session.demo) {
    const stopPromise = (async () => {
      try {
        const res = await plexFetch(`/video/:/transcode/universal/stop?session=${encodeURIComponent(id)}`, {
          headers: { Accept: '*/*', 'X-Plex-Session-Identifier': id },
          timeout: 5000,
          tokenQuery: true,
          preferBase: session.base
        });
        try { await res.body?.cancel(); } catch {}
      } catch {}
    })();
    pendingStops.set(id, stopPromise);
    try { await stopPromise; } finally { if (pendingStops.get(id) === stopPromise) pendingStops.delete(id); }
  }
  return { ok: true };
}

async function stopAllTranscodes() {
  const active = [...sessions.values()].filter((s) => s.mode === 'hls' && !s.demo);
  if (active.length) await Promise.allSettled(active.map((s) => stopSession(s.id)));
  if (pendingStops.size) await Promise.allSettled([...pendingStops.values()]);
}

function stopAllSessions() {
  for (const s of [...sessions.values()]) stopSession(s.id).catch(() => {});
}

/* ------------------------------------------------------------------ */
/* Streaming helpers                                                   */
/* ------------------------------------------------------------------ */

async function streamToResponse(webRes, res) {
  if (!webRes.body) {
    res.end();
    return;
  }
  const nodeStream = Readable.fromWeb(webRes.body);
  await new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    nodeStream.on('error', finish);
    res.on('close', () => {
      try { nodeStream.destroy(); } catch {}
      finish();
    });
    res.on('error', finish);
    res.on('finish', finish);
    nodeStream.pipe(res);
  });
}

/**
 * Rewrite every URI inside a Plex HLS playlist so the browser only ever
 * requests /api/hls/<sid>/... on this server (token never reaches the page).
 */
function rewritePlaylist(text, sid, currentPlexPath) {
  const prefix = '/video/:/transcode/universal/';
  const toProxy = (uri) => {
    if (!uri) return uri;
    let u;
    try {
      const isAbs = /^https?:\/\//i.test(uri);
      const isRootRel = uri.startsWith('/');
      // Some Plex playlists write variant/segment paths relative to the universal
      // transcoder root (e.g. "session/<sid>/base/00000.ts") rather than to the
      // playlist URL. Resolve those against the root; everything else per RFC 3986.
      const baseHref = (!isAbs && !isRootRel && uri.startsWith('session/'))
        ? 'http://plex.invalid/video/:/transcode/universal/start.m3u8'
        : 'http://plex.invalid' + currentPlexPath;
      u = new URL(uri, baseHref);
    } catch {
      return uri;
    }
    const p = u.pathname;
    const q = new URLSearchParams(u.search);
    q.delete('X-Plex-Token');
    q.delete('x-plex-token');
    const qs = q.toString();
    if (p.startsWith(prefix)) {
      const rel = p.slice(prefix.length);
      if (!rel || rel.includes('..') || rel.includes('//')) return '';
      return `/api/hls/${sid}/${rel}${qs ? '?' + qs : ''}`;
    }
    // e.g. subtitle side files (/library/streams/...): keep them behind the same session proxy
    if (p.startsWith('/library/') && !p.includes('..')) {
      return `/api/hls/${sid}/abs${p}${qs ? '?' + qs : ''}`;
    }
    return '';
  };
  return text.split(/\r?\n/).map((line) => {
    const t = line.trim();
    if (!t) return line;
    if (t.startsWith('#')) return line.replace(/URI="([^"]*)"/g, (m, u) => `URI="${toProxy(u)}"`);
    return toProxy(t);
  }).join('\n');
}

/* ------------------------------------------------------------------ */
/* API handlers                                                        */
/* ------------------------------------------------------------------ */

async function handleConfig(req, res, url) {
  const demoMode = isDemoRequest(url);
  const conn = connectionInfo();
  const configured = demoMode ? true : !!(conn.token && conn.candidates.length);
  let serverName = demoMode ? demo.SERVER_NAME : null;
  if (!demoMode && configured) serverName = await resolveServerName();
  sendJson(res, 200, {
    ok: true,
    configured,
    demoMode,
    serverName,
    version: APP_VERSION,
    source: conn.fromEnv ? 'env' : (config.token ? 'file' : null),
    demoDefault: DEMO_ENV
  });
}

/* ---- Plex.tv PIN sign-in ---- */

const pins = new Map(); // id -> { code, createdAt }

async function createPin() {
  // No ?strong=true: this returns a 4-character code that can be typed at
  // plex.tv/link (strong pins are long strings meant only for redirect URLs).
  const r = await fetch(`${PLEX_TV}/api/v2/pins`, {
    method: 'POST',
    headers: plexTvHeaders(),
    signal: AbortSignal.timeout(15000)
  });
  if (!r.ok) {
    try { await r.body?.cancel(); } catch {}
    throw new PlexError(502, `plex.tv sign-in service returned HTTP ${r.status}.`);
  }
  const data = await r.json();
  if (!data || !data.id || !data.code) throw new PlexError(502, 'plex.tv returned an unexpected PIN response.');
  const now = Date.now();
  pins.set(String(data.id), { code: data.code, createdAt: now });
  for (const [id, p] of pins) if (now - p.createdAt > 30 * 60 * 1000) pins.delete(id);
  const clientID = config.clientIdentifier;
  const authUrl = 'https://app.plex.tv/auth#?clientID=' + encodeURIComponent(clientID)
    + '&code=' + encodeURIComponent(data.code)
    + '&context%5Bdevice%5D%5Bproduct%5D=' + encodeURIComponent(PRODUCT);
  return {
    ok: true,
    id: data.id,
    code: data.code,
    expiresIn: data.expiresIn || 900,
    linkUrl: 'https://plex.tv/link',
    authUrl
  };
}

async function discoverServer(token) {
  const r = await fetch(`${PLEX_TV}/api/v2/resources?includeHttps=1&includeRelay=1&includeIPv6=0`, {
    headers: plexTvHeaders(token),
    signal: AbortSignal.timeout(15000)
  });
  if (!r.ok) {
    try { await r.body?.cancel(); } catch {}
    return null;
  }
  const list = await r.json();
  const servers = asArray(list).filter((it) => it && typeof it.provides === 'string' && it.provides.split(',').includes('server'));
  if (!servers.length) return null;
  const score = (it) => (String(it.name || '').toLowerCase() === PREFERRED_SERVER_NAME ? 100 : 0) + (it.owned ? 10 : 0);
  servers.sort((a, b) => score(b) - score(a));
  const chosen = servers[0];
  const seen = new Set();
  const conns = [];
  for (const c of asArray(chosen.connections || chosen.connection || chosen.Connection)) {
    if (!c || typeof c.uri !== 'string') continue;
    const addr = String(c.address || '');
    if (addr.includes(':')) continue; // skip IPv6 endpoints
    const uri = normalizeBaseUrl(c.uri);
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    conns.push({ uri, local: !!c.local, relay: !!c.relay, protocol: c.protocol || (uri.startsWith('https') ? 'https' : 'http') });
  }
  const rank = (c) => (c.relay ? 50 : c.local ? (c.protocol === 'https' ? 10 : 20) : (c.protocol === 'https' ? 30 : 40));
  conns.sort((a, b) => rank(a) - rank(b));
  let reachable = false;
  let bestUrl = conns[0] ? conns[0].uri : null;
  for (const c of conns) {
    try {
      const test = await fetch(c.uri + '/', { headers: plexHeaders(token), signal: AbortSignal.timeout(4000) });
      try { await test.body?.cancel(); } catch {}
      if (test.ok) { reachable = true; bestUrl = c.uri; break; }
    } catch {}
  }
  return {
    name: chosen.name || PREFERRED_SERVER_NAME,
    machineIdentifier: chosen.clientIdentifier || null,
    connections: conns,
    bestUrl,
    reachable
  };
}

async function pollPin(id) {
  const key = String(id);
  const stored = pins.get(key);
  if (!stored) throw new PlexError(404, 'This sign-in code has expired. Start again.');
  const r = await fetch(`${PLEX_TV}/api/v2/pins/${encodeURIComponent(key)}?code=${encodeURIComponent(stored.code)}`, {
    headers: plexTvHeaders(),
    signal: AbortSignal.timeout(12000)
  });
  if (!r.ok) {
    try { await r.body?.cancel(); } catch {}
    throw new PlexError(502, `plex.tv returned HTTP ${r.status}.`);
  }
  const data = await r.json();
  if (!data || !data.authToken) {
    const expired = data && data.expiresAt ? new Date(data.expiresAt).getTime() < Date.now() : false;
    return { ok: true, authorized: false, expired };
  }
  pins.delete(key);
  const token = data.authToken;
  const server = await discoverServer(token);
  if (!server) {
    throw new PlexError(502, 'Signed in to Plex, but no Plex Media Server was found on that account.');
  }
  const connections = server.connections.map((c) => ({ uri: c.uri, local: c.local, relay: c.relay, protocol: c.protocol }));
  writeConfig({
    ...config,
    token,
    plexUrl: server.bestUrl,
    connections,
    serverName: server.name,
    machineIdentifier: server.machineIdentifier,
    updatedAt: new Date().toISOString()
  });
  activeBase = server.reachable ? server.bestUrl : null;
  serverNameCache = { name: server.name, at: Date.now() };
  return { ok: true, authorized: true, serverName: server.name, serverReachable: server.reachable };
}

/*
 * Self-heal: if config.json holds a Plex token but no server URLs (e.g. the
 * connection list was saved empty by an older build), ask plex.tv for the
 * server's connections once and persist them. Never logs the token.
 */
let discoveryInFlight = null;
let discoveryLastAttempt = 0;
const DISCOVERY_RETRY_MS = 30000;

function needsConnectionDiscovery() {
  return !!(String(config.token || '').trim()) && connectionInfo().candidates.length === 0;
}

async function ensureDiscovered(force = false) {
  if (!needsConnectionDiscovery()) return false;
  if (discoveryInFlight) return discoveryInFlight;
  if (!force && Date.now() - discoveryLastAttempt < DISCOVERY_RETRY_MS) return false;
  discoveryLastAttempt = Date.now();
  discoveryInFlight = (async () => {
    console.log('[parkarr] Re-discovering Plex connections from saved token...');
    try {
      const server = await discoverServer(String(config.token).trim());
      if (!server || (!server.bestUrl && !server.connections.length)) {
        console.warn('[parkarr] Re-discovery could not find a usable Plex server connection.');
        return false;
      }
      const connections = server.connections.map((c) => ({ uri: c.uri, local: c.local, relay: c.relay, protocol: c.protocol }));
      writeConfig({
        ...config,
        plexUrl: server.bestUrl || config.plexUrl || null,
        connections,
        serverName: server.name || config.serverName || null,
        machineIdentifier: server.machineIdentifier || config.machineIdentifier || null,
        updatedAt: new Date().toISOString()
      });
      activeBase = server.reachable ? server.bestUrl : null;
      serverNameCache = { name: server.name, at: Date.now() };
      invalidateHubsCache();
      console.log(`[parkarr] Re-discovery saved ${connections.length} connection(s) for "${server.name}" (reachable: ${server.reachable}).`);
      return true;
    } catch (err) {
      console.warn('[parkarr] Re-discovery failed:', redact((err && err.message) || String(err)));
      return false;
    } finally {
      discoveryInFlight = null;
    }
  })();
  return discoveryInFlight;
}

async function handleSetup(body) {
  const url = normalizeBaseUrl(body && body.url);
  const token = String((body && body.token) || '').trim();
  if (!url) throw new PlexError(400, 'Enter a valid server URL starting with http:// or https://.');
  if (!token) throw new PlexError(400, 'Enter your Plex token (X-Plex-Token).');
  let test;
  try {
    test = await fetch(url + '/', {
      headers: plexHeaders(token),
      signal: AbortSignal.timeout(8000)
    });
  } catch (err) {
    throw new PlexError(400, `Could not reach ${url}. Check the address and that this server can see it.`);
  }
  if (test.status === 401 || test.status === 403) {
    try { await test.body?.cancel(); } catch {}
    throw new PlexError(400, 'Plex rejected that token. Check the token and try again.');
  }
  if (!test.ok) {
    try { await test.body?.cancel(); } catch {}
    throw new PlexError(400, `That URL answered with HTTP ${test.status}. Check the server URL.`);
  }
  let friendly = null;
  let machineIdentifier = null;
  try {
    const j = await test.json();
    const mc = containerOf(j);
    friendly = mc.friendlyName || null;
    machineIdentifier = mc.machineIdentifier || null;
  } catch {}
  const conns = [{
    uri: url,
    local: isLocalUrl(url),
    relay: false,
    protocol: url.startsWith('https') ? 'https' : 'http'
  }];
  writeConfig({
    ...config,
    token,
    plexUrl: url,
    connections: conns,
    serverName: friendly,
    machineIdentifier: machineIdentifier || config.machineIdentifier || null,
    updatedAt: new Date().toISOString()
  });
  activeBase = url;
  serverNameCache = { name: friendly, at: Date.now() };
  invalidateHubsCache();
  return { ok: true, connected: true, serverName: friendly, url };
}

function handleLogout() {
  const next = { clientIdentifier: config.clientIdentifier };
  writeConfig(next);
  activeBase = null;
  serverNameCache = null;
  invalidateHubsCache();
  stopAllSessions();
  return { ok: true };
}

/* ---- Hubs ---- */

let hubsCache = null; // { at, value }
let cwCache = null;   // { at, items }

function invalidateHubsCache() {
  hubsCache = null;
  cwCache = null;
}

async function getContinueWatching(maxAgeMs = 15000) {
  const now = Date.now();
  if (cwCache && now - cwCache.at < maxAgeMs) return cwCache.items;
  const json = await plexJson('/hubs/continueWatching?count=20&X-Plex-Container-Start=0&X-Plex-Container-Size=20', { timeout: 20000 });
  const items = extractItems(json)
    .filter((m) => m && (m.type === 'episode' || m.type === 'movie'))
    .map(normalizeItem)
    .filter(Boolean);
  cwCache = { at: now, items };
  return items;
}

async function buildHubs() {
  const [cw, recent] = await Promise.allSettled([
    plexJson('/hubs/continueWatching?count=20&X-Plex-Container-Start=0&X-Plex-Container-Size=20', { timeout: 20000 }),
    plexJson('/library/recentlyAdded?X-Plex-Container-Start=0&X-Plex-Container-Size=80', { timeout: 20000 })
  ]);
  if (cw.status === 'rejected' && recent.status === 'rejected') {
    const err = cw.reason;
    throw err instanceof PlexError ? err : new PlexError(502, 'Could not load your Plex library.');
  }
  const warnings = [];
  let continueItems = [];
  if (cw.status === 'fulfilled') {
    continueItems = extractItems(cw.value)
      .filter((m) => m && (m.type === 'episode' || m.type === 'movie'))
      .map(normalizeItem)
      .filter(Boolean);
    cwCache = { at: Date.now(), items: continueItems };
  } else {
    warnings.push('Continue Watching is unavailable right now.');
  }
  let recentItems = [];
  if (recent.status === 'fulfilled') {
    recentItems = extractItems(recent.value).map(normalizeItem).filter(Boolean);
  } else {
    warnings.push('Recently Added is unavailable right now.');
  }
  const dedupe = (arr) => {
    const seen = new Set();
    return arr.filter((it) => { if (seen.has(it.ratingKey)) return false; seen.add(it.ratingKey); return true; });
  };
  const movies = dedupe(recentItems.filter((it) => it.type === 'movie'))
    .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 30).map(listItem);
  let shows = dedupe(recentItems.filter((it) => it.type === 'show'))
    .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 30).map(listItem);

  // Plex's /library/recentlyAdded lists TV items as episodes, so the show
  // filter above is usually empty. Fall back to each TV library section's
  // recentlyAdded and fold episodes/seasons into one card per show.
  if (!shows.length) {
    try {
      const sectionsJson = await plexJson('/library/sections', { timeout: 15000 });
      const tvSections = extractItems(sectionsJson).filter((sec) => sec && sec.type === 'show' && sec.key != null);
      const collected = [];
      for (const sec of tvSections) {
        try {
          const sj = await plexJson(`/library/sections/${encodeURIComponent(String(sec.key))}/recentlyAdded?X-Plex-Container-Start=0&X-Plex-Container-Size=20`, { timeout: 15000 });
          for (const it of extractItems(sj).map(normalizeItem).filter(Boolean)) {
            if (it.type === 'show') {
              collected.push(it);
            } else if ((it.type === 'episode' || it.type === 'season') && it.showRatingKey) {
              collected.push({
                ...it,
                ratingKey: it.showRatingKey,
                key: '/library/metadata/' + it.showRatingKey,
                type: 'show',
                title: it.showTitle || it.title,
                showTitle: null,
                showRatingKey: null,
                seasonRatingKey: null,
                season: null,
                episode: null,
                thumb: it.grandparentThumb || it.parentThumb || it.thumb,
                grandparentThumb: it.grandparentThumb || null,
                summary: ''
              });
            }
          }
        } catch {}
      }
      collected.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
      shows = dedupe(collected).slice(0, 30).map(listItem);
    } catch {}
  }

  return {
    ok: true,
    demo: false,
    serverName: await resolveServerName(),
    hubs: [
      { id: 'continue', title: 'Continue Watching', kind: 'wide', items: dedupe(continueItems).map(listItem) },
      { id: 'movies', title: 'Recently Added Movies', kind: 'poster', items: movies },
      { id: 'shows', title: 'Recently Added Shows', kind: 'poster', items: shows }
    ],
    warnings
  };
}

async function handleHubs(res, url) {
  if (isDemoRequest(url)) return sendJson(res, 200, demo.hubs());
  const conn = connectionInfo();
  if (!conn.token || !conn.candidates.length) {
    return sendJson(res, 428, { ok: false, code: 'not_configured', error: 'Parkarr is not connected to Plex yet. Open Setup.' });
  }
  const now = Date.now();
  if (hubsCache && now - hubsCache.at < 15000) return sendJson(res, 200, hubsCache.value);
  const value = await buildHubs();
  hubsCache = { at: Date.now(), value };
  sendJson(res, 200, value);
}

/* ---- Search ---- */

async function handleSearch(res, url) {
  const q = String(url.searchParams.get('q') || '').trim();
  if (!q) return sendJson(res, 200, { ok: true, query: '', groups: [] });
  if (isDemoRequest(url)) return sendJson(res, 200, demo.search(q));
  const conn = connectionInfo();
  if (!conn.token || !conn.candidates.length) {
    return sendJson(res, 428, { ok: false, code: 'not_configured', error: 'Parkarr is not connected to Plex yet. Open Setup.' });
  }
  const json = await plexJson(`/hubs/search?query=${encodeURIComponent(q)}&limit=30&includeCollections=0&includeExternalMedia=0`, { timeout: 15000 });
  const hubs = asArray(containerOf(json).Hub);
  const groups = [];
  const seen = new Set();
  for (const type of ['movie', 'show', 'episode']) {
    const items = [];
    for (const hub of hubs) {
      if (!hub || hub.type !== type || !Array.isArray(hub.Metadata)) continue;
      for (const m of hub.Metadata) {
        const n = normalizeItem(m);
        if (!n) continue;
        const dk = `${n.type}:${n.ratingKey}`;
        if (seen.has(dk)) continue;
        seen.add(dk);
        items.push(listItem(n));
      }
    }
    if (items.length) {
      groups.push({ type, title: type === 'movie' ? 'Movies' : type === 'show' ? 'Shows' : 'Episodes', items: items.slice(0, 24) });
    }
  }
  sendJson(res, 200, { ok: true, query: q, groups });
}

/* ---- Metadata (details, seasons, episodes) ---- */

async function fetchSeasonEpisodes(seasonKey) {
  const kids = await plexJson(`/library/metadata/${seasonKey}/children?X-Plex-Container-Start=0&X-Plex-Container-Size=100`, { timeout: 15000 });
  return extractItems(kids)
    .filter((e) => e && e.ratingKey != null)
    .map(normalizeItem)
    .filter(Boolean)
    .sort((a, b) => (a.index || 0) - (b.index || 0));
}

async function buildMetadata(key) {
  const json = await plexJson(`/library/metadata/${key}`, { timeout: 15000 });
  const m = extractItems(json)[0] || asArray(containerOf(json).Metadata)[0];
  if (!m) throw new PlexError(404, 'That item was not found in your Plex library.');
  const item = normalizeDetail(m);
  if (!item) throw new PlexError(404, 'That item was not found in your Plex library.');
  const out = { ok: true, item };
  if (item.type === 'show') {
    const kids = await plexJson(`/library/metadata/${key}/children?X-Plex-Container-Start=0&X-Plex-Container-Size=100`, { timeout: 15000 });
    const seasons = extractItems(kids)
      .filter((s) => s && s.type === 'season')
      .map(normalizeSeasonItem)
      .filter((s) => s.ratingKey)
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    out.seasons = seasons;
    let defaultKey = null;
    try {
      const cw = await getContinueWatching(15000);
      const onDeck = cw.find((x) => x.type === 'episode' && x.showRatingKey === String(key) && x.seasonRatingKey);
      if (onDeck && seasons.some((s) => s.ratingKey === onDeck.seasonRatingKey)) defaultKey = onDeck.seasonRatingKey;
    } catch {}
    if (!defaultKey) {
      const regular = seasons.filter((s) => (s.index ?? 0) > 0);
      const pool = regular.length ? regular : seasons;
      const withUnwatched = pool.find((s) => s.episodeCount != null && s.viewedCount != null && s.viewedCount < s.episodeCount);
      defaultKey = (withUnwatched || pool[0] || {}).ratingKey || null;
    }
    out.defaultSeasonKey = defaultKey;
    if (defaultKey) out.episodes = await fetchSeasonEpisodes(defaultKey);
  } else if (item.type === 'season') {
    out.episodes = await fetchSeasonEpisodes(key);
  }
  return out;
}

async function handleMetadataRoute(res, key, url) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(key)) throw new PlexError(400, 'Invalid item key.');
  if (isDemoRequest(url)) {
    const data = demo.metadata(key);
    if (!data) throw new PlexError(404, 'That item was not found in the demo library.');
    return sendJson(res, 200, data);
  }
  const conn = connectionInfo();
  if (!conn.token || !conn.candidates.length) {
    return sendJson(res, 428, { ok: false, code: 'not_configured', error: 'Parkarr is not connected to Plex yet. Open Setup.' });
  }
  sendJson(res, 200, await buildMetadata(key));
}

/* ---- Artwork proxy ---- */

async function handleThumb(req, res, url) {
  const pathParam = url.searchParams.get('path') || '';
  const w = clampInt(url.searchParams.get('w'), 0, 1200);
  const h = clampInt(url.searchParams.get('h'), 0, 1800);
  const clean = cleanArtPath(pathParam);
  if (!clean) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad image path');
    return;
  }
  if (isDemoRequest(url)) {
    const svg = demo.artForPath(clean);
    if (!svg) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    });
    res.end(svg);
    return;
  }
  const conn = connectionInfo();
  if (!conn.token) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Plex is not connected');
    return;
  }
  const attempts = [];
  if (w || h) {
    const q = new URLSearchParams();
    if (w) q.set('width', String(w));
    if (h) q.set('height', String(h));
    q.set('minSize', '1');
    q.set('upscale', '1');
    q.set('url', clean);
    attempts.push('/photo/:/transcode?' + q.toString());
  }
  attempts.push(clean);

  let upstream = null;
  for (const p of attempts) {
    try {
      const r = await plexFetch(p, { headers: { Accept: 'image/*,*/*' }, timeout: 15000 });
      if (r.ok && r.body) { upstream = r; break; }
      try { await r.body?.cancel(); } catch {}
    } catch {}
  }
  if (!upstream) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('Image not available');
    return;
  }
  const headers = {
    'Content-Type': upstream.headers.get('content-type') || 'image/jpeg',
    'Cache-Control': 'public, max-age=604800, immutable'
  };
  const len = upstream.headers.get('content-length');
  if (len) headers['Content-Length'] = len;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    try { await upstream.body?.cancel(); } catch {}
    return;
  }
  await streamToResponse(upstream, res);
}

/* ---- Playback ---- */

async function findNextEpisode(item) {
  if (!item.showRatingKey) return null;
  let episodes = [];
  try {
    const j = await plexJson(`/library/metadata/${item.showRatingKey}/allLeaves`, { timeout: 12000 });
    episodes = extractItems(j).map(normalizeItem).filter((e) => e && e.type === 'episode');
  } catch {
    // fall back to the current season's children
    if (!item.seasonRatingKey) return null;
    try {
      const j = await plexJson(`/library/metadata/${item.seasonRatingKey}/children?X-Plex-Container-Start=0&X-Plex-Container-Size=100`, { timeout: 12000 });
      episodes = extractItems(j).map(normalizeItem).filter((e) => e && e.type === 'episode');
    } catch {
      return null;
    }
  }
  episodes.sort((a, b) => ((a.season ?? 0) - (b.season ?? 0)) || ((a.episode ?? 0) - (b.episode ?? 0)));
  const idx = episodes.findIndex((e) => e.ratingKey === item.ratingKey);
  if (idx === -1) return null;
  for (let i = idx + 1; i < episodes.length; i++) {
    const n = episodes[i];
    if ((n.season ?? 0) === 0) continue; // skip specials
    return {
      ratingKey: n.ratingKey, type: 'episode', title: n.title, showTitle: n.showTitle,
      season: n.season, episode: n.episode, duration: n.duration, thumb: n.thumb
    };
  }
  return null;
}

async function handlePlay(ratingKey, url) {
  const modeParam = String(url.searchParams.get('mode') || '').toLowerCase();
  const offsetParam = url.searchParams.get('offset');
  const quality = url.searchParams.get('quality') === '1080' ? '1080' : DEFAULT_QUALITY;

  if (isDemoRequest(url)) {
    const info = demo.playInfo(ratingKey, offsetParam);
    if (!info) throw new PlexError(404, 'That item was not found in the demo library.');
    return info;
  }
  if (!/^\d+$/.test(ratingKey)) throw new PlexError(400, 'Invalid media key.');
  const json = await plexJson(`/library/metadata/${ratingKey}`, { timeout: 15000 });
  const m = extractItems(json)[0] || asArray(containerOf(json).Metadata)[0];
  if (!m) throw new PlexError(404, 'That item was not found in your Plex library.');
  const item = normalizeDetail(m);
  if (!item) throw new PlexError(404, 'That item was not found in your Plex library.');
  if (item.type !== 'movie' && item.type !== 'episode') {
    throw new PlexError(400, 'Only movies and episodes can be played here.');
  }
  const media = asArray(m.Media)[0];
  const part = asArray(media && media.Part)[0];
  if (!media || !part || !part.key) throw new PlexError(422, 'Plex has no playable media for this item.');
  const duration = item.duration || part.duration || 0;
  let offset = item.viewOffset || 0;
  if (offsetParam != null && offsetParam !== '') {
    const n = parseInt(offsetParam, 10);
    if (Number.isFinite(n)) offset = Math.max(0, n);
  }
  if (duration > 0) offset = Math.min(offset, Math.max(0, duration - 2000));
  if (duration > 0 && offset > duration - 15000) offset = 0; // finished → start over

  const directOk = isDirectPlayable(media, part);
  let mode = 'hls';
  if (directOk && modeParam !== 'hls') mode = 'direct';
  if (modeParam === 'direct' && !directOk) mode = 'hls';

  const sid = crypto.randomUUID();
  const next = item.type === 'episode' ? await findNextEpisode(item).catch(() => null) : null;
  const base = {
    ok: true, ratingKey, type: item.type, title: item.title, showTitle: item.showTitle,
    season: item.season, episode: item.episode, year: item.year, duration, offset,
    directAvailable: directOk, next, sessionId: sid, quality
  };

  if (mode === 'direct') {
    const session = { id: sid, mode: 'direct', ratingKey, partKey: part.key, createdAt: Date.now(), lastSeen: Date.now(), duration };
    rememberSession(session);
    return { ...base, mode: 'direct', playUrl: `/api/direct/${sid}` };
  }

  // A Plex universal transcoder refuses a new start (HTTP 400) while a prior
  // transcode session is still alive. Release any active Parkarr HLS session
  // (Jp is the only viewer) and wait for in-flight stops first.
  await stopAllTranscodes();

  const started = await startTranscode(sid, ratingKey, offset, quality);
  const session = { id: sid, mode: 'hls', ratingKey, base: started.base, master: started.master, startQuery: started.startQuery, createdAt: Date.now(), lastSeen: Date.now(), duration };
  rememberSession(session);
  return { ...base, mode: 'hls', playUrl: `/api/hls/${sid}/start.m3u8` };
}

/* ---- HLS proxy ---- */

async function handleHls(req, res, url, sid, rest) {
  const session = sessions.get(sid);
  if (!session || session.mode !== 'hls') {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('Playback session expired');
    return;
  }
  session.lastSeen = Date.now();
  if (!/^[A-Za-z0-9_.\-/]{1,300}$/.test(rest) || rest.includes('..') || rest.includes('//')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad stream path');
    return;
  }
  const params = new URLSearchParams(url.search);
  params.delete('X-Plex-Token');
  params.delete('x-plex-token');
  const qs = params.toString();

  let plexPath;
  if (rest === 'start.m3u8' && session.master) {
    // Serve the master playlist that startTranscode already fetched — do NOT
    // call Plex start.m3u8 a second time for the same session.
    const rewrittenMaster = rewritePlaylist(session.master, sid, '/video/:/transcode/universal/start.m3u8');
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : rewrittenMaster);
    return;
  }
  if (rest === 'start.m3u8') {
    // Fallback for sessions created without a cached master.
    plexPath = `/video/:/transcode/universal/start.m3u8?${session.startQuery || ''}`;
  } else if (rest.startsWith('abs/')) {
    const abs = '/' + rest.slice(4);
    if (!/^\/library\/[A-Za-z0-9_\-/.:]+$/.test(abs)) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad stream path');
      return;
    }
    plexPath = abs + (qs ? '?' + qs : '');
  } else {
    plexPath = `/video/:/transcode/universal/${rest}${qs ? '?' + qs : ''}`;
  }

  const controller = new AbortController();
  req.on('close', () => { try { controller.abort(); } catch {} });
  const headers = { Accept: '*/*', 'X-Plex-Session-Identifier': sid };
  if (req.headers.range) headers.Range = req.headers.range;

  let upstream;
  try {
    upstream = await plexFetch(plexPath, { headers, timeout: 30000, tokenQuery: true, signal: controller.signal, preferBase: session.base });
  } catch {
    if (!res.headersSent) { res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Plex transcode stream error'); }
    else res.destroy();
    return;
  }
  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch {}
    res.writeHead(upstream.status === 404 ? 404 : 502, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`Plex returned ${upstream.status}`);
    return;
  }
  const ct = String(upstream.headers.get('content-type') || '').toLowerCase();
  const isPlaylist = rest.endsWith('.m3u8') || ct.includes('mpegurl');
  if (isPlaylist) {
    const text = await upstream.text();
    const rewritten = rewritePlaylist(text, sid, '/video/:/transcode/universal/' + rest);
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(rewritten);
    return;
  }
  const out = { 'Content-Type': upstream.headers.get('content-type') || 'video/mp2t', 'Cache-Control': 'no-store' };
  for (const h of ['content-length', 'content-range', 'accept-ranges']) {
    const v = upstream.headers.get(h);
    if (v) out[h] = v;
  }
  res.writeHead(upstream.status, out);
  if (req.method === 'HEAD') {
    res.end();
    try { await upstream.body?.cancel(); } catch {}
    return;
  }
  await streamToResponse(upstream, res);
}

/* ---- Direct (progressive MP4) proxy ---- */

async function handleDirect(req, res, url, sid) {
  const session = sessions.get(sid);
  if (!session || session.mode !== 'direct') {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('Playback session expired');
    return;
  }
  session.lastSeen = Date.now();
  const partKey = session.partKey;
  if (typeof partKey !== 'string' || !/^\/library\/parts\/[A-Za-z0-9_\-/.]+$/.test(partKey) || partKey.includes('..')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad media path');
    return;
  }
  const controller = new AbortController();
  req.on('close', () => { try { controller.abort(); } catch {} });
  const headers = { Accept: '*/*', 'X-Plex-Session-Identifier': sid };
  if (req.headers.range) headers.Range = req.headers.range;

  let upstream;
  try {
    upstream = await plexFetch(partKey, { headers, timeout: 25000, tokenQuery: true, signal: controller.signal });
  } catch {
    if (!res.headersSent) { res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Plex stream error'); }
    else res.destroy();
    return;
  }
  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch {}
    res.writeHead(upstream.status === 404 ? 404 : 502, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`Plex returned ${upstream.status}`);
    return;
  }
  const out = { 'Content-Type': upstream.headers.get('content-type') || 'video/mp4', 'Cache-Control': 'no-store' };
  for (const h of ['content-length', 'content-range', 'accept-ranges']) {
    const v = upstream.headers.get(h);
    if (v) out[h] = v;
  }
  res.writeHead(upstream.status, out);
  if (req.method === 'HEAD') {
    res.end();
    try { await upstream.body?.cancel(); } catch {}
    return;
  }
  await streamToResponse(upstream, res);
}

/* ---- Timeline reporting (keeps Plex Continue Watching in sync) ---- */

async function handleTimeline(body, url) {
  const ratingKey = String((body && body.ratingKey) || '');
  const state = ['playing', 'paused', 'stopped', 'buffering'].includes(body && body.state) ? body.state : 'playing';
  const durSec = Math.max(0, Number(body && body.duration) || 0);
  let timeSec = Math.max(0, Number(body && body.time) || 0);
  if (durSec > 0) timeSec = Math.min(timeSec, durSec);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(ratingKey)) throw new PlexError(400, 'Bad ratingKey.');
  if (isDemoRequest(url)) return { ok: true, demo: true };
  const conn = connectionInfo();
  if (!conn.token || !conn.candidates.length) return { ok: false, code: 'not_configured' };
  const params = new URLSearchParams({
    ratingKey,
    key: `/library/metadata/${ratingKey}`,
    state,
    time: String(Math.round(timeSec * 1000)),
    duration: String(Math.round(durSec * 1000)),
    identifier: 'com.plexapp.plugins.library',
    hasMDE: '1'
  });
  const headers = { Accept: 'application/json' };
  if (body && body.sessionId) headers['X-Plex-Session-Identifier'] = String(body.sessionId).slice(0, 64);
  const r = await plexFetch(`/:/timeline?${params.toString()}`, { headers, timeout: 8000, tokenQuery: true });
  try { await r.body?.cancel(); } catch {}
  if (!r.ok) throw new PlexError(502, `Plex timeline returned HTTP ${r.status}.`);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Static assets & demo clip                                           */
/* ------------------------------------------------------------------ */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8'
};

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }
  if (rel.includes('\0') || rel.includes('..') || rel.includes('\\')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }
  const filePath = path.join(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'no-cache'
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => { try { res.destroy(); } catch {} });
    res.on('close', () => { try { stream.destroy(); } catch {} });
    stream.pipe(res);
  });
}

function serveFileWithRange(req, res, filePath, contentType) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const size = st.size;
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        let start = m[1] === '' ? null : parseInt(m[1], 10);
        let end = m[2] === '' ? null : parseInt(m[2], 10);
        if (start === null && end !== null) { start = Math.max(0, size - end); end = size - 1; }
        if (start === null) start = 0;
        if (end === null || end >= size) end = size - 1;
        if (start > end || start >= size) {
          res.writeHead(416, { 'Content-Range': `bytes */${size}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          'Content-Type': contentType,
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Cache-Control': 'public, max-age=3600'
        });
        if (req.method === 'HEAD') { res.end(); return; }
        const stream = fs.createReadStream(filePath, { start, end });
        stream.on('error', () => { try { res.destroy(); } catch {} });
        res.on('close', () => { try { stream.destroy(); } catch {} });
        stream.pipe(res);
        return;
      }
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Length': size,
      'Cache-Control': 'public, max-age=3600'
    });
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => { try { res.destroy(); } catch {} });
    res.on('close', () => { try { stream.destroy(); } catch {} });
    stream.pipe(res);
  });
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  const p = url.pathname;
  try {
    // Self-heal a saved config.json that has a Plex token but no server URLs yet.
    if (p.startsWith('/api/') && p !== '/api/health' && p !== '/api/setup' && p !== '/api/logout' && p !== '/api/qr/link.svg' && !isDemoRequest(url)) {
      if (needsConnectionDiscovery()) await ensureDiscovered();
    }
    if (p === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, name: APP_NAME, version: APP_VERSION });
    }
    if (p === '/api/config' && req.method === 'GET') {
      return await handleConfig(req, res, url);
    }
    if (p === '/api/pin' && req.method === 'POST') {
      return sendJson(res, 200, await createPin());
    }
    let m;
    if ((m = /^\/api\/pin\/([0-9]+)$/.exec(p)) && req.method === 'GET') {
      return sendJson(res, 200, await pollPin(m[1]));
    }
    if (p === '/api/qr/link.svg' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
        'Content-Length': Buffer.byteLength(LINK_QR_SVG)
      });
      res.end(LINK_QR_SVG);
      return;
    }
    if (p === '/api/setup' && req.method === 'POST') {
      return sendJson(res, 200, await handleSetup(await readBody(req)));
    }
    if (p === '/api/logout' && req.method === 'POST') {
      return sendJson(res, 200, handleLogout());
    }
    if (p === '/api/hubs' && req.method === 'GET') {
      return await handleHubs(res, url);
    }
    if (p === '/api/search' && req.method === 'GET') {
      return await handleSearch(res, url);
    }
    if ((m = /^\/api\/metadata\/([A-Za-z0-9_-]{1,64})$/.exec(p)) && req.method === 'GET') {
      return await handleMetadataRoute(res, m[1], url);
    }
    if (p === '/api/thumb' && (req.method === 'GET' || req.method === 'HEAD')) {
      return await handleThumb(req, res, url);
    }
    if ((m = /^\/api\/play\/([A-Za-z0-9_-]{1,64})$/.exec(p)) && req.method === 'GET') {
      return sendJson(res, 200, await handlePlay(m[1], url));
    }
    if ((m = /^\/api\/hls\/([A-Za-z0-9-]+)\/(.+)$/.exec(p)) && (req.method === 'GET' || req.method === 'HEAD')) {
      return await handleHls(req, res, url, m[1], m[2]);
    }
    if ((m = /^\/api\/direct\/([A-Za-z0-9-]+)$/.exec(p)) && (req.method === 'GET' || req.method === 'HEAD')) {
      return await handleDirect(req, res, url, m[1]);
    }
    if (p === '/api/timeline' && req.method === 'POST') {
      return sendJson(res, 200, await handleTimeline(await readBody(req), url));
    }
    if (p === '/api/stop' && req.method === 'POST') {
      const body = await readBody(req);
      return sendJson(res, 200, await stopSession(body && body.sessionId));
    }
    if (p === '/api/demo/video.mp4' && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!isDemoRequest(url)) return sendJson(res, 404, { ok: false, error: 'Not found' });
      return serveFileWithRange(req, res, SAMPLE_VIDEO, 'video/mp4');
    }
    if (p.startsWith('/api/')) {
      return sendJson(res, 404, { ok: false, error: 'Not found' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }
    return serveStatic(req, res, p);
  } catch (err) {
    const status = err instanceof PlexError ? err.status : 500;
    const message = err instanceof PlexError ? err.message : 'Internal server error';
    if (!res.headersSent) sendJson(res, status, { ok: false, error: message });
    else { try { res.destroy(); } catch {} }
    if (!(err instanceof PlexError) || status >= 500) {
      console.error('[parkarr] error:', redact((err && err.stack) || String(err)));
    }
  }
});

/* Periodic cleanup of stale playback sessions.
 * 2-minute idle timeout, checked every 30 s: an abandoned Plex transcode
 * blocks new transcode starts (HTTP 400) until it is released. */
setInterval(() => {
  const now = Date.now();
  for (const s of [...sessions.values()]) {
    if (now - s.lastSeen > 120 * 1000) stopSession(s.id).catch(() => {});
  }
}, 30 * 1000).unref();

server.listen(PORT, HOST, () => {
  console.log(`[parkarr] ${APP_NAME} v${APP_VERSION} listening on http://${HOST}:${PORT}${DEMO_ENV ? ' (DEMO_MODE)' : ''} — data dir: ${DATA_DIR}`);
  if (needsConnectionDiscovery()) ensureDiscovered(true).catch(() => {});
});

function shutdown() {
  try { server.close(); } catch {}
  stopAllSessions();
  setTimeout(() => process.exit(0), 300).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
