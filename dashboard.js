// Dashboard: match history, stats, annotations and exports.
const T = self.EndstepTracker;
const Meta = self.EndstepMeta;
const $ = (s) => document.querySelector(s);
const esc = self.EndstepShared.esc;

// --- i18n: every string lives in _locales/<lang>/messages.json (the manifest reads the same files) ---
const S = self.EndstepShared;
const LANG_PREF = S.LANG_PREF;
let locale = 'en';
let I18N = S.translator('en', () => null);
const t = (key, vars) => I18N.t(key, vars);
const tn = (key, n, vars) => I18N.tn(key, n, vars);

async function initI18n() {
  I18N = await S.loadI18n(); // the language picked here wins over the browser's; English fills any gap
  locale = I18N.locale;
  document.documentElement.lang = locale;
  $('#lang').value = locale;
  $('#lang-code').textContent = $('#lang').value.toUpperCase();
  S.dropTipLinks();
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of el.dataset.i18nAttr.split(',')) { const [attr, key] = pair.split(':'); el.setAttribute(attr, t(key)); }
  }
  showTelemetry();
  $('#version').textContent = t('app_version', { v: chrome.runtime.getManifest().version });
}

const RESULT = { W: 'win', L: 'loss', D: 'draw' }; // message keys
const RESULT_ICON = { W: 'i-check', L: 'i-x', D: 'i-equal' };
const END_REASON = {
  concede: 'end_concede', conceded: 'end_concede', life: 'end_life', lifeZero: 'end_life',
  milled: 'end_decked', decked: 'end_decked', poison: 'end_poison', timeout: 'end_timeout', draw: 'end_draw',
};
const PLAYS = new Set(['LAND_PLAYED', 'SPELL_CAST']);
const PREFS = 'endstep-tracker.filters';

// scope: null = the default (the deck of my last match), else { format, deck }; a null format means every format,
// a null deck every deck of that format. Stats cover scope + period + opponent; result and search only narrow the history.
// version: null = the current list of the deck in view, 'all', '?' (matches without a recorded list) or a list key.
// tab: the view shown, one of TABS; kept across visits, never reset with the filters.
const TABS = ['matchups', 'cards', 'theirs', 'history'];
const state = { q: '', scope: null, version: null, compare: false, period: 'all', ranked: 'all', result: 'all', opp: null, sort: 'n', tab: 'matchups', cardSort: 'gap', cardRev: false, view: 'list', theirSort: 'rate', theirRev: false };
let matches = [];
let notes = {}; // matchId -> { archetype, notes, deckId } (kept apart so the live tracker never overwrites them)
let decks = {}; // deckId -> { name, format, formatId, cards, sideboard }: my decks as seen on the site
let merges = {}; // deckId -> { id, name, from }: decks merged into another one (deck tools, under the filters)
let formatMoves = {}; // deckId -> { format on the site: my format }: decks moved to another format (same tools)
let drawer = null; // { key, renaming } of the matchup open in the side panel
let openId = null;
let decisions = {}; // matchId -> { gameNumber: [decision] }, loaded only for the open match
let addon = null; // an optional module installed next to this page in development, never in the store builds
let pending = null; // storage changes held back while the user is editing or selecting inside a match
let toastTimer;

// --- data helpers ---
// Context for shared.js: my notes and decks as currently loaded, and the translator.
const C = { get notes() { return notes; }, get decks() { return decks; }, get merges() { return merges; }, get formatMoves() { return formatMoves; }, t: (k, v) => t(k, v), canon: (name) => cardNames[name] || name };

// A card's one name, as Scryfall knows it: a printing with its own name (Beholder's Sleep Ray is Stifle) and either face
// of a double-faced card (Black Panther, Hope Enduring is King T'Challa) count as that card wherever my cards show: My
// cards, the side plans, a match's detail, the exports, the popup. Asked once per name while a view shows it (My cards,
// a matchup's panel, a match's detail), then kept in this browser; a name Scryfall does not know stays as it is.
const FRONT_FACE = new Set(['transform', 'modal_dfc', 'flip', 'adventure', 'meld', 'reversible_card']); // named after their front
let cardNames = S.savedCardNames();
let resolving = false;
// After a failure (offline, or Scryfall's rate limit, whose refusals the browser reports as CORS errors), no request for 5
// minutes, even across reloads: asking again during a block only makes it last.
const RESOLVE_AFTER = 'endstep-tracker.cardNamesRetry';
let resolveAfter = 0;
try { resolveAfter = Number(localStorage.getItem(RESOLVE_AFTER)) || 0; } catch { /* storage unavailable */ }
async function resolveNames(names) {
  const todo = [...new Set(names)].filter((n) => !(n in cardNames) && !S.BASIC.test(n));
  if (!todo.length || resolving || Date.now() < resolveAfter) return;
  resolving = true;
  const nameOf = (card) => (FRONT_FACE.has(card.layout) && Array.isArray(card.card_faces) && card.card_faces[0].name ? card.card_faces[0].name : card.name);
  const known = () => { try { localStorage.setItem(S.CARD_NAMES, JSON.stringify(cardNames)); } catch { /* storage unavailable */ } redrawWhenFree(); };
  // One name a request (the bulk lookup would need a CORS preflight Scryfall does not answer, and misses printed names);
  // the list catches up every 10 names, so a first 100-card deck shows its merges as they come.
  try {
    for (const [i, name] of todo.entries()) {
      const r = await fetch(`https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}`, { headers: { Accept: 'application/json' } });
      if (r.status === 404) cardNames[name] = name;
      else if (!r.ok) throw new Error(String(r.status)); // 429: Scryfall asks to wait
      else cardNames[name] = nameOf(await r.json());
      if (i % 10 === 9) known();
      await new Promise((res) => setTimeout(res, 120)); // Scryfall asks for 10 requests a second at most
    }
  } catch { // offline or refused: the site's names until then
    resolveAfter = Date.now() + 5 * 60_000;
    try { localStorage.setItem(RESOLVE_AFTER, String(resolveAfter)); } catch { /* storage unavailable */ }
  }
  resolving = false; // first: the last render may ask for the names a view opened meanwhile
  known();
}
// Every name my cards were recorded under in these matches, as the site gave them: my list, my main decks after side,
// my opening hands and the cards I drew, played or had in play.
// Read once per record (a match written again is a new object here), again when its list changes (a deck picked by hand).
const rawNames = new WeakMap();
const rawCardNames = (list) => list.flatMap((m) => {
  const d = myDeck(m);
  const memo = rawNames.get(m);
  if (memo && memo.cards === (d && d.cards)) return memo.names;
  const names = [d && d.cards, m.limitedDeck && m.limitedDeck.deck].flatMap((x) => Object.keys(S.deckCounts(x) || {}))
    .concat(Object.values(m.mains || {}).flatMap(Object.keys), m.games.flatMap((g) => [...Object.keys(g.drawn || {}), ...Object.keys(g.played || {}),
      ...Object.keys(g.board || {}), ...(g.openingHand || [])]));
  rawNames.set(m, { cards: d && d.cards, names });
  return names;
});
const { opps, colorsOf, gRes, onPlay, tally, count, MIN_SAMPLE } = S;
const pct = (r) => S.pct(r, locale);
const percent = (x) => S.percent(x, locale);
const oppLabel = (m) => opps(m).map((p) => p.name).join(', ') || '?';
const archetype = (m) => S.archetype(m, C);
const myDeck = (m) => S.myDeck(m, C);
const deckName = (m) => S.deckName(m, C);
const minutes = (from, to) => (from && to ? t('minutes', { n: Math.max(1, Math.round((to - from) / 60000)) }) : '');
const endReason = (r) => (r ? (END_REASON[r] ? t(END_REASON[r]) : r) : '');
const resultLabel = (r) => t(RESULT[r]);
const isLive = (m) => S.isLive(m);
const liveMatch = () => matches.find(isLive);

const formatOf = (m) => S.formatOf(m, C);
// Format as displayed: ranked is a queue, not a format, so it is a suffix here and absent from the format chips.
const fmt = (m) => formatOf(m) + (m.ranked ? t('ranked_suffix') : '');

const scoreText = S.scoreText;

const pips = (c) => S.pips(c, t);

const cardLink = (name) => `<a class="card" data-card="${esc(name)}" href="https://scryfall.com/search?q=${encodeURIComponent(`!"${name}"`)}" target="_blank" rel="noopener">${esc(name)}</a>`;

const ago = (ts) => S.ago(ts, I18N);
const formats = new Map(); // one formatter per language and use: building one costs more than formatting a date
const formatter = (use, opts, Kind = Intl.DateTimeFormat) => formats.get(locale + use) || formats.set(locale + use, new Kind(locale, opts)).get(locale + use);
const fullDate = (ts) => formatter('full', { dateStyle: 'full', timeStyle: 'short' }).format(ts);
const clock = () => formatter('time', { timeStyle: 'short' });

// [key (S.oppKey, as in the popup and the panel), label as HTML, label as text]; facetLabel: that text from the key.
const facetLabel = (key) => (key.startsWith('a:') ? key.slice(2) : key.startsWith('c:') ? t('colors_label', { c: key.slice(2) }) : t('unknown_deck'));
function oppKey(m) {
  const a = archetype(m) || (guessFor(m) || {}).name; // a recognized deck files with the same-named manual tags
  const key = S.oppKey(m, C, a);
  if (a) return [key, esc(a), a];
  const c = colorsOf(m);
  return c ? [key, `${pips(c)} <span class="muted">${esc(t('untagged'))}</span>`, t('colors_label', { c })]
    : [key, `<span class="muted">${esc(t('unknown'))}</span>`, t('unknown_deck')];
}

// --- filters ---
function loadPrefs() {
  try { Object.assign(state, JSON.parse(localStorage.getItem(PREFS)) || {}); } catch { /* storage unavailable */ }
  for (const k of ['format', 'formats', 'deck']) delete state[k]; // filters of earlier versions, replaced by the scope
  if (!TABS.includes(state.tab)) state.tab = 'matchups';
  if (!['list', 'day'].includes(state.view)) state.view = 'list';
  $('#q').value = state.q;
}
function savePrefs() {
  try { localStorage.setItem(PREFS, JSON.stringify(state)); } catch { /* storage unavailable */ }
}
const inScope = (m, s) => (s.format === null || formatOf(m) === s.format) && (s.deck === null || deckName(m) === s.deck);
const defaultScope = () => S.lastPlayed(matches, C);
function activeScope() {
  const s = state.scope;
  if (!s || !matches.some((m) => inScope(m, s))) return defaultScope(); // deleted matches can empty a saved scope
  if (s.deck === null && s.format !== null) { // a format with one deck is that deck
    const ds = new Set(matches.filter((m) => formatOf(m) === s.format).map(deckName));
    if (ds.size === 1) return { format: s.format, deck: [...ds][0] };
  }
  return s;
}
const sameScope = (a, b) => a.format === b.format && a.deck === b.deck;
const scopeFor = (s) => (sameScope(s, defaultScope()) ? null : s); // stored as null when it is the default
const scopeActive = () => !!((state.scope && !sameScope(activeScope(), defaultScope())) || state.version || state.opp || state.period !== 'all' || state.ranked !== 'all');
function setFilter(patch) { Object.assign(state, patch); savePrefs(); render(); }
function setTab(tab) {
  if (tab !== 'matchups') drawer = null; // the matchup panel belongs to the matchups
  setFilter({ tab });
}
function resetFilters() {
  $('#q').value = '';
  setFilter({ q: '', scope: null, version: null, compare: false, period: 'all', ranked: 'all', result: 'all', opp: null });
}

// --- list versions: a version is a distinct main deck (sideboard tweaks do not split the stats) ---
// Cards go by their one name (C.canon): another printing of the same card (Beholder's Sleep Ray for Stifle) is the same
// list, not a new version. Until Scryfall has answered, the site's names are used, so two versions may merge then.
function listKey(cards) {
  if (!Array.isArray(cards)) return null;
  const c = {};
  for (const x of cards) {
    const raw = typeof x === 'string' ? x : x && x.name;
    const name = raw && C.canon(raw);
    if (name) c[name] = (c[name] || 0) + (typeof x === 'string' ? 1 : x.quantity || 1);
  }
  const names = Object.keys(c).sort();
  return names.length ? names.map((n) => `${c[n]} ${n}`).join('\n') : null;
}
const versionKey = (m) => listKey((myDeck(m) || {}).cards);
// One deck's versions, oldest first and numbered from 1; the current one is the list of my latest match.
function versionsOf(s) {
  const out = { list: [], current: null, unknown: 0 };
  if (s.format === null || s.deck === null || s.deck === t('limited_deck')) return out; // each pool is its own list, not a version
  const by = new Map();
  for (const m of matches) { // newest first
    if (formatOf(m) !== s.format || deckName(m) !== s.deck) continue;
    const k = versionKey(m);
    if (k === null) { out.unknown++; continue; }
    if (out.current === null) out.current = k;
    const v = by.get(k) || { key: k, from: m.startedAt, count: 0 };
    v.from = Math.min(v.from, m.startedAt);
    v.count++;
    by.set(k, v);
  }
  out.list = [...by.values()].sort((a, b) => a.from - b.from);
  out.list.forEach((v, i) => { v.n = i + 1; });
  return out;
}
// Version in view: 'all', '?' or a list key; every version by default, a single one when picked in the menu.
function activeVersion(vs) {
  if (vs.list.length < 2) return 'all';
  const v = state.version;
  return (v === '?' && vs.unknown) || vs.list.some((x) => x.key === v) ? v : 'all';
}
// The list my cards are about: the version in view, else the current one (my latest match's); null when no list was
// recorded. in: its cards, with its sideboard and commanders; added: its cards that the version before it (or the one it
// is compared with) did not have.
function listInView(s, vs, v, base) {
  const view = vs.list.find((x) => x.key === (v === 'all' ? vs.current : v));
  if (!view) return null;
  const m = matches.find((x) => inScope(x, s) && versionKey(x) === view.key); // newest first
  const ref = base || vs.list[view.n - 2];
  const had = ref && new Set(keyLines(ref.key).map(([name]) => name));
  return { in: S.deckNames(m, C), added: new Set(had ? keyLines(view.key).map(([name]) => name).filter((n) => !had.has(n)) : []), ref };
}
// Cards added (+) and cut (−) from one list key to another, additions first, each card under its one name. A list that
// only swapped a printing for another of the same card shows that swap.
const keyLines = (key) => key.split('\n').map((l) => [l.slice(l.indexOf(' ') + 1), Number(l.slice(0, l.indexOf(' ')))]);
function listDiff(from, to) {
  const counts = (key, c) => S.canonCounts(Object.fromEntries(keyLines(key)), c);
  const diff = (c) => {
    const a = counts(from, c); const b = counts(to, c);
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].map((n) => [n, (b[n] || 0) - (a[n] || 0)]).filter(([, d]) => d)
      .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], locale));
  };
  const one = diff(C);
  return one.length ? one : diff(null);
}

// What the stats are about: the scope, its list version, the period, ranked or not, the opponent facet; never a match against the AI,
// which only the history lists (withAI).
function scoped(version, withAI = false) {
  const s = activeScope();
  const v = version === undefined ? activeVersion(versionsOf(s)) : version;
  const since = state.period === 'all' ? 0 : Date.now() - Number(state.period) * 864e5;
  return matches.filter((m) => inScope(m, s) && m.startedAt >= since
    && (state.ranked === 'all' || !!m.ranked === (state.ranked === 'ranked'))
    && (v === 'all' || (v === '?' ? versionKey(m) === null : versionKey(m) === v))
    && (!state.opp || oppKey(m)[0] === state.opp.key)
    && (withAI || !S.vsAI(m)));
}
// The history list: the same matches, narrowed by result and search (which never change the stats).
function listed(list) {
  const q = state.q.trim().toLowerCase();
  return list.filter((m) => (state.result === 'all' || m.result === state.result) && (!q || haystack(m).includes(q)));
}

function haystack(m) {
  const n = notes[m.id] || {};
  const seen = [...oppCards(m), ...m.games.flatMap((g) => [...S.theirPlays(m, g)])];
  return [oppLabel(m), n.archetype, (guessFor(m) || {}).name, n.notes, deckName(m), fmt(m), ...seen].join('\n').toLowerCase();
}

// Scope menu: every deck by name, grouped by format, the most played format first.
function fillScope() {
  const tree = new Map(); // format -> { n, decks: Map(deck -> n) }, counting the matches the records are made of
  const rated = matches.filter((m) => !S.vsAI(m));
  for (const m of rated) {
    const e = tree.get(formatOf(m)) || { n: 0, decks: new Map() };
    e.n++;
    e.decks.set(deckName(m), (e.decks.get(deckName(m)) || 0) + 1);
    tree.set(formatOf(m), e);
  }
  const byCount = (a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), locale);
  const opt = (format, deck, label, n) => `<option value="${esc(JSON.stringify([format, deck]))}">${esc(label)} (${n})</option>`;
  $('#f-scope').innerHTML = opt(null, null, t('scope_all'), rated.length) + [...tree].sort((a, b) => byCount([a[0], a[1].n], [b[0], b[1].n])).map(([f, e]) => `<optgroup label="${esc(f)}">${
    e.decks.size > 1 ? opt(f, null, t('scope_all_format', { format: f }), e.n) : ''}${
    [...e.decks].sort((a, b) => String(a[0]).localeCompare(String(b[0]), locale, { numeric: true })).map(([d, n]) => opt(f, d, t('scope_deck', { deck: d, format: f }), n)).join('')}</optgroup>`).join('');
}

// --- data loading ---
// Records come from the tracker or from an imported file: keep only what the page can render.
const obj = S.obj;
const normalizeMatch = S.normalizeMatch;

async function load() {
  const all = await S.loadStore();
  matches = [];
  notes = {};
  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith('match:')) {
      const m = normalizeMatch(v);
      if (m) matches.push(m);
      else console.warn('[endstep-tracker] unreadable record skipped:', k);
    } else if (k.startsWith('note:')) notes[k.slice(5)] = S.normalizeNote(v);
    else if (k === 'decks') decks = S.normalizeDecks(v);
    else if (k === 'deckMerges') merges = S.normalizeMerges(v);
    else if (k === 'formatMoves') formatMoves = S.normalizeMoves(v);
  }
  const { fill, drop, moved } = twins(matches);
  if (drop.size) {
    matches = matches.filter((m) => !drop.has(m.id));
    for (const id of drop) delete notes[id];
    for (const [k, n] of Object.entries(moved)) notes[k.slice(5)] = n;
    await chrome.storage.local.set({ ...Object.fromEntries(fill.map((m) => ['match:' + m.id, m])), ...moved });
    chrome.storage.local.remove([...drop].flatMap((id) => ['match:' + id, 'note:' + id]));
  }
  if (addon) addon.load(all);
  showNews(all.newsSeen, all.reviewClosed);
  showPromo(all.promoClosed, all.whozicClosed);
  refresh();
}

// Imported from the site's history but recorded by the tracker too, under another id: the recorded one stays, and first
// takes what the imported one knows and it lacks (a record caught in part has no format, deck or result). fill: the
// recorded matches completed; drop: the ids of their imported twins; moved: the notes written on a twin, now on the
// match that stays (its own fields win).
function twins(list, noteOf = (id) => notes[id]) {
  const byId = new Map(list.map((m) => [m.id, m]));
  const pairs = S.historyPairs(list);
  const fill = pairs.map((p) => [byId.get(p.m), byId.get(p.h)]).filter(([m, h]) => m && h && S.fillFromHistory(m, h).length).map(([m]) => m);
  const moved = Object.fromEntries(pairs.filter((p) => noteOf(p.h)).map((p) => ['note:' + p.m, { ...noteOf(p.h), ...obj(noteOf(p.m)) }]));
  return { fill, drop: new Set(pairs.map((p) => p.h)), moved };
}

