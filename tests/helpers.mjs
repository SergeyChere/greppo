/*
 * What the test files share: open the page with a save, type commands, read the
 * terminal, the panels, the cave, the map and the certificate.
 * (See docs/testing.md for what each helper is for.)
 */
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

export const here = dirname(fileURLToPath(import.meta.url));
export const URL = 'file://' + resolve(here, '..', 'index.html');

export const WORDS = ['ROBOT','LINUX','PILOT','SCOUT','ORDER','MAGIC','LASER','RIVER','CLOUD','POWER','BADGE','DEPTH','MOTOR','PANEL','RADIO','SPELL'];

export let passed = 0;
export const failures = [];
export function ok(cond, msg) { if (cond) { passed++; } else { failures.push(msg); console.error('  ✗ ' + msg); } }
export function section(name) { console.log('\n# ' + name); }

// Ignore the sandbox's font-CDN network error; fail on anything else.
export const pageErrors = [];

// The page only asks the network for a web font. Tests never need it, so block
// it: the suite then runs the same with or without internet access.
export async function hermetic(ctx) { await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort()); }

/* opts.keepArticle — leave a lesson's mini-article open for the test to inspect.
   opts.keep        — seed the save once, so progress made during the test
                      survives a reload (by default the seed is re-applied on
                      every navigation).
   opts.context     — options for browser.newContext (viewport, touch, …).
   opts.query       — text added to the URL, e.g. '?tap=1'.
   opts.init        — a function to run in the page before its own scripts
                      (used to hand the engine broken content). */
export async function freshPage(browser, save, opts) {
  opts = opts || {};
  const ctx = await browser.newContext(opts.context || {});
  await hermetic(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL|ERR_FAILED|Failed to load resource/.test(m.text())) pageErrors.push('CONSOLE ' + m.text()); });
  if (opts.init) await page.addInitScript(opts.init);
  if (opts.keep) {
    // Write the seed from inside the page and load again: no init script is
    // left behind, so later reloads see exactly what the game itself saved.
    await page.goto(URL + (opts.query || ''));
    await page.evaluate((s) => { localStorage.clear(); if (s) localStorage.setItem('greppo_web_v4', JSON.stringify(s)); }, save || null);
    await page.reload();
  } else {
    await page.addInitScript((s) => { try { if (s) localStorage.setItem('greppo_web_v4', JSON.stringify(s)); else localStorage.clear(); } catch (e) {} }, save || null);
    await page.goto(URL + (opts.query || ''));
  }
  await page.waitForTimeout(400);
  // A new-command lesson pops a mini-article over the buttons; dismiss it unless
  // the test wants to inspect it.
  if (!opts.keepArticle) { try { if (!(await page.evaluate(() => document.getElementById('artov').hidden))) { await page.click('#artGo'); await page.waitForTimeout(40); } } catch (e) {} }
  return { ctx, page };
}
export function seed(extra) {
  const found = []; for (let i = 0; i < 16; i++) found.push([]);
  return Object.assign({ name: 'Robert', user: 'robert', lvl: 0, lesson: 0, task: 0, found, mastery: {}, review: {}, muted: true, seenIntro: true, mode: 'quest', words: WORDS }, extra || {});
}
export const run = (page) => async (cmd) => { await page.fill('#in', cmd); await page.press('#in', 'Enter'); await page.waitForTimeout(40); return page.evaluate(() => document.getElementById('term').innerText); };
export const term = (page) => page.evaluate(() => document.getElementById('term').innerText);
// like run(), but returns only what THIS command printed (not the older lines above it)
export const out = (page) => async (cmd) => { const all = await run(page)(cmd); const i = all.lastIndexOf('$ ' + cmd); return i < 0 ? all : all.slice(i + 2 + cmd.length); };
export const sayText = async (page) => { await page.waitForTimeout(170); return page.evaluate(() => document.getElementById('say').innerText); };
export const checkText = (page) => page.evaluate(() => document.getElementById('check').innerText);
export const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('greppo_web_v4')));
export const hidden = (page, id) => page.evaluate((x) => document.getElementById(x).hidden, id);
export const dismissArticle = async (page) => { try { if (!(await hidden(page, 'artov'))) { await page.click('#artGo'); await page.waitForTimeout(40); } } catch (e) {} };
// n finished levels (all 5 letters found), the rest untouched
export const doneFound = (n) => { const f = []; for (let i = 0; i < 16; i++) f.push(i < n ? [0, 1, 2, 3, 4] : []); return f; };
/* The world map is a picture, but what it shows is readable: every place is a real button (data-state: done,
   cur, seen or fog; aria-label: what a screen reader hears), #mapbox carries how far the journey went (data-open,
   data-done, data-cur, data-sel; data-anim while a new land is appearing) and #mapinfo tells about the chosen place. */
