# Architecture

Content split from engine. The engine never grows with the amount of course
material — adding levels/lessons/tasks is editing data only.

## content/ — the source data (JSON)
Authored content lives in:
- `content/meta.json` — version, stageNames, wordPool, knowledge, roadmap,
  review, `sandbox` (the numbers of the Sandbox clock), and `levelOrder`
- `content/levels/<id>.json` — one level each: its lessons and, if it has any,
  its challenges
- `content/blocks/<id>.json` — one block each: the course beside the quest, from
  the first step to scripts (lessons with their explanations, and challenges at
  the end of every block)
- `content/articles.json` — mini-articles shown before a lesson (and by `man`),
  keyed by lesson id
- `content/tips.json` — what Greppo suggests after a free-play command in the
  Sandbox, keyed by command
- `content/quiz.json` — what Greppo asks there: questions about the commands of
  the quest
- `content/projects/<id>.json` — one Sandbox project each (found automatically)
- `content/puzzle.json` — the reward picture (pixel art: a palette and rows of
  its letters) and how it is cut into pieces
- `content/scene.json` — the cave: pixel sprites, what a file looks like, the
  hero's look at every pet stage, the cave colours of every level and which
  action each command plays
- `content/map.json` — the world map: a pixel picture, a place for every level,
  the land that each level lifts the fog from, the trail between the places
- `content/font.json` — the pixel letters the certificate is set in

`tools/build-content.mjs` (`npm run build`) assembles them into `content.js`.
`content.js` is committed so the static site needs no build to serve, but it is
generated — edit the sources, not `content.js`.

## content.js — the generated registry (`window.GREPPO`)
Plain data, no functions. Loaded by a plain `<script>` (no network), so it works
opened from disk, on GitHub Pages and inside the artifact:
- `version`
- `stageNames` — pet evolution names; length must be `levels.length + 1`
  (egg + one stage per level + MEGA)
- `wordPool` — 5-letter secret words; a random one is assigned per level per run
- `knowledge` — `{cmd, sum}` list; the in-game `help` and Tab-completion read it
- `roadmap` — the 12 regions of the world. Each region has `{n, title, teach,
  status}`; a `ready` region also has `levelIds:[...]` pointing at the levels
  that implement it. `soon` regions are shown under "coming soon". The map
  tells what a region teaches when one of its places is chosen.
- `review` — one canonical recall question per command (spaced repetition);
  checkpoints resurface a few of these for commands the player needed a hint on
- `articles` — mini-articles by lesson id: `{title, intro, pics?,
  examples?:[{cmd, desc}], tip, topics?}`; `intro` is a text or a list of short
  paragraphs, `pics` are pictures of what a command does to a file. The
  builder moves the explanations of the blocks in here, too
- `tips` — free-play tips by command: `[{say, try?, from?}]` (`pipe`, `set`
  and `_` are the keys for any pipe, `name=value` and the fallback)
- `projects[]` — Sandbox projects, sorted by the level that unlocks them (see
  "Sandbox projects" below)
- `sandbox` — `{minutes, most, earn, ask, again, owe}`, the numbers of the Sandbox
  clock, and `quiz[]` — its questions (see "The Sandbox clock" below)
- `puzzle` — `{title, caption, cols, rows, cells, w, h, art}`; `art` is the
  inner SVG markup of the picture (the builder makes it from the pixel rows:
  every run of pixels is a stroke one pixel thick), `cells[i]` is the board
  cell won by level `i`
- `scene` — `{palette, sprites, acts, things, stages, biomes, sandbox}`, the
  data of the cave (see "The cave" below)
