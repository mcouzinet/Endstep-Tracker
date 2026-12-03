# Privacy policy — Endstep Tracker

*Last updated: 2026-11-16. Version française ci-dessous.*

Endstep Tracker is a browser extension (Chrome, Edge, Firefox, Safari) that records the Magic: The Gathering matches you play on [endstep.cc](https://endstep.cc) and shows them in a local dashboard. It has no account, and your matches never leave your browser. The only thing sent to the author's server is anonymous usage statistics, which you can switch off (see below).

## What is recorded

Only information that is visible on screen during your own games on endstep.cc:

- match metadata: date, format, ranked or not, best-of, score, result;
- player names as shown by the site (yours and your opponent's);
- in a ranked match, each player's place on the format's ladder as the match starts (score, rank, top percent, provisional or not), as the site's player card shows it;
- your deck (name and list, as returned by the site to your own browser);
- opponent cards you saw (battlefield, graveyard, exile, revealed cards), colours;
- per game: play/draw, mulligans, your opening hand, the cards you drew, turns, life totals, duration, cards played, the game log;
- your sideboarding between games: the main deck you submit for the next game (the only one of your own actions the extension reads);
- notes and the opponent archetype you type in the dashboard.

If you choose "Import my past matches" in the dashboard, your match history page on endstep.cc opens, and while you browse it the matches it lists that were not recorded yet are added the same way, with what that page shows: date, opponent's name, format, ranked or not, score, result, your deck's name.

Nothing is recorded when you are spectating.

## Where it is stored

Everything stays in your browser, in the extension's local storage (`chrome.storage.local`). The panel shown on endstep.cc during matches displays this data on your screen from a closed shadow root that the page's own scripts cannot read. The developer has no access to it. It is never transmitted to any server, never synced, never sold, never used for advertising. Uninstalling the extension deletes it. You can export it (JSON, CSV) or delete it at any time from the dashboard's "Data" menu.

## Network requests the extension makes

- **endstep.cc**: the extension only observes the traffic the site already exchanges with your browser. To recognise the opponent's archetype it also reads the site's public metagame API (`/api/metagame/v1`), which involves no personal data. It never plays for you, and sends nothing to endstep.cc on your behalf, with two exceptions. When a ranked match starts, it asks the site once for each player's ladder in that format, the request the site makes when you open a player's card. When you import your past matches (you start it yourself), it loads the next pages of your match history, one a second, with the same request the site makes for its first page. In both cases your sign-in stays in the endstep.cc page; the extension never stores or sends it anywhere else.
- **Feedback** (`tally.so`): "Give feedback", in the dashboard's Data menu or the popup, opens a Tally form in a new tab, only when you click it. The link tells the form the extension's version, your browser's name and the interface language, so that a report says what it is about; what you then type in the form goes to Tally and to the author. The extension itself sends nothing.
- **Scryfall** (`api.scryfall.com`): when you hover a card name in the dashboard, the card image is fetched from Scryfall. When you open "My cards", a matchup's panel or a match's detail, or when a deck has several list versions, the names of your deck's cards are looked up once on Scryfall, so that a card printed under another name (Secret Lair, Universes Beyond) or the other face of a double-faced card counts as the same card; the answers are kept in your browser. During a game on endstep.cc, once you open your library in the in-page panel, the cards it shows (yours, and the ones your opponent has shown) are looked up the same way, and their pictures and mana symbols are loaded from Scryfall, as endstep.cc does for its own cards. These requests contain only card names.
- **Deck Compare** (another extension by the same author): the dashboard asks it, inside your browser, whether it is installed, to stop showing its promotion if so. The message says only that; nothing else is exchanged and nothing leaves your browser. The store link in that promotion opens only if you click it.
- **Whozic** (`whozic.party`, the author's music party game): the dashboard shows a small promotion for it. Its link opens whozic.party only if you click it; the address only says the visit comes from Endstep Tracker (`utm_source`). Not shown in the Safari version.

- **Anonymous usage statistics** (`stats.tolarianstudio.com`, the author's own server): see the next section.

No crash reporting, no third-party scripts, no advertising.

## Anonymous usage statistics

To know how many people use the extension, it sends a few anonymous signals to the author's server:

- when it is installed or updated: the event, the extension's version and the browser's name (Chrome, Edge, Firefox or Safari);
- at most once a day while the browser runs: the same, plus a random identifier drawn when the extension is installed. It identifies nothing but this installation and only serves to count each device once; it is kept 120 days;
- when it is uninstalled, the browser opens a short page on that server, which counts the uninstall (version and browser name).

Nothing else is ever sent: no match, deck, player name, note, page visited or anything you type. The server does not record IP addresses. The figures are only used by the author, as totals, to follow the extension's use.

You can switch this off at any time in the dashboard's "Data" menu ("Anonymous usage statistics"): from then on nothing is sent and no page opens on uninstall. On Firefox it is only sent if you allowed "technical and interaction data" when installing (you can change it in the add-on's permissions).

## Permissions

- `storage`, `unlimitedStorage`: keep your match history locally without a size cap.
- `scripting` and access to `https://endstep.cc/*`: attach the tracker to endstep.cc tabs, including tabs already open when the extension is installed or updated.

## Contact

Questions or requests: open an issue at <https://github.com/mcouzinet/Endstep-Tracker/issues>.

---

# Politique de confidentialité — Endstep Tracker

Endstep Tracker est une extension de navigateur (Chrome, Edge, Firefox, Safari) qui enregistre les parties de Magic: The Gathering que tu joues sur [endstep.cc](https://endstep.cc) et les affiche dans un tableau de bord local. Elle n'a pas de compte, et tes matchs ne quittent jamais ton navigateur. La seule chose envoyée au serveur de l'auteur, ce sont des statistiques d'usage anonymes, que tu peux couper (voir plus bas).

## Ce qui est enregistré

Uniquement des informations visibles à l'écran pendant tes propres parties sur endstep.cc : métadonnées du match (date, format, classé ou non, Bo1/Bo3, score, résultat), noms des joueurs tels qu'affichés par le site, dans un match classé la place de chaque joueur au classement du format au début du match (score, rang, top, provisoire ou non, comme sur la fiche d'un joueur), ton deck (nom et liste, tels que le site les renvoie à ton navigateur), les cartes adverses vues, et par game : play/draw, mulligans, ta main de départ, les cartes que tu as piochées, tours, points de vie, durée, cartes jouées, journal, ton side entre les games (le main deck que tu soumets pour la game suivante, la seule de tes actions que l'extension lit), et les notes et archétypes que tu saisis dans le tableau de bord. Si tu choisis « Importer mes anciens matchs » dans le tableau de bord, ta page d'historique sur endstep.cc s'ouvre, et pendant que tu la parcours, les matchs qu'elle liste et qui n'étaient pas encore enregistrés s'ajoutent de la même façon, avec ce que cette page affiche : date, nom de l'adversaire, format, classé ou non, score, résultat, nom de ton deck. Rien n'est enregistré en mode spectateur.

## Où c'est stocké

Tout reste dans ton navigateur (`chrome.storage.local`). Le panneau affiché sur endstep.cc pendant les parties montre ces données à ton écran depuis un shadow root fermé, que les scripts de la page ne peuvent pas lire. Le développeur n'y a pas accès. Rien n'est transmis à un serveur, synchronisé, vendu ni utilisé à des fins publicitaires. Désinstaller l'extension supprime ces données ; le menu « Données » du tableau de bord permet de les exporter (JSON, CSV) ou de tout effacer.

## Requêtes réseau

- **endstep.cc** : l'extension observe seulement le trafic que le site échange déjà avec ton navigateur. Pour reconnaître l'archétype adverse, elle lit l'API métagame publique du site (`/api/metagame/v1`), sans donnée personnelle. Elle ne joue jamais à ta place et n'envoie rien à endstep.cc en ton nom, à deux exceptions près. Au début d'un match classé, elle demande une fois au site le classement de chaque joueur dans ce format, la requête que fait le site quand tu ouvres la fiche d'un joueur. Quand tu importes tes anciens matchs (c'est toi qui le lances), elle charge les pages suivantes de ton historique, une par seconde, avec la même requête que celle du site pour la première page. Dans les deux cas, ta connexion reste dans la page endstep.cc ; l'extension ne la stocke ni ne l'envoie nulle part ailleurs.
- **Avis** (`tally.so`) : « Donner un avis », dans le menu Données du tableau de bord ou dans la popup, ouvre un formulaire Tally dans un nouvel onglet, uniquement sur clic. Le lien indique au formulaire la version de l'extension, le nom de ton navigateur et la langue de l'interface, pour qu'un retour dise de quoi il parle ; ce que tu écris ensuite dans le formulaire va à Tally et à l'auteur. L'extension elle-même n'envoie rien.
- **Scryfall** : au survol d'un nom de carte dans le tableau de bord, l'image est chargée depuis Scryfall. Quand tu ouvres « Mes cartes », le panneau d'un matchup ou le détail d'un match, ou quand un deck a plusieurs versions de liste, les noms des cartes de ton deck sont cherchés une fois sur Scryfall, pour qu'une carte imprimée sous un autre nom (Secret Lair, Universes Beyond) ou l'autre face d'une carte à deux faces compte comme la même carte ; les réponses restent dans ton navigateur. Pendant une partie sur endstep.cc, une fois ta bibliothèque ouverte dans le panneau, les cartes qu'il affiche (les tiennes, et celles que ton adversaire a montrées) sont cherchées de la même façon, et leurs images et symboles de mana sont chargés depuis Scryfall, comme endstep.cc le fait pour ses propres cartes. Ces requêtes ne contiennent que des noms de cartes.
- **Deck Compare** (une autre extension du même auteur) : le tableau de bord lui demande, dans ton navigateur, si elle est installée, pour ne plus afficher sa promotion le cas échéant. Le message ne dit que ça ; rien d'autre n'est échangé et rien ne sort du navigateur. Le lien vers sa fiche ne s'ouvre que si tu cliques dessus.
- **Whozic** (`whozic.party`, le jeu de soirée musical de l'auteur) : le tableau de bord en affiche une petite promotion. Son lien n'ouvre whozic.party que si tu cliques dessus ; l'adresse dit seulement que la visite vient d'Endstep Tracker (`utm_source`). Absente de la version Safari.

- **Statistiques d'usage anonymes** (`stats.tolarianstudio.com`, le serveur de l'auteur) : voir la section suivante.

Pas de rapport de plantage, pas de script tiers, pas de publicité.

## Statistiques d'usage anonymes

Pour savoir combien de personnes l'utilisent, l'extension envoie quelques signaux anonymes au serveur de l'auteur :

- à l'installation et à chaque mise à jour : l'événement, la version de l'extension et le nom du navigateur (Chrome, Edge, Firefox ou Safari) ;
- au plus une fois par jour quand le navigateur tourne : la même chose, plus un identifiant aléatoire tiré à l'installation. Il n'identifie que cette installation et sert seulement à compter chaque appareil une fois ; il est gardé 120 jours ;
- à la désinstallation, le navigateur ouvre une courte page de ce serveur, qui compte la désinstallation (version et nom du navigateur).

Rien d'autre n'est jamais envoyé : ni match, ni deck, ni nom de joueur, ni note, ni page visitée, ni ce que tu tapes. Le serveur n'enregistre pas les adresses IP. Les chiffres ne servent qu'à l'auteur, en totaux, pour suivre l'usage de l'extension.

Tu peux couper ces statistiques à tout moment dans le menu « Données » du tableau de bord (« Statistiques d'usage anonymes ») : plus rien n'est envoyé et aucune page ne s'ouvre à la désinstallation. Sur Firefox, elles ne partent que si tu as accepté les « données techniques et d'interaction » à l'installation (modifiable dans les permissions du module).

## Permissions

- `storage`, `unlimitedStorage` : garder ton historique de matchs dans ton navigateur, sans limite de taille.
- `scripting` et l'accès à `https://endstep.cc/*` : attacher le tracker aux onglets endstep.cc, y compris ceux déjà ouverts quand l'extension est installée ou mise à jour.

## Contact

<https://github.com/mcouzinet/Endstep-Tracker/issues>