// Deck Compare promo, where Deck Compare is listed (Chrome Web Store, Edge Add-ons) and not installed. Closed, it stays
// hidden until the next release (X.Y, not a dev build), then comes back, with promo_news if that line changed.
const RELEASE = chrome.runtime.getManifest().version.split('.').slice(0, 2).join('.');
const DECK_COMPARE = location.protocol !== 'chrome-extension:' ? null // Firefox, Safari: not listed there yet
  : / Edg\//.test(navigator.userAgent)
    ? { id: 'akklkakfdidemfbbnjmhiofkhkcnhfbc', cta: 'promo_cta_edge', url: 'https://microsoftedge.microsoft.com/addons/detail/deck-compare-%E2%80%93-mtg/akklkakfdidemfbbnjmhiofkhkcnhfbc' }
    : { id: 'miijiappldgijnnokopjfiponelkdhcg', cta: 'promo_cta_chrome', url: 'https://chromewebstore.google.com/detail/deck-compare-%E2%80%93-mtg/miijiappldgijnnokopjfiponelkdhcg' };
// Whozic, the author's music party game, beside it (a website: Firefox too; not on Safari, as Apple refuses links to
// other products). Each closes on its own, until the next release; the other then takes the whole row.
const WHOZIC = S.browserName(chrome.runtime.getManifest(), navigator) === 'Safari' ? null : 'https://whozic.party';
let promoOn = false; // shown above the summary once there are matches (never over the onboarding)
let whozicOn = false;
function placePromos() {
  const has = matches.length > 0;
  $('#promo').hidden = !(has && promoOn);
  $('#promo-wz').hidden = !(has && whozicOn);
  $('#promos').classList.toggle('both', promoOn && whozicOn);
  $('#news').hidden = !(has && newsAt);
  if ($('#review')) $('#review').hidden = !(reviewOn && recorded() >= REVIEW_AFTER); // not in the Safari build (release.sh)
  if (WHOZIC) $('#promo-wz-link').href = `${WHOZIC}${locale === 'fr' ? '' : '/en'}?utm_source=endstep-tracker`; // where the visit comes from, nothing else
}
async function showPromo(closed, whozicClosed) {
  closed = obj(closed);
  whozicOn = !!WHOZIC && obj(whozicClosed).at !== RELEASE;
  placePromos();
  if (!DECK_COMPARE || closed.at === RELEASE) return;
  // An installed Deck Compare answers this ping (its background.js); otherwise sendMessage rejects.
  if (await chrome.runtime.sendMessage(DECK_COMPARE.id, { ping: 'endstep-tracker' }).catch(() => null)) return;
  $('#promo-link').href = DECK_COMPARE.url;
  const cta = $('#promo-cta');
  cta.dataset.i18n = DECK_COMPARE.cta; // re-translated on a language switch
  cta.textContent = t(DECK_COMPARE.cta);
  $('#promo-news').hidden = !closed.at || closed.news === t('promo_news');
  promoOn = true;
  placePromos();
}
$('#promo-close').addEventListener('click', () => {
  promoOn = false;
  placePromos();
  chrome.storage.local.set({ promoClosed: { at: RELEASE, news: t('promo_news') } });
});
$('#promo-wz-close').addEventListener('click', () => {
  whozicOn = false;
  placePromos();
  chrome.storage.local.set({ whozicClosed: { at: RELEASE } });
});

// What's new after an update to a release, on every browser, until closed. A release adds its entry here (message
// keys, every language in _locales); only the newest unseen one shows (S.newsDue), so an older entry is dead and goes.
const NEWS = { '1.10': ['news_110_library', 'news_110_theirs', 'news_110_rating', 'news_110_fixes'] };
let newsAt = null; // the release whose news is shown
// A store review, asked once enough matches are recorded (not imported, not against the AI, not live), until answered,
// and never on the page load that shows the news. Not on Safari: Apple forbids custom review prompts (guideline 5.6.1).
const REVIEW_AFTER = 30;
const CWS_REVIEWS = 'https://chromewebstore.google.com/detail/endstep-tracker/ioeffckengdfapnapdbphkbnnnnaajho/reviews';
const REVIEW = { Chrome: CWS_REVIEWS, Brave: CWS_REVIEWS, Opera: CWS_REVIEWS,
  Edge: 'https://microsoftedge.microsoft.com/addons/detail/endstep-tracker/oloikebkijkmhlodohfbjbekkmghblbp',
  Firefox: 'https://addons.mozilla.org/firefox/addon/endstep-tracker/', // rated on the add-on page; AMO adds the browser's language
}[S.browserName(chrome.runtime.getManifest(), navigator)] || null;
let reviewOn = false;
const recorded = () => { const r = S.records(matches.filter((m) => m.source !== 'history')).m; return count(r); };
function showNews(seen, reviewClosed) {
  newsAt = S.newsDue(Object.keys(NEWS), seen, RELEASE);
  if (newsAt) {
    $('#news-title').textContent = t('news_title', { v: newsAt });
    $('#news-list').innerHTML = NEWS[newsAt].map((k) => `<li>${esc(t(k))}</li>`).join('');
  }
  reviewOn = !!REVIEW && !reviewClosed && !newsAt;
  if (reviewOn && $('#review-link')) $('#review-link').href = REVIEW;
  placePromos();
}
$('#news-close').addEventListener('click', () => {
  newsAt = null;
  placePromos();
  chrome.storage.local.set({ newsSeen: RELEASE });
});
// The link opens the store in a new tab by itself; either answer hides the line for good.
for (const id of ['#review-link', '#review-no']) {
  $(id)?.addEventListener('click', () => {
    reviewOn = false;
    placePromos();
    chrome.storage.local.set({ reviewClosed: true });
  });
}

// Apply a chrome.storage change set in place: no full reload while a match is being written every second.
function applyChanges(changes) {
  for (const [k, c] of Object.entries(changes)) {
    if (k.startsWith('match:')) {
      const id = k.slice(6);
      const m = c.newValue === undefined ? null : normalizeMatch(c.newValue);
      const i = matches.findIndex((x) => x.id === id);
      if (!m) { if (i >= 0) matches.splice(i, 1); if (openId === id) openId = null; }
      else if (i >= 0) matches[i] = m;
      else matches.push(m);
    } else if (k.startsWith('note:')) {
      const id = k.slice(5);
      if (c.newValue === undefined) delete notes[id];
      else notes[id] = S.normalizeNote(c.newValue);
    } else if (k.startsWith('dec:')) {
      const id = k.slice(4);
      if (c.newValue === undefined) delete decisions[id];
      else if (id === openId) decisions[id] = obj(c.newValue);
    } else if (k === 'decks') decks = S.normalizeDecks(c.newValue);
    else if (k === 'deckMerges') merges = S.normalizeMerges(c.newValue);
    else if (k === 'formatMoves') formatMoves = S.normalizeMoves(c.newValue);
    else if (k === 'meta') useMeta(c.newValue); // loaded by another dashboard tab
  }
  refresh();
}

async function loadDecisions(id) {
  const key = 'dec:' + id;
  decisions[id] = obj((await chrome.storage.local.get(key))[key]);
}

// No lasting access to endstep.cc (the browser gives it on a click only): matches would be recorded in part. Say so.
async function checkAccess() { $('#access').hidden = await S.hasSiteAccess(); }
if (chrome.permissions && chrome.permissions.onAdded) {
  chrome.permissions.onAdded.addListener(checkAccess);
  chrome.permissions.onRemoved.addListener(checkAccess);
}

function fillArchetypes() {
  const names = new Set(Object.values(notes).map((n) => n.archetype).filter(Boolean));
  for (const f of Object.values(metaData)) for (const d of f.decks) names.add(d.name); // the site's own archetype names
  $('#archetypes').innerHTML = [...names].sort((a, b) => a.localeCompare(b, locale)).map((a) => `<option value="${esc(a)}">`).join('');
}
function refresh() {
  matches.sort((a, b) => b.startedAt - a.startedAt);
  fillScope();
  fillArchetypes();
  render();
  ensureMeta();
}

// --- opponent deck recognition, from endstep.cc's public metagame (see meta.js) ---
const META_TTL = 7 * 864e5;
const META_RETRY = 5 * 60e3; // the site's "busy" can last: ask again this long after a failure, while the dashboard is open
const metaData = {}; // formatId -> { at, decks }
let metaFormats = null; // formats that have metagame data
let metaFormatsAt = 0;
let metaBusy = false;
let metaRetryAt = 0;
let metaTold = false; // the player was told recognition is unavailable: the next tries stay quiet
const guessMemo = new Map(); // match id -> { key, guess }

function useMeta(s) {
  if (!s) return;
  Object.assign(metaData, obj(s.byFormat));
  if (Array.isArray(s.formats)) { metaFormats = s.formats; metaFormatsAt = s.formatsAt || 0; }
}
const initMeta = async () => useMeta((await chrome.storage.local.get('meta')).meta);
const persistMeta = () => chrome.storage.local.set({ meta: { formats: metaFormats, formatsAt: metaFormatsAt, byFormat: metaData } });

const seenMemo = new WeakMap(); // match -> the opponents' cards seen (a match written again is a new object here)
const oppCards = (m) => seenMemo.get(m) || seenMemo.set(m, opps(m).flatMap((p) => Object.keys(T.seenCards(m, p.seat)))).get(m);
const recognizable = (m) => !archetype(m) && !S.NO_RECOGNITION.test(`${m.format || ''} ${m.formatId || ''}`)
  && oppCards(m).filter((c) => !S.BASIC.test(c)).length >= 2;
const metaFormatOf = (m) => S.metaFormat(m, C, metaFormats); // the one format a match is compared with (see shared.js)
const fresh = (f) => metaData[f] && Date.now() - metaData[f].at < META_TTL;

function guessFor(m) {
  if (!recognizable(m)) return null;
  const f = metaFormatOf(m);
  if (!f || !metaData[f]) return null;
  const key = `${m.updatedAt}|${f}${metaData[f].at}`;
  const memo = guessMemo.get(m.id);
  if (memo && memo.key === key) return memo.guess;
  const guess = S.recognize(m, C, { formats: metaFormats, byFormat: metaData }, Meta, T);
  guessMemo.set(m.id, { key, guess });
  return guess;
}

// Load what the current matches need, one format at a time (about one request per archetype), then re-render.
// A format the site cannot serve leaves the others alone and is asked for again META_RETRY later.
async function ensureMeta() {
  if (metaBusy || Date.now() < metaRetryAt) return;
  const need = matches.filter(recognizable);
  const stale = () => !metaFormats || Date.now() - metaFormatsAt > META_TTL;
  const wanted = () => [...new Set(need.map(metaFormatOf))].filter((f) => f && !fresh(f));
  if (!need.length || (!stale() && !wanted().length)) return;
  metaBusy = true;
  let loaded = false;
  let failure = null;
  try {
    // One dashboard tab downloads at a time: another one waiting here then finds the result in storage.
    await navigator.locks.request('endstep-tracker-meta', async () => {
      await initMeta();
      if (stale()) {
        try {
          metaFormats = await Meta.listFormats();
          metaFormatsAt = Date.now();
          await persistMeta();
        } catch (err) { failure = err; } // the formats last known still serve
      }
      for (const f of wanted()) {
        if (!metaData[f] && !metaTold) toast(t('guess_loading', { format: f }));
        try {
          metaData[f] = await Meta.loadFormat(f);
          await persistMeta();
          redrawWhenFree();
          loaded = true;
        } catch (err) { failure = err; } // the next formats still load
      }
    });
    if (loaded) fillArchetypes(); // datalist gains the new archetype names
  } catch (err) {
    failure = err;
  } finally {
    metaBusy = false;
  }
  if (!failure) return;
  console.warn('[endstep-tracker] metagame unavailable:', failure);
  metaRetryAt = Date.now() + META_RETRY;
  setTimeout(ensureMeta, META_RETRY);
  // Older data still recognizes decks: only a format with none is worth a word.
  if (!metaTold && (!metaFormats || wanted().some((f) => !metaData[f]))) {
    metaTold = true;
    toast(t('guess_unavailable'), true);
  }
}

function guessTag(m) {
  const g = guessFor(m);
  if (!g) return '';
  const title = t('guess_tag_title', { p: Math.round(g.p * 100), cards: g.matched.join(', ') });
  return `<span class="tag guess" title="${esc(title)}">${esc(g.name)}</span>`;
}

// --- rendering ---
// A redraw replaces what it draws: the keyboard goes back to the same place, by position under its match, row or panel.
function focusPlace() {
  const a = document.activeElement;
  const root = a && a.closest('[id], [data-id], [data-key]');
  if (!root) return null;
  const path = [];
  for (let e = a; e !== root; e = e.parentElement) path.unshift([...e.parentElement.children].indexOf(e));
  const attr = root.id ? 'id' : root.dataset.id ? 'data-id' : 'data-key';
  return { a, root: `[${attr}="${CSS.escape(root.getAttribute(attr))}"]`, path };
}
function render() {
  const place = focusPlace();
  renderView();
  if (!place || place.a.isConnected) return;
  const el = place.path.reduce((e, i) => e && e.children[i], document.querySelector(place.root));
  if (el) el.focus({ preventScroll: true });
}
function renderView() {
  document.body.classList.remove('loading');
  const has = matches.length > 0;
  for (const id of ['#filters', '#glance', '#tabs', '#list-tools', '#list-head', '#list-foot']) $(id).hidden = !has;
  placePromos();
  for (const b of document.querySelectorAll('#tabs [role="tab"]')) {
    const on = b.dataset.tab === state.tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  $('#split').hidden = !has || state.tab !== 'matchups';
  $('#cards-panel').hidden = !has || state.tab !== 'cards';
  $('#theirs-panel').hidden = !has || state.tab !== 'theirs';
  $('#history').hidden = has && state.tab !== 'history'; // with no match yet, it holds the onboarding
  renderHeader();
  if (!has) { $('#matches').innerHTML = onboarding(); return; }
  const s = activeScope();
  const vs = versionsOf(s);
  if (vs.list.length > 1) resolveNames(rawCardNames(scoped('all', true))); // versions go by each card's one name
  const v = activeVersion(vs);
  const stats = scoped(v);
  const shown = scoped(v, true); // the history also lists the matches against the AI
  const list = listed(shown);
  const cur = vs.list.find((x) => x.key === v);
  const prev = cur && vs.list[cur.n - 2];
  const base = cur && vs.list.find((x) => x.key === state.compare && x !== cur); // the version it is compared with
  const cmp = base ? { label: t('version_n', { n: base.n }), list: scoped(base.key) } : null;
  renderFilters(s, shown, list, vs, v);
  renderDeckTools(s);
  account = S.myAccount(matches);
  ladderSteps = S.ladderSteps(matches, account, formatOf);
  renderGlance(stats, cmp, s);
  renderVersions(vs, cur, prev, base);
  renderOverview(stats);
  if (state.tab === 'matchups') renderLands(stats); // every log of every match: only when it shows
  if (state.tab === 'cards') renderCards(s, stats, listInView(s, vs, v, base)); // a hidden tab waits for its turn
  if (state.tab === 'theirs') renderTheirCards(s, stats);
  renderBreakdown('#by-opp', stats, oppKey, 'opp', cmp);
  $('#decks-panel').hidden = s.deck !== null; // one deck in view: nothing to break down
  if (s.deck === null) {
    renderBreakdown('#by-deck', stats, (m) => [JSON.stringify([formatOf(m), deckName(m)]), esc(deckName(m)), deckName(m), s.format === null ? formatOf(m) : ''], 'deck');
  }
  $('#history').classList.toggle('one-deck', s.deck !== null);
  if (state.tab === 'history') renderMatches(list, shown);
  renderDrawer(s, stats, vs);
}

function renderHeader() {
  const n = matches.length;
  $('#summary').textContent = n ? tn('summary', n, { ago: ago(matches[0].startedAt) }) : t('tagline');
  const live = liveMatch();
  $('#live').hidden = !live;
  if (live) {
    const score = scoreText(live);
    $('#live-text').textContent = t('live_pill', { opp: oppLabel(live) }) + (score ? ` · ${score}` : '');
  }
}

// --- deck tools, under the filters with one deck in view: matches the site gave no deck for are filed under one of my
// decks in one go (the "My deck" pick of each match, all at once), and a deck split under several names or ids is merged
// into another one (c.merges; its matches keep their lists, which show as versions), until split again. A deck of another
// format takes the matches into its format too (note.formatId, match by match: a deck played in two formats keeps one id).
// "Change format" moves the deck in view to any format, typed or known, its next matches of that format included: the site
// has no format for what some play (7ph), and what it says can be wrong (c.formatMoves, by deck and format on the site).
let openTool = null; // 'merge' or 'format'
const normFormat = (f) => String(f || '').toLowerCase().replace(/[\s_]+/g, '-');
const sameFormat = (d, format) => normFormat(S.formatLabel(d && (d.formatId || d.format), C)) === normFormat(format);
const deckLabel = (id, d) => (d.name || id) + (d.format || d.formatId ? ` · ${d.format || d.formatId}` : '');
const unfiled = (s) => matches.filter((m) => inScope(m, s) && !m.limitedDeck && !S.myDeck(m, C));
// The format a match had before I moved it to another one.
const formatBefore = (m) => S.formatLabel(S.siteFormat(m, C), C);
// The formats a deck can move to, label -> id: no banlist, those with a metagame, those of my matches and decks.
function knownFormats() {
  const all = ['casual', ...(metaFormats || []), ...matches.map((m) => S.formatKey(m, C)), ...Object.values(decks).map((d) => d && d.formatId)];
  return new Map(all.filter((f) => f && typeof f === 'string').map((f) => [S.formatLabel(f, C), f]));
}
// What I typed, as a known format when it is one (whatever the case, by label or id), else as typed: 7ph is a format of mine.
function formatFromInput(text) {
  const n = normFormat(text.trim());
  for (const [label, f] of knownFormats()) if (normFormat(label) === n || normFormat(f) === n) return f;
  return n === 'canlander' ? 'canadian-highlander' : text.trim(); // what its players call it
}
// These matches go back to the format the site gave them; returns their notes to save (formatMoves is saved by the caller).
function unmove(list) {
  const items = {};
  for (const m of list) {
    const from = S.siteFormat(m, C) || '';
    for (const id of S.deckIds(m, C)) if (formatMoves[id]) delete formatMoves[id][from];
    if (notes[m.id] && notes[m.id].formatId) {
      const { formatId, ...n } = notes[m.id];
      notes[m.id] = n;
      items['note:' + m.id] = n;
    }
  }
  formatMoves = Object.fromEntries(Object.entries(formatMoves).filter(([, r]) => Object.keys(obj(r)).length));
  return items;
}
// The other decks I can merge this one with, newest first, this format's before the others: from my matches (the deck and
// format each one now counts under), then the decks seen on the site that I have not played yet.
function otherDecks(s) {
  const out = new Map(); // [format, name] -> { name, id, format, label, here }
  const add = (name, id, format, label) => {
    const k = JSON.stringify([normFormat(label), name]);
    const here = normFormat(label) === normFormat(s.format);
    if (!name || (here && name === s.deck) || (!here && !format) || out.has(k)) return; // never into an unknown format
    out.set(k, { name, id, format, label, here });
  };
  for (const m of matches) { const d = S.myDeck(m, C); if (d) add(deckName(m), d.id, S.formatKey(m, C), formatOf(m)); }
  for (const [id, d] of Object.entries(decks)) if (d && !S.sitePool(d.name)) add(d.name, id, d.formatId || d.format, S.formatLabel(d.formatId || d.format, C));
  const all = [...out.values()];
  return [...all.filter((o) => o.here), ...all.filter((o) => !o.here)];
}
function renderDeckTools(s) {
  const el = $('#deck-tools');
  const unknown = s.deck !== null && s.deck === t('unknown') ? unfiled(s) : [];
  const draft = ($('#dt-format') || {}).value || ''; // a redraw keeps what I was typing
  if (s.deck === null || (s.deck === t('unknown') && !unknown.length)) { el.hidden = true; openTool = null; return; }
  el.hidden = false;
  if (unknown.length) {
    const opts = (mine) => Object.entries(decks).filter(([, d]) => d && sameFormat(d, s.format) === mine)
      .map(([id, d]) => ({ id, label: deckLabel(id, d) })).sort((a, b) => a.label.localeCompare(b.label, locale))
      .map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('');
    const here = opts(true), elsewhere = opts(false);
    el.innerHTML = `<span>${esc(tn('unfiled_matches', unknown.length))}</span>`
      + `<select id="dt-assign" aria-label="${esc(t('deck_choose'))}"><option value="">${esc(t('deck_choose'))}</option>`
      + (here ? `<optgroup label="${esc(s.format)}">${here}</optgroup>` : '') + (elsewhere ? `<optgroup label="${esc(t('deck_other_formats'))}">${elsewhere}</optgroup>` : '') + '</select>'
      + `<button type="button" class="btn" data-dt="assign">${esc(t('deck_assign'))}</button>`;
    return;
  }
  const inView = matches.filter((m) => inScope(m, s));
  const ids = new Set(inView.map((m) => (S.myDeck(m, C) || {}).id).filter(Boolean));
  const moved = new Map(); // format before -> matches moved here from it
  for (const m of inView) if (S.formatKey(m, C) !== S.siteFormat(m, C)) moved.set(formatBefore(m), (moved.get(formatBefore(m)) || 0) + 1);
  const within = [...new Set(Object.values(merges).filter((to) => ids.has(to.id)).map((to) => to.from).filter(Boolean)), ...[...moved].map(([f, n]) => `${f} (${n})`)];
  const others = otherDecks(s);
  const label = (o) => (o.here ? o.name : `${o.name} · ${o.label}`);
  const pick = el.querySelector('#dt-merge');
  const picked = pick && pick.selectedOptions[0] ? pick.selectedOptions[0].textContent : null; // kept when an update redraws the tools
  const opt = (o, i) => `<option value="${i}"${label(o) === picked ? ' selected' : ''}>${esc(label(o))}</option>`;
  const options = others.map(opt).filter((_, i) => others[i].here).join('')
    + (others.some((o) => !o.here) ? `<optgroup label="${esc(t('deck_other_formats'))}">${others.map(opt).filter((_, i) => !others[i].here).join('')}</optgroup>` : '');
  el.innerHTML = (within.length ? `<span class="muted">${esc(t('deck_includes', { list: within.join(', ') }))}</span><button type="button" class="link" data-dt="split">${esc(t('deck_split'))}</button>` : '')
    + (openTool === 'merge' && others.length ? `<label>${esc(t('deck_merge_into', { deck: s.deck }))} <select id="dt-merge">${options}</select></label>`
        + `<button type="button" class="btn" data-dt="merge">${esc(t('deck_merge_go'))}</button><button type="button" class="link" data-dt="tool-cancel">${esc(t('ov_cancel'))}</button>`
      : openTool === 'format' && ids.size ? `<label>${esc(t('deck_format_to', { deck: s.deck }))} <input id="dt-format" type="text" list="dt-formats" maxlength="40" autocomplete="off" placeholder="${esc(t('deck_format_hint'))}" value="${esc(draft)}"></label>`
        + `<datalist id="dt-formats">${[...knownFormats().keys()].filter((f) => f !== s.format).sort((a, b) => a.localeCompare(b, locale)).map((f) => `<option value="${esc(f)}">`).join('')}</datalist>`
        + `<button type="button" class="btn" data-dt="format">${esc(t('deck_format_go'))}</button><button type="button" class="link" data-dt="tool-cancel">${esc(t('ov_cancel'))}</button>`
      : (others.length ? `<button type="button" class="link" data-dt="merge-open">${esc(t('deck_merge'))}</button>` : '')
        + (ids.size ? `<button type="button" class="link" data-dt="format-open">${esc(t('deck_format'))}</button>` : ''));
  if (!el.innerHTML) el.hidden = true;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-dt]');
  if (!b) return;
  const s = activeScope();
  const act = b.dataset.dt;
  if (act === 'merge-open' || act === 'format-open' || act === 'tool-cancel') {
    openTool = act === 'tool-cancel' ? null : act.slice(0, -5);
    render();
    if (openTool === 'format') $('#dt-format').focus();
    return;
  }
  if (act === 'format') {
    const input = $('#dt-format');
    const to = formatFromInput(input.value);
    const label = S.formatLabel(to, C);
    if (!to || label === s.format) { input.focus(); return; }
    const list = matches.filter((m) => inScope(m, s));
    if (!confirm(tn('deck_format_confirm', list.length, { deck: s.deck, from: s.format, to: label }))) return;
    input.blur(); // not "typing" any more: the deck menu refreshes as soon as this is saved
    const items = unmove(list);
    for (const m of list) {
      const from = S.siteFormat(m, C) || '';
      if (to !== from) for (const id of S.deckIds(m, C)) formatMoves[id] = { ...obj(formatMoves[id]), [from]: to };
    }
    openTool = null;
    await chrome.storage.local.set({ formatMoves, ...items });
    toast(t('deck_format_done', { deck: s.deck, format: label }));
    setFilter({ scope: scopeFor({ format: label, deck: s.deck }), version: null });
    return;
  }
  if (act === 'assign') {
    const id = $('#dt-assign').value;
    if (!id) { $('#dt-assign').focus(); return; }
    const list = unfiled(s);
    // A deck of another format takes them into its format.
    const f = decks[id].formatId || decks[id].format;
    const format = f && !sameFormat(decks[id], s.format) ? { formatId: f } : {};
    for (const m of list) notes[m.id] = Object.assign({}, notes[m.id], { deckId: id }, format);
    await chrome.storage.local.set(Object.fromEntries(list.map((m) => ['note:' + m.id, notes[m.id]])));
    const name = S.deckName(list[0], C);
    toast(tn('unfiled_done', list.length, { deck: format.formatId ? `${name} · ${formatOf(list[0])}` : name }));
    setFilter({ scope: scopeFor({ format: formatOf(list[0]), deck: name }), version: null });
    return;
  }
  if (act === 'merge') {
    const to = otherDecks(s)[$('#dt-merge').value];
    if (!to) return;
    const list = matches.filter((m) => inScope(m, s));
    if (!confirm(to.here ? tn('deck_merge_confirm', list.length, { from: s.deck, to: to.name })
      : tn('deck_move_confirm', list.length, { from: `${s.deck} · ${s.format}`, to: `${to.name} · ${to.label}` }))) return;
    // Every id this deck goes by in these matches (as recorded, or picked by hand) points to the other deck, and so do
    // the decks merged into it before.
    const raw = new Set(list.map((m) => (notes[m.id] && notes[m.id].deckId) || (m.myDeck && m.myDeck.id)).filter(Boolean));
    const now = new Set(list.map((m) => (S.myDeck(m, C) || {}).id).filter(Boolean));
    const next = { ...merges };
    for (const [id, x] of Object.entries(next)) if (now.has(x.id)) next[id] = { ...x, id: to.id, name: to.name };
    for (const id of raw) if (id !== to.id) next[id] = { id: to.id, name: to.name, from: s.deck };
    merges = next;
    openTool = null;
    if (!to.here) for (const m of list) notes[m.id] = Object.assign({}, notes[m.id], { formatId: to.format });
    await chrome.storage.local.set({ deckMerges: merges, ...(!to.here && Object.fromEntries(list.map((m) => ['note:' + m.id, notes[m.id]]))) });
    toast(t('deck_merged', { from: s.deck, to: to.here ? to.name : `${to.name} · ${to.label}` }));
    setFilter({ scope: scopeFor({ format: to.label, deck: to.name }), version: null });
    return;
  }
  if (act === 'split') {
    const inView = matches.filter((m) => inScope(m, s));
    const ids = new Set(inView.map((m) => (S.myDeck(m, C) || {}).id).filter(Boolean));
    merges = Object.fromEntries(Object.entries(merges).filter(([, to]) => !ids.has(to.id)));
    // The matches moved here from another format go back to it, and the view with them when none is left here.
    const away = inView.find((m) => S.formatKey(m, C) !== S.siteFormat(m, C));
    const items = unmove(inView);
    await chrome.storage.local.set({ deckMerges: merges, formatMoves, ...items });
    toast(t('deck_split_done'));
    if (away && !matches.some((m) => inScope(m, s))) setFilter({ scope: scopeFor({ format: formatOf(away), deck: deckName(away) }), version: null });
    else render();
  }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'dt-format') $('[data-dt="format"]').click(); });