- `map` — `{title, caption, w, h, cell, frame, fog, palette, places, trail,
  sprites, lands, art}`, the picture behind the Map button (see "The world
  map" below)
- `font` — `{w, h, glyphs}`: capital letters, digits and signs, 5 × 7 dots each
- `levels[]` → `lessons[]` → `tasks[]`, each with a stable `id`; a level may
  also have `challenges[]`
- `blocks[]` → `lessons[]` → `tasks[]`, and `challenges[]` (see "Blocks and
  challenges" below)

Task shapes:
- teach  — `{id, show:"the goal, in words", cmd, check}`
- recall — `{id, ask:"question or goal", cmd, check}`
- several commands — `{id, ask, cmds:[…], check}`: any way that ends right counts
- question — `{id, ask, choose:["the right answer", ["a wrong one", "why it is
  wrong"], …], why, try:["commands that show the answer"]}`: no command is
  asked for, the game shuffles the answers
- any of them may carry `start` (files put in place when the step begins),
  `why` (said when it is done), `hint` (the first hint, in words), `guard`
  (noclobber on or off when it begins) and `type` (the lines typed after
  `cat > file`)
- teach and recall may carry `alts:[{...}, ...]` — equivalent variants (same shape). The
  engine shows the base task or a random variant on each play, so repeats and
  practice feel fresh. The `id` is shared across variants.
- a step of a **block** may also carry `keys` (what to press, like `Ctrl+R`),
  `caps` (the keys shown as tiles), `line` (what already stands in the row),
  `hist` (commands "typed before"), `pre` (lines the shell runs unseen when the
  step begins), `at` (the folder to stand in), `fresh` (a new computer first) and
  `tiles`; `{you}` in any text is the player's name

A lesson with `letters:[]` teaches but awards no secret-word letter (an
interlude, e.g. the absolute-vs-relative-path lesson).

Declarative `check` vocabulary (compiled by the engine). All paths may use
`~ .. .`:
- `ran`, `ranArg`, `cd`, `cdHome`, `cwd`, `cat`, `exists`, `isFile`, `isDir`,
  `gone`, `fileHas`, `out`, `argHas`
- `typed` — the raw typed line contains all the given pieces (used for pipe and
  `$variable` lessons, where the exact line matters)
- `setVar` — a variable of that name was created (`name=value`)
- `varHas` — a variable exists and its value contains text
- `hasDirs:[path,n]`, `hasFiles:[path,n]` — the folder holds at least `n`
  folders / files; `lines:[path,n]` — the file has at least `n` lines (these
  make open "invent your own" steps possible)
- `locked:path` — the file is locked (`chmod -w`); `procGone:pid` — that
  program is no longer running
- `files:{…}` — these files are exactly like this (the same list of files that
  a `start` and the end of a challenge use: `wrongWith`, `putFiles`)
- `prints:[lines]` — the last command printed exactly these lines on the screen
  (what an arrow sent into a file does not count); `has:[pieces]`,
  `lacks:[pieces]` — these pieces are / are not in it
- `used:[pieces]` — one line typed during this step has all these pieces
- `guard:true|false` — noclobber is on / off
- `and`, `or` — combine

Only in blocks, where the real terminal can be asked much more:
- `seen` — these pieces are in what any line of this step printed; `like:"command"` — the screen
  shows what this command prints now (any way to get there counts)
- `code:0` / `code:"bad"` — how the last command ended
- `var:{name:value}` (`false`: there is no such variable), `mode:{path:"644"}`,
  `owner:{path:"user:group"}`, `link:{path:target}`, `count:{path:lines}`,
  `fileLacks:[path,text]`
- `did` — what happened inside a program or with the keys, in this order:
  `"less:end"`, `"nano:wrote:story.txt"`, `"key:Ctrl+C"`
- `presses:n` — no more than n key presses since the start (a tile counts as one)
- `test:"line of shell"` — must come out true; for what cannot be said otherwise. It
  runs on a copy of the whole disk (`G.apart`) and leaves nothing behind, so it may
  try the player's own script out: `[ "$(bash sum.sh 3 4)" = 7 ]`
- a path may begin with `/`, and with `lab:` for the other computer

## shell/ — the real terminal (`window.GSH`)
The quest teaches with a few friendly commands that live in `index.html`. The
blocks go further than any handful of imitations could, so they play on a whole
little Linux: words, files, rights, programs, pipes and scripts behave there as in
bash on Ubuntu. It is written in plain JavaScript, knows nothing about the page,
and runs the same in Node (that is how it is tested against real bash).

- `core.js` — the disk: nodes (`D`, `F`, links, devices, inodes, rights, owners,
  times), `walk`, users, and `G.install`: every program is a file in `/usr/bin`
- `parse.js` — a line becomes a tree: quotes, `$…`, `{a,b}`, redirections,
  `<<EOF`, `if`, `for`, `while`, `case`, functions, arithmetic
- `run.js` — tasks, pipes, signals, jobs, the shell itself with its own commands
  (`cd`, `read`, `set`, `trap` …), and `Term`, the window that hands lines and keys
  to whoever is waiting for them
- `files.js`, `text.js`, `lang.js` — `ls cp find tar …`, `grep sort cut tr …`,
  `sed`, `awk`, `bc`, and the patterns they share
- `system.js`, `net.js` — users and `sudo`, `ps` and `kill`, `date`, `man` and
  `help`, packages, services, and a pretend network with a second computer, `lab`
- `apps.js` — the programs that fill the screen: `less`, `nano`, `vim`, `top`,
  `watch`, `tmux`; they give lines to draw and take keys, and say which keys make
  sense now (the tiles of a phone). While one of them is open on a phone, the cave
  steps aside (`body.inapp`): the program needs the room
- `line.js` — what the keys do while a line is typed: `Ctrl+A`, `Ctrl+R`, Tab …

Every command is a generator: it stops wherever it waits (for a line, a key, a
clock, a pipe) and after a few milliseconds of work, so `while true` never holds up
the page and `Ctrl+C` always works. Nothing outside the virtual disk can be reached:
there is no `eval`, no network and no storage in `shell/`, and a test looks for them.

`index.html` joins it to the game (the `rt*` functions, "The real terminal"):
`rtStart` opens a terminal on a new computer that has the files of the quest in its
home folder, `rtWrite` and `rtScreen` draw what programs print, `rtEnter`/`rtKey` hand
over what is typed, and after every line `rtDone` writes down what happened in the
same form as the old commands do (`st`), so that the steps, the talk about a mistake
and the cave work as in the quest. `rt` is null in the quest, its challenges and the
Sandbox: nothing has changed there. A command that only the real terminal has says so
there and points to Practice.

## index.html — the engine
Modules (functions/sections inside one file):
- **virtual file system** — `seed`, `resolve`, `norm`, `fromAbs`, …; nodes carry
  an optional `locked` flag used by `chmod`. Folder contents and every table
  that is looked up by a typed word (commands, variables, pages) are
  prototype-less objects (`NP`), so `constructor` or `toString` are ordinary
  names for a child's folder, and no typed word can match by accident.
- **two worlds** — `QW` is the quest world, seeded fresh every session so that
  lessons always start from known files. `SW` is the player's own Sandbox world:
  it is created on the first visit, saved after every sandbox command
  (`localStorage` key `greppo_sandbox_v1`, `serNode`/`deNode`, size-capped) and
  survives reloads. `useWorld()` swaps the active `root/home/cwd/vars`;
  `setMode()` switches between them. Nothing made in one world shows up in the
  other. `rm`/`mv` refuse to remove or move the home folder or the folder the
  player is standing in. What else belongs to the Sandbox (the folder he is in,
  the screen, a game…) is its **desk**, see "The Sandbox waits as it was left".
- **command engine** (`exec`): `pwd ls cd cat tree mkdir touch echo cp mv rm
  find grep head tail wc sort uniq rev tr cut nl whoami date cal history chmod
  id du df stat ps kill top env which ping curl run repeat man printf set`,
  plus:
  - **reading a line** (`shRead`) — a typed line is taken apart into words and
    signs the way a shell does it: `"…"` and `'…'` hold words together, a
    backslash makes the next letter an ordinary one, `$name` becomes its value
    (not inside `'…'`), `>` `>>` `>|` and `|` are signs of their own with or
    without blanks around them. A quote without a partner is an ordinary letter
    (`echo it's me`)
  - **arrows** — see "The arrows" below
  - wildcards (`*`), `ls -a` (hidden), `ls -l` (long listing with the lock
    flag), several files after `cat`, `head`/`tail` with `-n 2`, `-2` and
    `tail -n +3` (five lines if nothing is said)
  - **pipes** — `cmd | cmd | …` sends what the first command prints through text
    filters (`sort uniq head tail wc grep rev tr nl cut`); a pipe may end in an
    arrow. A word in it that is no command, or a file that is not there, is told
    as anywhere else, and nothing is written
  - **variables** — `name=value` assignment and `$name` / `${name}` / `$USER`
    expansion
  - `run`/`bash FILE` runs a saved script line by line (guarded so it doesn't
    auto-advance lesson steps); `repeat N cmd` repeats a command
  - commands run only in the virtual world; there is no real shell and no `eval`
- **content adapter** — `compileCheck`, `buildOne`/`buildTask` (compiles base +
  `alts`), `buildLevels`, `buildLesson`/`buildChallenge` (blocks and
  challenges), `buildReview`, `buildHelp`, `validateContent`, and `CMD_LEVEL`
  (which level first teaches each command; a command that only a block teaches,
  like `printf`, is earned when the block opens)
- **lessons runtime** — checklist, learn→recall, checkpoints, letters, secret
  word. Every lesson starts the player at home (`~`) so relative paths always
  work. Task text states the **goal** and highlights the data to type
  (`hiData`; in blocks `dataWords` picks them out of loops, quotes and variables);
  the command itself comes from the **Hint** button in two steps
  (1: which command and what it does, 2: the full command). `maskText` is only
  a safety net for a text that still spells out its command — the validator
  rejects such texts.
- **learning aids** — `man <command|topic>` re-opens the mini-article of the
  lesson that taught it (`manIndex`; locked until that level is reached);
  `suggest()` explains a mistyped command (typo, CAPITALS, a missing space, a
  file or folder name typed as a command) and only ever suggests commands the
  player has earned; `taskMiss()` answers a near miss ("Almost!" for the right
  command with the wrong name, a pointer when it was typed in the wrong folder,
  a one-time nudge towards Hint); `arrowTalk()` explains the two mistakes that
  everybody makes with arrows (see "The arrows" below). `tryBad`/`stepHard` note a
  step that was hard, so that it comes again in the Sandbox (see "What goes wrong").
- **questions with answers** (`pickTask`, `pickAnswer`, `answersHTML`) — a step
  may be a question. Its answers are buttons under it (tiles on a phone); the
  number or the text of an answer may be typed as well. Everything else that is
  typed is an ordinary command: trying it out is the best way to find the
  answer, but only an answer finishes the step. A wrong one is crossed out, says
  why it is wrong and which commands would show it.
- **blocks and challenges** (`blk*`, `ch*`, `tr*` functions, `PACKS`) — small
  courses beside the quest, and wishes that can be reached in many ways (see
  "Blocks and challenges" below).
- **pet/evolution**, story intro + original chiptune, Matrix transitions (a
  generic transition is used for levels beyond the hand-written story)
- **the cave** (`sc*` functions) — a pixel-art picture of the folder the player
  is standing in, with Greppo as the hero. It is shown where the ASCII pet used
  to be and is only a *view* of the virtual file system (see "The cave" below).
- **sandbox mode** — the player's own saved world, plus easter eggs and
  mini-games (tic-tac-toe, battleship, sudoku). Commands are gated by progress:
  a command the player hasn't reached is refused with a friendly "earn it in
  the quest" message (`cmdLearned` / `CMD_LEVEL`), and `help` marks locked
  commands.
- **free-play tips** (`sandboxTip`) — after a free-play command in the
  Sandbox Greppo suggests one next thing to try. A tip is offered only when
  every command in its `try` is already earned (`cmdLearned`, and `SYM_LEVEL`
  for pipes, the star and `$variables`), and `{file}` / `{dir}` / `{var}` are
  filled with what the child just typed — so the idea is about *their* file.
  A failed or still-locked command gets no tip. Every fifth command is the
  reminder that the quest is waiting, and every fourth the reminder of a command
  that was learned but is hardly ever used (`useTip`).
- **the Sandbox clock and Greppo's questions** (`sb*`, `clockShow`, `ask*`, `use*`,
  `err*`) — what leads a child who would play in the Sandbox for ever back to the
  game (see below).
- **sandbox projects** — guided builds inside the player's own world (see
  below).
