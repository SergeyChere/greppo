/*
 * Greppo's computer, part 3: doing what a line says.
 *
 * Every function that may have to wait (for a key, for the clock, for another
 * program) is a generator: it yields what it is waiting for and the computer goes on
 * when it is there.
 *   {line, prompt, sh}  a line from the keyboard (null: Ctrl+D)
 *   {key: app, until}   a key for a program that fills the screen (until: ms, then null)
 *   {sleep: ms}         time
 *   {wait: [tasks], fg} other programs (fg: they have the keyboard now)
 *
 * Sh is one shell: its folder, variables, functions, settings. Task is one running
 * program. Term is the window: it sends lines and keys to whoever has the keyboard.
 */
(function () {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis).GSH, NP = G.NP, E = G.E;
  class Sig { constructor(n) { this.sig = n; } }
  class Quit { constructor(c) { this.code = c; } }
  class Brk { constructor(n) { this.n = n; } }
  class Cont { constructor(n) { this.n = n; } }
  class Ret { constructor(c) { this.code = c; } }
  class Stop { constructor(c) { this.code = c; } }        // a mistake that ends the whole line (an unset variable with set -u, ${x:?})
  Object.assign(G, { Sig, Quit });
  const SIGS = G.SIGS = { HUP: 1, INT: 2, QUIT: 3, KILL: 9, USR1: 10, USR2: 12, PIPE: 13, ALRM: 14, TERM: 15, CONT: 18, STOP: 19, TSTP: 20 };
  const ENDS = { HUP: 'Hangup', INT: '', QUIT: 'Quit', KILL: 'Killed', TERM: 'Terminated', USR1: 'User defined signal 1', USR2: 'User defined signal 2', ALRM: 'Alarm clock' };

  /* ---- where words come from and where they go ---- */
  class In { constructor(t) { this.t = t || ''; this.p = 0; } *line() { if (this.p >= this.t.length) return null; const e = this.t.indexOf('\n', this.p), l = e < 0 ? this.t.slice(this.p) : this.t.slice(this.p, e + 1); this.p += l.length; return l; } *all() { const r = this.t.slice(this.p); this.p = this.t.length; return r; } }
  class Keys { constructor() { this.tty = true; } *line(o) { const l = yield Object.assign({ line: true }, o); return l == null ? null : l + '\n'; } *all() { let s = '', l; while ((l = yield* this.line()) != null) s += l; return s; } }
  class Buf { constructor() { this.t = ''; } w(x) { this.t += x; } }
  class Hole { w() {} }
  class Full { w() { throw new Stop(1); } }
  class ToFile { constructor(n) { this.n = n; } w(x) { if (!x) return; const n = this.n, old = n.text; n.text = old + x; } }
  class Screen { constructor(sys, fd) { this.sys = sys; this.fd = fd; this.tty = true; } w(x, look) { if (x || look) this.sys.show(x, this.fd, look, this.page); } }
  Object.assign(G, { In, Keys, Buf, Hole, ToFile, Screen });

  /* ---- running programs ---- */
  let steps = 0;
  class Task {
    constructor(sys, gen, o) { Object.assign(this, { sys, gen, state: 'R', st: 0, name: 'bash', cmd: '', uid: 1000, nice: 0, t0: G.now(), ppid: 1 }, o); this.pid = o && o.pid || ++sys.pid; sys.tasks.push(this); }
    step(v, err) { const was = this.sys.running; this.sys.running = this; try { this.go(v, err); } finally { this.sys.running = was; } }
    go(v, err) {
      let r;
      try { this.state = 'R'; r = err ? this.gen.throw(err) : this.gen.next(v); } catch (e) { return this.end(e); }
      for (;;) {
        if (r.done) return this.end(null, r.value | 0);
        const w = this.want = r.value;
        if (w.sleep != null) { this.state = 'S'; this.wake = G.now() + w.sleep; return; }
        if (w.line) { this.state = 'L'; return; }
        if (w.key) { this.state = 'K'; this.wake = w.until != null ? G.now() + w.until : null; return; }
        if (w.wait) { if (this.ready()) { try { this.state = 'R'; r = this.gen.next(); } catch (e) { return this.end(e); } continue; } this.state = 'W'; return; }
        throw new Error('unknown wait');
      }
    }
    ready() { return this.want.wait.every((t) => t.state === 'Z' || t.state === 'T' && this.want.fg); }
    end(e, st) {
      this.state = 'Z'; this.st = st || 0;
      if (e) {
        if (e instanceof Sig) { this.sig = e.sig; this.st = 128 + SIGS[e.sig]; }
        else if (e instanceof Quit || e instanceof Ret || e instanceof Stop) this.st = e.code;
        else if (e instanceof Brk || e instanceof Cont) this.st = 0;
        else { this.st = 1; (this.sys.trouble || ((x) => { throw x; }))(e); }
      }
      const i = this.sys.tasks.indexOf(this); if (i >= 0) this.sys.tasks.splice(i, 1);
      if (this.done) this.done(this);
      this.sys.nudge();
    }
  }
  G.Task = Task;
  Object.assign(G.Sys.prototype, {
    spawn(gen, o) { const t = new Task(this, gen, o || {}); t.step(); return t; },
    nudge() { for (const t of this.tasks.slice()) if (t.state === 'W' && t.ready()) t.step(); },
    /* wake the sleepers whose time has come; returns how many ms the next one still sleeps (or null) */
    tick() {
      let next = null;
      for (const t of this.tasks.slice()) if ((t.state === 'S' || t.state === 'K' && t.wake != null) && t.wake <= G.now()) t.step(t.state === 'K' ? null : undefined);
      for (const t of this.tasks) if (t.state === 'S' || t.state === 'K' && t.wake != null) { const d = Math.max(0, t.wake - G.now()); if (next == null || d < next) next = d; }
      return next;
    },
    /* a signal for a running program: does it end, stop, go on? */
    signal(t, s) {
      if (t.state === 'Z') return;
      if (s === 'STOP' || s === 'TSTP') { if (t.state !== 'T') { t.was = t.state; t.left = t.state === 'S' ? Math.max(0, t.wake - G.now()) : 0; t.state = 'T'; if (t.sysid) return; this.nudge(); } return; }
      if (s === 'CONT') { if (t.state === 'T') { t.state = t.was; if (t.was === 'S') t.wake = G.now() + t.left; } return; }
      if (t.deaf && t.deaf.includes(s) && s !== 'KILL') return;
      if (t.state === 'T') t.state = t.was;
      if (t.state === 'W' && t.want.wait) t.want.wait.forEach((k) => { if (k !== t && t.want.fg) this.signal(k, s); });
      if (t.state !== 'Z') { if (s === 'KILL') { try { t.gen.return(); } catch (e) { /* it is gone */ } t.end(new Sig('KILL')); } else t.step(undefined, new Sig(s)); }
    },
    show(x, fd, look, page) { this.seen = (this.seen || '') + x; if (this.ui) this.ui.write(look == null ? x : look, fd, page, x); },
    /* the people's and the system's programs, as ps sees them */
    procs() {
      const own = []; this.tasks.forEach((t) => { if (!t.hidden) own.push(t); (t.mates || []).forEach((m, i) => { if (m) own.push(Object.assign({ pid: t.pid + i, ppid: t.ppid, uid: t.uid, state: 'S', nice: 0, t0: t.t0, bg: t.bg }, m)); }); });
      const list = own.map((t) => ({ pid: t.pid, ppid: t.ppid, uid: t.uid, tty: 'pts/0', stat: t.state === 'T' ? 'T' : (t === this.running ? 'R' : 'S') + (t.nice > 0 ? 'N' : t.nice < 0 ? '<' : '') + (t.bg ? '' : '+'), cmd: t.cmd || t.name, name: t.name, t0: t.t0, nice: t.nice, cpu: 0, mem: 0.1, task: t.gen ? t : null }));
      return this.daemons.filter((d) => !d.off).map((d) => Object.assign({ ppid: 1, tty: '?', stat: 'Ss', nice: 0, cpu: 0, mem: 0.2, t0: this.boot, name: d.cmd.split(' ')[0].split('/').pop() }, d)).concat(list).sort((a, b) => a.pid - b.pid);
    }
  });

  /* ---- sums: $(( )) (( )) let ---- */
  const LEV = { ',': 1, '||': 4, '&&': 5, '|': 6, '^': 7, '&': 8, '==': 9, '!=': 9, '<': 10, '<=': 10, '>': 10, '>=': 10, '<<': 11, '>>': 11, '+': 12, '-': 12, '*': 13, '/': 13, '%': 13, '**': 14 };
  const SET = ['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '|=', '^='];
  G.calc = (src, env, depth) => {
    const s = String(src).trim(), T = []; let k = 0;
    const no = (tok, why) => { throw new G.Bad(`${s}: ${why || 'syntax error: operand expected'} (error token is "${tok}")`); };
    const re = /\s*(?:(0[xX][0-9a-fA-F]+|\d+#\w+|\d+)|([A-Za-z_]\w*)(?:\[([^\]]*)\])?|(\*\*|\+\+|--|<<=|>>=|<<|>>|<=|>=|==|!=|&&|\|\||[-+*\/%&|^]=|[-+*\/%&|^~!<>()?:=,]))/y;
    while (re.lastIndex < s.length) { const at = re.lastIndex, m = re.exec(s); if (!m) { const rest = s.slice(at).trim(); if (!rest) break; no(rest, T.length && /^[.\d]/.test(rest) || /^\./.test(rest) ? 'syntax error: invalid arithmetic operator' : undefined); } T.push({ num: m[1], name: m[2], idx: m[3], op: m[4], at }); }
    if (!T.length) return 0;
    const rest = () => s.slice(T[Math.min(k, T.length - 1)].at).trim();
    const get = (t) => { const v = String(env.get(t.name, t.idx) == null ? '' : env.get(t.name, t.idx)).trim(); if (/^-?\d+$/.test(v) && !/^-?0\d/.test(v)) return +v; if (v === '') return 0; if ((depth || 0) > 8) no(v, 'expression recursion level exceeded'); return G.calc(v, env, (depth || 0) + 1); };
    const num = (x) => { if (x.includes('#')) { const [b, d] = x.split('#'); return parseInt(d, +b); } if (/^0[xX]/.test(x)) return parseInt(x, 16); if (/^0\d/.test(x)) { if (/[89]/.test(x)) no(x, 'value too great for base'); return parseInt(x, 8); } return +x; };
    const op2 = (o, a, b) => {
      switch (o) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '**': return a ** b; case '/': case '%': if (b === 0) no(rest0, 'division by 0'); return o === '/' ? Math.trunc(a / b) : a % b;
        case '<': return +(a < b); case '<=': return +(a <= b); case '>': return +(a > b); case '>=': return +(a >= b); case '==': return +(a === b); case '!=': return +(a !== b);
        case '<<': return a << b; case '>>': return a >> b; case '&': return a & b; case '|': return a | b; case '^': return a ^ b; case ',': return b; } return 0;
    };
    let rest0 = '0';
    function atom() {
      const t = T[k++]; if (!t) no(s.slice(-1));
      if (t.num != null) { const v = num(t.num); return () => v; }
      if (t.name) {
        const n = T[k];
        if (n && (n.op === '++' || n.op === '--')) { k++; return () => { const v = get(t); env.set(t.name, v + (n.op === '++' ? 1 : -1), t.idx); return v; }; }
        if (n && SET.includes(n.op)) { k++; const r = expr(2); return () => { const v = n.op === '=' ? r() : op2(n.op.slice(0, -1), get(t), r()); env.set(t.name, v, t.idx); return v; }; }
        return () => get(t);
      }
      if (t.op === '(') { const r = expr(0); if (!T[k] || T[k].op !== ')') no(rest(), "missing `)'"); k++; return r; }
      if (t.op === '-') { const r = expr(15); return () => -r(); } if (t.op === '+') return expr(15);
      if (t.op === '!') { const r = expr(15); return () => +!r(); } if (t.op === '~') { const r = expr(15); return () => ~r(); }
      if (t.op === '++' || t.op === '--') { const v = T[k++]; if (!v || !v.name) no(rest()); return () => { const x = get(v) + (t.op === '++' ? 1 : -1); env.set(v.name, x, v.idx); return x; }; }
      k--; return no(rest());
    }
    function expr(lv) {
      let a = atom();
      for (;;) {
        const t = T[k]; if (!t) return a; const o = t.op;
        if (!o) no(rest(), 'syntax error in expression');
        if (o === '?' && lv <= 3) { k++; const x = expr(3), b = a; if (!T[k] || T[k].op !== ':') no(rest(), "`:' expected for conditional expression"); k++; const y = expr(3); a = () => b() ? x() : y(); continue; }
        const L = LEV[o]; if (!L || L < lv || L === lv && o !== '**' && lv > 0) return a;
        k++; const b = expr(L === 14 ? 14 : L), l = a, r0 = s.slice(t.at).replace(/^\s*[^\s\w]+\s*/, '');
        a = o === '&&' ? () => +(l() && b() ? 1 : 0) : o === '||' ? () => +(l() || b() ? 1 : 0) : () => { const x = l(), y = b(); rest0 = r0; return op2(o, x, y); };
      }
    }
    const f = expr(0); if (k < T.length) no(rest(), 'syntax error in expression');
    const v = f(); return Object.is(v, -0) ? 0 : v;
  };

  /* ---- patterns with stars: *.txt [ab]? ---- segs: [{s, g}], g: stars are alive in this piece ---- */
  const POSIX = G.POSIX = { alpha: 'a-zA-Z', digit: '0-9', alnum: 'a-zA-Z0-9', upper: 'A-Z', lower: 'a-z', space: ' \\t\\n\\r\\f\\v', blank: ' \\t', punct: '!-\\/:-@\\[-`{-~', xdigit: '0-9A-Fa-f', word: 'a-zA-Z0-9_' };
  const esc = G.reEsc = (s) => s.replace(/[\\^$.*+?()[\]{}|\/-]/g, '\\$&');
  G.starRe = (segs, short) => {
    let r = '';
    for (const { s, g } of segs) {
      if (!g) { r += esc(s); continue; }
      for (let k = 0; k < s.length; k++) {
        const c = s[k];
        if (c === '*') { while (s[k + 1] === '*') k++; r += short ? '[^]*?' : '[^]*'; }
        else if (c === '?') r += '[^]';
        else if (c === '[') { const m = /^\[([!^]?)(\]?(?:\[:\w+:\]|[^\]])*)\]/.exec(s.slice(k)); if (!m) { r += '\\['; continue; } r += '[' + (m[1] ? '^' : '') + m[2].replace(/\[:(\w+):\]|[\\\]\[^]/g, (x, n) => n ? POSIX[n] || '' : '\\' + x) + ']'; k += m[0].length - 1; }
        else r += esc(c);
      }
    }
    return r;
  };
  const alive = (f) => f.some((x) => x.g && /[*?[]/.test(x.s));

  /* {a,b} and {1..5}: one word becomes several. Works on the parts of a word, quoted pieces stay whole. */
  function braces(parts) {
    if (!parts.some((p) => p.k === 'L' && p.s.includes('{'))) return [parts];
    const A = []; parts.forEach((p) => { if (p.k === 'L') for (const c of p.s) A.push(c); else A.push(p); });
    const join = (a) => { const o = []; let s = ''; a.forEach((x) => { if (typeof x === 'string') s += x; else { if (s) o.push({ k: 'L', s }); s = ''; o.push(x); } }); if (s) o.push({ k: 'L', s }); return o; };
    function go(a) {
      for (let i = 0; i < a.length; i++) {
        if (a[i] !== '{') continue;
        let d = 0, j = i, cut = [i];
        for (; j < a.length; j++) { if (a[j] === '{') d++; else if (a[j] === '}') { if (!--d) break; } else if (a[j] === ',' && d === 1) cut.push(j); }
        if (j >= a.length) continue;
        const pre = a.slice(0, i), post = a.slice(j + 1), inner = a.slice(i + 1, j); let alts = null;
        if (cut.length > 1) { cut.push(j); alts = cut.slice(0, -1).map((c, n) => a.slice(c + 1, cut[n + 1])).reduce((o, x) => o.concat(go(x)), []); }
        else if (inner.every((x) => typeof x === 'string')) {
          const t = inner.join(''); let m;
          if ((m = /^(-?\d+)\.\.(-?\d+)(?:\.\.(-?\d+))?$/.exec(t))) { const x = +m[1], y = +m[2], st = Math.max(1, Math.abs(+m[3] || 1)), w = /^-?0\d/.test(m[1]) || /^-?0\d/.test(m[2]) ? Math.max(m[1].length, m[2].length) : 0; alts = []; for (let n = x; x <= y ? n <= y : n >= y; n += x <= y ? st : -st) { alts.push([...(w ? (n < 0 ? '-' : '') + String(Math.abs(n)).padStart(w - (n < 0), '0') : String(n))]); if (alts.length > 20000) break; } }
          else if ((m = /^([a-zA-Z])\.\.([a-zA-Z])(?:\.\.(\d+))?$/.exec(t))) { const x = m[1].charCodeAt(0), y = m[2].charCodeAt(0), st = Math.max(1, +m[3] || 1); alts = []; for (let n = x; x <= y ? n <= y : n >= y; n += x <= y ? st : -st) alts.push([String.fromCharCode(n)]); }
        }
        if (!alts) continue;
        const R = go(post); return alts.reduce((o, x) => o.concat(R.map((r) => pre.concat(x, r))), []);
      }
      return [a];
    }
    return go(A).map(join);
  }

  const Q = G.quote = (s) => s === '' ? "''" : /^[\w@%+=:,./-]+$/.test(s) ? s : "'" + s.replace(/'/g, "'\\''") + "'";
  const KEYWORDS = ['if', 'then', 'else', 'elif', 'fi', 'case', 'esac', 'for', 'while', 'until', 'do', 'done', 'in', 'function', 'time', '{', '}', '!', '[[', ']]'];

  /* ---- one shell ---- */
  /* the words of a command as far as they are known before it runs */
  const words0 = (c) => { if (c.k !== 'cmd' || !c.words || !c.words.length) return null; const w = c.words.map((x) => (x.parts || []).map((p) => p.s || '').join('')); return { name: w[0].split('/').pop(), cmd: w.join(' ') }; };
  class Sh {
    constructor(sys, o) {
      Object.assign(this, { sys, uid: 1000, vars: NP(), exp: new Set(), ro: new Set(), funcs: NP(), alias: NP(), opts: { nullglob: false }, cwd: sys.root, umask: 0o022, pos: [], name: 'bash', st: 0, jobs: [], scopes: [], traps: NP(), line: 0, tty: false, script: false, depth: 0, bgpid: '', fn: [], sec0: G.now() }, o);
      if (!this.pid) this.pid = ++sys.pid;
    }
    get user() { return this.sys.user(this.uid) || { name: String(this.uid), uid: this.uid, gid: this.uid, home: '/' }; }
    /* a new shell for a person: login */
    static login(sys, name, o) {
      const u = sys.user(name), sh = new Sh(sys, Object.assign({ uid: u.uid, tty: true }, o)), env = { HOME: u.home, USER: u.name, LOGNAME: u.name, SHELL: u.shell, PATH: u.uid === 0 ? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' : '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/usr/games', LANG: 'en_US.UTF-8', TERM: 'xterm-256color', SHLVL: '1' };
      for (const k in env) { if (!(k in sh.vars)) sh.vars[k] = env[k]; sh.exp.add(k); }
      sh.cwd = sys.at(u.home) || sys.root; sh.vars.PWD = G.abspath(sh.cwd); sh.exp.add('PWD');
      if (!('PS1' in sh.vars)) sh.vars.PS1 = '\\u@\\h:\\w\\$ ';
      return sh;
    }
    fork(o) {
      const c = new Sh(this.sys, Object.assign({ uid: this.uid, exp: new Set(this.exp), ro: new Set(this.ro), opts: Object.assign({}, this.opts), cwd: this.cwd, umask: this.umask, pos: this.pos.slice(), name: this.name, st: this.st, line: this.line, script: this.script, depth: this.depth + 1, pid: this.pid, fn: this.fn.slice(), src: this.src, bgpid: this.bgpid, sec0: this.sec0, jobs: this.jobs.slice() }, o));
      for (const k in this.vars) c.vars[k] = Array.isArray(this.vars[k]) ? this.vars[k].slice() : this.vars[k];
      Object.assign(c.funcs, this.funcs); Object.assign(c.alias, this.alias); return c;
    }
    env() { const e = NP(); for (const k of this.exp) if (k in this.vars) e[k] = Array.isArray(this.vars[k]) ? this.vars[k][0] || '' : this.vars[k]; return e; }
    say(io, t) { io.e.w((this.script ? `${this.name}: line ${this.line}: ` : 'bash: ') + t + '\n'); }
    /* a path as this person sees it, from the folder he stands in */
    walk(p, o) { return this.sys.walk(p, this.cwd, this.user, o); }
    can(n, bit) { return this.sys.can(this.user, n, bit); }
    /* read a file: {text} or {err} */
    read(p) {
      const r = this.walk(p); if (!r.n) return { err: r.err };
      const n = r.n; if (n.t === 'd') return { err: E.dir, n };
      if (!this.can(n, 4)) return { err: E.perm, n };
      if (n.t === 'c') return { text: n.dev === 'zero' ? '\0'.repeat(4096) : n.dev === 'random' ? G.noise(4096) : n.dev === 'stdin' ? '' : '', n, dev: n.dev };
      return { text: n.text, n };
    }
    /* make a new file or folder here: {dir, name} or {err} */
    spot(p) {
      const r = this.walk(p.replace(/(.)\/+$/, '$1')); if (r.n) return { n: r.n, dir: r.dir, name: r.name };
      if (!r.dir) return { err: r.err }; if (!this.can(r.dir, 2) || !this.can(r.dir, 1)) return { err: E.perm };
      return { dir: r.dir, name: r.name };
    }
    add(dir, node) { node.uid = this.uid; node.gid = this.user.gid; return G.put(dir, node); }
    newFile(dir, name, text) { const n = G.F(name, text || '', 0o666 & ~this.umask); if (text) n.text = text; return this.add(dir, n); }
    newDir(dir, name) { return this.add(dir, G.D(name, {}, 0o777 & ~this.umask)); }

    /* ---- variables ---- */
    get(name) {
      switch (name) {
        case '?': return String(this.st); case '$': return String(this.pid); case '!': return String(this.bgpid); case '#': return String(this.pos.length); case '0': return this.name;
        case '-': return 'himBHs'; case 'RANDOM': return String(Math.floor((G.rnd || Math.random)() * 32768)); case 'SECONDS': return String(Math.floor((G.now() - this.sec0) / 1000)); case 'LINENO': return String(this.line);
        case 'HOSTNAME': return this.vars.HOSTNAME || this.sys.host; case 'UID': case 'EUID': return String(this.uid); case 'BASH_VERSION': return '5.2.21(1)-release'; case 'BASH': return '/bin/bash'; case 'EPOCHSECONDS': return String(Math.floor(G.now() / 1000)); case 'COLUMNS': return String(this.sys.cols || 80); case 'PPID': return '1'; case 'OSTYPE': return 'linux-gnu';
      }
      if (/^\d+$/.test(name)) return this.pos[+name - 1];
      const v = this.vars[name]; return Array.isArray(v) ? v[0] : v;
    }
    set(name, v, io, idx) {
      if (name === 'SECONDS') { this.sec0 = G.now() - (+v || 0) * 1000; return; }
      if (this.ro.has(name)) { this.say(io || { e: new Hole() }, name + ': readonly variable'); throw new Stop(1); }
      if (idx != null) { let a = this.vars[name]; if (!Array.isArray(a)) a = this.vars[name] = a == null ? [] : [a]; if (idx < 0) idx += a.length; a[idx] = String(v); return; }
      if (Array.isArray(this.vars[name]) && !Array.isArray(v)) this.vars[name][0] = v; else this.vars[name] = v;
    }
    calcEnv(io) { return { get: (n, i) => i == null ? this.get(n) : (Array.isArray(this.vars[n]) ? this.vars[n][G.calc(i, this.calcEnv(io))] : i === '0' ? this.vars[n] : undefined), set: (n, v, i) => this.set(n, String(v), io, i == null ? null : G.calc(i, this.calcEnv(io))) }; }
    *num(parts, io) { const t = (yield* this.text(parts, io)); return G.calc(t, this.calcEnv(io)); }

    /* ---- from the parts of a word to text ---- */
    *text(parts, io) { let s = ''; for (const f of yield* this.pieces(parts, false, io)) s += (s ? ' ' : '') + f.map((x) => x.s).join(''); return s; }
    *one(w, io) { return yield* this.text(this.tilde(w.parts, w.asg), io); }
    *segs(parts, io) { return (yield* this.pieces(parts, false, io)).reduce((o, f) => o.concat(o.length ? [{ s: ' ', g: false }] : [], f), []); }
    home(name) { if (!name) return this.vars.HOME != null ? String(this.vars.HOME) : this.user.home; const u = this.sys.user(name); return u ? u.home : null; }
    tilde(parts, asg) {
      const f = (s, first) => s.replace(asg ? /(^|:)~([\w-]*)(?=\/|:|$)/g : /^()~([\w-]*)(?=\/|$)/, (m, a, n, at) => { if (at === 0 && !first && !a) return m; const h = this.home(n); return h == null ? m : a + h; });
      return parts.map((p, i) => p.k === 'L' && p.s.includes('~') && (i === 0 || asg) && !(i + 1 < parts.length && i === 0 && /^~[\w-]*$/.test(p.s) && parts[1].k === 'Q') ? { k: 'L', s: f(p.s, i === 0) } : p);
    }
    /* what one $... stands for: a text, or a list ("$@", "${pets[@]}") */
    *value(p, io) {
      if (p.k === 'C') return (yield* this.catch(p.body, io)).replace(/\n+$/, '');
      if (p.k === 'A') return String(yield* this.num(p.x, io));
      if (p.k === 'P') return yield* this.proc(p, io);
      let name = p.name, list = null, v;
      if (p.ind) { name = this.get(name) || ''; }
      if (p.keys) { const a = this.vars[name]; return Array.isArray(a) ? Object.keys(a) : a == null ? [] : ['0']; }
      if (name === '@' || name === '*') list = this.pos;
      else if (p.idx === '@' || p.idx === '*') { const a = this.vars[name]; list = Array.isArray(a) ? a.filter((x) => x != null) : a == null ? [] : [a]; }
      else if (p.idx) { const a = this.vars[name]; let i = yield* this.num(p.idx, io); if (Array.isArray(a)) { if (i < 0) i += a.length; v = a[i]; } else v = i === 0 ? a : undefined; }
      else v = this.get(name);
      if (p.len) return String(list ? list.length : [...(v || '')].length);
      if (list && !p.op && (name === '*' || p.idx === '*') && p.q) { const s = this.vars.IFS; return list.join(s == null ? ' ' : s[0] || ''); }
      if (!p.op) { if (list) return list.slice(); if (v == null) { if (this.opts.nounset && !/^[@*]$/.test(name)) { this.say(io, name + ': unbound variable'); throw new Stop(1); } return ''; } return v; }
      const o = p.op, none = list ? !list.length : v == null || o[0] === ':' && v === '';
      if (/^:?[-=+?]$/.test(o)) {
        const k = o.slice(-1);
        if (k === '+') return none ? '' : yield* this.text(p.arg, io);
        if (!none) return list ? list.slice() : v;
        const t = yield* this.text(this.tilde(p.arg), io);
        if (k === '=') this.set(name, t, io);
        if (k === '?') { this.say(io, name + ': ' + (t || 'parameter null or not set')); throw new Stop(this.script ? 1 : 1); }
        return t;
      }
      if (v == null && !list) { if (this.opts.nounset) { this.say(io, name + ': unbound variable'); throw new Stop(1); } v = ''; }
      let f;
      if (o === 'sub') {
        const a = yield* this.num(p.off, io), n = p.n ? yield* this.num(p.n, io) : null;
        if (list) { const L = name === '@' || name === '*' ? [this.name].concat(list) : list, from = a < 0 ? L.length + a : a; return L.slice(from === 0 && (name === '@' || name === '*') ? 1 : from, n == null ? undefined : from + n); }
        const c = [...v], from = a < 0 ? Math.max(0, c.length + a) : a; return c.slice(from, n == null ? undefined : n < 0 ? c.length + n : from + n).join('');
      }
      const pat = p.arg ? yield* this.segs(p.arg, io) : [];
      if (o[0] === '#') { const re = new RegExp('^(?:' + G.starRe(pat, o === '#') + ')'); f = (x) => x.replace(re, ''); }
      else if (o[0] === '%') { const re = new RegExp('^(?:' + G.starRe(pat) + ')$'); f = (x) => { if (o === '%') { for (let k = x.length; k >= 0; k--) if (re.test(x.slice(k))) return x.slice(0, k); } else for (let k = 0; k <= x.length; k++) if (re.test(x.slice(k))) return x.slice(0, k); return x; }; }
      else if (o[0] === '/') { const rep = yield* this.text(p.rep, io), b = G.starRe(pat), re = new RegExp(o === '/#' ? '^(?:' + b + ')' : o === '/%' ? '(?:' + b + ')$' : b, o === '//' ? 'g' : ''); f = (x) => pat.length ? x.replace(re, () => rep) : x; }
      else if (o === '^^' || o === '@U') f = (x) => x.toUpperCase(); else if (o === ',,' || o === '@L') f = (x) => x.toLowerCase();
      else if (o === '^' || o === '@u') f = (x) => x.slice(0, 1).toUpperCase() + x.slice(1); else if (o === ',') f = (x) => x.slice(0, 1).toLowerCase() + x.slice(1);
      else f = (x) => o === '@Q' ? "'" + x + "'" : x;
      return list ? list.map(f) : f(v);
    }
    /* the pieces of a word: fields of {s, g}. split: $names fall apart at blanks */
    *pieces(parts, split, io) {
      const out = []; let cur = null;
      const add = (s, g) => { (cur || (cur = [])).push({ s, g }); }, end = () => { if (cur) { out.push(cur); cur = null; } };
      const ifs = this.vars.IFS == null ? ' \t\n' : String(this.vars.IFS);
      const spread = (v) => {
        if (v === '') return; if (ifs === '') { add(v, true); return; }
        const ws = [...ifs].filter((c) => /\s/.test(c)).map(esc).join(''), ot = [...ifs].filter((c) => !/\s/.test(c)).map(esc).join('');
        const W = ws ? '[' + ws + ']' : '(?!)', re = new RegExp(ot ? `${W}*[${ot}]${W}*|${W}+` : `${W}+`, 'g'); let at = 0, m;
        while ((m = re.exec(v))) { const t = v.slice(at, m.index); if (t || m[0].trim() && at !== 0 || m[0].trim()) add(t, true); if (t || cur) end(); at = m.index + m[0].length; if (!m[0].length) re.lastIndex++; }
        if (at < v.length) add(v.slice(at), true);
      };
      const real = parts.filter((p) => !(p.k === 'Q' && p.s === '')); if (real.length === 1 && real[0].k === 'V' && real[0].q && (real[0].name === '@' || real[0].idx === '@') && !real[0].len) { const v = yield* this.value(real[0], io); if (Array.isArray(v)) return v.map((s) => [{ s, g: false }]); }
      for (const p of parts) {
        if (p.k === 'L') add(p.s, true); else if (p.k === 'Q') add(p.s, false);
        else {
          const v = yield* this.value(p, io);
          if (Array.isArray(v)) v.forEach((x, i) => { if (i) { if (split || p.q) end(); else add(' ', false); } if (p.q || !split) add(x, false); else spread(x); });
          else if (p.q || !split) add(v, !p.q); else spread(v);
        }
      }
      end(); return out;
    }
    *fields(words, io) {
      const out = [];
      for (const w of words) {
        if (w.asg) { const a = w.asg; if (a.arr) { out.push({ arr: a }); continue; } out.push(a.name + (a.app ? '+' : '') + '=' + (yield* this.one({ parts: a.w.parts, asg: true }, io))); continue; }
        for (const b of braces(w.parts)) for (const f of yield* this.pieces(this.tilde(b), true, io)) {
          if (!this.opts.noglob && alive(f)) { const hit = this.glob(f); if (hit.length) { out.push(...hit); continue; } if (this.opts.nullglob) continue; }
          out.push(f.map((x) => x.s).join(''));
        }
      }
      return out;
    }
    /* *.txt: every name that fits, in order */
    glob(f) {
      const comps = [[]]; let abs = false, tail = false;
      f.forEach((x) => { const q = x.s.split('/'); q.forEach((t, i) => { if (i) comps.push([]); if (t) comps[comps.length - 1].push({ s: t, g: x.g }); }); });
      if (!comps[0].length && comps.length > 1) { abs = true; comps.shift(); }
      if (!comps[comps.length - 1].length) { tail = true; comps.pop(); }
      let hits = [{ p: abs ? '/' : '', n: abs ? this.sys.root : this.cwd }];
      comps.forEach((c, i) => {
        const last = i === comps.length - 1, next = [];
        if (!c.length) return;
        hits.forEach((h) => {
          const d = h.n && h.n.t === 'l' ? this.sys.walk(G.abspath(h.n), this.sys.root).n : h.n;
          if (!d || d.t !== 'd') return;
          if (!alive(c)) { const s = c.map((x) => x.s).join(''), r = this.sys.walk(s, d, this.user, { stay: last && !tail }); if (r.n) next.push({ p: h.p + s + (last && !tail ? '' : '/'), n: r.n }); return; }
          if (!this.can(d, 4)) return;
          if (this.opts.globstar && c.length === 1 && c[0].s === '**') { const rec = (n, p) => { next.push({ p, n }); G.keys(n).forEach((k) => { const x = n.ch[k]; if (k[0] !== '.') { if (x.t === 'd') rec(x, p + k + '/'); else if (last) next.push({ p: p + k, n: x }); } }); }; rec(d, h.p); if (last) next.shift(); return; }
          const re = new RegExp('^(?:' + G.starRe(c) + ')$', this.opts.nocaseglob ? 'i' : ''), dot = this.opts.dotglob || c[0].s[0] === '.';
          G.keys(d).forEach((k) => { if ((k[0] !== '.' || dot) && re.test(k)) next.push({ p: h.p + k + (last && !tail ? '' : '/'), n: d.ch[k] }); });
          if (c[0].s[0] === '.' && c[0].g) ['.', '..'].forEach((k) => { if (re.test(k)) next.push({ p: h.p + k + (last && !tail ? '' : '/'), n: d }); });
        });
        hits = next;
      });
      if (tail) hits = hits.filter((h) => h.n && (h.n.t === 'd' || h.n.t === 'l'));
      return hits.map((h) => h.p).sort();
    }
    /* $(command): run it in a shell of its own and keep what it prints */
    *catch(body, io) { const b = new Buf(), c = this.fork({ cap: true }); try { this.st = yield* c.run(body, { i: io.i, o: b, e: io.e }); } catch (e) { if (e instanceof Quit || e instanceof Stop) this.st = e.code; else throw e; } return b.t; }
    /* <(command): its words behind a made-up file name */
    *proc(p, io) {
      const n = G.F(String(63 - (this.sys.fds = ((this.sys.fds || 0) + 1) % 40)), ''), d = this.sys.mkdirp('/dev/fd'); if (p.dir === '<') n.text = yield* this.catch(p.body, io); G.put(d, n); n.uid = this.uid; n.tmp = true;
      if (p.dir === '>') { (this.after = this.after || []).push(() => ({ body: p.body, t: n.text })); }
      return '/dev/fd/' + n.name;
    }

    /* ---- arrows ---- the files are opened before the command starts ---- */
    *redirect(R, io) {
      io = { i: io.i, o: io.o, e: io.e, x: io.x };
      for (const r of R || []) {
        const op = r.op; let to;
        if (op === '<<') { io.i = new In(yield* this.text(r.here, io)); continue; }
        if (op === '<<<') { io.i = new In((yield* this.text(this.tilde(r.w.parts), io)) + '\n'); continue; }
        const f = yield* this.fields([r.w], io);
        if (f.length !== 1) { this.say(io, r.w.src + ': ambiguous redirect'); return null; }
        const p = f[0];
        if (op === '>&' || op === '<&') { if (p === '1') to = io.o; else if (p === '2') to = io.e; else if (p === '-') to = new Hole(); else if (/^\d+$/.test(p)) { this.say(io, p + ': Bad file descriptor'); return null; } if (to) { if (r.fd === 2) io.e = to; else if (r.fd === 1) io.o = to; continue; } }
        if (op === '<' || op === '<>') { const x = this.read(p); if (x.err) { this.say(io, p + ': ' + x.err); return null; } io.i = x.dev === 'tty' ? new Keys() : x.dev ? Object.assign(new In(x.text), { dev: x.dev }) : Object.assign(new In(x.text), { file: true }); io.from = { path: p, n: x.n }; continue; }
        const add = op === '>>' || op === '&>>', x = this.walk(p); let n = x.n; const was = n && n.t === 'f' ? n.text : null;
        if (n && n.t === 'd') { this.say(io, p + ': ' + E.dir); return null; }
        if (n && !this.can(n, 2) || !n && x.dir && !(this.can(x.dir, 2) && this.can(x.dir, 1))) { this.say(io, p + ': ' + E.perm); return null; }
        if (!n && !x.dir) { this.say(io, p + ': ' + x.err); return null; }
        if (n && n.t === 'f' && op === '>' && this.opts.noclobber) { this.say(io, p + ': cannot overwrite existing file'); return null; }
        if (n && n.t === 'c') to = n.dev === 'null' || n.dev === 'zero' || n.dev === 'random' ? new Hole() : n.dev === 'full' ? new Full() : n.dev === 'stderr' ? io.e : n.dev === 'stdout' ? io.o : new Screen(this.sys, 1);
        else { if (!n) n = this.newFile(x.dir, x.name); if (!add) n.text = ''; else n.text = n.text; to = new ToFile(n); (io.w = io.w || []).push({ path: p, node: n, abs: G.abspath(n), how: add ? '>>' : op === '&>' || op === '>&' ? '>' : op, fd: r.fd, was }); }
        if (op[0] === '&' || op === '>&') { io.o = io.e = to; } else if (r.fd === 2) io.e = to; else io.o = to;
      }
      return io;
    }

    /* ---- doing ---- */
    *run(n, io, cond) {
      if (++steps % 3000 === 0) yield { sleep: 0 };                    // a loop without an end must not freeze the page
      switch (n.k) {
        case 'seq': for (const it of n.items) { if (it.bg) this.bg(it, io); else this.st = yield* this.run(it.n, io, cond); } return n.items.length ? this.st : 0;
        case 'and': { const a = yield* this.run(n.a, io, true); this.st = a; return a ? a : yield* this.run(n.b, io, cond); }
        case 'or': { const a = yield* this.run(n.a, io, true); this.st = a; return a ? yield* this.run(n.b, io, cond) : a; }
        case 'cmd': return yield* this.simple(n, io, cond);
        case 'pipe': return this.fail(yield* this.pipe(n, io, cond || n.neg), cond || n.neg);
        case 'func': this.funcs[n.name] = n; return 0;
      }
      this.line = n.line || this.line;
      const x = n.redirs && n.redirs.length ? yield* this.redirect(n.redirs, io) : io; if (!x) return this.fail(1, cond);
      switch (n.k) {
        case 'grp': return yield* this.run(n.body, x, cond);
        case 'sub': { const c = this.fork(); let st; try { st = yield* c.run(n.body, x, cond); } catch (e) { if (e instanceof Quit || e instanceof Stop) st = e.code; else throw e; } yield* c.bye(x); return this.fail(st, cond); }
        case 'if': for (const a of n.arms) if (!(this.st = yield* this.run(a.c, x, true))) return yield* this.run(a.b, x, cond); this.st = 0; return n.els ? yield* this.run(n.els, x, cond) : 0;
        case 'while': { let st = 0; for (;;) { const c = yield* this.run(n.c, x, true); if (n.until ? !c : c) return st; const b = yield* this.loop(n.body, x, cond); st = b.st; if (b.out) return st; } }
        case 'for': {
          const L = n.words ? yield* this.fields(n.words, x) : this.pos.slice(); let st = 0;
          for (const v of L) { if (this.opts.xtrace) this.xt(x, 'for ' + n.name + ' in ' + L.map(Q).join(' ')); this.set(n.name, v, x); const b = yield* this.loop(n.body, x, cond); st = b.st; if (b.out) break; } return st;
        }
        case 'forc': { let st = 0; yield* this.num(n.a, x); while (!n.b || (yield* this.num(n.b, x))) { const b = yield* this.loop(n.body, x, cond); st = b.st; if (b.out) break; yield* this.num(n.c, x); } return st; }
        case 'case': {
          const v = yield* this.text(this.tilde(n.w.parts), x);
          for (const a of n.arms) for (const p of a.pats) { const re = new RegExp('^(?:' + G.starRe(yield* this.segs(p.parts, x)) + ')$'); if (re.test(v)) return a.body.items.length ? yield* this.run(a.body, x, cond) : 0; }
          return 0;
        }
        case 'cond': return this.fail((yield* this.cond(n.x, x)) ? 0 : 1, cond);
        case 'arith': { let v; try { v = yield* this.num(n.x, x); } catch (e) { if (!(e instanceof G.Bad)) throw e; this.say(x, '((: ' + e.message); return this.fail(1, cond); } if (this.opts.xtrace) this.xt(x, '(( ' + (yield* this.text(n.x, x)) + ' ))'); return this.fail(v ? 0 : 1, cond); }
      }
      return 0;
    }
    *loop(body, io, cond) {
      try { return { st: yield* this.run(body, io, cond) }; } catch (e) {
        if (e instanceof Brk) { if (--e.n > 0) throw e; return { st: 0, out: true }; }
        if (e instanceof Cont) { if (--e.n > 0) throw e; return { st: 0 }; }
        throw e;
      }
    }
    fail(st, cond) { this.st = st; if (st && !cond && this.opts.errexit) throw new Quit(st); return st; }
    xt(io, t) { io.e.w('+'.repeat(1) + ' ' + t + '\n'); }
    *pipe(n, io, cond) {
      const t0 = G.now(); let st = 0;
      if (n.cmds.length === 1) st = yield* this.run(n.cmds[0], io, cond || n.timed);
      else if (n.cmds.length) {
        let inp = io.i; const sts = [], stages = []; n.cmds.forEach((c, k) => { if (k) this.early(c); });
        for (let k = 0; k < n.cmds.length; k++) {
          const c = this.fork(), last = k === n.cmds.length - 1, o = last ? io.o : new Buf(), e = n.cmds[k].both ? o : io.e; let s;
          c.stage = stages; const jo = { i: inp, o, e, x: 'pipe' };
          const rt = this.sys.running; if (rt) rt.mates = n.cmds.map((x, i) => i > k ? words0(x) : null);
          try { s = yield* c.run(n.cmds[k], jo, true); } catch (x) { if (x instanceof Quit || x instanceof Stop) s = x.code; else throw x; }
          if (rt) rt.mates = null; sts.push(s); if (!last) inp = new In(o.t); stages.push({ src: n.cmds[k].src || '', text: last ? null : o.t });
        }
        st = this.opts.pipefail ? sts.slice().reverse().find((s) => s) || 0 : sts[sts.length - 1]; this.vars.PIPESTATUS = sts.map(String);
        if (this.sys.trace && !this.depth) this.sys.trace.push({ pipe: stages, src: n.src, st });
      }
      if (n.neg) st = st ? 0 : 1;
      if (n.timed) { const s = (G.now() - t0) / 1000, f = (x) => Math.floor(x / 60) + 'm' + (x % 60).toFixed(3) + 's'; io.e.w(`\nreal\t${f(s)}\nuser\t${f(Math.min(s, 0.002))}\nsys\t${f(Math.min(s, 0.001))}\n`); }
      return st;
    }
    /* All the programs of a pipe start at once: a file behind the last arrow is there, and
       empty, before the first program has read anything (sort a.txt | uniq > a.txt loses a.txt). */
    early(c) {
      if (this.opts.noclobber) return;
      for (const r of c.redirs || []) { if (!/^&?>>?$/.test(r.op) || !r.w || r.w.parts.some((p) => p.k !== 'L' && p.k !== 'Q' || p.k === 'L' && /[*?[{]/.test(p.s))) continue; const x = this.spot(this.tilde(r.w.parts).map((p) => p.s).join('')); if (x.err) return; if (x.n) { if (x.n.t !== 'f' || !this.can(x.n, 2)) return; if (!/>>/.test(r.op)) x.n.text = ''; } else this.newFile(x.dir, x.name); }
    }
    *assign(a, io) {
      if (a.arr) {
        const v = a.app ? [].concat(this.vars[a.name] == null ? [] : this.vars[a.name]) : [];
        for (const q of a.arr) { if (q.idx) v[yield* this.num(q.idx, io)] = yield* this.one(q.w, io); else v.push(...yield* this.fields([q.w], io)); }
        if (this.ro.has(a.name)) this.set(a.name, v, io); this.vars[a.name] = v; return null;
      }
      let v = yield* this.one({ parts: a.w.parts, asg: true }, io); const i = a.idx ? yield* this.num(a.idx, io) : null;
      if (a.app) { const old = i == null ? this.get(a.name) : (this.vars[a.name] || [])[i]; v = (old == null ? '' : old) + v; }
      if (this.ints && this.ints.has(a.name)) v = String(G.calc(v, this.calcEnv(io)));
      this.set(a.name, v, io, i); return v;
    }
    *simple(n, io, cond) {
      this.line = n.line || this.line; let argv;
      try { argv = yield* this.fields(n.words, io); } catch (e) { if (!(e instanceof G.Bad)) throw e; this.say(io, e.message); return this.fail(1, cond); }
      const T = this.sys.trace, tr = T && !this.depth ? { argv: argv.map((a) => typeof a === 'string' ? a : a.arr.name), src: n.src, assigns: n.assigns.map((a) => a.name) } : null; if (tr) T.push(tr);
      if (!argv.length) {
        const st0 = this.st; this.st = 0;
        try { for (const a of n.assigns) { const v = yield* this.assign(a, io); if (this.opts.xtrace) this.xt(io, a.name + '=' + (v == null ? '(...)' : Q(v))); } } catch (e) { if (!(e instanceof G.Bad)) throw e; this.say(io, e.message); return this.fail(1, cond); }
        if (!n.assigns.some((a) => a.w && a.w.parts.some((p) => p.k === 'C')) ) this.st = 0; else if (this.st === st0 && false) this.st = 0;
        const x = n.redirs.length ? yield* this.redirect(n.redirs, io) : io; if (tr && x) tr.w = x.w; return this.fail(x ? this.st : 1, cond);
      }
      if (this.opts.xtrace) this.xt(io, n.assigns.map((a) => a.name + '=...').concat(argv.map((a) => typeof a === 'string' ? Q(a) : a.arr.name + '=(...)')).join(' '));
      const x = n.redirs.length ? yield* this.redirect(n.redirs, io) : io; if (!x) { if (tr) tr.st = 1; return this.fail(1, cond); }
      if (tr) { tr.w = x.w; tr.from = x.from; }
      let st; const keep = [];
      try {
        for (const a of n.assigns) { keep.push([a.name, this.vars[a.name], this.exp.has(a.name)]); yield* this.assign(a, x); this.exp.add(a.name); }
        st = yield* this.exec(argv, x);
      } catch (e) {
        if (e instanceof G.Bad) { this.say(x, e.message); st = 1; }
        else if (e instanceof Sig && this.traps[e.sig] != null) { const t = this.traps[e.sig]; if (t) yield* this.eval(t, io); st = 128 + SIGS[e.sig]; }
        else throw e;
      } finally { keep.reverse().forEach(([k, v, ex]) => { if (v === undefined) delete this.vars[k]; else this.vars[k] = v; if (!ex) this.exp.delete(k); }); }
      if (tr) tr.st = st;
      if (this.after) { const A = this.after; this.after = null; for (const f of A) { const q = f(); yield* this.fork().run(q.body, { i: new In(q.t), o: io.o, e: io.e }); } }
      return this.fail(st, cond);
    }
    /* which program is meant: {fn}, {builtin}, {prog, path} or {script, path}; err if none */
    find(name) {
      if (this.funcs[name]) return { fn: this.funcs[name] };
      if (G.B[name]) return { builtin: G.B[name] };
      if (name.includes('/')) {
        const r = this.walk(name); if (!r.n) return { err: name + ': ' + r.err, st: 127 };
        if (r.n.t === 'd') return { err: name + ': Is a directory', st: 126 };
        if (!this.can(r.n, 1)) return { err: name + ': ' + E.perm, st: 126 };
        return this.what(r.n, name);
      }
      const path = this.get('PATH'); let block = null;
      if (path != null && this.sys.disk !== false) for (const d of String(path).split(':')) {
        const r = this.sys.walk((d || '.') + '/' + name, this.cwd, this.user); if (!r.n || r.n.t !== 'f') continue;
        if (this.can(r.n, 1)) return this.what(r.n, d + '/' + name); block = d + '/' + name;
      } else if (G.C[name]) return { prog: G.C[name], path: '/usr/bin/' + name };
      if (block) return { err: block + ': ' + E.perm, st: 126 };
      return { err: name + ': command not found', st: 127, missing: true };
    }
    what(n, path) { const m = /^\u007fELF (\S+)/.exec(n.i.c); const c = m && (G.C[m[1]] || G.B[m[1]]); return c ? { prog: c, path, name: m[1] } : m ? { err: path.split('/').pop() + ': this program cannot run here', st: 1 } : { script: n, path }; }
    *exec(argv, io, o) {
      const name = argv[0]; let f = this.find(name); o = o || {};
      if (o.nofn && f.fn) { const k = this.funcs[name]; delete this.funcs[name]; f = this.find(name); this.funcs[name] = k; }
      if (f.err) { if (f.missing && this.sys.missing) { const t = this.sys.missing(name, argv, this); if (t) { io.e.w(t + '\n'); return f.st; } } this.say(io, f.err); return f.st; }
      if (f.fn) return yield* this.call(f.fn, argv, io);
      const args = argv.slice(1);
      if (f.builtin) { const r = f.builtin.call(this, args, io, this, name); return r && r.next ? (yield* r) | 0 : r | 0; }
      const t = this.sys.running, was = t && [t.name, t.cmd, t.hidden, t.fixed], base = name.split('/').pop(), back = () => { if (was) [t.name, t.cmd, t.hidden, t.fixed] = was; };
      const show = (cmd, fix) => { if (t && !t.fixed) { t.name = base; t.cmd = cmd; t.hidden = false; t.fixed = fix; } };       // so ps sees it under its own name
      if (f.script) { show(['/bin/bash', f.path].concat(args).join(' '), true); try { return yield* this.script1(f.script, f.path, args, io); } finally { back(); } }
      const s = args.map((a) => typeof a === 'string' ? a : a.arr.name); if (s.length === 1 && s[0] === '--help' || s.length === 1 && s[0] === '--version') { const h = G.help(f.name || name, s[0]); if (h) { io.o.w(h); return 0; } }
      show([name].concat(s).join(' '), /^(ba)?sh$/.test(base)); try { const r = f.prog.call(this, s, io, this, name); return r && r.next ? (yield* r) | 0 : r | 0; } finally { back(); }
    }
    *call(fn, argv, io) {
      const pos = this.pos; this.pos = argv.slice(1); this.scopes.push(NP()); this.fn.push(fn.name);
      if (this.scopes.length > 200) { this.say(io, fn.name + ': maximum function nesting level exceeded'); this.pos = pos; this.scopes.pop(); this.fn.pop(); throw new Stop(1); }
      try { return yield* this.run(fn.body, io); } catch (e) { if (e instanceof Ret) return e.code; throw e; } finally {
        const s = this.scopes.pop(); for (const k in s) { if (s[k] === undefined) delete this.vars[k]; else this.vars[k] = s[k]; } this.pos = pos; this.fn.pop();
      }
    }
    /* a file with commands: a new shell reads it */
    *script1(n, path, args, io) {
      if (!this.can(n, 4)) { this.say(io, path + ': ' + E.perm); return 126; }
      const t = n.text, m = /^#!\s*(\S+)(?:[ \t]+(\S+))?/.exec(t);
      if (m) {
        const int = m[1] === '/usr/bin/env' ? m[2] || '' : m[1], b = int.replace(/\r$/, '').split('/').pop();
        if (/\r/.test(t.split('\n')[0])) { this.say(io, path + ': cannot execute: required file not found'); return 127; }
        if (!/^(ba|da|z)?sh$/.test(b)) { if (G.C[b]) return yield* this.exec([b, path].concat(args), io); if (m[1] === '/usr/bin/env') { io.e.w(`/usr/bin/env: \u2018${b}\u2019: ${E.no}\n`); return 127; } this.say(io, path + ': cannot execute: required file not found'); return 127; }
      }
      return yield* this.file(t, path, args, io);
    }
    *file(text, name, args, io, o) {
      const c = new Sh(this.sys, Object.assign({ uid: this.uid, cwd: this.cwd, umask: this.umask, pos: args, name, script: true, depth: this.depth + 1 }, o));
      const e = this.env(); for (const k in e) { c.vars[k] = e[k]; c.exp.add(k); } c.vars.SHLVL = String((+c.vars.SHLVL || 1) + 1);
      return yield* c.whole(text, io);
    }
    *whole(text, io) {
      let st = 0;
      try { st = yield* this.lines(text, io); } catch (e) { if (e instanceof Quit || e instanceof Stop) st = e.code; else if (e instanceof Sig) { this.st = 128 + SIGS[e.sig]; yield* this.bye(io); throw e; } else throw e; }
      this.st = st; yield* this.bye(io); return this.st;
    }
    /* a script is read command by command: what stands before a mistake is still done */
    *lines(text, io) {
      let st = 0, p; const P = new G.Parser(text, { script: true, line: 1 });
      try { p = P.seq(null); if (P.here.length) p = G.parse(text, { script: true, line: 1 }); } catch (e) {
        if (!(e instanceof G.Bad || e instanceof G.More)) throw e;
        const L = text.replace(/\n$/, '').split('\n'); let k = 0, ok = '';                       // do the part that can be read
        for (let i = 0; i < L.length; i++) { const t = L.slice(k, i + 1).join('\n'); try { const q = G.parse(t, { script: true, line: k + 1 }); this.errAt = 0; const s0 = yield* this.run(q, io); st = s0; k = i + 1; } catch (x) { if (!(x instanceof G.Bad || x instanceof G.More)) throw x; if (x instanceof G.Bad) { io.e.w(`${this.name}: line ${x.line || i + 1}: ${x.message}\n${this.name}: line ${x.line || i + 1}: \`${L[(x.line || i + 1) - 1]}'\n`); return 2; } } ok = t; }
        if (e instanceof G.More) io.e.w(`${this.name}: line ${/^["'`]$/.test(e.what) ? k + 1 : L.length + 1}: ${/^["'`)]$/.test(e.what) ? 'unexpected EOF while looking for matching `' + e.what + "'" : 'syntax error: unexpected end of file'}\n`);
        return 2;
      }
      return yield* this.run(p, io);
    }
    *bye(io) { const t = this.traps.EXIT; if (t) { delete this.traps.EXIT; const st = this.st; try { yield* this.eval(t, io); } catch (e) { if (!(e instanceof Quit)) throw e; } this.st = st; } }
    *eval(t, io) { let p; try { p = G.parse(t, { script: true, alias: this.tty || this.opts.expand_aliases ? this.alias : null }); } catch (e) { if (e instanceof G.Bad) this.say(io, e.message); else if (e instanceof G.More) this.say(io, 'syntax error: unexpected end of file'); else throw e; return 2; } return yield* this.run(p, io); }
    /* [[ ... ]] */
    *cond(x, io) {
      const o = x.o;
      if (o === '&&') return (yield* this.cond(x.a, io)) && (yield* this.cond(x.b, io)); if (o === '||') return (yield* this.cond(x.a, io)) || (yield* this.cond(x.b, io)); if (o === '!') return !(yield* this.cond(x.a, io));
      const a = yield* this.one(x.a, io); if (!x.b) return this.unary(o, a);
      if (o === '=~') { let r = ''; for (const s of yield* this.segs(x.b.parts, io)) r += s.g ? s.s : esc(s.s); const m = new RegExp(G.ere(r, true)).exec(a); this.vars.BASH_REMATCH = m ? [...m].map((y) => y || '') : []; return !!m; }
      if (o === '==' || o === '=' || o === '!=') return new RegExp('^(?:' + G.starRe(yield* this.segs(this.tilde(x.b.parts), io)) + ')$').test(a) === (o !== '!=');
      const b = yield* this.one(x.b, io); if (o === '<') return a < b; if (o === '>') return a > b;
      if (o === '-nt' || o === '-ot' || o === '-ef') return this.binary(a, o, b);
      const f = { '-eq': (p, q) => p === q, '-ne': (p, q) => p !== q, '-lt': (p, q) => p < q, '-le': (p, q) => p <= q, '-gt': (p, q) => p > q, '-ge': (p, q) => p >= q }[o]; return f(G.calc(a, this.calcEnv(io)), G.calc(b, this.calcEnv(io)));
    }
    unary(o, a) {
      if (o === '-n') return a !== ''; if (o === '-z') return a === ''; if (o === '-v') return this.get(a) != null; if (o === '-t') return true; if (o === '-o') return !!this.opts[a];
      const r = this.walk(a, { stay: o === '-L' || o === '-h' }), n = r.n; if (!n) return false;
      switch (o) { case '-e': case '-a': return true; case '-f': return n.t === 'f'; case '-d': return n.t === 'd'; case '-s': return n.t === 'd' || n.size > 0; case '-r': return this.can(n, 4); case '-w': return this.can(n, 2); case '-x': return this.can(n, 1); case '-L': case '-h': return n.t === 'l'; case '-c': return n.t === 'c' && n.dev !== 'disk'; case '-b': return n.dev === 'disk'; case '-O': return n.uid === this.uid; }
      return false;
    }
    binary(a, o, b) {
      switch (o) { case '=': case '==': return a === b; case '!=': return a !== b; case '<': return a < b; case '>': return a > b; }
      if (/^-(nt|ot|ef)$/.test(o)) { const x = this.walk(a).n, y = this.walk(b).n; if (o === '-ef') return !!x && !!y && x.i === y.i; return o === '-nt' ? !!x && (!y || x.mt > y.mt) : !!y && (!x || x.mt < y.mt); }
      const num = (s) => { if (!/^\s*[-+]?\d+\s*$/.test(s)) throw new G.Bad((this.tname || '[') + ': ' + s + ': integer expression expected'); return parseInt(s, 10); }, p = num(a), q = num(b);
      return { '-eq': p === q, '-ne': p !== q, '-lt': p < q, '-le': p <= q, '-gt': p > q, '-ge': p >= q }[o];
    }
    /* [ ... ]: 0 yes, 1 no, 2 a mistake */
    test(a, io, name) {
      this.tname = name; const BIN = ['=', '==', '!=', '<', '>', '-eq', '-ne', '-lt', '-le', '-gt', '-ge', '-nt', '-ot', '-ef'], bad = (t) => { throw new G.Bad(name + ': ' + t); }; let k = 0;
      const or = () => { let v = and(); while (a[k] === '-o') { k++; const w = and(); v = v || w; } return v; }, and = () => { let v = not(); while (a[k] === '-a') { k++; const w = not(); v = v && w; } return v; };
      const not = () => {
        if (k >= a.length) bad('argument expected');
        if (BIN.includes(a[k + 1]) && k + 2 < a.length) { const v = this.binary(a[k], a[k + 1], a[k + 2]); k += 3; return v; }
        if (a[k] === '!' && a.length - k > 1) { k++; return !not(); }
        if (a[k] === '(' && a.length - k > 2) { k++; const v = or(); if (a[k] !== ')') bad("`)' expected"); k++; return v; }
        if (/^-[a-zA-Z]$/.test(a[k]) && k + 1 < a.length && a[k + 1] !== '-a' && a[k + 1] !== '-o') { const v = this.unary(a[k], a[k + 1]); k += 2; return v; }
        if (BIN.includes(a[k]) && a.length - k === 2) bad(a[k] + ': unary operator expected');
        if (BIN.includes(a[k + 1]) && k + 2 >= a.length) bad(a[k] + ': unary operator expected');
        return a[k++] !== '';
      };
      try { if (!a.length) return 1; const v = or(); if (k < a.length) { if (a.length === 3 && k === 1) bad(a[1] + ': binary operator expected'); bad('too many arguments'); } return v ? 0 : 1; } catch (e) { if (!(e instanceof G.Bad)) throw e; this.say(io, e.message); return 2; }
    }

    /* ---- jobs ---- */
    bg(it, io) {
      const c = this.fork(), j = { n: Math.max(0, ...this.jobs.map((x) => x.n)) + 1, src: it.src, sh: this };
      const body = function* () { try { return yield* c.run(it.n, { i: new In(''), o: io.o, e: io.e }); } catch (e) { if (e instanceof Quit || e instanceof Stop) return e.code; throw e; } };
      const w = G.wordsOf(it.src), t = new Task(this.sys, body(), { name: 'bash', cmd: it.n.k === 'cmd' ? it.src : 'bash', uid: this.uid, bg: true, ppid: this.pid, job: j, nice: 0 }); c.task = t; if (it.n.k === 'cmd' && w[0] === 'nice') t.nice = +(/-n\s*(-?\d+)/.exec(it.src) || [0, 10])[1];
      j.task = t; j.pid = t.pid; this.jobs.push(j); this.bgpid = t.pid; this.st = 0;
      if (this.tty) io.e.w(`[${j.n}] ${t.pid}\n`); t.step(); return j;
    }
    jobOf(x) { if (x == null || x === '%%' || x === '%+' || x === '%') return this.live().slice(-1)[0]; if (x === '%-') return this.live().slice(-2)[0]; const m = /^%(\d+)$/.exec(x); if (m) return this.jobs.find((j) => j.n === +m[1]); if (x[0] === '%') return this.jobs.find((j) => j.src.startsWith(x.slice(1))); return this.jobs.find((j) => String(j.pid) === x); }
    live() { const L = this.jobs.filter((j) => j.task.state !== 'Z'), s = L.filter((j) => j.task.state === 'T'); return L.filter((j) => j.task.state !== 'T').concat(s); }
    state(j) { const t = j.task; if (t.state === 'T') return 'Stopped'; if (t.state !== 'Z') return 'Running'; return t.sig ? ENDS[t.sig] || 'Interrupt' : t.st ? 'Exit ' + t.st : 'Done'; }
    jobLine(j, l) { const L = this.live(), m = j === L[L.length - 1] || !L.length ? '+' : j === L[L.length - 2] ? '-' : ' ', s = this.state(j); return `[${j.n}]${m}  ${l ? String(j.pid).padStart(5) + ' ' : ''}${s.padEnd(l ? 24 : 24)}${j.src}${s === 'Running' ? ' &' : ''}\n`; }
    reap(io) { const d = this.jobs.filter((j) => j.task.state === 'Z'); d.forEach((j) => { if (!j.told && io && this.tty) io.e.w(this.jobLine(j)); }); this.jobs = this.jobs.filter((j) => j.task.state !== 'Z'); }

    /* ---- the prompt, and reading line after line ---- */
    prompt(t) {
      const u = this.user, home = this.home(), p = G.abspath(this.cwd), w = home && home !== '/' && (p + '/').startsWith(home + '/') ? '~' + p.slice(home.length) : p, d = new Date(G.now()), z = (x) => String(x).padStart(2, '0');
      const s = String(t).replace(/\\\[|\\\]/g, '').replace(/\\(0[0-7]{2}|.)/g, (m, c) => c === 'u' ? u.name : c === 'h' ? this.sys.host.split('.')[0] : c === 'H' ? this.sys.host : c === 'w' ? w : c === 'W' ? (w === '~' || w === '/' ? w : w.split('/').pop()) : c === '$' ? (this.uid ? '$' : '#') : c === 't' ? `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}` : c === 'A' ? `${z(d.getHours())}:${z(d.getMinutes())}` : c === 'd' ? d.toDateString().slice(0, 10) : c === 'n' ? '\n' : c === 'e' || c === '033' ? '\x1b' : c === '!' || c === '#' ? String(this.sys.hist.length + 1) : c === 'j' ? String(this.live().length) : c === 's' ? 'bash' : c === '\\' ? '\\' : m);
      let out = ''; try { for (const q of new G.Parser(s, { script: true }).parts(() => false, 'here')) out += q.k === 'V' && !q.op ? this.get(q.name) || '' : q.s || ''; } catch (e) { out = s; } return out;
    }
    *talk(io) {
      this.io = io; this.over = null;
      for (;;) {
        this.reap(io); let text = '', ast = null, open = null;
        for (;;) {
          let l; try { l = yield { line: true, prompt: text ? '> ' : this.prompt(this.vars.PS1 == null ? '$ ' : this.vars.PS1), sh: this, more: !!text }; } catch (e) { if (!(e instanceof Sig)) throw e; if (e.sig !== 'INT') throw e; this.st = 130; text = ''; continue; }
          if (l == null) { if (text) { this.say(io, /^["'`)]$/.test(open) ? 'unexpected EOF while looking for matching `' + open + "'" : 'syntax error: unexpected end of file'); this.st = 2; text = ''; continue; } if (this.live().length && !this.warned) { io.e.w('There are running jobs.\n'.replace('running', this.live().some((j) => j.task.state === 'T') ? 'stopped' : 'running')); this.warned = true; continue; } return this.st; }
          const b = G.bang(l, this.sys.hist); if (b.err) { this.say(io, b.err); this.st = 1; if (!text) this.lineEnd(l); text = ''; continue; }
          if (b.changed) { io.e.w(b.s + '\n'); l = b.s; }
          text = text ? text + '\n' + l : l;
          try { ast = G.parse(text, { alias: this.alias }); break; } catch (e) { if (e instanceof G.More) { open = e.what; continue; } if (!(e instanceof G.Bad)) throw e; this.say(io, e.message); this.st = 2; this.remember(text); this.lineEnd(text); text = ''; }
        }
        this.warned = false; this.remember(text); const sh = this;
        const t = new Task(this.sys, (function* () { try { return yield* sh.run(ast, io); } catch (e) { if (e instanceof Quit) { sh.over = e.code; return e.code; } if (e instanceof Stop) { sh.st = e.code; return e.code; } if (e instanceof G.Bad) { sh.say(io, e.message); return sh.st = 1; } throw e; } })(), { name: 'bash', cmd: 'bash', hidden: true, uid: this.uid, ppid: this.pid });
        this.task = t; t.step(); if (t.state !== 'Z') yield { wait: [t], fg: true };
        if (t.state === 'T') { const j = { n: Math.max(0, ...this.jobs.map((x) => x.n)) + 1, src: text, task: t, pid: t.pid, sh: this }; t.job = j; t.bg = true; this.jobs.push(j); io.e.w('\n' + this.jobLine(j)); this.st = 148; }
        else if (t.sig) { this.st = t.st; io.e.w(t.sig === 'INT' ? '\n' : ENDS[t.sig] + '\n'); }
        this.lineEnd(text); if (this.over != null) return this.over;
      }
    }
    remember(l) { const h = this.sys.hist; if (l.trim() && l[0] !== ' ' && h[h.length - 1] !== l) h.push(l); }
    lineEnd(l) { if (this.sys.after) this.sys.after(l, this); }
  }
  G.Sh = Sh;
  G.noise = (n) => { const r = G.rnd || Math.random; let s = ''; for (let k = 0; k < n; k++) s += String.fromCharCode(Math.floor(r() * 128)); return s; };

  /* ---- the window ---- */
  class Term {
    constructor(sys, sh, ui) { this.sys = sys; this.sh = sh; sys.ui = ui; this.ahead = []; this.io = { i: new Keys(), o: new Screen(sys, 1), e: new Screen(sys, 2) }; }
    start() { this.task = new Task(this.sys, this.sh.talk(this.io), { name: 'bash', cmd: 'bash', uid: this.sh.uid, pid: this.sh.pid, ppid: 1 }); this.task.step(); }
    /* who has the keyboard: the last one in the chain of programs that wait for each other */
    get target() { let t = this.task; while (t && t.state === 'W' && t.want.fg) { const k = t.want.wait.find((x) => x.state !== 'Z' && x.state !== 'T'); if (!k) break; t = k; } return t; }
    get mode() { const t = this.target; if (!t || t.state === 'Z') return 'closed'; return t.state === 'L' ? (t.want.sh ? 'prompt' : 'line') : t.state === 'K' ? 'key' : 'busy'; }
    get want() { const t = this.target; return t ? t.want || {} : {}; }
    pump() { while (this.ahead.length && (this.mode === 'prompt' || this.mode === 'line')) this.target.step(this.ahead.shift()); return this.sys.tick(); }
    enter(l) { this.ahead.push(l); return this.pump(); }
    eof() { const t = this.target; if (t && t.state === 'L') t.step(null); return this.pump(); }
    intr() { const t = this.target; this.ahead = []; if (t && t.state !== 'Z') { if (t.state === 'K' && t.want.key.ctrlC) return this.key('Ctrl+C'); this.sys.signal(t, 'INT'); } return this.pump(); }
    stop() { const t = this.target; if (t && t.state !== 'Z' && !(t.state === 'L' && t.want.sh)) this.sys.signal(t, 'TSTP'); return this.pump(); }
    key(k) { const t = this.target; if (t && t.state === 'K') { if (k === 'Ctrl+Z' && !t.want.key.ctrlZ) return this.stop(); t.step(k); } return this.pump(); }
  }
  G.Term = Term;

  /* ---- the commands that belong to the shell ---- */
  const B = G.B = NP(), nameOk = (s) => /^[A-Za-z_]\w*$/.test(s);
  const decl = function* (sh, a, io, f, who) {
    let st = 0;
    for (const x of a) {
      if (typeof x !== 'string') { f(x.arr.name); yield* sh.assign(x.arr, io); f(x.arr.name, true); continue; }
      const m = /^([^=+]*)(\+?)=([^]*)$/.exec(x), n = m ? m[1] : x;
      if (!nameOk(n)) { sh.say(io, `${who}: \`${x}': not a valid identifier`); st = 1; continue; }
      f(n); if (m) sh.set(n, (m[2] ? sh.get(n) || '' : '') + m[3], io); f(n, true);
    }
    return st;
  };
  Object.assign(B, {
    ':': () => 0, true: () => 0, false: () => 1,
    echo(a, io) { let i = 0, n = false, e = false; while (i < a.length && /^-[neE]+$/.test(a[i])) { if (a[i].includes('n')) n = true; if (a[i].includes('e')) e = true; if (a[i].includes('E')) e = false; i++; } let t = a.slice(i).map((x) => typeof x === 'string' ? x : x.arr.name).join(' '); if (e) { const c = t.indexOf('\\c'); if (c >= 0) { t = t.slice(0, c); n = true; } t = G.unesc(t); } io.o.w(t + (n ? '' : '\n')); return 0; },
    printf(a, io, sh) {
      let v = null; if (a[0] === '-v') { v = a[1]; a = a.slice(2); } if (a[0] === '--') a = a.slice(1);
      if (!a.length) { sh.say(io, 'printf: usage: printf [-v var] format [arguments]'); return 2; }
      const r = G.printf(a[0], a.slice(1), (t) => sh.say(io, 'printf: ' + t)); if (v) sh.set(v, r.s, io); else io.o.w(r.s); return r.st;
    },
    pwd(a, io, sh) { io.o.w(G.abspath(sh.cwd) + '\n'); return 0; },
    cd(a, io, sh) {
      a = a.filter((x) => x !== '-P' && x !== '-L' && x !== '--'); if (a.length > 1) { sh.say(io, 'cd: too many arguments'); return 1; }
      let p = a[0]; if (p == null) { p = sh.home(); if (!p) { sh.say(io, 'cd: HOME not set'); return 1; } } else if (p === '-') { p = sh.vars.OLDPWD; if (!p) { sh.say(io, 'cd: OLDPWD not set'); return 1; } }
      const r = sh.walk(p === '' ? '.' : p); if (!r.n) { sh.say(io, `cd: ${a[0] == null ? p : a[0] === '-' ? p : a[0]}: ${r.err}`); return 1; }
      if (r.n.t !== 'd') { sh.say(io, `cd: ${a[0]}: ${E.notdir}`); return 1; } if (!sh.can(r.n, 1)) { sh.say(io, `cd: ${a[0]}: ${E.perm}`); return 1; }
      sh.vars.OLDPWD = G.abspath(sh.cwd); sh.exp.add('OLDPWD'); sh.cwd = r.n; sh.vars.PWD = G.abspath(sh.cwd); if (a[0] === '-') io.o.w(sh.vars.PWD + '\n'); return 0;
    },
    *export(a, io, sh) { let un = false; if (a[0] === '-n') { un = true; a = a.slice(1); } if (!a.length || a[0] === '-p') { [...sh.exp].filter((k) => k in sh.vars).sort().forEach((k) => io.o.w(`declare -x ${k}="${sh.get(k)}"\n`)); return 0; } return yield* decl(sh, a, io, (n) => un ? sh.exp.delete(n) : sh.exp.add(n), 'export'); },
    *readonly(a, io, sh) { return yield* decl(sh, a.filter((x) => x !== '-p'), io, (n, end) => { if (end) sh.ro.add(n); }, 'readonly'); },
    *local(a, io, sh) { if (!sh.scopes.length) { sh.say(io, 'local: can only be used in a function'); return 1; } const s = sh.scopes[sh.scopes.length - 1]; return yield* decl(sh, a.filter((x) => typeof x !== 'string' || !/^-\w+$/.test(x)), io, (n, end) => { if (!end && !(n in s)) { s[n] = sh.vars[n]; delete sh.vars[n]; } }, 'local'); },
    *declare(a, io, sh) { const f = a.filter((x) => typeof x === 'string' && /^-\w+$/.test(x)).join(''), r = a.filter((x) => typeof x !== 'string' || !/^-\w+$/.test(x)); if (f.includes('p')) { let st = 0; r.forEach((n) => { const v = sh.vars[n]; if (v == null) { sh.say(io, `declare: ${n}: not found`); st = 1; } else io.o.w(Array.isArray(v) ? `declare -a ${n}=(${v.map((x, i) => `[${i}]="${x}"`).join(' ')})\n` : `declare -${sh.exp.has(n) ? 'x' : sh.ro.has(n) ? 'r' : '-'} ${n}="${v}"\n`); }); return st; } if (f.includes('F') || f.includes('f')) { Object.keys(sh.funcs).forEach((n) => io.o.w('declare -f ' + n + '\n')); return 0; } return yield* decl(sh, r, io, (n, end) => { if (!end) { if (f.includes('i')) (sh.ints = sh.ints || new Set()).add(n); if (sh.scopes.length && !(n in sh.scopes[sh.scopes.length - 1])) { sh.scopes[sh.scopes.length - 1][n] = sh.vars[n]; } if (f.includes('a') && !(n in sh.vars)) sh.vars[n] = []; } else { if (f.includes('x')) sh.exp.add(n); if (f.includes('r')) sh.ro.add(n); if (f.includes('i') && n in sh.vars) sh.vars[n] = String(G.calc(sh.vars[n], sh.calcEnv(io))); } }, 'declare'); },
    unset(a, io, sh) { let fn = false; for (const x of a) { if (x === '-f') { fn = true; continue; } if (x === '-v') continue; const m = /^(\w+)\[(.+)\]$/.exec(x); if (m && Array.isArray(sh.vars[m[1]])) { delete sh.vars[m[1]][+m[2]]; continue; } if (sh.ro.has(x)) { sh.say(io, `unset: ${x}: cannot unset: readonly variable`); return 1; } if (!fn && x in sh.vars) { delete sh.vars[x]; sh.exp.delete(x); } else delete sh.funcs[x]; } return 0; },
    set(a, io, sh) {
      const O = { e: 'errexit', u: 'nounset', x: 'xtrace', C: 'noclobber', f: 'noglob', o: '', v: 'verbose', n: 'noexec', m: 'monitor', b: 'notify', h: 'hashall', a: 'allexport' };
      if (!a.length) { Object.keys(sh.vars).sort().forEach((k) => io.o.w(k + '=' + (Array.isArray(sh.vars[k]) ? '(' + sh.vars[k].map((x, i) => `[${i}]="${x}"`).join(' ') + ')' : Q(sh.vars[k])) + '\n')); return 0; }
      const ALL = ['allexport', 'braceexpand', 'emacs', 'errexit', 'errtrace', 'functrace', 'hashall', 'histexpand', 'history', 'ignoreeof', 'interactive-comments', 'keyword', 'monitor', 'noclobber', 'noexec', 'noglob', 'nolog', 'notify', 'nounset', 'onecmd', 'physical', 'pipefail', 'posix', 'privileged', 'verbose', 'vi', 'xtrace'];
      for (let i = 0; i < a.length; i++) {
        const x = a[i]; if (x === '--') { sh.pos = a.slice(i + 1); return 0; } if (!/^[-+]./.test(x)) { sh.pos = a.slice(i); return 0; }
        for (const c of x.slice(1)) { if (!(c in O)) { sh.say(io, `set: ${x[0]}${c}: invalid option`); io.e.w('set: usage: set [-abefhkmnptuvxBCEHPT] [-o option-name] [--] [-] [arg ...]\n'); return 2; } if (c === 'o') { const n = a[++i]; if (n == null) { const on = (k) => k === 'braceexpand' || k === 'hashall' || k === 'interactive-comments' || sh.tty && /^(emacs|histexpand|history|monitor)$/.test(k) || !!sh.opts[k]; ALL.forEach((k) => io.o.w(k.padEnd(15) + '\t' + (on(k) ? 'on' : 'off') + '\n')); return 0; } if (!ALL.includes(n)) { sh.say(io, `set: ${n}: invalid option name`); return 2; } sh.opts[n] = x[0] === '-'; } else sh.opts[O[c]] = x[0] === '-'; }
      }
      return 0;
    },
    shopt(a, io, sh) { const on = a[0] === '-s', off = a[0] === '-u'; if (!on && !off) { const L = a.filter((x) => x[0] !== '-'); (L.length ? L : ['dotglob', 'globstar', 'nocaseglob', 'nullglob']).forEach((k) => io.o.w(k.padEnd(20) + '\t' + (sh.opts[k] ? 'on' : 'off') + '\n')); return 0; } a.slice(1).forEach((k) => { sh.opts[k] = on; }); return 0; },
    shift(a, io, sh) { const n = a[0] == null ? 1 : +a[0]; if (n > sh.pos.length) return 1; sh.pos = sh.pos.slice(n); return 0; },
    exit(a, io, sh) { if (sh.tty && !sh.script && sh.live().some((j) => j.task.state === 'T') && !sh.warned2) { io.e.w('exit\nThere are stopped jobs.\n'); sh.warned2 = true; return 1; } if (a[0] != null && !/^-?\d+$/.test(a[0])) { sh.say(io, `exit: ${a[0]}: numeric argument required`); throw new Quit(2); } throw new Quit(a[0] == null ? sh.st : +a[0] & 255); },
    return(a, io, sh) { if (!sh.fn.length && !sh.sourced) { sh.say(io, "return: can only `return' from a function or sourced script"); return 2; } throw new Ret(a[0] == null ? sh.st : +a[0] & 255); },
    break(a) { throw new Brk(+a[0] || 1); }, continue(a) { throw new Cont(+a[0] || 1); },
    test(a, io, sh) { return sh.test(a, io, 'test'); },
    '['(a, io, sh) { if (a[a.length - 1] !== ']') { sh.say(io, "[: missing `]'"); return 2; } return sh.test(a.slice(0, -1), io, '['); },
    let(a, io, sh) { let v = 0; for (const x of a) v = G.calc(x, sh.calcEnv(io)); return v ? 0 : 1; },
    *eval(a, io, sh) { return yield* sh.eval(a.join(' '), io); },
    *source(a, io, sh, name) {
      if (!a.length) { sh.say(io, `${name}: filename argument required`); io.e.w(`${name}: usage: ${name} filename [arguments]\n`); return 2; }
      let p = a[0]; if (!p.includes('/')) { for (const d of String(sh.get('PATH') || '').split(':')) { const r = sh.sys.walk(d + '/' + p, sh.cwd, sh.user); if (r.n && r.n.t === 'f' && !/^\u007fELF/.test(r.n.i.c)) { p = d + '/' + p; break; } } }
      const r = sh.read(p); if (r.err) { sh.say(io, `${/directory$/.test(r.err) && !r.n ? '' : name + ': '}${a[0]}: ${r.err}`.replace(/: Is a directory/, ': is a directory')); return 1; }
      const pos = sh.pos, sc = [sh.script, sh.name, sh.line]; if (a.length > 1) sh.pos = a.slice(1); sh.sourced = (sh.sourced || 0) + 1; sh.script = true; sh.name = p;
      try { return yield* sh.lines(r.text, io); } catch (e) { if (e instanceof Ret) return e.code; throw e; } finally { sh.sourced--; sh.pos = pos; [sh.script, sh.name, sh.line] = sc; }
    },
    alias(a, io, sh) { let st = 0; if (!a.length || a[0] === '-p') { Object.keys(sh.alias).sort().forEach((k) => io.o.w(`alias ${k}='${sh.alias[k].replace(/'/g, "'\\''")}'\n`)); return 0; } for (const x of a) { const m = /^([^=]+)=([^]*)$/.exec(typeof x === 'string' ? x : ''); if (m) sh.alias[m[1]] = m[2]; else if (x in sh.alias) io.o.w(`alias ${x}='${sh.alias[x].replace(/'/g, "'\\''")}'\n`); else { sh.say(io, `alias: ${x}: not found`); st = 1; } } return st; },
    unalias(a, io, sh) { let st = 0; if (!a.length) { sh.say(io, 'unalias: usage: unalias [-a] name [name ...]'); return 2; } for (const x of a) { if (x === '-a') { for (const k in sh.alias) delete sh.alias[k]; continue; } if (x in sh.alias) delete sh.alias[x]; else { sh.say(io, `unalias: ${x}: not found`); st = 1; } } return st; },
    *read(a, io, sh) {
      let prompt = '', raw = false, n = 0, silent = false, arr = null, d = '\n', i = 0;
      for (; i < a.length && /^-./.test(a[i]); i++) { if (a[i] === '--') { i++; break; } const f = a[i].slice(1); for (let k = 0; k < f.length; k++) { const c = f[k]; if (c === 'r') raw = true; else if (c === 's') silent = true; else if (c === 'e') { /* typed with arrows */ } else { const v = f.slice(k + 1) || a[++i] || ''; if (c === 'p') prompt = v; else if (c === 'n' || c === 'N') n = +v; else if (c === 'a') arr = v; else if (c === 'd') d = v[0] || '\0'; else if (c !== 't' && c !== 'u') { sh.say(io, `read: -${c}: invalid option`); return 2; } break; } } }
      const names = a.slice(i); for (const x of names) if (!nameOk(x)) { sh.say(io, `read: \`${x}': not a valid identifier`); return 1; }
      let l = '', got = true;
      if (d !== '\n' && !io.i.tty) { const r = io.i, e = r.t.indexOf(d, r.p); l = e < 0 ? r.t.slice(r.p) : r.t.slice(r.p, e); got = e >= 0; r.p = e < 0 ? r.t.length : e + 1; }
      else { const x = yield* io.i.line({ prompt, silent }); if (x == null) { got = false; l = ''; } else { got = x.endsWith('\n'); l = x.replace(/\n$/, ''); } while (!raw && got && /(^|[^\\])(\\\\)*\\$/.test(l)) { const y = yield* io.i.line({ prompt: '> ' }); if (y == null) break; l = l.slice(0, -1) + y.replace(/\n$/, ''); } }
      if (n && l.length > n) l = l.slice(0, n);
      const ifs = sh.vars.IFS == null ? ' \t\n' : String(sh.vars.IFS), un = (s) => raw ? s : s.replace(/\\(.)/g, '$1');
      if (!names.length && !arr) { sh.set('REPLY', un(l), io); return got ? 0 : 1; }
      const ws = [...ifs].filter((c) => /\s/.test(c)).map(esc).join(''), ot = [...ifs].filter((c) => !/\s/.test(c)).map(esc).join(''); let rest = ws ? l.replace(new RegExp(`^[${ws}]+`), '') : l;
      const sep = ifs === '' ? null : new RegExp(ot ? (ws ? `[${ws}]*[${ot}][${ws}]*|[${ws}]+` : `[${ot}]`) : `[${ws}]+`), W = [];
      const cut = () => { const m = sep && sep.exec(rest); if (!m) { const r = rest; rest = ''; return r; } const r = rest.slice(0, m.index); rest = rest.slice(m.index + m[0].length); return r; }, trim = (s) => ws ? s.replace(new RegExp(`[${ws}]+$`), '') : s;
      if (arr) { while (rest !== '') W.push(un(cut())); sh.vars[arr] = W; return got ? 0 : 1; }
      names.forEach((x, k) => sh.set(x, un(k === names.length - 1 ? trim(rest) : cut()), io)); return got ? 0 : 1;
    },
    *mapfile(a, io, sh) { const n = a.filter((x) => x[0] !== '-')[0] || 'MAPFILE', L = (yield* io.i.all()).replace(/\n$/, ''); sh.vars[n] = L === '' ? [] : L.split('\n'); return 0; },
    type(a, io, sh) {
      let st = 0; const t = a[0] === '-t', all = a[0] === '-a', where = /^-[pP]$/.exec(a[0] || ''); if (/^-./.test(a[0] || '')) a = a.slice(1);
      for (const x of a) {
        if (where) { const own = where[0] === '-p' && (x in sh.alias || KEYWORDS.includes(x) || sh.funcs[x] || B[x]), g = own ? {} : sh.find(x); if (g.path) io.o.w(g.path + '\n'); else if (!own) st = 1; continue; }          // only the path of the program
        const say = (kind, long) => io.o.w(t ? kind + '\n' : long + '\n'); let f;
        if (x in sh.alias) { say('alias', `${x} is aliased to \`${sh.alias[x]}'`); if (!all) continue; }
        if (KEYWORDS.includes(x)) { say('keyword', x + ' is a shell keyword'); continue; }
        if (sh.funcs[x]) { say('function', x + ' is a function\n' + G.funcText(sh.funcs[x])); if (!all) continue; }
        if (B[x]) { say('builtin', x + ' is a shell builtin'); if (!all) continue; }
        f = sh.find(x); if (f.path) say('file', `${x} is ${f.path}`); else if (!B[x] && !sh.funcs[x] && !(x in sh.alias)) { if (!t) sh.say(io, `type: ${x}: not found`); st = 1; }
      }
      return st;
    },
    *command(a, io, sh) { if (a[0] === '-v' || a[0] === '-V') { let st = 0; for (const x of a.slice(1)) { if (x in sh.alias) io.o.w(`alias ${x}='${sh.alias[x]}'\n`); else if (sh.funcs[x] || B[x] || KEYWORDS.includes(x)) io.o.w(x + '\n'); else { const f = sh.find(x); if (f.path) io.o.w(f.path + '\n'); else st = 1; } } return st; } return a.length ? yield* sh.exec(a, io, { nofn: true }) : 0; },
    *builtin(a, io, sh) { if (!B[a[0]]) { sh.say(io, `builtin: ${a[0]}: not a shell builtin`); return 1; } const r = B[a[0]].call(sh, a.slice(1), io, sh, a[0]); return r && r.next ? yield* r : r; },
    *exec(a, io, sh) { if (!a.length) { if (sh.io && io !== sh.io) Object.assign(sh.io, { i: io.i, o: io.o, e: io.e }); return 0; } throw new Quit(yield* sh.exec(a, io, { nofn: true })); },
    history(a, io, sh) { const h = sh.sys.hist; if (a[0] === '-c') { h.length = 0; return 0; } if (a[0] === '-d') { h.splice(+a[1] - 1, 1); return 0; } const n = a[0] == null ? h.length : +a[0]; h.slice(-n || h.length).forEach((l, i) => io.o.w(String(Math.max(0, h.length - n) + i + 1).padStart(5) + '  ' + l + '\n')); return 0; },
    jobs(a, io, sh) { if (a[0] === '-p') { sh.live().forEach((j) => io.o.w(j.pid + '\n')); return 0; } sh.jobs.slice().forEach((j) => { io.o.w(sh.jobLine(j, a[0] === '-l')); if (j.task.state === 'Z') j.told = true; }); sh.reap(); return 0; },
    *fg(a, io, sh) {
      const j = sh.jobOf(a[0]); if (!j || j.task.state === 'Z') { sh.say(io, `fg: ${a[0] || 'current'}: no such job`); return 1; }
      io.o.w(j.src + '\n'); const t = j.task; t.bg = false; sh.sys.signal(t, 'CONT'); yield { wait: [t], fg: true };
      if (t.state === 'T') { t.bg = true; io.e.w('\n' + sh.jobLine(j)); return 148; } j.told = true; if (t.sig) io.e.w(t.sig === 'INT' ? '\n' : ENDS[t.sig] + '\n'); sh.jobs = sh.jobs.filter((x) => x !== j); return t.st;
    },
    bg(a, io, sh) { const L = a.length ? a.map((x) => [x, sh.jobOf(x)]) : [['current', sh.live().filter((j) => j.task.state === 'T').slice(-1)[0] || sh.live().slice(-1)[0]]]; let st = 0; L.forEach(([x, j]) => { if (!j) { sh.say(io, `bg: ${x}: no such job`); st = 1; } else if (j.task.state !== 'T') sh.say(io, `bg: job ${j.n} already in background`); else { j.task.bg = true; sh.sys.signal(j.task, 'CONT'); io.o.w(`[${j.n}]+ ${j.src} &\n`); } }); return st; },
    *wait(a, io, sh) { let st = 0; if (!a.length) { const L = sh.live().filter((j) => j.task.state !== 'T').map((j) => j.task); if (L.length) yield { wait: L }; return 0; } for (const x of a) { const j = sh.jobOf(x); if (!j) { sh.say(io, /^%/.test(x) ? `wait: ${x}: no such job` : `wait: pid ${x} is not a child of this shell`); st = 127; continue; } if (j.task.state !== 'Z') yield { wait: [j.task] }; st = j.task.st; } return st; },
    disown(a, io, sh) { const j = sh.jobOf(a.filter((x) => x[0] !== '-')[0]); if (!j) { sh.say(io, 'disown: current: no such job'); return 1; } j.task.deaf = ['HUP']; sh.jobs = sh.jobs.filter((x) => x !== j); return 0; },
    kill(a, io, sh) {
      let s = 'TERM', st = 0; const nm = (x) => { x = x.toUpperCase().replace(/^SIG/, ''); return x in SIGS ? x : Object.keys(SIGS).find((k) => String(SIGS[k]) === x) || (x === '0' ? '0' : null); };
      if (a[0] === '-l') { if (a[1]) { const n = nm(a[1]); io.o.w((/^\d+$/.test(a[1]) ? n : SIGS[n]) + '\n'); return 0; } io.o.w(' 1) SIGHUP\t 2) SIGINT\t 3) SIGQUIT\t 4) SIGILL\t 5) SIGTRAP\n 6) SIGABRT\t 7) SIGBUS\t 8) SIGFPE\t 9) SIGKILL\t10) SIGUSR1\n11) SIGSEGV\t12) SIGUSR2\t13) SIGPIPE\t14) SIGALRM\t15) SIGTERM\n16) SIGSTKFLT\t17) SIGCHLD\t18) SIGCONT\t19) SIGSTOP\t20) SIGTSTP\n'); return 0; }
      if (a[0] === '-s') { s = nm(a[1] || ''); a = a.slice(2); } else if (/^-./.test(a[0] || '') && a[0] !== '--') { s = nm(a[0].slice(1)); if (!s) { sh.say(io, `kill: ${a[0].slice(1)}: invalid signal specification`); return 1; } a = a.slice(1); }
      if (!a.length) { sh.say(io, 'kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]'); return 2; }
      for (const x of a) {
        const j = x[0] === '%' ? sh.jobOf(x) : null; if (x[0] === '%' && !j) { sh.say(io, `kill: ${x}: no such job`); st = 1; continue; }
        if (!j && !/^-?\d+$/.test(x)) { sh.say(io, `kill: ${x}: arguments must be process or job IDs`); st = 1; continue; }
        const p = j ? { task: j.task, uid: j.task.uid } : sh.sys.procs().find((q) => q.pid === +x);
        if (!p || p.task && p.task.state === 'Z') { sh.say(io, j ? `kill: (${j.pid}) - No such process` : `kill: (${x}) - No such process`); st = 1; continue; }
        if (sh.uid && p.uid !== sh.uid) { sh.say(io, `kill: (${x}) - ${E.op}`); st = 1; continue; }
        if (s !== '0') sh.sys.kill(p, s, sh);
      }
      return st;
    },
    umask(a, io, sh) { if (!a.length) { io.o.w('0' + sh.umask.toString(8).padStart(3, '0') + '\n'); return 0; } if (a[0] === '-S') { const m = 0o777 & ~sh.umask, f = (x) => (x & 4 ? 'r' : '') + (x & 2 ? 'w' : '') + (x & 1 ? 'x' : ''); io.o.w(`u=${f(m >> 6)},g=${f(m >> 3 & 7)},o=${f(m & 7)}\n`); return 0; } if (!/^[0-7]{1,4}$/.test(a[0])) { sh.say(io, `umask: ${a[0]}: octal number out of range`); return 1; } sh.umask = parseInt(a[0], 8) & 0o777; return 0; },
    trap(a, io, sh) { if (!a.length || a[0] === '-p') { for (const k in sh.traps) io.o.w(`trap -- ${Q(sh.traps[k])} ${k === 'EXIT' ? k : 'SIG' + k}\n`); return 0; } if (a[0] === '-l') return B.kill(['-l'], io, sh); const c = a.length === 1 ? '-' : a[0]; for (let s of a.length === 1 ? a : a.slice(1)) { s = s.toUpperCase().replace(/^SIG/, ''); if (s === '0') s = 'EXIT'; if (/^\d+$/.test(s)) s = Object.keys(SIGS).find((k) => SIGS[k] === +s) || s; if (s !== 'EXIT' && s !== 'ERR' && !(s in SIGS)) { sh.say(io, `trap: ${s}: invalid signal specification`); return 1; } if (c === '-') delete sh.traps[s]; else sh.traps[s] = c; } return 0; },
    help(a, io, sh) { if (!a.length) { io.o.w('GNU bash, version 5.2.21(1)-release (x86_64-pc-linux-gnu)\nThese shell commands are defined internally.  Type `help\' to see this list.\nType `help name\' to find out more about the function `name\'.\n\n' + Object.keys(B).filter((k) => /^[a-z]/.test(k)).sort().map((k) => ' ' + k).join('\n') + '\n'); return 0; } let st = 0; a.forEach((x) => { const h = G.help(x, 'help'); if (h) io.o.w(h); else { sh.say(io, `help: no help topics match \`${x}'.  Try \`help help' or \`man -k ${x}' or \`info ${x}'.`); st = 1; } }); return st; },
    hash: () => 0, ulimit(a, io) { io.o.w('unlimited\n'); return 0; }, times(a, io) { io.o.w('0m0.010s 0m0.004s\n0m0.000s 0m0.000s\n'); return 0; }, logout(a, io, sh) { return B.exit(a, io, sh); },
    getopts(a, io, sh) { const spec = a[0], args = a.length > 2 ? a.slice(2) : sh.pos; let i = +(sh.vars.OPTIND || 1), at = sh.optAt || 1; const w = args[i - 1]; if (!w || w[0] !== '-' || w === '-' || w === '--') { if (w === '--') sh.vars.OPTIND = String(i + 1); sh.vars[a[1]] = '?'; return 1; } const c = w[at], k = spec.indexOf(c); let next = () => { if (++at >= w.length) { at = 1; i++; } }; if (k < 0 || c === ':') { next(); sh.vars[a[1]] = '?'; if (spec[0] !== ':') sh.say(io, 'illegal option -- ' + c); } else if (spec[k + 1] === ':') { sh.vars.OPTARG = w.slice(at + 1) || args[i++] || ''; i++; at = 1; sh.vars[a[1]] = c; } else { next(); sh.vars[a[1]] = c; } sh.optAt = at; sh.vars.OPTIND = String(i); return 0; }
  });
  B['.'] = B.source; B.typeset = B.declare; B.readarray = B.mapfile;
  G.Sys.prototype.kill = function (p, s, sh) { if (p.task) { if (sh && p.task === sh.sys.shTask) return; this.signal(p.task, s); } else if (s === 'STOP' || s === 'CONT') { const d = this.daemons.find((x) => x.pid === p.pid); d.stat = s === 'STOP' ? 'T' : 'Ss'; } else { const d = this.daemons.find((x) => x.pid === p.pid); if (d && !(d.deaf && s !== 'KILL')) { d.off = true; if (this.onKill) this.onKill(d); } } };
  G.C = NP();                                        // the programs on the disk; the other files fill it
  G.help = () => null;
  G.funcText = (f) => { const b = f.body.src || ''; const inner = b.replace(/^\{\s*/, '').replace(/;?\s*\}\s*$/, '').split(/\n|;\s*(?![;])/).map((x) => x.trim()).filter((x) => x); return `${f.name} () \n{ \n` + inner.map((x, i) => '    ' + x + (i < inner.length - 1 ? ';' : '') + '\n').join('') + '}'; };

  /* printf: the pattern is used again while there are words left for it */
  G.printf = (f, args, warn) => {
    let out = '', k = 0, st = 0, used; const a = args;
    const num = (x) => { if (x == null || x === '') return 0; if (/^["']/.test(x)) return x.charCodeAt(1); const n = /^0\d+$/.test(x) ? parseInt(x, 8) : Number(x); if (isNaN(n)) { if (warn) warn(`${x}: invalid number`); st = 1; return parseFloat(x) || 0; } return n; };
    do {
      used = 0; let stop = false;
      out += f.replace(/%%|%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+))?([sdiuxXocbqfeEgG])|\\(?:0[0-7]{1,3}|[0-7]{1,3}|x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|.)/g, (m, fl, w, pr, c) => {
        if (stop) return ''; if (m[0] === '\\') { if (m === '\\c') { stop = true; return ''; } return G.unesc(m); } if (m === '%%') return '%';
        if (w === '*') { w = num(a[k++]); if (w < 0) { fl += '-'; w = -w; } } if (pr === '*') pr = num(a[k++]); used++; const x = a[k++]; let s;
        if (c === 's') { s = x == null ? '' : x; if (pr != null) s = s.slice(0, +pr); } else if (c === 'b') s = G.unesc(x || ''); else if (c === 'q') s = Q(x || ''); else if (c === 'c') s = (x || '')[0] || '';
        else if ('diu'.includes(c)) { const n = Math.trunc(num(x)); s = String(Math.abs(n)); if (pr != null) s = s.padStart(+pr, '0'); s = (n < 0 ? '-' : fl.includes('+') ? '+' : fl.includes(' ') ? ' ' : '') + s; } else if (c === 'x') s = (num(x) >>> 0).toString(16); else if (c === 'X') s = (num(x) >>> 0).toString(16).toUpperCase(); else if (c === 'o') s = Math.trunc(num(x)).toString(8);
        else { const n = num(x), p = pr == null ? 6 : +pr; if (c === 'f') s = n.toFixed(p); else if (c === 'e' || c === 'E') s = n.toExponential(p).replace(/e([-+])(\d)$/, 'e$10$2'); else s = G.num(n, p || 1); if (n >= 0 && fl.includes('+')) s = '+' + s; }
        w = +w || 0; if (s.length < w) s = fl.includes('-') ? s.padEnd(w) : fl.includes('0') && c !== 's' ? (/^[-+]/.test(s) ? s[0] + s.slice(1).padStart(w - 1, '0') : s.padStart(w, '0')) : s.padStart(w); return s;
      });
      if (stop) break;
    } while (used && k < a.length);
    return { s: out, st };
  };
  /* a number the way awk and printf %g write it */
  G.num = (n, p) => { if (Number.isInteger(n) && Math.abs(n) < 1e16) return String(n); if (!isFinite(n)) return isNaN(n) ? 'nan' : n > 0 ? 'inf' : '-inf'; const s = n.toPrecision(p || 6); if (/e/.test(s)) { const [m, e] = s.split('e'); return (m.includes('.') ? m.replace(/\.?0+$/, '') : m) + 'e' + e[0] + e.slice(1).padStart(2, '0'); } return s.includes('.') ? s.replace(/\.?0+$/, '') : s; };
})();