function renderFilters(s, shown, list, vs, v) {
  $('#f-scope').value = JSON.stringify([s.format, s.deck]);
  $('#scope-title').textContent = s.deck !== null ? s.deck : t('scope_title_all');
  $('#scope-kicker').textContent = s.format !== null ? s.format : t('scope_any_format');
  const sel = $('#f-version'); // options carry version numbers; the state keeps the list itself, which survives renumbering
  sel.hidden = vs.list.length < 2;
  if (!sel.hidden) {
    const total = vs.list.reduce((n, x) => n + x.count, vs.unknown);
    sel.innerHTML = [...vs.list].reverse().map((x) => `<option value="${x.n}">${esc(t(x.key === vs.current ? 'version_current' : 'version_n', { n: x.n }))} (${x.count})</option>`).join('')
      + `<option value="all">${esc(t('versions_all'))} (${total})</option>`
      + (vs.unknown ? `<option value="?">${esc(t('version_unknown'))} (${vs.unknown})</option>` : '');
    sel.value = v === 'all' || v === '?' ? v : String(vs.list.find((x) => x.key === v).n);
  }
  $('#count').textContent = tn('n_matches', list.length) + (list.length !== shown.length ? t('of_total', { total: shown.length }) : '');
  $('#reset').classList.toggle('off', !scopeActive());
  $('#f-ranked').hidden = state.ranked === 'all' && !matches.some((m) => m.ranked); // only once a ranked match exists
  $('#facet').hidden = !state.opp;
  if (state.opp) $('#facet-label').textContent = t('opponent_facet', { label: facetLabel(state.opp.key) });
  for (const seg of document.querySelectorAll('.seg[data-filter]')) {
    for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', String(state[seg.dataset.filter] === b.dataset.value));
  }
}

// One component for every win/loss record: label, proportional bar (50 % tick), win rate, W–L.
// Below MIN_SAMPLE results (shared.js) a rate is noise: one dot per result and "too early" instead of a bar and a percentage.
// The ⓘ beside a table's title: a click, or a tap on a phone where nothing hovers, opens its explanation (#info-pop).
const infoBtn = (key) => `<button type="button" class="info-btn" data-info="${key}" aria-expanded="false" aria-controls="info-pop" aria-label="${esc(t('info_label'))}" title="${esc(t('info_label'))}"><svg class="i"><use href="#i-info"/></svg></button>`;
const { wl } = S;
// Secondary record cells: [{ key, title, r, cls }], each W–L plus the rate once the sample allows it.
// Their key is read by screen readers and shown in narrow windows, where the column captions are hidden.
const sideCells = (r) => [{ key: t('col_play'), title: t('on_play'), r: r.play }, { key: t('col_draw'), title: t('on_draw'), r: r.draw }];
const cmpCell = (label, r) => ({ key: label, title: t('cmp_title', { v: label }), r, cls: ' cmp' });
// Stacked like the main cell: the W–L, the rate below it once the sample allows one.
function subCell({ key, title, r, cls = '' }) {
  const n = count(r);
  return `<span class="rec-sub${n < MIN_SAMPLE ? ' early' : ''}${n ? '' : ' none'}${cls}" title="${esc(title)}"><span class="k">${esc(key)}</span>`
    + `<span class="wl">${n ? wl(r) : '—'}</span><b>${n >= MIN_SAMPLE ? pct(r) : ''}</b></span>`;
}
// Column captions above records that carry cells; `opens` rows end with an arrow (they open the matchup panel).
const recHead = (first, main, cells, opens = false) => `<div class="rec${cells.length ? ' cells' : ''} head${opens ? ' opens' : ''}"${cells.length ? ` style="--cells:${cells.length}"` : ''} aria-hidden="true"><span>${esc(first)}</span><span class="main">${esc(main)}</span>`
  + `${cells.map((c) => `<span title="${esc(c.title)}">${esc(c.key)}</span>`).join('')}${opens ? '<span></span>' : ''}</div>`; // .main spans the bar and the rate
// The name in bold with an optional note below (a deck's format, a matchup's size); the W–L large with the rate below:
// over a few dozen matches the record is the fact, the rate an estimate.
function rec(labelHtml, r, { tag = 'div', attrs = '', cells = [], opens = false, note = '' } = {}) {
  const n = count(r);
  const aria = n ? [tn('wins', r.W), tn('losses', r.L), r.D ? tn('draws', r.D) : ''].filter(Boolean).join(', ') : t('no_data');
  const early = n < MIN_SAMPLE;
  const marks = early
    ? `<span class="dots" role="img" aria-label="${esc(aria)}" title="${esc(aria)}">${'<i class="w"></i>'.repeat(r.W)}${'<i class="d"></i>'.repeat(r.D)}${'<i class="l"></i>'.repeat(r.L)}</span>`
    : `<span class="bar" role="img" aria-label="${esc(aria)}" title="${esc(aria)}">${[['w', r.W], ['d', r.D], ['l', r.L]].filter(([, v]) => v)
      .map(([c, v]) => `<i class="${c}" style="flex-grow:${v}"></i>`).join('')}</span>`;
  const rate = !n ? '<span class="early">—</span>' : early ? `<span class="early" title="${esc(t('too_early_title', { n: MIN_SAMPLE }))}">${esc(t('too_early'))}</span>` : pct(r);
  const cls = `rec${cells.length ? ' cells' : ''}${opens ? ' opens' : ''}`;
  return `<${tag} class="${cls}" ${cells.length ? `style="--cells:${cells.length}" ` : ''}${attrs}>
    <span class="rec-name"><span class="rec-label">${labelHtml}</span>${note ? `<span class="rec-note">${esc(note)}</span>` : ''}</span>
    ${marks}
    <span class="rec-main"><span class="rec-count">${wl(r)}</span><span class="rec-pct">${rate}</span></span>${cells.length ? `<span class="rec-cells">${cells.map(subCell).join('')}</span>` : ''}${opens ? '<svg class="i open-chev" aria-hidden="true"><use href="#i-chevron"/></svg>' : ''}
  </${tag}>`;
}

function renderOverview(list) {
  // Everything in matches: play/draw and the kept 7 or mulligan are those of game 1.
  const ctx = { play: tally(), draw: tally(), keep: tally(), mull: tally(), tilt: tally(), rest: tally() };
  const tilt = S.afterTwoLosses(matches); // the runs go by every match I played, whatever the filters
  for (const x of list) {
    if (isLive(x) || !x.result) continue; // a match in progress has no record yet
    const p = S.matchOnPlay(x);
    if (p !== null) ctx[p ? 'play' : 'draw'][x.result]++;
    const g1 = S.firstGame(x);
    const k = g1 && g1.mulligans[x.mySeat]; // unknown when the tracker missed the hand
    if (Number.isInteger(k)) ctx[k ? 'mull' : 'keep'][x.result]++;
    ctx[tilt.has(x.id) ? 'tilt' : 'rest'][x.result]++;
  }
  const row = (label, k) => rec(esc(label), ctx[k]);
  $('#overview').innerHTML = `<h2 class="panel-title">${esc(t('by_context'))}${infoBtn('info_context')}</h2>
    ${row(t('on_play'), 'play')}${row(t('on_draw'), 'draw')}${row(t('kept_seven'), 'keep')}${row(t('after_mulligan'), 'mull')}${
    row(t('after_two_losses'), 'tilt')}${row(t('rest_of_time'), 'rest')}`;
}

// My results by the lands in my kept hand, in games; a land is a card I once played as one, in any match (S.landNames).
function renderLands(list) {
  const r = S.landRecords(list, S.landNames(matches, C), C);
  const label = [t('lands_0_1'), t('lands_n', { n: 2 }), t('lands_n', { n: 3 }), t('lands_4')];
  $('#lands').innerHTML = `<h2 class="panel-title">${esc(t('by_lands'))}${infoBtn('info_lands')}</h2>${recHead(t('col_lands'), t('col_games'), sideCells(S.records([])))}${
    r.map((x, i) => rec(esc(label[i]), x.all, { note: count(x.all) ? tn('n_games', count(x.all)) : '', cells: sideCells(x) })).join('')}`;
}

// --- my cards: the results of the games where I drew each card, beside those where it stayed in my library ---
// Counted in games (a card is drawn in a game). The gap between the two rates, in points, sorts the list once both
// have MIN_SAMPLE results: a link between drawing the card and winning, not proof that the card wins. A click on a
// column's head sorts by it instead (best first, the names from A, the least used first), again reverses it; a rate
// under MIN_SAMPLE games never ranks before one that has them. Every card of the list in view is listed, a 100-card
// Duel Commander deck as much as a 60-card one; the cards it no longer has wait below, folded. Each card counts the
// games where it was in my deck, whatever the version.
const winRate = (r) => (r.W + r.L ? r.W / (r.W + r.L) : null);
function cardGap(x) { // in points, null until both sides have MIN_SAMPLE games (also on the stats image)
  return count(x.drawn) >= MIN_SAMPLE && count(x.notDrawn) >= MIN_SAMPLE && winRate(x.drawn) !== null && winRate(x.notDrawn) !== null
    ? Math.round(100 * winRate(x.drawn)) - Math.round(100 * winRate(x.notDrawn)) : null;
}
// How often I cast a drawn card or got it onto my battlefield, null under MIN_SAMPLE drawn games that record it.
const useRate = (x) => (count(x.drawnTracked) >= MIN_SAMPLE
  ? count(x.used) / count(x.drawnTracked) : null);
function renderCards(s, list, deck) {
  const el = $('#cards-panel');
  if (s.deck === null) { // a card's results only mean something within one deck
    el.innerHTML = `<p class="muted cards-note">${esc(t('cards_needs_deck'))}</p>`;
    return;
  }
  if (state.tab === 'cards') resolveNames(rawCardNames(list));
  // Played and In play appear once a game records them (since 1.5.6). Each cell says on hover what its numbers count,
  // since the column names are far up a long list.
  const tracked = list.some((m) => m.games.some((g) => g.played));
  const by = state.cardSort === 'used' && !tracked ? 'gap' : state.cardSort;
  const dir = state.cardRev ? -1 : 1;
  const up = by === 'name' || by === 'used'; // A to Z, the least used first: the rest sorts the best first
  const key = (x) => (by === 'gap' ? x.gap : by === 'used' ? x.use : count(x[by]) >= MIN_SAMPLE ? winRate(x[by]) : null);
  const rows = S.cardStats(list, C).map((x) => Object.assign(x, { gap: cardGap(x), use: useRate(x) }))
    .filter((x) => count(x.drawn) || count(x.opening) || count(x.board))
    .sort((a, b) => (by === 'name' ? dir * a.name.localeCompare(b.name, locale)
      : (key(a) === null) - (key(b) === null) || dir * (up ? (key(a) || 0) - (key(b) || 0) : (key(b) || 0) - (key(a) || 0)))
      || count(b.drawn) - count(a.drawn) || count(b.opening) - count(a.opening) || a.name.localeCompare(b.name, locale));
  const tip = (k, r, vars) => (count(r) ? t(k, { wl: wl(r), n: count(r), rate: count(r) >= MIN_SAMPLE ? t('win_rate_text', { pct: pct(r) }) : t('glance_early'), ...vars }) : t('cell_none'));
  const cells = (x) => [
    { key: t('col_not_drawn'), title: tip('cell_not_drawn', x.notDrawn), r: x.notDrawn },
    { key: t('col_opening'), title: tip('cell_opening', x.opening), r: x.opening },
    { key: t('col_later'), title: tip('cell_later', x.later), r: x.later },
    ...(tracked ? [{ key: t('col_played'), title: tip('cell_played', x.played, { p: count(x.played), d: count(x.drawnTracked) }), r: x.played },
      { key: t('col_board'), title: tip('cell_board', x.board, { o: count(x.boardOnly) }), r: x.board }] : []),
  ];
  // The head: each column sorts the list; the arrow says which and which way (down: best first, Z to A, or the most used
  // first).
  const sortBtn = (col, label, title = '') => {
    const on = by === col;
    const down = on && (col === 'name' || col === 'used' ? state.cardRev : !state.cardRev);
    const aria = t('sort_by', { col: label }) + (on ? ` (${t(down ? 'sort_desc' : 'sort_asc')})` : '');
    return `<button type="button" class="sort" data-card-sort="${col}" aria-pressed="${on}" aria-label="${esc(aria)}"${title ? ` title="${esc(title)}"` : ''}>`
      + `${esc(label)}${on ? `<span class="arrow" aria-hidden="true">${down ? '↓' : '↑'}</span>` : ''}</button>`;
  };
  const head = `<div class="rec cells head" style="--cells:${tracked ? 5 : 3}"><span>${sortBtn('name', t('col_card'))} · ${sortBtn('gap', t('col_gap'), t('gap_sort_title'))}${tracked ? ` · ${sortBtn('used', t('col_used'), t('used_sort_title'))}` : ''}</span>`
    + `<span class="main">${sortBtn('drawn', t('col_drawn'))}</span><span>${sortBtn('notDrawn', t('col_not_drawn'), t('not_drawn_title'))}</span>`
    + `<span>${sortBtn('opening', t('col_opening'), t('opening_title'))}</span><span>${sortBtn('later', t('col_later'), t('later_title'))}</span>`
    + (tracked ? `<span>${sortBtn('played', t('col_played'), t('played_title'))}</span><span>${sortBtn('board', t('col_board'), t('board_title'))}</span>` : '') + '</div>';
  // Beside the name: the gap, or how often the card is used when sorting by it; "new" on a card the list just got.
  const row = (x) => {
    const g = by === 'used'
      ? (x.use === null ? '' : ` <span class="gap" title="${esc(t('used_title', { u: count(x.used), d: count(x.drawnTracked) }))}">${percent(x.use)}</span>`)
      : x.gap === null ? '' : ` <span class="gap ${x.gap > 0 ? 'up' : x.gap < 0 ? 'down' : ''}" title="${esc(t('gap_title', { d: x.gap }))}">${x.gap > 0 ? '+' : x.gap < 0 ? '−' : '±'}${Math.abs(x.gap)}</span>`;
    const fresh = deck && deck.added.has(x.name) ? ` <span class="new" title="${esc(t('card_new_title', { n: deck.ref.n }))}">${esc(t('card_new'))}</span>` : '';
    return rec(cardLink(x.name) + fresh + g, x.drawn, { cells: cells(x), attrs: `title="${esc(tip('cell_drawn', x.drawn))}"` });
  };
  const kept = deck ? rows.filter((x) => deck.in.has(x.name)) : rows;
  const cut = deck ? rows.filter((x) => !deck.in.has(x.name)) : [];
  const folded = cut.length ? `<details class="cut-cards"${el.querySelector('.cut-cards[open]') ? ' open' : ''}><summary>${esc(tn('cards_cut', cut.length))}</summary>${cut.map(row).join('')}</details>` : '';
  const recorded = list.some((m) => m.games.some((g) => g.drawn));
  const body = !rows.length ? `<p class="muted cards-note">${esc(t('cards_none'))}</p>` : head + kept.map(row).join('') + folded;
  el.innerHTML = `<h2 class="panel-title">${esc(t('by_card'))}${infoBtn('info_cards')}</h2>`
    + (recorded ? '' : `<p class="muted cards-note">${esc(t('cards_since'))}</p>`) + body;
}

