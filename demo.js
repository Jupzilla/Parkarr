'use strict';
/*
 * PlexCar demo catalogue.
 *
 * This module is ONLY used for local visual previews / screenshots (DEMO_MODE=1
 * or ?demo=1). It never talks to Plex and contains no real library data — just
 * a handful of sample movies and episodes plus generated SVG artwork.
 */

const SERVER_NAME = 'TMD';
const CLIP_SECONDS = 40;
const MIN = 60000;

const MOVIES = [
  {
    key: 'demo-mv-1', title: 'Avengers: Doomsday', year: 2026, duration: 162 * MIN,
    contentRating: 'PG-13', genres: ['Action', 'Sci-Fi', 'Adventure'], addedAt: 1798400000,
    summary: "The Avengers assemble once more when Doctor Doom's multiverse plan threatens every world they have ever fought for.",
    viewOffset: 47 * MIN + 30000, viewCount: 0,
    palette: { a: '#40102f', b: '#08050e', glow: '#ff4d6d', motif: 'rings' }
  },
  {
    key: 'demo-mv-2', title: 'Dune: Part Two', year: 2024, duration: 166 * MIN,
    contentRating: 'PG-13', genres: ['Sci-Fi', 'Adventure'], addedAt: 1798390000,
    summary: 'Paul Atreides unites with the Fremen and walks a path of revenge against the House that destroyed his family.',
    viewOffset: 0, viewCount: 0,
    palette: { a: '#7a3d12', b: '#120a06', glow: '#ffb35c', motif: 'sun' }
  },
  {
    key: 'demo-mv-3', title: 'Spider-Man: Across the Spider-Verse', year: 2023, duration: 140 * MIN,
    contentRating: 'PG', genres: ['Animation', 'Action', 'Adventure'], addedAt: 1798380000,
    summary: 'Miles Morales is thrown across the multiverse and clashes with a team of Spider-People over how to handle a new threat.',
    viewOffset: 0, viewCount: 0,
    palette: { a: '#2b1470', b: '#070b24', glow: '#ff3d8b', motif: 'orbit' }
  },
  {
    key: 'demo-mv-4', title: 'The Batman', year: 2022, duration: 176 * MIN,
    contentRating: 'PG-13', genres: ['Crime', 'Mystery'], addedAt: 1798370000,
    summary: 'Two years into his war on crime, Batman follows a trail of cryptic clues left by a sadistic killer in Gotham.',
    viewOffset: 0, viewCount: 0,
    palette: { a: '#4a1212', b: '#090607', glow: '#ff3b3b', motif: 'bars' }
  },
  {
    key: 'demo-mv-5', title: 'Inception', year: 2010, duration: 148 * MIN,
    contentRating: 'PG-13', genres: ['Sci-Fi', 'Thriller'], addedAt: 1798360000,
    summary: 'A thief who steals secrets from dreams is offered one last job: plant an idea in the mind of a target.',
    viewOffset: 0, viewCount: 0,
    palette: { a: '#173a4f', b: '#050b10', glow: '#6fd3ff', motif: 'grid' }
  },
  {
    key: 'demo-mv-6', title: 'Back to the Future', year: 1985, duration: 116 * MIN,
    contentRating: 'PG', genres: ['Adventure', 'Comedy'], addedAt: 1798340000,
    summary: 'Teenager Marty McFly is accidentally sent thirty years into the past in a time-travelling DeLorean.',
    viewOffset: 0, viewCount: 0,
    palette: { a: '#5a2a0a', b: '#0b0704', glow: '#ffd23f', motif: 'sun' }
  },
  {
    key: 'demo-mv-7', title: 'The Grand Budapest Hotel', year: 2014, duration: 99 * MIN,
    contentRating: 'R', genres: ['Comedy', 'Adventure'], addedAt: 1798330000,
    summary: 'A legendary concierge and his lobby boy get caught up in the theft of a priceless painting.',
    viewOffset: 0, viewCount: 0,
    palette: { a: '#7a2f4a', b: '#170a12', glow: '#ffb6c9', motif: 'peaks' }
  }
];

