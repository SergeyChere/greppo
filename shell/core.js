/*
 * Greppo's computer, part 1: the disk, the people, the clock.
 *
 * This folder is a whole little Linux that lives in the memory of the page. It
 * cannot reach a real file or start a real program, and nothing that is typed is
 * ever handed to eval. The files are loaded in this order (see index.html):
 *
 *   core.js    the disk (folders, files, links, rights), the people, the clock
 *   parse.js   reading a line: words, quotes and signs become a tree
 *   run.js     doing what the tree says: $names, stars, arrows, pipes, jobs, and
 *              the commands that belong to the shell itself (cd, export, read...)
 *   files.js   commands for files and folders
 *   text.js    commands for text
 *   lang.js    search patterns, sed, awk, bc
 *   system.js  people and rights, running programs, the computer, the help pages
 *   net.js     names, web pages, the other computer, the program shop, services
 *   apps.js    programs that fill the screen: less, nano, vim, top, tmux
 *
 * It knows nothing about lessons. The game around it is index.html.
 */
(function () {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis).GSH = {};
  /* a plain table without a prototype: a file or a variable called constructor is an ordinary name */
  const NP = G.NP = (o) => Object.assign(Object.create(null), o || {});
  G.skew = 0;                                   // the clock can be moved (tests)
  G.now = () => Date.now() + G.skew;
  G.UMASK = 0o022;

  /* ---- the disk ---------------------------------------------------------
     A name in a folder is a Node; what is behind it is its inode (i): the text, the
     rights, the owner, the time. A hard link is a second Node with the same inode.
     t: 'd' folder, 'f' file, 'l' link (to), 'c' device (dev). A file's text is kept
     as it is typed; `open` says that its last line has no end (echo -n). */
  class Node {
    constructor(t, name, mode) {
      this.t = t; this.name = name; this.parent = null; this.ch = null; this.to = null; this.dev = null;
      this.i = { c: '', o: false, mode, uid: 1000, gid: 1000, mt: G.now(), n: 1, big: null, gen: null };
    }
    get content() { return this.i.gen ? this.i.gen().replace(/\n$/, '') : this.i.c; }
    set content(v) { this.i.c = v; this.i.mt = G.now(); this.i.big = null; }
    get open() { return this.i.o; } set open(v) { this.i.o = !!v; }
    get mode() { return this.i.mode; } set mode(v) { this.i.mode = v; }
    get locked() { return !(this.i.mode & 0o200); }                     // the simple view of the quest: may it be changed?
    set locked(v) { this.i.mode = v ? this.i.mode & ~0o222 : this.i.mode | 0o200; }
    get uid() { return this.i.uid; } set uid(v) { this.i.uid = v; }
    get gid() { return this.i.gid; } set gid(v) { this.i.gid = v; }
    get mt() { return this.i.mt; } set mt(v) { this.i.mt = v; }
    /* the whole text, every line ended (unless the last one was left open on purpose) */
    get text() { const c = this.i.gen ? this.i.gen() : this.i.c; return c === '' || this.i.o || c.endsWith('\n') ? c : c + '\n'; }
    set text(t) { this.i.c = t; this.i.o = t !== '' && !t.endsWith('\n'); this.i.mt = G.now(); this.i.big = null; }
    /* a program or a picture only pretends to be big: big is the size it shows */
    get size() { return this.t === 'd' ? 4096 : this.t === 'l' ? bytes(this.to) : this.t === 'c' ? 0 : this.i.big != null ? this.i.big : (G.weigh || bytes)(this.text); }
  }
  function bytes(s) { let n = 0; for (let k = 0; k < s.length; k++) { const c = s.charCodeAt(k); n += c < 128 ? 1 : c < 2048 ? 2 : (c >= 0xd800 && c < 0xe000) ? 2 : 3; } return n; }
  G.bytes = bytes; G.Node = Node;
  const D = G.D = (name, ch, mode) => { const n = new Node('d', name, mode == null ? 0o777 & ~G.UMASK : mode); n.ch = NP(ch); for (const k in n.ch) n.ch[k].parent = n; return n; };
  const F = G.F = (name, text, mode) => { const n = new Node('f', name, mode == null ? 0o666 & ~G.UMASK : mode); n.i.c = text || ''; return n; };
  G.L = (name, to) => { const n = new Node('l', name, 0o777); n.to = to; return n; };
  G.keys = (d) => Object.keys(d.ch).sort();
  const put = G.put = (dir, node) => { node.parent = dir; dir.ch[node.name] = node; dir.i.mt = G.now(); return node; };
  G.unlink = (n) => { if (n.parent) { delete n.parent.ch[n.name]; n.parent.i.mt = G.now(); } if (n.i.n > 1) n.i.n--; };
  /* true when node n is x itself or one of the folders above x */
  G.holds = (n, x) => { for (let c = x; c; c = c.parent) if (c === n) return true; return false; };
  G.abspath = (n) => { const p = []; for (let c = n; c && c.parent; c = c.parent) p.unshift(c.name); return '/' + p.join('/'); };
  /* a copy of a node (a folder with everything in it) */
  G.clone = (n, name) => {
    const c = new Node(n.t, name == null ? n.name : name, n.mode);
    c.to = n.to; c.dev = n.dev; c.i.c = n.i.gen ? n.i.gen() : n.i.c; c.i.o = n.i.o; c.i.big = n.i.big;
    if (n.t === 'd') { c.ch = NP(); for (const k of G.keys(n)) put(c, G.clone(n.ch[k])); }
    return c;
  };
  /* Try something out: f runs on a copy of the whole disk (hard links stay hard links), and then the real disk is
     back, as if nothing had happened. So a check may run the player's script and look what it does. */
  G.apart = (sys, sh, f) => {
    const real = [sys.root, sys.home, sh.cwd], I = new Map(), N = new Map();
    const twin = (n) => {
      const c = Object.create(Node.prototype); if (!I.has(n.i)) I.set(n.i, Object.assign({}, n.i));
      Object.assign(c, n, { i: I.get(n.i), parent: null }); N.set(n, c);
      if (n.ch) { c.ch = NP(); for (const k in n.ch) { const x = c.ch[k] = twin(n.ch[k]); x.parent = c; } }
      return c;
    };
    sys.root = twin(real[0]); if (real[1]) sys.home = N.get(real[1]) || sys.root; sh.cwd = N.get(real[2]) || sys.home || sys.root;
    try { return f(); } finally { [sys.root, sys.home, sh.cwd] = real; }
  };

  const E = G.E = { no: 'No such file or directory', dir: 'Is a directory', notdir: 'Not a directory', perm: 'Permission denied', op: 'Operation not permitted', is: 'File exists', loop: 'Too many levels of symbolic links', full: 'Directory not empty', ro: 'Read-only file system', busy: 'Device or resource busy' };

  /* ---- the computer ----------------------------------------------------- */
  class Sys {
    constructor(o) {
      this.host = o.host || 'greppo';
      this.root = D('', {}, 0o755); this.root.uid = this.root.gid = 0;
      this.users = [{ name: 'root', uid: 0, gid: 0, home: '/root', full: 'root', shell: '/bin/bash' }];
      this.groups = [{ name: 'root', gid: 0, who: [] }];
      this.boot = G.now() - 1000 * (3 * 3600 + 25 * 60);
      this.tasks = []; this.pid = 2300; this.daemons = []; this.hist = [];
      this.vars = NP();
    }
    user(x) { return this.users.find((u) => u.name === x || String(u.uid) === String(x)) || null; }
    group(x) { return this.groups.find((g) => g.name === x || String(g.gid) === String(x)) || null; }
    uname(uid) { const u = this.users.find((v) => v.uid === uid); return u ? u.name : String(uid); }
    gname(gid) { const g = this.groups.find((v) => v.gid === gid); return g ? g.name : String(gid); }
    groupsOf(u) { const out = [this.gname(u.gid)]; this.groups.forEach((g) => { if (g.who.includes(u.name) && !out.includes(g.name)) out.push(g.name); }); return out; }
    addGroup(name, gid) { const g = { name, gid: gid == null ? Math.max(999, ...this.groups.filter((x) => x.gid < 60000).map((x) => x.gid)) + 1 : gid, who: [] }; this.groups.push(g); return g; }
    addUser(name, o) {
      o = o || {}; const uid = o.uid == null ? Math.max(999, ...this.users.filter((x) => x.uid < 60000).map((x) => x.uid)) + 1 : o.uid;
      const g = this.group(o.group || name) || this.addGroup(o.group || name, o.gid == null ? uid : o.gid);
      const u = { name, uid, gid: g.gid, home: o.home || '/home/' + name, full: o.full || '', shell: o.shell || '/bin/bash' };
      this.users.push(u); return u;
    }
    /* may user u do this (4 read, 2 write, 1 run / go in)? root may do everything */
    can(u, n, bit) {
      if (u.uid === 0) return bit !== 1 || n.t === 'd' || !!(n.mode & 0o111);
      const m = n.mode, g = this.gname(n.gid);
      return !!((n.uid === u.uid ? m >> 6 : this.groupsOf(u).includes(g) ? m >> 3 : m) & bit);
    }
    /* Walk along a path from folder cwd. {n: what is there (or null), dir: the folder it is or would be in, name, err}
       o.stay: do not follow a link at the very end. u: who is walking (rights to go in count), without u nobody asks. */
    walk(path, cwd, u, o) {
      o = o || {}; let cur = path[0] === '/' ? this.root : cwd, hops = 0;
      const q = path.split('/').filter((x) => x), tail = /\/$/.test(path) && q.length;
      let dir = cur.parent || cur, name = cur.name;
      if (path === '') return { n: null, dir: cwd, name: '', err: E.no };
      while (q.length) {
        const p = q.shift();
        if (cur.t !== 'd') return { n: null, dir: null, name: p, err: E.notdir };
        if (u && !this.can(u, cur, 1)) return { n: null, dir: null, name: p, err: E.perm };
        if (p === '.') { dir = cur.parent || cur; name = cur.name; continue; }
        if (p === '..') { cur = cur.parent || cur; dir = cur.parent || cur; name = cur.name; continue; }
        const x = cur.ch[p];
        dir = cur; name = p;
        if (!x) return { n: null, dir: q.length ? null : cur, name: p, err: E.no };
        if (x.t === 'l' && (q.length || tail || !o.stay)) {
          if (++hops > 20) return { n: null, dir: null, name: p, err: E.loop };
          if (x.to[0] === '/') cur = this.root;
          q.unshift(...x.to.split('/').filter((y) => y));
          if (!q.length) { cur = this.root; }
          continue;
        }
        cur = x;
      }
      if (tail && cur.t !== 'd') return { n: null, dir: null, name, err: E.notdir };
      return { n: cur, dir, name, err: null };
    }
    at(path) { return this.walk(path, this.root, null).n; }
    /* make a folder and all the folders on the way */
    mkdirp(path, own) {
      let cur = this.root;
      for (const p of path.split('/').filter((x) => x)) {
        let x = cur.ch[p];
        if (x && x.t === 'l') x = this.walk(G.abspath(cur) + '/' + p, this.root).n;
        if (!x) { x = put(cur, D(p, {})); x.uid = own ? own.uid : 0; x.gid = own ? own.gid : 0; }
        if (x.t !== 'd') return null;
        cur = x;
      }
      return cur;
    }
    write(path, text, own, mode) {
      const k = path.lastIndexOf('/'), d = this.mkdirp(path.slice(0, k), own), name = path.slice(k + 1);
      let n = d.ch[name];
      if (!n || n.t !== 'f') { n = put(d, F(name, '')); n.uid = own ? own.uid : 0; n.gid = own ? own.gid : 0; }
      n.text = text; if (mode != null) n.mode = mode; return n;
    }
  }
  G.Sys = Sys;

  /* ---- a system disk: what ls / shows, and the files people really look into ---- */
  /* a program is a small file that only names it; the ones of the shop are not there yet */
  const SBIN = /^(add|del)(user|group)$|^(user|group)(add|del|mod)$|^(shutdown|reboot|poweroff|halt|service|gpasswd)$/, SHOP = /^(sl|cowsay|cowthink|fortune|figlet|htop)$/;
  G.elf = (sys, path, name) => { const n = sys.write(path, '\u007fELF ' + name + '\n', { uid: 0, gid: 0 }, 0o755); let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 9973; n.i.big = { bash: 1446024, vim: 4132584, python3: 8021824, ls: 142312, cat: 39384 }[name] || 14648 + h * 17; return n; };
  G.install = (sys) => {
    const R = sys.root, own0 = { uid: 0, gid: 0 }, dir = (p, m) => { const d = sys.mkdirp(p); if (m != null) d.mode = m; return d; };
    ['boot', 'dev', 'etc', 'home', 'media', 'mnt', 'opt', 'proc', 'root', 'run', 'srv', 'sys', 'tmp', 'usr/bin', 'usr/sbin', 'usr/lib', 'usr/games', 'usr/local/bin', 'usr/local/sbin', 'usr/share/doc', 'usr/share/man/man1', 'usr/share/dict', 'var/log/apt', 'var/tmp', 'var/lib', 'var/cache', 'var/www/html', 'var/spool/cron', 'etc/apt/sources.list.d', 'etc/ssh', 'etc/cron.d', 'etc/systemd/system', 'boot/grub', 'dev/pts', 'usr/lib64', 'usr/lib/systemd/system'].forEach((p) => dir('/' + p));
    ['bin', 'sbin', 'lib', 'lib64'].forEach((n) => { const l = put(R, G.L(n, 'usr/' + n)); l.uid = l.gid = 0; });
    dir('/root', 0o700); dir('/tmp', 0o1777); dir('/var/tmp', 0o1777); dir('/proc', 0o555); dir('/sys', 0o555);
    const dev = (n, kind, mode) => { const x = new Node('c', n, mode == null ? 0o666 : mode); x.dev = kind; x.uid = x.gid = 0; put(sys.at('/dev'), x); };
    dev('null', 'null'); dev('zero', 'zero'); dev('urandom', 'random'); dev('random', 'random'); dev('tty', 'tty'); dev('full', 'full');
    dev('sda', 'disk', 0o660); dev('sda1', 'disk', 0o660); dev('sdb', 'disk', 0o660); dev('sdb1', 'disk', 0o660);
    ['stdin', 'stdout', 'stderr'].forEach((n) => dev(n, n));
    const w = (p, t, m) => sys.write(p, t, own0, m), gen = (p, f, m) => { const n = w(p, '', m == null ? 0o444 : m); n.i.gen = f; if (/^\/proc/.test(p)) n.i.big = 0; return n; };
    gen('/etc/hostname', () => sys.host + '\n', 0o644);
    w('/etc/hosts', `127.0.0.1\tlocalhost\n127.0.1.1\t${sys.host}\n`);
    w('/etc/os-release', 'PRETTY_NAME="Ubuntu 24.04 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nVERSION="24.04 LTS (Noble Numbat)"\nID=ubuntu\nID_LIKE=debian\nHOME_URL="https://www.ubuntu.com/"\n');
    w('/etc/issue', 'Ubuntu 24.04 LTS \\n \\l\n'); w('/etc/shells', '# /etc/shells: valid login shells\n/bin/sh\n/bin/bash\n/usr/bin/bash\n');
    w('/etc/resolv.conf', 'nameserver 127.0.0.53\noptions edns0 trust-ad\nsearch .\n'); w('/etc/timezone', 'Etc/UTC\n');
    w('/etc/fstab', '# <file system> <mount point> <type> <options> <dump> <pass>\n/dev/sda1 / ext4 errors=remount-ro 0 1\n');
    w('/etc/crontab', '# m h dom mon dow user command\n17 * * * * root cd / && run-parts --report /etc/cron.hourly\n');
    w('/etc/apt/sources.list', 'deb http://archive.ubuntu.com/ubuntu noble main universe\n'); w('/etc/ssh/sshd_config', 'Port 22\nPasswordAuthentication yes\n');
    w('/etc/bash.bashrc', '# System-wide .bashrc file for interactive bash(1) shells.\n'); w('/etc/profile', '# /etc/profile: system-wide .profile file for the Bourne shell\n');
    ['adduser', 'ca-certificates', 'deluser', 'gai', 'host', 'ld.so', 'logrotate', 'mke2fs', 'nsswitch', 'sudo', 'sysctl', 'ucf', 'updatedb'].forEach((n) => w(`/etc/${n}.conf`, `# ${n}.conf\n`)); ['system', 'user', 'journald', 'logind', 'sleep'].forEach((n) => w(`/etc/systemd/${n}.conf`, `# ${n}.conf\n`));
    w('/etc/polkit-1/rules.d/50-default.rules', '// who may do what\n'); dir('/etc/polkit-1/rules.d', 0o700); w('/etc/cups/ssl/server.key', 'secret\n', 0o600); dir('/etc/cups/ssl', 0o700); w('/etc/cups/cups-files.conf', '# cups\n'); w('/etc/ssl/certs/ca.pem', 'certificate\n'); dir('/etc/ssl/private', 0o710); dir('/lost+found', 0o700);
    'adduser apt base-files bash bc bzip2 coreutils cron curl dash debianutils diffutils dpkg file findutils gawk grep gzip hostname less libc6 login mount nano openssh-client passwd perl procps python3 rsync sed sudo systemd tar tmux tree tzdata unzip util-linux vim wget zip'.split(' ').forEach((n) => w(`/usr/share/doc/${n}/copyright`, `${n} is free software.\n`));
    w('/etc/sudoers', 'root ALL=(ALL:ALL) ALL\n%sudo ALL=(ALL:ALL) ALL\n', 0o440);
    gen('/etc/passwd', () => sys.users.map((u) => `${u.name}:x:${u.uid}:${u.gid}:${u.full}:${u.home}:${u.shell}\n`).join(''), 0o644);
    gen('/etc/group', () => sys.groups.map((g) => `${g.name}:x:${g.gid}:${g.who.join(',')}\n`).join(''), 0o644);
    gen('/etc/shadow', () => sys.users.map((u) => `${u.name}:${u.uid === 0 || u.uid >= 1000 && u.uid < 60000 ? '$y$j9T$' + u.name + '...' : '*'}:20450:0:99999:7:::\n`).join(''), 0o640);
    gen('/proc/meminfo', () => 'MemTotal:        8029464 kB\nMemFree:         3521888 kB\nMemAvailable:    5880244 kB\nBuffers:          188044 kB\nCached:          2214832 kB\nActive:          1983120 kB\nInactive:        1420264 kB\nDirty:               120 kB\nSwapTotal:       2097148 kB\nSwapFree:        2097148 kB\nShmem:             98304 kB\nHugePages_Total:       0\n');
    gen('/proc/cpuinfo', () => [0, 1, 2, 3].map((k) => `processor\t: ${k}\nvendor_id\t: GreppoCPU\nmodel name\t: Greppo Core G4 @ 2.40GHz\ncpu MHz\t\t: 2400.000\ncache size\t: 6144 KB\ncpu cores\t: 4\n`).join('\n'));
    gen('/proc/uptime', () => { const s = (G.now() - sys.boot) / 1000; return `${s.toFixed(2)} ${(s * 3.7).toFixed(2)}\n`; });
    gen('/proc/version', () => 'Linux version 6.8.0-31-generic (buildd@lcy02) (x86_64-linux-gnu-gcc-13) #31-Ubuntu SMP PREEMPT_DYNAMIC\n');
    gen('/proc/loadavg', () => '0.08 0.03 0.01 1/312 ' + sys.pid + '\n');
    w('/boot/vmlinuz-6.8.0-31-generic', '\u007fkernel\n', 0o600); w('/boot/grub/grub.cfg', '# grub\n', 0o600);
    w('/usr/share/dict/words', 'apple\nbanana\ncat\ncave\ncherry\ncomputer\ndog\ndragon\nforest\ngreppo\nisland\nlinux\nmoon\nrobot\nstar\nsun\nterminal\ntreasure\nwizard\nzoo\n');
    [['/usr/lib/libreoffice/program/libmergedlo.so', 144], ['/usr/lib/firmware/wifi.bin', 62], ['/usr/lib/python3/dist-packages/numbers.so', 21], ['/usr/share/fonts/noto.ttf', 24], ['/usr/share/icons/all.cache', 38], ['/var/cache/apt/pkgcache.bin', 47], ['/boot/initrd.img-6.8.0-31-generic', 71]].forEach(([q, mb]) => { w(q, 'data\n').i.big = mb * 1048576; });
    w('/var/www/html/index.html', '<h1>It works!</h1>\n');
    const day = new Date(sys.boot), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], p2 = (x) => String(x).padStart(2, '0');
    sys.log = (who, msg, t) => { const d = new Date(t == null ? G.now() : t); const line = `${M[d.getMonth()]} ${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${sys.host} ${who}: ${msg}\n`; const f = sys.at('/var/log/syslog'); f.i.c += line; f.i.mt = G.now(); return line; };
    w('/var/log/syslog', '', 0o640); w('/var/log/auth.log', '', 0o640); w('/var/log/dpkg.log', ''); w('/var/log/alternatives.log', ''); w('/var/log/kern.log', 'kernel: Linux version 6.8.0-31-generic\n', 0o640); w('/var/log/wtmp', ''); w('/var/log/lastlog', ''); w('/var/log/apt/history.log', '');
    sys.at('/var/log/syslog').gid = (sys.group('adm') || sys.addGroup('adm', 4)).gid; sys.at('/var/log/auth.log').gid = 4;
    [['systemd[1]', 'Starting up Ubuntu 24.04 LTS.'], ['kernel', 'Linux version 6.8.0-31-generic'], ['kernel', 'Memory: 8029464K available'], ['systemd[1]', 'Started cron.service - Regular background program processing daemon.'], ['cron[412]', '(CRON) INFO (pidfile fd = 3)'], ['systemd[1]', 'Started ssh.service - OpenBSD Secure Shell server.'], ['sshd[530]', 'Server listening on 0.0.0.0 port 22.'], ['NetworkManager[388]', 'device (wlan0): state change: activated'], ['systemd[1]', 'Reached target graphical.target - Graphical Interface.'], ['cron[688]', '(root) CMD (cd / && run-parts --report /etc/cron.hourly)']].forEach((x, k) => sys.log(x[0], x[1], +day + k * 2300 + (k > 8 ? 1200000 : 0)));
    Object.keys(G.C).concat('echo', 'printf', 'test', '[', 'pwd', 'kill', 'true', 'false').filter((c) => !SHOP.test(c)).forEach((c) => G.elf(sys, (SBIN.test(c) ? '/usr/sbin/' : '/usr/bin/') + c, c));
    (sys.pkgs = sys.pkgs || NP());
  };
})();
