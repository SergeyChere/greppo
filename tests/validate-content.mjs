/*
 * Content validator for Greppo (no browser needed — fast, CI-friendly).
 *
 * Loads content.js in a sandbox and checks the course data is well formed:
 * stable unique IDs, 5-letter secret words, every word slot covered, valid
 * tasks and variants (every `check` uses the engine's vocabulary), a 12-region
 * roadmap whose "ready" regions point at real levels, a review question per
 * shape, sandbox projects that only use commands taught by the time they
 * unlock, blocks (the course beside the quest, played on the real terminal of
 * shell/*.js: every command they name must exist there) and challenges with a
 * start, an end and a solution, the questions and the clock of the Sandbox,
 * a reward puzzle with exactly one piece per level, and a cave scene
 * whose sprites are well-formed pixel grids with a look for every pet stage,
 * colours for every level and an action for every command of the game.
 * Exits non-zero on any problem.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

/* the little computer the blocks are played on: its programs (C) and the commands of its shell (B) */
function loadShell() {
  const sandbox = { window: {}, console, setTimeout, clearTimeout };
  vm.createContext(sandbox);
  const page = readFileSync(resolve(root, 'index.html'), 'utf8');
  [...page.matchAll(/<script src="(shell\/[\w-]+\.js)">/g)].forEach((m) => vm.runInContext(readFileSync(resolve(root, m[1]), 'utf8'), sandbox, { filename: m[1] }));
  return sandbox.window.GSH;
}
function loadGreppo() {
  const src = readFileSync(resolve(root, 'content.js'), 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'content.js' });
  return sandbox.window.GREPPO;
}

const errs = [];
const fail = (m) => errs.push(m);

const G = loadGreppo();
if (!G) { console.error('FAIL: window.GREPPO was not defined by content.js'); process.exit(1); }
const SH = loadShell();
if (!SH || !SH.C || !SH.B) { console.error('FAIL: the real terminal (shell/*.js, named in index.html) did not load'); process.exit(1); }

const ids = Object.create(null);
function uniqueId(id, kind) {
  if (!id) fail(`${kind} with no id`);
  else if (ids[id]) fail(`duplicate id: ${id}`);
  else ids[id] = kind;
}

// --- top-level shape ---
if (!Array.isArray(G.levels) || G.levels.length === 0) fail('levels is empty');
if (!Array.isArray(G.stageNames)) fail('stageNames missing');
else if (G.stageNames.length !== G.levels.length + 1)
  fail(`stageNames length ${G.stageNames.length} should be levels+1 = ${G.levels.length + 1}`);

if (!Array.isArray(G.wordPool) || !G.wordPool.length) fail('wordPool empty');
else G.wordPool.forEach((w) => { if (!/^[A-Z]{5}$/.test(w)) fail(`wordPool word not 5 uppercase letters: ${w}`); });

// --- the declarative check vocabulary the engine understands (compileCheck) ---
const CHECK_KEYS = {
  ran: 'string', ranArg: 'pair', cd: 'string', cdHome: 'any', cwd: 'string', cat: 'string',
  exists: 'string', isFile: 'string', isDir: 'string', gone: 'string', fileHas: 'pair',
  out: 'pair', argHas: 'pair', typed: 'list', setVar: 'string', varHas: 'pair',
  hasDirs: 'count', hasFiles: 'count', lines: 'count', locked: 'string', procGone: 'number',
  files: 'files', prints: 'list', guard: 'bool', used: 'list', has: 'list', lacks: 'list',
};
// only on the real terminal (blocks and their challenges)
const REAL_KEYS = {
  seen: 'list', code: 'code', var: 'names', mode: 'names', owner: 'names', link: 'names', count: 'names',
  fileLacks: 'pair', did: 'did', test: 'string', like: 'string', presses: 'number',
};
let realNow = false;          // is a block being looked at?
/* A list of files says how the world should look - at the start of a step or a challenge, and at its end:
   {"~/a.txt": ["these", "lines"], "~/empty.txt": [], "~/copy.txt": "~/the/same/as.txt", "~/den/": true, "~/gone.txt": false} */
function filesShape(f, label) {
  if (!f || typeof f !== 'object' || Array.isArray(f) || !Object.keys(f).length) { fail(`${label}: needs a list of files {"~/name.txt": ["line", "line"]}`); return; }
  Object.keys(f).forEach((p) => {
    const v = f[p], L = `${label} "${p}"`;
    if (!(realNow ? /^(lab:)?(~\/|\/)[^/]/ : /^~\/[^/]/).test(p) || /\/\//.test(p)) fail(`${L}: a path starts with ~/${realNow ? ' or / (on the other computer: lab:~/)' : ''}`);
    if (/\/$/.test(p) && typeof v !== 'boolean') fail(`${L}: a folder (its name ends in /) is only true (it is there) or false (it is not)`);
    else if (Array.isArray(v)) v.forEach((l) => { if (typeof l !== 'string' || /\n/.test(l) || !realNow && /\s$/.test(l)) fail(`${L}: every line is one text without a new line in it and without blanks at its end`); });
    else if (typeof v === 'string') { if (!(realNow ? /^(lab:)?(~\/|\/)./ : /^~\/./).test(v)) fail(`${L}: "the same as" needs a ~/ path`); }
    else if (typeof v !== 'boolean') fail(`${L}: must be a list of lines, a ~/ path (the same text), true or false`);
  });
}
function checkShape(c, label) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) { fail(`${label}: check must be an object`); return; }
  const keys = Object.keys(c);
  if (keys.length !== 1) { fail(`${label}: a check has exactly one key (got ${keys.join(', ') || 'none'})`); return; }
  const k = keys[0], v = c[k];
  if (k === 'and' || k === 'or') {
    if (!Array.isArray(v) || !v.length) fail(`${label}: "${k}" needs a non-empty list`);
    else v.forEach((x, i) => checkShape(x, `${label}.${k}[${i}]`));
    return;
  }
  const kind = CHECK_KEYS[k] || (realNow ? REAL_KEYS[k] : undefined);
  if (!kind) { fail(`${label}: unknown check "${k}" (the engine would never pass it)`); return; }
  const isStr = (x) => typeof x === 'string' && x.length > 0;
  if (kind === 'string' && !isStr(v)) fail(`${label}: "${k}" needs a string`);
  if (kind === 'number' && typeof v !== 'number') fail(`${label}: "${k}" needs a number`);
  if (kind === 'pair' && !(Array.isArray(v) && v.length === 2 && v.every(isStr))) fail(`${label}: "${k}" needs [text, text]`);
  if (kind === 'count' && !(Array.isArray(v) && v.length === 2 && isStr(v[0]) && Number.isInteger(v[1]) && v[1] > 0)) fail(`${label}: "${k}" needs [path, number]`);
  if (kind === 'list' && !(Array.isArray(v) && (v.length || realNow && k === 'prints') && v.every(isStr))) fail(`${label}: "${k}" needs a list of texts`);
  if (kind === 'bool' && typeof v !== 'boolean') fail(`${label}: "${k}" is true or false`);
  if (kind === 'files') filesShape(v, `${label}: "${k}"`);
  if (kind === 'code' && !(v === 'bad' || Number.isInteger(v) && v >= 0 && v < 256)) fail(`${label}: "code" is how the command must end: a number, or "bad"`);
  if (kind === 'names' && !(v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length)) fail(`${label}: "${k}" needs {name: value}`);
  if (kind === 'did' && !(isStr(v) || Array.isArray(v) && v.length && v.every(isStr))) fail(`${label}: "did" needs what must have happened, like "less:quit" or "key:Ctrl+C" (or a list of these, in order)`);
  if (k === 'mode' && Object.values(v || {}).some((x) => !/^[0-7]{1,4}$/.test(x))) fail(`${label}: "mode" is written like chmod: "644"`);
  if ((k === 'test' || k === 'like') && isStr(v)) parses(v, label);
}
// a line of the real terminal must be one the shell can read
function parses(line, label, open) {          // open: the line may stop in the middle (the terminal waits for more)
  try { SH.parse(String(line).replace(/\{you\}/g, 'robert'), { script: true }); } catch (e) { if (!(open && e && e.message === 'more')) fail(`${label}: the shell cannot read "${line}" (${e && e.message || e})`); }
}
// the commands in a typed line (cat a | sort >| b: cat and sort; "> a": none)
const cmdWords = (line) => String(line || '').replace(/"(?:[^"\\]|\\.)*"/g, 'x').replace(/>\|/g, '>').split('|').map((x) => x.trim().split(/\s+/)[0]).filter((t) => t && !/^>/.test(t) && !/^[A-Za-z_]\w*=/.test(t));
// a name or a word is spelled out in a text (as a whole word - the cave decides it the same way)
const spelled = (text, x) => new RegExp('(^|[^\\w.-])' + String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])', 'i').test(text);
const short = (text, n, label) => { if (String(text || '').length > n) fail(`${label} is too long for a child to read (${String(text).length} letters, ${n} at most)`); };