const SHOWS = [
  {
    key: 'demo-sh-1', title: 'The Last of Us', year: 2023, contentRating: 'TV-MA',
    genres: ['Drama', 'Sci-Fi'], addedAt: 1798350000,
    summary: 'Twenty years after a fungal outbreak, a hardened survivor escorts a teenage girl across a ruined America.',
    palette: { a: '#0f3a2c', b: '#04100b', glow: '#6fe3a6', motif: 'peaks' },
    seasons: [
      {
        index: 1, episodes: [
          { key: 'demo-ep-101', title: "When You're Lost in the Darkness", duration: 81 * MIN, watched: true, summary: 'The world changes forever as the outbreak begins and Joel loses everything.' },
          { key: 'demo-ep-102', title: 'Infected', duration: 53 * MIN, watched: true, summary: 'Joel and Tess take a dangerous job that leads them to a quarantined zone.' },
          { key: 'demo-ep-103', title: 'Long, Long Time', duration: 76 * MIN, viewOffset: 29 * MIN, summary: 'A stranger opens his home and his heart in a story of survival and unexpected love.' },
          { key: 'demo-ep-104', title: 'Please Hold to My Hand', duration: 46 * MIN, summary: 'Joel and Ellie push west on foot and run into trouble in Kansas City.' },
          { key: 'demo-ep-105', title: 'Endure and Survive', duration: 56 * MIN, summary: 'An alliance forms as the pair fights for a way out of the city.' }
        ]
      }
    ]
  },
  {
    key: 'demo-sh-2', title: 'Severance', year: 2022, contentRating: 'TV-MA',
    genres: ['Sci-Fi', 'Thriller'], addedAt: 1798345000,
    summary: 'Mark leads a team at Lumon Industries whose employees have undergone a procedure that splits their work memories from their personal lives.',
    palette: { a: '#0e3a55', b: '#04101a', glow: '#4fd8ff', motif: 'grid' },
    seasons: [
      {
        index: 1, episodes: [
          { key: 'demo-ep-201', title: 'Good News About Hell', duration: 57 * MIN, watched: true, summary: 'Mark is promoted to a new department and meets a new colleague who cannot remember her own name.' },
          { key: 'demo-ep-202', title: 'Half Loop', duration: 52 * MIN, watched: true, summary: 'The team starts asking questions about what happens to them when they leave.' },
          { key: 'demo-ep-203', title: 'In Perpetuity', duration: 54 * MIN, watched: true, summary: 'Petey reaches out with a warning, and a book turns up in the office.' }
        ]
      },
      {
        index: 2, episodes: [
          { key: 'demo-ep-211', title: 'Hello, Ms. Cobel', duration: 52 * MIN, viewOffset: 37 * MIN, summary: 'Mark returns to Lumon and discovers that things on the severed floor have changed.' },
          { key: 'demo-ep-212', title: 'Goodbye, Mrs. Selvig', duration: 50 * MIN, summary: 'The consequences of the overtime contingency ripple out to both sides of Mark\'s life.' }
        ]
      }
    ]
  },
  {
    key: 'demo-sh-3', title: 'Andor', year: 2022, contentRating: 'TV-14',
    genres: ['Sci-Fi', 'Drama'], addedAt: 1798340000,
    summary: "Cassian Andor's journey turns a cynical thief into a reluctant rebel in the early days of the fight against the Empire.",
    palette: { a: '#5e2a12', b: '#0a0710', glow: '#ffa14a', motif: 'orbit' },
    seasons: [
      {
        index: 1, episodes: [
          { key: 'demo-ep-301', title: 'Kassa', duration: 43 * MIN, watched: true, summary: 'Cassian searches for his sister and runs into trouble in the industrial city of Morlana One.' },
          { key: 'demo-ep-302', title: 'That Would Be Me', duration: 40 * MIN, watched: true, summary: 'A quiet withdrawal on Ferrix draws the attention of a Security Inspector.' },
          { key: 'demo-ep-303', title: 'Reckoning', duration: 42 * MIN, watched: true, summary: 'Luthen Rael makes Cassian an offer he cannot easily refuse.' },
          { key: 'demo-ep-304', title: 'Aldhani', duration: 47 * MIN, watched: true, summary: 'Cassian joins a rebel crew on a remote outpost with a score to settle.' },
          { key: 'demo-ep-305', title: 'The Axe Forgets', duration: 44 * MIN, watched: true, summary: 'Trust is in short supply as the plan takes shape.' },
          { key: 'demo-ep-306', title: 'The Eye', duration: 51 * MIN, viewOffset: 29 * MIN + 40000, summary: 'The mission reaches its dangerous, dazzling climax.' },
          { key: 'demo-ep-307', title: 'Announcement', duration: 48 * MIN, summary: 'The Empire responds, and the fallout reaches Coruscant.' }
        ]
      }
    ]
  },
  {
    key: 'demo-sh-4', title: 'Breaking Bad', year: 2008, contentRating: 'TV-MA',
    genres: ['Crime', 'Drama'], addedAt: 1798335000,
    summary: 'A high-school chemistry teacher diagnosed with cancer teams with a former student to cook and sell meth.',
    palette: { a: '#1e3d17', b: '#060d05', glow: '#c6e84b', motif: 'bars' },
    seasons: [
      {
        index: 1, episodes: [
          { key: 'demo-ep-401', title: 'Pilot', duration: 58 * MIN, viewOffset: 7 * MIN, summary: 'Walter White gets a devastating diagnosis and decides to cook meth with a former student.' },
          { key: 'demo-ep-402', title: "Cat's in the Bag...", duration: 48 * MIN, summary: "Walt and Jesse have a problem in the RV and a decision to make." },
          { key: 'demo-ep-403', title: "...And the Bag's in the River", duration: 48 * MIN, summary: 'Walt wrestles with what comes next while Jesse tries to clean up.' }
        ]
      }
    ]
  },
  {
    key: 'demo-sh-5', title: 'Chernobyl', year: 2019, contentRating: 'TV-MA',
    genres: ['Drama', 'History'], addedAt: 1798330000,
    summary: 'The story of the 1986 nuclear accident and the people who sacrificed everything to contain it.',
    palette: { a: '#403d24', b: '#0b0b07', glow: '#ffd36b', motif: 'rings' },
    seasons: [
      {
        index: 1, episodes: [
          { key: 'demo-ep-501', title: '1:23:45', duration: 65 * MIN, summary: 'A reactor explodes at the Chernobyl nuclear power plant.' },
          { key: 'demo-ep-502', title: 'Please Remain Calm', duration: 65 * MIN, summary: 'The scale of the disaster starts to become clear.' },
          { key: 'demo-ep-503', title: 'Open Wide, O Earth', duration: 60 * MIN, summary: 'Miners are brought in to dig beneath the reactor.' },
          { key: 'demo-ep-504', title: 'The Happiness of All Mankind', duration: 60 * MIN, summary: 'Liquidators clear the rooftops above the core.' },
          { key: 'demo-ep-505', title: 'Vichnaya Pamyat', duration: 72 * MIN, summary: 'The truth comes out in court.' }
        ]
      }
    ]
  },
  {
    key: 'demo-sh-6', title: 'The Bear', year: 2022, contentRating: 'TV-MA',
    genres: ['Comedy', 'Drama'], addedAt: 1798325000,
    summary: "A young chef returns home to run his family's chaotic sandwich shop after a tragedy.",
    palette: { a: '#16335f', b: '#060b14', glow: '#ff7a54', motif: 'bars' },
    seasons: [
      {
        index: 1, episodes: [
          { key: 'demo-ep-601', title: 'System', duration: 20 * MIN, summary: 'Carmy tries to bring order to a kitchen that does not want it.' },
          { key: 'demo-ep-602', title: 'Hands', duration: 27 * MIN, summary: 'A new hire learns the ropes the hard way.' },
          { key: 'demo-ep-603', title: 'Brigade', duration: 24 * MIN, summary: 'The team pulls together for a busy night.' }
        ]
      }
    ]
  },
  {
    key: 'demo-sh-7', title: 'Doctor Who', year: 2005, contentRating: 'TV-PG',
    genres: ['Sci-Fi', 'Adventure'], addedAt: 1798320000,
    summary: 'The Doctor, a mysterious traveller in time and space, battles monsters and saves worlds with a rotating cast of companions.',
    palette: { a: '#11275e', b: '#040814', glow: '#5cb3ff', motif: 'orbit' },
    seasons: [
      {
        index: 1, episodes: [
          { key: 'demo-ep-701', title: 'Rose', duration: 45 * MIN, summary: 'A London shop assistant meets a strange man called the Doctor.' },
          { key: 'demo-ep-702', title: 'The End of the World', duration: 45 * MIN, summary: 'The Doctor takes Rose five billion years into the future.' }
        ]
      }
    ]
  }
];