// --- their cards: the opponents' cards that hurt me most, in games (S.theirCardStats) ---
// Each card they played (cast, land, ability, trigger) against this deck: my results in those games, beside the other
// games against the same archetypes. Sorted by default by my win rate when they play it, the lowest first, as if each card
// had started at 1–1 (the matchups' rate) so that a card seen once does not lead; or by what each card cost me (the gap
// between the two, each side so counted, times the games it was played in); the gap beside the name shows once both
// sides have MIN_SAMPLE games. Cards played in a single game fold at the bottom. A click on a row shows its matches in the history.
function theirGap(x) {
  return count(x.played) >= MIN_SAMPLE && count(x.notPlayed) >= MIN_SAMPLE && winRate(x.played) !== null && winRate(x.notPlayed) !== null
    ? Math.round(100 * winRate(x.played)) - Math.round(100 * winRate(x.notPlayed)) : null;
}
// The title, the explanation and the search stay in place across redraws (typing goes on): only the list is redrawn.
let theirQ = '';
function renderTheirCards(s, list) {
  const panel = $('#theirs-panel');
  if (!panel.querySelector('#their-list')) {
    panel.innerHTML = `<h2 class="panel-title"></h2><p class="muted cards-note" id="their-intro"></p><div class="their-search"><label class="search"><svg class="i"><use href="#i-search"/></svg>`
      + `<input id="their-q" type="search"></label></div><div id="their-list"></div>`;
    panel.querySelector('#their-q').addEventListener('input', (e) => { theirQ = e.target.value; render(); });
  }
  panel.querySelector('.panel-title').innerHTML = `${esc(t('their_title'))}${infoBtn('info_their_cards')}`;
  const q = panel.querySelector('#their-q');
  q.placeholder = t('their_search');
  q.setAttribute('aria-label', t('their_search'));
  panel.querySelector('#their-intro').textContent = t(s.deck === null ? 'their_needs_deck' : 'their_intro');
  panel.querySelector('.their-search').hidden = s.deck === null;
  const el = panel.querySelector('#their-list');
  if (s.deck === null) { el.innerHTML = ''; return; }
  const all = S.theirCardStats(list, C, (m) => oppKey(m)[0]).map((x) => Object.assign(x, { gap: theirGap(x), hurt: count(x.played) * (rate(x.played) - rate(x.notPlayed)) }));
  const fold = (x) => x.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const rows = all.filter((x) => fold(x.name).includes(fold(theirQ.trim())));
  const by = state.theirSort;
  const dir = state.theirRev ? -1 : 1;
  rows.sort((a, b) => dir * (by === 'name' ? a.name.localeCompare(b.name, locale) : by === 'hurt' ? a.hurt - b.hurt : rate(a.played) - rate(b.played))
    || count(b.played) - count(a.played) || a.name.localeCompare(b.name, locale));
  const tip = (k, r) => (count(r) ? t(k, { wl: wl(r), n: count(r), rate: count(r) >= MIN_SAMPLE ? t('win_rate_text', { pct: pct(r) }) : t('glance_early') }) : t('cell_none'));
  const sortBtn = (col, label, title = '') => {
    const on = by === col;
    const down = on && (col === 'name' ? state.theirRev : !state.theirRev);
    const aria = t('sort_by', { col: label }) + (on ? ` (${t(down ? 'sort_desc' : 'sort_asc')})` : '');
    return `<button type="button" class="sort" data-their-sort="${col}" aria-pressed="${on}" aria-label="${esc(aria)}"${title ? ` title="${esc(title)}"` : ''}>`
      + `${esc(label)}${on ? `<span class="arrow" aria-hidden="true">${down ? '↓' : '↑'}</span>` : ''}</button>`;
  };
  const head = `<div class="rec cells head" style="--cells:1"><span>${sortBtn('name', t('col_card'))} · ${sortBtn('hurt', t('col_gap'), t('their_gap_sort_title'))}</span>`
    + `<span class="main">${sortBtn('rate', t('col_their_played'), t('their_rate_sort_title'))}</span><span>${esc(t('col_their_not_played'))}</span></div>`;
  const by2 = (x) => [...x.keys].sort((a, b) => count(b[1]) - count(a[1])).map(([key]) => facetLabel(key));
  const row = (x) => {
    const g = x.gap === null ? '' : ` <span class="gap ${x.gap > 0 ? 'up' : x.gap < 0 ? 'down' : ''}" title="${esc(t('their_gap_title', { d: x.gap }))}">${x.gap > 0 ? '+' : x.gap < 0 ? '−' : '±'}${Math.abs(x.gap)}</span>`;
    const who = by2(x);
    const note = `${tn('n_games', count(x.played))} · ${who.slice(0, 2).join(', ')}${who.length > 2 ? ` +${who.length - 2}` : ''}`;
    return rec(cardLink(x.name) + g, x.played, { attrs: `data-their-card="${esc(x.name)}" title="${esc(tip('cell_their_played', x.played))}"`, note,
      cells: [{ key: t('col_their_not_played'), title: tip('cell_their_not_played', x.notPlayed), r: x.notPlayed }] });
  };
  // A search shows every card it finds, those played once included.
  const searching = theirQ.trim() !== '';
  const kept = searching ? rows : rows.filter((x) => count(x.played) > 1);
  const once = searching ? [] : rows.filter((x) => count(x.played) === 1);
  const folded = once.length ? `<details class="cut-cards"${el.querySelector('.cut-cards[open]') ? ' open' : ''}><summary>${esc(tn('their_once', once.length))}</summary>${once.map(row).join('')}</details>` : '';
  el.innerHTML = !all.length ? `<p class="muted cards-note">${esc(t('their_cards_none'))}</p>`
    : !rows.length ? `<p class="muted cards-note">${esc(t('their_search_none'))}</p>` : head + kept.map(row).join('') + folded;
}

// --- at a glance: the win rate in matches and the latest FORM matches, each one detailed on hover ---
const FORM = 20;
function renderGlance(list, cmp, s) {
  const el = $('#glance');
  const done = list.filter((x) => x.result && !isLive(x)).sort((a, b) => a.startedAt - b.startedAt);
  el.hidden = !done.length;
  if (!done.length) return;
  const n = done.length;
  const r = S.records(done);
  let mulls = 0; let played = 0; let time = 0; let timed = 0; // matches imported from the site's history have no games
  for (const x of done) {
    const known = x.games.filter((gm) => Number.isInteger(gm.mulligans[x.mySeat])); // a hand the tracker missed counts for nothing
    if (known.length) played++;
    for (const gm of known) mulls += gm.mulligans[x.mySeat];
    if (x.endedAt) { time += x.endedAt - x.startedAt; timed++; }
  }
  const enough = (x) => count(x) >= MIN_SAMPLE;
  const record = (x) => `${wl(x)}${enough(x) ? ` <span class="muted">· ${pct(x)}</span>` : ''}`;
  const fact = (label, value, cls = '') => `<div${cls ? ` class="${cls}"` : ''}><dt>${esc(label)}</dt><dd>${value}</dd></div>`;
  // How often I start on the play, whatever the result: matches whose first game is known, as in the records above.
  const onPlayN = count(r.play), knownN = onPlayN + count(r.draw);
  const facts = [
    fact(t('matches'), record(r.m)),
    cmp ? fact(`${cmp.label} · ${t('matches')}`, record(S.records(cmp.list).m), 'cmp') : '',
    fact(`${t('on_play')} (${onPlayN})`, record(r.play)), // the number of matches in the label: 4–3 reads as 7 at once
    fact(`${t('on_draw')} (${knownN - onPlayN})`, record(r.draw)),
    knownN ? fact(t('fact_play_share'), `<span title="${esc(t('play_share_hint', { play: onPlayN, n: knownN }))}">${percent(onPlayN / knownN)} <span class="muted">${esc(t('of_matches'))}</span></span>`) : '',
    played ? fact(t('fact_mulligans'), `${(mulls / played).toLocaleString(locale, { maximumFractionDigits: 2, minimumFractionDigits: 2 })} <span class="muted">${esc(t('per_match'))}</span>`) : '',
    timed ? fact(t('fact_duration'), `${Math.max(1, Math.round(time / timed / 60000))} ${esc(t('min'))} <span class="muted">${esc(t('per_match'))}</span>`) : '',
  ].join('');
  const hero = `<b class="hero-n">${enough(r.m) ? pct(r.m) : wl(r.m)}</b><span class="hero-l">${esc(t(enough(r.m) ? 'glance_rate' : 'glance_early'))}<br><span class="muted">${esc(tn('glance_over', n))}</span></span>`;
  const square = (x) => `<button type="button" class="${esc(x.result)}" data-show="${esc(x.id)}" aria-label="${esc([resultLabel(x.result), scoreText(x), oppLabel(x), archetype(x)].filter(Boolean).join(' · '))}"><i></i></button>`;
  el.innerHTML = `${infoBtn('info_glance')}<div class="glance-head"><div class="hero">${hero}</div><dl class="glance-facts">${facts}</dl></div>
    <div class="glance-form"><h3>${esc(t('recent_form', { n: Math.min(FORM, n) }))}</h3><div class="form-strip">${done.slice(-FORM).map(square).join('')}</div>
    <div class="form-tip" hidden></div></div>${ladderChart(s)}`;
}
// A square's card, on hover or keyboard focus: the result, the opponent, their archetype, my deck and the format, when.
function formCard(e) {
  const b = e.target.closest && e.target.closest('.form-strip button');
  const tip = $('#glance .glance-form .form-tip');
  if (!tip) return;
  const m = b && matches.find((x) => x.id === b.dataset.show);
  if (!m) { tip.hidden = true; return; }
  tip.innerHTML = matchTip(m);
  const box = tip.parentElement.getBoundingClientRect();
  const r = b.getBoundingClientRect();
  placeTip(tip, r.left + r.width / 2 - box.left, r.top - box.top);
}
function matchTip(m) {
  const arch = archetype(m) || (guessFor(m) || {}).name;
  return `<p class="form-tip-head">${resultBadge(m)} <b>${esc(scoreText(m))}</b></p>`
    + `<p><span class="opp-name">${esc(t('ov_against', { opp: oppLabel(m) }))}</span> ${pips(colorsOf(m))}</p>`
    + (arch ? `<p><span class="tag${archetype(m) ? '' : ' guess'}">${esc(arch)}</span></p>` : '')
    + `<p class="muted">${esc(deckName(m))} · ${esc(fmt(m))}</p><p class="muted">${esc(ago(m.startedAt))}</p>`;
}
// A card above a point (x, top in px within the card's parent), kept inside the parent near its edges.
function placeTip(tip, x, top) {
  const w = tip.parentElement.getBoundingClientRect().width;
  tip.style.left = x + 'px';
  tip.style.top = top + 'px';
  tip.dataset.side = x < 120 ? 'start' : x > w - 120 ? 'end' : 'mid';
  tip.hidden = false;
}

// My rating, under the recent form: my score on the format's ladder as each ranked match started (hook.js), whatever
// the deck, over the period in view; with every format in view, the format of my last rated match. A score is read as
// a match starts, so a match's own result shows at the next one. One point per match, evenly spaced, LADDER_STEP apart at
// most (a few matches make a short line, not one stretched across the panel); with a single match, its score alone.
// Where a day (a session) starts, a hairline (up to 30 of them) and its date when there is room. Drawn in % across, so it
// follows the panel's width without measuring it; the axis values and the dates are HTML beside it. A point's match
// shows on hover, or with the arrows once the chart has the focus.
const LADDER_H = 140;
const LADDER_STEP = 56; // px
let ladderPts = []; // the points drawn: { m, score, provisional, x (%), y (px) }
let ladderAt = -1; // the point whose card shows
const signed = (d) => formatter('signed', { signDisplay: 'exceptZero' }, Intl.NumberFormat).format(d);
const dayShort = (ts) => formatter('dm', { day: 'numeric', month: 'short' }).format(ts);
function ladderChart(s) {
  ladderPts = []; ladderAt = -1;
  if (state.ranked === 'unranked') return '';
  const since = state.period === 'all' ? 0 : Date.now() - Number(state.period) * 864e5;
  const all = S.ladderSeries(matches.filter((m) => m.startedAt >= since && !S.vsAI(m)), account);
  const format = s.format || (all.length ? formatOf(all[all.length - 1].m) : null);
  const pts = all.filter((p) => formatOf(p.m) === format);
  const n = pts.length;
  if (!n) return '';
  const first = pts[0], last = pts[n - 1];
  const num = (v) => S.num(v, locale);
  const now = `<b>${esc(num(last.score))}</b>${last.provisional ? ` <span class="muted">(${esc(t('rating_provisional'))})</span>` : ''}`;
  const head = (since) => `<div class="ladder-head"><h3>${esc(t('ladder_title', { format }))}</h3><p>${now}${since ? ` <span class="muted">${esc(since)}</span>` : ''}</p></div>`;
  if (n === 1) return `<div class="glance-ladder">${head('')}<p class="muted ladder-note">${esc(t('ladder_one'))}</p></div>`;
  const steps = Math.max(2, n - 1); // two matches still get room for two dates
  const ticks = S.niceTicks(Math.min(...pts.map((p) => p.score)), Math.max(...pts.map((p) => p.score)));
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const y = (v) => +(4 + (1 - (v - lo) / (hi - lo)) * (LADDER_H - 8)).toFixed(1);
  ladderPts = pts.map((p, i) => ({ ...p, x: +((i / (n - 1)) * 100).toFixed(3), y: y(p.score) }));
  const P = ladderPts;
  const day = (i) => new Date(P[i].m.startedAt).toDateString();
  const starts = [...P.keys()].filter((i) => !i || day(i) !== day(i - 1)); // the first point of each day
  const days = []; // those whose date shows: far enough from the last one shown, 12% or 64px on a short line
  const apart = Math.max(12, 6400 / (steps * LADDER_STEP));
  for (const i of starts) if (!days.length || P[i].x - P[days[days.length - 1]].x >= apart) days.push(i);
  const vline = (cls, x) => `<line class="${cls}" x1="${x}" x2="${x}" y1="0" y2="${LADDER_H}"/>`;
  const plot = [
    ...ticks.map((v) => `<line class="grid" x1="0" x2="100%" y1="${y(v)}" y2="${y(v)}"/>`),
    ...(starts.length <= 30 ? starts : days).filter(Boolean).map((i) => vline('day', `${+((P[i - 1].x + P[i].x) / 2).toFixed(3)}%`)),
    vline('cross', 0).replace('/>', ' visibility="hidden"/>'),
    ...P.slice(1).map((p, i) => `<line class="seg" x1="${P[i].x}%" y1="${P[i].y}" x2="${p.x}%" y2="${p.y}"/>`),
    ...P.map((p, i) => (n <= 30 || i === n - 1 ? `<circle class="pt" cx="${p.x}%" cy="${p.y}" r="4"/>` : '')),
    '<circle class="pt on" cx="0" cy="0" r="6" visibility="hidden"/>',
  ].join('');
  const since1 = t('ladder_since', { delta: signed(last.score - first.score), date: dayShort(first.m.startedAt) });
  const label = t('ladder_label', { format, from: num(first.score), to: num(last.score), n });
  return `<div class="glance-ladder">${head(since1)}
    <div class="ladder-chart"><div class="ladder-y" aria-hidden="true"><i>${esc(num(hi))}</i>${ticks.map((v) => `<span style="top:${y(v)}px">${esc(num(v))}</span>`).join('')}</div>
    <div class="ladder-main" style="max-width:${steps * LADDER_STEP + 6}px"><svg class="ladder-plot" height="${LADDER_H}" role="img" tabindex="0" aria-label="${esc(label)}">${plot}</svg>
    <div class="ladder-x" aria-hidden="true">${days.map((i) => `<span${P[i].x < 6 ? ' class="start"' : P[i].x > 94 ? ' class="end"' : ''} style="left:${P[i].x}%">${esc(dayShort(P[i].m.startedAt))}</span>`).join('')}</div></div></div>
    <p class="muted ladder-note">${esc(t('ladder_note'))}</p><div class="form-tip" hidden></div></div>`;
}
// The card of a point (-1: none), with what its match did to my score once the next one tells (ladderSteps).
function ladderPoint(i) {
  const box = $('#glance .glance-ladder');
  if (!box || i === ladderAt) return;
  const svg = box.querySelector('.ladder-plot');
  const tip = box.querySelector('.form-tip');
  const p = ladderPts[i];
  ladderAt = p ? i : -1;
  for (const el of svg.querySelectorAll('.cross, .on')) el.setAttribute('visibility', p ? 'visible' : 'hidden');
  if (!p) { tip.hidden = true; return; }
  const cross = svg.querySelector('.cross');
  cross.setAttribute('x1', p.x + '%'); cross.setAttribute('x2', p.x + '%');
  svg.querySelector('.on').setAttribute('cx', p.x + '%'); svg.querySelector('.on').setAttribute('cy', p.y);
  const step = ladderSteps.get(p.m.id);
  const [lead, rest] = step ? [signed(step.to - step.from), stepRest(step)] : [S.num(p.score, locale), t('ratings_at_start')];
  tip.innerHTML = `<p class="form-tip-head"><b>${esc(lead)}</b> <span class="muted">${esc(rest)}</span></p>${matchTip(p.m)}`;
  const r = svg.getBoundingClientRect(), b = box.getBoundingClientRect();
  placeTip(tip, r.left - b.left + (p.x / 100) * r.width, r.top - b.top + p.y);
}

