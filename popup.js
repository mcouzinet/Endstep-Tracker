// Toolbar popup: the match in progress (the opponent's archetype, my record against it), otherwise the
// session; a way into the dashboard and the switch of the in-page panel.
const S = self.EndstepShared;
const T = self.EndstepTracker;
const Meta = self.EndstepMeta;
const $ = (s) => document.querySelector(s);
const { esc, wl, count, MIN_SAMPLE } = S;
const pct = (r) => S.pct(r, I18N.locale);
let I18N;
const t = (k, v) => I18N.t(k, v);

// background.js brings back an open dashboard tab, or opens one.
async function openDashboard() {
  await chrome.runtime.sendMessage({ openDashboard: true });
  window.close();
}

// Read once, then kept up to date key by key (the match in play is written every second).
async function load() {
  const d = { matches: new Map(), notes: {}, decks: {}, merges: {}, formatMoves: {}, meta: null, settings: {} };
  for (const [k, v] of Object.entries(await S.loadStore())) S.applyStored(d, k, v);
  return d;
}
let guesses = new WeakMap(); // match -> its recognized deck, until a note, the decks or the metagame change

function render(d) {
  const names = S.savedCardNames(); // my cards' one names as the dashboard looked them up: the popup never asks Scryfall
  const C = { notes: d.notes, decks: d.decks, merges: d.merges, formatMoves: d.formatMoves, t, canon: (n) => names[n] || n };
  const matches = [...d.matches.values()].sort((a, b) => b.startedAt - a.startedAt);
  const guess = (m) => {
    if (!guesses.has(m)) guesses.set(m, S.archetype(m, C) ? null : S.recognize(m, C, d.meta, Meta, T));
    return guesses.get(m);
  };
  const keyOf = (m) => S.oppKey(m, C, (guess(m) || {}).name);
  const stat = (label, r) => `<div><dt>${esc(label)}</dt><dd><b>${wl(r)}</b>${count(r) >= MIN_SAMPLE ? ` · ${pct(r)}` : ''}</dd></div>`;
  const live = matches.find((m) => S.isLive(m));
  let html;
  if (live) {
    const a = S.archetype(live, C);
    const g = guess(live);
    const format = S.formatOf(live, C);
    const deck = S.deckName(live, C);
    const key = keyOf(live);
    const same = S.sameDeck(live, C); // null while my deck is unknown and none of its cards seen: no record to give
    const vs = same ? matches.filter((m) => m !== live && !S.vsAI(m) && S.formatOf(m, C) === format && keyOf(m) === key && same(m)) : [];
    const r = S.records(vs);
    const opp = S.opps(live).map((p) => p.name).join(', ') || '?';
    const game = live.games.length ? ` · ${t('game_n', { n: live.games[live.games.length - 1].n })}` : '';
    // In a Bo3: what I usually bring in and take out against this deck.
    const plan = key !== '?' && live.gamesPerMatch > 1 ? S.sidePlan(vs, C) : null;
    const side = plan && plan.matches ? `<section><h3>${esc(t('ov_side'))}</h3><p class="side">${plan.in.length || plan.out.length
      ? `${plan.in.length ? `<span class="in">${esc(S.sideLine(plan.in, 1))}</span>` : ''}${plan.out.length ? `<span class="out">${esc(S.sideLine(plan.out, -1))}</span>` : ''}`
      : `<span>${esc(t('side_no_change'))}</span>`}<span class="muted">${esc(I18N.tn('side_over', plan.matches))}</span></p></section>` : '';
    html = `<section>
      <h2>${esc(t('popup_live', { opp }))}${S.pips(S.colorsOf(live), t)}<span class="muted">${esc(S.scoreText(live))}${esc(game)}</span></h2>
      <p class="arch">${a ? `<span class="tag">${esc(a)}</span>` : g ? `<span class="tag guess">${esc(g.name)}</span><span class="muted">${esc(t('recognized_pct', { p: Math.round(g.p * 100) }))}</span>` : `<span class="muted">${esc(t('popup_unknown_opp'))}</span>`}</p>
    </section>
    ${key === '?' || !same ? '' : `<section><h3>${esc(t('popup_vs_record', { deck }))}</h3>${vs.some((m) => m.result)
      ? `<dl class="stats">${stat(t('matches'), r.m)}</dl>` : `<p class="note">${esc(t('popup_first_time'))}</p>`}</section>`}${side}`;
  } else if (matches.length) {
    // A session leaves out the matches against the AI: with nothing else recorded, there is none to sum up.
    const sess = S.lastSession(matches);
    const recent = (sess.length ? sess : matches).slice(0, 3).map((m) => {
      const r = m.status === 'complete' && ['W', 'L', 'D'].includes(m.result) ? m.result : '';
      const a = S.archetype(m, C) || (guess(m) || {}).name || '';
      return `<li><span class="result ${r || 'open'}"><i></i>${esc(r ? t({ W: 'win', L: 'loss', D: 'draw' }[r]) : t('unfinished'))}</span>`
        + `<span class="who"><span>${esc(S.opps(m).map((p) => p.name).join(', ') || '?')}</span><span class="muted">${esc(a || S.deckName(m, C))}</span></span><span class="score">${esc(S.scoreText(m))}</span></li>`;
    }).join('');
    const title = sess.length && (S.sessionOpen(sess) ? t('session_now') : t('session_last', { when: S.ago(sess[0].startedAt, I18N) }));
    html = `${title ? `<section><h2>${esc(title)}<span class="muted">${wl(S.records(sess).m)} · ${esc(I18N.tn('n_matches', sess.length))}</span></h2></section>` : ''}<ul class="recent">${recent}</ul>`;
  } else {
    html = `<p class="note">${esc(t('popup_empty'))}</p>`;
  }
  $('#main').innerHTML = html;
  $('#overlay').checked = d.settings.overlay !== false;
}

(async () => {
  $('#open').addEventListener('click', openDashboard); // first: whatever the stored matches do to the rest of this page
  I18N = await S.loadI18n();
  document.documentElement.lang = I18N.locale;
  S.dropTipLinks();
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  $('#feedback').href = S.feedbackLink(I18N.locale);
  $('#version').textContent = t('app_version', { v: chrome.runtime.getManifest().version });
  const access = async () => { $('#access').hidden = await S.hasSiteAccess(); };
  access();
  $('#access-btn').addEventListener('click', () => S.askSiteAccess().then(access));
  // sync {
  chrome.runtime.sendMessage({ sync: 'soon' }).catch(() => {}); // signed in: what other devices played (background.js)
  // } sync
  const d = await load();
  render(d);
  document.body.classList.remove('loading');
  $('#overlay').addEventListener('change', (e) => chrome.storage.local.set({ settings: { ...d.settings, overlay: e.target.checked } }));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let touched = false;
    for (const [k, c] of Object.entries(changes)) {
      if (/^note:|^(decks|deckMerges|formatMoves|meta)$/.test(k)) guesses = new WeakMap();
      if (S.applyStored(d, k, c.newValue)) touched = true;
    }
    if (touched) render(d);
  });
})();