// Continue Watching order (most recent first)
const CONTINUE = ['demo-ep-103', 'demo-mv-1', 'demo-ep-211', 'demo-ep-306', 'demo-ep-401'];

/* ---------- index ---------- */

const movieByKey = new Map();
const showByKey = new Map();
const seasonByKey = new Map();
const episodeByKey = new Map();

for (const m of MOVIES) movieByKey.set(m.key, m);
for (const s of SHOWS) {
  showByKey.set(s.key, s);
  for (const season of s.seasons) {
    const seasonKey = `${s.key}-s${season.index}`;
    season.key = seasonKey;
    seasonByKey.set(seasonKey, { show: s, season });
    season.episodes.forEach((ep, ei) => {
      episodeByKey.set(ep.key, { ep, show: s, season, epIndex: ei });
    });
  }
}

/* ---------- normalizers (same shape as the real Plex API responses) ---------- */

function trimSummary(text) {
  const t = String(text || '');
  return t.length > 220 ? t.slice(0, 217) + '…' : t;
}

function trim(item) {
  return { ...item, summary: trimSummary(item.summary) };
}

function normMovie(m) {
  return {
    ratingKey: m.key, key: `/library/metadata/${m.key}`, type: 'movie', title: m.title,
    showTitle: null, showRatingKey: null, seasonRatingKey: null, season: null, episode: null,
    year: m.year, thumb: `/library/metadata/${m.key}/thumb`, parentThumb: null,
    grandparentThumb: null, art: `/library/metadata/${m.key}/art`, duration: m.duration,
    viewOffset: m.viewOffset || 0, viewCount: m.viewCount || 0, addedAt: m.addedAt,
    summary: m.summary, contentRating: m.contentRating, rating: 7.9, genres: m.genres.slice(),
    leafCount: null, viewedLeafCount: null, index: null, parentIndex: null
  };
}