// A rate needs enough matches to rank: under MIN_SAMPLE a matchup sorts after the ones that have them.
// Best or worst: the rate as if each matchup had started at 1–1 (a draw half a win), so that a few matches weigh less
// than many: 8–1 ranks before 3–0, which ranks before 1–0. The rate shown stays the real one.
const rate = (r) => (r.W + r.D / 2 + 1) / (count(r) + 2);
function sortRows(rows, how) {
  const by = {
    worst: (a, b) => rate(a.r.m) - rate(b.r.m) || b.n - a.n,
    best: (a, b) => rate(b.r.m) - rate(a.r.m) || b.n - a.n,
    n: (a, b) => b.n - a.n,
  };
  return rows.sort((a, b) => (by[how] || by.n)(a, b) || count(b.c) - count(a.c));
}

// kind 'opp': the matchup guide, whose rows open the matchup panel; kind 'deck': my decks, whose rows scope the page.
// cmp: { label, list }, another list version whose match record sits beside each matchup.
function renderBreakdown(sel, list, keyOf, kind, cmp = null) {
  const groups = new Map();
  const group = (m) => {
    const [key, label, text, note = ''] = keyOf(m);
    if (!groups.has(key)) groups.set(key, { key, label, text, note, list: [], cmp: [] });
    return groups.get(key);
  };
  for (const m of list) group(m).list.push(m);
  if (cmp) for (const m of cmp.list) group(m).cmp.push(m);
  // Only groups with a finished match (in either version): an in-progress match has no record yet.
  const rows = sortRows([...groups.values()].map((e) => Object.assign(e, { r: S.records(e.list), c: S.records(e.cmp).m, n: e.list.length }))
    .filter((e) => count(e.r.m) || count(e.c)), kind === 'opp' ? state.sort : 'n');
  const opp = kind === 'opp';
  const cellsOf = (r, c) => [...(opp ? sideCells(r) : []), ...(cmp ? [cmpCell(cmp.label, c)] : [])];
  const button = (e) => {
    const title = opp ? t('open_matchup', { label: e.text }) : t('only_show', { label: e.text });
    const attrs = `type="button" data-kind="${kind}" data-key="${esc(e.key)}" title="${esc(title)}"`
      + (opp ? ` aria-controls="drawer" aria-expanded="${!!drawer && drawer.key === e.key}"` : '');
    const note = opp ? (count(e.r.m) ? tn('n_matches', count(e.r.m)) : '') : e.note;
    return rec(e.label, e.r.m, { tag: 'button', attrs, cells: cellsOf(e.r, e.c), opens: opp, note });
  };
  // Past MAX_ROWS archetypes, the ones met in a single match fold into one row, whatever the sort (never a fold of one).
  const MAX_ROWS = 20;
  const once = opp && rows.length > MAX_ROWS ? rows.filter((e) => e.n === 1) : [];
  const fold = once.length > 1;
  const rare = fold ? once : [];
  let html = (fold ? rows.filter((e) => e.n > 1) : rows).map(button).join('');
  if (fold) {
    const sum = S.records(rare.flatMap((e) => e.list));
    const c = S.records(rare.flatMap((e) => e.cmp)).m;
    const open = !!($(sel).querySelector('details.others') || {}).open || rare.some((e) => drawer && drawer.key === e.key);
    html += `<details class="others"${open ? ' open' : ''}><summary>${rec(`<svg class="i chev" aria-hidden="true"><use href="#i-chevron"/></svg>${esc(tn('others', rare.length))}`, sum.m, { tag: 'span', cells: cellsOf(sum, c), opens: opp })}</summary>${rare.map(button).join('')}</details>`;
  }
  if (html) html = recHead(t(opp ? 'col_archetype' : 'col_deck'), t('matches'), cellsOf(S.records([]), S.tally()), opp) + html;
  $(sel).innerHTML = html || `<p class="muted" style="padding:6px 8px 10px">${esc(t(scopeActive() ? 'no_finished_selection' : 'no_finished_all'))}</p>`;
}

// --- matchup panel: one archetype against the deck in view, its cards, its matches ---
function renderDrawer(s, stats, vs) {
  const el = $('#drawer');
  const list = drawer ? stats.filter((m) => oppKey(m)[0] === drawer.key) : [];
  if (drawer && !list.length) drawer = null; // gone from the page's scope
  el.hidden = !drawer;
  document.body.classList.toggle('drawer-open', !!drawer);
  if (!drawer) return;
  if (s.deck !== null) resolveNames(rawCardNames(list)); // the side plan's names: one deck's cards, as My cards asks for them
  const r = S.records(list);
  const stat = (label, x) => `<div><dt>${esc(label)}</dt><dd><b>${wl(x)}</b>${count(x) >= MIN_SAMPLE ? ` · ${pct(x)}` : ''}</dd></div>`;
  const byKey = new Map(); // version key -> these matches played with it
  if (vs.list.length > 1) for (const m of scoped('all')) if (oppKey(m)[0] === drawer.key) { const k = versionKey(m); byKey.set(k, [...(byKey.get(k) || []), m]); }
  const byVersion = vs.list.length > 1 ? [...vs.list].reverse().map((x) => {
    const rr = S.records(byKey.get(x.key) || []).m;
    return count(rr) ? `<li>${esc(t('version_n', { n: x.n }))} <b>${wl(rr)}</b></li>` : '';
  }).join('') : '';
  const seen = new Map(); // card -> number of these matches where it showed up
  for (const m of list) for (const name of new Set(oppCards(m))) seen.set(name, (seen.get(name) || 0) + 1);
  const cards = [...seen].filter(([n]) => !S.BASIC.test(n)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], locale)).slice(0, 24)
    .map(([name, n]) => `<li>${cardLink(name)} <span class="muted">${esc(t('seen_in', { n, total: list.length }))}</span></li>`).join('');
  const where = s.deck !== null ? t('scope_deck', { deck: s.deck, format: s.format }) : s.format !== null ? t('scope_all_format', { format: s.format }) : t('scope_all');
  const ver = vs.list.find((x) => x.key === activeVersion(vs));
  // My usual sideboarding here, with the deck in view: across decks it would mean nothing, and "Unknown" is any deck.
  const side = s.deck === null ? `<p class="muted">${esc(t('side_needs_deck'))}</p>`
    : s.deck === t('unknown') ? `<p class="muted">${esc(t('side_unknown_deck'))}</p>` : sidePlanBlock(S.sidePlan(list, C));
  // Whether that sideboarding works: game 1 against the games after it, in games. Shown once a game after side exists
  // (a Bo1 has none).
  const sr = S.sideRecords(list);
  const sided = count(sr.post) ? `<section><h3>${esc(t('side_games'))}${infoBtn('info_side_games')}</h3>`
    + `${rec(esc(t('side_g1')), sr.g1)}${rec(esc(t('side_post')), sr.post)}</section>` : '';
  // An archetype (not a colour group) can be renamed on every match filed under it: tagged by hand, recognized, or a
  // commander. A name already used merges the two.
  const name = drawer.key.startsWith('a:') ? drawer.key.slice(2) : null;
  const rename = name ? `<button class="icon-btn" data-rename aria-label="${esc(t('rename_archetype'))}" title="${esc(t('rename_archetype'))}"><svg class="i"><use href="#i-pencil"/></svg></button>` : '';
  const renaming = name && drawer.renaming ? `<form class="rename" data-rename-form><input name="to" list="archetypes" value="${esc(name)}" aria-label="${esc(t('rename_archetype'))}" required>`
    + `<button class="btn primary">${esc(t('rename_save'))}</button><button type="button" class="btn" data-rename-cancel>${esc(t('ov_cancel'))}</button></form>` : '';
  el.innerHTML = `<header><h2 id="drawer-title">${oppKey(list[0])[1]}</h2>${rename}<button class="icon-btn" data-close-drawer aria-label="${esc(t('drawer_close'))}" title="${esc(t('drawer_close'))}"><svg class="i"><use href="#i-x"/></svg></button></header>
    ${renaming}
    <p class="muted drawer-scope">${esc(where)}${ver ? ` · ${esc(t('version_n', { n: ver.n }))}` : ''}</p>
    <dl class="drawer-stats">${stat(t('matches'), r.m)}${stat(t('on_play'), r.play)}${stat(t('on_draw'), r.draw)}</dl>
    <section><h3>${esc(t('side_plan'))}</h3>${side}</section>
    ${sided}
    ${byVersion ? `<section><h3>${esc(t('by_version'))}</h3><ul class="versions-list">${byVersion}</ul></section>` : ''}
    ${cards ? `<section><h3>${esc(t('cards_seen_there'))}</h3><ul class="seen-list">${cards}</ul></section>` : ''}
    <section><h3>${esc(t('matches_vs'))}</h3><ul class="drawer-matches">${list.map((m) => `<li><button class="drawer-match" data-show="${esc(m.id)}">${resultBadge(m)}`
      + `<span class="who"><span class="opp-name">${esc(oppLabel(m))}</span><span class="muted">${esc(ago(m.startedAt))}</span></span><span class="score">${scoreText(m)}</span></button></li>`).join('')}</ul></section>
    <div><button class="btn" data-filter-matchup>${esc(t('filter_matchup'))}</button></div>`;
}
// The cards I usually bring in and take out after game 1, each with the share of matches where I did.
function sidePlanBlock(plan) {
  if (!plan.matches) return `<p class="muted">${esc(t('side_none'))}</p>`;
  const item = (x, dir) => `<li><span class="chg ${dir > 0 ? 'add' : 'cut'}">${dir > 0 ? '+' : '−'}${esc(x.qty)}</span> ${cardLink(x.name)} <span class="muted">${esc(t('seen_in', { n: x.times, total: plan.matches }))}</span></li>`;
  const col = (label, xs, dir) => (xs.length ? `<div><h4>${esc(label)}</h4><ul>${xs.map((x) => item(x, dir)).join('')}</ul></div>` : '');
  const cols = col(t('side_in'), plan.in, 1) + col(t('side_out'), plan.out, -1);
  return `${cols ? `<div class="side-plan">${cols}</div>` : `<p>${esc(t('side_no_change'))}</p>`}<p class="muted side-over">${esc(tn('side_over', plan.matches))}</p>`;
}
function openDrawer(key) {
  drawer = { key };
  render();
  const close = $('#drawer [data-close-drawer]');
  if (close) close.focus();
}
function closeDrawer() {
  if (!drawer) return;
  const { key } = drawer;
  drawer = null;
  render();
  const row = [...document.querySelectorAll('#by-opp button.rec')].find((b) => b.dataset.key === key);
  if (row) row.focus();
}

