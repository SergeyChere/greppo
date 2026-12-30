/*
 * Greppo's computer, part 4: the commands for files and folders.
 *
 * A program is G.C.name = function (args, io, sh, name) and returns how it ended
 * (0: well). io.i is where it reads, io.o where it writes, io.e where it complains.
 * What it says is what the real program says, word for word: a child who has read a
 * message here knows it on a real computer.
 */
(function () {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis).GSH, C = G.C, E = G.E, In = G.In;
  const q = (s) => /^[\w@%+=:,./~-]+$/.test(s) ? "'" + s + "'" : s.includes("'") ? '"' + s + '"' : "'" + s + "'", cq = (s) => '\u2018' + s + '\u2019';
  G.q = q; G.cq = cq;

  /* The flags of a command. spec: 'lahn:' (n takes a value); long: {all: 'a', lines: 'n:'}. Gives {f, r} or null after a complaint. */
  G.flags = (a, spec, long, io, name, o) => {
    const f = Object.create(null), r = []; o = o || {}; let k = 0;
    const no = (t) => { io.e.w(`${name}: ${t}\nTry '${name} --help' for more information.\n`); return null; };
    for (; k < a.length; k++) {
      const x = a[k]; if (x === '--') { r.push(...a.slice(k + 1)); break; }
      if (x.startsWith('--')) {
        const m = /^--([^=]+)(?:=([^]*))?$/.exec(x); let key = m[1]; if (!(key in long)) { const c = Object.keys(long).filter((y) => y.startsWith(key)); if (c.length === 1) key = c[0]; else return no(`unrecognized option '${x}'`); }
        const s = long[key], c = s.replace(':', '').replace('?', ''); if (s.endsWith(':')) { const v = m[2] != null ? m[2] : a[++k]; if (v == null) return no(`option '--${key}' requires an argument`); (f[c] = v); (f['all_' + c] = f['all_' + c] || []).push(v); } else f[c] = m[2] != null ? m[2] : true; continue;
      }
      if (x[0] === '-' && x.length > 1 && !(o.num && /^-\d/.test(x))) {
        for (let i = 1; i < x.length; i++) {
          const c = x[i], at = spec.indexOf(c); if (at < 0 || c === ':') return no(`invalid option -- '${c}'`);
          if (spec[at + 1] === ':') { const v = x.slice(i + 1) || a[++k]; if (v == null) return no(`option requires an argument -- '${c}'`); f[c] = v; (f['all_' + c] = f['all_' + c] || []).push(v); break; } f[c] = true;
        }
        continue;
      }
      r.push(x); if (o.stop) { r.push(...a.slice(k + 1)); break; }
    }
    return { f, r };
  };
  const flags = G.flags;
  /* yes or no? */
  G.ask = function* (io, t) { let l; if (io.i.tty) l = yield* io.i.line({ prompt: t }); else { io.e.w(t); l = yield* io.i.line(); } return /^\s*[yY]/.test(l || ''); };
  const ask = G.ask, MON = G.MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], z2 = (x) => String(x).padStart(2, '0');
  G.rights = (n) => { const m = n.mode, f = (x, s, c) => (x & 4 ? 'r' : '-') + (x & 2 ? 'w' : '-') + (s ? (x & 1 ? c : c.toUpperCase()) : x & 1 ? 'x' : '-'); return (n.t === 'd' ? 'd' : n.t === 'l' ? 'l' : n.t === 'c' ? (n.dev === 'disk' ? 'b' : 'c') : '-') + f(m >> 6 & 7, m & 0o4000, 's') + f(m >> 3 & 7, m & 0o2000, 's') + f(m & 7, m & 0o1000, 't'); };
  G.human = (b) => { if (b < 1024) return String(b); const U = 'KMGTP'; let k = -1; while (b >= 1024 && k < 4) { b /= 1024; k++; } return (b < 10 ? (Math.ceil(b * 10) / 10).toFixed(1) : String(Math.ceil(b))) + U[k]; };
  const ids = new WeakMap(); let nextId = 131073; G.inode = (n) => { if (!ids.has(n.i)) ids.set(n.i, nextId++); return ids.get(n.i); };
  const blocks = (n) => n.t === 'l' || n.t === 'c' ? 0 : n.t === 'd' ? 4 : Math.ceil(n.size / 4096) * 4;
  const links = (n) => n.t === 'd' ? 2 + Object.values(n.ch).filter((x) => x.t === 'd').length : n.i.n;
  const rootish = (sh, n) => G.holds(n, sh.sys.home || sh.sys.root);          // the home folder and what it stands in

  /* ---- packed files ---- an archive is a text that begins with a magic mark, its make-believe size and what is in it ---- */
  const MAGIC = { gz: '\u001f\u008b\b', bz2: 'BZh9', zip: 'PK\u0003\u0004', tar: 'ustar\u0000' };
  G.pack = (kind, data, size) => MAGIC[kind] + size.toString(16).padStart(8, '0') + JSON.stringify(data).replace(/[^]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x2800));
  G.unpack = (t) => { for (const k in MAGIC) if (t.startsWith(MAGIC[k])) { const h = MAGIC[k].length; try { return { kind: k, size: parseInt(t.slice(h, h + 8), 16), data: JSON.parse(t.slice(h + 8).replace(/\n$/, '').replace(/[^]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x2800))) }; } catch (e) { return null; } } return null; };
  G.weigh = (t) => { const c = t.charCodeAt(0); if (c === 0x1f || c === 0x42 || c === 0x50 || c === 0x75) for (const k in MAGIC) if (t.startsWith(MAGIC[k])) return parseInt(t.substr(MAGIC[k].length, 8), 16) || G.bytes(t); return G.bytes(t); };
  const squeeze = (n) => Math.max(20, Math.round(n * 0.55) + 24);
  const freeze = (n, p) => { const e = { p, t: n.t, m: n.mode, d: n.mt }; if (n.t === 'f') e.x = n.text; if (n.t === 'l') e.to = n.to; return e; };
  /* put the things of an archive into a folder */
  function* thaw(sh, io, list, base, say, over) {
    for (const e of list) {
      const p = e.p.replace(/^\/+/, '').replace(/\/$/, ''), parts = p.split('/'), name = parts.pop(); let d = base; if (!p || p === '.') continue;
      for (const x of parts) { if (!x || x === '.') continue; let y = d.ch[x]; if (!y) y = sh.newDir(d, x); d = y; if (d.t !== 'd') break; }
      if (d.t !== 'd' || !sh.can(d, 2)) { io.e.w(`${over ? 'error:  cannot create ' + p : 'tar: ' + e.p + ': Cannot open: ' + E.perm}\n`); continue; }
      const old = d.ch[name]; if (e.t === 'd') { if (!old) { const n = sh.newDir(d, name); n.mode = e.m; } if (say) say(e, !!old); continue; }
      if (old && over) { const a = yield* over(e, old); if (!a) continue; }
      if (say) say(e, !!old); if (old) G.unlink(old);
      if (e.t === 'l') sh.add(d, G.L(name, e.to)); else { const n = sh.newFile(d, name, ''); n.text = e.x || ''; n.mode = e.m; n.mt = e.d; }
    }
  }
  /* a folder and everything in it, as a list of archive entries */
  const gather = (n, p, out, skip) => { if (skip && skip(p, n)) return out; out.push(freeze(n, n.t === 'd' ? p.replace(/\/?$/, '/') : p)); if (n.t === 'd') G.keys(n).forEach((k) => gather(n.ch[k], p.replace(/\/$/, '') + '/' + k, out, skip)); return out; };

  /* ---- looking around ---- */
  const when = G.when = (mt) => { const d = new Date(mt), old = Math.abs(G.now() - mt) > 182 * 864e5; return `${MON[d.getMonth()]} ${String(d.getDate()).padStart(2)} ` + (old ? ' ' + d.getFullYear() : `${z2(d.getHours())}:${z2(d.getMinutes())}`); };
  const paint = (n, s) => { const c = n.t === 'd' ? (n.mode & 0o1000 ? '30;42' : '01;34') : n.t === 'l' ? '01;36' : n.t === 'c' ? '01;33' : n.mode & 0o111 ? '01;32' : /\.(tar|t?gz|bz2|zip|xz|deb)$/.test(n.name) ? '01;31' : /\.(jpe?g|png|gif|bmp|svg|mp4)$/.test(n.name) ? '01;35' : ''; return c ? `\x1b[${c}m${s}\x1b[0m` : s; };
  /* names in columns, as many as fit into the window */
  G.grid = (names, wide, looks) => {
    const L = names.map((s) => [...s].length), N = names.length; if (!N) return '';
    for (let rows = 1; rows <= N; rows++) {
      const cols = Math.ceil(N / rows), w = []; for (let c = 0; c < cols; c++) w.push(Math.max(...L.slice(c * rows, (c + 1) * rows)) + 2);
      if (w.reduce((a, b) => a + b, 0) - 2 > wide && rows < N) continue;
      let out = ''; for (let r = 0; r < rows; r++) { let l = ''; for (let c = 0; c < cols; c++) { const i = c * rows + r; if (i >= N) break; l += looks[i] + (i + rows < N ? ' '.repeat(w[c] - L[i]) : ''); } out += l + '\n'; } return out;
    }
    return '';
  };
  C.ls = C.dir = C.vdir = function (a, io, sh) {
    const z = flags(a, 'alAhtSrRd1FinpgoGsuUcXCxmLHkqQNbBv', { all: 'a', 'almost-all': 'A', 'human-readable': 'h', reverse: 'r', recursive: 'R', directory: 'd', classify: 'F', inode: 'i', color: 'K', size: 's', sort: 'Y:', time: 'Z:', 'group-directories-first': 'g1', full: 'l' }, io, 'ls'); if (!z) return 2;
    const f = z.f, col = f.K === 'always' || io.o.tty && f.K !== 'never', tty = io.o.tty, put = (s, l) => { if (tty) io.o.w(s, l); else io.o.w(col ? l : s); }; let st = 0; if (f.Y === 'time') f.t = true; if (f.Y === 'size') f.S = true; if (f.n || f.g || f.o) f.l = true;
    const nm = (s) => tty && !f.N && /[\s'"*?<>|&;()$`\\!#]/.test(s) ? (s.includes("'") ? '"' + s + '"' : "'" + s + "'") : s;
    const mark = (n) => f.F ? (n.t === 'd' ? '/' : n.t === 'l' ? '@' : n.mode & 0o111 && n.t === 'f' ? '*' : '') : f.p && n.t === 'd' ? '/' : '';
    const order = (L) => { L.sort((x, y) => x.s < y.s ? -1 : x.s > y.s ? 1 : 0); if (f.t) L.sort((x, y) => y.n.mt - x.n.mt); else if (f.S) L.sort((x, y) => y.n.size - x.n.size); if (f.r) L.reverse(); if (f.g1) L.sort((x, y) => (y.n.t === 'd') - (x.n.t === 'd')); return L; };
    const list = (L, total) => {
      const look = (e) => { const s = nm(e.s), c = col ? paint(e.n, s) : s; return c + (e.n.t === 'l' && f.l ? '' : mark(e.n)); }, plain = (e) => e.s + mark(e.n), id = (e) => f.i ? String(G.inode(e.n)) + ' ' : '';
      if (f.l) {
        const own = (n) => f.n ? String(n.uid) : sh.sys.uname(n.uid), grp = (n) => f.n ? String(n.gid) : sh.sys.gname(n.gid), size = (n) => n.t === 'c' ? (n.dev === 'disk' ? '8, 0' : '1, 3') : f.h ? G.human(n.size) : String(n.size), W = (g) => Math.max(0, ...L.map((e) => g(e.n).length)), w = [W((n) => String(links(n))), W(own), W(grp), W(size)];
        if (total) io.o.w(`total ${f.h ? (L.length ? G.human(L.reduce((s, e) => s + blocks(e.n), 0) * 1024) : 0) : L.reduce((s, e) => s + blocks(e.n), 0)}\n`);
        L.forEach((e) => { const n = e.n, l = `${id(e)}${G.rights(n)} ${String(links(n)).padStart(w[0])} ${f.g ? '' : own(n).padEnd(w[1]) + ' '}${f.o || f.G ? '' : grp(n).padEnd(w[2]) + ' '}${size(n).padStart(w[3])} ${when(n.mt)} `, to = n.t === 'l' ? ' -> ' + n.to : ''; put(l + plain(e) + to + '\n', l + look(e) + to + '\n'); });
      } else if (tty && !f['1']) { io.o.w(L.map((e) => id(e) + plain(e) + '\n').join(''), G.grid(L.map((e) => id(e) + nm(e.s) + mark(e.n)), sh.sys.cols || 80, L.map((e) => id(e) + look(e)))); }
      else L.forEach((e) => put(id(e) + plain(e) + '\n', id(e) + look(e) + '\n'));
    };
    const inside = (d) => { const L = Object.keys(d.ch).filter((k) => f.a || f.A || k[0] !== '.').map((k) => ({ s: k, n: d.ch[k] })); if (f.a) L.push({ s: '.', n: d }, { s: '..', n: d.parent || d }); return order(L); };
    const files = [], dirs = [];
    (z.r.length ? z.r : ['.']).forEach((p) => { let r = sh.walk(p, { stay: f.l || f.d || f.i || f.F }); if (r.n && r.n.t === 'l' && !f.l && !f.d) { const t = sh.walk(p); if (t.n) r = t; } if (r.n && r.n.t === 'l' && /\/$/.test(p)) r = sh.walk(p); if (!r.n) { io.e.w(`ls: cannot access ${q(p)}: ${r.err}\n`); st = 2; return; } (r.n.t === 'd' && !f.d ? dirs : files).push({ s: p, n: r.n }); });
    if (files.length) list(order(files), false);
    let first = !files.length; const many = dirs.length + files.length > 1 || f.R || st && z.r.length > 1;
    const show = (e) => {
      if (!sh.can(e.n, 4)) { io.e.w(`ls: cannot open directory ${q(e.s)}: ${E.perm}\n`); st = 2; return; }
      if (many) { io.o.w((first ? '' : '\n') + e.s + ':\n'); } first = false; const L = inside(e.n); list(L, true);
      if (f.R) L.forEach((x) => { if (x.n.t === 'd' && x.s !== '.' && x.s !== '..') show({ s: e.s.replace(/\/$/, '') + '/' + x.s, n: x.n }); });
    };
    order(dirs).forEach(show); return st;
  };
  C.tree = function (a, io, sh) {
    const z = flags(a, 'adL:fpshCn', { noreport: 'N', dirsfirst: 'D' }, io, 'tree'); if (!z) return 1; const max = z.f.L ? +z.f.L : 99; let nd = 0, nf = 0, st = 0;
    (z.r.length ? z.r : ['.']).forEach((p) => {
      const r = sh.walk(p); if (!r.n || r.n.t !== 'd') { io.o.w(`${p}  [error opening dir]\n`); st = 2; return; }
      const say = (n, s) => io.o.w(s, io.o.tty ? s.replace(/([^\n]*)\n$/, (m, l) => l.slice(0, l.length - n.name.length) + paint(n, n.name) + '\n') : undefined);
      io.o.w(p + '\n', io.o.tty ? paint(r.n, p) + '\n' : undefined); nd++;
      const rec = (d, pre, lv) => { if (lv > max) return; const K = G.keys(d).filter((k) => (z.f.a || k[0] !== '.') && (!z.f.d || d.ch[k].t === 'd')); K.forEach((k, i) => { const n = d.ch[k], last = i === K.length - 1; const to = n.t === 'l' ? sh.sys.walk(k, d).n : n; if (to && to.t === 'd') nd++; else nf++; const l = pre + (last ? '\u2514\u2500\u2500 ' : '\u251c\u2500\u2500 ') + k; if (n.t === 'l') io.o.w(l + ' -> ' + n.to + '\n'); else say(n, l + '\n'); if (n.t === 'd') rec(n, pre + (last ? '    ' : '\u2502\u00a0\u00a0 '), lv + 1); }); };
      rec(r.n, '', 1);
    });
    if (!z.f.N) io.o.w(`\n${nd} director${nd === 1 ? 'y' : 'ies'}${z.f.d ? '' : `, ${nf} file${nf === 1 ? '' : 's'}`}\n`); return st;
  };

  /* ---- making ---- */
  C.mkdir = function (a, io, sh) {
    const z = flags(a, 'pvm:', { parents: 'p', verbose: 'v', mode: 'm:' }, io, 'mkdir'); if (!z) return 1; let st = 0;
    if (!z.r.length) { io.e.w("mkdir: missing operand\nTry 'mkdir --help' for more information.\n"); return 1; }
    const made = (n, p) => { if (z.f.m) { const m = G.chmod(z.f.m, 0o777, true, 0); if (m != null) n.mode = m; } if (z.f.v) io.o.w(`mkdir: created directory ${q(p)}\n`); };
    z.r.forEach((p) => {
      if (!z.f.p) { const s = sh.spot(p); if (s.n) { io.e.w(`mkdir: cannot create directory ${cq(p)}: ${E.is}\n`); st = 1; return; } if (s.err) { io.e.w(`mkdir: cannot create directory ${cq(p)}: ${s.err}\n`); st = 1; return; } made(sh.newDir(s.dir, s.name), p); return; }
      let cur = p[0] === '/' ? sh.sys.root : sh.cwd, at = p[0] === '/' ? '/' : ''; for (const x of p.split('/').filter((y) => y)) { at += x; const r = sh.sys.walk(x, cur, sh.user); let n = r.n; if (!n) { if (!sh.can(cur, 2)) { io.e.w(`mkdir: cannot create directory ${cq(at)}: ${E.perm}\n`); st = 1; return; } n = sh.newDir(cur, x); made(n, at); } if (n.t !== 'd') { io.e.w(`mkdir: cannot create directory ${cq(at)}: ${at.length < p.length ? E.notdir : E.is}\n`); st = 1; return; } cur = n; at += '/'; }
    });
    return st;
  };
  C.rmdir = function (a, io, sh) {
    const z = flags(a, 'pv', { parents: 'p', verbose: 'v' }, io, 'rmdir'); if (!z) return 1; let st = 0; if (!z.r.length) { io.e.w("rmdir: missing operand\nTry 'rmdir --help' for more information.\n"); return 1; }
    const one = (p) => { if (z.f.v) io.o.w(`rmdir: removing directory, ${q(p)}\n`); const r = sh.walk(p, { stay: true }), no = (e) => { io.e.w(`rmdir: failed to remove ${q(p)}: ${e}\n`); st = 1; return false; }; if (!r.n) return no(r.err); if (r.n.t !== 'd') return no(E.notdir); if (Object.keys(r.n.ch).length) return no(E.full); if (/(^|\/)\.$/.test(p)) return no('Invalid argument'); if (r.n === sh.sys.home || !r.n.parent || !sh.can(r.n.parent, 2)) return no(E.perm); G.unlink(r.n); return true; };
    z.r.forEach((p) => { if (one(p) && z.f.p) { let d = p.replace(/\/+$/, ''); while (d.includes('/')) { d = d.replace(/\/[^/]*$/, ''); if (!d || !one(d)) break; } } }); return st;
  };
  C.touch = function (a, io, sh) {
    const z = flags(a, 'acmr:t:d:h', { 'no-create': 'c', date: 'd:', reference: 'r:' }, io, 'touch'); if (!z) return 1; let st = 0, t = G.now(); if (!z.r.length) { io.e.w("touch: missing file operand\nTry 'touch --help' for more information.\n"); return 1; }
    if (z.f.d) { t = G.date(z.f.d); if (t == null) { io.e.w(`touch: invalid date format ${cq(z.f.d)}\n`); return 1; } } if (z.f.r) { const r = sh.walk(z.f.r); if (r.n) t = r.n.mt; } if (z.f.t) { const m = /^(\d{4})?(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(z.f.t); if (m) t = +new Date(m[1] || new Date().getFullYear(), m[2] - 1, m[3], m[4], m[5]); }
    z.r.forEach((p) => { const s = sh.spot(p); if (s.n) { if (!sh.can(s.n, 2) && s.n.uid !== sh.uid) { io.e.w(`touch: cannot touch ${q(p)}: ${E.perm}\n`); st = 1; } else if (s.n.t !== 'c') s.n.mt = t; return; } if (/\/$/.test(p)) { io.e.w(`touch: setting times of ${q(p)}: ${E.no}\n`); st = 1; return; } if (s.err) { io.e.w(`touch: cannot touch ${q(p)}: ${s.err}\n`); st = 1; return; } if (!z.f.c) sh.newFile(s.dir, s.name).mt = t; }); return st;
  };
  C.mktemp = function (a, io, sh) {
    const z = flags(a, 'dup:tq', { directory: 'd', tmpdir: 'p?', suffix: 's:' }, io, 'mktemp'); if (!z) return 1; const tpl = z.r[0] || '/tmp/tmp.XXXXXXXXXX', rnd = G.rnd || Math.random, AB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    if (!/XXX/.test(tpl)) { io.e.w(`mktemp: too few X's in template ${cq(tpl)}\n`); return 1; } const p = tpl.replace(/X+(?=[^X]*$)/, (m) => [...m].map(() => AB[Math.floor(rnd() * AB.length)]).join('')) + (z.f.s || ''), s = sh.spot(p); if (!s.dir) { io.e.w(`mktemp: failed to create ${z.f.d ? 'directory' : 'file'} via template ${cq(tpl)}: ${s.err}\n`); return 1; }
    if (!z.f.u) (z.f.d ? sh.newDir(s.dir, s.name) : sh.newFile(s.dir, s.name)).mode = z.f.d ? 0o700 : 0o600; io.o.w(p + '\n'); return 0;
  };
  C.truncate = function (a, io, sh) { const z = flags(a, 's:c', { size: 's:' }, io, 'truncate'); if (!z) return 1; const n = /^([-+]?)(\d+)([KMG]?)$/.exec(z.f.s || ''); if (!n) { io.e.w("truncate: you must specify either '--size' or '--reference'\n"); return 1; } const k = +n[2] * { '': 1, K: 1024, M: 1048576, G: 1073741824 }[n[3]]; z.r.forEach((p) => { const s = sh.spot(p), f = s.n || (s.dir ? sh.newFile(s.dir, s.name) : null); if (!f) return; const len = n[1] === '+' ? f.text.length + k : n[1] === '-' ? f.text.length - k : k; if (len > 1e6) { f.text = G.pack('tar', { hole: 1 }, len); } else f.text = f.text.slice(0, len).padEnd(len, '\0'); }); return 0; };

  /* ---- copying, moving, deleting ---- */
  const into = (p, name) => p.replace(/\/?$/, '/') + name, last = (p) => p.replace(/\/+$/, '').split('/').pop() || '/';
  function* copy(sh, io, n, dir, name, from, to, f, who) {                              // one thing (and what is in it); from, to: as they are written
    let st = 0; const old = dir.ch[name], tgt = old && old.t === 'l' ? sh.sys.walk(old.to, dir, sh.user).n || old : old;
    if (n.t === 'd') {
      if (tgt && tgt.t !== 'd') { io.e.w(`${who}: cannot overwrite non-directory ${q(to)} with directory ${q(from)}\n`); return 1; }
      let d = tgt; if (!d) { if (!sh.can(dir, 2)) { io.e.w(`${who}: cannot create directory ${q(to)}: ${E.perm}\n`); return 1; } d = sh.newDir(dir, name); if (f.a || f.p) { d.mode = n.mode; } if (f.v) io.o.w(`${q(from)} -> ${q(to)}\n`); }
      if (!sh.can(n, 4) || !sh.can(n, 1)) { io.e.w(`${who}: cannot access ${q(from)}: ${E.perm}\n`); return 1; }
      const K = G.keys(n); for (const k of K) st = (yield* copy(sh, io, n.ch[k], d, k, into(from, k), into(to, k), f, who)) || st; if (f.a) d.mt = n.mt; return st;
    }
    if (tgt && tgt.i === n.i) { io.e.w(`${who}: ${q(from)} and ${q(to)} are the same file\n`); return 1; }
    if (tgt && tgt.t === 'd') { io.e.w(`${who}: cannot overwrite directory ${q(to)} with non-directory\n`); return 1; }
    if (tgt && f.n) return 0; if (tgt && f.u && tgt.mt >= n.mt) return 0;
    if (tgt && f.i && !(yield* ask(io, `${who}: overwrite ${q(to)}? `))) return 1;
    if (n.t === 'f' && !sh.can(n, 4)) { io.e.w(`${who}: cannot open ${q(from)} for reading: ${E.perm}\n`); return 1; }
    if (n.t === 'l' && (f.a || f.d || f.R0)) { if (old) G.unlink(old); sh.add(dir, G.L(name, n.to)); if (f.v) io.o.w(`${q(from)} -> ${q(to)}\n`); return 0; }
    const src = n.t === 'l' ? sh.sys.walk(n.to, n.parent, sh.user).n : n; if (!src || src.t === 'd') { io.e.w(`${who}: cannot stat ${q(from)}: ${E.no}\n`); return 1; }
    if (tgt) { if (tgt.t === 'c') return 0; if (!sh.can(tgt, 2)) { if (!f.f) { io.e.w(`${who}: cannot create regular file ${q(to)}: ${E.perm}\n`); return 1; } G.unlink(tgt); return yield* copy(sh, io, n, dir, name, from, to, f, who); } tgt.text = src.t === 'c' ? '' : src.text; } else { if (!sh.can(dir, 2)) { io.e.w(`${who}: cannot create regular file ${q(to)}: ${E.perm}\n`); return 1; } const c = sh.newFile(dir, name); c.text = src.t === 'c' ? '' : src.text; c.mode = f.a || f.p ? src.mode : src.mode & ~sh.umask; if (f.a || f.p) c.mt = src.mt; if (sh.uid === 0 && f.a) { c.uid = src.uid; c.gid = src.gid; } }
    if (f.v) io.o.w(`${q(from)} -> ${q(to)}\n`); return 0;
  }
  C.cp = function* (a, io, sh) {
    const z = flags(a, 'rRaifvnupdlst:TPLH', { recursive: 'r', archive: 'a', interactive: 'i', force: 'f', verbose: 'v', 'no-clobber': 'n', update: 'u', preserve: 'p', 'target-directory': 't:', backup: 'b' }, io, 'cp'); if (!z) return 1;
    const f = z.f, r = z.r; if (f.R || f.a) f.r = true; f.R0 = f.r; let st = 0; if (f.t) r.push(f.t); if (!r.length) { io.e.w("cp: missing file operand\nTry 'cp --help' for more information.\n"); return 1; } if (r.length < 2) { io.e.w(`cp: missing destination file operand after ${q(r[0])}\nTry 'cp --help' for more information.\n`); return 1; }
    const to = r.pop(), t = sh.walk(to); if ((r.length > 1 || /\/$/.test(to)) && !(t.n && t.n.t === 'd') && !(r.length === 1 && f.r)) { io.e.w(r.length > 1 ? `cp: target ${q(to)}: ${t.n ? E.notdir : E.no}\n` : `cp: cannot create regular file ${q(to)}: ${E.notdir}\n`); return 1; }
    for (const p of r) {
      const s = sh.walk(p, { stay: f.r }); if (!s.n) { io.e.w(`cp: cannot stat ${q(p)}: ${s.err}\n`); st = 1; continue; } if (s.n.t === 'd' && !f.r) { io.e.w(`cp: -r not specified; omitting directory ${q(p)}\n`); st = 1; continue; }
      let dir, name, dest = to; if (t.n && t.n.t === 'd') { dir = t.n; name = /(^|\/)\.\.?\/?$/.test(p) ? null : last(p); dest = into(to, name || ''); } else { const x = sh.walk(to.replace(/\/+$/, ''), { stay: true }); if (!x.dir) { io.e.w(`cp: cannot create ${s.n.t === 'd' ? 'directory' : 'regular file'} ${q(to)}: ${x.err}\n`); st = 1; continue; } dir = x.dir; name = x.name; dest = to.replace(/\/+$/, ''); }
      if (s.n.t === 'd' && G.holds(s.n, dir)) { io.e.w(`cp: cannot copy a directory, ${q(p)}, into itself, ${q(dest)}\n`); st = 1; continue; }
      if (name == null) { for (const k of G.keys(s.n)) st = (yield* copy(sh, io, s.n.ch[k], dir, k, into(p, k), into(to, k), f, 'cp')) || st; continue; }
      st = (yield* copy(sh, io, s.n, dir, name, p, dest, f, 'cp')) || st;
    }
    return st;
  };
  C.mv = function* (a, io, sh) {
    const z = flags(a, 'ifvnut:Tb', { interactive: 'i', force: 'f', verbose: 'v', 'no-clobber': 'n', update: 'u', 'target-directory': 't:' }, io, 'mv'); if (!z) return 1;
    const f = z.f, r = z.r; let st = 0; if (f.t) r.push(f.t); if (!r.length) { io.e.w("mv: missing file operand\nTry 'mv --help' for more information.\n"); return 1; } if (r.length < 2) { io.e.w(`mv: missing destination file operand after ${q(r[0])}\nTry 'mv --help' for more information.\n`); return 1; }
    const to = r.pop(), t = sh.walk(to); if (r.length > 1 && !(t.n && t.n.t === 'd')) { io.e.w(`mv: target ${q(to)}: ${t.n ? E.notdir : E.no}\n`); return 1; }
    for (const p of r) {
      const s = sh.walk(p.replace(/(.)\/+$/, '$1'), { stay: true }), no = (m) => { io.e.w('mv: ' + m + '\n'); st = 1; }; if (!s.n) { no(`cannot stat ${q(p)}: ${s.err}`); continue; }
      let dir, name, dest = to; if (t.n && t.n.t === 'd') { dir = t.n; name = last(p) === '.' || last(p) === '..' ? s.n.name : last(p); dest = into(to, name); } else { const x = sh.walk(to.replace(/(.)\/+$/, '$1'), { stay: true }); if (!x.dir) { no(`cannot move ${q(p)} to ${q(to)}: ${x.err}`); continue; } dir = x.dir; name = x.name; if (/\/$/.test(to) && s.n.t !== 'd') { no(`cannot move ${q(p)} to ${q(to)}: ${E.notdir}`); continue; } dest = to.replace(/(.)\/+$/, '$1'); }
      const n = s.n, old = dir.ch[name]; if (old === n || old && old.i === n.i && old !== n) { no(`${q(p)} and ${q(dest)} are the same file`); continue; }
      if (n.t === 'd' && G.holds(n, dir)) { no(rootish(sh, n) ? `cannot move ${q(p)} to ${q(dest)}: ${E.busy}` : `cannot move ${q(p)} to a subdirectory of itself, ${q(dest)}`); continue; } if (rootish(sh, n) && n.t === 'd') { no(`cannot move ${q(p)} to ${q(dest)}: ${E.busy}`); continue; }
      if (!n.parent || !sh.can(n.parent, 2) || !sh.can(dir, 2)) { no(`cannot move ${q(p)} to ${q(dest)}: ${E.perm}`); continue; } if (n.parent.mode & 0o1000 && n.uid !== sh.uid && sh.uid) { no(`cannot move ${q(p)} to ${q(dest)}: ${E.op}`); continue; }
      if (old) { if (old.t === 'd' && n.t !== 'd') { no(`cannot overwrite directory ${q(dest)} with non-directory`); continue; } if (old.t !== 'd' && n.t === 'd') { no(`cannot overwrite non-directory ${q(dest)} with directory ${q(p)}`); continue; } if (old.t === 'd' && Object.keys(old.ch).length) { no(`cannot overwrite ${q(dest)}: ${E.full}`); continue; } if (f.n) continue; if (f.u && old.mt >= n.mt) continue; if (f.i && !(yield* ask(io, `mv: overwrite ${q(dest)}? `))) { st = 1; continue; } if (!f.f && !f.i && io.i.tty && !sh.can(old, 2) && old.t === 'f' && !(yield* ask(io, `mv: replace ${q(dest)}, overriding mode ${(old.mode & 0o7777).toString(8).padStart(4, '0')} (${G.rights(old).slice(1)})? `))) { st = 1; continue; } }
      if (old) G.unlink(old); delete n.parent.ch[n.name]; n.parent.i.mt = G.now(); n.name = name; G.put(dir, n); if (f.v) io.o.w(`renamed ${q(p)} -> ${q(dest)}\n`);
    }
    return st;
  };
  C.rm = function* (a, io, sh) {
    const z = flags(a, 'rRfivId', { recursive: 'r', force: 'f', interactive: 'i', verbose: 'v', dir: 'd', 'no-preserve-root': 'P', 'preserve-root': 'p' }, io, 'rm'); if (!z) return 1; const f = z.f; let st = 0; if (f.R) f.r = true; if (!z.r.length) { if (f.f) return 0; io.e.w("rm: missing operand\nTry 'rm --help' for more information.\n"); return 1; }
    const kind = (n) => n.t === 'd' ? 'directory' : n.t === 'l' ? 'symbolic link' : n.size ? 'regular file' : 'regular empty file';
    const kill = function* (n, p) {
      if (!n.parent || !sh.can(n.parent, 2) || n.parent.mode & 0o1000 && n.uid !== sh.uid && sh.uid) { io.e.w(`rm: cannot remove ${q(p)}: ${n.parent && sh.can(n.parent, 2) ? E.op : E.perm}\n`); st = 1; return false; }
      if (n.t === 'd') { const K = G.keys(n); if (K.length) { if (f.i && !(yield* ask(io, `rm: descend into directory ${q(p)}? `))) return false; if (!sh.can(n, 4) || !sh.can(n, 1)) { io.e.w(`rm: cannot remove ${q(p)}: ${E.perm}\n`); st = 1; return false; } let ok = true; for (const k of K) if (!(yield* kill(n.ch[k], into(p, k)))) ok = false; if (!ok) return false; } if (f.i && !(yield* ask(io, `rm: remove directory ${q(p)}? `))) return false; G.unlink(n); if (f.v) io.o.w(`removed directory ${q(p)}\n`); return true; }
      if (f.i) { if (!(yield* ask(io, `rm: remove ${!sh.can(n, 2) && n.t === 'f' ? 'write-protected ' : ''}${kind(n)} ${q(p)}? `))) return false; } else if (!f.f && n.t === 'f' && !sh.can(n, 2) && io.i.tty && !(yield* ask(io, `rm: remove write-protected ${kind(n)} ${q(p)}? `))) return false;
      G.unlink(n); if (f.v) io.o.w(`removed ${q(p)}\n`); return true;
    };
    for (const p of z.r) {
      if (/(^|\/)\.\.?\/*$/.test(p)) { io.e.w(`rm: refusing to remove '.' or '..' directory: skipping ${q(p)}\n`); st = 1; continue; }
      const s = sh.walk(p, { stay: true }), n = s.n; if (!n) { if (!f.f || s.err !== E.no) { io.e.w(`rm: cannot remove ${q(p)}: ${s.err}\n`); st = 1; } continue; }
      if (n === sh.sys.root && f.r) { io.e.w("rm: it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe\n"); st = 1; continue; }
      if (n.t === 'd' && !f.r && !(f.d && !Object.keys(n.ch).length)) { io.e.w(`rm: cannot remove ${q(p)}: ${E.dir}\n`); st = 1; continue; }
      if (rootish(sh, n)) { io.e.w(`rm: cannot remove ${q(p)}: ${E.busy} (this game keeps your home folder safe)\n`); st = 1; continue; }
      const here = n.t === 'd' && G.holds(n, sh.cwd) ? n.parent : null; if ((yield* kill(n, p)) && here && sh.tty) sh.cwd = here;
    }
    return st;
  };
  C.ln = function (a, io, sh) {
    const z = flags(a, 'sfvnrTi', { symbolic: 's', force: 'f', verbose: 'v' }, io, 'ln'); if (!z) return 1; const f = z.f, r = z.r; let st = 0; if (!r.length) { io.e.w("ln: missing file operand\nTry 'ln --help' for more information.\n"); return 1; } const to = r.length > 1 ? r.pop() : '.', t = sh.walk(to), D = t.n && t.n.t === 'd' && !(f.n && sh.walk(to, { stay: true }).n.t === 'l');
    r.forEach((p) => { const kind = f.s ? 'symbolic link' : 'hard link', dest = D ? (to === '.' ? './' : into(to, '')) + last(p) : to, no = (m) => { io.e.w('ln: ' + m + '\n'); st = 1; }; const src = f.s ? null : sh.walk(p, { stay: true }); if (src && !src.n) return no(`failed to access ${q(p)}: ${src.err}`); if (src && src.n.t === 'd') return no(`${p}: hard link not allowed for directory`); const x = sh.walk(D ? into(to, last(p)) : to.replace(/(.)\/+$/, '$1'), { stay: true }); if (x.n) { if (!f.f) return no(`failed to create ${kind} ${q(dest)}: ${E.is}`); G.unlink(x.n); } const s = sh.walk(D ? into(to, last(p)) : to, { stay: true }); if (!s.dir) return no(`failed to create ${kind} ${q(dest)}: ${s.err}`); if (!sh.can(s.dir, 2)) return no(`failed to create ${kind} ${q(dest)}: ${E.perm}`); if (f.s) sh.add(s.dir, G.L(s.name, p)); else { const n = new G.Node('f', s.name, 0); n.i = src.n.i; n.i.n++; G.put(s.dir, n); } if (f.v) io.o.w(`${q(dest)} ${f.s ? '->' : '=>'} ${q(p)}\n`); return 0; }); return st;
  };
  C.readlink = function (a, io, sh) { const z = flags(a, 'fen', {}, io, 'readlink'); if (!z) return 1; let st = 0; z.r.forEach((p) => { if (z.f.f || z.f.e) { const r = sh.walk(p); if (r.n) io.o.w(G.abspath(r.n) + '\n'); else if (r.dir && z.f.f) io.o.w(G.abspath(r.dir).replace(/\/$/, '') + '/' + r.name + '\n'); else st = 1; return; } const r = sh.walk(p, { stay: true }); if (r.n && r.n.t === 'l') io.o.w(r.n.to + '\n'); else st = 1; }); return st; };
  C.realpath = function (a, io, sh) { const z = flags(a, 'esmLPqz', { 'relative-to': 'R:' }, io, 'realpath'); if (!z) return 1; let st = 0; if (!z.r.length) { io.e.w("realpath: missing operand\nTry 'realpath --help' for more information.\n"); return 1; } z.r.forEach((p) => { const r = sh.walk(p); if (r.n) io.o.w(G.abspath(r.n) + '\n'); else if (r.dir && !z.f.e) io.o.w(G.abspath(r.dir).replace(/\/$/, '') + '/' + r.name + '\n'); else { io.e.w(`realpath: ${p}: ${r.err}\n`); st = 1; } }); return st; };
  C.basename = function (a, io) { const z = flags(a, 'as:z', { multiple: 'a', suffix: 's:' }, io, 'basename'); if (!z) return 1; const suf = z.f.s || (!z.f.a && z.r.length === 2 ? z.r[1] : ''), L = z.f.a || z.f.s ? z.r : z.r.slice(0, 1); if (!L.length) { io.e.w("basename: missing operand\nTry 'basename --help' for more information.\n"); return 1; } if (!z.f.a && !z.f.s && z.r.length > 2) { io.e.w(`basename: extra operand ${cq(z.r[2])}\nTry 'basename --help' for more information.\n`); return 1; } L.forEach((p) => { let b = last(p); if (suf && b !== suf && b.endsWith(suf)) b = b.slice(0, -suf.length); io.o.w(b + '\n'); }); return 0; };
  C.dirname = function (a, io) { const z = flags(a, 'z', {}, io, 'dirname'); if (!z) return 1; if (!z.r.length) { io.e.w("dirname: missing operand\nTry 'dirname --help' for more information.\n"); return 1; } z.r.forEach((p) => { const s = p.replace(/(.)\/+$/, '$1'), k = s.lastIndexOf('/'); io.o.w((k < 0 ? '.' : k === 0 ? '/' : s.slice(0, k).replace(/(.)\/+$/, '$1')) + '\n'); }); return 0; };

  /* ---- what is it, how big is it ---- */
  const tzOff = (d) => { const o = -d.getTimezoneOffset(), s = o < 0 ? '-' : '+', v = Math.abs(o); return s + z2(Math.floor(v / 60)) + z2(v % 60); }, iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${z2(d.getMonth() + 1)}-${z2(d.getDate())} ${z2(d.getHours())}:${z2(d.getMinutes())}:${z2(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}000000 ${tzOff(d)}`; };
  const KIND = (n) => n.t === 'd' ? 'directory' : n.t === 'l' ? 'symbolic link' : n.t === 'c' ? (n.dev === 'disk' ? 'block special file' : 'character special file') : n.size ? 'regular file' : 'regular empty file';
  C.stat = function (a, io, sh) {
    const z = flags(a, 'c:Lft', { format: 'c:', printf: 'P:', dereference: 'L' }, io, 'stat'); if (!z) return 1; let st = 0; if (!z.r.length) { io.e.w("stat: missing operand\nTry 'stat --help' for more information.\n"); return 1; }
    z.r.forEach((p) => {
      const r = sh.walk(p, { stay: !z.f.L }), n = r.n; if (!n) { io.e.w(`stat: cannot statx ${q(p)}: ${r.err}\n`); st = 1; return; } const oct = (n.mode & 0o7777).toString(8), u = sh.sys.uname(n.uid), g = sh.sys.gname(n.gid);
      const F = { a: oct, A: G.rights(n), n: p, N: n.t === 'l' ? `${q(p)} -> ${q(n.to)}` : q(p), s: n.size, U: u, G: g, u: n.uid, g: n.gid, y: iso(n.mt), Y: Math.floor(n.mt / 1000), x: iso(n.mt), X: Math.floor(n.mt / 1000), z: iso(n.mt), w: iso(n.mt), F: KIND(n), h: links(n), i: G.inode(n), b: blocks(n) * 2, B: 512, m: '/' };
      const fmt = z.f.c != null ? z.f.c + '\n' : z.f.P != null ? G.unesc(z.f.P) : null; if (fmt != null) { io.o.w(fmt.replace(/%([a-zA-Z%])/g, (m, c) => c === '%' ? '%' : c in F ? F[c] : '?')); return; }
      io.o.w(`  File: ${p}${n.t === 'l' ? ' -> ' + n.to : ''}\n  Size: ${String(n.size).padEnd(10)}\tBlocks: ${String(blocks(n) * 2).padEnd(10)} IO Block: 4096   ${KIND(n)}\nDevice: 8,1\tInode: ${String(G.inode(n)).padEnd(11)} Links: ${links(n)}\nAccess: (${oct.padStart(4, '0')}/${G.rights(n)})  Uid: (${String(n.uid).padStart(5)}/${u.padStart(8)})   Gid: (${String(n.gid).padStart(5)}/${g.padStart(8)})\nAccess: ${iso(n.mt)}\nModify: ${iso(n.mt)}\nChange: ${iso(n.mt)}\n Birth: ${iso(n.mt)}\n`);
    }); return st;
  };
  G.fileKind = (n) => {
    if (n.t === 'd') return (n.mode & 0o1000 ? 'sticky, ' : '') + 'directory'; if (n.t === 'l') return 'symbolic link to ' + n.to; if (n.t === 'c') return n.dev === 'disk' ? 'block special (8/0)' : 'character special (1/3)'; const t = n.text, u = G.unpack(t); if (t === '') return 'empty';
    if (u) return u.kind === 'zip' ? 'Zip archive data, at least v2.0 to extract, compression method=deflate' : u.kind === 'tar' ? 'POSIX tar archive (GNU)' : u.kind === 'bz2' ? 'bzip2 compressed data, block size = 900k' : `gzip compressed data, ${u.data.name ? `was "${u.data.name}", ` : ''}from Unix, original size modulo 2^32 ${u.data.raw || 0}`;
    if (/^\u007fELF/.test(t)) return 'ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, stripped'; if (/^\u0089PNG|^PNG/.test(t)) { const at = t.indexOf('IHDR') + 4, b = (k) => t.charCodeAt(at + k), n = (k) => b(k) * 16777216 + b(k + 1) * 65536 + b(k + 2) * 256 + b(k + 3), ok = at > 4 && t.length >= at + 10; return `PNG image data, ${ok ? n(0) : 640} x ${ok ? n(4) : 480}, ${ok ? b(8) : 8}-bit/color ${ok && b(9) === 6 ? 'RGBA' : 'RGB'}, non-interlaced`; } if (/^(\u00ff\u00d8|JFIF|JPEG)/.test(t)) return 'JPEG image data, JFIF standard 1.01'; if (/^GIF8/.test(t)) { const b = (k) => t.charCodeAt(6 + k); return `GIF image data, version ${t.slice(3, 6)}, ${t.length >= 10 ? b(0) + b(1) * 256 : 320} x ${t.length >= 10 ? b(2) + b(3) * 256 : 200}`; } if (/^%PDF/.test(t)) return 'PDF document, version 1.7';
    const cr = /\r\n/.test(t), end = (cr ? ', with CRLF line terminators' : t.endsWith('\n') ? '' : ', with no line terminators'), enc = /[^\x00-\x7f]/.test(t) ? 'Unicode text, UTF-8 text' : 'ASCII text'; const m = /^#!\s*(\S+)(?:\s+(\S+))?/.exec(t);
    if (m) { const b = (m[1] === '/usr/bin/env' ? m[2] || '' : m[1]).split('/').pop(); return (b === 'bash' ? 'Bourne-Again shell' : b === 'sh' ? 'POSIX shell' : /^python/.test(b) ? 'Python' : b) + ' script, ' + enc + ' executable' + end; } if (/^\s*<!doctype html|^\s*<html/i.test(t)) return 'HTML document, ' + enc + end; if (/^\s*[{[]/.test(t)) { try { JSON.parse(t); return 'JSON text data'; } catch (e) { /* just text */ } } if (/^[^\n,]+(,[^\n,]+)+\n([^\n,]+(,[^\n,]+)+\n)+$/.test(t)) return 'CSV text'; if (/\0/.test(t)) return 'data'; return enc + end;
  };
  C.file = function (a, io, sh) { const z = flags(a, 'biLkz', { brief: 'b', mime: 'i', 'mime-type': 'M', dereference: 'L' }, io, 'file'); if (!z) return 1; if (!z.r.length) { io.e.w('Usage: file [-bcCdEhikLlNnprsSvzZ0] [--apple] [--extension] [--mime-encoding]\n            [--mime-type] [-e <testname>] [-F <separator>]  [-f <namefile>]\n            [-m <magicfiles>] [-P <parameter=value>] [--exclude-quiet]\n            <file> ...\n'); return 1; } const w = Math.max(...z.r.map((p) => p.length)) + 1; z.r.forEach((p) => { const r = sh.walk(p, { stay: !z.f.L }); let k = r.n ? !sh.can(r.n, 4) && r.n.t === 'f' ? `regular file, no read permission` : G.fileKind(r.n) : `cannot open \`${p}' (${r.err})`; if (r.n && (z.f.i || z.f.M)) { k = /directory/.test(k) ? 'inode/directory' : /text/.test(k) ? (/shell/.test(k) ? 'text/x-shellscript' : 'text/plain') : /PNG/.test(k) ? 'image/png' : /JPEG/.test(k) ? 'image/jpeg' : /gzip/.test(k) ? 'application/gzip' : /Zip/.test(k) ? 'application/zip' : k === 'empty' ? 'inode/x-empty' : 'application/octet-stream'; if (z.f.i) k += '; charset=' + (/text/.test(k) ? 'us-ascii' : 'binary'); } io.o.w(z.f.b ? k + '\n' : (p + ':').padEnd(w + 1) + k + '\n'); }); return 0; };
  const bulk = (n, seen) => { if (seen.has(n.i)) return 0; seen.add(n.i); return n.t === 'd' ? 4 + Object.values(n.ch).reduce((s, x) => s + bulk(x, seen), 0) : blocks(n); };
  C.du = function (a, io, sh) {
    const z = flags(a, 'shacbkmd:0', { 'human-readable': 'h', summarize: 's', all: 'a', total: 'c', 'max-depth': 'd:', bytes: 'b', si: 'h' }, io, 'du'); if (!z) return 1; const f = z.f; let st = 0, sum = 0; const max = f.s ? 0 : f.d != null ? +f.d : 99; const size = (k) => f.h ? (k ? G.human(k * 1024) : '0') : f.b ? String(k * 1024) : f.m ? String(Math.ceil(k / 1024)) : String(k), out = (k, p) => io.o.w(size(k) + '\t' + p + '\n');
    (z.r.length ? z.r : ['.']).forEach((p) => { const r = sh.walk(p, { stay: true }); if (!r.n) { io.e.w(`du: cannot access ${q(p)}: ${r.err}\n`); st = 1; return; } const seen = new Set(), rec = (n, at, lv) => { if (n.t !== 'd') { const k = f.b ? n.size / 1024 : blocks(n); if (lv === 0 || f.a && lv <= max) out(k, at); return k; } if (seen.has(n.i)) return 0; seen.add(n.i); let k = 4; if (!sh.can(n, 4)) { io.e.w(`du: cannot read directory ${q(at)}: ${E.perm}\n`); st = 1; } else G.keys(n).forEach((x) => { k += rec(n.ch[x], at === '/' ? '/' + x : at + '/' + x, lv + 1); }); if (lv <= max) out(k, at); return k; }; sum += rec(r.n, p.replace(/(.)\/+$/, '$1'), 0); }); if (f.c) out(sum, 'total'); return st;
  };
  C.df = function (a, io, sh) {
    const z = flags(a, 'hTaHikPx:t:', { 'human-readable': 'h', 'print-type': 'T', si: 'h' }, io, 'df'); if (!z) return 1; const K = 1048576, D = [['tmpfs', 'tmpfs', 0.77 * K, 2048, '/run'], ['/dev/sda1', 'ext4', 98 * K, 41 * K, '/'], ['tmpfs', 'tmpfs', 3.9 * K, 0, '/dev/shm'], ['tmpfs', 'tmpfs', 5120, 4, '/run/lock']].concat((sh.sys.mounts || []).map((m) => [m.dev, m.type, 14.5 * K, 2.1 * K, m.at])); let L = D, st = 0;
    if (z.r.length) L = z.r.map((p) => { const r = sh.walk(p); if (!r.n) { io.e.w(`df: ${p}: ${r.err}\n`); st = 1; return null; } const ap = G.abspath(r.n); return D.filter((d) => ap === d[4] || d[4] === '/' || ap.startsWith(d[4] + '/')).sort((x, y) => y[4].length - x[4].length)[0]; }).filter((x) => x);
    if (!L.length) return st; const sz = (k) => z.f.h ? (k ? G.human(k * 1024) : '0') : String(Math.round(k)), rows = [['Filesystem'].concat(z.f.T ? ['Type'] : [], z.f.h ? ['Size', 'Used', 'Avail', 'Use%'] : ['1K-blocks', 'Used', 'Available', 'Use%'], ['Mounted on'])].concat(L.map((d) => { const av = d[4] === '/' ? d[2] - d[3] - 4 * K : d[2] - d[3]; return [d[0]].concat(z.f.T ? [d[1]] : [], [sz(d[2]), sz(d[3]), sz(av), Math.ceil(d[3] * 100 / (d[3] + av)) + '%', d[4]]); })), n = rows[0].length, w = rows[0].map((x, i) => Math.max(i === 0 ? 14 : 5, ...rows.map((r) => r[i].length)));
    rows.forEach((r) => io.o.w(r.map((x, i) => i === n - 1 ? x : i === 0 || z.f.T && i === 1 ? x.padEnd(w[i]) : x.padStart(w[i] - (i > 0 && w[i] === 5 && x.length < 5 && i === n - 2 ? 1 : 0))).join(' ') + '\n')); return st;
  };

  /* ---- finding ---- */
  C.find = function* (a, io, sh) {
    const paths = []; let k = 0, st = 0; while (k < a.length && !/^[-(!]/.test(a[k])) paths.push(a[k++]); if (!paths.length) paths.push('.');
    let max = 99, min = 0, acts = false; const batch = [], bad = (t) => { throw new G.Bad(t); };
    const UN = { b: 512, c: 1, w: 2, k: 1024, M: 1048576, G: 1073741824 }, cmp = (s, v) => s[0] === '+' ? v > +s.slice(1) : s[0] === '-' ? v < +s.slice(1) : v === +s;
    const val = (t) => { if (k >= a.length) bad(`missing argument to \`${t}'`); return a[k++]; };
    function prim() {
      const t = a[k++];
      if (t === '(') { const e = or(); if (a[k] !== ')') bad("invalid expression; I was expecting to find a ')' somewhere but did not see one."); k++; return e; }
      if (t === '!' || t === '-not') { const e = prim(); return function* (x) { return !(yield* e(x)); }; }
      const is = (f) => function* (x) { return f(x); };
      switch (t) {
        case '-name': case '-iname': { const re = new RegExp('^(?:' + G.starRe([{ s: val(t), g: true }]) + ')$', t === '-iname' ? 'i' : ''); return is((x) => re.test(x.p === '/' ? '/' : last(x.p))); }
        case '-path': case '-ipath': case '-wholename': { const re = new RegExp('^(?:' + G.starRe([{ s: val(t), g: true }]) + ')$', t === '-ipath' ? 'i' : ''); return is((x) => re.test(x.p)); }
        case '-type': { const v = val(t); if (!/^[fdlbcps]$/.test(v)) bad(`Unknown argument to -type: ${v}`); return is((x) => v === 'f' ? x.n.t === 'f' : v === 'd' ? x.n.t === 'd' : v === 'l' ? x.n.t === 'l' : v === 'c' ? x.n.t === 'c' && x.n.dev !== 'disk' : v === 'b' ? x.n.dev === 'disk' : false); }
        case '-empty': return is((x) => x.n.t === 'd' ? !Object.keys(x.n.ch).length : x.n.t === 'f' && x.n.size === 0);
        case '-size': { const v = val(t), m = /^([-+]?)(\d+)([bcwkMG]?)$/.exec(v); if (!m) bad(`Invalid argument \`${v}' to -size`); const u = UN[m[3] || 'b']; return is((x) => { const s = Math.ceil(x.n.size / u), n = +m[2]; return m[1] === '+' ? s > n : m[1] === '-' ? s < n : s === n; }); }
        case '-mtime': case '-atime': case '-ctime': { const v = val(t); return is((x) => cmp(v, Math.floor((G.now() - x.n.mt) / 864e5))); } case '-mmin': { const v = val(t); return is((x) => cmp(v, Math.ceil((G.now() - x.n.mt) / 6e4))); }
        case '-newer': { const p = val(t), r = sh.walk(p); if (!r.n) bad(`${cq(p)}: ${r.err}`); return is((x) => x.n.mt > r.n.mt); }
        case '-user': { const u = val(t), y = sh.sys.user(u); if (!y) bad(`${cq(u)} is not the name of a known user`); return is((x) => x.n.uid === y.uid); } case '-group': { const y = sh.sys.group(val(t)); return is((x) => !!y && x.n.gid === y.gid); }
        case '-perm': { const v = val(t), m = parseInt(v.replace(/^[-/]/, ''), 8); return is((x) => v[0] === '-' ? (x.n.mode & m) === m : v[0] === '/' ? !!(x.n.mode & m) : (x.n.mode & 0o7777) === m); } case '-readable': return is((x) => sh.can(x.n, 4)); case '-writable': return is((x) => sh.can(x.n, 2)); case '-executable': return is((x) => sh.can(x.n, 1));
        case '-maxdepth': max = +val(t); return is(() => true); case '-mindepth': min = +val(t); return is(() => true); case '-true': return is(() => true); case '-false': return is(() => false); case '-prune': return is((x) => { x.prune = true; return true; });
        case '-print': acts = true; return is((x) => { io.o.w(x.p + '\n'); return true; }); case '-print0': acts = true; return is((x) => { io.o.w(x.p + '\0'); return true; }); case '-ls': acts = true; return is((x) => { io.o.w(`${String(G.inode(x.n)).padStart(9)} ${String(blocks(x.n)).padStart(6)} ${G.rights(x.n)} ${String(links(x.n)).padStart(3)} ${sh.sys.uname(x.n.uid).padEnd(8)} ${sh.sys.gname(x.n.gid).padEnd(8)} ${String(x.n.size).padStart(8)} ${when(x.n.mt)} ${x.p}\n`); return true; });
        case '-quit': return is(() => { throw { quit: 1 }; });
        case '-delete': acts = true; deep = true; return is((x) => { if (x.p === '.') return true; if (x.n.t === 'd' && Object.keys(x.n.ch).length) { io.e.w(`find: cannot delete ${cq(x.p)}: ${E.full}\n`); st = 1; return false; } if (rootish(sh, x.n) || !sh.can(x.n.parent, 2)) { io.e.w(`find: cannot delete ${cq(x.p)}: ${E.perm}\n`); st = 1; return false; } G.unlink(x.n); return true; });
        case '-exec': case '-ok': {
          acts = true; const c = []; let plus = false; for (;;) { if (k >= a.length) bad(`missing argument to \`${t}'`); const y = a[k++]; if (y === ';') break; if (y === '+' && c[c.length - 1] === '{}') { plus = true; break; } c.push(y); }
          if (plus) { const L = []; batch.push(function* () { if (L.length) yield* sh.exec(c.slice(0, -1).concat(L), io, { nofn: true }); }); return is((x) => { L.push(x.p); return true; }); }
          return function* (x) { const w = c.map((y) => y.split('{}').join(x.p)); if (t === '-ok' && !(yield* ask(io, `< ${w[0]} ... ${x.p} > ? `))) return false; if (!G.B[w[0]] && !sh.find(w[0]).path) { io.e.w(`find: ${cq(w[0])}: ${E.no}\n`); st = 1; return false; } return !(yield* sh.exec(w, io, { nofn: true })); };
        }
      }
      if (/^-/.test(t || '')) bad(`unknown predicate \`${t}'`); return bad(t == null ? 'expected an expression' : `paths must precede expression: \`${t}'\nfind: possible unquoted pattern after predicate \`-name'?`);
    }
    let deep = false;
    function and() { let e = prim(); while (k < a.length && a[k] !== ')' && a[k] !== '-o' && a[k] !== '-or') { if (a[k] === '-a' || a[k] === '-and') k++; const l = e, r = prim(); e = function* (x) { return (yield* l(x)) && (yield* r(x)); }; } return e; }
    function or() { let e = and(); while (a[k] === '-o' || a[k] === '-or') { k++; const l = e, r = and(); e = function* (x) { return (yield* l(x)) || (yield* r(x)); }; } return e; }
    let e; try { e = k < a.length ? or() : null; if (k < a.length) bad(`paths must precede expression: \`${a[k]}'`); } catch (x) { if (!(x instanceof G.Bad)) throw x; io.e.w('find: ' + x.message + '\n'); return 1; }
    const visit = function* (n, p, lv) {
      const x = { n, p }; const test = function* () { if (lv >= min && (!e || (yield* e(x))) && !acts) io.o.w(p + '\n'); };
      if (!deep) yield* test(); if (n.t === 'd' && lv < max && !x.prune) { if (!sh.can(n, 4) || !sh.can(n, 1)) { io.e.w(`find: ${cq(p)}: ${E.perm}\n`); st = 1; } else for (const y of G.keys(n)) if (n.ch[y]) yield* visit(n.ch[y], p === '/' ? '/' + y : into(p, y), lv + 1); } if (deep) yield* test();
    };
    try { for (const p of paths) { const r = sh.walk(p, { stay: !/\/$/.test(p) }); if (!r.n) { io.e.w(`find: ${cq(p)}: ${r.err}\n`); st = 1; continue; } yield* visit(r.n, p, 0); } } catch (x) { if (!x || !x.quit) throw x; } for (const b of batch) yield* b(); return st;
  };
  const everything = (sh) => { const L = []; const rec = (n, p) => { G.keys(n).forEach((k) => { const x = n.ch[k], y = p + '/' + k; if (/^\/(proc|sys|dev|tmp|run)$/.test(y)) return; L.push(y); if (x.t === 'd') rec(x, y); }); }; rec(sh.sys.root, ''); return L; };
  C.updatedb = function (a, io, sh) { if (sh.uid) { io.e.w('updatedb: can not open a temporary file for `/var/lib/plocate/plocate.db\': Permission denied\n'); return 1; } sh.sys.db = everything(sh); return 0; };
  C.locate = function (a, io, sh) { const z = flags(a, 'icl:bn:', { 'ignore-case': 'i', count: 'c', limit: 'l:' }, io, 'locate'); if (!z) return 1; if (!sh.sys.db) { sh.sys.db = everything(sh); } const i = z.f.i, H = sh.sys.db.filter((p) => z.r.every((w) => /[*?[]/.test(w) ? new RegExp('^(?:' + G.starRe([{ s: w, g: true }]) + ')$', i ? 'i' : '').test(p) : i ? p.toLowerCase().includes(w.toLowerCase()) : p.includes(w))); if (z.f.c) io.o.w(H.length + '\n'); else H.slice(0, +(z.f.l || z.f.n) || 9999).forEach((p) => io.o.w(p + '\n')); return H.length ? 0 : 1; };

  /* ---- rights ---- 755, u+x, go-w, a=r ---- X: only for folders and what can run already ---- */
  G.chmod = (s, m, dir, umask) => {
    if (/^[0-7]{1,4}$/.test(s)) return parseInt(s, 8);
    for (const c of s.split(',')) { const x = /^([ugoa]*)((?:[-+=][rwxXst]*)+)$/.exec(c); if (!x) return null; for (const y of x[2].match(/[-+=][rwxXst]*/g)) { let b = 0; for (const p of y.slice(1)) b |= p === 'r' ? 4 : p === 'w' ? 2 : p === 'x' || p === 'X' && (dir || m & 0o111) ? 1 : 0; const who = x[1].includes('a') || !x[1] ? 'ugo' : x[1]; let bits = 0, all = 0; for (const w of who) { const sft = w === 'u' ? 6 : w === 'g' ? 3 : 0; bits |= b << sft; all |= 7 << sft; } if (!x[1]) bits &= ~umask; if (y.includes('t')) bits |= 0o1000; if (y.includes('s')) bits |= (who.includes('u') ? 0o4000 : 0) | (who.includes('g') ? 0o2000 : 0); m = y[0] === '+' ? m | bits : y[0] === '-' ? m & ~bits : m & ~all | bits; } }
    return m;
  };
  C.chmod = function (a, io, sh) {
    const first = a.findIndex((x) => !/^--?[a-zA-Z-]*$/.test(x) || /^-[rwxXst]+$/.test(x) && !/^-R$/.test(x)); let mode = null; const fl = []; const rest = []; a.forEach((x, i) => { if (mode == null && (/^-[rwxXst]+$/.test(x) || !/^-/.test(x))) mode = x; else if (/^-/.test(x) && mode == null) fl.push(x); else if (/^-[Rvcf]+$|^--(recursive|verbose)$/.test(x)) fl.push(x); else rest.push(x); }); void first;
    const z = flags(fl, 'Rvcf', { recursive: 'R', verbose: 'v', changes: 'c' }, io, 'chmod'); if (!z) return 1; let st = 0; if (mode == null) { io.e.w("chmod: missing operand\nTry 'chmod --help' for more information.\n"); return 1; } if (!rest.length) { io.e.w(`chmod: missing operand after ${cq(mode)}\nTry 'chmod --help' for more information.\n`); return 1; } if (G.chmod(mode, 0, true, 0) == null) { io.e.w(`chmod: invalid mode: ${cq(mode)}\nTry 'chmod --help' for more information.\n`); return 1; }
    const one = (n, p) => { if (n.uid !== sh.uid && sh.uid) { io.e.w(`chmod: changing permissions of ${q(p)}: ${E.op}\n`); st = 1; return; } const old = n.mode, now = G.chmod(mode, old, n.t === 'd', sh.umask), o4 = (m) => (m & 0o7777).toString(8).padStart(4, '0'), rw = (m) => { const y = { t: n.t, mode: m }; return G.rights(y).slice(1); }; n.mode = now; if (z.f.v || z.f.c && old !== now) io.o.w(old === now ? `mode of ${q(p)} retained as ${o4(now)} (${rw(now)})\n` : `mode of ${q(p)} changed from ${o4(old)} (${rw(old)}) to ${o4(now)} (${rw(now)})\n`); if (z.f.R && n.t === 'd') G.keys(n).forEach((k) => { if (n.ch[k].t !== 'l') one(n.ch[k], into(p, k)); }); };
    rest.forEach((p) => { const r = sh.walk(p); if (!r.n) { io.e.w(`chmod: cannot access ${q(p)}: ${r.err}\n`); st = 1; return; } one(r.n, p); }); return st;
  };
  C.chown = C.chgrp = function (a, io, sh, name) {
    const z = flags(a, 'RvchfH', { recursive: 'R', verbose: 'v' }, io, name); if (!z) return 1; let st = 0; const who = z.r.shift(); if (who == null) { io.e.w(`${name}: missing operand\nTry '${name} --help' for more information.\n`); return 1; } if (!z.r.length) { io.e.w(`${name}: missing operand after ${cq(who)}\nTry '${name} --help' for more information.\n`); return 1; }
    let u = null, g = null; const m = name === 'chgrp' ? [null, '', who] : /^([^:.]*)(?:[:.](.*))?$/.exec(who); if (m[1]) { u = sh.sys.user(m[1]); if (!u && !/^\d+$/.test(m[1])) { io.e.w(`chown: invalid user: ${cq(who)}\n`); return 1; } u = u || { uid: +m[1], gid: +m[1] }; } if (m[2]) { g = sh.sys.group(m[2]); if (!g) { io.e.w(`${name}: invalid group: ${cq(name === 'chgrp' ? m[2] : who)}\n`); return 1; } } else if (m[2] === '' && u && /[:.]$/.test(who)) g = { gid: u.gid };
    const one = (n, p) => { const mine = n.uid === sh.uid && (!u || u.uid === n.uid) && (!g || sh.sys.groupsOf(sh.user).includes(sh.sys.gname(g.gid))); if (sh.uid && !mine) { io.e.w(`${name}: changing ${name === 'chgrp' ? 'group' : 'ownership'} of ${q(p)}: ${E.op}\n`); st = 1; } else { const ow = sh.sys.uname(n.uid); if (u) n.uid = u.uid; if (g) n.gid = g.gid; if (z.f.v) io.o.w(`changed ownership of ${q(p)} from ${ow} to ${who}\n`); } if (z.f.R && n.t === 'd') G.keys(n).forEach((k) => one(n.ch[k], into(p, k))); };
    z.r.forEach((p) => { const r = sh.walk(p); if (!r.n) { io.e.w(`${name}: cannot access ${q(p)}: ${r.err}\n`); st = 1; return; } one(r.n, p); }); return st;
  };

  /* ---- archives ---- */
  C.tar = function* (a, io, sh) {
    if (!a.length) { io.e.w("tar: You must specify one of the '-Acdtrux', '--delete' or '--test-label' options\nTry 'tar --help' or 'tar --usage' for more information.\n"); return 2; } if (a[0][0] !== '-') { const s = a[0], v = []; let r = a.slice(1); for (const c of s) if ('fC'.includes(c)) v.push('-' + c, r.shift()); a = ['-' + s.replace(/[fC]/g, '')].concat(v, r); }
    const z = flags(a, 'cxtzjJvf:C:krpP', { create: 'c', extract: 'x', get: 'x', list: 't', gzip: 'z', bzip2: 'j', verbose: 'v', file: 'f:', directory: 'C:', exclude: 'E:', 'strip-components': 'S:', 'keep-old-files': 'k' }, io, 'tar'); if (!z) return 64; const f = z.f; let st = 0; const die = (t) => { io.e.w(`tar: ${t}\ntar: Error is not recoverable: exiting now\n`); return 2; };
    if (f.c + f.x + f.t !== 1 && !(!!f.c ^ !!f.x ^ !!f.t)) { io.e.w("tar: You must specify one of the '-Acdtrux', '--delete' or '--test-label' options\nTry 'tar --help' or 'tar --usage' for more information.\n"); return 2; }
    let base = sh.cwd; if (f.C) { const r = sh.walk(f.C); if (!r.n) return die(`${f.C}: Cannot open: ${r.err}`); base = r.n; }
    if (f.c) {
      if (!z.r.length) { io.e.w("tar: Cowardly refusing to create an empty archive\nTry 'tar --help' or 'tar --usage' for more information.\n"); return 2; } const list = [], ex = (f.all_E || []).map((p) => new RegExp('(^|/)(?:' + G.starRe([{ s: p, g: true }]) + ')$')); let abs = false, out = null;
      if (f.f && f.f !== '-') { const s = sh.spot(f.f); if (s.err || s.n && (s.n.t === 'd' || !sh.can(s.n, 2))) return die(`${f.f}: Cannot open: ${s.err || (s.n.t === 'd' ? E.dir : E.perm)}`); out = s.n || sh.newFile(s.dir, s.name); out.text = ''; } else if (io.o.tty) { io.e.w("tar: Refusing to write archive contents to terminal (missing -f option?)\ntar: Error is not recoverable: exiting now\n"); return 2; }
      z.r.forEach((p) => { const r = sh.sys.walk(p, base, sh.user, { stay: true }); if (!r.n) { io.e.w(`tar: ${p}: Cannot stat: ${r.err}\n`); st = 2; return; } if (p[0] === '/' && !abs) { abs = true; io.e.w("tar: Removing leading `/' from member names\n"); } gather(r.n, p.replace(/(.)\/+$/, '$1'), [], (y, n) => n === out || ex.some((e) => e.test(y))).forEach((e) => { const n = sh.sys.walk(e.p, base, sh.user, { stay: true }).n; if (n && n.t === 'f' && !sh.can(n, 4)) { io.e.w(`tar: ${e.p}: Cannot open: ${E.perm}\n`); st = 2; return; } if (f.v) (out ? io.o : io.e).w(e.p + '\n'); e.p = e.p.replace(/^\/+/, ''); e.o = sh.sys.uname(n.uid) + '/' + sh.sys.gname(n.gid); list.push(e); }); });
      const raw = list.reduce((s, e) => s + 512 + Math.ceil((e.x ? G.weigh(e.x) : 0) / 512) * 512, 1024), size = Math.ceil(raw / 10240) * 10240, t = f.z ? G.pack('gz', { tar: list, raw: size }, squeeze(list.reduce((s, e) => s + 40 + (e.x ? G.weigh(e.x) : 0), 60))) : f.j ? G.pack('bz2', { tar: list, raw: size }, squeeze(raw / 3)) : G.pack('tar', { tar: list }, size); if (out) out.text = t; else io.o.w(t);
      if (st) io.e.w('tar: Exiting with failure status due to previous errors\n'); return st;
    }
    let t; if (f.f && f.f !== '-') { const r = sh.read(f.f); if (r.err) return die(`${f.f}: Cannot open: ${r.err}`); t = r.text; } else { if (io.i.tty) { io.e.w('tar: Refusing to read archive contents from terminal (missing -f option?)\ntar: Error is not recoverable: exiting now\n'); return 2; } t = yield* io.i.all(); }
    const u = G.unpack(t); if (!u || !u.data.tar) { if (f.z && !(u && u.kind === 'gz')) { io.e.w('\ngzip: stdin: not in gzip format\ntar: Child returned status 1\ntar: Error is not recoverable: exiting now\n'); return 2; } io.e.w('tar: This does not look like a tar archive\ntar: Skipping to next header\ntar: Exiting with failure status due to previous errors\n'); return 2; } if (f.z && u.kind === 'tar') { io.e.w('\ngzip: stdin: not in gzip format\ntar: Child returned status 1\ntar: Error is not recoverable: exiting now\n'); return 2; }
    const want = z.r.map((p) => p.replace(/\/$/, '')), L = want.length ? u.data.tar.filter((e) => want.some((w) => e.p.replace(/\/$/, '') === w || e.p.startsWith(w + '/'))) : u.data.tar;
    if (f.t) L.forEach((e) => { if (!f.v) { io.o.w(e.p + '\n'); return; } const d = new Date(e.d); io.o.w(`${G.rights({ t: e.t, mode: e.m })} ${e.o || 'robert/robert'} ${String(e.x ? G.weigh(e.x) : 0).padStart(9)} ${d.getFullYear()}-${z2(d.getMonth() + 1)}-${z2(d.getDate())} ${z2(d.getHours())}:${z2(d.getMinutes())} ${e.p}${e.to ? ' -> ' + e.to : ''}\n`); });
    else { const n = +f.S || 0; yield* thaw(sh, io, n ? L.map((e) => Object.assign({}, e, { p: e.p.split('/').slice(n).join('/') })).filter((e) => e.p) : L, base, f.v ? (e) => io.o.w(e.p + '\n') : null, null); }
    want.forEach((w) => { if (!u.data.tar.some((e) => e.p.replace(/\/$/, '') === w || e.p.startsWith(w + '/'))) { io.e.w(`tar: ${w}: Not found in archive\n`); st = 2; } }); if (st) io.e.w('tar: Exiting with failure status due to previous errors\n'); return st;
  };
  const zipper = (kind, ext, un) => function* (a, io, sh, name) {
    const z = flags(a, 'dkcfvlrtq123456789', { decompress: 'd', keep: 'k', stdout: 'c', force: 'f', verbose: 'v', list: 'l', recursive: 'r', test: 't' }, io, name); if (!z) return 1; const who = kind === 'gz' ? 'gzip' : 'bzip2', un0 = un || z.f.d; let st = 0;
    if (!z.r.length || z.r[0] === '-') { if (io.i.tty) { io.e.w(`${who}: compressed data not ${un0 ? 'read from' : 'written to'} a terminal. Use -f to force ${un0 ? 'decompression' : 'compression'}.\nFor help, type: ${who} -h\n`); return 1; } const t = yield* io.i.all(); if (un0) { const u = G.unpack(t); if (!u || u.kind !== kind) { io.e.w(`\n${who}: stdin: not in ${who} format\n`); return 1; } io.o.w(u.data.tar ? G.pack('tar', { tar: u.data.tar }, u.data.raw) : u.data.x); } else { const u = G.unpack(t); io.o.w(G.pack(kind, u && u.kind === 'tar' ? { tar: u.data.tar, raw: u.size } : { x: t, raw: G.weigh(t) }, squeeze(G.weigh(t)))); } return 0; }
    let todo = z.r; if (z.f.r) { todo = []; z.r.forEach((p) => { const r = sh.walk(p); if (r.n && r.n.t === 'd') gather(r.n, p, []).forEach((e) => { if (e.t === 'f') todo.push(e.p); }); else todo.push(p); }); }
    if (z.f.l) { io.o.w('         compressed        uncompressed  ratio uncompressed_name\n'); }
    for (let p of todo) {
      let r = sh.walk(p); if (!r.n && un0) { const r2 = sh.walk(p + ext); if (r2.n) { r = r2; p += ext; } } if (!r.n) { io.e.w(`${who}: ${p}${un0 && !p.endsWith(ext) ? ext : ''}: ${r.err}\n`); st = 1; continue; } if (r.n.t === 'd') { io.e.w(`${who}: ${p} is a directory -- ignored\n`); st = 2; continue; } const n = r.n, u = G.unpack(n.text);
      if (z.f.l) { if (u) io.o.w(`${String(u.size).padStart(19)} ${String(u.data.raw).padStart(19)} ${((1 - u.size / u.data.raw) * 100).toFixed(1).padStart(5)}% ${p.slice(0, -ext.length)}\n`); continue; }
      if (un0) { if (!z.f.c && !p.endsWith(ext) && !/\.tgz$/.test(p)) { io.e.w(`${who}: ${p}: unknown suffix -- ignored\n`); st = 2; continue; } if (!u || u.kind !== kind) { io.e.w(`\n${who}: ${p}: not in ${who} format\n`); st = 1; continue; } const t = u.data.tar ? G.pack('tar', { tar: u.data.tar }, u.data.raw) : u.data.x; if (z.f.c) { io.o.w(t); continue; } const name2 = n.name.replace(/\.tgz$/, '.tar').replace(new RegExp(G.reEsc(ext) + '$'), ''), old = n.parent.ch[name2]; if (old && !z.f.f && !(yield* ask(io, `${who}: ${p.slice(0, -ext.length)} already exists; do you wish to overwrite (y or n)? `))) { io.e.w('\tnot overwritten\n'); st = 2; continue; } if (old) G.unlink(old); const m = sh.newFile(n.parent, name2); m.text = t; m.mode = n.mode; if (!z.f.k) G.unlink(n); continue; }
      if (p.endsWith(ext) && !z.f.c) { io.e.w(`${who}: ${p} already has ${ext} suffix -- unchanged\n`); st = 2; continue; } const w = G.weigh(n.text), t = G.pack(kind, u && u.kind === 'tar' ? { tar: u.data.tar, raw: u.size, name: n.name } : { x: n.text, raw: w, name: n.name }, squeeze(w)); if (z.f.c) { io.o.w(t); continue; } if (!sh.can(n.parent, 2)) { io.e.w(`${who}: ${p}${ext}: ${E.perm}\n`); st = 1; continue; } const old = n.parent.ch[n.name + ext]; if (old && !z.f.f && !(yield* ask(io, `${who}: ${p}${ext} already exists; do you wish to overwrite (y or n)? `))) { io.e.w('\tnot overwritten\n'); st = 2; continue; } if (old) G.unlink(old); const m = sh.newFile(n.parent, n.name + ext); m.text = t; m.mode = n.mode; if (!z.f.k) G.unlink(n); if (z.f.v) io.e.w(`${p}:\t ${((1 - squeeze(w) / w) * 100).toFixed(1)}% -- replaced with ${p}${ext}\n`);
    }
    return st;
  };
  C.gzip = zipper('gz', '.gz', false); C.gunzip = zipper('gz', '.gz', true); C.bzip2 = zipper('bz2', '.bz2', false); C.bunzip2 = zipper('bz2', '.bz2', true);
  C.zcat = C.bzcat = function* (a, io, sh, name) { return yield* (name === 'bzcat' ? C.bunzip2 : C.gunzip).call(this, ['-c'].concat(a), io, sh, name); };
  /* by how many percent zip makes a file smaller (very short ones are only stored) */
  const tight = (e) => { const w = e.x ? G.weigh(e.x) : 0; return w < 40 ? 0 : Math.round(100 - squeeze(w) * 100 / w); };
  C.zip = function (a, io, sh) {
    const z = flags(a, 'rqe9jmuvx', { recurse: 'r', quiet: 'q' }, io, 'zip'); if (!z) return 16; let nm = z.r.shift(), st = 0; if (!nm || !z.r.length) { io.e.w('zip error: Nothing to do! (' + (nm || 'zip') + ')\n'); return 12; } if (!/\.\w+$/.test(nm)) nm += '.zip'; const s = sh.spot(nm); if (s.err) { io.e.w(`zip I/O error: ${s.err}\nzip error: Could not create output file (${nm})\n`); return 15; } const old = s.n ? G.unpack(s.n.text) : null, list = old && old.data.zip ? old.data.zip.slice() : [];
    z.r.forEach((p) => { const r = sh.walk(p); if (!r.n) { io.o.w(`\tzip warning: name not matched: ${p}\n`); st = 12; return; } (r.n.t === 'd' && !z.f.r ? [freeze(r.n, p.replace(/\/?$/, '/'))] : gather(r.n, p.replace(/(.)\/+$/, '$1'), [])).forEach((e) => { e.p = e.p.replace(/^\/+/, ''); const i = list.findIndex((y) => y.p === e.p); if (i >= 0) list[i] = e; else list.push(e); if (!z.f.q) io.o.w(`${i >= 0 ? 'updating' : '  adding'}: ${e.p} (${tight(e) > 0 ? `deflated ${tight(e)}%` : 'stored 0%'})\n`); }); });
    if (!list.length) { io.o.w(`\nzip error: Nothing to do! (${nm})\n`); return 12; } (s.n || sh.newFile(s.dir, s.name)).text = G.pack('zip', { zip: list }, 22 + list.reduce((t, e) => t + 120 + e.p.length * 2 + Math.min(e.x ? G.weigh(e.x) : 0, squeeze(e.x ? G.weigh(e.x) : 0)), 0)); return st;
  };
  C.unzip = function* (a, io, sh) {
    const z = flags(a, 'lod:qnvtp', {}, io, 'unzip'); if (!z) return 10; const nm = z.r.shift(); if (!nm) { io.o.w('UnZip 6.00 of 20 April 2009, by Debian. Usage: unzip [-Z] [-opts[modifiers]] file[.zip] [list] [-x xlist] [-d exdir]\n'); return 0; } let r = sh.read(nm); if (r.err) { const r2 = sh.read(nm + '.zip'); if (!r2.err) r = r2; } if (r.err) { io.e.w(`unzip:  cannot find or open ${nm}, ${nm}.zip or ${nm}.ZIP.\n`); return 9; } const u = G.unpack(r.text); if (!u || !u.data.zip) { io.o.w(`Archive:  ${nm}\n`); io.e.w(`  End-of-central-directory signature not found.  Either this file is not\n  a zipfile, or it constitutes one disk of a multi-part archive.\nunzip:  cannot find zipfile directory in one of ${nm} or\n        ${nm}.zip, and cannot find ${nm}.ZIP, period.\n`); return 9; } const L = z.r.length ? u.data.zip.filter((e) => z.r.some((w) => e.p === w || new RegExp('^(?:' + G.starRe([{ s: w, g: true }]) + ')$').test(e.p))) : u.data.zip;
    if (z.f.l) { let s = 0; io.o.w(`Archive:  ${nm}\n  Length      Date    Time    Name\n---------  ---------- -----   ----\n`); L.forEach((e) => { const w = e.x ? G.weigh(e.x) : 0, d = new Date(e.d); s += w; io.o.w(`${String(w).padStart(9)}  ${d.getFullYear()}-${z2(d.getMonth() + 1)}-${z2(d.getDate())} ${z2(d.getHours())}:${z2(d.getMinutes())}   ${e.p}\n`); }); io.o.w(`---------                     -------\n${String(s).padStart(9)}                     ${L.length} file${L.length === 1 ? '' : 's'}\n`); return 0; }
    if (z.f.p) { L.forEach((e) => io.o.w(e.x || '')); return 0; } let base = sh.cwd, pre = ''; if (z.f.d) { const d = sh.walk(z.f.d); if (d.n) base = d.n; else if (d.dir) base = sh.newDir(d.dir, d.name); else { io.e.w(`checkdir:  cannot create extraction directory: ${z.f.d}\n           ${d.err}\n`); return 3; } pre = z.f.d.replace(/\/?$/, '/'); } if (!z.f.q) io.o.w(`Archive:  ${nm}\n`); let all = z.f.o ? 'A' : z.f.n ? 'N' : '';
    yield* thaw(sh, io, L, base, (e, had) => { if (!z.f.q && !(e.t === 'd' && had)) io.o.w((e.t === 'd' ? '   creating: ' : (tight(e) > 0 ? '  inflating: ' : ' extracting: ')) + (pre + e.p).padEnd(e.t === 'd' ? 0 : 24) + (e.t === 'd' ? '' : '  ') + '\n'); }, function* (e) { if (all === 'A') return true; if (all === 'N') return false; const t = `replace ${pre + e.p}? [y]es, [n]o, [A]ll, [N]one, [r]ename: `; let l; if (io.i.tty) l = yield* io.i.line({ prompt: t }); else { io.e.w(t); l = yield* io.i.line(); if (l == null) { io.e.w(' NULL\n(EOF or read error, treating as "[N]one" ...)\n'); all = 'N'; return false; } } l = (l || '').trim(); if (l === 'A' || l === 'N') all = l; return l === 'A' || l[0] === 'y'; }); return 0;
  };

  /* ---- comparing ---- */
  C.cmp = function* (a, io, sh) { const z = flags(a, 'sbl', { silent: 's', quiet: 's' }, io, 'cmp'); if (!z) return 2; const T = []; for (const p of [z.r[0], z.r[1] || '-']) { if (p === '-') { T.push(yield* io.i.all()); continue; } const r = sh.read(p); if (r.err) { io.e.w(`cmp: ${p}: ${r.err}\n`); return 2; } T.push(r.text); } if (T[0] === T[1]) return 0; let k = 0; while (T[0][k] === T[1][k] && k < Math.min(T[0].length, T[1].length)) k++; const ln = T[0].slice(0, k).split('\n').length; if (!z.f.s) { if (k >= Math.min(T[0].length, T[1].length)) io.e.w(`cmp: EOF on ${T[0].length < T[1].length ? z.r[0] : z.r[1]} after byte ${k}, ${T[0].slice(0, k).endsWith('\n') ? 'line ' + (ln - 1) : 'in line ' + ln}\n`); else io.o.w(`${z.r[0]} ${z.r[1] || '-'} differ: byte ${k + 1}, line ${ln}\n`); } return 1; };
  /* the longest common lines, then what is different between them: [{a0, a1, b0, b1}] */
  G.diff = (A, B, same) => { same = same || ((x, y) => x === y); const n = A.length, m = B.length, T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = same(A[i], B[j]) ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]); const H = []; let i = 0, j = 0, h = null; while (i < n || j < m) { if (i < n && j < m && same(A[i], B[j])) { if (h) { h.a1 = i; h.b1 = j; H.push(h); h = null; } i++; j++; } else { if (!h) h = { a0: i, b0: j }; if (j >= m || i < n && T[i + 1][j] >= T[i][j + 1]) i++; else j++; } } if (h) { h.a1 = n; h.b1 = m; H.push(h); } return H; };
  C.diff = function* (a, io, sh) {
    const z = flags(a, 'uqrsyiwbBcU:NaE', { brief: 'q', unified: 'u', recursive: 'r', 'side-by-side': 'y', 'report-identical-files': 's', color: 'K', 'ignore-case': 'i', 'ignore-all-space': 'w' }, io, 'diff'); if (!z) return 2; const f = z.f; if (z.r.length < 2) { io.e.w(`diff: missing operand after '${z.r[0] || 'diff'}'\ndiff: Try 'diff --help' for more information.\n`); return 2; } let [p1, p2] = z.r;
    const flat = [...a].filter((x) => x[0] === '-').join(' '), col = f.K === 'always' || f.K && io.o.tty;
    const cmp = (t1, t2, n1, n2, m1, m2) => {
      const nz = (s) => { if (f.i) s = s.toLowerCase(); if (f.w) s = s.replace(/\s+/g, ''); else if (f.b) s = s.replace(/\s+/g, ' ').replace(/ $/, ''); return s; }, sp = (t) => t === '' ? [] : t.replace(/\n$/, '').split('\n'), A = sp(t1), B = sp(t2), H = G.diff(A.map(nz), B.map(nz)), nl = (t, X, i) => i === X.length - 1 && t !== '' && !t.endsWith('\n') ? '\n\\ No newline at end of file' : '', w = (s, c) => io.o.w(s, col && c ? `\x1b[${c}m${s.replace(/\n$/, '')}\x1b[0m\n` : undefined);
      if (!H.length && nl(t1, A, A.length - 1) === nl(t2, B, B.length - 1)) { if (f.s) io.o.w(`Files ${n1} and ${n2} are identical\n`); return 0; } if (!H.length) H.push({ a0: A.length - 1, a1: A.length, b0: B.length - 1, b1: B.length });
      if (f.q) { io.o.w(`Files ${n1} and ${n2} differ\n`); return 1; }
      if (f.y) { const W = 61; let i = 0, j = 0; const row = (l, m, r) => io.o.w((l == null ? '' : l).slice(0, W).padEnd(W) + ' ' + m + (r == null ? '' : ' ' + r) + '\n'); H.concat([{ a0: A.length, a1: A.length, b0: B.length, b1: B.length }]).forEach((h) => { while (i < h.a0) { io.o.w(A[i].padEnd(W) + '   ' + B[j] + '\n'); i++; j++; } while (i < h.a1 || j < h.b1) { if (i < h.a1 && j < h.b1) row(A[i++], '|', B[j++]); else if (i < h.a1) row(A[i++], '<', null); else row(null, '>', B[j++]); } }); return 1; }
      if (f.u || f.U) { const c = f.U ? +f.U : 3, st = (m) => iso(m); w(`--- ${n1}\t${st(m1)}\n`, '1'); w(`+++ ${n2}\t${st(m2)}\n`, '1'); const G2 = []; H.forEach((h) => { const g = G2[G2.length - 1]; if (g && h.a0 - g[g.length - 1].a1 <= 2 * c) g.push(h); else G2.push([h]); }); G2.forEach((g) => { const a0 = Math.max(0, g[0].a0 - c), b0 = Math.max(0, g[0].b0 - c), a1 = Math.min(A.length, g[g.length - 1].a1 + c), b1 = Math.min(B.length, g[g.length - 1].b1 + c), r = (s, e) => e - s === 1 ? String(s + 1) : `${e - s ? s + 1 : s},${e - s}`; w(`@@ -${r(a0, a1)} +${r(b0, b1)} @@\n`, '36'); let i = a0; g.forEach((h) => { while (i < h.a0) io.o.w(' ' + A[i++] + '\n'); for (let k = h.a0; k < h.a1; k++) w('-' + A[k] + nl(t1, A, k) + '\n', '31'); for (let k = h.b0; k < h.b1; k++) w('+' + B[k] + nl(t2, B, k) + '\n', '32'); i = h.a1; }); while (i < a1) io.o.w(' ' + A[i++] + '\n'); }); return 1; }
      H.forEach((h) => { const r = (s, e) => e - s <= 1 ? String(e) : `${s + 1},${e}`, na = h.a1 - h.a0, nb = h.b1 - h.b0; w(`${na ? r(h.a0, h.a1) : h.a0}${na && nb ? 'c' : na ? 'd' : 'a'}${nb ? r(h.b0, h.b1) : h.b0}\n`, '36'); for (let k = h.a0; k < h.a1; k++) w('< ' + A[k] + nl(t1, A, k) + '\n', '31'); if (na && nb) io.o.w('---\n'); for (let k = h.b0; k < h.b1; k++) w('> ' + B[k] + nl(t2, B, k) + '\n', '32'); }); return 1;
    };
    const get = function* (p) { if (p === '-') return { text: yield* io.i.all(), m: G.now() }; const r = sh.walk(p); if (!r.n) { io.e.w(`diff: ${p}: ${r.err}\n`); return null; } if (r.n.t === 'd') return { d: r.n }; const x = sh.read(p); if (x.err) { io.e.w(`diff: ${p}: ${x.err}\n`); return null; } return { text: x.text, m: r.n.mt }; };
    let x = yield* get(p1), y = yield* get(p2); if (!x || !y) return 2; if (x.d && !y.d) { p1 = into(p1, last(p2)); x = yield* get(p1); } else if (y.d && !x.d) { p2 = into(p2, last(p1)); y = yield* get(p2); } if (!x || !y) return 2;
    if (x.d && y.d) { let st = 0; const rec = (d1, d2, a1, a2) => { [...new Set(G.keys(d1).concat(G.keys(d2)))].sort().forEach((k) => { const n = d1.ch[k], m = d2.ch[k]; if (!n || !m) { io.o.w(`Only in ${n ? a1 : a2}: ${k}\n`); st = 1; } else if (n.t === 'd' && m.t === 'd') { if (f.r) rec(n, m, into(a1, k), into(a2, k)); else { io.o.w(`Common subdirectories: ${into(a1, k)} and ${into(a2, k)}\n`); } } else if (n.t !== m.t) { io.o.w(`File ${into(a1, k)} is a ${n.t === 'd' ? 'directory' : 'regular file'} while file ${into(a2, k)} is a ${m.t === 'd' ? 'directory' : 'regular file'}\n`); st = 1; } else if (n.text !== m.text) { if (!f.q) io.o.w(`diff ${flat ? flat + ' ' : ''}${into(a1, k)} ${into(a2, k)}\n`); st = cmp(n.text, m.text, into(a1, k), into(a2, k), n.mt, m.mt) || st; } }); }; rec(x.d, y.d, p1.replace(/(.)\/$/, '$1'), p2.replace(/(.)\/$/, '$1')); return st; }
    return cmp(x.text, y.text, p1, p2, x.m, y.m);
  };

  /* ---- fingerprints ---- */
  const utf8 = G.utf8 = (s) => { const o = []; for (const ch of s) { const c = ch.codePointAt(0); if (c < 128) o.push(c); else if (c < 2048) o.push(192 | c >> 6, 128 | c & 63); else if (c < 65536) o.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63); else o.push(240 | c >> 18, 128 | c >> 12 & 63, 128 | c >> 6 & 63, 128 | c & 63); } return o; };
  const pad = (b, big) => { const n = b.length * 8; b.push(128); while (b.length % 64 !== 56) b.push(0); const L = [0, 0, 0, 0, n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255]; b.push(...(big ? L : L.slice().reverse())); return b; }, hex = (x, w) => (x >>> 0).toString(16).padStart(w || 8, '0');
  const K256 = [], H256 = []; (() => { const P = []; for (let n = 2; P.length < 64; n++) if (P.every((p) => n % p)) P.push(n); const fr = (x) => Math.floor((x - Math.floor(x)) * 4294967296) >>> 0; P.forEach((p, i) => { K256.push(fr(Math.cbrt(p))); if (i < 8) H256.push(fr(Math.sqrt(p))); }); })();
  G.sha256 = (s) => { const b = pad(utf8(s), true), H = H256.slice(), r = (x, n) => x >>> n | x << 32 - n; for (let o = 0; o < b.length; o += 64) { const w = []; for (let i = 0; i < 64; i++) { if (i < 16) w[i] = b[o + i * 4] << 24 | b[o + i * 4 + 1] << 16 | b[o + i * 4 + 2] << 8 | b[o + i * 4 + 3]; else { const x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + (r(x, 7) ^ r(x, 18) ^ x >>> 3) + w[i - 7] + (r(y, 17) ^ r(y, 19) ^ y >>> 10) | 0; } } let [A, B, D, F, I, J, K, L] = H; for (let i = 0; i < 64; i++) { const t1 = L + (r(I, 6) ^ r(I, 11) ^ r(I, 25)) + (I & J ^ ~I & K) + K256[i] + w[i] | 0, t2 = (r(A, 2) ^ r(A, 13) ^ r(A, 22)) + (A & B ^ A & D ^ B & D) | 0; L = K; K = J; J = I; I = F + t1 | 0; F = D; D = B; B = A; A = t1 + t2 | 0; } [A, B, D, F, I, J, K, L].forEach((x, i) => { H[i] = H[i] + x | 0; }); } return H.map((x) => hex(x)).join(''); };
  G.md5 = (s) => { const b = pad(utf8(s), false), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21], T = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296)); let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476; for (let o = 0; o < b.length; o += 64) { const M = []; for (let i = 0; i < 16; i++) M[i] = b[o + i * 4] | b[o + i * 4 + 1] << 8 | b[o + i * 4 + 2] << 16 | b[o + i * 4 + 3] << 24; let A = a0, B = b0, D = c0, F = d0; for (let i = 0; i < 64; i++) { const r = i >> 4; let f, g; if (r === 0) { f = B & D | ~B & F; g = i; } else if (r === 1) { f = F & B | ~F & D; g = (5 * i + 1) % 16; } else if (r === 2) { f = B ^ D ^ F; g = (3 * i + 5) % 16; } else { f = D ^ (B | ~F); g = 7 * i % 16; } f = f + A + T[i] + M[g] | 0; A = F; F = D; D = B; const s1 = S[r * 4 + i % 4]; B = B + (f << s1 | f >>> 32 - s1) | 0; } a0 = a0 + A | 0; b0 = b0 + B | 0; c0 = c0 + D | 0; d0 = d0 + F | 0; } return [a0, b0, c0, d0].map((x) => hex(x).match(/../g).reverse().join('')).join(''); };
  const sum = (h, name) => function* (a, io, sh) {
    const z = flags(a, 'cbt', { check: 'c', status: 'S', quiet: 'q' }, io, name); if (!z) return 1; let st = 0, bad = 0, lost = 0; const get = function* (p) { if (p === '-') return { text: yield* io.i.all() }; return sh.read(p); };
    for (const p of z.r.length ? z.r : ['-']) { const r = yield* get(p); if (r.err) { io.e.w(`${name}: ${p}: ${r.err}\n`); st = 1; continue; } if (!z.f.c) { io.o.w(`${h(r.text)}  ${p}\n`); continue; } let any = false; r.text.split('\n').forEach((l) => { const m = /^([0-9a-f]+) [ *](.+)$/.exec(l); if (!m) return; any = true; const x = sh.read(m[2]); if (x.err) { io.e.w(`${name}: ${m[2]}: ${x.err}\n`); io.o.w(`${m[2]}: FAILED open or read\n`); lost++; return; } const ok = h(x.text) === m[1]; if (!ok) bad++; if (!z.f.S && !(ok && z.f.q)) io.o.w(`${m[2]}: ${ok ? 'OK' : 'FAILED'}\n`); }); if (!any) { io.e.w(`${name}: ${p}: no properly formatted checksum lines found\n`); st = 1; } }
    if (lost) io.e.w(`${name}: WARNING: ${lost} listed file${lost > 1 ? 's' : ''} could not be read\n`); if (bad) io.e.w(`${name}: WARNING: ${bad} computed checksum${bad > 1 ? 's' : ''} did NOT match\n`); return bad || lost ? 1 : st;
  };
  C.sha256sum = sum(G.sha256, 'sha256sum'); C.md5sum = sum(G.md5, 'md5sum');
  C.sync = () => 0; void In;
})();