function normEpisode(rec) {
  const { ep, show, season, epIndex } = rec;
  const seasonKey = `${show.key}-s${season.index}`;
  return {
    ratingKey: ep.key, key: `/library/metadata/${ep.key}`, type: 'episode', title: ep.title,
    showTitle: show.title, showRatingKey: show.key, seasonRatingKey: seasonKey,
    season: season.index, episode: epIndex + 1, year: show.year,
    thumb: `/library/metadata/${ep.key}/thumb`, parentThumb: `/library/metadata/${show.key}/thumb`,
    grandparentThumb: `/library/metadata/${show.key}/thumb`, art: `/library/metadata/${ep.key}/art`,
    duration: ep.duration, viewOffset: ep.viewOffset || 0, viewCount: ep.watched ? 1 : 0,
    addedAt: show.addedAt, summary: ep.summary, contentRating: show.contentRating,
    rating: 8.4, genres: show.genres.slice(), leafCount: null, viewedLeafCount: null,
    index: epIndex + 1, parentIndex: season.index
  };
}

function normShow(s) {
  let total = 0; let watched = 0;
  for (const season of s.seasons) for (const ep of season.episodes) { total++; if (ep.watched) watched++; }
  return {
    ratingKey: s.key, key: `/library/metadata/${s.key}`, type: 'show', title: s.title,
    showTitle: null, showRatingKey: null, seasonRatingKey: null, season: null, episode: null,
    year: s.year, thumb: `/library/metadata/${s.key}/thumb`, parentThumb: null,
    grandparentThumb: null, art: `/library/metadata/${s.key}/art`, duration: null,
    viewOffset: 0, viewCount: watched > 0 ? 1 : 0, addedAt: s.addedAt, summary: s.summary,
    contentRating: s.contentRating, rating: 8.3, genres: s.genres.slice(),
    leafCount: total, viewedLeafCount: watched, index: null, parentIndex: null
  };
}

function normSeason(show, season) {
  const total = season.episodes.length;
  const watched = season.episodes.filter((e) => e.watched).length;
  return {
    ratingKey: season.key, key: `/library/metadata/${season.key}`, type: 'season',
    index: season.index, title: `Season ${season.index}`, showTitle: show.title,
    showRatingKey: show.key, year: show.year, thumb: `/library/metadata/${show.key}/thumb`,
    episodeCount: total, viewedCount: watched, summary: ''
  };
}

function nextEpisodeOf(rec) {
  const { show, season, epIndex } = rec;
  let next = null;
  if (season.episodes[epIndex + 1]) next = { show, season, ep: season.episodes[epIndex + 1], epIndex: epIndex + 1 };
  else {
    const si = show.seasons.indexOf(season);
    const ns = show.seasons[si + 1];
    if (ns && ns.episodes[0]) next = { show, season: ns, ep: ns.episodes[0], epIndex: 0 };
  }
  if (!next) return null;
  return {
    ratingKey: next.ep.key, type: 'episode', title: next.ep.title,
    showTitle: show.title, season: next.season.index, episode: next.epIndex + 1,
    duration: next.ep.duration, thumb: `/library/metadata/${next.ep.key}/thumb`
  };
}