// --- a task (base or variant) ---
const TASK_KEYS = ['id', 'ask', 'show', 'cmd', 'cmds', 'check', 'alts', 'decoys', 'start', 'guard', 'type', 'why', 'hint', 'choose', 'try', 'open', 'in'];
// what a step of a block may have besides: keys to press, a line that already stands in the row, commands "typed before", a folder to stand in, lines that prepare the world
const REAL_TASK_KEYS = ['keys', 'caps', 'line', 'hist', 'tiles', 'fresh', 'pre', 'at', 'here'];
const KEY = /^(Ctrl|Alt)\+.+$|^(Enter|Esc|Tab|Space|Up|Down|Left|Right|Home|End|PageUp|PageDown|Backspace|Delete)$/;
const texts = (v) => Array.isArray(v) && v.length && v.every((x) => typeof x === 'string' && x);
function checkRealKeys(t, label) {
  ['keys', 'caps', 'hist', 'tiles'].forEach((k) => { if (t[k] !== undefined && !texts(t[k])) fail(`${label}: "${k}" is a list of texts`); });
  (t.keys || []).concat(t.caps || []).forEach((k) => { if (/^(ctrl|alt|shift|enter|tab|esc)\b/i.test(k) && !KEY.test(k)) fail(`${label}: "${k}" is not how a key is written (Ctrl+A, Alt+B, Enter, Esc, Tab, Up ...)`); });
  if (t.keys && t.caps) t.keys.forEach((k) => { if (!t.caps.includes(k)) fail(`${label}: the key "${k}" is not among its tiles (caps)`); });
  if (t.line !== undefined && (typeof t.line !== 'string' || !t.line)) fail(`${label}: "line" is what already stands in the row`);
  if (t.here !== undefined && t.here !== true) fail(`${label}: here can only be true (the step makes no sense without its lesson, so it is not asked in the Sandbox)`);
  if (t.fresh !== undefined && t.fresh !== true) fail(`${label}: fresh can only be true (a new computer before this step)`);
  if (t.pre !== undefined && !texts([].concat(t.pre))) fail(`${label}: "pre" is a line of shell, or a list of them`); else if (t.pre) parses([].concat(t.pre).join('\n'), `${label}: pre`);
  if (t.at !== undefined && !/^(-|~|~\/.+|\/.*)$/.test(t.at)) fail(`${label}: "at" is a folder (~/box, /etc) or "-" (wherever the child is)`);
}
function checkTaskBody(t, label) {
  Object.keys(t).forEach((k) => { if (!TASK_KEYS.includes(k) && !(realNow && REAL_TASK_KEYS.includes(k))) fail(`${label}: unknown key "${k}"`); });
  if (realNow) checkRealKeys(t, label);
  if (t.start !== undefined) filesShape(t.start, `${label}: start`);
  if (t.guard !== undefined && typeof t.guard !== 'boolean') fail(`${label}: guard is true (noclobber is on when the step begins) or false`);
  if (t.why !== undefined) short(t.why, 150, `${label}: why`);
  if (t.hint !== undefined) short(t.hint, 170, `${label}: hint`);
  if (t.choose) {          // a question with answers: the first one is the right one (the game shuffles them)
    if (!t.ask) fail(`${label}: a question with answers needs "ask"`);
    if (t.cmd || t.cmds || t.check) fail(`${label}: a question with answers has no cmd and no check`);
    if (!Array.isArray(t.choose) || t.choose.length < 2 || t.choose.length > 4) { fail(`${label}: choose needs 2 to 4 answers`); return; }
    const said = t.choose.map((x) => (Array.isArray(x) ? x[0] : x));
    t.choose.forEach((x, i) => {
      if (i === 0 && typeof x !== 'string') fail(`${label}: the first answer is the right one - its remark is "why"`);
      if (i > 0 && !(typeof x === 'string' || (Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'string' && y)))) fail(`${label}: a wrong answer is a text or [text, remark]`);
      if (Array.isArray(x)) short(x[1], 110, `${label}: the remark on "${x[0]}"`);
    });
    said.forEach((x) => { short(x, 60, `${label}: the answer "${x}"`); if (/^\d+$/.test(x)) fail(`${label}: the answer "${x}" looks like the number of an answer - write it in words`); });
    if (new Set(said.map((x) => String(x).toLowerCase())).size !== said.length) fail(`${label}: two answers are the same`);
    if (!t.why && !(realNow && said[0].split(/\s+/).length > 3)) fail(`${label}: a question needs "why" (what is said after the right answer), or a right answer that explains itself`);
    if (!(Array.isArray(t.try) && t.try.length) && !t.hint && !realNow) fail(`${label}: a question needs "try" (commands that show the answer) or a "hint"`);          // (in a block the hint is the explanation once more)
    if (realNow) (t.try || []).forEach((c) => parses(c, `${label}: try`));
    else (t.try || []).forEach((c) => cmdWords(c).forEach((w) => { if (!knownCmds.has(w)) fail(`${label}: try "${c}": "${w}" is not a command in knowledge`); }));
    return;
  }
  if (!t.check) fail(`${label} missing check`);
  else checkShape(t.check, label);
  if (t.cmd && t.cmds) fail(`${label}: either cmd (one command) or cmds (several), not both`);
  if (t.cmds && !(Array.isArray(t.cmds) && t.cmds.length > 1 && t.cmds.every((c) => typeof c === 'string' && c))) fail(`${label}: cmds is a list of at least two commands`);
  if (t.ask && !t.cmd && !t.cmds && !(realNow && t.keys)) fail(`${label} is a recall (ask) but has no cmd`);
  if (realNow && (t.cmd || t.cmds)) parses((t.cmds || [t.cmd]).join('\n'), label);
  if (!t.ask && !t.show) fail(`${label} has neither ask nor show`);
  if (t.type !== undefined && !(Array.isArray(t.type) && t.type.length && t.type.every((l) => typeof l === 'string') && (realNow || /^cat\s*>>?\s*\S+$/.test(t.cmd || '')))) fail(`${label}: "type" (the lines typed on the keyboard) belongs to a command like "cat > file"`);
  // The text says the GOAL; the command itself belongs to the Hint button.
  // (A text that spells out its own command gets masked into "[which command?] ..." in the game.)
  const text = String(t.ask || t.show || '');
  const typed = realNow && t.cmds && /<</.test(t.cmds[0]) ? t.cmds.slice(0, 1) : t.cmds || [t.cmd || ''];          // (the lines after << EOF are the text itself: the step has to say them)
  typed.forEach((c) => { const cmd = String(c).trim(); if (cmd.split(/\s+/).length > 1 && text.includes(cmd)) fail(`${label}: the text gives away its own command "${cmd}" - describe the goal instead`); });
}
const knownCmds = new Set((G.knowledge || []).map((k) => k.cmd));

// --- levels ---
G.levels.forEach((lv) => {
  uniqueId(lv.id, 'level');
  if (!/^[A-Z]{5}$/.test(lv.word || '')) fail(`level ${lv.id}: word must be 5 uppercase letters (got "${lv.word}")`);
  if (!Array.isArray(lv.lessons) || !lv.lessons.length) fail(`level ${lv.id}: no lessons`);

  const slots = {};
  (lv.lessons || []).forEach((ls) => {
    uniqueId(ls.id, 'lesson');
    if (ls.start !== undefined) filesShape(ls.start, `lesson ${ls.id}: start`);
    if (!Array.isArray(ls.tasks) || !ls.tasks.length) fail(`lesson ${ls.id}: no tasks`);
    (ls.letters || []).forEach((n) => {
      if (n < 0 || n >= (lv.word || '').length) fail(`lesson ${ls.id}: letter slot ${n} out of range`);
      slots[n] = true;
    });
    (ls.tasks || []).forEach((t) => {
      uniqueId(t.id, 'task');
      checkTaskBody(t, `task ${t.id}`);
      (t.alts || []).forEach((v, i) => checkTaskBody(v, `alt ${t.id}#${i}`));
    });
  });

  for (let i = 0; i < (lv.word || '').length; i++)
    if (!slots[i]) fail(`level ${lv.id}: no lesson awards letter slot ${i}`);
});

// --- roadmap ---
if (!Array.isArray(G.roadmap)) fail('roadmap missing');
else {
  if (G.roadmap.length !== 12) fail(`roadmap should have 12 regions (got ${G.roadmap.length})`);
  const levelIds = new Set(G.levels.map((l) => l.id));
  G.roadmap.forEach((r) => {
    if (r.status === 'ready') {
      if (!Array.isArray(r.levelIds) || !r.levelIds.length) fail(`region ${r.n} "${r.title}" is ready but has no levelIds`);
      (r.levelIds || []).forEach((id) => { if (!levelIds.has(id)) fail(`region ${r.n} points at unknown level "${id}"`); });
    }
  });
}

// --- review questions ---
if (G.review) Object.keys(G.review).forEach((k) => {
  const r = G.review[k];
  if (!r.ask || !r.cmd || !r.check) fail(`review "${k}" needs ask + cmd + check`);
  else checkShape(r.check, `review "${k}"`);
});

// The level that first uses each command (same rule as the engine's CMD_LEVEL).
const cmdLevel = Object.create(null);
G.levels.forEach((lv, li) => lv.lessons.forEach((ls) => ls.tasks.forEach((t) => [t].concat(t.alts || []).forEach((v) => {
  const base = (v.cmd || '').trim().split(/\s+/)[0];
  if (base && !base.includes('=') && !(base in cmdLevel)) cmdLevel[base] = li;
}))));

