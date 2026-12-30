/*
 * Greppo's computer, part 9: programs that fill the whole screen.
 *
 * less (man uses it, too), nano, vim, top, watch and tmux. Such a program is an object
 * that draws itself and asks for one key after the other with yield {key: app}:
 *   name       'nano'
 *   lines()    the picture: rows of text (colours as in any terminal answer)
 *   at         [row, column] of the cursor, or null
 *   tiles()    the keys that make sense now, for a phone: [[key, what it does], ...]
 *   typing     true while letters are written into a text
 * Keys have names: 'a', 'Enter', 'Esc', 'Up', 'Backspace', 'Ctrl+X', 'Alt+U'.
 * sys.did(app, what, word) tells the game what happened (a step may ask for it).
 */
(function () {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis).GSH, C = G.C, E = G.E, flags = G.flags;
  const inv = (s) => `\x1b[7m${s}\x1b[0m`, bold = (s) => `\x1b[1m${s}\x1b[0m`, bare = (s) => s.replace(/\x1b\[[\d;]*m/g, '');
  const R = (sys) => Math.max(8, sys.rows || 24), W = (sys) => Math.max(24, sys.cols || 80), did = (sh, a, w, x) => { if (sh.sys.did) sh.sys.did(a, w, x); };
  const isChar = (k) => k != null && [...k].length === 1, tabs = (s) => s.replace(/\t/g, '        ').replace(/[\x00-\x08\x0b-\x1a\x7f]/g, (c) => '^' + String.fromCharCode(c.charCodeAt(0) ^ 64));
  /* a line cut to the screen: long ones go on in the next row */
  const wrap = (s, w) => { if (bare(s).length <= w) return [s]; const out = []; let cur = '', n = 0; for (const p of s.match(/\x1b\[[\d;]*m|[^\x1b]/g) || []) { if (p.length > 1) { cur += p; continue; } if (n === w) { out.push(cur); cur = ''; n = 0; } cur += p; n++; } out.push(cur); return out; };
  /* the words that were looked for, in reverse colours */
  const mark = (s, re) => re ? s.replace(re, (m) => m ? inv(m) : m) : s;
  /* a line at the bottom where something is typed: a search word, a file name */
  function edit1(o, k) { if (k === 'Backspace') { if (o.t === '') return false; o.t = [...o.t].slice(0, -1).join(''); } else if (k === 'Ctrl+U') o.t = ''; else if (isChar(k)) o.t += k; return true; }

  /* ---- less: a long text page by page ---- */
  G.pager = function* (sh, io, text, title, o) {
    o = o || {}; const sys = sh.sys, raw = text.replace(/\n$/, '').split('\n'), name = o.name || 'less'; let top = 0, re = null, back = false, ask = null, note = null, fresh = true, num = !!o.num, help = null, count = '';
    const src = () => help || raw, view = () => { const w = W(sys) - (num ? 8 : 0), V = []; src().forEach((l, i) => wrap(tabs(l), w).forEach((s, j) => V.push({ s: (num ? (j ? '' : String(i + 1)).padStart(7) + ' ' : '') + s, n: i }))); return V; };
    const A = { name, ctrlC: true, at: null, get typing() { return !!ask; }, get row() { return ask ? ask.c : ''; },
      lines() { const n = R(sys) - 1, V = view(), out = V.slice(top, top + n).map((l) => mark(l.s, re)); while (out.length < n) out.push('~'); const end = top + n >= V.length; let b = note ? inv(note) : ask ? ask.c + ask.t : fresh && title ? inv(title + (/^Manual/.test(title) ? ' line 1 (press h for help or q to quit)' : end ? ' (END)' : '')) : end ? inv('(END)') : title && /^Manual/.test(title) ? inv(`${title} line ${V[top].n + 1} (press h for help or q to quit)`) : ':'; if (help) b = inv('HELP -- END -- Press q when done'); A.at = [n, bare(b).length]; return out.concat(b); },
      tiles() { return ask ? [['Enter', 'search'], ['Backspace', 'rub out']] : note ? [['Enter', 'go on']] : [['Space', 'next page'], ['b', 'page back'], ['Down', 'one line on'], ['Up', 'one line back'], ['G', 'to the end'], ['g', 'to the start'], ['/', 'search'], ['n', 'next match'], ['q', 'quit']]; } };
    const search = (dir, from) => { const L = src(); let r; try { r = new RegExp(G.bre(A.word), /[A-Z]/.test(A.word) ? '' : ''); } catch (e) { note = 'Invalid pattern  (press RETURN)'; return; } re = new RegExp(r.source, 'g'); const V = view(), at = V[Math.min(top, V.length - 1)].n; for (let i = at + (from ? dir : 0); i >= 0 && i < L.length; i += dir) if (r.test(bare(L[i]))) { top = V.findIndex((v) => v.n === i); if (!o.more) top = Math.min(top, V.length - 1); did(sh, 'less', 'found', A.word); return; } note = 'Pattern not found  (press RETURN)'; };
    did(sh, 'less', 'open', title || '');
    for (;;) {
      let k = yield { key: A }; const n = R(sys) - 1, V = view(), max = Math.max(0, V.length - n), go = (t) => { top = Math.max(0, Math.min(t, Math.max(max, Math.min(top, V.length - 1)))); }; if (k === ' ') k = 'Space';
      if (note) { note = null; if (k === 'Enter' || k === 'Space') continue; } fresh = false;
      if (ask) { if (k === 'Enter') { const a = ask; ask = null; if (a.t) A.word = a.t; if (A.word) { back = a.c === '?'; search(back ? -1 : 1, false); } } else if (k === 'Esc' || k === 'Ctrl+C' || !edit1(ask, k === 'Space' ? ' ' : k)) ask = null; continue; }
      if (/^\d$/.test(k)) { count += k; continue; } const c = count ? +count : 0; count = '';
      switch (k) {
        case 'q': case 'Q': if (help) { help = null; top = 0; break; } did(sh, 'less', 'quit'); return 0; case 'Space': case 'f': case 'PageDown': case 'Ctrl+F': case 'Ctrl+V': if (o.more && top >= max) return 0; go(Math.min(top + (c || n), max)); break;
        case 'b': case 'PageUp': case 'Ctrl+B': go(top - (c || n)); break; case 'd': case 'Ctrl+D': go(Math.min(top + (n >> 1), max)); break; case 'u': case 'Ctrl+U': go(top - (n >> 1)); break;
        case 'Enter': case 'Down': case 'j': case 'e': go(Math.min(top + (c || 1), max)); break; case 'Up': case 'k': case 'y': go(top - (c || 1)); break;
        case 'g': case '<': case 'Home': top = c ? Math.max(0, V.findIndex((v) => v.n === c - 1)) : 0; did(sh, 'less', 'top'); break; case 'G': case '>': case 'End': top = max; did(sh, 'less', 'end'); break;
        case '/': case '?': ask = { c: k, t: '' }; break; case 'n': if (A.word) search(back ? -1 : 1, true); else note = 'No previous regular expression  (press RETURN)'; break; case 'N': if (A.word) search(back ? 1 : -1, true); break;
        case 'h': case 'H': help = ['                   SUMMARY OF LESS COMMANDS', '', '  q                   Exit.', '  Space               Forward one page.', '  b                   Backward one page.', '  Down, Up            Forward, backward one line.', '  g, G                Go to the first, the last line.', '  /pattern            Search forward for a word.', '  ?pattern            Search backward for a word.', '  n, N                Next, previous match.']; top = 0; break; case '-': break; case 'Ctrl+C': break;
        default: break;
      }
      if (k === 'N' && false) num = !num;
    }
  };
  C.less = C.more = function* (a, io, sh, name) {
    const z = flags(a, 'NSRFXiIEeMmsn', {}, io, name); if (!z) return 1; let t = '', title = null; if (!z.r.length) { if (io.i.tty) { io.e.w('Missing filename ("less --help" for help)\n'); return 1; } t = yield* io.i.all(); }
    for (const p of z.r) { const x = sh.read(p); if (x.err) { io.e.w(x.n && x.n.t === 'd' ? `${p} is a directory\n` : `${p}: ${x.err}\n`); if (z.r.length === 1) return 1; continue; } t += x.text; title = title || p; } if (!io.o.tty) { io.o.w(t); return 0; } return yield* G.pager(sh, io, t, title, { num: z.f.N, more: name === 'more', name });
  };

  /* ---- a text that is being changed: what nano and vim have in common ---- */
  class Text {
    constructor(t) { this.L = t === '' ? [''] : t.split('\n'); this.y = 0; this.x = 0; this.undo = []; this.redo = []; this.top = 0; }
    get line() { return this.L[this.y]; }
    keep() { this.undo.push([this.L.slice(), this.y, this.x]); this.redo = []; }
    back(from, to) { const s = from.pop(); if (!s) return false; to.push([this.L.slice(), this.y, this.x]); [this.L, this.y, this.x] = [s[0].slice(), s[1], s[2]]; return true; }
    put(s) { const l = this.line, P = (l.slice(0, this.x) + s).split('\n'), rest = l.slice(this.x); const last = P.length - 1, x = P[last].length; P[last] += rest; this.L.splice(this.y, 1, ...P); this.y += last; this.x = x; }
    rub() { if (this.x) { this.L[this.y] = this.line.slice(0, this.x - 1) + this.line.slice(this.x); this.x--; } else if (this.y) { const l = this.L.splice(this.y, 1)[0]; this.y--; this.x = this.line.length; this.L[this.y] += l; } }
    del() { if (this.x < this.line.length) this.L[this.y] = this.line.slice(0, this.x) + this.line.slice(this.x + 1); else if (this.y < this.L.length - 1) this.L[this.y] += this.L.splice(this.y + 1, 1)[0]; }
    move(k, rows) {
      switch (k) {
        case 'Left': if (this.x) this.x--; else if (this.y) { this.y--; this.x = this.line.length; } break; case 'Right': if (this.x < this.line.length) this.x++; else if (this.y < this.L.length - 1) { this.y++; this.x = 0; } break;
        case 'Up': if (this.y) this.y--; break; case 'Down': if (this.y < this.L.length - 1) this.y++; break; case 'Home': this.x = 0; break; case 'End': this.x = this.line.length; break; case 'PageUp': this.y = Math.max(0, this.y - rows); break; case 'PageDown': this.y = Math.min(this.L.length - 1, this.y + rows); break; default: return false;
      } this.x = Math.min(this.x, this.line.length); return true;
    }
    /* the rows that fit on the screen, with the cursor among them; [rows, cursor] */
    show(n, w, tail, num) {
      const pre = num ? String(this.L.length).length + 2 : 0, wide = w - pre, high = (l) => Math.max(1, Math.ceil((tabs(l).length + (l === this.line ? 1 : 0)) / wide)); if (this.y < this.top) this.top = this.y; for (;;) { let h = 0; for (let i = this.top; i <= this.y; i++) h += high(this.L[i]); if (h <= n || this.top === this.y) break; this.top++; }
      const out = []; let at = [0, 0]; for (let i = this.top; i < this.L.length && out.length < n; i++) { const l = tabs(this.L[i]), P = l.length ? l.match(new RegExp(`[^]{1,${wide}}`, 'g')) : ['']; if (i === this.y) { const x = tabs(this.L[i].slice(0, this.x)).length; at = [out.length + Math.floor(x / wide), x % wide + pre]; if (x === l.length && x && x % wide === 0) P.push(''); } P.forEach((p, j) => { if (out.length < n) out.push((num ? (j ? '' : String(i + 1)).padStart(pre - 1) + ' ' : '') + p); }); } while (out.length < n) out.push(tail); return [out, at];
    }
    find(re, dir, from) { const n = this.L.length; for (let k = 0; k <= n; k++) { const y = ((this.y + dir * k) % n + n) % n; let hit = -1; re.lastIndex = 0; for (let m; (m = re.exec(this.L[y]));) { if (!m[0].length) { re.lastIndex++; continue; } const x = m.index, ok = k === 0 ? (dir > 0 ? x > this.x || x === this.x && !from : x < this.x) : k < n || (dir > 0 ? x <= this.x : x >= this.x); if (ok) { hit = x; if (dir > 0) break; } } if (hit >= 0) { const wrapped = dir > 0 ? y < this.y || y === this.y && hit <= this.x && k > 0 : y > this.y || y === this.y && hit >= this.x && k > 0; this.y = y; this.x = hit; return wrapped ? 'wrap' : 'yes'; } } return null; }
  }
  /* open a file for an editor: what is in it, and how to save it */
  function open(sh, p) {
    const x = p ? sh.walk(p) : { n: null, dir: null }, F = { name: p || '', text: '', fresh: true, note: null, ro: false }; if (x.n) { F.fresh = false; if (x.n.t === 'd') return { dir: true, name: p }; const r = sh.read(p); if (r.err) F.err = r.err; else F.text = r.text; F.ro = !sh.can(x.n, 2); } else if (p && !x.dir) F.err = x.err;
    F.save = (name, t) => { const s = sh.spot(name); if (s.err) return s.err; if (s.n) { if (s.n.t === 'd') return E.dir; if (!sh.can(s.n, 2)) return E.perm; } (s.n || sh.newFile(s.dir, s.name)).text = t; return null; }; return F;
  }
  const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  /* ---- nano ---- */
  function* nano(sh, io, F) {
    const sys = sh.sys, T = new Text(F.text); let clean = F.text, cut = [], chain = false, msg = F.err ? `Error reading ${F.name}: ${F.err}` : F.note || (F.fresh ? 'New File' : F.ro ? `File '${F.name}' is unwritable` : `Read ${many(F.text.split('\n').length - (F.text.endsWith('\n') || F.text === '' ? 1 : 0), 'line')}`), ask = null, word = '', result = null;
    const all = () => { const t = T.L.join('\n'); return t && !t.endsWith('\n') ? t + '\n' : t; }, dirty = () => T.L.join('\n') !== clean;
    const BAR = [['^G', 'Help', '^X', 'Exit'], ['^O', 'Write Out', '^R', 'Read File'], ['^W', 'Where Is', '^\\', 'Replace'], ['^K', 'Cut', '^U', 'Paste'], ['^T', 'Execute', '^J', 'Justify'], ['^C', 'Location', '^/', 'Go To Line']], pad = (s, n) => s + ' '.repeat(Math.max(0, n - bare(s).length));
    const A = { name: 'nano', ctrlC: true, at: [1, 0], get typing() { return !(ask && ask.yn); },
      lines() {
        const w = W(sys), n = R(sys) - 4, [rows, at] = T.show(n, w, ''), t = F.name || 'New Buffer', l = '  GNU nano 7.2', mod = dirty() ? 'Modified' : '', gap = Math.max(1, Math.floor((w - t.length) / 2) - l.length); A.at = ask ? null : [at[0] + 1, at[1]]; const cols = Math.max(2, Math.min(6, Math.floor(w / 13))), cw = Math.floor(w / cols);
        const bar = ask ? (ask.yn ? [' ' + inv('Y') + ' Yes', pad(' ' + inv('N') + ' No', 16) + inv('^C') + ' Cancel'] : [pad(inv('^G') + ' Help', cw) + inv('^C') + ' Cancel', '']) : [BAR.slice(0, cols).map((b) => pad(inv(b[0]) + ' ' + b[1], cw)).join(''), BAR.slice(0, cols).map((b) => pad(inv(b[2]) + ' ' + b[3], cw)).join('')]; const q = ask ? ask.p + (ask.yn ? '' : ask.t) : null; if (ask && !ask.yn) A.at = [n + 1, Math.min(w - 1, q.length)];
        const m = msg && !ask ? `[ ${msg} ]` : ''; return [inv((l + ' '.repeat(gap) + t).padEnd(w - mod.length - 1).slice(0, w - mod.length - 1) + mod + ' ')].concat(rows, ask ? inv(q.padEnd(w).slice(-Math.max(w, 0))) : ' '.repeat(Math.max(0, Math.floor((w - m.length) / 2))) + (m ? inv(m) : ''), bar);
      },
      tiles() { return ask ? (ask.yn ? [['Y', 'yes, save'], ['N', 'no, throw away'], ['Ctrl+C', 'cancel']] : [['Enter', 'ok'], ['Backspace', 'rub out'], ['Ctrl+C', 'cancel']]) : [['Ctrl+O', 'save'], ['Ctrl+X', 'exit'], ['Ctrl+K', 'cut line'], ['Ctrl+U', 'paste'], ['Ctrl+W', 'find'], ['Enter', 'new line'], ['Up', ''], ['Down', ''], ['Left', ''], ['Right', ''], ['Backspace', '']]; } };
    const write = (name) => { const t = all(), e = F.save(name, t); if (e) { msg = `Error writing ${name}: ${e}`; return false; } clean = T.L.join('\n'); if (t !== clean) { T.L = t.split('\n'); clean = t; } F.name = name; F.ro = false; msg = `Wrote ${many(t === '' ? 0 : t.split('\n').length - 1, 'line')}`; did(sh, 'nano', 'wrote', name); result = t; return true; };
    did(sh, 'nano', 'open', F.name);
    for (;;) {
      const k = yield { key: A }, rows = R(sys) - 4, old = chain; chain = false;
      if (ask) {
        const a = ask; if (k === 'Ctrl+C') { ask = null; msg = 'Cancelled'; continue; }
        if (a.yn) { if (/^[yY]$/.test(k)) ask = { p: 'File Name to Write: ', t: F.name, save: true, out: true }; else if (/^[nN]$/.test(k)) { did(sh, 'nano', 'quit', 'no'); return { st: 0, text: result }; } continue; }
        if (k !== 'Enter') { edit1(a, k); continue; } ask = null;
        if (a.save) { if (!a.t) { msg = 'Cancelled'; continue; } if (write(a.t) && a.out) { did(sh, 'nano', 'quit', 'saved'); return { st: 0, text: result }; } }
        else if (a.find) { if (a.t) word = a.t; if (!word) { msg = 'Cancelled'; continue; } const r = T.find(new RegExp(G.reEsc(word), 'gi'), 1, true); msg = r ? (r === 'wrap' ? 'Search Wrapped' : null) : `"${word}" not found`; if (r) did(sh, 'nano', 'found', word); }
        else if (a.goto) { const n = parseInt(a.t, 10); if (n) { T.y = Math.max(0, Math.min(T.L.length - 1, n - 1)); T.x = 0; } }
        else if (a.read) { const r = sh.read(a.t); if (r.err) msg = `Error reading ${a.t}: ${r.err}`; else { T.keep(); T.put(r.text); msg = `Read ${many(r.text.split('\n').length - 1, 'line')}`; } }
        else if (a.rep != null && a.by == null) ask = { p: `Replace with: `, t: '', rep: a.t, by: '' }; else if (a.rep != null) { T.keep(); let n = 0; T.L = T.L.map((l) => l.replace(new RegExp(G.reEsc(a.rep), 'gi'), () => { n++; return a.t; })); msg = `Replaced ${many(n, 'occurrence')}`; }
        continue;
      }
      if (msg && k !== null) msg = null; if (T.move(k, rows)) continue;
      switch (k) {
        case 'Ctrl+X': if (dirty()) ask = { p: 'Save modified buffer? ', yn: true }; else { did(sh, 'nano', 'quit', ''); return { st: 0, text: result }; } break;
        case 'Ctrl+O': ask = { p: 'File Name to Write: ', t: F.name, save: true }; break; case 'Ctrl+S': if (F.name) write(F.name); else ask = { p: 'File Name to Write: ', t: '', save: true }; break;
        case 'Ctrl+K': if (T.y === T.L.length - 1 && T.line === '') { msg = 'Cut nothing'; break; } T.keep(); if (!old) cut = []; cut.push(T.L.splice(T.y, 1)[0]); if (T.y >= T.L.length) T.L.push(''); T.x = 0; chain = true; did(sh, 'nano', 'cut'); break;
        case 'Ctrl+U': if (cut.length) { T.keep(); T.put(cut.join('\n') + '\n'); did(sh, 'nano', 'paste'); } else msg = 'Cutbuffer is empty'; break;
        case 'Alt+6': cut = [T.line]; break; case 'Alt+U': if (!T.back(T.undo, T.redo)) msg = 'Nothing to undo'; else msg = 'Undid the last change'; break; case 'Alt+E': if (!T.back(T.redo, T.undo)) msg = 'Nothing to redo'; break;
        case 'Ctrl+W': ask = { p: word ? `Search [${word}]: ` : 'Search: ', t: '', find: true }; break; case 'Alt+W': if (word) { const r = T.find(new RegExp(G.reEsc(word), 'gi'), 1, true); if (!r) msg = `"${word}" not found`; } break; case 'Ctrl+\\': ask = { p: 'Search (to replace): ', t: '', rep: '' }; break; case 'Ctrl+/': case 'Ctrl+_': case 'Alt+G': ask = { p: 'Enter line number, column number: ', t: '', goto: true }; break; case 'Ctrl+R': ask = { p: 'File to insert [from ./]: ', t: '', read: true }; break;
        case 'Ctrl+C': msg = `line ${T.y + 1}/${T.L.length} (${Math.round((T.y + 1) * 100 / T.L.length)}%), col ${T.x + 1}/${T.line.length + 1}`; break; case 'Ctrl+G': msg = '^X leaves, ^O saves, ^K cuts a line, ^U pastes it, ^W finds a word'; break;
        case 'Ctrl+A': T.x = 0; break; case 'Ctrl+E': T.x = T.line.length; break; case 'Ctrl+V': T.move('PageDown', rows); break; case 'Ctrl+Y': T.move('PageUp', rows); break; case 'Ctrl+P': T.move('Up'); break; case 'Ctrl+N': T.move('Down'); break; case 'Ctrl+F': T.move('Right'); break; case 'Ctrl+B': T.move('Left'); break;
        case 'Enter': T.keep(); T.put('\n'); break; case 'Backspace': case 'Ctrl+H': T.keep(); T.rub(); break; case 'Delete': case 'Ctrl+D': T.keep(); T.del(); break; case 'Tab': T.keep(); T.put('\t'); break;
        default: if (isChar(k)) { T.keep(); T.put(k); } else if (/^Ctrl\+/.test(k)) msg = 'Unknown command'; break;
      }
    }
  }
  const noTerm = (io, name) => { if (io.i.tty && io.o.tty) return false; io.e.w(name === 'nano' ? 'Too many errors from stdin\n' : 'Vim: Warning: Output is not to a terminal\n'); return true; };
  C.nano = function* (a, io, sh) { const z = flags(a, 'lwBmicEST:', {}, io, 'nano'); if (!z) return 1; if (noTerm(io, 'nano')) return 1; const f = open(sh, z.r.filter((x) => !/^\+\d/.test(x))[0]); if (f.dir) return (yield* nano(sh, io, Object.assign(open(sh, ''), { note: `"${f.name}" is a directory` }))).st; return (yield* nano(sh, io, f)).st; };
  /* an editor for other programs (crontab -e): gives the saved text, or null */
  G.edit = function* (sh, io, name, text) { return (yield* nano(sh, io, { name, text, fresh: false, save: () => null })).text; };

  /* ---- vim ---- */
  function* vim(sh, io, F) {
    const sys = sh.sys, T = new Text(F.text.replace(/\n$/, '')); let clean = T.L.join('\n'), mode = 'n', line = null, op = '', count = '', pend = '', reg = { L: [''], whole: true }, word = null, back = false, hist = 0, num = false, hl = false, queue = [], rec = [], last = [], sel = null;
    const size = (t) => `${t === '' ? 0 : t.split('\n').length - 1}L, ${G.bytes(t)}B`, all = () => T.L.length === 1 && T.L[0] === '' ? '' : T.L.join('\n') + '\n', dirty = () => T.L.join('\n') !== clean; let msg = F.err ? `"${F.name}" [${F.err}]` : F.dir ? `"${F.name}" is a directory` : !F.name ? '' : F.fresh ? `"${F.name}" [New]` : `"${F.name}" ${F.ro ? '[readonly] ' : ''}${size(F.text)}`;
    const A = { name: 'vim', ctrlC: true, at: [0, 0], get mode() { return mode; }, get typing() { return mode === 'i' || !!line; }, get row() { return line ? line.c : ''; },
      lines() { const w = W(sys), n = R(sys) - 1, [rows, at] = T.show(n, w, '~', num); A.at = line ? [n, line.c.length + line.t.length] : at; const v = T.L.length <= n ? 'All' : T.top === 0 ? 'Top' : T.top + n >= T.L.length ? 'Bot' : Math.round(T.top * 100 / (T.L.length - n)) + '%', ruler = `${T.y + 1},${T.line === '' ? '0-1' : T.x + 1}`.padEnd(14) + v, m = line ? line.c + line.t : mode === 'i' ? bold('-- INSERT --') : mode === 'v' ? bold(sel.whole ? '-- VISUAL LINE --' : '-- VISUAL --') : mode === 'r' ? bold('-- REPLACE --') : msg; const l = bare(m).length; return rows.map((r) => hl && word ? mark(r, vre(word)) : r).concat(line || l > w - 20 ? m : m + ' '.repeat(w - 19 - l) + ruler); },
      tiles() { return line ? (line.c === ':' && !line.t ? [['w', 'save'], ['q', 'leave'], ['wq', 'save and leave'], ['q!', 'leave, save nothing']] : []).concat([['Enter', 'do it'], ['Backspace', 'rub out'], ['Esc', 'stop']]) : mode === 'i' ? [['Esc', 'back to commands'], ['Enter', 'new line'], ['Backspace', 'rub out']] : [['i', 'insert'], [':', 'command'], ['Esc', 'stop'], ['dd', 'cut line'], ['u', 'undo'], ['yy', 'copy line'], ['p', 'paste'], ['Up', ''], ['Down', ''], ['Left', ''], ['Right', ''], ['gg', 'start'], ['G', 'end'], ['/', 'search'], ['n', 'next']]; } };
    const vre = (s) => { try { return new RegExp(G.bre(s), 'g'); } catch (e) { return new RegExp(G.reEsc(s), 'g'); } }, fit = () => { T.y = Math.max(0, Math.min(T.y, T.L.length - 1)); T.x = Math.max(0, Math.min(T.x, mode === 'i' || mode === 'r' ? T.line.length : Math.max(0, T.line.length - 1))); }, less = (n) => { if (n > 2) msg = `${n} fewer lines`; };
    const write = (name, force) => { if (!name) { msg = 'E32: No file name'; return false; } if (F.ro && name === F.name && !force) { msg = "E45: 'readonly' option is set (add ! to override)"; return false; } const t = all(), was = sh.walk(name).n, e = F.save(name, t); if (e) { msg = e === E.dir ? `E17: "${name}" is a directory` : `"${name}" E212: Can't open file for writing`; return false; } if (!F.name || name === F.name) clean = T.L.join('\n'); F.name = F.name || name; msg = `"${name}" ${was ? '' : '[New] '}${size(t)} written`; did(sh, 'vim', 'wrote', name); return true; };
    /* where a motion ends: {y, x, whole: whole lines, incl: the letter there belongs to it} */
    const cls = (c) => c == null || /\s/.test(c) ? 0 : /[\w\u00c0-\uffff]/.test(c) ? 1 : 2;
    const motion = (k, n, given) => {
      let y = T.y, x = T.x; const L = T.L;
      switch (k) {
        case 'h': case 'Left': case 'Backspace': return { y, x: Math.max(0, x - n) }; case 'l': case 'Right': case ' ': return { y, x: Math.min(op ? T.line.length : Math.max(0, T.line.length - 1), x + n) }; case 'j': case 'Down': case 'Enter': if (y === L.length - 1) return null; return { y: Math.min(L.length - 1, y + n), x: k === 'Enter' ? 0 : x, whole: true }; case 'k': case 'Up': if (!y) return null; return { y: Math.max(0, y - n), x, whole: true };
        case '0': case 'Home': return { y, x: 0 }; case '^': return { y, x: /^\s*/.exec(T.line)[0].length }; case '$': case 'End': return { y: Math.min(L.length - 1, y + n - 1), x: Math.max(0, L[Math.min(L.length - 1, y + n - 1)].length - 1), incl: true };
        case 'G': return { y: given ? Math.min(L.length, n) - 1 : L.length - 1, x: 0, whole: true }; case 'gg': return { y: given ? Math.min(L.length, n) - 1 : 0, x: 0, whole: true }; case 'PageDown': case 'Ctrl+F': return { y: Math.min(L.length - 1, y + R(sys) - 3), x, whole: true }; case 'PageUp': case 'Ctrl+B': return { y: Math.max(0, y - R(sys) + 3), x, whole: true }; case 'Ctrl+D': return { y: Math.min(L.length - 1, y + (R(sys) >> 1)), x, whole: true }; case 'Ctrl+U': return { y: Math.max(0, y - (R(sys) >> 1)), x, whole: true };
        case 'w': case 'W': for (; n > 0; n--) { const c = cls(L[y][x]); while (x < L[y].length && cls(L[y][x]) === c && c) x++; while (x < L[y].length && !cls(L[y][x])) x++; if (x >= L[y].length) { if (op && n === 1) return { y, x: L[y].length }; if (y === L.length - 1) { x = Math.max(0, L[y].length - 1); break; } y++; x = /^\s*/.exec(L[y])[0].length; } } return { y, x };
        case 'e': case 'E': for (; n > 0; n--) { x++; for (;;) { while (x < L[y].length && !cls(L[y][x])) x++; if (x < L[y].length || y === L.length - 1) break; y++; x = 0; } const c = cls(L[y][x]); while (x + 1 < L[y].length && cls(L[y][x + 1]) === c) x++; } return { y, x: Math.min(x, Math.max(0, L[y].length - 1)), incl: true };
        case 'b': case 'B': for (; n > 0; n--) { x--; for (;;) { while (x >= 0 && !cls(L[y][x])) x--; if (x >= 0 || !y) break; y--; x = L[y].length - 1; } const c = cls(L[y][x]); while (x > 0 && cls(L[y][x - 1]) === c) x--; } return { y, x: Math.max(0, x) };
      } return null;
    };
    const act = (o, a, b, whole) => {                    // d, c or y from a to b (b does not belong to it)
      if (whole) { const n = b.y - a.y + 1; reg = { L: T.L.slice(a.y, b.y + 1), whole: true }; if (o === 'y') { T.y = a.y; if (n > 2) msg = `${n} lines yanked`; did(sh, 'vim', 'yank'); return; } T.keep(); if (o === 'c') { T.L.splice(a.y, n, ''); T.y = a.y; T.x = 0; mode = 'i'; return; } T.L.splice(a.y, n); if (!T.L.length) { T.L = ['']; msg = '--No lines in buffer--'; } else less(n); T.y = Math.min(a.y, T.L.length - 1); T.x = /^\s*/.exec(T.line)[0].length; did(sh, 'vim', 'dd', n); return; }
      const t = a.y === b.y ? [T.L[a.y].slice(a.x, b.x)] : [T.L[a.y].slice(a.x)].concat(T.L.slice(a.y + 1, b.y), T.L[b.y].slice(0, b.x)); reg = { L: t, whole: false }; if (o === 'y') { T.y = a.y; T.x = a.x; did(sh, 'vim', 'yank'); return; } T.keep(); T.L.splice(a.y, b.y - a.y + 1, T.L[a.y].slice(0, a.x) + T.L[b.y].slice(b.x)); T.y = a.y; T.x = a.x; if (o === 'c') mode = 'i';
    };
    const paste = (after, n) => { T.keep(); if (reg.whole) { const L = []; for (let i = 0; i < n; i++) L.push(...reg.L); T.y += after ? 1 : 0; T.L.splice(T.y, 0, ...L); T.x = /^\s*/.exec(T.line)[0].length; if (L.length > 2) msg = `${L.length} more lines`; } else { if (after && T.line) T.x++; T.put(reg.L.join('\n').repeat(n)); T.x--; } did(sh, 'vim', 'paste'); };
    const search = (dir) => { if (!word) { msg = 'E35: No previous regular expression'; return; } const r = T.find(vre(word), dir, true); hl = true; msg = r ? (r === 'wrap' ? `search hit ${dir > 0 ? 'BOTTOM, continuing at TOP' : 'TOP, continuing at BOTTOM'}` : `${dir > 0 ? '/' : '?'}${word}`) : `E486: Pattern not found: ${word}`; if (r) did(sh, 'vim', 'found', word); };
    const bye = (how) => { did(sh, 'vim', 'quit', how); return 0; };
    /* the line behind the colon; gives true when vim ends */
    const ex = (t) => {
      let m = /^\s*(?:(%)|(\d+|\.|\$)(?:,(\d+|\.|\$))?)?\s*([a-zA-Z]*)(!?)\s*([^]*)$/.exec(t), at = (s) => s === '.' ? T.y : s === '$' ? T.L.length - 1 : Math.min(T.L.length, Math.max(1, +s)) - 1; if (!m) { msg = `E492: Not an editor command: ${t}`; return false; } const [, pc, r1, r2, c, bang, arg] = m, a = pc ? 0 : r1 ? at(r1) : T.y, b = pc ? T.L.length - 1 : r2 ? at(r2) : r1 ? a : T.y;
      if (!c && r1 && !arg) { T.y = r2 ? b : a; T.x = 0; return false; } if (!c && !arg && !pc) return false; const sub = /^s(?:ubstitute)?([\/#|,])([^]*)$/.exec(t.replace(/^\s*(%|[\d.$]+(,[\d.$]+)?)?\s*/, ''));
      if (sub) { const P = sub[2].split(sub[1]); if (P[0] === '') P[0] = word || ''; const re = vre(P[0]), g = /g/.test(P[2] || ''), rr = new RegExp(re.source, (g ? 'g' : '') + (/i/.test(P[2] || '') ? 'i' : '')); let n = 0, ln = 0; T.keep(); for (let y = a; y <= b; y++) { const o = T.L[y], s = o.replace(rr, (...x) => { n++; return (P[1] || '').replace(/\\(\d)|\\?&/g, (q, d) => d ? x[+d] || '' : q === '\\&' ? '&' : x[0]); }); if (s !== o) { T.L[y] = s; ln++; T.y = y; } } T.x = 0; if (!n) { T.undo.pop(); msg = `E486: Pattern not found: ${P[0]}`; } else if (n > 2) msg = `${n} substitutions on ${many(ln, 'line')}`; word = P[0]; return false; }
      switch (c) {
        case 'w': case 'write': write(arg || F.name, bang); return false; case 'wq': case 'x': case 'wqa': case 'xit': case 'xa': if (c[0] === 'x' && !dirty() && !arg && F.name && !F.fresh) return bye('x') === 0; return write(arg || F.name, bang) && bye('saved') === 0;
        case 'q': case 'quit': case 'qa': case 'qall': case 'quita': if (dirty() && !bang) { msg = 'E37: No write since last change (add ! to override)'; return false; } return bye(bang ? 'no' : '') === 0;
        case 'e': case 'edit': if (!arg && !bang && dirty()) { msg = 'E37: No write since last change (add ! to override)'; return false; } { const f = open(sh, arg || F.name); F = f.dir ? F : f; const u = new Text((F.text || '').replace(/\n$/, '')); Object.assign(T, { L: u.L, y: 0, x: 0, top: 0, undo: [] }); clean = T.L.join('\n'); msg = F.fresh ? `"${F.name}" [New]` : `"${F.name}" ${size(F.text)}`; } return false;
        case 'd': case 'delete': act('d', { y: a, x: 0 }, { y: b, x: 0 }, true); return false; case 'set': case 'se': if (/^(nu|number)$/.test(arg)) num = true; else if (/^(nonu|nonumber)$/.test(arg)) num = false; else if (/^(nohls\w*)$/.test(arg)) hl = false; else if (!/^(hls\w*|is|incsearch|ic|ignorecase|ruler|paste|nopaste|et|expandtab|sw=\d+|ts=\d+)$/.test(arg)) msg = `E518: Unknown option: ${arg}`; return false; case 'noh': case 'nohlsearch': hl = false; return false; case 'u': case 'undo': T.back(T.undo, T.redo); return false; case 'help': case 'h': msg = 'i: write text   Esc: stop writing   :wq save and quit   :q! quit, save nothing'; return false;
      } msg = `E492: Not an editor command: ${t}`; return false;
    };
    did(sh, 'vim', 'open', F.name);
    for (;;) {
      const k = queue.length ? queue.shift() : yield { key: A };
      if (line) { if (k === 'Enter') { const l = line; line = null; if (l.c === ':') { msg = ':' + l.t; if (ex(l.t)) return 0; if (msg === ':' + l.t) msg = msg.length > 1 ? msg : ''; } else { if (l.t) word = l.t; back = l.c === '?'; search(back ? -1 : 1); } fit(); } else if (k === 'Esc' || k === 'Ctrl+C') { line = null; msg = ''; } else if (!edit1(line, k)) { line = null; msg = ''; } continue; }
      if (mode === 'i' || mode === 'r') {
        rec.push(k); if (k === 'Esc' || k === 'Ctrl+C') { mode = 'n'; msg = ''; if (T.x) T.x--; fit(); last = rec; rec = []; did(sh, 'vim', 'normal'); continue; } if (T.move(k, R(sys) - 2)) continue; if (k === 'Enter') T.put('\n'); else if (k === 'Backspace' || k === 'Ctrl+H') T.rub(); else if (k === 'Delete') T.del(); else if (k === 'Tab') T.put('\t'); else if (k === 'Ctrl+W') { const s = T.line.slice(0, T.x).replace(/(\w+|[^\w\s]+)?\s*$/, ''); T.L[T.y] = s + T.line.slice(T.x); T.x = s.length; } else if (k === 'Ctrl+U') { T.L[T.y] = T.line.slice(T.x); T.x = 0; } else if (isChar(k)) { if (mode === 'r') T.del(); T.put(k); } continue;
      }
      if (k === 'Esc') { op = pend = count = ''; if (mode === 'v') { mode = 'n'; sel = null; } msg = ''; rec = []; continue; } if (k === 'Ctrl+C') { op = pend = count = ''; mode = 'n'; sel = null; msg = dirty() ? 'Type  :qa!  and press <Enter> to abandon all changes and exit Vim' : 'Type  :qa  and press <Enter> to exit Vim'; continue; }
      if (!op && !pend && !count) rec = []; rec.push(k); if (/^\d$/.test(k) && !pend && (k !== '0' || count)) { count += k; continue; } msg = '';
      if (pend === 'r') { pend = ''; if (isChar(k) && T.line) { T.keep(); T.L[T.y] = T.line.slice(0, T.x) + k + T.line.slice(T.x + 1); last = rec; } count = ''; continue; }
      if (pend === 'f' || pend === 't') { const i = T.line.indexOf(k, T.x + 1), p = pend; pend = ''; if (i > 0) { if (op) { act(op, { y: T.y, x: T.x }, { y: T.y, x: i + (p === 'f' ? 1 : 0) }, false); op = ''; } else T.x = i - (p === 't' ? 1 : 0); } count = ''; fit(); continue; }
      if (pend === 'Z') { pend = ''; if (k === 'Z') { if (dirty() ? write(F.name) : true) return bye('saved'); } else if (k === 'Q') return bye('no'); continue; } let key = k; if (pend === 'g') { pend = ''; key = 'g' + k; } else if (k === 'g') { pend = 'g'; continue; } else if ((k === 'f' || k === 't')) { pend = k; continue; }
      const n = +count || 1, given = !!count;
      if (mode === 'v') { if (/^[dxyc]$/.test(k)) { const s = [{ y: sel.y, x: sel.x }, { y: T.y, x: T.x }].sort((p, q) => p.y - q.y || p.x - q.x); mode = 'n'; act(k === 'x' ? 'd' : k, s[0], { y: s[1].y, x: s[1].x + 1 }, sel.whole); sel = null; } else if (k === 'v' || k === 'V') { mode = 'n'; sel = null; } else { const m = motion(key, n, given); if (m) { T.y = m.y; T.x = m.x; } } count = ''; fit(); continue; }
      if (op) {
        const o = op; if (k === o) { act(o, { y: T.y }, { y: Math.min(T.L.length - 1, T.y + n - 1) }, true); op = count = ''; last = rec; fit(); continue; } if (o === '>' || o === '<') { op = count = ''; continue; } if (k === 'i' || k === 'a') { pend = 'text'; continue; } if (pend === 'text') { pend = ''; let a = T.x, b = T.x; const c = cls(T.line[a]); while (a > 0 && cls(T.line[a - 1]) === c) a--; while (b < T.line.length && cls(T.line[b]) === c) b++; if (k === 'w') act(o, { y: T.y, x: a }, { y: T.y, x: b }, false); op = count = ''; last = rec; fit(); continue; }
        const m = motion(o === 'c' && k === 'w' ? 'e' : key, n, given); op = ''; count = ''; if (!m) { fit(); continue; } let a = { y: T.y, x: T.x }, b = { y: m.y, x: m.x + (m.incl ? 1 : 0) }; if (b.y < a.y || b.y === a.y && b.x < a.x) { b = { y: a.y, x: a.x }; a = { y: m.y, x: m.x }; } act(o, a, b, !!m.whole); last = rec; fit(); continue;
      }
      count = ''; const ins = (f) => { T.keep(); mode = 'i'; f(); did(sh, 'vim', 'insert'); };
      switch (key) {
        case 'i': case 'Insert': ins(() => {}); break; case 'a': ins(() => { if (T.line) T.x++; }); break; case 'I': ins(() => { T.x = /^\s*/.exec(T.line)[0].length; }); break; case 'A': ins(() => { T.x = T.line.length; }); break; case 'o': ins(() => { T.L.splice(++T.y, 0, ''); T.x = 0; }); break; case 'O': ins(() => { T.L.splice(T.y, 0, ''); T.x = 0; }); break; case 'R': T.keep(); mode = 'r'; break;
        case 'd': case 'c': case 'y': case '>': case '<': op = k; if (given) count = String(n); break; case 'D': act('d', { y: T.y, x: T.x }, { y: T.y, x: T.line.length }, false); last = rec; break; case 'C': act('c', { y: T.y, x: T.x }, { y: T.y, x: T.line.length }, false); break; case 'S': act('c', { y: T.y }, { y: T.y }, true); break; case 's': act('c', { y: T.y, x: T.x }, { y: T.y, x: Math.min(T.line.length, T.x + n) }, false); break; case 'Y': act('y', { y: T.y }, { y: Math.min(T.L.length - 1, T.y + n - 1) }, true); break;
        case 'x': case 'Delete': if (T.line) act('d', { y: T.y, x: T.x }, { y: T.y, x: Math.min(T.line.length, T.x + n) }, false); last = rec; break; case 'X': if (T.x) act('d', { y: T.y, x: Math.max(0, T.x - n) }, { y: T.y, x: T.x }, false); last = rec; break; case 'r': pend = 'r'; break; case 'J': if (T.y < T.L.length - 1) { T.keep(); const l = T.L.splice(T.y + 1, 1)[0].trim(); T.x = T.line.length; T.L[T.y] += (T.line && l ? ' ' : '') + l; } last = rec; break; case '~': if (T.line) { T.keep(); const c = T.line[T.x]; T.L[T.y] = T.line.slice(0, T.x) + (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()) + T.line.slice(T.x + 1); T.x++; } last = rec; break;
        case 'p': paste(true, n); last = rec; break; case 'P': paste(false, n); last = rec; break; case 'u': { const h = T.L.length, was = T.L.join('\n'); let ok = false; while (T.back(T.undo, T.redo)) { ok = true; if (T.L.join('\n') !== was) break; } const g = T.L.length - h; hist++; msg = ok ? `${g === 1 ? '1 more line' : g > 1 ? g + ' more lines' : g === -1 ? '1 line less' : g < -1 ? -g + ' fewer lines' : '1 change'}; before #${T.undo.length + 1}  0 seconds ago` : 'Already at oldest change'; if (ok) did(sh, 'vim', 'undo'); break; } case 'Ctrl+R': msg = T.back(T.redo, T.undo) ? '1 change; after #1  0 seconds ago' : 'Already at newest change'; break;
        case '.': queue = last.slice().concat(queue); break; case ':': case '/': case '?': line = { c: k, t: '' }; break; case 'n': search(back ? -1 : 1); break; case 'N': search(back ? 1 : -1); break; case '*': { const m = /\w+/.exec(T.line.slice(T.x)); if (m) { word = m[0]; back = false; search(1); } break; } case 'v': mode = 'v'; sel = { y: T.y, x: T.x, whole: false }; break; case 'V': mode = 'v'; sel = { y: T.y, x: 0, whole: true }; break; case 'Z': pend = 'Z'; break; case 'Ctrl+G': msg = `"${F.name}" ${T.L.length} lines --${Math.round((T.y + 1) * 100 / T.L.length)}%--`; break;
        default: { const m = motion(key, n, given); if (m) { T.y = m.y; T.x = m.x; if (key === 'G') did(sh, 'vim', 'end'); if (key === 'gg') did(sh, 'vim', 'top'); } }
      }
      fit();
    }
  }
  C.vim = C.vi = C.view = function* (a, io, sh) { const z = flags(a, 'Ru:nNc:Op', { clean: 'k' }, io, 'vim'); if (!z) return 1; if (noTerm(io, 'vim')) return 1; const f = open(sh, z.r.filter((x) => !/^\+/.test(x))[0]); if (f.dir) return yield* vim(sh, io, Object.assign(open(sh, ''), { name: f.name, dir: true })); return yield* vim(sh, io, f); };

  /* ---- top: the busiest programs, again and again ---- */
  C.top = C.htop = function* (a, io, sh, name) {
    const z = flags(a, 'bn:d:u:o:p:', {}, io, 'top'); if (!z) return 1; const sys = sh.sys, rnd = () => (G.rnd || Math.random)(), wob = {}; let by = z.f.o === '%MEM' ? 'mem' : 'cpu', ask = null, note = '', who = z.f.u || null, P = [];
    const look = () => { P = sys.procs().filter((p) => !who || sys.uname(p.uid) === who).map((p) => { const w = wob[p.pid]; const cpu = p.cpu ? Math.max(0, p.cpu * (0.7 + rnd() * 0.6)) : p.pid > 1 && rnd() < 0.08 ? 0.3 : 0; wob[p.pid] = w; return Object.assign({}, p, { now: +cpu.toFixed(1) }); }); P.sort((x, y) => by === 'mem' ? y.mem - x.mem || x.pid - y.pid : by === 'pid' ? y.pid - x.pid : y.now - x.now || y.mem - x.mem || x.pid - y.pid); };
    const rows = () => { const n = P.length, st = (c) => P.filter((p) => p.stat[0] === c).length, us = P.reduce((s, p) => s + p.now, 0) / 4, up = Math.floor((G.now() - sys.boot) / 1000), H = [`top - ${G.strftime('%H:%M:%S', G.now())} up ${String(Math.floor(up / 3600)).padStart(2)}:${String(Math.floor(up % 3600 / 60)).padStart(2, '0')},  1 user,  load average: 0.08, 0.03, 0.01`, `Tasks: ${String(n).padStart(3)} total,   1 running, ${String(n - 1 - st('T')).padStart(3)} sleeping, ${String(st('T')).padStart(3)} stopped,   0 zombie`, `%Cpu(s): ${us.toFixed(1).padStart(4)} us,  0.3 sy,  0.0 ni, ${(99.7 - us).toFixed(1).padStart(4)} id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st`, 'MiB Mem :   7841.3 total,   3439.3 free,   1848.3 used,   2553.6 buff/cache', 'MiB Swap:   2048.0 total,   2048.0 free,      0.0 used.   5742.4 avail Mem'];
      return H.concat(ask ? ask.p + ask.t : note, inv('    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND'.padEnd(W(sys))), P.map((p) => { const res = Math.round(p.mem * 80294), s = Math.floor((p.cpuS || 0) + (G.now() - p.t0) / 1000 * (p.cpu || 0) / 100); return `${String(p.pid).padStart(7)} ${sys.uname(p.uid).slice(0, 8).padEnd(8)}  ${String(20 + p.nice).padStart(2)} ${String(p.nice).padStart(3)} ${String(Math.round(res * 2.4)).padStart(7)} ${String(res).padStart(6)} ${String(Math.round(res / 2)).padStart(6)} ${p.stat[0]} ${p.now.toFixed(1).padStart(5)} ${p.mem.toFixed(1).padStart(5)} ${(Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '.00').padStart(9)} ${p.name}`; })); };
    look(); if (z.f.b || !io.o.tty) { for (let n = +(z.f.n || 1); n > 0; n--) { io.o.w(rows().map((l) => bare(l).trimEnd()).join('\n') + '\n'); if (n > 1) { yield { sleep: 1000 * +(z.f.d || 3) }; look(); } } return 0; }
    const A = { name, ctrlC: true, at: null, get typing() { return !!ask; }, lines() { const n = R(sys), L = rows().map((l) => bare(l).length > W(sys) ? (l.startsWith('\x1b[7m') ? inv(bare(l).slice(0, W(sys))) : l.slice(0, W(sys))) : l).slice(0, n); while (L.length < n) L.push(''); return L; }, tiles() { return ask ? [['Enter', 'ok'], ['Backspace', 'rub out'], ['Esc', 'stop']] : [['M', 'most memory first'], ['P', 'busiest first'], ['k', 'kill one'], ['q', 'quit']]; } }; did(sh, 'top', 'open');
    for (;;) { const k = yield { key: A, until: 1000 * +(z.f.d || 3) }; if (k == null) { look(); continue; } if (ask) { if (k === 'Enter') { const q = ask; ask = null; if (!q.pid) { const pid = +(q.t || (P[0] || {}).pid); if (P.some((p) => p.pid === pid)) ask = { p: `Send pid ${pid} signal [15/sigterm] `, t: '', pid }; else note = `Invalid pid`; } else { const s = Object.keys(G.SIGS).find((x) => String(G.SIGS[x]) === (q.t || '15')) || 'TERM', p = sys.procs().find((x) => x.pid === q.pid); if (p && sh.uid && p.uid !== sh.uid) note = `Failed signal pid '${q.pid}' with '15': ${E.op}`; else if (p) { sys.kill(p, s, sh); did(sh, 'top', 'kill', String(q.pid)); } look(); } } else if (k === 'Esc' || !edit1(ask, k)) ask = null; continue; } note = ''; if (k === 'q' || k === 'Ctrl+C' || k === 'F10') { did(sh, 'top', 'quit'); return 0; } if (k === 'M') { by = 'mem'; did(sh, 'top', 'M'); look(); } else if (k === 'P') { by = 'cpu'; did(sh, 'top', 'P'); look(); } else if (k === 'N') { by = 'pid'; look(); } else if (k === 'k' || k === 'F9') ask = { p: `PID to signal/kill [default pid = ${(P[0] || {}).pid}] `, t: '' }; else if (k === ' ' || k === 'Enter') look(); else if (k === 'h' || k === '?') note = 'q quits, M: most memory first, P: busiest first, k: kill one'; else note = `Unknown command - try 'h' for help`; }
  };

  /* ---- watch: the same command every two seconds ---- */
  C.watch = function* (a, io, sh) {
    const z = flags(a, 'n:dtgexc', { interval: 'n:', differences: 'd', 'no-title': 't' }, io, 'watch', { stop: true }); if (!z) return 1; if (!z.r.length) { io.e.w('\nUsage:\n watch [options] command\n'); return 1; } const n = Math.max(0.1, +(z.f.n || 2)), line = z.r.join(' '), sys = sh.sys; let out = '', old = null, runs = 0;
    const A = { name: 'watch', ctrlC: true, at: null, typing: false, lines() { const w = W(sys), h = `Every ${n.toFixed(1)}s: ${line}`, r = `${sys.host}: ${G.strftime('%a %b %e %H:%M:%S %Y', G.now())}`, L = z.f.t ? [] : [h.length + r.length < w ? h + ' '.repeat(w - h.length - r.length) + r : h.slice(0, w), '']; const prev = old == null ? null : old.split('\n'); out.replace(/\n$/, '').split('\n').forEach((l, i) => wrap(tabs(l), w).forEach((s) => L.push(z.f.d && prev && prev[i] !== l ? inv(s) : s))); const m = R(sys); while (L.length < m) L.push(''); return L.slice(0, m); }, tiles() { return [['Ctrl+C', 'stop']]; } };
    const once = function* () { const b = new G.Buf(), c = new G.Sh(sys, { uid: sh.uid, cwd: sh.cwd, umask: sh.umask, name: 'sh', depth: sh.depth + 1 }), e = sh.env(); for (const k in e) { c.vars[k] = e[k]; c.exp.add(k); } yield* c.whole(line, { i: new G.In(''), o: b, e: b }); old = runs ? out : null; out = b.t; runs++; did(sh, 'watch', 'run', String(runs)); };
    if (!io.o.tty) { yield* once(); io.o.w(out); return 0; } yield* once(); for (;;) { const k = yield { key: A, until: n * 1000 }; if (k == null) yield* once(); else if (k === 'Ctrl+C') { did(sh, 'watch', 'quit'); return 0; } else if (k === 'q' && false) return 0; }
  };

  /* ---- sl: for everybody who types ls too fast ---- */
  C.sl = function* (a, io, sh) {
    if (!io.o.tty) return 0; const T = ['      ====        ________                ___________ ', '  _D _|  |_______/        \\__I_I_____===__|_________| ', '   |(_)---  |   H\\________/ |   |        =|___ ___|   ', '   /     |  |   H  |  |     |   |         ||_| |_||   ', '  |      |  |   H  |__--------------------| [___] |   ', '  | ________|___H__/__|_____/[][]~\\_______|       |   ', '  |/ |   |-----------I_____I [][] []  D   |=======|__ ', '__/ =| o |=-~~\\  /~~\\  /~~\\  /~~\\ ____Y___________|__ ', ' |/-=|___|=    ||    ||    ||    |_____/~\\___/        ', '  \\_/      \\O=====O=====O=====O_/      \\_/            '], L = 54;
    let x = W(sh.sys); const A = { name: 'sl', at: null, typing: false, tiles: () => [], lines() { const n = R(sh.sys), w = W(sh.sys), top = Math.max(0, (n - T.length) >> 1), out = []; for (let i = 0; i < n; i++) { const t = T[i - top]; out.push(t == null ? '' : x >= 0 ? (' '.repeat(x) + t).slice(0, w) : t.slice(-x, -x + w)); } return out; } };
    for (; x > -L; x -= 2) yield { key: A, until: 40 * (G.speed || 1) }; did(sh, 'sl', 'ran'); return 0;
  };

  /* ---- tmux: a terminal that stays when one goes away ---- */
  C.tmux = function* (a, io, sh) {
    const sys = sh.sys, S = sys.tmux = sys.tmux || []; let k = 0; while (a[k] === '-f' || a[k] === '-L') k += 2; const op = a[k] || 'new', z = flags(a.slice(k + 1), 't:s:dAn:c:', {}, io, 'tmux'); if (!z) return 1; const none = () => { io.e.w('no server running on /tmp/tmux-1000/default\n'); return 1; };
    const make = (name) => { const s = { name: name || String((sys.tmuxN = (sys.tmuxN == null ? -1 : sys.tmuxN) + 1)), t0: G.now(), client: null, page: 'tmux' + (sys.tmuxP = (sys.tmuxP || 0) + 1) }, c = G.Sh.login(sys, sh.user.name, { cwd: sh.cwd }); c.cwd = sh.cwd; c.vars.PWD = G.abspath(sh.cwd); c.vars.TMUX = '/tmp/tmux-1000/default,1,0'; c.vars.TMUX_PANE = '%' + (sys.tmuxP - 1); c.vars.TERM = 'screen'; ['TMUX', 'TMUX_PANE'].forEach((v) => c.exp.add(v)); Object.assign(c.alias, sh.alias); s.sh = c; const scr = (fd) => { const o = new G.Screen(sys, fd); o.page = s.page; return o; }, sio = { i: new G.Keys(), o: scr(1), e: scr(2) }; s.task = new G.Task(sys, (function* () { return yield* c.talk(sio); })(), { name: 'bash', cmd: '-bash', uid: sh.uid, ppid: 1, bg: true, pid: c.pid }); s.task.tmux = s; s.task.step(); S.push(s); s.task.done = () => { const i = S.indexOf(s); if (i >= 0) S.splice(i, 1); }; return s; };
    const join = function* (s) { if (sh.vars.TMUX) { io.e.w('sessions should be nested with care, unset $TMUX to force\n'); return 1; } s.client = sh.task || true; const me = sys.tasks.find((t) => t.state === 'R' && t !== s.task); s.me = me; if (sys.ui && sys.ui.page) sys.ui.page(s.page, s); did(sh, 'tmux', 'attach', s.name); let how = 'exited'; try { yield { wait: [s.task], fg: true, tmux: s }; } catch (e) { if (!(e instanceof G.Sig) || e.sig !== 'DETACH') throw e; how = `detached (from session ${s.name})`; } finally { s.client = null; if (sys.ui && sys.ui.page) sys.ui.page(null); } did(sh, 'tmux', how[0] === 'd' ? 'detach' : 'exit', s.name); io.o.w(`[${how}]\n`); return 0; };
    const of = (n) => n == null ? S[S.length - 1] : S.find((s) => s.name === n || s.name.startsWith(n)); if (/^(new|new-session)$/.test(op)) { if (z.f.s && S.some((s) => s.name === z.f.s)) { if (z.f.A) return yield* join(of(z.f.s)); io.e.w(`duplicate session: ${z.f.s}\n`); return 1; } if (sh.vars.TMUX && !z.f.d) { io.e.w('sessions should be nested with care, unset $TMUX to force\n'); return 1; } if (!z.f.d && !io.i.tty) { io.e.w('open terminal failed: not a terminal\n'); return 1; } const s = make(z.f.s); return z.f.d ? 0 : yield* join(s); }
    if (/^(ls|list-sessions)$/.test(op)) { if (!S.length) return none(); S.forEach((s) => io.o.w(`${s.name}: 1 windows (created ${G.strftime('%a %b %e %H:%M:%S %Y', s.t0)})${s.client ? ' (attached)' : ''}\n`)); return 0; } if (/^(a|at|attach|attach-session)$/.test(op)) { if (!S.length) { io.e.w('no sessions\n'); return 1; } const s = of(z.f.t); if (!s) { io.e.w(`can't find session: ${z.f.t}\n`); return 1; } if (!io.i.tty) { io.e.w('open terminal failed: not a terminal\n'); return 1; } return yield* join(s); }
    if (op === 'detach' || op === 'detach-client') { const s = S.find((x) => x.client); if (s && s.me) { s.me.step(undefined, new G.Sig('DETACH')); return 0; } io.e.w('no current client\n'); return 1; } if (op === 'kill-server' || op === 'kill-session') { if (!S.length) return none(); (op === 'kill-server' ? S.slice() : [of(z.f.t)]).forEach((s) => { if (s) sys.signal(s.task, 'KILL'); }); return 0; } if (op === '-V') { io.o.w('tmux 3.4\n'); return 0; } io.e.w(`unknown command: ${op}\n`); return 1;
  };
  /* Ctrl+B and a letter: what tmux does with it */
  G.Term.prototype.tmux = function (k) { let t = this.task, s = null; while (t && t.state === 'W' && t.want.fg) { if (t.want.tmux) s = t; const n = t.want.wait.find((x) => x.state !== 'Z' && x.state !== 'T'); if (!n) break; t = n; } if (!s) return null; if (k === 'd' || k === 'D') { this.ahead = []; s.step(undefined, new G.Sig('DETACH')); this.sys.nudge(); } return this.pump(); };
  Object.defineProperty(G.Term.prototype, 'inTmux', { get() { let t = this.task; while (t && t.state === 'W' && t.want.fg) { if (t.want.tmux) return t.want.tmux; const n = t.want.wait.find((x) => x.state !== 'Z' && x.state !== 'T'); if (!n) break; t = n; } return null; } });
})();
