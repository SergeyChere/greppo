/*
 * Integration tests for Greppo (headless Chromium via Playwright).
 *
 * Drives the real page the way a child would — typing commands, pressing the
 * buttons — and asserts the engine behaves. Run with: npm test
 * (requires: npm ci && npx playwright install chromium)
 */
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const URL = 'file://' + resolve(here, '..', 'index.html');

const WORDS = ['ROBOT','LINUX','PILOT','SCOUT','ORDER','MAGIC','LASER','RIVER','CLOUD','POWER','BADGE','DEPTH','MOTOR','PANEL','RADIO','SPELL'];

let passed = 0;
const failures = [];
function ok(cond, msg) { if (cond) { passed++; } else { failures.push(msg); console.error('  ✗ ' + msg); } }
function section(name) { console.log('\n# ' + name); }

// Ignore the sandbox's font-CDN network error; fail on anything else.
const pageErrors = [];

// The page only asks the network for a web font. Tests never need it, so block
// it: the suite then runs the same with or without internet access.
async function hermetic(ctx) { await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort()); }

/* opts.keepArticle — leave a lesson's mini-article open for the test to inspect.
   opts.keep        — seed the save once, so progress made during the test
                      survives a reload (by default the seed is re-applied on
                      every navigation).
   opts.context     — options for browser.newContext (viewport, touch, …).
   opts.query       — text added to the URL, e.g. '?tap=1'. */
async function freshPage(browser, save, opts) {
  opts = opts || {};
  const ctx = await browser.newContext(opts.context || {});
  await hermetic(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL|ERR_FAILED|Failed to load resource/.test(m.text())) pageErrors.push('CONSOLE ' + m.text()); });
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
function seed(extra) {
  const found = []; for (let i = 0; i < 16; i++) found.push([]);
  return Object.assign({ name: 'Robert', user: 'robert', lvl: 0, lesson: 0, task: 0, found, mastery: {}, review: {}, muted: true, seenIntro: true, mode: 'quest', words: WORDS }, extra || {});
}
const run = (page) => async (cmd) => { await page.fill('#in', cmd); await page.press('#in', 'Enter'); await page.waitForTimeout(40); return page.evaluate(() => document.getElementById('term').innerText); };
const term = (page) => page.evaluate(() => document.getElementById('term').innerText);
// like run(), but returns only what THIS command printed (not the older lines above it)
const out = (page) => async (cmd) => { const all = await run(page)(cmd); const i = all.lastIndexOf('$ ' + cmd); return i < 0 ? all : all.slice(i + 2 + cmd.length); };
const sayText = async (page) => { await page.waitForTimeout(170); return page.evaluate(() => document.getElementById('say').innerText); };
const checkText = (page) => page.evaluate(() => document.getElementById('check').innerText);
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('greppo_web_v4')));
const hidden = (page, id) => page.evaluate((x) => document.getElementById(x).hidden, id);
const dismissArticle = async (page) => { try { if (!(await hidden(page, 'artov'))) { await page.click('#artGo'); await page.waitForTimeout(40); } } catch (e) {} };
// n finished levels (all 5 letters found), the rest untouched
const doneFound = (n) => { const f = []; for (let i = 0; i < 16; i++) f.push(i < n ? [0, 1, 2, 3, 4] : []); return f; };
// Read the command for the current task / project step from the Hint ladder
// (deterministic even when tasks are random variants) and type it.
async function hintCommand(page) {
  let say = '';
  for (let i = 0; i < 2; i++) {
    await page.click('#bHint');
    say = await sayText(page);
    if (/Hint 2 of 2:/.test(say) || /^Hint:/.test(say)) break;
  }
  const m = say.match(/type\s+(.+)$/) || say.match(/use the (\S+) command/);
  return m ? m[1].trim() : null;
}

