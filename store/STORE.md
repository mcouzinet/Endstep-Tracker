# Store listings and submission

Everything to paste into the developer dashboards. To paste them, `node store/paste.js` opens a page with each text store by store and a Copy button, what changed since the previous release open and marked. The store builds have no Coach: it lives in the Endstep-coach repository and is only ever copied next to the extension by its install script (git ignores those files here); `release.sh` still refuses a zip that would contain one. Build with `./release.sh` (Chrome Web Store and Edge Add-ons), `./release.sh firefox` (AMO) or `./release.sh safari` (App Store, Mac and iPhone). Versions and the release steps: see "Versions" and "Submission checklist" below; the stores refuse a version they already have.

## Listing

- **Name**: Endstep Tracker
- **Summary** (≤ 132 chars, same as the manifest): Records your endstep.cc matches: opponent cards, play/draw, mulligans, results and cards played.
- **Category**: Productivity (Tools)
- **Languages**: English, French, Spanish, German, Italian, Brazilian Portuguese (the extension follows the browser's language; all are in `_locales`, Portuguese as `pt_BR`, copied as `pt_PT` for Portugal)
- **Homepage / support**: https://github.com/mcouzinet/Endstep-Tracker
- **Privacy policy URL**: https://github.com/mcouzinet/Endstep-Tracker/blob/main/PRIVACY.md

Chrome refused 1.1 on 2026-09-29 for keyword stuffing ("Yellow Argon") because of a list of formats in the descriptions below: never list formats, archetypes or card names in a description. Each description runs from its heading to the next one: copy nothing else.

### Description (EN)

Endstep Tracker automatically records the Magic: The Gathering matches you play on endstep.cc and turns them into a personal match history, all stored locally in your browser.

While you play, the extension icon shows a REC badge, and a small panel on the game page shows, between two games, the opponent's archetype, your record against the player and against their deck, and your usual sideboarding. During a game it also opens your library: the cards left and the chance of drawing each, and the cards your opponent has shown or their deck often plays. The toolbar popup shows the same during a match, and your session otherwise.

The dashboard opens on the deck of your last match:

• At a glance: your win rate, your records on the play and on the draw, your latest results, and your ranked rating match after match.

• Context: your record by the lands in your opening hand, on the play and on the draw, and after two losses in a row.

• Matchups: record in matches, on the play and on the draw, ranked or not; in a matchup, game 1 against the games after sideboarding.

• My cards: for each card of your current list (the cards you cut wait below), the win rate of the games where you drew it, next to the games where it stayed in your library, where it was in your opening hand, where you drew it later, cast it, or where it reached the battlefield (a reanimated creature counts). Every number explains itself on hover, and a sort brings up the cards you draw but rarely play.

• Their cards: the opposing cards that cost you the most games, with your record in the games where they play each one and in the others against the same decks.

• Your sideboarding: what you bring in and take out between games is recorded, shown for each matchup and recalled between two games against the same kind of deck.

• List versions: when your main deck changes, compare any two versions of your list, matchup by matchup.

• Match history, as a list or by day with each day's record: date, format, opponent and their rating in ranked matches, your deck, score, result, and what each ranked match did to your rating.

• Per game: play/draw, mulligans, your opening hand, turns, final life totals, duration, and the full game log.

• Opponent cards seen, with card preview on hover, and automatic archetype recognition from endstep.cc's public metagame.

• Honest numbers: every rate shows its sample size, and nothing reads as a percentage before 10 results.

• Search the history: opponent, archetype, card seen, note.

• Share an image of your stats, copy or export your side plan, file the matches with no deck in one go, merge two decks, change a deck's format.

• Notes per match, "My deck" picker, export to JSON or CSV, import, delete everything.

Everything stays on your computer. The extension never plays for you and has no account or ads; it only asks endstep.cc what the site's own pages ask (the players' ratings when a ranked match starts, your history when you import it). Only anonymous usage statistics are sent (install, update, one signal a day), and they can be switched off. Only public game information (what you could see on screen) is recorded, and nothing is recorded while spectating.

Not affiliated with endstep.cc or Wizards of the Coast.

### Description (FR)

Endstep Tracker enregistre automatiquement les parties de Magic: The Gathering que tu joues sur endstep.cc et en fait un historique personnel, stocké uniquement dans ton navigateur.

Pendant une partie, l'icône affiche un badge REC, et un petit panneau sur la page de jeu montre, entre deux games, l'archétype adverse, ton bilan contre le joueur et contre son deck, et ton side habituel. Pendant une partie, il ouvre aussi ta bibliothèque : les cartes qui restent et la chance de piocher chacune, et les cartes que ton adversaire a montrées ou que son deck joue souvent. La popup de l'icône montre la même chose pendant un match, et ta session sinon.

Le tableau de bord s'ouvre sur le deck de ton dernier match :

• En un coup d'œil : ton taux de victoire, tes bilans sur le play et sur la draw, tes derniers résultats, et ta cote en classé match après match.

• Selon le contexte : ton bilan selon les terrains de ta main de départ, sur le play et sur la draw, et après deux défaites d'affilée.

• Matchups : bilan en matchs, sur le play et sur la draw, classés ou non ; dans un matchup, la game 1 face aux games après side.

• Mes cartes : pour chaque carte de ta liste actuelle (les cartes retirées attendent en bas), le taux de victoire des games où tu l'as piochée, à côté des games où elle est restée dans ta bibliothèque, où elle était dans ta main de départ, où tu l'as piochée plus tard, lancée, ou où elle est arrivée en jeu (une créature réanimée compte). Chaque chiffre s'explique au survol, et un tri fait remonter les cartes que tu pioches mais joues rarement.