export const mapOpen = async (page) => { await page.evaluate(() => document.getElementById('bMap').click()); await page.waitForTimeout(80); };
export const mapPick = async (page, i) => { await page.evaluate((k) => { const b = document.querySelector('#mappl .mpl[data-idx="' + k + '"]'); if (b) b.click(); }, i); await page.waitForTimeout(40); };
export const mapReplay = async (page, i) => { await mapOpen(page); await mapPick(page, i); await page.evaluate(() => { const b = document.querySelector('#mapinfo .pbtn'); if (b) b.click(); }); await page.waitForTimeout(150); };
export const mapData = (page) => page.evaluate(() => Object.assign({}, document.getElementById('mapbox').dataset));
export const mapSpots = (page) => page.evaluate(() => [...document.querySelectorAll('#mappl .mpl')].map((b) => ({ state: b.dataset.state, label: b.getAttribute('aria-label') || '', pressed: b.getAttribute('aria-pressed') === 'true' })));
export const mapSays = (page) => page.evaluate(() => ({ title: document.getElementById('mapTitle').textContent, hint: document.getElementById('mapHint').innerText, tag: (document.querySelector('#mappl .maptag') || {}).textContent || '', info: document.getElementById('mapinfo').innerText, replay: !!document.querySelector('#mapinfo .pbtn'), close: document.getElementById('mapClose').textContent, resume: document.getElementById('mapResume').hidden ? '' : document.getElementById('mapResume').textContent }));
/* What the picture itself shows, read from its pixels. For every place: how much of its land is the colour of fog
   (`fog`, 0..1), how much of its landmark can be seen (`mark`), how much of a flag stands on it (`flag`), and how
   many pixels beside it are neither the map, nor a landmark, nor a flag, nor fog - that is Greppo standing there
   (`hero`). `frame`: how much of the frame of the picture is as it was painted (1 = no fog on it at all). */
export function mapLookFn() {
  const M = window.GREPPO.map, d = document.getElementById('mapcv').getContext('2d').getImageData(0, 0, M.w, M.h).data;
  const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const fog = M.fog.map(hex), pal = {}; Object.keys(M.palette).forEach((k) => { pal[k] = hex(M.palette[k]); });
  const at = (x, y) => { const q = (y * M.w + x) * 4; return [d[q], d[q + 1], d[q + 2]]; };
  const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  const isFog = (x, y) => { const c = at(x, y); return fog.some((q) => same(q, c)); };
  const ABC = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', F = M.frame || 0, C = M.cell;
  const state = [...document.querySelectorAll('#mappl .mpl')].map((b) => b.dataset.state);
  // the picture as it would be with nobody on it: the map, the landmarks of the known places, the flags of the finished ones
  const want = M.art.map((r) => [...r].map((ch) => pal[ch]));
  const stamp = (name, x, y) => { const r = M.sprites[name], w = r[0].length, h = r.length, x0 = x - Math.floor(w / 2), y0 = y - h + 1; for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) { const ch = r[j].charAt(k); if (ch !== '.' && want[y0 + j] && want[y0 + j][x0 + k]) want[y0 + j][x0 + k] = pal[ch]; } };
  const part = (name, x, y) => { const r = M.sprites[name], w = r[0].length, h = r.length, x0 = x - Math.floor(w / 2), y0 = y - h + 1; let n = 0, m = 0; for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) { const ch = r[j].charAt(k); if (ch === '.') continue; n++; if (y0 + j >= 0 && y0 + j < M.h && x0 + k >= 0 && x0 + k < M.w && same(pal[ch], at(x0 + k, y0 + j))) m++; } return n ? m / n : 0; };
  M.places.forEach((p, i) => { if (state[i] && state[i] !== 'fog') stamp(p.sprite, p.x, p.y); });
  M.places.forEach((p, i) => { if (state[i] === 'done') stamp('flag', p.x + 8, p.y - 9); });
  let fr = 0, frOk = 0;
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) if (Math.min(x, y, M.w - 1 - x, M.h - 1 - y) < F) { fr++; if (same(pal[M.art[y].charAt(x)], at(x, y))) frOk++; }
  const out = M.places.map((p, i) => {
    let n = 0, f = 0, hero = 0;
    for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
      if (Math.min(x, y, M.w - 1 - x, M.h - 1 - y) < F || ABC.indexOf(M.lands[Math.floor(y / C)].charAt(Math.floor(x / C))) !== i) continue;
      n++; if (isFog(x, y)) f++;
    }
    for (let y = Math.max(0, p.y - 16); y <= Math.min(M.h - 1, p.y + 5); y++) for (let x = Math.max(0, p.x - 22); x <= Math.min(M.w - 1, p.x - 3); x++) if (!isFog(x, y) && !same(want[y][x], at(x, y))) hero++;
    return { fog: n ? f / n : 0, mark: part(p.sprite, p.x, p.y), flag: part('flag', p.x + 8, p.y - 9), hero, frame: fr ? frOk / fr : 1 };
  });
  return out;
}
export const mapLook = (page) => page.evaluate(mapLookFn);
// when a level is finished the map shows the new land first: wait until it has stopped moving / press "Continue"
export const mapSettled = (page) => page.waitForFunction(() => !document.getElementById('mapbox').hasAttribute('data-anim'), null, { timeout: 15000 }).then(() => true, () => false);
export const mapGo = async (page) => { if (!(await hidden(page, 'mapov'))) { await page.evaluate(() => document.getElementById('mapClose').click()); await page.waitForTimeout(150); } };
// Read the command for the current task / project step from the Hint ladder
// (deterministic even when tasks are random variants) and type it.
export async function hintCommand(page) {
  let say = '';
  for (let i = 0; i < 2; i++) {
    await page.click('#bHint');
    say = await sayText(page);
    if (/Hint 2 of 2:/.test(say) || /^Hint:/.test(say)) break;
  }
  const m = say.match(/type\s+(.+)$/) || say.match(/use the (\S+) command/);
  return m ? m[1].trim() : null;
}