const browser = await chromium.launch();
try {
  // ---- content loads clean ----
  section('content & boot');
  {
    const { ctx, page } = await freshPage(browser, null);
    await page.fill('#nameIn', 'Robert'); await page.click('#startBtn'); await page.waitForTimeout(250);
    const banner = await term(page);
    ok(!/Content check/.test(banner), 'no content-validation errors on load');
    ok((await page.evaluate(() => document.compatMode)) === 'CSS1Compat' && (await page.evaluate(() => !!document.doctype && document.documentElement.lang === 'en' && !!document.querySelector('head > title') && !!document.querySelector('head > meta[name="claude:search"]'))), 'the page is a complete HTML document (doctype, head, lang) and renders in standards mode');
    await ctx.close();
  }

  // ---- new region commands ----
  section('region commands');
  {
    const { ctx, page } = await freshPage(browser, seed());
    const r = run(page);
    // help marks locked commands, and a not-yet-reached command is blocked —
    // consistently in quest too
    ok(/🔒/.test(await r('help')), 'help marks locked commands (quest)');
    ok(/haven't earned/i.test(await r('whoami')), 'a not-yet-reached command is blocked in quest');
    await r('sandbox');
    ok(/library|welcome\.txt/.test(await r('ls')), 'a learned command (ls) runs');
    ok(/🔒/.test(await r('help')), 'help marks locked commands (sandbox)');
    ok(/haven't earned/i.test(await r('tr a-z A-Z library/poem.txt')), 'un-earned command (tr) is blocked in sandbox');
    ok(/haven't earned/i.test(await r('ps')), 'un-earned command (ps) is blocked in sandbox');
    await ctx.close();
  }
  {
    // a save at the last level has everything unlocked — exercise the new commands
    const found = []; for (let i = 0; i < 16; i++) found.push(i < 15 ? [0,1,2,3,4] : []);
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, lesson: 0, found }));
    const r = run(page);
    await r('sandbox');
    await r('echo gold > vault.txt'); await r('chmod -w vault.txt');
    ok(/locked/i.test(await r('rm vault.txt')), 'chmod -w locks a file against rm');
    await r('chmod +w vault.txt');
    ok(/cat|dog|bird/.test(await r('cat library/animals.txt | sort | uniq')), 'pipe cat|sort|uniq works');
    ok(/3 3 12|\b3 \b/.test(await r('cat library/animals.txt | sort | uniq | wc')), 'pipe into wc works');
    await r('pet=dragon');
    ok(/my pet is dragon/.test(await r('echo my pet is $pet')), 'variables expand ($pet)');
    ok(/greppo-pet|games/.test(await r('ps')), 'ps lists processes');
    ok(/Stopped/.test(await r('kill 77')), 'kill stops a process');
    ok(/awake/i.test(await r('ping greppo.world')), 'ping replies');
    ok(/network|page/i.test(await r('curl greppo.world')), 'curl fetches a page');
    await r('echo whoami > s.sh');
    ok(/robert/.test(await r('run s.sh')), 'run executes a script file');
    ok(/hooray/.test(await r('repeat 3 echo hooray')), 'repeat runs a command N times');
    await ctx.close();
  }

  // ---- task text is goal-only; two-level hints ----
  section('task text & hints');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, lesson: 2 })); // make.copy (cp teach)
    const label = (await page.evaluate(() => document.getElementById('check').innerText.split('\n')[0]));
    ok(/den\/bowl\.txt/.test(label), 'the data (file names) stays visible in the task text');
    ok(!/\bcp\b/.test(label) && !/which command\?/.test(label), 'the ready command is not in the task text');
    const hint = async () => { await page.click('#bHint'); await page.waitForTimeout(160); return page.evaluate(() => document.getElementById('say').innerText); };
    ok(/Hint 1 of 2[\s\S]*\bcp\b/.test(await hint()), 'hint 1 reminds the command');
    ok(/Hint 2 of 2[\s\S]*cp den\/bowl\.txt den\/bowl2\.txt/.test(await hint()), 'hint 2 gives the full command');
    await ctx.close();
  }
  {
    // the "variables" (file names and words to type) are highlighted as kw
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, lesson: 1 })); // make.write: echo food > den/bowl.txt
    const html = await page.evaluate(() => document.getElementById('check').innerHTML);
    ok(/<span class="kw">food<\/span>/.test(html), 'the word to write (food) is highlighted');
    ok(/<span class="kw">den\/bowl\.txt<\/span>/.test(html), 'the file name (den/bowl.txt) is highlighted');
    await ctx.close();
  }

  // ---- a lesson plays and awards letters; checkpoint -> word -> level up ----
  section('gameplay: checkpoint, word, level up');
  {
    const found = []; for (let i = 0; i < 16; i++) found.push(i < 6 ? [0,1,2,3,4] : []);
    found[6] = [0,1,2,3];                     // slice: last letter comes from its checkpoint
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, lesson: 4, found }));
    const r = run(page);
    // tasks may be random variants, so reveal each one's command via the Hint
    // ladder (which is deterministic) and type that.
    async function solveCurrent() {
      let say = '';
      for (let i = 0; i < 2; i++) {
        await page.click('#bHint'); await page.waitForTimeout(150);
        say = await page.evaluate(() => document.getElementById('say').innerText);
        // single-word commands reveal the answer on the first press ("Hint: use
        // the X command"); multi-word ones at "Hint 2 of 2: type …".
        if (/Hint 2 of 2: type /.test(say) || /^Hint: use the \S+ command/.test(say)) break;
      }
      const m = say.match(/Hint 2 of 2: type\s+(.+)$/) || say.match(/^Hint: use the (\S+) command/);
      if (m) await r(m[1].trim());
    }
    for (let i = 0; i < 4; i++) await solveCurrent();   // slice checkpoint has 4 tasks
    const lock = await page.evaluate(() => document.getElementById('lock').textContent);
    ok(lock.replace(/\s/g, '') === 'LASER', 'checkpoint awards the final letter (word complete)');
    await r('LASER');
    await page.waitForTimeout(250);
    ok(await page.evaluate(() => !document.getElementById('mx').hidden), 'typing the word starts the evolution animation');
    await page.evaluate(() => document.getElementById('mxGo').click());
    await page.waitForTimeout(250);
    ok(/Level 8 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'level-up advances to the next level');
    await ctx.close();
  }

  // ---- after collecting every letter, wandering must not break the word ----
  section('gameplay: word still works after wandering');
  {
    const found = []; for (let i = 0; i < 16; i++) found.push(i < 6 ? [0,1,2,3,4] : []);
    found[6] = [0,1,2,3];                     // LASER's last letter comes from the checkpoint
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, lesson: 4, found }));
    const r = run(page);
    async function solveCurrent() {
      let say = '';
      for (let i = 0; i < 2; i++) {
        await page.click('#bHint'); await page.waitForTimeout(150);
        say = await page.evaluate(() => document.getElementById('say').innerText);
        if (/Hint 2 of 2: type /.test(say) || /^Hint: use the \S+ command/.test(say)) break;
      }
      const m = say.match(/Hint 2 of 2: type\s+(.+)$/) || say.match(/^Hint: use the (\S+) command/);
      if (m) await r(m[1].trim());
    }
    for (let i = 0; i < 4; i++) await solveCurrent();   // completes the checkpoint -> word ready
    ok((await page.evaluate(() => document.getElementById('lock').textContent)).replace(/\s/g, '') === 'LASER', 'every letter collected before wandering');
    // Wander instead of typing the word: step back a lesson, open the map, close it.
    await page.click('#lprev').catch(() => {}); await page.waitForTimeout(100);
    await page.click('#bMap').catch(() => {}); await page.waitForTimeout(120);
    await page.click('#mapResume').catch(() => {}); await page.waitForTimeout(120);
    ok(/Level 7 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'still on the unfinished level after wandering (not auto-advanced)');
    // The secret word must still advance the level.
    await r('LASER'); await page.waitForTimeout(250);
    if (await page.evaluate(() => !document.getElementById('mx').hidden)) await page.evaluate(() => document.getElementById('mxGo').click());
    await page.waitForTimeout(250);
    ok(/Level 8 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'typing the secret word still levels up after wandering');
    await ctx.close();
  }

  // ---- practice mode leaves real progress untouched ----
  section('practice mode');
  {
    const found = []; for (let i = 0; i < 16; i++) found.push(i < 3 ? [0,1,2,3,4] : []);
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, lesson: 0, found }));
    await page.evaluate(() => document.getElementById('bMap').click());
    await page.waitForTimeout(80);
    ok((await page.evaluate(() => document.querySelectorAll('#mapgrid .region').length)) === 12, 'map shows 12 regions');
    ok((await page.evaluate(() => document.querySelectorAll('#mapgrid .pbtn').length)) >= 2, 'each finished level offers a Replay button');
    // jump to the FIRST finished level
    await page.evaluate(() => document.querySelectorAll('#mapgrid .pbtn')[0].click());
    await page.waitForTimeout(150);
    ok(/Level 1 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'replay enters the chosen (earlier) level');
    // hop straight to another finished level from the map (free movement)
    await page.evaluate(() => document.getElementById('bMap').click());
    await page.waitForTimeout(80);
    await page.evaluate(() => document.querySelectorAll('#mapgrid .pbtn')[1].click());
    await page.waitForTimeout(150);
    ok(/Level 2 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'can hop directly to another finished level');
    // and still return to the real current level
    await page.evaluate(() => document.getElementById('bMap').click());
    await page.waitForTimeout(80);
    await page.evaluate(() => document.getElementById('mapResume').click());
    await page.waitForTimeout(120);
    ok(/Level 4 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'resume returns to the real current level');
    await ctx.close();
  }
  {
    // revisiting a completed level keeps achievements shown, offers ◀/▶, and
    // redoing a lesson does NOT re-trigger a level-up
    const found = []; for (let i = 0; i < 16; i++) found.push(i < 3 ? [0,1,2,3,4] : []);
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, lesson: 0, found }));
    await page.evaluate(() => document.getElementById('bMap').click());
    await page.waitForTimeout(80);
    await page.evaluate(() => document.querySelectorAll('#mapgrid .pbtn')[0].click()); // revisit level 1 (nav)
    await page.waitForTimeout(150);
    ok((await page.evaluate(() => document.getElementById('lock').textContent)).replace(/\s/g, '') === 'ROBOT', 'revisited level shows its word already completed');
    ok(await page.evaluate(() => !document.getElementById('lnav').hidden), 'back/forward nav is available in a revisited level');
    const r = run(page);
    await r('pwd'); await r('ls'); await r('pwd'); // complete nav.look
    await page.waitForTimeout(150);
    ok(await page.evaluate(() => document.getElementById('mx').hidden), 'redoing a lesson does not trigger a level-up');
    ok(/Level 1 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'still inside the revisited level');
    await ctx.close();
  }

  // ---- random variants ----
  section('random task variants');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, lesson: 0 })); // seek.find has variants
    const seen = new Set();
    for (let i = 0; i < 25; i++) {
      // the seeded save is re-applied on every navigation (addInitScript),
      // and startLesson randomizes which variant it shows each load
      const labels = await page.evaluate(() => document.getElementById('check').innerText.split('\n'));
      const m = (labels[1] || '').match(/[a-z0-9\-]+\.txt/);
      if (m) seen.add(m[0]);
      await page.evaluate(() => location.reload());
      await page.waitForTimeout(160);
    }
    ok(seen.size >= 2, `recall task shows more than one target over replays (saw ${seen.size}: ${[...seen].join(', ')})`);
    await ctx.close();
  }

  // ---- hot keys ----
  section('hot keys');
  {
    const { ctx, page } = await freshPage(browser, seed());
    await page.click('#bKeys'); await page.waitForTimeout(80);
    ok(await page.evaluate(() => !document.getElementById('keysov').hidden), 'Hot keys panel opens');
    await page.click('#keysClose'); await page.waitForTimeout(60);
    const r = run(page);
    await r('pwd'); await r('ls');
    await page.focus('#in'); await page.keyboard.press('Control+l'); await page.waitForTimeout(60);
    ok(/screen cleared/.test((await term(page)).trim()), 'Ctrl+L clears the screen');
    await page.fill('#in', 'junk'); await page.keyboard.press('Escape'); await page.waitForTimeout(40);
    ok((await page.evaluate(() => document.getElementById('in').value)) === '', 'Esc erases the line');
    await ctx.close();
  }

  // ---- a folder command can't satisfy a "make a file" task (and vice versa) ----
  section('file vs folder type');
  {
    const mk = () => freshPage(browser, seed({ lvl: 1, lesson: 0 })); // make.create: mkdir den, touch den/bowl.txt
    const done = (page) => page.evaluate(() => (document.getElementById('check').innerText.match(/\[x\]/g) || []).length);
    // wrong tool for a "make a folder" task
    let { ctx, page } = await mk();
    await run(page)('touch den');
    ok((await done(page)) === 0, 'touch does not complete a make-a-folder task');
    await ctx.close();
    // right tool advances; then wrong tool for the "make a file" task (no crash)
    ({ ctx, page } = await mk());
    await run(page)('mkdir den');
    ok((await done(page)) === 1, 'mkdir completes the make-a-folder task');
    await run(page)('mkdir den/bowl.txt');
    ok((await done(page)) === 1, 'mkdir does not complete a make-a-file task (no crash)');
    await ctx.close();
    // the correct file command completes the file task
    ({ ctx, page } = await mk());
    await run(page)('mkdir den');
    await run(page)('touch den/bowl.txt');
    ok((await done(page)) === 2, 'touch completes the make-a-file task');
    await ctx.close();
  }

  // ---- move back/forward through finished lessons within a level ----
  section('in-level lesson review');
  {
    const found = []; for (let i = 0; i < 16; i++) found.push([]); found[1] = [0, 1];
    const seenArt = { 'make.create': 1, 'make.write': 1, 'make.copy': 1 };
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, lesson: 2, lessonMax: 2, found, seenArt })); // make, on lesson 3 of 5
    const lesson = () => page.evaluate(() => document.getElementById('lvl').textContent.match(/lesson (\d+)/)[1]);
    ok(await page.evaluate(() => !document.getElementById('lnav').hidden), 'the lesson review nav is shown');
    ok(await page.evaluate(() => document.getElementById('lnext').disabled), 'cannot step past the furthest lesson');
    await page.click('#lprev'); await page.waitForTimeout(80);
    ok((await lesson()) === '2', 'back goes to an earlier lesson');
    await page.click('#lprev'); await page.waitForTimeout(80);
    ok((await lesson()) === '1' && (await page.evaluate(() => document.getElementById('lprev').disabled)), 'back stops at the first lesson');
    await page.click('#lnext'); await page.waitForTimeout(80);
    ok((await lesson()) === '2', 'next goes forward again');
    await ctx.close();
  }

  // ---- mini-articles before new-command lessons ----
  section('mini-articles');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, lesson: 0 }), { keepArticle: true }); // make.create has an article
    ok(await page.evaluate(() => !document.getElementById('artov').hidden), 'an article shows before a new-command lesson');
    ok(/mkdir/i.test(await page.evaluate(() => document.getElementById('artov').innerText)), 'the article matches the lesson (mkdir)');
    await page.click('#artGo'); await page.waitForTimeout(60);
    ok(await page.evaluate(() => document.getElementById('artov').hidden), 'the article closes on "Start the lesson"');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 0, lesson: 5 }), { keepArticle: true }); // nav.check (checkpoint)
    ok(await page.evaluate(() => document.getElementById('artov').hidden), 'checkpoint lessons show no article');
    await ctx.close();
  }
  {
    // on a fresh start the order is story -> article -> task
    const { ctx, page } = await freshPage(browser, null, { keepArticle: true });
    await page.fill('#nameIn', 'Kid'); await page.click('#startBtn'); await page.waitForTimeout(350);
    ok(await page.evaluate(() => !document.getElementById('book').hidden), 'the story shows first on a fresh start');
    ok(await page.evaluate(() => document.getElementById('artov').hidden), 'the article does not cover the story');
    await page.click('#bookSkip'); await page.waitForTimeout(600);
    ok(await page.evaluate(() => !document.getElementById('artov').hidden), 'the article appears after the story ends');
    await ctx.close();
  }

  // ---- phone: Duolingo-style tap builder (desktop is unaffected) ----
  section('mobile tap builder');
  {
    const ctx = await browser.newContext({ hasTouch: true });
    await hermetic(ctx);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => pageErrors.push('PAGEERROR ' + e.message));
    const found = []; for (let i = 0; i < 16; i++) found.push([]); found[1] = [0];
    await page.addInitScript((s) => { try { localStorage.setItem('greppo_web_v4', JSON.stringify(s)); } catch (e) {} },
      { name: 'bob', user: 'bob', lvl: 1, lesson: 1, lessonMax: 1, task: 0, found, mastery: {}, review: {}, muted: true, seenIntro: true, mode: 'quest', words: WORDS, seenArt: { 'make.create': 1, 'make.write': 1 } });
    await page.goto(URL + '?tap=1'); await page.waitForTimeout(350);
    try { if (!(await page.evaluate(() => document.getElementById('artov').hidden))) { await page.click('#artGo'); } } catch (e) {}
    ok(await page.evaluate(() => document.body.classList.contains('tap')), 'touch devices get the tap UI');
    ok(await page.evaluate(() => document.activeElement !== document.getElementById('in')), 'on a phone the terminal input is not auto-focused (no keyboard on load)');
    ok(await page.evaluate(() => getComputedStyle(document.getElementById('tapbar')).display === 'block'), 'the tap panel is visible on a phone');
    const tiles = await page.evaluate(() => [...document.querySelectorAll('#tapbar .tapchips button[data-i]')].map((x) => x.textContent));
    ok(tiles.includes('echo') && tiles.includes('den/bowl.txt'), 'tiles include the correct command pieces');
    ok(tiles.length > 4, 'tiles include extra (distractor) pieces');
    // prerequisite folder, then assemble the command by tapping the right tiles
    await page.evaluate(() => { const i = document.getElementById('in'); i.readOnly = false; });
    await page.fill('#in', 'mkdir den'); await page.press('#in', 'Enter'); await page.waitForTimeout(60);
    const tap = async (t) => { await page.evaluate((tok) => { const el = [...document.querySelectorAll('#tapbar .tapchips button[data-i]')].find((x) => x.textContent === tok && !x.classList.contains('used')); if (el) el.click(); }, t); await page.waitForTimeout(40); };
    for (const t of ['echo', 'food', '>', 'den/bowl.txt']) await tap(t);
    ok((await page.evaluate(() => document.getElementById('in').value)) === 'echo food > den/bowl.txt', 'tapping tiles assembles the command');
    const before = await page.evaluate(() => (document.getElementById('check').innerText.match(/\[x\]/g) || []).length);
    await page.evaluate(() => { [...document.querySelectorAll('#tapbar .tapchips button')].find((x) => x.getAttribute('data-act') === 'check').click(); });
    await page.waitForTimeout(100);
    ok((await page.evaluate(() => (document.getElementById('check').innerText.match(/\[x\]/g) || []).length)) > before, 'Check runs the assembled command and completes the task');
    await ctx.close();
  }

  // ---- the sandbox has its own world, and it is saved ----
  section('sandbox: own saved world');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2), seenArt: { 'seek.find': 1 } }), { keep: true });
    const o = out(page);
    await o('sandbox');
    await o('mkdir dinosaurs'); await o('echo roar > dinosaurs/rex.txt');
    ok(/dinosaurs\//.test(await o('ls')), 'a folder made in the sandbox is listed there');
    await o('quest');
    ok(!/dinosaurs/.test(await o('ls')), 'the quest world does not get sandbox creations');
    await o('mkdir questonly');
    await o('sandbox');
    ok(!/questonly/.test(await o('ls')), 'the sandbox world does not get quest folders');
    await page.reload(); await page.waitForTimeout(400); await dismissArticle(page);
    await o('sandbox');
    ok(/roar/.test(await o('cat dinosaurs/rex.txt')), 'sandbox creations survive a reload');
    ok(/will not do that/.test(await o('rm -r ~')), 'the home folder cannot be deleted');
    await o('cd dinosaurs');
    ok(/step out first/.test(await o('rm -r ~/dinosaurs')), 'the folder you are standing in cannot be deleted');
    await o('cd ~');
    ok(/cannot move inside itself/.test(await o('mv dinosaurs dinosaurs/inner')), 'a folder cannot be moved inside itself');
    // several names at once, -p, and tree <folder>
    await o('mkdir zoo/cats'); // parent missing -> refused
    ok(!/zoo/.test(await o('ls')), 'mkdir still refuses a path whose parent is missing');
    await o('mkdir -p zoo/cats zoo/birds'); await o('touch zoo/cats/lion.txt zoo/cats/tiger.txt');
    const tr = await o('tree zoo');
    ok(/cats\//.test(tr) && /birds\//.test(tr) && /lion\.txt/.test(tr) && /tiger\.txt/.test(tr), 'mkdir -p, several names at once, and tree <folder> work');
    // Reset progress also clears the sandbox world
    await page.click('#bReset'); await page.click('#cfYes'); await page.waitForTimeout(150);
    await page.fill('#nameIn', 'Robert'); await page.click('#startBtn'); await page.waitForTimeout(300);
    await page.click('#bookSkip').catch(() => {}); await page.waitForTimeout(450); await dismissArticle(page);
    await page.click('#bMode'); await page.waitForTimeout(80);
    ok(!/dinosaurs/.test(await o('ls')), 'Reset progress starts a fresh sandbox world');
    await ctx.close();
  }
  {
    // the secret-word prompt belongs to the quest: it must not swallow sandbox commands
    const found = doneFound(6); found[6] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, lesson: 4, found }));
    for (let i = 0; i < 4; i++) { const c = await hintCommand(page); if (c) await run(page)(c); }   // checkpoint done: the word is waiting
    ok((await page.evaluate(() => document.getElementById('lock').textContent)).replace(/\s/g, '') === 'LASER', 'the secret word is waiting to be typed');
    await page.click('#bMode'); await page.waitForTimeout(80);
    ok(/library|welcome\.txt/.test(await out(page)('ls')), 'with a secret word waiting, sandbox commands still run');
    await page.click('#bMode'); await page.waitForTimeout(80);
    await run(page)('LASER'); await page.waitForTimeout(250);
    ok(!(await hidden(page, 'mx')), 'back in the quest the secret word still levels up');
    await ctx.close();
  }
  {
    // replaying a region from the sandbox returns to the QUEST (and its world)
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3), seenArt: { 'view.peek': 1 } }));
    await page.click('#bMode'); await page.waitForTimeout(80);
    await page.evaluate(() => document.getElementById('bMap').click()); await page.waitForTimeout(80);
    await page.evaluate(() => document.querySelectorAll('#mapgrid .pbtn')[0].click()); await page.waitForTimeout(150);
    await page.evaluate(() => document.getElementById('bMap').click()); await page.waitForTimeout(80);
    await page.evaluate(() => document.getElementById('mapResume').click()); await page.waitForTimeout(150);
    ok((await page.evaluate(() => document.getElementById('bMode').textContent)) === 'Sandbox' && !(await page.evaluate(() => document.body.classList.contains('sb'))), 'leaving practice lands in the quest, not half-way in the sandbox');
    await run(page)('head library/poem.txt'); await page.waitForTimeout(60);
    ok(/\[x\]/.test(await checkText(page)), 'quest tasks can be completed again after practice started from the sandbox');
    await ctx.close();
  }

  // ---- sandbox projects ----
  section('sandbox projects');
  {
    // nothing is open before the first level is finished; the quest explains where projects live
    const { ctx, page } = await freshPage(browser, seed());
    const o = out(page);
    ok(/built in the Sandbox/i.test(await o('projects')), 'project commands point to the sandbox while in the quest');
    await o('sandbox');
    const list = await o('projects');
    ok(/Treasure hunt/.test(list) && /finish Level 1/.test(list), 'projects are listed, locked until their level is finished');
    ok(/No new project is open yet/.test(await o('build')), 'build explains that nothing is open yet');
    ok(/opens when you finish/.test(await o('build 1')), 'a locked project cannot be started');
    await ctx.close();
  }
  {
    // two levels finished -> two projects open; build one by hand, with my own name, without hints
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2), seenArt: { 'seek.find': 1 } }), { keep: true });
    const o = out(page);
    ok(/New: Sandbox projects/.test(await term(page)), 'a save that already unlocked projects is told about them once');
    ok(await page.evaluate(() => document.getElementById('bProj').classList.contains('fresh')), 'the Projects button is highlighted until it is opened');
    await page.click('#bProj'); await page.waitForTimeout(100);
    ok(!(await hidden(page, 'projov')), 'the Projects button opens the project list');
    ok((await page.evaluate(() => document.querySelectorAll('#projgrid .pjbtn').length)) === 2, 'exactly the projects of finished levels can be built');
    ok((await page.evaluate(() => document.querySelectorAll('#projgrid .rbadge.soon').length)) === 14, 'the other projects show which level unlocks them');
    await page.evaluate(() => document.querySelectorAll('#projgrid .pjbtn')[1].click()); await page.waitForTimeout(150);   // Secret base
    ok(await page.evaluate(() => document.body.classList.contains('sb')), 'starting a project switches to the sandbox');
    ok(/secret base/i.test(await checkText(page)) && /What will you call/.test(await checkText(page)), 'the project first asks for a name');
    ok(/ONE word/.test(await o('my base')), 'a name with a space is refused with a helpful message');
    ok(/is a command/.test(await o('mkdir')), 'a command name is refused as a name');
    await o('dragonfort');
    ok(/Make a folder called dragonfort/.test(await checkText(page)), 'the chosen name is used in the steps');
    // wrong place: the right command from the wrong folder gets a pointer, not silence
    await o('cd library'); await o('mkdir dragonfort');
    ok(/works from the folder/.test(await sayText(page)), 'the right command in the wrong folder explains where to go');
    await o('cd ~');
    await o('mkdir dragonfort'); await o('mkdir dragonfort/bedroom'); await o('mkdir dragonfort/kitchen');
    ok(/Any name you like/.test(await checkText(page)), 'an open step lets the child choose');
    await o('mkdir dragonfort/dungeon');     // my own room name satisfies the open step
    ok(/bed\.txt/.test(await checkText(page)), 'any name of the child\'s own completes an open step');
    await o('touch dragonfort/bedroom/bed.txt'); await o('echo Welcome > dragonfort/sign.txt');
    await o('echo Secret > dragonfort/sign.txt');   // mistake: > instead of >> (must not dead-end)
    ok(/Almost!/.test(await sayText(page)), 'a near miss says the command was right');
    await o('echo Secret >> dragonfort/sign.txt');
    // reload in the middle: the project and the world resume
    await page.reload(); await page.waitForTimeout(400); await dismissArticle(page);
    await page.click('#bMode'); await page.waitForTimeout(120);
    ok(/Welcome back/.test(await term(page)) && /Read your sign/.test(await checkText(page)), 'an unfinished project resumes after a reload');
    await o('cat dragonfort/sign.txt');
    const fin = await o('tree dragonfort');
    ok(/Project built/.test(fin) && /Solo star/.test(fin), 'finishing without hints wins the solo star');
    ok((await saved(page)).proj.done.base === 2, 'the finished project is saved (solo)');
    ok(/dungeon\//.test(await o('ls dragonfort')), 'what was built stays in the world');
    ok(/\u2605\u2605/.test(await o('projects')), 'the list shows the solo star');
    // stop leaves a project; hints cost the solo star
    await o('build 1'); await o('lagoon');
    await page.click('#bHint'); await sayText(page);
    await o('stop');
    ok(/Left the project/.test(await term(page)) && !(await saved(page)).proj.cur, 'stop leaves the current project');
    ok(/no task here/i.test((await page.click('#bHint'), await sayText(page))), 'Hint in free play says there is no task (instead of leaking the quest answer)');
    await ctx.close();
  }
  {
    // EVERY project can be finished from start to end by following its own hints
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true }), { keep: true });
    const o = out(page);
    await o('sandbox');
    const projects = await page.evaluate(() => window.GREPPO.projects.map((p) => ({ id: p.id, asks: Object.keys(p.vars || {}).filter((k) => !p.vars[k].auto).map((k) => p.vars[k].pick[0]) })));
    const step = async () => { const m = (await checkText(page)).match(/step (\d+) of (\d+)/); return m ? Number(m[1]) : 0; };
    const stuck = [];
    for (const p of projects) {
      await o('build ' + p.id);
      for (const v of p.asks) await o(v);
      for (let guard = 0; guard < 30 && (await step()) > 0; guard++) {
        const before = await step(), cmd = await hintCommand(page);
        if (!cmd) { stuck.push(p.id + ' (no hint at step ' + before + ')'); break; }
        for (let rep = 0; rep < 6 && (await step()) === before; rep++) await o(cmd);   // open "add N lines" steps repeat the example
        if ((await step()) === before) { stuck.push(p.id + ' (step ' + before + ': ' + cmd + ')'); break; }
      }
      if ((await step()) > 0) await o('stop');
    }
    const done = (await saved(page)).proj.done;
    ok(stuck.length === 0, 'every project step is solvable with its own hint (' + stuck.join('; ') + ')');
    ok(projects.every((p) => done[p.id] === 1), 'all ' + projects.length + ' projects can be completed (hints used: no solo star)');
    ok(/MASTER BUILDER/.test(await term(page)), 'building them all is celebrated');
    await ctx.close();
  }

  // ---- free play teaches too: Greppo's next-step tips ----
  section('sandbox: free-play tips');
  {
    // two levels finished (level 3 reached): tips talk about the child's own things, with earned commands only
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2), seenArt: { 'seek.find': 1 } }));
    const o = out(page);
    await o('sandbox');                                                     // free-play action 1 (every 5th one is the quest reminder)
    await o('mkdir zoo');                                                   // 2
    ok(/Try: (touch zoo\/note\.txt|mkdir zoo\/secret|cd zoo)$/.test(await sayText(page)), 'after mkdir the tip is about the folder the child just made');
    await o('pet=dragon');                                                  // 3
    ok(/Try: echo (I like )?\$pet$/.test(await sayText(page)), 'after name=value the tip uses the child\'s own variable');
    const before = await sayText(page);
    await o('cat nothing.txt');                                             // 4: fails
    ok((await sayText(page)) === before, 'a command that failed gets no cheerful tip');
    await o('ls');                                                          // 5: the quest reminder
    ok(/quest/.test(await sayText(page)), 'every fifth free-play command Greppo still reminds about the quest');
    const mid = await sayText(page);
    await o('head zoo');                                                    // 6: head is not earned yet
    ok((await sayText(page)) === mid, 'a command that is still locked gets no tip (its lock message explains)');
    await o('echo roar >> zoo/lion.txt');
    const seen = new Set();
    for (let i = 0; i < 12; i++) { await o('cat zoo/lion.txt'); seen.add(await sayText(page)); }
    const tries = [...seen].map((s) => (s.match(/Try: (.+)$/) || [])[1]).filter(Boolean);
    ok(tries.length >= 1 && tries.every((c) => /^(ls|cat|cd|tree|pwd)\b/.test(c)), 'tips never suggest a command that is still locked (' + tries.join(' ; ') + ')');
    await ctx.close();
  }
  {
    // a graduate gets richer ideas for the same file - and every suggestion in the content can be typed as written
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true }));
    const o = out(page);
    await o('sandbox'); await o('mkdir zoo'); await o('echo roar >> zoo/lion.txt'); await o('pet=dragon');
    const seen = new Set();
    for (let i = 0; i < 14; i++) { await o('cat zoo/lion.txt'); seen.add(await sayText(page)); }
    const tries = [...seen].map((s) => (s.match(/Try: (.+)$/) || [])[1]).filter(Boolean);
    ok(tries.some((c) => /^(wc|head|sort|rev|nl|tr a-z A-Z) zoo\/lion\.txt$/.test(c)), 'later levels unlock richer ideas for the same file (' + tries.join(' ; ') + ')');
    const all = await page.evaluate(() => { const T = window.GREPPO.tips, a = []; Object.keys(T).forEach((k) => T[k].forEach((t) => { if (t.try) a.push(t.try); })); return a; });
    const broken = [];
    for (const raw of all) {
      const c = raw.split('{file}').join('zoo/lion.txt').split('{dir}').join('zoo').split('{var}').join('$pet');
      await o('cd ~'); await o('chmod +w zoo/lion.txt');
      const res = await o(c);
      await dismissArticle(page);
      if (/command not found|haven't earned|no such file|not found|bad path|is locked/.test(res)) broken.push(c);
    }
    ok(all.length >= 60 && broken.length === 0, 'every suggested command in the tips works as written (' + broken.join('; ') + ')');
    await ctx.close();
  }
  {
    // phone: the suggestion can be put together from tiles
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2), seenArt: { 'seek.find': 1 }, proj: { done: {}, seen: 9 } }), { context: { hasTouch: true, viewport: { width: 390, height: 844 } }, query: '?tap=1', keep: true });
    const tiles = () => page.evaluate(() => [...document.querySelectorAll('#tapbar .tapchips button[data-i]')].map((x) => x.textContent));
    const tap = async (t) => { await page.evaluate((tok) => { const el = [...document.querySelectorAll('#tapbar .tapchips button[data-i]')].find((x) => x.textContent === tok && !x.classList.contains('used')); if (el) el.click(); }, t); await page.waitForTimeout(30); };
    const check = async () => { await page.evaluate(() => { [...document.querySelectorAll('#tapbar .tapchips button')].find((x) => x.getAttribute('data-act') === 'check').click(); }); await page.waitForTimeout(90); };
    await page.evaluate(() => document.getElementById('bMode').click()); await page.waitForTimeout(200);
    await tap('ls'); await check();
    const tip = ((await sayText(page)).match(/Try: (.+)$/) || [])[1] || '';
    const t = await tiles();
    ok(tip.length > 0 && tip.split(/\s+/).every((x) => t.includes(x)), 'on a phone the pieces of the suggestion are offered as tiles (' + tip + ' | ' + t.join(' ') + ')');
    for (const x of tip.split(/\s+/)) await tap(x);
    await check();
    ok(new RegExp('\\$ ' + tip.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(await term(page)) && !/command not found/.test(await term(page)), 'tapping those tiles runs the suggested command');
    const box = await page.evaluate(() => { const r = [...document.querySelectorAll('#tapbar .tapchips button')].find((x) => x.getAttribute('data-act') === 'check').getBoundingClientRect(); return { bottom: r.bottom, vh: innerHeight }; });
    ok(box.bottom <= box.vh, 'the Check button stays on the screen with the extra tiles');
    await ctx.close();
  }

  // ---- reward puzzle + certificate ----
  section('reward puzzle');
  {
    // a save from before the puzzle existed: finished levels count at once
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, found: doneFound(6), seenArt: { 'slice.cut': 1 } }), { keep: true });
    ok(/New: the Puzzle/.test(await term(page)) && /6 of 16/.test(await term(page)), 'an older save is told how many pieces it already has');
    ok(await page.evaluate(() => document.getElementById('bPuzzle').classList.contains('fresh')), 'the Puzzle button is highlighted until opened');
    await page.click('#bPuzzle'); await page.waitForTimeout(150);
    ok(!(await hidden(page, 'pzov')), 'the Puzzle button opens the board');
    ok((await page.evaluate(() => document.querySelectorAll('#pzBoard .pzp.on').length)) === 6, 'one piece per finished level');
    ok((await page.evaluate(() => document.querySelectorAll('#pzBoard .pzp.off').length)) === 10, 'the other pieces are empty slots');
    ok(await hidden(page, 'pzCert'), 'no certificate before the picture is complete');
    await page.evaluate(() => document.querySelector('#pzBoard .pzp.on').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    ok(/Level 1/.test(await page.evaluate(() => document.getElementById('pzInfo').innerText)) && /pwd/.test(await page.evaluate(() => document.getElementById('pzInfo').innerText)), 'tapping a piece recalls its level and what it taught');
    await page.click('#pzClose'); await page.waitForTimeout(60);
    ok(!(await page.evaluate(() => document.getElementById('bPuzzle').classList.contains('fresh'))) && (await saved(page)).pzSeen === 6, 'the highlight goes away once seen');
    await page.reload(); await page.waitForTimeout(400);
    ok(!/New: the Puzzle/.test(await term(page)), 'the notice is shown only once');
    await ctx.close();
  }
  {
    // finishing a level wins a piece: story -> piece -> article -> task
    const found = doneFound(6); found[6] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, lesson: 4, found, pz: 6, pzSeen: 6 }), { keep: true });
    const r = run(page);
    for (let i = 0; i < 4; i++) { const c = await hintCommand(page); if (c) await r(c); }
    await r('LASER'); await page.waitForTimeout(250);
    await page.evaluate(() => document.getElementById('mxGo').click()); await page.waitForTimeout(200);
    ok(!(await hidden(page, 'pzov')) && /New puzzle piece/.test(await page.evaluate(() => document.getElementById('pzTitle').textContent)), 'after the evolution story a new puzzle piece is awarded');
    ok((await page.evaluate(() => document.querySelectorAll('#pzBoard .pzp.new').length)) === 1 && (await page.evaluate(() => document.querySelectorAll('#pzBoard .pzp.on').length)) === 7, 'the new piece is highlighted on the board');
    ok(/Monster cards/.test(await page.evaluate(() => document.getElementById('pzSub').innerText)), 'the award also announces the newly unlocked project');
    ok(await hidden(page, 'artov'), 'the next lesson\'s article waits behind the puzzle piece');
    await page.click('#pzClose'); await page.waitForTimeout(700);
    ok(!(await hidden(page, 'artov')), 'the article appears once the piece is collected');
    ok((await saved(page)).pz === 7 && (await saved(page)).lvl === 7, 'the piece and the new level are saved');
    await ctx.close();
  }
  {
    // the last level: graduation, complete picture, certificate; later visits do not ask the word again
    const found = doneFound(15); found[15] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, lesson: 4, found, pz: 15, pzSeen: 15 }), { keep: true });
    const r = run(page);
    for (let i = 0; i < 12 && !/S P E L L/.test(await page.evaluate(() => document.getElementById('lock').textContent)); i++) { const c = await hintCommand(page); if (c) await r(c); }
    await r('SPELL'); await page.waitForTimeout(250);
    await page.evaluate(() => document.getElementById('mxGo').click()); await page.waitForTimeout(200);
    ok(/picture is complete/.test(await page.evaluate(() => document.getElementById('pzTitle').textContent)), 'finishing the last level completes the picture');
    ok((await page.evaluate(() => document.querySelectorAll('#pzBoard .pzp.on').length)) === 16 && !(await hidden(page, 'pzCert')), 'all pieces are in and the certificate is offered');
    await page.click('#pzCert'); await page.waitForTimeout(150);
    const cert = await page.evaluate(() => document.getElementById('certPaper').innerHTML);
    ok(!(await hidden(page, 'certov')) && /CERTIFICATE/.test(cert) && />Robert</.test(cert) && /not an official qualification/.test(cert), 'the certificate carries the player\'s name and says it is a game award');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }).catch(() => null), page.click('#certSave')]);
    ok(!!dl && /greppo-certificate\.png/.test(dl.suggestedFilename()), 'the certificate can be saved as a picture');
    await page.click('#certClose'); await page.waitForTimeout(80);
    const s1 = await saved(page);
    ok(s1.grad === true && s1.pz === 16 && /^\d{4}-\d\d-\d\d$/.test(s1.pzDate || ''), 'graduation, all pieces and the date are saved');
    await page.reload(); await page.waitForTimeout(400);
    ok(/Quest complete/.test(await checkText(page)), 'a graduate is not asked for the last secret word again');
    ok(/sandbox mode/i.test(await out(page)('sandbox')), 'a graduate can type commands straight away after coming back');
    // a brand-new quest keeps the picture
    await out(page)('quest'); await r('play'); await page.waitForTimeout(250); await dismissArticle(page);
    await page.click('#bookSkip').catch(() => {});
    ok(/Level 1 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'play starts a brand-new quest for a graduate');
    await page.click('#bPuzzle'); await page.waitForTimeout(120);
    ok((await page.evaluate(() => document.querySelectorAll('#pzBoard .pzp.on').length)) === 16, 'a new quest never takes the finished picture away');
    await ctx.close();
  }
  {
    // inside another page's frame (an artifact) printing and downloads do nothing, so they are not offered
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }), { query: '?framed=1' });
    await page.click('#bPuzzle'); await page.waitForTimeout(120);
    await page.click('#pzCert'); await page.waitForTimeout(150);
    ok(!(await hidden(page, 'certov')) && (await hidden(page, 'certPrint')) && (await hidden(page, 'certSave')) && !(await hidden(page, 'certClose')), 'in a frame the certificate shows without Print / Save buttons');
    ok(/screenshot/.test(await page.evaluate(() => document.getElementById('certNote').textContent)), 'and says how to keep it (a screenshot)');
    await ctx.close();
  }
  {
    // the "mission complete" story is the ending only — not the level 3 -> 4 transition
    const found = doneFound(2); found[2] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, lesson: 4, found }));
    for (let i = 0; i < 12 && (await page.evaluate(() => document.getElementById('lock').textContent)).replace(/\s/g, '') !== 'PILOT'; i++) { const c = await hintCommand(page); if (c) await run(page)(c); }
    await run(page)('PILOT'); await page.waitForTimeout(250);
    const story = await page.evaluate(() => document.getElementById('mxs').innerText);
    ok(!/MISSION COMPLETE|MEGA form/.test(story) && /LEVEL 4/.test(story), 'a level in the middle does not show the ending story');
    await ctx.close();
  }
  {
    // typing "play" in the middle of a quest must not wipe it
    const { ctx, page } = await freshPage(browser, seed({ lvl: 4, found: doneFound(4), seenArt: { 'order.sort': 1 } }), { keep: true });
    ok(/middle of your quest/.test(await out(page)('play')), 'play is refused while a quest is in progress');
    await out(page)('pwd');
    ok((await saved(page)).lvl === 4, 'progress is untouched');
    await ctx.close();
  }

  // ---- man pages, typo help, feedback ----
  section('man, typos and feedback');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2), seenArt: { 'seek.find': 1 } }));
    const o = out(page);
    ok(/did you mean mkdir/i.test(await o('mkdri den')), 'a typo suggests the command that was meant');
    ok(/small letters/.test(await o('LS')), 'CAPITALS are explained');
    ok(/put a space[\s\S]*cd games/.test(await o('cdgames')), 'a missing space is explained');
    ok(/is a file, not a command[\s\S]*cat welcome\.txt/.test(await o('welcome.txt')), 'a file name typed as a command is explained');
    ok(/command not found/.test(await o('qqqqqq')) , 'an unknown word still says command not found');
    ok(!/did you mean tr\b/.test(await o('tt x')), 'commands that are not earned yet are never suggested');
    await o('man ls'); await page.waitForTimeout(60);
    ok(!(await hidden(page, 'artov')) && /Manual page/i.test(await page.evaluate(() => document.getElementById('artov').innerText)) && /pwd/.test(await page.evaluate(() => document.getElementById('artov').innerText)), 'man opens the manual page (the lesson\'s mini-article)');
    await page.click('#artGo'); await page.waitForTimeout(40);
    ok(/haven't earned/.test(await o('man tr')), 'man does not reveal commands that are still locked');
    ok(/opens in Level 8/.test(await o('man pipes')), 'man topics are locked until their level too');
    ok(/which command\?/.test(await o('man')), 'man without a name explains itself');
    ok(/man\s+open the manual page/.test(await o('help')) && /top\s+watch the programs/.test(await o('help')), 'help lists man and top');
    // near miss on a quest task: right command, wrong name
    await o('find nothing.txt');
    ok(/Almost![\s\S]*find/.test(await sayText(page)), 'the right command with the wrong name gets an "Almost!"');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 13, found: doneFound(13), seenArt: { 'panel.env': 1 } }));
    ok(/\/bin:\/games/.test(await out(page)('echo $PATH')) && /\/home\/robert/.test(await out(page)('echo $HOME')), '$PATH and $HOME have values');
    await ctx.close();
  }

  // ---- clearer lessons: goal-only texts, honest lock checks, more articles ----
  section('clearer lessons');
  {
    // a task text says the GOAL; the command is never spelled out (and so never masked)
    const panel = async (s) => { const { ctx, page } = await freshPage(browser, seed(s)); const t = await checkText(page); await ctx.close(); return t; };
    const map = await panel({ lvl: 0, lesson: 4 });                                   // nav.map
    ok(/straight into box\/toys/.test(map) && !/cd box/.test(map) && !/which command\?\]/.test(map), 'nav.map: the text gives the goal, not "cd box/toys"');
    const pipe = await panel({ lvl: 7, lesson: 3, found: doneFound(7) });             // pipe.grep
    ok(/using a pipe/.test(pipe) && !/\| grep/.test(pipe) && !/which command\?\]/.test(pipe), 'pipe.grep: no ready-made "| grep ..." in the text');
    const mix = await panel({ lvl: 15, lesson: 3, found: doneFound(15) });            // spell.mix
    ok(/script file show\.sh/.test(mix) && /Run your script show\.sh/.test(mix) && !/run show\.sh/.test(mix) && !/echo date/.test(mix) && !/which command\?\]/.test(mix), 'spell.mix: the scripts are described, not dictated');
  }
  {
    // "lock it" needs a real lock and "unlock it" a real unlock (chmod -w / +w used to be interchangeable)
    const { ctx, page } = await freshPage(browser, seed({ lvl: 10, lesson: 1, found: doneFound(10), seenArt: { 'guard.lock': 1 } }), { keep: true });   // guard.lock
    const r = run(page), lesson = async () => (await saved(page)).lesson;
    await r('echo gold > vault.txt');
    await r('chmod +w vault.txt');
    ok((await lesson()) === 1 && !/\[x\][^\n]*Lock/.test(await checkText(page)), 'chmod +w does not pass for "lock vault.txt"');
    await r('chmod -w vault.txt'); await page.waitForTimeout(80);
    ok((await lesson()) === 2, 'chmod -w locks it and finishes the lesson');
    await dismissArticle(page);                                                       // guard.try now has its own article
    await r('rm vault.txt');
    await r('chmod -w vault.txt');
    ok((await lesson()) === 2, 'chmod -w does not pass for "unlock vault.txt"');
    await r('chmod +w vault.txt'); await page.waitForTimeout(80);
    ok((await lesson()) === 3, 'chmod +w unlocks it and finishes the lesson');
    await ctx.close();
  }
  {
    // lessons that bring a new idea but had no article now open with one; man finds it by topic
    const { ctx, page } = await freshPage(browser, seed({ lvl: 0, lesson: 2 }), { keepArticle: true });   // nav.paths
    const art = () => page.evaluate(() => (document.getElementById('artov').hidden ? '' : document.getElementById('artov').innerText));
    ok(/address of a file/i.test(await art()) && /cd ~\/box/.test(await art()), 'nav.paths opens with its own mini-article');
    await page.click('#artGo'); await page.waitForTimeout(40);
    await out(page)('man paths'); await page.waitForTimeout(60);
    ok(/Manual page/i.test(await art()) && /address of a file/i.test(await art()), 'man paths opens the same page');
    await ctx.close();
  }
  {
    // every example in every article can be typed just as it is written, from the home folder
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true }));
    const o = out(page);
    const n = (await o('ls')).trim().split(/\s+/).length;
    ok(new RegExp('^' + n + ' ').test((await o('ls | wc')).trim()) && new RegExp('^' + (n + 1) + ' ').test((await o('ls -a | wc')).trim()), 'ls in a pipe lists what plain ls lists (hidden names only with -a)');
    ok(/box\//.test(await o('tree -a')), 'tree ignores flags instead of looking for a folder called -a');
    const arts = await page.evaluate(() => Object.keys(window.GREPPO.articles).map((id) => ({ id, cmds: window.GREPPO.articles[id].examples.map((e) => e.cmd) })));
    const shapeOnly = new Set(['rm old.txt', 'rm -r oldfolder']);   // deleting is shown as a pattern: there is nothing to delete
    const broken = [];
    for (const a of arts) for (const c of a.cmds) {
      await o('cd ~');
      const res = await o(c);
      if (!shapeOnly.has(c) && /command not found|haven't earned|no such file|not found|bad path|is locked/.test(res)) broken.push(a.id + ': ' + c);
    }
    ok(arts.length >= 50 && broken.length === 0, 'all article examples work when typed from home (' + broken.join('; ') + ')');
    await ctx.close();
  }
  {
    // changing your mind at a project's name question: quest goes back to the quest
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2), seenArt: { 'seek.find': 1 } }), { keep: true });
    const o = out(page);
    await o('sandbox'); await o('build 1');
    ok(/Give the place a name/.test(await checkText(page)), 'the project is asking for a name');
    const res = await o('quest');
    ok(!/is a command/.test(res) && !(await page.evaluate(() => document.body.classList.contains('sb'))) && !(await saved(page)).proj.cur, 'typing quest at the name question returns to the quest (it is not taken as a name)');
    await ctx.close();
  }
  {
    // phone: a step's extra wrong tiles (decoys) come from the content, and a "your choice" step never shakes
    const cur = { id: 'detective', vals: { office: 'office', thief: 'dog' }, idx: 6, hint: false };
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3), seenArt: { 'view.peek': 1 }, proj: { done: {}, cur, seen: 9 } }), { context: { hasTouch: true, viewport: { width: 390, height: 844 } }, query: '?tap=1', keep: true });
    const tiles = () => page.evaluate(() => [...document.querySelectorAll('#tapbar .tapchips button[data-i]')].map((x) => x.textContent));
    await page.evaluate(() => document.getElementById('bMode').click()); await page.waitForTimeout(200);
    const t = await tiles();
    ok(/thief/.test(await checkText(page)) && ['echo', 'dog', 'solved.txt', 'cat', 'parrot'].every((x) => t.includes(x)), 'the tiles of a project step include its decoys (' + t.join(' ') + ')');
    await ctx.close();
  }

  // ---- any word is just a word: nothing a child types may break the game ----
  section('robust input');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true }), { keep: true });
    const o = out(page);
    await o('sandbox');
    ok(/command not found/.test(await o('valueOf')) && /command not found/.test(await o('constructor')), 'words like constructor are simply unknown commands');
    await o('mkdir constructor'); await o('touch constructor/toString'); await o('echo hi >> constructor/toString');
    ok(/constructor\//.test(await o('ls')) && /toString/.test(await o('ls constructor')) && /hi/.test(await o('cat constructor/toString')), 'a folder may be called constructor and a file toString');
    ok(/\[\]/.test(await o('echo [$constructor]')), 'an unset variable with such a name is just empty');
    await o('constructor=5');
    ok(/\[5\]/.test(await o('echo [$constructor]')), 'and it can be set like any other variable');
    ok(/no manual page/.test(await o('man __proto__')) && /no manual page/.test(await o('man constructor')), 'man answers for any word');
    ok(/could not reach/.test(await o('curl constructor')) && /No such project/.test(await o('build toString')), 'curl and build answer for any word');
    ok(/no such file/.test(await o('run')), 'run without a file name explains itself');
    // every command with nothing after it: an explanation, never an exception
    const cmds = await page.evaluate(() => window.GREPPO.knowledge.map((k) => k.cmd));
    for (const c of cmds) if (c !== 'clear') await o(c);
    await dismissArticle(page);
    await page.reload(); await page.waitForTimeout(400); await dismissArticle(page);
    await o('sandbox');
    ok(/hi/.test(await o('cat constructor/toString')), 'such names are saved and loaded like any other');
    ok(/robert/.test(await o('whoami')), 'the terminal still answers after all of that');
    await ctx.close();
  }

  // ---- phone: projects with tiles, and the reward board ----
  section('mobile: projects and puzzle');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2), seenArt: { 'seek.find': 1 } }), { context: { hasTouch: true, viewport: { width: 390, height: 844 } }, query: '?tap=1', keep: true });
    const tiles = () => page.evaluate(() => [...document.querySelectorAll('#tapbar .tapchips button[data-i]')].map((x) => x.textContent));
    const tap = async (t) => { await page.evaluate((tok) => { const el = [...document.querySelectorAll('#tapbar .tapchips button[data-i]')].find((x) => x.textContent === tok && !x.classList.contains('used')); if (el) el.click(); }, t); await page.waitForTimeout(30); };
    const check = async () => { await page.evaluate(() => { [...document.querySelectorAll('#tapbar .tapchips button')].find((x) => x.getAttribute('data-act') === 'check').click(); }); await page.waitForTimeout(90); };
    await page.evaluate(() => document.getElementById('bProj').click()); await page.waitForTimeout(120);
    await page.evaluate(() => document.querySelectorAll('#projgrid .pjbtn')[1].click()); await page.waitForTimeout(150);
    const names = await tiles();
    ok(names.includes('treehouse') && names.includes('castle') && names.length <= 4, 'name ideas are offered as tiles');
    await tap('castle'); await check();
    ok(/Make a folder called castle/.test(await checkText(page)), 'a tapped name starts the project');
    const t1 = await tiles();
    ok(t1.includes('mkdir') && t1.includes('castle') && t1.length > 2, 'the step is built from tiles (with decoys)');
    await tap('mkdir'); await tap('castle'); await check();
    ok(/1 done/.test(await checkText(page)) && /castle\/bedroom/.test(await checkText(page)), 'Check completes the step and moves on (phone shows a compact list)');
    ok(!(await page.evaluate(() => document.getElementById('tapbar').classList.contains('shake'))), 'a correct step does not shake');
    await tap('mkdir'); await tap('castle/bedroom'); await check();
    await tap('mkdir'); await tap('castle/kitchen'); await check();
    ok(/Any name you like/.test(await checkText(page)), 'the phone reaches the "your own choice" step');
    await tap('mkdir'); await check();   // half an idea: nothing is built, but nothing is "wrong" either
    ok(/Any name you like/.test(await checkText(page)) && !(await page.evaluate(() => document.getElementById('tapbar').classList.contains('shake'))), 'a "your own choice" step never shakes');
    await page.evaluate(() => document.getElementById('bPuzzle').click()); await page.waitForTimeout(150);
    const box = await page.evaluate(() => { const r = document.querySelector('#pzBoard svg').getBoundingClientRect(); return { w: r.width, right: r.right, vw: innerWidth }; });
    ok(box.w > 250 && box.right <= box.vw, 'the puzzle board fits the phone screen');
    await page.evaluate(() => document.getElementById('pzClose').click()); await page.waitForTimeout(80);
    const fit = await page.evaluate(() => { const b = document.getElementById('bHint').getBoundingClientRect(), w = document.querySelector('.wrap').getBoundingClientRect(); return { top: w.top, bottom: b.bottom, vh: innerHeight, scroll: document.documentElement.scrollHeight }; });
    ok(fit.top >= 0 && fit.bottom <= fit.vh && fit.scroll <= fit.vh, 'the phone layout fits the screen exactly: the bottom button row is not cut off (' + JSON.stringify(fit) + ')');
    await ctx.close();
  }

  ok(pageErrors.length === 0, 'no uncaught page errors (' + pageErrors.join(' | ') + ')');
} finally {
  await browser.close();
}

console.log(`\n${failures.length ? '❌' : '✅'} integration: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
