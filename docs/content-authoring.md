# Authoring content

Content is authored as **JSON** under `content/`, never in the engine:

- `content/meta.json` — `version`, `stageNames`, `wordPool`, `knowledge`,
  `roadmap`, `review`, `sandbox` (the numbers of the Sandbox clock), and
  `levelOrder` (the level ids in play order).
- `content/levels/<id>.json` — one level each (its `id`, `word`, `title`,
  `lessons`, and `challenges` if it has any).
- `content/blocks/<id>.json` — one block each: the course beside the quest
  (lessons with their explanations, and challenges).
- `content/articles.json` — the mini-articles, keyed by lesson id.
- `content/tips.json` — Greppo's free-play tips for the Sandbox.
- `content/quiz.json` — the questions Greppo asks in the Sandbox.
- `content/projects/<id>.json` — one Sandbox project each.
- `content/puzzle.json` — the reward picture (pixel art) and how it is cut.
- `content/scene.json` — the cave: sprites, what files look like, the hero's
  look per stage, cave colours per level.
- `content/map.json` — the world map: the picture, a place for every level,
  the lands under fog, the trail.
- `content/font.json` — the pixel letters of the certificate.

`content.js` is **generated** from these by `npm run build`
(`tools/build-content.mjs`) and is committed so the site needs no build to
serve. Never edit `content.js` by hand — edit the JSON and rebuild.

Workflow: edit JSON → `npm run build` → `npm test`. (JSON has no comments; this
doc is the reference.)

## Add a lesson
Append a lesson object to a level file's `lessons` array
(`content/levels/view.json`):

```json
{"id":"view.peek", "title":"head + tail — peek at a file", "letters":[0], "tasks":[
  {"id":"view.peek.1", "show":"Show the first lines of library/poem.txt.",
   "cmd":"head library/poem.txt", "check":{"argHas":["head","poem.txt"]}},
  {"id":"view.peek.3", "ask":"Which command shows the FIRST lines of a file? Use it on library/poem.txt",
   "cmd":"head library/poem.txt", "check":{"argHas":["head","poem.txt"]}}
]}
```

Rules:
- Every `id` is unique and stable. Don't reuse or renumber ids to "tidy up" —
  progress is keyed on them.
- `letters` lists which secret-word slots this lesson fills. Across a level the
  slots must cover every index of the 5-letter word exactly once or more.
  Use `letters:[]` for a teaching interlude that awards no letter.
- A `checkpoint:true` lesson is a from-memory mix. The engine resets the player
  home and clears the screen at its start, and may append a few spaced-review
  questions for commands that went wrong or needed a hint before.
- teach tasks use `show`; recall tasks use `ask`. Both set `cmd` and `check`.

### More kinds of steps
Every step — in a lesson of the quest or of a block — may also have:

- `"start": {files}` — files put in place when the step begins (see "Lists of
  files" below), so that it does not depend on what happened before. A lesson
  may have a `start` of its own, and needs one if it uses what an earlier lesson has
  made: the world of the quest is new whenever the page is opened.
- `"why": "…"` — one or two short sentences said when the step is done: what has
  just happened, and why.
- `"hint": "…"` — the first hint in words, instead of "use the … command".
- `"cmds": ["…", "…"]` instead of `cmd` — a step that takes several commands. Its
  `check` looks at the end, so any other way counts, too.
- `"type": ["line", "line"]` — the lines typed after `"cmd": "cat > file"`.
- `"guard": true` — `set -o noclobber` is on when the step begins (`false`: off).

`` `Backticks` `` in a text show something typed: "You type `` `echo hi` ``…".

### Questions with answers
A step may be a question instead of a command. Use it for what a command cannot
ask: what is in the file *afterwards*, which of two arrows, what went wrong.

```json
{"id": "arrows.over.1", "start": {"~/pet.txt": ["cat"]},
 "ask": "pet.txt says cat. You type `echo dog > pet.txt`. What is in the file now?",
 "choose": ["only dog",
            ["cat and dog", "One arrow never adds. It wipes the file first."],
            ["only cat", "The new word is always written."]],
 "try": ["echo dog > pet.txt", "cat pet.txt"],
 "why": "The arrow took a clean sheet: cat was wiped, then dog was written."}
```

- the **first** answer is the right one; the game shuffles them. Two to four
  answers, at most 60 letters each. A bare number cannot be an answer (numbers
  choose an answer) — write "one line".
- a wrong answer is best written as `[answer, remark]`: the remark says why it is
  wrong, without giving the right one away.
- `try` — the commands that show the answer. After a wrong answer the game asks
  the child to type them and look. (Or a `hint`, if nothing can be tried.)
- a question has no `cmd` and no `check`.

## Write the task text so the child thinks
The text says the **goal**. The command belongs to the Hint button. The child
must recall *which* command does the job, not copy a ready line.

- Say what should happen and name the data: "Make a new folder called **den**",
  "From library/scores.txt keep only the lines with max, using a pipe".
- Do **not** write the command into the text — no "…: cd box/toys", no
  "(chmod -w …)", no "with cat". The validator rejects a text that contains its
  own command.
- The data the child has to type (file names, folders, words, numbers) is
  highlighted automatically — it is taken from the arguments of `cmd`, so use
  the same spelling in the text.
- A new symbol or idea may be explained in brackets: "(> puts text into a
  file)", "(.. means the folder above)".
