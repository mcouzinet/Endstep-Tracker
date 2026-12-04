// QA of the ladders of a ranked match on the demo dashboard (run `node gen-demo.js` first): the opponent's score beside
// their name in the history, with its place on hover; both scores in the match detail; nothing for an unranked match.
const assert = require('node:assert/strict');
const { puppeteer, CHROME } = require('./browser.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--allow-file-access-from-files', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  const p = await b.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.setViewport({ width: 1280, height: 900 });
  await p.goto(`file://${__dirname}/harness-demo.html`);
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('endstep-tracker.lang', 'fr'); localStorage.setItem('endstep-tracker.filters', JSON.stringify({ scope: { format: null, deck: null }, tab: 'history' })); });
  await p.reload();
  await sleep(1200);
  const opp = await p.evaluate(async () => {
    const m1 = JSON.parse(JSON.stringify(window.__DATA['match:m1']));
    const me = m1.players.find((x) => x.seat === m1.mySeat).name;
    const them = m1.players.find((x) => x.seat !== m1.mySeat).name;
    m1.ratings = { [me]: { score: 1343, rank: 431, of: 792, top: 55 }, [them]: { score: 1355, rating: 1467, rank: 427, of: 792, top: 54, provisional: false } };
    await chrome.storage.local.set({ 'match:m1': m1 });
    return them;
  });
  await sleep(300);
  const row = await p.evaluate(() => {
    const r = (id) => document.querySelector(`.match[data-id="${id}"] .rating`);
    const sp = (x) => x.replace(/\s/g, ' '); // French groups digits with a narrow no-break space
    return { m1: r('m1') && [sp(r('m1').textContent), sp(r('m1').title)], m6: !!r('m6') };
  });
  assert.deepEqual(row.m1, ['Cote 1 355', `Cote de ${opp} au début du match : 1 355 · 427e sur 792, top 54 %`]);
  assert.equal(row.m6, false, 'no ladder recorded: nothing');
  await p.evaluate(() => document.querySelector('.match[data-id="m1"] .match-row').click());
  await sleep(300);
  const meta = await p.evaluate(() => document.querySelector('.match[data-id="m1"] .detail-meta').textContent.replace(/\s+/g, ' '));
  assert.match(meta.replace(/\s/g, ' '), new RegExp(`Cote au début du match : moi 1 343, ${opp} 1 355`));
  // A single ranked match with my rating: its score alone, no line yet.
  const one = await p.evaluate(() => {
    const box = document.querySelector('#glance .glance-ladder');
    return box && [box.querySelector('.ladder-head').textContent, box.querySelector('.ladder-note').textContent, !!box.querySelector('svg')];
  });
  assert.deepEqual(one && one.map((x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : x)),
    ['Ta cote en Modern1 343', 'Au début de ton dernier match classé. La courbe démarre au suivant.', false]);

  // My rating over the sessions, in the glance: twelve more ranked matches over the three days before m1, one point a match.
  const day = 864e5;
  const m1At = await p.evaluate(async (day) => {
    const m1 = window.__DATA['match:m1'];
    const me = m1.players.find((x) => x.seat === m1.mySeat).name;
    const t0 = new Date(m1.startedAt - 3 * day).setHours(9, 0, 0, 0);
    const items = {};
    [1300, 1312, 1324, 1310, 1322, 1334, 1346, 1330, 1318, 1330, 1342, 1354].forEach((score, i) => {
      const startedAt = t0 + Math.floor(i / 4) * day + (i % 4) * 36e5;
      items['match:r' + i] = { ...JSON.parse(JSON.stringify(m1)), id: 'r' + i, ranked: true, startedAt, endedAt: startedAt + 12e5, ratings: { [me]: { score } } };
    });
    await chrome.storage.local.set(items);
    return m1.startedAt;
  }, day);
  await sleep(400);
  const dm = (k) => new Date(m1At - k * day).toLocaleDateString('fr', { day: 'numeric', month: 'short' });
  const sp = (x) => x.replace(/\s+/g, ' ').trim();
  const chart = await p.evaluate(() => {
    const box = document.querySelector('#glance .glance-ladder');
    return box && { head: box.querySelector('.ladder-head').textContent, pts: box.querySelectorAll('.pt:not(.on)').length,
      days: [...box.querySelectorAll('.ladder-x span')].map((x) => x.textContent), seps: box.querySelectorAll('.day').length,
      label: box.querySelector('.ladder-plot').getAttribute('aria-label') };
  });
  assert.ok(chart, 'the chart shows once ranked matches have my rating');
  assert.equal(sp(chart.head), `Ta cote en Modern1 343 +43 depuis le ${dm(3)}`, 'the last score, and the change since the first point');
  assert.equal(chart.pts, 13, 'the twelve and m1: m6, ranked without a rating, is left out');
  assert.deepEqual(chart.days.map(sp), [dm(3), dm(2), dm(1), dm(0)], 'the date of each session');
  assert.equal(chart.seps, 3, 'a hairline where each new day starts');
  assert.match(sp(chart.label), /: de 1 300 à 1 343 sur 13 matchs classés$/);
  const wide = await p.evaluate(() => [document.querySelector('#glance .glance-ladder').clientWidth, document.querySelector('#glance .ladder-main').getBoundingClientRect().width]);
  assert.ok(wide[0] > 700 && wide[1] === 12 * 56 + 6, `56px a match at most, not stretched across the panel: ${wide}`);

  // A point's match on hover: what it did to my score, read at the next match.
  const plot = await (await p.$('#glance .ladder-plot')).boundingBox();
  await p.mouse.move(plot.x + (4 / 12) * plot.width + 3, plot.y + plot.height / 2);
  await sleep(100);
  const tip = () => p.evaluate(() => { const t = document.querySelector('#glance .glance-ladder .form-tip'); return t.hidden ? null : t.textContent; });
  assert.match(sp(await tip()), /^\+12 après ce match \(1 322 → 1 334\)/);
  await p.screenshot({ path: `${__dirname}/qa-ladder-chart.png`, clip: await (await p.$('#glance')).boundingBox() });
  await p.mouse.move(5, 5);
  await sleep(100);
  assert.equal(await tip(), null, 'gone when the pointer leaves');

  // From the keyboard: the last point on focus, then the arrows.
  await p.evaluate(() => document.querySelector('#glance .ladder-plot').focus()); // an SVG element: puppeteer's focus() refuses it
  await sleep(50);
  assert.match(sp(await tip()), /^1 343 Cote au début du match/);
  await p.keyboard.press('ArrowLeft');
  assert.match(sp(await tip()), /^[-−]11 après ce match \(1 354 → 1 343\)/);
  await p.keyboard.press('Escape');
  assert.equal(await tip(), null);

  // On a phone's width, nothing spills out of the panel.
  await p.setViewport({ width: 390, height: 844 });
  await sleep(300);
  const spill = await p.evaluate(() => {
    const box = document.querySelector('#glance').getBoundingClientRect();
    return [...document.querySelectorAll('#glance .glance-ladder *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < box.left - 1 || r.right > box.right + 1); }).map((e) => e.className.baseVal ?? e.className);
  });
  assert.deepEqual(spill, []);
  await p.evaluate(() => { document.activeElement.blur(); document.querySelector('#toast').style.display = 'none'; });
  await (await p.$('#glance .glance-ladder')).screenshot({ path: `${__dirname}/qa-ladder-narrow.png` });
  await p.setViewport({ width: 1280, height: 900 });

  // In the history, under each ranked match's result: what it did to my rating, read at the next ranked match.
  const lad = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.match')].map((li) => {
    const x = li.querySelector('.res .lad');
    return [li.dataset.id, x && [x.textContent, x.title.replace(/\s/g, ' ')]];
  })));
  let rows = await lad();
  assert.deepEqual(rows.r4, ['+12', '+12 après ce match (1 322 → 1 334)']);
  assert.match(rows.r11[0], /^[-−]11$/);
  assert.equal(rows.m1, null, 'the last one: not known yet');
  assert.equal(rows.m6, null, 'ranked, no rating read');
  const shotRows = async (path) => { // r11 to r8, the most recent of the twelve
    await p.evaluate(() => document.querySelector('.match[data-id="r11"]').scrollIntoView({ block: 'start' }));
    const clip = await p.evaluate(() => { // in the page's coordinates
      const [a, b] = ['r11', 'r8'].map((id) => document.querySelector(`.match[data-id="${id}"]`).getBoundingClientRect());
      return { x: a.x, y: a.y + scrollY, width: a.width, height: b.bottom - a.y };
    });
    await p.screenshot({ path, clip });
  };
  await shotRows(`${__dirname}/qa-ladder-history.png`);
  await p.setViewport({ width: 390, height: 844 });
  await sleep(200);
  await shotRows(`${__dirname}/qa-ladder-history-narrow.png`);
  await p.setViewport({ width: 1280, height: 900 });
  await sleep(200);
  await p.evaluate(() => document.querySelector('.match[data-id="r4"] .match-row').click());
  await sleep(200);
  assert.match(await p.evaluate(() => document.querySelector('.match[data-id="r4"] .detail-meta').textContent.replace(/\s+/g, ' ')), /\+12 après ce match \(1 322 → 1 334\)/);
  // A match whose rating was not read: neither it nor the one before tell a change.
  await p.evaluate(async () => { const r6 = (await chrome.storage.local.get('match:r6'))['match:r6']; await chrome.storage.local.set({ 'match:r6': { ...r6, ratings: {} } }); });
  await sleep(300);
  rows = await lad();
  assert.deepEqual([rows.r5, rows.r6], [null, null]);
  assert.match(rows.r7[0], /^[-−]12$/, 'r7 to r8: both read');

  // Unranked matches only: no rating to show.
  await p.evaluate(() => document.querySelector('#f-ranked button[data-value="unranked"]').click());
  await sleep(200);
  assert.equal(await p.$('#glance .glance-ladder'), null);
  assert.deepEqual(errors, []);
  console.log('qa-ladder: ok');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
