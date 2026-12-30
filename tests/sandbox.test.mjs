/*
 * Tests for the clock of the Sandbox, for the questions Greppo asks there, and
 * for what follows from the commands the child uses (and does not use) there.
 *
 * Time does not pass by itself here: the page's one-second beat is caught
 * (window.__beat) and played by secs(), so half an hour takes a moment.
 * Run with: npm test (or: npm run test:sandbox)
 */
import { chromium } from 'playwright';
import {
  passed, failures, ok, section, pageErrors, freshPage, seed, run, term, sayText, checkText, saved, hidden, dismissArticle, doneFound,
  mapReplay, sameList, cave, caveErr, menuClick
} from './helpers.mjs';

const beat = () => {
  const every = window.setInterval, now = Date.now.bind(Date); let ahead = 0;
  window.setInterval = (f, ms, ...a) => { if (ms === 1000) { window.__beat = f; return 0; } return every(f, ms, ...a); };
  Date.now = () => now() + ahead; window.__ahead = (ms) => { ahead += ms; };
};
const still = { context: { reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } } };
const phone = { context: { reducedMotion: 'reduce', viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, query: '?tap=1' };
// n seconds go by. busy: the child does something all the time (a key that writes nothing)
const secs = (page, n, busy) => page.evaluate(([n, busy]) => {
  for (let i = 0; i < n; i++) { window.__ahead(1000); if (busy) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true })); window.__beat(); }
}, [n, !!busy]);
const bar = (page) => page.evaluate(() => document.getElementById('barLvl').textContent.replace(/\s+/g, ' '));
const isSandbox = (page) => page.evaluate(() => document.body.classList.contains('sb'));
const gate = (page) => page.evaluate(() => { const g = document.querySelector('#artov:not([hidden]) .gate'); return g ? { text: g.innerText, ways: [...g.querySelectorAll('.gates [data-go]')].map((b) => b.innerText.replace(/\s+/g, ' ')), meter: g.querySelector('.meter i').style.width } : null; });
const pick = (page, what) => page.evaluate((what) => [...document.querySelectorAll('.gate .gates [data-go]')].find((b) => b.innerText.includes(what)).click(), what);
const toSandbox = async (page) => { await page.click('#bMode'); await page.waitForTimeout(60); };
const question = (page) => page.evaluate(() => (/A question/.test(document.getElementById('barLvl').textContent) ? document.querySelector('#check .now').textContent.replace(/^\? /, '') : null));
const opts = (page) => page.evaluate(() => [...document.querySelectorAll('#check .opt')].map((b) => b.textContent.replace(/^\d /, '')));
const choose = async (page, text) => { const L = await opts(page), i = L.indexOf(text); if (i < 0) throw new Error('no answer "' + text + '" in ' + L.join(' | ')); await run(page)(String(i + 1)); };
// do the steps of the quest's lesson by the Hint button, until the lesson is over (its letters are found)
const byHints = async (page) => {
  const letters = async () => (await saved(page)).found.flat().length, n = await letters();
  for (let i = 0; i < 12 && (await letters()) === n; i++) {
    await page.click('#bHint'); await page.click('#bHint'); await sayText(page);
    await run(page)(await page.evaluate(() => [...document.querySelectorAll('#say b')].map((b) => b.textContent).filter((t) => !/^Hint/.test(t)).pop()));
  }
};
const plainText = (s) => s.replace(/`/g, '').replace(/\{you\}/g, 'robert');
// the player of most tests: level 5 of the quest, two lessons of Arrows done
const hero = (more) => { const s = Object.assign({ lvl: 4, lesson: 1 }, more), f = doneFound(s.lvl); for (let i = 0; i < s.lesson; i++) f[s.lvl].push(i); return base(Object.assign({ found: f, lessonMax: s.lesson }, more)); };
const base = (more) => seed(Object.assign({ lvl: 4, lesson: 1, pz: 4, pzSeen: 4, mastery: { sort: 1 }, bl: { done: { 'arrows.warm': 1, 'arrows.screen': 1 }, seen: 24, cur: 'arrows.screen' }, proj: { done: {}, seen: 1 }, anim: false }, more));
// how often the commands of the first four levels were used in the Sandbox: n times each, but for what "but" says
const KNOWN = ['pwd', 'ls', 'cd', 'cat', 'tree', 'mkdir', 'touch', 'echo', 'cp', 'mv', 'rm', 'find', 'grep', 'head', 'tail', 'wc', 'sort', 'rev', 'tr', '|'];
const used = (n, but) => Object.assign(Object.fromEntries(KNOWN.map((c) => [c, n])), but);
const sb = (more) => Object.assign({ left: 900, next: 9999, n: 0, log: [], miss: [] }, more);

const browser = await chromium.launch();
const open = (save, opts) => freshPage(browser, save, Object.assign({ keep: true, init: beat }, opts || still));
try {
  section('the clock of the Sandbox');
  {
    const { ctx, page } = await open(hero()), r = run(page);
    await toSandbox(page);
    ok((await bar(page)) === 'Sandbox · ⏳ 15 min' && /15 min to play here\. Every new lesson adds 10, a challenge or a project 15/.test(await term(page)), 'the first time there are 15 minutes, and the game says so');
    await secs(page, 61, true); ok((await bar(page)) === 'Sandbox · ⏳ 14 min', 'a minute of play is a minute less');
    await secs(page, 600); ok((await bar(page)) === 'Sandbox · ⏳ 13 min', 'nobody types for ten minutes: only the first one counts');
    await page.evaluate(() => document.getElementById('bMap').click()); await secs(page, 300, true); await page.click('#mapClose').catch(() => page.evaluate(() => { document.getElementById('mapov').hidden = true; }));
    ok((await bar(page)) === 'Sandbox · ⏳ 13 min', 'the clock stops while the Map is open');
    await r('quest'); await secs(page, 300, true); ok(/^Level 5 of 16 · lesson 2 of 5$/.test(await bar(page)), 'and in the quest, where the bar shows the level again');
    await r('sandbox'); ok((await bar(page)) === 'Sandbox · ⏳ 13 min', 'back in the Sandbox: as many minutes as before');
    await page.reload(); await page.waitForTimeout(300); await dismissArticle(page); await toSandbox(page); ok(/⏳ 13 min$/.test(await bar(page)), 'a new visit does not wind the clock back');
    await secs(page, 60 * 11 + 30, true); ok(/Two more minutes in the Sandbox, then something new/.test(await sayText(page)) && (await page.evaluate(() => document.getElementById('barLvl').classList.contains('low'))), 'two minutes before the end Greppo says so, and the clock turns yellow');
    await r('mkdir castle'); await r('cd castle'); await page.fill('#in', 'echo a long li'); await secs(page, 95, true); await secs(page, 6);
    ok((await isSandbox(page)) && !(await gate(page)), 'time is up, but a line is being typed: the Sandbox waits');
    await page.fill('#in', ''); await secs(page, 4);
    const g = await gate(page);
    ok(!(await isSandbox(page)) && g && /Time for something new!/.test(g.text) && /Nothing is lost/.test(g.text), 'then the card comes: time for something new, and nothing is lost');
    ok(g && sameList(g.ways, ['🗺️ The quest Level 5, lesson 2: uniq — remove repeats +10 min', '🏹 A lesson Arrows: > sends words into a file +10 min', '🔍 You hardly ever use grep Search: Warm-up: do you remember? +10 min', '🏆 A challenge Treasure island +15 min']), 'it offers the next step of the quest, the next lesson, one about a command that is hardly ever used, and a challenge: ' + (g && g.ways.join(' | ')));
    ok(g && /The whole game: \d+% done\. At 100% the clock goes away!/.test(g.text) && parseInt(g.meter, 10) > 0 && parseInt(g.meter, 10) < 10, 'and shows how much of the whole game is done: ' + (g && g.meter));
    await page.evaluate(() => document.querySelector('.gate .lnk').click()); ok(!(await gate(page)), '"Not now" closes it');
    await toSandbox(page); ok((await gate(page)) && !(await isSandbox(page)), 'the Sandbox stays shut: the button shows the card');
    await page.evaluate(() => document.querySelector('.gate .lnk').click()); await r('sandbox'); ok((await gate(page)) && !(await isSandbox(page)), 'and so does the word sandbox');
    await page.evaluate(() => { document.querySelector('.gate .lnk').click(); document.getElementById('bProj').click(); document.querySelector('#trtabs [data-tab="projects"]').click(); document.querySelector('#projgrid .pjbtn').click(); });
    ok((await gate(page)) && !(await isSandbox(page)) && !(await saved(page)).proj.cur, 'a project cannot be started either');
    await pick(page, 'The quest'); ok(!(await gate(page)) && /Remove repeated lines/.test(await checkText(page)), 'the quest goes on where it was');
    await byHints(page); await dismissArticle(page);
    ok((await saved(page)).lesson === 2 && /\+10 minutes for the Sandbox — 10 min now\. Go and play, or do one more!/.test(await term(page)), 'a lesson of the quest is done: ten minutes');
    ok(await page.evaluate(() => document.getElementById('bMode').classList.contains('fresh')), 'and the Sandbox button glows');
    await toSandbox(page); await r('ls'); ok((await isSandbox(page)) && /⏳ 10 min$/.test(await bar(page)) && /castle\//.test(await term(page)) && !(await page.evaluate(() => document.getElementById('bMode').classList.contains('fresh'))), 'it is open again, with everything that was built');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(hero({ sb: sb({ left: 0 }) })), r = run(page);
    await toSandbox(page); await pick(page, 'A lesson'); await page.waitForTimeout(60);
    ok(/^ARROWS · LESSON 3 OF 15/i.test(await page.evaluate(() => (document.getElementById('artov').hidden ? '' : document.getElementById('artov').innerText.trim()))), 'a lesson: it opens with its explanation');
    await dismissArticle(page);
    const T = await page.evaluate(() => window.GREPPO.blocks.find((b) => b.id === 'arrows').lessons[2].tasks);
    for (const t of T) { if (t.choose) await choose(page, plainText(Array.isArray(t.choose[0]) ? t.choose[0][0] : t.choose[0])); else for (const c of t.cmds || [t.cmd]) await r(c); }
    ok(/\+10 minutes for the Sandbox — 10 min now/.test(await term(page)) && (await page.evaluate(() => [...document.querySelectorAll('#check .ways button')].map((b) => b.textContent).join(' | '))).includes('⏳ Play in the Sandbox: 10 min'), 'a lesson of a block is done: ten minutes, and a way back to play');
    const again = async () => { await page.evaluate(() => { document.getElementById('bProj').click(); document.querySelector('#trtabs [data-tab="blocks"]').click(); const c = document.querySelector('#trbox [data-p="arrows"]'); if (c) c.click(); document.querySelector('#trbox .lsn[data-b="arrows"][data-i="2"]').click(); }); await dismissArticle(page); for (const t of T) { if (t.choose) await choose(page, plainText(Array.isArray(t.choose[0]) ? t.choose[0][0] : t.choose[0])); else for (const c of t.cmds || [t.cmd]) await r(c); } };
    await again(); ok((await saved(page)).sb.left === 600, 'the same lesson once more gives nothing: only new things count');
    await page.evaluate(() => document.querySelector('#check .ways [data-go="sandbox"]').click()); await page.waitForTimeout(60);
    ok((await isSandbox(page)) && /⏳ 10 min$/.test(await bar(page)), 'the way back leads straight into the Sandbox');
    await r('quest'); await mapReplay(page, 0); await dismissArticle(page); for (const c of ['pwd', 'ls', 'pwd', 'ls', 'ls']) await r(c);
    ok((await saved(page)).sb.left === 600, 'a finished level played again gives nothing either');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(hero({ sb: sb({ left: 0 }) })), r = run(page);
    await toSandbox(page); await pick(page, 'A challenge'); await page.waitForTimeout(60);
    const S = await page.evaluate(() => window.GREPPO.levels[0].challenges[0].solution); for (const c of S) await r(c);
    ok(/\+15 minutes for the Sandbox — 15 min now/.test(await term(page)) && (await saved(page)).sb.left === 900, 'a challenge is worth fifteen');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(hero({ sb: sb({ left: 57 * 60 }) })), r = run(page);
    await toSandbox(page); await page.evaluate(() => { document.getElementById('bProj').click(); document.querySelector('#trtabs [data-tab="projects"]').click(); document.querySelector('#projgrid .pjbtn').click(); }); await page.waitForTimeout(60);
    for (let n = 0; n < 40 && !/Project built/.test(await term(page)); n++) {
      if (/pick|name|choose/i.test(await checkText(page)) && !/step \d+ of/.test(await checkText(page))) { await r(''); continue; }
      await page.click('#bHint'); await page.click('#bHint'); await page.waitForTimeout(150);
      await r(await page.evaluate(() => { const b = [...document.querySelectorAll('#say b')].map((x) => x.textContent).filter((t) => !/^Hint/.test(t)); return b[b.length - 1]; }));
    }
    ok(/Project built/.test(await term(page)) && /\+15 minutes for the Sandbox/.test(await term(page)) && (await saved(page)).sb.left === 3600, 'a project is new, too: fifteen minutes, but never more than an hour in all: ' + (await saved(page)).sb.left);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(hero()), all = await page.evaluate(() => { const G = window.GREPPO, d = {}, p = {}; G.blocks.concat(G.levels).forEach((b) => { (G.blocks.includes(b) ? b.lessons : []).concat(b.challenges || []).forEach((l) => { d[l.id] = 1; }); }); G.projects.forEach((x) => { p[x.id] = 1; }); return { d, p }; });
    await ctx.close();
    const full = { lvl: 15, lesson: 0, found: doneFound(16), grad: true, bl: { done: all.d, seen: 24 }, proj: { done: all.p, seen: 1 }, sb: sb({ left: 0, next: 0 }) };
    const a = await open(hero(full)); await toSandbox(a.page);
    ok((await isSandbox(a.page)) && (await bar(a.page)) === 'Sandbox' && /Free play as much as you like/.test(await checkText(a.page)), 'the whole game is done: the Sandbox has no clock any more');
    await secs(a.page, 3000, true); await secs(a.page, 5); ok((await isSandbox(a.page)) && !(await question(a.page)), 'and no questions'); await a.ctx.close();
    // only a project is left, and it stands in the Sandbox: it opens the door for itself
    const pj = Object.keys(all.p)[0], done = Object.assign({}, all.p); delete done[pj]; const c = await open(hero(Object.assign({}, full, { proj: { done, seen: 1 } }))); await toSandbox(c.page); const w = await gate(c.page);
    ok(w && w.ways.length === 1 && / A project .*\+15 min$/.test(w.ways[0]), 'only a project is left: the card offers it: ' + (w && w.ways.join())); await pick(c.page, 'A project'); await c.page.waitForTimeout(60);
    ok((await isSandbox(c.page)) && /⏳ 15 min$/.test(await bar(c.page)) && /Project: /.test(await term(c.page)), 'and there is time to build it'); await c.ctx.close();
    // a new quest after the first one: nothing gives minutes until its first level is done, so there is no clock either
    const e = await open(hero({ lvl: 0, lesson: 0, lessonMax: 0, found: doneFound(0), runs: 1, sb: sb({ left: 0 }) })); await toSandbox(e.page); ok((await isSandbox(e.page)) && (await bar(e.page)) === 'Sandbox', 'the door is never shut when there is nothing that opens it'); await e.ctx.close();
    delete full.bl.done['choices.c.keeper']; const b = await open(hero(full)); await toSandbox(b.page); const g = await gate(b.page);
    ok(g && g.ways.length === 1 && /The keeper of copies/.test(g.ways[0]) && /99%/.test(g.text), 'one thing is missing: the card offers just this one'); await b.ctx.close();
  }

  {
    // the card always speaks of the real quest, also in the middle of a lesson of Practice or while an older lesson is looked at again
    const { ctx, page } = await open(hero({ lesson: 2, lessonMax: 2, sb: sb({ left: 0 }) })), way = async () => (await gate(page)).ways[0];
    await page.evaluate(() => document.getElementById('lprev').click()); await page.waitForTimeout(40); await dismissArticle(page); ok(/lesson 2 of 5/.test(await bar(page)), 'back in lesson 2'); await toSandbox(page);
    const a = await way(); ok(/^🗺️ The quest Level 5, lesson 3: /.test(a), 'the card names the first lesson that is not done: ' + a); await pick(page, 'The quest'); await dismissArticle(page); ok(/lesson 3 of 5/.test(await bar(page)), 'and leads there');
    await page.evaluate(() => { document.getElementById('bProj').click(); document.querySelector('#trtabs [data-tab="blocks"]').click(); const c = document.querySelector('#trbox [data-p="arrows"]'); if (c) c.click(); document.querySelector('#trbox .lsn[data-b="arrows"][data-i="1"]').click(); }); await dismissArticle(page);
    await run(page)('sandbox'); ok((await way()) === a, 'the same out of a lesson of Practice'); await pick(page, 'The quest'); await dismissArticle(page); ok(/^Level 5 of 16 · lesson 3 of 5$/.test(await bar(page)), 'which ends then'); await ctx.close();
  }
  {
    // every letter of the level is found, only the secret word is missing: that comes first
    const f = doneFound(4); f[4] = [0, 1, 2, 3]; const w = await open(hero({ lesson: 4, lessonMax: 4, found: f, sb: sb({ left: 0 }) })); await byHints(w.page); ok((await saved(w.page)).sb.left === 600, 'the last lesson of a level gives its minutes'); await toSandbox(w.page); await secs(w.page, 601, true); await secs(w.page, 3);
    const a = (await gate(w.page)).ways[0]; ok(/^🗺️ The quest: type the secret word Then level 6, lesson 1: .* \+10 min$/.test(a), 'the secret word is due: the card says so, and what comes then: ' + a);
    await w.page.reload(); await w.page.waitForTimeout(200); await dismissArticle(w.page); const s = await saved(w.page); ok(s.lvl === 5 && s.lesson === 0 && s.lessonMax === 0, 'after a reload the next level begins at its first lesson, and nothing of it counts as done'); await w.ctx.close();
    const g = doneFound(16), z = await open(hero({ lvl: 15, lesson: 4, lessonMax: 4, found: g, sb: sb({ left: 0 }) })); await toSandbox(z.page);
    const b = (await gate(z.page)).ways[0]; ok(/^🗺️ The quest: type the secret word And the quest is complete!$/.test(b), 'also the very last one: ' + b); await z.ctx.close();
  }
  {
    // the only lesson of the quest that gives no letter counts like the others
    const { ctx, page } = await open(hero({ lvl: 0, lesson: 2, mastery: {}, bl: { done: {}, seen: 24 }, sb: sb({ left: 0 }) })); await toSandbox(page); const a = (await gate(page)).ways; ok(a.length === 1 && /Level 1, lesson 3: /.test(a[0]), 'a beginner sees just the quest: ' + a.join(' | '));
    await pick(page, 'The quest'); await dismissArticle(page); for (let i = 0; i < 12 && (await saved(page)).lesson === 2; i++) { await page.click('#bHint'); await page.click('#bHint'); await sayText(page); await run(page)(await page.evaluate(() => [...document.querySelectorAll('#say b')].map((b) => b.textContent).filter((t) => !/^Hint/.test(t)).pop())); }
    await dismissArticle(page); ok((await saved(page)).sb.left === 600 && (await saved(page)).lesson === 3, 'a lesson without a letter gives its minutes, too'); await ctx.close();
  }
  {
    // the clock ends in the middle of things
    const { ctx, page } = await open(hero({ sb: sb({ left: 20 }) })), r = run(page);
    await toSandbox(page); await r('cat > story.txt'); await r('once upon a time'); await secs(page, 60, true);
    ok((await isSandbox(page)) && !(await gate(page)), 'a text for a file is not cut off when the time is over');
    await page.keyboard.press('Control+d'); await secs(page, 4); ok((await gate(page)) && !(await isSandbox(page)), 'but after it the card comes');
    await ctx.close();
    const b = await open(hero({ sb: sb({ left: 20 }) })), rb = run(b.page);
    await toSandbox(b.page); await b.page.evaluate(() => { document.getElementById('bProj').click(); document.querySelector('#trtabs [data-tab="projects"]').click(); document.querySelector('#projgrid .pjbtn').click(); }); await b.page.waitForTimeout(60);
    for (let n = 0; n < 6 && !/step 1 of/.test(await checkText(b.page)); n++) await rb('');
    await b.page.click('#bHint'); await b.page.click('#bHint'); await sayText(b.page); await rb(await b.page.evaluate(() => [...document.querySelectorAll('#say b')].map((x) => x.textContent).filter((t) => !/^Hint/.test(t)).pop()));
    const step = await checkText(b.page); await secs(b.page, 21, true); await secs(b.page, 4); ok((await gate(b.page)) && /step 2 of/.test(step), 'the time is over in the middle of a project');
    await pick(b.page, 'The quest'); await byHints(b.page); await dismissArticle(b.page); await toSandbox(b.page);
    ok((await checkText(b.page)) === step && /Welcome back!/.test(await term(b.page)), 'after a lesson the project goes on at the same step'); await b.ctx.close();
  }

  section('questions in the Sandbox');
  {
    const { ctx, page } = await open(hero({ sb: sb({ next: 5, ask: 'quiz.echo.1' }) })), r = run(page);
    await toSandbox(page);
    ok(/^In pet\.txt there is the line cat/.test(await question(page)), 'a question that was left open comes first');
    await choose(page, 'Only dog'); ok((await isSandbox(page)) && /✔ Right! One arrow wipes the file first\. Play on!/.test(await term(page)) && !(await saved(page)).sb.ask, 'the right answer: why it is right, and play on');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(hero({ sb: sb({ next: 3 }) })), r = run(page);
    await page.evaluate(() => { window.__rnd = Math.random; });
    await toSandbox(page); await r('mkdir castle'); await r('cd castle'); await r('echo king > who.txt'); await r('ttt'); await r('a1');
    const before = await term(page);
    await page.fill('#in', 'cat wh'); await secs(page, 5, true); await secs(page, 5); ok(!(await question(page)), 'no question while a line is being typed');
    await page.fill('#in', ''); await secs(page, 3); const q = await question(page), s = await saved(page);
    ok(q && s.sb.ask && /Greppo has a question/.test(await term(page)) && !/who\.txt/.test(await term(page)), 'when the line is empty and it is quiet, Greppo asks: ' + s.sb.ask);
    const Q = await page.evaluate((id) => { const G = window.GREPPO; let f = G.quiz.find((x) => x.id === id); G.blocks.forEach((b) => b.lessons.forEach((l) => l.tasks.forEach((t) => { if (t.id === id) f = t; }))); return f; }, s.sb.ask);
    ok(!!Q.choose, 'the first question is one to choose');
    const right = plainText(Array.isArray(Q.choose[0]) ? Q.choose[0][0] : Q.choose[0]); await choose(page, right);
    const after = await term(page);
    ok((await isSandbox(page)) && after.startsWith(before) && /Play on!/.test(after.slice(before.length)) && (await page.evaluate(() => document.getElementById('ps').textContent)).includes('castle'), 'after the answer everything is where it was: the screen, the folder');
    await r('b1'); ok(/Your turn \(X\)/.test((await term(page)).slice(after.length)), 'even a game goes on: X stands where it stood');
    await r('stop'); await r('cat who.txt'); ok(/cat who\.txt\s+king(\s|$)/.test((await term(page)).slice(after.length)), 'and the files are untouched');
    const t = (await saved(page)).sb; ok(t.n === 1 && t.log.length === 1 && !t.miss.length && t.next > 230 && t.next <= 360, 'the next one comes in four to six minutes: ' + t.next + ' s');
    await secs(page, t.next, true); await secs(page, 3); const id2 = (await saved(page)).sb.ask, Q2 = await page.evaluate((id) => { const G = window.GREPPO; let f = G.quiz.find((x) => x.id === id); G.blocks.forEach((b) => b.lessons.forEach((l) => l.tasks.forEach((t) => { if (t.id === id) f = t; }))); return f; }, id2);
    ok(id2 && !Q2.choose, 'and is one to type: ' + id2);
    await page.click('#bMode'); await page.waitForTimeout(60); ok(!(await isSandbox(page)) && /Greppo's question waits at the door of the Sandbox/.test(await term(page)), 'the quest is always open');
    await toSandbox(page); ok((await question(page)) && (await saved(page)).sb.ask === id2, 'but the same question waits at the door');
    await ctx.close();
  }
  {
    // the cave is a view of the folder: of the question's world while Greppo asks, and of the child's own before and after
    const { ctx, page } = await open(hero({ anim: true, sb: sb({ next: 3, use: used(5, { mv: 0 }), n: 1 }) }), { context: { reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } } }), r = run(page);
    await toSandbox(page); await r('mkdir castle'); await r('cd castle'); await r('touch lamp.txt'); await r('ls');
    const room = (home) => page.waitForFunction((home) => { const d = document.getElementById('scene').dataset; return (d.room === '~/castle') !== home && d.lit === '1'; }, home, { timeout: 4000 }).catch(() => 0);
    await room(false); const a = await cave(page); await secs(page, 4); await room(true); const b = await cave(page); ok((await saved(page)).sb.ask === 'quiz.mv.2' && b.room !== a.room && !b.shown.includes('lamp.txt'), 'the cave shows the world of the question: ' + a.room + ' > ' + b.room);
    await r('mv welcome.txt hello.txt'); await room(false); const c = await cave(page);
    ok(c.room === a.room && c.lit && sameList(c.shown, ['lamp.txt']) && (await caveErr(page)) === '', 'and then the child\'s own room again, with the light on: ' + c.room + ' ' + c.shown.join());
    await r('ls ~'); ok(/welcome\.txt/.test(await term(page)) && !/hello\.txt/.test((await term(page)).split('ls ~').pop()), 'what was moved in the question was not moved at home'); await ctx.close();
  }
  {
    // a wrong answer costs one more question, three at the most, and comes again another day
    const { ctx, page } = await open(hero({ sb: sb({ ask: 'quiz.rm.1' }) }));
    await toSandbox(page); const ids = [];
    for (let n = 0; n < 5 && (await question(page)); n++) {
      const id = (await saved(page)).sb.ask, Q = await page.evaluate((id) => { const G = window.GREPPO; let f = G.quiz.find((x) => x.id === id); G.blocks.forEach((b) => b.lessons.forEach((l) => l.tasks.forEach((t) => { if (t.id === id) f = t; }))); return f; }, id); ids.push(id);
      if (Q.choose) { const L = Q.choose.map((x) => plainText(Array.isArray(x) ? x[0] : x)); await choose(page, L[1]); if (n === 0) ok(/✖ Not this one\. The terminal has no trash/.test(await term(page)) && (await question(page)), 'a wrong answer: the remark, and another try'); await choose(page, L[0]); if (n === 0) ok(/One more question!/.test(await term(page)) && /✔ Right! So read the name once more/.test(await term(page)), 'then the right one - and one more question'); }
      else for (const c of Q.cmds || [Q.cmd]) await run(page)(plainText(c));
    }
    const s = (await saved(page)).sb; ok(ids.length === 2 && (await isSandbox(page)) || ids.length === 3, 'three questions at the most: ' + ids.join(', '));
    ok(s.miss.includes('quiz.rm.1') && new Set(ids).size === ids.length, 'what went wrong is kept for another day, and no question comes twice');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(hero({ sb: sb({ ask: 'quiz.mkdir.2' }) }));
    await toSandbox(page); ok(sameList(await page.evaluate(() => [...document.querySelectorAll('#check .kw')].map((e) => e.textContent)), ['den', 'box']), 'the names in a question are highlighted, also where the path is told in pieces');
    await page.click('#bHint'); ok(/Hint 1 of 2:.*mkdir.*make a new folder/.test(await sayText(page)), 'the Hint button helps with a question, too');
    await run(page)('cd box'); ok(await question(page), 'any way is good: first into the folder'); await run(page)('mkdir den');
    const s = (await saved(page)).sb; ok((await isSandbox(page)) && s.miss.includes('quiz.mkdir.2') && !s.use.mkdir, 'with help it is one question all the same, but it comes again another day');
    await run(page)('ls'); ok(!/den\//.test((await term(page)).split('\n').slice(-3).join(' ')), 'and nothing of it is left in the child\'s own world');
    await ctx.close();
  }
  {
    // a project waits, too; and typing steps are played in a world of their own
    const { ctx, page } = await open(hero({ sb: sb({ next: 4 }) })), r = run(page);
    await toSandbox(page); await page.evaluate(() => { document.getElementById('bProj').click(); document.querySelector('#trtabs [data-tab="projects"]').click(); document.querySelector('#projgrid .pjbtn').click(); }); await page.waitForTimeout(60);
    for (let n = 0; n < 6 && !/step 1 of/.test(await checkText(page)); n++) { ok(n > 0 || (await secs(page, 9), !(await question(page))), 'no question while a project asks for a name'); await r(''); }
    const step = await checkText(page); await page.evaluate(() => { window.__q = 1; }); await secs(page, 4);
    ok(await question(page), 'in the middle of a project: a question'); const id = (await saved(page)).sb.ask, Q = await page.evaluate((id) => { const G = window.GREPPO; let f = G.quiz.find((x) => x.id === id); G.blocks.forEach((b) => b.lessons.forEach((l) => l.tasks.forEach((t) => { if (t.id === id) f = t; }))); return f; }, id);
    await choose(page, plainText(Array.isArray(Q.choose[0]) ? Q.choose[0][0] : Q.choose[0])); ok((await checkText(page)) === step, 'after the answer the project is at the same step');
    await ctx.close();
  }
  {
    // a project is started from the quest while a question waits: first the question, then the project
    const { ctx, page } = await open(hero({ sb: sb({ ask: 'quiz.cd.1' }) }));
    await page.evaluate(() => { document.getElementById('bProj').click(); document.querySelector('#trtabs [data-tab="projects"]').click(); document.querySelector('#projgrid .pjbtn').click(); }); await page.waitForTimeout(60);
    ok(/^How do you go up/.test(await question(page)) && !/Project:/.test(await term(page)), 'a project that is chosen in the quest waits for the open question');
    await choose(page, 'cd ..'); await page.waitForTimeout(60); ok((await isSandbox(page)) && /Project: /.test(await term(page)), 'and begins right after the answer');
    await ctx.close();
    // whoever goes to a lesson in the middle of a question finds the question at the door afterwards
    const b = await open(hero({ sb: sb({ ask: 'quiz.cd.1' }) })); await toSandbox(b.page); await run(b.page)('practice');
    await b.page.evaluate(() => { document.querySelector('#trtabs [data-tab="blocks"]').click(); const c = document.querySelector('#trbox [data-p="arrows"]'); if (c) c.click(); document.querySelector('#trbox .lsn[data-b="arrows"][data-i="1"]').click(); }); await dismissArticle(b.page);
    ok(/^Arrows · lesson 2 of 15$/.test(await bar(b.page)), 'a lesson can be opened in the middle of a question'); await run(b.page)('stop'); ok(/^Level 5 of 16/.test(await bar(b.page)), 'and leads back to the quest'); await toSandbox(b.page); ok(/^How do you go up/.test(await question(b.page)), 'the question still waits at the door'); await b.ctx.close();
  }
  {
    const { ctx, page } = await open(seed({ lvl: 0, seenIntro: true, anim: false, sb: sb({ next: 0 }) }));
    await toSandbox(page); await secs(page, 5); ok((await isSandbox(page)) && !(await question(page)), 'who has learned nothing yet is not asked anything');
    await ctx.close();
  }
  {
    // every question about the commands of the quest has an answer: what the content says; and some steps out of the blocks, one of each, and one that ends with a key (programs.top.1)
    const { ctx, page } = await open(hero()), { quiz, steps, done } = await page.evaluate(() => { const G = window.GREPPO, done = {}, steps = []; G.blocks.forEach((b, i) => { const L = b.lessons[1 + (i % (b.lessons.length - 1))]; b.lessons.forEach((l) => { done[l.id] = 1; }); steps.push(L.tasks.find((t) => !t.choose), L.tasks.find((t) => t.choose)); b.lessons.forEach((l) => { l.tasks.forEach((t) => { if (t.id === 'programs.top.1') steps.push(t); }); }); }); return { quiz: G.quiz, steps: steps.filter(Boolean), done }; });
    await ctx.close(); const bad = [], left = quiz.concat(steps);
    await Promise.all([0, 1, 2, 3].map(async () => {
      const w = await open(hero({ lvl: 15, lesson: 0, found: doneFound(16), grad: true, bl: { done, seen: 24 }, sb: sb({ left: 3000 }) })), r = run(w.page);
      for (let q; (q = left.shift());) {
        if (await isSandbox(w.page)) await r('quest');
        await w.page.evaluate((id) => { const s = JSON.parse(localStorage.getItem('greppo_web_v4')); s.sb.ask = id; s.sb.left = 3000; localStorage.setItem('greppo_web_v4', JSON.stringify(s)); }, q.id); await w.page.reload(); await w.page.waitForTimeout(60);
        await toSandbox(w.page); const seen = await question(w.page); if (!seen) { bad.push(q.id + ': is not asked'); continue; }
        if (q.choose) await choose(w.page, plainText(Array.isArray(q.choose[0]) ? q.choose[0][0] : q.choose[0])).catch((e) => bad.push(q.id + ': ' + e.message));
        else {
          if (q.id.startsWith('quiz')) { await r('help'); if (await isSandbox(w.page)) { bad.push(q.id + ': any command will do'); continue; } }
          for (const c of q.cmds || (q.cmd ? [q.cmd] : [])) await r(plainText(c));
          for (const l of q.type || []) await r(l); if (q.type) { await w.page.keyboard.press('Control+d'); }
          for (const k of q.keys || []) { if (/^(Ctrl|Alt)\+|^(Enter|Esc|Up|Down|Left|Right|Home|End|PageUp|PageDown|Tab|Backspace|Delete|Space)$/.test(k)) await w.page.keyboard.press(k.replace('Ctrl', 'Control').replace('Esc', 'Escape').replace(/^(Up|Down|Left|Right)$/, 'Arrow$1')); else if (!/^@/.test(k)) await w.page.keyboard.type(k); await w.page.waitForTimeout(30); }
          for (let n = 0; n < 60 && !(await isSandbox(w.page)); n++) await w.page.waitForTimeout(100);
        }
        if (!(await isSandbox(w.page)) || (await question(w.page))) bad.push(q.id + ': is not solved by its own answer');
      }
      await w.ctx.close();
    }));
    ok(!bad.length, 'every question can be answered as the content says (' + quiz.length + ' about the quest, ' + steps.length + ' out of the blocks): ' + bad.join('; '));
  }

  section('what is used in the Sandbox, and what is not');
  {
    const { ctx, page } = await open(hero({ sb: sb({ use: { ls: 1 } }) })), r = run(page), use = async () => (await saved(page)).sb.use;
    await r('sort library/animals.txt'); await toSandbox(page);
    for (const c of ['ls', 'mkdir base', 'echo hi > base/a.txt', 'cat base/a.txt | sort', 'cat nothing.txt', 'nosuch', 'ttt', 'a1', 'stop', 'curl greppo.world']) await r(c);
    ok(JSON.stringify(Object.entries(await use()).sort()) === JSON.stringify(Object.entries({ ls: 2, mkdir: 1, echo: 1, '|': 1, cat: 1, sort: 1 }).sort()), 'every command that works is counted, each one in a pipe; not mistakes, games, locked commands, and nothing outside the Sandbox: ' + JSON.stringify(await use()));
    await menuClick(page, 'bUse');
    const T = await page.evaluate(() => [...document.querySelectorAll('#useov tr')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    ok(/^ls list files here .* rarely$/.test(T[0]) && T.some((x) => /^grep search for a word inside files not yet$/.test(x)) && !T.some((x) => /^(uniq|cut|curl) /.test(x)), 'Menu > My commands shows it, and only what has been learned: ' + T.length + ' commands');
    await secs(page, 100, true); await page.click('#useClose'); ok((await saved(page)).sb.left === 900, 'the clock stands still meanwhile');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(hero({ sb: sb({ k: 199, use: used(9, { cat: 1 }) }) })), r = run(page); await toSandbox(page); await r('ls');
    const u = (await saved(page)).sb; ok(u.use.ls === 5 && u.use.cd === 4 && u.use.cat === 0 && u.k === 200, 'after every 200 commands the counts are halved: what was used long ago fades'); await ctx.close();
  }
  {
    const hit = async (m) => { const { ctx, page } = await open(hero({ sb: sb(m) })); await toSandbox(page); await secs(page, 3); const id = (await saved(page)).sb.ask; await ctx.close(); return id; };
    ok(/^quiz\.grep\.1$/.test(await hit({ next: 0, use: used(5, { grep: 0 }) })), 'grep is the only one that is never used: the question is about grep');
    ok(/^quiz\.grep\.2$/.test(await hit({ next: 0, n: 1, use: used(5, { grep: 2 }) })), 'the next time grep has to be typed');
    ok(/^quiz\.mv\.1$/.test(await hit({ next: 0, n: 2, use: used(5, { grep: 0, mv: 60 }) })), 'every third question is about a favourite');
    ok(/^(quiz\.echo|arrows)/.test(await hit({ next: 0, n: 2, use: used(5, { echo: 60 }) })), 'also out of the lessons that are done');
    ok(/^quiz\.rm\.1$/.test(await hit({ next: 0, use: used(5, { grep: 0 }), miss: ['quiz.rm.1'], log: ['quiz.rm.1', 'a', 'b', 'c', 'd'] })), 'what went wrong comes again after four others');
    ok(/^quiz\.grep/.test(await hit({ next: 0, use: used(5, { grep: 0 }), miss: ['quiz.rm.1'], log: ['quiz.rm.1', 'a', 'b', 'c'] })), 'but not before');
    const { ctx, page } = await open(hero({ sb: sb({ ask: 'quiz.grep.1', use: used(5, { grep: 1 }) }) })); await toSandbox(page); await choose(page, 'Only the lines with the word cat');
    const s = (await saved(page)).sb; ok(s.use.grep === 2 && s.use.cat === 5 && s.k === 0, 'a right answer is practice, too; and it is not taken for play'); await ctx.close();
  }
  {
    const ways = async (m) => { const { ctx, page } = await open(hero({ sb: sb(Object.assign({ left: 0 }, m)) })); await toSandbox(page); const w = (await gate(page)).ways; await page.evaluate(() => document.querySelector('.gate .lnk').click()); await toSandbox(page); const v = (await gate(page)).ways; await ctx.close(); return [w, v].map((L) => L.filter((x) => /You /.test(x)).join(' | ')); };
    const [a, b] = await ways({ use: used(5, { grep: 0, sort: 0, ls: 44, cp: 12 }) });
    ok(/^🔍 You hardly ever use grep Search: /.test(a) && /^🧭 You often use ls\. There is more in it Folders and paths: /.test(b), 'the card offers a lesson about what is hardly ever used, and the next time about a favourite: ' + a + ' / ' + b);
    const [c] = await ways({ use: used(5, { echo: 1 }) }); ok(/^🏹 You hardly ever use echo Arrows: > sends words into a file/.test(c), 'one lesson for both reasons stands there only once: ' + c);
    const [d] = await ways({ use: used(5) }); ok(d === '', 'and none if everything is used now and then');
  }
  {
    const { ctx, page } = await open(hero({ sb: sb({ use: used(5, { wc: 0 }) }) })), r = run(page); await toSandbox(page);
    for (const c of ['cd library', 'ls', 'pwd']) await r(c); ok(!/hardly ever/.test(await sayText(page)), 'Greppo gives his usual tips');
    const usual = await sayText(page); await r('cat nothing.txt'); ok((await sayText(page)) === usual, 'and none after a mistake');
    for (const c of ['ls', 'ls', 'ls']) await r(c);
    await r('cat poem.txt'); const t = await sayText(page), m = /Try: (wc \S+)$/.exec(t.trim()); ok(/you know wc, but you hardly ever use it\. What it does: count the lines, words and letters in a file\./.test(t) && m, 'and now and then one about a command that is hardly ever used, with something to try: ' + t);
    await r(m ? m[1] : 'false'); ok(/\d+\s+\d+\s+\d+/.test((await term(page)).split('\n').slice(-2).join(' ')) && (await saved(page)).sb.use.wc === 1, 'it works on the child\'s own files');
    await ctx.close();
  }

  section('on a phone');
  {
    const { ctx, page } = await open(hero({ sb: sb({ left: 3 }) }), phone);
    await toSandbox(page); ok((await bar(page)) === 'Sandbox ⏳ 1 min', 'the clock is in the bar'); await secs(page, 5); await page.waitForTimeout(80);
    ok((await gate(page)) && (await page.evaluate(() => { const c = document.querySelector('.gate'), r = c.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && c.scrollHeight <= c.clientHeight + 1 && [...c.querySelectorAll('.bcard')].every((b) => b.scrollWidth <= b.clientWidth); })), 'the card fits the screen'); await pick(page, 'The quest'); ok(!(await gate(page)), 'a tap on a way closes it');
    await ctx.close();
    const b = await open(hero({ sb: sb({ ask: 'quiz.mv.1' }) }), phone); await toSandbox(b.page);
    ok((await b.page.evaluate(() => [...document.querySelectorAll('#tapbar [data-n]')].map((x) => x.textContent.replace(/^\d\s*/, '').trim()).sort().join(','))) === 'cp,mv,touch', 'the answers of a question are tiles');
    await b.page.evaluate(() => [...document.querySelectorAll('#tapbar [data-n]')].find((x) => /mv/.test(x.textContent)).click()); await b.page.waitForTimeout(60);
    ok((await isSandbox(b.page)) && /Play on!/.test(await term(b.page)) && (await b.page.evaluate(() => document.querySelectorAll('#tapbar .tapchips button').length)) > 4, 'a tap answers it, and the tiles of the Sandbox are back');
    await b.ctx.close();
  }

  section('broken or missing content');
  {
    // the content is changed before the engine sees it
    const change = (f) => new Function('var G; Object.defineProperty(window, "GREPPO", { configurable: true, get: function () { return G; }, set: function (v) { G = v; (' + f + ')(G); } }); (' + beat + ')();');
    const boot = async (f, save) => { const ctx = await browser.newContext(still.context); await ctx.route(/fonts\./, (r) => r.abort()); const page = await ctx.newPage(); page.on('pageerror', (e) => pageErrors.push(e.message)); await page.addInitScript({ content: '(' + change(f) + ')();' }); await page.addInitScript((s) => { if (!localStorage.getItem('greppo_web_v4')) localStorage.setItem('greppo_web_v4', JSON.stringify(s)); }, save); await page.goto(new URL('../index.html', import.meta.url).href); await page.waitForTimeout(300); await dismissArticle(page); return { ctx, page }; };
    const a = await boot('function (G) { G.quiz[0].id = G.quiz[1].id; delete G.quiz[2].choose; G.sandbox.minutes = 0; }', hero());
    const t = await term(a.page); ok(/dup question quiz\.pwd\.2/.test(t) && /question quiz\.ls\.1 needs of, ask/.test(t) && /sandbox needs minutes/.test(t), 'broken questions and numbers are reported in the terminal'); await a.ctx.close();
    const b = await boot('function (G) { delete G.sandbox; }', hero({ sb: sb({ left: 0, next: 0, ask: 'quiz.pwd.1' }) })); await toSandbox(b.page); await secs(b.page, 100, true); await secs(b.page, 5); await run(b.page)('ls');
    ok((await isSandbox(b.page)) && (await bar(b.page)) === 'Sandbox' && !(await question(b.page)) && !(await gate(b.page)), 'without "sandbox" in the content there is no clock and no question'); await b.ctx.close();
    const c = await boot('function (G) { delete G.quiz; }', hero({ sb: sb({ next: 0, ask: 'quiz.pwd.1' }) })); await toSandbox(c.page); await secs(c.page, 3); const q = (await saved(c.page)).sb.ask;
    ok(await question(c.page) && /^arrows\./.test(q), 'without quiz.json the lessons that are done give the questions: ' + q); await c.ctx.close();
    const h = await boot('function (G) { delete G.quiz; }', hero({ bl: { done: { 'text.rating': 1 }, seen: 24 }, sb: sb({ next: 0 }) })); await toSandbox(h.page); await secs(h.page, 3); const only = (await saved(h.page)).sb.ask;
    ok(only === 'text.rating.1', 'a question that makes no sense without its lesson ("here") is not asked: ' + only); await h.ctx.close();
    const d = await boot('function (G) {}', hero({ sb: { left: 'x', use: [1], log: 7 } })); await toSandbox(d.page); await run(d.page)('ls'); ok((await bar(d.page)) === 'Sandbox · ⏳ 15 min' && (await saved(d.page)).sb.use.ls === 1, 'a damaged save starts the clock anew'); await d.ctx.close();
  }
  ok(!pageErrors.length, 'no errors in the page: ' + pageErrors.slice(0, 3).join(' | '));
} finally { await browser.close(); }
console.log(`\n${failures.length ? '❌' : '✅'} sandbox: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
