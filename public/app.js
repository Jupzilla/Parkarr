/* Parkarr front-end — vanilla JS, no build step. */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const viewEl = $('#view');
  const sheetEl = $('#sheet');
  const playerEl = $('#player');
  const videoEl = $('#video');
  const toastEl = $('#toast');

  const APP_VERSION_FALLBACK = '1.0.0';

  const ICON = {
    play: '<svg class="ic-fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.4v13.2L19.2 12z" fill="currentColor" stroke="none"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5"/><path d="m11 6-6 6 6 6"/></svg>',
    chevL: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg>',
    chevR: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20.2 20.2-3.7-3.7"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6 2.6 20.2h18.8z"/><path d="M12 9.6v4.8"/><circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/></svg>',
    external: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 10.5 13.5"/><path d="M18 14v5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 19V9a1.5 1.5 0 0 1 1.5-1.5H11"/></svg>',
    key: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="m11 12 8-8"/><path d="m16 7 2.5 2.5"/><path d="m13.5 9.5 2 2"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>'
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtRuntime(ms) {
    if (!ms || ms <= 0) return '';
    const totalMin = Math.round(ms / 60000);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h > 0) return m ? h + 'h ' + m + 'm' : h + 'h';
    return m + 'm';
  }

  function fmtClock(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    return m + ':' + String(s).padStart(2, '0');
  }

  function fmtTimeLeft(ms) {
    if (!ms || ms <= 0) return '';
    const mins = Math.max(1, Math.round(ms / 60000));
    if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return m ? h + 'h ' + m + 'm left' : h + 'h left';
    }
    return mins + ' min left';
  }

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */

  const state = {
    config: null,
    demoPreview: false, // ?demo=1 in the page URL
    demoMode: false,    // config.demoMode (server env or ?demo=1)
    view: 'home',
    baseView: null,     // view shown underneath an open sheet/player
    hubs: null,
    hubsLoading: false,
    hubsError: null,
    hubsSeq: 0,
    searchQuery: '',
    searchGroups: null,
    searchLoading: false,
    searchError: null,
    searchSeq: 0,
    searchDebounce: null,
    focusSearch: false,
    sheet: null,
    setup: null,
    player: null,
    returnHash: null,
    itemReturnHash: null
  };

  let lastRoute = { name: 'boot', hash: '' };

  /* ------------------------------------------------------------------ */
  /* API                                                                 */
  /* ------------------------------------------------------------------ */

  function apiUrl(path) {
    if (!state.demoPreview) return path;
    return path + (path.indexOf('?') === -1 ? '?' : '&') + 'demo=1';
  }

  async function apiGet(path) {
    let res;
    try {
      res = await fetch(apiUrl(path), { headers: { Accept: 'application/json' }, cache: 'no-store' });
    } catch (err) {
      const e = new Error('Cannot reach the Parkarr server.');
      e.status = 0;
      throw e;
    }
    let data = null;
    try { data = await res.json(); } catch (err) { data = null; }
    if (!res.ok || (data && data.ok === false)) {
      const e = new Error((data && data.error) || ('Request failed (' + res.status + ')'));
      e.status = res.status;
      e.code = data && data.code;
      throw e;
    }
    return data;
  }

  async function apiPost(path, body) {
    let res;
    try {
      res = await fetch(apiUrl(path), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body || {})
      });
    } catch (err) {
      const e = new Error('Cannot reach the Parkarr server.');
      e.status = 0;
      throw e;
    }
    let data = null;
    try { data = await res.json(); } catch (err) { data = null; }
    if (!res.ok || (data && data.ok === false)) {
      const e = new Error((data && data.error) || ('Request failed (' + res.status + ')'));
      e.status = res.status;
      e.code = data && data.code;
      throw e;
    }
    return data;
  }

  /* ------------------------------------------------------------------ */
  /* Config & boot                                                       */
  /* ------------------------------------------------------------------ */

  async function refreshConfig() {
    try {
      state.config = await apiGet('/api/config');
    } catch (err) {
      state.config = { configured: false, demoMode: false, serverName: null, version: APP_VERSION_FALLBACK, error: err.message };
    }
    state.demoMode = !!(state.config && state.config.demoMode);
    renderTopbarChrome();
  }

  function setDemoPreview(on) {
    state.demoPreview = !!on;
    const u = new URL(location.href);
    if (state.demoPreview) u.searchParams.set('demo', '1');
    else u.searchParams.delete('demo');
    history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
  }

  function renderTopbarChrome() {
    const cfg = state.config || {};
    const serverChip = $('#server-chip');
    const demoChip = $('#demo-chip');
    if (serverChip) {
      if (cfg.configured || state.demoMode) {
        $('#server-chip-name').textContent = cfg.serverName || 'Plex';
        serverChip.hidden = false;
      } else {
        serverChip.hidden = true;
      }
    }
    if (demoChip) demoChip.hidden = !state.demoMode;
    syncTabs();
  }

  function syncTabs() {
    const view = state.baseView || state.view;
    $$('.tab').forEach((t) => {
      const active = t.dataset.view === view;
      t.classList.toggle('active', active);
      if (active) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
  }

  /* ------------------------------------------------------------------ */
  /* Routing                                                             */
  /* ------------------------------------------------------------------ */

  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const clean = raw.split('?')[0];
    const segs = clean.split('/').filter(Boolean);
    if (!segs.length) return { name: 'default' };
    if (segs[0] === 'home' || segs[0] === 'search' || segs[0] === 'setup') return { name: segs[0] };
    if (segs[0] === 'item' && segs[1]) {
      let key = segs[1];
      try { key = decodeURIComponent(key); } catch (err) {}
      return { name: 'item', key };
    }
    if (segs[0] === 'play' && segs[1]) {
      let key = segs[1];
      try { key = decodeURIComponent(key); } catch (err) {}
      return { name: 'play', key };
    }
    return { name: 'default' };
  }

  function go(hash) {
    if (location.hash === hash) { applyRoute(); return; }
    location.hash = hash;
  }

  function applyRoute() {
    const cfg = state.config || {};
    const route = parseHash();
    let resolvedName = route.name === 'default' ? (cfg.configured ? 'home' : 'setup') : route.name;
    if (resolvedName === 'home' && !cfg.configured) resolvedName = 'setup';
    const prev = lastRoute;
    const here = location.hash;

    if (resolvedName === 'play') {
      if (prev.name !== 'play') {
        const prevHash = prev.hash && prev.name !== 'boot' && prev.name !== 'default' ? prev.hash : null;
        state.returnHash = prevHash || (cfg.configured ? '#home' : '#setup');
      }
      if (state.sheet) { state.sheet = null; renderSheet(); }
      if (!state.baseView) { state.baseView = cfg.configured ? 'home' : 'setup'; setView(state.baseView, { resetScroll: false }); }
      if (!state.player || state.player.ratingKey !== route.key || state.player.closed) openPlayer(route.key);
    } else {
      if (state.player) closePlayer();
      if (resolvedName === 'item') {
        if (prev.name !== 'item' && prev.name !== 'play') {
          state.itemReturnHash = prev.hash && prev.name !== 'boot' && prev.name !== 'default'
            ? prev.hash
            : (cfg.configured ? '#home' : '#setup');
        } else if (!state.itemReturnHash) {
          state.itemReturnHash = cfg.configured ? '#home' : '#setup';
        }
        if (!state.baseView) { state.baseView = cfg.configured ? 'home' : 'setup'; setView(state.baseView, { resetScroll: false }); }
        openSheet(route.key);
      } else {
        if (state.sheet) { state.sheet = null; renderSheet(); }
        setView(resolvedName);
      }
    }
    lastRoute = { name: resolvedName, hash: here || ('#' + resolvedName) };
    syncTabs();
  }

  function setView(name, opts) {
    opts = opts || {};
    const changed = state.view !== name || state.baseView !== name;
    if (name !== 'setup') stopPinPolling(true);
    state.view = name;
    state.baseView = name;
    renderView();
    if (opts.resetScroll !== false && changed) viewEl.scrollTop = 0;
  }

  function renderView() {
    syncTabs();
    if (state.view === 'home') return renderHome();
    if (state.view === 'search') return renderSearch();
    if (state.view === 'setup') return renderSetup();
  }

  /* ------------------------------------------------------------------ */
  /* Artwork helpers                                                     */
  /* ------------------------------------------------------------------ */

  function artPath(item, variant) {
    if (!item) return null;
    if (variant === 'wide') {
      if (item.type === 'episode') return item.thumb || item.parentThumb || item.grandparentThumb || item.art;
      return item.art || item.thumb || null;
    }
    if (item.type === 'episode') return item.grandparentThumb || item.parentThumb || item.thumb;
    return item.thumb || item.parentThumb || item.grandparentThumb || item.art;
  }

  function thumbUrl(item, variant, w, h) {
    const p = artPath(item, variant);
    if (!p) return '';
    return apiUrl('/api/thumb?path=' + encodeURIComponent(p) + '&w=' + w + '&h=' + h);
  }

  function progressPct(item) {
    if (!item || !item.duration || !item.viewOffset) return 0;
    return Math.max(0, Math.min(100, (item.viewOffset / item.duration) * 100));
  }

  function isInProgress(item) {
    return !!(item && item.duration && item.viewOffset && item.viewOffset > 0 && item.viewOffset < item.duration - 5000);
  }

  /* ------------------------------------------------------------------ */
  /* Home view                                                           */
  /* ------------------------------------------------------------------ */

  function buildPosterCard(item) {
    const initial = (item.title || '?').trim().charAt(0).toUpperCase();
    const sub = [item.year, item.contentRating].filter(Boolean).join(' · ') || (item.type === 'show' ? 'TV Series' : 'Movie');
    return '<button class="card poster" type="button" data-focusable data-action="open" data-key="' + esc(item.ratingKey) + '" aria-label="' + esc(item.title + (item.year ? ', ' + item.year : '')) + '">' +
      '<span class="poster-wrap">' +
        '<span class="poster-fallback" aria-hidden="true">' + esc(initial) + '</span>' +
        '<img src="' + thumbUrl(item, 'poster', 360, 540) + '" alt="" loading="lazy" decoding="async" draggable="false">' +
      '</span>' +
      '<span class="card-title">' + esc(item.title) + '</span>' +
      '<span class="card-sub">' + esc(sub) + '</span>' +
    '</button>';
  }

  function buildWideCard(item, action) {
    action = action || 'play';
    const pct = progressPct(item);
    const initial = (item.title || '?').trim().charAt(0).toUpperCase();
    let title;
    let sub;
    if (item.type === 'episode') {
      title = item.showTitle || item.title;
      const code = [item.season != null ? 'S' + item.season : null, item.episode != null ? 'E' + item.episode : null].filter(Boolean).join(' ');
      sub = [code, item.title].filter(Boolean).join(' · ');
    } else {
      title = item.title;
      sub = [item.year, fmtRuntime(item.duration)].filter(Boolean).join(' · ');
    }
    const leftMs = item.duration && item.viewOffset ? item.duration - item.viewOffset : 0;
    const timeLeft = leftMs > 0 ? '<span class="time-left">' + esc(fmtTimeLeft(leftMs)) + '</span>' : '';
    const label = action === 'play' ? 'Resume ' + title : (title + (sub ? ', ' + sub : ''));
    return '<button class="card wide" type="button" data-focusable data-action="' + action + '" data-key="' + esc(item.ratingKey) + '" aria-label="' + esc(label) + '">' +
      '<span class="wide-wrap">' +
        '<span class="poster-fallback" aria-hidden="true">' + esc(initial) + '</span>' +
        '<img src="' + thumbUrl(item, 'wide', 640, 360) + '" alt="" loading="lazy" decoding="async" draggable="false">' +
        timeLeft +
        (pct > 0 ? '<span class="progress"><span style="width:' + pct.toFixed(1) + '%"></span></span>' : '') +
      '</span>' +
      '<span class="card-title">' + esc(title) + '</span>' +
      '<span class="card-sub">' + esc(sub) + '</span>' +
    '</button>';
  }

  function renderRow(hub) {
    const items = hub.items || [];
    let body;
    if (!items.length) {
      if (hub.id !== 'continue') return '';
      body = '<div class="empty-hint">Nothing in progress right now — start something from Recently Added and it will show up here.</div>';
    } else {
      const wide = hub.kind === 'wide';
      const action = hub.action || 'play';
      body = '<div class="row-scroller" data-hub="' + esc(hub.id) + '">' +
        items.map((it) => wide ? buildWideCard(it, action) : buildPosterCard(it)).join('') +
        '</div>';
    }
    const title = esc(hub.title);
    const arrows = items.length > 2
      ? '<div class="row-arrows">' +
          '<button class="arrow-btn" type="button" data-focusable data-action="scroll-row" data-dir="-1" aria-label="Scroll ' + title + ' left">' + ICON.chevL + '</button>' +
          '<button class="arrow-btn" type="button" data-focusable data-action="scroll-row" data-dir="1" aria-label="Scroll ' + title + ' right">' + ICON.chevR + '</button>' +
        '</div>'
      : '';
    return '<section class="row-section" data-hub="' + esc(hub.id) + '" aria-label="' + title + '">' +
      '<div class="row-head">' +
        '<h2 class="row-title">' + title + '</h2>' +
        (items.length ? '<span class="row-count">' + items.length + '</span>' : '') +
        arrows +
      '</div>' +
      body +
    '</section>';
  }

  function renderSkeleton() {
    const skWide = Array.from({ length: 5 }).map(() => '<div class="skel-card wide"><div class="skel skel-img"></div><div class="skel skel-line"></div><div class="skel skel-line short"></div></div>').join('');
    const skPoster = Array.from({ length: 7 }).map(() => '<div class="skel-card poster"><div class="skel skel-img"></div><div class="skel skel-line"></div><div class="skel skel-line short"></div></div>').join('');
    return '<section class="row-section"><div class="row-head"><div class="skel" style="width:230px;height:26px"></div></div><div class="row-scroller">' + skWide + '</div></section>' +
      '<section class="row-section"><div class="row-head"><div class="skel" style="width:310px;height:26px"></div></div><div class="row-scroller">' + skPoster + '</div></section>';
  }

  function renderHome() {
    if (!state.hubs && !state.hubsLoading && !state.hubsError) {
      loadHubs();
      return;
    }
    let html = '';
    if (state.hubsError) {
      html = '<div class="state-card">' +
        '<div class="state-icon">' + ICON.alert + '</div>' +
        '<h2>Couldn\u2019t load your Plex library</h2>' +
        '<p>' + esc(state.hubsError) + '</p>' +
        '<div class="state-actions">' +
          '<button class="btn primary lg" type="button" data-focusable data-action="retry-hubs">' + ICON.refresh + '<span>Try again</span></button>' +
          '<button class="btn lg" type="button" data-focusable data-action="goto-setup">Open Setup</button>' +
        '</div>' +
      '</div>';
    } else if (state.hubsLoading && !state.hubs) {
      html = renderSkeleton();
    } else if (state.hubs) {
      const hubs = state.hubs.hubs || [];
      const warnings = state.hubs.warnings || [];
      const rows = hubs.map(renderRow).join('');
      if (warnings.length) {
        html += '<div class="warn-strip">' + ICON.alert + '<span>' + esc(warnings.join(' ')) + '</span></div>';
      }
      html += rows;
      if (!html.trim()) {
        html = '<div class="state-card"><div class="state-icon">' + ICON.search + '</div><h2>Your library looks empty</h2><p>Plex didn\u2019t return anything for Continue Watching or Recently Added yet.</p><div class="state-actions"><button class="btn primary lg" type="button" data-focusable data-action="retry-hubs">' + ICON.refresh + '<span>Refresh</span></button></div></div>';
      }
    }
    viewEl.innerHTML = html;
  }

  async function loadHubs(force) {
    if (state.hubsLoading) return;
    state.hubsLoading = true;
    state.hubsError = null;
    if (force) state.hubs = null;
    if (state.view === 'home') renderHome();
    const seq = ++state.hubsSeq;
    try {
      const data = await apiGet('/api/hubs');
      if (seq !== state.hubsSeq) return;
      state.hubs = data;
      state.hubsLoading = false;
      state.hubsError = null;
      if (data && data.serverName && state.config && !state.config.serverName) {
        state.config.serverName = data.serverName;
        renderTopbarChrome();
      }
    } catch (err) {
      if (seq !== state.hubsSeq) return;
      state.hubsLoading = false;
      state.hubsError = err.status === 428 ? 'Parkarr is not connected to Plex yet. Open Setup to sign in.' : (err.message || 'Request failed');
    }
    if (state.view === 'home') renderHome();
  }

  /* ------------------------------------------------------------------ */
  /* Search view                                                         */
  /* ------------------------------------------------------------------ */

  function renderSearch() {
    viewEl.innerHTML = '<div class="search-view">' +
      '<form class="search-box" id="search-form" role="search" autocomplete="off">' +
        '<div class="search-field">' + ICON.search +
          '<input class="search-input" id="search-input" type="search" name="q" placeholder="Search movies, shows &amp; episodes" value="' + esc(state.searchQuery || '') + '" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search your Plex library">' +
        '</div>' +
        '<button class="btn primary search-submit" type="submit" data-focusable>Search</button>' +
      '</form>' +
      '<div id="search-results"></div>' +
    '</div>';
    renderSearchResults();
    if (state.focusSearch) {
      state.focusSearch = false;
      const inp = $('#search-input');
      if (inp) { try { inp.focus({ preventScroll: true }); } catch (err) {} }
    }
  }

  function renderSearchResults() {
    const el = $('#search-results');
    if (!el) return;
    const q = (state.searchQuery || '').trim();
    const serverName = (state.config && state.config.serverName) || 'your Plex server';
    if (q.length < 2) {
      el.innerHTML = '<div class="search-hint">Type at least 2 characters to search ' + esc(serverName) + ' — movies, shows and episodes.</div>';
      return;
    }
    if (state.searchLoading && !state.searchGroups) {
      el.innerHTML = renderSkeleton();
      return;
    }
    if (state.searchError) {
      el.innerHTML = '<div class="state-card"><div class="state-icon">' + ICON.alert + '</div><h2>Search failed</h2><p>' + esc(state.searchError) + '</p></div>';
      return;
    }
    const groups = state.searchGroups || [];
    if (state.searchLoading && !groups.length) {
      el.innerHTML = renderSkeleton();
      return;
    }
    if (!groups.length) {
      el.innerHTML = '<div class="state-card"><div class="state-icon">' + ICON.search + '</div><h2>No results for \u201C' + esc(q) + '\u201D</h2><p>Try a different title, or check the spelling.</p></div>';
      return;
    }
    el.innerHTML = groups.map((g) => renderRow({
      id: 'search-' + g.type,
      title: g.title,
      kind: g.type === 'episode' ? 'wide' : 'poster',
      items: g.items,
      action: 'open'
    })).join('');
  }

  async function doSearch(q) {
    const query = String(q || '').trim();
    state.searchQuery = q == null ? '' : q;
    if (query.length < 2) {
      state.searchGroups = null;
      state.searchLoading = false;
      state.searchError = null;
      state.searchSeq++;
      renderSearchResults();
      return;
    }
    const seq = ++state.searchSeq;
    state.searchLoading = true;
    state.searchError = null;
    renderSearchResults();
    try {
      const data = await apiGet('/api/search?q=' + encodeURIComponent(query));
      if (seq !== state.searchSeq) return;
      state.searchGroups = data.groups || [];
      state.searchLoading = false;
      renderSearchResults();
    } catch (err) {
      if (seq !== state.searchSeq) return;
      state.searchLoading = false;
      state.searchError = err.message || 'Request failed';
      renderSearchResults();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Sheet: details & episode picker                                     */
  /* ------------------------------------------------------------------ */

  function closeSheetNav() {
    const cfg = state.config || {};
    go(state.itemReturnHash || (cfg.configured ? '#home' : '#setup'));
  }

  function renderSheet() {
    const sh = state.sheet;
    if (!sh) {
      sheetEl.hidden = true;
      sheetEl.innerHTML = '';
      syncTabs();
      return;
    }
    sheetEl.hidden = false;
    let inner;
    const backBtn = '<button class="btn ghost" type="button" data-focusable data-action="sheet-close">' + ICON.back + '<span>Back</span></button>';
    if (sh.loading) {
      inner = '<div class="sheet-panel"><div class="sheet-topbar">' + backBtn + '</div><div class="boot-loading"><div class="spinner big"></div></div></div>';
    } else if (sh.error) {
      inner = '<div class="sheet-panel"><div class="sheet-topbar">' + backBtn + '</div>' +
        '<div class="state-card"><div class="state-icon">' + ICON.alert + '</div><h2>Couldn\u2019t open this item</h2><p>' + esc(sh.error) + '</p>' +
        '<div class="state-actions"><button class="btn primary lg" type="button" data-focusable data-default-focus data-action="open" data-key="' + esc(sh.ratingKey) + '">' + ICON.refresh + '<span>Try again</span></button>' +
        '<button class="btn lg" type="button" data-focusable data-action="sheet-close">Back</button></div></div></div>';
    } else {
      inner = sheetBodyHtml(sh);
    }
    sheetEl.innerHTML = inner;
    if (!sheetEl.contains(document.activeElement)) {
      const d = sheetEl.querySelector('[data-default-focus]') || sheetEl.querySelector('[data-focusable]');
      if (d) { try { d.focus({ preventScroll: true }); } catch (err) {} }
    }
    syncTabs();
  }

  function heroHtml(item, variant) {
    const inProg = isInProgress(item);
    const pct = progressPct(item);
    let kicker = '';
    let title = item.title || '';
    let metaBits = [];
    if (item.type === 'movie') {
      kicker = 'Movie';
      metaBits = [item.year, fmtRuntime(item.duration), item.contentRating, (item.genres || []).join(' · ')];
    } else if (item.type === 'episode') {
      const code = [item.season != null ? 'S' + item.season : null, item.episode != null ? 'E' + item.episode : null].filter(Boolean).join(' ');
      kicker = [item.showTitle, code].filter(Boolean).join(' · ');
      metaBits = [item.year, fmtRuntime(item.duration), item.contentRating, (item.genres || []).join(' · ')];
    } else if (item.type === 'show') {
      kicker = 'TV Series';
      metaBits = [item.year, item.contentRating, (item.genres || []).join(' · ')];
    } else if (item.type === 'season') {
      kicker = item.showTitle || 'Season';
      title = item.index === 0 ? 'Specials' : 'Season ' + item.index;
      metaBits = [item.episodeCount != null ? item.episodeCount + ' episodes' : null];
    }
    const metaHtml = metaBits
      .filter((b) => b !== null && b !== undefined && String(b).trim() !== '')
      .map((b) => '<span>' + esc(b) + '</span>').join('');
    const posterVariant = variant === 'poster';
    const img = '<span class="poster-fallback" aria-hidden="true">' + esc((title || '?').trim().charAt(0).toUpperCase()) + '</span>' +
      '<img src="' + thumbUrl(item, posterVariant ? 'poster' : 'wide', posterVariant ? 520 : 900, posterVariant ? 780 : 506) + '" alt="" draggable="false">';
    let actions = '';
    if (item.type === 'movie' || item.type === 'episode') {
      const label = inProg ? 'Resume from ' + fmtClock(item.viewOffset / 1000) : ((item.viewCount > 0 && item.type === 'episode') ? 'Play again' : 'Play');
      actions += '<button class="btn primary xl" type="button" data-focusable data-default-focus data-action="play-key" data-key="' + esc(item.ratingKey) + '">' + ICON.play + '<span>' + esc(label) + '</span></button>';
      if (item.type === 'episode' && item.showRatingKey) {
        actions += '<button class="btn xl" type="button" data-focusable data-action="open" data-key="' + esc(item.showRatingKey) + '">View show</button>';
      }
      actions += '<button class="btn xl ghost" type="button" data-focusable data-action="sheet-close">' + ICON.back + '<span>Back</span></button>';
    }
    const progressHtml = inProg
      ? '<div class="detail-progress"><div class="detail-progress-track"><span style="width:' + pct.toFixed(1) + '%"></span></div><div class="detail-progress-label">' + esc(fmtClock(item.viewOffset / 1000)) + ' watched · ' + esc(fmtTimeLeft(item.duration - item.viewOffset)) + '</div></div>'
      : '';
    const summaryHtml = item.summary ? '<p class="detail-summary">' + esc(item.summary) + '</p>' : '';
    return '<div class="detail-hero">' +
      '<div class="' + (posterVariant ? 'detail-poster' : 'detail-wide') + '">' + img + '</div>' +
      '<div class="detail-info">' +
        '<div class="detail-kicker">' + esc(kicker) + '</div>' +
        '<h1 class="detail-title">' + esc(title) + '</h1>' +
        '<div class="detail-meta">' + metaHtml + '</div>' +
        summaryHtml +
        progressHtml +
        (actions ? '<div class="detail-actions">' + actions + '</div>' : '') +
      '</div>' +
    '</div>';
  }

  function episodeRowHtml(ep, index, isDefault) {
    const inProg = isInProgress(ep);
    const watched = ep.viewCount > 0 && !inProg;
    const pct = progressPct(ep);
    const num = 'E' + (ep.episode != null ? ep.episode : index + 1);
    let tag = '';
    if (inProg) tag = ' · ' + (fmtTimeLeft(ep.duration - ep.viewOffset) || 'In progress');
    else if (watched) tag = ' · Watched';
    const meta = [
      ep.viewOffset > 0 && ep.duration ? fmtClock((ep.duration - ep.viewOffset) / 1000) + ' left' : null,
      fmtRuntime(ep.duration),
      ep.contentRating
    ].filter(Boolean).join(' · ');
    const btnLabel = inProg ? 'Resume' : 'Play';
    return '<div class="episode-row' + (inProg ? ' in-progress' : '') + '">' +
      '<button class="episode-main" type="button" data-focusable data-action="open" data-key="' + esc(ep.ratingKey) + '" aria-label="Episode details: E' + esc(ep.episode) + ' ' + esc(ep.title) + '">' +
        '<span class="episode-thumb">' +
          '<span class="poster-fallback" aria-hidden="true">' + esc((ep.title || '?').trim().charAt(0).toUpperCase()) + '</span>' +
          '<img src="' + thumbUrl(ep, 'wide', 480, 270) + '" alt="" loading="lazy" decoding="async" draggable="false">' +
          (pct > 0 ? '<span class="progress"><span style="width:' + pct.toFixed(1) + '%"></span></span>' : '') +
        '</span>' +
        '<span class="episode-text">' +
          '<span class="episode-num">' + esc(num) + (tag ? '<span class="watched-tag">' + esc(tag) + '</span>' : '') + '</span>' +
          '<span class="episode-title">' + esc(ep.title) + '</span>' +
          '<span class="episode-meta">' + esc(meta) + '</span>' +
          '<span class="episode-summary">' + esc(ep.summary || '') + '</span>' +
        '</span>' +
      '</button>' +
      '<button class="btn primary play-ep" type="button" data-focusable' + (isDefault ? ' data-default-focus' : '') + ' data-action="play-key" data-key="' + esc(ep.ratingKey) + '" aria-label="' + btnLabel + ' E' + esc(ep.episode) + ' ' + esc(ep.title) + '">' + ICON.play + '<span>' + btnLabel + '</span></button>' +
    '</div>';
  }

  function sheetBodyHtml(sh) {
    const item = sh.item;
    const backBtn = '<button class="btn ghost" type="button" data-focusable data-action="sheet-close">' + ICON.back + '<span>Back</span></button>';
    if (item.type === 'show') {
      const seasons = sh.seasons || [];
      const showChips = seasons.length > 1 || (seasons.length === 1 && seasons[0].index !== 1);
      const chips = showChips
        ? '<div class="season-bar" role="tablist" aria-label="Seasons">' + seasons.map((s) => {
            const active = s.ratingKey === sh.activeSeasonKey;
            const label = s.index === 0 ? 'Specials' : 'Season ' + s.index;
            const count = s.episodeCount != null ? '<small>' + (s.viewedCount || 0) + '/' + s.episodeCount + '</small>' : '';
            return '<button class="season-chip' + (active ? ' active' : '') + '" type="button" role="tab" aria-selected="' + active + '" data-focusable data-action="select-season" data-key="' + esc(s.ratingKey) + '">' + esc(label) + count + '</button>';
          }).join('') + '</div>'
        : '';
      let list;
      if (sh.seasonLoading) {
        list = '<div class="boot-loading" style="height:220px"><div class="spinner big"></div></div>';
      } else if (sh.seasonError) {
        list = '<div class="state-card"><p>' + esc(sh.seasonError) + '</p></div>';
      } else if (sh.episodes && sh.episodes.length) {
        let defIdx = sh.episodes.findIndex(isInProgress);
        if (defIdx < 0) defIdx = 0;
        list = '<div class="episode-list">' + sh.episodes.map((ep, i) => episodeRowHtml(ep, i, i === defIdx)).join('') + '</div>';
      } else {
        list = '<div class="empty-hint">No episodes found in this season.</div>';
      }
      return '<div class="sheet-panel">' +
        '<div class="sheet-topbar">' + backBtn + '</div>' +
        '<div class="sheet-scroll">' + heroHtml(item, 'poster') + chips + list + '</div>' +
      '</div>';
    }
    const variant = item.type === 'movie' ? 'poster' : 'wide';
    return '<div class="sheet-panel">' +
      '<div class="sheet-topbar">' + backBtn + '</div>' +
      '<div class="sheet-scroll">' + heroHtml(item, variant) + '</div>' +
    '</div>';
  }

  async function openSheet(ratingKey) {
    const key = String(ratingKey || '');
    const cur = state.sheet;
    if (cur && cur.ratingKey === key && !cur.error && (cur.loading || cur.item)) {
      renderSheet();
      return;
    }
    state.sheet = {
      ratingKey: key, loading: true, error: null, item: null, seasons: null,
      defaultSeasonKey: null, activeSeasonKey: null, episodes: null, seasonLoading: false, seasonError: null
    };
    renderSheet();
    try {
      const data = await apiGet('/api/metadata/' + encodeURIComponent(key));
      const sh = state.sheet;
      if (!sh || sh.ratingKey !== key) return;
      sh.loading = false;
      sh.item = data.item;
      sh.seasons = data.seasons || null;
      sh.defaultSeasonKey = data.defaultSeasonKey || null;
      sh.activeSeasonKey = sh.defaultSeasonKey || null;
      sh.episodes = data.episodes || null;
      renderSheet();
    } catch (err) {
      const sh = state.sheet;
      if (!sh || sh.ratingKey !== key) return;
      sh.loading = false;
      sh.error = err.message || 'Request failed';
      renderSheet();
    }
  }

  async function selectSeason(seasonKey) {
    const sh = state.sheet;
    if (!sh || !sh.item || sh.item.type !== 'show') return;
    if (sh.activeSeasonKey === seasonKey && !sh.seasonError && !sh.seasonLoading) return;
    sh.activeSeasonKey = seasonKey;
    sh.seasonLoading = true;
    sh.seasonError = null;
    sh.episodes = null;
    renderSheet();
    const focusChip = () => {
      const chip = sheetEl.querySelector('.season-chip.active');
      if (chip) { try { chip.focus({ preventScroll: true }); } catch (err) {} }
    };
    focusChip();
    try {
      const data = await apiGet('/api/metadata/' + encodeURIComponent(seasonKey));
      const cur = state.sheet;
      if (!cur || cur.ratingKey !== sh.ratingKey || cur.activeSeasonKey !== seasonKey) return;
      cur.episodes = data.episodes || [];
      cur.seasonLoading = false;
      renderSheet();
      focusChip();
    } catch (err) {
      const cur = state.sheet;
      if (!cur || cur.ratingKey !== sh.ratingKey || cur.activeSeasonKey !== seasonKey) return;
      cur.seasonLoading = false;
      cur.seasonError = err.message || 'Could not load episodes.';
      renderSheet();
      focusChip();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Setup view                                                          */
  /* ------------------------------------------------------------------ */

  function setupState() {
    if (!state.setup) {
      state.setup = {
        pin: null, pinTimer: null, pinLoading: false, pinError: null, pinExpired: false,
        url: '', token: '', manualLoading: false, manualError: null, manualOk: null, info: null
      };
    }
    return state.setup;
  }

  function renderSetup() {
    const cfg = state.config || {};
    const s = setupState();
    const demo = state.demoMode;
    const connected = !!cfg.configured && !demo;

    let statusCard;
    if (demo) {
      const canExit = !cfg.demoDefault;
      statusCard = '<div class="setup-card full">' +
        '<h2>Demo preview is on</h2>' +
        '<p>You\u2019re looking at Parkarr with sample cards, generated covers and a short preview clip. No Plex account or server is being used.</p>' +
        '<div class="setup-actions">' +
          (canExit
            ? '<button class="btn primary lg" type="button" data-focusable data-action="toggle-demo">' + ICON.back + '<span>Exit demo preview</span></button>'
            : '<span class="setup-msg info" style="margin-top:0">DEMO_MODE=1 is set in the server environment. Remove it and restart Parkarr to leave the preview.</span>') +
          '<button class="btn lg" type="button" data-focusable data-action="tab" data-view="home">Open Home</button>' +
        '</div>' +
      '</div>';
    } else if (connected) {
      const envNote = cfg.source === 'env'
        ? '<div class="setup-msg info">This connection comes from the <strong>PLEX_URL</strong> / <strong>PLEX_TOKEN</strong> environment variables, which take priority over anything saved in the app.</div>'
        : '';
      statusCard = '<div class="setup-card full">' +
        '<div class="status-row">' +
          '<span class="status-badge"><span class="dot"></span>Connected to ' + esc(cfg.serverName || 'your Plex server') + '</span>' +
          '<span class="chip">' + esc(cfg.source === 'env' ? 'via environment' : 'signed in with Plex') + '</span>' +
        '</div>' +
        '<p>Parkarr is talking to ' + esc(cfg.serverName || 'your Plex server') + ' from the server side. Your Plex token stays in <code>/data/config.json</code> (owner-only permissions) and is never sent to this page.</p>' +
        envNote +
        (s.info ? '<div class="setup-msg ok">' + esc(s.info) + '</div>' : '') +
        '<div class="setup-actions">' +
          '<button class="btn primary lg" type="button" data-focusable data-action="tab" data-view="home">' + ICON.play + '<span>Go to Home</span></button>' +
          (cfg.source === 'env' ? '' : '<button class="btn lg ghost" type="button" data-focusable data-action="logout">Forget this connection</button>') +
        '</div>' +
      '</div>';
    } else {
      statusCard = '<div class="setup-card full">' +
        '<div class="status-row"><span class="status-badge off"><span class="dot"></span>Not connected yet</span></div>' +
        '<p>Connect Parkarr to your Plex Media Server. Pick whichever way you prefer below — Plex sign-in is the easiest and no password is typed here.</p>' +
        (s.info ? '<div class="setup-msg ok">' + esc(s.info) + '</div>' : '') +
      '</div>';
    }

    let pinBody;
    if (s.pin) {
      pinBody = '<div class="pin-box">' +
          '<div class="pin-left">' +
            '<div class="pin-code-label">Your link code</div>' +
            '<div class="pin-code" aria-label="Sign-in code ' + esc(s.pin.code) + '">' + esc(s.pin.code) + '</div>' +
            '<div class="pin-steps"><strong>Enter this code at plex.tv/link</strong><br>Scan the QR with your phone, sign in to Plex and type the 4-character code. This screen connects by itself in a few seconds.</div>' +
          '</div>' +
          '<div class="pin-qr-block">' +
            '<div class="pin-qr-wrap"><img class="pin-qr" src="/api/qr/link.svg" alt="QR code for plex.tv/link" width="172" height="172"></div>' +
            '<div class="pin-qr-caption">Scan → <strong>plex.tv/link</strong></div>' +
          '</div>' +
        '</div>' +
        (s.pinExpired ? '<div class="setup-msg error">That code expired. Request a new one.</div>' : '') +
        (s.pinError ? '<div class="setup-msg error">' + esc(s.pinError) + '</div>' : '') +
        '<div class="setup-actions">' +
          '<a class="btn primary lg" href="' + esc(s.pin.authUrl) + '" target="_blank" rel="noopener">' + ICON.external + '<span>Open plex.tv/link</span></a>' +
          '<span class="pin-status"><span class="spinner" style="width:24px;height:24px;border-width:3px"></span>Waiting for approval…</span>' +
          '<button class="btn ghost sm" type="button" data-focusable data-action="pin-cancel">Cancel</button>' +
        '</div>';
    } else {
      pinBody = '<p>Get a 4-character code here, scan the QR or open <strong>plex.tv/link</strong> on your phone, and type the code. Parkarr signs in and finds your server automatically — no password on this screen.</p>' +
        (s.pinExpired ? '<div class="setup-msg error">That code expired. Request a new one.</div>' : '') +
        (s.pinError ? '<div class="setup-msg error">' + esc(s.pinError) + '</div>' : '') +
        '<div class="setup-actions">' +
          '<button class="btn primary xl" type="button" data-focusable data-action="pin-start"' + (s.pinLoading ? ' disabled' : '') + '>' + ICON.key + '<span>' + (s.pinLoading ? 'Getting code…' : 'Get sign-in code') + '</span></button>' +
        '</div>';
    }

    const pinCard = '<div class="setup-card pin-card">' +
      '<h2><span class="step">1</span>Sign in with Plex</h2>' + pinBody +
    '</div>';

    const manualCard = '<div class="setup-card">' +
      '<h2><span class="step">2</span>Or use URL + token</h2>' +
      '<p>Already have your server URL and an <strong>X-Plex-Token</strong>? Paste them here instead.</p>' +
      '<form id="manual-form" autocomplete="off">' +
        '<div class="manual-fields">' +
          '<div class="field"><label for="setup-url">Server URL</label>' +
            '<input class="input" id="setup-url" type="text" inputmode="url" placeholder="http://192.168.1.50:32400" value="' + esc(s.url || '') + '" spellcheck="false" autocapitalize="off"></div>' +
          '<div class="field"><label for="setup-token">Plex token (X-Plex-Token)</label>' +
            '<input class="input" id="setup-token" type="password" placeholder="Paste your token" value="' + esc(s.token || '') + '" spellcheck="false" autocapitalize="off" autocomplete="off"></div>' +
        '</div>' +
        (s.manualError ? '<div class="setup-msg error">' + esc(s.manualError) + '</div>' : '') +
        (s.manualOk ? '<div class="setup-msg ok">' + esc(s.manualOk) + '</div>' : '') +
        '<div class="setup-actions">' +
          '<button class="btn lg" type="submit" data-focusable' + (s.manualLoading ? ' disabled' : '') + '>' + (s.manualLoading ? 'Testing…' : 'Save &amp; connect') + '</button>' +
        '</div>' +
      '</form>' +
      '<p class="small" style="margin-top:12px">Tip: in Plex Web, a token can be copied from any “Get Info → View XML” link (the <code>X-Plex-Token=</code> part). The sign-in above does this for you.</p>' +
    '</div>';

    const demoCard = '<div class="setup-card full">' +
      '<h2>Preview with demo cards</h2>' +
      '<p>Just want to see how Parkarr looks and feels? Open the demo preview — sample cards, generated covers and a short clip, no Plex connection needed.</p>' +
      '<div class="setup-actions"><button class="btn lg" type="button" data-focusable data-action="toggle-demo">' + ICON.play + '<span>Open demo preview</span></button></div>' +
    '</div>';

    viewEl.innerHTML = '<div class="setup-wrap">' +
      '<div class="setup-head">' +
        '<h1>Setup</h1>' +
        '<p>Parkarr v' + esc(cfg.version || APP_VERSION_FALLBACK) + ' · big-touch Plex for your car screen</p>' +
      '</div>' +
      statusCard +
      (demo ? '' : '<div class="setup-stack">' + pinCard + manualCard + demoCard + '</div>') +
      '<div class="setup-foot">Security: Parkarr has no login of its own — keep it on your home network, Tailscale or behind an authenticated reverse proxy. The Plex token is stored only on the server in <code>/data/config.json</code> (0600); proxied artwork and streams never expose it to the browser.</div>' +
    '</div>';
  }

  function stopPinPolling(clearPin) {
    const s = state.setup;
    if (!s) return;
    if (s.pinTimer) { clearInterval(s.pinTimer); s.pinTimer = null; }
    if (clearPin) { s.pin = null; s.pinExpired = false; }
  }

  async function startPin() {
    const s = setupState();
    if (s.pinLoading) return;
    s.pinLoading = true;
    s.pinError = null;
    s.pinExpired = false;
    if (state.view === 'setup') renderSetup();
    try {
      const data = await apiPost('/api/pin', {});
      s.pinLoading = false;
      s.pin = { id: data.id, code: data.code, linkUrl: data.linkUrl, authUrl: data.authUrl, startedAt: Date.now(), expiresIn: data.expiresIn || 900 };
      if (state.view === 'setup') renderSetup();
      startPinPolling();
    } catch (err) {
      s.pinLoading = false;
      s.pinError = err.message || 'Could not reach plex.tv.';
      if (state.view === 'setup') renderSetup();
    }
  }

  function startPinPolling() {
    const s = state.setup;
    if (!s || !s.pin) return;
    clearInterval(s.pinTimer);
    s.pinTimer = setInterval(async () => {
      const cur = state.setup;
      if (!cur || !cur.pin) { clearInterval(s.pinTimer); s.pinTimer = null; return; }
      if (state.view !== 'setup') { clearInterval(s.pinTimer); s.pinTimer = null; cur.pin = null; return; }
      const pin = cur.pin;
      if (Date.now() - pin.startedAt > (pin.expiresIn * 1000) + 5000) {
        clearInterval(s.pinTimer); s.pinTimer = null; cur.pin = null; cur.pinExpired = true;
        if (state.view === 'setup') renderSetup();
        return;
      }
      try {
        const data = await apiGet('/api/pin/' + encodeURIComponent(pin.id));
        if (state.setup !== cur) return;
        if (data.authorized) {
          clearInterval(s.pinTimer); s.pinTimer = null; cur.pin = null;
          state.hubs = null;
          state.itemReturnHash = null;
          await refreshConfig();
          showToast('Connected to ' + (data.serverName || 'Plex'));
          go('#home');
        } else if (data.expired) {
          clearInterval(s.pinTimer); s.pinTimer = null; cur.pin = null; cur.pinExpired = true;
          if (state.view === 'setup') renderSetup();
        }
      } catch (err) {
        if (err.status === 404) {
          clearInterval(s.pinTimer); s.pinTimer = null; cur.pin = null; cur.pinExpired = true;
          if (state.view === 'setup') renderSetup();
        }
        // other errors: keep polling
      }
    }, 2000);
  }

  function cancelPin() {
    const s = setupState();
    stopPinPolling(true);
    s.pinError = null;
    if (state.view === 'setup') renderSetup();
  }

  async function submitManualSetup() {
    const s = setupState();
    if (s.manualLoading) return;
    s.manualLoading = true;
    s.manualError = null;
    s.manualOk = null;
    if (state.view === 'setup') renderSetup();
    try {
      const data = await apiPost('/api/setup', { url: s.url, token: s.token });
      s.manualLoading = false;
      s.manualOk = 'Connected to ' + (data.serverName || 'Plex') + '.';
      s.token = '';
      state.hubs = null;
      state.itemReturnHash = null;
      await refreshConfig();
      if (state.view === 'setup') renderSetup();
      showToast('Connected to ' + (data.serverName || 'Plex'));
    } catch (err) {
      s.manualLoading = false;
      s.manualError = err.message || 'Could not connect.';
      if (state.view === 'setup') renderSetup();
    }
  }

  async function doLogout() {
    const s = setupState();
    try { await apiPost('/api/logout', {}); } catch (err) { s.manualError = err.message || 'Could not disconnect.'; }
    state.hubs = null;
    state.itemReturnHash = null;
    await refreshConfig();
    state.setup.info = 'Disconnected. The saved token was removed from /data/config.json.';
    if (state.view === 'setup') renderSetup();
  }

  async function toggleDemoPreview() {
    const cfg = state.config || {};
    if (state.demoMode) {
      if (cfg.demoDefault) {
        showToast('DEMO_MODE=1 is set on the server. Remove it and restart to leave the preview.');
        return;
      }
      setDemoPreview(false);
    } else {
      setDemoPreview(true);
    }
    state.setup = null;
    state.hubs = null;
    state.searchGroups = null;
    state.searchQuery = '';
    await refreshConfig();
    go('#home');
  }

  /* ------------------------------------------------------------------ */
  /* Toast                                                               */
  /* ------------------------------------------------------------------ */

  let toastTimer = null;
  function showToast(msg, ms) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms || 3200);
  }

  /* ------------------------------------------------------------------ */
  /* Player                                                              */
  /* ------------------------------------------------------------------ */

  let hlsLoader = null;

  function loadHls() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (hlsLoader) return hlsLoader;
    const sources = [
      '/vendor/hls.min.js',
      'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js',
      'https://unpkg.com/hls.js@1.5.17/dist/hls.min.js'
    ];
    hlsLoader = new Promise((resolve) => {
      let i = 0;
      const tryNext = () => {
        if (i >= sources.length) { hlsLoader = null; resolve(null); return; }
        const src = sources[i++];
        let settled = false;
        const el = document.createElement('script');
        el.src = src;
        el.async = true;
        const timer = setTimeout(() => { if (!settled) { settled = true; el.remove(); tryNext(); } }, 9000);
        el.onload = () => { if (settled) return; settled = true; clearTimeout(timer); resolve(window.Hls || null); };
        el.onerror = () => { if (settled) return; settled = true; clearTimeout(timer); el.remove(); tryNext(); };
        document.head.appendChild(el);
      };
      tryNext();
    });
    return hlsLoader;
  }

  function updateToggleButton(isPlaying) {
    const icon = $('#pl-toggle-icon');
    const label = $('#pl-toggle-label');
    const btn = $('#pl-toggle');
    if (!icon || !label || !btn) return;
    if (isPlaying) {
      icon.innerHTML = '<rect x="6.4" y="5" width="4.2" height="14" rx="1.3" fill="currentColor" stroke="none"/><rect x="13.4" y="5" width="4.2" height="14" rx="1.3" fill="currentColor" stroke="none"/>';
      label.textContent = 'Pause';
      btn.setAttribute('aria-label', 'Pause');
    } else {
      icon.innerHTML = '<path d="M8 5.4v13.2L19.2 12z" fill="currentColor" stroke="none"/>';
      label.textContent = 'Play';
      btn.setAttribute('aria-label', 'Play');
    }
  }

  function updateFullscreenLabel() {
    const on = !!document.fullscreenElement;
    const label = $('#pl-fs-label');
    const btn = $('#pl-fullscreen');
    const icon = $('#pl-fs-icon');
    if (label) label.textContent = on ? 'Exit fullscreen' : 'Fullscreen';
    if (btn) btn.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Fullscreen');
    if (icon) {
      icon.innerHTML = on
        ? '<path d="M9 4v5H4"/><path d="M15 4v5h5"/><path d="M9 20v-5H4"/><path d="M15 20v-5h5"/>'
        : '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>';
    }
  }

  function resetPlayerChrome() {
    $('#player-title').textContent = 'Loading\u2026';
    $('#player-sub').textContent = '';
    $('#player-next-hint').hidden = true;
    $('#player-upnext').hidden = true;
    $('#player-error').hidden = true;
    $('#player-loading').hidden = false;
    $('#player-loading-text').textContent = 'Starting playback\u2026';
    $('#player-buffering').hidden = true;
    $('#pl-fill').style.width = '0%';
    $('#pl-thumb').style.left = '0%';
    $('#pl-buffer').style.width = '0%';
    $('#pl-time-cur').textContent = '0:00';
    $('#pl-time-dur').textContent = '0:00';
    $('#pl-remaining').textContent = '';
    $('#pl-progress').setAttribute('aria-valuenow', '0');
    updateToggleButton(false);
    const next = $('#pl-next');
    next.disabled = true;
    next.setAttribute('aria-label', 'Next episode');
    updateFullscreenLabel();
  }

  function openPlayer(ratingKey) {
    if (state.player) closePlayer({ silent: true });
    const p = {
      ratingKey, session: null, mode: null, baseSec: 0, playing: false, controlsVisible: true,
      hideTimer: null, timelineTimer: null, lastReport: 0, closed: false, switching: false,
      errorCount: 0, triedDirect: false, playToken: 0, metaReady: false, loadingSession: false,
      quality: null, scrub: null, loadWatchdog: null, videoErrorHandler: null
    };
    state.player = p;
    playerEl.hidden = false;
    playerEl.classList.remove('controls-hidden', 'cursor-none');
    document.body.classList.add('player-open');
    resetPlayerChrome();
    showControls(false);
    startPlayback(ratingKey, { resetErrors: true });
    setTimeout(() => { try { playerEl.focus({ preventScroll: true }); } catch (err) {} }, 20);
  }

  function cleanupMedia() {
    const p = state.player;
    if (!p) return;
    if (p.videoErrorHandler) {
      videoEl.removeEventListener('error', p.videoErrorHandler);
      p.videoErrorHandler = null;
    }
    if (p.hls) { try { p.hls.destroy(); } catch (err) {} p.hls = null; }
    try { videoEl.pause(); } catch (err) {}
    videoEl.removeAttribute('src');
    try { videoEl.load(); } catch (err) {}
    videoEl.loop = false;
    videoEl.muted = false;
    clearTimeout(p.hideTimer);
    clearTimeout(p.loadWatchdog);
    $('#player-buffering').hidden = true;
    $('#player-upnext').hidden = true;
  }

  function showLoading(text) {
    const p = state.player;
    $('#player-loading-text').textContent = text;
    $('#player-loading').hidden = false;
    if (p) clearTimeout(p.loadWatchdog);
  }

  function hideLoading() {
    const p = state.player;
    if (p) clearTimeout(p.loadWatchdog);
    $('#player-loading').hidden = true;
  }

  function hideBuffering() {
    $('#player-buffering').hidden = true;
  }

  function hidePlayerError() {
    $('#player-error').hidden = true;
  }

  function showPlayerError(kind, message) {
    const p = state.player;
    if (p) {
      clearTimeout(p.loadWatchdog);
      p.errorCount = 4;
      // Release the Plex transcode immediately so Retry is not refused (HTTP 400).
      if (p.session && p.session.sessionId && !p.session.demo) stopSession(p.session.sessionId);
    }
    $('#player-loading').hidden = true;
    $('#player-buffering').hidden = true;
    const titles = { load: 'Could not start playback', timeout: 'Playback timed out' };
    const defaults = {
      timeout: 'The video did not start in time. Check that the Plex server is reachable, then try again.',
      direct: 'Plex could not play this file. Try again, or choose another title.',
      hls: 'Plex could not stream this title in the car-screen browser. Try again, or choose another title.',
      demo: 'The preview clip could not be played.',
      playback: 'Something went wrong while playing this video. Try again, or choose another title.'
    };
    $('#player-error-title').textContent = titles[kind] || 'Playback problem';
    $('#player-error-text').textContent = message || defaults[kind] || defaults.playback;
    $('#player-error').hidden = false;
    const b = $('#player-error [data-focusable]');
    if (b) { try { b.focus({ preventScroll: true }); } catch (err) {} }
  }

  function hideUpNext() {
    $('#player-upnext').hidden = true;
  }

  async function startPlayback(ratingKey, opts) {
    opts = opts || {};
    const p = state.player;
    if (!p || p.closed) return;
    p.loadingSession = true;
    p.switching = true;
    hidePlayerError();
    hideUpNext();
    if (opts.resetErrors !== false) { p.errorCount = 0; p.triedDirect = false; }
    if (!opts.keepChrome) {
      if (!opts.seeking) { resetPlayerChrome(); }
      $('#player-loading').hidden = false;
      $('#player-loading-text').textContent = opts.seeking ? 'Jumping to new position\u2026' : (opts.reason === 'fallback' ? 'Switching playback mode\u2026' : 'Starting playback\u2026');
    }
    const old = p.session;
    if (old && old.sessionId && !old.demo) stopSession(old.sessionId);
    cleanupMedia();
    p.playToken++;
    const token = p.playToken;

    const qs = [];
    if (opts.offsetMs != null) qs.push('offset=' + Math.max(0, Math.round(opts.offsetMs)));
    if (opts.mode) qs.push('mode=' + encodeURIComponent(opts.mode));
    if (p.quality) qs.push('quality=' + encodeURIComponent(p.quality));
    const path = '/api/play/' + encodeURIComponent(ratingKey) + (qs.length ? '?' + qs.join('&') : '');

    let s;
    try {
      s = await apiGet(path);
    } catch (err) {
      if (p !== state.player || token !== p.playToken) return;
      p.loadingSession = false;
      p.switching = false;
      $('#player-loading').hidden = true;
      showPlayerError('load', err.message || 'The Plex server did not answer.');
      return;
    }
    if (p !== state.player || token !== p.playToken || p.closed) return;

    p.ratingKey = ratingKey;
    p.session = s;
    p.mode = s.mode;
    // HLS now transcodes from offset 0 and seeks on the client, so the video's
    // own currentTime is absolute for both direct and HLS playback.
    p.baseSec = s.mode === 'demo' ? (s.offset || 0) / 1000 : 0;
    p.metaReady = false;
    p.loadingSession = false;
    p.playing = false;
    updateToggleButton(false);
    updatePlayerHeader(s);
    updateNextButton(s);
    updateProgressUi();
    startTimelineLoop();
    clearTimeout(p.loadWatchdog);
    p.loadWatchdog = setTimeout(() => {
      if (state.player === p && !p.closed && $('#player-loading').hidden === false) {
        $('#player-loading').hidden = true;
        showPlayerError('timeout');
      }
    }, 30000);
    if (s.mode === 'direct') setupDirect(s, token);
    else if (s.mode === 'hls') setupHls(s, token);
    else setupDemo(s, token);
  }

  function attachVideoError(p, token) {
    if (p.videoErrorHandler) videoEl.removeEventListener('error', p.videoErrorHandler);
    const handler = () => {
      if (state.player !== p || token !== p.playToken) return;
      handleMediaError(p.mode || 'playback');
    };
    p.videoErrorHandler = handler;
    videoEl.addEventListener('error', handler);
  }

  function setupDirect(s, token) {
    const p = state.player;
    if (!p || token !== p.playToken) return;
    p.mode = 'direct';
    p.hls = null;
    attachVideoError(p, token);
    videoEl.src = apiUrl(s.playUrl);
    videoEl.load();
    videoEl.addEventListener('loadedmetadata', () => {
      if (state.player !== p || token !== p.playToken) return;
      const off = Math.max(0, (s.offset || 0) / 1000);
      try { if (off > 0 && off < videoEl.duration - 1) videoEl.currentTime = off; } catch (err) {}
      p.metaReady = true;
      p.switching = false;
      updateProgressUi();
      attemptPlay();
    }, { once: true });
  }

  async function setupHls(s, token) {
    const p = state.player;
    if (!p || token !== p.playToken) return;
    p.mode = 'hls';
    const url = apiUrl(s.playUrl);
    const resumeSec = Math.max(0, (s.offset || 0) / 1000);
    const Hls = await loadHls();
    if (state.player !== p || token !== p.playToken || p.closed) return;
    if (Hls && Hls.isSupported()) {
      attachVideoError(p, token);
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startPosition: resumeSec > 0 ? resumeSec : -1,
        backBufferLength: 30,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        manifestLoadingTimeOut: 20000,
        manifestLoadingMaxRetry: 1,
        levelLoadingMaxRetry: 2,
        fragLoadingMaxRetry: 2
      });
      p.hls = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (state.player !== p || token !== p.playToken) return;
        p.switching = false;
        attemptPlay();
      });
      hls.on(Hls.Events.ERROR, (evt, data) => {
        if (state.player !== p || token !== p.playToken) return;
        if (!data || !data.fatal) return;
        handleMediaError('hls', data);
      });
      hls.attachMedia(videoEl);
      hls.loadSource(url);
    } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      attachVideoError(p, token);
      videoEl.src = url;
      videoEl.load();
      videoEl.addEventListener('loadedmetadata', () => {
        if (state.player !== p || token !== p.playToken) return;
        if (resumeSec > 0 && (!Number.isFinite(videoEl.duration) || resumeSec < videoEl.duration - 1)) {
          try { videoEl.currentTime = resumeSec; } catch (err) {}
        }
        p.switching = false;
        attemptPlay();
      }, { once: true });
    } else {
      p.switching = false;
      handleMediaError('hls', { reason: 'HLS playback is not available in this browser (hls.js failed to load).' });
    }
  }

  function setupDemo(s, token) {
    const p = state.player;
    if (!p || token !== p.playToken) return;
    p.mode = 'demo';
    attachVideoError(p, token);
    videoEl.loop = true;
    videoEl.muted = true;
    videoEl.src = apiUrl(s.playUrl);
    videoEl.load();
    videoEl.addEventListener('loadedmetadata', () => {
      if (state.player !== p || token !== p.playToken) return;
      p.switching = false;
      attemptPlay();
    }, { once: true });
  }

  async function attemptPlay() {
    const p = state.player;
    if (!p) return;
    try {
      await videoEl.play();
    } catch (err) {
      if (state.player !== p) return;
      p.playing = false;
      hideLoading();
      updateToggleButton(false);
      showControls(false);
    }
  }

  function updatePlayerHeader(s) {
    const titleEl = $('#player-title');
    const subEl = $('#player-sub');
    const hintEl = $('#player-next-hint');
    if (s.type === 'episode') {
      titleEl.textContent = s.showTitle || s.title;
      const bits = [];
      if (s.season != null) bits.push('S' + s.season);
      if (s.episode != null) bits.push('E' + s.episode);
      subEl.textContent = (bits.length ? bits.join(' · ') + ' \u2014 ' : '') + s.title;
      if (s.next) {
        hintEl.innerHTML = 'Up next · <b>S' + esc(s.next.season) + ' E' + esc(s.next.episode) + '</b> · ' + esc(s.next.title);
        hintEl.hidden = false;
      } else {
        hintEl.hidden = true;
      }
      document.title = (s.showTitle || s.title || '') + ' — Parkarr';
    } else {
      titleEl.textContent = s.title;
      subEl.textContent = 'Movie' + (s.year ? ' · ' + s.year : '') + (s.duration ? ' · ' + fmtRuntime(s.duration) : '');
      hintEl.hidden = true;
      document.title = (s.title || '') + ' — Parkarr';
    }
  }

  function updateNextButton(s) {
    const btn = $('#pl-next');
    const has = !!(s && s.next);
    btn.disabled = !has;
    if (has) btn.setAttribute('aria-label', 'Next episode: S' + s.next.season + ' E' + s.next.episode + ' \u2014 ' + s.next.title);
    else btn.setAttribute('aria-label', 'No next episode');
  }

  function playerDurationSec() {
    const p = state.player;
    if (!p) return 0;
    if (p.session && p.session.duration) return p.session.duration / 1000;
    if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) return videoEl.duration;
    return 0;
  }

  function playerAbsTime() {
    const p = state.player;
    if (!p) return 0;
    const ct = Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0;
    if (p.mode === 'direct') {
      if (!p.metaReady) return (p.session && p.session.offset ? p.session.offset : 0) / 1000;
      return ct;
    }
    return (p.baseSec || 0) + ct;
  }

  function updateBufferUi() {
    const p = state.player;
    if (!p) return;
    const dur = playerDurationSec();
    if (!dur || !videoEl.buffered || videoEl.buffered.length === 0) return;
    const end = videoEl.buffered.end(videoEl.buffered.length - 1);
    const absEnd = p.mode === 'direct' ? end : (p.baseSec || 0) + end;
    const pct = Math.max(0, Math.min(1, absEnd / dur));
    $('#pl-buffer').style.width = (pct * 100).toFixed(2) + '%';
  }

  function updateProgressUi() {
    const p = state.player;
    if (!p) return;
    const dur = playerDurationSec();
    let cur = playerAbsTime();
    if (p.scrub != null && dur > 0) cur = p.scrub * dur;
    cur = Math.max(0, Math.min(cur, dur || cur));
    const pct = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
    $('#pl-fill').style.width = (pct * 100).toFixed(2) + '%';
    $('#pl-thumb').style.left = (pct * 100).toFixed(2) + '%';
    $('#pl-progress').setAttribute('aria-valuenow', String(Math.round(pct * 100)));
    $('#pl-time-cur').textContent = fmtClock(cur);
    $('#pl-time-dur').textContent = fmtClock(dur);
    $('#pl-remaining').textContent = dur > 0 ? fmtClock(Math.max(0, dur - cur)) + ' left' : '';
    updateBufferUi();
  }

  function startTimelineLoop() {
    const p = state.player;
    if (!p) return;
    clearInterval(p.timelineTimer);
    p.timelineTimer = setInterval(() => {
      if (state.player === p && !p.closed && p.playing) reportTimeline('playing');
    }, 10000);
  }

  function reportTimeline(stateName, opts) {
    opts = opts || {};
    const p = state.player;
    if (!p || !p.session) return;
    if (state.demoMode || p.session.demo) return;
    const dur = playerDurationSec();
    if (!dur || dur <= 0) return;
    const now = Date.now();
    if (stateName === 'playing' && !opts.beacon && now - p.lastReport < 1500) return;
    p.lastReport = now;
    const t = Math.max(0, Math.min(playerAbsTime(), dur));
    const payload = JSON.stringify({
      ratingKey: p.session.ratingKey,
      state: stateName,
      time: Math.round(t * 10) / 10,
      duration: Math.round(dur * 10) / 10,
      sessionId: p.session.sessionId
    });
    const url = apiUrl('/api/timeline');
    try {
      if (opts.beacon && navigator.sendBeacon) {
        const ok = navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
        if (ok) return;
      }
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
    } catch (err) {}
  }

  function stopSession(sessionId) {
    if (!sessionId) return;
    try {
      fetch(apiUrl('/api/stop'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
        keepalive: true
      }).catch(() => {});
    } catch (err) {}
  }

  function showControls(autoHide) {
    const p = state.player;
    if (!p) return;
    p.controlsVisible = true;
    playerEl.classList.remove('controls-hidden');
    playerEl.classList.remove('cursor-none');
    clearTimeout(p.hideTimer);
    if (autoHide !== false && p.playing && p.scrub == null && $('#player-error').hidden && $('#player-upnext').hidden) {
      p.hideTimer = setTimeout(() => { hideControls(); }, 4000);
    }
  }

  function hideControls() {
    const p = state.player;
    if (!p) return;
    p.controlsVisible = false;
    playerEl.classList.add('controls-hidden');
    playerEl.classList.add('cursor-none');
  }

  function togglePlay() {
    const p = state.player;
    if (!p || p.loadingSession) return;
    if (videoEl.paused || videoEl.ended) {
      hideUpNext();
      attemptPlay();
      showControls(true);
    } else {
      try { videoEl.pause(); } catch (err) {}
    }
  }

  function skipBy(delta) {
    const p = state.player;
    if (!p || !p.session) return;
    seekTo(playerAbsTime() + delta);
  }

  async function seekTo(targetSec) {
    const p = state.player;
    if (!p || !p.session) return;
    const dur = playerDurationSec();
    const target = Math.max(0, Math.min(targetSec, Math.max(0, dur - 0.5)));
    hideUpNext();
    if (p.mode === 'direct') {
      try { videoEl.currentTime = target; } catch (err) {}
      updateProgressUi();
      reportTimeline(videoEl.paused ? 'paused' : 'playing');
      showControls(true);
      return;
    }
    const s = p.session;
    const mode = s.mode === 'hls' ? 'hls' : undefined;
    await startPlayback(s.ratingKey, { offsetMs: Math.round(target * 1000), mode, seeking: true, resetErrors: true, keepChrome: true });
  }

  function playNext() {
    const p = state.player;
    if (!p || !p.session || !p.session.next) return;
    hideUpNext();
    go('#play/' + p.session.next.ratingKey);
  }

  async function replay() {
    const p = state.player;
    if (!p || !p.session) return;
    hideUpNext();
    await seekTo(0);
    attemptPlay();
    showControls(true);
  }

  async function retryPlayback() {
    const p = state.player;
    if (!p) return;
    hidePlayerError();
    p.errorCount = 0;
    p.triedDirect = false;
    await startPlayback(p.ratingKey, { resetErrors: true });
  }

  function exitPlayer() {
    const cfg = state.config || {};
    go(state.returnHash || (cfg.configured ? '#home' : '#setup'));
  }

  function closePlayer(opts) {
    opts = opts || {};
    const p = state.player;
    if (!p) return;
    if (p.closed) {
      state.player = null;
      playerEl.hidden = true;
      return;
    }
    if (!opts.silent && p.session) {
      reportTimeline('stopped', { beacon: true });
      if (p.session.sessionId && !p.session.demo) stopSession(p.session.sessionId);
    }
    p.closed = true;
    clearInterval(p.timelineTimer);
    clearTimeout(p.loadWatchdog);
    cleanupMedia();
    playerEl.hidden = true;
    playerEl.classList.remove('controls-hidden', 'cursor-none');
    document.body.classList.remove('player-open');
    document.title = 'Parkarr';
    state.player = null;
  }

  function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        if (document.exitFullscreen) document.exitFullscreen();
        return;
      }
      const req = playerEl.requestFullscreen || playerEl.webkitRequestFullscreen;
      if (req) {
        const r = req.call(playerEl);
        if (r && typeof r.catch === 'function') r.catch(() => tryNativeFullscreen());
      } else {
        tryNativeFullscreen();
      }
    } catch (err) {
      tryNativeFullscreen();
    }
  }

  function tryNativeFullscreen() {
    try { if (videoEl.webkitEnterFullscreen) videoEl.webkitEnterFullscreen(); } catch (err) {}
  }

  function handleMediaError(origin, data) {
    const p = state.player;
    if (!p || p.closed) return;
    p.errorCount = (p.errorCount || 0) + 1;
    const s = p.session;
    const tMs = Math.round(playerAbsTime() * 1000);
    console.warn('[parkarr] media error', origin, (data && (data.type || data.reason || data.details)) || '', 'attempt', p.errorCount);
    if (!s || p.errorCount > 3 || p.loadingSession) {
      showPlayerError(origin === 'demo' ? 'demo' : 'playback');
      return;
    }
    if (origin === 'direct') {
      startPlayback(p.ratingKey, { offsetMs: tMs, mode: 'hls', reason: 'fallback', resetErrors: false, keepChrome: true });
      return;
    }
    if (origin === 'hls') {
      if (s.directAvailable && !p.triedDirect) {
        p.triedDirect = true;
        startPlayback(p.ratingKey, { offsetMs: tMs, mode: 'direct', reason: 'fallback', resetErrors: false, keepChrome: true });
        return;
      }
      startPlayback(p.ratingKey, { offsetMs: tMs, mode: 'hls', reason: 'restart', resetErrors: false, keepChrome: true });
      return;
    }
    showPlayerError('demo');
  }

  function showEndedPanel() {
    const p = state.player;
    if (!p || !p.session) return;
    const s = p.session;
    const el = $('#player-upnext');
    if (s.next) {
      const n = s.next;
      el.innerHTML = '<div class="overlay-card">' +
        '<div class="upnext-kicker">Up next</div>' +
        '<div class="upnext-thumb"><img src="' + thumbUrl(n, 'wide', 680, 382) + '" alt=""></div>' +
        '<h2>' + esc(n.showTitle || '') + (n.season != null ? ' · S' + esc(n.season) + ' E' + esc(n.episode) : '') + '</h2>' +
        '<p>' + esc(n.title) + (n.duration ? ' · ' + fmtRuntime(n.duration) : '') + '</p>' +
        '<div class="overlay-actions">' +
          '<button class="btn primary xl" type="button" data-focusable data-default-focus data-action="player-next">' + ICON.play + '<span>Play next episode</span></button>' +
          '<button class="btn xl" type="button" data-focusable data-action="player-replay">' + ICON.refresh + '<span>Replay</span></button>' +
          '<button class="btn xl" type="button" data-focusable data-action="player-back">' + ICON.back + '<span>Back</span></button>' +
        '</div>' +
      '</div>';
    } else {
      el.innerHTML = '<div class="overlay-card">' +
        '<div class="overlay-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></div>' +
        '<h2>Finished</h2>' +
        '<p>' + esc(s.showTitle || s.title) + (s.type === 'episode' ? ' · S' + esc(s.season) + ' E' + esc(s.episode) : '') + '</p>' +
        '<div class="overlay-actions">' +
          '<button class="btn primary xl" type="button" data-focusable data-default-focus data-action="player-replay">' + ICON.refresh + '<span>Replay</span></button>' +
          '<button class="btn xl" type="button" data-focusable data-action="player-back">' + ICON.back + '<span>Back</span></button>' +
        '</div>' +
      '</div>';
    }
    el.hidden = false;
    clearTimeout(p.hideTimer);
    p.controlsVisible = false;
    playerEl.classList.add('controls-hidden');
    const b = el.querySelector('[data-default-focus]');
    if (b) { try { b.focus({ preventScroll: true }); } catch (err) {} }
  }

  /* Video element events (persistent listeners) */

  videoEl.addEventListener('playing', () => {
    const p = state.player;
    if (!p || p.closed) return;
    p.playing = true;
    p.switching = false;
    hideBuffering();
    hideLoading();
    updateToggleButton(true);
    updateProgressUi();
    showControls(true);
    reportTimeline('playing');
  });

  videoEl.addEventListener('pause', () => {
    const p = state.player;
    if (!p || p.closed || p.switching) return;
    if (videoEl.ended) return;
    p.playing = false;
    updateToggleButton(false);
    showControls(false);
    reportTimeline('paused');
  });

  videoEl.addEventListener('waiting', () => {
    const p = state.player;
    if (!p || p.closed) return;
    if ($('#player-loading').hidden) $('#player-buffering').hidden = false;
  });

  videoEl.addEventListener('canplay', () => hideBuffering());
  videoEl.addEventListener('playing', () => hideBuffering());
  videoEl.addEventListener('progress', () => updateBufferUi());

  videoEl.addEventListener('timeupdate', () => {
    const p = state.player;
    if (!p || p.closed) return;
    updateProgressUi();
    if (p.mode !== 'direct' && p.playing && p.session) {
      const dur = playerDurationSec();
      if (dur > 0 && playerAbsTime() >= dur - 0.25 && $('#player-upnext').hidden) {
        onVideoEnded();
      }
    }
  });

  videoEl.addEventListener('ended', onVideoEnded);

  function onVideoEnded() {
    const p = state.player;
    if (!p || p.closed) return;
    p.playing = false;
    updateToggleButton(false);
    reportTimeline('stopped');
    showEndedPanel();
  }

  /* Progress bar scrubbing */

  function initScrub() {
    const wrap = $('#pl-progress');
    if (!wrap) return;
    const ratioFromEvent = (e) => {
      const r = wrap.getBoundingClientRect();
      return Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    };
    wrap.addEventListener('pointerdown', (e) => {
      const p = state.player;
      if (!p || !p.session || p.loadingSession) return;
      e.preventDefault();
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
      p.scrub = ratioFromEvent(e);
      clearTimeout(p.hideTimer);
      updateProgressUi();
    });
    wrap.addEventListener('pointermove', (e) => {
      const p = state.player;
      if (!p || p.scrub == null) return;
      p.scrub = ratioFromEvent(e);
      updateProgressUi();
    });
    const finish = () => {
      const p = state.player;
      if (!p || p.scrub == null) return;
      const ratio = p.scrub;
      p.scrub = null;
      seekTo(ratio * playerDurationSec());
    };
    wrap.addEventListener('pointerup', finish);
    wrap.addEventListener('pointercancel', () => {
      const p = state.player;
      if (p) { p.scrub = null; updateProgressUi(); showControls(true); }
    });
    wrap.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); skipBy(-10); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); skipBy(10); }
      else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); seekTo(0); }
    });
  }

  /* Player tap & pointer activity */

  function initPlayerChrome() {
    const tap = $('#player-tap');
    if (tap) {
      tap.addEventListener('click', () => {
        const p = state.player;
        if (!p) return;
        if (p.controlsVisible) {
          if (p.playing && p.scrub == null) hideControls();
          else showControls(false);
        } else {
          showControls(true);
        }
      });
    }
    playerEl.addEventListener('pointermove', () => {
      const p = state.player;
      if (p && p.controlsVisible && p.playing && p.scrub == null) showControls(true);
    });
    document.addEventListener('fullscreenchange', updateFullscreenLabel);
    document.addEventListener('webkitfullscreenchange', updateFullscreenLabel);
    window.addEventListener('pagehide', () => {
      const p = state.player;
      if (p && p.session && !p.closed) reportTimeline('stopped', { beacon: true });
    });
    document.addEventListener('visibilitychange', () => {
      const p = state.player;
      if (document.hidden && p && p.playing) {
        try { videoEl.pause(); } catch (err) {}
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Keyboard / D-pad focus navigation                                   */
  /* ------------------------------------------------------------------ */

  function isTypingTarget(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function scrollFocused(el) {
    const scroller = el.closest('.row-scroller');
    if (scroller) {
      const sr = scroller.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      if (er.left < sr.left + 8 || er.right > sr.right - 8) {
        el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
      return;
    }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function moveFocus(dir) {
    const root = state.sheet ? sheetEl : document;
    const els = $$('[data-focusable]', root).filter((el) => !el.disabled && el.getClientRects().length > 0);
    if (!els.length) return false;
    const cur = document.activeElement && els.indexOf(document.activeElement) !== -1 ? document.activeElement : null;
    if (!cur) {
      const first = els.find((el) => el.hasAttribute('data-default-focus')) || els[0];
      try { first.focus({ preventScroll: true }); } catch (err) {}
      scrollFocused(first);
      return true;
    }
    const r = cur.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let best = null;
    let bestScore = Infinity;
    for (const el of els) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      const ex = b.left + b.width / 2;
      const ey = b.top + b.height / 2;
      if (ey < 4 || ey > window.innerHeight - 4) continue;
      const dx = ex - cx;
      const dy = ey - cy;
      let primary;
      let perp;
      if (dir === 'left') { if (dx > -8) continue; primary = -dx; perp = Math.abs(dy); }
      else if (dir === 'right') { if (dx < 8) continue; primary = dx; perp = Math.abs(dy); }
      else if (dir === 'up') { if (dy > -8) continue; primary = -dy; perp = Math.abs(dx); }
      else { if (dy < 8) continue; primary = dy; perp = Math.abs(dx); }
      const score = primary + perp * 3;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (!best) return false;
    try { best.focus({ preventScroll: true }); } catch (err) {}
    scrollFocused(best);
    return true;
  }

  document.addEventListener('keydown', (e) => {
    const p = state.player;
    if (p && !p.closed) {
      const key = e.key;
      if (key === ' ' || key === 'k' || key === 'K') { e.preventDefault(); togglePlay(); }
      else if (key === 'ArrowLeft') { e.preventDefault(); skipBy(-15); }
      else if (key === 'ArrowRight') { e.preventDefault(); skipBy(30); }
      else if (key === 'ArrowUp' || key === 'ArrowDown') { e.preventDefault(); showControls(true); }
      else if (key === 'Escape') { e.preventDefault(); exitPlayer(); }
      else if (key === 'f' || key === 'F') { e.preventDefault(); toggleFullscreen(); }
      else if (key === 'n' || key === 'N') { e.preventDefault(); playNext(); }
      else if (key === 'm' || key === 'M') { e.preventDefault(); videoEl.muted = !videoEl.muted; }
      return;
    }
    if (e.key === 'Escape') {
      if (state.sheet) { e.preventDefault(); closeSheetNav(); }
      return;
    }
    const dirs = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    if (dirs[e.key] && !isTypingTarget(e.target)) {
      if (moveFocus(dirs[e.key])) e.preventDefault();
    }
  });

  /* ------------------------------------------------------------------ */
  /* Delegated events                                                    */
  /* ------------------------------------------------------------------ */

  document.addEventListener('click', (e) => {
    const el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    const action = el.dataset.action;
    if (el.tagName === 'A') return; // anchors navigate normally (plex.tv/link)
    switch (action) {
      case 'tab': {
        const v = el.dataset.view;
        if (v === 'search') state.focusSearch = true;
        go('#' + v);
        break;
      }
      case 'open': go('#item/' + el.dataset.key); break;
      case 'play': go('#play/' + el.dataset.key); break;
      case 'play-key': go('#play/' + el.dataset.key); break;
      case 'scroll-row': {
        const sec = el.closest('.row-section');
        const sc = sec && sec.querySelector('.row-scroller');
        if (sc) sc.scrollBy({ left: (Number(el.dataset.dir) || 1) * Math.max(260, sc.clientWidth * 0.78), behavior: 'smooth' });
        break;
      }
      case 'retry-hubs': loadHubs(true); break;
      case 'goto-setup': go('#setup'); break;
      case 'sheet-close': closeSheetNav(); break;
      case 'select-season': selectSeason(el.dataset.key); break;
      case 'player-back': exitPlayer(); break;
      case 'player-toggle': togglePlay(); break;
      case 'player-skip': skipBy(Number(el.dataset.delta) || 0); break;
      case 'player-next': playNext(); break;
      case 'player-fullscreen': toggleFullscreen(); break;
      case 'player-retry': retryPlayback(); break;
      case 'player-replay': replay(); break;
      case 'pin-start': startPin(); break;
      case 'pin-cancel': cancelPin(); break;
      case 'logout': doLogout(); break;
      case 'toggle-demo': toggleDemoPreview(); break;
      default: break;
    }
  });

  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!form) return;
    if (form.id === 'search-form') {
      e.preventDefault();
      const input = $('#search-input');
      state.searchQuery = input ? input.value : '';
      clearTimeout(state.searchDebounce);
      doSearch(state.searchQuery);
      if (input) input.blur();
    } else if (form.id === 'manual-form') {
      e.preventDefault();
      submitManualSetup();
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'search-input') {
      state.searchQuery = t.value;
      clearTimeout(state.searchDebounce);
      state.searchDebounce = setTimeout(() => doSearch(state.searchQuery), 420);
    } else if (t.id === 'setup-url') {
      setupState().url = t.value;
    } else if (t.id === 'setup-token') {
      setupState().token = t.value;
    }
  });

  /* Broken images → reveal the initial-letter fallback underneath */
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG') t.classList.add('img-error');
  }, true);

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */

  async function boot() {
    const params = new URLSearchParams(location.search);
    state.demoPreview = params.get('demo') === '1';
    initScrub();
    initPlayerChrome();
    await refreshConfig();
    window.addEventListener('hashchange', applyRoute);
    applyRoute();
  }

  boot();
})();