/* ---------- API-shaped responses ---------- */

function hubs() {
  const cw = CONTINUE.map((k) => {
    if (movieByKey.has(k)) return normMovie(movieByKey.get(k));
    const rec = episodeByKey.get(k);
    return rec ? normEpisode(rec) : null;
  }).filter(Boolean).map(trim);
  const movies = MOVIES.slice().sort((a, b) => b.addedAt - a.addedAt).map((m) => trim(normMovie(m)));
  const shows = SHOWS.slice().sort((a, b) => b.addedAt - a.addedAt).map((s) => trim(normShow(s)));
  return {
    ok: true, demo: true, serverName: SERVER_NAME,
    hubs: [
      { id: 'continue', title: 'Continue Watching', kind: 'wide', items: cw },
      { id: 'movies', title: 'Recently Added Movies', kind: 'poster', items: movies },
      { id: 'shows', title: 'Recently Added Shows', kind: 'poster', items: shows }
    ],
    warnings: []
  };
}

function search(q) {
  const needle = String(q || '').trim().toLowerCase();
  const groups = [];
  if (!needle) return { ok: true, demo: true, query: q, groups };
  const has = (...fields) => fields.some((f) => f && String(f).toLowerCase().includes(needle));
  const movies = MOVIES.filter((m) => has(m.title, (m.genres || []).join(' ')));
  const shows = SHOWS.filter((s) => has(s.title, (s.genres || []).join(' ')));
  const eps = [];
  for (const rec of episodeByKey.values()) {
    if (has(rec.ep.title, rec.show.title, rec.show.genres.join(' '))) eps.push(rec);
  }
  eps.sort((a, b) => (b.show.addedAt - a.show.addedAt) || (a.season.index - b.season.index) || (a.epIndex - b.epIndex));
  if (movies.length) groups.push({ type: 'movie', title: 'Movies', items: movies.map((m) => trim(normMovie(m))) });
  if (shows.length) groups.push({ type: 'show', title: 'Shows', items: shows.map((s) => trim(normShow(s))) });
  if (eps.length) groups.push({ type: 'episode', title: 'Episodes', items: eps.slice(0, 24).map((r) => trim(normEpisode(r))) });
  return { ok: true, demo: true, query: q, groups };
}

function metadata(key) {
  if (movieByKey.has(key)) {
    return { ok: true, item: normMovie(movieByKey.get(key)) };
  }
  if (showByKey.has(key)) {
    const s = showByKey.get(key);
    const seasons = s.seasons.map((season) => normSeason(s, season));
    let defKey = null;
    for (const k of CONTINUE) {
      const rec = episodeByKey.get(k);
      if (rec && rec.show.key === key && (rec.ep.viewOffset || 0) > 0) {
        defKey = `${s.key}-s${rec.season.index}`;
        break;
      }
    }
    if (!defKey) {
      const withUnwatched = s.seasons.find((season) => season.episodes.some((e) => !e.watched && e.viewOffset == null));
      const pick = withUnwatched || s.seasons[0];
      defKey = pick ? `${s.key}-s${pick.index}` : null;
    }
    const defRec = s.seasons.find((season) => `${s.key}-s${season.index}` === defKey);
    return {
      ok: true, item: normShow(s), seasons, defaultSeasonKey: defKey,
      episodes: defRec ? defRec.episodes.map((ep) => normEpisode(episodeByKey.get(ep.key))) : []
    };
  }
  if (seasonByKey.has(key)) {
    const { show, season } = seasonByKey.get(key);
    return {
      ok: true, item: normSeason(show, season),
      episodes: season.episodes.map((ep) => normEpisode(episodeByKey.get(ep.key)))
    };
  }
  if (episodeByKey.has(key)) {
    return { ok: true, item: normEpisode(episodeByKey.get(key)) };
  }
  return null;
}

