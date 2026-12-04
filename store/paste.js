// The texts to paste in the store dashboards, from store/STORE.md, store by store, each with a Copy button; the ones that
// changed since the previous release are open and marked, the others folded. Writes dist/coller-<version>.html and opens it.
// Run: node store/paste.js
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });
const version = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')).version.split('.').slice(0, 2).join('.'); // a dev build: its release
const num = (v) => v.split('.').map(Number);
const before = (a, b) => { const [x, y] = [num(a), num(b)]; return x[0] - y[0] || x[1] - y[1]; };
// The previous release: the highest vX.Y tag below this version.
const prev = git('tag', '-l', 'v*').split('\n').map((t) => t.slice(1)).filter((t) => /^\d+\.\d+$/.test(t) && before(t, version) < 0)
  .sort(before).pop();

// One heading's text ("### Description (EN)"), up to the next heading.
const section = (md, h) => {
  const i = md.indexOf(`\n${h}\n`);
  if (i < 0) return null;
  const rest = md.slice(i + h.length + 2);
  return rest.slice(0, rest.search(/\n#{2,3} |$/)).trim();
};
// What follows a bold label or a bullet's lead ("- `scripting`: ..."), without the Markdown marks.
const plain = (s) => s && s.replace(/`/g, '').replace(/\*\*/g, '').trim();
const after = (md, lead) => {
  const line = md.split('\n').find((l) => l.startsWith(lead));
  return line ? plain(line.slice(line.indexOf(':') + 1)) : null;
};
function texts(md) {
  const privacy = section(md, '## Privacy tab') || '';
  const test = (section(md, '## Test instructions tab') || '').split('\n').filter((l) => l.startsWith('> ')).map((l) => l.slice(2)).join('\n');
  const usage = privacy.split('\n').find((l) => l.startsWith('**Data usage**')) || '';
  return {
    descEn: section(md, '### Description (EN)'),
    descFr: section(md, '### Description (FR)'),
    purpose: after(privacy, '**Single purpose**'),
    storage: after(privacy, '- `storage`'),
    scripting: after(privacy, '- `scripting`'),
    host: after(privacy, '- Host permission'),
    main: after(privacy, '- Content script in the page world'),
    usage: (usage.match(/"([^"]+)"[^"]*$/) || [])[1] || null,
    test,
    notesEn: section(md, `### ${version} (EN)`),
    notesFr: section(md, `### ${version} (FR)`),
  };
}
const now = texts(fs.readFileSync(path.join(__dirname, 'STORE.md'), 'utf8'));
const old = prev ? texts(git('show', `v${prev}:store/STORE.md`)) : {};

const STORES = [
  ['Chrome Web Store', [
    ['descEn', 'Fiche › Description (anglais)'], ['descFr', 'Fiche › Description (français)'],
    ['purpose', 'Confidentialité › Objectif unique'], ['storage', 'Confidentialité › storage et unlimitedStorage'],
    ['scripting', 'Confidentialité › scripting'], ['host', 'Confidentialité › Autorisation d’hôte'],
    ['main', 'Confidentialité › Script dans la page (si le vérificateur le demande)'], ['usage', 'Confidentialité › Utilisation des données (justification)'],
    ['test', 'Instructions de test (500 caractères au plus)'],
  ]],
  ['Firefox (AMO)', [
    ['notesEn', `Version ${version} › Notes de version (anglais)`], ['notesFr', `Version ${version} › Notes de version (français)`],
    ['test', 'Version › Notes pour les vérificateurs'],
    ['descEn', 'Fiche › Description (anglais)'], ['descFr', 'Fiche › Description (français)'],
  ]],
  ['Edge Add-ons', [['descEn', 'Fiche › Description (anglais)'], ['descFr', 'Fiche › Description (français)']]],
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let changed = 0;
const block = ([key, label]) => {
  const text = now[key];
  if (!text) return `<article class="missing"><h3>${esc(label)}</h3><p>Introuvable dans store/STORE.md.</p></article>`;
  const isNew = /^notes/.test(key) || !prev || text !== old[key];
  if (isNew) changed++;
  const tag = /^notes/.test(key) ? 'nouveau' : isNew ? `modifié depuis la ${prev || '?'}` : 'inchangé';
  return `<details${isNew ? ' open' : ''}><summary><h3>${esc(label)}</h3><span class="tag${isNew ? ' on' : ''}">${tag}</span><span class="n">${text.length} car.</span></summary>
    <div class="box"><pre>${esc(text)}</pre><button type="button">Copier</button></div></details>`;
};
const body = STORES.map(([store, fields]) => `<section><h2>${esc(store)}</h2>${fields.map(block).join('\n')}</section>`).join('\n');

const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>À coller, ${esc(version)}</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f5f2; --card: #fff; --ink: #1d1b18; --muted: #6f6a62; --line: #e2ded6; --accent: #b4561c; --on: #fbe9dc; }
  @media (prefers-color-scheme: dark) { :root { --bg: #17140f; --card: #211d17; --ink: #efe9df; --muted: #a39b8e; --line: #3a342b; --accent: #e39456; --on: #3b2a1c; } }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px 16px 64px; background: var(--bg); color: var(--ink); font: 15px/1.5 system-ui, -apple-system, sans-serif; }
  main { max-width: 860px; margin: 0 auto; }
  h1 { margin: 0 0 4px; font-size: 24px; }
  header p { margin: 0 0 28px; color: var(--muted); }
  h2 { margin: 32px 0 12px; font-size: 18px; }
  details { margin: 0 0 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); }
  summary { display: flex; align-items: baseline; gap: 12px; padding: 12px 16px; cursor: pointer; }
  summary h3 { flex: 1; margin: 0; font-size: 15px; font-weight: 600; }
  .tag { font-size: 12px; color: var(--muted); }
  .tag.on { padding: 1px 8px; border-radius: 99px; background: var(--on); color: var(--accent); font-weight: 600; }
  .n { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .box { position: relative; padding: 0 16px 16px; }
  pre { margin: 0; padding: 12px 14px; max-height: 320px; overflow: auto; border-radius: 8px; background: var(--bg); white-space: pre-wrap; font: 13px/1.5 ui-monospace, Menlo, monospace; }
  button { margin-top: 10px; padding: 8px 18px; border: 0; border-radius: 8px; background: var(--accent); color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  button.done { background: #2f7d4f; }
  button:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .missing { padding: 12px 16px; border: 1px dashed var(--accent); border-radius: 10px; }
  .missing h3 { margin: 0; font-size: 15px; }
</style></head>
<body><main>
<header><h1>À coller pour la ${esc(version)}</h1><p>${changed} texte${changed > 1 ? 's' : ''} à recoller${prev ? `, comparé à la ${esc(prev)}` : ''}. Les textes inchangés sont repliés. App Store : fait par l’API.</p></header>
${body}
</main>
<script>
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const text = b.previousElementSibling.textContent;
  try { await navigator.clipboard.writeText(text); } catch {
    const t = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  b.textContent = 'Copié'; b.classList.add('done');
  setTimeout(() => { b.textContent = 'Copier'; b.classList.remove('done'); }, 1500);
});
</script>
</body></html>
`;
const out = path.join(root, 'dist', `coller-${version}.html`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`${out}: ${changed} changed since ${prev || 'nothing'}`);
if (!process.argv.includes('--no-open')) execFileSync('open', [out]);
