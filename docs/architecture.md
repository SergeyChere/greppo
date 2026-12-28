# Architecture

Content split from engine. The engine never grows with the amount of course
material — adding levels/lessons/tasks is editing data only.

## content/ — the source data (JSON)
Authored content lives in:
- `content/meta.json` — version, stageNames, wordPool, knowledge, roadmap,
  review, and `levelOrder`
- `content/levels/<id>.json` — one level each
- `content/articles.json` — mini-articles shown before a lesson (and by `man`),
  keyed by lesson id
- `content/tips.json` — what Greppo suggests after a free-play command in the
  Sandbox, keyed by command
- `content/projects/<id>.json` — one Sandbox project each (found automatically)
- `content/puzzle.json` + `content/puzzle.svg` — the reward picture and how it
  is cut into pieces
- `content/scene.json` — the cave: pixel sprites, what a file looks like, the
  hero's look at every pet stage and the cave colours of every level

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
- `roadmap` — the 12-region world map. Each region has `{n, title, teach,
  status}`; a `ready` region also has `levelIds:[...]` pointing at the levels
  that implement it. `soon` regions are shown under "coming soon".
- `review` — one canonical recall question per command (spaced repetition);
  checkpoints resurface a few of these for commands the player needed a hint on
- `articles` — mini-articles by lesson id: `{title, intro, examples:[{cmd,
  desc}], tip, topics?}`
- `tips` — free-play tips by command: `[{say, try?, from?}]` (`pipe`, `set`
  and `_` are the keys for any pipe, `name=value` and the fallback)
- `projects[]` — Sandbox projects, sorted by the level that unlocks them (see
  "Sandbox projects" below)
- `puzzle` — `{title, caption, cols, rows, cells, w, h, art}`; `art` is the
  inner SVG markup of the picture, `cells[i]` is the board cell won by level `i`
- `scene` — `{palette, sprites, things, stages, biomes, sandbox}`, the data of
  the cave (see "The cave" below)
- `levels[]` → `lessons[]` → `tasks[]`, each with a stable `id`

Task shapes:
- teach  — `{id, show:"the goal, in words", cmd, check}`
- recall — `{id, ask:"question or goal", cmd, check}`
- either may carry `alts:[{...}, ...]` — equivalent variants (same shape). The
  engine shows the base task or a random variant on each play, so repeats and
  practice feel fresh. The `id` is shared across variants.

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
- `and`, `or` — combine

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
  player is standing in.
- **command engine** (`exec`): `pwd ls cd cat tree mkdir touch echo cp mv rm
  find grep head tail wc sort uniq rev tr cut nl whoami date cal history chmod
  id du df stat ps kill top env which ping curl run repeat man`, plus:
  - wildcards (`*`), `ls -a` (hidden), `ls -l` (long listing with the lock flag)
  - **pipes** — `cmd | cmd | …` chains sources (`cat`/`echo`/`ls`) through text
    filters (`sort uniq head tail wc grep rev tr nl cut`)
  - **variables** — `name=value` assignment and `$name` / `${name}` / `$USER`
    expansion
  - `run`/`bash FILE` runs a saved script line by line (guarded so it doesn't
    auto-advance lesson steps); `repeat N cmd` repeats a command
  - commands run only in the virtual world; there is no real shell and no `eval`
- **content adapter** — `compileCheck`, `buildOne`/`buildTask` (compiles base +
  `alts`), `buildLevels`, `buildReview`, `buildHelp`, `validateContent`, and
  `CMD_LEVEL` (which level first teaches each command)
- **lessons runtime** — checklist, learn→recall, checkpoints, letters, secret
  word. Every lesson starts the player at home (`~`) so relative paths always
  work. Task text states the **goal** and highlights the data to type
  (`hiData`); the command itself comes from the **Hint** button in two steps
  (1: which command and what it does, 2: the full command). `maskText` is only
  a safety net for a text that still spells out its command — the validator
  rejects such texts.