function playInfo(key, offsetParam) {
  let base = null;
  if (movieByKey.has(key)) {
    const n = normMovie(movieByKey.get(key));
    base = { ratingKey: n.ratingKey, type: 'movie', title: n.title, showTitle: null, season: null, episode: null, duration: n.duration, offsetDefault: n.viewOffset, next: null };
  } else if (episodeByKey.has(key)) {
    const rec = episodeByKey.get(key);
    const n = normEpisode(rec);
    base = {
      ratingKey: n.ratingKey, type: 'episode', title: n.title, showTitle: n.showTitle,
      showRatingKey: n.showRatingKey, season: n.season, episode: n.episode,
      duration: n.duration, offsetDefault: n.viewOffset, next: nextEpisodeOf(rec)
    };
  } else {
    return null;
  }
  let offset = base.offsetDefault || 0;
  if (offsetParam != null && offsetParam !== '') {
    const v = parseInt(offsetParam, 10);
    if (Number.isFinite(v)) offset = Math.max(0, v);
  }
  offset = Math.max(0, Math.min(offset, Math.max(0, base.duration - 2000)));
  if (base.duration && offset > base.duration - 15000) offset = 0;
  return {
    ok: true, demo: true, mode: 'demo', ratingKey: base.ratingKey, type: base.type,
    title: base.title, showTitle: base.showTitle, season: base.season, episode: base.episode,
    duration: base.duration, offset, playUrl: '/api/demo/video.mp4?demo=1',
    sessionId: `demo-${base.ratingKey}`, clipSeconds: CLIP_SECONDS, next: base.next
  };
}

/* ---------- generated SVG artwork ---------- */

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const FONT = "font-family=\"'Inter','Helvetica Neue','Liberation Sans',Arial,sans-serif\"";

function wrapText(text, maxChars, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let i = 0;
  while (i < words.length && lines.length < maxLines) {
    let line = words[i++];
    if (line.length > maxChars) line = line.slice(0, Math.max(1, maxChars - 1)) + '…';
    while (i < words.length && (line + ' ' + words[i]).length <= maxChars) { line += ' ' + words[i]; i++; }
    lines.push(line);
  }
  if (i < words.length && lines.length) lines[lines.length - 1] = lines[lines.length - 1] + '…';
  return lines;
}