// Open a match in the history, widening the filters when they hide it (its own deck, every list version if need be).
function showMatch(m) {
  drawer = null;
  state.tab = 'history';
  savePrefs();
  if (!listed(scoped(undefined, true)).includes(m)) { // the history lists the matches against the AI too
    $('#q').value = '';
    setFilter({ q: '', result: 'all', period: 'all', ranked: 'all', opp: null, version: null, scope: scopeFor({ format: formatOf(m), deck: deckName(m) }) });
    if (!listed(scoped(undefined, true)).includes(m)) setFilter({ version: 'all' }); // its list is not recorded (yet)
  }
  openId = m.id;
  loadDecisions(m.id).then(() => {
    render();
    const el = document.querySelector(`.match[data-id="${CSS.escape(m.id)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    el.querySelector('.match-row').focus({ preventScroll: true });
  });
}

// A day's caption in the history by day: the day (today, yesterday, then the date), and from two matches on their number
// and the day's record. fold: null when it cannot fold, else whether it is folded (a button then opens or folds it).
function dayHead(s, fold) {
  const at = s[0].startedAt - S.DAY_START_MS; // a night past midnight is its evening's
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(Date.now() - S.DAY_START_MS).setHours(0, 0, 0, 0)) / 864e5); // 23 or 25 h across a clock change
  const thisYear = new Date(at).getFullYear() === new Date().getFullYear();
  const day = days === 0 || days === -1 ? formatter('rel', { numeric: 'auto' }, Intl.RelativeTimeFormat).format(days, 'day')
    : formatter(thisYear ? 'day' : 'dayY', { weekday: 'long', day: 'numeric', month: 'long', ...(thisYear ? {} : { year: 'numeric' }) }).format(at);
  const r = S.records(s).m; // against the AI or live: no record; a lone match's is its own row's
  const body = `<span class="s-what"><span class="s-day">${esc(day.charAt(0).toLocaleUpperCase(locale) + day.slice(1))}</span>`
    + `${s.length > 1 ? `<span class="s-meta">${esc(tn('n_matches', s.length))}</span>` : ''}</span>${s.length > 1 && count(r) ? `<b class="s-rec">${esc(wl(r))}</b>` : ''}`;
  const key = esc(S.dayOf(s[0]));
  return `<li class="day" data-key="day:${key}">${fold === null ? `<div class="s-head">${body}</div>`
    : `<button type="button" class="s-head" data-day="${key}" aria-expanded="${!fold}">${body}<svg class="i chev" aria-hidden="true"><use href="#i-chevron"/></svg></button>`}</li>`;
}
// The caption above a match's row in the history by day.
function dayOfRow(id) {
  let el = $('#matches').querySelector(`.match[data-id="${CSS.escape(id)}"]`);
  while (el && !el.classList.contains('day')) el = el.previousElementSibling;
  return el;
}
const folds = new Set(); // the days folded by a click on their caption, for as long as the page stays open

// The history: a list of matches (the default), or by day (state.view), under a caption per day. shown holds the
// matches of the filters in view (the search and the result filter only narrow list), so each caption keeps its day's
// whole record. Every day stays open until its caption is clicked; a search or a result filter shows every row it finds,
// and the day of the match open stays open (opened from the summary or a matchup's panel).
function renderMatches(list, shown) {
  if (!list.length) {
    $('#matches').innerHTML = `<li class="empty">
      <h2>${esc(t('no_match_filters'))}</h2>
      <p>${esc(t('no_match_filters_hint'))}</p>
      <div class="row"><button class="btn" data-action="reset">${esc(t('reset_filters'))}</button></div>
    </li>`;
    return;
  }
  // Re-rendering must not snap shut a journal or deck list the user opened.
  $('#history').classList.toggle('one-format', new Set(list.map(fmtCell)).size < 2); // the same format on every row: no column
  const open = new Set([...document.querySelectorAll('#matches details[open]')].map((d) => d.dataset.key));
  const byDay = new Map(state.view === 'day' ? S.days(shown).flatMap((s) => s.map((m) => [m.id, s])) : []);
  const narrowed = state.q.trim() !== '' || state.result !== 'all';
  const folded = (s) => {
    if (s.length < 2 || narrowed) return null;
    if (openId && s.some((m) => m.id === openId)) folds.delete(S.dayOf(s[0]));
    return folds.has(S.dayOf(s[0]));
  };
  let cur = null; let hide = false;
  $('#matches').innerHTML = list.map((m) => {
    const s = byDay.get(m.id);
    let head = '';
    if (s && s !== cur) { const f = folded(s); head = dayHead(s, f); hide = f === true; }
    cur = s;
    return hide ? head : `${head}<li class="match" data-id="${esc(m.id)}">${row(m)}${m.id === openId ? detail(m) : ''}</li>`;
  }).join('');
  for (const d of document.querySelectorAll('#matches details')) if (open.has(d.dataset.key)) d.open = true;
}

function resultBadge(m) {
  if (m.status === 'complete') {
    const r = RESULT[m.result] ? m.result : '';
    return `<span class="result ${r}"><i></i>${r ? esc(resultLabel(r)) : '?'}</span>`;
  }
  const stale = !isLive(m);
  return stale ? `<span class="result open"><i></i>${esc(t('unfinished'))}</span>` : `<span class="result ongoing"><i></i>${esc(t('ongoing'))}</span>`;
}

function chip(m, g) {
  const r = gRes(m, g);
  const p = onPlay(m, g);
  const k = g.mulligans[m.mySeat] || 0;
  const res = r ? resultLabel(r) : t('ongoing');
  const label = `${t('game_n', { n: g.n })}${t('colon')}${locale === 'de' ? res : res.toLowerCase()}, ${ // German nouns keep their capital
    p === null ? t('pos_unknown') : p ? t('on_play_l') : t('on_draw_l')}${k ? `, ${tn('mulligans', k)}` : ''}`;
  const icon = r ? `<svg class="i"><use href="#${RESULT_ICON[r]}"/></svg>` : '';
  // A circle with the result; P or D at its top right, the mulligans in gold at its bottom right; the label shows on hover.
  return `<span class="g ${r || 'open'}" role="img" aria-label="${esc(label)}">${icon}`
    + `${p === null ? '' : `<b class="g-pos">${p ? 'P' : 'D'}</b>`}${k ? `<b class="g-mull">${esc(k)}</b>` : ''}</span>`;
}

// A ranked match's ladders as it started, from the site's player card (hook.js): the opponent's beside their name.
let account = null; // my account on the site, to tell my ladder from the opponent's (S.myAccount, at each render)
let ladderSteps = new Map(); // what each ranked match did to my score (S.ladderSteps, at each render)
// "+12 after this match (1,322 → 1,334)"
const stepRest = (x) => `${t('ladder_after')} (${S.num(x.from, locale)} → ${S.num(x.to, locale)})`;
const stepText = (x) => `${signed(x.to - x.from)} ${stepRest(x)}`;
function oppRating(m) {
  const { opp, oppName } = S.ladders(m, account);
  return opp ? S.ladderChip(oppName, opp, I18N) : '';
}

const fmtCell = (m) => fmt(m) + (m.gamesPerMatch ? ` · Bo${m.gamesPerMatch}` : '');

function row(m) {
  const open = m.id === openId;
  const a = archetype(m);
  const r = m.status === 'complete' && RESULT[m.result] ? m.result : '';
  const score = scoreText(m);
  // The score first, on the row's colour; then the player and their rating, with their colours and deck below.
  return `<button class="match-row ${r}" aria-expanded="${open}" aria-controls="d-${esc(m.id)}">
    <span class="res">${score ? `<b class="score">${esc(score)}</b>` : ''}${resultBadge(m)}${ladderDelta(m)}</span>
    <span class="opp"><span class="opp-top"><span class="opp-name">${esc(oppLabel(m))}</span>${oppRating(m)}</span><span class="opp-sub">${pips(colorsOf(m))}${S.vsAI(m) ? `<span class="tag ai" title="${esc(t('ai_tag_title'))}">${esc(t('ai_tag'))}</span>` : ''}${a ? `<span class="tag">${esc(a)}</span>` : guessTag(m)}</span></span>
    <span class="chips">${m.games.map((g) => chip(m, g)).join('')}${'<span class="g none"></span>'.repeat(m.games.length ? Math.max(0, (m.gamesPerMatch || 0) - m.games.length) : 0)}</span>
    <span class="mine"><b class="cell deck">${esc(deckName(m))}</b><span class="cell fmt">${esc(fmtCell(m))}</span></span>
    <time class="when" datetime="${new Date(m.startedAt).toISOString()}" title="${esc(fullDate(m.startedAt))}">${esc(state.view === 'day' ? clock().format(m.startedAt) : ago(m.startedAt))}</time>
    <svg class="i chev" aria-hidden="true"><use href="#i-chevron"/></svg>
  </button>`;
}

// What a ranked match did to my rating, under its result, once the next ranked match of its format tells.
function ladderDelta(m) {
  const x = ladderSteps.get(m.id);
  return x ? `<span class="lad" title="${esc(stepText(x))}">${esc(signed(x.to - x.from))}</span>` : '';
}
// "Ladders as the match started: me 1,343 · Malpelo96 1,355", each with its place on hover.
function ladderLine(m) {
  const { mine, opp, oppName } = S.ladders(m, account);
  const part = (name, l) => (S.ladderScore(l) !== null ? `<span title="${esc(S.ladderTitle(name, l, I18N))}">${esc(name)} <b>${esc(S.num(S.ladderScore(l), locale))}</b></span>` : '');
  const parts = [part(t('rating_me'), mine), part(oppName, opp)].filter(Boolean);
  return parts.length ? `${esc(t('ratings_at_start'))}${esc(t('colon'))}${parts.join(', ')}` : '';
}

function detail(m) {
  if (state.tab === 'history') resolveNames(rawCardNames([m])); // the names of my list, hands, side and plays shown here
  const n = notes[m.id] || {};
  const meta = [
    esc(fmtCell(m)),
    esc(fullDate(m.startedAt)),
    esc(minutes(m.startedAt, m.endedAt)),
    `${esc(t('my_deck'))}${esc(t('colon'))}<b>${esc(deckName(m))}</b>`,
    ladderLine(m),
    ladderSteps.has(m.id) ? esc(stepText(ladderSteps.get(m.id))) : '',
    Array.isArray(m.historyFilled) && m.historyFilled.length ? esc(t('history_filled')) : '',
  ].filter(Boolean).join(' · ');
  const seen = opps(m).map((p) => `<section><h3>${esc(t('seen_at', { name: p.name }))} ${pips(m.colors[p.seat] || '')}</h3>${cardList(T.seenCards(m, p.seat))}</section>`).join('');
  const md = myDeck(m);
  const mine = md && md.cards
    ? `<details data-key="deck:${esc(m.id)}"><summary>${esc(t('my_list', { deck: deckName(m) }) + listVersion(m, md))}</summary>${deckList(md.cards)}</details>`
    : m.limitedDeck ? `<details data-key="deck:${esc(m.id)}"><summary>${esc(t('my_limited_deck'))}</summary>${deckList(m.limitedDeck.deck)}</details>` : '';
  // "My deck" picker: the tracker's own attribution stays the default; any deck seen on the site can replace it.
  const auto = m.myDeck ? (decks[m.myDeck.id] || {}).name || m.myDeck.name || `Deck ${m.myDeck.id.slice(0, 8)}` : m.limitedDeck ? t('limited_deck') : t('unknown');
  const deckOptions = Object.entries(decks)
    .map(([id, d]) => ({ id, label: deckLabel(id, d) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale))
    .map((o) => `<option value="${esc(o.id)}"${o.id === n.deckId ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
  const deckPicker = m.limitedDeck ? '' : `<label class="field">${esc(t('my_deck'))}<select data-note="deckId">
        <option value="">${esc(t('deck_auto', { deck: auto }))}</option>${deckOptions}</select></label>`;
  return `<div class="detail" id="d-${esc(m.id)}">
    <p class="detail-meta">${meta}</p>
    <div class="detail-grid">
      <div class="detail-side">
        ${seen}
        <label class="field">${esc(t('opp_archetype'))}<input data-note="archetype" list="archetypes" value="${esc(n.archetype || '')}" placeholder="${esc(S.commanderOf(m) || t('archetype_placeholder'))}"></label>
        ${guessLine(m)}
        <label class="field">${esc(t('notes'))}<textarea data-note="notes" placeholder="${esc(t('notes_placeholder'))}">${esc(n.notes || '')}</textarea></label>
        ${deckPicker}
        ${addon ? addon.matchActions(m) : ''}
        ${mine}
        <button class="btn-text" data-delete><svg class="i"><use href="#i-trash"/></svg>${esc(t('delete_match'))}</button>
      </div>
      <div class="games">${m.games.map((g) => gameBlock(m, g)).join('') || `<p class="muted">${esc(t(m.source === 'history' ? 'imported_no_games' : 'no_games'))}</p>`}</div>
    </div>
  </div>`;
}

function guessLine(m) {
  const g = guessFor(m);
  if (!g) return '';
  return `<p class="guess-line">${esc(t('guess_suggestion'))}${esc(t('colon'))}<b>${esc(g.name)}</b> · ${esc(t('guess_confidence', { p: Math.round(g.p * 100) }))} · ${esc(t('guess_from', { cards: g.matched.join(', ') }))}<button class="link" data-use-guess="${esc(g.name)}">${esc(t('use_guess'))}</button></p>`;
}

function cardList(cards) {
  const names = Object.keys(cards);
  if (!names.length) return `<p class="muted">${esc(t('no_cards_seen'))}</p>`;
  const byCount = (a, b) => cards[b] - cards[a] || a.localeCompare(b);
  const li = (c) => `<li><span class="qty">${esc(cards[c])}</span>${cardLink(c)}</li>`;
  const spells = names.filter((c) => !S.BASIC.test(c)).sort(byCount);
  const basics = names.filter((c) => S.BASIC.test(c)).sort(byCount);
  return `<ul class="cardlist">${spells.map(li).join('')}${basics.length ? `<li class="sep">${esc(t('basic_lands'))}</li>${basics.map(li).join('')}` : ''}</ul>`;
}

// " · v3" when the deck has had several lists.
function listVersion(m, md) {
  const vs = versionsOf({ format: formatOf(m), deck: deckName(m) });
  const x = vs.list.length > 1 && vs.list.find((y) => y.key === listKey(md.cards));
  return x ? ` · ${t('version_n', { n: x.n })}` : '';
}

// The version in view and what changed from the previous list, or from the one it is compared with; a menu sets any
// other version's records beside.
function renderVersions(vs, cur, prev, base) {
  const el = $('#versions');
  el.hidden = !cur;
  if (!cur) return;
  const since = t('version_since', { n: cur.n, date: new Date(cur.from).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) });
  const pick = `<select id="v-compare" aria-label="${esc(t('compare_label'))}" title="${esc(t('compare_label'))}">`
    + `<option value="">${esc(t(base ? 'compare_stop' : 'compare_to'))}</option>`
    + [...vs.list].reverse().filter((x) => x !== cur).map((x) => `<option value="${x.n}"${x === base ? ' selected' : ''}>${esc(t('compare_with', { n: x.n }))}</option>`).join('')
    + '</select>';
  const ref = base || prev;
  if (!ref) { el.innerHTML = `<span><b>${esc(since)}</b> · ${esc(t('version_first'))}</span>${pick}`; return; }
  const changes = listDiff(ref.key, cur.key);
  const MAX = 8;
  const shown = changes.slice(0, MAX).map(([name, d]) => `<span class="chg ${d > 0 ? 'add' : 'cut'}">${d > 0 ? '+' : '−'}${Math.abs(d)} ${cardLink(name)}</span>`).join(', ');
  const against = ref === prev ? '' : ', ' + t('version_against', { n: ref.n });
  el.innerHTML = `<span><b>${esc(since)}</b>${esc(against + t('colon'))}${shown}${changes.length > MAX ? ` ${esc(t('version_more', { n: changes.length - MAX }))}` : ''}</span>${pick}`;
}

// My list, each card under its one name.
const deckList = (list) => cardList(S.canonCounts(S.deckCounts(list) || {}, C));

function gameBlock(m, g) {
  const r = gRes(m, g);
  const p = onPlay(m, g);
  const nameOf = (s) => (s === m.mySeat ? t('me') : opps(m).length > 1 ? (m.players[s] || {}).name || '?' : t('opp_short'));
  const facts = [p === null ? t('pos_unknown') : p ? t('on_play') : t('on_draw'), g.turns ? tn('turns', g.turns) : '',
    endReason(g.endReason), minutes(g.startedAt, g.endedAt)].filter(Boolean).map(esc).join(' · ');
  const mulls = m.players.map((pl) => `${esc(nameOf(pl.seat))} ${g.mulligans[pl.seat] === undefined ? '?' : esc(g.mulligans[pl.seat])}`).join(' · ');
  const life = Object.entries(g.life).map(([s, v]) => `${esc(nameOf(Number(s)))} ${esc(v)}`).join(' · ');
  const kv = `<dl class="kv"><div><dt>${esc(t('mulligans_label'))}</dt><dd>${mulls}</dd></div>${life ? `<div><dt>${esc(t('final_life'))}</dt><dd>${life}</dd></div>` : ''}${
    g.tossSeat === undefined || g.tossSeat === null ? '' : `<div><dt>${esc(t('play_draw_choice'))}</dt><dd>${esc(nameOf(g.tossSeat))}</dd></div>`}</dl>`;
  const hand = g.openingHand ? `<div class="hand"><span class="label">${esc(t('opening_hand'))}</span>${g.openingHand.map((c) => cardLink(C.canon(c))).join('')}</div>` : '';
  const changes = S.sideChanges(m, g.n, C);
  const side = changes ? `<p class="side-line"><span class="label">${esc(t('side_label'))}</span>${changes.length
    ? changes.map(([name, d]) => `<span class="chg ${d > 0 ? 'add' : 'cut'}">${d > 0 ? '+' : '−'}${Math.abs(d)} ${cardLink(name)}</span>`).join(', ')
    : esc(t('side_no_change'))}</p>` : '';

  const turns = new Map();
  for (const [tn_, s, type, c] of g.log) {
    if (!PLAYS.has(type) || !c) continue;
    const key = `${tn_}|${s}`;
    if (!turns.has(key)) turns.set(key, { t: tn_, s, cards: [] });
    const link = cardLink(s === m.mySeat ? C.canon(c) : c); // my cards under their one name, the opponent's as seen
    turns.get(key).cards.push(type === 'LAND_PLAYED' ? `<span class="land">${link}</span>` : link);
  }
  const timeline = turns.size
    ? `<div class="timeline">${[...turns.values()].map((x) => `<span class="t">T${esc(x.t)}</span><span class="who">${esc(nameOf(x.s))}</span><span>${x.cards.join(', ')}</span>`).join('')}</div>` : '';
  const log = `<details class="log" data-key="log:${esc(m.id)}:${esc(g.n)}"><summary>${esc(t('full_log', { n: g.log.length }))}</summary><ol>${g.log
    .map(([tn_, , type, c, msg]) => `<li><span>T${esc(tn_)}</span>${esc(msg || type + (c ? ` ${c}` : ''))}</li>`).join('')}</ol></details>`;
  const res = r ? `<span class="result ${r}"><i></i>${esc(resultLabel(r))}</span>` : `<span class="result ongoing"><i></i>${esc(t('ongoing'))}</span>`;
  return `<article class="game"><header class="game-head"><h4>${esc(t('game_n', { n: g.n }))}</h4>${res}<span class="facts-inline">${facts}</span></header>${kv}${side}${hand}${timeline}${addon ? addon.gameBlock(m, g) : ''}${decisionsBlock(m, g)}${log}</article>`;
}

// dev-only { the decision journal (decisionsBlock, and the Coach)
const ACTION_KEY = { PLAY_CARD: 'act_play', PASS_PRIORITY: 'act_pass', KEEP_HAND: 'act_keep', MULLIGAN: 'act_mulligan', DECLARE_ATTACKERS: 'act_attack',
  DECLARE_BLOCKERS: 'act_block', CHOOSE_TARGETS: 'act_target', CHOOSE_CARDS: 'act_choose', CHOOSE_MODE: 'act_mode', CHOOSE_ABILITY: 'act_ability',
  CHOOSE_NUMBER: 'act_number', YES: 'act_yes', NO: 'act_no', DECLINE: 'act_decline', CANCEL: 'act_cancel' };
const fmtVal = (v) => (Array.isArray(v) ? v.map(fmtVal).join(', ')
  : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k} ← ${fmtVal(x)}`).join(', ') : String(v));
// "plays Lightning Bolt", "blocks Goblin Guide ← Mountain": the action verb plus its card arguments.
function describeAction(a) {
  const args = Object.entries(a).filter(([k, v]) => k !== 'type' && typeof v !== 'boolean' && v !== undefined && v !== null && k !== 'abilityIndex').map(([, v]) => fmtVal(v));
  return [ACTION_KEY[a.type] ? t(ACTION_KEY[a.type]) : a.type, ...args].join(' ');
}
// } dev-only

function decisionsBlock(m, g) {
  // dev-only { the decision journal: left out of the store builds by release.sh, which then shows nothing here
  const ds = (decisions[m.id] || {})[g.n] || [];
  if (!ds.length) return '';
  const rows = ds.map((d) => {
    const board = d.board && d.board.players ? d.board.players.map((pl, s) => `${s === m.mySeat ? t('me') : t('opp_short')} ${pl.life}`).join(' · ') : '';
    const prompt = d.prompt ? (d.prompt.message || d.prompt.type) : '';
    const options = d.prompt && d.prompt.options && d.prompt.options.length ? ` <span class="muted">[${esc(d.prompt.options.join(', '))}]</span>` : '';
    return `<li title="${esc(board)}"><span>T${esc(d.turn)} ${esc(d.phase || '')}</span>${esc(prompt)}${options} → <b>${esc(describeAction(d.answer || {}))}</b></li>`;
  }).join('');
  return `<details class="log" data-key="dec:${esc(m.id)}:${esc(g.n)}"><summary>${esc(t('decisions_title', { n: ds.length }))}</summary><ol>${rows}</ol></details>`;
  // } dev-only
  return '';
}

function onboarding() {
  return `<li class="empty">
    <img src="icons/icon-128.png" alt="">
    <h2>${esc(t('onboard_title'))}</h2>
    <p>${esc(t('onboard_intro'))}</p>
    <ol class="steps">
      <li><span><b>${esc(t('step1_b'))}</b> ${esc(t('step1'))}</span></li>
      <li><span><b>${esc(t('step2_b'))}</b> ${esc(t('step2'))} <span class="rec-badge">REC</span>.</span></li>
      <li><span><b>${esc(t('step3_b'))}</b> ${esc(t('step3'))}</span></li>
    </ol>
    <div class="row">
      <a class="btn primary" href="https://endstep.cc" target="_blank" rel="noopener">${esc(t('open_endstep'))}<svg class="i"><use href="#i-external"/></svg></a>
      <button class="btn" data-action="import-history"><svg class="i"><use href="#i-history"/></svg>${esc(t('import_history'))}</button>
      <button class="btn" data-action="import"><svg class="i"><use href="#i-upload"/></svg>${esc(t('import_backup_btn'))}</button>
    </div>${
    // sync {
    `<p>${esc(t('onboard_sync_q'))} <button class="link" data-action="sync">${esc(t('onboard_sync'))}</button></p>` +
    // } sync
    ''}
  </li>`;
}

// --- feedback ---
function toast(msg, error = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('error', error);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

// Card image on hover/focus, from Scryfall.
const preview = $('#preview');
const previewImg = preview.appendChild(new Image()); // decorative: the hovered link already names the card
previewImg.alt = '';
let previewName = null; // card the user is pointing at
let loadedName = null; // card whose image previewImg currently shows
let hoverTimer;
function placePreview(x, y) {
  const w = preview.offsetWidth || 244;
  const h = preview.offsetHeight || 340;
  let left = x + 18;
  if (left + w > innerWidth - 8) left = x - w - 18;
  preview.style.left = `${Math.max(8, left)}px`;
  preview.style.top = `${Math.min(Math.max(8, y - h / 2), innerHeight - h - 8)}px`;
}
function showPreview(el, x, y) {
  const name = el.dataset.card;
  placePreview(x, y);
  if (previewName === name) return;
  previewName = name;
  clearTimeout(hoverTimer);
  if (loadedName === name) { preview.hidden = false; return; } // same card as before: nothing to fetch
  preview.hidden = true;
  // Short delay so sweeping the pointer across a list doesn't request every card passed over.
  hoverTimer = setTimeout(() => {
    loadedName = null;
    previewImg.onload = () => { if (previewName === name) { loadedName = name; preview.hidden = false; placePreview(x, y); } };
    previewImg.onerror = () => { if (previewName === name) preview.hidden = true; };
    previewImg.src = `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=normal`;
  }, 150);
}
function hidePreview() { clearTimeout(hoverTimer); previewName = null; preview.hidden = true; }

// --- actions ---
// Safari on iPhone and iPad can't download from an extension page (it opens the file's blob: address and fails): the
// file goes to the share sheet instead (Save to Files, AirDrop, Mail…). An iPad says it's a Mac; its touch screen doesn't.
const SHARE_FILES = S.browserName(chrome.runtime.getManifest(), navigator) === 'Safari' && navigator.maxTouchPoints > 1;
function download(name, data, type) { // data: text, or a Blob (the stats image)
  if (SHARE_FILES) {
    navigator.share({ files: [new File([data], name, { type })] }).catch((e) => e.name === 'AbortError' || console.warn('[endstep-tracker] share', e));
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const stamp = () => new Date().toISOString().slice(0, 10);
// Text starting like a formula (a player named "=HYPERLINK(…)") stays text in a spreadsheet: an apostrophe before it.
const csvCell = (v) => {
  let s = String(v === undefined || v === null ? '' : v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Anonymous usage statistics (telemetry.js): on unless switched off here; the menu item says which. On Firefox they
// also need the "technical and interaction data" permission (offered at install time): without it they are off, and
// switching them on asks for it.
const FIREFOX_DATA = S.browserName(chrome.runtime.getManifest(), navigator) === 'Firefox' ? { data_collection: ['technicalAndInteraction'] } : null;
let telemetryOn = true; // as the menu shows it
async function showTelemetry() {
  const { telemetry } = await chrome.storage.local.get('telemetry');
  telemetryOn = telemetry !== false && (!FIREFOX_DATA || await browser.permissions.contains(FIREFOX_DATA).catch(() => false));
  const btn = $('#telemetry-btn');
  btn.setAttribute('aria-pressed', String(telemetryOn));
  btn.querySelector('span').textContent = t(telemetryOn ? 'telemetry_on' : 'telemetry_off');
}

// My side plan for the deck in view, one entry per opposing archetype that I sided against, the most met first: the
// matchup panel's plan, over the matches the page shows (period, list version). Null without one deck in view ("Unknown"
// is any deck).
function sidePlans() {
  const s = activeScope();
  if (s.deck === null || s.deck === t('unknown')) return null;
  const by = new Map();
  for (const m of scoped()) { const [key, , label] = oppKey(m); const e = by.get(key) || { label, list: [] }; e.list.push(m); by.set(key, e); }
  return { scope: s, plans: [...by.values()].sort((a, b) => b.list.length - a.list.length).map((e) => ({ label: e.label, plan: S.sidePlan(e.list, C) }))
    .filter((e) => e.plan.matches) };
}
function sideReady() {
  const x = sidePlans();
  if (!x) { toast(t(activeScope().deck === t('unknown') ? 'side_unknown_deck' : 'side_export_needs_deck')); return null; }
  if (!x.plans.length) { toast(t('side_export_none')); return null; }
  return x;
}

// The stats image, to paste on Discord: the deck in view over the page's matches (period, ranked or not, list version),
// its record, on the play and on the draw, its most played matchups, and the cards whose draw moves the result most.
// Drawn in the page's palette (theme.css, read here so the image follows it) and system font, at twice its size for
// sharp text. A Promise of the PNG: the clipboard is asked during the click, before it is drawn.
const IMG_W = 1200;
const IMG_H = 675;
async function statsImage(s, list) {
  const icon = new Image();
  icon.src = 'icons/icon-128.png';
  await icon.decode().catch(() => {}); // drawn without it if need be
  const c = Object.assign(document.createElement('canvas'), { width: IMG_W * 2, height: IMG_H * 2 });
  const g = c.getContext('2d');
  g.scale(2, 2);
  const css = getComputedStyle(document.documentElement);
  const col = (k) => css.getPropertyValue('--' + k).trim();
  const family = getComputedStyle(document.body).fontFamily;
  const RES = { W: col('win'), L: col('loss'), D: col('draw') };
  const rec = (r) => [r.W, r.L, ...(r.D ? [r.D] : [])].join('-'); // a plain hyphen: 4-3
  const rate = (r) => (count(r) >= MIN_SAMPLE && r.W + r.L ? pct(r) : null);
  const width = (str, size = 20, weight = 400) => { g.font = `${weight} ${size}px ${family}`; return g.measureText(str).width; };
  // Text cut with an ellipsis to fit max; returns its width.
  const text = (str, x, y, { size = 20, weight = 400, color = col('ink'), align = 'left', max = Infinity } = {}) => {
    width('', size, weight);
    g.fillStyle = color;
    g.textAlign = align;
    let out = String(str);
    if (g.measureText(out).width > max) { while (out && g.measureText(out + '…').width > max) out = out.slice(0, -1); out = out.trimEnd() + '…'; }
    g.fillText(out, x, y);
    return g.measureText(out).width;
  };
  const line = (y) => { g.fillStyle = col('line'); g.fillRect(56, y, IMG_W - 112, 1); };
  // A record as the dashboard draws it: a bar split by result with its 50 % tick, or one dot per result under MIN_SAMPLE.
  const marks = (r, x, y, w, h = 10) => {
    if (count(r) < MIN_SAMPLE) {
      [...'W'.repeat(r.W), ...'D'.repeat(r.D), ...'L'.repeat(r.L)].forEach((k, i) => {
        g.fillStyle = RES[k];
        g.beginPath();
        g.arc(x + h / 2 + i * (h + 6), y, h / 2, 0, 2 * Math.PI);
        g.fill();
      });
      return;
    }
    g.save();
    g.beginPath();
    g.roundRect(x, y - h / 2, w, h, h / 2);
    g.clip();
    g.fillStyle = col('surface-3');
    g.fillRect(x, y - h / 2, w, h);
    const parts = [['W', r.W], ['D', r.D], ['L', r.L]].filter(([, v]) => v);
    const unit = (w - 2 * (parts.length - 1)) / count(r);
    let at = x;
    for (const [k, v] of parts) { g.fillStyle = RES[k]; g.fillRect(at, y - h / 2, unit * v, h); at += unit * v + 2; }
    g.restore();
    g.globalAlpha = 0.55;
    g.fillStyle = col('ink-3');
    g.fillRect(x + w / 2 - 0.5, y - h / 2 - 3, 1, h + 6);
    g.globalAlpha = 1;
  };
  // label · marks · rate (or "too early") · record, on one line centred on y.
  const row = (label, r, x, y, w) => {
    const base = y + 7;
    text(label, x, base, { max: w - 296 });
    marks(r, x + w - 280, y, 120);
    if (count(r)) text(rate(r) || t('too_early'), x + w - 72, base, rate(r) ? { weight: 700, align: 'right' } : { size: 16, color: col('ink-3'), align: 'right' });
    text(rec(r), x + w, base, { size: 18, color: col('ink-3'), align: 'right' });
  };

  const r = S.records(list);
  const groups = new Map();
  for (const m of list) { const [key, , label] = oppKey(m); const e = groups.get(key) || { label, list: [] }; e.list.push(m); groups.set(key, e); }
  const matchups = [...groups.values()].map((e) => ({ label: e.label, r: S.records(e.list).m })).filter((e) => count(e.r))
    .sort((a, b) => count(b.r) - count(a.r) || a.label.localeCompare(b.label, locale)).slice(0, 5);
  const vs = versionsOf(s);
  const v = activeVersion(vs);
  const deck = listInView(s, vs, v); // the cards of the list in view, as in My cards
  const gaps = S.cardStats(list, C).map((x) => ({ name: x.name, gap: cardGap(x) })).filter((x) => x.gap && (!deck || deck.in.has(x.name)));
  const up = gaps.filter((x) => x.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 3);
  const down = gaps.filter((x) => x.gap < 0).sort((a, b) => a.gap - b.gap).slice(0, 3);
  const ver = v === '?' ? t('version_unknown') : v === 'all' ? '' : t('version_n', { n: vs.list.find((x) => x.key === v).n });
  const sub = [s.format, state.period === 'all' ? '' : t('period_' + state.period), { ranked: t('ranked_only'), unranked: t('ranked_not') }[state.ranked],
    ver, state.opp ? t('opponent_facet', { label: facetLabel(state.opp.key) }) : ''].filter(Boolean).join(' · ');

  g.fillStyle = col('bg');
  g.fillRect(0, 0, IMG_W, IMG_H);
  text(s.deck, 56, 104, { size: 46, weight: 700, max: IMG_W - 112 });
  text(sub, 56, 142, { color: col('ink-2'), max: IMG_W - 360 });
  text(new Date().toLocaleDateString(locale, { dateStyle: 'long' }), IMG_W - 56, 142, { size: 18, color: col('ink-3'), align: 'right' });
  line(176);
  const top = up.length || down.length ? 0 : 60; // without the cards, the rest sits lower
  // Left: the win rate in matches (its record under MIN_SAMPLE), its bar, then on the play and on the draw.
  const hero = rate(r.m) || rec(r.m);
  const heroW = text(hero, 56, 300 + top, { size: 96, weight: 700 });
  text(t(rate(r.m) ? 'glance_rate' : 'glance_early'), 56 + heroW + 22, 254 + top, { size: 22, color: col('ink-2') });
  text(tn('glance_over', count(r.m)) + (rate(r.m) ? ` · ${rec(r.m)}` : ''), 56 + heroW + 22, 290 + top, { color: col('ink-3') });
  marks(r.m, 56, 338 + top, 488, 14);
  row(`${t('on_play')} (${count(r.play)})`, r.play, 56, 400 + top, 488);
  row(`${t('on_draw')} (${count(r.draw)})`, r.draw, 56, 452 + top, 488);
  // Right: the most played matchups.
  text(t('share_matchups'), 600, 222 + top, { size: 17, weight: 600, color: col('ink-3') });
  matchups.forEach((e, i) => row(e.label, e.r, 600, 262 + top + i * 52, IMG_W - 56 - 600));
  // Below: the cards whose draw goes with more wins, and with fewer, by their gap in points (My cards).
  const cards = (title, xs, x, w) => {
    if (!xs.length) return;
    text(title, x, 548, { size: 17, weight: 600, color: col('ink-3'), max: w });
    let at = x;
    for (const [i, e] of xs.entries()) {
      const num = `${e.gap > 0 ? '+' : '−'}${Math.abs(e.gap)} `;
      if (i && at + width(num, 20, 700) + width(e.name) > x + w) break; // only the first one is ever cut short
      at += text(num, at, 584, { weight: 700, color: e.gap > 0 ? RES.W : RES.L });
      at += text(e.name, at, 584, { max: x + w - at }) + 26;
    }
  };
  if (!top) line(508);
  cards(t('share_cards_up'), up, 56, 488);
  cards(t('share_cards_down'), down, 600, IMG_W - 56 - 600);
  // Footer: where it comes from.
  line(612);
  let brand = 56;
  if (icon.naturalWidth) { g.drawImage(icon, 56, 628, 28, 28); brand += 38; }
  text('Endstep Tracker', brand, 650, { size: 18, weight: 700 });
  text('endstep-tracker.tolarianstudio.com', IMG_W - 56, 650, { size: 18, color: col('ink-3'), align: 'right' });
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/png'));
}

const ACTIONS = {
  // The stats image, copied to paste on Discord; where the clipboard refuses, saved as a file (the share sheet on an iPhone).
  'share-stats': () => {
    const s = activeScope();
    if (s.deck === null) { toast(t('share_needs_deck')); return; }
    const list = scoped();
    const r = S.records(list).m;
    if (!count(r)) { toast(t('no_finished_selection')); return; }
    const png = statsImage(s, list);
    const save = () => png.then((blob) => { download(`endstep-stats-${stamp()}.png`, blob, 'image/png'); toast(t('share_saved')); })
      .catch((e) => console.warn('[endstep-tracker] stats image', e));
    // Asked during the click, the image still to come: Safari refuses a clipboard write that follows an await.
    let copied;
    try { copied = navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); } catch (e) { copied = Promise.reject(e); }
    copied.then(() => toast(t('share_copied')), save);
  },
  // Text to paste (Discord, notes): one block per archetype, "+2 Card" and "−1 Card" lines. Copied during the click;
  // where the clipboard refuses, the same text is saved as a file.
  'copy-side': () => {
    const x = sideReady();
    if (!x) return;
    const line = (xs, sign) => xs.map((c) => `${sign}${c.qty} ${c.name}`).join(', ');
    const text = [t('side_export_title', { deck: x.scope.deck, format: x.scope.format, date: new Date().toLocaleDateString(locale) }),
      ...x.plans.map(({ label, plan }) => [tn('side_export_group', plan.matches, { name: label }),
        ...(plan.in.length || plan.out.length ? [line(plan.in, '+'), line(plan.out, '−')].filter(Boolean) : [t('side_no_change')])].join('\n'))].join('\n\n') + '\n';
    navigator.clipboard.writeText(text).then(() => toast(tn('side_copied', x.plans.length)), () => {
      download(`side-plan-${stamp()}.txt`, text, 'text/plain');
      toast(tn('side_txt_exported', x.plans.length));
    });
  },
  // A spreadsheet: one row per card moved against an archetype.
  'export-side-csv': () => {
    const x = sideReady();
    if (!x) return;
    const rows = [['deck', 'format', 'opp_archetype', 'matches_with_side', 'direction', 'card', 'usual_qty', 'matches_moved']];
    for (const { label, plan } of x.plans) {
      for (const [dir, xs] of [['in', plan.in], ['out', plan.out]]) for (const c of xs) rows.push([x.scope.deck, x.scope.format, label, plan.matches, dir, c.name, c.qty, c.times]);
    }
    download(`side-plan-${stamp()}.csv`, '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv');
    toast(tn('side_csv_exported', x.plans.length));
  },
  telemetry: async () => {
    const on = telemetryOn;
    // Firefox only grants a permission during the click itself: asked before anything is awaited.
    if (!on && FIREFOX_DATA && !(await browser.permissions.request(FIREFOX_DATA).catch(() => false))) return;
    await chrome.storage.local.set({ telemetry: !on });
    await showTelemetry();
    toast(t(on ? 'telemetry_now_off' : 'telemetry_now_on'));
  },
  'export-json': async () => {
    const all = await chrome.storage.local.get(null);
    const decs = Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith('dec:')).map(([k, v]) => [k.slice(4), v]));
    download(`endstep-tracker-${stamp()}.json`, JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), matches, notes, decisions: decs, decks: obj(all.decks), deckMerges: merges, formatMoves, ...(addon ? addon.exportExtra(all) : {}) }), 'application/json');
    toast(tn('exported', matches.length));
  },
  'export-csv': () => {
    const rows = [['date', 'match_id', 'format', 'my_deck', 'opponent', 'opp_archetype', 'opp_colors', 'game', 'play_draw',
      'my_mulligans', 'opp_mulligans', 'game_result', 'turns', 'end_reason', 'match_result', 'match_score', 'opp_cards_seen', 'opp_deck_recognized',
      'my_cards_drawn', 'side_changes']];
    for (const m of matches) {
      if (!m.games.length) { // imported from the site's history: the match alone
        rows.push(Object.assign(Array(rows[0].length).fill(''), [new Date(m.startedAt).toISOString(), m.id, fmt(m), deckName(m), oppLabel(m), archetype(m), colorsOf(m)],
          { 14: m.result || m.status, 15: (m.score || []).join('-') }));
      }
      for (const g of m.games) {
        const p = onPlay(m, g);
        rows.push([new Date(m.startedAt).toISOString(), m.id, fmt(m), deckName(m), oppLabel(m), archetype(m), colorsOf(m), g.n,
          p === null ? '' : p ? 'play' : 'draw', g.mulligans[m.mySeat], opps(m).map((o) => g.mulligans[o.seat]).join('/'),
          gRes(m, g), g.turns, g.endReason, m.result || m.status, (m.score || []).join('-'),
          opps(m).map((o) => Object.entries((g.seen || {})[o.seat] || {}).map(([c, ids]) => `${ids.length} ${c}`).join('; ')).join(' | '),
          (guessFor(m) || {}).name || '',
          Object.entries(S.gameCards(g, 'drawn', C)).map(([c, k]) => `${k} ${c}`).join('; '),
          (S.sideChanges(m, g.n, C) || []).map(([c, d]) => `${d > 0 ? '+' : ''}${d} ${c}`).join('; ')]);
      }
    }
    download(`endstep-tracker-${stamp()}.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv');
    toast(tn('csv_exported', rows.length - 1));
  },
  import: () => $('#import').click(),
  // My past matches: endstep.cc's history page opens, and imports what it lists for a while (content.js); browsing it
  // otherwise imports nothing.
  'import-history': async () => {
    await chrome.storage.local.set({ historyImport: { until: Date.now() + S.HISTORY_IMPORT_MS, read: 0, added: 0 } });
    chrome.tabs.create({ url: 'https://endstep.cc/history' });
  },
  feedback: () => chrome.tabs.create({ url: S.feedbackLink(I18N.locale) }),
  access: () => S.askSiteAccess().then(checkAccess),
  // sync {
  sync: () => openSync(),
  // } sync
  clear: async () => {
    let ask = 'confirm_clear';
    // sync {
    if (signedIn()) ask = 'confirm_clear_synced'; // signed in, the deletions reach every device
    // } sync
    if (!confirm(t(ask))) return;
    const all = await chrome.storage.local.get(null);
    const prefixes = ['match:', 'note:', 'dec:', 'plan:' /* the side plans typed by hand before 1.0 */, ...(addon ? addon.prefixes : [])];
    await chrome.storage.local.remove(Object.keys(all).filter((k) => k === 'deletedMatches' || k === 'deckMerges' || k === 'formatMoves' || prefixes.some((p) => k.startsWith(p)))); // all gone: an import brings everything back
    openId = null;
    toast(t('all_deleted'));
  },
  reset: resetFilters,
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const menu = $('#data-menu');
  if (menu.matches(':popover-open')) menu.hidePopover();
  ACTIONS[el.dataset.action]();
});