// --- blocks: small courses beside the quest. A block opens when the level it follows is finished ---
const BLOCKS = Array.isArray(G.blocks) ? G.blocks : [];
if (G.blocks !== undefined && !Array.isArray(G.blocks)) fail('blocks must be a list');
const blockCmds = Object.create(null);          // a command that only a block teaches: the level after which it is known
BLOCKS.forEach((b) => (b.lessons || []).forEach((ls) => (ls.tasks || []).forEach((t) => (t.cmds || [t.cmd]).forEach((c) => cmdWords(c).forEach((w) => { if (!(w in cmdLevel) && !(w in blockCmds)) blockCmds[w] = G.levels.findIndex((l) => l.id === b.after); })))));
// may this line be typed once level `li` is finished? (in a block every command of the computer may be used: it only has to be a line the shell can read)
function usable(line, li, label) {
  if (realNow) return;
  cmdWords(line).forEach((w) => {
    if (!knownCmds.has(w)) fail(`${label} "${line}": "${w}" is not a command in knowledge`);
    else if (w in cmdLevel ? cmdLevel[w] > li : (blockCmds[w] === undefined ? !['help', 'clear', 'man'].includes(w) : blockCmds[w] > li)) fail(`${label} "${line}": "${w}" is not taught yet at that point`);
  });
}
let blockSteps = 0, blockLessons = 0;
realNow = true;
BLOCKS.forEach((b) => {
  const B = `block ${b.id}`, li = G.levels.findIndex((l) => l.id === b.after);
  uniqueId(b.id, 'block');
  Object.keys(b).forEach((k) => { if (!['id', 'title', 'icon', 'after', 'order', 'stage', 'blurb', 'lessons', 'challenges'].includes(k)) fail(`${B}: unknown key "${k}"`); });
  if (!b.title || b.title.length > 20) fail(`${B}: needs a title of at most 20 letters (it is the name on a card)`);
  if (![1, 2, 3].includes(b.stage)) fail(`${B}: stage is 1 (Beginner), 2 (Confident) or 3 (Skilled)`);
  if (!b.icon) fail(`${B}: needs an icon`);
  if (li < 0) fail(`${B}: "after" names an unknown level "${b.after}"`);
  if (!b.blurb) fail(`${B}: needs a blurb (one line about it)`); else short(b.blurb, 130, `${B}: blurb`);
  if (!Array.isArray(b.lessons) || !b.lessons.length) { fail(`${B}: no lessons`); return; }
  if (!Array.isArray(b.challenges) || !b.challenges.length) fail(`${B}: a block ends with at least one challenge`);
  b.lessons.forEach((ls) => {
    const L = `lesson ${ls.id}`;
    blockLessons++;
    uniqueId(ls.id, 'lesson');
    Object.keys(ls).forEach((k) => { if (!['id', 'title', 'start', 'tasks'].includes(k)) fail(`${L}: unknown key "${k}"`); });
    if (!ls.title) fail(`${L}: needs a title`); else short(ls.title, 48, `${L}: title`);
    if (ls.start !== undefined) filesShape(ls.start, `${L}: start`);
    if (!G.articles || !G.articles[ls.id]) fail(`${L}: needs an article (the explanation comes first)`);
    if (!Array.isArray(ls.tasks) || ls.tasks.length < 3) { fail(`${L}: needs at least three questions`); return; }
    if (!ls.tasks.some((t) => !t.choose)) fail(`${L}: needs something to do, not only questions with answers`);
    ls.tasks.forEach((t) => {
      const T = `task ${t.id}`;
      blockSteps++;
      uniqueId(t.id, 'task');
      if (!String(t.id).startsWith(ls.id + '.')) fail(`${T}: its id must begin with ${ls.id}.`);
      checkTaskBody(t, T);
      short(t.ask || t.show, 230, `${T}: the text`);
      (t.cmds || (t.cmd ? [t.cmd] : [])).concat(t.try || []).forEach((c) => usable(c, li, T));
    });
  });
});

realNow = false;

// --- challenges: one wish with a start and an end; any way that ends right counts ---
let challengeCount = 0;
function checkChallenge(c, li, where) {
  const C = `challenge ${c.id}`;
  challengeCount++;
  uniqueId(c.id, 'challenge');
  if (!String(c.id).startsWith(where + '.c.')) fail(`${C}: its id must begin with ${where}.c.`);
  Object.keys(c).forEach((k) => { if (!['id', 'title', 'icon', 'goal', 'start', 'lock', 'end', 'also', 'tidy', 'hints', 'solution', 'tiles', 'finish'].concat(realNow ? ['pre', 'at', 'hist', 'keys'] : []).includes(k)) fail(`${C}: unknown key "${k}"`); });
  if (realNow) { checkRealKeys(c, C); if (Array.isArray(c.solution)) parses(c.solution.join('\n'), C); }
  if (!c.title) fail(`${C}: needs a title`); else short(c.title, 28, `${C}: title`);
  if (!c.icon) fail(`${C}: needs an icon`);
  if (!c.goal) { fail(`${C}: needs a goal (the wish, in words)`); return; }
  short(c.goal, 340, `${C}: goal`);
  if (c.start !== undefined) filesShape(c.start, `${C}: start`);
  if (!c.end && !(c.also && c.also.length)) fail(`${C}: needs an end (the files as they must be) or "also"`);
  if (c.end) {
    filesShape(c.end, `${C}: end`);
    // the names of the end are shown as boxes to tick: the wish must have told them (a riddle belongs into "also", with its own words)
    Object.keys(c.end).forEach((p) => { const n = p.replace(/\/$/, '').split('/').pop(); if (!spelled(c.goal, n)) fail(`${C}: the goal never says "${n}", but the end asks for it (put a riddle into "also" with a "say" of its own)`); });
  }
  (c.also || []).forEach((a, i) => {
    if (!a || typeof a.say !== 'string' || !a.say) fail(`${C}: also[${i}] needs "say" (what the box to tick says)`); else short(a.say, 44, `${C}: also[${i}]`);
    if (a && a.check) checkShape(a.check, `${C}: also[${i}]`); else fail(`${C}: also[${i}] needs a check`);
  });
  (c.lock || []).forEach((p) => { if (!c.start || !(p in c.start)) fail(`${C}: lock names "${p}", which is not in its start`); });
  if (c.tidy !== undefined && c.tidy !== true) fail(`${C}: tidy can only be true (nothing extra may be left)`);
  if (!Array.isArray(c.hints) || !c.hints.length || c.hints.length > 4) fail(`${C}: needs 1 to 4 hints`); else c.hints.forEach((h, i) => short(h, 150, `${C}: hint ${i + 1}`));
  if (!Array.isArray(c.solution) || !c.solution.length) { fail(`${C}: needs a solution (one way to do it, one command after the other)`); return; }
  c.solution.forEach((x) => { usable(x, li, C); if (x.trim().split(/\s+/).length > 1 && c.goal.includes(x)) fail(`${C}: the goal gives away the command "${x}"`); });
  if (c.tiles !== undefined && !(Array.isArray(c.tiles) && c.tiles.length > 3 && c.tiles.every((x) => typeof x === 'string' && x) && new Set(c.tiles).size === c.tiles.length)) fail(`${C}: tiles (the pieces for a phone) is a list of different words`);
  if (c.finish !== undefined) short(c.finish, 110, `${C}: finish`);
}
G.levels.forEach((lv, li) => (lv.challenges || []).forEach((c) => checkChallenge(c, li, lv.id)));
realNow = true;
BLOCKS.forEach((b) => (b.challenges || []).forEach((c) => checkChallenge(c, G.levels.findIndex((l) => l.id === b.after), b.id)));
realNow = false;

// --- articles (keyed by lesson id) ---
const lessonLevel = new Map();
G.levels.forEach((lv, li) => lv.lessons.forEach((ls) => lessonLevel.set(ls.id, li)));
BLOCKS.forEach((b) => (b.lessons || []).forEach((ls) => lessonLevel.set(ls.id, G.levels.findIndex((l) => l.id === b.after))));
const lessonIds = new Set(lessonLevel.keys()), blockLessonIds = new Set(BLOCKS.flatMap((b) => (b.lessons || []).map((ls) => ls.id)));
if (G.articles) Object.keys(G.articles).forEach((id) => {
  if (!lessonIds.has(id)) fail(`article "${id}" has no matching lesson`);
  const ar = G.articles[id];
  realNow = blockLessonIds.has(id);
  if (!ar.title) fail(`article "${id}" needs a title`);
  if (!(Array.isArray(ar.examples) && ar.examples.length) && !(Array.isArray(ar.pics) && ar.pics.length) && !(realNow && /\.warm\d*$/.test(id))) fail(`article "${id}" needs at least one example or picture`);          // (a warm-up repeats what is known: nothing new to show)
  short([].concat(ar.intro || '').join(' '), realNow ? 420 : 330, `article "${id}": intro`);
  // pictures of what an arrow does: the sheets before, the command(s), the sheet after (a test runs them and compares)
  (ar.pics || []).forEach((p, i) => {
    const L = `article "${id}" picture ${i + 1}`;
    if (!p || !p.file || !p.cmd || !Array.isArray(p.now)) { fail(`${L} needs file, cmd and now (the lines afterwards)`); return; }
    if (p.have) filesShape(Object.fromEntries(Object.entries(p.have).map(([k, v]) => ['~/' + k, v])), `${L}: have`);
    [].concat(p.cmd).forEach((c) => { usable(c, lessonLevel.get(id), L); if (!spelled(c, p.file)) fail(`${L}: "${c}" does not name ${p.file}`); });
  });
  (ar.examples || []).forEach((e, i) => {
    if (!e.cmd) { fail(`article "${id}" example ${i} needs a cmd`); return; }
    if (!e.desc) fail(`article "${id}" example ${i} needs a desc (what the command does)`);
    if (realNow) { parses(e.cmd, `article "${id}" example ${i}`, true); return; }
    // an example must be something the child can really type at that point:
    // a known command, already unlocked by the article's own level
    cmdWords(e.cmd).forEach((tok) => {
      if (!knownCmds.has(tok)) fail(`article "${id}" example "${e.cmd}": "${tok}" is not a command in knowledge`);
      else if (tok in cmdLevel && cmdLevel[tok] > lessonLevel.get(id)) fail(`article "${id}" example "${e.cmd}": "${tok}" is only taught in level ${cmdLevel[tok] + 1}`);
    });
  });
  if (ar.topics && !(Array.isArray(ar.topics) && ar.topics.every((t) => typeof t === 'string' && t.length))) fail(`article "${id}": topics must be a list of words`);
});
realNow = false;
const articleCount = G.articles ? Object.keys(G.articles).length : 0;

