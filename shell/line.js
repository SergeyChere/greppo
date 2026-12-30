/*
 * Greppo's computer, part 10: typing a line.
 *
 * What the keys do while a line is being typed: arrows, Ctrl+A, Ctrl+W, Ctrl+R, Tab ...
 * It knows only the text and the place of the cursor; whoever draws the line (the page,
 * a test) gives it a key and looks at the result.
 *   key(k) -> null, or {enter: text}, {eof}, {intr}, {stop}, {clear}, {freeze: true|false}, {list: [names]}
 */
(function () {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis).GSH;
  const word = (c) => c != null && /[\p{L}\p{N}_]/u.test(c);
  class Line {
    constructor(sys) { this.sys = sys; this.cut = ''; this.reset(); }
    reset() { this.text = ''; this.pos = 0; this.at = null; this.kept = ''; this.find = null; this.tabs = 0; this.undo = []; this.dot = null; this.chain = false; }
    get hist() { return this.sys.hist; }
    keep() { this.undo.push([this.text, this.pos]); if (this.undo.length > 200) this.undo.shift(); }
    set(t, p) { this.text = t; this.pos = p == null ? t.length : p; }
    /* cut out a..b; pieces cut one after the other stay together (Ctrl+W Ctrl+W Ctrl+Y brings both back) */
    kill(a, b) { if (a >= b) return; this.keep(); const s = this.text.slice(a, b); this.cut = this.chained ? (a < this.pos ? s + this.cut : this.cut + s) : s; this.text = this.text.slice(0, a) + this.text.slice(b); this.pos = a; this.chain = true; }
    left() { let p = this.pos; while (p > 0 && !word(this.text[p - 1])) p--; while (p > 0 && word(this.text[p - 1])) p--; return p; }
    right() { let p = this.pos; const n = this.text.length; while (p < n && !word(this.text[p])) p++; while (p < n && word(this.text[p])) p++; return p; }
    put(s) { this.keep(); this.text = this.text.slice(0, this.pos) + s + this.text.slice(this.pos); this.pos += s.length; }
    old(d) { const h = this.hist; let i = this.at == null ? h.length : this.at; if (d < 0 && i === 0 || d > 0 && i >= h.length) return; if (this.at == null) this.kept = this.text; i += d; this.at = i >= h.length ? null : i; this.set(this.at == null ? this.kept : h[i]); }
    /* Ctrl+R: the newest line of the history with these letters in it */
    look(from) { const f = this.find, h = this.hist; for (let i = Math.min(from, h.length - 1); i >= 0; i--) if (h[i].includes(f.t)) { f.i = i; f.bad = false; this.set(h[i], h[i].indexOf(f.t)); return; } f.bad = f.t !== ''; }
    /* what stands before the text while searching */
    get prompt() { return this.find ? `(${this.find.bad ? 'failed ' : ''}reverse-i-search)\`${this.find.t}': ` : null; }
    key(k, sh) {
      this.chained = this.chain; this.chain = false; const tabs = this.tabs; this.tabs = 0; const dot = this.dot; this.dot = null;
      if (this.find) {
        const f = this.find; if ([...k].length === 1) { f.t += k; this.look(f.i == null ? this.hist.length - 1 : f.i); return null; } if (k === 'Backspace') { f.t = f.t.slice(0, -1); this.look(this.hist.length - 1); return null; } if (k === 'Ctrl+R') { if (!f.t && this.lastFind) { f.t = this.lastFind; this.look(this.hist.length - 1); } else this.look((f.i == null ? this.hist.length : f.i) - 1); return null; }
        if (f.t) this.lastFind = f.t; this.find = null; if (k === 'Ctrl+G' || k === 'Ctrl+C') { this.set(f.was); return k === 'Ctrl+C' ? this.key(k, sh) : null; } if (k === 'Esc' || k === 'Tab') return null;
      }
      const t = this.text, p = this.pos;
      switch (k) {
        case 'Enter': { const l = this.text; this.reset(); return { enter: l }; }
        case 'Left': case 'Ctrl+B': this.pos = Math.max(0, p - 1); return null; case 'Right': case 'Ctrl+F': this.pos = Math.min(t.length, p + 1); return null; case 'Home': case 'Ctrl+A': this.pos = 0; return null; case 'End': case 'Ctrl+E': this.pos = t.length; return null;
        case 'Alt+B': case 'Ctrl+Left': case 'Alt+Left': this.pos = this.left(); return null; case 'Alt+F': case 'Ctrl+Right': case 'Alt+Right': this.pos = this.right(); return null;
        case 'Backspace': case 'Ctrl+H': if (p) { this.keep(); this.text = t.slice(0, p - 1) + t.slice(p); this.pos = p - 1; } return null; case 'Ctrl+D': if (t === '') return { eof: true }; /* falls through */ case 'Delete': if (p < t.length) { this.keep(); this.text = t.slice(0, p) + t.slice(p + 1); } return null;
        case 'Ctrl+W': { let a = p; while (a > 0 && /\s/.test(t[a - 1])) a--; while (a > 0 && !/\s/.test(t[a - 1])) a--; this.kill(a, p); return null; } case 'Alt+Backspace': this.kill(this.left(), p); return null; case 'Alt+D': this.kill(p, this.right()); return null; case 'Ctrl+U': this.kill(0, p); return null; case 'Ctrl+K': this.kill(p, t.length); return null; case 'Ctrl+Y': if (this.cut) this.put(this.cut); return null;
        case 'Ctrl+T': { if (t.length < 2 || !p) return null; this.keep(); const q = p === t.length ? p - 1 : p; this.set(t.slice(0, q - 1) + t[q] + t[q - 1] + t.slice(q + 1), q + 1); return null; } case 'Ctrl+_': case 'Ctrl+/': { const u = this.undo.pop(); if (u) [this.text, this.pos] = u; return null; }
        case 'Up': case 'Ctrl+P': this.old(-1); return null; case 'Down': case 'Ctrl+N': this.old(1); return null; case 'Ctrl+R': this.find = { t: '', i: null, was: t }; return null; case 'Ctrl+G': return null;
        case 'Alt+.': case 'Alt+_': { const h = this.hist, i = dot ? dot.i - 1 : h.length - 1; if (i < 0) { this.dot = dot; return null; } const w = G.wordsOf(h[i]), s = w[w.length - 1] || ''; if (dot) { this.text = t.slice(0, dot.p) + t.slice(p); this.pos = dot.p; } const a = this.pos; this.put(s); this.dot = { i, p: a }; return null; }
        case 'Ctrl+C': this.reset(); return { intr: true }; case 'Ctrl+Z': return { stop: true }; case 'Ctrl+L': return { clear: true }; case 'Ctrl+S': return { freeze: true }; case 'Ctrl+Q': return { freeze: false };
        case 'Tab': { const c = G.complete(sh, t.slice(0, p)); if (!c) return null; if (c.add) { this.put(c.add); return null; } this.tabs = tabs + 1; if (c.list.length < 2) return null; return tabs ? { list: c.list } : { bell: true }; }
      }
      if ([...k].length === 1) this.put(k); return null;
    }
  }
  G.Line = Line;

  /* Tab: what could the word before the cursor become? {add: the letters that are sure, list: all that fit} */
  G.complete = (sh, left) => {
    let start = 0, q = '', raw = ''; const cmds = ['|', '&', ';', '(', '\n', '`'];
    for (let i = 0; i < left.length; i++) { const c = left[i]; if (q) { if (c === q) q = ''; else raw += c; continue; } if (c === '\\') { raw += left[++i] || ''; continue; } if (c === '"' || c === "'") { q = c; continue; } if (/\s/.test(c) || cmds.includes(c) || c === '<' || c === '>') { start = i + 1; raw = ''; continue; } raw += c; }
    const before = left.slice(0, start).trimEnd(), first = before === '' || /(^|[|&;({`]|\$\(|\b(?:do|then|else|if|while|sudo|time|which|man|type|help|whatis)|!)$/.test(before) && !/[<>]$/.test(before), helpish = /\b(?:man|type|which|help|whatis)$/.test(before); let list = [], dir = '', base = raw, files = true;
    if (raw[0] === '$' && /^\$\w*$/.test(raw)) { list = Object.keys(sh.vars).filter((v) => v.startsWith(raw.slice(1))).map((v) => ['$' + v, ' ']); files = false; }
    else if (first && !raw.includes('/')) { const S = new Set([...Object.keys(sh.alias), ...Object.keys(sh.funcs), ...Object.keys(G.B).filter((b) => /^[a-z]/.test(b))]); if (sh.sys.disk === false) Object.keys(G.C).forEach((c) => S.add(c)); else String(sh.get('PATH') || '').split(':').forEach((d) => { const r = sh.walk(d || '.'); if (r.n && r.n.t === 'd') G.keys(r.n).forEach((n) => { if (r.n.ch[n].t !== 'd') S.add(n); }); }); list = raw === '' ? [] : [...S].filter((c) => c.startsWith(raw)).sort().map((c) => [c, ' ']); files = false; if (helpish && !list.length) files = false; }
    if (files) { const k = raw.lastIndexOf('/'); dir = raw.slice(0, k + 1); base = raw.slice(k + 1); const w = dir.replace(/^~([\w-]*)(?=\/)/, (m, u) => sh.home(u) || m), r = sh.walk(w === '' ? '.' : w), only = /^\s*(cd|rmdir|pushd)\b/.test(left.slice(0, start).split(/[|&;]/).pop()); if (/^~[\w-]*$/.test(raw)) list = sh.sys.users.filter((u) => ('~' + u.name).startsWith(raw)).map((u) => ['~' + u.name, '/']); else if (r.n && r.n.t === 'd' && sh.can(r.n, 4)) list = G.keys(r.n).filter((n) => n.startsWith(base) && (base[0] === '.' || n[0] !== '.')).map((n) => { const x = r.n.ch[n], t = x.t === 'l' ? sh.sys.walk(n, r.n, sh.user).n : x; return [n, t && t.t === 'd' ? '/' : ' ']; }).filter((x) => !only || x[1] === '/'); }
    if (!list.length) return null; let same = list[0][0]; for (const [n] of list) { let i = 0; while (i < same.length && same[i] === n[i]) i++; same = same.slice(0, i); }
    const mask = (s) => q ? s : s.replace(/[\s'"\\$&()*;<>?[\]`{|}!#]/g, (c, i, all) => c === '$' && all === s && s[0] === '$' && i === 0 ? c : '\\' + c), typed = files && !/^~[\w-]*$/.test(raw) ? base : raw, more = same.slice(typed.length), one = list.length === 1; const add = raw[0] === '$' && !files ? more : mask(more);
    return { add: add + (one ? (list[0][1] === '/' ? '/' : q + ' ') : ''), list: list.map((x) => x[0] + (x[1] === '/' ? '/' : '')) };
  };
})();