• Leurs cartes : les cartes adverses qui te coûtent le plus de games, avec ton bilan dans les games où l’adversaire les joue et dans les autres contre les mêmes decks.

• Ton side : ce que tu fais entrer et sortir entre les games est enregistré, montré pour chaque matchup et rappelé entre deux games contre le même type de deck.

• Versions de liste : quand ton main deck change, compare n'importe quelles versions de ta liste, matchup par matchup.

• Historique des matchs, en liste ou par journée avec le bilan de chacune : date, format, adversaire et sa cote dans les matchs classés, ton deck, score, résultat, et ce que chaque match classé a fait à ta cote.

• Par game : play/draw, mulligans, ta main de départ, tours, PV finaux, durée et journal complet.

• Cartes adverses vues, aperçu au survol, et reconnaissance automatique de l'archétype grâce au métagame public d'endstep.cc.

• Des chiffres honnêtes : chaque taux montre son échantillon, et rien ne s’affiche en pourcentage avant 10 résultats.

• Recherche dans l’historique : adversaire, archétype, carte vue, note.

• Partage une image de tes stats, copie ou exporte ton plan de side, range d'un coup les matchs sans deck, fusionne deux decks, change le format d'un deck.

• Notes par match, sélecteur « Mon deck », export JSON ou CSV, import, tout effacer.

Tout reste sur ton ordinateur. L'extension ne joue jamais à ta place et n'a ni compte ni publicité ; elle ne demande à endstep.cc que ce que les pages du site demandent elles-mêmes (la cote des joueurs au début d'un match classé, ton historique quand tu l'importes). Seules des statistiques d'usage anonymes sont envoyées (installation, mise à jour, un signal par jour), et elles se coupent. Seules les informations publiques de la partie (ce que tu vois à l'écran) sont enregistrées, et rien en mode spectateur.

Non affilié à endstep.cc ni à Wizards of the Coast.

## Privacy tab

**Single purpose**: Record the matches the user plays on endstep.cc and display them in a local dashboard.

**Permission justifications**