// The explanation of a table, under its ⓘ and kept inside the window; a second click, a click elsewhere, Escape, a scroll or
// a resize closes it. A manual popover: the page decides, so another ⓘ moves it instead of only closing it.
let infoFor = null; // the open ⓘ
function closeInfo() {
  if (!infoFor) return;
  $('#info-pop').hidePopover();
  infoFor.setAttribute('aria-expanded', 'false');
  infoFor = null;
  if (pending) flushPending(); // the updates that waited
}
document.addEventListener('click', (e) => {
  const pop = $('#info-pop');
  const b = e.target.closest('[data-info]');
  if (!b) { if (!pop.contains(e.target)) closeInfo(); return; }
  const again = b === infoFor;
  closeInfo();
  if (again) return;
  pop.innerHTML = t(b.dataset.info, { n: MIN_SAMPLE }).split('\n').map((x) => `<p>${esc(x)}</p>`).join('');
  pop.showPopover();
  const r = b.getBoundingClientRect();
  Object.assign(pop.style, { top: r.bottom + 6 + 'px', left: Math.max(8, Math.min(r.left - 8, innerWidth - pop.offsetWidth - 8)) + 'px' });
  b.setAttribute('aria-expanded', 'true');
  infoFor = b;
});
// Escape closes the explanation alone, not the panel under it too.
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && infoFor) { e.stopImmediatePropagation(); const b = infoFor; closeInfo(); b.focus(); } });
addEventListener('scroll', closeInfo, { passive: true });
addEventListener('resize', closeInfo);

// The Data menu opens under its button, kept inside the window. Placed here, not in CSS: Safari before 26 has no anchor
// positioning, and on a phone the button sits on the left, where a menu aligned to its right edge would leave the screen.
// Its width is known once it shows: aligned on the button's right edge before, moved in after if it has to.
$('#data-menu').addEventListener('beforetoggle', (e) => {
  if (e.newState !== 'open') return;
  const b = $('#data-btn').getBoundingClientRect();
  Object.assign(e.target.style, { top: b.bottom + 6 + 'px', right: Math.max(8, innerWidth - b.right) + 'px', left: 'auto' });
});
$('#data-menu').addEventListener('toggle', (e) => {
  const r = e.target.getBoundingClientRect();
  if (e.newState === 'open' && r.left < 8) Object.assign(e.target.style, { left: '8px', right: 'auto' });
});

$('#import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const raw = Array.isArray(data) ? data : (data && Array.isArray(data.matches)) ? data.matches : [];
    const list = raw.map(normalizeMatch).filter(Boolean);
    // Merged with what is here, never written over it: a match both sides have keeps its fuller copy (a backup from
    // another computer may hold a half-seen copy of a match played here), notes keep what is typed here.
    const here = new Map(matches.map((m) => [m.id, m]));
    const items = {};
    for (const m of list) items['match:' + m.id] = S.mergeMatch(here.get(m.id), m);
    for (const [id, n] of Object.entries(obj(data && data.notes))) if (items['match:' + id]) items['note:' + id] = { ...S.normalizeNote(n), ...obj(notes[id]) };
    for (const [id, d] of Object.entries(obj(data && data.decisions))) if (items['match:' + id] && !here.has(id)) items['dec:' + id] = obj(d);
    if (addon) addon.importItems(data, items);
    const theirs = { merges: S.normalizeMerges(data && data.deckMerges), moves: S.normalizeMoves(data && data.formatMoves), decks: S.normalizeDecks(data && data.decks) };
    if (Object.keys(theirs.merges).length) items.deckMerges = { ...theirs.merges, ...merges }; // the merges made here win
    if (Object.keys(theirs.moves).length) items.formatMoves = { ...theirs.moves, ...formatMoves }; // so do these moves
    if (Object.keys(theirs.decks).length) items.decks = { ...theirs.decks, ...decks }; // my decks' names and lists, as seen here first
    // A backup from another computer may hold the site's history of matches recorded here, or the other way round.
    const { fill, drop, moved } = twins([...matches.filter((m) => !items['match:' + m.id]), ...list.map((m) => items['match:' + m.id])],
      (id) => items['note:' + id] || notes[id]);
    for (const m of fill) items['match:' + m.id] = m;
    for (const id of drop) for (const k of ['match:', 'note:', 'dec:']) delete items[k + id];
    Object.assign(items, moved);
    await chrome.storage.local.set(items);
    const gone = [...drop].filter((id) => here.has(id));
    if (gone.length) await chrome.storage.local.remove(gone.flatMap((id) => ['match:' + id, 'note:' + id]));
    const skipped = raw.length - list.length;
    toast(list.length ? tn('imported', list.length) + (skipped ? tn('skipped', skipped) : '') : t('import_empty'), !list.length);
  } catch {
    toast(t('import_failed'), true);
  }
});


$('#matches').addEventListener('click', (e) => {
  const use = e.target.closest('[data-use-guess]');
  if (use) {
    const id = use.closest('.match').dataset.id;
    saveNote(id, { archetype: use.dataset.useGuess }).then(() => toast(t('archetype_saved')));
    return;
  }
  if (addon && addon.onClick(e)) return;
  if (e.target.closest('[data-delete]')) {
    const id = e.target.closest('.match').dataset.id;
    if (!confirm(t('confirm_delete_match'))) return;
    openId = null;
    const m = matches.find((x) => x.id === id);
    (async () => {
      // Kept in short, so that importing my history never brings it back: by its id, or as the twin of a recorded match.
      const { deletedMatches } = await chrome.storage.local.get('deletedMatches');
      const gone = Object.assign({}, obj(deletedMatches));
      if (m) gone[id] = { startedAt: m.startedAt, result: m.result, mySeat: m.mySeat, players: m.players, participants: m.participants, source: m.source };
      await chrome.storage.local.set({ deletedMatches: gone });
      await chrome.storage.local.remove(['match:' + id, 'note:' + id, 'dec:' + id, ...(addon ? addon.deleteKeys(id) : [])]);
      toast(t('match_deleted'));
    })();
    return;
  }
  const head = e.target.closest('[data-day]');
  if (head) {
    const open = head.getAttribute('aria-expanded') !== 'true';
    // Folding the day of the match open closes that match: it would keep the day open.
    if (!open && openId && dayOfRow(openId) === head.closest('.day')) openId = null;
    if (open) folds.delete(head.dataset.day); else folds.add(head.dataset.day);
    render();
    return;
  }
  const btn = e.target.closest('.match-row');
  if (!btn) return;
  const id = btn.closest('.match').dataset.id;
  openId = openId === id ? null : id;
  const focusRow = () => { const again = document.querySelector(`.match[data-id="${CSS.escape(id)}"] .match-row`); if (again) again.focus({ preventScroll: true }); };
  if (openId) loadDecisions(id).then(() => { render(); focusRow(); });
  else { render(); focusRow(); }
});

$('#theirs-panel').addEventListener('click', (e) => {
  const ts = e.target.closest('[data-their-sort]');
  if (ts) {
    const col = ts.dataset.theirSort;
    state.theirRev = state.theirSort === col ? !state.theirRev : false;
    state.theirSort = col;
    savePrefs();
    render();
    const again = $(`#theirs-panel [data-their-sort="${col}"]`);
    if (again) again.focus();
    return;
  }
  // A card of theirs: its matches in the history (the search finds the cards they played).
  const card = e.target.closest('[data-their-card]');
  if (card && !e.target.closest('a')) {
    $('#q').value = card.dataset.theirCard;
    setFilter({ tab: 'history', q: card.dataset.theirCard, result: 'all' });
  }
});
$('#cards-panel').addEventListener('click', (e) => {
  const b = e.target.closest('[data-card-sort]');
  if (!b) return;
  const col = b.dataset.cardSort;
  state.cardRev = state.cardSort === col ? !state.cardRev : false;
  state.cardSort = col;
  savePrefs();
  render();
  const again = $(`#cards-panel [data-card-sort="${col}"]`);
  if (again) again.focus(); // the head was redrawn: the keyboard stays on it
});

