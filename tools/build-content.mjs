/*
 * Build content.js from the source data in content/.
 *
 *   content/meta.json           version, stageNames, wordPool, knowledge,
 *                               roadmap, review, sandbox (its clock, see
 *                               docs/content-authoring.md), and levelOrder
 *                               (level ids, in play order)
 *   content/levels/<id>.json    one level object each
 *   content/articles.json       mini-articles, keyed by lesson id
 *   content/tips.json           what Greppo suggests after a free-play command
 *                               in the Sandbox, keyed by command
 *   content/quiz.json           questions about the commands of the quest; Greppo
 *                               asks one now and then during free play
 *   content/projects/<id>.json  one sandbox project each (every file in the
 *                               folder is picked up — no list to maintain)
 *   content/blocks/<id>.json    one block each: a small course beside the quest
 *                               (its lessons carry their own "article") with
 *                               challenges at its end
 *   content/puzzle.json         the reward puzzle: title, grid, piece order, and the
 *                               big picture the pieces are cut from (pixel art:
 *                               a palette and rows of its letters)
 *   content/scene.json          the cave picture: pixel sprites, which sprite a
 *                               file gets, the pet's look per stage, cave colours
 *   content/map.json            the world map: a pixel picture, a place for every
 *                               level, and which level lifts the fog from where
 *   content/font.json           the 8-bit letters of the certificate (5x7 dots each)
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
/* What Greppo asks in the Sandbox about the commands of the quest. */
const quiz = existsSync(resolve(root, 'content/quiz.json')) ? readJSON('content/quiz.json') : [];
if (!Array.isArray(quiz) || quiz.some((q) => !q || !q.id || !q.of || !q.ask)) die('content/quiz.json must be a list: [ { "id": ..., "of": "<command>", "ask": ... } ]');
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

/* Blocks: small courses beside the quest, in the order of the level they follow ("after"). A lesson carries its
   explanation with it ("article"); it joins the other mini-articles here, so that the game and man find it. */
const blockDir = resolve(root, 'content/blocks');
const blocks = existsSync(blockDir)
  ? readdirSync(blockDir).filter((f) => f.endsWith('.json')).sort().map((f) => {
      const b = readJSON(`content/blocks/${f}`);
      if (b.id !== f.replace(/\.json$/, '')) die(`content/blocks/${f} has id "${b.id}"`);
      if (!meta.levelOrder.includes(b.after)) die(`block ${b.id}: "after" must name the level it builds on (got "${b.after}")`);
      for (const ls of b.lessons || []) {
        if (!ls.article) die(`block ${b.id}: lesson ${ls.id} has no article (the explanation comes first)`);
        if (articles[ls.id]) die(`block ${b.id}: lesson ${ls.id} has two articles`);
        articles[ls.id] = ls.article;
        delete ls.article;
      }
      return b;
    })
  : [];
blocks.sort((a, b) => (meta.levelOrder.indexOf(a.after) - meta.levelOrder.indexOf(b.after)) || ((a.order || 0) - (b.order || 0)) || a.id.localeCompare(b.id));

/* The reward puzzle: its title, its grid, the order of the pieces - and the picture. The picture is pixel art,
   written like every other picture here: rows of palette letters ("palette" + "pixels" in puzzle.json). It is
   turned into an SVG at this point: every run of pixels of one colour becomes a stroke one pixel thick, one
   path per colour, and the commonest colour is the backdrop. */
