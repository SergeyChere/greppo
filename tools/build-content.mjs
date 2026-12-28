/*
 * Build content.js from the source data in content/.
 *
 *   content/meta.json           version, stageNames, wordPool, knowledge,
 *                               roadmap, review, and levelOrder (level ids, in
 *                               play order)
 *   content/levels/<id>.json    one level object each
 *   content/articles.json       mini-articles, keyed by lesson id
 *   content/tips.json           what Greppo suggests after a free-play command
 *                               in the Sandbox, keyed by command
 *   content/projects/<id>.json  one sandbox project each (every file in the
 *                               folder is picked up — no list to maintain)
 *   content/puzzle.json         the reward puzzle: title, grid, piece order
 *   content/puzzle.svg          the big picture the pieces are cut from
 *   content/scene.json          the cave picture: pixel sprites, which sprite a
 *                               file gets, the pet's look per stage, cave colours
 *
 * Output is a plain `window.GREPPO = {...}` script so the game loads it with no
 * network — works opened from disk, on GitHub Pages and inside the artifact.
 * content.js is GENERATED; edit the files above, not content.js. Run: npm run build
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJSON = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
const die = (m) => { console.error('FAIL: ' + m); process.exit(1); };

const meta = readJSON('content/meta.json');
/* Mini-articles shown before a lesson introduces new commands (keyed by lesson id). */
const articles = existsSync(resolve(root, 'content/articles.json')) ? readJSON('content/articles.json') : {};
/* Free-play tips for the Sandbox (keyed by command; "_" is the fallback). */
const tips = existsSync(resolve(root, 'content/tips.json')) ? readJSON('content/tips.json') : null;
if (tips && (typeof tips !== 'object' || Array.isArray(tips) || Object.keys(tips).some((k) => !Array.isArray(tips[k])))) die('content/tips.json must be an object of lists: { "command": [ { "say": ... } ] }');
if (!Array.isArray(meta.levelOrder) || !meta.levelOrder.length) die('meta.json needs a non-empty levelOrder array');

const levels = meta.levelOrder.map((id) => {
  const lv = readJSON(`content/levels/${id}.json`);
  if (lv.id !== id) die(`content/levels/${id}.json has id "${lv.id}"`);
  return lv;
});

/* Sandbox projects. Shown in the order of the level that unlocks them
   ("after"), then by the optional "order" number, then by id. */
const projDir = resolve(root, 'content/projects');
const projects = existsSync(projDir)
  ? readdirSync(projDir).filter((f) => f.endsWith('.json')).sort().map((f) => {
      const pj = readJSON(`content/projects/${f}`);
      if (pj.id !== f.replace(/\.json$/, '')) die(`content/projects/${f} has id "${pj.id}"`);
      if (pj.after && !meta.levelOrder.includes(pj.after)) die(`project ${pj.id}: "after" names an unknown level "${pj.after}"`);
      return pj;
    })
  : [];
const unlockAt = (pj) => (pj.after ? meta.levelOrder.indexOf(pj.after) : -1);
projects.sort((a, b) => (unlockAt(a) - unlockAt(b)) || ((a.order || 0) - (b.order || 0)) || a.id.localeCompare(b.id));

/* The reward puzzle: metadata + the picture (an SVG file, embedded as text). */
let puzzle = null;
if (existsSync(resolve(root, 'content/puzzle.json'))) {
  puzzle = readJSON('content/puzzle.json');
  const svgPath = resolve(root, 'content/puzzle.svg');
  if (!existsSync(svgPath)) die('content/puzzle.json needs content/puzzle.svg next to it');
  const svg = readFileSync(svgPath, 'utf8');
  const open = /<svg\b[^>]*>/i.exec(svg);
  const close = svg.lastIndexOf('</svg>');
  if (!open || close < 0) die('content/puzzle.svg is not an <svg> document');
  const vb = /viewBox\s*=\s*["']\s*0[\s,]+0[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(open[0]);
  if (!vb) die('content/puzzle.svg needs viewBox="0 0 W H"');
  const art = svg.slice(open.index + open[0].length, close).replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
  if (/<script|\son\w+\s*=|javascript:|<foreignObject|href\s*=\s*["'](?!#)/i.test(art)) die('content/puzzle.svg may only hold plain drawing elements (no scripts, events, foreignObject or outside links)');
  puzzle.w = Number(vb[1]);
  puzzle.h = Number(vb[2]);
  puzzle.art = art;
}

/* The cave scene's art: sprites are rows of palette letters ("." = nothing). */
const scene = existsSync(resolve(root, 'content/scene.json')) ? readJSON('content/scene.json') : null;
if (scene) {
  if (!scene.palette || !scene.sprites) die('content/scene.json needs a palette and sprites');
  for (const [name, rows] of Object.entries(scene.sprites)) {
    if (!Array.isArray(rows) || !rows.length || rows.some((r) => typeof r !== 'string' || r.length !== rows[0].length)) die(`content/scene.json: sprite "${name}" must be rows of equal length`);
  }
}

// Assemble in a stable key order for clean diffs.
const G = {
  version: meta.version,
  stageNames: meta.stageNames,
  wordPool: meta.wordPool,
  knowledge: meta.knowledge,
  roadmap: meta.roadmap,
  review: meta.review,
  articles,
  tips,
  projects,
  puzzle,
  scene,
  levels,
};

const header =
  '/* AUTO-GENERATED from content/ by tools/build-content.mjs.\n' +
  ' * Do NOT edit this file by hand — edit the files under content/ and run\n' +
  ' * `npm run build`. The game loads this as window.GREPPO with no network. */\n';

writeFileSync(resolve(root, 'content.js'), header + 'window.GREPPO = ' + JSON.stringify(G, null, 2) + ';\n');
console.log(`built content.js: ${levels.length} levels, ${projects.length} projects${tips ? ', tips' : ''}${puzzle ? ', puzzle' : ''}${scene ? ', scene' : ''} from content/`);
