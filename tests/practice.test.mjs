/*
 * Integration tests for the Practice button: arrows, blocks and challenges.
 *
 * The command line first (what > and >> do to a file, quotes, cat > file), then
 * every lesson of every block and every challenge, played the way a child would:
 * by the Hint button, with wrong answers, with steps left out, and in other ways
 * than the one in the content. Run with: npm test (or: npm run test:practice)
 */
import { chromium } from 'playwright';
import {
  WORDS, passed, failures, ok, section, pageErrors, freshPage, seed, run, term, out, sayText, checkText, saved, hidden,
  dismissArticle, doneFound, mapGo, cave, caveIdle, sameList, act, caveErr, sheet, tags, overlayFits, lines, goal, wantTags,
  dishonest, menuClick, nowText
} from './helpers.mjs';

const still = { context: { reducedMotion: 'reduce' } };
const phone = { context: { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, query: '?tap=1' };
// (of the blocks only Arrows is played here, step by step and in every detail; tests/blocks.test.mjs plays all of them)
const G0 = (page) => page.evaluate(() => { const G = window.GREPPO; return { blocks: G.blocks.filter((b) => b.id === 'arrows'), all: G.blocks.length, levels: G.levels.map((l) => ({ id: l.id, title: l.title, challenges: l.challenges || [] })), articles: G.articles }; });
// everything the child's own world holds: {"notes/diary.txt": "text\n", "notes/": null} (read from the saved Sandbox)
const world = (page) => page.evaluate(() => {
  const o = {}, s = JSON.parse(localStorage.getItem('greppo_sandbox_v1'));
  (function walk(n, p) { Object.keys(n.d).forEach((k) => { const x = n.d[k]; if (typeof x.f === 'string') o[p + k] = x.f; else { o[p + k + '/'] = null; walk(x, p + k + '/'); } }); })(s.root.d.home.d[s.user], '');
  return o;
});
// the Practice list: open it at a tab, start one of its lessons or challenges (i: its id, or its number within the block or level)
const openTab = async (page, tab) => { await page.evaluate(() => { document.getElementById('projov').hidden = true; document.getElementById('bProj').click(); }); await page.evaluate((t) => { const b = document.querySelector('#trtabs [data-tab="' + t + '"]'); if (b) b.click(); }, tab); await page.waitForTimeout(30); };
const start = async (page, pack, i, tab) => { await openTab(page, tab || 'blocks'); await page.evaluate(([p, x]) => { const b = window.GREPPO.blocks.find((q) => q.id === p), k = typeof x === 'string' ? b.lessons.concat(b.challenges).findIndex((q) => q.id === x) : x, c = document.querySelector('#trbox [data-p="' + p + '"]'); if (c) c.click(); document.querySelector('#trbox .lsn[data-b="' + p + '"][data-i="' + k + '"]').click(); }, [pack, i]); await page.waitForTimeout(60); };
const stepNo = async (page) => { const m = /step (\d+) of (\d+)/.exec(await checkText(page)); return m ? +m[1] - 1 : -1; };
const lessonDone = async (page) => /Lesson \d+ of \d+ done!/.test(await checkText(page));
const solved = async (page) => /Solved:/.test(await checkText(page));
const answer = (x) => (Array.isArray(x) ? x[0] : x).replace(/`/g, '');
// press Hint until the last hint is there; returns the commands it shows (the bold ones)
const hintAll = async (page) => {
  for (let i = 0; i < 6; i++) { await page.click('#bHint'); const s = await sayText(page), m = /Hint (\d+) of (\d+)/.exec(s); if (!m || m[1] === m[2]) break; }
  return page.evaluate(() => [...document.querySelectorAll('#say b')].map((b) => b.textContent).filter((t) => !/^Hint/.test(t)));
};
const LOOKS = /^(ls|cat|tree|pwd|find|grep|head|tail|wc)\b[^>]*$/;          // only looks around: the end does not need it

const browser = await chromium.launch();
try {
  // ---- the command line: what an arrow does to a file ----
  section('arrows on the command line');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15), anim: false }), { keep: true });
    const r = run(page), o = out(page), f = async (n) => (await world(page))[n];
    await r('sandbox');
    await r('echo cat > pet.txt');
    ok((await f('pet.txt')) === 'cat\n', 'one arrow makes the file and writes into it');
    await r('echo dog > pet.txt');
    ok((await f('pet.txt')) === 'dog\n', 'one arrow takes a clean sheet: the old word is gone');
    await r('echo bird >> pet.txt'); await r('echo bird >> pet.txt');
    ok((await f('pet.txt')) === 'dog\nbird\nbird\n', 'two arrows add a line every time and keep the old ones');
    await r('echo day 1 >> newdiary.txt');
    ok((await f('newdiary.txt')) === 'day 1\n', 'two arrows make the file, too, if it is not there');
    await r('echo more >> notes/diary.txt');
    ok((await f('notes/diary.txt')) === 'Dear diary, today I met greppo the pet\nmore\n', 'the new line never sticks to the last line of an old file');
    ok(lines(await o('echo hello > quiet.txt')).length === 0, 'the screen stays empty: the words went into the file');
    await r('echo tight>tight.txt'); await r('echo tight>>tight.txt');
    ok((await f('tight.txt')) === 'tight\ntight\n', 'arrows work without spaces around them');
    await r('> pet.txt'); await r('> blank.txt');
    ok((await f('pet.txt')) === '' && (await f('blank.txt')) === '', 'an arrow with nothing before it makes a file empty, or makes a new empty one');
    await r('ls library > list.txt');
    ok((await f('list.txt')) === 'animals.txt\ncolors.txt\nnumbers.txt\npoem.txt\nscores.txt\n', 'an arrow works with every command: ls writes one name on each line');
    await r('ls > self.txt');
    ok((await f('self.txt')).split('\n').includes('self.txt'), 'the file is opened before the command starts: ls sees it in its own list');
    await r('pwd > me.txt'); await r('whoami >> me.txt'); await r('date >> me.txt');
    ok((await f('me.txt')) === '/home/robert\nrobert\nMon Jan  1 09:00:00 GREPPO 2099\n', 'pwd, whoami and date can be sent into a file (' + JSON.stringify(await f('me.txt')) + ')');
    await r('tree box > map.txt');
    ok((await f('map.txt')) === 'box\n|-- clue.txt\n|-- mystery.txt\n`-- toys/\n    |-- ball.txt\n    `-- robot-toy.txt\n', 'so can the drawing of tree');
    await r('grep max library/scores.txt > max.txt');
    ok((await f('max.txt')) === 'max 80\nmax 80\n', 'grep writes only the lines, without the name of the file');
    await r('cat library/animals.txt | sort | uniq > kinds.txt'); await r('cat library/numbers.txt | sort >> kinds.txt');
    ok((await f('kinds.txt')) === 'bird\ncat\ndog\n1\n2\n2\n3\n5\n', 'a pipe can end in an arrow');
    ok(sameList(lines(await o('tree box | head -n 2')), ['box', '|-- clue.txt']), 'a pipe can begin with any command that prints');
    // one file on both sides
    await r('echo one > a.txt'); await r('echo two > b.txt'); await r('cat a.txt b.txt > a.txt');
    ok((await f('a.txt')) === 'two\n', 'the trap: a file that is read and written at the same time is wiped before it is read');
    ok(/input file is output file/.test(await o('cat b.txt >> b.txt')) && (await f('b.txt')) === 'two\n', 'cat will not add a file to itself');
    // mistakes
    ok(/no such file/.test(await o('cat nothing.txt b.txt > some.txt')) && (await f('some.txt')) === 'two\n', 'a message about a mistake comes to the screen, the rest goes into the file');
    ok(/bad path/.test(await o('echo hi > cave/x.txt')) && !('cave/' in (await world(page))), 'an arrow makes files, never folders');
    ok(/is a folder, not a file/.test(await o('ls > notes')), 'an arrow cannot write into a folder');
    ok(/file after >\?/.test(await o('echo hi >')) && /file after >>\?/.test(await o('echo hi >>')), 'an arrow without a file asks for one');
    ok(/Put a space before the arrow/.test(await o('echo 10> b.txt')) && (await f('b.txt')) === 'two\n', '"10>" means something else to a terminal: the game says so and touches nothing');
    ok(/did you mean echo/.test(await o('ehco x > b.txt')) && (await f('b.txt')) === 'two\n', 'a typo does not cost a file');
    ok(/nothing to send/.test(await o('man ls > x.txt')) && (await hidden(page, 'artov')) && !('x.txt' in (await world(page))), 'what takes over the screen (man, games) has nothing to send into a file');
    await r('chmod -w b.txt');
    ok(/is locked/.test(await o('echo x > b.txt')) && /is locked/.test(await o('> b.txt')) && (await f('b.txt')) === 'two\n', 'a locked file cannot be wiped, not even by an arrow alone');
    await r('chmod +w b.txt');
    // the guard
    ok(/guard is on/.test(await o('set -o noclobber')) && /cannot overwrite existing file/.test(await o('echo x > b.txt')) && (await f('b.txt')) === 'two\n', 'with noclobber one arrow stops in front of a file that is there');
    await r('echo new > fresh.txt'); await r('echo three >> b.txt');
    ok((await f('fresh.txt')) === 'new\n' && (await f('b.txt')) === 'two\nthree\n', 'new files and two arrows are fine all the same');
    await r('echo x >| b.txt');
    ok((await f('b.txt')) === 'x\n', '>| wipes it on purpose');
    ok(/guard is off/.test(await o('set +o noclobber')) && /set -o noclobber/.test(await o('set')), 'and it can be switched off again; set alone explains itself');
    await r('echo y > b.txt');
    ok((await f('b.txt')) === 'y\n', 'then one arrow wipes files again');
    // scripts and loops
    await r('echo echo from a script > s.sh'); await r('echo echo and more >> s.sh'); await r('run s.sh > said.txt');
    ok((await f('said.txt')) === 'from a script\nand more\n', 'what a script says can go into a file');
    await r('repeat 3 echo hip >> hip.txt');
    ok((await f('hip.txt')) === 'hip\nhip\nhip\n', 'repeat runs a line with an arrow again and again');
    await ctx.close();
  }
  {
    // quotes and the other ways to write text
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15), anim: false }), { keep: true });
    const r = run(page), o = out(page), f = async (n) => (await world(page))[n], says = async (c) => lines(await o(c)).filter((l) => !/^Greppo:/.test(l)).join('|');          // (without Greppo's own remarks)
    await r('sandbox');
    ok((await says('echo "a > b"')) === 'a > b' && !('b' in (await world(page))), 'an arrow in quotes is just a sign');
    ok((await says('echo "a | b"')) === 'a | b' && (await says("echo 'one   two'")) === 'one   two', 'quotes keep signs and blanks together');
    ok((await says("echo it's me")) === "it's me" && (await says('echo 5" long')) === '5" long', 'a quote without a partner is an ordinary letter');
    ok((await says('echo "I am $USER"')) === 'I am robert' && (await says("echo 'I am $USER'")) === 'I am $USER' && (await says('echo \\$USER \\> x')) === '$USER > x', '"..." knows $names, \'...\' and \\ do not');
    await r('pet="big dragon"');
    ok((await says('echo my $pet')) === 'my big dragon', 'a variable can hold several words in quotes');
    await r('touch "my file.txt"'); await r('echo hi > "my file.txt"');
    ok((await f('my file.txt')) === 'hi\n', 'a name with a blank works in quotes');
    ok((await says('echo "<b>zzz</b>" <3')) === '<b>zzz</b> <3', 'echo prints signs as they are, never as a part of the page');
    ok((await says('printf "cat\\ndog\\n"')) === 'cat|dog' && (await says('echo -e "a\\nb"')) === 'a|b' && (await says('echo "a\\nb"')) === 'a\\nb', '\\n starts a new line for printf and echo -e, not for plain echo');
    ok((await says('printf "%s is %d\\n" Ann 9 Bob 10')) === 'Ann is 9|Bob is 10', 'printf fills in %s and %d, as often as there are words');
    await r('printf "red\\tblue\\n" > tab.txt'); await r('echo -n rain > w.txt'); await r('echo bow >> w.txt'); await r('printf one > p.txt'); await r('printf two >> p.txt');
    ok((await f('tab.txt')) === 'red\tblue\n' && (await f('w.txt')) === 'rainbow\n' && (await f('p.txt')) === 'onetwo', 'echo -n and printf leave the line open, so the next words stick to it');
    await r('cp w.txt w2.txt'); await r('echo -n open > q.txt'); await page.reload(); await page.waitForTimeout(400); await dismissArticle(page); await r('sandbox'); await r('echo ed >> q.txt');
    ok((await f('q.txt')) === 'opened\n', 'an open line is still open after the page was loaded again');
    ok((await says('cat welcome.txt treasure.txt')) === 'Hi! Read notes with cat|Peek in folders, find the hidden letters|TREASURE FOUND! You are a real terminal explorer!', 'cat reads several files, one after another');
    await r('cat library/*.txt > all.txt');
    ok((await f('all.txt')).split('\n').length === 29 && /no such file/.test(await o('cat "*.txt"')), 'cat understands the star (but not in quotes)');
    ok((await says('head -n 2 library/poem.txt')) === 'Greppo wakes inside the screen|Folders deep and tunnels green' && (await says('tail -n 1 library/colors.txt')) === 'purple' && (await says('tail -n +5 library/colors.txt')) === 'blue|purple' && (await says('head -2 library/numbers.txt')) === '3|1', 'head and tail show as many lines as they are asked for');
    ok((await says('head library/colors.txt')) === 'red|orange|yellow|green|blue' && (await says('cat library/colors.txt | tail -n 2')) === 'blue|purple', 'five lines if they are not asked, and in a pipe the same');
    await r('echo old > o.txt'); await r('echo new > n.txt'); await r('mv n.txt o.txt');
    const w = await world(page);
    ok(w['o.txt'] === 'new\n' && !('n.txt' in w), 'mv over a file replaces it, as on a real computer');
    ok(/same file/.test(await o('cp o.txt o.txt')) && /same file/.test(await o('mv o.txt o.txt')) && (await f('o.txt')) === 'new\n', 'a file cannot be copied or moved onto itself');
    await r('mkdir o2.txt');
    ok(/already exists/.test(await o('mv notes o2.txt/')) === false && /already exists/.test(await o('mv games box/toys')) === false, 'moving folders into folders works as before');
    await ctx.close();
  }

  // ---- cat > file ----
  section('cat > file: the keyboard goes into the file');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(15), anim: false }), { keep: true });
    const r = run(page), o = out(page), f = async (n) => (await world(page))[n], ps = () => page.evaluate(() => document.getElementById('ps').textContent), eof = async () => { await page.press('#in', 'Control+d'); await page.waitForTimeout(40); };
    await r('sandbox');
    await r('cat > story.txt');
    ok((await ps()) === '' && /cat is listening/.test(await term(page)) && /Ctrl\+D/.test(await page.getAttribute('#in', 'placeholder')), 'there is no prompt while cat listens, and the page says how to stop');
    await r('Once upon a time'); await r('echo is only a word here'); await r(''); await r('The End');
    ok(!/^is only a word here$/m.test(await term(page)) && (await ps()) === '', 'whatever is typed is text, not a command');
    await eof();
    ok((await f('story.txt')) === 'Once upon a time\necho is only a word here\n\nThe End\n' && /robert@greppo/.test(await ps()), 'every line went into the file (an empty one, too), and Ctrl+D brings the prompt back');
    await r('cat >> story.txt'); await page.fill('#in', 'P.S.'); await eof();
    ok((await f('story.txt')).endsWith('The End\nP.S.\n'), 'with two arrows the lines are added; a line without Enter is not lost');
    await r('cat > story.txt'); await eof();
    ok((await f('story.txt')) === '', 'cat > file and nothing typed: a clean sheet');
    await r('cat > two.txt'); await r('one'); await page.press('#in', 'Control+c'); await page.waitForTimeout(40);
    ok((await f('two.txt')) === 'one\n' && /robert@greppo/.test(await ps()), 'Ctrl+C stops it, too, and what was typed is there');
    await eof();
    ok(/means .that is all/.test(await term(page)) && /robert@greppo/.test(await ps()), 'Ctrl+D at the prompt only explains itself');
    await r('cat > home.txt'); await page.click('#bHint');
    ok(/cat is listening\. Every line you type goes into the file\. Finished\? Then press Ctrl\+D/.test(await sayText(page)), 'Hint says how to go on while cat listens');
    await r('safe'); await menuClick(page, 'bHome'); await page.waitForTimeout(60);
    ok(/robert@greppo/.test(await ps()) && /home/.test(await o('pwd')) && (await f('home.txt')) === 'safe\n', '"Back to start" ends it first, and what was typed is there');
    await r('cat > half.txt'); await r('line'); await page.click('#bMode'); await page.waitForTimeout(80); await dismissArticle(page);
    ok(/robert@greppo/.test(await ps()) && /home/.test(await o('pwd')), 'leaving the Sandbox in the middle ends it');
    await menuClick(page, 'bKeys');
    ok(/Ctrl\+D/.test(await page.evaluate(() => document.getElementById('keysov').innerText)), 'Ctrl+D is in the list of hot keys');
    await ctx.close();
  }

  // ---- the mistake that nobody explained ----
  section('one arrow or two: the talk about a mistake');
  {
    const found = doneFound(1); found[1] = [0];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, lesson: 1, lessonMax: 1, found }), still);
    const r = run(page);
    ok(/echo > and >>/.test(await term(page)), 'level 2 has a lesson about both arrows');
    ok(!/bad path/.test(await out(page)('echo food > den/bowl.txt')) && (await stepNo(page)) === 1, 'the folder den is there although the lesson was opened afresh');
    ok(/What is in it then\?/.test(await nowText(page)) && (await goal(page)).length === 0, 'then a question: what does one arrow do to the old word?');
    await r('food and fish');
    ok((await stepNo(page)) === 1 && /Not this one/.test(await sayText(page)) && /wipes the file first/.test(await sayText(page)) && /echo fish > den\/bowl.txt/.test(await sayText(page)), 'a wrong answer is explained, and the way to find out is shown');
    await r('echo fish > den/bowl.txt'); const seen = await out(page)('cat den/bowl.txt');
    ok(/^fish$/m.test(seen) && !/food/.test(seen) && (await stepNo(page)) === 1, 'trying it out shows the answer, and does not answer the question');
    await r('only fish');
    ok((await stepNo(page)) === 2 && /clean sheet/.test(await sayText(page)) && /Right!/.test(await term(page)), 'the right answer is explained as well');
    await r('echo yummy > den/bowl.txt');
    ok((await stepNo(page)) === 2 && /One arrow > takes a clean sheet: food was wiped. I put it back/.test(await sayText(page)), 'one arrow where two were needed: the game says what happened (' + (await sayText(page)) + ')');
    ok(/food/.test(await out(page)('cat den/bowl.txt')), 'and the old word is back, so the step can be tried again');
    await r('echo yummy >> den/bowl.txt');
    ok((await stepNo(page)) === 3 && /Two arrows left food alone/.test(await sayText(page)), 'two arrows: the step is done');
    ok((await caveErr(page)) === '', 'and the cave followed all of it');
    await ctx.close();
  }
  {
    // the other places where a second line is added: one arrow does not pass any more
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, lesson: 0, found: doneFound(15), anim: false }));
    const r = run(page);
    await r('echo whoami > spell.sh'); await r('echo ls > spell.sh');
    ok((await stepNo(page)) === 1 && /whoami was wiped/.test(await sayText(page)), 'a script: the first line must still be there when the second one is added');
    await r('echo ls >> spell.sh');
    ok((await stepNo(page)) !== 1, 'with two arrows it goes on');
    await ctx.close();
  }
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16, anim: false, proj: { done: {}, seen: 1 } }), { keep: true });
    const r = run(page), at = async () => { const m = /step (\d+) of/.exec(await checkText(page)); return m ? +m[1] : 0; };
    await r('sandbox'); await r('build story'); await r('tale'); await r('echo Once upon a time > tale.txt'); await r('echo there was a fox > tale.txt');
    ok((await at()) === 2 && /Once upon a time was wiped. I put it back/.test(await sayText(page)) && (await world(page))['tale.txt'] === 'Once upon a time\n', 'a project that counts lines notices it, too, and gives the lines back');
    await r('echo there was a fox >> tale.txt');
    ok((await at()) > 2, 'then the story goes on');
    await ctx.close();
  }
  {
    // in the block: two arrows where one was needed, an empty line, the trap
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2), anim: false }));
    const r = run(page); await dismissArticle(page);
    await start(page, 'arrows', 'arrows.over'); await dismissArticle(page); await r('only dog'); await r('echo yummy >> bowl.txt');
    ok((await stepNo(page)) === 1 && /Two arrows >> keep the old lines: yucky is still in bowl.txt/.test(await sayText(page)), 'two arrows where one was needed: the old word is still there, and the game says which');
    await r('echo yucky > bowl.txt'); await r('echo yumy > bowl.txt');
    ok(/bowl.txt line 1 is not right yet/.test(await sayText(page)), 'a typo is found: which line of which file (' + (await sayText(page)) + ')');
    await r('echo yummy > bowl.txt');
    ok((await stepNo(page)) === 2, 'the clean sheet does it');
    await start(page, 'arrows', 'arrows.empty'); await dismissArticle(page); await r('echo > treasure.txt');
    ok((await stepNo(page)) === 0 && /echo always writes a line, even an empty one/.test(await sayText(page)), 'echo with nothing to say still writes an empty line: the file is not empty');
    await r('> treasure.txt');
    ok((await stepNo(page)) === 1, 'the arrow alone makes it empty');
    await start(page, 'arrows', 'arrows.trap'); await dismissArticle(page);
    for (const a of ['only two', 'Before the command starts', 'cat a.txt b.txt > c.txt']) await r(a);
    await r('echo day 1 > new.txt'); await r('cat diary.txt >> new.txt'); await r('mv new.txt diary.txt'); await r('cat b.txt a.txt > a.txt');
    ok((await stepNo(page)) === 4 && /The trap! a.txt was wiped before the command could read it: sun is gone/.test(await sayText(page)), 'the trap is called by its name');
    await r('cat b.txt a.txt > new.txt'); await r('mv new.txt a.txt');
    ok(await lessonDone(page), 'and the safe way works');
    await ctx.close();
  }

  // ---- every lesson of every block ----
  section('blocks: every lesson, by its own hints');
  {
    const save = seed({ lvl: 4, lesson: 1, lessonMax: 1, found: doneFound(4), proj: { done: {}, seen: 1 } });          // (the Practice button has been opened before)
    const { ctx, page } = await freshPage(browser, save, Object.assign({ keep: true }, still));
    const r = run(page), C = await G0(page), before = await saved(page);
    const bad = { art: [], pics: [], early: [], half: [], hint: [], done: [], wrong: [], why: [], ghost: [], shown: [] };
    let steps = 0;
    for (const b of C.blocks) for (let i = 0; i < b.lessons.length; i++) {
      const ls = b.lessons[i];
      await start(page, b.id, i);
      if (await hidden(page, 'artov')) bad.art.push(ls.id); else {
        const shown = await page.evaluate(() => ({ title: document.querySelector('#artov h3').textContent, pics: document.querySelectorAll('#artov .pic').length, out: document.querySelectorAll('#artov .pic .out').length }));
        const pics = C.articles[ls.id].pics || [];
        if (shown.title !== C.articles[ls.id].title || shown.pics !== pics.length) bad.art.push(ls.id + ' shows something else');
      }
      await dismissArticle(page);
      for (let k = 0; k < ls.tasks.length; k++) {
        const t = ls.tasks[k]; steps++;
        if ((await stepNo(page)) !== k) { bad.done.push(t.id + ' is not at its turn (step ' + (await stepNo(page)) + ')'); break; }
        const text = await nowText(page); await page.waitForTimeout(260);
        const g = await goal(page), lie = dishonest(g, text); if (lie) bad.ghost.push(t.id + ': ' + lie);
        if (t.choose) {
          if (g.length) bad.ghost.push(t.id + ': a question has a ghost');
          const buttons = await page.evaluate(() => [...document.querySelectorAll('#check .opt')].map((x) => x.textContent.replace(/^\d+\s*/, '')));
          if (!sameList(buttons.slice().sort(), t.choose.map(answer).sort())) bad.shown.push(t.id);
          for (const c of t.try || []) await r(c);
          if ((await stepNo(page)) !== k) bad.early.push(t.id + ': trying it out answered it');
          for (const w of t.choose.slice(1)) { await r(answer(w)); if ((await stepNo(page)) !== k || !/Not this one/.test(await sayText(page))) bad.wrong.push(t.id + ': ' + answer(w)); }
          const no = await page.evaluate((x) => [...document.querySelectorAll('#check .opt')].findIndex((q) => q.textContent.replace(/^\d+\s*/, '') === x), answer(t.choose[0]));
          if (k % 2) await page.evaluate((n) => document.querySelectorAll('#check .opt')[n].click(), no); else await r(String(no + 1));          // by a click, or by its number
          await page.waitForTimeout(40);
          if (!(await term(page)).includes('Right! ' + t.why.replace(/`/g, ''))) bad.why.push(t.id);
        } else {
          const cs = t.cmds || [t.cmd], want = t.type ? cs.concat(t.type, ['Ctrl+D']) : cs, hint = await hintAll(page);
          if (!sameList(hint, want) && !(cs[0].split(/\s+/).length < 2 && hint[0] === cs[0])) bad.hint.push(t.id + ': ' + JSON.stringify(hint));
          await r('pwd'); if ((await stepNo(page)) !== k) bad.early.push(t.id + ': done by pwd');
          for (let c = 0; c < cs.length; c++) {
            await r(cs[c]);
            if (t.type) { for (const l of t.type) await r(l); if ((await stepNo(page)) !== k) bad.half.push(t.id + ': done before Ctrl+D'); await page.press('#in', 'Control+d'); await page.waitForTimeout(40); }
            if (c < cs.length - 1 && (await stepNo(page)) !== k) bad.half.push(t.id + ' after ' + (c + 1) + ' of ' + cs.length);
          }
          if (t.why && !(await term(page)).includes('Yes! ' + t.why.replace(/`/g, ''))) bad.why.push(t.id);
        }
        if ((k < ls.tasks.length - 1 ? await stepNo(page) : (await lessonDone(page)) ? k + 1 : -1) !== k + 1) { bad.done.push(t.id); break; }
      }
      // the pictures of the article tell the truth: the same start, the same command, the same end
      for (const [pi, p] of (C.articles[ls.id].pics || []).entries()) {
        await r('rm -r *.zz'); const names = Object.keys(p.have || {});
        await r('rm ' + p.file);
        for (const n of names) for (const [li, l] of p.have[n].entries()) await r('echo ' + l + (li ? ' >> ' : ' > ') + n);
        for (const c of [].concat(p.cmd)) await r(c);
        const got = lines(await out(page)('cat ' + p.file));
        if (!sameList(got, p.now)) bad.pics.push(ls.id + ' picture ' + (pi + 1) + ': ' + JSON.stringify(got));
      }
    }
    ok(!bad.art.length, 'every lesson begins with its explanation (' + bad.art.join(', ') + ')');
    ok(!bad.pics.length, 'every picture in an explanation is true: the command really does that (' + bad.pics.join('; ') + ')');
    ok(!bad.early.length, 'no step is done by looking around, no question is answered by trying it out (' + bad.early.join(', ') + ')');
    ok(!bad.half.length, 'a step of several commands is done only at its end (' + bad.half.join(', ') + ')');
    ok(!bad.shown.length, 'the answers of a question are buttons (' + bad.shown.join(', ') + ')');
    ok(!bad.wrong.length, 'every wrong answer is wrong, and is talked about (' + bad.wrong.join(', ') + ')');
    ok(!bad.hint.length, 'the last hint shows every command of the step (' + bad.hint.join('; ') + ')');
    ok(!bad.done.length, 'every step is done by its own hint, all ' + steps + ' of them (' + bad.done.join(', ') + ')');
    ok(!bad.why.length, 'and what is worth knowing is said after it (' + bad.why.join(', ') + ')');
    ok(!bad.ghost.length, 'the ghosts in the cave are honest on every step (' + bad.ghost.join('; ') + ')');
    const after = await saved(page), ids = C.blocks.flatMap((b) => b.lessons.map((l) => l.id));
    ok(ids.every((id) => after.bl.done[id] === 1) && Object.keys(after.bl.done).length === ids.length, 'every finished lesson is saved, by its id');
    ok(after.sb.left === 3600 && before.sb.left === 900, 'new lessons give minutes for the Sandbox, an hour at the most'); before.sb.left = after.sb.left;
    // every first answer was wrong here, and every step took its whole hint: this is remembered, for the Sandbox and for the next checkpoint of the quest (there only what the quest has taught so far: the rest is still locked)
    const err = after.sb.err, rev = Object.keys(after.review), taught = await page.evaluate(() => window.GREPPO.levels.slice(0, 4).flatMap((l) => l.lessons.flatMap((x) => x.tasks.map((t) => (t.cmd || '').split(' ')[0]))));
    ok(after.sb.miss.length === 20 && after.sb.miss.every((x) => /^arrows\./.test(x)) && err.echo === 3 && err.printf === 3 && Object.values(err).every((n) => n >= 1 && n <= 3), 'what went wrong is remembered: ' + JSON.stringify(err));
    ok(rev.length > 4 && rev.every((c) => taught.includes(c)), 'and the next checkpoint repeats it, as far as the quest has taught it: ' + rev.join(', '));
    ['miss', 'err', 'full'].forEach((k) => { before.sb[k] = after.sb[k]; }); before.review = after.review;
    const moved = Object.keys(Object.assign({}, before, after)).filter((k) => k !== 'bl' && !sameList(before[k], after[k]));
    ok(!moved.length, 'and nothing else in the save has changed: the quest waits where it was (' + moved.map((k) => k + ': ' + JSON.stringify(before[k]) + ' > ' + JSON.stringify(after[k])).join('; ') + ')');
    ok((await caveErr(page)) === '', 'the cave had no trouble with any of it');
    await ctx.close();
  }

  // ---- a computer: the words first ----
  section('the words have room: the cave gives way');
  {
    const look = (page) => page.evaluate(() => {
      const r = (x) => { const q = document.querySelector(x).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round); }, s = document.getElementById('scene'), low = (x) => Math.max(0, ...[...document.querySelectorAll(x)].map((e) => e.getBoundingClientRect().bottom));
      return { over: document.documentElement.scrollHeight - innerHeight, cave: s.offsetWidth + 'x' + s.offsetHeight, main: r('.main').filter((v, i) => i !== 3), answers: document.querySelectorAll('#check .opt').length, seen: Math.max(low('#check .opt'), low('#check .now'), low('.inrow'), low('#btns button')) <= innerHeight, left: document.querySelectorAll('.ahead').length };
    });
    // his own window (a big one in a browser at 90 %), the same at 100 %, a small laptop, a low window; a big screen, where all of it fits
    for (const [w, h, big, small] of [[1707, 820, '768x448', '768x336'], [1536, 738, '768x448', '768x336'], [1366, 650, '576x336', '576x240'], [1280, 620, '576x336', '576x160'], [1920, 950, '768x448', '768x448']]) {
      const { ctx, page } = await freshPage(browser, seed({ lvl: 3, lesson: 1, lessonMax: 1, found: doneFound(3), proj: { done: {}, seen: 1 } }), { keep: true, context: { reducedMotion: 'reduce', viewport: { width: w, height: h } } });
      const at = w + ' x ' + h + ': ', r = run(page), quest = await look(page), bad = [], sizes = new Set();
      ok(quest.over <= 0 && quest.cave === big, at + 'in the quest the cave is as big as the window allows (' + quest.cave + ')');
      const see = async (what) => { await caveIdle(page); await page.waitForTimeout(270); const v = await look(page); sizes.add(v.cave); if (v.over > 0 || !v.seen || v.left) bad.push(what + ' ' + JSON.stringify(v)); return v; };
      await start(page, 'start', 0); await dismissArticle(page);
      const first = await see('the first step'), tasks = await page.evaluate(() => window.GREPPO.blocks.find((b) => b.id === 'start').lessons[0].tasks); let questions = 0;
      ok(sameList(first.main, quest.main) && first.cave.split('x')[0] === big.split('x')[0], at + 'in a lesson with questions it is as wide as before, and the terminal stands where it stood');
      for (const t of tasks) {
        if (t.choose) {
          questions++; if ((await see('the question')).answers !== t.choose.length) bad.push('its answers are missing');
          for (const x of t.choose.slice(1)) { await r(answer(x)); await see('after a wrong answer'); }
          await r(answer(t.choose[0]));
        } else { await hintAll(page); await see('a hint'); for (const c of t.cmds || [t.cmd]) await r(c); }
      }
      await see('the ways on');
      ok(questions > 1 && !bad.length, at + 'every question, answer, hint and button is in view, with nothing to scroll (' + bad.join('; ') + ')');
      ok(sizes.size === 1 && sizes.has(small), at + 'the cave keeps one size through the lesson (' + [...sizes].join(', ') + ')');
      if (w === 1536) { await page.click('#lnext'); await page.waitForTimeout(80); await dismissArticle(page); await see('the next lesson'); await page.click('#stepsBtn'); await caveIdle(page); await page.waitForTimeout(300); ok((await look(page)).cave === small, at + 'the whole list of steps changes nothing'); }
      await page.click('#bMode'); await caveIdle(page); await page.waitForTimeout(300);
      ok((await look(page)).cave === big && (await caveErr(page)) === '', at + 'back in the quest it is as big as before');
      await ctx.close();
    }
  }
  {
    // the tallest things there are: a challenge with many parts, a project with a long hint, a question in the Sandbox; and a window that changes
    const low = (page) => page.evaluate(() => ({ over: document.documentElement.scrollHeight - innerHeight, cave: document.getElementById('scene').offsetHeight, answers: document.querySelectorAll('#check .opt').length }));
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, lesson: 0, found: doneFound(16), grad: true, proj: { done: {}, seen: 1 }, bl: { done: {}, seen: 24 }, sb: { left: 900, next: 9999, n: 0, log: [], miss: [], told: 1, ask: 'quiz.echo.1' } }), { keep: true, context: { reducedMotion: 'reduce', viewport: { width: 1536, height: 738 } } });
    const settle = async () => { await caveIdle(page); await page.waitForTimeout(300); return low(page); }, r = run(page);
    await page.click('#bMode'); const q = await settle(); ok(q.answers >= 3 && q.over <= 0, 'a question in the Sandbox is in view with all its answers (' + JSON.stringify(q) + ')');
    await page.setViewportSize({ width: 1536, height: 640 }); const s = await settle(); await page.setViewportSize({ width: 1536, height: 1000 }); const t = await settle();
    ok(s.over <= 0 && s.cave < q.cave && t.over <= 0 && t.cave === 448, 'a lower window makes the cave smaller, a higher one brings it back (' + [s.cave, q.cave, t.cave].join(' < ') + ')');
    await page.setViewportSize({ width: 1707, height: 757 }); const Q = await page.evaluate(() => window.GREPPO.quiz.find((x) => x.id === 'quiz.echo.1').choose[0]); await r(answer(Q)); await settle();
    await r('build hunt'); await r('lagoon'); for (const c of ['cd lagoon', 'ls', 'cat start.txt', 'cd beach', 'cd ~']) await r(c); await page.click('#bHint'); await sayText(page); const p = await settle();
    ok(/Hint 1 of 2: first go/.test(await sayText(page)) && p.over <= 0, 'a project with a long hint, too (' + JSON.stringify(p) + ')');
    const tall = [];
    for (const [pack, i] of [['keys', 14], ['pipes', 12], ['text', 18], ['files', 16]]) { await start(page, pack, i); await dismissArticle(page); const v = await settle(); if (v.over > 0) tall.push(pack + ' ' + i + ': ' + JSON.stringify(v)); }
    ok(!tall.length && (await caveErr(page)) === '', 'and the longest challenges (' + tall.join('; ') + ')');
    const twice = [];
    for (const [pack, id] of [['stars', 1], ['files', 2], ['keys', 4], ['pipes', 0]]) { const n = await page.evaluate((p) => window.GREPPO.blocks.find((b) => b.id === p).lessons.length, pack); await start(page, pack, n + id); await dismissArticle(page); await settle(); const g = (await goal(page)).map((x) => x.replace(/@.*/, '')); if (!g.length || new Set(g).size !== g.length) twice.push(pack + ': ' + g.join(' ')); }
    ok(!twice.length, 'a folder that several parts of a challenge wish for is one ghost in the cave, not five (' + twice.join('; ') + ')'); await ctx.close();
    // without the cave there is nothing that could give way, and nothing breaks
    const n = await freshPage(browser, seed({ lvl: 3, found: doneFound(3), anim: false }), { context: { viewport: { width: 1366, height: 650 } } }); await start(n.page, 'start', 0); await dismissArticle(n.page); await run(n.page)('whoami');
    ok((await n.page.evaluate(() => document.querySelectorAll('#check .opt').length)) > 1, 'with the animations off the questions are there, too'); await n.ctx.close();
  }

  // ---- every challenge ----
  section('challenges: any way that ends right counts');
  const OTHER = {          // other ways than the one in the content
    'nav.c.island': ['cd island', 'cat start.txt', 'cd forest', 'cd oldtree', 'cat note.txt', 'cd ../../cave', 'ls', 'cd deep'],
    'make.c.swap': ['echo apple > apple.txt', 'echo banana > banana.txt'],
    'make.c.mess': ['cd mess', 'mkdir pictures music', 'mv dog.jpg pictures', 'cp cat.jpg pictures', 'rm cat.jpg', 'mv song.mp3 music/song.mp3', 'cd ..', 'rm -r mess/junk'],
    'make.c.town': ['mkdir -p town/red town/blue', 'touch town/red/bed.txt town/blue/bed.txt', 'cat library/poem.txt > town/red/poem.txt', 'printf "Welcome\\n" > town/sign.txt'],
    'arrows.c.diary': ['echo day 3: snow >> diary.txt', 'rm today.txt', 'touch today.txt'],
    'arrows.c.score': ['echo 10 > score.txt', 'cat score.txt > history.txt', 'echo 25 > score.txt', 'cat score.txt >> history.txt', 'echo 40 > score.txt', 'cat score.txt >> history.txt'],
    'arrows.c.four': ['cp a.txt ab.txt', 'cat b.txt >> ab.txt', 'cp b.txt ba.txt', 'cat a.txt >> ba.txt', '> a.txt', 'echo end >> b.txt'],
    'arrows.c.todo': ['head -n 1 todo.txt > done.txt', 'tail -n 1 todo.txt >> done.txt', 'tail -n +2 todo.txt > t.txt', 'head -n 2 t.txt > todo.txt', 'rm t.txt'],
    'arrows.c.book': ['printf "The Dragon\\n" > book.txt', 'cat draft/1.txt >> book.txt', 'echo "One day a girl came" >| draft/2.txt', 'cat draft/2.txt draft/3.txt >> book.txt', 'echo The End >> book.txt'],
    'seek.c.map': ['find *.map', 'cat maps/new/deep/three.map > my.map'],
    'seek.c.needle': ['cp hay/6.txt hay/needle.txt', 'rm hay/6.txt'],
    'order.c.guests': ['sort guests.txt | uniq > list.txt'],
    'flip.c.letter': ['cat letter.txt | rev | tr A-Z a-z > clear.txt'],
    'pipe.c.players': ['printf "ann\\nlily\\nmax\\n" > players.txt', 'cat games.txt | grep lily > lily.txt'],
    'vars.c.card': ['echo $USER > card.txt', 'date >> card.txt'],
    'spell.c.zoo': ['printf "mkdir zoo\\ntouch zoo/lion.txt zoo/owl.txt\\n" > zoo.sh', 'bash zoo.sh'],
  };
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }), Object.assign({ keep: true }, still));
    const r = run(page), C = await G0(page), bad = { start: [], solve: [], early: [], need: [], other: [], ghost: [], names: [] };
    const packs = []; C.levels.forEach((l) => { if (l.challenges.length) packs.push({ id: l.id, n: 0, ch: l.challenges }); C.blocks.filter((b) => b.after === l.id).forEach((b) => packs.push({ id: b.id, n: b.lessons.length, ch: b.challenges })); });
    let count = 0, ways = 0;
    for (const p of packs) for (let i = 0; i < p.ch.length; i++) {
      const c = p.ch[i]; count++;
      await start(page, p.id, p.n + i, 'challenges');
      if (await solved(page)) bad.start.push(c.id);
      await page.waitForTimeout(260); const lie = dishonest(await goal(page), c.goal); if (lie) bad.ghost.push(c.id + ': ' + lie);
      const here = await term(page); Object.keys(c.start || {}).forEach((n) => { if (!here.includes(n.replace(/^~\//, ''))) bad.names.push(c.id + ' ' + n); });
      for (const x of c.solution) { if (await solved(page)) bad.early.push(c.id + ' before ' + x); await r(x); }
      if (!(await solved(page))) bad.solve.push(c.id + ': ' + (await checkText(page)).replace(/\n/g, ' '));
      for (const [q, x] of c.solution.entries()) {          // without one of its commands it is not solved
        if (LOOKS.test(x) || c.solution.length < 2) continue;
        await r('restart'); for (const [j, y] of c.solution.entries()) if (j !== q) await r(y);
        if (await solved(page)) bad.need.push(c.id + ' without ' + x);
      }
      if (OTHER[c.id]) { ways++; await r('restart'); for (const x of OTHER[c.id]) await r(x); if (!(await solved(page))) bad.other.push(c.id + ': ' + (await checkText(page)).replace(/\n/g, ' ') + ' / ' + lines(await term(page)).slice(-2).join(' / ')); }
    }
    ok(count >= 20 && !bad.start.length, 'none of the ' + count + ' challenges is solved at its start (' + bad.start.join(', ') + ')');
    ok(!bad.names.length, 'the terminal names the files that were put in place (' + bad.names.join(', ') + ')');
    ok(!bad.solve.length, 'every one is solved by its own solution (' + bad.solve.join('; ') + ')');
    ok(!bad.early.length && !bad.need.length, 'not before the last command, and not when one is left out (' + bad.early.concat(bad.need).join('; ') + ')');
    ok(ways >= 15 && !bad.other.length, ways + ' of them were solved in another way, too: only the end is compared (' + bad.other.join('; ') + ')');
    ok(!bad.ghost.length, 'the ghosts show only what the wish tells (' + bad.ghost.join('; ') + ')');
    const s = await saved(page);
    ok(packs.flatMap((p) => p.ch).every((c) => s.bl.done[c.id] === 2) && s.grad === true && s.lvl === 15, 'all are saved with two stars, and the graduate is still a graduate');
    ok((await caveErr(page)) === '', 'the cave had no trouble with any of it');
    await ctx.close();
  }
  {
    // what a challenge looks like while it is played
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2) }), Object.assign({ keep: true }, still));
    const r = run(page), C = await G0(page), at = C.blocks[0].lessons.length, boxes = async () => (await checkText(page)).split('\n').filter((l) => /^\[.\]/.test(l.trim())).map((l) => l.trim());
    await start(page, 'arrows', at + 4, 'challenges'); await page.waitForTimeout(350);
    ok(/My book/.test(await checkText(page)) && sameList(await boxes(), ['[ ] draft/2.txt', '[ ] book.txt']), 'the panel shows the wish and a box for every part of its end');
    ok(/^Challenge 5 of 5/.test(await page.evaluate(() => document.getElementById('barLvl').textContent)), 'the bar says which challenge it is');
    ok((await goal(page)).some((x) => /^thing:book.txt/.test(x)) && (await goal(page)).some((x) => /^via:draft/.test(x)), 'the cave shows ghosts of what is wanted');
    ok((await cave(page)).shown.includes('draft'), 'and the light is on already');
    await r('echo One day a girl came > draft/2.txt');
    ok(sameList(await boxes(), ['[x] draft/2.txt', '[ ] book.txt']) && /1 of 2 right/.test(await sayText(page)), 'a part that is right is ticked at once');
    await r('echo The Dragon > book.txt'); await r('cat draft/1.txt > book.txt');
    ok(/One arrow > takes a clean sheet: The Dragon is gone from book.txt/.test(await sayText(page)), 'an accident with one arrow is named; in a challenge nothing is put back');
    await r('goal');
    ok(/The wish: Make a book/.test(await term(page)) && /✔ draft\/2.txt/.test(await term(page)) && /✖ book.txt line 1 is not right yet/.test(await term(page)), '"goal" tells the wish again and what is not right yet');
    await r('oops > draft/2.txt'); await r('> draft/2.txt');
    ok(sameList(await boxes(), ['[ ] draft/2.txt', '[ ] book.txt']), 'a part that is spoiled again loses its tick');
    await page.click('#check [data-go="again"]'); await page.waitForTimeout(80);
    ok(/OOPS wrong page/.test(await out(page)('cat draft/2.txt')) && !/book.txt/.test(await out(page)('ls')), '"Start over" puts everything back to the start');
    await page.click('#bHint');
    ok(/Hint 1 of 4: Mend chapter 2 first/.test(await sayText(page)), 'the Hint begins with a thought, not with a command');
    const last = await hintAll(page);
    ok(sameList(last, C.blocks[0].challenges[4].solution), 'and ends with one way to do it');
    for (const x of last) await r(x);
    ok((await solved(page)) && (await saved(page)).bl.done['arrows.c.book'] === 1 && /6 commands\. \(Once more without Hint wins ★★\)/.test(await term(page)), 'solved with a hint: one star, and how many commands it took');
    await page.click('#check [data-go="again"]'); await page.waitForTimeout(80); for (const x of last) await r(x);
    ok((await saved(page)).bl.done['arrows.c.book'] === 2 && /★★ without a hint!/.test(await term(page)), 'once more without one: two stars');
    await r('restart'); await page.click('#bHint'); await page.waitForTimeout(150); for (const x of last) await r(x);
    ok((await saved(page)).bl.done['arrows.c.book'] === 2, 'stars are never lost');
    // tidy: nothing extra may be left
    await start(page, 'make', 0, 'challenges');
    for (const x of ['cp apple.txt x.txt', 'cp banana.txt apple.txt', 'cp x.txt banana.txt']) await r(x);
    ok(sameList(await boxes(), ['[x] apple.txt', '[x] banana.txt', '[ ] nothing extra']) && !(await solved(page)), 'a helper file that is left behind counts');
    await r('goal'); ok(/nothing extra there is still x.txt/.test(await term(page)), 'and "goal" names it');
    await r('rm x.txt'); ok(await solved(page), 'when it is gone the challenge is solved');
    await ctx.close();
  }
  {
    // praise is for what the child has done, not for what was right from the start
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2) }), still);
    const r = run(page), ticked = async () => (await checkText(page)).split('\n').filter((l) => /^\[x\]/.test(l.trim())).length;
    await start(page, 'make', 1, 'challenges'); await r('ls mess');
    ok((await ticked()) === 1 && !/\d of \d right/.test(await sayText(page)), 'a part that is right from the start is ticked, but not praised');
    await r('rm -r mess/junk');
    ok((await ticked()) === 2 && /2 of 6 right/.test(await sayText(page)), 'the next one is');
    await ctx.close();
  }

  // ---- the Practice button ----
  section('the Practice button');
  {
    // a save from before there were blocks: nothing is lost, and the new things are announced once
    const old = seed({ lvl: 6, lesson: 2, lessonMax: 2, found: doneFound(6), proj: { done: { base: 2 }, seen: 1 } }); old.found[6] = [0, 1];
    const { ctx, page } = await freshPage(browser, old, Object.assign({ keep: true }, still));
    const r = run(page);
    const all = (await G0(page)).all;
    ok(new RegExp('New: lessons! There are ' + all + ' blocks').test(await term(page)) && /And challenges: one wish/.test(await term(page)) && /Practice button/.test(await term(page)) && (await page.evaluate(() => document.getElementById('bProj').classList.contains('fresh'))), 'the new lessons are announced to a player who can already open some of them');
    let s = await saved(page);
    ok(s.lvl === 6 && s.lesson === 2 && sameList(s.found[6], [0, 1]) && s.proj.done.base === 2, 'the old save is as it was');
    await page.click('#bProj'); await page.waitForTimeout(60);
    const tabs = () => page.evaluate(() => [...document.querySelectorAll('#trtabs button')].map((b) => b.textContent.replace(/^[^A-Za-z]+/, '') + (b.getAttribute('aria-selected') === 'true' ? '*' : '')));
    ok(!(await hidden(page, 'projov')) && sameList(await tabs(), ['Lessons*', 'Challenges', 'Projects']), 'three lists behind one button, the new one first');
    ok(!(await page.evaluate(() => document.getElementById('bProj').classList.contains('fresh'))), 'the button is not highlighted any more');
    const cards = () => page.evaluate(() => [...document.querySelectorAll('#trbox .bcard')].map((b) => ({ id: b.dataset.p, shut: b.classList.contains('shut'), on: b.classList.contains('on'), text: b.querySelector('span').innerText.replace(/\s+/g, ' ').trim() })));
    const heads = () => page.evaluate(() => [...document.querySelectorAll('#trbox .blksub')].map((e) => e.textContent));
    let K = await cards();
    ok(K.length === all && K.filter((k) => k.on).length === 1 && K[0].on && K.find((k) => k.id === 'arrows' && !k.shut && / 0 of 15$/.test(k.text)) && 'Beginner Confident Skilled'.startsWith((await heads()).slice(1).join(' ')), 'every block is a card, sorted by stage; the first one lies open (' + K.map((k) => k.text).join(' | ') + ')');
    ok(K.some((k) => k.shut && /after Level \d+$/.test(k.text)), 'a card that is shut says when it opens');
    await page.click('#trbox [data-p="arrows"]'); await page.waitForTimeout(40);
    const L = await page.evaluate(() => ({ n: document.querySelectorAll('#trbox .lsn').length, go: document.querySelector('#trbox .go').textContent, sum: document.getElementById('projsum').textContent }));
    ok(L.n === 20 && /Start: Warm-up: do you remember\?/.test(L.go) && /^0 of \d+ lessons$/.test(L.sum), 'a tap on a card shows its 15 lessons and 5 challenges and says where to begin');
    await page.click('#trtabs [data-tab="challenges"]'); await page.waitForTimeout(40);
    K = await cards(); const quest = K.filter((k) => /^(nav|make|seek|view|order|flip|slice|pipe|flow|vars|guard|depth|motor|panel|radio|spell)$/.test(k.id)), shut = quest.filter((k) => k.shut);
    ok((await heads())[1] === 'From the quest' && quest.length > 8 && shut.length > 0 && shut.every((k) => +/after Level (\d+)$/.exec(k.text)[1] > 6) && quest.filter((k) => !k.shut).length === 6 && K.length > quest.length, 'the challenges of the finished levels are open, the others wait (' + K.map((k) => k.text).join(' | ') + ')');
    await page.click('#trbox [data-p="' + shut[0].id + '"]'); await page.waitForTimeout(40);
    ok(/Finish Level \d+ — /.test(await page.evaluate(() => document.getElementById('trbox').innerText)) && (await page.evaluate(() => document.querySelectorAll('#trbox .lsn').length)) === 0, 'a tap on a shut one says what opens it');
    await page.click('#trtabs [data-tab="projects"]'); await page.waitForTimeout(40);
    ok((await page.evaluate(() => document.querySelectorAll('#projgrid .pjbtn').length > 0 && !document.getElementById('projgrid').hidden && document.getElementById('trbox').hidden)), 'the projects are where they were, in the third list');
    await page.click('#projClose');
    await page.click('#bProj'); await page.waitForTimeout(40);
    ok(sameList(await tabs(), ['Lessons', 'Challenges', 'Projects*']), 'the list opens where it was closed');
    // start, leave, come back
    await page.click('#trtabs [data-tab="blocks"]'); await page.click('#trbox [data-p="arrows"]'); await page.click('#trbox .go'); await page.waitForTimeout(100);
    ok((await hidden(page, 'projov')) && !(await hidden(page, 'artov')) && /lesson 1 of 15/i.test(await page.evaluate(() => document.querySelector('#artov .artbadge').textContent)), 'a lesson begins with its explanation');
    await dismissArticle(page);
    ok(/Arrows\s+·\s+lesson 1 of 15/.test(await page.evaluate(() => document.getElementById('barLvl').textContent)) && (await page.evaluate(() => document.getElementById('bMode').textContent)) === 'Back to quest', 'the bar says where you are, and one button leads back');
    for (const c of ['nl library/poem.txt', 'file library treasure.txt', 'tac story.txt', 'diff copy.txt library/colors.txt', 'ls -R box', 'ls -1F games']) await r(c);
    ok((await lessonDone(page)) && /Next: Words go to the screen/.test(await checkText(page)), 'after the last step the way on is a button');
    await r('echo still free to play');
    ok(/still free to play/.test(await term(page)) && (await lessonDone(page)), 'there is no hurry: the terminal still works');
    await run(page)(''); await page.waitForTimeout(80);
    ok(/lesson 2 of 15/i.test(await page.evaluate(() => document.querySelector('#artov .artbadge').textContent)), 'Enter goes on to the next lesson');
    await dismissArticle(page);
    await page.click('#lprev'); await page.waitForTimeout(80); await dismissArticle(page);
    ok(/lesson 1 of 15/.test(await page.evaluate(() => document.getElementById('barLvl').textContent)), 'every lesson can be visited again');
    await page.click('#bMode'); await page.waitForTimeout(80);
    ok(/Level 7 of 16/.test(await page.evaluate(() => document.getElementById('barLvl').textContent)) && /lesson 3/.test(await page.evaluate(() => document.getElementById('barLvl').textContent)) && /Back to your own quest/.test(await term(page)), '"Back to quest" leads to the very lesson of the quest');
    s = await saved(page);
    ok(s.lvl === 6 && s.lesson === 2 && sameList(s.found[6], [0, 1]) && sameList(s.bl.done, { 'arrows.warm': 1 }), 'the quest has not moved, the finished lesson is saved');
    await page.reload(); await page.waitForTimeout(400); await dismissArticle(page);
    ok(/Arrows is waiting for you, too: 1 of 15/.test(await term(page)) && !/New: Arrows/.test(await term(page)), 'at the next visit the game says that the block goes on');
    for (const [what, bl, want] of [['a challenge of a level', { done: {}, seen: 24, cur: 'nav.c.island' }, /The challenge Treasure island is waiting for you, too\. Press Practice to go on/], ['a block of which only the challenges are left', { done: Object.fromEntries((await page.evaluate(() => window.GREPPO.blocks.find((b) => b.id === 'arrows').lessons.map((l) => l.id))).map((id) => [id, 1])), seen: 24, cur: 'arrows.warm' }, /The challenge [A-Z][^.]+ is waiting for you, too\. Press Practice/]]) {
      const v = await freshPage(browser, seed({ lvl: 6, found: doneFound(6), proj: { done: {}, seen: 1 }, bl }), still), w = await term(v.page); ok(want.test(w) && !/0 of 0|lessons done/.test(w), what + ' is waiting: the game names the challenge (' + (w.match(/.*waiting for you.*/) || [''])[0] + ')'); await v.ctx.close();
    }
    await r('practice'); await page.waitForTimeout(40);
    ok(!(await hidden(page, 'projov')) && /Go on: 2\./.test(await page.evaluate(() => document.querySelector('#trbox .go').textContent)), 'the word "practice" opens the list, too, and it goes on where it stopped');
    await page.click('#trbox .go'); await page.waitForTimeout(60); await dismissArticle(page);
    await r('quest'); ok(/Level 7 of 16/.test(await page.evaluate(() => document.getElementById('barLvl').textContent)), 'the word "quest" leads back');
    await r('challenges'); ok((await tabs()).includes('Challenges*'), 'the word "challenges" opens the challenges'); await page.click('#projClose');
    // from a lesson straight into the Sandbox
    await start(page, 'arrows', 'arrows.into'); await dismissArticle(page); await page.evaluate(() => document.getElementById('trtabs')); await openTab(page, 'projects');
    await page.evaluate(() => document.querySelector('#projgrid .pjbtn').click()); await page.waitForTimeout(120);
    ok(await page.evaluate(() => document.body.classList.contains('sb')), 'a project can be started from a lesson');
    await start(page, 'arrows', 'arrows.into'); ok(!(await page.evaluate(() => document.body.classList.contains('sb'))) && !(await hidden(page, 'artov')), 'and a lesson from the Sandbox');
    await dismissArticle(page); await r('bowl'); await r('play'); ok(/First go back to your quest/.test(await term(page)), 'a new quest cannot be started by accident from here');
    s = await saved(page); ok(s.lvl === 6 && s.lesson === 2 && s.words.length === 16 && sameList(s.words, WORDS), 'whatever happened, the quest is as it was');
    await ctx.close();
  }
  {
    // before the level it builds on is finished the block is locked; finishing the level opens it
    const found = doneFound(1); found[1] = [0, 1, 2, 3];
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, lesson: 4, lessonMax: 4, found }), Object.assign({ keep: true }, still));
    const r = run(page);
    await openTab(page, 'blocks'); await page.click('#trbox [data-p="arrows"]'); await page.waitForTimeout(40);
    ok(/Finish Level 2 — Workshop, or every lesson of Read files/.test(await page.evaluate(() => document.getElementById('trbox').innerText)) && (await page.evaluate(() => document.querySelectorAll('#trbox .lsn, #trbox .go').length)) === 0, 'a block is locked until the level it builds on is finished');
    await page.click('#projClose');
    ok(/haven't earned/.test(await out(page)('printf "a\\n"')) && /🔒 printf/.test(await r('help')), 'and so is the command that only the block teaches');
    for (const c of ['mkdir test', 'touch test/a.txt', 'echo ok > test/a.txt', 'cp test/a.txt test/b.txt', 'mv test/b.txt test/c.txt', 'rm -r test', 'LINUX']) await r(c);
    await page.waitForTimeout(100); await page.evaluate(() => document.getElementById('mxGo').click()); await page.waitForTimeout(200);
    const t = await term(page);
    ok(/New lessons: [^\n]*Make, copy, delete[^\n]*Arrows/.test(t) && /New challenges: Mixed-up names, The big clean-up, Build a town/.test(t), 'when the level is finished the game says what has opened');
    await mapGo(page); await page.evaluate(() => { if (!document.getElementById('pzov').hidden) document.getElementById('pzClose').click(); }); await page.waitForTimeout(100); await dismissArticle(page);
    await openTab(page, 'blocks'); await page.click('#trbox [data-p="arrows"]'); await page.waitForTimeout(40);
    ok((await page.evaluate(() => document.querySelectorAll('#trbox .lsn').length)) === 20, 'and there it is');
    await page.click('#projClose');
    ok(sameList(lines(await out(page)('printf "a\\nb\\n"')), ['a', 'b']), 'printf can be used now');
    await r('man printf'); ok(/printf writes many lines at once/.test(await page.evaluate(() => document.getElementById('artov').innerText)), 'man printf opens the page of the lesson that teaches it'); await dismissArticle(page);
    await r('man noclobber'); ok(/guard/i.test(await page.evaluate(() => document.getElementById('artov').innerText)), 'and man noclobber the page about the guard'); await dismissArticle(page);
    // sound and Reset work from inside a block
    await start(page, 'arrows', 'arrows.screen'); await dismissArticle(page);
    await menuClick(page, 'bSound'); await page.click('#bMode'); await page.waitForTimeout(60);
    ok((await saved(page)).muted === false && (await page.evaluate(() => document.getElementById('bSound').textContent)) === 'Sound: on', 'the Sound switch keeps what was chosen in a lesson');
    await menuClick(page, 'bSound');
    await start(page, 'arrows', 'arrows.screen'); await dismissArticle(page); for (const c of ['echo hello', 'No file. It was only on the screen', 'Type echo fish again', 'echo I love cats', 'ls']) await r(c);
    await menuClick(page, 'bReset'); await page.click('#cfYes'); await page.waitForTimeout(100);
    const s = await saved(page); ok(s.lvl === 0 && Object.keys((s.bl || {}).done || {}).length === 0, '"Reset progress" resets everything, also from inside a block');
    await page.reload(); await page.waitForTimeout(300); ok(!(await hidden(page, 'intro')), 'and the game starts from the very beginning');
    await ctx.close();
  }
  {
    // a graduate, and a finished block
    const C0 = await (async () => { const { ctx, page } = await freshPage(browser, seed()); const c = await G0(page); await ctx.close(); return c; })();
    const done = {}; C0.blocks[0].lessons.forEach((l) => { done[l.id] = 1; }); C0.blocks[0].challenges.slice(1).forEach((c) => { done[c.id] = 2; });
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16, bl: { done, seen: 1, cur: 'arrows.c.book' } }), Object.assign({ keep: true }, still));
    const r = run(page), stage = () => page.evaluate(() => document.getElementById('barStage').textContent);
    const mega = await stage();
    await start(page, 'arrows', 'arrows.c.diary'); for (const c of ['cat today.txt >> diary.txt', '> today.txt']) await r(c);
    ok(/ARROWS MASTER/.test(await term(page)) && /MEGA/.test(mega) && (await stage()) === mega, 'the last piece of a block makes a master, and the graduate keeps his stage');
    await openTab(page, 'blocks'); await page.click('#trbox [data-p="arrows"]'); ok(/All done/.test(await page.evaluate(() => document.getElementById('trbox').innerText)), 'the list says that all is done'); await page.click('#projClose');
    await page.click('#bMode'); await page.waitForTimeout(60);
    ok(/Quest complete/.test(await checkText(page)) && !/is waiting for you/.test(await term(page)), 'back to free play');
    await ctx.close();
  }

  {
    // whoever learns in Practice need not wait for the quest: the last lesson of a block opens the next block, and leads to it
    const C1 = await (async () => { const { ctx, page } = await freshPage(browser, seed()); const c = await page.evaluate(() => window.GREPPO.blocks.map((b) => ({ id: b.id, title: b.title, after: b.after, lessons: b.lessons.map((l) => l.id), last: b.lessons[b.lessons.length - 1].tasks, challenges: b.challenges }))); await ctx.close(); return c; })();
    const A = C1[1], B = C1[2], done = {}; A.lessons.slice(0, -1).concat(C1[0].lessons).forEach((id) => { done[id] = 1; });
    const { ctx, page } = await freshPage(browser, seed({ lvl: 1, found: doneFound(1), bl: { done, seen: 1, cur: A.lessons[0] } }), Object.assign({ keep: true }, still));
    const r = run(page), shut = async () => page.evaluate((id) => document.querySelector('#trbox [data-p="' + id + '"]').classList.contains('shut'), B.id);
    ok(new RegExp('New: more lessons! There are ' + C1.length + ' blocks').test(await term(page)), 'a player who knows only one block is told that there are more now');
    await dismissArticle(page); await openTab(page, 'blocks'); ok(A.after === 'nav' && B.after === 'make' && (await shut()), 'the block after the next level is still shut'); await page.click('#projClose');
    await page.reload(); await page.waitForTimeout(400); await dismissArticle(page); ok(!/New: more lessons/.test(await term(page)), 'it is said only once');
    await start(page, A.id, A.lessons.length - 1); await dismissArticle(page);
    for (const t of A.last) { if (t.choose) await r(answer(t.choose[0]).replace(/\{you\}/g, 'robert')); else for (const c of t.cmds || [t.cmd]) await r(c); }
    ok((await lessonDone(page)) && new RegExp('New lessons: ' + B.title).test(await term(page)), 'every lesson of ' + A.title + ' is done: ' + B.title + ' opens, and the game says so');
    await openTab(page, 'blocks'); ok(!(await shut()), 'its card is open, too, although its level is not finished yet');
    await start(page, A.id, A.lessons.length + A.challenges.length - 1, 'challenges'); for (const c of A.challenges[A.challenges.length - 1].solution) await r(c);
    ok((await solved(page)) && (await page.evaluate(() => document.querySelector('#check .ways .go').textContent)).includes(B.title), 'after the last challenge the way on leads to the next block');
    await page.click('#check .ways .go'); await page.waitForTimeout(80);
    ok(new RegExp(B.title + '\\s+·\\s+lesson 1 of').test(await page.evaluate(() => document.getElementById('barLvl').textContent)), 'and there it begins');
    ok((await saved(page)).lvl === 1, 'the quest waits where it was');
    await ctx.close();
  }

  {
    // names and words that have to be typed are bright in the text of a step - the words of the language and little words are not
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }), Object.assign({ keep: true }, still));
    const bright = async (id) => { await start(page, id.split('.')[0], id); await dismissArticle(page); return page.evaluate(() => [...document.querySelectorAll('#check .now .kw')].map((e) => e.textContent)); };
    for (const [id, want] of [['choices.for', ['red', 'green', 'blue']], ['choices.words', ['answer', 'ok', 'yes']], ['choices.array', ['red', 'green', 'blue', 'colors']], ['choices.case', ['yes', 'no']], ['choices.function', ['mkcd', 'cave']],
      ['choices.if', ['bird', 'library/animals.txt', 'bird is here']], ['keeper.install', ['sl']], ['names.box', null], ['files.mkdir', null]]) {
      const got = await bright(id); ok(want ? sameList(got, want) : got.length > 0 && got.length < 4, id + ': bright are ' + got.join(', '));
    }
    ok(await page.evaluate(() => [...document.querySelectorAll('#check .kw')].every((e) => !e.querySelector('*') && !/[<>]/.test(e.textContent))), 'and no tag of the page is taken for a word');
    await ctx.close();
  }

  // ---- what the cave shows ----
  section('the cave: a page that is wiped, a page that grows');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2) }));
    await dismissArticle(page); const r = run(page);
    await r('ls'); await caveIdle(page); await r('echo cat > pet.txt'); await caveIdle(page);
    let s = await sheet(page);
    ok((await act(page)) === 'write' && s && s.title === 'pet.txt' && sameList(s.rows, ['cat']), 'an arrow unrolls the page of the file with the new line on it');
    // one arrow: the old line is there first, then it falls, then the new one comes
    const film = await page.evaluate(async () => {
      const i = document.getElementById('in'), seen = [], now = () => [...document.querySelectorAll('#scov .sheet .rw')].map((q) => (q.classList.contains('gone') ? '-' : '+') + q.querySelector('.tx').textContent).join(' ') + '|' + ((document.querySelector('#scov .sheet .ft') || {}).textContent || '');
      i.value = 'echo dog > pet.txt'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      for (const t0 = performance.now(); performance.now() - t0 < 5000;) { const x = now(); if (seen[seen.length - 1] !== x) seen.push(x); if (performance.now() - t0 > 400 && document.getElementById('scene').dataset.busy === '0') break; await new Promise((q) => setTimeout(q, 15)); }
      return seen;
    });
    const iOld = film.findIndex((x) => /^\+cat\|/.test(x)), iGone = film.findIndex((x, i) => i > iOld && /-cat/.test(x) && !/\+/.test(x) && /empty/.test(x)), iNew = film.findIndex((x, i) => i > iGone && /\+dog/.test(x));
    ok(iOld >= 0 && iGone > iOld && iNew > iGone, 'one arrow: first the old line, then a clean sheet, then the new line (' + film.join('  >  ') + ')');
    s = await sheet(page); ok(sameList(s.rows, ['dog']), 'only the new word is left on the page');
    await r('echo bird >> pet.txt'); await caveIdle(page); s = await sheet(page);
    ok(sameList(s.rows, ['dog', 'bird']) && (await tags(page)).includes('+1 line') && !(await page.evaluate(() => document.querySelector('#scov .sheet .rw.gone'))), 'two arrows: the old line stays, the new one comes under it ("+1 line")');
    ok(sameList(await page.evaluate(() => [...document.querySelectorAll('#scov .sheet .keep')].map((x) => x.textContent)), ['bird']), 'and only the new one is marked');
    await r('echo cow > pet.txt'); await caveIdle(page);
    ok((await act(page)) === 'write' && sameList((await sheet(page)).rows, ['cow']), 'a new word that is as long as the old one is still a change');
    await r('> pet.txt'); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'write' && s.rows.length === 0 && /empty/.test(s.foot) && (await cave(page)).kind['pet.txt'] === 'paper', '> alone leaves a clean, empty sheet');
    await r('ls library > list.txt'); await caveIdle(page);
    ok((await act(page)) === 'write' && sameList((await sheet(page)).rows, ['animals.txt', 'colors.txt', 'numbers.txt', 'poem.txt', 'scores.txt']), 'every command that uses an arrow writes on a page, not only echo');
    await r('cat welcome.txt treasure.txt > book.txt'); await caveIdle(page); s = await sheet(page);
    ok(s.title === 'book.txt' && s.rows.length === 3 && (await cave(page)).kind['book.txt'] === 'book', 'cat a b > c: the pages are glued into one');
    await r('echo hi > notes/hi.txt'); await caveIdle(page); s = await sheet(page);
    ok((await act(page)) === 'far' && s.title === 'hi.txt' && sameList(s.rows, ['hi']), 'a file behind a doorway: Greppo goes there, and its page is shown, too');
    await r('cat welcome.txt treasure.txt'); await caveIdle(page); s = await sheet(page);
    ok(s.title === 'welcome.txt + treasure.txt' && s.rows.length === 3, 'cat with two names reads both pages in one scroll');
    await r('printf "one\\ntwo\\n"'); await caveIdle(page);
    ok((await act(page)) === 'say' && (await tags(page)).some((t) => /one/.test(t) && /two/.test(t)), 'printf: Greppo says two lines');
    await r('set -o noclobber'); await page.waitForTimeout(60); ok((await act(page)) === 'guard', 'set -o noclobber: every file gets a shield'); await caveIdle(page);
    await r('echo x > book.txt'); await page.waitForTimeout(60); ok((await act(page)) === 'guarded', 'an arrow that the guard stops rattles at the shield'); await caveIdle(page);
    ok((await page.evaluate(() => document.querySelectorAll('#scov .sheet').length)) === 0, 'and no page is written');
    await r('set +o noclobber'); await caveIdle(page);
    await r('cat > poem.txt'); await caveIdle(page); ok((await sheet(page)).title === 'poem.txt', 'cat > file opens an empty page');
    await r('roses'); await r('violets'); await page.waitForTimeout(100);
    ok(sameList((await sheet(page)).rows, ['roses', 'violets']), 'and every line that is typed appears on it');
    await page.press('#in', 'Control+d'); await caveIdle(page); ok(sameList((await sheet(page)).rows, ['roses', 'violets']) && (await act(page)) === 'write', 'Ctrl+D: the page is finished');
    ok((await overlayFits(page)) === '' && (await caveErr(page)) === '', 'everything stays inside the picture, without a mistake (' + (await overlayFits(page)) + ')');
    await page.click('#scene'); await page.waitForTimeout(80); ok((await page.evaluate(() => document.getElementById('scene').dataset.replay)) === '1', 'the page can be written once more, slowly'); await caveIdle(page);
    await ctx.close();
  }
  {
    // head -n in the cave; the same story with the cave on and off prints the same and leaves the same files
    const story = ['echo cat > pet.txt', 'echo dog >> pet.txt', 'cat pet.txt', 'ls > list.txt', 'cat pet.txt list.txt > all.txt', 'head -n 2 all.txt', 'tail -n 1 all.txt', '> pet.txt', 'set -o noclobber', 'echo x > all.txt', 'echo x >| pet.txt', 'printf "a\\nb\\n" >> pet.txt', 'cat pet.txt | sort | rev > back.txt', 'cat back.txt', 'mv back.txt pet.txt', 'cat pet.txt', 'echo hi > nofolder/x', 'tree box > notes/map.txt', 'cat notes/map.txt'];
    const got = [];
    for (const anim of [true, false]) {
      const { ctx, page } = await freshPage(browser, seed({ lvl: 9, found: doneFound(9), anim }), Object.assign({ keep: true }, still));
      const r = run(page); await dismissArticle(page); await r('sandbox'); await r('clear');
      const bad = [];
      for (const c of story) { await r(c); if (anim) { await caveIdle(page); const s = await sheet(page); if (/^(head|tail) /.test(c) && !sameList(s && s.rows, lines((await term(page)).split('$ ' + c).pop()))) bad.push(c); } }
      if (anim) ok(!bad.length && (await caveErr(page)) === '', 'head -n and tail -n tear the page where they are told (' + bad.join(', ') + ')');
      got.push({ t: await term(page), w: await world(page) }); await ctx.close();
    }
    ok(got[0].t === got[1].t && sameList(got[0].w, got[1].w), 'a story of ' + story.length + ' commands with arrows is the same with the cave on and off');
  }

  // ---- on a phone ----
  section('questions, challenges and cat > file on a phone');
  {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2) }), Object.assign({ keep: true }, phone));
    await dismissArticle(page);
    const tiles = () => page.evaluate(() => [...document.querySelectorAll('#tapbar .tapchips:not(.controls) button')].map((b) => b.textContent));
    const tap = (t) => page.evaluate((x) => { const b = [...document.querySelectorAll('#tapbar .tapchips:not(.controls) button:not(.used)')].find((q) => q.textContent === x); if (!b) throw new Error('no tile ' + x); b.click(); }, t);
    const say = async (parts) => { for (const t of parts) await tap(t); await page.evaluate(() => document.querySelector('#tapbar [data-act="check"]').click()); await page.waitForTimeout(120); };
    const fits = () => page.evaluate(() => { const b = document.getElementById('btns'), t = document.getElementById('tapbar').getBoundingClientRect(); return b.scrollWidth <= b.clientWidth + 1 && t.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
    await start(page, 'arrows', 'arrows.over'); await dismissArticle(page); await page.waitForTimeout(150);
    const opts = () => page.evaluate(() => [...document.querySelectorAll('#tapbar .tapopts button')].map((b) => b.textContent.replace(/^\d+/, '')));
    ok(sameList((await opts()).sort(), ['cat and dog', 'only cat', 'only dog']) && (await page.evaluate(() => !document.querySelector('#check .opt'))), 'the answers of a question are big tiles');
    ok(await fits(), 'the six buttons and the tiles fit the screen');
    ok((await page.evaluate(() => document.getElementById('bMode').textContent)) === 'Quest', 'the way back has a short name');
    await page.evaluate(() => [...document.querySelectorAll('#tapbar .tapopts button')].find((b) => /cat and dog/.test(b.textContent)).click()); await page.waitForTimeout(120);
    ok((await stepNo(page)) === 0 && (await page.evaluate(() => [...document.querySelectorAll('#tapbar .tapopts button')].find((b) => /cat and dog/.test(b.textContent)).disabled)), 'a wrong answer cannot be tapped twice');
    const look = () => page.evaluate(() => { const b = document.querySelector('#tapbar [data-act="look"]'); return b ? b.textContent : ''; });
    ok(/echo dog > pet.txt/.test(await look()), 'and the way to find out is one tap away');
    await page.click('#tapbar [data-act="look"]'); await page.waitForTimeout(80); ok(/cat pet.txt/.test(await look()), 'one command after the other');
    await page.click('#tapbar [data-act="look"]'); await page.waitForTimeout(80); ok(/^dog$/m.test(await term(page)) && (await stepNo(page)) === 0, 'the terminal shows the answer');
    await page.evaluate(() => [...document.querySelectorAll('#tapbar .tapopts button')].find((b) => /only dog/.test(b.textContent)).click()); await page.waitForTimeout(120);
    ok((await stepNo(page)) === 1 && (await tiles()).includes('bowl.txt'), 'the right one leads to the next step, with the usual tiles');
    await say(['echo', 'yummy', '>', 'bowl.txt']);
    ok((await stepNo(page)) === 2, 'tapped together, it is done');
    // cat > file
    await start(page, 'arrows', 'arrows.keys'); await dismissArticle(page); await page.waitForTimeout(100);
    await say(['cat', '>', 'story.txt']);
    ok(sameList((await tiles()).sort(), ['Once upon a time', 'there was a cat']) && (await page.evaluate(() => /Ctrl\+D/.test(document.getElementById('tapbar').innerText) && /Enter/.test(document.getElementById('tapbar').innerText))), 'while cat listens the tiles are whole lines, with Enter and Ctrl+D');
    await say(['Once upon a time']); await say(['there was a cat']); await page.evaluate(() => document.querySelector('#tapbar [data-act="eof"]').click()); await page.waitForTimeout(120);
    ok((await stepNo(page)) === 1, 'Ctrl+D is a tile, too');
    // a challenge: one box of pieces for all of its commands
    const C = await G0(page);
    await start(page, 'arrows', 'arrows.c.diary', 'challenges'); await page.waitForTimeout(150);
    const box = await tiles();
    ok(['cat', 'today.txt', '>>', 'diary.txt', '>'].every((t) => box.includes(t)) && box.indexOf('cat') < box.indexOf('>') && box.indexOf('>>') < box.indexOf('diary.txt'), 'a challenge has one box of pieces: commands, signs, names (' + box.join(' ') + ')');
    await say(['cat', 'today.txt', '>>', 'diary.txt']);
    ok(sameList(await tiles(), box) && /\[x\] diary.txt/.test(await checkText(page)), 'the box stays as it is from one command to the next');
    await say(['>', 'today.txt']); await page.waitForTimeout(150);
    ok((await solved(page)) && /Next: .*The scoreboard/.test(await page.evaluate(() => document.getElementById('tapbar').innerText)), 'solved, and the way on is a tile');
    await page.evaluate(() => document.querySelector('#tapbar [data-way="next"]').click()); await page.waitForTimeout(150);
    ok(/scoreboard/i.test(await checkText(page)), 'which leads to the next one');
    ok((await page.evaluate(() => document.activeElement && document.activeElement.id)) !== 'in', 'the keyboard of the phone does not pop up');
    // a riddle keeps its answer: the pieces lead there step by step
    await start(page, 'nav', 0, 'challenges'); await page.waitForTimeout(150);
    ok(!(await tiles()).some((t) => /cave\/deep/.test(t)), 'the tiles of a riddle do not give it away');
    for (const c of [['cat', 'island/start.txt'], ['cd', 'island'], ['cd', 'forest'], ['cd', 'oldtree'], ['cat', 'note.txt'], ['cd', '..'], ['cd', '..'], ['cd', 'cave'], ['ls'], ['cd', 'deep']]) await say(c);
    ok(await solved(page), 'but it can be solved with them');
    ok(C.blocks[0].challenges.concat(...C.levels.map((l) => l.challenges)).every((c) => c.goal.length <= 340), 'no wish is longer than a phone can show');
    await ctx.close();
  }
  {
    // nothing needs the keyboard: every command of every step and of every challenge can be put together from the tiles that are shown
    const { ctx, page } = await freshPage(browser, seed({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16 }), Object.assign({ keep: true }, phone, { context: Object.assign({ reducedMotion: 'reduce' }, phone.context) }));
    await dismissArticle(page);
    const C = await G0(page), bad = [];
    const tapLine = async (line) => {          // finds the tiles that make up the line (each one once), taps them and presses Check
      const good = await page.evaluate((want) => {
        const all = () => [...document.querySelectorAll('#tapbar .tapchips:not(.controls) button')], T = all().map((b) => b.textContent), used = [];
        const go = (rest) => { if (!rest) return true; for (let i = 0; i < T.length; i++) { if (used.includes(i) || !(rest === T[i] || rest.startsWith(T[i] + ' '))) continue; used.push(i); if (go(rest.slice(T[i].length + 1))) return true; used.pop(); } return false; };
        if (!go(want)) return false;
        used.forEach((i) => all()[i].click());
        const same = document.getElementById('in').value === want; document.querySelector('#tapbar [data-act="check"]').click(); return same;
      }, line);
      await page.waitForTimeout(60); return good;
    };
    let taps = 0;
    const arrow = /^>[>|]?$/, both = async (id) => { const T = await page.evaluate(() => [...document.querySelectorAll('#tapbar .tapchips:not(.controls) button')].map((x) => x.textContent)); if (T.some((x) => arrow.test(x)) && !(T.includes('>') && T.includes('>>'))) lone.push(id); }, lone = [];
    for (const b of C.blocks) for (const [i, ls] of b.lessons.entries()) {
      await start(page, b.id, i); await dismissArticle(page);
      for (const [k, t] of ls.tasks.entries()) {
        if (t.choose) { await page.evaluate((x) => [...document.querySelectorAll('#tapbar .tapopts button')].find((q) => q.textContent.replace(/^\d+/, '') === x).click(), answer(t.choose[0])); await page.waitForTimeout(60); }
        else for (const c of (t.cmds || [t.cmd]).concat(t.type || [])) { taps++; await both(t.id); if (!(await tapLine(c))) bad.push(t.id + ': ' + c); }
        if (t.type) { await page.evaluate(() => document.querySelector('#tapbar [data-act="eof"]').click()); await page.waitForTimeout(60); }
        if (!(k === ls.tasks.length - 1 ? await lessonDone(page) : (await stepNo(page)) === k + 1)) { bad.push(t.id + ' is not done'); break; }
      }
    }
    const BY_TAP = { 'nav.c.island': ['cat island/start.txt', 'cd island', 'cd forest', 'cd oldtree', 'cat note.txt', 'cd ..', 'cd ..', 'cd cave', 'cd deep'] };          // (its tiles do not give the way away)
    for (const p of C.levels.concat(C.blocks)) for (const [i, c] of (p.challenges || []).entries()) {
      await start(page, p.id, (p.lessons || []).length + i, 'challenges'); await both(c.id);
      for (const x of BY_TAP[c.id] || c.solution) { taps++; if (!(await tapLine(x))) bad.push(c.id + ': ' + x); }
      if (!(await solved(page))) bad.push(c.id + ' is not solved');
    }
    ok(taps > 100 && !bad.length, 'every lesson and every challenge can be done with tiles alone, all ' + taps + ' commands of them (' + bad.join('; ') + ')');
    ok(!lone.length, 'where there is a tile with an arrow, both arrows are there: the tiles never answer "which arrow?" (' + lone.join(', ') + ')');
    await ctx.close();
  }
  for (const [what, vp] of [['a small phone', { width: 360, height: 640 }], ['a tall phone', { width: 412, height: 915 }]]) {
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2) }), { query: '?tap=1', context: { viewport: vp, deviceScaleFactor: 2, hasTouch: true, isMobile: true } });
    await dismissArticle(page);
    ok(await page.evaluate(() => { const b = document.getElementById('btns'), l = document.getElementById('bMenu').getBoundingClientRect(); return document.getElementById('bProj').classList.contains('fresh') && b.scrollWidth <= b.clientWidth + 1 && l.right <= innerWidth; }), 'on ' + what + ' the six buttons fit, also while one of them is highlighted');
    await start(page, 'arrows', 'arrows.c.book', 'challenges'); await page.waitForTimeout(200);
    const v = await page.evaluate(() => { const w = innerHeight, q = (s) => document.querySelector(s).getBoundingClientRect(), b = document.getElementById('btns'); return { check: q('#tapbar [data-act="check"]').bottom <= w, btns: q('#btns').bottom <= w && b.scrollWidth <= b.clientWidth + 1, wide: document.documentElement.scrollWidth <= innerWidth, now: q('#check .now').top >= q('.rail').top - 2 && q('#check .now').top < q('.rail').bottom - 20 }; });
    ok(v.check && v.btns && v.wide && v.now, 'on ' + what + ' the longest challenge fits: pieces, buttons and the beginning of the wish are in view (' + JSON.stringify(v) + ')');
    await openTab(page, 'blocks');
    ok(await page.evaluate(() => { const o = document.getElementById('projov'); return o.scrollWidth <= o.clientWidth + 1 && [...document.querySelectorAll('#trbox .lsn')].every((b) => b.getBoundingClientRect().height >= 40); }), 'on ' + what + ' the list of lessons fits, every row big enough to hit');
    await ctx.close();
  }

  // ---- broken content is reported ----
  section('broken blocks and challenges are reported');
  {
    const init = () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get: () => g, set: (v) => { const b = v.blocks.find((x) => x.id === 'arrows'); b.lessons[0].tasks[0].id = 'arrows.screen.2'; b.lessons[1].tasks[1].choose = ['only one']; b.challenges[0].solution = []; g = v; } }); };
    const { ctx, page } = await freshPage(browser, seed(), { init });
    const t = await term(page);
    ok(/Content check/.test(t) && /dup task arrows.screen.2/.test(t) && /needs a question and two answers/.test(t) && /arrows.c.diary needs a title, a goal, an end and a solution/.test(t), 'a doubled id, a question without answers and a challenge without a solution are named in the terminal');
    await ctx.close();
  }
  {
    // a content.js from before there were blocks: the button still opens the projects
    const { ctx, page } = await freshPage(browser, seed({ lvl: 2, found: doneFound(2) }), { init: () => { let g; Object.defineProperty(window, 'GREPPO', { configurable: true, get: () => g, set: (v) => { delete v.blocks; v.levels.forEach((l) => { delete l.challenges; }); g = v; } }); } });
    await dismissArticle(page); await page.click('#bProj'); await page.waitForTimeout(60);
    ok(!/Content check/.test(await term(page)) && (await page.evaluate(() => document.querySelectorAll('#trtabs button').length === 1 && !document.getElementById('projgrid').hidden && document.querySelectorAll('#projgrid .pjbtn').length > 0)), 'without blocks and challenges the button shows the projects, as before');
    await ctx.close();
  }

  ok(pageErrors.length === 0, 'no uncaught page errors (' + pageErrors.join(' | ') + ')');
} finally {
  await browser.close();
}

console.log(`\n${failures.length ? '❌' : '✅'} practice: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