- **learning aids** — `man <command|topic>` re-opens the mini-article of the
  lesson that taught it (`manIndex`; locked until that level is reached);
  `suggest()` explains a mistyped command (typo, CAPITALS, a missing space, a
  file or folder name typed as a command) and only ever suggests commands the
  player has earned; `taskMiss()` answers a near miss ("Almost!" for the right
  command with the wrong name, a pointer when it was typed in the wrong folder,
  a one-time nudge towards Hint).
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
  reminder that the quest is waiting.
- **sandbox projects** — guided builds inside the player's own world (see
  below).
- **reward puzzle + certificate** — one jigsaw piece per finished level (see
  below).
- **world map / practice** — the Map overlay renders `roadmap`; completed levels
  offer a Practice run (`enterPractice`/`exitPractice`) that leaves real
  progress untouched (saving is suspended during practice), and a "Back to my
  quest" button returns to the real current level.
- **progress** — `localStorage` (`greppo_web_v4`), padded/migrated to the
  current number of levels on load (never silently reset). Newer optional
  fields get defaults on load, so older saves keep working: `proj` (`done` per
  project id: 1 = built, 2 = built without hints; `cur` = the build in
  progress; `seen`), `pz` (most levels ever finished — the pieces won),
  `pzSeen`, `pzDate`, `grad` (the quest was finished, so a returning
  graduate is not asked for the last word again) and `anim` (`false` once the
  player has switched the cave off; absent = on). The Sandbox world is a
  separate key (`greppo_sandbox_v1`); "Reset progress" clears both.

The engine reads `GREPPO`, validates it, compiles checks, and runs. It does not
contain course content.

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
  that an offline start is never held up); everything else is in the two files.

## The screen
The play screen is kept light on purpose: a child should see the game, not a
page of instructions. Always on screen:

- **the window bar** — the status line: the secret letters (`#barLock`), level
  and lesson (`#barLvl`, a short form on a phone) and the pet's stage
  (`#barStage`). The old lines `#lock`, `#lvl` and `#stage` still hold the
  same text (hidden), and `renderLock` / `setLvl` / `renderStage` write both.
- **the cave**, Greppo's words (`#say`) and **the step to do now**. The task
  panel (`#check`) shows a row of boxes — one per step of the lesson, ticked
  when done — and under it only the current step (`.now`). A click on the row
  (`#stepsBtn`) opens the whole list and closes it again (`checklistHTML`,
  `stepsOpen`). Because the step is always in view, Greppo's words never
  repeat it. Finished project steps fold into one line ("[x] 3 done").
- **the terminal** and its input.
- **six buttons**: Hint, Map, Puzzle, Sandbox, Projects and **Menu**.

Everything that is needed only now and then is one click away instead:

- the **Menu** (`#menu`, opened by `menuOpen`) — How to play, Hot keys, Story,
  Sound, Animations, Back to start, Reset progress. It opens above its button
  and closes after a choice, on a click elsewhere and on Esc.
- **How to play** (`#howov`) — the explanations that used to be printed on the
  page: what the game is, how a step is done, what the cave shows, the letters
  and the puzzle, `help` and `man`.
- the list of Sandbox games and toys — the `games` command.

The title and the long explanation for grown-ups are shown on the start screen
only (`body.ingame` hides them once the game window is up). On a computer the
game then fills the window: the terminal grows to the bottom edge and the row
of buttons sits under it.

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
side rail (`#scwrap` → `#scene` → a canvas plus `#sclabs`) and is the biggest
thing on the screen.

It is a view and nothing more. After every command `runCommand` calls
`scSync`, which compares what the picture shows with what the file system now
holds and plays the difference. The scene never changes a file, never decides
whether a task is done, and the game plays exactly the same without it.