function motifSvg(type, w, h, pal) {
  const g = pal.glow;
  const b = pal.b;
  const cx = w * 0.68;
  const cy = h * 0.3;
  const m = Math.min(w, h);
  switch (type) {
    case 'sun': {
      const r = m * 0.26;
      return `
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${g}" opacity="0.92"/>
        <g fill="${b}" opacity="0.6">
          <rect x="0" y="${(cy + r * 0.12).toFixed(1)}" width="${w}" height="${(r * 0.07).toFixed(1)}"/>
          <rect x="0" y="${(cy + r * 0.42).toFixed(1)}" width="${w}" height="${(r * 0.12).toFixed(1)}"/>
        </g>
        <path d="M0 ${(h * 0.68).toFixed(1)} C ${(w * 0.25).toFixed(1)} ${(h * 0.58).toFixed(1)}, ${(w * 0.45).toFixed(1)} ${(h * 0.76).toFixed(1)}, ${(w * 0.68).toFixed(1)} ${(h * 0.66).toFixed(1)} S ${(w * 0.9).toFixed(1)} ${(h * 0.62).toFixed(1)}, ${w} ${(h * 0.66).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${b}" opacity="0.72"/>
        <path d="M0 ${(h * 0.82).toFixed(1)} C ${(w * 0.3).toFixed(1)} ${(h * 0.72).toFixed(1)}, ${(w * 0.62).toFixed(1)} ${(h * 0.88).toFixed(1)}, ${w} ${(h * 0.78).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${b}" opacity="0.94"/>
      `;
    }
    case 'peaks':
      return `
        <path d="M0 ${(h * 0.72).toFixed(1)} L ${(w * 0.18).toFixed(1)} ${(h * 0.46).toFixed(1)} L ${(w * 0.33).toFixed(1)} ${(h * 0.6).toFixed(1)} L ${(w * 0.52).toFixed(1)} ${(h * 0.3).toFixed(1)} L ${(w * 0.72).toFixed(1)} ${(h * 0.58).toFixed(1)} L ${(w * 0.86).toFixed(1)} ${(h * 0.44).toFixed(1)} L ${w} ${(h * 0.6).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${g}" opacity="0.22"/>
        <path d="M0 ${(h * 0.84).toFixed(1)} L ${(w * 0.24).toFixed(1)} ${(h * 0.58).toFixed(1)} L ${(w * 0.42).toFixed(1)} ${(h * 0.72).toFixed(1)} L ${(w * 0.64).toFixed(1)} ${(h * 0.5).toFixed(1)} L ${(w * 0.84).toFixed(1)} ${(h * 0.72).toFixed(1)} L ${w} ${(h * 0.62).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${b}" opacity="0.72"/>
        <circle cx="${(w * 0.24).toFixed(1)}" cy="${(h * 0.2).toFixed(1)}" r="${(m * 0.07).toFixed(1)}" fill="${g}" opacity="0.9"/>
      `;
    case 'rings':
      return `
        <g fill="none" stroke="${g}" stroke-width="${Math.max(2, w * 0.012).toFixed(1)}">
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(m * 0.34).toFixed(1)}" opacity="0.55"/>
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(m * 0.25).toFixed(1)}" opacity="0.45"/>
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(m * 0.16).toFixed(1)}" opacity="0.35"/>
        </g>
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(m * 0.075).toFixed(1)}" fill="${g}" opacity="0.95"/>
        <circle cx="${(w * 0.22).toFixed(1)}" cy="${(h * 0.18).toFixed(1)}" r="${Math.max(1.2, m * 0.011).toFixed(1)}" fill="#fff" opacity="0.8"/>
        <circle cx="${(w * 0.84).toFixed(1)}" cy="${(h * 0.5).toFixed(1)}" r="${Math.max(1, m * 0.008).toFixed(1)}" fill="#fff" opacity="0.7"/>
      `;
    case 'grid': {
      const hz = h * 0.42;
      let lines = '';
      for (let i = 0; i < 7; i++) {
        const y = hz + Math.pow(i / 6, 2.1) * (h * 0.5);
        lines += `<line x1="0" y1="${y.toFixed(1)}" x2="${w}" y2="${y.toFixed(1)}"/>`;
      }
      for (let i = -5; i <= 5; i++) {
        const x1 = w * 0.55 + i * w * 0.035;
        const x2 = w * 0.55 + i * w * 0.22;
        lines += `<line x1="${x1.toFixed(1)}" y1="${hz.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${h}"/>`;
      }
      return `<g stroke="${g}" stroke-width="${Math.max(1, w * 0.006).toFixed(1)}" opacity="0.42">${lines}</g>
        <line x1="0" y1="${hz.toFixed(1)}" x2="${w}" y2="${hz.toFixed(1)}" stroke="${g}" stroke-width="${Math.max(2, w * 0.01).toFixed(1)}" opacity="0.8"/>
        <circle cx="${(w * 0.55).toFixed(1)}" cy="${(h * 0.22).toFixed(1)}" r="${(m * 0.09).toFixed(1)}" fill="${g}" opacity="0.9"/>`;
    }
    case 'orbit':
      return `
        <g transform="rotate(-20 ${cx.toFixed(1)} ${cy.toFixed(1)})">
          <ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(m * 0.42).toFixed(1)}" ry="${(m * 0.13).toFixed(1)}" fill="none" stroke="${g}" stroke-width="${Math.max(2, w * 0.012).toFixed(1)}" opacity="0.7"/>
          <ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(m * 0.3).toFixed(1)}" ry="${(m * 0.09).toFixed(1)}" fill="none" stroke="${g}" stroke-width="${Math.max(1.5, w * 0.007).toFixed(1)}" opacity="0.4"/>
        </g>
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(m * 0.115).toFixed(1)}" fill="${g}" opacity="0.95"/>
        <circle cx="${(cx - m * 0.33).toFixed(1)}" cy="${(cy + m * 0.16).toFixed(1)}" r="${(m * 0.03).toFixed(1)}" fill="#fff" opacity="0.85"/>
      `;
    case 'bars':
    default: {
      let out = '';
      for (let i = 0; i < 6; i++) {
        const x = w * (0.12 + i * 0.17);
        out += `<rect x="${x.toFixed(1)}" y="${(-h * 0.1).toFixed(1)}" width="${(w * 0.06).toFixed(1)}" height="${(h * 1.2).toFixed(1)}" fill="${g}" opacity="${(0.08 + (i % 3) * 0.06).toFixed(2)}" transform="skewX(-14)"/>`;
      }
      return out + `<circle cx="${(w * 0.74).toFixed(1)}" cy="${(h * 0.28).toFixed(1)}" r="${(m * 0.16).toFixed(1)}" fill="${g}" opacity="0.28"/>`;
    }
  }
}

