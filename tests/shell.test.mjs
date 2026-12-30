/*
 * The little computer of shell/*.js, without a browser.
 *
 * 1. tests/fixtures/bash.json holds what real bash (5.2, Ubuntu) answered to 1232 lines and 127 typed sequences of
 *    keys: the words on the screen, the exit code and the files afterwards. The shell has to give the same answer.
 * 2. It stays in its box: no real files, no network, no eval, and a command that never ends can always be stopped.
 * 3. The examples in the explanations of the blocks print what the explanation says.
 *
 * Run with: npm run test:shell          show the differences of some lines: node tests/shell.test.mjs 'sort -k2'
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import vm from 'node:vm';

process.env.TZ = 'America/Cambridge_Bay';          // the time zone in which the answers were written down
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), read = (p) => readFileSync(resolve(root, p), 'utf8');
const html = read('index.html'), parts = [...html.matchAll(/<script src="(shell\/[\w-]+\.js)">/g)].map((m) => m[1]);
const ctx = { console, Intl, Math, Date, setTimeout, clearTimeout }; ctx.globalThis = ctx; vm.createContext(ctx);
parts.forEach((p) => vm.runInContext(read(p), ctx, { filename: p }));
const G = ctx.GSH, only = process.argv[2] || '';
let passed = 0; const failures = [];
const ok = (c, m) => { if (c) passed++; else { failures.push(m); console.error('  ✗ ' + m); } }, section = (n) => console.log('\n# ' + n);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), tidy = (s) => String(s).replace(/[ \t]+$/gm, '').replace(/\n+$/, '');
ok(parts.length === readdirSync(resolve(root, 'shell')).filter((f) => f.endsWith('.js')).length && !!G, 'index.html loads every file of shell/');

/* ---- a computer with files in the home folder ({"path": text, "folder": null}); time jumps, nobody waits ---- */
function computer(files, at) {
  G.skew = at ? at + 864e5 - Date.now() : 0;          // the answers of bash were written down one day after its files were made: ls -l shows old files differently
  const sys = G.computer({ user: 'robert', files: {} }), own = sys.user('robert');
  Object.keys(files).sort().forEach((p) => (files[p] === null ? sys.mkdirp('/home/robert/' + p, own) : sys.write('/home/robert/' + p, files[p], own)));
  (function old(n) { n.mt = at || G.now() - 864e5; if (n.ch) Object.values(n.ch).forEach(old); })(sys.home);
  sys.ui = { write() {}, clear() {}, page() {} }; sys.trouble = (e) => { sys.crash = String(e && e.stack || e).split('\n').slice(0, 3).join(' | '); };
  return sys;
}
function drain(sys, busy, limit) { let t = 0; for (let i = 0; i < 20000 && busy(); i++) { const n = sys.tick(); if (!busy()) return true; if (n == null || (t += n) > limit) return false; G.skew += n; } return !busy(); }
function silent(sys, sh, text) { const k = new G.Task(sys, sh.lines(text, { i: new G.In(''), o: new G.Hole(), e: new G.Hole() }), { hidden: true }); k.step(); drain(sys, () => k.state !== 'Z', 30000); return k.st; }
function tree(sys) { const o = {}; (function go(n, p) { for (const k of G.keys(n)) { const x = n.ch[k], q = p ? p + '/' + k : k; if (x.t === 'd') { o[q] = null; go(x, q); } else if (x.t === 'l') o[q] = [x.to]; else o[q] = x.text; } })(sys.home, ''); return o; }
const KEYS = { '\r': 'Enter', '\x1b': 'Esc', '\x7f': 'Backspace', '\t': 'Tab', '\x1b[A': 'Up', '\x1b[B': 'Down', '\x1b[C': 'Right', '\x1b[D': 'Left', '\x1b[1;5D': 'Ctrl+Left', '\x1b[1;5C': 'Ctrl+Right' };
const keyName = (c) => KEYS[c] || (/^\x1b./.test(c) ? 'Alt+' + c[1].toUpperCase() : c < ' ' ? 'Ctrl+' + String.fromCharCode(c.charCodeAt(0) + 64) : c);

