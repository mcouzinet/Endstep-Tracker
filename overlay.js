// In-page panel on endstep.cc. While a game is played: a small pill (recording, session record). Between games:
// the matchup, i.e. the opponent's archetype and my record against it with this deck. After the match:
// the result and the recognized archetype to confirm in one click. Anywhere, the archetype can be corrected by hand.
// On the history page, while I import it from the dashboard: how many matches were read and added. During a game, on
// a click: the cards left in my library, as the game itself goes (content.js).
// Passive by design: it never acts on the game, never takes the keyboard focus except in the archetype field I open
// (the game's own keys, like Space to pass priority, keep working), and lives in a closed shadow root: the page
// cannot read what it shows.
(() => {
  const S = self.EndstepShared;
  const T = self.EndstepTracker;
  const Meta = self.EndstepMeta;
  const HOST = 'endstep-tracker-panel';
  const AFTER_MS = 10 * 60e3; // how long the end-of-match card stays up
  const orphaned = () => !(chrome.runtime && chrome.runtime.id);
  const { esc, wl, count, MIN_SAMPLE } = S;
  const pct = (r) => S.pct(r, I.locale);
  const I = S.browserI18n(); // content scripts cannot read the dashboard's language choice: the browser's language
  const t = I.t;

  const prev = document.getElementById(HOST);
  if (prev) prev.remove(); // a copy left behind by an extension reload

  const data = { matches: new Map(), notes: {}, decks: {}, meta: null, settings: {}, historyImport: null, cardInfo: {} };
  let shown = null; // { id, phaseKey, open, current } as last rendered (current: the archetype shown)
  let choice = null; // { key: phaseKey, open }: the user's toggle, kept until the phase changes
  let dismissed = null; // id of the match whose end card the user closed
  let edit = null; // { id, value }: the archetype being typed for that match
  const typing = () => document.activeElement === host; // then the updates wait: a redraw would drop the field
  let dragging = false; // so do they while the panel is moved: a redraw would drop the bar that holds the pointer
  const busy = () => typing() || dragging;
  // A match's recognized archetype, worked out once per record: the panel redraws at each write of a match in play.
  // Forgotten when what it depends on changes (notes, decks, metagame).
  let guesses = new WeakMap();
  const board = self.EndstepBoard || { meta: {} }; // the game as it stands (content.js)
  let lib = null; // { m, C, key }: the library the bar shows, what each game frame is compared with

  const host = document.createElement('div');
  host.id = HOST;
  host.hidden = true;
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host { all: initial; position: fixed; z-index: 2147483000; color-scheme: dark; }
    :host([hidden]) { display: none; }
    * { box-sizing: border-box; }
    /* endstep.cc's own design tokens (--es-*, inherited through the shadow root), with their values as of October
       2026 when the site does not define them: the panel follows the site's look. */
    .box {
      --ink: var(--es-text, oklch(.95 .012 85)); --ink-2: var(--es-muted, oklch(.76 .022 80)); --ink-3: oklch(.62 .02 80);
      --gold: var(--es-gold, oklch(.8 .135 80)); --gold-hi: var(--es-gold-hi, oklch(.85 .13 83)); --gold-ink: var(--es-gold-ink, oklch(.2 .035 70));
      --gold-wash: var(--es-gold-wash, oklch(.8 .135 80 / .15));
      --line: var(--es-line, oklch(.29 .012 75));
      --surface: var(--es-bg, oklch(.16 .006 75)); --surface-2: var(--es-raise, oklch(.205 .008 75)); --surface-3: var(--es-raise-hi, oklch(.25 .01 75));
      --win: var(--es-up, oklch(.8 .14 145)); --loss: var(--es-down, oklch(.72 .16 32)); --live: var(--es-live, oklch(.69 .17 32));
      --ui: var(--es-font-ui, "Archivo", "Arial Narrow", system-ui, sans-serif); --voice: var(--es-font-voice, "EB Garamond", "Iowan Old Style", Georgia, serif);
      width: max-content; max-width: 300px; border: 1px solid var(--line); border-radius: 10px; background: color-mix(in oklab, var(--surface) 96%, transparent);
      box-shadow: 0 14px 34px -10px rgb(0 0 0 / .7), 0 2px 8px rgb(0 0 0 / .45);
      color: var(--ink); font: 14px/1.45 var(--ui); -webkit-font-smoothing: antialiased;
    }
    .box.open { width: 300px; }
    .bar { display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 8px; cursor: grab; user-select: none; touch-action: none; }
    .bar:active { cursor: grabbing; }
    .grip { width: 10px; height: 14px; color: var(--ink-3); flex: none; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--live); flex: none; }
    .dot.off { background: var(--ink-3); }
    .dot.import { background: var(--gold); }
    .sum { white-space: nowrap; color: var(--ink-2); font-variant-numeric: tabular-nums; }
    .sum b { color: var(--ink); font-weight: 700; letter-spacing: .02em; }
    button { font: inherit; color: inherit; cursor: pointer; }
    .icon { display: inline-grid; place-items: center; width: 24px; height: 24px; margin-left: auto; border: 0; border-radius: 6px; background: none; color: var(--ink-2); }
    .icon:hover { background: var(--surface-3); color: var(--ink); }
    .icon svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .body { display: grid; gap: 10px; padding: 2px 12px 12px; border-top: 1px solid var(--line); padding-top: 10px; }
    h2 { margin: 0; font: 600 17px/1.15 var(--voice); color: var(--ink); }
    h3 { margin: 0 0 4px; font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-3); }
    p { margin: 0; }
    .muted { color: var(--ink-3); }
    .tag { display: inline-block; padding: 1px 8px; border-radius: 999px; background: var(--gold-wash); color: var(--gold-hi); font-size: 12px; font-weight: 600; }
    .rating { display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 999px; background: oklch(.7 .12 240 / .18); color: oklch(.82 .09 240);
      font: 600 12px/1.5 var(--ui); font-variant-numeric: tabular-nums; white-space: nowrap; vertical-align: 2px; } /* a ladder rating: blue beside the gold archetypes */
    .tag.guess { background: none; border: 1px dashed color-mix(in oklab, var(--gold) 55%, transparent); color: var(--ink-2); font-weight: 500; }
    .stats { display: flex; flex-wrap: wrap; gap: 4px 14px; font-variant-numeric: tabular-nums; color: var(--ink-2); }
    .stats b { color: var(--ink); font-weight: 700; }
    .W { color: var(--win); } .L { color: var(--loss); }
    .row { display: flex; flex-wrap: wrap; gap: 8px; }
    .btn { padding: 6px 12px; border: 0; border-radius: 8px; background: var(--surface-2); font-size: 12px; font-weight: 600; }
    .btn:hover { background: var(--surface-3); }
    .btn.primary { background: var(--gold); color: var(--gold-ink); font-weight: 700; }
    .btn.primary:hover { background: var(--gold-hi); }
    .side { display: grid; gap: 2px; }
    .side .in { color: var(--win); } .side .out { color: var(--loss); }
    .arch { display: flex; align-items: center; gap: 6px; }
    .player, .deck { display: grid; gap: 4px; }
    .deck { gap: 8px; }
    .player + .deck { padding-top: 10px; border-top: 1px solid var(--line); } /* the player above, their deck below */
    .edit { display: flex; align-items: center; gap: 6px; }
    input { flex: 1; min-width: 0; padding: 5px 9px; border: 0; border-radius: 8px; background: var(--surface-2); color: var(--ink); font: inherit; font-size: 12px; }
    input:focus { outline: 2px solid var(--gold); outline-offset: 0; }
    .edit .icon { margin-left: 0; }
    .libbtn { display: inline-flex; align-items: center; gap: 4px; height: 24px; margin-left: auto; padding: 0 6px; border: 0; border-radius: 6px; background: none;
      color: var(--ink-2); font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
    .libbtn:hover, .libbtn[aria-expanded="true"] { background: var(--surface-3); color: var(--ink); }
    .libbtn svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
    .libbtn + .icon { margin-left: 0; }
    .libbtn .land { margin-left: 2px; padding-left: 6px; border-left: 1px solid color-mix(in srgb, currentColor 35%, transparent); }
    .tabs { display: flex; gap: 4px; }
    .tabs button { flex: 1; padding: 5px 8px; border: 0; border-radius: 8px; background: none; color: var(--ink-2); font-size: 12px; font-weight: 600; }
    .tabs button:hover { background: var(--surface-2); color: var(--ink); }
    .tabs button[aria-pressed="true"] { background: var(--surface-3); color: var(--ink); }
    .tabs b { margin-left: 4px; font-variant-numeric: tabular-nums; color: var(--ink-3); }
    .lib ul { display: grid; gap: 2px; max-height: min(50vh, 400px); margin: 0; padding: 0; overflow-y: auto; list-style: none; overscroll-behavior: contain; }
    .lib li { display: grid; grid-template-columns: 46px 1fr auto; align-items: center; gap: 8px; min-height: 34px; padding-right: 2px; border-radius: 6px; }
    .lib li:hover { background: var(--surface-2); }
    .art { width: 46px; height: 32px; border-left: 3px solid var(--c, var(--line)); border-radius: 4px; background: var(--surface-3); overflow: hidden; }
    .art img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .nm { display: grid; min-width: 0; line-height: 1.2; }
    .nm > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cost { display: flex; gap: 1px; height: 12px; margin-top: 2px; }
    .cost img { width: 12px; height: 12px; }
    .n { display: grid; justify-items: end; line-height: 1.15; font-variant-numeric: tabular-nums; }
    .n b { font-size: 15px; }
    .n small { font-size: 11px; color: var(--ink-3); }
    .lib li.gone { opacity: .4; }
    .lib li.gone small { visibility: hidden; }
    .lib h3 + ul { margin-top: -2px; }
    .recs { display: grid; gap: 2px; }
    .both .lib ul { max-height: min(22vh, 180px); }
    .preview { position: fixed; width: 220px; border-radius: 11px; box-shadow: 0 14px 34px -10px rgb(0 0 0 / .8); pointer-events: none; }
    .preview[hidden] { display: none; }
    @media (prefers-reduced-motion: no-preference) { .box { transition: width .15s cubic-bezier(.16, 1, .3, 1); } }
  </style><div class="box"></div>`;
  const box = root.querySelector('.box');
  document.documentElement.appendChild(host);

  // Where it sits: above the hand, left of the phase column by default; dragged elsewhere, it stays there. pos is the
  // place asked for, at: where it shows. Kept inside the window (unfolded between games, a smaller window), it moves
  // only for as long as it must, then goes back to pos.
  const pos = { right: 168, bottom: 172 };
  const at = { right: 168, bottom: 172 };
  const place = () => {
    const r = box.getBoundingClientRect();
    at.right = Math.max(8, Math.min(pos.right, innerWidth - r.width - 8));
    at.bottom = Math.max(8, Math.min(pos.bottom, innerHeight - r.height - 8));
    host.style.right = at.right + 'px';
    host.style.bottom = at.bottom + 'px';
  };
  addEventListener('resize', place);

  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const CHEVRON_UP = '<path d="m6 15 6-6 6 6"/>';
  const CHEVRON_DOWN = '<path d="m6 9 6 6 6-6"/>';
  const CROSS = '<path d="M7 7l10 10M17 7 7 17"/>';
  const PENCIL = '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>';
  const CARDS = '<rect x="8" y="3" width="12" height="15" rx="2"/><path d="M5 7v12a2 2 0 0 0 2 2h9"/>';
  const GRIP = '<svg class="grip" viewBox="0 0 10 14" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="2.5" r="1.3"/><circle cx="7.5" cy="2.5" r="1.3"/><circle cx="2.5" cy="7" r="1.3"/><circle cx="7.5" cy="7" r="1.3"/><circle cx="2.5" cy="11.5" r="1.3"/><circle cx="7.5" cy="11.5" r="1.3"/></g></svg>';

  function render() {
    if (orphaned()) { host.remove(); return; }
    lib = null;
    const now = Date.now();
    // Importing my history, which I asked for: its count, whether the panel is on or off.
    const imp = data.historyImport;
    if (S.importing(imp, now) && location.pathname.startsWith('/history')) {
      box.classList.add('open');
      box.innerHTML = `<div class="bar" title="${esc(t('ov_move'))}">${GRIP}<span class="dot import"></span><span class="sum"><b>${esc(t('ov_import_title'))}</b></span></div>`
        + `<div class="body"><p class="stats"><span>${esc(t('ov_import_read'))} <b>${imp.read || 0}</b></span><span>${esc(t('ov_import_added'))} <b>${imp.added || 0}</b></span><span>${esc(t('ov_import_completed'))} <b>${imp.completed || 0}</b></span></p>`
        + `<p class="muted">${esc(t(imp.failed ? 'ov_import_failed' : imp.done ? 'ov_import_all' : 'ov_import_hint'))}</p><div class="row"><button class="btn primary" tabindex="-1" data-import-done>${esc(t('ov_import_done'))}</button></div></div>`;
      host.hidden = false;
      shown = { id: null, phaseKey: 'import', open: true, current: '' };
      place();
      return;
    }
    const list = [...data.matches.values()].sort((a, b) => b.startedAt - a.startedAt);
    const live = list.find((m) => S.isLive(m, now));
    const done = !live && list.find((m) => m.status === 'complete' && now - (m.endedAt || m.updatedAt) < AFTER_MS);
    const m = live || (done && done.id !== dismissed ? done : null);
    if (data.settings.overlay === false || !m) { host.hidden = true; shown = null; return; }
    if (edit && edit.id !== m.id) edit = null;
    const last = m.games[m.games.length - 1];
    const phase = live ? (last && (last.outcome || last.winnerSeat !== undefined) ? 'between' : 'game') : 'after';
    const phaseKey = `${m.id}|${phase}|${last ? last.n : 0}`;
    if (choice && choice.key !== phaseKey) choice = null;
    const open = choice ? choice.open : phase !== 'game'; // folded while a game is played, unfolded around it

    const C = { notes: data.notes, decks: data.decks, merges: data.merges, formatMoves: data.formatMoves, t };
    // During a game, my library: its size and the chance of drawing a land on a button of the bar, the cards left below
    // once opened (it stays open from one game to the next). Folded, its cards are looked up on Scryfall only once the
    // library was ever opened (the setting is set by the first click), as the privacy policy says.
    const l = phase === 'game' ? libraryOf(m, C) : null;
    lib = l ? { m, C, key: JSON.stringify(l) } : null;
    const libOpen = !!l && data.settings.overlayLibrary === true;
    if (l && typeof data.settings.overlayLibrary === 'boolean') lookUp(Object.keys(l.left));
    const land = l && landsOf(l);
    const libLabel = land ? `${t('ov_library')}. ${t('ov_library_lands', land)}` : t('ov_library');
    const libBtn = l ? `<button class="libbtn" tabindex="-1" data-library aria-expanded="${libOpen}" title="${esc(libLabel)}" aria-label="${esc(libLabel)}">`
      + `${icon(CARDS)}${l.size === null ? '' : l.size}${land ? `<span class="land">${esc(land.p)}</span>` : ''}</button>` : '';
    const guess = (x) => {
      if (!guesses.has(x)) guesses.set(x, S.archetype(x, C) ? null : S.recognize(x, C, data.meta, Meta, T));
      return guesses.get(x);
    };
    const keyOf = (x) => S.oppKey(x, C, (guess(x) || {}).name);
    const session = S.records(S.lastSession(list), now).m;
    const opp = S.opps(m).map((p) => p.name).join(', ') || '?';
    const summary = phase === 'after'
      ? `<span class="dot off"></span><span class="sum"><b class="${esc(m.result)}">${esc(t({ W: 'win', L: 'loss', D: 'draw' }[m.result] || 'unfinished'))}</b> ${esc(S.scoreText(m))}</span>`
      : `<span class="dot"></span><span class="sum"><b>REC</b>${open ? ` · ${esc(t('ov_session', { wl: wl(session) }))}` : ''}</span>`; // folded: REC alone, as small as it gets
    // The opponent's ladder as the match started, beside their name.
    const lad = S.ladders(m, S.myAccount(list));
    const rating = lad.opp ? S.ladderChip(lad.oppName, lad.opp, I) : '';
    const toggle = phase === 'after'
      ? `<button class="icon" tabindex="-1" data-close title="${esc(t('drawer_close'))}" aria-label="${esc(t('drawer_close'))}">${icon(CROSS)}</button>`
      : `<button class="icon" tabindex="-1" data-toggle aria-expanded="${open}" title="${esc(t(open ? 'ov_collapse' : 'ov_expand'))}" aria-label="${esc(t(open ? 'ov_collapse' : 'ov_expand'))}">${icon(open ? CHEVRON_DOWN : CHEVRON_UP)}</button>`;
    let body = '';
    let current = '';
    let recs = ''; // my records against the player and their deck, atop my library while the matchup is folded
    if (open || libOpen) {
      const a = S.archetype(m, C);
      const g = guess(m);
      const format = S.formatOf(m, C);
      const deck = S.deckName(m, C);
      const key = keyOf(m);
      current = a || (g ? g.name : '');
      const same = S.sameDeck(m, C); // null while my deck is unknown and none of its cards seen: no record to give
      const vs = same ? list.filter((x) => x !== m && !S.vsAI(x) && S.formatOf(x, C) === format && keyOf(x) === key && same(x)) : [];
      const r = S.records(vs, now);
      const stat = (label, x) => `<p class="stats"><span>${esc(label)}${esc(t('colon'))}<b>${wl(x)}</b>${count(x) >= MIN_SAMPLE ? ` · ${pct(x)}` : ''}</span></p>`;
      const met = S.vsAI(m) ? [] : S.metBefore(m, list);
      const metRec = S.records(met, now).m;
      if (!open) {
        recs = (count(metRec) ? stat(t('ov_vs_player', { opp }), metRec) : '')
          + (key !== '?' && same && vs.some((x) => x.result) ? stat(key.startsWith('c:') ? t('ov_vs_colors', { colors: key.slice(2) }) : t('ov_vs_player', { opp: current }), r.m) : '');
      } else {
        // The same suggestions as the dashboard: the archetypes I already typed, then the site's own names.
        const names = new Set(Object.values(data.notes).map((n) => n.archetype).filter(Boolean));
        if (data.meta) for (const f of Object.values(data.meta.byFormat)) for (const d of f.decks || []) names.add(d.name);
        const button = (attr, label, d) => `<button class="icon" tabindex="-1" ${attr} title="${esc(label)}" aria-label="${esc(label)}">${icon(d)}</button>`;
        const arch = edit ? `<div class="edit"><input list="archetypes" value="${esc(edit.value)}" placeholder="${esc(S.commanderOf(m) || t('archetype_placeholder'))}" aria-label="${esc(t('opp_archetype'))}">`
            + `<button class="btn primary" tabindex="-1" data-save>${esc(t('ov_save'))}</button>${button('data-cancel', t('ov_cancel'), CROSS)}</div>`
            + `<datalist id="archetypes">${[...names].sort((x, y) => x.localeCompare(y)).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`
          : `<p class="arch"><span>${a ? `<span class="tag">${esc(a)}</span>`
            : g ? `<span class="tag guess">${esc(g.name)}</span> <span class="muted">${esc(t('recognized_pct', { p: Math.round(g.p * 100) }))}</span>`
              : `<span class="muted">${esc(t('popup_unknown_opp'))}</span>`}</span>${button('data-edit', t('ov_edit_archetype'), PENCIL)}</p>`;
        const head = phase === 'after'
          ? `<h2>${esc(t('ov_result_' + (m.result || 'D'), { score: S.scoreText(m), opp }))}${rating}</h2>`
          : `<h2>${esc(t('ov_against', { opp }))}${rating}</h2>`;
        // Two blocks, so that no record reads as the other's. The player: my record against them, whatever they
        // played, and their deck last time.
        const lastArch = met.length ? S.archetype(met[0], C) || (guess(met[0]) || {}).name : null;
        const player = met.length ? `<div class="player">${count(metRec) ? stat(t('ov_vs_player', { opp }), metRec) : ''}`
          + `<p class="muted">${esc(t(lastArch ? 'ov_last_arch' : 'ov_last', { arch: lastArch, when: S.ago(met[0].startedAt, I) }))}</p></div>` : '';
        // Their deck: its name heads my record against it with my deck, then my usual side against it.
        const record = key === '?' || !same ? '' : vs.some((x) => x.result)
          ? `<div>${stat(key.startsWith('c:') ? t('ov_vs_colors', { colors: key.slice(2) }) : t('ov_vs_deck'), r.m)}<p class="muted">${esc(t('ov_with_deck', { deck }))}</p></div>`
          : `<p class="muted">${esc(t('ov_first_deck', { deck }))}</p>`;
        // Between two games of a Bo3: what I usually bring in and take out against this deck.
        const plan = phase === 'between' && key !== '?' ? S.sidePlan(vs, C) : null;
        const side = plan && plan.matches ? `<div><h3>${esc(t('ov_side'))}</h3><p class="side">${plan.in.length || plan.out.length
          ? `${plan.in.length ? `<span class="in">${esc(S.sideLine(plan.in, 1))}</span>` : ''}${plan.out.length ? `<span class="out">${esc(S.sideLine(plan.out, -1))}</span>` : ''}`
          : `<span>${esc(t('side_no_change'))}</span>`}<span class="muted">${esc(I.tn('side_over', plan.matches))}</span></p></div>` : '';
        const confirm = phase === 'after' && !a && g && !edit
          ? `<button class="btn primary" tabindex="-1" data-confirm="${esc(g.name)}">${esc(t('confirm_guess', { name: g.name }))}</button>` : '';
        body = `<div class="body">${head}${player}<div class="deck">${arch}${record}${side}</div><div class="row">${confirm}<button class="btn" tabindex="-1" data-dashboard>${esc(t('open_dashboard'))}</button></div></div>`;
      }
    }
    box.classList.toggle('open', open || libOpen);
    box.classList.toggle('both', open && libOpen); // the matchup unfolded above the library: a shorter list keeps it all in the window
    const was = root.querySelector('[data-lib-list]'); // a redraw at each card drawn keeps the list where it was
    const scrolled = was && [was.dataset.libList, was.scrollTop];
    box.innerHTML = `<div class="bar" title="${esc(t('ov_move'))}">${GRIP}${summary}${libBtn}${toggle}</div>${body}${libOpen ? cardsBody(m, C, l, guess, recs) : ''}`;
    const ul = root.querySelector('[data-lib-list]');
    if (ul && scrolled && ul.dataset.libList === scrolled[0]) ul.scrollTop = scrolled[1];
    host.hidden = false;
    shown = { id: m.id, phaseKey, open, current };
    place();
  }

  // My library in the game being played (S.library), from what this tab sees of it: null when it shows another match.
  // The main deck is the one I submitted when sideboarding for this game, else the deck registered for the match, else
  // my deck's list.
  function libraryOf(m, C) {
    const st = board.id === m.id && board.state;
    if (!st) return null;
    const n = (st.matchScore && st.matchScore.gameNumber) || 1;
    const sided = m.mains && m.mains[n];
    const main = (sided && Object.keys(sided).length ? sided : null) || S.deckCounts((board.meta[m.id] || {}).myDeck) || S.mainOf(m, n, C);
    const g = m.games.find((x) => x.n === n);
    return S.library(main, st, board.seat, g ? S.cardAliases(g) : undefined);
  }
  // Below the bar during a game, one tab each: my library (S.library) or the opponent's cards, as a deck tracker shows
  // them: the card's art, name and mana cost, by mana value with the lands last. Mine: the copies left and the chance each
  // is the next draw, the ones gone greyed in place, and the lands left. Theirs: the most copies seen in one game of the
  // match, then what their archetype often plays (endstep.cc's metagame) that they have not shown. The cards shown are
  // looked up on Scryfall.
  // The lands left in my library and the chance the next card is one ({ n, p }): null until Scryfall has typed every card.
  function landsOf(l) {
    const info = data.cardInfo;
    const names = Object.keys(l.left);
    if (!names.every((x) => Object.hasOwn(info, x))) return null;
    const size = l.size === null ? names.reduce((a, x) => a + l.left[x], 0) : l.size;
    const n = names.filter((x) => info[x] && info[x].land).reduce((a, x) => a + l.left[x], 0);
    return { n, p: S.percent(size ? n / size : 0, I.locale) };
  }
  const COLOR = { W: '#e9dfb4', U: '#4f8fd6', B: '#9b8aa6', R: '#d8583f', G: '#4e9a5d' };
  function cardsBody(m, C, l, guess, recs) {
    const info = data.cardInfo;
    const size = l.size === null ? Object.values(l.left).reduce((a, b) => a + b, 0) : l.size;
    const seen = {};
    for (const p of S.opps(m)) for (const [name, k] of Object.entries(T.seenCards(m, p.seat))) seen[name] = Math.max(seen[name] || 0, k);
    const theirs = data.settings.overlayLibraryTab === 'theirs';
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    const tab = (key, label, n) => `<button tabindex="-1" data-lib-tab="${key}" aria-pressed="${(key === 'theirs') === theirs}">${esc(label)}<b>${n}</b></button>`;
    const row = (name, n, note) => {
      const i = (Object.hasOwn(info, name) && info[name]) || null;
      const c = !i || i.land ? '' : i.colors.length > 1 ? 'var(--gold)' : COLOR[i.colors] || '#a9a29a';
      const cost = i && i.cost ? `<span class="cost">${S.manaSymbols(i.cost).map((u) => `<img alt="" src="${esc(u)}">`).join('')}</span>` : '';
      return `<li data-card="${esc(name)}"${n === 0 ? ' class="gone"' : ''}${c ? ` style="--c:${c}"` : ''}><span class="art">${i && i.art ? `<img alt="" src="${esc(i.art)}" loading="lazy">` : ''}</span>`
        + `<span class="nm"><span>${esc(name)}</span>${cost}</span><span class="n">${n === null ? '' : `<b>${n}</b>`}${note ? `<small>${esc(note)}</small>` : ''}</span></li>`;
    };
    let names;
    let content;
    if (!theirs) {
      names = Object.keys(l.left);
      const land = landsOf(l);
      const landLine = land ? `<p class="muted">${esc(t('ov_library_lands', land))}</p>` : '';
      const title = S.myDeck(m, C) || m.limitedDeck ? `<h3>${esc(S.deckName(m, C))}</h3>` : '';
      content = `<div>${title}<p class="muted">${esc(I.tn('ov_library_left', size))}</p>${landLine}</div><ul data-lib-list="mine">`
        + S.costOrder(names, info).map((x) => row(x, l.left[x], size ? S.percent(l.left[x] / size, I.locale) : '')).join('')
        + `</ul>${l.off ? `<p class="muted">${esc(I.tn('ov_library_off', Math.abs(l.off)))}</p>` : ''}`;
    } else {
      const shown = Object.keys(seen);
      const arch = S.archetype(m, C) || (guess(m) || {}).name;
      const f = arch && data.meta && S.metaFormat(m, C, data.meta.formats);
      const likely = S.likelyCards(f ? ((data.meta.byFormat[f] || {}).decks || []).find((d) => d.name === arch) : null, seen, Meta.norm);
      names = [...shown, ...likely.map(([x]) => x)];
      content = `<div>${arch ? `<h3>${esc(arch)}</h3>` : ''}<p class="muted">${esc(shown.length ? I.tn('ov_theirs_seen', sum(seen)) : t('ov_theirs_none'))}</p></div>`
        + (shown.length ? `<ul data-lib-list="theirs">${S.costOrder(shown, info).map((x) => row(x, seen[x], '')).join('')}</ul>` : '')
        + (likely.length ? `<div><h3>${esc(t('ov_theirs_likely'))}</h3><ul>${likely.map(([x, rate]) => row(x, null, S.percent(rate, I.locale))).join('')}</ul></div>` : '');
    }
    lookUp(names);
    return `<div class="body lib">${recs ? `<div class="recs">${recs}</div>` : ''}<div class="tabs">${tab('mine', t('ov_library'), size)}${tab('theirs', t('ov_theirs'), sum(seen))}</div>${content}</div>`;
  }
  // The cards shown, as Scryfall knows them (S.cardInfo), kept in chrome.storage for every page: one name a request, as
  // the dashboard asks; a name Scryfall does not know is kept as such. After a failure (offline, the rate limit), none
  // for 5 minutes.
  let looking = false;
  let lookAfter = 0;
  async function lookUp(names) {
    const todo = [...new Set(names)].filter((x) => !Object.hasOwn(data.cardInfo, x));
    if (!todo.length || looking || Date.now() < lookAfter) return;
    looking = true;
    const found = {};
    const keep = async () => {
      if (!Object.keys(found).length || orphaned()) return;
      Object.assign(data.cardInfo, found);
      const { cardInfo: saved } = await chrome.storage.local.get('cardInfo');
      await chrome.storage.local.set({ cardInfo: { ...S.obj(saved), ...found } });
    };
    try {
      for (const [i, name] of todo.entries()) {
        if (orphaned()) break;
        const r = await fetch(`https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}`, { headers: { Accept: 'application/json' } });
        if (r.status === 404) found[name] = false;
        else if (!r.ok) throw new Error(String(r.status)); // 429: Scryfall asks to wait
        else found[name] = S.cardInfo(await r.json());
        if (i % 5 === 4) await keep(); // a long list fills in as it comes
        await new Promise((res) => setTimeout(res, 120)); // Scryfall asks for 10 requests a second at most
      }
    } catch {
      lookAfter = Date.now() + 5 * 60e3;
    }
    try { await keep(); } catch { /* extension reloaded */ }
    looking = false;
  }

  // A card's image beside the panel while the pointer is on its line (outside the box: a redraw leaves it in place).
  const preview = document.createElement('img');
  preview.className = 'preview';
  preview.alt = '';
  preview.hidden = true;
  root.appendChild(preview);
  root.addEventListener('pointerover', (e) => {
    const line = e.target.closest('[data-card]');
    if (!line) { preview.hidden = true; return; }
    const i = Object.hasOwn(data.cardInfo, line.dataset.card) && data.cardInfo[line.dataset.card];
    preview.src = (i && i.img) || `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(line.dataset.card)}&format=image&version=normal`;
    const r = box.getBoundingClientRect();
    const left = r.left > 240; // beside the panel, on the side with room
    Object.assign(preview.style, { bottom: `${Math.max(8, innerHeight - r.bottom)}px`, right: left ? `${innerWidth - r.left + 8}px` : 'auto', left: left ? 'auto' : `${r.right + 8}px` });
    preview.hidden = false;
  });
  host.addEventListener('pointerleave', () => { preview.hidden = true; });
  // Each game frame (content.js): drawn again only when the library shown changed, a burst of frames once.
  let soon = null;
  board.changed = () => {
    if (!lib || soon) return;
    soon = setTimeout(() => {
      soon = null;
      if (lib && !busy() && !orphaned() && JSON.stringify(libraryOf(lib.m, lib.C)) !== lib.key) render();
    }, 100);
  };

  // An empty field gives the match back to the automatic recognition, as in the dashboard.
  function save() {
    if (!edit || orphaned()) return;
    const value = edit.value.trim();
    const note = Object.assign({}, data.notes[edit.id], { archetype: value });
    if (!value) delete note.archetype;
    chrome.storage.local.set({ ['note:' + edit.id]: note });
    stopEdit();
  }
  function stopEdit() {
    edit = null;
    if (root.activeElement) root.activeElement.blur(); // the keys go back to the game
    render();
  }

  // While I type in the field, the game must not get the keys: its shortcuts (Space passes priority, digits and
  // letters pick options) listen on window, several in the capture phase, and their "typing in a field?" check sees
  // this host, not my input. hook.js stops them first (it listens before the page, even when this copy was re-injected
  // after an extension update) and hands Enter and Escape on; these listeners do it where hook.js is an older copy.
  // Stopping the event leaves its default, the letter typed in the field.
  const onKey = (key) => {
    if (key === 'Enter') setTimeout(save); // after a suggestion picked with Enter has filled the field
    else if (key === 'Escape') stopEdit();
  };
  host.addEventListener('endstep-tracker-key', (e) => { if (typing()) onKey(e.detail); });
  for (const type of ['keydown', 'keypress', 'keyup']) {
    addEventListener(type, (e) => {
      if (!typing()) return;
      e.stopImmediatePropagation();
      if (type === 'keydown' && !e.isComposing) onKey(e.key);
    }, true);
  }
  // The site's dialogs keep the focus inside them (Radix FocusScope: a focusin outside the dialog, or a focusout
  // towards outside, and they take it back). Seen from the page, my field is this host: these moves stay hidden.
  for (const type of ['focusin', 'focusout']) {
    addEventListener(type, (e) => {
      if (e.target !== host && !(type === 'focusout' && e.relatedTarget === host)) return;
      e.stopImmediatePropagation();
      if (type === 'focusout' && e.target === host) setTimeout(() => { if (!typing()) render(); }); // the updates that waited
    }, true);
  }
  root.addEventListener('input', (e) => { if (edit) edit.value = e.target.value; });

  // Never take the focus: a click must leave the keyboard to the game.
  root.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  root.addEventListener('click', (e) => {
    if (!shown || orphaned()) return;
    if (e.target.closest('[data-import-done]')) { chrome.storage.local.remove('historyImport'); return; }
    if (e.target.closest('[data-toggle]')) { choice = { key: shown.phaseKey, open: !shown.open }; render(); return; }
    const libTab = e.target.closest('[data-lib-tab]');
    if (e.target.closest('[data-library]') || libTab) {
      data.settings = libTab ? { ...data.settings, overlayLibraryTab: libTab.dataset.libTab } : { ...data.settings, overlayLibrary: data.settings.overlayLibrary !== true };
      chrome.storage.local.set({ settings: data.settings });
      render();
      return;
    }
    if (e.target.closest('[data-close]')) { dismissed = shown.id; render(); return; }
    if (e.target.closest('[data-dashboard]')) { chrome.runtime.sendMessage({ openDashboard: true }).catch(() => {}); return; }
    if (e.target.closest('[data-save]')) { save(); return; }
    if (e.target.closest('[data-cancel]')) { stopEdit(); return; }
    if (e.target.closest('[data-edit]')) {
      edit = { id: shown.id, value: shown.current };
      render();
      const input = root.querySelector('input');
      if (input) { input.focus(); input.select(); }
      return;
    }
    const c = e.target.closest('[data-confirm]');
    if (c) {
      const note = Object.assign({}, data.notes[shown.id], { archetype: c.dataset.confirm });
      chrome.storage.local.set({ ['note:' + shown.id]: note });
    }
  });

  // Drag by the bar; the place is kept for the next pages.
  root.addEventListener('pointerdown', (e) => {
    const bar = e.target.closest('.bar');
    if (!bar || e.target.closest('button') || e.button !== 0) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, right: at.right, bottom: at.bottom };
    bar.setPointerCapture(e.pointerId);
    dragging = true;
    let moved = false;
    const move = (ev) => { moved = true; pos.right = start.right - (ev.clientX - start.x); pos.bottom = start.bottom - (ev.clientY - start.y); place(); };
    const up = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
      dragging = false;
      Object.assign(pos, at); // where it was dropped, as shown
      if (moved && !orphaned()) chrome.storage.local.set({ settings: { ...data.settings, overlayPos: { right: pos.right, bottom: pos.bottom } } });
      if (!typing()) render(); // the updates that waited
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  });

  function apply(k, v) {
    if (/^note:|^(decks|deckMerges|formatMoves|meta)$/.test(k)) guesses = new WeakMap();
    if (k === 'historyImport') data.historyImport = v || null;
    else if (S.applyStored(data, k, v) && k === 'settings') {
      const p = data.settings.overlayPos;
      if (p && Number.isFinite(p.right) && Number.isFinite(p.bottom)) Object.assign(pos, { right: p.right, bottom: p.bottom });
    }
  }
  S.loadStore().then((all) => {
    for (const [k, v] of Object.entries(all)) apply(k, v);
    render();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || orphaned()) return;
    let touched = false;
    for (const [k, c] of Object.entries(changes)) if (/^(match|note):|^(decks|deckMerges|formatMoves|meta|settings|historyImport|cardInfo)$/.test(k)) { apply(k, c.newValue); touched = true; }
    if (touched && !busy()) render();
  });
  const tick = setInterval(() => { if (orphaned()) { clearInterval(tick); host.remove(); } else if (shown && !busy()) render(); }, 30e3); // the end card expires
})();
