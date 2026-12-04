// My rating over my ranked matches, for the dashboard's chart. Run: node test/ladder.test.js
const assert = require('node:assert/strict');
const S = require('../shared.js');

const match = (id, startedAt, ratings, ranked = true) => ({
  id, startedAt, ranked, mySeat: 0, ratings,
  players: [{ seat: 0, name: 'Me' }, { seat: 1, name: 'Them' }],
});
const list = [
  match('c', 3, { Me: { score: 1330 }, Them: { score: 1400 } }),
  match('a', 1, { Me: { score: 1300, provisional: true }, Them: { score: 1200 } }),
  match('u', 2, {}, false), // unranked
  match('n', 4, { Them: { score: 1500 } }), // my score not read
  match('b', 2, { Me: { rating: 1310 } }), // an older record keeps the rating only
];

// Oldest first, my score only, the matches without one left out.
assert.deepEqual(S.ladderSeries(list, 'Me').map((p) => [p.m.id, p.score, p.provisional]), [['a', 1300, true], ['b', 1310, false], ['c', 1330, false]]);
assert.deepEqual(S.ladderSeries(list, null).map((p) => p.score), [1300, 1310, 1330], 'my seat tells my name');

// What each match did to my score: up to the next ranked match of its format, both scores read.
const fmt = (m) => m.format || 'Modern';
const steps = S.ladderSteps([...list, match('x', 3.5, {}), { ...match('p', 2.5, { Me: { score: 900 } }), format: 'Pauper' }, { ...match('q', 5, { Me: { score: 950 } }), format: 'Pauper' }], 'Me', fmt);
assert.deepEqual(Object.fromEntries(steps), {
  a: { from: 1300, to: 1310 }, b: { from: 1310, to: 1330 }, // the unranked match between them counts for nothing
  p: { from: 900, to: 950 }, // a ladder per format
}, 'c: the next ranked match (x) has no score read, so nothing for c');

// Round values around the scores, two to five of them; one flat score still gets a range.
assert.deepEqual(S.niceTicks(1300, 1330), [1300, 1320, 1340]);
assert.deepEqual(S.niceTicks(1287, 1512), [1200, 1400, 1600]);
assert.deepEqual(S.niceTicks(1500, 1500), [1500, 1505]);
for (const [lo, hi] of [[0, 3], [990, 1010], [1000, 1900], [1234, 5678]]) {
  const t = S.niceTicks(lo, hi);
  assert.ok(t[0] <= lo && t[t.length - 1] >= hi && t.length >= 2 && t.length <= 5, `${lo}..${hi}: ${t}`);
}

console.log('ladder: ok');
