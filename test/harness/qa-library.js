// QA of my library and the opponent's cards in the in-page panel, inside the real extension. Every request to
// endstep.cc is answered locally with a blank page, every one to Scryfall with a made-up card or image (none reaches
// either site); the game is played by posting the frames hook.js would post. The panel's closed shadow root is read
// through DevTools. Run: node qa-library.js
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { puppeteer, CHROME } = require('./browser.js');
const EXT = process.env.EXT || path.resolve(__dirname, '../..'); // EXT=<folder>: an unzipped store package
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MID = 'qa-library-match';
const DECK = [...Array(4).fill('Lightning Bolt'), ...Array(4).fill('Goblin Guide'), ...Array(4).fill('Lava Spike'), ...Array(8).fill('Mountain')];
const card = (id, name, owner = '0') => ({ id, name, ownerId: owner, controllerId: owner, faceDown: false, isToken: false, types: [] });
// Scryfall as the panel asks it: a card's data by its name (Mystery Card is unknown), its art, its image, mana symbols.
const CARDS = {
  'Lightning Bolt': ['{R}', 1, 'Instant', ['R']], 'Goblin Guide': ['{R}', 1, 'Creature', ['R']], 'Lava Spike': ['{R}', 1, 'Sorcery', ['R']],
  Mountain: ['', 0, 'Basic Land', []], Island: ['', 0, 'Basic Land', []], Counterspell: ['{U}{U}', 2, 'Instant', ['U']],
  'Spell Pierce': ['{U}', 1, 'Instant', ['U']], 'Delver of Secrets': ['{U}', 1, 'Creature', ['U']],
};
const HUE = { R: 10, U: 215, '': 40 };
const picture = (text, hue, w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="hsl(${hue} 45% 38%)"/>`
  + `<text x="50%" y="55%" font-family="sans-serif" font-size="${Math.round(h / 4)}" fill="white" text-anchor="middle">${text}</text></svg>`;
function scryfall(url) {
  const u = new URL(url);
  if (u.hostname === 'api.scryfall.com') {
    const name = u.searchParams.get('exact');
    const c = CARDS[name];
    if (!c) return { status: 404, body: '{"object":"error"}' };
    const slug = encodeURIComponent(name);
    return { status: 200, contentType: 'application/json', body: JSON.stringify({ name, mana_cost: c[0], cmc: c[1], type_line: c[2], colors: c[3],
      image_uris: { art_crop: `https://cards.scryfall.io/art_crop/${slug}.svg`, normal: `https://cards.scryfall.io/normal/${slug}.svg` } }) };
  }
  const [, kind, file] = u.pathname.split('/');
  const name = decodeURIComponent(file.replace(/\.svg$/, ''));
  const hue = HUE[(CARDS[name] || [, , , ['']])[3][0] || ''];
  if (u.hostname === 'svgs.scryfall.io') return { status: 200, contentType: 'image/svg+xml', body: picture(name, name === 'U' ? 215 : name === 'R' ? 10 : 40, 24, 24) };
  return { status: 200, contentType: 'image/svg+xml', body: kind === 'normal' ? picture(name, hue, 488, 680) : picture('', hue, 146, 107) };
}
const state = (seq, me, opp = {}) => ({
  type: 'GAME_STATE', matchId: MID, viewerSeat: 0, seq, timestamp: Date.now(), protocolVersion: 1,
  payload: {
    gameId: 'g1', phase: 'MAIN1', turnNumber: '1', status: 'ACTIVE',
    matchScore: { winsBySeat: [0, 0], gameNumber: 1, gamesPlayed: 0, gamesPerMatch: 3, isMatchOver: false },
    players: [
      { id: '0', name: 'Me', life: 20, hand: [], battlefield: [], graveyard: [], exile: [], ...me },
      { id: '1', name: 'Brisbane', life: 20, hand: [], battlefield: [], graveyard: [], exile: [], librarySize: 33, ...opp },
    ],
  },
});

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'endstep-qa-'));
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, enableExtensions: [EXT], userDataDir: profile, args: ['--no-first-run', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  try {
    const sw = await b.waitForTarget((x) => x.type() === 'service_worker' && x.url().startsWith('chrome-extension://'), { timeout: 10000 });
    const ext = await b.newPage();
    await ext.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`);
    const get = (k) => ext.evaluate(async (key) => (await chrome.storage.local.get(key))[key], k);
    // The metagame the dashboard keeps: what recognizes their deck and says what it often plays.
    await ext.evaluate((meta) => chrome.storage.local.set({ meta }), { formats: ['modern'], byFormat: { modern: { decks: [
      { name: 'Mono-Blue Tempo', registrations: 100, cards: { Counterspell: 1, 'Mystery Card': 0.4, 'Spell Pierce': 0.9, 'Delver of Secrets': 0.8, Island: 1 } },
      { name: 'Burn', registrations: 100, cards: { 'Lightning Bolt': 1, 'Goblin Guide': 1, Mountain: 1 } },
    ] } } });
    // A match won against the same player two days ago, with the same deck, their deck tagged Mono-Blue Tempo.
    const ago = Date.now() - 2 * 864e5;
    await ext.evaluate((d) => chrome.storage.local.set(d), {
      'match:qa-past': { v: 1, id: 'qa-past', status: 'complete', result: 'W', startedAt: ago, updatedAt: ago + 30 * 60e3, endedAt: ago + 30 * 60e3, formatId: 'modern', format: 'Modern',
        mySeat: 0, players: [{ seat: 0, name: 'Me' }, { seat: 1, name: 'Brisbane' }], score: [1, 0], colors: {},
        games: [{ n: 1, startedAt: ago, winnerSeat: 0, outcome: true, mulligans: {}, life: {}, log: [], seen: { 1: { Counterspell: [9] } }, drawn: { 'Lightning Bolt': [1], 'Goblin Guide': [2] } }] },
      'note:qa-past': { archetype: 'Mono-Blue Tempo' },
    });

    const p = await b.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location().url || ''}`); });
    await p.setRequestInterception(true);
    const looked = []; // Scryfall's card data asked, by name
    p.on('request', (r) => {
      const host = new URL(r.url()).hostname;
      if (host === 'endstep.cc') r.respond({ status: 200, contentType: 'text/html', body: '<!doctype html><title>endstep (stub)</title><body style="background:#111"></body>' });
      else if (/(^|\.)scryfall\.(com|io)$/.test(host)) {
        if (host === 'api.scryfall.com' && !new URL(r.url()).searchParams.has('format')) looked.push(new URL(r.url()).searchParams.get('exact'));
        r.respond({ headers: { 'Access-Control-Allow-Origin': '*' }, ...scryfall(r.url()) });
      } else r.respond({ status: 404, body: '' }); // nothing else leaves
    });
    await p.setViewport({ width: 1280, height: 900 });
    await p.goto(`https://endstep.cc/game/${MID}`);
    await sleep(600);
    const post = (kind, data) => p.evaluate((k, d) => window.postMessage({ 'endstep-tracker': k, data: d, at: Date.now() }, location.origin), kind, data);

    const cdp = await p.createCDPSession();
    const shadow = async () => {
      const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
      const find = (n) => (n.attributes && n.attributes.includes('endstep-tracker-panel') ? n : (n.children || []).map(find).find(Boolean) || null);
      const host = find(root);
      return host && host.shadowRoots && host.shadowRoots[0];
    };
    const panelText = async () => {
      const { outerHTML } = await cdp.send('DOM.getOuterHTML', { nodeId: (await shadow()).nodeId });
      return outerHTML.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    };
    const has = async (selector) => !!(await cdp.send('DOM.querySelector', { nodeId: (await shadow()).nodeId, selector })).nodeId;
    const clickIn = async (selector) => {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: (await shadow()).nodeId, selector });
      const { model } = await cdp.send('DOM.getBoxModel', { nodeId });
      const [x1, y1, , , x3, y3] = model.content;
      await p.mouse.click((x1 + x3) / 2, (y1 + y3) / 2);
      await sleep(200);
    };
    const panelShot = async (name) => {
      const r = await p.evaluate(() => { const x = document.getElementById('endstep-tracker-panel').getBoundingClientRect(); return { x: x.x, y: x.y, width: x.width, height: x.height }; });
      await p.screenshot({ path: path.join(__dirname, name), clip: { x: r.x - 12, y: r.y - 12, width: r.width + 24, height: r.height + 24 } });
    };

    // The match starts: the site gives my registered deck with the match details, then the game; I keep my seven.
    await post('match', { id: MID, formatId: 'modern', format: 'Modern', gamesPerMatch: 3, myDeck: DECK });
    const hand = [card(1, 'Lightning Bolt'), card(2, 'Lightning Bolt'), card(3, 'Goblin Guide'), card(4, 'Mountain'), card(5, 'Mountain'), card(6, 'Mountain'), card(7, 'Mountain')];
    await post('ws', JSON.stringify(state(1, { hand, librarySize: 13 })));
    await post('acted', MID);
    await sleep(800);
    assert.ok(await has('[data-library]'), 'a game in play: the library button');
    assert.ok(!(await has('[data-lib-list]')), 'closed until asked');
    assert.equal(await panelText(), 'REC 13', 'the library size on the bar');
    assert.deepEqual(looked, [], 'never opened: nothing asked of Scryfall (the privacy policy), so no chance of a land yet');

    // Opened: what is left with the chance of each being the next card, looked up on Scryfall once: by mana value, the
    // lands last, with their art and mana cost, and the lands left.
    await clickIn('[data-library]');
    await sleep(1200);
    let text = await panelText();
    assert.match(text, /(My library|Ma bibliothèque) 13 (Their cards|Ses cartes) 0 13 (cards left|cartes restantes) (Lands|Terrains) ?: 4, 31 ?% /, text);
    assert.match(text, /Goblin Guide 3 23 ?% Lava Spike 4 31 ?% Lightning Bolt 2 15 ?% Mountain 4 31 ?%/, text);
    assert.equal((await get('settings')).overlayLibrary, true, 'kept open for the next games');
    assert.match(text, /^REC 13 31 ?% (Your record vs|Ton bilan contre) Brisbane ?: ?1–0 (My library|Ma bibliothèque)/, 'the chance of a land on the button, my record against the player atop the library');
    assert.ok(await has('li[data-card="Goblin Guide"] .art img[src^="https://cards.scryfall.io/art_crop/"]') && await has('li[data-card="Goblin Guide"] .cost img[src$="/R.svg"]'), 'art and mana cost');
    assert.equal((await get('cardInfo'))['Lava Spike'].mv, 1, 'kept for the next pages');
    await panelShot('qa-library.png');

    // The game goes on: a Mountain played, a Bolt cast, a Lava Spike drawn. The list follows the game, before any
    // write of the match.
    const next = [card(1, 'Lightning Bolt'), card(3, 'Goblin Guide'), card(4, 'Mountain'), card(5, 'Mountain'), card(6, 'Mountain'), card(8, 'Lava Spike')];
    // Meanwhile the opponent played an Island, a Counterspell and a card Scryfall does not know.
    const theirs = { battlefield: [card(50, 'Island', '1')], graveyard: [card(51, 'Counterspell', '1'), card(52, 'Mystery Card', '1')] };
    await post('ws', JSON.stringify(state(2, { hand: next, battlefield: [card(7, 'Mountain')], graveyard: [card(2, 'Lightning Bolt')], librarySize: 12 }, theirs)));
    await sleep(400);
    text = await panelText();
    assert.match(text, /12 (cards left|cartes restantes)/, text);
    assert.match(text, /Goblin Guide 3 25 ?% Lava Spike 3 25 ?% Lightning Bolt 2 17 ?% Mountain 4 33 ?%/, text);
    assert.doesNotMatch(text, /(Approximate|approximative)/, 'the list matches the library the game counts');

    // A card's image beside the panel while the pointer is on its line.
    const { nodeId: line } = await cdp.send('DOM.querySelector', { nodeId: (await shadow()).nodeId, selector: 'li[data-card="Lava Spike"]' });
    const box = (await cdp.send('DOM.getBoxModel', { nodeId: line })).model.content;
    await p.mouse.move((box[0] + box[4]) / 2, (box[1] + box[5]) / 2);
    await sleep(300);
    assert.ok(await has('img.preview:not([hidden])[src="https://cards.scryfall.io/normal/Lava%20Spike.svg"]'), 'the card\'s image');
    await p.screenshot({ path: path.join(__dirname, 'qa-library-preview.png'), clip: { x: 560, y: 400, width: 720, height: 340 }, captureBeyondViewport: false });
    await p.mouse.move(20, 20);
    await sleep(200);
    assert.ok(await has('img.preview[hidden]'), 'gone when the pointer leaves');

    // Their cards: the ones seen, by mana value, then what their deck often plays and has not shown.
    await sleep(1200); // the match written, with what was seen
    await clickIn('[data-lib-tab="theirs"]');
    await sleep(1500);
    text = await panelText();
    assert.match(text, /(Their cards|Ses cartes) 3 Mono-Blue Tempo 3 (cards seen this match|cartes vues dans ce match) Counterspell 1 Mystery Card 1 Island 1 /, text);
    assert.match(text, /(Often played, not seen yet|Souvent jouées, pas encore vues) Spell Pierce 90 ?% Delver of Secrets 80 ?%/, text);
    assert.equal((await get('settings')).overlayLibraryTab, 'theirs');
    assert.match(text, /^REC 12 33 ?% (Your record vs|Ton bilan contre) Brisbane ?: ?1–0 (Your record vs|Ton bilan contre) Mono-Blue Tempo ?: ?1–0 /, 'and against their deck, once recognized');
    assert.equal((await get('cardInfo'))['Mystery Card'], false, 'unknown to Scryfall: not asked again');
    await panelShot('qa-library-theirs.png');
    assert.deepEqual([...looked].sort(), [...new Set(looked)].sort(), 'each card asked once');

    // The matchup unfolded above the library: the records once, in the matchup, and the whole panel in the window.
    await clickIn('[data-toggle]');
    text = await panelText();
    assert.equal(text.match(/(Your record vs|Ton bilan contre) Brisbane/g).length, 1, text);
    assert.match(text, /(Against|Contre) Brisbane .*(My library|Ma bibliothèque)/, text);
    assert.ok(await has('.box.both'));
    assert.ok(await p.evaluate(() => document.getElementById('endstep-tracker-panel').getBoundingClientRect().top >= 0), 'its bar stays in the window');
    await clickIn('[data-toggle]');

    // Folded again: the bar alone, still with the chance of a land, which follows the game (a Mountain drawn).
    await clickIn('[data-library]');
    assert.ok(!(await has('[data-lib-list]')));
    assert.match(await panelText(), /^REC 12 33 ?%$/);
    const drawn = [...next, card(9, 'Mountain')];
    await post('ws', JSON.stringify(state(3, { hand: drawn, battlefield: [card(7, 'Mountain')], graveyard: [card(2, 'Lightning Bolt')], librarySize: 11 }, theirs)));
    await sleep(400);
    assert.match(await panelText(), /^REC 11 27 ?%$/);
    assert.ok(await has('[data-library][title*="27"]'), 'and in words on hover');
    await panelShot('qa-library-folded.png');

    // The game is over: no library between two games.
    await post('ws', JSON.stringify({ type: 'GAME_EVENT', matchId: MID, timestamp: Date.now(), payload: { type: 'GAME_OUTCOME', gameId: 'g1', sequenceNumber: 9, playerIndex: 0 } }));
    await sleep(1500);
    assert.ok(!(await has('[data-library]')), 'between games: no library');

    // The browser itself reports Scryfall's 404 for the card it does not know: the one error expected.
    assert.deepEqual(errors.filter((e) => !/status of 404 .* https:\/\/api\.scryfall\.com\/cards\/named\?exact=Mystery%20Card$/.test(e)), []);
    console.log('qa-library: ok');
  } finally {
    await b.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