// --- sandbox projects ---
const levelIndex = (id) => G.levels.findIndex((l) => l.id === id);
const TYPED_NAME = /^[A-Za-z][A-Za-z0-9_-]{1,13}$/;   // what a child may type as a name
const AUTO_VALUE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,20}$/;  // what the engine may pick by itself
function eachString(o, fn) {
  if (typeof o === 'string') fn(o);
  else if (Array.isArray(o)) o.forEach((x) => eachString(x, fn));
  else if (o && typeof o === 'object') Object.keys(o).forEach((k) => eachString(o[k], fn));
}
let projectSteps = 0;
if (G.projects && !Array.isArray(G.projects)) fail('projects must be a list');
(Array.isArray(G.projects) ? G.projects : []).forEach((pj) => {
  uniqueId(pj.id, 'project');
  const L = `project ${pj.id}`;
  if (!pj.title) fail(`${L}: needs a title`);
  const after = pj.after ? levelIndex(pj.after) : -1;
  if (pj.after && after < 0) fail(`${L}: "after" names an unknown level "${pj.after}"`);

  const vars = pj.vars || {};
  Object.keys(vars).forEach((k) => {
    const d = vars[k];
    if (!/^\w+$/.test(k)) fail(`${L}: var name "${k}" must be letters/digits`);
    if (!Array.isArray(d.pick) || !d.pick.length) { fail(`${L}: var "${k}" needs a non-empty pick list`); return; }
    d.pick.forEach((v) => { if (!(d.auto ? AUTO_VALUE : TYPED_NAME).test(String(v))) fail(`${L}: var "${k}" pick "${v}" is not a simple one-word name`); });
    if (!d.auto && !d.ask) fail(`${L}: var "${k}" needs an "ask" question (or "auto": true)`);
    if (d.fresh && !(typeof d.fresh === 'string' && d.fresh.startsWith('~/') && d.fresh.includes('{' + k + '}'))) fail(`${L}: var "${k}" fresh must be a ~/ path that uses {${k}}`);
    if (!d.auto) d.pick.forEach((v) => { if (knownCmds.has(String(v))) fail(`${L}: var "${k}" idea "${v}" is a command name (a child could not use it)`); });
  });
  // every {placeholder} must be a declared var (\${name} is a shell variable, not a placeholder)
  eachString({ steps: pj.steps, setup: pj.setup, finish: pj.finish, vars: Object.keys(vars).map((k) => vars[k].fresh) }, (str) => {
    str.replace(/\{(\w+)\}/g, (m, name, off) => { if (!(off > 0 && str[off - 1] === '$') && !(name in vars)) fail(`${L}: {${name}} is used but not declared in vars`); return m; });
  });

  (pj.setup || []).forEach((it, i) => {
    const kinds = ['dir', 'file', 'proc', 'page'].filter((k) => k in it);
    if (kinds.length !== 1) { fail(`${L}: setup[${i}] needs exactly one of dir / file / proc / page`); return; }
    if (it.dir && !String(it.dir).startsWith('~/')) fail(`${L}: setup[${i}] dir must start with ~/`);
    if (it.file && (!String(it.file).startsWith('~/') || typeof it.text !== 'string')) fail(`${L}: setup[${i}] file needs a ~/ path and a text`);
    if (it.swap && !(Array.isArray(it.swap) && it.swap.length === 2)) fail(`${L}: setup[${i}] swap needs [from, to]`);
    if (it.proc && !(Array.isArray(it.proc) && Number.isInteger(it.proc[0]) && it.proc[0] > 1 && typeof it.proc[1] === 'string')) fail(`${L}: setup[${i}] proc needs [pid > 1, name]`);
    if (it.page && !(Array.isArray(it.page) && it.page.length === 2 && it.page.every((x) => typeof x === 'string'))) fail(`${L}: setup[${i}] page needs [address, text]`);
  });

  if (!Array.isArray(pj.steps) || !pj.steps.length) { fail(`${L}: no steps`); return; }
  pj.steps.forEach((st) => {
    uniqueId(st.id, 'project step');
    projectSteps++;
    const S = `step ${st.id}`;
    if (!!st.ask === !!st.show) fail(`${S}: needs exactly one of ask / show`);
    if (!st.cmd) fail(`${S}: needs a cmd (the hint and the phone tiles are built from it)`);
    if (!st.check) fail(`${S}: missing check`); else checkShape(st.check, S);
    if (st.in && !String(st.in).startsWith('~')) fail(`${S}: "in" must be a ~ path`);
    if (st.decoys && !Array.isArray(st.decoys)) fail(`${S}: decoys must be a list`);
    // only commands the child has been taught by the time the project unlocks
    String(st.cmd || '').split('|').forEach((stage) => {
      const tok = stage.trim().split(/\s+/)[0];
      if (!tok || tok.includes('=')) return;
      if (!knownCmds.has(tok)) fail(`${S}: "${tok}" is not a command in knowledge`);
      else if (tok in cmdLevel && cmdLevel[tok] > after) fail(`${S}: uses "${tok}" (taught in level ${cmdLevel[tok] + 1}) but the project unlocks after level ${after + 1}`);
    });
  });
});
const projectCount = Array.isArray(G.projects) ? G.projects.length : 0;

// --- the clock of the Sandbox ("sandbox" in meta.json), and the questions that Greppo asks there (quiz.json) ---
if (G.sandbox !== undefined) {
  const S = G.sandbox, whole = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
  Object.keys(S).forEach((k) => { if (!['minutes', 'most', 'earn', 'ask', 'again', 'owe'].includes(k)) fail(`sandbox: unknown key "${k}"`); });
  if (!whole(S.minutes, 1, 240)) fail('sandbox: minutes is how long one can play at first');
  if (!whole(S.most, S.minutes, 600)) fail('sandbox: most is how many minutes can be saved up (not less than minutes)');
  ['lesson', 'challenge', 'project'].forEach((k) => { if (!whole((S.earn || {})[k], 1, S.most)) fail(`sandbox: earn needs the minutes for a ${k}`); });
  if (!(Array.isArray(S.ask) && S.ask.length === 2 && S.ask[0] >= 1 && S.ask[1] >= S.ask[0])) fail('sandbox: ask is [from, to]: a question comes after so many minutes of play');
  if (!whole(S.again, 1, 5)) fail('sandbox: again is the most questions in a row (a mistake costs one more)');
  if (!whole(S.owe, 1, 9)) fail('sandbox: owe is the most right answers that a command which goes wrong still asks for');
}
// a question is about a command of the quest (or the sign | or $) and is played on the quest's own terminal, in a fresh quest world
const signLevel = (ch) => G.levels.findIndex((lv) => lv.lessons.some((ls) => ls.tasks.some((t) => [t].concat(t.alts || []).some((v) => (v.cmd || '').includes(ch)))));
const QUIZ = Array.isArray(G.quiz) ? G.quiz : [], quizOf = {};
if (!QUIZ.length) fail('quiz: there is nothing to ask in the Sandbox');
let quizAlts = 0;
QUIZ.forEach((q) => {
  const of = q.of, alts = q.alts === undefined ? [] : q.alts;
  uniqueId(q.id, 'question');
  if (!/^quiz\.\w+\.\d+$/.test(q.id || '')) fail(`question ${q.id}: its id is written quiz.<what>.<number>`);
  if (!(of in cmdLevel) && !['|', '$'].includes(of)) { fail(`question ${q.id}: "of" names a command that the quest teaches, or the sign | or $ (got "${of}")`); return; }
  const li = of in cmdLevel ? cmdLevel[of] : signLevel(of);
  (quizOf[of] = quizOf[of] || []).push(q);
  // "alts": the same question with other names, for the next times. Each one is complete, and of the same kind (to choose, or to type)
  if (!Array.isArray(alts) || (q.alts && !alts.length)) { fail(`question ${q.id}: "alts" is a list of variants`); return; }
  if (new Set([q].concat(alts).map((v) => v && v.ask)).size !== alts.length + 1) fail(`question ${q.id}: two of its variants have the same text`);
  [q].concat(alts).forEach((v, k) => {
    const L = `question ${q.id}` + (k ? `, variant ${k}` : ''), body = Object.assign({}, v);
    if (k) { quizAlts++; ['id', 'of', 'alts'].forEach((x) => { if (x in v) fail(`${L}: "${x}" belongs to the question itself`); }); if (!v.choose !== !q.choose) fail(`${L}: a question to choose stays one to choose, and one to type stays one to type`); }
    if (!v.ask) { fail(`${L}: needs "ask"`); return; }
    short(v.ask, 130, `${L}: the text`);
    delete body.of; delete body.alts; if (v.choose && !v.hint) body.hint = '-';          // (without a hint of its own the Hint button says what the command does)
    checkTaskBody(body, L);
    if (v.choose) { if (v.choose.length !== 3) fail(`${L}: needs three answers`); return; }
    // whoever is asked knows this command, but not yet what comes in later levels
    const words = (v.cmds || [v.cmd]).flatMap((c) => cmdWords(c));
    words.forEach((w) => { if (!knownCmds.has(w)) fail(`${L}: "${w}" is not a command in knowledge`); else if (w in cmdLevel && cmdLevel[w] > li) fail(`${L}: "${w}" is only taught in level ${cmdLevel[w] + 1}`); });
    if (!words.includes(of) && !(v.cmds || [v.cmd]).join(' ').includes(of)) fail(`${L}: its command does not use "${of}"`);
  });
});
// a question with answers out of a lesson is asked again in the Sandbox, where nobody sees the lesson: one that points back at it has to say so
BLOCKS.forEach((b) => b.lessons.forEach((ls) => ls.tasks.forEach((t) => { if (t.choose && !t.here && /\b(this|the same) (pipe|loop|line|script|command)\b|^You did it|\bno good here|\bnot help here|^In the answer there is/i.test(t.ask)) fail(`task ${t.id}: the question points back at its lesson - give it "here": true, or say what it is about`); })));
// a year that a check wants must come from the step itself: one that comes from the clock of the computer is wrong after New Year's Eve
BLOCKS.forEach((b) => b.lessons.flatMap((ls) => ls.tasks.map((t) => [t.id, t.check, Object.assign({}, t, { check: 0 }), ls.start])).concat((b.challenges || []).map((c) => [c.id, [c.end, c.also], Object.assign({}, c, { end: 0, also: 0 })])).forEach(([id, check, ...rest]) => {
  (JSON.stringify(check || '').match(/20\d\d/g) || []).forEach((y) => { if (!JSON.stringify(rest).includes(y)) fail(`${id}: its check wants the year ${y}, but nothing in the step says so - next year it cannot be done`); });
}));
// what the quest teaches can be asked (looking things up and tidying the screen need no question)
Object.keys(cmdLevel).concat('|', '$').filter((c) => !['man', 'clear', 'help', 'id'].includes(c)).forEach((c) => { if (!quizOf[c]) fail(`quiz: no question about "${c}"`); });