- **reward puzzle + certificate** — one jigsaw piece per finished level (see
  below).
- **world map / replay** (`map*` functions) — the Map overlay shows the
  journey as a pixel-art map under fog (see "The world map" below); completed
  levels offer a replay (`enterPractice`/`exitPractice`) that leaves
  real progress untouched (saving is suspended meanwhile, the real progress
  waits in `practiceSnap`), and a "Back to my quest" button returns to the real
  current level. Blocks and challenges run on the same rails.
- **progress** — `localStorage` (`greppo_web_v4`), padded/migrated to the
  current number of levels on load (never silently reset). Newer optional
  fields get defaults on load, so older saves keep working: `proj` (`done` per
  project id: 1 = built, 2 = built without hints; `cur` = the build in
  progress; `seen`), `bl` (blocks and challenges: `done` per id — a lesson: 1, a
  challenge: 1, or 2 without a hint; `cur` = the one played last; `seen` = how many
  blocks the player has been told about), `sb` (the clock of the Sandbox, its
  questions and which commands are used there, see "The Sandbox clock"), `pz`
  (most levels ever finished — the pieces won),
  `pzSeen`, `pzDate`, `grad` (the quest was finished, so a returning
  graduate is not asked for the last word again) and `anim` (`false` once the
  player has switched the cave off; absent = on). The Sandbox world is a
  separate key (`greppo_sandbox_v1`), its desk another one
  (`greppo_sandbox_desk_v1`); "Reset progress" clears all three.

The engine reads `GREPPO`, validates it, compiles checks, and runs. It does not
contain course content.

### The arrows
An arrow is the work of the shell, not of the command, and the engine does it
the same way (`runArrow`):

1. the file is opened **before** the command starts (`arrowOpen`): `>` takes a
   clean sheet — the old text is gone at that moment, `>>` goes to the end of
   the file; a file that is not there is made, a folder never is;
2. the command runs, and what it would print is caught (`cmdText` for the
   commands whose plain text differs from the screen — `ls` writes one name on
   a line, `grep` no file name — and `runText` for all the others);
3. the text lands in the file (`arrowPut`). Messages about a mistake still come
   to the screen.

So everything that surprises people on a real computer happens here, too:
`ls > list.txt` finds `list.txt` in its own list, `> a.txt` empties a file, and
`cat a.txt b.txt > a.txt` loses `a.txt` (the trap). A line ends with a new line
unless it was left open on purpose (`echo -n`, `printf` without `\n`:
`node.open`), then the next words stick to it. A command that is not known, or
not earned yet, is refused before any file is touched.

- `cat > file` (`kbStart`, `kbLine`, `kbEnd`): the lines typed go into the file
  until Ctrl+D. Meanwhile there is no prompt, as in a real terminal.
- `set -o noclobber` (`W.guard`, one per world): `>` refuses to wipe a file that
  is there; `>|` does it on purpose.
- All of this was compared with a real bash while it was written: thousands of
  random lines with arrows, quotes and pipes left the same files behind. (The
  script is not part of the repository.) Left out on purpose: `<`, `2>`, `&&`
  and `;` — they are not taught yet.

`arrowTalk` answers the two mistakes of a step that writes into a file. One
arrow where two were needed: it names the line that was wiped, puts it back and
asks which arrow keeps the old lines (in a challenge nothing is put back; there
is "Start over"). Two arrows where one was needed: it names the old line that is
still there. It says what happened, never what to type.

## Where the page runs
`index.html` is one complete HTML document (doctype, `<head>`, `<body>`), so
it renders in standards mode everywhere: opened from disk, on GitHub Pages,
and inside a claude.ai artifact. Three things follow from the hosts:
- it draws edge to edge (`viewport-fit=cover`), so `:root` and the full-screen
  overlays add the `env(safe-area-inset-*)` paddings themselves;
- inside another page's frame (an artifact) the browser ignores `window.print`
  and downloads, so the certificate hides its Print / Save buttons there
  (`FRAMED`, or `?framed=1` for testing) and suggests a screenshot;
- the only outside request is the web font (linked at the end of `<body>` so
  that an offline start is never held up); everything else is in `index.html`,
  `content.js` and `shell/*.js`.

## The screen
The play screen is kept light on purpose: a child should see the game, not a
page of instructions. Always on screen:

- **the window bar** — the status line: the secret letters (`#barLock`), level
  and lesson (`#barLvl`, a short form on a phone), the pet's stage
  (`#barStage`) and, on a computer, the button for full screen (`#bFull`, see
  below). The old lines `#lock`, `#lvl` and `#stage` still hold the
  same text (hidden), and `renderLock` / `setLvl` / `renderStage` write both.
- **the cave**, Greppo's words (`#say`) and **the step to do now**. The task
  panel (`#check`) shows a row of boxes — one per step of the lesson, ticked
  when done — and under it only the current step (`.now`). A click on the row
  (`#stepsBtn`) opens the whole list and closes it again (`checklistHTML`,
  `stepsOpen`). Because the step is always in view, Greppo's words never
  repeat it. Finished project steps fold into one line ("[x] 3 done").
- **the terminal** and its input. Its last line stays in view, also when the words
  above it grow later (`termEnd`), but not while somebody has scrolled up to read.
- **six buttons**: Hint, Map, Puzzle, Sandbox, Practice and **Menu**. (During a
  lesson of a block or a challenge the Sandbox button is the way back to the
  quest, as it is in the Sandbox.)

Everything that is needed only now and then is one click away instead:

- **Practice** (`#projov`, opened by `trOpen(tab)`) — one list with three tabs:
  the lessons of the blocks, all challenges, and the Sandbox projects. The first
  two show one block on top - the one being played, or the first with something
  left to do - and under it every other block as a card, sorted by stage; a tap on
  a card brings it to the top (`trPick`, `trCards`). A card that is still shut says
  what opens it. The list opens where it was closed.