- `storage` / `unlimitedStorage`: the match history (including full game logs) is stored locally in `chrome.storage.local`; a heavy user exceeds the default 10 MB quota.
- `scripting`: after the extension is installed or updated, the background worker re-injects the tracker into endstep.cc tabs that are already open, so a match in progress is not lost.
- Host permission `https://endstep.cc/*`: the only site the extension works on. The content script observes the game messages the site already exchanges with the browser (WebSocket) to build the match record, and shows a small panel with the user's own records and notes (in a closed shadow root, never focused, never acting on the game). It sends nothing of its own: when a ranked match starts it asks the site for the players' ratings (the request the site's player card makes), and when the user imports their history it loads the next pages the way the site does. Once the user opens their library in the panel during a game, the cards it shows are looked up on Scryfall's public API (card names only) and their images and mana symbols loaded from Scryfall, as endstep.cc does for its own cards.
- Content script in the page world (`world: MAIN`): the game state is only available by observing the site's own WebSocket, which is not accessible from the isolated world. The script is read-only: it reads the frames the site receives, and of the frames it sends only the user's own sideboarding choice between two games (the main deck submitted for the next game). It never alters anything; the only requests it makes are the site's own (the players' ratings when a ranked match starts, the next page of the user's history during an import).

**Remote code**: No. All code is in the package.

**Data usage** (check): *Website content* (game state shown by endstep.cc, which stays on the device). Since the anonymous usage statistics (telemetry.js): nothing else needs ticking for anonymous install and daily-use counts, which hold no personal data, but say it in the justification field if asked: "Anonymous usage statistics: install, update and one daily signal with a random install id, no personal data, can be switched off; see the privacy policy."

**Certifications** (all true): not sold to third parties; not used for purposes unrelated to the single purpose; not used to determine creditworthiness or for lending.

**Privacy policy**: https://github.com/mcouzinet/Endstep-Tracker/blob/main/PRIVACY.md

## Assets

Screenshots in this folder, 1280×800 PNG without alpha, made by `store/shots.js` from the QA demo data plus 24 synthetic Modern matches (made-up opponents, no real player; each with the full Burn list, the cards drawn and played per game, the opponent's plays and a sideboarding against five archetypes; the banners for my other projects hidden):

1. `1-dashboard-en.png`: summary and matchups, English
2. `2-my-cards-en.png`: the "My cards" tab, card by card
3. `3-matchup-side-en.png`: the matchup panel with my usual sideboarding and their cards seen
4. `4-their-cards-en.png`: the "Their cards" tab, the opposing cards that cost me the most games
5. `5-dashboard-fr.png`: summary and matchups, French
6. `6-match-detail-en.png`: expanded match: opponent cards seen, archetype, notes, each game with its sideboarding

Chrome takes 5 screenshots at most: 1 to 5. Edge and AMO take all 6. The landing page (`site/`) uses copies of 1, 2 and 3.

Regenerate after a UI change: `node test/harness/gen-demo.js && node store/shots.js`.

Promo images and store icon, generated by `node store/promo.js` (icon SVG + screenshot 1, same palette as the dashboard):

- `icon-128.png`: store icon, the art at full size on its 128 px canvas (like Deck Compare's; the store's advice of 96 px art in 16 px of padding made it look smaller than its neighbours)
- `promo-440x280.png` — small promo tile
- `marquee-1400x560.png` — marquee

## Test instructions tab

The dashboard has a "Test instructions" tab for reviewers (500 characters max; optional, but it saves a round trip since the extension only does something on endstep.cc). The deck the reviewer pastes is `store/reviewer-deck.txt` (mono-red, 60 cards, legal at the default "Casual" table). Paste:

> No account needed. 1) Open https://endstep.cc, "Continue as Guest". 2) "vs Bot" > Pick deck > Build a new deck > Edit as text, paste https://github.com/mcouzinet/Endstep-Tracker/blob/main/store/reviewer-deck.txt, Save, pick it for you and the AI, start. 3) The icon shows REC; play a few turns or concede. 4) Icon > "Open the dashboard": the history lists the match, tagged AI (bot matches count in no record). Matches stay local; only anonymous usage counts are sent (Data menu: off).

## Firefox (addons.mozilla.org)

`./release.sh firefox` builds `dist/endstep-tracker-<version>-firefox.zip`: same files, manifest rewritten for Firefox (`background.scripts` instead of the service worker, a `browser_specific_settings.gecko` block with the add-on id `endstep-tracker@mcouzinet.github.io`, `strict_min_version` 143 for `storage.getKeys` and `data_collection_permissions` with nothing required and the optional `technicalAndInteraction`, which Firefox offers at install time for the anonymous usage statistics). No code differs: Firefox's `chrome.*` returns promises, and `runtime.getContexts` and `scripting.executeScript` in the MAIN world are available (checked on Firefox 134).

- Upload: https://addons.mozilla.org/developers/ → Submit a New Add-on → "On this site". Listing texts, screenshots and privacy policy: same as above. AMO also asks for a summary (≤ 250 chars, the manifest one fits) and a category (Games & Entertainment or Other).
- Before uploading: `npx web-ext lint --source-dir <unzipped build>` must show 0 errors (it shows `innerHTML` warnings on dashboard.js, which AMO accepts; the content is escaped with `esc()`).
- Reviewer notes: the same 500-character text as the Chrome test instructions.
- Firefox 127+ grants `host_permissions` at install time, so the tracker runs on endstep.cc right after installing; on older Firefox the user would have to allow the site by hand, hence the minimum version.
- The Chrome zip also serves Edge Add-ons unchanged.

## Safari (App Store: Mac and iPhone)

`./release.sh safari` builds `dist/safari/` (plus a zip): manifest rewritten with `browser_specific_settings.safari` (`strict_min_version` 18.4, for `storage.getKeys`) instead of `minimum_chrome_version`, a 1024 px icon (Apple's packager builds the App Store icon from the largest one), and `hook.js` out of `content_scripts`: Apple's packager says Safari ignores `world` there, so `background.js` registers it in the MAIN world with `scripting.registerContentScripts`. One code path differs: Safari has no `runtime.getContexts`, so `background.js` looks for the dashboard tab with `tabs.query`. The REC badge shows without its red background (Safari ignores `setBadgeBackgroundColor`).

- Wrapper app: the Xcode project `safari/Endstep Tracker/Endstep Tracker.xcodeproj`. It **references** `dist/safari/` instead of copying it: run `./release.sh safari` before archiving, and add any new extension file to the Extension target. Bundle id `io.github.mcouzinet.endsteptracker` (permanent once published), team `6DTUA72PA3`, macOS 13 minimum, category Entertainment, encryption exempt. Edit this project rather than regenerate it: Apple's converter ignores the requested app id, sets version 1.0, targets the SDK's macOS and leaves out the category.
- Each release: `MARKETING_VERSION` (the manifest version) and `CURRENT_PROJECT_VERSION` go up in both targets, app and extension.
- App icon (`Assets.xcassets/AppIcon.appiconset`): Apple's macOS grid, the tile 824 px with ~185 px corners centred on a transparent 1024 px canvas, with a soft shadow; anything else (a full-bleed tile) is shown by macOS 26 and App Store Connect on a white rounded plate. `node safari/mac-icon.js icons/icon.svg 4 120 out.png` renders it, then resize to the 10 sizes of the set.
- Upload: create the app in App Store Connect first (bundle id above), then Xcode: Product, Archive, Distribute App, App Store Connect. Listing texts, screenshots (1280×800 fits the Mac sizes) and privacy policy: same as above; App Privacy: since the anonymous usage statistics, *Usage Data > Product Interaction* and *Identifiers > Device ID* (the random install id), each not linked to the user, not used for tracking, purpose *Analytics*. The description in `_locales/*/messages.json` must stay at 112 characters or fewer in every language, or the upload is refused.
- The first time, Safari asks the user to allow the extension on endstep.cc; until then nothing is recorded.

### iPhone

The same `dist/safari/`, in a second wrapper app: `safari-ios/Endstep Tracker/Endstep Tracker.xcodeproj` (iPhone and iPad, iOS 18.4 minimum, dark appearance). Same bundle ids as the Mac app (`io.github.mcouzinet.endsteptracker`, extension `….Extension`): one app record in App Store Connect, one purchase for both (universal purchase). The same rules apply as for the Mac project: it references `dist/safari/`, `release.sh safari` sets its `MARKETING_VERSION` and fails if a file of the package is missing from either project, edit it rather than regenerate it.

- The app shows one page (`Resources/Base.lproj/Main.html`, French on a French device through `ViewController.swift`, English otherwise): how to turn the extension on (Settings › Apps › Safari › Extensions), set endstep.cc to "Allow", and play in Safari. Extensions don't run in endstep added to the Home Screen, which endstep suggests on phones: the page says so. No tip or donation link, no link to other products (guideline 3.1.1); "Open endstep.cc" goes to Safari.
- App icon: `node safari/ios-icon.js icons/icon.svg out.png`, the tile edge to edge on an opaque 1024 px square (iOS masks the corners and refuses transparency), as `AppIcon.appiconset/universal-icon-1024@1x.png`.
- Differences on the phone, in the extension's code: no windows API (`background.js` checks it before bringing the dashboard back), no download from an extension page (`dashboard.js` hands backups to the share sheet: Save to Files, AirDrop…), no CSS anchor positioning before Safari 26 (the Data menu is placed by script). No REC badge in sight: Safari on iPhone shows none.
- Screenshots: `store/iphone/`, 1320×2868 for the 6.9" iPhone (Apple scales them down for the smaller ones): 1 to 8 in English (the app's own page, the popup opened from Safari's extensions menu, the in-page panel during a match, the dashboard, a matchup, My cards, Their cards, the history), 9 to 12 in French. `store/ipad/`, 2048×2732 for the 13" iPad, the same idea. endstep.cc in the simulators' Safari runs as a guest; on the iPad its lobby shows the "Yours" tab, so that no real player's name is in the screenshots. Apple refused 1.5 under guideline 2.3.3 when the screenshots only showed Safari on endstep.cc: the app's page and the popup come first so the link between the app and what runs in Safari is clear. Taken in the iPhone 16 Pro Max and iPad Air 13" simulators (status bar set to 9:41 with `xcrun simctl status_bar`) with a throwaway build whose `dist/safari/background.js` writes the store screenshots' demo data once (`store/shots.js`, made-up opponents, plus a live match against Sable), with the manifest at the release's version and `telemetry.js` pointed nowhere; the build that ships is archived from a clean `release.sh safari`.
- App Store Connect, the first time: on the app record, add the iOS platform (+ next to the platforms), then fill its version page: the screenshots above, description and keywords as above, the same privacy answers as the Mac (App Privacy belongs to the app record: Product Interaction and Device ID, see above). The iPhone version goes through its own review. `publish.sh safari` uploads both builds; select each on its platform's version.

## Release notes

What changed for the user, to paste where a store asks for it: AMO ("Release notes" of the version), App Store ("What's New in This Version", on the Mac and iPhone versions). The Chrome Web Store has no such field; Edge gets the changelog link in its certification notes (`publish.sh`). Taken from `CHANGELOG.md`, newest first. The App Store gets its own notes, which never name another platform (Android, Chrome, Firefox, Edge): Apple refused the Mac 1.5 for "Firefox for Android" in What's New (guideline 2.3.10, accurate metadata).

### 1.10 (EN)

- Your library during a game, in the panel on endstep.cc: the cards left and the chance of drawing each, with their art and mana cost, sorted by cost.
- "Their cards" tab in the panel: the opponent's cards seen, and those their deck often plays but hasn't shown yet.
- Your ranked rating: a line in the dashboard, and each match's +/- in the history.
- Fixed: with an unrecognized deck, the usual sideboarding and the record mixed different decks.

### 1.10 (FR)

- Ta bibliothèque pendant une partie, dans le panneau sur endstep.cc : les cartes qui restent et la chance de piocher chacune, avec leur illustration et leur coût de mana, rangées par coût.
- Onglet « Ses cartes » dans le panneau : les cartes vues chez l'adversaire, et celles que son deck joue souvent sans les avoir montrées.
- Ta cote en classé : une courbe dans le tableau de bord, et le +/- de chaque match dans l'historique.
- Corrigé : avec un deck non reconnu, le side habituel et le bilan mélangeaient des decks différents.

### 1.10 (App Store EN)

- Your library during a game, in the panel on endstep.cc: the cards left and the chance of drawing each.
- "Their cards" tab in the panel: the opponent's cards seen, and those their deck often plays but hasn't shown yet.
- Your ranked rating: a line in the dashboard, and each match's +/- in the history.
- Fixed: with an unrecognized deck, the usual sideboarding and the record mixed different decks.

### 1.10 (App Store FR)

- Ta bibliothèque pendant une partie, dans le panneau sur endstep.cc : les cartes qui restent et la chance de piocher chacune.
- Onglet « Ses cartes » dans le panneau : les cartes vues chez l'adversaire, et celles que son deck joue souvent sans les avoir montrées.
- Ta cote en classé : une courbe dans le tableau de bord, et le +/- de chaque match dans l'historique.
- Corrigé : avec un deck non reconnu, le side habituel et le bilan mélangeaient des decks différents.

### 1.9 (EN)

- New "Their cards" tab: the opposing cards that cost you the most games, with a search.
- Your record by lands in the opening hand, on the play and on the draw.
- Your record right after two losses in a row.
- The history by day, or as a list like before.
- A clearer dashboard: your deck as the page title, easier to read history, matchups and cards.
- Folded, the panel on endstep.cc only shows "REC".
- Fixed: the end of a match missed after a page reload, the sideboard lost with several tabs open, notes that could be erased, and duplicate matches.

### 1.9 (FR)

- Nouvel onglet « Leurs cartes » : les cartes adverses qui te coûtent le plus de games, avec une recherche.
- Ton bilan selon le nombre de terrains en main de départ, sur le play et sur la draw.
- Ton bilan juste après deux défaites d'affilée.
- L'historique par jour, ou en liste comme avant.
- Un tableau de bord plus clair : ton deck en titre, un historique, des matchups et des cartes plus lisibles.
- Replié, le panneau sur endstep.cc n'affiche plus que « REC ».
- Corrigé : la fin d'un match ratée après un rechargement de la page, le side perdu avec plusieurs onglets, des notes qui pouvaient s'effacer, et des matchs en double.

### 1.9 (App Store EN)

- New "Their cards" tab: the opposing cards that cost you the most games.
- Your record by lands in the opening hand, and after two losses in a row.
- The history by day, or as a list like before.
- A clearer dashboard, with your deck as the page title.
- Fixed: the end of a match missed after a page reload, and notes that could be erased.

### 1.9 (App Store FR)

- Nouvel onglet « Leurs cartes » : les cartes adverses qui te coûtent le plus de games.
- Ton bilan selon les terrains en main de départ, et après deux défaites d'affilée.
- L'historique par jour, ou en liste comme avant.
- Un tableau de bord plus clair, avec ton deck en titre.
- Corrigé : la fin d'un match ratée après un rechargement de la page, et des notes qui pouvaient s'effacer.

### 1.8 (EN)

- Your opponent's rating in ranked matches, beside their name: in the panel on endstep.cc and in the history.
- "Least used" sort in My cards: the cards you draw but hardly ever play.
- Compare any two versions of your list.
- My cards only shows your current list. Cut cards go to the bottom, new ones are marked.
- Decks in alphabetical order in the menu.
- Faster, especially with lots of matches.
- Fixed: a match stuck "in progress" after an update mid-game, matches recorded twice on Firefox, decks erased by a second endstep.cc tab, and backup imports.

### 1.8 (FR)

- La cote de ton adversaire en partie classée, à côté de son nom : dans le panneau sur endstep.cc et dans l'historique.
- Tri « Peu jouées » dans Mes cartes : les cartes que tu pioches mais ne joues presque jamais.
- Compare deux versions de ta liste, n'importe lesquelles.
- Mes cartes n'affiche que ta liste actuelle. Les cartes retirées sont en bas, les nouvelles sont signalées.
- Decks par ordre alphabétique dans le menu.
- Plus rapide, surtout avec beaucoup de matchs.
- Corrigé : un match bloqué « en cours » après une mise à jour en pleine partie, des matchs enregistrés deux fois sur Firefox, des decks effacés par un second onglet endstep.cc, et l'import des sauvegardes.

### 1.8 (App Store EN)

- Your opponent's rating in ranked matches, beside their name: in the panel on endstep.cc and in the history.
- "Least used" sort in My cards.
- Compare any two versions of your list.
- My cards only shows your current list.
- Decks in alphabetical order, and a faster dashboard.
- Fixed: a match stuck "in progress" after an update mid-game, and backup imports.

### 1.8 (App Store FR)

- La cote de ton adversaire en partie classée, à côté de son nom : dans le panneau sur endstep.cc et dans l'historique.
- Tri « Peu jouées » dans Mes cartes.
- Compare deux versions de ta liste, n'importe lesquelles.
- Mes cartes n'affiche que ta liste actuelle.
- Decks par ordre alphabétique, et un tableau de bord plus rapide.
- Corrigé : un match bloqué « en cours » après une mise à jour en pleine partie, et l'import des sauvegardes.

### 1.7 (EN)

- Change a deck's format, under the filters: to a format of the site or one you type yourself (7ph). Its next matches follow, and deck recognition uses the new format's metagame.
- Merge two decks, the next matches included, and file the matches with no deck in one go. "Split" undoes a merge or a move.
- Draft and sealed pools show as one line, "Limited deck", instead of one per day.
- Now in Spanish, German, Italian and Brazilian Portuguese.
- The dashboard opens on the deck of your last match.
- Fixed: a note being typed could be lost when the page refreshed; the popup's button did nothing when all your matches were against the AI; a metagame format endstep.cc can't serve for now no longer blocks the others; My cards in narrow windows.

### 1.7 (FR)

- Change le format d'un deck, sous les filtres : pour un format du site ou un que tu écris toi-même (7ph). Ses prochains matchs suivent, et la reconnaissance des decks utilise le métagame du nouveau format.
- Fusionne deux decks, les prochains matchs compris, et range d'un coup les matchs sans deck. « Séparer » annule une fusion ou un changement.
- Les pools de draft et de sealed tiennent sur une seule ligne, « Deck limité », au lieu d'une par jour.
- Disponible aussi en espagnol, allemand, italien et portugais du Brésil.
- Le tableau de bord s'ouvre sur le deck de ton dernier match.
- Corrigé : une note en cours de saisie pouvait se perdre quand la page se rafraîchissait ; le bouton de la popup ne faisait rien quand tous tes matchs étaient contre l'IA ; un format de métagame qu'endstep.cc ne sert pas pour l'instant ne bloque plus les autres ; Mes cartes dans une fenêtre étroite.

### 1.7 (App Store EN)

- Change a deck's format, under the filters: to a format of the site or one you type yourself (7ph). Its next matches follow.
- Merge two decks, and file the matches with no deck in one go. "Split" undoes a merge or a move.
- Draft and sealed pools show as one line, "Limited deck", instead of one per day.
- Now in Spanish, German, Italian and Brazilian Portuguese.
- The dashboard opens on the deck of your last match.
- Fixed: a note being typed could be lost when the page refreshed; the popup's button did nothing when all your matches were against the AI.

### 1.7 (App Store FR)

- Change le format d'un deck, sous les filtres : pour un format du site ou un que tu écris toi-même (7ph). Ses prochains matchs suivent.
- Fusionne deux decks, et range d'un coup les matchs sans deck. « Séparer » annule une fusion ou un changement.
- Les pools de draft et de sealed tiennent sur une seule ligne, « Deck limité », au lieu d'une par jour.
- Disponible aussi en espagnol, allemand, italien et portugais du Brésil.
- Le tableau de bord s'ouvre sur le deck de ton dernier match.
- Corrigé : une note en cours de saisie pouvait se perdre quand la page se rafraîchissait ; le bouton de la popup ne faisait rien quand tous tes matchs étaient contre l'IA.

### 1.6 (EN)

- A "Ranked / Unranked" filter beside the period.
- My cards: every card of your deck (a 100-card deck included), new "Later", "Played" and "In play" columns (a reanimated creature counts at last), and every number explains itself on hover.
- In a matchup's panel: your record in game 1 and after sideboarding.
- Share an image of your stats, ready to paste on Discord, and copy or export your side plan (Data menu).
- One card, one name: printed names (Secret Lair, Universes Beyond) and double-faced cards count as one card everywhere, and another printing no longer starts a new list version.
- An info button beside each table, the number of matches on the play and on the draw, the version at the bottom of the popup.

### 1.6 (FR)

- Un filtre « Classés / Non classés » à côté de la période.
- Mes cartes : toutes les cartes de ton deck (un deck de 100 cartes compris), de nouvelles colonnes « Plus tard », « Jouée » et « En jeu » (une créature réanimée compte enfin), et chaque chiffre s'explique au survol.
- Dans le panneau d'un matchup : ton bilan à la game 1 et après side.
- Partage une image de tes stats, à coller sur Discord, et copie ou exporte ton plan de side (menu Données).
- Une carte, un nom : les noms imprimés (Secret Lair, Universes Beyond) et les cartes à deux faces comptent comme une seule carte partout, et une autre impression ne crée plus une nouvelle version de liste.
- Un bouton ⓘ à côté de chaque tableau, le nombre de matchs sur le play et sur la draw, la version en bas de la popup.

### 1.6 (App Store EN)

- A "Ranked / Unranked" filter beside the period.
- My cards: every card of your deck, new "Later", "Played" and "In play" columns (a reanimated creature counts at last), and every number explains itself on hover.
- In a matchup's panel: your record in game 1 and after sideboarding.
- Share an image of your stats and copy or export your side plan (Data menu).
- One card, one name: printed names and double-faced cards count as one card everywhere.

### 1.6 (App Store FR)

- Un filtre « Classés / Non classés » à côté de la période.
- Mes cartes : toutes les cartes de ton deck, de nouvelles colonnes « Plus tard », « Jouée » et « En jeu » (une créature réanimée compte enfin), et chaque chiffre s'explique au survol.
- Dans le panneau d'un matchup : ton bilan à la game 1 et après side.
- Partage une image de tes stats et copie ou exporte ton plan de side (menu Données).
- Une carte, un nom : les noms imprimés et les cartes à deux faces comptent comme une seule carte partout.

### 1.5 (EN)

- Safari on iPhone: the same extension, in an iPhone app that shows how to turn it on. Matches stay on the device you play on; export a backup and import it on the other to bring them together.
- Firefox for Android checked: the popup, the dashboard, the panel on endstep.cc, the history import and backups all work.
- Anonymous usage statistics: install, updates and one signal a day, never a match, a deck or a name. Switch them off in the Data menu; on Firefox they are only sent if you allow it.
- With "All my decks" selected, each deck's record now comes first in the Matchups tab.
- New in the top band: the share of matches you started on the play, whatever the result.
- The Data menu opens under its button on older Safari and on phones, and the popup fits a phone's screen.

### 1.5 (FR)

- Safari sur iPhone : la même extension, dans une app iPhone qui montre comment l'activer. Les matchs restent sur l'appareil où tu joues ; exporte une sauvegarde et importe-la sur l'autre pour les réunir.
- Firefox pour Android vérifié : la popup, le tableau de bord, le panneau sur endstep.cc, l'import de l'historique et les sauvegardes fonctionnent.
- Statistiques d'usage anonymes : installation, mises à jour et un signal par jour, jamais un match, un deck ni un nom. Elles se coupent dans le menu Données ; sur Firefox, elles ne partent que si tu l'autorises.
- Avec « Tous mes decks », le bilan de chaque deck passe en tête de l'onglet Matchups.
- Nouveau dans le bandeau du haut : la part des matchs que tu as commencés sur le play, quel que soit le résultat.
- Le menu Données s'ouvre sous son bouton sur les anciens Safari et sur téléphone, et la popup tient dans l'écran d'un téléphone.

### 1.5 (App Store EN)

- Safari on iPhone: the same extension, in an iPhone app that shows how to turn it on. Matches stay on the device you play on; export a backup and import it on the other to bring them together.
- Anonymous usage statistics: install, updates and one signal a day, never a match, a deck or a name. Switch them off in the Data menu.
- With "All my decks" selected, each deck's record now comes first in the Matchups tab.
- New in the top band: the share of matches you started on the play, whatever the result.
- The Data menu opens under its button on older versions of Safari.

### 1.5 (App Store FR)

- Safari sur iPhone : la même extension, dans une app iPhone qui montre comment l'activer. Les matchs restent sur l'appareil où tu joues ; exporte une sauvegarde et importe-la sur l'autre pour les réunir.
- Statistiques d'usage anonymes : installation, mises à jour et un signal par jour, jamais un match, un deck ni un nom. Elles se coupent dans le menu Données.
- Avec « Tous mes decks », le bilan de chaque deck passe en tête de l'onglet Matchups.
- Nouveau dans le bandeau du haut : la part des matchs que tu as commencés sur le play, quel que soit le résultat.
- Le menu Données s'ouvre sous son bouton sur les anciennes versions de Safari.

### 1.4 (EN)

- Several tabs or two computers: only the tab you play in records the match, so no more half-recorded copies.
- Importing a backup now merges it with your data: each match keeps its most complete copy. Handy to bring two computers together.
- Matches recorded in part are completed when you import your endstep history (format, deck, result).
- Duel Commander: the opponent's commander shows even when the match details were missed.
- A warning when your browser gives the extension endstep.cc only after a click, with a button to allow it.
- Give feedback or report a bug, from the Data menu or the popup.

### 1.4 (FR)

- Plusieurs onglets ou deux ordinateurs : seul l'onglet où tu joues enregistre le match, fini les copies à moitié enregistrées.
- Importer une sauvegarde la fusionne avec tes données : chaque match garde sa copie la plus complète. Pratique pour réunir deux ordinateurs.
- Les matchs enregistrés à moitié sont complétés quand tu importes ton historique endstep (format, deck, résultat).
- Duel Commander : le commandant adverse s'affiche même quand les détails du match ont été manqués.
- Une alerte quand ton navigateur ne donne endstep.cc à l'extension qu'après un clic, avec un bouton pour l'autoriser.
- Donner un avis ou signaler un bug, depuis le menu Données ou la popup.

### 1.3 (EN)

- A new look to match endstep.cc's redesign: the panel on the site follows its colors and fonts, and the dashboard takes its new palette.
- Met before: when you face a player you already played, the panel on endstep.cc shows your record against them and what they played last time.
- Rename an archetype everywhere: the pencil in the matchup panel renames it on all your matches. A name already in use merges the two.
- My cards can be sorted by any column: card, gap, drawn, not drawn, opening hand.
- A match you delete stays deleted, even when you import your history again.

### 1.3 (FR)

- Un nouveau look, aux couleurs du nouveau endstep.cc : le panneau sur le site suit ses couleurs et ses polices, et le tableau de bord prend sa nouvelle palette.
- Déjà croisé : quand tu retrouves un joueur déjà affronté, le panneau sur endstep.cc affiche ton bilan contre lui et ce qu'il jouait la dernière fois.
- Renomme un archétype partout : le crayon du panneau du matchup le renomme sur tous tes matchs. Un nom déjà utilisé fusionne les deux.
- « Mes cartes » se trie par colonne : carte, écart, piochée, pas piochée, main de départ.
- Un match que tu supprimes reste supprimé, même quand tu importes à nouveau ton historique.

### 1.2 (EN)

- Import your past matches: "Import my past matches" in the Data menu opens your endstep.cc history and adds, page after page, the matches the extension did not record. Nothing is imported unless you ask.
- Correct the opponent's archetype right from the panel on endstep.cc, with the pencil next to it.
- A deck renamed on endstep.cc keeps its matches.
- Duel Commander: the opponent's archetype no longer ends with "+ Commander Effect".

### 1.2 (FR)

- Importe tes anciens matchs : « Importer mes anciens matchs », dans le menu Données, ouvre ton historique endstep.cc et ajoute, page après page, les matchs que l'extension n'a pas enregistrés. Rien n'est importé sans ta demande.
- Corrige l'archétype adverse directement depuis le panneau sur endstep.cc, avec le crayon à côté.
- Un deck renommé sur endstep.cc garde ses matchs.
- Duel Commander : l'archétype adverse ne finit plus par « + Commander Effect ».

### 1.1 (EN)

- My cards: for each card of a deck, your win rate in the games where you drew it, where it stayed in your library, and where it was in your opening hand.
- Your sideboarding is recorded between games: the matchup panel shows what you usually bring in and take out against an archetype, and the panel on endstep.cc reminds you of it between two games.
- The dashboard in three tabs: Matchups, My cards, History.
- Deck recognition loads endstep.cc's metagame more gently: it waits instead of failing, and loads only the format of the match.

### 1.1 (FR)

- Mes cartes : pour chaque carte d'un deck, ton taux de victoire dans les games où tu l'as piochée, où elle est restée dans ta bibliothèque, et où elle était dans ta main de départ.
- Ton side est enregistré entre les games : le panneau du matchup montre ce que tu fais entrer et sortir d'habitude contre un archétype, et le panneau sur endstep.cc te le rappelle entre deux games.
- Le tableau de bord en trois onglets : Matchups, Mes cartes, Historique.
- La reconnaissance des decks charge le métagame d'endstep.cc plus en douceur : elle attend au lieu d'échouer, et ne charge que le format de la partie.

## Versions

`manifest.json` reads **`X.Y` for a release, `X.Y.Z` for a dev build**, as in Deck Compare:

- **Release** `X.Y`: what the stores publish, tagged `vX.Y`. `Y` moves up by one at each release, `X` for a major one.
- **Dev** `X.Y.Z` between two releases: `X.Y.1`, `X.Y.2`… `Z` goes up at **every batch of changes tested in the browser**, so the number shown in `chrome://extensions` tells which build is loaded. The next release drops back to two numbers, `X.(Y+1)`.
- **A Safari fix between releases** that cannot wait: tagged `vX.Y.Z-safari`, built by hand from a worktree of the last release plus the fix. `v1.6.1-safari` is the source of the Mac 1.6.1 (build 8), its parent commit the source of iOS 1.6 (build 8). `publish.sh` only takes `vX.Y` tags.
- Browsers compare component by component, a missing one counts as 0: `0.9` < `0.9.2` < `0.10`. A release must stay above the previous published one.
- **The four stores ship together** (Chrome Web Store, Edge Add-ons, AMO, App Store for Mac and iPhone), once `CHANGELOG.md` "Non publié" holds enough. `release.sh safari` copies the manifest version into both Xcode projects (`MARKETING_VERSION`); raise `CURRENT_PROJECT_VERSION` only to upload the same version to Apple again.

## Automated publishing (`publish.sh`)

`./publish.sh --dry-run`, then `./publish.sh` (all four stores) or `./publish.sh chrome edge …`. It publishes the highest `vX.Y` tag, which must be pushed, and builds the packages from the tag itself in a temporary worktree (its own tests, `release.sh` and Xcode project), so later commits never reach a store. The dry run checks the tag, the tests, the packages and the keys, and contacts no store (Chrome excepted: it checks the refresh token). A real run asks for confirmation (`--yes` skips it).

Keys and IDs live in the macOS Keychain, service `endstep-publish`, never in the repository; the script never prints them nor puts them on a command line. `./publish.sh --keys chrome edge firefox safari`, run in a terminal, asks for each missing one (typed at a prompt, without echo, and out of the shell history); `--keys --replace chrome` asks again for a store's keys, to fix or renew them. One at a time works too:

```
security add-generic-password -U -s endstep-publish -a <name> -w
```

| Name | Where it comes from |
|---|---|
| `chrome-publisher-id` | Chrome Web Store Developer Dashboard > Publisher > Settings |
| `chrome-item-id` | the extension's ID (its dashboard page, or its store URL) |
| `chrome-client-id`, `chrome-client-secret` | Google Cloud: enable the "Chrome Web Store API"; OAuth consent screen External and **In production** (while in Testing, refresh tokens expire after 7 days); Credentials > OAuth client ID, type Web application, redirect URI `https://developers.google.com/oauthplayground` |
| `chrome-refresh-token` | OAuth Playground > settings > use your own OAuth credentials; scope `https://www.googleapis.com/auth/chromewebstore`; Authorize APIs with the Google account that owns the item; Exchange authorization code for tokens |
| `edge-client-id`, `edge-api-key` | Partner Center > Microsoft Edge > Publish API > Create API credentials (the key has an expiry date: renew it there) |
| `edge-product-id` | Partner Center > Microsoft Edge > Overview > the extension > Extension identity (also the GUID in its URL) |
| `amo-jwt-issuer`, `amo-jwt-secret` | https://addons.mozilla.org/developers/addon/api/key/ |
| `asc-key-id`, `asc-issuer-id` | App Store Connect > Users and Access > Integrations > App Store Connect API > Team Keys (Admin role; the Account Holder requests access once) |

The App Store Connect key file itself goes to `~/.appstoreconnect/private_keys/AuthKey_<asc-key-id>.p8` (it can be downloaded only once).

What each store gets: Chrome, through API v2, the zip then a publish that goes live after review; Edge, the zip then a submission with certification notes (their format is not settled in Microsoft's docs: check the first run); Firefox, `web-ext sign` on the listed channel, published after AMO's review; Safari, the app archived and uploaded to App Store Connect. What stays in the dashboards: listing texts and screenshots, the first submission of a store, and for Safari the last step (once the build is processed, select it on the version, fill in "What's new" after the first version, Submit for Review).

## App Store Connect API

The `publish.sh` key (Admin role, `asc-key-id`, `asc-issuer-id` and the `.p8` file) does more than upload builds; for 1.5 it filled the drafts (an ES256 token signed with the key, then plain JSON calls):

- Texts per language: `appStoreVersionLocalizations` (description, whatsNew, keywords, URLs). A first iOS version has no What's New.
- The build: `appStoreVersions/{id}/relationships/build`. The version's number must equal the build's (the iOS version created as 1.0 had to become 1.5 first).
- iPhone screenshots: an `appScreenshotSets` of type `APP_IPHONE_67` (it takes the 1320×2868 6.9" images), then for each image an `appScreenshots` reservation, the upload of its parts, and a commit with its MD5. One stuck in `UPLOAD_COMPLETE` for minutes is deleted and uploaded again; the set's order is then set back.
- Sales reports for `stats.sh`, with the vendor number.
- Submitting stays in the dashboard (Add for Review, then Submit). The Resolution Center's messages are not in the API: paste them.

Today the Keychain holds the Edge and App Store keys only: Chrome and AMO get their zip by hand, Edge and Safari go through `publish.sh`.

## Submission checklist

1. `for f in test/*.test.js; do node "$f" || break; done` (each file prints its "ok"), then the QA in `test/harness` (see its README).
2. `version` in `manifest.json` → `X.Y`; in `CHANGELOG.md`, "Non publié" becomes `[X.Y] (date)`; rewrite `promo_news` in every `_locales` language (the Deck Compare news shown when the closed banner comes back with this release). Commit `Release X.Y`, lightweight tag `vX.Y`, then push `main` and the tag (`git push origin vX.Y`: a lightweight tag does not travel with `--follow-tags`).
3. `./publish.sh --dry-run` then `./publish.sh` (see Automated publishing), or by hand: `./release.sh` → upload `dist/endstep-tracker-<version>.zip` (Chrome, Edge); `./release.sh firefox` → `dist/endstep-tracker-<version>-firefox.zip` (AMO); `./release.sh safari`, then archive both Xcode projects, `safari/` (Mac) and `safari-ios/` (iPhone).
4. Fill the listing, privacy tab, test instructions and assets from this file (`node store/paste.js`: the texts to paste, store by store, the changed ones marked); set visibility (public or unlisted), then submit. Review usually takes 1 to 3 days; a `world: MAIN` content script and a host permission may trigger a question from the reviewer, the justifications above answer it.
5. Updates: same steps; users get them automatically, and open endstep.cc tabs are re-attached by `background.js`.
6. After the release, the next dev build is `X.Y.1`.
