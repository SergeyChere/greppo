/*
 * Integration tests for Greppo (headless Chromium via Playwright).
 *
 * Drives the real page the way a child would — typing commands, pressing the
 * buttons — and asserts the engine behaves. Run with: npm test
 * (requires: npm ci && npx playwright install chromium)
 */
import { chromium } from 'playwright';
import {
  URL, WORDS, passed, failures, ok, section, pageErrors, hermetic, freshPage, seed, run, term, out, sayText,
  checkText, saved, hidden, dismissArticle, doneFound, mapOpen, mapPick, mapReplay, mapData, mapSpots, mapSays,
  mapLookFn, mapLook, mapSettled, mapGo, hintCommand, cave, caveIdle, sameList, act, caveErr, sheet, tags, caveMap,
  overlayFits, lines, goal, wantTags, spells, dishonest, fakeAudio, heard, menuClick, nowText, allSteps
} from './helpers.mjs';

const browser = await chromium.launch(), plainAnswer = (x) => (Array.isArray(x) ? x[0] : x).replace(/`/g, '');
try {
  // ---- content loads clean ----
  section('content & boot');
  {
    const { ctx, page } = await freshPage(browser, null);
    const sub = () => page.evaluate(() => document.getElementById('sub').textContent), first = await sub();
    await page.fill('#nameIn', 'Robert'); await page.click('#startBtn'); await page.waitForTimeout(250);
    ok(!/\d/.test(first) && /16 levels/.test(await sub()), 'the first screen names no number that can grow old (' + first + '), the game itself counts its levels');
    const banner = await term(page);
    ok(!/Content check/.test(banner), 'no content-validation errors on load');
    ok((await page.evaluate(() => document.compatMode)) === 'CSS1Compat' && (await page.evaluate(() => !!document.doctype && document.documentElement.lang === 'en' && !!document.querySelector('head > title') && !!document.querySelector('head > meta[name="claude:search"]'))), 'the page is a complete HTML document (doctype, head, lang) and renders in standards mode');
    await ctx.close();
  }

  // ---- the child comes back tomorrow, or out of the Sandbox: the world of the quest is new then ----
  section('every lesson stands on its own');
  {
    const L = await (async () => { const { ctx, page } = await freshPage(browser, null); const v = await page.evaluate(() => window.GREPPO.levels.map((l) => l.lessons)); await ctx.close(); return v; })();
    const left = L.flatMap((ls, l) => ls.map((x, k) => [l, k])), stuck = [], red = []; let steps = 0;
    await Promise.all([0, 1, 2, 3].map(async () => {
      // (no dice: every step shows its first variant)
      const { ctx, page } = await freshPage(browser, seed(), { keep: true, context: { reducedMotion: 'reduce' }, init: () => { Math.random = () => 0; } }), r = run(page), at = async () => { const m = /step (\d+) of/.exec(await checkText(page)); return m ? m[1] - 1 : -1; };
      for (let x; (x = left.shift());) {
        const [l, k] = x, T = L[l][k].tasks;
        await page.evaluate((s) => localStorage.setItem('greppo_web_v4', JSON.stringify(s)), seed({ lvl: l, lesson: k, lessonMax: k, found: doneFound(l), pz: l, pzSeen: l, anim: false, bl: { done: {}, seen: 24 }, proj: { done: {}, seen: 1 } }));
        await page.reload(); await page.waitForTimeout(80); await dismissArticle(page);
        for (const [i, t] of T.entries()) {
          steps++; let said = '';
          if (t.choose) await r(plainAnswer(t.choose[0])); else for (const c of (t.cmds || [t.cmd]).concat(t.type || [])) { const a = await r(c); said += (a.split('$ ' + c).length > 1 ? a.split('$ ' + c).pop() : '') + '\n'; }
          if (/no such file|not found|can only copy/.test(said) && !/^(guard\.try|motor)\b/.test(t.id)) red.push(t.id + ': ' + said.trim().split('\n')[0]);
          if (t.type) { await page.press('#in', 'Control+d'); await page.waitForTimeout(40); }
          if (i < T.length - 1 ? (await at()) !== i + 1 : (await page.evaluate(() => !!document.querySelector('#check .now'))) && (await saved(page)).lesson === k && !(await page.evaluate(() => /glowing word/.test(document.getElementById('say').textContent)))) { stuck.push(t.id); break; }
        }
      }
      await ctx.close();
    }));
    ok(!stuck.length && steps > 200, 'right after the page was opened every step of every lesson can be done by its own command, all ' + steps + ' of them: ' + stuck.join(', '));
    ok(!red.length, 'and finds the files that it needs, also those that an earlier lesson has made: ' + red.join('; '));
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
    const label = await nowText(page);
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
    await mapOpen(page);
    ok((await mapSpots(page)).length === 16, 'the map shows a place for every level');
    let offers = 0;
    for (let i = 0; i < 4; i++) { await mapPick(page, i); if ((await mapSays(page)).replay) offers++; }
    ok(offers === 3 && !(await mapSays(page)).replay, 'each finished level offers a Replay button (the one in play does not)');
    // jump to the FIRST finished level
    await mapPick(page, 0);
    await page.evaluate(() => document.querySelector('#mapinfo .pbtn').click());
    await page.waitForTimeout(150);
    ok(/Level 1 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'replay enters the chosen (earlier) level');
    ok(await hidden(page, 'mapov'), 'and the map gets out of the way');
    // while replaying, the map still shows the REAL journey
    await mapOpen(page);
    const real = await mapData(page), there = await mapSpots(page);
    ok(real.done === '3' && real.cur === '3' && real.open === '4' && there[3].state === 'cur' && /Leave practice/.test((await mapSays(page)).resume), 'while a finished level is replayed the map still shows the real journey');
    // hop straight to another finished level from the map (free movement)
    await mapPick(page, 1);
    await page.evaluate(() => document.querySelector('#mapinfo .pbtn').click());
    await page.waitForTimeout(150);
    ok(/Level 2 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'can hop directly to another finished level');
    // and still return to the real current level
    await mapOpen(page);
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
    await mapReplay(page, 0); // revisit level 1 (nav)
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
      const labels = await allSteps(page);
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
    await menuClick(page, 'bKeys'); await page.waitForTimeout(80);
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
    await menuClick(page, 'bReset'); await page.click('#cfYes'); await page.waitForTimeout(150);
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
    await mapReplay(page, 0);
    await mapOpen(page);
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
    // two levels finished -> their projects open (the hunt; the secret base and the room); build one by hand, with my own name, without hints
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2), seenArt: { 'seek.find': 1 } }), { keep: true });
    const o = out(page);
    ok(/New: Sandbox projects/.test(await term(page)), 'a save that already unlocked projects is told about them once');
    ok(await page.evaluate(() => document.getElementById('bProj').classList.contains('fresh')), 'the Practice button is highlighted until it is opened');
    await page.click('#bProj'); await page.waitForTimeout(100);
    await page.click('#trtabs [data-tab="projects"]'); await page.waitForTimeout(40);
    ok(!(await hidden(page, 'projov')) && !(await hidden(page, 'projgrid')), 'the Practice button opens the list, and its last tab holds the projects');
    const pj = await page.evaluate(() => { const done = window.GREPPO.levels.slice(0, 2).map((l) => l.id), P = window.GREPPO.projects; return { open: P.filter((p) => done.includes(p.after)).map((p) => p.id), all: P.length }; });
    ok(sameList(pj.open, ['hunt', 'base', 'room']) && (await page.evaluate(() => document.querySelectorAll('#projgrid .pjbtn').length)) === pj.open.length, 'exactly the projects of finished levels can be built (' + pj.open.join(', ') + ')');
    ok((await page.evaluate(() => document.querySelectorAll('#projgrid .rbadge.soon').length)) === pj.all - pj.open.length, 'the other ' + (pj.all - pj.open.length) + ' projects show which level unlocks them');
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
    ok(/One arrow > takes a clean sheet: Welcome was wiped\. I put it back/.test(await sayText(page)), 'one arrow where two are needed: the game says what was wiped and gives it back');
    await o('echo Secrt >> dragonfort/sign.txt');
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
    // the Sandbox is his own: he may move or delete what a project stands on. The game says so then, instead of leading him into a wall
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { keep: true });
    const o = out(page), GONE = /not there any more/, cur = async () => (await saved(page)).proj.cur;
    await o('sandbox'); await o('build hunt'); await o('SilkyCave'); await o('cd SilkyCave'); await o('ls'); await o('cat start.txt'); await o('cd beach'); await o('cd ~');
    ok(/Read the note you find there/.test(await checkText(page)) && !GONE.test(await o('rm -r SilkyCave/swamp')), 'what the step does not need may go');
    ok(/This project needs ~\/SilkyCave\/beach, and it is not there any more\. Type build 1 to start it again\. Or type stop to leave the project/.test(await o('mv SilkyCave box')), 'the place of the project is moved away: the game says what is missing');
    ok(!GONE.test(await o('ls')) && !GONE.test(await o('cat note.txt')), 'once is enough');
    await page.click('#bHint'); ok(/this step needs ~\/SilkyCave\/beach, and it is not there any more/.test(await sayText(page)) && !(await cur()).hint, 'Hint says the same (it does not send him there), and that costs no star');
    await o('mv box/SilkyCave SilkyCave'); await page.click('#bHint'); ok(/first go to the right folder with cd ~\/SilkyCave\/beach/.test(await sayText(page)), 'put back where it was, the project goes on');
    ok(GONE.test(await o('rm SilkyCave/beach/note.txt')) && /needs ~\/SilkyCave\/beach\/note\.txt/.test(await term(page)), 'the same for a file that the step has to read');
    await o('rm -r SilkyCave');
    // the next visit
    await page.reload(); await page.waitForTimeout(400); await dismissArticle(page); await page.click('#bMode'); await page.waitForTimeout(120);
    const t = await term(page); ok(/Treasure hunt cannot go on: ~\/SilkyCave\/beach is not there any more\. Type build 1 to start it again/.test(t) && !/You were building/.test(t), 'at the next visit the project is closed, and he is told why');
    ok(!(await cur()) && /Projects 0 of \d+ built/.test(await checkText(page)) && !/step \d+ of/.test(await checkText(page)), 'he plays freely, no step stands in the way');
    ok(/Where is the treasure hidden/.test(await o('build 1')), '"build 1" begins it again');
    // the same by the list
    await o('lagoon'); await o('cd lagoon'); await o('cd ~'); await o('rm -r lagoon'); await o('quest'); await page.evaluate(() => { document.getElementById('bProj').click(); document.querySelector('#trtabs [data-tab="projects"]').click(); });
    await page.evaluate(() => [...document.querySelectorAll('#projgrid .pjbtn')].find((b) => /Continue/.test(b.textContent)).click()); await page.waitForTimeout(120);
    ok(/Treasure hunt cannot go on/.test(await term(page)) && /Where is the treasure hidden/.test(await checkText(page)), '"Continue" in the list begins such a project again');
    await ctx.close();
  }
  {
    // EVERY project can be finished from start to end by following its own hints
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true }), { keep: true });
    const o = out(page);
    await o('sandbox');
    const projects = await page.evaluate(() => window.GREPPO.projects.map((p) => ({ id: p.id, asks: Object.keys(p.vars || {}).filter((k) => !p.vars[k].auto).map((k) => p.vars[k].pick[0]) })));
    const step = async () => { const m = (await checkText(page)).match(/step (\d+) of (\d+)/); return m ? Number(m[1]) : 0; };
    const stuck = [], gaveAway = [], ghostOf = {}, gone = [];
    let steps = 0, withGhost = 0;
    for (const p of projects) {
      await o('build ' + p.id);
      for (const v of p.asks) await o(v);
      for (let guard = 0; guard < 30 && (await step()) > 0; guard++) {
        const before = await step(), cmd = await hintCommand(page);
        // the cave's ghost of this step (see "the ghost of the goal"): it may show only what the step's own text spells out
        const ghosts = await goal(page), told = dishonest(ghosts, await nowText(page));
        steps++; if (ghosts.length) withGhost++;
        ghostOf[p.id + '.' + before] = ghosts.map((x) => x.replace(/@\d+$/, '')).join(' | ');
        if (told) gaveAway.push(p.id + ' step ' + before + ': ' + told);
        if (!cmd) { stuck.push(p.id + ' (no hint at step ' + before + ')'); break; }
        for (let rep = 0; rep < 6 && (await step()) === before; rep++) if (/not there any more/.test(await o(cmd))) gone.push(p.id + ' step ' + before);   // open "add N lines" steps repeat the example
        if ((await step()) === before) { stuck.push(p.id + ' (step ' + before + ': ' + cmd + ')'); break; }
      }
      if ((await step()) > 0) await o('stop');
    }
    const done = (await saved(page)).proj.done;
    ok(stuck.length === 0, 'every project step is solvable with its own hint (' + stuck.join('; ') + ')');
    ok(projects.every((p) => done[p.id] === 1), 'all ' + projects.length + ' projects can be completed (hints used: no solo star)');
    ok(!gone.length && !/not there any more/.test(await term(page)), 'and nothing is missed that is there (' + gone.join(', ') + ')');
    ok(/MASTER BUILDER/.test(await term(page)), 'building them all is celebrated');
    ok(withGhost >= 25 && gaveAway.length === 0 && (await caveErr(page)) === '', 'on the way the cave showed a ghost of the goal for ' + withGhost + ' of ' + steps + ' steps, and never a name or a word that the step itself does not say (' + gaveAway.join('; ') + ')');
    ok(ghostOf['hunt.4'] === 'go:beach' && ghostOf['vault.2'] === 'lock:gold.txt' && ghostOf['vault.6'] === 'write:gold.txt:sparkly' && ghostOf['room.3'] === 'thing:bed.txt' && ghostOf['room.5'] === 'write:lamp.txt:on' && ghostOf['room.8'] === 'thing:?',
      'the ghosts on the way were the right ones: the beach doorway, a padlock for gold.txt, the word sparkly, a bed, "on" for the lamp, a "?" for a thing of the child\'s own choice');
    ok(ghostOf['party.5'] === 'write:guests.txt:+3 lines' && ghostOf['pizza.8'] === 'write:orders.txt:+1 line', 'where lines are still missing the tag counts them down ("+3 lines", "+1 line")');
    ok(ghostOf['codes.4'] === '' && ghostOf['detective.7'] === 'thing:solved.txt' && ghostOf['pizza.6'] === 'thing:answer.txt' && ghostOf['cargo.6'] === 'thing:heaviest.txt', 'the riddles kept their answers: only the file that the step names was shown');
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
    ok(/Try: (touch zoo\/(note|bed)\.txt|mkdir zoo\/secret|cd zoo)$/.test(await sayText(page)), 'after mkdir the tip is about the folder the child just made');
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
    ok(!(await hidden(page, 'mapov')) && (await hidden(page, 'pzov')), 'after the evolution story the map shows the new land first (the piece waits behind it)');
    await mapGo(page);
    ok(!(await hidden(page, 'pzov')) && /New puzzle piece/.test(await page.evaluate(() => document.getElementById('pzTitle').textContent)), 'then a new puzzle piece is awarded');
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
    const end = await mapSays(page);
    ok(!(await hidden(page, 'mapov')) && /whole map is yours/.test(end.title) && /Robert/.test(end.hint) && /Continue/.test(end.close), 'after the last level the map says the whole journey is done (' + end.hint + ')');
    await mapSettled(page);
    const endLook = await mapLook(page), endData = await mapData(page);
    ok(endData.open === '16' && endData.done === '16' && endLook.every((l) => l.fog < 0.01 && l.flag > 0.9), 'no fog is left, and the last flag is up');
    await mapGo(page);
    ok(/picture is complete/.test(await page.evaluate(() => document.getElementById('pzTitle').textContent)), 'finishing the last level completes the picture');
    ok((await page.evaluate(() => document.querySelectorAll('#pzBoard .pzp.on').length)) === 16 && !(await hidden(page, 'pzCert')), 'all pieces are in and the certificate is offered');
    await page.click('#pzCert'); await page.waitForTimeout(150);
    const cert = await page.evaluate(() => (document.querySelector('#certPaper svg') || document.createElement('i')).getAttribute('aria-label') || '');
    ok(!(await hidden(page, 'certov')) && /Certificate/.test(cert) && /\bRobert\b/.test(cert) && /Just for fun - not a qualification/.test(cert), 'the certificate carries the player\'s name and says it is a game award (' + cert + ')');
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
    const panel = async (s) => { const { ctx, page } = await freshPage(browser, seed(s)); await allSteps(page); const t = await checkText(page); await ctx.close(); return t; };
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
    ok((await lesson()) === 1 && !(await allSteps(page)).some((l) => /^\[x\]/.test(l) && /Lock/.test(l)) && (await allSteps(page)).some((l) => /^\[ \]/.test(l) && /Lock/.test(l)), 'chmod +w does not pass for "lock vault.txt"');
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
    // (the pages of the blocks are played on the real terminal: tests/shell.test.mjs tries their examples)
    const arts = await page.evaluate(() => Object.keys(window.GREPPO.articles).filter((id) => !window.GREPPO.blocks.some((b) => b.lessons.some((l) => l.id === id))).map((id) => ({ id, cmds: (window.GREPPO.articles[id].examples || []).map((e) => e.cmd) })));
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
    // (a project goes on only where its place is: here is the office, in the saved world)
    await page.evaluate(() => localStorage.setItem('greppo_sandbox_v1', JSON.stringify({ v: 1, user: 'robert', root: { d: { home: { d: { robert: { d: { office: { d: { 'case.txt': { f: 'Who ate the cake?' } } } } } } } } }, vars: {} }))); await page.reload(); await page.waitForTimeout(300); await dismissArticle(page);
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
    ok(/no such folder/.test(await o('ls constructor/toString/*')) && /hi/.test(await o('cat constructor/toString')), 'ls with a pattern "inside" a file says there is no such folder (and the terminal carries on)');
    // . .. and ~ are folders that already exist — never names for something new
    const listing = async () => (await o('ls -a')).trim();
    const before = await listing();
    ok(/is a folder, not a file/.test(await o('echo hi > ..')) && /is a folder, not a file/.test(await o('echo hi > .')) && /is a folder, not a file/.test(await o('echo hi >> ~')), 'echo will not write "into" . or .. or ~');
    ok(/already exists/.test(await o('mkdir ~')), 'mkdir ~ says the home folder is already there');
    await o('touch ~'); await o('touch ..'); await o('mkdir ..');
    ok((await listing()) === before, 'none of these leaves a stray entry called . or .. or ~ behind (' + before + ')');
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
    await page.evaluate(() => document.querySelector('#trtabs [data-tab="projects"]').click()); await page.waitForTimeout(40);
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

  // ---- the cave: a pixel-art picture of the folder you are in ----
  section('the cave: a picture of the folder');
  {
    const { ctx, page } = await freshPage(browser, seed());
    const r = run(page), o = out(page);
    await caveIdle(page);
    let c = await cave(page);
    ok(c.on && !c.pet, 'the cave is shown in place of the ASCII pet');
    ok(c.room === '~' && !c.lit && c.shown.length === 0 && c.dark.includes('games') && c.dark.includes('welcome.txt'), 'it starts as the home folder, dark: nothing is named until you look around');
    ok(c.stage === 0, 'the hero is at the pet stage of the save (an egg at level 1)');
    ok(await page.evaluate(() => { const v = document.getElementById('scv'), px = v.getContext('2d').getImageData(0, 0, v.width, v.height).data; let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 60) n++; return v.width >= 112 && v.height >= 80 && n > 500; }), 'the picture is really painted (not an empty canvas)');
    const listing = async () => (await o('ls')).split('\n').map((l) => l.trim()).filter(Boolean)[0].split(/\s+/).map((x) => x.replace(/\/$/, '')).sort();
    const home = await listing();
    await caveIdle(page); c = await cave(page);
    ok(c.lit && c.dark.length === 0 && sameList(c.shown, home), 'ls lights the torches: everything ls lists gets a name tag (' + c.shown.join(' ') + ')');
    ok(c.doors.includes('games') && !c.doors.includes('welcome.txt') && c.kind['treasure.txt'] === 'chest' && c.kind['welcome.txt'] === 'sign', 'folders are doorways and files are things (a treasure file is a chest, a welcome file a sign)');
    await r('cd games'); await caveIdle(page); c = await cave(page);
    ok(c.room === '~/games' && !c.lit && c.shown.length === 0 && c.dark.length > 0, 'cd walks through the doorway into a new, dark room');
    const games = await listing();
    await caveIdle(page); c = await cave(page);
    ok(c.lit && sameList(c.shown, games), 'ls lights that room too');
    await r('cd ..'); await caveIdle(page); c = await cave(page);
    ok(c.room === '~' && c.lit && sameList(c.shown, home), 'cd .. walks back out, and a room you have lit stays lit');
    await r('mkdir den'); await caveIdle(page); c = await cave(page);   // mkdir is still locked at level 1
    ok(/earned mkdir/.test(await term(page)) && sameList(c.shown, home), 'a locked command changes nothing in the cave');
    await r('frobnicate'); await caveIdle(page); c = await cave(page);
    ok(c.room === '~' && sameList(c.shown, home), 'an unknown command only makes the hero shrug');
    ok(sameList(await listing(), home), 'the cave is only a view: the folder itself is untouched');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }));
    const r = run(page);
    await caveIdle(page);
    let c = await cave(page);
    ok(c.stage === 3, 'a level-4 save shows the level-4 hero');
    await r('mkdir den'); await caveIdle(page); c = await cave(page);
    ok(!c.lit && sameList(c.shown, ['den']) && sameList(c.doors, ['den']), 'mkdir digs a new doorway — you can see what you made even in a dark room');
    await r('touch den/bed.txt'); await r('cd den'); await caveIdle(page); c = await cave(page);
    ok(c.room === '~/den' && sameList(c.dark, ['bed.txt']) && c.kind['bed.txt'] === 'bed', 'the new room holds what was put into it');
    await r('touch map.txt'); await caveIdle(page); c = await cave(page);
    ok(c.shown.includes('map.txt') && c.kind['map.txt'] === 'map', 'touch puts a new thing on the floor, and its name decides what it looks like');
    await r('touch thing.txt'); await caveIdle(page);
    ok((await cave(page)).kind['thing.txt'] === 'paper', 'an empty file is a blank sheet');
    await r('echo hello > thing.txt'); await caveIdle(page);
    ok((await cave(page)).kind['thing.txt'] === 'scroll', 'writing into it turns the sheet into a scroll');
    await r('cp thing.txt copy.txt'); await caveIdle(page); c = await cave(page);
    ok(c.shown.includes('copy.txt') && c.shown.includes('thing.txt'), 'cp adds the copy and keeps the original');
    await r('mv copy.txt story.txt'); await caveIdle(page); c = await cave(page);
    ok(c.shown.includes('story.txt') && !c.shown.includes('copy.txt') && c.kind['story.txt'] === 'book', 'mv renames the thing (and a story becomes a book)');
    await r('rm thing.txt'); await caveIdle(page); c = await cave(page);
    ok(!c.shown.includes('thing.txt') && !c.dark.includes('thing.txt'), 'rm takes the thing away');
    await r('cd ~/library'); await caveIdle(page);
    ok((await cave(page)).room === '~/library', 'a jump to another branch lands in that room');
    await r('cd'); await r('rm -r den'); await caveIdle(page); c = await cave(page);
    ok(c.room === '~' && !c.shown.includes('den') && !c.dark.includes('den'), 'rm -r closes the doorway');
    await r('ls'); await caveIdle(page); c = await cave(page);
    ok(c.lit && !c.shown.includes('.secret') && !c.dark.includes('.secret'), 'a hidden file is not in the picture after a plain ls');
    await r('ls -a'); await caveIdle(page); c = await cave(page);
    ok(c.ghosts.includes('.secret'), 'ls -a reveals the hidden file as a ghost');
    // a crowded folder
    await r('touch ' + Array.from({ length: 24 }, (_, i) => 'file' + i + '.txt').join(' '));
    await r('mkdir ' + Array.from({ length: 10 }, (_, i) => 'dir' + i).join(' '));
    await r('touch a_really_long_file_name_for_a_small_cave.txt');
    await caveIdle(page); c = await cave(page);
    ok(c.more.length === 2 && c.more.every((t) => /^\+\d+$/.test(t)), 'a crowded folder shows what fits and counts the rest (' + c.more.join(' ') + ')');
    const clash = await page.evaluate(() => {
      const box = document.getElementById('scene').getBoundingClientRect(), bad = [];
      const L = [...document.querySelectorAll('#sclabs .sl:not(.off)')].map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() }));
      L.forEach((a, i) => {
        if (a.r.left < box.left - 1 || a.r.right > box.right + 1) bad.push(a.t + ' sticks out');
        L.slice(i + 1).forEach((b) => { if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 2 && b.r.top < a.r.bottom - 2) bad.push(a.t + ' covers ' + b.t); });
      });
      return bad.join(', ');
    });
    ok(clash === '', 'name tags stay inside the picture and never cover each other (' + clash + ')');
    await ctx.close();
  }
  {
    // the hero grows with the pet
    const found = doneFound(6); found[6] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, lesson: 4, found }));
    const r = run(page);
    await caveIdle(page);
    ok((await cave(page)).stage === 6, 'the hero wears the look of the current stage');
    for (let i = 0; i < 4; i++) { const cmd = await hintCommand(page); if (cmd) await r(cmd); }
    await r('LASER'); await page.waitForTimeout(250);
    if (await page.evaluate(() => !document.getElementById('mx').hidden)) await page.evaluate(() => document.getElementById('mxGo').click());
    await page.waitForTimeout(300); await dismissArticle(page); await caveIdle(page);
    ok(/Level 8 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)) && (await cave(page)).stage === 7, 'levelling up gives the hero the look of the next stage');
    await ctx.close();
  }
  {
    // quest and sandbox are two worlds: the cave follows the one you are in
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { keep: true });
    const r = run(page);
    await page.click('#bMode'); await page.waitForTimeout(250); await caveIdle(page);
    await r('mkdir base'); await caveIdle(page);
    ok((await cave(page)).doors.includes('base'), 'the sandbox has a cave of its own');
    await page.click('#bMode'); await page.waitForTimeout(250); await caveIdle(page);
    let c = await cave(page);
    ok(c.room === '~' && !c.shown.includes('base') && !c.dark.includes('base'), 'back in the quest, the cave shows the quest world');
    await page.click('#bMode'); await page.waitForTimeout(250); await caveIdle(page);
    c = await cave(page);
    ok(c.shown.includes('base') || c.dark.includes('base'), 'and the sandbox cave still has what was built there');
    await ctx.close();
  }

  {
    // a small laptop screen: the cave is shown at 3x, and the window still fits without scrolling
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { viewport: { width: 1366, height: 650 } } });
    await caveIdle(page);
    const m = await page.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(); const sc = q('#scene'); return { w: sc.width, h: sc.height, gap: q('#win').bottom - q('.inrow').bottom, term: q('#term'), rail: q('.rail').width, btns: q('#btns').bottom, vh: innerHeight, vw: innerWidth, doc: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, tag: parseFloat(getComputedStyle(document.querySelector('#sclabs .sl')).fontSize) }; });
    ok(m.w === 576 && m.h === 336 && m.tag === 13, 'on a small laptop screen the cave is drawn at 3x, with bigger name tags (' + m.w + 'x' + m.h + ')');
    ok(m.gap >= 0 && m.gap <= 2 && m.term.width >= 420, 'the terminal fills the rest of the window next to it (no empty strip under the input line)');
    ok(m.btns <= m.vh && m.btns >= m.vh - 30 && m.doc <= m.vh && m.docW <= m.vw, 'the game fills the window exactly: buttons at the bottom edge, nothing to scroll');
    await ctx.close();
  }
  {
    // a big screen gets a 4x cave; a short or narrow window falls back to smaller ones
    const size = async (w, h2) => {
      const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { viewport: { width: w, height: h2 } } });
      await caveIdle(page);
      const r = await page.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), sc = q('#scene'), t = q('#term'), rl = q('.rail'); return { w: sc.width, h: sc.height, right: sc.right, vw: innerWidth, docW: document.documentElement.scrollWidth, term: t.width, side: t.left >= rl.right - 1, inRail: sc.left >= rl.left && sc.right <= rl.right + 1 && sc.right <= t.left + 1, btns: q('#btns').bottom, vh: innerHeight }; });
      await ctx.close(); return r;
    };
    const big = await size(1920, 1000), short = await size(1366, 560), narrow = await size(900, 700), slim = await size(700, 800), stacked = await size(560, 800), frame = await size(1200, 609);
    ok(big.w === 768 && big.h === 448 && big.side && big.inRail && big.term >= 700 && big.btns >= big.vh - 30, 'a big screen shows the cave at 4x beside a wide terminal, filling the window (' + big.w + 'x' + big.h + ')');
    ok(short.w === 384 && short.h === 224 && short.btns <= short.vh, 'a short window keeps the 2x cave so that everything still fits');
    ok(frame.w === 576 && frame.h === 336 && frame.inRail && frame.btns <= frame.vh, 'a window as short as 609 px (the artifact viewer) already gets the 3x cave');
    ok(narrow.side && narrow.inRail && narrow.term >= 420 && narrow.docW <= narrow.vw, 'a narrow window still leaves the terminal a decent width (' + Math.round(narrow.w) + ' cave, ' + Math.round(narrow.term) + ' terminal)');
    ok(slim.w >= 224 && slim.right <= slim.vw && slim.docW <= slim.vw && !stacked.side && stacked.w >= 224 && stacked.right <= stacked.vw && stacked.docW <= stacked.vw, 'a very narrow window (the cave beside or above the terminal) never overflows sideways');
  }

  section('the cave: animations off, reduced motion, broken data');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { keep: true });
    await caveIdle(page);
    ok((await page.textContent('#bAnim')) === 'Animations: on' && (await cave(page)).on && (await saved(page)).anim === undefined, 'an old save (no setting yet) gets the cave');
    await menuClick(page, 'bAnim'); await page.waitForTimeout(150);
    let c = await cave(page);
    ok(!c.on && c.pet && (await page.textContent('#bAnim')) === 'Animations: off' && (await page.evaluate(() => document.getElementById('pet').textContent.trim().length > 3)), '"Animations: off" brings the ASCII pet back');
    ok((await saved(page)).anim === false, 'the choice is saved');
    await run(page)('mkdir den');
    ok(/den\//.test(await out(page)('ls')), 'the game plays the same without the cave');
    await page.reload(); await page.waitForTimeout(400); await dismissArticle(page);
    c = await cave(page);
    ok(!c.on && c.pet && (await page.textContent('#bAnim')) === 'Animations: off', 'and it survives a reload');
    await menuClick(page, 'bAnim'); await page.waitForTimeout(200); await caveIdle(page);
    c = await cave(page);
    ok(c.on && !c.pet && c.room === '~' && (await saved(page)).anim === true, 'switching it back on shows the cave again');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { reducedMotion: 'reduce' } });
    const r = run(page);
    await caveIdle(page);
    await r('ls'); await caveIdle(page);
    let c = await cave(page);
    ok(c.on && c.lit && c.shown.includes('games'), 'with "reduce motion" the cave is still there and ls still lights it');
    await r('mkdir den'); await caveIdle(page);
    await r('cd den'); await caveIdle(page);
    await r('touch bed.txt'); await caveIdle(page);
    c = await cave(page);
    ok(c.room === '~/den' && sameList(c.shown, ['bed.txt']), 'it keeps following the commands, just without the walking and digging');
    ok(await page.evaluate(() => { const t = document.querySelector('#sclabs .sl:not(.off)'); return !!t && getComputedStyle(t).animationName === 'none'; }), 'name tags do not pop in');
    await ctx.close();
  }
  {
    // content.js hands over scene data with a sprite missing: the engine must say so and carry on
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v && v.scene) delete v.scene.sprites.hero; g = v; } }); } });
    const banner = await term(page), c = await cave(page);
    ok(/Content check/.test(banner) && /scene sprite hero is missing/.test(banner), 'broken scene data is reported in the terminal');
    ok(!c.on && c.pet && (await hidden(page, 'bAnim')), 'the game keeps the ASCII pet (and offers no animation switch)');
    ok(/welcome\.txt/.test(await out(page)('ls')), 'and it still plays');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v) delete v.scene; g = v; } }); } });
    const banner = await term(page), c = await cave(page);
    ok(!/Content check/.test(banner) && !c.on && c.pet && /welcome\.txt/.test(await out(page)('ls')), 'with no scene data at all the game runs as it did before the cave');
    await ctx.close();
  }

  {
    // the table of actions names one the cave does not have: say so, keep the ASCII pet, keep playing
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v && v.scene) { v.scene.acts.cat = { fx: 'somersault' }; v.scene.acts.tree = { fx: 'map', prop: 'no_such_sprite' }; } g = v; } }); } });
    const banner = await term(page), c = await cave(page);
    ok(/Content check/.test(banner) && /scene acts ask for something the cave does not have: .*cat/.test(banner) && /tree \(no sprite no_such_sprite\)/.test(banner), 'an action or a sprite that does not exist in the table of actions is reported in the terminal');
    ok(!c.on && c.pet && /Hi!/.test(await out(page)('cat welcome.txt')), 'and the game plays on with the ASCII pet');
    await ctx.close();
  }
  {
    // no table of actions at all: that is broken scene data too
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v && v.scene) delete v.scene.acts; g = v; } }); } });
    const banner = await term(page), c = await cave(page);
    ok(/Content check/.test(banner) && /scene needs its table of actions/.test(banner) && !c.on && c.pet && /welcome\.txt/.test(await out(page)('ls')), 'scene data without the table of actions is reported, and the game plays on with the ASCII pet');
    await ctx.close();
  }

  // ---- what Greppo does for each command ----
  section('the cave: every command has its own action');
  {
    // the ones you watch: reading, sorting, a pipe, the map
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15) }));
    const r = run(page), o = out(page);
    await caveIdle(page);
    const known = await page.evaluate(() => { const A = window.GREPPO.scene.acts; return window.GREPPO.knowledge.map((k) => k.cmd).concat(['pipe', 'set']).filter((c) => !A[c]); });
    ok(known.length === 0, 'every command of the game has an action in the cave (' + known.join(' ') + ')');
    await r('ls'); await caveIdle(page);
    let t = lines(await o('cat welcome.txt'));
    ok(await page.evaluate(() => document.getElementById('scene').dataset.busy === '1'), 'cat starts something in the cave ...');
    await caveIdle(page);
    let s = await sheet(page);
    ok((await act(page)) === 'sheet:read' && s && s.title === 'welcome.txt' && t.length === 2 && sameList(s.rows, t), '... the file unrolls as a scroll with the very lines the terminal printed');
    ok((await overlayFits(page)) === '', 'the scroll stays inside the picture');
    await r('pwd'); await caveIdle(page);
    ok((await sheet(page)) === null && (await act(page)) === 'sign' && sameList(await tags(page), ['/home/robert']), 'the next command sweeps the scroll away; pwd plants a signpost with the path');
    t = lines(await o('sort library/animals.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:sort' && sameList(s.rows, t) && sameList(s.rows, ['bird', 'cat', 'cat', 'cat', 'dog', 'dog']), 'sort: the lines of the scroll walk into A-Z order');
    t = lines(await o('cat library/animals.txt | sort | uniq')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'pipe' && sameList(s.chips, ['cat', 'sort', 'uniq']) && s.title === 'animals.txt' && sameList(s.rows, t) && sameList(s.rows, ['bird', 'cat', 'dog']), 'a pipe: the page goes through every step, and what is left is what the terminal printed');
    t = (await o('cat library/animals.txt | sort | uniq | wc')).trim(); await caveIdle(page); s = await sheet(page);
    ok(s.total === t && /3 lines/.test(s.foot), 'wc at the end of a pipe counts what came down it (' + s.total + ')');
    const tr = lines(await o('tree')); await caveIdle(page);
    const m = await caveMap(page), folders = tr.filter((l) => /\/$/.test(l)).map((l) => l.replace(/^[|` -]+/, '').replace(/\/$/, '')).sort();
    ok((await act(page)) === 'map' && m && folders.length === 7 && sameList(m.filter((x) => !x.at).map((x) => x.name).sort(), folders), 'tree unrolls a map with a chamber for every folder below (' + folders.join(' ') + ')');
    ok(m.filter((x) => x.at).length === 1 && m.find((x) => x.at).name === '~' && m.find((x) => x.name === 'library').files === 5 && m.find((x) => x.name === 'toys').files === 2, 'Greppo stands on the room you are in, and every chamber has a dot for each file in it');
    ok((await overlayFits(page)) === '', 'the map stays inside the picture');
    ok(await page.evaluate(() => [...document.querySelectorAll('#scov .cmap .tn path')].length === 7), 'a tunnel joins every folder to the one it is in');
    await r('cd library'); await caveIdle(page); await r('tree'); await caveIdle(page);
    ok(sameList(await caveMap(page), [{ name: '~/library', files: 5, at: true }]), 'tree in a folder without sub-folders: a map of one chamber');
    await r('cd'); await caveIdle(page);
    await r('mkdir den'); 
    ok(await page.evaluate(() => document.getElementById('scene').dataset.busy === '1') && (await act(page)) === 'dig', 'mkdir: Greppo digs');
    await caveIdle(page);
    ok((await cave(page)).doors.includes('den') && (await caveErr(page)) === '', 'and the new doorway is there when he has finished');
    await ctx.close();
  }
  {
    // the whole catalogue. With "reduce motion" every action shows its result at once, so this also proves that nothing depends on the animation
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15) }), { context: { reducedMotion: 'reduce' } });
    const r = run(page), o = out(page);
    await caveIdle(page); await r('ls'); await caveIdle(page);
    const does = async (cmd, name) => { await r(cmd); await caveIdle(page); await dismissArticle(page); const a = await act(page); return a === name ? '' : cmd + ' -> ' + (a || 'nothing') + ' (not ' + name + ')'; };
    const all = async (list) => { const bad = []; for (const [cmd, name] of list) { const x = await does(cmd, name); if (x) bad.push(x); } return bad.join('; '); };
    let t, s, bad;
    // a file is read
    t = lines(await o('head library/poem.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:top' && s.rows.length === 5 && sameList(s.rows, t), 'head: the page is torn and the first five lines stay');
    t = lines(await o('tail library/poem.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:bottom' && s.rows.length === 5 && sameList(s.rows, t) && /^Folders/.test(s.rows[0]), 'tail: the last five lines stay');
    t = lines(await o('uniq library/animals.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:uniq' && s.rows.length === 6 && sameList(s.rows, t), 'uniq only squeezes out a line that repeats its neighbour (here: none)');
    t = lines(await o('uniq library/numbers.txt')); await caveIdle(page);
    ok(sameList((await sheet(page)).rows, t) && sameList(t, ['3', '1', '2', '5']), 'uniq: the second of two equal neighbours is squeezed out (3 1 2 2 5 becomes 3 1 2 5)');
    t = lines(await o('rev library/colors.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:mirror' && sameList(s.rows, t) && s.rows[0] === 'der', 'rev: every line is turned over');
    t = lines(await o('tr a-z A-Z library/colors.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:swap' && sameList(s.rows, t) && s.rows[0] === 'RED', 'tr: the letters are swapped');
    t = lines(await o('cut -c1-3 library/colors.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:cut' && sameList(s.rows, t) && s.rows[1] === 'ora', 'cut: only the piece of each line stays');
    t = lines(await o('nl library/colors.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:number' && s.nums === '123456' && sameList(s.rows.map((x) => x.replace(/\s+/g, ' ')), t.map((x) => x.trim().replace(/\s+/g, ' '))), 'nl: a number is stamped on every line');
    t = (await o('wc library/poem.txt')).trim(); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:count' && s.total.length > 4 && t.indexOf(s.total) === 0 && /6 lines/.test(s.foot) && /words/.test(s.foot) && /letters/.test(s.foot), 'wc: the lines are counted off and the totals are the terminal\'s (' + s.total + ')');
    t = lines(await o('grep letters library/poem.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'sheet:search' && s.rows.length === 1 && t.length === 1 && t[0].endsWith(s.rows[0]) && sameList(s.marks, ['Letters', 'letters']), 'grep word file: only the lines with the word stay, and the word is marked');
    // searching the cave
    await r('grep cat'); await caveIdle(page);
    ok((await act(page)) === 'scan' && sameList((await tags(page)).sort(), ['\u00d71', '\u00d73']), 'grep word: the things and tunnels with the word in them are tagged with how often');
    await r('find ball.txt'); await caveIdle(page);
    ok((await act(page)) === 'search' && sameList(await tags(page), ['box/toys/ball.txt']), 'find: the doorway that leads to the file is tagged with the way to it');
    await r('find welcome.txt'); await caveIdle(page);
    ok(sameList(await tags(page), ['here!']), 'find: a file in this very room is simply pointed out');
    bad = await all([['find nothing.txt', 'search'], ['grep zzzz', 'scan'], ['ls -l', 'light:long'], ['ls box', 'light:peek'], ['ls *.txt', 'light:pick'], ['cd .', 'here'], ['cd nowhere', 'bonk'], ['cd welcome.txt', 'bonk'], ['cat nothing.txt', 'shrug'], ['cat box', 'shrug'], ['frobnicate', 'shrug']]);
    ok(bad === '', 'looking, and getting it wrong, each have their own action (' + bad + ')');
    await r('ls box'); await caveIdle(page);
    ok(/clue\.txt\s+mystery\.txt\s+toys\//.test((await tags(page)).join('|')), 'ls folder: Greppo holds a lantern into the tunnel and reads off what is in there');
    const sizes = lines(await o('ls -l')).filter((l) => /^-/.test(l)).map((l) => l.trim().split(/\s+/)[1]).sort(); await caveIdle(page);
    ok(sizes.length >= 2 && sameList((await tags(page)).sort(), sizes), 'ls -l: every thing gets a tag with its size (' + sizes.join(' ') + ')');
    // changes
    bad = await all([['mkdir den', 'dig'], ['touch bowl.txt', 'drop'], ['touch bowl.txt', 'poke'], ['echo food > bowl.txt', 'write'], ['echo more >> bowl.txt', 'write'], ['cp bowl.txt copy.txt', 'copy'], ['cp bowl.txt den', 'far'], ['mv copy.txt den', 'carry'],
      ['mv bowl.txt dish.txt', 'rename'], ['chmod -w dish.txt', 'padlock'], ['chmod -w dish.txt', 'poke'], ['echo x > dish.txt', 'locked-thing'], ['rm dish.txt', 'locked-thing'], ['chmod +w dish.txt', 'padlock'], ['touch den/bed.txt', 'far'], ['mkdir den/attic', 'far'], ['rm den/bed.txt', 'far'], ['rm dish.txt', 'smash'], ['rm -r den', 'smash']]);
    ok(bad === '', 'making, writing, copying, moving, locking and removing each have their own action (' + bad + ')');
    await r('touch a.txt'); await r('mv a.txt b.txt'); await caveIdle(page);
    ok(sameList(await tags(page), ['a.txt \u2192 b.txt']), 'mv to a new name: the name tag is written again');
    await r('echo one > b.txt'); await r('echo two >> b.txt'); await caveIdle(page);
    ok(sameList(await tags(page), ['+1 line']), 'echo >> adds a line');
    await r('rm b.txt'); await caveIdle(page);
    await r('echo "<b>bold</b> & co" > odd.txt'); t = lines(await o('cat odd.txt')); await caveIdle(page); s = await sheet(page);
    ok(sameList(s.rows, ['<b>bold</b> & co']) && sameList(s.rows, t) && (await page.evaluate(() => !document.querySelector('#scov .sheet b'))), 'text that looks like markup is just text on the scroll');
    await r('rm odd.txt'); await caveIdle(page);
    // the computer says something about itself
    await r('whoami'); await caveIdle(page);
    ok((await act(page)) === 'tell:me' && sameList(await tags(page), ['robert']), 'whoami: a name badge');
    t = lines(await o('id')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'card' && s.title === 'ID card' && s.rows.join(' ') === t[0] && (await page.evaluate(() => !!document.querySelector('#scov .idc .ph img'))), 'id: an ID card with Greppo\'s picture and what id printed');
    t = lines(await o('date')); await caveIdle(page);
    ok((await act(page)) === 'tell:time' && sameList(await tags(page), [t[0].replace(/\s+/g, ' ')]) && (await page.evaluate(() => document.querySelectorAll('#scov .clk i').length === 2)), 'date: a clock with two hands and the date');
    t = lines(await o('cal')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'calendar' && s.title === t[0].trim() && sameList(s.rows, t.slice(1).map((x) => x.trim())) && (await page.evaluate(() => { const d = document.querySelectorAll('#scov .today'); return d.length === 1 && d[0].textContent === '1'; })), 'cal: a wall calendar with today ringed');
    await r('history'); await caveIdle(page);
    ok((await act(page)) === 'trail' && /cal \u2192 history$/.test((await tags(page))[0] || ''), 'history: the trail of the last commands');
    t = lines(await o('du welcome.txt')); await caveIdle(page);
    ok((await act(page)) === 'weigh' && sameList(await tags(page), ['size ' + t[0].trim().split(/\s+/)[0]]), 'du: the thing goes on the scales and gets its size');
    await r('df'); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'gauge' && s.title === 'greppo-disk' && /12M used of 100M/.test(s.rows.join('|')) && (await page.evaluate(() => document.querySelector('#scov .tank i').style.width === '12%')), 'df: the disk is a tank, filled as far as it is used');
    t = lines(await o('stat treasure.txt')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'inspect' && s.title === 'treasure.txt' && sameList(s.rows, t.slice(1).map((x) => x.trim())), 'stat: the label of the thing, read through a magnifier');
    await r('ps'); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'crew:list' && sameList(s.rows, ['1 system', '42 greppo-pet', '77 music-box', '88 games']) && (await page.evaluate(() => document.querySelectorAll('#scov .cr img').length === 4)), 'ps: every running program is a little creature with its number');
    await r('top'); await caveIdle(page);
    ok((await act(page)) === 'crew:busy' && (await page.evaluate(() => document.querySelectorAll('#scov .load').length === 4)), 'top: the same creatures, with a bar for how busy each is');
    await r('kill 77'); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'zap' && sameList(s.rows, ['1 system', '42 greppo-pet', '88 games']), 'kill: the one with that number is struck out of the list');
    bad = await all([['kill 1', 'shrug'], ['kill 77', 'shrug'], ['which nothing', 'shrug']]);
    ok(bad === '', 'a kill or a which that finds nothing is a shrug (' + bad + ')');
    await r('hero=robert'); await caveIdle(page);
    ok((await act(page)) === 'tell:keep' && sameList(await tags(page), ['hero = robert']), 'name=value: the word drops into a labelled box');
    await r('env'); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'shelf' && s.rows.includes('USER robert') && s.rows.includes('hero robert'), 'env: a shelf of labelled boxes, your own among them');
    await r('which ls'); await caveIdle(page);
    ok((await act(page)) === 'tell:where' && sameList(await tags(page), ['/bin/ls']), 'which: a signpost to where the command lives');
    // other computers, scripts, loops
    await r('ping greppo.world'); await caveIdle(page);
    ok((await act(page)) === 'bounce' && (await tags(page)).includes('awake!'), 'ping: the ball comes back and the other computer is awake');
    t = lines(await o('curl greppo.world')); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'fetch' && s.title === 'greppo.world' && sameList(s.rows, t), 'curl: the page that was fetched unrolls');
    await r('echo mkdir lab > spell.sh'); await r('echo touch lab/flask.txt >> spell.sh'); await r('run spell.sh'); await caveIdle(page);
    ok((await act(page)) === 'wake' && (await cave(page)).doors.includes('lab'), 'run: the script is read out line by line, then the cave shows what it did');
    await r('repeat 3 echo hi'); await caveIdle(page);
    ok((await act(page)) === 'loop' && sameList((await tags(page)).sort(), ['hi', '\u00d73']), 'repeat: so many times round, then what the command inside does');
    await r('echo hello cave'); await caveIdle(page);
    ok((await act(page)) === 'say' && sameList(await tags(page), ['hello cave']), 'echo: Greppo says it');
    bad = await all([['man ls', 'book'], ['help', 'book'], ['clear', 'sweep'], ['dance', 'locked'], ['meow', 'locked']]);
    ok(bad === '', 'the manual, the broom, and toys that belong to the Sandbox (' + bad + ')');
    ok((await caveErr(page)) === '' && (await overlayFits(page)) === '', 'none of it trips the cave up');
    // the Sandbox toys
    await page.click('#bMode'); await page.waitForTimeout(250); await caveIdle(page);
    bad = await all([['dance', 'dance'], ['meow', 'visitor'], ['woof', 'visitor'], ['rainbow', 'rainbow'], ['magic', 'sparkle'], ['hello', 'wave'], ['fortune', 'crystal']]);
    t = lines(await out(page)('fortune')); await caveIdle(page);
    ok(bad === '' && t[0].indexOf((await tags(page))[0]) > 0, 'in the Sandbox the toys play: a dance, a visitor, a rainbow, sparkles, a wave, and a crystal ball that says the fortune (' + bad + ')');
    ok((await caveErr(page)) === '', 'and the cave is still fine');
    await ctx.close();
  }
  {
    // a command that is still locked, and the same story twice: with the cave and without
    const { ctx, page } = await freshPage(browser, seed());
    const r = run(page);
    await caveIdle(page);
    await r('whoami'); await caveIdle(page);
    ok((await act(page)) === 'locked' && (await tags(page)).length === 0, 'a command that is not earned yet shows its lock and nothing else');
    await r('cat welcome.txt | rev'); await caveIdle(page);
    await ctx.close();
    const story = ['ls', 'cat welcome.txt', 'mkdir den', 'touch den/bowl.txt', 'echo food > den/bowl.txt', 'cp den/bowl.txt .', 'mv bowl.txt dish.txt', 'sort library/animals.txt | uniq', 'chmod -w dish.txt', 'rm dish.txt', 'echo mkdir lab > spell.sh', 'run spell.sh', 'repeat 2 touch again.txt',
      'find dish.txt', 'grep cat', 'tree', 'hero=robert', 'echo $hero', 'kill 42', 'ps', 'cd den', 'cd ..', 'ls -la', 'tree'];
    const told = async (anim) => {
      const p2 = await freshPage(browser, seed({ lvl: 15, found: doneFound(15), anim }));
      const rr = run(p2.page); let text = '';
      for (const c of story) text = await rr(c);
      if (anim) await caveIdle(p2.page);
      const e = anim ? await caveErr(p2.page) : '';
      await p2.ctx.close(); return { text, e };
    };
    const withCave = await told(true), without = await told(false);
    {
      // a mistake inside the cave's own code must never stop the game: break something the wc action needs, on purpose
      const p3 = await freshPage(browser, seed({ lvl: 15, found: doneFound(15) }));
      const o3 = out(p3.page), before = pageErrors.length;
      await caveIdle(p3.page);
      await p3.page.evaluate(() => { Element.prototype.insertAdjacentHTML = function () { throw new Error('broken on purpose'); }; });
      const printed = (await o3('wc welcome.txt')).trim();
      await p3.page.waitForFunction(() => document.getElementById('scene').dataset.busy === '0', null, { timeout: 8000 }).catch(() => {});
      const st = await p3.page.evaluate(() => ({ err: document.getElementById('scene').dataset.err || '', input: document.getElementById('in').value, sheets: document.querySelectorAll('#scov .sheet').length }));
      const mine = pageErrors.slice(before), onlyTheCave = mine.length > 0 && mine.every((e) => /^CONSOLE cave:/.test(e));
      pageErrors.length = before;   // that one error was the point of this test: it is checked right here, not at the end
      ok(/^2 \d+ \d+\s+welcome\.txt$/.test(printed) && st.err === '1' && st.input === '' && onlyTheCave, 'if showing an action goes wrong, the terminal has still answered, the mistake is noted (data-err) and logged, and nothing else breaks (' + mine.join(' | ').slice(0, 80) + ')');
      await run(p3.page)('ls'); await caveIdle(p3.page);
      const c3 = await cave(p3.page);
      ok(c3.on && c3.lit && c3.shown.includes('welcome.txt') && /welcome\.txt/.test(await term(p3.page)), 'and the cave carries on with the next command');
      await p3.ctx.close();
    }
    ok(withCave.text.length > 1500 && withCave.text === without.text && withCave.e === '', 'the cave is only a view: ' + story.length + ' commands print exactly the same and leave the same folders with the cave switched on or off');
  }

  section('the cave on a phone');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { hasTouch: true, viewport: { width: 390, height: 844 } }, query: '?tap=1' });
    await caveIdle(page);
    const m = await page.evaluate(() => {
      const q = (s) => document.querySelector(s).getBoundingClientRect(), sc = q('#scene'), rail = document.querySelector('.rail'), bs = document.getElementById('barStage');
      return { on: document.body.classList.contains('scn'), w: sc.width, h: sc.height, left: sc.left, right: sc.right, vw: innerWidth, vh: innerHeight, barStage: getComputedStyle(bs).display !== 'none' ? bs.textContent : '',
        railStage: getComputedStyle(document.getElementById('stage')).display, hintBottom: q('#bHint').bottom, scroll: document.documentElement.scrollHeight, railFits: rail.scrollHeight <= rail.clientHeight + 1, term: q('#term').height };
    });
    ok(m.on && m.w >= m.vw - 8 && m.left >= 0 && m.right <= m.vw && m.h > 215 && m.h < 240, 'a tall phone gets the cave from edge to edge with all 7 rows (' + Math.round(m.w) + 'x' + Math.round(m.h) + ')');
    ok(/^Stage: \S/.test(m.barStage) && m.railStage === 'none', 'the stage name is in the window bar');
    ok(m.hintBottom <= m.vh && m.scroll <= m.vh && m.railFits && m.term >= 56, 'the phone layout still fits the screen with the cave in it');
    await ctx.close();
  }
  for (const anim of [true, false]) {
    // a short screen (a small phone, or a browser with its bars showing): the side rail has to scroll
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3), anim }), { context: { hasTouch: true, viewport: { width: 360, height: 640 } }, query: '?tap=1' });
    // the rail settles a moment after loading (Greppo's first words, the tiles): wait for the task to be in view rather than for a fixed time
    await page.waitForFunction(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), rail = q('.rail'), now = q('#check .now'); return now.height > 0 && now.top >= rail.top - 1 && now.bottom <= rail.bottom + 1; }, null, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(200);
    const m = await page.evaluate(() => {
      const q = (s) => document.querySelector(s).getBoundingClientRect(), rail = q('.rail'), now = q('#check .now'), sc = q('#scene');
      const R = document.querySelector('.rail');
      return { on: document.body.classList.contains('scn'), check: q('#tapbar [data-act="check"]').bottom, btns: q('#btns').top, hint: q('#bHint').bottom, vh: innerHeight, scrolled: R.scrollTop, caveH: sc.height,
        nowIn: now.height > 0 && now.top >= rail.top - 1 && now.bottom <= rail.bottom + 1, caveIn: sc.height > 0 && sc.top >= rail.top - 1 && sc.bottom <= now.top + 1 };
    });
    const which = 'short phone, cave ' + (anim ? 'on' : 'off') + ': ';
    ok(m.on === anim && m.check <= m.btns + 1 && m.hint <= m.vh, which + 'the Check button and the bottom buttons are never cut off');
    ok(m.nowIn, which + 'the current step is in view');
    if (anim) ok(m.caveIn && m.caveH > 130 && m.caveH < 175, which + 'the cave is the shorter 5-row one and sits above the step');
    // squeeze the rail on purpose (as a tall tile bar or the keyboard would): the step must be scrolled back into view
    await page.addStyleTag({ content: '.rail{max-height:' + (anim ? 205 : 80) + 'px!important;min-height:0!important}' });
    await page.click('#bHint'); await page.waitForTimeout(500);
    const z = await page.evaluate(() => {
      const q = (s) => document.querySelector(s).getBoundingClientRect(), rail = q('.rail'), now = q('#check .now'), sc = q('#scene'), R = document.querySelector('.rail');
      return { over: R.scrollHeight > R.clientHeight + 1, scrolled: R.scrollTop, nowIn: now.height > 0 && now.top >= rail.top - 1 && now.bottom <= rail.bottom + 1, cavePinned: sc.top >= rail.top - 1 && sc.bottom <= now.top + 1 };
    });
    ok(z.over && z.scrolled > 10 && z.nowIn, which + 'when the rail is squeezed it scrolls to keep the current step in view');
    if (anim) ok(z.cavePinned, which + 'and the cave stays pinned above it');
    await ctx.close();
  }
  for (const vh of [844, 700]) {
    // what an action puts over the picture must fit the phone's small cave: the 7-row one and the 5-row one
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15) }), { context: { hasTouch: true, viewport: { width: 390, height: vh } }, query: '?tap=1' });
    const r = run(page), bad = [];
    await caveIdle(page);
    for (const c of ['ls', 'cat welcome.txt', 'cat library/poem.txt | sort | head | nl', 'tree', 'cal', 'ps', 'id', 'env', 'date', 'find ball.txt', 'ping greppo.world', 'curl greppo.world', 'history']) {
      await r(c); await caveIdle(page);
      const f = await overlayFits(page); if (f) bad.push(c + ': ' + f);
    }
    const m = await caveMap(page), rows = await page.evaluate(() => document.getElementById('scene').getBoundingClientRect().height);
    await r('tree'); await caveIdle(page);
    ok(bad.length === 0 && (await caveErr(page)) === '', 'phone, ' + Math.round(rows) + ' px cave: scrolls, boards and tags all stay inside the picture (' + bad.join(' | ') + ')');
    ok((await caveMap(page)).length >= 6 && (await overlayFits(page)) === '', 'phone, ' + Math.round(rows) + ' px cave: the map of the tunnels fits too (' + (await caveMap(page)).length + ' chambers)');
    // a tree too wide and too deep for a small cave is folded, never squeezed
    const folded = () => page.evaluate(() => {
      const rooms = [...document.querySelectorAll('#scov .cmap .rm')], row = {};
      rooms.forEach((e) => { const t = Math.round(e.getBoundingClientRect().top); row[t] = (row[t] || 0) + 1; });
      return { n: rooms.length, side: Math.max(...Object.values(row)), plus: [...document.querySelectorAll('#scov .cmap .rm.plus')].map((e) => e.textContent).join(), cut: document.querySelectorAll('#scov .cmap .deep').length };
    });
    await r('mkdir -p deep/deeper/deepest/bottom'); await r('mkdir w1 w2 w3 w4 w5'); await caveIdle(page);
    await r('tree'); await caveIdle(page);
    const wide = await folded();
    ok(wide.side <= 6 && /^\+\d+$/.test(wide.plus) && wide.cut >= 1 && (await overlayFits(page)) === '', 'phone, ' + Math.round(rows) + ' px cave: of eleven folders the map shows as many as fit side by side and "' + wide.plus + '" for the rest (' + wide.side + ' in a row)');
    await r('cd deep'); await caveIdle(page); await r('tree'); await caveIdle(page);
    const deep = await folded();
    ok((vh === 700 ? deep.n === 3 && deep.cut === 1 : deep.n === 4 && deep.cut === 0) && (await overlayFits(page)) === '', 'phone, ' + Math.round(rows) + ' px cave: four folders one inside the other — the ' + (vh === 700 ? 'short cave shows three and dots for "more below"' : 'tall cave shows all four') + ' (' + deep.n + ' chambers)');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { hasTouch: true, viewport: { width: 320, height: 568 } }, query: '?tap=1' });
    await page.waitForTimeout(300);
    let c = await cave(page);
    ok(!c.on && c.pet, 'a very short phone screen keeps the small ASCII pet instead of the cave');
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400);
    c = await cave(page);
    ok(c.on && !c.pet && c.room === '~', 'and gets the cave as soon as the screen is tall enough');
    await ctx.close();
  }

  // ---- the cave shows what the step wants: a ghost of the goal ----
  section('the cave: the ghost of the goal');
  {
    // Level 2 opens with "Create a new folder called den." - a state of the world, so it has a ghost
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, found: doneFound(1) }));
    const r = run(page), o = out(page);
    const settle = async () => { await caveIdle(page); await dismissArticle(page); await page.waitForTimeout(330); };
    await settle();
    let g = await goal(page), w = await wantTags(page);
    ok(/Create a new folder called den/.test(await nowText(page)) && g.length === 1 && /^door:den@\d+$/.test(g[0]), 'a folder the step wants is a ghost doorway (' + g.join(' | ') + ')');
    ok(w.length === 1 && w[0].text === 'den/' && !w[0].word, 'with a dotted name tag, even before the room is lit');
    let c = await cave(page);
    ok(!c.lit && !c.shown.includes('den') && !c.dark.includes('den') && !/den/.test(await o('ls')), 'the ghost is not a thing: there is no folder den, and ls does not list it');
    await settle();
    ok((await saved(page)).task === 0 && sameList(await goal(page), g), 'looking around does not do the step, and the ghost stays');
    const left = w[0].left;
    await r('mkdir den'); await settle();
    const real = await page.evaluate(() => { const e = document.querySelector('#sclabs .sl.d[data-n="den"]:not(.want)'); return e ? Math.round(parseFloat(e.style.left)) : -99; });
    ok(Math.abs(real - left) <= 1, 'the real doorway is dug exactly where its ghost stood (' + left + ' and ' + real + ')');
    g = await goal(page);
    ok(/empty file den\/bowl\.txt/.test(await nowText(page)) && sameList(g, ['via:den']) && (await wantTags(page)).length === 0, 'what is wanted in another room: a star in the doorway that leads to it (' + g.join(' | ') + ')');
    await r('cd den'); await settle();
    g = await goal(page); w = await wantTags(page);
    ok(g.length === 1 && /^thing:bowl\.txt@\d+$/.test(g[0]) && w.length === 1 && w[0].text === 'bowl.txt' && w[0].k === 'bowl', 'inside, the wanted file is a pale thing that already has its look - a bowl (' + g.join(' | ') + ')');
    await r('touch bowl.txt'); await settle();
    g = await goal(page);
    ok(/folder called toys/.test(await nowText(page)) && sameList(g, ['via:..']), 'the next thing is wanted outside: the star marks the way out (' + g.join(' | ') + ')');
    await r('cd'); await settle();
    g = await goal(page);
    ok(g.length === 1 && /^door:toys@\d+$/.test(g[0]) && sameList((await wantTags(page)).map((x) => x.text), ['toys/']), 'at home it is a ghost doorway again (' + g.join(' | ') + ')');
    await r('mkdir toys'); await settle();
    ok(/Write the word food into den\/bowl\.txt/.test(await nowText(page)) && sameList(await goal(page), ['via:den']), 'a word wanted in a file of another room: the star again');
    await r('cd den'); await settle();
    g = await goal(page); w = await wantTags(page);
    ok(sameList(g, ['write:bowl.txt:food']) && w.length === 1 && w[0].word && w[0].text === 'food' && w[0].n === 'bowl.txt', 'a word that must be written into a file: a quill over the file and the word on a dotted tag');
    ok((await cave(page)).kind['bowl.txt'] === 'bowl', 'the bowl is still empty');
    await r('echo food > bowl.txt'); await settle();
    ok((await cave(page)).kind['bowl.txt'] === 'bowl_full' && (await goal(page)).length === 0, 'written: the bowl is full; the question that comes next has no ghost');
    await r('only fish'); await settle();
    ok(sameList(await goal(page), ['write:bowl.txt:yummy']), 'answered: the ghost moves on to the next word (yummy)');
    ok((await caveErr(page)) === '', 'the ghosts never trip the cave');
    await ctx.close();
  }
  {
    // WHAT, never HOW: a step about a command has no ghost; going somewhere is Greppo's shadow in the doorway
    const { ctx, page } = await freshPage(browser, seed({ lvl: 0 }));
    const r = run(page);
    const settle = async () => { await caveIdle(page); await dismissArticle(page); await page.waitForTimeout(330); };
    await settle();
    const first = await page.evaluate(() => window.GREPPO.levels[0].lessons[0].tasks[0].check);
    ok(('ran' in first) && (await goal(page)).length === 0 && (await wantTags(page)).length === 0, 'a step that asks for a command (not for a change in the world) has no ghost');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 0, lesson: 1 }));     // nav.move: cd games, cd .., cd pictures, cd home
    const r = run(page);
    const settle = async () => { await caveIdle(page); await dismissArticle(page); await page.waitForTimeout(330); };
    await settle();
    ok(/Go into the folder games/.test(await nowText(page)) && sameList(await goal(page), ['go:games']), 'a place to go to: Greppo\'s shadow stands in that doorway');
    // the step can change without a command (the lesson buttons): the ghost follows by itself
    await page.click('#lprev'); await settle();
    const back = await nowText(page);
    ok(!/Go into the folder games/.test(back) && back.length > 0 && (await goal(page)).length === 0, 'back to the lesson before with a button: its first step is about a command, and the shadow is gone');
    await page.click('#lnext'); await settle();
    ok(/Go into the folder games/.test(await nowText(page)) && sameList(await goal(page), ['go:games']), 'forward again: the shadow is back in the doorway');
    await r('cd games'); await settle();
    ok(/Go up one folder/.test(await nowText(page)) && (await goal(page)).length === 0, 'a step that checks the typed command (cd ..) shows nothing');
    await r('cd ..'); await settle();
    const t = await nowText(page), m = t.match(/folder (\w+)/);
    ok(!!m && sameList(await goal(page), ['go:' + m[1]]), 'the next place (' + (m && m[1]) + ') gets the shadow');
    await r('cd ' + m[1]); await settle();
    const home = await hintCommand(page);
    ok(/^cd( ~)?$/.test(home || '') && sameList(await goal(page), ['go:..']), 'going home from a sub-folder: the shadow stands in the way out');
    await ctx.close();
  }
  {
    // things to delete and to lock; a rename is "this one goes, that one comes"
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, lesson: 4 }));     // make.check: test/, a.txt, ok, b.txt, c.txt, rm -r test
    const r = run(page);
    const settle = async () => { await caveIdle(page); await dismissArticle(page); await page.waitForTimeout(330); };
    await settle();
    const seen = [];
    for (let i = 0; i < 8 && (await nowText(page)); i++) {
      const cmd = await hintCommand(page), g = await goal(page);
      seen.push(cmd + ' => ' + g.join(' | '));
      if (/^mv /.test(cmd)) { await r('cd test'); await settle(); seen.push('(inside) => ' + (await goal(page)).join(' | ')); await r('cd'); await settle(); }
      await r(cmd); await settle();
    }
    const has = (re) => seen.some((x) => re.test(x));
    ok(has(/^mkdir test => door:test@\d+$/) && has(/^rm -r (~\/)?test => gone:test$/), 'a checkpoint played by its hints: the folder to make is a ghost doorway, the folder to delete gets a red cross (' + seen.join(' ; ') + ')');
    ok(has(/^\(inside\) => (gone:b\.txt \| thing:c\.txt@\d+|thing:c\.txt@\d+ \| gone:b\.txt)$/), 'a rename: the old name is crossed out and the new one stands beside it as a ghost');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 10, lesson: 1, found: doneFound(10) }));     // guard.lock
    const r = run(page);
    const settle = async () => { await caveIdle(page); await dismissArticle(page); await page.waitForTimeout(330); };
    await settle();
    let g = await goal(page);
    ok(g.length === 1 && /^thing:vault\.txt@\d+$/.test(g[0]), 'a file to make with a word inside: its ghost (' + g.join(' | ') + ')');
    await r('echo gold > vault.txt'); await settle();
    ok(sameList(await goal(page), ['lock:vault.txt']), 'a file to lock: a ghost padlock over it');
    await r('chmod -w vault.txt'); await settle();
    ok(!(await goal(page)).includes('lock:vault.txt'), 'locked: the ghost padlock is gone');
    await ctx.close();
  }
  {
    // A riddle keeps its answer: the ghost shows a name or a word only if the step's own text spells it out.
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true }), { keep: true });
    const o = out(page);
    const settle = async () => { await caveIdle(page); await page.waitForTimeout(330); };
    await o('sandbox');
    const thief = await page.evaluate(() => { const p = window.GREPPO.projects.find((x) => x.id === 'detective'); return Object.keys(p.vars).filter((k) => p.vars[k].auto).map((k) => p.vars[k].pick); });
    await o('build detective'); await o('office');
    for (let i = 0; i < 6; i++) { const cmd = await hintCommand(page); await o(cmd); }
    await settle();
    const text = await nowText(page), name = (await saved(page)).proj.cur.vals.thief;
    ok(/Who did it\?/.test(text) && thief.length === 1 && thief[0].includes(name) && !spells(text, name), 'the detective\'s last step asks who the thief is - and does not say it');
    let g = await goal(page);
    ok(g.length === 1 && /^thing:solved\.txt@\d+$/.test(g[0]), 'the cave shows the file to make (the step names it) ...');
    await o('touch solved.txt'); await settle();
    g = await goal(page);
    const shown = await page.evaluate(() => document.getElementById('sclabs').textContent + ' ' + (document.getElementById('scene').dataset.goal || ''));
    ok(sameList(g, ['write:solved.txt:?']) && !shown.includes(name), '... and that something must be written into it - but not the name: the tag says "?" (' + g.join(' | ') + ')');
    await o('stop');
    await o('build codes'); await o('falcon');
    for (let i = 0; i < 3; i++) { const cmd = await hintCommand(page); await o(cmd); }
    await settle();
    ok(/do what the message tells you/.test(await nowText(page)) && (await goal(page)).length === 0, 'a step that only says "do what the message tells you" has no ghost: the folder it wants stays a secret');
    await ctx.close();
  }
  {
    // a wanted file shows as it will look: an empty bed, a bowl that is full because it must hold the word food
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true }), { keep: true });
    const o = out(page);
    await o('sandbox'); await o('build room'); await o('myroom');
    const looks = {};
    for (let i = 0; i < 7; i++) {
      const cmd = await hintCommand(page);
      await caveIdle(page); await page.waitForTimeout(330);
      (await wantTags(page)).forEach((w) => { if (!w.word) looks[w.text] = w.k; });
      await o(cmd);
    }
    ok(looks['bed.txt'] === 'bed' && looks['lamp.txt'] === 'lamp' && looks['cat.txt'] === 'cat' && looks['bowl.txt'] === 'bowl_full', 'the ghost of a file has the look the real file will have: a bed, a lamp that is off, a cat, a bowl that is full (' + JSON.stringify(looks) + ')');
    await ctx.close();
  }
  {
    // the ghost waits while an action plays, stands still with "reduce motion", and is gone with the cave switched off
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, found: doneFound(1) }), { context: { reducedMotion: 'reduce' } });
    await caveIdle(page); await dismissArticle(page); await page.waitForTimeout(330);
    const g = await goal(page);
    ok(g.length === 1 && /^door:den@/.test(g[0]) && (await caveErr(page)) === '', 'with "reduce motion" the ghost is there too');
    await menuClick(page, 'bAnim'); await page.waitForTimeout(200);
    await run(page)('mkdir den'); await page.waitForTimeout(150);
    ok(!(await cave(page)).on && /empty file den\/bowl\.txt/.test(await nowText(page)), 'with the cave switched off the step is done just the same');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, found: doneFound(1) }));
    const r = run(page);
    await caveIdle(page); await dismissArticle(page); await page.waitForTimeout(330);
    const op = () => page.evaluate(() => { const e = document.querySelector('#sclabs .sl.want'); return e ? Number(getComputedStyle(e).opacity) : -1; });
    ok((await op()) === 1, 'the dotted tag is plain to see while nothing is playing');
    await r('touch treasure2.txt'); await page.waitForTimeout(420);
    const busy = await page.evaluate(() => document.getElementById('scene').dataset.busy), mid = await op();
    ok(busy === '1' && mid < 0.2, 'while an action plays the ghost steps aside (' + mid + ')');
    await caveIdle(page); await page.waitForTimeout(450);
    ok((await op()) === 1, 'and comes back when it is over');
    await ctx.close();
  }

  // ---- the Sandbox is a house: the name of a file decides its look ----
  section('the cave: a room you furnish');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15) }), { keep: true });
    const r = run(page), o = out(page);
    ok(/Sandbox toy/.test(await o('things')), 'things is a Sandbox command: in the quest it stays locked like the other toys');
    await o('sandbox'); await r('mkdir myroom'); await r('cd myroom'); await caveIdle(page);
    await r('touch lamp.txt'); await r('touch tv.txt'); await r('touch sofa.txt'); await r('touch lampoon.txt'); await caveIdle(page);
    let k = (await cave(page)).kind;
    ok(k['lamp.txt'] === 'lamp' && k['tv.txt'] === 'tv' && k['sofa.txt'] === 'sofa', 'a file called lamp, tv or sofa looks like one in the cave');
    ok(k['lampoon.txt'] === 'paper', 'the name must be the whole word: lampoon.txt is a plain sheet of paper');
    await r('echo on > lamp.txt'); await r('echo cartoons >> tv.txt'); await caveIdle(page);
    k = (await cave(page)).kind;
    ok(k['lamp.txt'] === 'lamp_on' && k['tv.txt'] === 'tv_on', 'some things change when something is written into them: the lamp and the tv are switched on');
    ok(lines(await o('cat lamp.txt'))[0] === 'on', 'the look is only a picture of the file: the lamp holds the word that was written');
    await r('touch my-plants.txt'); await r('touch red_car2.txt'); await r('touch Robot.txt'); await caveIdle(page);
    k = (await cave(page)).kind;
    ok(k['my-plants.txt'] === 'plant' && k['red_car2.txt'] === 'car' && k['Robot.txt'] === 'bot', 'the word may be one of several in the name, in the plural, or in capitals (' + [k['my-plants.txt'], k['red_car2.txt'], k['Robot.txt']].join(' ') + ')');
    const list = await o('things');
    const words = await page.evaluate(() => window.GREPPO.scene.things.map((t) => (t.word || t.has || [])[0]).filter(Boolean));
    ok(words.length > 50 && words.every((x) => spells(list, x)) && /touch lamp\.txt/.test(list) && /echo on >> lamp\.txt/.test(list), 'things lists every name that has a look (' + words.length + ') and says how to switch a lamp on');
    ok((await act(page)) === 'book', 'and Greppo holds up the book while it does');
    ok(/things/.test(await o('games')), 'games tells that things is there');
    ok((await caveErr(page)) === '', 'no trouble in the cave');
    await ctx.close();
  }
  {
    // every look that the list promises is really drawn: a file with that name gets a sprite of its own
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15) }), { keep: true });
    const r = run(page), o = out(page);
    await o('sandbox');
    const words = await page.evaluate(() => window.GREPPO.scene.things.filter((t) => t.word).map((t) => ({ w: t.word[0], sprite: t.sprite, full: t.full || '' })));
    const wrong = [];
    for (let i = 0; i < words.length; i += 8) {
      const part = words.slice(i, i + 8), dir = 'r' + i;
      await r('mkdir ' + dir); await r('cd ' + dir);
      for (const x of part) await r('touch ' + x.w + '.txt');
      await caveIdle(page);
      let k = (await cave(page)).kind;
      part.forEach((x) => { if (k[x.w + '.txt'] !== x.sprite) wrong.push(x.w + ' is ' + k[x.w + '.txt']); });
      for (const x of part) if (x.full) await r('echo x >> ' + x.w + '.txt');
      await caveIdle(page);
      k = (await cave(page)).kind;
      part.forEach((x) => { if (x.full && k[x.w + '.txt'] !== x.full) wrong.push(x.w + ' (written) is ' + k[x.w + '.txt']); });
      await r('cd ..');
    }
    ok(words.length >= 45 && wrong.length === 0, 'all ' + words.length + ' named things get their own picture, and the ones that can be switched on or filled change when written into (' + wrong.join(', ') + ')');
    ok((await caveErr(page)) === '', 'drawing them all gives no trouble');
    await ctx.close();
  }

  // ---- short sounds for what happens in the cave ----
  section('the cave: sounds');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15), muted: false }), { init: fakeAudio });
    const r = run(page);
    const au = () => page.evaluate(() => ({ made: window.__au.made, n: window.__au.tones + window.__au.hiss, hiss: window.__au.hiss, max: window.__au.loud.length ? Math.max(...window.__au.loud) : 0 }));
    await caveIdle(page);
    let a0 = await au();
    await r('ls'); await caveIdle(page);
    let a1 = await au();
    ok(sameList(await heard(page), ['torch']) && a1.n - a0.n >= 2 && a1.hiss > a0.hiss, 'ls: the torches catch with a whoosh (a tone and a hiss)');
    await r('ls'); await caveIdle(page);
    ok(sameList(await heard(page), ['pop']), 'the room is lit already: the second ls only pops');
    await r('mkdir den'); await caveIdle(page);
    let h = await heard(page);
    ok(h.length >= 3 && h[h.length - 1] === 'open' && h.slice(0, -1).every((x) => x === 'dig'), 'mkdir: a knock for every swing of the pickaxe, then the doorway opens (' + h.join(' ') + ')');
    await r('cat welcome.txt'); await caveIdle(page);
    ok(sameList(await heard(page), ['hop', 'unroll']), 'cat: Greppo hops over and the scroll unrolls - the sounds of the command before are forgotten');
    await r('rm -r den'); await caveIdle(page);
    ok(sameList(await heard(page), ['crumble']), 'rm -r: the tunnel crumbles');
    await r('frobnicate'); await caveIdle(page);
    ok(sameList(await heard(page), ['nope']), 'a word that is no command: a soft "uh-uh" with the shrug');
    await r('touch a1.txt a2.txt a3.txt a4.txt a5.txt a6.txt'); await caveIdle(page);
    ok(sameList(await heard(page), ['pop']), 'six things at once are shown at once, with one sound - never a pile');
    await r('cat library/animals.txt | sort | uniq'); await page.waitForTimeout(350);
    await r('pwd'); await caveIdle(page);
    ok(sameList(await heard(page), ['pop']), 'a new command cuts the old action short: what was left of it stays silent');
    a1 = await au();
    ok(a1.made === 1 && a1.max > 0.01 && a1.max <= 0.75, 'everything goes through one sound card, and nothing is loud (' + a1.max.toFixed(3) + ' at most)');
    const names = await page.evaluate(() => Object.keys(window.GREPPO.scene.sounds));
    ok(names.length >= 40 && names.includes('torch') && names.includes('open'), 'the sounds are content: ' + names.length + ' recipes in scene.json');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15) }), { init: fakeAudio });      // sound off (as every other test here)
    const r = run(page);
    await caveIdle(page);
    await r('ls'); await r('mkdir den'); await caveIdle(page); await r('cat welcome.txt'); await caveIdle(page);
    const made = () => page.evaluate(() => window.__au.made + window.__au.tones + window.__au.hiss);
    ok((await made()) === 0 && (await heard(page)).length === 0, 'with sound off the cave is silent: nothing is played and no sound card is even asked for');
    await menuClick(page, 'bSound'); await page.waitForTimeout(100);
    await r('cat welcome.txt'); await caveIdle(page);
    ok((await page.textContent('#bSound')) === 'Sound: on' && sameList(await heard(page), ['hop', 'unroll']) && (await made()) > 0, 'the Sound switch in the Menu turns the cave\'s sounds on as well');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15), muted: false }), { context: { reducedMotion: 'reduce' }, init: fakeAudio });
    const r = run(page);
    await caveIdle(page);
    await r('mkdir den'); await caveIdle(page); await page.waitForTimeout(80);
    ok(sameList(await heard(page), ['open']), 'with "reduce motion" an action is one still picture and has one sound: its last');
    await r('cat library/animals.txt | sort | uniq'); await caveIdle(page); await page.waitForTimeout(80);
    ok((await heard(page)).length === 1, 'even a whole pipe');
    await ctx.close();
  }
  {
    // scene data without sounds: a silent cave, and nothing breaks
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3), muted: false }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v && v.scene) delete v.scene.sounds; g = v; } }); } });
    const r = run(page);
    await caveIdle(page);
    await r('ls'); await r('mkdir den'); await caveIdle(page);
    const c = await cave(page);
    ok(!/Content check/.test(await term(page)) && c.on && c.shown.includes('den') && (await heard(page)).length === 0 && (await caveErr(page)) === '', 'without a sounds table the cave plays on in silence');
    await ctx.close();
  }

  // ---- a tap on the cave: the last action once more, slowly ----
  section('the cave: once more, slowly');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15) }));
    const r = run(page), o = out(page);
    const st = () => page.evaluate(() => { const e = document.getElementById('scene'), d = e.dataset; return { again: e.classList.contains('again'), replay: Number(d.replay || 0), slow: d.slow || '', busy: d.busy, act: d.act || '', room: d.room, hint: getComputedStyle(document.getElementById('scagain')).display !== 'none' }; });
    const settle = async () => { await caveIdle(page); await page.waitForTimeout(330); };
    await settle();
    let s = await st();
    ok(!s.again && !s.hint, 'before the first command there is nothing to show again (no "again" mark in the corner)');
    await page.click('#scene'); await page.waitForTimeout(120);
    ok((await st()).replay === 0, 'and a click on the cave does nothing');
    const t = lines(await o('cat welcome.txt')); await settle();
    s = await st();
    ok(s.again && s.hint && s.act === 'sheet:read', 'after a command the corner of the cave shows the "again" mark');
    const before = { term: await term(page), ls: await o('ls'), save: JSON.stringify(await saved(page)) };
    await settle();
    await o('cat welcome.txt'); await settle();
    const t0 = await term(page), save0 = JSON.stringify(await saved(page));
    await page.click('#scene'); await page.waitForTimeout(200);
    s = await st();
    ok(s.replay === 1 && s.slow === '1' && s.busy === '1', 'a click on the cave plays the last action once more, at half speed');
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id === 'in'), 'the keyboard stays in the command line');
    await settle();
    const sh = await sheet(page);
    s = await st();
    ok(s.act === 'sheet:read' && sh && sameList(sh.rows, t) && s.busy === '0', 'it is the same action, with the same lines on the scroll');
    await page.waitForTimeout(700);
    ok((await st()).slow === '', 'afterwards the cave is back at its usual speed');
    ok((await term(page)) === t0 && JSON.stringify(await saved(page)) === save0, 'showing it again types nothing, runs nothing and saves nothing');
    // a command that changed the folder: the picture goes back to the moment before, the files do not
    await r('mkdir den'); await settle();
    const lsA = await o('ls'); await settle();
    await r('mkdir attic'); await settle();
    await page.click('#scene'); await page.waitForTimeout(150);
    const mid = await page.evaluate(() => !!document.querySelector('#sclabs .sl.d[data-n="attic"]:not(.off)'));
    await settle();
    const c = await cave(page);
    ok((await st()).replay === 2 && (await act(page)) === 'dig' && c.shown.includes('attic') && c.shown.includes('den'), 'mkdir once more: the doorway is dug again (' + (mid ? 'tag kept' : 'tag hidden') + ' while digging), and at the end the picture is the folder as it is');
    const lsB = await o('ls');
    ok((lsB.match(/attic\//g) || []).length === 1 && !/attic/.test(lsA) && !/\w/.test((await o('ls attic')).replace(/\(?empty\)?/i, '')), 'nothing was made twice: the folder is there once, and empty');
    await settle();
    // a walk: back to where the walk began, then through the door again
    await r('cd den'); await settle();
    await page.click('#scene'); await page.waitForTimeout(250);
    const during = (await st()).room;
    await settle();
    s = await st();
    ok(during === '~' && s.room === '~/den' && s.act === 'walk' && /~\/den\$/.test(await page.evaluate(() => document.getElementById('ps').textContent)), 'cd once more: Greppo starts at home again and walks through the doorway - the prompt never left den');
    // the wrong command is shown again as well
    await r('frobnicate'); await settle();
    await page.click('#scene'); await settle();
    ok((await st()).act === 'shrug' && (await caveErr(page)) === '', 'a shrug can be seen again too');
    // something else changed the world: there is nothing honest to show again
    await r('ls'); await settle();
    ok((await st()).again, '(ls can be shown again ...)');
    await page.click('#bMode'); await settle();      // the Sandbox button: another world, and no command was typed
    s = await st();
    const n = s.replay;
    await page.click('#scene'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => document.body.classList.contains('sb')) && !s.again && (await st()).replay === n, '... but not after the Sandbox button: in another world the old action cannot be shown again');
    await ctx.close();
  }
  {
    // the same world, but the player was moved without a command (a lesson button puts him home): nothing to show again
    const { ctx, page } = await freshPage(browser, seed({ lvl: 0, lesson: 1 }));
    const again = () => page.evaluate(() => ({ on: document.getElementById('scene').classList.contains('again'), n: Number(document.getElementById('scene').dataset.replay || 0), room: document.getElementById('scene').dataset.room }));
    const settle = async () => { await caveIdle(page); await dismissArticle(page); await page.waitForTimeout(330); };
    await settle();
    await run(page)('cd games'); await settle();
    const a1 = await again();
    await page.click('#lprev'); await settle();
    const a2 = await again();
    await page.click('#scene'); await page.waitForTimeout(150);
    ok(a1.on && a1.room === '~/games' && a2.room === '~' && !a2.on && (await again()).n === 0, 'after the walk into games it can be shown again; once a button has put the player home it cannot');
    await ctx.close();
  }
  {
    // the sounds come again with the action - but not the sounds of typing
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15), muted: false }), { init: fakeAudio });
    const r = run(page);
    await caveIdle(page);
    await r('ls'); await caveIdle(page); await page.waitForTimeout(330);
    const lit1 = await heard(page);
    await page.click('#scene'); await page.waitForTimeout(700); await caveIdle(page);
    ok(sameList(lit1, ['torch']) && sameList(await heard(page), ['torch']) && (await cave(page)).lit, 'ls once more: the room goes dark again and the torches catch a second time (not the "pop" of a room that is lit already)');
    await r('mkdir den'); await caveIdle(page); await page.waitForTimeout(330);
    const first = await heard(page);
    await page.click('#scene'); await page.waitForTimeout(100);
    await caveIdle(page); await page.waitForTimeout(100);
    const again = await heard(page), kinds = (l) => [...new Set(l)].join(' ');
    ok(first.length >= 3 && again.length >= 3 && kinds(again) === kinds(first) && again[again.length - 1] === 'open', 'once more, with its sounds: the knocks of the pickaxe, then the doorway opens (' + again.join(' ') + ')');
    await ctx.close();
  }
  {
    // on a phone: a tap, and no keyboard pops up
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { hasTouch: true, viewport: { width: 390, height: 844 } }, query: '?tap=1' });
    const r = run(page);
    await caveIdle(page);
    await r('ls'); await caveIdle(page); await page.waitForTimeout(330);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.tap('#scene'); await page.waitForTimeout(150);
    const d = await page.evaluate(() => ({ replay: document.getElementById('scene').dataset.replay || '', focus: document.activeElement ? document.activeElement.id : '' }));
    ok(d.replay === '1' && d.focus !== 'in', 'phone: a tap on the cave shows the action again, and the keyboard stays away');
    await caveIdle(page);
    ok((await cave(page)).lit && (await caveErr(page)) === '', 'the room is lit again at the end');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { reducedMotion: 'reduce' } });
    const r = run(page);
    await caveIdle(page);
    await r('mkdir den'); await caveIdle(page); await page.waitForTimeout(330);
    await page.click('#scene'); await page.waitForTimeout(150); await caveIdle(page);
    const c = await cave(page);
    ok((await page.evaluate(() => document.getElementById('scene').dataset.replay)) === '1' && c.shown.includes('den') && (await caveErr(page)) === '', 'with "reduce motion" a click shows the still picture again, and nothing breaks');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }));
    await menuClick(page, 'bHow'); await page.waitForTimeout(100);
    const how = await page.evaluate(() => (document.getElementById('howov').hidden ? '' : document.getElementById('howov').innerText));
    ok(/dotted outline is what the step wants/i.test(how) && /Tap the cave to see the last action again, slowly/i.test(how), '"How to play" explains the dotted ghost and the tap (the play screen itself gets no new words)');
    await ctx.close();
  }

  // ---- less on the screen: a status bar, a menu, one step at a time ----
  section('a tidy screen');
  {
    // the start screen keeps the title and the explanation (for the grown-up who opens the page)
    const { ctx, page } = await freshPage(browser, null, { context: { viewport: { width: 1280, height: 800 } } });
    const shown = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; }, sel);
    ok((await shown('.title')) && (await shown('.foot')) && !(await shown('#btns')), 'the start screen shows the title and the explanation, and no game buttons');
    await page.fill('#nameIn', 'Robert'); await page.click('#startBtn'); await page.waitForTimeout(300);
    ok(!(await shown('.title')) && !(await shown('.foot')) && !(await page.evaluate(() => !!document.querySelector('.hintbar'))), 'in the game the title, the long explanation and the tip line under the input are gone');
    const t = await term(page);
    ok(/Welcome, Robert!/.test(t) && /Press Hint/.test(t) && !/safe pretend terminal/.test(t), 'a new player gets a one-line welcome');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { viewport: { width: 1280, height: 800 } } });
    const r = run(page);
    await caveIdle(page);
    const buttons = () => page.evaluate(() => [...document.querySelectorAll('#btns > button')].filter((b) => !b.hidden && b.getBoundingClientRect().width > 0).map((b) => b.textContent.trim()));
    ok(sameList(await buttons(), ['Hint', 'Map', 'Puzzle', 'Sandbox', 'Practice', 'Menu']) && (await hidden(page, 'menu')), 'six buttons are always there; the rest waits in the Menu');
    const t = await term(page);
    ok(/Welcome back, Robert!/.test(t) && !/safe pretend terminal/.test(t) && !/Type a command and press/.test(t), 'a returning player is greeted in three words');
    const bar = await page.evaluate(() => { const d = (id) => getComputedStyle(document.getElementById(id)).display, tx = (id) => document.getElementById(id).textContent; return { lvl: tx('barLvl'), same: tx('barLvl') === tx('lvl'), stage: tx('barStage'), railLvl: d('lvl'), railStage: d('stage'), lock: d('lock'), barLock: d('barLock'), barLvlShown: d('barLvl') !== 'none' && d('barStage') !== 'none' }; });
    ok(/Level 4 of 16/.test(bar.lvl) && /lesson 1 of 5/.test(bar.lvl) && bar.same && bar.stage === 'Stage: Junior' && bar.barLvlShown && bar.railLvl === 'none' && bar.railStage === 'none', 'the window bar shows the level, the lesson and the stage (they are no longer lines of their own)');
    ok(bar.lock === 'none' && bar.barLock !== 'none' && (await page.evaluate(() => { const a = document.getElementById('barLock'), b = document.getElementById('lock'); return a.textContent === b.textContent && a.textContent.replace(/\s/g, '') === '_____' && parseFloat(getComputedStyle(a).fontSize) >= 18; })), 'the secret letters are in the bar too, big enough to read');
    // the Menu
    await page.click('#bMenu'); await page.waitForTimeout(80);
    const m = await page.evaluate(() => { const e = document.getElementById('menu'), q = e.getBoundingClientRect(); return { open: !e.hidden, exp: document.getElementById('bMenu').getAttribute('aria-expanded'), items: [...e.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent.trim()), inside: q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight, above: q.bottom <= document.getElementById('bMenu').getBoundingClientRect().top + 1 }; });
    ok(m.open && m.exp === 'true' && sameList(m.items, ['How to play', 'Hot keys', 'My commands', 'Story', 'Sound: off', 'Animations: on', 'Full screen', 'Back to start', 'Reset progress']), 'the Menu holds everything that is rarely needed (' + m.items.join(', ') + ')');
    ok(m.inside && m.above, 'it opens above its button, inside the window');
    await page.keyboard.press('Escape'); await page.waitForTimeout(50);
    ok((await hidden(page, 'menu')) && (await page.getAttribute('#bMenu', 'aria-expanded')) === 'false', 'Esc closes it');
    await page.click('#bMenu'); await page.click('#term'); await page.waitForTimeout(50);
    ok(await hidden(page, 'menu'), 'a click anywhere else closes it');
    await menuClick(page, 'bSound');
    ok((await hidden(page, 'menu')) && (await page.textContent('#bSound')) === 'Sound: on' && (await saved(page)).muted === false, 'choosing something does it and closes the Menu (the sound is on now)');
    await menuClick(page, 'bSound');   // off again
    await menuClick(page, 'bHow');
    const how = await page.evaluate(() => (document.getElementById('howov').hidden ? '' : document.getElementById('howov').innerText));
    ok(/How to play/.test(how) && /nothing on a real computer can be changed/.test(how) && /brackets/.test(how) && /Hint/.test(how) && /Check/.test(how) && /doorways are folders/.test(how) && /help/.test(how), '"How to play" keeps the explanations that used to be on the screen all the time');
    await page.click('#howClose');
    ok(await hidden(page, 'howov'), 'and it closes again');
    // one step at a time
    const steps = () => page.evaluate(() => { const c = document.getElementById('check'); return { text: c.innerText, lines: c.innerText.split('\n').filter(Boolean), now: (c.querySelector('.now') || {}).innerText || '', open: document.getElementById('stepsBtn').getAttribute('aria-expanded') }; });
    let s = await steps();
    ok(s.open === 'false' && s.lines.length === 2 && /^\[ \] \[ \] \[ \] step 1 of 3/.test(s.lines[0]) && s.lines[1] === s.now && s.now.length > 10, 'the task panel shows a row of boxes and only the step to do now (' + s.now + ')');
    await page.click('#stepsBtn'); await page.waitForTimeout(40);
    const o = await steps(), tasks = o.lines.filter((l) => /^\[.\]/.test(l));
    ok(o.open === 'true' && tasks.length === 3 && tasks[0].slice(4) === s.now && tasks[1].length > 10 && !s.text.includes(tasks[1].slice(4)), 'a click on the boxes opens the whole list of the lesson, which was not on screen before');
    await page.click('#stepsBtn'); await page.waitForTimeout(40);
    s = await steps();
    ok(s.open === 'false' && s.lines.length === 2, 'another click folds it again');
    const cmd = await hintCommand(page); await r(cmd); await page.waitForTimeout(200);
    s = await steps();
    ok(/^\[x\] \[ \] \[ \] step 2 of 3/.test(s.lines[0]) && s.now === tasks[1].slice(4), 'finishing a step ticks a box and shows the next step');
    ok(!(await sayText(page)).includes(s.now.slice(0, 20)), 'Greppo no longer repeats the step that is shown right under his words');
    // the Sandbox
    await page.click('#bMode'); await page.waitForTimeout(250);
    const intro = async () => { const all = await term(page); return all.slice(all.lastIndexOf('Sandbox mode!')).split('\n').filter(Boolean); }, first = await intro();
    ok(first.length === 2 && /^\u23f3 15 min to play here\. .{40,70}$/.test(first[1]), 'the first time the Sandbox explains its clock in one line (' + first[1] + ')');
    await page.click('#bMode'); await page.waitForTimeout(100); await page.click('#bMode'); await page.waitForTimeout(150); const again = await intro();
    ok(again.length === 1 && /^Sandbox mode! Welcome back, everything is as you left it\. \(/.test(again[0]) && /projects/.test(again[0]) && /games/.test(again[0]) && /quest/.test(again[0]) && !/tic-tac-toe/.test(again[0]), 'entering the Sandbox again prints one short line: ' + again.join(' / '));
    const g = await out(page)('games');
    ok(/tic-tac-toe/.test(g) && /battleship/.test(g) && /sudoku/.test(g) && /meow/.test(g) && /symbols/.test(g), 'the games and toys are listed by one command: games');
    const free = await checkText(page);
    ok(free.split('\n').filter(Boolean).length === 2 && /Quest waiting/.test(free) && /Projects/.test(free) && /build/.test(free), 'the free-play panel is two short lines');
    await r('build'); await page.waitForTimeout(120);
    const ask = await page.evaluate(() => (document.getElementById('check').querySelector('.now') || {}).innerText || '');
    ok(ask.length > 10 && !(await sayText(page)).includes(ask.replace(/^\?\s*/, '').slice(0, 20)), 'a project asks for its name once (Greppo only says how to answer)');
    await r(''); await page.waitForTimeout(150);   // Enter alone: Greppo picks a name
    const c1 = await hintCommand(page); await r(c1); await page.waitForTimeout(200);
    const pj = await checkText(page);
    ok(/\[x\] 1 done/.test(pj) && (pj.match(/\[ \]/g) || []).length === 1, 'finished project steps fold into one line on a computer too');
    await ctx.close();
  }
  {
    // a phone: status in the bar (with the letters), six buttons that fit, the menu inside the screen
    const found = doneFound(3); found[3] = [1, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found }), { context: { hasTouch: true, viewport: { width: 390, height: 844 } }, query: '?tap=1' });
    await caveIdle(page);
    const b = await page.evaluate(() => {
      const d = (id) => getComputedStyle(document.getElementById(id)).display, tx = (id) => document.getElementById(id).textContent, btns = document.getElementById('btns');
      return { lvl: tx('barLvl'), lock: tx('barLock'), sameLock: tx('barLock') === tx('lock'), lockShown: d('barLock') !== 'none', railLock: d('lock'), stage: tx('barStage'), dots: getComputedStyle(document.querySelector('.bar .dot')).display, name: d('barName'),
        fits: btns.scrollWidth <= btns.clientWidth + 1, six: [...btns.querySelectorAll(':scope > button')].filter((x) => !x.hidden).length, menuText: getComputedStyle(document.querySelector('#bMenu .mt')).display, menuLabel: document.getElementById('bMenu').getAttribute('aria-label'),
        caption: !!document.querySelector('#tapbar .taphint'), bar: document.querySelector('.bar').getBoundingClientRect().height };
    });
    ok(b.lvl === 'Level 4 \u00b7 1/5' && b.stage === 'Stage: Junior' && b.dots === 'none' && b.name === 'none' && b.bar < 44, 'a phone shows a short status line in the bar (' + b.lvl + ')');
    ok(b.lockShown && b.sameLock && b.lock.replace(/\s/g, '') === '_C_U_' && b.railLock === 'none', 'the secret letters are in the bar on a phone (' + b.lock + ')');
    ok(b.six === 6 && b.fits && b.menuText === 'none' && b.menuLabel === 'Menu', 'the six buttons fit across the phone without scrolling (the menu is its three bars)');
    ok(!b.caption, 'after the first level the "tap the pieces" line is no longer shown');
    await page.evaluate(() => document.getElementById('bMenu').click()); await page.waitForTimeout(80);
    const m = await page.evaluate(() => { const e = document.getElementById('menu'), q = e.getBoundingClientRect(); return { open: !e.hidden, inside: q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight, n: [...e.querySelectorAll('button')].filter((x) => !x.hidden).length }; });
    ok(m.open && m.inside && m.n === 9, 'the Menu opens inside the phone screen');
    // held sideways there is no room for nine rows: they stand in two columns
    await page.evaluate(() => document.getElementById('bMenu').click()); await page.setViewportSize({ width: 780, height: 390 }); await page.waitForTimeout(120); await page.evaluate(() => document.getElementById('bMenu').click()); await page.waitForTimeout(80);
    const wide = await page.evaluate(() => { const e = document.getElementById('menu'), q = e.getBoundingClientRect(); return !e.hidden && q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && [...e.querySelectorAll('button')].filter((x) => !x.hidden).every((x) => { const r = x.getBoundingClientRect(); return r.top >= q.top && r.bottom <= q.bottom && r.height >= 30 && x.scrollWidth <= x.clientWidth + 1; }); });
    ok(wide, 'and all of it is in view on a phone held sideways, too');
    await page.evaluate(() => document.getElementById('bMenu').click()); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(120); await page.evaluate(() => document.getElementById('bMenu').click()); await page.waitForTimeout(80);
    await page.evaluate(() => document.getElementById('bHow').click()); await page.waitForTimeout(80);
    const card = await page.evaluate(() => { const q = document.querySelector('#howov .card').getBoundingClientRect(); return { top: q.top, bottom: q.bottom, vh: innerHeight, menu: document.getElementById('menu').hidden }; });
    ok(card.top >= 0 && card.bottom <= card.vh && card.menu, '"How to play" fits the phone screen');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed(), { context: { hasTouch: true, viewport: { width: 390, height: 844 } }, query: '?tap=1' });
    await page.waitForTimeout(200);
    ok(/tap the right pieces/.test(await page.evaluate(() => (document.querySelector('#tapbar .taphint') || {}).textContent || '')), 'a beginner on a phone still gets the "tap the pieces" line (level 1)');
    await ctx.close();
  }

  // ---- the world map: a picture of the journey, closed by fog until a level is reached ----
  section('the world map: lands under fog');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3), pz: 3, pzSeen: 3, seenArt: { 'view.peek': 1 } }), { keep: true });
    const T = await page.evaluate(() => { const G = window.GREPPO; return { titles: G.levels.map((l) => l.title), teach: G.levels.map((l) => (G.roadmap.find((r) => (r.levelIds || []).includes(l.id)) || {}).teach || ''), mapTitle: G.map.title }; });
    const before = JSON.stringify(await saved(page)), said = await term(page);
    await mapOpen(page);
    ok(!(await hidden(page, 'mapov')) && !(await hidden(page, 'mapbox')) && (await hidden(page, 'mapgrid')), 'the Map button opens a picture of the world (not the list of regions)');
    const spots = await mapSpots(page), d = await mapData(page);
    ok(spots.length === 16 && spots.slice(0, 3).every((p) => p.state === 'done') && spots[3].state === 'cur' && spots.slice(4).every((p) => p.state === 'fog'), 'every level is a place: three finished, the one in play, twelve under fog');
    ok(d.open === '4' && d.done === '3' && d.cur === '3', 'the picture tells how far the journey went (' + JSON.stringify(d) + ')');
    const look = await mapLook(page), show = (L) => L.map((l) => l.fog.toFixed(2) + '/' + l.mark.toFixed(2)).join(' ');
    ok(look.slice(0, 4).every((l) => l.fog < 0.01 && l.mark > 0.6), 'the lands that were reached are out of the fog, each with its landmark (' + show(look.slice(0, 4)) + ')');
    ok(look.slice(4).every((l) => l.fog > 0.8 && l.mark < 0.1), 'every other land lies under fog and nothing of its landmark shows (' + show(look.slice(4)) + ')');
    ok(look.slice(0, 3).every((l) => l.flag > 0.9) && look.slice(3).every((l) => l.flag < 0.5), 'a flag stands on every finished place, and on no other (' + look.map((l) => l.flag.toFixed(1)).join(' ') + ')');
    ok(look[3].hero > 40 && look.every((l, i) => i === 3 || l.hero === 0), 'Greppo stands beside the place in play, and nowhere else (' + look.map((l) => l.hero).join(' ') + ')');
    ok(look[0].frame === 1, 'the frame of the map is never under fog');
    ok(spots.slice(0, 4).every((p, i) => p.label.includes(T.titles[i])) && spots.slice(4).every((p, i) => /not discovered yet/.test(p.label) && !p.label.includes(T.titles[i + 4])), 'a discovered place is named; a place under fog keeps its name to itself');
    ok((await page.evaluate(() => document.getElementById('mapcv').getAttribute('aria-label'))) === T.mapTitle + ': 4 of 16 lands discovered', 'the picture has words for a screen reader');
    // the place in play is chosen to begin with
    let m = await mapSays(page);
    ok(m.title === T.mapTitle && d.sel === '3' && m.tag === T.titles[3] && m.info.includes(T.titles[3]) && /You are here/.test(m.info) && m.info.includes(T.teach[3]) && !m.replay, 'the place in play is chosen: its name, what its region teaches, "you are here"');
    // a finished place
    await mapPick(page, 1); m = await mapSays(page);
    ok(m.tag === T.titles[1] && /Level 2/.test(m.info) && /Completed/.test(m.info) && m.info.includes(T.teach[1]) && m.info.replace(/\s/g, '').includes(WORDS[1]) && m.replay, 'a finished place shows its word and offers "Replay this level"');
    // a place under fog
    await mapPick(page, 9); m = await mapSays(page);
    ok(m.tag === '???' && /Level 10/.test(m.info) && /Under the fog/.test(m.info) && /when Level 9 is finished/.test(m.info) && !m.replay, 'a place under fog only says when its fog will lift');
    ok(!m.info.includes(T.titles[9]) && !m.info.includes(T.teach[9]) && !m.info.replace(/\s/g, '').includes(WORDS[9]), 'and gives away neither its name, nor what it teaches, nor its word');
    // a keyboard can walk the places
    await page.focus('#mappl .mpl[data-idx="2"]'); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
    ok((await mapData(page)).sel === '2' && (await page.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains('mpl') && a.dataset.idx === '2' && a.getAttribute('aria-pressed') === 'true'; })), 'a place can be chosen from the keyboard, and the keyboard keeps its place');
    // only a view
    await page.evaluate(() => document.getElementById('mapClose').click()); await page.waitForTimeout(80);
    ok((await hidden(page, 'mapov')) && (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'in', 'Close puts the map away and the typing line is ready again');
    ok(JSON.stringify(await saved(page)) === before && (await term(page)) === said, 'looking at the map changes nothing: not the save, not the terminal');
    // ...and nothing that the next save would write down
    const key = (v) => JSON.stringify([v.lvl, v.lesson, v.task, v.found, v.pz, v.mode, v.grad]);
    await run(page)('pwd');
    ok(key(await saved(page)) === key(JSON.parse(before)) && /Level 4 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'the journey is exactly where it was after the map has been looked at');
    ok(/lifts the fog from a new land on the Map/.test(await page.evaluate(() => document.getElementById('howov').textContent)), '"How to play" tells what the Map is for');
    await ctx.close();
  }
  {
    // the very beginning: one land, everything else closed
    const { ctx, page } = await freshPage(browser, seed());
    await mapOpen(page);
    const d = await mapData(page), look = await mapLook(page), spots = await mapSpots(page);
    ok(d.open === '1' && d.done === '0' && d.cur === '0' && spots[0].state === 'cur' && spots.slice(1).every((p) => p.state === 'fog'), 'at the very beginning only the first land is known');
    ok(look[0].fog < 0.01 && look[0].mark > 0.6 && look.slice(1).every((l) => l.fog > 0.8 && l.mark < 0.1), 'and the picture shows just that: one land, the rest is closed');
    ok(look[0].frame === 1 && look[0].hero > 20 && look.every((l) => l.flag < 0.5), 'with its frame clear of fog, Greppo at home, and not a single flag yet');
    await ctx.close();
  }
  {
    // the end of the journey: no fog anywhere, and every place can be played again
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }));
    await mapOpen(page);
    const d = await mapData(page), look = await mapLook(page), spots = await mapSpots(page);
    ok(d.open === '16' && d.done === '16' && spots.every((p) => p.state === 'done') && look.every((l) => l.fog < 0.01 && l.mark > 0.6 && l.flag > 0.9), 'when the quest is finished no fog is left anywhere, and a flag stands on every place');
    await mapPick(page, 15);
    ok((await mapSays(page)).replay, 'and the last place can be played again like any other');
    await ctx.close();
  }

  section('the world map: a new land appears');
  {
    const found = doneFound(6); found[6] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, lesson: 4, found, pz: 6, pzSeen: 6 }), { keep: true });
    const T = await page.evaluate(() => ({ titles: window.GREPPO.levels.map((l) => l.title), mapTitle: window.GREPPO.map.title }));
    const r = run(page);
    for (let i = 0; i < 4; i++) { const c = await hintCommand(page); if (c) await r(c); }
    // every letter is found but the word is not typed yet: on the map this place is still the one in play
    await mapOpen(page);
    const pre = await mapData(page), preSpot = (await mapSpots(page))[6], preSays = await mapSays(page), preLook = await mapLook(page);
    ok(pre.done === '6' && pre.cur === '6' && pre.open === '7' && preSpot.state === 'cur' && /You are here/.test(preSays.info) && !preSays.replay && preLook[6].flag < 0.5 && preSays.info.replace(/\s/g, '').includes('LASER'),
      'with every letter found but the word not yet typed, the place is still the one in play: no flag, no Replay (' + JSON.stringify(pre) + ')');
    await page.evaluate(() => document.getElementById('mapClose').click()); await page.waitForTimeout(60);
    await r('LASER'); await page.waitForTimeout(250);
    // the first picture of the show, read in the same breath as the press that starts it
    const first = await page.evaluate((look) => {
      document.getElementById('mxGo').click();
      const o = { look: (new Function('return (' + look + ')()'))(), d: Object.assign({}, document.getElementById('mapbox').dataset), shown: !document.getElementById('mapov').hidden };
      const spot = document.querySelector('#mappl .mpl[data-idx="0"]'); if (spot) spot.click();
      o.selAfterPick = document.getElementById('mapbox').dataset.sel;
      return o;
    }, mapLookFn.toString());
    ok(first.shown && first.d.anim === '1' && first.look[7].fog > 0.8 && first.look[7].mark < 0.1 && first.look[6].fog < 0.01, 'when a level is finished the map opens with the next land still under fog');
    ok(first.selAfterPick === '7', 'while the land is appearing the places cannot be chosen');
    let m = await mapSays(page);
    ok(/A new land/.test(m.title) && m.hint.includes(T.titles[7]) && /piece of the puzzle/.test(m.hint) && /Continue/.test(m.close) && m.resume === '', 'it says which land is appearing, and that a piece of the puzzle was won (' + m.hint + ')');
    ok((await hidden(page, 'pzov')) && (await hidden(page, 'artov')), 'the piece of the puzzle and the next lesson wait behind the map');
    ok(/You won puzzle piece 7 of 16/.test(await term(page)), 'the terminal keeps a note of the piece that was won');
    ok((await saved(page)).lvl === 7 && (await saved(page)).pz === 7, 'the new level is saved before the show (closing the page now loses nothing)');
    // the show is a show: while it is still on, the fog has lifted and Greppo has walked over (not all at once at its end)
    const mid = await page.waitForFunction((look) => {
      if (!document.getElementById('mapbox').hasAttribute('data-anim')) return 'over';
      const L = (new Function('return (' + look + ')()'))();
      return L[7].fog < 0.01 && L[7].hero > 40 && L[6].hero === 0 ? 'during' : false;
    }, mapLookFn.toString(), { timeout: 15000, polling: 100 }).catch(() => null);
    ok(!!mid && (await mid.jsonValue()) === 'during', 'the fog is seen lifting and Greppo is seen arriving while the show is still on');
    ok(await mapSettled(page), 'the show comes to an end by itself');
    const d = await mapData(page), look = await mapLook(page); m = await mapSays(page);
    ok(d.open === '8' && d.done === '7' && d.cur === '7' && look[7].fog < 0.01 && look[7].mark > 0.6 && look[8].fog > 0.8 && look[8].mark < 0.1, 'then the fog is gone from the new land - and only from it');
    ok(m.tag === T.titles[7] && /Level 8/.test(m.info) && /You are here/.test(m.info) && look[7].hero > 40 && look[6].hero === 0, 'and Greppo has walked over: the new land is the place in play (' + look[6].hero + ' -> ' + look[7].hero + ')');
    ok(look[6].flag > 0.9 && look[7].flag < 0.5 && first.look[6].flag < 0.5, 'the place that was finished has its flag now (it was not there when the show began)');
    await mapPick(page, 0); m = await mapSays(page);
    ok(/Completed/.test(m.info) && !m.replay, 'during the show a finished place can be looked at, but "Replay" is not offered (Continue is the way on)');
    await mapOpen(page); m = await mapSays(page);
    ok(/A new land/.test(m.title) && /Continue/.test(m.close) && !(await hidden(page, 'mapov')), 'pressing Map again does not swallow the show');
    await mapGo(page);
    ok((await hidden(page, 'mapov')) && !(await hidden(page, 'pzov')) && /New puzzle piece/.test(await page.evaluate(() => document.getElementById('pzTitle').textContent)), '"Continue" goes on to the new piece of the puzzle');
    await page.click('#pzClose'); await page.waitForTimeout(700);
    ok(!(await hidden(page, 'artov')), 'and then to the next lesson');
    await dismissArticle(page);
    await mapOpen(page); m = await mapSays(page);
    await mapPick(page, 6);
    ok(m.title === T.mapTitle && /Close map/.test(m.close) && /Back to my quest/.test(m.resume) && (await mapSays(page)).replay, 'afterwards the Map button shows the map as usual');
    await ctx.close();
  }
  {
    // "Continue" may be pressed at once: nothing is lost
    const found = doneFound(6); found[6] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, lesson: 4, found, pz: 6, pzSeen: 6 }), { keep: true });
    const r = run(page);
    for (let i = 0; i < 4; i++) { const c = await hintCommand(page); if (c) await r(c); }
    await r('LASER'); await page.waitForTimeout(250);
    const st = await page.evaluate(() => {
      document.getElementById('mxGo').click();
      const box = document.getElementById('mapbox'), moving = box.hasAttribute('data-anim');
      document.getElementById('mapClose').click();
      return { moving, map: document.getElementById('mapov').hidden, pz: !document.getElementById('pzov').hidden, still: !box.hasAttribute('data-anim') };
    });
    ok(st.moving && st.map && st.pz && st.still, '"Continue" may be pressed while the land is still appearing: the piece of the puzzle comes at once');
    await page.click('#pzClose'); await page.waitForTimeout(700);
    ok(!(await hidden(page, 'artov')), 'and the next lesson follows as always');
    await dismissArticle(page); await mapOpen(page);
    const look = await mapLook(page);
    ok((await mapData(page)).open === '8' && look[7].fog < 0.01 && look[7].mark > 0.6, 'the map has the new land all the same');
    await ctx.close();
  }
  {
    // a second quest: the picture of the puzzle is already complete, so no piece is promised
    const found = doneFound(6); found[6] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, lesson: 4, found, pz: 16, pzSeen: 16, runs: 1 }), { keep: true });
    const title = await page.evaluate(() => window.GREPPO.levels[7].title);
    const r = run(page);
    for (let i = 0; i < 4; i++) { const c = await hintCommand(page); if (c) await r(c); }
    await r('LASER'); await page.waitForTimeout(250);
    await page.evaluate(() => document.getElementById('mxGo').click()); await page.waitForTimeout(150);
    const m = await mapSays(page);
    ok(/A new land/.test(m.title) && m.hint.includes(title) && !/puzzle/i.test(m.hint), 'in a second quest the map shows the new land without promising a piece of the puzzle (' + m.hint + ')');
    ok(!/You won puzzle piece/.test(await term(page)), 'and the terminal does not announce a piece either');
    await mapGo(page); await page.waitForTimeout(700);
    ok((await hidden(page, 'pzov')) && !(await hidden(page, 'artov')) && (await saved(page)).pz === 16, 'no piece is handed out a second time: "Continue" goes straight to the next lesson');
    await ctx.close();
  }
  for (const [why, opts, extra] of [['reduced motion', { context: { reducedMotion: 'reduce' } }, {}], ['"Animations: off"', {}, { anim: false }]]) {
    const found = doneFound(6); found[6] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed(Object.assign({ lvl: 6, lesson: 4, found, pz: 6, pzSeen: 6 }, extra)), Object.assign({ keep: true }, opts));
    const r = run(page);
    for (let i = 0; i < 4; i++) { const c = await hintCommand(page); if (c) await r(c); }
    await r('LASER'); await page.waitForTimeout(250);
    const st = await page.evaluate((look) => {
      const go = document.getElementById('mxGo'); if (!document.getElementById('mx').hidden) go.click();
      return { look: (new Function('return (' + look + ')()'))(), d: Object.assign({}, document.getElementById('mapbox').dataset), shown: !document.getElementById('mapov').hidden };
    }, mapLookFn.toString());
    ok(st.shown && st.d.anim === undefined && st.d.open === '8' && st.look[7].fog < 0.01 && st.look[7].mark > 0.6, 'with ' + why + ' the new land is simply there: nothing moves');
    await mapGo(page);
    ok(!(await hidden(page, 'pzov')), 'with ' + why + ' "Continue" still leads to the piece of the puzzle');
    await ctx.close();
  }

  // where everything is on the screen. words: what lies over the map; hides: words that lie over the chosen place or over each other
  const mapGeo = (page) => page.evaluate(() => {
    const R = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, $ = (id) => document.getElementById(id), M = window.GREPPO.map;
    const cross = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1, inside = (a, b, d) => a.l >= b.l - d && a.r <= b.r + d && a.t >= b.t - d && a.b <= b.b + d;
    const c = R($('mapcv')), win = { l: 0, t: 0, r: innerWidth, b: innerHeight }, W = ['maphead', 'mapZoom', 'mapinfo', 'mapResume', 'mapClose'].filter((x) => $(x).offsetWidth).map((x) => [x, R($(x))]), pl = [...document.querySelectorAll('#mappl .mpl')].map(R), sel = document.querySelector('#mappl .mpl.sel'), tag = document.querySelector('#mappl .maptag');
    const bad = []; W.forEach(([x, r], n) => { if (!inside(r, win, 0.5)) bad.push(x + ' is off the screen'); W.slice(n + 1).forEach(([y, q]) => { if (cross(r, q)) bad.push(x + ' lies over ' + y); }); });
    [['the place', sel && R(sel)], ['its name', tag && R(tag)]].forEach(([n, r]) => { if (!r) { bad.push(n + ' is missing'); return; } if (!inside(r, win, 0.5)) bad.push(n + ' is off the screen'); W.forEach(([x, q]) => { if (cross(r, q)) bad.push(x + ' lies over ' + n); }); });
    if (tag && !inside(R(tag), c, 0.5)) bad.push('the name is outside the picture');
    const top = Math.max(...W.slice(0, 2).map((w) => w[1].b)), bot = Math.min(...W.slice(2).map((w) => w[1].t));
    return { bad, k: c.w * devicePixelRatio / M.w, kh: c.h * devicePixelRatio / M.h, w: Math.round(c.w), h: Math.round(c.h), fills: c.l <= innerWidth * 0.02 && c.r >= innerWidth * 0.98 && c.t <= top + 14 && c.b >= bot - 14, all: inside(c, win, 0.5), free: !W.some((w) => cross(w[1], c)),
      page: document.documentElement.scrollWidth <= innerWidth && $('mapov').scrollWidth <= innerWidth && $('mapov').getBoundingClientRect().height === innerHeight, small: Math.min(...pl.map((r) => Math.min(r.w, r.h))), places: pl.every((r) => inside(r, c, 1)), zoom: $('mapZoom').textContent, at: [Math.round(c.l), Math.round(c.t)] };
  });
  section('the world map: phones, big screens, broken data');
  for (const [what, vp, dpr, q] of [['a phone', { width: 390, height: 780 }, 2, '?tap=1'], ['a small phone with a sharp screen', { width: 360, height: 640 }, 3, '?tap=1'], ['a phone held sideways', { width: 780, height: 390 }, 2, '?tap=1'], ['a tablet', { width: 1024, height: 768 }, 2, '?tap=1'], ['a laptop', { width: 1366, height: 650 }, 1, ''], ['a big screen', { width: 1920, height: 1080 }, 1, '']]) {
    const phone = !!q;
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }), { context: Object.assign({ viewport: vp, deviceScaleFactor: dpr, reducedMotion: 'reduce' }, phone ? { hasTouch: true, isMobile: true } : {}), query: q });
    await mapOpen(page);
    const g = await mapGeo(page);
    ok(g.fills && g.page, 'on ' + what + ' the map fills the whole window (' + JSON.stringify(g) + ')');
    ok(Math.abs(g.k - Math.round(g.k)) < 0.01 && Math.abs(g.k - g.kh) < 0.01 && g.k >= dpr * 3, 'on ' + what + ' it is big, and every pixel of it is a whole number of screen pixels: it stays crisp (' + g.k + ')');
    ok(g.places && g.small >= 60, 'on ' + what + ' every place is inside the picture and easy to hit (' + g.small + ' px)');
    // every place in turn is brought into view: the place and its name tag (some names are long, some places stand at the edge), and no words over them
    const lost = [];
    for (let i = 0; i < 16; i++) { await mapPick(page, i); const t = await mapGeo(page); if (t.bad.length || !t.page) lost.push((i + 1) + ': ' + t.bad.join(', ')); }
    ok(!lost.length, 'on ' + what + ' every place can be seen with its name when it is chosen (' + lost.join('; ') + ')');
    // the whole map at once, and back
    await page.evaluate(() => document.getElementById('mapZoom').click()); await page.waitForTimeout(60); const f = await mapGeo(page), hid = [];
    ok(/Whole map/.test(g.zoom) && /Closer/.test(f.zoom) && f.all && f.free && f.w < g.w && Math.abs(f.k - Math.round(f.k)) < 0.01, 'on ' + what + ' the whole map fits beside the words, too (' + f.w + ' x ' + f.h + ')');
    for (let i = 0; i < 16; i++) { await mapPick(page, i); const t = await mapGeo(page); if (t.bad.length || !t.all) hid.push((i + 1) + ': ' + t.bad.join(', ')); }
    ok(!hid.length, 'and every name can be read there (' + hid.join('; ') + ')');
    await page.evaluate(() => document.getElementById('mapZoom').click()); await page.waitForTimeout(60); ok((await mapGeo(page)).w === g.w, 'and near again');
    if (phone) {
      await mapPick(page, 1); await page.evaluate(() => document.querySelector('#mappl .mpl[data-idx="2"]').focus()); await page.waitForTimeout(60);          // (it comes into view, and is not chosen yet)
      ok((await mapData(page)).sel === '1', 'on ' + what + ' looking at a place does not choose it'); await page.tap('#mappl .mpl[data-idx="2"]'); await page.waitForTimeout(80);
      ok((await mapData(page)).sel === '2' && (await mapSays(page)).replay, 'on ' + what + ' a tap chooses a place');
      await page.tap('#mapinfo .pbtn'); await page.waitForTimeout(200);
      ok(/Level 3/.test(await page.evaluate(() => document.getElementById('barLvl').textContent + ' ' + document.getElementById('lvl').textContent)) && (await hidden(page, 'mapov')), 'and "Replay this level" starts it');
    }
    await ctx.close();
  }
  {
    // the big map is moved with the mouse, the wheel, the keyboard and two fingers
    const { ctx, page } = await freshPage(browser, seed({ lvl: 9, found: doneFound(9) }), { context: { viewport: { width: 1366, height: 650 }, reducedMotion: 'reduce' } });
    await mapOpen(page); const at = async () => (await mapGeo(page)).at, a = await at(), sel = (await mapData(page)).sel;
    await page.mouse.move(700, 400); await page.mouse.down(); await page.mouse.move(700, 330, { steps: 4 }); await page.mouse.move(700, 250, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(60); const b = await at();
    ok(b[1] === a[1] - 150 && (await mapData(page)).sel === sel, 'the mouse takes hold of the map and moves it, and chooses nothing by that (' + a + ' > ' + b + ')');
    await page.mouse.wheel(0, -100); await page.waitForTimeout(120); ok((await at())[1] > b[1], 'the wheel moves it, too');
    await page.evaluate(() => document.querySelector('#mappl .mpl[data-idx="2"]').focus()); await page.waitForTimeout(60); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
    ok((await mapData(page)).sel === '2' && !(await mapGeo(page)).bad.length && (await page.evaluate(() => document.activeElement.getAttribute('data-idx'))) === '2', 'a place that the keyboard goes to comes into view, and Enter chooses it');
    await page.keyboard.down('Control'); await page.mouse.wheel(0, 120); await page.keyboard.up('Control'); await page.waitForTimeout(80); ok((await mapGeo(page)).all, 'two fingers on a touchpad show the whole map');
    const pinch = (from, to) => page.evaluate(([from, to]) => { const v = document.getElementById('mapview'), T = (d) => [1, 2].map((n) => new Touch({ identifier: n, target: v, clientX: 600 + (n === 1 ? -d / 2 : d / 2), clientY: 300 })); v.dispatchEvent(new TouchEvent('touchstart', { touches: T(from), bubbles: true })); v.dispatchEvent(new TouchEvent('touchmove', { touches: T(to), bubbles: true, cancelable: true })); }, [from, to]);
    await pinch(100, 160); await page.waitForTimeout(60); ok(!(await mapGeo(page)).all, 'two fingers that go apart bring it near'); await pinch(200, 100); await page.waitForTimeout(60); ok((await mapGeo(page)).all, 'and together: far');
    // the window changes its size: the map is fitted again
    await page.evaluate(() => document.getElementById('mapZoom').click()); const w0 = (await mapGeo(page)).w;
    await page.setViewportSize({ width: 700, height: 600 }); await page.waitForTimeout(200); const g = await mapGeo(page);
    const on = await page.evaluate(() => { const c = document.getElementById('mapcv').getBoundingClientRect(), b = document.querySelector('#mappl .mpl[data-idx="8"]').getBoundingClientRect(), M = window.GREPPO.map; return Math.abs((b.left + b.width / 2) - (c.left + M.places[8].x * c.width / M.w)) < 1.5; });
    ok(g.w < w0 && g.fills && !g.bad.length && on, 'when the window gets smaller the map is fitted again, and the places stay on their landmarks (' + w0 + ' -> ' + JSON.stringify(g) + ')');
    await ctx.close();
  }
  {
    // no map data at all: the list of regions, as before there was a picture
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v) delete v.map; g = v; } }); } });
    const banner = await term(page);
    await mapOpen(page);
    ok(!/Content check/.test(banner) && (await hidden(page, 'mapbox')) && !(await hidden(page, 'mapgrid')) && (await page.evaluate(() => document.querySelectorAll('#mapgrid .region').length)) === 12, 'without map data the Map shows the list of the 12 regions');
    ok((await page.evaluate(() => document.querySelectorAll('#mapgrid .pbtn').length)) === 3, 'each finished level offers a Replay button there');
    await page.evaluate(() => document.querySelectorAll('#mapgrid .pbtn')[0].click()); await page.waitForTimeout(150);
    ok(/Level 1 of 16/.test(await page.evaluate(() => document.getElementById('lvl').textContent)), 'and Replay works from the list');
    await ctx.close();
  }
  {
    // broken map data is reported; the list is shown; finishing a level goes straight to the piece of the puzzle
    const found = doneFound(6); found[6] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 6, lesson: 4, found, pz: 6, pzSeen: 6 }), { keep: true, init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v && v.map) v.map.places.pop(); g = v; } }); } });
    const banner = await term(page);
    ok(/Content check/.test(banner) && /map needs one place for every level/.test(banner), 'broken map data is reported in the terminal');
    await mapOpen(page);
    ok((await hidden(page, 'mapbox')) && (await page.evaluate(() => document.querySelectorAll('#mapgrid .region').length)) === 12, 'and the Map shows the list of regions instead of a broken picture');
    await page.evaluate(() => document.getElementById('mapClose').click()); await page.waitForTimeout(60);
    const r = run(page);
    for (let i = 0; i < 4; i++) { const c = await hintCommand(page); if (c) await r(c); }
    await r('LASER'); await page.waitForTimeout(250);
    await page.evaluate(() => document.getElementById('mxGo').click()); await page.waitForTimeout(200);
    ok((await hidden(page, 'mapov')) && !(await hidden(page, 'pzov')), 'without a picture, finishing a level goes straight to the piece of the puzzle');
    await ctx.close();
  }
  {
    // the cave's art is missing: the map does not need it (a pin stands for Greppo)
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v) delete v.scene; g = v; } }); } });
    await mapOpen(page);
    const look = await mapLook(page);
    ok(!(await hidden(page, 'mapbox')) && (await mapData(page)).open === '4' && look[3].fog < 0.01 && look[4].fog > 0.8, 'the map does not need the cave: it is drawn all the same');
    ok(look[3].hero >= 10 && look[3].hero < 40 && look.every((l, i) => i === 3 || l.hero === 0), 'a pin stands for Greppo then (' + look[3].hero + ' pixels)');
    await ctx.close();
  }

  section('full screen');
  {
    const size = (page) => page.evaluate(() => { const r = (x) => { const q = document.querySelector(x).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round); }, f = (x) => parseFloat(getComputedStyle(document.querySelector(x)).fontSize), t = document.getElementById('term'), b = document.getElementById('bFull');
      return { full: document.body.classList.contains('full'), really: !!document.fullscreenElement, wrap: r('.wrap'), cave: r('#scene'), rail: r('.rail'), main: r('.main'), btns: r('#btns'), term: f('#term'), say: f('#say'), row: f('#in'), wide: Math.floor((t.clientWidth - 32) / (f('#term') * 0.602)), scrolls: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight, button: b.hidden ? '' : b.title, menu: document.getElementById('bFullM').hidden ? '' : document.getElementById('bFullM').textContent, focus: document.activeElement.id }; });
    for (const [what, w, h, cave, big] of [['a laptop', 1366, 768, 576, 1], ['a big screen', 1920, 1080, 960, 1.2], ['a very big screen', 2560, 1440, 1344, 1.6], ['a wide screen', 3440, 1440, 1536, 1.6]]) {
      const { ctx, page } = await freshPage(browser, seed({ lvl: 5, found: doneFound(5) }), { context: { viewport: { width: w, height: h } } }), o = out(page);
      await o('ls'); await caveIdle(page); const a = await size(page); ok(!a.full && a.button === 'Full screen' && a.menu === 'Full screen', 'on ' + what + ' the button is there');
      await page.click('#bFull'); await page.waitForTimeout(250); await caveIdle(page); const b = await size(page);
      ok(b.full && b.really && b.button === 'Leave full screen' && b.focus === 'in', 'on ' + what + ' a click takes the whole screen, and one can type on');
      ok(b.wrap[0] <= 12 && b.wrap[1] <= 12 && b.wrap[2] >= w - 12 && b.wrap[3] >= h - 12 && !b.scrolls && b.btns[3] <= h, 'the game fills it to the edges (' + JSON.stringify(b.wrap) + ')');
      ok(b.cave[2] - b.cave[0] === cave && b.cave[2] - b.cave[0] >= a.cave[2] - a.cave[0] && b.term >= 14 * big && b.say >= a.say * big && b.row === b.term, 'and everything grows with it: the cave ' + (a.cave[2] - a.cave[0]) + ' > ' + (b.cave[2] - b.cave[0]) + ', the letters ' + a.term + ' > ' + b.term);
      ok(b.wide >= 76 && b.main[0] >= b.rail[2] - 1, 'the terminal still has a line of 76 letters and more (' + b.wide + ')');
      const out2 = []; for (const c of ['cat library/poem.txt', 'ls -l', 'tree', 'sort library/animals.txt', 'grep Greppo library/poem.txt', 'cat library/poem.txt | head -n 2']) { await o(c); const f = await overlayFits(page); if (f) out2.push(c + ': ' + f); }
      ok(!out2.length && (await caveErr(page)) === '', 'whatever the cave shows stays inside its picture (' + out2.join('; ') + ')');
      await page.click('#bMap'); await page.waitForTimeout(150); const m = await mapGeo(page); ok(m.fills && !m.bad.length, 'the map fills the full screen, too (' + JSON.stringify(m) + ')'); await page.click('#mapClose');
      await page.click('#bHow').catch(() => page.evaluate(() => document.getElementById('bHow').click())); await page.waitForTimeout(80); ok(await page.evaluate(() => { const r = document.querySelector('#howov .card').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth; }), 'a window over the game fits, too'); await page.evaluate(() => document.getElementById('howClose').click());
      await page.evaluate(() => document.getElementById('bStory').click()); await page.waitForTimeout(80); ok(await page.evaluate(() => { const b = document.getElementById('book').getBoundingClientRect(), n = document.querySelector('.booknav').getBoundingClientRect(); return b.left === 0 && b.top === 0 && b.right === innerWidth && b.bottom === innerHeight && n.bottom < innerHeight && n.height > 30; }), 'the story fills the whole screen'); await page.click('#bookSkip'); await page.waitForTimeout(80);
      // the puzzle and the Practice list grow, too
      const pic = () => page.evaluate(() => { const b = document.querySelector('#pzBoard svg').getBoundingClientRect(), ov = document.getElementById('pzov'), Z = window.GREPPO.puzzle; return { w: b.width, dot: b.width / ((Z.w + 24) / (Z.w / Z.cols / 32)), scrolls: ov.scrollHeight > ov.clientHeight, inside: b.top >= 0 && document.getElementById('pzClose').getBoundingClientRect().bottom <= innerHeight }; });
      await page.click('#bPuzzle'); await page.waitForTimeout(100); const z = await pic(); ok(z.w >= 520 * big && Math.abs(z.dot - Math.round(z.dot)) < 0.01 && !z.scrolls && z.inside, 'the puzzle grows with the screen, a whole number of its pixels for a dot (' + JSON.stringify(z) + ')'); await page.click('#pzClose');
      await page.click('#bProj'); await page.waitForTimeout(100); ok(await page.evaluate(() => { const b = document.querySelector('.blkhead').getBoundingClientRect(), o = document.getElementById('projov'); return b.right - b.left > innerWidth - 60 && b.right <= innerWidth && o.scrollWidth <= o.clientWidth; }), 'the Practice list takes the whole width'); await page.click('#projClose');
      await page.click('#bFull'); await page.waitForTimeout(250); await caveIdle(page); const c = await size(page); ok(!c.full && !c.really && sameList([c.cave, c.wrap, c.term, c.say], [a.cave, a.wrap, a.term, a.say]), 'and another click brings back what was before');
      await ctx.close();
    }
  }
  {
    // on the real terminal a program is told the new size; a phone has the button in its Menu
    const { ctx, page } = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { viewport: { width: 1920, height: 1080 } } });
    await page.evaluate(() => { document.getElementById('bProj').click(); document.querySelector('#trtabs [data-tab="blocks"]').click(); const c = document.querySelector('#trbox [data-p="start"]'); if (c) c.click(); document.querySelector('#trbox .lsn').click(); }); await dismissArticle(page);
    const cols = async () => { await run(page)('stty size'); return (await term(page)).trim().split('\n').filter((l) => /^\d+ \d+$/.test(l.trim())).pop().split(' ').map(Number); }, a = await cols(); await page.click('#bFull'); await page.waitForTimeout(250); const b = await cols();
    ok(a[1] !== b[1] && b[1] >= 76 && b[0] >= 20, 'programs hear of the new size of the terminal (' + a + ' > ' + b + ')'); await ctx.close();
    const p = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, query: '?tap=1' });
    ok(await p.page.evaluate(() => getComputedStyle(document.getElementById('bFull')).display === 'none'), 'on a phone the bar has no room for the button'); await p.page.tap('#bMenu'); await p.page.waitForTimeout(80);
    ok(await p.page.evaluate(() => { const r = document.getElementById('menu').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'it is in the Menu, which still fits'); await p.page.tap('#bFullM'); await p.page.waitForTimeout(250);
    ok(await p.page.evaluate(() => !!document.fullscreenElement && document.getElementById('bFullM').textContent === 'Leave full screen'), 'and works there'); await p.ctx.close();
    // a browser that cannot do it (an iPhone, a page inside another page), and F11
    const n = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { init: () => { Object.defineProperty(Document.prototype, 'fullscreenEnabled', { configurable: true, get: () => false }); Object.defineProperty(Document.prototype, 'webkitFullscreenEnabled', { configurable: true, get: () => false }); } });
    ok(await n.page.evaluate(() => document.getElementById('bFull').hidden && document.getElementById('bFullM').hidden && !document.body.classList.contains('full')), 'where the browser cannot do it there is no button'); await n.ctx.close();
    // a browser that says no to a click
    const x = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { init: () => { Element.prototype.requestFullscreen = function () { setTimeout(() => document.dispatchEvent(new Event('fullscreenerror')), 0); return Promise.reject(new TypeError('not granted')); }; } });
    await x.page.click('#bFull'); await x.page.waitForTimeout(80);
    ok(/The browser does not allow full screen here\. Try F11 on your keyboard/.test(await term(x.page)) && (await x.page.evaluate(() => !document.body.classList.contains('full') && document.activeElement.id === 'in')), 'a browser that says no: the game tells him about F11 instead of doing nothing'); await x.ctx.close();
    const k = await freshPage(browser, seed({ lvl: 3, found: doneFound(3) }), { context: { viewport: { width: 1920, height: 1080 } }, init: () => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode: fullscreen/.test(q) ? { matches: true, addEventListener() {} } : real(q)); } });
    ok(await k.page.evaluate(() => document.body.classList.contains('full') && document.getElementById('bFull').hidden && document.querySelector('.wrap').getBoundingClientRect().width > 1890), 'after F11 the game fills the screen, too'); await k.ctx.close();
  }

  section('the reward: a pixel picture and an 8-bit certificate');
  // what the certificate says and how it is drawn (the page draws it as it would save it, and the dots are compared with the font)
  const certRead = (page) => page.evaluate(async () => {
    const svg = document.querySelector('#certPaper svg'), F = window.GREPPO.font, G = (F && F.glyphs) || {};
    if (!svg || document.getElementById('certov').hidden) return { label: '', role: '', texts: [], said: [], dots: 0, wrong: -1, left: -1, right: 1e9, W: 0, H: 0, shown: 0, picWrong: -1, picDot: 0, hero: 0 };
    const glyph = (ch) => G[ch] || G[ch.toUpperCase()] || ((ch === '\u2019' || ch === '\u2018' || ch === '`') ? G["'"] : ((ch === '\u2014' || ch === '\u2013') ? G['-'] : null));
    const W = +svg.getAttribute('width'), H = +svg.getAttribute('height');
    const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('the certificate cannot be drawn as a picture')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)); });
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data;
    const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    let dots = 0, wrong = 0, left = 1e9, right = -1e9; const said = [];
    svg.querySelectorAll('path[data-t]').forEach((p) => {
      const t = p.getAttribute('data-t'), m = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)/.exec(p.getAttribute('transform')), x0 = +m[1], y0 = +m[2], k = +m[3], ink = hex(p.getAttribute('stroke'));
      said.push(t); left = Math.min(left, x0); right = Math.max(right, x0 + (t.length * (F.w + 1) - 1) * k);
      [...t].forEach((ch, i) => { const gl = glyph(ch); for (let j = 0; j < F.h; j++) for (let c = 0; c < F.w; c++) { const q = (Math.floor(y0 + (j + 0.5) * k) * W + Math.floor(x0 + (i * (F.w + 1) + c + 0.5) * k)) * 4; dots++; if ((d[q] === ink[0] && d[q + 1] === ink[1] && d[q + 2] === ink[2]) !== (gl[j].charAt(c) === '#')) wrong++; } });
    });
    // the picture of the puzzle in the middle: one dot of the certificate (4 units) for every pixel of the picture
    const Z = window.GREPPO.puzzle, n = Math.round(Z.w / parseFloat((/scale\(([\d.]+)\)/.exec(Z.art) || [])[1])), inner = svg.querySelector('svg'), px = inner ? +inner.getAttribute('x') : 0, py = inner ? +inner.getAttribute('y') : 0, pw = inner ? +inner.getAttribute('width') : 0;
    const im2 = new Image(); await new Promise((res, rej) => { im2.onload = res; im2.onerror = rej; im2.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + n + '" height="' + n + '" viewBox="0 0 ' + Z.w + ' ' + Z.h + '">' + Z.art + '</svg>'); });
    const c2 = document.createElement('canvas'); c2.width = c2.height = n; const g2 = c2.getContext('2d'); g2.drawImage(im2, 0, 0, n, n); const e = g2.getImageData(0, 0, n, n).data;
    let picWrong = inner ? 0 : n * n; const u = pw / n;
    if (inner) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = (Math.floor(py + (y + 0.5) * u) * W + Math.floor(px + (x + 0.5) * u)) * 4, r = (y * n + x) * 4; if (d[q] !== e[r] || d[q + 1] !== e[r + 1] || d[q + 2] !== e[r + 2]) picWrong++; }
    // Greppo to the right of the picture: how many dots there are not paper
    const paper = [d[(60 * W + 60) * 4], d[(60 * W + 60) * 4 + 1], d[(60 * W + 60) * 4 + 2]]; let hero = 0;
    for (let y = 896; y < 1000; y += 4) for (let x = px + pw + 40; x < W - 60; x += 4) { const q = (y * W + x) * 4; if (d[q] !== paper[0] || d[q + 1] !== paper[1] || d[q + 2] !== paper[2]) hero++; }
    return { label: svg.getAttribute('aria-label') || '', role: svg.getAttribute('role'), texts: [...svg.querySelectorAll('text')].map((t) => t.textContent), said, dots, wrong, left, right, W, H, shown: document.querySelector('#certPaper').getBoundingClientRect().width, picWrong, picDot: u, hero };
  });
  // how the certificate sits on the screen: its width, whether all of it (and the Close button) is in view, how many screen pixels a dot gets
  const certView = (page) => page.evaluate(() => { const ov = document.getElementById('certov'), el = document.getElementById('certPaper'), r = el.getBoundingClientRect(), cl = document.getElementById('certClose').getBoundingClientRect();
    return { w: +r.width.toFixed(1), whole: r.top >= 0 && r.left >= 0 && r.right <= innerWidth + 0.5 && cl.bottom <= innerHeight + 0.5 && ov.scrollHeight <= ov.clientHeight + 1 && ov.scrollWidth <= ov.clientWidth + 1, soft: el.classList.contains('soft'), dot: r.width * devicePixelRatio / 250, ratio: r.width / r.height }; });
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }));
    await page.click('#bPuzzle'); await page.waitForTimeout(150);
    const pz = await page.evaluate(async () => {
      const Z = window.GREPPO.puzzle, ds = [...document.querySelectorAll('#pzBoard .pzp path.pzline')].map((p) => p.getAttribute('d'));
      let area = 0, square = true, corners = 0;
      const cw = Z.w / Z.cols, ch = Z.h / Z.rows; let knobs = true;
      ds.forEach((d) => {
        const pts = d.replace(/Z$/, '').split(/[ML]/).filter(Boolean).map((q) => q.trim().split(' ').map(Number)); let a = 0;
        pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; if (p[0] !== q[0] && p[1] !== q[1]) square = false; });
        area += Math.abs(a) / 2; corners += pts.length;
        // a knob (or the hole for one) on every side that has a neighbour: eight more corners for each
        const c = Math.round(pts[0][0] / cw), r = Math.round(pts[0][1] / ch), sides = (r > 0) + (r < Z.rows - 1) + (c > 0) + (c < Z.cols - 1);
        if (pts.length !== 5 + 8 * sides) knobs = false;
      });
      // the picture itself: drawn at two screen pixels for each of its own, every 2x2 block must be one flat colour
      const n = Math.round(Z.w / parseFloat((/scale\(([\d.]+)\)/.exec(Z.art) || [])[1])), S = n * 2;
      const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + S + '" height="' + S + '" viewBox="0 0 ' + Z.w + ' ' + Z.h + '">' + Z.art + '</svg>'); });
      const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, S, S); const d = g.getImageData(0, 0, S, S).data;
      let mixed = 0; const cols = new Set();
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = (y * 2 * S + x * 2) * 4, v = d[q] << 16 | d[q + 1] << 8 | d[q + 2]; cols.add(v); for (const o of [4, S * 4, S * 4 + 4]) if ((d[q + o] << 16 | d[q + o + 1] << 8 | d[q + o + 2]) !== v) { mixed++; break; } }
      return { n: ds.length, area, want: Z.w * Z.h, square, corners, knobs, px: n, mixed, colours: cols.size, crisp: getComputedStyle(document.querySelector('#pzBoard svg')).shapeRendering.toLowerCase() };
    });
    ok(pz.px >= 64 && pz.px <= 256 && pz.mixed === 0 && pz.colours >= 16 && pz.colours <= 64, 'the reward picture is pixel art: ' + pz.px + ' x ' + pz.px + ' flat squares in ' + pz.colours + ' colours (' + pz.mixed + ' squares are not flat)');
    ok(pz.n === 16 && pz.square && pz.knobs && pz.crisp === 'crispedges', 'the pieces of the puzzle are cut at right angles, with a square 8-bit knob on every side that has a neighbour (' + pz.corners + ' corners)');
    ok(Math.abs(pz.area - pz.want) < 1, 'and they still fit together exactly: no gap, no overlap (' + pz.area + ' of ' + pz.want + ')');
    await page.click('#pzCert'); await page.waitForTimeout(200);
    const c = await certRead(page);
    ok(c.role === 'img' && /^Greppo Certificate of a Terminal Explorer This certifies that Robert explored all 16 levels of Greppo's world, learned \d+ Linux commands and put the whole picture together, piece by piece\. \S.*\d{4}.* 16\/16 pieces Sandbox projects built: 0 of \d+ Just for fun - not a qualification$/.test(c.label), 'the certificate can be read out, word for word (' + c.label + ')');
    ok(c.texts.length === 0 && c.said.length >= 13 && c.said.includes('Robert') && c.said.includes('Certificate'), 'every line of the certificate is set in pixel letters (no ordinary font anywhere)');
    ok(c.dots > 5000 && c.wrong === 0, 'and the letters are those of content/font.json, dot for dot (' + c.wrong + ' of ' + c.dots + ' dots differ)');
    ok(c.left >= 56 && c.right <= c.W - 56, 'no line reaches the frame (' + c.left + ' .. ' + c.right + ' of ' + c.W + ')');
    const view = await certView(page);
    ok(view.whole && view.w > 300 && view.w < 500 && view.soft, 'in a window of ordinary size the whole certificate is in view, with nothing to scroll (' + JSON.stringify(view) + ')');
    // the window changes its size: fitted again
    await page.setViewportSize({ width: 1280, height: 480 }); await page.waitForTimeout(200);
    const small = await certView(page);
    ok(small.whole && small.w < view.w, 'a smaller window gets a smaller certificate (' + view.w + ' -> ' + small.w + ')');
    ok(c.picWrong === 0 && c.picDot === 4, 'the finished picture of the puzzle is on it, one dot for every pixel (' + c.picWrong + ' pixels differ)');
    ok(c.hero > 100, 'and Greppo stands beside it (' + c.hero + ' dots)');
    await ctx.close();
  }
  for (const [name, pixel, why] of [['Роберт', true, 'a Cyrillic name is set in pixel letters too'], ['WWWWWWWWWWWW', true, 'the longest name the game lets you type fits'], ['Maximilian Robert', true, 'a longer name (from an edited save) is set smaller and stays inside the frame'], ['小明', false, 'a name the pixel letters cannot spell is set in an ordinary font - the rest stays 8-bit']]) {
    const { ctx, page } = await freshPage(browser, seed({ name, lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }));
    await page.click('#bPuzzle'); await page.waitForTimeout(150);
    await page.click('#pzCert'); await page.waitForTimeout(200);
    const c = await certRead(page);
    ok(c.label.includes('This certifies that ' + name + ' explored') && (pixel ? c.texts.length === 0 && c.said.includes(name) : c.texts.length === 1 && c.texts[0] === name && !c.said.includes(name) && c.said.length >= 12) && c.wrong === 0 && c.left >= 56 && c.right <= c.W - 56, why + ' (' + name + ')');
    await ctx.close();
  }
  {
    // every project built: the certificate says so
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }), { keep: true });
    const n = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('greppo_web_v4')), ids = window.GREPPO.projects.map((p) => p.id); s.proj = { done: Object.fromEntries(ids.map((id) => [id, 2])), seen: 99 }; localStorage.setItem('greppo_web_v4', JSON.stringify(s)); return ids.length; });
    await page.reload(); await page.waitForTimeout(400);
    await page.click('#bPuzzle'); await page.waitForTimeout(150);
    await page.click('#pzCert'); await page.waitForTimeout(200);
    const c = await certRead(page);
    ok(new RegExp('Master builder: all ' + n + ' projects').test(c.label) && c.texts.length === 0 && c.wrong === 0 && c.left >= 56 && c.right <= c.W - 56, 'a builder of every project gets the "Master builder" line (' + n + ' projects)');
    await ctx.close();
  }
  // the certificate on other screens: always whole in view; crisp (a whole number of pixels a dot) where the screen allows, smooth where it does not
  for (const [what, vp, dpr, q, want] of [
    ['a big desktop screen', { width: 1920, height: 1080 }, 1, '', (v) => v.w === 500 && !v.soft && v.dot === 2],
    ['a laptop set to 125 %', { width: 1536, height: 750 }, 1.25, '', (v) => !v.soft && Math.abs(v.dot - 2) < 0.01],
    ['a small laptop', { width: 1366, height: 650 }, 1, '', (v) => v.soft && v.w > 330 && v.w < 500],
    ['a phone', { width: 390, height: 780 }, 2, '?tap=1', (v) => !v.soft && v.w >= 390 * 0.85],
    ['a small phone with a sharp screen', { width: 360, height: 740 }, 3, '?tap=1', (v) => !v.soft && v.w >= 360 * 0.85],
    ['an artifact frame', { width: 1200, height: 657 }, 1, '?framed=1', (v) => v.w > 330],
  ]) {
    const phone = /tap/.test(q);
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }), { context: Object.assign({ viewport: vp, deviceScaleFactor: dpr }, phone ? { hasTouch: true, isMobile: true } : {}), query: q });
    await page.evaluate(() => document.getElementById('bPuzzle').click()); await page.waitForTimeout(150);
    await page.evaluate(() => document.getElementById('pzCert').click()); await page.waitForTimeout(250);
    const v = await certView(page);
    ok(v.whole && Math.abs(v.ratio - 1000 / 1416) < 0.01 && want(v), 'on ' + what + ' the whole certificate is in view, as crisp as the screen allows (' + JSON.stringify(v) + ')');
    await ctx.close();
  }
  {
    // broken letters are reported, and the certificate is set in an ordinary font instead
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v && v.font) v.font.glyphs.E = ['#####', '#....']; g = v; } }); } });
    ok(/Content check/.test(await term(page)) && /font glyph E must be 7 rows of 5 dots/.test(await term(page)), 'a broken pixel letter is reported in the terminal');
    await page.click('#bPuzzle'); await page.waitForTimeout(150);
    await page.click('#pzCert'); await page.waitForTimeout(200);
    const c = await certRead(page);
    ok(!(await hidden(page, 'certov')) && c.said.length === 0 && c.texts.length >= 13 && c.texts.includes('Robert') && /Just for fun - not a qualification$/.test(c.label), 'and the certificate is still there, in an ordinary font');
    await ctx.close();
  }
  {
    // no letters at all (an older content.js): the same
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get() { return g; }, set(v) { if (v) delete v.font; g = v; } }); } });
    await page.click('#bPuzzle'); await page.waitForTimeout(150);
    await page.click('#pzCert'); await page.waitForTimeout(200);
    const lab = await page.evaluate(() => { const s = document.querySelector('#certPaper svg'); return { label: s.getAttribute('aria-label'), texts: s.querySelectorAll('text').length }; });
    ok(!/Content check/.test(await term(page)) && lab.texts >= 13 && /Certificate/.test(lab.label), 'without the pixel letters the certificate is set in an ordinary font');
    await ctx.close();
  }

  ok(pageErrors.length === 0, 'no uncaught page errors (' + pageErrors.join(' | ') + ')');
} finally {
  await browser.close();
}

console.log(`\n${failures.length ? '❌' : '✅'} integration: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