| The player types | The cave shows |
| --- | --- |
| `ls` | the torches flare up: the room is lit and every name appears (a room stays lit for the session) |
| `ls -a` | hidden files appear as ghosts |
| `ls folder`, `cat file`, … | the hero walks to that doorway or thing; a reading or magic bubble |
| `pwd` | a signpost with the full path |
| `cd folder` / `cd ..` / a jump | walks through the doorway / out of the exit / teleports with sparkles |
| `mkdir` | the hero digs a new doorway with a pickaxe |
| `touch`, `echo >`, `cp` | a new thing pops up (`cp` hops over from the original) |
| `rm`, `mv` away | the thing is smashed or fades; a folder's doorway crumbles |
| `echo >>`, `chmod` | a writing bubble; a padlock appears or goes |
| a locked or unknown command | a padlock or "?" bubble and a shrug |
| a finished task, a new stage | a jump with a star; a burst of sparks and new gear |

How it is built:
- **model** — `scBuild(dir)` reads one folder into `{doors, items, moreD,
  moreF}`. Every node keeps the slot it first stood in (`WeakMap`), so things
  do not jump around; what does not fit becomes a "+N" doorway or crate.
- **what is known** — a room is dark until `ls` (`lit`), hidden files stay out
  until `ls -a` (`hid`), and anything the player made or touched by name is
  known at once (`known`) — all `WeakSet`s keyed by file-system nodes, so
  nothing is saved and nothing leaks.
- **animation** — a queue of small timed steps (`scAct`: walk, dig, fade,
  burst…). A new command first finishes whatever is still playing (`scFlush`),
  so the picture can never fall behind fast typing. More than four changes at
  once are shown without animation.
- **self-healing** — lessons, projects, the Sandbox switch and scripts change
  the world without `runCommand`; every 240 ms the loop compares a cheap
  signature of the folder with the picture and redraws if they differ.
- **size** — `scPlan` decides how big the picture is. Beside the terminal on
  a computer the tiles are shown 2×, 3× or 4× — the largest that still leaves
  the window room for the text under the cave and a terminal of a decent
  width — and the side rail is made to fit (so a small laptop gets 576×336
  and a big screen 768×448). A phone stretches 8–12 columns over its full
  width. Name tags grow with the picture (11, 13 or 15 px).
- **drawing** — tiles of 16 logical pixels on a small canvas that CSS scales
  up. Sprites are text grids from `scene.json`, cached as small canvases. Name
  tags are real DOM text over the canvas: `scFit` gives each row of tags two
  lines and tries two arrangements, keeping the one that shortens names least.
- **for tests and tools** — `#scene` carries `data-room`, `data-lit`,
  `data-stage` and `data-busy`; every tag has `data-n` (full name) and
  `data-k` (its sprite), with class `off` while the room is dark.

**Animations** in the Menu switches the cave off (`P.anim = false`) and the
ASCII pet returns. With the system setting "reduce motion" the cave is still
drawn and still follows every command, but nothing walks, bobs or bursts. If
the scene data is missing or broken (`validateContent`), or the browser has no
canvas, the engine quietly keeps the ASCII pet.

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
"solo star". Commands: `projects`, `build [n|id]`, `stop`, `newworld`. The
Projects button opens the same list as an overlay.

## Reward puzzle and certificate
`content/puzzle.svg` is one picture; `content/puzzle.json` cuts it into
`cols × rows` jigsaw pieces — exactly one per level. Finishing level `i` wins
the piece for board cell `cells[i]`. The engine draws the pieces itself
(`pzGeom` builds the jigsaw outlines; the board is the same SVG shown through
one clip-path per piece), so replacing the picture needs no engine change.
Pieces are counted from saved progress (`P.pz`), so a save made before the
puzzle existed gets its pieces at once, and replaying the quest never takes
pieces away.

When every piece is in place the picture is complete and a **certificate**
opens (`certSVG`): one self-contained SVG with the child's name, the number
of levels and commands learned, the finished picture and the date. It can be
printed (`@media print`) or saved as a PNG. It is a keepsake built from saved
progress, not an official qualification — the wording says so.

