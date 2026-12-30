/*
 * Greppo's computer, part 2: reading a line.
 *
 * parse(text) turns what was typed (or a whole script) into a tree, the way bash
 * reads it. Nothing is done here: $names, stars and arrows are only written down.
 *
 *   seq   {items: [{n, bg, src}]}      commands one after the other (bg: with & at the end)
 *   and, or {a, b}   pipe {cmds, neg, timed}
 *   cmd   {assigns, words, redirs}      one ordinary command
 *   sub ( )  grp { }  if  for  forc  while  case  cond [[ ]]  arith (( ))  func
 *
 * A word is a list of parts: L plain text (stars work here), Q quoted text, V a
 * variable, C $(command), A $((sum)), P <(command). q: it stood inside "...".
 *
 * More is thrown when the line is not finished yet (an open quote, an if without
 * fi): the terminal then shows > and waits for the rest. Bad is a mistake.
 */
(function () {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis).GSH;
  class More extends Error { constructor(what) { super('more'); this.what = what || ''; } }
  class Bad extends Error { constructor(msg) { super(msg); } }
  G.More = More; G.Bad = Bad;
  const RES = ['if', 'then', 'elif', 'else', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in', 'function', '{', '}', '!', '[[', ']]', 'time'];
  const DECL = ['export', 'local', 'readonly', 'declare', 'typeset', 'alias'];
  const META = /[\s;&|()<>]/;

  class Parser {
    constructor(s, o) { this.s = s; this.p = 0; this.o = o || {}; this.here = []; this.used = {}; }
    more(what) { throw new More(what); }
    lineAt(p) { let n = this.o.line || 1; for (let k = this.s.indexOf('\n'); k >= 0 && k < p; k = this.s.indexOf('\n', k + 1)) n++; return n; }
    bad(tok) {
      if (tok == null) { const m = /^(&&|\|\||;;|&>|>>|<<|[;&|()<>]|[^\s;&|()<>]+)/.exec(this.s.slice(this.p)); tok = m ? m[0] : 'newline'; }
      const e = new Bad('syntax error near unexpected token `' + tok + "'"); e.line = this.lineAt(this.p); throw e;
    }
    get c() { return this.s[this.p]; }
    eof() { return this.p >= this.s.length; }
    blank() {
      for (;;) {
        const c = this.c;
        if (c === ' ' || c === '\t' || c === '\r' && this.s[this.p + 1] === undefined) this.p++;
        else if (c === '\\' && this.s[this.p + 1] === '\n') this.p += 2;
        else if (c === '#' && (this.p === 0 || /[\s;&|()]/.test(this.s[this.p - 1]))) { while (!this.eof() && this.c !== '\n') this.p++; }
        else return;
      }
    }
    newline() {                                        // the line ends: now come the texts that << promised
      this.p++;
      while (this.here.length) {
        const h = this.here.shift(), L = []; let done = false;
        while (!this.eof()) {
          let e = this.s.indexOf('\n', this.p); if (e < 0) e = this.s.length;
          let l = this.s.slice(this.p, e); const last = e >= this.s.length; this.p = Math.min(e + 1, this.s.length);
          if (h.strip) l = l.replace(/^\t+/, '');
          if (l === h.end) { done = true; if (!last) break; else break; }
          L.push(l);
        }
        if (!done) { if (!this.o.script) this.more('here'); }
        const t = L.length ? L.join('\n') + '\n' : '';
        h.r.here = h.quoted ? [{ k: 'Q', s: t }] : new Parser(t, this.o).parts(() => false, 'here');
      }
    }
    nls() { for (;;) { this.blank(); if (this.c === '\n') this.newline(); else return; } }
    at(w) { return this.s.startsWith(w, this.p) && (w === ';;' || w === ')' || this.p + w.length >= this.s.length || META.test(this.s[this.p + w.length])); }
    res(w) { if (!this.at(w)) return false; this.p += w.length; return true; }
    need(w) { this.nls(); if (this.eof()) this.more(w); if (!this.res(w)) this.bad(); }

    seq(stops, empty) {
      const items = [];
      for (;;) {
        this.nls();
        if (this.eof()) { if (stops) this.more(stops[0]); break; }
        if (stops && stops.some((w) => this.at(w))) break;
        const a = this.p, n = this.andor(), it = { n, bg: false, src: this.s.slice(a, this.p).trim() };
        items.push(it); this.blank();
        const c = this.c;
        if (c === '&') { it.bg = true; this.p++; }
        else if (c === ';') { if (this.s[this.p + 1] === ';') { if (stops && stops.includes(';;')) break; this.bad(';;'); } this.p++; }
        else if (c === '\n') this.newline();
        else if (this.eof() || stops && stops.some((w) => this.at(w))) continue;
        else this.bad();
      }
      if (stops && !items.length && !empty && !stops.includes(';;')) this.bad();
      return { k: 'seq', items };
    }
    andor() {
      let a = this.pipe();
      for (;;) {
        this.blank(); const t = this.s.substr(this.p, 2);
        if (t !== '&&' && t !== '||') return a;
        this.p += 2; this.nls(); if (this.eof()) this.more(t);
        a = { k: t === '&&' ? 'and' : 'or', a, b: this.pipe() };
      }
    }
    pipe() {
      let neg = false, timed = false; this.blank(); const a = this.p;
      for (;;) { this.blank(); if (this.res('!')) neg = !neg; else if (this.res('time')) timed = true; else break; }
      this.blank();
      if (timed && (this.eof() || /[\n;]/.test(this.c))) return { k: 'pipe', cmds: [], neg, timed, src: '' };
      const cmds = [this.cmd()];
      for (;;) {
        this.blank();
        if (this.c !== '|' || this.s[this.p + 1] === '|') break;
        this.p++; if (this.c === '&') { cmds[cmds.length - 1].both = true; this.p++; }
        this.nls(); if (this.eof()) this.more('|');
        cmds.push(this.cmd());
      }
      if (cmds.length === 1 && !neg && !timed) return cmds[0];
      return { k: 'pipe', cmds, neg, timed, src: this.s.slice(a, this.p).trim() };
    }
    cmd() {
      this.used = {}; this.blank(); const s = this.s, line = this.lineAt(this.p), a = this.p; let n = null, m;
      if (this.eof()) this.more();
      if (this.c === '(') {
        const x = s[this.p + 1] === '(' ? this.sum(this.p + 2) : null;
        if (x) { n = { k: 'arith', x: x.parts }; this.p = x.end; }
        else { this.p++; const body = this.seq([')']); this.p++; n = { k: 'sub', body }; }
      } else if (this.res('{')) { const body = this.seq(['}']); this.p++; n = { k: 'grp', body }; }
      else if (this.res('if')) {
        n = { k: 'if', arms: [], els: null };
        for (;;) {
          const c = this.seq(['then']); this.need('then'); const b = this.seq(['elif', 'else', 'fi']); n.arms.push({ c, b });
          if (this.res('elif')) continue;
          if (this.res('else')) n.els = this.seq(['fi']);
          this.need('fi'); break;
        }
      } else if (this.at('while') || this.at('until')) {
        const until = this.at('until'); this.p += 5; const c = this.seq(['do']); this.need('do'); const body = this.seq(['done']); this.need('done'); n = { k: 'while', until, c, body };
      } else if (this.res('for')) {
        this.blank();
        if (s.startsWith('((', this.p)) {
          const x = this.sum(this.p + 2, true); if (!x) this.more('))'); this.p = x.end; const q = x.raw.split(';');
          const part = (t) => new Parser((t || '').trim(), this.o).parts(() => false, true);
          this.blank(); if (this.c === ';') this.p++; this.need('do'); const body = this.seq(['done']); this.need('done');
          n = { k: 'forc', a: part(q[0]), b: q[1] && q[1].trim() ? part(q[1]) : null, c: part(q[2]), body };
        } else {
          m = /^[A-Za-z_]\w*/.exec(s.slice(this.p)); if (!m) { if (this.eof()) this.more(); this.bad(); } this.p += m[0].length; let words = null;
          this.nls();
          if (this.res('in')) { words = []; for (;;) { this.blank(); if (this.eof()) this.more('do'); if (/[;\n]/.test(this.c)) break; if (META.test(this.c)) this.bad(); words.push(this.word()); } }
          this.blank(); if (this.c === ';') this.p++;
          this.need('do'); const body = this.seq(['done']); this.need('done'); n = { k: 'for', name: m[0], words, body };
        }
      } else if (this.res('case')) {
        this.blank(); if (this.eof()) this.more(); const w = this.word(); this.need('in'); n = { k: 'case', w, arms: [] };
        for (;;) {
          this.nls(); if (this.eof()) this.more('esac'); if (this.res('esac')) break;
          if (this.c === '(') this.p++;
          const pats = []; for (;;) { this.blank(); if (this.eof()) this.more(); pats.push(this.word()); this.blank(); if (this.c === '|') { this.p++; continue; } if (this.c === ')') { this.p++; break; } if (this.eof()) this.more(); this.bad(); }
          const body = this.seq([';;', 'esac']); if (s.startsWith(';;', this.p)) { this.p += 2; if (this.c === '&') this.p++; }
          n.arms.push({ pats, body });
        }
      } else if (this.res('[[')) { n = { k: 'cond', x: this.condOr() }; this.nls(); if (this.eof()) this.more(']]'); if (!this.res(']]')) this.bad(); }
      else if ((m = /^function\s+([\w.:-]+)\s*(?:\(\s*\))?\s*/.exec(s.slice(this.p))) || (m = /^([A-Za-z_][\w.:-]*)\s*\(\s*\)\s*/.exec(s.slice(this.p)))) {
        this.p += m[0].length; this.nls(); if (this.eof()) this.more('{'); const b = this.cmd(); if (b.k === 'cmd') this.bad(); return { k: 'func', name: m[1], body: b, src: s.slice(a, this.p).trim() };
      } else { if (RES.some((w) => w !== 'in' && this.at(w))) this.bad(); return this.simple(); }
      n.redirs = []; for (;;) { this.blank(); const r = this.redir(); if (!r) break; n.redirs.push(r); }
      n.line = line; n.src = s.slice(a, this.p).trim(); return n;
    }
    /* the text of a sum up to its )) ; p: right after the (( */
    sum(p, must) {
      let d = 0; const s = this.s;
      for (let k = p; k < s.length; k++) {
        const c = s[k];
        if (c === '(') d++;
        else if (c === ')') { if (d) d--; else { if (s[k + 1] !== ')') return null; const raw = s.slice(p, k); return { raw, parts: new Parser(raw, this.o).parts(() => false, true), end: k + 2 }; } }
      }
      if (!must) this.more('))'); return null;
    }
    redir() {
      const m = /^(\d*)(&>>|&>|>>|>\||>&|<<<|<<-|<<|<>|<&|>|<)/.exec(this.s.slice(this.p)); if (!m) return null;
      if ((m[2] === '<' || m[2] === '>') && this.s[this.p + m[0].length] === '(') return null;
      this.p += m[0].length; const r = { fd: m[1] === '' ? (m[2][0] === '<' ? 0 : 1) : +m[1], op: m[2] }; this.blank();
      if (m[2] === '<<' || m[2] === '<<-') {
        const w = /^(?:'[^']*'|"[^"]*"|\\.|[^\s;&|()<>'"\\])+/.exec(this.s.slice(this.p)); if (!w) { if (this.eof()) this.more(); this.bad(); }
        this.p += w[0].length; this.here.push({ r, end: w[0].replace(/['"\\]/g, ''), quoted: /['"\\]/.test(w[0]), strip: m[2] === '<<-' }); r.op = '<<'; return r;
      }
      if (this.eof() || this.c === '\n') this.bad('newline'); if (META.test(this.c)) this.bad();
      r.w = this.word(); return r;
    }
    simple() {
      const s = this.s, n = { k: 'cmd', assigns: [], words: [], redirs: [], line: this.lineAt(this.p) }, a = this.p; let m, decl = false;
      for (;;) {
        this.blank(); if (this.eof()) break;
        const r = this.redir(); if (r) { n.redirs.push(r); continue; }
        const c = this.c;
        if (/[\n;&|()]/.test(c)) { if (c === '(') this.bad('('); break; }
        const rest = s.slice(this.p, this.p + 200);
        if (!n.words.length || decl) {
          if ((m = /^([A-Za-z_]\w*)(?:\[([^\]\n]*)\])?(\+?)=/.exec(rest))) {
            this.p += m[0].length; const q = { name: m[1], idx: m[2] == null ? null : new Parser(m[2], this.o).parts(() => false, true), app: !!m[3] };
            if (this.c === '(') q.arr = this.list(); else q.w = this.eof() || META.test(this.c) ? { parts: [], src: '' } : this.word();
            if (decl) n.words.push({ asg: q, parts: [], src: '' }); else n.assigns.push(q);
            continue;
          }
        }
        if (!n.words.length && this.o.alias) {
          m = /^[^\s;&|()<>"'\\$`=]+(?=[\s;&|()<>]|$)/.exec(rest);
          if (m && m[0] in this.o.alias && !this.used[m[0]]) { this.used[m[0]] = 1; this.s = s.slice(0, this.p) + this.o.alias[m[0]] + s.slice(this.p + m[0].length); return this.again(a); }
        }
        const w = this.word(); n.words.push(w);
        if (n.words.length === 1 && DECL.includes(w.src)) decl = true;
      }
      if (!n.words.length && !n.assigns.length && !n.redirs.length) this.bad();
      n.src = this.s.slice(a, this.p).trim(); return n;
    }
    again(a) { this.p = a; return this.simple(); }        // a nickname was replaced by what it stands for (it may be a whole pipe): read the line once more
    list() {                                           // name=( words )
      const out = []; this.p++;
      for (;;) {
        this.nls(); if (this.eof()) this.more(')'); if (this.c === ')') { this.p++; return out; }
        const m = /^\[([^\]\n]*)\]=/.exec(this.s.slice(this.p, this.p + 100)); let idx = null;
        if (m) { this.p += m[0].length; idx = new Parser(m[1], this.o).parts(() => false, true); }
        else if (META.test(this.c)) this.bad();
        out.push({ idx, w: this.word() });
      }
    }
    word() {
      const a = this.p, parts = this.parts((c) => META.test(c), false);
      return { parts, src: this.s.slice(a, this.p) };
    }
    /* parts up to a character for which end() is true. dq: false outside quotes, true inside "...", 'here' in a << text */
    parts(end, dq) {
      const out = [], s = this.s; let lit = '';
      const flush = () => { if (lit) { out.push(dq ? { k: 'Q', s: lit } : { k: 'L', s: lit }); lit = ''; } };
      for (;;) {
        if (this.eof()) { if (end.must) this.more(end.must); break; }
        const c = this.c, d = s[this.p + 1];
        if (!dq && (c === '<' || c === '>') && d === '(') { flush(); this.p += 2; const body = this.seq([')']); this.p++; out.push({ k: 'P', dir: c, body }); continue; }
        if (end(c)) break;
        if (c === '\\') {
          if (d === undefined) { if (this.o.script || dq === 'here') { lit += c; this.p++; continue; } this.more('\\'); }
          if (d === '\n') { this.p += 2; continue; }
          if (dq && !(dq === 'here' ? /[\\$`]/ : /["\\$`]/).test(d)) { lit += c; this.p++; continue; }
          flush(); out.push({ k: 'Q', s: d }); this.p += 2; continue;
        }
        if (c === "'" && !dq) { const j = s.indexOf("'", this.p + 1); if (j < 0) this.more("'"); flush(); out.push({ k: 'Q', s: s.slice(this.p + 1, j) }); this.p = j + 1; continue; }
        if (c === '"' && dq !== 'here') {
          this.p++; if (dq) continue;
          flush(); const e = (x) => x === '"'; e.must = '"'; const q = this.parts(e, true); this.p++; out.push({ k: 'Q', s: '' }, ...q); continue;
        }
        if (c === '$') { const q = this.dollar(dq); if (q) { flush(); out.push(...[].concat(q)); continue; } lit += c; this.p++; continue; }
        if (c === '`') {
          let j = this.p + 1, t = ''; for (; j < s.length && s[j] !== '`'; j++) { if (s[j] === '\\' && /[`\\$]/.test(s[j + 1] || '')) j++; t += s[j]; }
          if (j >= s.length) this.more('`'); flush(); this.p = j + 1; out.push({ k: 'C', body: new Parser(t, this.o).seq(null), q: !!dq }); continue;
        }
        lit += c; this.p++;
      }
      flush(); return out;
    }
    dollar(dq) {
      const s = this.s, q = !!dq, d = s[this.p + 1]; let m;
      if (d === '(') {
        if (s[this.p + 2] === '(') { const x = this.sum(this.p + 3); if (x) { this.p = x.end; return { k: 'A', x: x.parts, q }; } }
        this.p += 2; const body = this.seq([')'], true); this.p++; return { k: 'C', body, q };
      }
      if (d === '{') { this.p += 2; return this.param(dq); }
      if (d === "'" && !dq) { let j = this.p + 2; while (j < s.length && s[j] !== "'") j += s[j] === '\\' ? 2 : 1; if (j >= s.length) this.more("'"); const t = s.slice(this.p + 2, j); this.p = j + 1; return { k: 'Q', s: G.unesc(t) }; }
      if (d === '"' && !dq) { this.p++; return null; }
      if ((m = /^\$([A-Za-z_]\w*|[0-9?#@*!$-])/.exec(s.slice(this.p, this.p + 80)))) { this.p += m[0].length; return { k: 'V', name: m[1], q }; }
      return null;
    }
    param(dq) {
      const s = this.s, v = { k: 'V', q: !!dq }; let m, r = s.slice(this.p, this.p + 200);
      const stop = (e) => { const f = (c) => e.includes(c); f.must = '}'; return f; };
      if ((m = /^#([A-Za-z_]\w*|\d+|[@*])(?:\[([^\]]*)\])?\}/.exec(r))) { this.p += m[0].length; v.name = m[1]; v.len = true; if (m[2] != null) v.idx = this.index(m[2]); return v; }
      if ((m = /^!([A-Za-z_]\w*)(?:\[([@*])\])?\}/.exec(r))) { this.p += m[0].length; v.name = m[1]; v[m[2] ? 'keys' : 'ind'] = true; return v; }
      m = /^([A-Za-z_]\w*|\d+|[?#@*!$-])/.exec(r); if (!m) { if (this.eof()) this.more('}'); const j = s.indexOf('}', this.p); if (j < 0) this.more('}'); throw new Bad('${' + s.slice(this.p, j + 1) + ': bad substitution'); }
      v.name = m[1]; this.p += m[0].length;
      if (this.c === '[') { const j = s.indexOf(']', this.p); if (j < 0) this.more('}'); v.idx = this.index(s.slice(this.p + 1, j)); this.p = j + 1; }
      if (this.eof()) this.more('}'); if (this.c === '}') { this.p++; return v; }
      r = s.slice(this.p, this.p + 3);
      if ((m = /^:?[-=+?]/.exec(r))) { v.op = m[0]; this.p += m[0].length; v.arg = this.parts(stop('}'), dq || false); }
      else if ((m = /^(##?|%%?)/.exec(r))) { v.op = m[0]; this.p += m[0].length; v.arg = this.parts(stop('}'), false); }
      else if ((m = /^\/[\/#%]?/.exec(r))) { v.op = m[0]; this.p += m[0].length; v.arg = this.parts(stop('/}'), false); v.rep = []; if (this.c === '/') { this.p++; v.rep = this.parts(stop('}'), dq || false); } }
      else if (r[0] === ':') { v.op = 'sub'; this.p++; v.off = this.parts(stop(':}'), true); if (this.c === ':') { this.p++; v.n = this.parts(stop('}'), true); } }
      else if ((m = /^(\^\^?|,,?)/.exec(r))) { v.op = m[0]; this.p += m[0].length; v.arg = this.parts(stop('}'), false); }
      else if (/^@[QULu]/.test(r)) { v.op = r.slice(0, 2); this.p += 2; }
      else { const j = s.indexOf('}', this.p); if (j < 0) this.more('}'); throw new Bad('${' + v.name + s.slice(this.p, j + 1) + ': bad substitution'); }
      if (this.eof()) this.more('}'); if (this.c !== '}') throw new Bad('bad substitution'); this.p++; return v;
    }
    index(t) { return t === '@' || t === '*' ? t : new Parser(t, this.o).parts(() => false, true); }
    /* [[ ... ]] */
    condOr() { let a = this.condAnd(); for (;;) { this.nls(); if (!this.s.startsWith('||', this.p)) return a; this.p += 2; a = { o: '||', a, b: this.condAnd() }; } }
    condAnd() { let a = this.condNot(); for (;;) { this.nls(); if (!this.s.startsWith('&&', this.p)) return a; this.p += 2; a = { o: '&&', a, b: this.condNot() }; } }
    condNot() {
      this.nls(); if (this.eof()) this.more(']]');
      if (this.res('!')) return { o: '!', a: this.condNot() };
      if (this.c === '(') { this.p++; const a = this.condOr(); this.nls(); if (this.c !== ')') this.bad(); this.p++; return a; }
      const m = /^-[a-zA-Z](?=\s)/.exec(this.s.slice(this.p)); if (m) { this.p += 2; this.blank(); return { o: m[0], a: this.word() }; }
      if (this.at(']]')) this.bad();
      const a = this.word(); this.nls();
      const b = /^(==|=~|=|!=|<|>|-(?:eq|ne|lt|le|gt|ge|nt|ot|ef)(?=\s))/.exec(this.s.slice(this.p)); if (!b) return { o: '-n', a };
      this.p += b[0].length; this.blank(); if (this.eof()) this.more(']]');
      const w = b[0] === '=~' ? { parts: this.parts((c) => /\s/.test(c), false) } : this.word(); return { o: b[0], a, b: w };
    }
  }
  G.Parser = Parser;
  G.parse = (s, o) => { const p = new Parser(s, o), t = p.seq(null); if (p.here.length) { if (!p.o.script) p.more('here'); p.s += '\n'; p.p = p.s.length - 1; p.newline(); } return t; };
  /* \n \t \\ \e \033 \x41 in printf, echo -e and $'...' */
  G.unesc = (t) => t.replace(/\\(0[0-7]{1,3}|[0-7]{1,3}|x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|.)/g, (m, c) => {
    if (/^[0-7]/.test(c)) return String.fromCharCode(parseInt(c, 8)); if (/^[xu]./.test(c)) return String.fromCharCode(parseInt(c.slice(1), 16));
    const e = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', v: '\v', '\\': '\\', "'": "'", '"': '"', '?': '?' }; return c in e ? e[c] : m;
  });

  /* ---- ! : taking words from the history (only for lines that are typed) ---- */
  const wordsOf = G.wordsOf = (l) => l.match(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|\\.|[^\s"'\\])+/g) || [];
  G.bang = (line, hist) => {
    let out = '', k = 0, changed = false, sq = false, dq = false, m;
    if ((m = /^\^([^^]+)\^([^^]*)\^?$/.exec(line))) { const l = hist[hist.length - 1] || ''; if (!l.includes(m[1])) return { err: ':s' + line + ': substitution failed' }; return { s: l.replace(m[1], m[2]), changed: true }; }
    while (k < line.length) {
      const c = line[k];
      if (c === '\\' && !sq) { out += c + (line[k + 1] || ''); k += 2; continue; }
      if (c === '#' && !sq && !dq && (k === 0 || /\s/.test(line[k - 1]))) { out += line.slice(k); break; }           // a comment (#!/bin/bash) is left alone
      if (c === "'" && !dq) { sq = !sq; out += c; k++; continue; }
      if (c === '"' && !sq) { dq = !dq; out += c; k++; continue; }
      if (c !== '!' || sq || line[k - 1] === '[' && line.indexOf(']', k) > 0 || line[k - 1] === '$' || line.slice(k - 2, k) === '${' || /^!(?:[\s=(]|$)/.test(line.slice(k)) || dq && line[k + 1] === '"') { out += c; k++; continue; }
      const r = line.slice(k); let got = null, last = hist[hist.length - 1];
      if ((m = /^!!/.exec(r))) got = last;
      else if ((m = /^!\$/.exec(r))) got = last == null ? null : wordsOf(last).pop() || '';
      else if ((m = /^!\^/.exec(r))) got = last == null ? null : wordsOf(last)[1] || '';
      else if ((m = /^!\*/.exec(r))) got = last == null ? null : wordsOf(last).slice(1).join(' ');
      else if ((m = /^!(-?\d+)/.exec(r))) { const n = +m[1]; got = n > 0 ? hist[n - 1] : hist[hist.length + n]; }
      else if ((m = /^!\?([^?\s]+)\??/.exec(r))) got = hist.slice().reverse().find((l) => l.includes(m[1]));
      else if ((m = /^!([^\s"'!;&|()<>]+)/.exec(r))) got = hist.slice().reverse().find((l) => l.startsWith(m[1]));
      if (!m) { out += c; k++; continue; }
      if (got == null) return { err: m[0] + ': event not found' };
      out += got; k += m[0].length; changed = true;
    }
    return { s: out, changed };
  };
})();
