/*
 * The whole course of the Practice button: every lesson, every step, every challenge.
 *
 * Plays all blocks in the real game with the answers that stand in the content - first the way it is done on a
 * computer (lines and keys), then the way it is done on a phone (nothing but the tiles that are shown). So a step
 * that cannot be done, is done too early, or cannot be put together from its tiles is found here, whatever block it
 * is in. The Arrows block and the list itself are looked at in every detail in tests/practice.test.mjs.
 *
 * Run with: npm run test:blocks          one block only: node tests/blocks.test.mjs read keys
 */
import { chromium } from 'playwright';
import { passed, failures, ok, section, pageErrors, freshPage, seed, doneFound, saved, sameList, caveErr, dishonest, run, term, sayText, checkText, nowText, dismissArticle, lines, cave, caveIdle, act, sheet } from './helpers.mjs';

const only = process.argv.slice(2);
const grown = (x) => seed(Object.assign({ lvl: 15, found: doneFound(16), grad: true, pz: 16, pzSeen: 16, proj: { done: {}, seen: 1 } }, x || {}));
const still = { keep: true, context: { reducedMotion: 'reduce', viewport: { width: 1366, height: 768 } } };
const phone = { keep: true, query: '?tap=1', context: { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' } };
// other ways than the one in the content: only the end of a challenge counts
const OTHER = {
  'start.c.base': null,
  'files.c.swap': ['cp a.txt x', 'cat b.txt > a.txt', 'mv x b.txt'],
  'files.c.twins': ['mkdir -p twins/left twins/right', 'cp library/poem.txt library/colors.txt twins/left', 'cp library/poem.txt library/colors.txt twins/right'],
  'read.c.fake': ['cd album', 'file *', 'mv sun.jpg note.txt'],
  'stars.c.school': ['for i in 1 2 3 4 5; do mkdir -p school/class$i/books school/class$i/toys; done'],
  'stars.c.saves': ['rm game/save[1-9].dat'],
  'search.c.map': ['cp "$(grep -rl island maps --include=*.map)" my.map'],
  'search.c.errors': ["sed -i '/[Ee][Rr][Rr][Oo][Rr]/!d' log.txt", 'wc -l < log.txt > count.txt'],
  'pipes.c.third': ['tac long.txt | sed -n 3p > answer.txt'],
  'pipes.c.cards': ['while read n; do cp card.txt $n.txt; done < names.txt'],
  'text.c.missing': ['grep -vxf trip.txt class.txt | sort > missing.txt'],
  'patterns.c.clean': ["sed -e '/^#/d' -e '/^$/d' settings.txt > clean.txt"],
  'change.c.best': ["awk '{s = $2 + $3 + $4; if (s > 13) print $1}' marks.txt > best.txt"],
  'streams.c.safe': ['cp big.txt safe.txt && cmp big.txt safe.txt && rm big.txt'],
  'streams.c.friends': ['grep -xf a.txt b.txt | sort > common.txt'],
  'names.c.copy': ['cp "$p" "$(dirname "$p")/$(basename "$p" .txt).bak"'],
  'names.c.report': ['n=$(ls library/* | wc -l); l=$(grep -c "" library/poem.txt)', 'printf "%s has %d books and %d lines of poem\\n" $(whoami) $n $l > report.txt'],
  'names.c.clock': ['for z in Asia/Tokyo Europe/London; do TZ=$z date; done > clock.txt', 'date >> clock.txt'],
  'mine.c.joker': ["grep -v '^alias' ~/.bashrc > x; \\cat x > ~/.bashrc", '\\rm x', 'unalias -a'],
  'mine.c.words': ['up() { cd ..; }', 'home() { cd && ls; }', 'poem() { cat ~/library/poem.txt; }'],
  'mine.c.addresses': ['for c in sort grep find; do type -P $c; done > commands.txt', 'IFS=: read -ra d <<< "$PATH"; echo ${#d[@]} >> commands.txt'],
  'rights.c.castle': ['cd castle', 'chmod u=rw,go=r gate.txt', 'chmod u=rw,go= plan.txt', 'chmod u=rwx,go=rx bell.sh', 'chmod u=rwx,go= dungeon'],
  'rights.c.room': ['sudo cat room/note.txt > answer.txt'],
  'rights.c.shared': ['sudo chown -R robert:robert shared', 'chmod u=rwx,g=rx,o= shared'],
  'programs.c.noise': ['killall music', 'pkill -KILL stuck', 'pidof timer > timer.txt', 'renice 10 $(cat timer.txt)'],
  'programs.c.hungry': ["ps aux --sort=-%mem | awk 'NR > 1 && NR < 5 {print $11}' > top3.txt"],
  'inside.c.passport': ["(uname -n; uname -r; nproc; df / | awk 'END {print $5}'; date +%Y-%m-%d) > passport.txt"],
  'inside.c.attic': ['cd attic', 'for x in $(du -s * | sort -nr | head -n 3 | cut -f 2); do rm -r $x; done'],
  'inside.c.safe': ['mkdir -m 700 safe', 'for i in 1 2 3; do shuf -i 10000000-99999999 -n 1; done > safe/codes.txt'],
  'inside.c.holidays': ['for m in 6 7 8; do cal $m 2027; done > holidays.txt'],
  'archives.c.rescue': ['tar -xzf backup.tar.gz game/map.txt game/key.txt'],
  'archives.c.doll': ['unzip -p box.zip inner.tar.gz | tar -xz', 'gzip -d prize.txt.gz'],
  'archives.c.twins': ["md5sum photos/* | sort | awk 'seen[$1]++ {print $2}' | xargs rm"],
  'network.c.alive': ['curl -sI https://example.com > a', 'sed -n 1p a > ok.txt', 'curl -sI https://example.com/nothing | grep HTTP > lost.txt'],
  'network.c.card': ["(hostname -I; ip route | awk '/default/ {print $3}'; grep -m 1 nameserver /etc/resolv.conf) > net.txt"],
  'keeper.c.neighbour': ['sudo useradd -m max', 'sudo groupadd players', 'for u in max robert; do sudo usermod -aG players $u; done', 'sudo mkdir -m 770 /home/shared', 'sudo chown :players /home/shared'],
  'keeper.c.timetable': ["printf '%s\\n' '30 7 * * * echo wake up' '0 9 * * 1 /home/robert/week.sh' '*/10 * * * * /home/robert/check.sh' > my.cron"],
  'keeper.c.door': ["for f in logs/*; do if grep -q 'door: failed' $f; then echo $f > day.txt; break; fi; done"],
  'scripts.c.factory': ['printf \'if [ -e "$1" ]; then exit 1; fi\\nmkdir -p "$1/text" "$1/pics"\\necho "Project: $1" > "$1/about.txt"\\n\' > new.sh'],
  'scripts.c.dice': ["echo 'shuf -i 1-$1 -n 1' > dice.sh"],
  'scripts.c.about': ['printf \'echo "${1##*/}"\\nls -R "$1" | grep -c txt\\nls -S "$1" | sed 1q\\n\' > about.sh'],
  'scripts.c.rescue': ["tr -d '\\r' < party.sh | sed 's/ehco/echo/' > p", 'mv p party.sh', 'chmod 755 party.sh'],
  'choices.c.guess': ['printf \'n=1\\nwhile read g && [ "$g" != "$1" ]; do\\n  if (( g < $1 )); then echo higher; else echo lower; fi\\n  ((n++))\\ndone\\necho "You win: $n"\\n\' > guess.sh'],
  'choices.c.tidy': ['printf \'cd "$1"\\nmkdir pics texts other\\nfor f in *; do\\n  if [ -d "$f" ]; then continue; fi\\n  if [[ $f == *.jpg || $f == *.png ]]; then d=pics; elif [[ $f == *.txt ]]; then d=texts; else d=other; fi\\n  mv "$f" $d\\ndone\\n\' > tidy.sh'],
  'choices.c.ding': ['for ((i = 1; i <= 20; i++)); do case $((i % 3)):$((i % 5)) in 0:0) echo ding-dong;; 0:*) echo ding;; *:0) echo dong;; *) echo $i;; esac; done'],
  'choices.c.passwords': ['awk \'{ if (length($0) >= 8 && /[0-9]/) print $0, "ok"; else print $0, "weak" }\' passwords.txt'],
};

/* The player. It runs inside the page and touches only what a child can touch: the row to type in, the keys, the tiles,
   the answers. what: ids of blocks; tiles: a phone, nothing is typed. Returns {steps, challenges, bad: [text]}. */
async function player({ what, tiles, other }) {
  const Q = (s) => document.querySelector(s), A = (s) => [...document.querySelectorAll(s)], U = 'robert', bad = [];
  const fill = (o) => JSON.parse(JSON.stringify(o).replace(/\{you\}/g, U)), plain = (x) => (Array.isArray(x) ? x[0] : x).replace(/`/g, '');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), check = () => Q('#check').innerText, cls = (c) => document.body.classList.contains(c);
  const at = () => { const t = check(), m = /step (\d+) of (\d+)/i.exec(t); return /Lesson \d+ of \d+ done!/.test(t) ? -2 : m ? +m[1] - 1 : -1; }, solved = () => /Solved:/.test(check());
  const idle = async () => { for (let i = 0; i < 900 && cls('busy'); i++) await wait(10); return !cls('busy'); };
  const tail = () => Q('#term').innerText.split('\n').slice(-5).join(' / ').slice(0, 260);
  // ---- keys: the event first; what the game leaves to the browser is done here the way a browser does it
  const names = { Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight', Esc: 'Escape', Space: ' ' };
  const press = (k) => {
    const i = Q('#in'), el = cls('inapp') ? Q('#app') : i, m = /^(Ctrl|Alt)\+(.+)$/.exec(k), x = m ? m[2] : k, key = names[x] || (m && x.length === 1 ? x.toLowerCase() : x);
    const free = el.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: !!m && m[1] === 'Ctrl', altKey: !!m && m[1] === 'Alt', code: m && /^[A-Z]$/.test(x) ? 'Key' + x : x === '.' ? 'Period' : '', bubbles: true, cancelable: true }));
    if (!free || m || el !== i) return; const a = i.selectionStart, b = i.selectionEnd;
    if (key.length === 1) i.setRangeText(key, a, b, 'end'); else if (key === 'Backspace') i.setRangeText('', a === b ? Math.max(0, a - 1) : a, b, 'end'); else if (key === 'Delete') i.setRangeText('', a, a === b ? b + 1 : b, 'end');
    else if (key === 'ArrowLeft') i.setSelectionRange(Math.max(0, a - 1), Math.max(0, a - 1)); else if (key === 'ArrowRight') i.setSelectionRange(a + 1, a + 1); else if (key === 'Home') i.setSelectionRange(0, 0); else if (key === 'End') i.setSelectionRange(i.value.length, i.value.length);
  };
  const isKey = (x) => /^(Ctrl|Alt)\+.+$|^(Enter|Esc|Tab|Space|Up|Down|Left|Right|Home|End|PageUp|PageDown|Backspace|Delete)$/.test(x);
  // ---- one line, one key: typed, or put together from the tiles. They return '' or what is wrong
  const put = async (line) => {
    if (!(await idle())) return 'a program does not end before: ' + line;
    if (!tiles) { Q('#in').value = line; press('Enter'); await wait(0); return ''; }
    const want = line, all = () => A('#tapbar .tapchips:not(.controls) button'), T = all().map((b) => b.textContent), used = [];
    const go = (rest) => { if (!rest) return true; for (let i = 0; i < T.length; i++) { if (used.includes(i) || !(rest === T[i] || rest.startsWith(T[i] + ' ') || rest.startsWith(T[i] + ';'))) continue; used.push(i); if (go(rest.slice(T[i].length).replace(/^ /, ''))) return true; used.pop(); } return false; };
    if (!go(want)) return 'cannot be put together: ' + line + ' from ' + T.join(' | ');
    used.forEach((i) => all()[i].click()); const made = Q('#in').value, c = Q('#tapbar [data-act="check"]'); if (!c) return 'there is no Check button for: ' + line; c.click(); await wait(0); return made.replace(/ ;/g, ';') === want.replace(/ ;/g, ';') ? '' : 'made: ' + made;
  };
  const key = async (k) => {
    if (/^@\d/.test(k)) { await wait(+k.slice(1)); return ''; }
    if (!tiles) { if (isKey(k)) press(k); else for (const c of k) press(c); await wait(0); return ''; }
    if (/^[/?:]./.test(k) && cls('inapp')) return (await key(k[0])) || key(k.slice(1));
    const b = A('#tapbar [data-key]').find((q) => q.dataset.key === k) || (k === 'Enter' ? Q('#tapbar [data-act="check"]') : A('#tapbar [data-i]').find((q) => q.textContent === k));
    if (!b) return 'there is no tile ' + k + ' among ' + A('#tapbar button').map((q) => q.dataset.key || q.textContent).join(' | '); b.click(); await wait(0); return '';
  };
  // a phone's own keyboard, for challenges in an editor: what is a tile is tapped, the rest is typed
  const thumb = async (x) => {
    for (let rest = x, n = 0; rest && n < 200; n++) {
      const T = cls('inapp') ? A('#tapbar [data-key]').map((b) => b.dataset.key) : [], t = rest === x && T.includes(x) ? x : T.filter((q) => !isKey(q) && rest.startsWith(q)).sort((a, b) => b.length - a.length)[0];
      if (t) { const e = await key(t); if (e) return e; rest = rest.slice(t.length); continue; }
      if (isKey(rest)) { if (cls('inapp')) return 'there is no tile ' + rest; press(rest); await wait(20); return ''; }
      const b = Q('#tapbar [data-act="type"]'), i = Q('#in'); if (b && !cls('apptype')) b.click(); i.value = rest; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(0); return '';
    }
    return '';
  };
  const eof = async () => { if (tiles) { const b = Q('#tapbar [data-act="eof"]'); if (b && cls('kb')) b.click(); } else if (cls('kb')) press('Ctrl+D'); await wait(0); };
  const option = (x) => { const L = tiles ? A('#tapbar .tapopts button') : A('#check .opt'); return L.find((b) => b.textContent.slice((b.querySelector('b') || { textContent: '' }).textContent.length).trim() === x); };
  const begin = async (pack, i, tab) => { Q('#projov').hidden = true; Q('#bProj').click(); Q('#trtabs [data-tab="' + tab + '"]').click(); const c = Q('#trbox [data-p="' + pack + '"]'); if (c) c.click(); Q('#trbox .lsn[data-b="' + pack + '"][data-i="' + i + '"]').click(); await wait(0); };
  const arts = window.GREPPO.articles, seen = []; let steps = 0, challenges = 0;
  for (const b of fill(window.GREPPO.blocks)) {
    if (what.length && !what.includes(b.id)) continue;
    for (let i = 0; i < b.lessons.length; i++) {
      const ls = b.lessons[i]; await begin(b.id, i, 'blocks');
      if (Q('#artov').hidden || Q('#artov h3').textContent !== fill(arts[ls.id]).title) bad.push(ls.id + ' does not begin with its explanation'); else Q('#artGo').click();
      for (let k = 0; k < ls.tasks.length; k++) {
        const t = ls.tasks[k]; steps++; let e = '';
        if (at() !== k) { bad.push(t.id + ' is not at its turn: ' + tail()); break; }
        if (!tiles) { for (let f = 0; f < (k ? 3 : 15); f++) await new Promise((r) => requestAnimationFrame(r)); seen.push([t.id, Q('#scene').dataset.goal || '', Q('#check .now').innerText]); }          // (the cave draws its ghosts with the next picture)
        if (t.choose) {
          for (const c of tiles ? [] : t.try || []) { await put(c); if (cls('inapp')) press('q'); if (cls('kb')) await eof(); await idle(); }
          if (!tiles) for (const w of t.choose.slice(1)) { const o = option(plain(w)); if (!o) { e = 'no button for ' + plain(w); break; } o.click(); if (at() !== k) { e = 'a wrong answer is taken: ' + plain(w); break; } }
          const o = option(plain(t.choose[0])); if (o) o.click(); else e = e || 'no button for ' + plain(t.choose[0]); await wait(0);
          if (!tiles && !e && !/Right!/.test(Q('#term').innerText)) e = 'the right answer is not praised';
        } else {
          const cs = t.cmds || (t.cmd ? [t.cmd] : []), listens = Math.max(0, ...[/cat\s*>|^(cat|nano|passwd|adduser)/, /\bread\b/, /^bash \S+\.sh/].map((r) => cs.findIndex((c) => r.test(c))));
          for (const [n, c] of cs.entries()) {
            if (n && at() !== k) { e = 'is done before: ' + c; break; } e = await put(c); if (e) break;
            if (t.type && n === listens) { for (const l of t.type) e = e || (await put(l)); await eof(); }
          }
          if (!e && t.keys) { await wait(2); for (const [n, x] of t.keys.entries()) { if (n && at() !== k) { e = 'is done before the key ' + x; break; } e = await key(x); if (e) break; } }
          await idle(); for (let w = 0; w < 150 && at() === k; w++) await wait(10);
        }
        if (e || at() !== (k === ls.tasks.length - 1 ? -2 : k + 1)) { bad.push(t.id + ': ' + (e || 'is not done by its own answer') + ' (' + tail() + ')'); if (at() === k || at() === -1) break; }
      }
    }
    for (let i = 0; i < (b.challenges || []).length; i++) {
      const c = b.challenges[i]; challenges++; let e = ''; await begin(b.id, b.lessons.length + i, 'challenges');
      const left = () => check().split('\n').filter((l) => /^\[ \]/.test(l.trim())).join(' ');
      if (solved()) { bad.push(c.id + ' is solved at its start'); continue; }
      // few: a challenge that counts the keys is nothing but keys; otherwise the keys come after the lines (an editor)
      const few = /"presses"/.test(JSON.stringify(c.also || [])), byKeys = !tiles && c.keys && few, after = few ? [] : c.keys || [], ways = [byKeys ? null : c.solution]; if (!tiles && other[c.id]) ways.push(other[c.id]);
      if (byKeys) { for (const x of c.keys) e = e || (await key(x)); await idle(); if (e || !solved()) bad.push(c.id + ' is not solved by its keys: ' + e + left()); }
      for (const [w, L] of ways.entries()) {
        if (!L) continue; if (w) { Q('#check [data-go="again"]').click(); await wait(0); }
        for (const x of L) { e = await put(x); if (e) break; } if (!w && !e && after.length) { await wait(2); for (const x of after) e = e || (tiles ? await thumb(x) : await key(x)); } await idle(); for (let q = 0; q < 100 && !solved(); q++) await wait(10);
        if (e || !solved()) bad.push(c.id + (w ? ' is not solved in another way: ' : ' is not solved by its solution: ') + e + ' ' + left() + ' (' + tail() + ')');
      }
      // without one of its commands it is not solved (what only looks around may be left out)
      const units = []; for (const x of c.solution) { const u = units[units.length - 1]; if (u && u.end) { u.lines.push(x); if (x === u.end) u.end = null; } else { const h = /<< '?(\w+)'?/.exec(x); units.push({ lines: [x], end: h ? h[1] : null }); } }          // (a text with << EOF is one thing)
      if (!tiles && !byKeys && units.length > 1) for (const [q, { lines: [x] }] of units.entries()) {
        if ((/^(ls|cat|rev|tree|pwd|find|grep|head|tail|wc|file|diff|cmp|man|sleep|jobs|ps|stat|df|du|dig|ping|date|w|sha256sum|md5sum)\b[^>]*$/.test(x) || /--help$/.test(x)) && !/-delete|-exec/.test(x)) continue;
        Q('#check [data-go="again"]').click(); await wait(0); for (const [j, u] of units.entries()) if (j !== q) for (const y of u.lines) await put(y); await idle();
        if (solved()) bad.push(c.id + ' is solved without: ' + x);
      }
    }
  }
  return { steps, challenges, bad, seen };
}

const browser = await chromium.launch();
try {
  const ids = await (async () => { const { ctx, page } = await freshPage(browser, seed()); const L = await page.evaluate(() => window.GREPPO.blocks.map((b) => b.id)); await ctx.close(); return L.filter((id) => !only.length || only.includes(id)); })();
  // a few pages side by side: each of them takes the next block
  const team = async (how, tiles) => {
    const left = ids.slice(), all = { steps: 0, challenges: 0, bad: [], seen: [], done: 0 };
    await Promise.all([1, 2, 3, 4].map(async () => {
      const { ctx, page } = await freshPage(browser, grown(), how), before = await saved(page); let mine = 0;
      while (left.length) { const id = left.shift(), r = await page.evaluate(player, { what: [id], tiles, other: OTHER }); mine++; all.steps += r.steps; all.challenges += r.challenges; all.bad.push(...r.bad); all.seen.push(...r.seen); const c = await caveErr(page); if (c) all.bad.push('the cave stumbled in ' + id + ': ' + c); }
      const after = await saved(page); all.done += Object.keys((after.bl || {}).done || {}).length;
      if (mine) ['lvl', 'lesson', 'task', 'found', 'grad', 'words', 'proj', 'pz', 'mastery', 'name'].concat(tiles ? 'review' : []).forEach((k) => { if (!sameList(before[k], after[k])) all.bad.push('the save has changed: ' + k); });
      // on a computer every wrong answer is pressed, too: this is remembered for the Sandbox. On the phone every step is right at the first try: nothing of it may be taken for a mistake
      if (mine && tiles && (Object.keys(after.sb.err).length || after.sb.miss.length)) all.bad.push('right answers are taken for mistakes: ' + JSON.stringify([after.sb.err, after.sb.miss]));
      if (mine && !tiles && !(after.sb.miss.length && Object.keys(after.sb.err).length)) all.bad.push('wrong answers are not remembered');
      await ctx.close();
    }));
    return all;
  };
  section('every step and every challenge, on a computer');
  const pc = await team(still, false);
  ok(!pc.bad.length, 'all ' + pc.steps + ' steps and ' + pc.challenges + ' challenges of ' + ids.length + ' blocks are done by their own answers, not before the last one, and nothing else in the save changes\n      ' + pc.bad.join('\n      '));
  const lies = pc.seen.map(([id, g, text]) => { const d = dishonest(g.split(' | ').filter(Boolean), text); return d && id + ': ' + d; }).filter(Boolean);
  ok(!lies.length, 'the ghosts in the cave show only what the step itself says (' + lies.join('; ') + ')');
  section('every step and every challenge, on a phone: tiles only');
  const mob = await team(phone, true);
  ok(!mob.bad.length && mob.steps === pc.steps, 'all of them can be done without a keyboard\n      ' + mob.bad.join('\n      '));
  if (!only.length) ok(pc.done === mob.done && pc.done > 0, 'every finished lesson and challenge is saved (' + pc.done + ' and ' + mob.done + ')');
  ok(!pageErrors.length, 'no errors in the page (' + pageErrors.slice(0, 3).join(' | ') + ')');
} finally { await browser.close(); }
console.log(`\n${failures.length ? '❌' : '✅'} blocks: ${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