/* The cave is a picture, but what it shows is readable: #scene carries the room,
   the light, the hero's stage and a busy flag as data-* attributes, and every
   name tag is a real element (class "off" while the room is still dark). */
export const cave = (page) => page.evaluate(() => {
  // the dotted tags of the goal's ghost (class "want") are not things: they are read by goal() below
  const d = document.getElementById('scene').dataset, tags = [...document.querySelectorAll('#sclabs .sl:not(.want)')];
  const real = (e) => !!e.dataset.n && e.dataset.n !== '..';
  const on = (e) => !e.classList.contains('off');
  const names = (f) => tags.filter(f).map((e) => e.dataset.n).sort();
  return {
    on: document.body.classList.contains('scn') && !document.getElementById('scwrap').hidden,
    pet: getComputedStyle(document.getElementById('pet')).display !== 'none',
    room: d.room, lit: d.lit === '1', stage: Number(d.stage),
    shown: names((e) => real(e) && on(e)), dark: names((e) => real(e) && !on(e)),
    doors: names((e) => real(e) && on(e) && e.classList.contains('d')),
    ghosts: names((e) => real(e) && on(e) && e.classList.contains('g')),
    more: tags.filter((e) => e.classList.contains('more') && on(e)).map((e) => e.textContent),
    kind: Object.fromEntries(tags.filter((e) => e.dataset.k).map((e) => [e.dataset.n, e.dataset.k])),
  };
});
// wait until the cave has finished playing what the last command changed
export const caveIdle = async (page) => { await page.waitForFunction(() => document.getElementById('scene').dataset.busy === '0', null, { timeout: 8000 }); await page.waitForTimeout(50); };
export const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* What a command made the cave do. #scene[data-act] names the action that was
   played, and what it puts over the picture is real text: a scroll ("sheet")
   with one row per line, small tags, the map of the tunnels. data-err would
   count mistakes inside the cave's own code - it must never appear. */
export const act = (page) => page.evaluate(() => document.getElementById('scene').dataset.act || '');
export const caveErr = (page) => page.evaluate(() => document.getElementById('scene').dataset.err || '');
export const sheet = (page) => page.evaluate(() => {
  const el = document.querySelector('#scov .sheet:not(.cmap)');
  if (!el) return null;
  const rows = [...el.querySelectorAll('.rw:not(.gone)')].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top));
  return { title: el.dataset.title, cls: el.className, rows: rows.map((r) => r.querySelector('.tx').textContent.trim()), marks: [...el.querySelectorAll('.rw:not(.gone) mark')].map((m) => m.textContent),
    nums: rows.map((r) => { const n = r.querySelector('.num'); return n ? n.textContent : ''; }).join(''), chips: [...el.querySelectorAll('.chip')].map((c) => c.textContent), foot: el.querySelector('.ft').textContent, total: el.dataset.total || '' };
});
export const tags = (page) => page.evaluate(() => [...document.querySelectorAll('#scov .note:not(.echo)')].map((e) => e.textContent.trim()));
export const caveMap = (page) => page.evaluate(() => { const el = document.querySelector('#scov .cmap'); return el ? [...el.querySelectorAll('.rm')].map((r) => ({ name: r.querySelector('.nm').textContent, files: Number(r.dataset.f), at: r.classList.contains('at') })) : null; });
// is everything an action put over the cave inside the picture?
export const overlayFits = (page) => page.evaluate(() => {
  const box = document.getElementById('scene').getBoundingClientRect(), bad = [];
  [...document.querySelectorAll('#scov > *, #scov .rm')].forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1)) bad.push((e.className || e.tagName) + ' ' + Math.round(r.left - box.left) + ',' + Math.round(r.top - box.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); });
  return bad.join('; ');
});
export const lines = (t) => t.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l.length);
/* The ghost of what the step wants. #scene[data-goal] lists the ghosts ("door:den@5 | write:bowl.txt:food":
   kind, name, the word to write, the place it stands in); the dotted tags are real elements (class "want"). */