- The **Hint** button has two steps, built from `cmd`: 1 — which command to use
  and what it does, 2 — the full command. So `cmd` must be the exact line that
  satisfies `check`.

### The text and the cave's ghost
The cave shows a ghost of what the step wants — a dotted doorway for a folder
to make, a pale bowl for `bowl.txt`, a quill and the word for a word to write
(see "The ghost of the goal" in `architecture.md`). It is made from the
step's `check`, and it shows a name or a word **only if the step's text spells
it out**. So:

- name the thing in the text (`Create a new folder called den.`) and the
  ghost appears by itself — nothing to mark in the JSON;
- a riddle stays a riddle: "Write the name of the thief into solved.txt"
  shows the file but never the name, and "do what the message tells you"
  shows nothing;
- checks about the typed command (`ran`, `argHas`, `typed`, `out`, `cat`)
  never have a ghost, so prefer a result check (`isDir`, `fileHas`, `gone`…)
  wherever the step is about making or changing something.

## Random variants (keep replays fresh)
Give a task an `alts` array of equivalent versions (same shape). Each play the
engine shows the base task or a random variant:

```json
{"id":"seek.find.2", "ask":"Find the file named robot-toy.txt",
 "cmd":"find robot-toy.txt", "check":{"out":["find","robot-toy.txt"]}, "alts":[
   {"ask":"Find the file named ball.txt",  "cmd":"find ball.txt",  "check":{"out":["find","ball.txt"]}},
   {"ask":"Find the file named beach.txt", "cmd":"find beach.txt", "check":{"out":["find","beach.txt"]}}
]}
```

Keep every variant solvable from the files seeded in `index.html` (`seed`).

## Add a command to help
Add `{"cmd": ..., "sum": ..., "try": ...}` to `knowledge` in `meta.json`. `help`
and Tab-completion read from it. `try` is an example for the child's own world:
Greppo suggests it when the command was learned but is hardly ever used in the
Sandbox (`{file}` and `{dir}` become a file and a folder that are there; nothing may
be deleted or overwritten; without `try` it is `man` and the command). A command's
first appearance across the levels (in `levelOrder`) also decides when it unlocks in
sandbox (earlier level = sooner). Every command also needs an action in the cave —
add it to `acts` in `content/scene.json` (see "The cave" below) — and a question in
`content/quiz.json`; the validator fails without them.