function posterArt({ title, kicker, palette }) {
  const W = 300; const H = 450;
  const len = title.length;
  const fs = len > 28 ? 22 : len > 17 ? 26 : 30;
  const maxChars = Math.floor(250 / (fs * 0.56));
  const lines = wrapText(title, maxChars, 4);
  const lineH = fs * 1.1;
  const baseY = H - 32;
  const startY = baseY - (lines.length - 1) * lineH;
  const textEls = lines.map((l, i) => `<text x="22" y="${(startY + i * lineH).toFixed(1)}" font-size="${fs}" font-weight="800" fill="#f7f8fc" ${FONT} letter-spacing="-0.5">${esc(l)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="${palette.a}"/><stop offset="1" stop-color="${palette.b}"/></linearGradient>
    <radialGradient id="gl" cx="0.72" cy="0.24" r="0.72"><stop offset="0" stop-color="${palette.glow}" stop-opacity="0.48"/><stop offset="0.55" stop-color="${palette.glow}" stop-opacity="0.07"/><stop offset="1" stop-color="${palette.glow}" stop-opacity="0"/></radialGradient>
    <linearGradient id="sc" x1="0" y1="0.4" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.86"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#gl)"/>
  ${motifSvg(palette.motif, W, H, palette)}
  <rect y="${(H * 0.4).toFixed(1)}" width="${W}" height="${(H * 0.6).toFixed(1)}" fill="url(#sc)"/>
  <rect x="22" y="30" width="34" height="4" rx="2" fill="${palette.glow}" opacity="0.95"/>
  <text x="22" y="60" font-size="12.5" font-weight="700" fill="${palette.glow}" letter-spacing="1.8" ${FONT}>${esc(kicker)}</text>
  ${textEls}
</svg>`;
}

function wideArt({ title, kicker, palette }) {
  const W = 480; const H = 270;
  const len = title.length;
  const fs = len > 30 ? 21 : 26;
  const maxChars = Math.floor(424 / (fs * 0.56));
  const lines = wrapText(title, maxChars, 2);
  const lineH = fs * 1.12;
  const baseY = H - 22 - (lines.length - 1) * lineH;
  const topY = baseY - (lines.length - 1) * lineH - fs;
  const textEls = lines.map((l, i) => `<text x="24" y="${(baseY + i * lineH).toFixed(1)}" font-size="${fs}" font-weight="800" fill="#f7f8fc" ${FONT} letter-spacing="-0.4">${esc(l)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.5" y2="1"><stop offset="0" stop-color="${palette.a}"/><stop offset="1" stop-color="${palette.b}"/></linearGradient>
    <radialGradient id="gl" cx="0.76" cy="0.28" r="0.72"><stop offset="0" stop-color="${palette.glow}" stop-opacity="0.5"/><stop offset="0.55" stop-color="${palette.glow}" stop-opacity="0.08"/><stop offset="1" stop-color="${palette.glow}" stop-opacity="0"/></radialGradient>
    <linearGradient id="sc" x1="0" y1="0.34" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.86"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#gl)"/>
  ${motifSvg(palette.motif, W, H, palette).trim()}
  <rect y="${(H * 0.34).toFixed(1)}" width="${W}" height="${(H * 0.66).toFixed(1)}" fill="url(#sc)"/>
  <text x="24" y="${topY.toFixed(1)}" font-size="12.5" font-weight="700" fill="${palette.glow}" letter-spacing="1.8" ${FONT}>${esc(kicker)}</text>
  ${textEls}
</svg>`;
}

function artForPath(cleanPath) {
  const m = /^\/library\/metadata\/([^/]+)\/(thumb|art)$/.exec(cleanPath);
  if (!m) return null;
  const key = m[1];
  const variant = m[2];
  if (movieByKey.has(key)) {
    const mv = movieByKey.get(key);
    return variant === 'art'
      ? wideArt({ title: mv.title, kicker: `MOVIE · ${mv.year}`, palette: mv.palette })
      : posterArt({ title: mv.title, kicker: `MOVIE · ${mv.year}`, palette: mv.palette });
  }
  if (showByKey.has(key)) {
    const s = showByKey.get(key);
    return variant === 'art'
      ? wideArt({ title: s.title, kicker: `TV SERIES · ${s.year}`, palette: s.palette })
      : posterArt({ title: s.title, kicker: `TV SERIES · ${s.year}`, palette: s.palette });
  }
  if (episodeByKey.has(key)) {
    const rec = episodeByKey.get(key);
    return wideArt({
      title: rec.ep.title,
      kicker: `${rec.show.title.toUpperCase()} · S${rec.season.index} E${rec.epIndex + 1}`,
      palette: rec.show.palette
    });
  }
  if (seasonByKey.has(key)) {
    const { show } = seasonByKey.get(key);
    return posterArt({ title: show.title, kicker: `TV SERIES · ${show.year}`, palette: show.palette });
  }
  return null;
}

module.exports = {
  SERVER_NAME, CLIP_SECONDS,
  hubs, search, metadata, playInfo, artForPath
};