let puzzle = null;
if (existsSync(resolve(root, 'content/puzzle.json'))) {
  puzzle = readJSON('content/puzzle.json');
  const rows = puzzle.pixels, pal = puzzle.palette;
  if (!pal || typeof pal !== 'object' || Array.isArray(pal) || !Array.isArray(rows) || !rows.length || rows.some((r) => typeof r !== 'string' || !r.length || r.length !== rows[0].length)) die('content/puzzle.json: the picture needs a "palette" and "pixels" (rows of palette letters, all of one length)');
  for (const [k, v] of Object.entries(pal)) if ([...k].length !== 1 || !/^#[0-9a-f]{6}$/i.test(v)) die(`content/puzzle.json: palette entry ${JSON.stringify(k)} must be one letter and a colour like #a1b2c3`);
  rows.forEach((r, y) => { for (const ch of r) if (!pal[ch]) die(`content/puzzle.json: row ${y + 1} of pixels uses "${ch}", which is not in the palette`); });
  const W = rows[0].length, H = rows.length, size = 800, count = {};
  rows.forEach((r) => { for (const ch of r) count[ch] = (count[ch] || 0) + 1; });
  const bg = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  const paths = new Map();
  rows.forEach((r, y) => {
    const last = {};
    for (let x = 0; x < W;) {
      const c = r[x], x0 = x;
      while (x < W && r[x] === c) x++;
      if (c === bg) continue;
      if (!paths.has(c)) paths.set(c, []);
      paths.get(c).push(c in last ? `m${x0 - last[c]} 0h${x - x0}` : `M${x0} ${y}.5h${x - x0}`);
      last[c] = x;
    }
  });
  puzzle.w = size;
  puzzle.h = Math.round(size * H / W);
  puzzle.art = `<g transform="scale(${+(size / W).toFixed(4)})" shape-rendering="crispEdges" fill="none" stroke-width="1"><rect width="${W}" height="${H}" fill="${pal[bg]}"/>`
    + [...paths.entries()].sort((a, b) => b[1].length - a[1].length).map(([c, d]) => `<path stroke="${pal[c]}" d="${d.join('')}"/>`).join('') + '</g>';
  delete puzzle.pixels;
  delete puzzle.palette;
}

/* The cave scene's art: sprites are rows of palette letters ("." = nothing). */
const scene = existsSync(resolve(root, 'content/scene.json')) ? readJSON('content/scene.json') : null;
if (scene) {
  if (!scene.palette || !scene.sprites) die('content/scene.json needs a palette and sprites');
  for (const [name, rows] of Object.entries(scene.sprites)) {
    if (!Array.isArray(rows) || !rows.length || rows.some((r) => typeof r !== 'string' || r.length !== rows[0].length)) die(`content/scene.json: sprite "${name}" must be rows of equal length`);
  }
}

/* The world map: a picture in rows of palette letters, a place for every level
   and the lands that lie under fog until their level is reached. */
const map = existsSync(resolve(root, 'content/map.json')) ? readJSON('content/map.json') : null;
if (map) {
  const rowsOk = (r, w, h) => Array.isArray(r) && r.length === h && r.every((x) => typeof x === 'string' && x.length === w);
  if (!map.palette || !Number.isInteger(map.w) || !Number.isInteger(map.h) || !Number.isInteger(map.cell) || map.cell < 1) die('content/map.json needs a palette, a size (w, h) and the size of a fog cell');
  if (!rowsOk(map.art, map.w, map.h)) die(`content/map.json: art must be ${map.h} rows of ${map.w} letters`);
  if (map.w % map.cell || map.h % map.cell || !rowsOk(map.lands, map.w / map.cell, map.h / map.cell)) die(`content/map.json: lands must be ${map.h / map.cell} rows of ${map.w / map.cell} letters (one for every ${map.cell}x${map.cell} pixels)`);
  if (!Array.isArray(map.places) || !map.places.length) die('content/map.json needs places');
  for (const p of map.places) if (!meta.levelOrder.includes(p.level)) die(`content/map.json: a place names an unknown level "${p.level}"`);
  for (const [name, rows] of Object.entries(map.sprites || {})) {
    if (!Array.isArray(rows) || !rows.length || rows.some((r) => typeof r !== 'string' || r.length !== rows[0].length)) die(`content/map.json: sprite "${name}" must be rows of equal length`);
  }
}

/* The 8-bit lettering: every glyph is rows of dots ("#" = ink). */
const font = existsSync(resolve(root, 'content/font.json')) ? readJSON('content/font.json') : null;
if (font) {
  if (!Number.isInteger(font.w) || !Number.isInteger(font.h) || !font.glyphs || typeof font.glyphs !== 'object') die('content/font.json needs w, h and glyphs');
  for (const [ch, rows] of Object.entries(font.glyphs)) {
    if (!Array.isArray(rows) || rows.length !== font.h || rows.some((r) => typeof r !== 'string' || r.length !== font.w)) die(`content/font.json: the glyph ${JSON.stringify(ch)} must be ${font.h} rows of ${font.w} dots`);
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
  sandbox: meta.sandbox || null,
  quiz,
  articles,
  tips,
  projects,
  blocks,
  puzzle,
  scene,
  map,
  font,
  levels,
};

const header =
  '/* AUTO-GENERATED from content/ by tools/build-content.mjs.\n' +
  ' * Do NOT edit this file by hand — edit the files under content/ and run\n' +
  ' * `npm run build`. The game loads this as window.GREPPO with no network. */\n';

writeFileSync(resolve(root, 'content.js'), header + 'window.GREPPO = ' + JSON.stringify(G, null, 1) + ';\n');
console.log(`built content.js: ${levels.length} levels, ${projects.length} projects, ${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'}, ${[...levels, ...blocks].reduce((n, x) => n + (x.challenges || []).length, 0)} challenges${tips ? ', tips' : ''}${puzzle ? ', puzzle' : ''}${scene ? ', scene' : ''}${map ? ', map' : ''}${font ? ', font' : ''} from content/`);