// --- free-play tips for the Sandbox (what Greppo suggests after a command) ---
const TIP_KEYS_EXTRA = new Set(['_', 'pipe', 'set']);          // fallback, any pipe, name=value
// commands that live outside `knowledge`: the project commands and the Sandbox toys the engine has (SANDBOX_CMDS in index.html)
const SANDBOX_WORDS = new Set(['projects', 'build']);
{
  const m = readFileSync(resolve(root, 'index.html'), 'utf8').match(/var SANDBOX_CMDS=NP\(\{([^}]*)\}\)/);
  if (!m) fail('index.html: the list of Sandbox commands (SANDBOX_CMDS) was not found');
  else m[1].split(',').forEach((kv) => { const k = kv.split(':')[0].trim(); if (/^[a-z]+$/.test(k)) SANDBOX_WORDS.add(k); });
}
const TIP_HOLDERS = ['{file}', '{dir}', '{var}'];
let tipCount = 0;
if (G.tips) {
  if (typeof G.tips !== 'object' || Array.isArray(G.tips)) fail('tips must be an object keyed by command');
  else {
    Object.keys(G.tips).forEach((key) => {
      if (!TIP_KEYS_EXTRA.has(key) && !knownCmds.has(key)) fail(`tips: "${key}" is not a command in knowledge`);
      const list = G.tips[key];
      if (!Array.isArray(list) || !list.length) { fail(`tips "${key}": needs a non-empty list`); return; }
      list.forEach((t, i) => {
        tipCount++;
        const L = `tip ${key}[${i}]`;
        if (!t || typeof t.say !== 'string' || !t.say.trim()) { fail(`${L}: needs a "say" sentence`); return; }
        if (t.say.length > 110) fail(`${L}: "say" is too long for the speech bubble (${t.say.length} > 110 letters)`);
        Object.keys(t).forEach((k) => { if (!['say', 'try', 'from'].includes(k)) fail(`${L}: unknown key "${k}"`); });
        if (t.from !== undefined && levelIndex(t.from) < 0) fail(`${L}: "from" names an unknown level "${t.from}"`);
        if (t.try === undefined) return;
        if (typeof t.try !== 'string' || !t.try.trim()) { fail(`${L}: "try" must be a command`); return; }
        (t.try.match(/\{\w*\}/g) || []).forEach((ph) => { if (!TIP_HOLDERS.includes(ph)) fail(`${L}: unknown placeholder ${ph} (use {file}, {dir} or {var})`); });
        if (t.try.includes('{var}') && key !== 'set') fail(`${L}: {var} is only known in tips for "set"`);
        if (/\{(file|dir)\}/.test(t.try) && TIP_KEYS_EXTRA.has(key)) fail(`${L}: {file} / {dir} are not known after "${key}"`);
        t.try.split('|').forEach((stage) => {
          const tok = stage.trim().split(/\s+/)[0];
          if (!tok || /^[A-Za-z_]\w*=/.test(tok)) return;
          if (!knownCmds.has(tok) && !SANDBOX_WORDS.has(tok)) fail(`${L}: "${tok}" is not a command`);
        });
        // the child's world is saved: a tip must never suggest destroying what they made
        if (/(^|\|)\s*rm\b/.test(t.try) || /(^|[^>])>(?!>)/.test(t.try)) fail(`${L}: a tip must not delete or overwrite (no rm; use >> instead of >)`);
      });
    });
    if (!Array.isArray(G.tips._) || !G.tips._.some((t) => t && (!t.try || !t.try.includes('{')))) fail('tips: "_" needs a tip without placeholders (the fallback)');
    // every command the quest teaches has a tip, so free play keeps teaching at every level
    Object.keys(cmdLevel).forEach((c) => { if (!G.tips[c]) fail(`tips: no tip for "${c}" (taught in level ${cmdLevel[c] + 1})`); });
    Object.keys(blockCmds).filter((c) => knownCmds.has(c) && !['help', 'clear', 'man'].includes(c)).forEach((c) => { if (!G.tips[c]) fail(`tips: no tip for "${c}" (taught in a block)`); });
  }
}

// "try" of a command: what Greppo suggests when the child hardly ever uses it. The same rules as for a tip: only this command and what comes before it, and nothing gets lost.
(G.knowledge || []).forEach((k) => {
  const L = `knowledge "${k.cmd}"`;
  Object.keys(k).forEach((x) => { if (!['cmd', 'sum', 'try'].includes(x)) fail(`${L}: unknown key "${x}"`); });
  if (k.try === undefined) return;
  (k.try.match(/\{\w*\}/g) || []).forEach((ph) => { if (!['{file}', '{dir}'].includes(ph)) fail(`${L}: unknown placeholder ${ph} in try (use {file} or {dir})`); });
  if (!cmdWords(k.try).includes(k.cmd)) fail(`${L}: its try does not use the command`);
  cmdWords(k.try).forEach((w) => { if (!knownCmds.has(w)) fail(`${L}: try: "${w}" is not a command in knowledge`); });
  if (/(^|\|)\s*rm\b/.test(k.try) || /(^|[^>])>(?!>)/.test(k.try)) fail(`${L}: try must not delete or overwrite (no rm; use >> instead of >)`);
});

// --- every command a level uses must be in the knowledge base (help, Tab and man read it) ---
G.levels.forEach((lv) => lv.lessons.forEach((ls) => ls.tasks.forEach((t) => [t].concat(t.alts || []).forEach((v) => {
  String(v.cmd || '').split('|').forEach((stage) => {
    const tok = stage.trim().split(/\s+/)[0];
    if (tok && !tok.includes('=') && !knownCmds.has(tok)) fail(`task ${t.id}: "${tok}" is used but missing from knowledge in meta.json`);
  });
}))));

