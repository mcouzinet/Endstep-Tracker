// My library in the in-page panel: the main deck less my cards the game shows elsewhere. Run: node test/library.test.js
const assert = require('node:assert/strict');
const S = require('../shared.js');

const card = (id, name, owner, extra = {}) => ({ id, name, ownerId: String(owner), ...extra });
const main = { 'Lightning Bolt': 4, 'Goblin Guide': 4, 'Fire // Ice': 2, 'Delver of Secrets': 1, Mountain: 9 };
const state = (me, opp = {}, stack = []) => ({
  players: [
    { hand: [], battlefield: [], graveyard: [], exile: [], commandZone: [], librarySize: 20, ...me },
    { hand: [card(900, 'Hidden card', 1, { faceDown: true })], battlefield: [], graveyard: [], exile: [], ...opp },
  ],
  stack,
});

// The opening hand: the rest is in the library.
let lib = S.library(main, state({ hand: [card(1, 'Lightning Bolt', 0), card(2, 'Mountain', 0), card(3, 'Mountain', 0)], librarySize: 17 }), 0);
assert.deepEqual(lib.left, { 'Lightning Bolt': 3, 'Goblin Guide': 4, 'Fire // Ice': 2, 'Delver of Secrets': 1, Mountain: 7 });
assert.equal(lib.size, 17);
assert.equal(lib.off, 0, 'the list matches the library the game counts');

// Every zone, once per card: a spell on the stack, but not the ability of a card on the battlefield; a card of mine the
// opponent took; one face of a split card; tokens, copies and the opponent's cards are not mine.
lib = S.library(main, state(
  { battlefield: [card(10, 'Goblin Guide', 0), card(11, 'Goblin Guide', 0, { isToken: true }), card(12, 'Mountain', 0), card(13, 'Goblin Guide', 1)],
    graveyard: [card(14, 'Lightning Bolt', 0), card(15, 'Fire', 0)], exile: [card(16, 'Lightning Bolt', 0, { isCopyOfRealCard: true })], librarySize: 12 },
  { battlefield: [card(17, 'Goblin Guide', 0)] },
  [{ sourceCard: card(18, 'Lightning Bolt', 0) }, { isAbility: true, sourceCard: card(10, 'Goblin Guide', 0) }],
), 0);
assert.deepEqual(lib.left, { 'Lightning Bolt': 2, 'Goblin Guide': 2, 'Fire // Ice': 1, 'Delver of Secrets': 1, Mountain: 8 });
assert.equal(lib.off, 2, 'two cards the list cannot place');

// A transformed card shows its other face under the same id: it goes by the name it was first recorded under.
const flipped = state({ battlefield: [card(20, 'Insectile Aberration', 0)], librarySize: 19 });
assert.equal(S.library(main, flipped, 0).left['Delver of Secrets'], 1, 'unknown under its other face');
assert.equal(S.library(main, flipped, 0, new Map([[20, 'Delver of Secrets']])).left['Delver of Secrets'], 0);

// A card brought in from outside the main deck (a wish, my commander) takes nothing from it, and nothing goes below 0.
lib = S.library({ Mountain: 1 }, state({ hand: [card(30, 'Mountain', 0), card(31, 'Mountain', 0), card(32, 'Burning Wish', 0)], librarySize: 0 }), 0);
assert.deepEqual(lib.left, { Mountain: 0 });

// Another seat's point of view, and a card without an owner goes by the zone it is in.
lib = S.library(main, state({}, { hand: [{ id: 40, name: 'Mountain' }] }), 1);
assert.equal(lib.left.Mountain, 8);
assert.equal(lib.size, null, 'no size given for that seat');
assert.equal(lib.off, 0);

// Nothing to show without a main deck or my seat.
assert.equal(S.library(null, state({}), 0), null);
assert.equal(S.library(main, state({}), null), null);
assert.equal(S.library(main, {}, 0), null);

// A card from Scryfall's answer: front face first, only Scryfall's own image hosts.
const art = (k) => `https://cards.scryfall.io/${k}/front/a.jpg`;
assert.deepEqual(S.cardInfo({ name: 'Lightning Bolt', mana_cost: '{R}', cmc: 1, type_line: 'Instant', colors: ['R'], image_uris: { art_crop: art('art_crop'), normal: art('normal') } }),
  { cost: '{R}', mv: 1, colors: 'R', land: false, art: art('art_crop'), img: art('normal') });
const mdfc = S.cardInfo({ name: 'Bridgeborn // Rift', cmc: 2, type_line: 'Sorcery // Land', card_faces: [{ mana_cost: '{1}{G}', colors: ['G'], image_uris: { art_crop: art('x'), normal: 'https://evil.example/x.jpg' } }, { mana_cost: '' }] });
assert.deepEqual(mdfc, { cost: '{1}{G}', mv: 2, colors: 'G', land: false, art: art('x'), img: null }, 'a modal double-faced card is its front face');
assert.equal(S.cardInfo({ name: 'Fire // Ice', mana_cost: '{1}{R} // {1}{U}', cmc: 4, type_line: 'Instant // Instant', colors: ['U', 'R'] }).cost, '{1}{R}');
assert.equal(S.cardInfo({ name: 'Dryad Arbor', cmc: 0, type_line: 'Land Creature', colors: ['G'] }).land, true);
assert.deepEqual(S.manaSymbols('{2}{W/U}{R}'), ['2', 'WU', 'R'].map((x) => `https://svgs.scryfall.io/card-symbols/${x}.svg`));
assert.deepEqual(S.manaSymbols('{"><script>}'), [], 'nothing but symbols');

// A deck tracker's order: by mana value, the cards not looked up yet, then the lands.
const info = { Mountain: { mv: 0, land: true }, 'Lava Spike': { mv: 1 }, 'Goblin Guide': { mv: 1 }, 'Boros Charm': { mv: 2 }, 'Inspiring Vantage': { mv: 0, land: true } };
assert.deepEqual(S.costOrder(['Mountain', 'Boros Charm', 'Rift Bolt', 'Lava Spike', 'Inspiring Vantage', 'Goblin Guide'], info),
  ['Goblin Guide', 'Lava Spike', 'Boros Charm', 'Rift Bolt', 'Inspiring Vantage', 'Mountain']);

// What their archetype often plays and they have not shown: the front face counts, basic lands do not.
const norm = (x) => String(x).split(' // ')[0].toLowerCase();
const burn = { cards: { 'Lightning Bolt': 1, 'Goblin Guide': 0.95, Mountain: 1, 'Skullcrack': 0.6, 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki': 0.7, 'Light Up the Stage': 0.3 } };
assert.deepEqual(S.likelyCards(burn, { 'Goblin Guide': 2, 'Fable of the Mirror-Breaker': 1 }, norm), [['Lightning Bolt', 1], ['Skullcrack', 0.6]]);
assert.deepEqual(S.likelyCards(null, {}, norm), []);

// Read back from storage: only what the panel draws, only Scryfall's image hosts.
assert.deepEqual(S.normalizeCardInfo({ Bolt: { cost: '{R}', mv: 1, colors: 'R<x>', land: 'yes', art: 'javascript:alert(1)', img: art('n') }, Gone: false, constructor: {} }),
  { Bolt: { cost: '{R}', mv: 1, colors: 'R', land: false, art: null, img: art('n') }, Gone: false });

console.log('library: ok');