// A note is written from what storage holds now, not from notes[id]: while a field is being edited, changes made
// elsewhere (an archetype confirmed in the in-game panel) wait in pending and notes[id] does not have them yet.
let noteChain = Promise.resolve();
function saveNote(id, patch) {
  const run = noteChain.then(async () => {
    const n = { ...S.normalizeNote((await chrome.storage.local.get('note:' + id))['note:' + id]), ...patch };
    for (const [k, v] of Object.entries(patch)) if (!v) delete n[k];
    notes[id] = n;
    await chrome.storage.local.set({ ['note:' + id]: n });
  });
  noteChain = run.catch(() => {});
  return run;
}
// The notes text is saved as it is typed too: closing the tab or an extension update mid-sentence keeps it.
const typing = new Map(); // match id -> { timer, value }
const typed = (id) => { const x = typing.get(id); if (!x) return; clearTimeout(x.timer); typing.delete(id); saveNote(id, { notes: x.value }); };
$('#matches').addEventListener('input', (e) => {
  if (e.target.dataset.note !== 'notes') return;
  const id = e.target.closest('.match').dataset.id;
  clearTimeout(typing.has(id) && typing.get(id).timer);
  typing.set(id, { value: e.target.value.trim(), timer: setTimeout(() => typed(id), 800) });
});
addEventListener('pagehide', () => { for (const id of [...typing.keys()]) typed(id); });
$('#matches').addEventListener('change', (e) => {
  const field = e.target.dataset.note;
  if (!field) return;
  const id = e.target.closest('.match').dataset.id;
  if (field === 'notes') { const x = typing.get(id); if (x) { clearTimeout(x.timer); typing.delete(id); } }
  const saved = { archetype: 'archetype_saved', notes: 'notes_saved', deckId: 'deck_saved' }[field] || 'notes_saved';
  saveNote(id, { [field]: e.target.value.trim() }).then(() => toast(t(saved)));
});

for (const ev of ['pointerover', 'focusin']) $('#glance').addEventListener(ev, formCard);
for (const ev of ['pointerleave', 'focusout']) $('#glance').addEventListener(ev, () => { const tip = $('#glance .glance-form .form-tip'); if (tip) tip.hidden = true; ladderPoint(-1); });
const onLadder = (e) => e.target.closest && e.target.closest('.ladder-plot');
$('#glance').addEventListener('pointermove', (e) => {
  const svg = onLadder(e);
  if (!svg) { if (document.activeElement !== $('#glance .ladder-plot')) ladderPoint(-1); return; }
  const r = svg.getBoundingClientRect();
  ladderPoint(Math.max(0, Math.min(ladderPts.length - 1, Math.round(((e.clientX - r.left) / r.width) * (ladderPts.length - 1)))));
});
$('#glance').addEventListener('focusin', (e) => { if (onLadder(e)) ladderPoint(ladderPts.length - 1); });
$('#glance').addEventListener('keydown', (e) => {
  if (!onLadder(e)) return;
  const n = ladderPts.length;
  const at = ladderAt < 0 ? n : ladderAt; // after Escape, the arrows start from the end
  const i = { ArrowLeft: Math.max(0, at - 1), ArrowRight: Math.min(n - 1, at + 1), Home: 0, End: n - 1, Escape: -1 }[e.key];
  if (i === undefined) return;
  e.preventDefault();
  ladderPoint(i);
});
$('#glance').addEventListener('click', (e) => {
  const show = e.target.closest('[data-show]');
  const m = show && matches.find((x) => x.id === show.dataset.show);
  if (m) showMatch(m);
});
$('#split').addEventListener('click', (e) => {
  const show = e.target.closest('[data-show]');
  if (show) { const m = matches.find((x) => x.id === show.dataset.show); if (m) showMatch(m); return; }
  const b = e.target.closest('button.rec');
  if (!b) return;
  if (b.dataset.kind === 'deck') { const [format, deck] = JSON.parse(b.dataset.key); setFilter({ scope: scopeFor({ format, deck }), version: null, compare: false, opp: null }); }
  else if (drawer && drawer.key === b.dataset.key) closeDrawer();
  else openDrawer(b.dataset.key);
});
$('#drawer').addEventListener('click', (e) => {
  if (e.target.closest('[data-close-drawer]')) { closeDrawer(); return; }
  if (e.target.closest('[data-rename]')) { drawer.renaming = true; render(); const i = $('#drawer [data-rename-form] input'); i.focus(); i.select(); return; }
  if (e.target.closest('[data-rename-cancel]')) { stopRename(); return; }
  const show = e.target.closest('[data-show]');
  if (show) { const m = matches.find((x) => x.id === show.dataset.show); drawer = null; if (m) showMatch(m); return; }
  if (e.target.closest('[data-filter-matchup]')) {
    const { key } = drawer;
    drawer = null;
    setFilter({ opp: { key } });
  }
});

function stopRename() {
  drawer.renaming = false;
  render();
  const b = $('#drawer [data-rename]');
  if (b) b.focus();
}
// Every match filed under this archetype, in any deck or format, takes the new name as a hand-set one.
$('#drawer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = drawer.key;
  const from = key.slice(2);
  const to = e.target.elements.to.value.trim();
  if (!to || to === from) { stopRename(); return; }
  const targets = matches.filter((m) => oppKey(m)[0] === key);
  if (!confirm(tn('confirm_rename', targets.length, { from, to }))) return;
  for (const m of targets) notes[m.id] = Object.assign({}, notes[m.id], { archetype: to });
  // The panel and the filter follow the name before the write: its own update may redraw the page meanwhile.
  if (state.opp && state.opp.key === key) state.opp = { key: 'a:' + to };
  drawer = { key: 'a:' + to };
  await chrome.storage.local.set(Object.fromEntries(targets.map((m) => ['note:' + m.id, notes[m.id]])));
  setFilter({});
  toast(tn('archetype_renamed', targets.length, { to }));
});
$('#drawer').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && e.target.closest('[data-rename-form]')) { e.stopPropagation(); stopRename(); }
});

$('#q').addEventListener('input', (e) => setFilter({ q: e.target.value }));
// Tabs: a click, or the arrow keys, Home and End once one has the focus.
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[role="tab"]'); if (b) setTab(b.dataset.tab); });
$('#tabs').addEventListener('keydown', (e) => {
  const i = TABS.indexOf(state.tab);
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  setTab(TABS[(to + TABS.length) % TABS.length]);
  $(`#tab-${state.tab}`).focus();
});
$('#f-scope').addEventListener('change', (e) => {
  const [format, deck] = JSON.parse(e.target.value);
  setFilter({ scope: scopeFor({ format, deck }), version: null, compare: false, opp: null }); // an archetype facet rarely survives a change of deck
});
$('#versions').addEventListener('change', (e) => {
  if (e.target.id !== 'v-compare') return;
  const x = versionsOf(activeScope()).list.find((y) => String(y.n) === e.target.value);
  setFilter({ compare: x ? x.key : false });
});
$('#f-version').addEventListener('change', (e) => {
  const v = e.target.value;
  const vs = versionsOf(activeScope());
  const x = vs.list.find((y) => String(y.n) === v);
  setFilter({ version: x ? x.key : v, compare: false }); // every version is the default
});
for (const seg of document.querySelectorAll('.seg[data-filter]')) {
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setFilter({ [seg.dataset.filter]: b.dataset.value });
  });
}
$('#facet-clear').addEventListener('click', () => setFilter({ opp: null }));
$('#reset').addEventListener('click', resetFilters);
$('#lang').addEventListener('change', (e) => {
  try { localStorage.setItem(LANG_PREF, e.target.value); } catch { /* storage unavailable */ }
  location.reload();
});
$('#live').addEventListener('click', () => { const m = liveMatch(); if (m) showMatch(m); });

document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input, textarea, select')) { e.preventDefault(); if (state.tab !== 'history') setTab('history'); $('#q').focus(); }
  if (e.key === 'Escape') { hidePreview(); if (drawer && !e.target.closest('input, textarea, select')) closeDrawer(); }
  // j / k walk the matchups and the history rows
  if ((e.key === 'j' || e.key === 'k') && !e.target.closest('input, textarea, select') && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const rows = [...document.querySelectorAll('#by-opp > button.rec, #by-opp details[open] > button.rec, #matches .match-row, #matches button.s-head[aria-expanded="false"]')].filter((r) => r.offsetParent);
    const i = rows.indexOf(document.activeElement);
    const next = rows[e.key === 'j' ? i + 1 : Math.max(0, i - 1)];
    if (next) { e.preventDefault(); next.focus(); next.scrollIntoView({ block: 'nearest' }); }
  }
});
document.addEventListener('pointerover', (e) => {
  const el = e.target.closest('[data-card]');
  if (el && e.pointerType === 'mouse') showPreview(el, e.clientX, e.clientY);
});
document.addEventListener('pointermove', (e) => { if (previewName && e.target.closest('[data-card]')) placePreview(e.clientX, e.clientY); });
document.addEventListener('pointerout', (e) => {
  if (e.target.closest('[data-card]') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('[data-card]'))) hidePreview();
});
document.addEventListener('focusin', (e) => {
  const el = e.target.closest('[data-card]');
  if (!el) return;
  const r = el.getBoundingClientRect();
  showPreview(el, r.right, r.top + r.height / 2);
});

// Live refresh while a match is being tracked: held back while the user types in a match or has text
// selected in the list (a re-render would destroy both), or presses on something (it would swallow the click),
// applied as soon as they are done.
let pressed = false;
const trackPress = (e) => { const was = pressed; pressed = e.buttons > 0; if (was && !pressed && pending) flushPending(); };
for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) addEventListener(ev, trackPress, true);
const busy = () => {
  if (pressed || infoFor) return true; // an explanation open: it would point at a row redrawn under it
  const a = document.activeElement;
  if (a && a.matches('input, textarea, select') && a.closest('.detail, .drawer, #deck-tools, #versions')) return true;
  const s = getSelection();
  return !!(s && !s.isCollapsed && s.anchorNode && $('#matches').contains(s.anchorNode));
};
function flushPending() {
  setTimeout(() => { // after focus/selection settle
    if (!pending || busy()) return;
    const changes = pending;
    pending = null;
    applyChanges(changes);
  }, 0);
}
// A redraw nobody asked for here (card names or the metagame arriving) waits the same way, with no change to apply.
function redrawWhenFree() {
  if (busy() || pending) { pending = pending || {}; flushPending(); } else render();
}
document.addEventListener('focusout', (e) => {
  if (e.target.closest('[data-card]')) hidePreview();
  if (pending) flushPending();
});
document.addEventListener('selectionchange', () => { if (pending) flushPending(); });
addEventListener('scroll', hidePreview, { passive: true });
// sync { --- the optional sync (2.0): sync.js, run by background.js; here, the account and what the sync is doing ---
// Every piece of the sync sits between "sync {" and "} sync" markers: release.sh leaves them out of the store packages
// until 2.0.
const Sync = self.EndstepSync.create({ storage: chrome.storage.local, fetch: (...a) => fetch(...a), S });
let syncAcct = null; // storage's `sync`: { token, email, device, at, running, error, tooBig }, or { email, error } once signed out by the server
let syncStep = null; // { email } while the code mailed there is awaited
let syncDevices = null; // the account's devices, read when the window opens
let syncMsg = ''; // the last action's error, in the window
const signedIn = () => !!(syncAcct && syncAcct.token);
const SYNC_ERRORS = { email: 'sync_err_email', code_wrong: 'sync_err_code', code_expired: 'sync_err_expired', slow_down: 'sync_err_slow',
  mail: 'sync_err_mail', network: 'sync_err_network', account_full: 'sync_err_full', signed_out: 'sync_err_signed_out', consent: 'sync_err_consent' };
const syncError = (code) => t(SYNC_ERRORS[code] || 'sync_err_server');
// Firefox: what the sync sends, allowed in the click that signs in or syncs (a permission is only granted during one).
const SYNC_DATA = FIREFOX_DATA ? { data_collection: self.EndstepSync.FIREFOX_DATA } : null;
async function syncAllowed() {
  if (SYNC_DATA && !(await browser.permissions.request(SYNC_DATA).catch(() => false))) throw Object.assign(new Error('consent'), { code: 'consent' });
}
const syncRunning = () => !!(syncAcct && syncAcct.running && Date.now() - syncAcct.running < 2 * 60e3); // older: its worker died
function syncStatus() {
  if (syncRunning()) return { text: t('sync_running') };
  if (syncAcct.error) return { text: syncError(syncAcct.error), error: true };
  return { text: syncAcct.at ? t('sync_done', { when: S.ago(syncAcct.at, I18N) }) : t('sync_never') };
}
// Under the menu's line: when the last sync was, or that it failed.
function renderSyncSub() {
  const el = $('#sync-sub');
  el.hidden = !signedIn();
  if (!signedIn()) return;
  const st = syncStatus();
  el.textContent = st.text;
  el.classList.toggle('error', !!st.error);
}
function renderSync() {
  const field = (name, label, attrs) => `<label class="field">${esc(label)}<input name="${name}" ${attrs}></label>`;
  const msg = syncMsg ? `<p class="err" role="alert">${esc(syncMsg)}</p>` : '';
  let html;
  if (signedIn()) {
    const st = syncStatus();
    const devices = syncDevices ? `<section><h3>${esc(t('sync_devices'))}</h3><ul class="sync-devices">${syncDevices.map((d) => `<li><span>${esc(d.name)}${d.current ? ` <span class="tag">${esc(t('sync_this_device'))}</span>` : ''}<small>${esc(t('sync_seen', { when: S.ago(d.seen, I18N) }))}</small></span>${
      d.current ? '' : `<button class="link" data-sync="remove" data-id="${esc(d.id)}">${esc(t('sync_remove'))}</button>`}</li>`).join('')}</ul></section>` : '';
    html = `<p>${esc(t('sync_signed_in', { email: syncAcct.email }))}</p>
      <div class="row"><button class="btn primary" data-sync="now" ${syncRunning() ? 'disabled' : ''}>${esc(t('sync_now'))}</button><span class="${st.error ? 'err' : 'muted'}" role="status">${esc(st.text)}</span></div>
      ${syncAcct.tooBig ? `<p class="small">${esc(tn('sync_too_big', syncAcct.tooBig))}</p>` : ''}${msg}${devices}
      <div class="row sync-foot"><button class="link" data-sync="out">${esc(t('sync_sign_out'))}</button><button class="btn-text" data-sync="delete"><svg class="i"><use href="#i-trash"/></svg>${esc(t('sync_delete'))}</button></div>`;
  } else if (syncStep) {
    html = `<p>${esc(t('sync_code_sent', { email: syncStep.email }))}</p>
      <form data-sync-form="code">${field('code', t('sync_code'), 'inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9 ]{6,7}" required')}${msg}
      <div class="row"><button class="btn primary">${esc(t('sync_sign_in'))}</button><button type="button" class="link" data-sync="back">${esc(t('sync_other_email'))}</button></div></form>`;
  } else {
    html = `${syncAcct && syncAcct.error === 'signed_out' ? `<p class="err">${esc(t('sync_err_signed_out'))}</p>` : ''}
      <p>${esc(t('sync_intro'))}</p><p class="small">${esc(t('sync_privacy'))}</p>
      <form data-sync-form="email">${field('email', t('sync_email'), `type="email" autocomplete="email" required value="${esc((syncAcct && syncAcct.email) || '')}"`)}${msg}
      <div class="row"><button class="btn primary">${esc(t('sync_send_code'))}</button></div></form>`;
  }
  $('#sync-body').innerHTML = html;
}
async function loadDevices() {
  // Signed out from another device: the window, drawn again signed out, says so at its top already.
  try { syncDevices = await Sync.devices(); } catch (e) { syncDevices = null; syncMsg = e.code === 'signed_out' ? '' : syncError(e.code); }
  if ($('#sync').open) renderSync();
}
async function openSync() {
  syncMsg = '';
  syncAcct = (await chrome.storage.local.get('sync')).sync || null;
  renderSync();
  $('#sync').showModal();
  const input = $('#sync input');
  if (input) input.focus();
  if (signedIn()) { loadDevices(); syncSoon(); }
}
const syncSoon = () => { if (signedIn()) chrome.runtime.sendMessage({ sync: 'soon' }).catch(() => {}); };
$('#sync').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  form.querySelector('button.primary').disabled = true;
  syncMsg = '';
  try {
    if (form.dataset.syncForm === 'email') {
      await syncAllowed();
      const email = form.email.value.trim();
      await Sync.start(email, locale === 'fr' ? 'fr' : 'en');
      syncStep = { email };
    } else {
      await Sync.verify(syncStep.email, form.code.value.replace(/\s/g, ''), self.EndstepSync.deviceName(navigator, chrome.runtime.getManifest(), S));
      syncStep = null;
      syncAcct = (await chrome.storage.local.get('sync')).sync || null;
      toast(t('sync_on'));
      chrome.runtime.sendMessage({ sync: 'now' }).catch(() => {});
      loadDevices();
    }
  } catch (err) { syncMsg = syncError(err.code); }
  renderSync();
  const input = $('#sync input');
  if (input) input.focus();
});
$('#sync').addEventListener('click', async (e) => {
  if (e.target === $('#sync')) { $('#sync').close(); return; } // the backdrop
  const b = e.target.closest('[data-sync]');
  if (!b) return;
  const act = b.dataset.sync;
  if (act === 'close') { $('#sync').close(); return; }
  if (act === 'back') { syncStep = null; syncMsg = ''; renderSync(); $('#sync input').focus(); return; }
  syncMsg = '';
  b.disabled = true;
  try {
    if (act === 'now') {
      await syncAllowed();
      const r = await chrome.runtime.sendMessage({ sync: 'now' });
      if (r && r.error) syncMsg = syncError(r.error);
      loadDevices();
    } else if (act === 'remove') {
      await Sync.removeDevice(b.dataset.id);
      await loadDevices();
    } else if (act === 'out') {
      await Sync.signOut();
      syncAcct = null;
      syncDevices = null;
      toast(t('sync_off'));
    } else if (act === 'delete') {
      if (!confirm(t('sync_confirm_delete'))) { b.disabled = false; return; }
      await Sync.deleteAccount();
      syncAcct = null;
      syncDevices = null;
      toast(t('sync_deleted'));
    }
  } catch (err) { syncMsg = syncError(err.code); }
  renderSync();
  renderSyncSub();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.sync) return;
  const was = signedIn();
  syncAcct = changes.sync.newValue || null;
  renderSyncSub();
  // The form being typed in stays as it is; the state of a signed-in sync, or a sign-out from elsewhere, shows at once.
  if ($('#sync').open && (signedIn() || was)) { if (!signedIn()) syncDevices = null; renderSync(); }
});
// Signed in, what the other devices played comes in while this page is open: when it shows again, and every 5 minutes.
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncSoon(); });
setInterval(() => { if (!document.hidden) syncSoon(); }, 5 * 60e3);
setInterval(renderSyncSub, 60e3); // "2 minutes ago" kept true
// } sync

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  const mine = Object.fromEntries(Object.entries(changes).filter(([k]) => /^((match|note|dec):|decks$|deckMerges$|formatMoves$|meta$)/.test(k)));
  if (!Object.keys(mine).length) return;
  if (busy() || pending) { pending = Object.assign(pending || {}, mine); flushPending(); return; }
  applyChanges(mine);
});
setInterval(renderHeader, 60e3); // keep "il y a…" and the live pill fresh

(async () => {
  await initI18n();
  loadPrefs();
  await initMeta();
  // dev-only { the Coach (Endstep-coach/extension-coach), loaded when its files sit next to this page; release.sh leaves this out
  addon = await import(chrome.runtime.getURL('coach-ui.js')).then((mod) => mod.default({
    esc, toast, render, obj, myDeck, deckName, archetype, guessFor, colorsOf, opps, describeAction, $,
    matches: () => matches, decisions: () => decisions, locale: () => locale,
  })).catch(() => null);
  if (addon) await addon.init();
  // } dev-only
  await load();
  checkAccess();
  // sync {
  syncAcct = (await chrome.storage.local.get('sync')).sync || null;
  renderSyncSub();
  syncSoon();
  // } sync
})();