## Add a level / region
Create `content/levels/<id>.json`, add its `id` to `meta.json` `levelOrder` at
the right position, and (if it's a new region) set that `roadmap` region to
`"status":"ready"` with its `levelIds`. Keep `stageNames` at
`levelOrder.length + 1`. A level is also a **place on the map** (see "The
world map" below) and a **piece of the puzzle** (see "The reward puzzle") —
the validator fails until it has both.

## Checks
Prefer checking the resulting world state (`cwd`, `isFile`, `isDir`, `fileHas`,
`cat`, `locked`) over exact command text, so alternative correct solutions
pass — and so that a wrong command cannot pass by accident (`mkdir` must not
complete a "make a file" task; `chmod +w` must not complete "lock it"). Use
`ran`/`argHas` when the lesson is specifically about typing that command, and
`typed` for pipe / `$variable` lessons where the whole line matters
(`{typed:["cat","|","sort"]}`, `{typed:["echo","$pet"]}`). Variable lessons can
also use `{setVar:"pet"}` and `{varHas:["pet","dragon"]}`.

Full `check` vocabulary: `ran`, `ranArg`, `cd`, `cdHome`, `cwd`, `cat`,
`exists`, `isFile`, `isDir`, `gone`, `fileHas`, `out`, `argHas`, `typed`,
`setVar`, `varHas`, `hasDirs`, `hasFiles`, `lines`, `locked`, `procGone`,
`files`, `prints`, `has`, `lacks`, `used`, `guard`, `and`, `or`. Paths may use
`~ .. .`.

| check | passes when |
| --- | --- |
| `{"isFile":"~/a.txt"}` / `{"isDir":"~/den"}` | that path exists and is a file / a folder |
| `{"hasDirs":["~/den",3]}` / `{"hasFiles":["~/den",2]}` | the folder holds at least that many folders / files |
| `{"lines":["~/list.txt",3]}` | the file has at least 3 lines |
| `{"locked":"~/vault.txt"}` | the file is locked (`chmod -w`) |
| `{"procGone":77}` | no program with that PID is running any more |
| `{"files":{"~/a.txt":["cat","dog"]}}` | every file in the list is exactly so (see below) |
| `{"prints":["cat","dog"]}` | the last command printed exactly these lines on the screen — not into a file |
| `{"has":["cat"]}` / `{"lacks":["dog"]}` | these pieces are / are not in what the last command printed |
| `{"used":["\"","\\n"]}` | one line typed during this step has all these pieces (for "in one command") |
| `{"guard":true}` | noclobber is on (`false`: off) |

If the old text must stay, the check has to say so: `{"fileHas":[file,"yummy"]}`
alone is also true after `>` has wiped everything else. Ask for the old words,
too (`and`), or for the whole file (`files`). Then the game notices the mistake,
explains it and puts the lost lines back.

### Lists of files
`start`, the check `files` and the `end` of a challenge are written the same way:

```json
{ "~/list.txt": ["milk", "bread"],
  "~/empty.txt": [],
  "~/copy.txt": "~/library/poem.txt",
  "~/den/": true,
  "~/old.txt": false }
```

- a list of lines: the file has exactly these lines, in this order; `[]` — it is
  there and empty; a `~/` path — the same text as that file; `true` — it is
  there (a name that ends in `/` is a folder); `false` — it is not there.
- `$USER` in a line is the player's own name. Blanks at the end of a line never
  count.

The `roadmap` in `meta.json` is the 12-region map. A `"status":"ready"` region
lists its `levelIds`; `"status":"soon"` regions show as "coming soon".

## Mini-articles (shown before a lesson)
`content/articles.json` holds short illustrated intros, keyed by **lesson id**.
Before a non-checkpoint lesson starts, if an article exists for it, the game
shows it once per profile (after any story/level-up animation):

```json
"make.create": {
  "title": "mkdir & touch — make things",
  "intro": "mkdir makes a new folder; touch makes a new empty file.",
  "examples": [
    {"cmd": "mkdir toys", "desc": "makes a folder named toys"},
    {"cmd": "touch toys/ball.txt", "desc": "makes an empty file in toys"}
  ],
  "tip": "Build folders inside folders: mkdir city, then mkdir city/park."
}
```

Rules for articles (the validator checks them):
- the key must be an existing lesson id; checkpoints and "mix" lessons need
  none, but every lesson that brings a **new command or idea** should have one;
- every example needs `cmd` and `desc`, and must be something the child can
  really type at that point: a known command that is already unlocked at the
  article's level;
- write examples so that they work **when typed from the home folder**
  (`head library/poem.txt`, not `head poem.txt`). The integration tests type
  every example; the only exceptions are the delete patterns (`rm old.txt`),
  listed as `shapeOnly` in `tests/integration.test.mjs`.
- an example may also carry `"out"` (a short sample of what it prints).
- `intro` may be a list of short paragraphs — two are plenty.
- `pics` are pictures of what a command does to a file: the page before, the
  command, the page after. What is wiped is crossed out, what is new is marked.

  ```json
  "pics": [{ "have": {"pet.txt": ["cat"]}, "file": "pet.txt",
             "cmd": "echo dog >> pet.txt", "now": ["cat", "dog"] }]
  ```

  `have` — the files before (leave it out if there is none yet), `cmd` — a
  command or a list of them, `now` — the lines of `file` afterwards. A test runs
  every picture and compares. An article needs at least one example or picture.

`man <command>` re-opens the article of the first lesson that uses that
command. Add `"topics": ["pipe", "pipes"]` to make an article reachable by
other words too (`man pipes`).

## Free-play tips (the Sandbox teaches too)
When the child plays freely in the Sandbox, Greppo answers each command with
one idea for what to try next. The ideas live in `content/tips.json`, keyed by
the command that was just typed:

```json
"mkdir": [
  { "say": "Nice folder! Put a file inside it.", "try": "touch {dir}/note.txt" },
  { "say": "Folders can live inside folders.",   "try": "mkdir {dir}/secret" }
],
"ls": [
  { "say": "See the details: sizes and locks.", "try": "ls -l", "from": "guard" }
]
```

- `say` — one short sentence (at most 110 letters).
- `try` (optional) — a command to suggest, shown as "Try: …". `{file}` and
  `{dir}` become the file / folder the child just named (`mkdir zoo` →
  `touch zoo/note.txt`), so the idea is about their own things; a tip that
  needs one is skipped when the command named none. `{var}` (tips for `set`
  only) becomes the variable just made, with its `$`.
- The engine offers a tip only when every command in `try` is already earned,
  and pipes (`|`), the star (`*`) and `$variables` only from the level that
  teaches them — you do not have to mark that. Use `"from": "<level id>"` for
  what the engine cannot see, such as a flag taught later (`ls -l`).
- Special keys: `"pipe"` (after any pipe), `"set"` (after `name=value`) and
  `"_"` (the fallback, also used for commands without tips of their own).
- Never suggest something that destroys the child's work: no `rm`, and `>>`
  instead of `>`. The world is saved. The validator enforces this, and that
  every command taught in the quest has at least one tip.

## The clock and the questions of the Sandbox
How they work is told in `architecture.md` ("The Sandbox clock"). What can be changed
without touching the engine:

**The numbers** — `sandbox` in `content/meta.json`:

| key | what it is |
| --- | --- |
| `minutes` | how long one can play at first |
| `earn` | the minutes for a new `lesson`, `challenge`, `project` |
| `most` | how many minutes can be saved up |
| `ask` | `[from, to]`: a question comes after so many minutes of play |
| `again` | the most questions in a row (a mistake costs one more) |
| `owe` | the most right answers that a command which went wrong still asks for |

Take `sandbox` out, and the Sandbox has neither a clock nor questions.

**The questions** — `content/quiz.json`, a list. Each one is about one command of the
quest, or the sign `|` or `$` (`of`), and is asked once the child has used it there.
Two kinds, and every command needs at least one of them:

```json
{ "id": "quiz.mkdir.1", "of": "mkdir", "ask": "Which command makes a new folder?",
  "choose": ["mkdir", ["touch", "touch makes an empty file."], ["cd", "cd goes into a folder that is there already."]],
  "why": "mkdir is short for \"make directory\"." },
{ "id": "quiz.mkdir.2", "of": "mkdir", "ask": "Make a new folder den inside the folder box.",
  "cmd": "mkdir box/den", "check": { "isDir": "~/box/den" } }
```

- They are written like the steps of a lesson ("Questions with answers" and "Checks"
  above): three answers with the right one first, `why` after it, a remark on a wrong
  answer; or a `check` and one way to do it (`cmd` / `cmds`), with `start` for files
  that must be there. The text says the goal, not the command.
- A question is played in a fresh world of the quest (`library/`, `box/`, `games/`…),
  not in the child's own. Check what comes out, not what was typed, so that every way
  counts.
- `hint` is only needed where "what the command does" (from `knowledge`) is not enough.
- `alts` are the same question with other names, files or words. The first time the
  question itself is asked, then its variants one after the other, then it begins
  again. What went wrong comes again, so give every question at least one: whoever
  remembers only the letters of the old answer has to think. A variant is complete
  (`ask`, and `choose` + `why` or `cmd` + `check`, with its own `start`), of the same kind
  as its question, and has no `id` of its own:

```json
{ "id": "quiz.mkdir.2", "of": "mkdir", "ask": "Make a new folder den inside the folder box.",
  "cmd": "mkdir box/den", "check": { "isDir": "~/box/den" }, "alts": [
    { "ask": "Make a new folder songs in your home folder.", "cmd": "mkdir songs", "check": { "isDir": "~/songs" } }
  ] }
```

The lessons of the blocks give questions, too: their own steps are asked again, once
the lesson is done. A step that makes no sense without its lesson ("Why does `sort`
stand twice in this pipe?") says so with `"here": true`, and is left out.

## Sandbox projects
A project is a guided build in the child's own saved world. One file per
project in `content/projects/` (the file name must equal the `id`); new files
are picked up automatically.

```json
{
  "id": "base", "title": "Secret base", "icon": "🏠",
  "after": "make",
  "blurb": "Build a secret base with rooms, a bed and a sign on the door.",
  "vars": {
    "base": { "ask": "What will you call your secret base?",
              "pick": ["treehouse", "castle", "rocket"],
              "fresh": "~/{base}" }
  },
  "steps": [
    { "id": "base.1", "show": "Make a folder called {base}.",
      "cmd": "mkdir {base}", "check": { "isDir": "~/{base}" }, "in": "~" },
    { "id": "base.4", "ask": "Now invent one more room inside {base}. Any name you like!",
      "cmd": "mkdir {base}/lab", "check": { "hasDirs": ["~/{base}", 3] },
      "open": true, "in": "~" }
  ],
  "finish": "Your {base} is built, and it is saved in your world."
}
```

- `after` — the level that unlocks the project. Use **only commands taught up
  to that level** (the validator checks every step). `order` (a number) sorts
  projects that share a level.
- `vars` — `{name}` placeholders. A var with `ask` is named by the child
  (typed, or tapped on a phone; `pick` are the ideas offered and the fallback
  when the child just presses Enter). A var with `"auto": true` is picked by
  the engine from `pick` (the thief in the detective story). `fresh` is a path
  that must not exist yet — the engine refuses a name that would land on
  something the child already has. Names are one word, and a command name is
  refused. A shell variable in a command is written `$name` or `${name}` and is
  left alone.
- `setup` (optional) — things placed in the world before step 1, with
  placeholders filled: `{"dir":"~/{office}/rooms"}`,
  `{"file":"~/{office}/case.txt","text":"…"}` (optional `"rev":true` stores
  the text backwards, `"swap":["e","3"]` swaps letters — for decoding
  puzzles), `{"proc":[99,"{bot}"]}` (a pretend running program, PID > 1),
  `{"page":["{base}.greppo.world","text"]}` (a pretend web page for `curl`).
  A project where the child builds everything (like the secret base) needs no
  setup; a story to explore (the detective case) is all setup.
- `steps` — like lesson tasks: `id`, `ask` **or** `show`, `cmd`, `check`.
  Extra keys: `open:true` — an "invent your own" step: any answer that makes
  the check true counts, and the hint shows `cmd` as an example; `in` — the
  folder the step is meant to be done in (for the "that works from the folder
  …" tip); `decoys` — extra wrong tiles for the phone builder.
- Check the **result** (`isDir`, `fileHas`, `hasDirs`, `lines`, `locked`,
  `procGone`), not the typed text, so the child's own way of getting there
  counts. A step whose check is already true is skipped.
- `finish` — the closing line. What was built stays in the child's world.

Every project must be solvable from start to end by following its own hints —
the integration tests play all of them.

## Blocks (the course beside the quest)
A block takes one subject apart: every point gets an explanation, questions and
practice. One file per block in `content/blocks/` (the file name must equal the
`id`); new files are picked up automatically, and the game gets a card, a list and
the notices for it without an engine change.

```json
{ "id": "keys", "title": "Quick keys", "icon": "⌨️", "after": "make", "order": 3, "stage": 1,
  "blurb": "Edit a line, find an old command, and never type the same thing twice.",
  "lessons": [
    { "id": "keys.cut", "title": "Rub out in big bites: Ctrl+W, Ctrl+U, Ctrl+K",
      "article": { "title": "…", "intro": ["…"], "examples": [ … ], "tip": "…" },
      "tasks": [ … ] }
  ],
  "challenges": [ … ] }
```

- `after` — the level it builds on, `order` — its place among the blocks after the
  same level, `stage` — 1 Beginner, 2 Confident, 3 Skilled (the headings of the list).
- `title` — at most 20 letters: it is the name on a card. A lesson's title: 48.
- a lesson: `id` (`<block>.<name>`), `title`, `article` (written here, not in
  `articles.json`; the builder puts it there), `tasks` — at least three, and not
  only questions with answers. A lesson may have a `start`. A lesson called
  `<block>.warm` (and `<block>.warm2`, if there is a second one) repeats what the
  blocks before have taught and needs no example.
- one lesson, one point. Explain it, ask about it (what happens? why?), then let
  the child do it a few times with other files.
- every lesson begins at home on a new computer; nothing from the lesson before
  is there. Give a step what it needs with `start` or `pre`.
- a block ends with at least one challenge.

A block plays on the **real terminal** (`shell/`): anything that works in bash may
be used, nothing is locked, and no entry in `knowledge` is needed. A step there may
have more keys than a step of the quest:

| key | what it does |
| --- | --- |
| `"keys": ["Ctrl+W", "world", "Enter"]` | the solution in keys: names (`Ctrl+X`, `Alt+B`, `Enter`, `Esc`, `Tab`, `Up` …) or words typed letter by letter. With a `cmd` before it: the keys for the program the command opens |
| `"caps": ["Alt+B", "Alt+F"]` | the tiles for these keys (left out: the keys themselves); add a wrong one to make the child think |
| `"line": "echo hello wrold"` | already stands in the row when the step begins |
| `"hist": ["date"]` | commands that were "typed before", for `↑` and `Ctrl+R` |
| `"pre": ["touch -d 2026-12-01 old.txt"]` | lines the shell runs unseen when the step begins; variables stay |
| `"at": "~/box"` | the folder to stand in (a step begins at home if nothing is said; `"-"`: wherever the child is) |
| `"fresh": true` | a new computer before this step |
| `"type": ["yes"]` | the lines to type when the command asks for something |

`{you}` in any text, command or path is the player's name (`/home/{you}/box`).
A question needs `why` unless its right answer explains itself (four words or more),
and `try` or a `hint` if there is something to try; without them the Hint button
tells the explanation once more. An example of an article may have `out`: what it
prints. A test runs all of them and compares.

Besides the checks above a step of a block may use `seen`, `like`,
`code`, `var`, `mode`, `owner`, `link`, `count`, `fileLacks`, `did`, `presses` and
`test` (what they mean: `architecture.md`). The best check is the end itself
(`files`, `mode`, `cwd`). For something to be shown on the screen take `like`: any
command that prints the same counts. For a script or a function that the child
writes take `test`, and try it with other words than those in the text:
`{"test": "[ \"$(bash sum.sh 3 4)\" = 7 ]"}`. It works on a copy of the disk.

## Challenges (one wish, many ways)
A challenge says what the world should look like in the end and leaves the way
to the child. Challenges stand in the `challenges` list of a block or of a level
(`content/levels/<id>.json`; they open when that level is finished).

```json
{ "id": "arrows.c.diary", "title": "Save the diary", "icon": "📔",
  "goal": "today.txt has one new line for the diary. Put it at the end of diary.txt and lose nothing. Then make today.txt empty, but keep it.",
  "start": { "~/diary.txt": ["day 1: rain"], "~/today.txt": ["day 2: sun"] },
  "end":   { "~/diary.txt": ["day 1: rain", "day 2: sun"], "~/today.txt": [] },
  "hints": ["The old days must stay. So which arrow goes to diary.txt?"],
  "solution": ["cat today.txt >> diary.txt", "> today.txt"],
  "finish": "The diary is safe." }
```

- `id` — `<level or block>.c.<name>`. It is saved: never rename it.
- `goal` — the wish, at most 340 letters. It must spell out every name that
  `end` asks for (the boxes to tick show them), and never a command.
- `end` — the files as they must be. Whatever it does not name is free. What the
  child has to find out (which of the copies is the fake?) does not belong here,
  because the box would tell its name: put it into `also`.
- `also` — more that must be true, each with its own words for the box:
  `[{"say": "the letter is still there", "check": {…}}]`. Put a riddle here: a
  name in `say` is not checked against the goal.
- `tidy: true` — nothing extra may be left lying around (helper files must go).
- `lock` — files of `start` that are locked at the beginning.
- `hints` — one to four thoughts, from far to near. After the last one the game
  shows `solution`: one way to do it, one command after another. It is also
  shown at the end, to compare.
- `tiles` — the pieces for a phone, if those of the solution would give a riddle
  away.
- in a block also `pre`, `at`, `hist` as in a step, and `keys`: a way to do it in
  keys, for a challenge with a limit (`presses`).

A good challenge has a trap in it or more than one way, takes two to seven
commands, and tells a small story. The tests play every one: the solution
solves it, no command of the solution can be left out (except the ones that
only look), nothing is solved before the end, and for many of them other ways
are tried, too.

## The reward puzzle
Each finished level wins one piece of a big picture. All of it is in
`content/puzzle.json`:

- `title`, `caption`, the grid (`cols`, `rows`) and `cells`: the board cell
  (0 = top left, counted row by row) that each level wins, in level order.
  `cols × rows` must equal the number of levels, and every cell is used once.
  Order the cells so the picture stays a surprise (corners first, the most
  interesting part last).
- the picture itself, as **pixel art**: `palette` (one letter or digit per
  colour: `"a": "#121a45"`) and `pixels` — one text row per row of pixels, one
  character per pixel, all rows of one length (128 × 128 now). To mend a pixel,
  change its letter; to repaint, replace the rows. `npm run build` turns the
  rows into the SVG the board shows and refuses a row of another length or a
  letter that is not in the palette. Keep the picture square, and its size a
  multiple of 32 × the grid (the knobs of the pieces are cut in steps of 1/32
  of a piece — on a 128-pixel picture cut 4 × 4 that is exactly one pixel).

Adding a level therefore also means changing the grid (for example 17 levels
do not fit a rectangle — add levels in a number that does, or change the
grid to one that fits).

## The world map (`content/map.json`)
The picture behind the Map button. Every level is a **place** on it, and every
place has its **land**, which lies under fog until the level is reached.

- `title`, `caption` — the heading and the line under it.
- `w`, `h` — the size of the picture in pixels (192 × 160); `cell` — the size
  of one piece of fog (4: the fog lifts in squares of 4 × 4 pixels; it must
  divide `w` and `h`); `frame` — how many of the outermost pixels are the
  frame of the picture, which is never under fog.
- `palette` — one character per colour, as in the cave. `fog` — four colours:
  the fog, its lighter puffs, its darker hollows and its rim. They must not be
  palette colours (fog must not look like a piece of the map).
- `art` — the picture: `h` rows of `w` palette letters (no holes).
- `sprites` — the landmarks (up to 20 × 20, `.` = see-through) and the small
  marks the engine draws: `flag` (on a finished place), `piece` (rises when a
  level is finished), `pin` (Greppo, if the cave has no art), `q` (the "?" on
  a hidden place), `star`.
- `places` — one for every level, **in the order of the levels**:
  `{"level": "<level id>", "x": 60, "y": 131, "sprite": "workshop"}`. `x`, `y`
  is where the foot of the landmark stands. Keep places 20 pixels apart.
- `lands` — `h / cell` rows of `w / cell` letters: `a` is the land of the
  first place, `b` of the second… (a `.` is a cell that is never under fog).
  A land is one connected area of at least 24 cells, and a landmark stands
  wholly inside its own land — and not in the half-cell at its border with an
  earlier land, or it would peek through the ragged edge of the fog before
  its level is reached.
- `trail` — one stretch between each two places, as steps `"x,y x,y …"` from
  beside the one to beside the other, no more than 8 pixels apart. Greppo
  walks along it when a level is finished. (The dashes of the trail that are
  *seen* on the map are part of `art`.)

**To add a level:** paint (or reuse) a landmark, add its place at the right
position in `places`, give it a land by changing the letters of some cells in
`lands` (the lands after it move one letter on), and add a stretch of trail
to it. The validator names whatever is still missing.

The map never shows what is under the fog: a hidden place has no name, no
commands and no word — only "???" and when its fog will lift. Do not put
names of later levels into `title` or `caption`.

## The pixel letters (`content/font.json`)
The certificate is set in them. `w`, `h` — the size of a letter in dots
(5 × 7); `glyphs` — one entry per character: `h` rows of `w` characters, `#`
is ink and `.` is paper:

```json
"A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"]
```

There are capitals only (a small letter is set as its capital), digits, a few
signs, a star, a heart, and the Cyrillic alphabet. The certificate needs
`A`–`Z`, `0`–`9`, the space and `. , ! ? - : ' / >` and `★`. A player's name
with a character that has no glyph is set in an ordinary font — add the glyph
here and it becomes pixels.

## The cave (`content/scene.json`)
The pixel-art room next to the terminal is drawn from data. Nothing here needs
an engine change — except a brand-new *kind* of action (see `acts` below).

**`palette`** — one letter per colour: `"g": "#6ee787"`. A dot (`.`) always
means "see-through" and cannot be a colour.

**`sprites`** — every picture is a list of text rows, one character per pixel:

```json
"key": [
  ".aaa.......",
  "a...a......",
  "a...aaaaaaa",
  "a...a..a.a.",
  ".aaa...a.a."
]
```

All rows of a sprite have the same length, every letter is in the palette, and
a sprite is at most 16×16 (one floor tile). Things stand on the floor, so draw
them touching the bottom row. Names are lower-case (`my_thing`).

**`things`** — what a file looks like, decided by its name. The first rule that
matches wins; a file that matches none is a blank `paper` while it is empty
and a written `scroll` once it has text:

```json
{ "word": ["lamp", "light"], "sprite": "lamp", "full": "lamp_on" },
{ "has": ["pizza", "menu", "food"], "sprite": "pizza" },
{ "ext": [".sh"], "sprite": "bot" }
```

- `word` matches a **whole word** of the name (`lamp.txt`, `my-lamp2.txt`,
  `lamps.txt` — but not `lampoon.txt`); use it for everyday things, so that a
  child's own file names do not turn into furniture by accident. Words are
  lower-case letters only, and each word belongs to one rule.
- `has` matches anywhere in the name, `ext` only at its end; both are written
  in lower case (names are compared in lower case).
- `full` (optional) is the sprite of the same thing once something is written
  into the file: the lamp switched on, the bowl full. Draw both sprites the
  same size.

To give the files of a new lesson or project their own look, draw a sprite and
add a rule — put specific rules above general ones. The first word of every
rule is what the Sandbox command `things` lists, so the list grows by itself.

**`stages`** — the hero's look at each pet stage, in the order of `stageNames`
in `meta.json` (one entry per stage, no more, no less):

```json
{ "base": "hero", "gear": [["g_cape", -1, 3, "back"], ["g_crown", 0, -2]] }
```

`base` is the body sprite. Each piece of `gear` is `[sprite, x, y]`, counted
in pixels from the top-left corner of the body; add `"back"` to draw it behind
the body (a cape). The engine swaps the body for `hero_walk`, `hero_blink`,
`hero_happy` and `hero_huh` by itself, so those must stay the size of `hero`.

**`biomes`** — the cave colours of each level, in level order (one per level),
and **`sandbox`** for the child's own world: `floor`, `rock` (the walls),
`face` (the lit edge of the wall and the door frames) and `ore` (the sparkles).
Adding a level means adding a biome.

**`acts`** — what Greppo does for a command that changes nothing in the room
(a command that *does* change the folder needs no entry: the change itself is
shown — a new doorway is dug, a removed thing is smashed, and so on). One entry
per command:

```json
"sort":  {"fx": "sheet", "how": "sort"},
"tr":    {"fx": "sheet", "how": "swap", "file": 2},
"kill":  {"fx": "zap", "prop": "bolt"},
"dance": {"fx": "dance", "prop": "note", "toy": true},
"help":  "man"
```

- `fx` — the action, one of the list below.
- `how` — the variant, for the four actions that have several.
- `prop` — the sprite the action holds up or uses as its icon. Draw a new
  sprite and name it here to change the look.
- `file` — for `sheet` only: which word after the command is the file
  (`0` the first — the default, `2` the third, `-1` the last).
- `toy` — `true` for a Sandbox toy: in the quest it only shows a padlock.
- a plain name (`"help": "man"`) means "the same as that command".

Two entries are not commands: `pipe` (a line with `|`) and `set`
(`name=value`).

| `fx` | what it shows | `how` |
| --- | --- | --- |
| `light` | the torches flare up and the room is lit (`ls`, with its `-a`, `-l`, pattern and folder forms) | |
| `sign` | a signpost with the path over Greppo's head | |
| `here` | a pin: you are already here | |
| `map` | the map of the tunnels below a folder | |
| `sheet` | the file unrolls as a scroll, and its lines do what the command does | `read` as it is · `top` / `bottom` tear, keep five lines · `sort` lines walk into order · `uniq` repeats are squeezed out · `mirror` lines turn over · `swap` letters change · `cut` a piece of each line stays · `number` lines get numbers · `count` lines are counted, then totals · `search` only lines with the word stay (with no file named: a magnifier runs across the room) |
| `pipe` | the scroll goes through every command of the pipe in turn | |
| `search` | a light looks into every tunnel; where the file is gets a tag | |
| `say` | a speech bubble and its echo (with `>`: the words fly into the file) | |
| `change` | for a command that changes files, when the change cannot be seen from here: Greppo goes to the doorway it happened behind (or pokes the thing, if there was nothing to change) | `in` something went in · `out` something was taken out · `dig` a folder was made · `copy` a copy went in |
| `tell` | one line on a sign over Greppo's head, with `prop` as its icon | `me` with a happy jump · `time` the icon is a clock, the hands spin · `where` a path (a shrug if "not found") · `keep` "name = value", the value drops in |
| `card` | an ID card with Greppo's picture and the words that were printed | |
| `calendar` | the printed calendar on a board, the 1st ringed | |
| `gauge` | a tank filled as far as the disk is used | |
| `inspect` | a magnifier over the thing, and its details on a board | |
| `weigh` | the thing on the scales, with its size | |
| `crew` | the running programs as little creatures | `list` · `busy` with a bar each |
| `zap` | the program with that number is struck off the list | |
| `shelf` | every `NAME=value` line as a labelled box | |
| `trail` | footprints, and the last commands by name | |
| `bounce` | a ball to another computer and back, then it is awake | |
| `fetch` | a paper plane fetches a page, which unrolls | |
| `wake` | a script is read out line by line (then the cave shows what it did) | |
| `loop` | round and round "×N" (then what the repeated command does) | |
| `book` | Greppo holds up the open book | |
| `sweep` | a broom from wall to wall | |
| `dance`, `visitor`, `rainbow`, `sparkle`, `crystal`, `wave` | the Sandbox toys | |

A new command in `knowledge` must get an entry here (the validator insists):
pick the action whose picture *means* what the command does. If none does,
that is the one case where the engine needs a new action (`SC_FX.<name>` in
`index.html`, then add the name to the list in `tests/validate-content.mjs`).

**`sounds`** — the short sounds of the actions. A sound is a list of 1–8
voices; a voice is

```json
"open": [["noise", 1200, 350, 0, 0.26, 0.042, 0.2], ["sine", 300, 640, 0.04, 0.2, 0.05, 0.3]]
```

`[wave, from Hz, to Hz, start s, length s, loudness, held part]`: the wave is
`sine`, `triangle`, `square`, `sawtooth` or `noise` (hiss through a filter
that slides between the two pitches); the pitch slides from the first number
to the second; `start` delays the voice; `length` is 0.01–1 s; `loudness` is
at most 0.25; the optional seventh number (0–0.9) is how much of the length
is held at full loudness before it fades — leave it out for a knock, use
0.3–0.5 for a whoosh. A whole sound lasts 1.2 s at most, and voices that
sound together may add up to 0.4.

The engine plays sounds by name (`scSnd('open')` in `index.html`). The
validator insists that every name the engine plays has a recipe and every
recipe is played, so a new sound is: a recipe here, and one `scSnd` call at
the moment of the action. Keep a new sound as quiet as its neighbours:
compare its loudness numbers with a recipe of the same kind (hiss needs
about the same number as a tone — the engine makes up for the difference).
Small phone speakers hardly play anything below 300 Hz, so give a low thud a
`square` voice or a hiss beside it.

A few sprites are used by the engine by name and must exist: `hero` and its
four poses, `egg`, `egg_crack`, `egg_peek`, `pick1`, `pick2`, `paper`,
`scroll`, `crate`, `lock`, the bubble icons `i_huh`, `i_bang`, `i_star`,
`i_read`, `i_write`, `i_pin`, `i_map`, `i_lock`, `i_magic`, `i_dots`, and the
tools of the actions: `map`, `magnifier`, `scissors`, `lantern`, `quill`,
`padlock`, `critter`, `pc`, `pc_on`. A sprite named `<prop>2` (`gear2`,
`openbook2`) is the second frame of a prop that turns or flips.

## Validation
`npm run build` fails on malformed JSON, a missing `levelOrder` entry, a level,
project or block file whose `id` doesn't match its filename, a project or a
block whose `after` is not a level, a lesson of a block without an article, a
puzzle picture with rows of different length or a letter that is not in its
palette, scene or map data without a palette or with a ragged sprite, a map
whose picture or lands have the wrong size, or a pixel letter of the wrong size.
After building, the engine's `validateContent()` runs on load and reports (in
the terminal): duplicate ids, non-5-letter words, missing tasks/checks, recall
tasks (and variants) without a `cmd`, uncovered letter slots, `ready` regions
pointing at unknown levels, broken projects, blocks and challenges, questions of the
Sandbox without answers or a check, wrong numbers of its clock, a puzzle
whose piece count does not match the levels, scene data that points at missing
sprites, lacks a look per stage / colours per level, or whose `acts` name an
action or a sprite that does not exist (the game then keeps the ASCII pet), a
map without a place for every level or with a missing sprite (the Map then
shows the list of regions), and a pixel letter of the wrong size (the
certificate is then set in an ordinary font).
The same checks and many more (check shapes, give-away task texts, article
examples and pictures, project placeholders and commands, lists of files,
questions with answers, the length of what a child has to read, the commands
and names in every block and challenge, the puzzle grid and its pixel picture,
every scene sprite, rule, stage look and colour, an action for every command,
every rule of the map above, and the glyphs the certificate needs) run headless
in `tests/validate-content.mjs` — see `testing.md`.