export const goal = (page) => page.evaluate(() => (document.getElementById('scene').dataset.goal || '').split(' | ').filter(Boolean));
export const wantTags = (page) => page.evaluate(() => [...document.querySelectorAll('#sclabs .sl.want')].map((e) => ({ n: e.dataset.n, text: e.textContent.trim(), k: e.dataset.k || '', word: e.classList.contains('wr'), left: Math.round(parseFloat(e.style.left)) })));
// does a text spell a name out (as a whole word, the way the cave decides it)?
export const spells = (text, x) => new RegExp('(^|[^\\w.-])' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])', 'i').test(text);
// A ghost may show only what the step's own text says: every name and every word in it must be spelled there.
// Returns what is wrong ('' when the ghost is honest).
export const dishonest = (ghosts, text) => {
  const bad = [];
  ghosts.forEach((tok) => {
    const m = tok.match(/^(door|thing|write|gone|lock|go|via):(.*?)(?::(.*?))?(?:@\d+)?$/);
    if (!m) { bad.push('unreadable ' + tok); return; }
    if (m[1] === 'go' || m[1] === 'via') return;                      // a doorway on the way: no name is shown
    if (m[2] !== '?' && !spells(text, m[2])) bad.push(m[1] + ' names "' + m[2] + '"');
    if (m[1] === 'write') (m[3] || '').split(' \u00b7 ').forEach((wd) => { if (wd && wd !== '?' && !/^\+\d+ lines?$/.test(wd) && !spells(text, wd)) bad.push('the word "' + wd + '"'); });
  });
  return bad.join(', ');
};
/* A pretend sound card: it plays nothing and writes down what it was asked to play (window.__au). */
export const fakeAudio = () => {
  window.__au = { made: 0, tones: 0, hiss: 0, loud: [], at: [] };
  class Prm { constructor() { this.value = 0; } setValueAtTime() {} exponentialRampToValueAtTime() {} linearRampToValueAtTime(v) { window.__au.loud.push(v); } }
  class Nd { constructor() { this.frequency = new Prm(); this.gain = new Prm(); this.Q = new Prm(); this.type = 'sine'; } connect() {} start(t) { window.__au.at.push(t); } stop() {} }
  window.AudioContext = window.webkitAudioContext = class {
    constructor() { window.__au.made++; this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; this.destination = {}; }
    createOscillator() { window.__au.tones++; return new Nd(); } createGain() { return new Nd(); } createBiquadFilter() { return new Nd(); }
    createBuffer(c, n) { return { getChannelData() { return new Float32Array(n); } }; } createBufferSource() { window.__au.hiss++; return new Nd(); } resume() { return Promise.resolve(); }
  };
};
export const heard = (page) => page.evaluate(() => (document.getElementById('scene').dataset.snd || '').split(' ').filter(Boolean));
// The rarely needed buttons live in the Menu: open it, then press the button.
export const menuClick = async (page, id) => { if (await page.evaluate(() => document.getElementById('menu').hidden)) await page.click('#bMenu'); await page.click('#' + id); await page.waitForTimeout(60); };
// The task panel shows the step to do now ...
export const nowText = (page) => page.evaluate(() => { const n = document.querySelector('#check .now'); return n ? n.innerText : ''; });
// ... and the row of boxes above it opens the whole list of the lesson (one "[ ] text" line per step).
export const allSteps = async (page) => {
  await page.evaluate(() => { const b = document.getElementById('stepsBtn'); if (b && b.getAttribute('aria-expanded') === 'false') b.click(); });
  await page.waitForTimeout(30);
  return page.evaluate(() => document.getElementById('check').innerText.split('\n').filter((l) => /^\[.\]/.test(l)));
};