// --- reward puzzle: one piece per level ---
if (G.puzzle) {
  const z = G.puzzle;
  if (!(Number.isInteger(z.cols) && z.cols > 0 && Number.isInteger(z.rows) && z.rows > 0)) fail('puzzle: cols and rows must be positive whole numbers');
  if (!(z.w > 0 && z.h > 0)) fail('puzzle: the picture needs a viewBox size');
  if (typeof z.art !== 'string' || z.art.length < 50) fail('puzzle: the picture is empty (content/puzzle.json needs "palette" and "pixels")');
  else {
    // the picture is pixel art: a backdrop and rows of square pixels, nothing with a soft edge
    const odd = [...new Set((z.art.match(/<[a-zA-Z][\w:-]*/g) || []).map((t) => t.slice(1)))].filter((t) => !['g', 'rect', 'path'].includes(t));
    if (odd.length) fail(`puzzle: the picture is pixel art - only <g>, <rect> and <path> belong in it (found <${odd.join('>, <')}>)`);
    if (!/shape-rendering="crispEdges"/.test(z.art)) fail('puzzle: the picture must be drawn with shape-rendering="crispEdges" (square pixels, no soft edges)');
    const bad = (z.art.match(/\sd="[^"]*"/g) || []).find((d) => !/^\sd="(?:[Mm]-?\d+(?:\.5)? -?\d+(?:\.5)?h\d+)+"$/.test(d));
    if (bad) fail('puzzle: the picture is pixel art - a path holds rows of pixels only ("M x y h n"), found ' + bad.trim().slice(0, 50));
    if ((z.art.match(/<path\b/g) || []).length < 8) fail('puzzle: the picture has fewer than 8 colours - is it really there?');
  }
  if (/<script|javascript:|\son\w+\s*=/i.test(z.art || '')) fail('puzzle: the picture must not contain scripts');
  if (!Array.isArray(z.cells)) fail('puzzle: cells must be a list');
  else {
    if (z.cells.length !== G.levels.length) fail(`puzzle: ${z.cells.length} pieces but ${G.levels.length} levels — every level wins exactly one piece`);
    if (z.cells.length !== z.cols * z.rows) fail(`puzzle: ${z.cells.length} pieces do not fill a ${z.cols}x${z.rows} grid`);
    const seen = new Set();
    z.cells.forEach((c) => {
      if (!Number.isInteger(c) || c < 0 || c >= z.cols * z.rows) fail(`puzzle: cell ${c} is outside the grid`);
      else if (seen.has(c)) fail(`puzzle: cell ${c} is used twice`);
      seen.add(c);
    });
  }
}

// --- the world map: a pixel picture, a place for every level, the lands under fog, the trail ---
let placeCount = 0;
if (!G.map) fail('map: content/map.json is missing from the build');
else {
  const M = G.map, HEX = /^#[0-9a-f]{6}$/i, ABC = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const int = (v) => Number.isInteger(v);
  if (typeof M.title !== 'string' || !M.title.trim()) fail('map: needs a title');
  if (!(int(M.w) && int(M.h) && M.w >= 64 && M.h >= 64 && M.w <= 512 && M.h <= 512)) fail('map: w and h are whole numbers of pixels, 64 to 512');
  if (!(int(M.cell) && M.cell >= 2 && M.w % M.cell === 0 && M.h % M.cell === 0)) fail('map: cell (the size of one piece of fog) must be a whole number, 2 or more, that divides w and h');
  const pal = M.palette && typeof M.palette === 'object' ? M.palette : {};
  if (!Object.keys(pal).length) fail('map: needs a palette');
  Object.keys(pal).forEach((k) => { if (k.length !== 1 || k === '.' || k === ' ') fail(`map: palette key "${k}" must be one character (not a dot or a space)`); else if (!HEX.test(pal[k])) fail(`map: palette colour ${k} must look like #a1b2c3`); });
  if (!(Array.isArray(M.fog) && M.fog.length === 4 && M.fog.every((c) => HEX.test(c)))) fail('map: fog must be four colours (the fog, its lighter puffs, its darker hollows, its rim)');
  else M.fog.forEach((c) => { const k = Object.keys(pal).find((q) => String(pal[q]).toLowerCase() === c.toLowerCase()); if (k) fail(`map: the fog colour ${c} is also the palette colour "${k}" - fog must not look like a piece of the map`); });
  if (M.frame !== undefined && !(int(M.frame) && M.frame >= 0 && M.frame <= 8)) fail('map: frame is how many of the outermost pixels are never under fog (a whole number, 0 to 8)');
  const rows = (r, w, h) => Array.isArray(r) && r.length === h && r.every((x) => typeof x === 'string' && x.length === w);
  const artOk = rows(M.art, M.w, M.h);
  if (!artOk) fail(`map: art must be ${M.h} rows of ${M.w} letters`);
  else M.art.forEach((r, y) => { for (const ch of r) if (!pal[ch]) { fail(`map: art row ${y} uses "${ch}", which is not in the palette (the map has no holes)`); break; } });
  // sprites: the landmarks and the small marks
  const SP = M.sprites && typeof M.sprites === 'object' ? M.sprites : {};
  Object.keys(SP).forEach((name) => {
    const r = SP[name];
    if (!/^[a-z][a-z0-9_]*$/.test(name)) fail(`map: sprite name "${name}" must be lower-case`);
    if (!Array.isArray(r) || !r.length || r.some((x) => typeof x !== 'string' || x.length !== r[0].length || !x.length)) { fail(`map: sprite ${name} must be rows of equal length`); return; }
    if (r.length > 20 || r[0].length > 20) fail(`map: sprite ${name} is ${r[0].length}x${r.length} - a landmark is 20x20 at most`);
    r.forEach((x) => { for (const ch of x) if (ch !== '.' && !pal[ch]) { fail(`map: sprite ${name} uses "${ch}", which is not in the palette`); break; } });
    if (!r.some((x) => /[^.]/.test(x))) fail(`map: sprite ${name} is empty`);
  });
  ['flag', 'piece', 'pin', 'q', 'star'].forEach((n) => { if (!SP[n]) fail(`map: the mark "${n}" is missing from sprites (the engine draws it)`); });
  // places: one for every level, in the order of the journey
  const places = Array.isArray(M.places) ? M.places : [];
  placeCount = places.length;
  if (places.length !== G.levels.length) fail(`map: ${places.length} places but ${G.levels.length} levels - every level is a place on the map`);
  if (places.length > ABC.length) fail('map: too many places for the lands grid');
  places.forEach((p, i) => {
    const where = `map: place ${i + 1}`;
    if (!p || typeof p !== 'object') { fail(`${where} must be an object`); return; }
    Object.keys(p).forEach((k) => { if (!['level', 'x', 'y', 'sprite'].includes(k)) fail(`${where}: unknown key "${k}"`); });
    if (G.levels[i] && p.level !== G.levels[i].id) fail(`${where} is "${p.level}" but level ${i + 1} is "${G.levels[i].id}" - places follow the order of the levels`);
    if (!(int(p.x) && int(p.y) && p.x >= 10 && p.x <= M.w - 10 && p.y >= 18 && p.y <= M.h - 4)) fail(`${where} (${p.level}): x, y must be whole pixels well inside the picture (it is where the landmark's foot stands)`);
    if (!SP[p.sprite]) fail(`${where} (${p.level}): its landmark "${p.sprite}" is not in sprites`);
    places.slice(0, i).forEach((q, j) => { if (q && Math.hypot(q.x - p.x, q.y - p.y) < 20) fail(`${where} (${p.level}) stands on top of place ${j + 1} (${q.level}) - keep them 20 pixels apart`); });
  });
  // lands: every cell of fog belongs to a place; a land is in one piece; a landmark stands wholly in its own land
  const CW = M.w / M.cell, CH = M.h / M.cell;
  if (!rows(M.lands, CW, CH)) fail(`map: lands must be ${CH} rows of ${CW} letters (one for every ${M.cell}x${M.cell} pixels)`);
  else if (places.length && places.length <= ABC.length) {
    const at = (cx, cy) => ABC.indexOf(M.lands[cy][cx]);
    const size = places.map(() => 0);
    let badLetter = '';
    for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
      const ch = M.lands[cy][cx], li = ABC.indexOf(ch);
      if (ch === '.') continue;
      if (li < 0 || li >= places.length) badLetter = badLetter || ch; else size[li]++;
    }
    if (badLetter) fail(`map: lands uses "${badLetter}", which is no place (a is the first place, b the second...; a dot is never under fog)`);
    places.forEach((p, i) => {
      if (!p || !int(p.x) || !int(p.y)) return;
      if (size[i] < 24) fail(`map: the land of place ${i + 1} (${p.level}) has only ${size[i]} cells - too small to be seen when its fog lifts`);
      // one piece
      let start = -1;
      for (let k = 0; k < CW * CH && start < 0; k++) if (at(k % CW, Math.floor(k / CW)) === i) start = k;
      if (start >= 0) {
        const seen = new Set([start]), todo = [start];
        while (todo.length) { const k = todo.pop(), x = k % CW, y = Math.floor(k / CW); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const nx = x + dx, ny = y + dy, nk = ny * CW + nx; if (nx >= 0 && ny >= 0 && nx < CW && ny < CH && !seen.has(nk) && at(nx, ny) === i) { seen.add(nk); todo.push(nk); } }); }
        if (seen.size !== size[i]) fail(`map: the land of place ${i + 1} (${p.level}) is in ${size[i] - seen.size > 0 ? 'more than one piece' : 'pieces'} - a land is one connected area`);
      }
      // the landmark (a box of up to 16x16 above the foot) lies in its own land: seen whole when reached, hidden whole before
      const r = SP[p.sprite]; if (!r) return;
      const w = r[0].length, h = r.length, x0 = p.x - Math.floor(w / 2), y0 = p.y - h + 1, wrong = new Set();
      for (let y = y0; y <= p.y; y++) for (let x = x0; x < x0 + w; x++) {
        if (r[y - y0][x - x0] === '.') continue;
        const cx = Math.floor(x / M.cell), cy = Math.floor(y / M.cell);
        if (cx < 0 || cy < 0 || cx >= CW || cy >= CH) { wrong.add('outside the picture'); continue; }
        const li = at(cx, cy);
        if (li !== i) wrong.add(li < 0 ? 'the frame (never under fog)' : `the land of place ${li + 1}`);
      }
      if (wrong.size) fail(`map: the landmark of place ${i + 1} (${p.level}) reaches into ${[...wrong].join(' and ')} - it must stand wholly in its own land, or the fog would cut it`);
      // ...and not in the ragged edge of the fog: where an earlier land is already open, every other pixel of the
      // half-cell beside it shows the map - a landmark there would peek out before its time
      const peek = new Set(), half = M.cell / 2;
      for (let y = y0; y <= p.y; y++) for (let x = x0; x < x0 + w; x++) {
        if (r[y - y0][x - x0] === '.' || (x + y) % 2) continue;
        const cx = Math.floor(x / M.cell), cy = Math.floor(y / M.cell), lx = x % M.cell, ly = y % M.cell;
        if (cx < 0 || cy < 0 || cx >= CW || cy >= CH) continue;
        [[1, 0, lx >= half], [-1, 0, lx < half], [0, 1, ly >= half], [0, -1, ly < half]].forEach(([dx, dy, near]) => {
          const nx = cx + dx, ny = cy + dy; if (!near || nx < 0 || ny < 0 || nx >= CW || ny >= CH) return;
          const n = at(nx, ny); if (n >= 0 && n < i) peek.add(n + 1);
        });
      }
      if (peek.size) fail(`map: the landmark of place ${i + 1} (${p.level}) touches the edge of the land of place ${[...peek].join(', ')} - it would peek through the fog before its level is reached; move it a few pixels in`);
    });
  }
  // the trail: one stretch between each two places, from the one to the other
  if (!Array.isArray(M.trail) || M.trail.length !== Math.max(0, places.length - 1)) fail(`map: trail needs ${Math.max(0, places.length - 1)} stretches (one between each two places)`);
  else M.trail.forEach((t, i) => {
    const where = `map: trail ${i + 1} (${places[i] && places[i].level} to ${places[i + 1] && places[i + 1].level})`;
    if (typeof t !== 'string' || !/^\d+,\d+( \d+,\d+)+$/.test(t)) { fail(`${where} must be steps written "x,y x,y ..."`); return; }
    const pts = t.split(' ').map((q) => q.split(',').map(Number));
    if (pts.some(([x, y]) => x >= M.w || y >= M.h)) fail(`${where} leaves the picture`);
    const a = places[i], b = places[i + 1];
    if (a && b && (Math.hypot(pts[0][0] - a.x, pts[0][1] - a.y) > 16 || Math.hypot(pts[pts.length - 1][0] - b.x, pts[pts.length - 1][1] - b.y) > 16)) fail(`${where} must start beside the first place and end beside the second`);
    for (let k = 1; k < pts.length; k++) if (Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) > 8) { fail(`${where} has a jump (two steps more than 8 pixels apart)`); break; }
  });
}