- the **Menu** (`#menu`, opened by `menuOpen`) — How to play, Hot keys, My
  commands, Story, Sound, Animations, Full screen, Back to start, Reset
  progress. It opens above its button and closes after a choice, on a click
  elsewhere and on Esc. In a low window (a phone held sideways) it stands in
  two columns.
- **How to play** (`#howov`) — the explanations that used to be printed on the
  page: what the game is, how a step is done, what the cave shows, the
  letters, the map and the puzzle, `help` and `man`.
- **My commands** (`#useov`, `useOpen`) — every command that was learned, and how
  often it is used in the Sandbox: not yet, rarely, sometimes, often. On top the
  ones that went wrong, and how many questions about them are still to come.
- the list of Sandbox games and toys — the `games` command.

The title and the long explanation for grown-ups are shown on the start screen
only (`body.ingame` hides them once the game window is up). On a computer the
game then fills the window: the terminal grows to the bottom edge and the row
of buttons sits under it.

### Full screen
The button in the window bar (`#bFull`; on a phone `#bFullM` in the Menu) puts
the whole page into full screen, and the game is fitted to it — the block "Full
screen" in the script, and the one with the same name in the styles:

- `body.full` is on while the screen is full, also after F11
  (`display-mode: fullscreen`). Nothing else decides: the page may leave full
  screen by itself (Esc, a change of tab), so `look()` listens for it.
- **the words grow** by one number, `--k` (in the script `fullK`; 0 when the
  screen is not full): how many times a page of 1506 × 700 fits into the screen,
  but never less than 1 (a laptop) and at most 2.6. So the terminal keeps 76
  letters a line and more. Texts multiply their size by it, whole windows (cards,
  the story, the Practice list) are zoomed by it.
- **the pictures grow** in whole steps, so that they stay crisp: the cave to 5×
  and more (`scPlan`), the puzzle to a whole number of pixels for a dot
  (`pzFit`), the certificate too (`certFit`); the map fills the window anyway.
- a change of size is told to the rest of the game as an ordinary `resize`: the
  cave, the map and the programs on the real terminal are fitted by what fits
  them in any other window.
- Esc wipes a line and is a key of `vim`, `Ctrl+W` wipes a word. Browsers with
  the Keyboard Lock API leave both to the game while the screen is full (it is
  then left by holding Esc, or with the button); in the others Esc leaves the
  full screen.
- Where a browser cannot do it — an iPhone (only videos may fill its screen), a
  page inside another page that does not allow it — both buttons stay hidden. A
  browser that offers it and then says no (`fullscreenerror`) gets a line in the
  terminal: try F11.