/* ---- 1. like real bash ---- */
const F = JSON.parse(read('tests/fixtures/bash.json')), then = +new Date(2026, 11, 28, 12, 0, 0);
section('the same answers as real bash');
{
  const bad = []; let n = 0;
  for (const [pre, cd, run, out, rc, changed, gone] of F.lines) {
    if (only && !run.includes(only)) continue; n++;
    const sys = computer(F.base, then), sh = G.Sh.login(sys, 'robert', { tty: false }); sh.script = false; sys.mkdirp('/tmp/cur').mode = 0o777;
    if (cd) { const r = sh.walk(cd.replace(/^~/, '/home/robert')); sh.cwd = r.n; sh.vars.PWD = G.abspath(r.n); }
    if (pre) { const k = new G.Task(sys, sh.run(G.parse(pre, { script: true }), { i: new G.In(''), o: new G.Hole(), e: new G.Hole() }), { hidden: true }); k.step(); drain(sys, () => k.state !== 'Z', 30000); }
    sh.vars.PS1 = '$ '; sys.seen = ''; const T = new G.Term(sys, sh, sys.ui); T.io.i = new G.In(''); T.start(); let late = false;
    for (const l of run.split('\n')) { T.enter(l); if (!drain(sys, () => T.mode === 'busy', 30000)) late = true; if (late || T.mode === 'closed') break; }
    if (T.mode === 'prompt' && T.want.more) T.eof(); drain(sys, () => sys.tasks.some((x) => x.state === 'S'), 700);
    const want = Object.assign({}, F.base, changed); gone.forEach((g) => delete want[g]); const have = tree(sys), st = sh.over != null ? sh.over : sh.st, sort = (o) => o.split('\n').sort().join('\n');
    const files = [...new Set(Object.keys(want).concat(Object.keys(have)))].filter((p) => !/\.(gz|bz2|zip|tar|tgz)$/.test(p) && !(p in want && p in have && (typeof want[p] === 'number' ? typeof have[p] === 'string' : same(want[p], have[p]))));
    const words = tidy(out) === tidy(sys.seen || '') || /\b(find|unzip|zip|tar|grep -\w*r|ls -\w*[fU]|cp -\w*v|rm -\w*v|chmod -\w*v)/.test(run) && sort(tidy(out)) === sort(tidy(sys.seen || ''));
    if (sys.crash || late || !words || st !== rc || files.length) bad.push(JSON.stringify(run) + (pre ? ' after ' + JSON.stringify(pre) : '') + ': ' + (sys.crash || (late ? 'does not end' : '') || (!words ? 'bash says ' + JSON.stringify(tidy(out)).slice(0, 200) + ', we say ' + JSON.stringify(tidy(sys.seen || '')).slice(0, 200) : st !== rc ? 'exit code ' + rc + ', ours ' + st : 'files: ' + files.join(', '))));
  }
  ok(!bad.length, bad.length + ' of ' + n + ' lines differ:\n      ' + bad.slice(0, 12).join('\n      ')); if (!only) ok(n > 1000, 'there are many of them (' + n + ')');
}
section('the same keys, the same end');
{
  const bad = []; let n = 0;
  for (const [pre, keys, has, no, check] of F.typed) {
    if (only && !JSON.stringify(keys).includes(only)) continue; n++;
    const sys = computer(F.base, then), sh = G.Sh.login(sys, 'robert'); sh.vars.PS1 = 'READY$ '; if (pre) silent(sys, sh, pre);
    const T = new G.Term(sys, sh, sys.ui), ed = new G.Line(sys); sys.seen = ''; T.start(); let pfx = false;
    const look = () => { if (T.mode === 'key') sys.seen += '\n' + T.want.key.lines().join('\n').replace(/\x1b\[[\d;]*m/g, '') + '\n'; };
    for (const k of keys) {
      if (typeof k === 'number') { let ms = k * 1000; while (ms > 0) { const w = sys.tick(), d = Math.min(ms, w == null ? ms : Math.max(w, 1)); G.skew += d; ms -= d; } sys.tick(); look(); continue; }
      for (const c of k.match(/\x1b\[1;5[A-D]|\x1b\[[A-D]|\x1b[a-z.](?!\w)|\x1b(?=.|$)|[^]/g) || []) {
        if (c === '\x02' && T.inTmux) { pfx = true; continue; } if (pfx) { pfx = false; T.tmux(c); continue; } if (T.mode === 'key') { T.key(keyName(c)); look(); continue; }
        const r = ed.key(keyName(c), sh); if (ed.prompt) sys.show(ed.prompt + ed.text + '\n', 1); if (!r) continue;
        if (r.enter != null) { sys.show((T.want.prompt || '') + r.enter + '\n', 1); T.enter(r.enter); look(); } else if (r.intr) T.intr(); else if (r.stop) T.stop(); else if (r.eof) T.eof(); else if (r.list) sys.show(r.list.join('  ') + '\n', 1);
      }
    }
    if (T.want.prompt) sys.show(T.want.prompt, 1); const text = sys.seen || '', miss = has.filter((h) => !text.includes(h.replace(/^\n/, ''))).concat(no.filter((h) => text.includes(h)).map((h) => 'not ' + h));
    if (check && silent(sys, sh, check) !== 0) miss.push('the end is another one: ' + check.slice(0, 160)); if (sys.crash) miss.push(sys.crash);
    if (miss.length) bad.push(JSON.stringify(keys).slice(0, 160) + ': ' + miss.join('; '));
  }
  ok(!bad.length, bad.length + ' of ' + n + ' differ:\n      ' + bad.slice(0, 12).join('\n      '));
}

/* ---- 2. it stays in its box ---- */
section('the box');
if (!only) {
  const bad = []; parts.forEach((p) => { const src = read(p).replace(/\/\*[^]*?\*\/|\/\/ .*$/gm, ''); [/(^|[^.*\w])eval\s*\(/, /\bnew Function\b/, /\bfetch\s*\(/, /XMLHttpRequest|WebSocket|sendBeacon|importScripts/, /\bdocument\s*[.[]/, /localStorage|indexedDB/, /\brequire\s*\(|\bimport\s*\(/].forEach((re) => { const m = re.exec(src); if (m) bad.push(p + ': ' + m[0]); }); });
  ok(!bad.length, 'no eval, no network, no page, no storage in shell/*.js (' + bad.join(', ') + ')');
  const sys = computer(F.base), sh = G.Sh.login(sys, 'robert'), T = new G.Term(sys, sh, sys.ui); T.start();
  for (const l of ['while true; do :; done', 'yes', 'sleep 999999', 'tail -f welcome.txt', 'cat /dev/zero', 'f() { f; }; f', ':(){ :|:& };:', 'seq 1 999999999 | tail -n 1', 'find / -name "*" | xargs -n 1 echo | cat | sort | uniq']) {
    const t0 = Date.now(); T.enter(l); for (let i = 0; i < 3 && T.mode === 'busy'; i++) { const w = sys.tick(); G.skew += w || 0; }
    ok(Date.now() - t0 < 1500, JSON.stringify(l) + ' gives the page time to breathe (' + (Date.now() - t0) + ' ms)'); if (T.mode === 'busy') T.intr(); for (let i = 0; i < 50 && T.mode === 'busy'; i++) sys.tick(); ok(T.mode === 'prompt', 'and Ctrl+C brings the prompt back after ' + JSON.stringify(l));
    sys.tasks.filter((k) => k.state !== 'Z' && k !== T.shell).forEach((k) => { if (k.pid > 1000 && k.kill) k.kill(9); });
  }
  sys.seen = ''; T.enter('echo still here'); ok(/still here/.test(sys.seen), 'after all this the terminal still works');
  const s2 = computer(F.base), h2 = G.Sh.login(s2, 'robert'), T2 = new G.Term(s2, h2, s2.ui); T2.start(); for (const l of ['sudo rm -rf --no-preserve-root /', 'ls', 'cd ~', 'echo x > a.txt', 'cat /etc/passwd']) { T2.enter(l); drain(s2, () => T2.mode === 'busy', 5000); if (T2.mode === 'line') T2.enter('y'); }
  ok(!s2.crash, 'even a computer that has lost all its files does not stumble (' + s2.crash + ')');

  /* a check may try a script out: on a copy of the disk, and the real one never hears of it */
  const s3 = computer(F.base), h3 = G.Sh.login(s3, 'robert'), look = (t) => { let r; G.apart(s3, h3, () => { h3.cwd = s3.home; const b = new G.Buf(), k = new G.Task(s3, h3.fork().lines(t, { i: new G.In(''), o: b, e: new G.Hole() }), { hidden: true }); k.step(); r = [k.st, b.t]; }); return r; };
  silent(s3, h3, 'ln welcome.txt twin.txt; echo \'mkdir "$1"; echo hi > "$1/a.txt"; rm -r box; echo more >> welcome.txt\' > new.sh; cd library'); const t3 = JSON.stringify(tree(s3)), c3 = h3.cwd;
  ok(same(look('bash new.sh "big idea"; cat "big idea/a.txt"; tail -n 1 twin.txt; [ -d box ]'), [1, 'hi\nmore\n']), 'a script can be tried out on a copy of the disk, and hard links hold there, too');
  ok(JSON.stringify(tree(s3)) === t3 && h3.cwd === c3 && G.abspath(s3.home) === '/home/robert', 'and afterwards every file is as it was');
}

/* ---- 3. the examples in the explanations ---- */
section('the examples in the explanations');
if (!only) {
  const box = { window: {} }; vm.createContext(box); vm.runInContext(read('content.js'), box); const C = box.window.GREPPO, U = 'robert', fill = (o) => JSON.parse(JSON.stringify(o).replace(/\{you\}/g, U));
  const src = html.slice(html.indexOf('  function seed(){'), html.indexOf('  /* Two worlds.')), seed = new Function('D', 'F', 'NP', 'link', 'USER', src + ';return seed();'), bad = []; let n = 0;
  const day = (x) => tidy(x).replace(/\b\d{4}-\d\d-\d\d\b/g, 'a day');          // an archive with the date of today in its name is called differently tomorrow
  const soft = /\b(date|ps|top|uptime|free|df|history|shuf|RANDOM|ls -\w*l|stat|id|who|w|jobs|time|cal|ping|kill|sleep|journalctl|systemctl|dig|host|ip|ss|curl|cowsay|fortune|uname|du|locate|tail -f|nohup|\$!|\$\$|ssh|dmesg|last|lscpu|sha256sum|watch|env)\b|\/dev\/urandom/;
  for (const b of fill(C.blocks)) for (const l of b.lessons) {
    const a = fill(C.articles[l.id] || {}), sys = computer({}), s = seed(G.D, G.F, G.NP, (d) => d, U); G.keys(s.home).forEach((k) => G.put(sys.home, s.home.ch[k])); sys.cols = 80; sys.rows = 24; sys.near = { '192.168.1.7': G.computer({ user: U, host: 'lab', ip: '192.168.1.7', files: {} }) };
    const sh = G.Sh.login(sys, U), T = new G.Term(sys, sh, sys.ui); let text = ''; sys.ui.write = (x, fd, page, bare) => { text += (bare == null ? x : bare).replace(/\x1b\[[\d;?]*[A-Za-z]/g, ''); }; T.start();
    Object.entries(l.start || {}).forEach(([p, v]) => { const f = p.replace(/^~/, '/home/' + U); if (v === true) sys.mkdirp(f.replace(/\/$/, ''), sys.user(U)); else if (Array.isArray(v)) { sys.mkdirp(f.slice(0, f.lastIndexOf('/')), sys.user(U)); sys.write(f, v.length ? v.join('\n') + '\n' : '', sys.user(U)); } });
    for (const e of a.examples || []) {
      n++; text = ''; T.enter(e.cmd); drain(sys, () => T.mode === 'busy', 20000); if (T.mode === 'key') T.key('q'); if (T.mode === 'line') T.eof(); if (T.mode === 'prompt' && T.want.more) T.intr();
      if (e.out != null && !soft.test(e.cmd) && day(e.out) !== day(text) && !(e.out.includes('…') || /\.\.\.$/.test(e.out))) bad.push(l.id + ': ' + e.cmd + ' prints ' + JSON.stringify(tidy(text)).slice(0, 160) + ', the page says ' + JSON.stringify(tidy(e.out)).slice(0, 160)); if (sys.crash) { bad.push(l.id + ': ' + sys.crash); sys.crash = null; }
    }
  }
  ok(n > 100 && !bad.length, 'all ' + n + ' of them are true (' + bad.join('; ') + ')');
}

console.log(`\n${failures.length ? '❌' : '✅'} shell: ${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