// --- the pixel letters of the certificate ---
let glyphCount = 0;
if (!G.font) fail('font: content/font.json is missing from the build');
else {
  const F = G.font;
  if (!(Number.isInteger(F.w) && Number.isInteger(F.h) && F.w >= 3 && F.h >= 5 && F.w <= 8 && F.h <= 10)) fail('font: w and h are the dots of a letter (3-8 wide, 5-10 high)');
  const GL = F.glyphs && typeof F.glyphs === 'object' ? F.glyphs : {};
  glyphCount = Object.keys(GL).length;
  Object.keys(GL).forEach((ch) => {
    const r = GL[ch];
    if ([...ch].length !== 1) fail(`font: the glyph key ${JSON.stringify(ch)} must be one character`);
    if (ch !== ch.toUpperCase()) fail(`font: ${JSON.stringify(ch)} is a small letter - the font has capitals only (small letters are set in capitals)`);
    if (!Array.isArray(r) || r.length !== F.h || r.some((x) => typeof x !== 'string' || x.length !== F.w || /[^#.]/.test(x))) { fail(`font: the glyph ${JSON.stringify(ch)} must be ${F.h} rows of ${F.w} dots ("#" ink, "." paper)`); return; }
    if (ch !== ' ' && !r.some((x) => x.includes('#'))) fail(`font: the glyph ${JSON.stringify(ch)} is empty`);
  });
  // what the certificate needs to say its own words
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,!?-:\'/>\u2605') if (!GL[ch]) fail(`font: the glyph ${JSON.stringify(ch)} is missing (the certificate uses it)`);
}

// --- the cave scene: pixel sprites, what a file looks like, a look per stage, colours per level ---
let spriteCount = 0, actCount = 0, soundCount = 0;
if (!G.scene) fail('scene: content/scene.json is missing from the build');
else {
  const S = G.scene;
  const HEX = /^#[0-9a-f]{6}$/i;
  const pal = S.palette && typeof S.palette === 'object' ? S.palette : null;
  const spr = S.sprites && typeof S.sprites === 'object' ? S.sprites : null;
  if (!pal) fail('scene: palette is missing');
  else Object.keys(pal).forEach((k) => {
    if (k.length !== 1 || k === '.') fail(`scene: palette key "${k}" must be one character (and "." is reserved for see-through)`);
    if (!HEX.test(pal[k])) fail(`scene: palette colour ${k} = "${pal[k]}" must look like #rrggbb`);
  });
  if (!spr) fail('scene: sprites are missing');
  const size = (n) => (spr && Array.isArray(spr[n]) && spr[n].length ? [String(spr[n][0]).length, spr[n].length] : null);
  if (pal && spr) {
    Object.keys(spr).forEach((name) => {
      spriteCount++;
      const rows = spr[name];
      if (!/^[a-z][a-z0-9_]*$/.test(name)) fail(`scene: sprite name "${name}" must be lower-case letters, digits and _`);
      if (!Array.isArray(rows) || !rows.length || rows.some((r) => typeof r !== 'string' || !r.length)) { fail(`scene: sprite ${name} must be a list of text rows`); return; }
      if (rows.some((r) => r.length !== rows[0].length)) fail(`scene: sprite ${name} has rows of different lengths`);
      if (rows[0].length > 16 || rows.length > 16) fail(`scene: sprite ${name} is ${rows[0].length}x${rows.length} — one tile is 16x16`);
      const bad = new Set();
      rows.forEach((r) => r.split('').forEach((ch) => { if (ch !== '.' && !(ch in pal)) bad.add(ch); }));
      if (bad.size) fail(`scene: sprite ${name} uses colour letters that are not in the palette: ${[...bad].join(' ')}`);
      if (!rows.some((r) => /[^.]/.test(r))) fail(`scene: sprite ${name} is completely see-through`);
    });
    // sprites the engine draws by name
    ['hero', 'hero_walk', 'hero_blink', 'hero_happy', 'hero_huh', 'egg', 'egg_crack', 'egg_peek', 'pick1', 'pick2', 'paper', 'scroll', 'crate', 'lock',
      'i_huh', 'i_bang', 'i_star', 'i_read', 'i_write', 'i_pin', 'i_map', 'i_lock', 'i_magic', 'i_dots',
      'map', 'magnifier', 'scissors', 'lantern', 'quill', 'padlock', 'critter', 'pc', 'pc_on'].forEach((n) => { if (!size(n)) fail(`scene: the engine needs a sprite called "${n}"`); });
    // every pose must be the size of its base, or the gear would slip
    [['hero', ['hero_walk', 'hero_blink', 'hero_happy', 'hero_huh']], ['egg', ['egg_crack', 'egg_peek']]].forEach(([base, poses]) => {
      const b = size(base);
      poses.forEach((n) => { const z = size(n); if (b && z && (z[0] !== b[0] || z[1] !== b[1])) fail(`scene: sprite ${n} must be the same size as ${base} (${b[0]}x${b[1]})`); });
    });
    const thingWords = {};
    if (!Array.isArray(S.things)) fail('scene: things must be a list of name rules');
    else S.things.forEach((r, i) => {
      const where = `scene: things[${i}]`;
      if (!r || !size(r.sprite)) { fail(`${where} points at a sprite that does not exist: "${r && r.sprite}"`); return; }
      const has = r.has || [], ext = r.ext || [], word = r.word || [];
      Object.keys(r).forEach((k) => { if (!['word', 'has', 'ext', 'sprite', 'full'].includes(k)) fail(`${where}: unknown key "${k}" (known: word, has, ext, sprite, full)`); });
      if (r.full !== undefined && !size(r.full)) fail(`${where}: "full" (the look once something is written into the file) points at a sprite that does not exist: "${r.full}"`);
      if (!Array.isArray(has) || !Array.isArray(ext) || !Array.isArray(word) || !(has.length + ext.length + word.length)) fail(`${where} needs "word", "has" and/or "ext" (lists of text)`);
      else {
        has.concat(ext).forEach((w) => { if (typeof w !== 'string' || !w || w !== w.toLowerCase() || /\s/.test(w)) fail(`${where}: "${w}" must be lower-case text without spaces (file names are compared in lower case)`); });
        // a "word" is compared with the whole words of a file name (my-lamp.txt has the words my, lamp, txt), so it can only be letters
        word.forEach((w) => { if (typeof w !== 'string' || !/^[a-z]+$/.test(w)) fail(`${where}: word "${w}" must be lower-case letters only`); else if (thingWords[w] !== undefined) fail(`${where}: the word "${w}" already belongs to things[${thingWords[w]}] — the first rule wins, so this one would never be used`); else thingWords[w] = i; });
        ext.forEach((w) => { if (typeof w === 'string' && w[0] !== '.') fail(`${where}: ext "${w}" must start with a dot`); });
      }
    });
    if (!Array.isArray(S.stages)) fail('scene: stages must be a list');
    else {
      if (S.stages.length !== G.stageNames.length) fail(`scene: ${S.stages.length} stage looks but ${G.stageNames.length} stage names — every pet stage needs its own look`);
      S.stages.forEach((st, i) => {
        const where = `scene: stages[${i}] (${G.stageNames[i] || '?'})`;
        if (!st || !size(st.base)) { fail(`${where} needs a base sprite that exists`); return; }
        if (st.gear !== undefined && !Array.isArray(st.gear)) fail(`${where}: gear must be a list`);
        (Array.isArray(st.gear) ? st.gear : []).forEach((g) => {
          if (!Array.isArray(g) || !size(g[0])) fail(`${where}: gear "${g && g[0]}" is not a sprite`);
          else if (!Number.isInteger(g[1]) || !Number.isInteger(g[2])) fail(`${where}: gear ${g[0]} needs whole-number x and y offsets`);
          else if (g.length > 3 && g[3] !== 'back') fail(`${where}: gear ${g[0]} — the only layer word is "back"`);
        });
      });
    }
    const biome = (b, where) => ['floor', 'rock', 'face', 'ore'].forEach((k) => { if (!b || !HEX.test(b[k] || '')) fail(`${where} needs a #rrggbb colour for "${k}"`); });
    if (!Array.isArray(S.biomes)) fail('scene: biomes must be a list');
    else {
      if (S.biomes.length !== G.levels.length) fail(`scene: ${S.biomes.length} cave colour sets but ${G.levels.length} levels — every level has its own cave`);
      S.biomes.forEach((b, i) => biome(b, `scene: biomes[${i}]`));
    }
    biome(S.sandbox, 'scene: sandbox');
    // --- sounds: the short sounds of the actions. A sound is a few voices [wave, from Hz, to Hz, start s, length s, loudness]
    //     and, if wanted, a seventh number: how much of the length is held before it fades (0 - 0.9).
    //     Every sound the engine plays by name (scSnd('...') in index.html) must have a recipe, and every recipe must be played. ---
    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    const played = new Set();
    (html.match(/\bscSnd\(([^;]*?)\)[;,}]/g) || []).forEach((call) => { (call.match(/[(?:]\s*'[a-z]+'/g) || []).forEach((m) => played.add(m.replace(/^[(?:]\s*'/, '').slice(0, -1))); });
    const SND = S.sounds;
    if (!SND || typeof SND !== 'object' || Array.isArray(SND)) fail('scene: sounds must be a table of name -> voices');
    else {
      Object.keys(SND).forEach((name) => {
        const where = `scene: sounds.${name}`, v = SND[name];
        soundCount++;
        if (!/^[a-z]+$/.test(name)) fail(`${where}: a sound name is lower-case letters`);
        if (!Array.isArray(v) || !v.length || v.length > 8) { fail(`${where} must be a list of 1-8 voices`); return; }
        let end = 0;
        v.forEach((q, qi) => {
          if (!Array.isArray(q) || q.length < 6 || q.length > 7) { fail(`${where}[${qi}] must be [wave, from, to, start, length, loudness] (and, if wanted, how much of it is held)`); return; }
          const [wave, f0, f1, t0, dur, vol, hold] = q;
          if (!['sine', 'square', 'triangle', 'sawtooth', 'noise'].includes(wave)) fail(`${where}[${qi}]: "${wave}" is not a wave (sine, square, triangle, sawtooth, noise)`);
          if (![f0, f1, t0, dur, vol].every((x) => typeof x === 'number' && isFinite(x))) { fail(`${where}[${qi}]: the five numbers must be numbers`); return; }
          if (f0 < 20 || f0 > 8000 || f1 < 20 || f1 > 8000) fail(`${where}[${qi}]: pitches must be between 20 and 8000 Hz`);
          if (t0 < 0 || dur < 0.01 || dur > 1) fail(`${where}[${qi}]: a voice starts at 0 or later and lasts 0.01-1 s`);
          if (vol <= 0 || vol > 0.25) fail(`${where}[${qi}]: loudness must be above 0 and at most 0.25 (these are small sounds)`);
          if (q.length === 7 && !(typeof hold === 'number' && hold >= 0 && hold <= 0.9)) fail(`${where}[${qi}]: the held part must be a number from 0 to 0.9`);
          end = Math.max(end, t0 + dur);
          // voices that sound together add up: keep the sum small too
          const together = v.filter((o) => Array.isArray(o) && typeof o[3] === 'number' && typeof o[4] === 'number' && o[3] <= t0 && t0 < o[3] + o[4]).reduce((n, o) => n + (typeof o[5] === 'number' ? o[5] : 0), 0);
          if (together > 0.4) fail(`${where}[${qi}]: the voices that sound together here add up to ${together.toFixed(2)} — 0.4 at most`);
        });
        if (end > 1.2) fail(`${where} lasts ${end.toFixed(2)} s — a sound of an action is short (1.2 s at most)`);
        if (!played.has(name)) fail(`${where} is never played by the engine`);
      });
      played.forEach((name) => { if (!Object.prototype.hasOwnProperty.call(SND, name)) fail(`scene: the engine plays the sound "${name}", which has no recipe in sounds`); });
    }
    // --- acts: what the cave shows for a command. The names on the right are the actions the engine has
    //     (SC_FX in index.html); "how" picks a variant of an action where it has several. ---
    const FX = { light: null, sign: null, here: null, map: null, pipe: null, search: null, scan: null, say: null, card: null, calendar: null, gauge: null, inspect: null, weigh: null, zap: null, shelf: null,
      trail: null, bounce: null, fetch: null, wake: null, loop: null, book: null, sweep: null, dance: null, visitor: null, rainbow: null, sparkle: null, crystal: null, wave: null, guard: null, board: null, verdict: null, nap: null,
      sheet: ['read', 'top', 'bottom', 'number', 'count', 'sort', 'uniq', 'mirror', 'swap', 'cut', 'search', 'plain'], change: ['in', 'out', 'dig', 'copy'], tell: ['me', 'time', 'where', 'keep'], crew: ['list', 'busy'] };
    // the list above must be the engine's own: read the names out of index.html and compare
    const engineFx = [...new Set((html.match(/\bSC_FX\.([a-z]+)=function/g) || []).map((m) => m.slice(6, -9)))].sort();
    if (engineFx.join(' ') !== Object.keys(FX).sort().join(' ')) fail(`scene: the validator's list of cave actions is out of step with index.html (engine: ${engineFx.join(' ')})`);
    const A = S.acts;
    if (!A || typeof A !== 'object' || Array.isArray(A)) fail('scene: acts must be a table of command -> action');
    else {
      Object.keys(A).forEach((cmd) => {
        actCount++;
        const where = `scene: acts.${cmd}`, a = A[cmd];
        if (typeof a === 'string') { if (!A[a] || typeof A[a] !== 'object') fail(`${where} says "same as ${a}", but ${a} has no action of its own`); return; }
        if (!a || typeof a !== 'object' || Array.isArray(a)) { fail(`${where} must be an action {"fx": ...} or the name of another command`); return; }
        Object.keys(a).forEach((k) => { if (!['fx', 'how', 'prop', 'file', 'toy', 'title'].includes(k)) fail(`${where}: unknown key "${k}" (known: fx, how, prop, file, toy, title)`); });
        if (!Object.prototype.hasOwnProperty.call(FX, a.fx)) { fail(`${where}: "${a.fx}" is not an action the cave has (${Object.keys(FX).join(', ')})`); return; }
        const hows = FX[a.fx];
        if (hows && !hows.includes(a.how)) fail(`${where}: the ${a.fx} action needs "how" to be one of ${hows.join(', ')} (got "${a.how}")`);
        if (!hows && a.how !== undefined) fail(`${where}: the ${a.fx} action has no variants, so "how" means nothing here`);
        if (a.prop !== undefined && !size(a.prop)) fail(`${where}: prop "${a.prop}" is not a sprite`);
        if (a.file !== undefined && (!Number.isInteger(a.file) || a.fx !== 'sheet')) fail(`${where}: "file" (which word of the command is the file) is a whole number and only for the sheet action`);
        if (a.title !== undefined && (typeof a.title !== 'string' || !a.title || a.title.length > 24)) fail(`${where}: "title" (what stands over the board) is a short text`);
        if (a.toy !== undefined && a.toy !== true) fail(`${where}: "toy" can only be true (a Sandbox toy)`);
      });
      // every command the game teaches must do something in the cave; so must a pipe and name=value
      G.knowledge.map((k) => k.cmd).concat(['pipe', 'set']).forEach((cmd) => { if (!Object.prototype.hasOwnProperty.call(A, cmd)) fail(`scene: acts has nothing for "${cmd}" — every command needs an action in the cave`); });
      // ... and so must every program and every command of the real terminal
      const mute = Object.keys(SH.C).concat(Object.keys(SH.B)).filter((cmd) => !Object.prototype.hasOwnProperty.call(A, cmd));
      if (mute.length) fail(`scene: acts has nothing for these commands of the real terminal: ${mute.join(' ')}`);
    }
  }
}

const levelCount = G.levels.length;
const taskCount = G.levels.reduce((n, lv) => n + lv.lessons.reduce((m, ls) => m + ls.tasks.length, 0), 0);
const variantCount = G.levels.reduce((n, lv) => n + lv.lessons.reduce((m, ls) => m + ls.tasks.reduce((a, t) => a + (t.alts ? t.alts.length : 0), 0), 0), 0);

if (errs.length) {
  console.error(`❌ content validation failed (${errs.length}):`);
  errs.forEach((e) => console.error('   - ' + e));
  process.exit(1);
}
console.log(`✅ content OK: ${levelCount} levels, ${taskCount} tasks, ${variantCount} variants, ${articleCount} articles, ${G.roadmap.length} regions, ${G.stageNames.length} stages, ${projectCount} projects (${projectSteps} steps), ${BLOCKS.length} ${BLOCKS.length === 1 ? 'block' : 'blocks'} (${blockLessons} lessons, ${blockSteps} steps), ${challengeCount} challenges, ${QUIZ.length} questions for the Sandbox (${quizAlts} variants), ${tipCount} tips${G.puzzle ? `, ${G.puzzle.cells.length}-piece puzzle` : ''}${G.scene ? `, ${spriteCount} sprites, ${actCount} cave actions, ${soundCount} sounds, a map of ${placeCount} places, ${glyphCount} pixel letters` : ''}`);