## Mobile (touch) mode
On touch devices (`pointer: coarse`, or `?tap=1` for testing) the engine adds
`body.tap`: a full-height app layout (task on top, terminal in the middle) and a
**Duolingo-style tap builder** pinned at the bottom (`#tapbar`). It offers the
current task's command pieces as tiles mixed with a few wrong distractors
(scaled by level); the child taps them in order and presses Check, which runs
the assembled command through the normal engine. A ⌨ type chip falls back to the
keyboard. Sandbox projects use the same builder: name ideas and step commands
are offered as tiles (a step's `decoys` are added to the wrong ones), and an
`open` step never counts an answer as wrong. In free play the pieces of
Greppo's last suggestion are offered as tiles too. None of this renders on a
desktop (fine pointer).

What the bar holds depends on the step (`updateTap`, `tapMode`):

- a command: its pieces and a few wrong ones. Words in quotes are one piece. An
  arrow never comes alone: `>` and `>>` are both there, or the tiles would
  answer the only question that matters (`tapArrows`).
- several commands, or a challenge: a box with the pieces of all of them —
  commands, signs, then names and words; the text after `echo` is one piece. The
  box stays in the same order from one command to the next, and no try counts as
  wrong. A challenge may name its pieces itself (`tiles`).
- a question: its answers, one under the other. After a wrong one, or after
  Hint, there is also a tile that runs the command that shows the answer.
- `cat > file`: whole lines, with Enter and Ctrl+D beside them.
- a step about keys (`keys`): the keys themselves, and above them the line with its
  cursor (`rtTap`, `#tline`). These tiles are shown on a computer, too, because a
  browser keeps some keys for itself: `Ctrl+W` closes the page.
- a program that fills the screen, or one that is still running: its keys, each with
  a word about what it does.
- a finished lesson of a block: the ways on (Next, the list).

The tap builder and the bottom buttons are never cut off: when the screen is
short (a phone browser with its bars showing) it is the side rail that gives
way and scrolls, and the current task (`#check .now`) is scrolled back into
view whenever the rail is squeezed (`railFocus`).

A phone uses every pixel: the window runs from edge to edge, the bar shows a
short status line, and the cave spans
the full width — all 7 rows on a tall screen, 5 on a shorter one. The cave
stays pinned at the top of the rail (`position: sticky`) while the text under
it scrolls. The "tap the pieces" line above the tiles is shown during the
first level only. A screen shorter than 640 px keeps the small ASCII pet
instead of the cave (`scTight`).

## The cave
The cave turns the terminal into a small cartoon: the folder the player is in
is a **room**, its sub-folders are **doorways** in the back wall, its files are
**things** on the floor, the parent folder is the exit on the left, and Greppo
is the **hero** who acts out every command. It replaces the ASCII pet in the
side rail (`#scwrap` → `#scene` → a canvas, the name tags `#sclabs` and the
layer for what an action shows, `#scov`) and is the biggest thing on the
screen.

It is a view and nothing more. After every command `runCommand` calls
`scSync`, which compares what the picture shows with what the file system now
holds and plays the difference. The scene never changes a file, never decides
whether a task is done, and the game plays exactly the same without it.

### What every command looks like
The rule for an action: it must be the picture of what the command *means*, so
that a child who has seen it once knows what the command is for.

A command that changes the folder is shown by the change itself:

| The player types | The cave shows |
| --- | --- |
| `cd folder` / `cd ..` / a jump | Greppo walks through the doorway / out of the exit / teleports with sparkles |
| `mkdir` | he digs: every swing of the pickaxe opens the doorway a little more |
| `touch` | an empty sheet floats down from above |
| `echo text > file` | the page of the file unrolls with its **old** lines; they turn red and fall off — the clean sheet — and only then the words fly from Greppo and the new line appears |
| `echo text >> file` | the page unrolls with its old lines; they stay where they are, and the new line slides in under them ("+1 line") |
| any other command with an arrow (`ls > list.txt`) | the same, with the lines that this command printed |
| `cat a.txt b.txt > c.txt` | the pages hop over into the new one, one after another |
| `> file` | the clean sheet, and nothing more |
| `cat > file`, typing, Ctrl+D | the page stays open and every line appears on it as it is typed |
| `cp` | a copy hops out of the original (into a doorway, if it is copied into a folder) |
| `mv file folder` | he picks the thing up, carries it to the doorway and throws it in |
| `mv old new` | the name tag is written again: "old → new" |
| `rm` | the thing is smashed; a folder's tunnel closes up |
| `chmod -w` / `+w` | a padlock drops onto the thing and snaps shut / springs open and flies off |
| a change behind a doorway (`touch den/bowl.txt`) | he goes to that doorway and it lights up |

A command that changes nothing in the room still does something you can see
(these are the actions of `scene.json` → `acts`):

| The player types | The cave shows |
| --- | --- |
| `ls` | the torches flare up: the room is lit and every name appears (a room stays lit for the session) |
| `ls -a` / `ls -l` / `ls *.txt` / `ls folder` | hidden files appear as ghosts / every thing gets a size tag / the ones that fit the pattern jump / a lantern is held into that tunnel and a tag reads off what is inside |
| `pwd` | a signpost with a pin and the full path |
| `tree` | a parchment map unrolls: a chamber for every folder, tunnels between them, a dot for every file, Greppo on the room he is in |
| `cat` | the file flies up and unrolls as a scroll with its lines |
| `head` / `tail` | the scroll is torn: the first / last five lines stay, the rest falls away |
| `sort` | the lines walk to their new places |
| `uniq` | each line is held against the one above it; a repeat turns red and is squeezed out |
| `rev` | every line turns over like a page |
| `tr` | the letters that are swapped light up |
| `cut` | scissors: the piece of each line that stays is marked, the rest is cut off |
| `nl` | a number is stamped on every line |
| `wc` | the lines are counted off one by one, then the totals: lines, words, letters |
| `grep word file` | a magnifier runs down the scroll; the word is marked and the other lines fade away |
| `grep word` | the magnifier runs across the room; things and tunnels with the word in them are tagged "×3" |
| `find` | a little light flies into every tunnel and comes back; where the file is gets a tag with the way to it |
| `a \| b \| c` | the scroll goes down the pipe: one chip per command lights up as that command does its work on the lines |
| `echo text` | Greppo says it, and the cave echoes it back |
| `whoami` / `id` | a name badge / an ID card with Greppo's picture |
| `date` / `cal` | a clock whose hands spin to the time / a wall calendar with today ringed |
| `history` | the footprints Greppo left, and the last commands by name |
| `du` / `df` / `stat` | the thing goes on the scales / the disk is a tank, filled as far as it is used / a magnifier and the thing's label |
| `ps` / `top` / `kill` | every program is a little creature with its number / with a bar for how busy it is / a bolt strikes one off the list |
| `cat a.txt b.txt` | one scroll with the lines of both, one after the other |
| `set -o noclobber` / `set +o noclobber` | every file gets a shield / the shields fly away |
| `name=value` / `env` | the word drops into a labelled box / a shelf of all the boxes |
| `which` | a signpost to where the command lives |
| `ping` / `curl` | a window opens onto another computer: a ball comes back three times and it wakes up / a paper plane brings back the page |
| `run` / `repeat` | the script is a spell book whose lines light up one by one, then the cave shows what they did / a loop spins "×3", then the command inside is shown |
| `man`, `help` / `clear` | Greppo opens the big book / sweeps the floor with a broom |
| `dance`, `meow`, `rainbow`… (Sandbox toys) | a dance with notes, a cat or dog visiting, a rainbow, sparkles, a crystal ball… |
| a command that fails | `cd` into nothing is a bump against the wall; writing to a locked file rattles its padlock; an arrow that noclobber stops bounces off a shield; anything else is a shrug (beside the thing that was meant) |
| a locked or unknown command | a padlock or "?" bubble and a shrug |
| a finished task, a new stage | a jump with a star; a burst of sparks and new gear |

### The ghost of the goal
The step the player is on is shown in the cave as a **ghost** of what it
wants, so the goal can be seen and not only read. `goalCheck()` hands the cave
the check of the current step exactly as the content wrote it (a lesson task,
or a project step) and the words of the step; `scWants()` turns the parts that
describe a **state of the world** into ghosts:

| the step wants | the ghost |
| --- | --- |
| a folder that is not there (`isDir`, the first missing folder of a longer path, `hasDirs`) | a dotted doorway with a dotted name tag, in the very place the real one will be dug |
| a file that is not there (`isFile`, `fileHas`, `lines`, `locked`, `hasFiles`) | a pale thing with its look (a bowl, a lamp…) and a dotted tag |
| a word in a file (`fileHas`), more lines (`lines`) | a quill over the file and a dotted tag: the word, or "+2 lines" |
| something gone (`gone`) | a red cross over it |
| something locked (`locked`) | a ghost padlock over it |
| to be somewhere (`cd`, `cwd`, `cdHome`) | Greppo's shadow in the doorway that leads there (or in the way out) |
| files that must be exactly so (`files`, the end of a challenge) | the ghosts above, for every part that is not right yet: a missing file, a missing folder, a red cross, a quill with the first line that is missing |
| any of these, when it is in another room | a star in the doorway that leads to it (or in the way out) |

Three rules keep the ghost honest, and tests hold them:

- **WHAT, never HOW.** Parts of a check about what was typed or printed
  (`ran`, `argHas`, `typed`, `out`, `cat`, `setVar`…) have no ghost. Showing
  the command is the Hint's job.
- **Only what the step's own text says.** A name or a word is shown only if
  the text of the step spells it out (as a whole word; home is never a
  secret). "Who did it? Write the name into solved.txt" gets the ghost of
  `solved.txt` but not the name; "Now do what the message tells you" gets no
  ghost at all. A word the text keeps back is a "?" on the tag. Riddles are
  safe without the author doing anything.
- **It only looks.** `scWants` reads the file system and the check; it never
  changes a file and never decides that a step is done (that stays with
  `checkTask`). A part that is already true has no ghost. With the cave
  switched off nothing of this runs.

The ghosts are drawn over the darkness (the goal can be seen before `ls`),
pulse gently, stand still with "reduce motion", and step aside while an action
is playing. The loop asks again every 240 ms, so a new lesson, a project step
or the next question changes the ghost without a command.

### Things with a look of their own
The name of a file decides its sprite (`scene.json` → `things`, first rule
that matches). A rule with `word` matches a whole word of the name
(`lamp.txt`, `my-lamp2.txt`, `lamps.txt`, not `lampoon.txt`); `has` matches
anywhere, `ext` at the end. A rule may have a second sprite, `full`, for the
file once something is written into it: the lamp is switched on, the tv shows
a picture, the bowl is full. So a child furnishes a folder with `touch` and
changes things with `echo … >>` — in the Sandbox this makes every folder a
room of a house. `things` (a Sandbox command) lists the names that have a
look, straight from the data; the "My room" project teaches it.

### Sounds
An action has short sounds at its moments: the torches catch at `ls`, every
swing of the pickaxe knocks, the scroll rustles, a deleted thing smashes.
`scSnd(name)` plays a recipe from `scene.json` → `sounds`: a few voices
`[wave, from Hz, to Hz, start s, length s, loudness, held part]` made with
WebAudio (an oscillator that slides, or hiss through a sliding filter). The
recipes are content; their loudness was set by measurement (each rendered
with the game's own code and levelled against the old "ding": about a fifth
of it for the soft ones, a third for most, less than half for the accents).

- Sound follows the **Sound** switch of the Menu (`P.muted`); the old `sfx`
  sounds (click, ding, error) stay as they were.
- Never a pile: at most three sounds start in one instant; a heap of changes
  shown at once has one sound; an action cut short by the next command is
  silent for what was left of it; with "reduce motion" an action is one still
  picture and has one sound — its last.
- No table, or a name without a recipe: silence, never an error.

### Once more, slowly
A tap (or click) on the cave plays the last action again at half speed.
`scSync` keeps the moment before the command (the room as it was, where
Greppo stood, whether it was lit); `scReplay` puts the *picture* back to that
moment and runs the same `scShow` again with the cave's clock at half pace.
Nothing else happens: no command runs, nothing is printed, the files and the
step are not touched. It is offered (a small "↻" in the corner, class
`again` on `#scene`) only while nothing has changed since the command — the
same world, the same folder, the same contents — so what is shown again is
always true. On a phone the tap does not open the keyboard.

### How it is built
- **model** — `scBuild(dir)` reads one folder into `{doors, items, moreD,
  moreF}`. Every node keeps the slot it first stood in (`WeakMap`), so things
  do not jump around; what does not fit becomes a "+N" doorway or crate.
- **what is known** — a room is dark until `ls` (`lit`), hidden files stay out
  until `ls -a` (`hid`), and anything the player made or touched by name is
  known at once (`known`) — all `WeakSet`s keyed by file-system nodes, so
  nothing is saved and nothing leaks.
- **animation** — a queue of small timed steps (`scAct`: walk, dig, fade,
  burst…). A new command first finishes whatever is still playing (`scFlush`)
  and sweeps away what the last action left on show (`scWipe`), so the picture
  can never fall behind fast typing. More than four changes at once are shown
  without animation.
- **an arrow** — the engine writes down what a line with an arrow did (`st.w`:
  the file, `>` or `>>`, the text before and after, the files that `cat` read),
  and `scWrite` shows exactly that. The file that was written always counts as
  changed, even when the new word is as long as the old one.
- **what `scSync` does, in order** — (1) an action marked `first` (`run`,
  `repeat`) is queued, because it comes before its own results; (2) another
  room: `scEnter`; the same room: `scDiff` queues what appeared, vanished or
  changed; (3) if nothing changed, `scReact` plays the command's action — or
  `scOops` when the command failed.
- **actions** — `scene.json` → `acts` names an action for each command:
  `{"fx": …, "how": …, "prop": …}` or the name of another command that does the
  same. The actions themselves are engine code (`SC_FX.light`, `.sheet`,
  `.map`, `.search`…): each takes the table entry and a small description of
  the command (`scCtx`: the file or folder it named, the lines it printed) and
  queues steps. Changes to the folder are *not* in the table — what changed is
  what `scDiff` shows.
- **show-pieces** — the things an action can put into the picture for a
  moment. On the canvas: a sprite held up (`scProp`), something flying
  (`scFly`, `scHop`), drawing tied to one queue step (`scPlay`) or to a
  stretch of time (`scFx`), a thing that shakes or hops (`scMark`). As text
  over the canvas, in `#scov`: a tag or sign (`scNote`, `scSign`), the scroll
  (`scSheet`) and the map (`scMap`). Text pieces live on the cave's own clock
  (`scTidy` removes them), not on timers.
- **the scroll** — one row per line. `shRows` moves the scroll from one list
  of lines to the next: a row that still means the same line keeps its
  element, so a line can be seen to walk (sort), fall (head) or be squeezed
  out (uniq). `shStep` is one command's work on the scroll; a pipe is simply
  several steps in a row. The lines come from the engine's own `pipeFilter`,
  so the scroll always ends on exactly what the terminal printed. A slate
  "board" is the same scroll, used for what the computer says about itself
  (`ps`, `env`, `id`, `cal`…).
- **self-healing** — lessons, projects, the Sandbox switch and scripts change
  the world without `runCommand`; every 240 ms the loop compares a cheap
  signature of the folder with the picture and redraws if they differ.
- **size** — `scPlan` decides how big the picture is. Beside the terminal on
  a computer the tiles are shown 2×, 3× or 4× — the largest that still leaves
  the window room for the text under the cave and a terminal of a decent
  width — and the side rail is made to fit (so a small laptop gets 576×336
  and a big screen 768×448). In full screen, where the words grow as well, a big
  screen gets 5× and more (960×560 on 1920×1080). **The words come first**
  (`scRoom`): a question with its answers, a challenge with its parts or a long
  hint can need more room than the window has left under the cave. Then they move
  a little closer together (`.rail.tight`), and the cave gives way — as wide as
  before, with smaller tiles, or 5 rows instead of 7 — so that nothing has to be
  scrolled and the terminal stays where it is. A lesson or project is looked
  through before it begins (`scAhead` puts its steps up unseen and measures them),
  so the cave keeps one size from the first step to the last; it is big again in
  the next lesson that leaves it the room. A phone stretches 8–12 columns over its full
  width. Name tags grow with the picture (11, 13 or 15 px, then 3.6 px a step). The scroll is as
  wide as its longest line needs but stays off Greppo; the map folds away
  what a small cave cannot show ("+3", dots under a chamber).
- **drawing** — tiles of 16 logical pixels on a small canvas that CSS scales
  up. Sprites are text grids from `scene.json`, cached as small canvases (and
  handed to text pieces as images, `scImg`). Name tags are real DOM text over
  the canvas: `scFit` gives each row of tags two lines and tries two
  arrangements, keeping the one that shortens names least.
- **faults** — the cave is only a picture, so a mistake in it must never stop
  the game: `scSync`, the queue and the drawing of show-pieces catch their own
  errors (`scOuch`), drop what was playing and carry on.
- **for tests and tools** — `#scene` carries `data-room`, `data-lit`,
  `data-stage`, `data-busy`, `data-act` (the action the last command played:
  `sheet:sort`, `map`, `dig`, `carry`, `shrug`…) and, only if something went
  wrong inside the cave, `data-err`. Every name tag has `data-n` (full name)
  and `data-k` (its sprite), with class `off` while the room is dark. A scroll
  is `.sheet` with `data-title`, `data-rows` and rows `.rw` (class `gone` once
  a row has left); the map is `.cmap` with a `.rm[data-n][data-f]` per chamber;
  tags are `.note`. The ghost of the goal is `data-goal`
  (`door:den@5 | write:bowl.txt:food` — kind, name, word, place) and its
  dotted tags have class `want` (they are not things: anything that counts
  name tags must leave them out). `data-snd` lists the sounds of the last
  command; `data-replay` counts the taps that showed an action again and
  `data-slow` is set while one plays.

**Animations** in the Menu switches the cave off (`P.anim = false`) and the
ASCII pet returns. With the system setting "reduce motion" the cave is still
drawn and still follows every command, but nothing walks, bobs or bursts: an
action shows its result at once (the scroll already sorted, the map already
drawn). If the scene data is missing or broken (`validateContent`, plus the
check that every action in `acts` exists), or the browser has no canvas, the
engine quietly keeps the ASCII pet.

## Sandbox projects
A project is a guided build in the player's **own** world: "Secret base",
"Detective: who ate the cake?", "My robot"… Each one is data
(`content/projects/<id>.json`) and is unlocked by finishing one level
(`after`), so it only uses commands the child has already learned — it is
practice that produces something of their own.

- `vars` — things the child names (`ask` + `pick` ideas, typed or tapped) or
  the engine picks (`auto`). `{name}` in any text, path, command or check is
  replaced by the chosen value. `fresh` is a path that must not exist yet, so a
  project never overwrites what the child already built.
- `setup` — files, folders, pretend programs (`proc`) and pretend web pages
  (`page`) placed in the world before step 1.
- `steps` — the same shape as lesson tasks (`ask`/`show`, `cmd`, `check`) plus
  `open:true` for "invent your own" steps (any answer that satisfies the check
  counts; the hint gives an example), `in` (the folder the step is meant to be
  done in — used for the "wrong folder" tip) and `decoys` (extra wrong tiles on
  phones).

Runtime (`proj*` functions): steps that are already true are skipped; the
build survives reloads (`P.proj.cur`); finishing without the Hint button wins a
"solo star". The world is the child's own, so what a project stands on may be
moved or deleted in the middle of it. `projLost` finds out whether the folder of
the step, or a file that its command reads, is still there. If not, the game says
what is missing and how to begin again, right after the command that did it and
instead of a hint; at the next visit such a project is closed. Commands: `projects`, `build [n|id]`, `stop`, `newworld`. The
Projects tab of the Practice button shows the same list.

## The Sandbox clock
Free play is what many children like best, and some would never see the rest of the
game. So the Sandbox has a clock, and Greppo asks something now and then. All
numbers are content: `sandbox` in `content/meta.json`.

```json
"sandbox": { "minutes": 15, "most": 60, "earn": { "lesson": 10, "challenge": 15, "project": 15 }, "ask": [4, 6], "again": 3, "owe": 3 }
```

**The clock** (`sbTick`, once a second). It starts with `minutes` and runs only
while the child really plays: in the Sandbox, with the page in view and no window
over it, and not when nothing was typed or tapped for a minute (`sbAway`). The
**timer** (`clockShow`) stands big in the middle of the window bar, where the letters
of the level are in the quest: minutes and seconds, "left to play, then a task", and a
line along the bar that gets shorter. It is green, yellow for the last five minutes,
red for the last two, and pale while it stands still. Two minutes before the end
Greppo says so, too. At zero the Sandbox
waits for a quiet moment (`sbCalm`: nothing is being typed, the last answer could be
read), gives a half-typed line half a minute and a text for `cat > file` three, goes
back to the quest and shows a **card** (`sbGate`) with what can be done now: the next
step of the quest, the next lesson, a lesson about what went wrong or one that fits
what the child does (see below), the next challenge — and how much of the whole game is done (`gameCount`).
"Not now" closes it; the Sandbox button, the word `sandbox` and the project buttons
show it again. Nothing in the Sandbox is touched, and an open project goes on later.

**Minutes** (`sbEarn`) come from what is done for the first time: a lesson of the
quest or of a block, a challenge, a project. Repeats, replays and a second run
through the quest give none, and never more than `most` are saved up. When everything
in the game is done, there is no clock and there are no questions (`sbOn`).

**The questions** (`askOpen`). After `ask` minutes of play, between two commands,
Greppo asks something the child has learned. The Sandbox steps aside with everything
on its screen (`sbHold`: the lines, the folder, an open project or game), the
question is played as a tiny block (`askBuild`: one lesson with one step, see
`blkStart`), and after the answer everything is back where it was (`askClose`). A
wrong answer costs one more question of the same kind, `again` at the most. Whoever leaves in the
middle (the button, `quest`, a lesson) finds the question at the door of the Sandbox.
What can be asked (`askAll`):

- `content/quiz.json`: questions about the commands of the quest, on the quest's own
  terminal, once the command has been used there. Every time the same question comes
  with other names and files (its `alts`, one after the other: `v` counts), so the
  answer has to be thought of again;
- the steps of every lesson that is done, on the real terminal — all questions with
  answers, and a step to type if it can stand alone: the first one of its lesson, or
  one with `fresh` (never one that says `here`: it only makes sense in its lesson). Whoever has used a command there types it there from now on, not
  in the simpler form of the quest.

**What the child uses** (`use*`). Every command that works in the Sandbox is counted
(`useCount`), only in this browser; after every 200 commands the counts are halved, so
what was used long ago fades. `useLevel` makes four words of it: not yet, rarely,
sometimes, often. What follows:

- the questions (`askPick`): if nothing is owed (see below), two of three are about
  commands that were learned but are hardly ever used, and one about the favourites.
  A right answer counts as practice;
- the tips: every fourth one brings up a command that is hardly ever used, with
  something to try on the child's own files (`try` in `knowledge`);
- the card: a lesson about a command that went wrong, or else by turns about one that
  is hardly ever used, and about a favourite — the open block with the most lessons left about it (`blkFor`; what a
  lesson is about follows from its own steps, `lsMain`);
- the list **My commands** in the Menu, for the child and for whoever looks over his
  shoulder.

**What goes wrong** (`err*`) comes again, until it goes right. `P.sb.err` holds for
every command how many right answers are still to come, `owe` at the most. What adds to
it (`errAdd`):

- a question in the Sandbox: 2 for a wrong answer, 1 if it needed a hint or two tries
  that went wrong;
- a step of the quest, of a block or of a project that was hard (`stepHard`): the whole
  hint was needed, an answer was wrong, or two tries went wrong. A try goes wrong when
  the step's own command fails or does not do what was asked, when its name is
  mistyped, or with the wrong arrow (`tryBad`, `wrongCmd`). Looking around with `ls`
  is no mistake. Challenges do not count: there every way is welcome;
- free play: a command that fails twice before it works once (`oops`).

A mistyped name counts for the command that was meant. What follows: right after a
wrong answer another question of the same kind (`mainOf`: a pipe about `sort` is not
about `cat`); the very question that went wrong, also one out of a lesson, once more
after four others (`miss`); and two of three questions are about what is owed, the
worst first, by turns to choose and to type, the one that was asked longest ago. Greppo
says "Once more!" and never names the command. Each right answer takes one away. The
next checkpoint of the quest repeats such a command, too (`P.review`), and the card and
**My commands** show it.

**The Sandbox waits as it was left** (`desk*`). Its files are a world of their own. All
the rest lies on the desk, taken after every command, on every way out and when the page
is hidden (`deskTake`): the folder, the screen, the line that is being typed, the lines
of the arrow key, the rooms that are lit, a game that is not over, a project that waits
for a name. (A project keeps its place in `P.proj.cur`.) After a few lessons, or
tomorrow, `deskPut` lays it out again, and the welcome says so once. Meanwhile the quest
has a screen, a line and arrow-key lines of its own (`deskQ`). `deskLeave` is the one
way out to an old level, a lesson or a question. What comes back from the browser is
never trusted (`deskLoad`): every piece is checked, and of the lines on the screen only
the colours of the terminal survive.

`P.sb` in the save: `left` and `next` (seconds of play until the end, and until the
next question), `full` (the length of the timer's line), `ask` (the question that
waits), `n` (asked so far), `log` (the last 30), `miss` (come again), `v` (how often a
question with variants was asked), `err` (what is owed), `want` (the clock has sent the child to do something), `told`
(the line that explains the clock was shown), `g` (cards shown), `use` and `k` (commands used, and all of them together).

## Blocks and challenges
The quest gives every idea a step or two. A **block** (`content/blocks/<id>.json`)
takes one subject apart, with an explanation for every point, then three questions
and some practice. Together the blocks are a full course, from "where do I type?" to
scripts, in three stages (`stage`: Beginner, Confident, Skilled).

- a block opens when the level it follows (`after`) is finished — or when every
  lesson of the block before it is done, so whoever learns in Practice need not wait
  for the quest (`packOpen`, `blkAfter`). Its lessons can be done at any time and in
  any order; what is done is saved by id (`P.bl.done`).
- it plays on the real terminal (see "shell/" above); no command is locked there.
- a lesson: the article first (in a block it is part of the lesson), then its
  steps. `start` and `pre` put things in place — for the whole lesson, or for one step
  — so that a step never depends on what happened before it.
- a finished lesson waits: "Next", Enter or `next` goes on; after the last challenge
  the way on leads to the next block.
- when there are more blocks than the player has heard of (`P.bl.seen`), the game
  says so once at the start.

A **challenge** is one wish and nothing else: a `start`, an `end`, and any way
that leads from the one to the other. After every command the world is compared
with the end (`filesOk`, plus the checks of `also`, plus "nothing extra is lying
around" when it is `tidy`). The task panel shows the wish and a box to tick for
every part of the end (`chPartsOf`); `goal` in the terminal says what is still
wrong with each of them, "Start over" puts the start back. Solved without Hint:
two stars, and one way to do it is shown for comparison. A block ends with
challenges, and a level of the quest may have some of its own (`challenges` in
`content/levels/<id>.json`), open as soon as that level is finished.

Runtime: `PACKS` is the list of everything that can be played (blocks, and the
challenges of levels), in the order of the levels. `blkEnter(pack, i)` starts
one in a **fresh world**; it runs as a lesson of the quest does (`curLevel()` is
the pack while `blk` is set), on the rails of a replay: the real progress waits
in `practiceSnap`, and only `P.bl` is written (`blkSave`). Nothing in the quest
or in the Sandbox is touched, and "Back to quest" returns to where the child
was. The light of the cave stays on there: these lessons are not about finding
the way. Words that steer it: `goal`, `next`, `back`, `restart`, `stop`;
`practice`, `lessons` and `challenges` open the list from anywhere.

## The world map
The Map button shows the journey as a picture: a pixel-art map with a
**place** for every level — a house, a workshop, a bridge, a tower… — joined
by a dotted trail. Each place has its **land**, and a land lies under **fog**
until its level is reached. So at the start everything is closed except the
valley where Greppo lives; finishing a level lifts the fog from the next land
(and wins a piece of the puzzle).

Everything on it is data (`content/map.json`); the engine only draws it:

- the picture (`art`), the landmarks of the places that are known, the fog over
  every land that is not (`lands` says which cells belong to which place), a
  flag on every finished place, a "?" where something is still hidden, and
  Greppo — the cave's own hero, in the gear of his stage — beside the place in
  play (a pin if the cave has no art). The fog is drawn pixel by pixel: a
  ragged, dotted edge where it meets open land, a lighter rim, a quiet grain;
  the `frame` of the picture is never under fog.
- **a level is finished** (`mapShow('award')`, called by `doLevelUp` after the
  story): the flag goes up, a piece of the puzzle rises from the place, the
  fog thins and lifts from the new land cell by cell — starting where the
  trail comes in — and Greppo walks over along the trail. "Continue" goes on
  to the puzzle piece and the next lesson (it may be pressed at once). The new
  level is saved *before* the show. With reduced motion, or "Animations: off",
  the new land is simply there. A second run of the quest shows the land again
  but promises no piece and hands none out (the picture is complete already):
  "Continue" then goes straight to the next lesson.
- **finished** means: the secret word has been typed (`doneLevels()`, the
  count that also wins the puzzle pieces). A level whose letters are all found
  but whose word is not typed yet is still the place in play — no flag, no
  Replay.
- every place is a real `<button>` over the canvas (keyboard, touch, screen
  readers). Choosing one fills the panel in the corner (`mapInfo`): the level,
  what its region teaches (`roadmap`), the letters of its word and — for a
  finished one — "Replay this level". **A place under fog gives nothing away**:
  no name, no commands, no word; only when its fog will lift.
- **it fills the window** (`mapFit`). The canvas has the size of the picture and
  is scaled by CSS to a whole number of screen pixels per map pixel, so it stays
  crisp at any size and pixel density. *Near* (how it opens) it covers the
  window from edge to edge and is moved: by a finger, by dragging with the mouse,
  with the wheel, with the keyboard (Tab goes from place to place). *Far*
  (`mp.far`; the button "Whole map" / "Closer", two fingers, Ctrl + wheel) all of
  it is in view. A new land is always shown near.
- the title, the panel, the buttons and the name tags lie **over** the picture.
  They must never hide what is being looked at, so `mapRoom` says how far the map
  has to be moved for a place, its foot and its name tag to be free of them, and
  `mapShowPlace` moves it when a place is chosen or gets the focus. For this the
  near map can be scrolled a little beyond its upper and lower edge — as far as
  the words reach (`mp.top`, `mp.bot`), and only when a place there needs it
  (`mapMove`); far, the words stand beside the map, or above and below it in a
  narrow window. The name tag of the chosen place is kept inside the picture.

Like the cave, the map is only a **view**: it reads the progress (`P.found`,
`P.lvl`; the real ones while a finished level is being replayed) and never
changes it. What it shows can be read without looking at pixels — the place
buttons carry `data-state` (`done`, `cur`, `seen`, `fog`) and an
`aria-label`, `#mapbox` carries `data-open`, `data-done`, `data-cur`,
`data-sel` (and `data-anim` while a land is appearing) — which is how the
tests read it; they also read the pixels themselves to make sure that the fog
is really there.

Without map data — or with data that `validateContent` rejects — the Map
shows the list of the 12 regions it showed before there was a picture
(`mapList`), and finishing a level goes straight to the puzzle piece.

## Reward puzzle and certificate
The picture of the puzzle is **pixel art**: `content/puzzle.json` holds it as a
palette and rows of palette letters (128 × 128), and cuts it into
`cols × rows` jigsaw pieces — exactly one per level. Finishing level `i` wins
the piece for board cell `cells[i]`. The builder turns the rows into an SVG
(every run of pixels of one colour is a stroke one pixel thick, one path per
colour, crisp edges). The engine draws the pieces itself (`pzGeom` builds
the outlines — square, 8-bit knobs cut along the pixels; the board is the
same SVG shown through one clip-path per piece), so repainting the picture
needs no engine change. Pieces are counted from saved progress (`P.pz`), so a
save made before the puzzle existed gets its pieces at once, and replaying
the quest never takes pieces away.

When every piece is in place the picture is complete and a **certificate**
opens (`certSVG`): one self-contained SVG in 8-bit style. It is laid out on a
grid of 4 units — one "dot" — and everything on it is made of dots: the frame,
the stars, the medal with the number of pieces, the finished picture (one dot
per pixel), Greppo in his last form (the cave's sprites), and all the words,
which are set in the pixel letters of `content/font.json` (`pxText`: every run
of dots is a stroke). It carries the child's name, the number of levels and
commands learned, the date and the number of Sandbox projects built. A name
the pixel letters cannot spell (another script, an emoji) is set in an
ordinary font instead — nothing else changes — and so is the whole
certificate if the font data is missing or broken. The words are also there
for a screen reader (`aria-label`; every pixel line keeps its text in
`data-t`). On screen it is fitted to the window (`certFit`): the whole of it is
always in view, with the Close button under it — a whole number of screen
pixels for every dot when the screen gives a dot at least two (500 px wide on
a big desktop screen), as large as fits on a phone, and with smoothed edges on
a small, coarse screen where a dot gets fewer than two pixels. It can be
printed (`@media print`) or saved as a PNG; both use the drawing itself, not
the size on screen. It is a keepsake built from saved progress, not a
qualification — the last line says so.

