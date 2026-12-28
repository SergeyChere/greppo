# Testing

Every change needs a test; integration tests are required (Definition of Done).

## What to cover
- Content registry validates (no duplicate ids, words are 5 letters, every
  letter slot covered, recall tasks have a `cmd`).
- A lesson can be completed and awards its letter; a checkpoint resets home.
- Commands behave in the virtual world (navigation, create/edit, search,
  head/tail/wc/sort/uniq), and never touch anything real.
- Progress saves to `localStorage` and restores after reload; migration pads to
  the current number of levels without resetting.
- Help is built from `knowledge`; sandbox games and easter eggs are blocked
  outside sandbox mode.
- The Sandbox world is saved separately and never mixes with the quest world;
  every project can be built from start to end; pieces of the reward puzzle
  follow saved progress and are never lost.
- New content is checked like code: a task text must not give its command
  away, an article example must be typeable, a project may only use commands
  the child already has.
- The cave shows what the file system holds — no more, no less — after every
  command, in both worlds, with animations off, with reduced motion and on a
  phone; and the game plays the same when the cave cannot run.
- Every command has its own action in the cave, and what an action shows is
  what the terminal printed (the scroll ends on the same lines, the tag carries
  the same number). A fault inside the cave never stops the game.
- The play screen stays light: what is always visible, what waits in the Menu
  and in "How to play", and that the game fits the window at every size.

## The test suite

Two files under `tests/`, run together by `npm test`:

- **`tests/validate-content.mjs`** — no browser. Loads `content.js` in a sandbox
  and checks the registry: unique stable ids, 5-letter words, every letter slot
  covered, valid tasks and `alts` variants, known `check` keys with the right
  argument shapes, **no task text that contains its own command**, a 12-region
  roadmap whose `ready` regions point at real levels, `stageNames` length =
  levels + 1, a well formed review map, articles (a real lesson, examples with
  `cmd` + `desc` that use known, already unlocked commands), projects (unique
  ids, declared `{placeholders}`, sane names and setup, every step with
  `ask`/`show` + `cmd` + `check`, only commands taught by the unlocking level),
  every level command present in `knowledge`, free-play tips (known commands
  and placeholders, a tip for every taught command, nothing destructive), the
  puzzle (grid = number of levels, every cell once, no scripts in the picture),
  and the cave scene (palette colours, rectangular sprites that fit a tile and
  only use palette letters, the sprites the engine needs, name rules that point
  at real sprites, one look per pet stage, colours for every level and the
  Sandbox, and the table of actions: an action for every command of the game,
  only actions the engine has — the list is compared with `index.html` — with
  the right variant, real sprites and no unknown keys). Fast; the first gate
  in CI.
- **`tests/integration.test.mjs`** — headless Chromium via Playwright. Loads
  `index.html`, seeds `localStorage` for determinism, and drives the page like a
  child would. It covers: clean boot (no content errors), the region commands
  (`chmod` lock, pipes, variables, `ps`/`kill`, `ping`/`curl`, `run`/`repeat`),
  goal-only task text + the two-level Hint, completing a checkpoint → secret
  word → level-up (also after wandering through lessons and the map), practice
  mode (and that it leaves real progress untouched), random task variants,
  the Hot keys panel, file-vs-folder checks, in-level lesson review,
  mini-articles and the story → article → task order, the phone tap builder,
  and:
  - **the Sandbox world** — saved, separate from the quest world, cleared by
    Reset; `rm`/`mv` cannot destroy the home folder;
  - **free-play tips** — they use the child's own file / folder / variable,
    never suggest a locked command, stay silent after a failed one, every
    suggestion in the content runs as written, and phones offer it as tiles;
  - **Sandbox projects** — unlocking by level, own names, open steps, the
    wrong-folder tip, resume after a reload, the solo star, and a run that
    builds **all** projects by following their own hints;
  - **the reward puzzle** — pieces for already finished levels, the award after
    a level-up, graduation, the certificate (shown, saved as PNG), and that
    replaying the quest keeps the picture;
  - **learning aids** — `man`, typo suggestions, "Almost!" feedback;
  - **clearer lessons** — reworded texts, real lock/unlock checks, new articles
    and that **every article example works when typed from home**;
  - **robust input** — odd words (`constructor`, `__proto__`), commands with
    nothing after them and unknown names never raise an error;
  - **the cave** — it starts dark and `ls` lights it with exactly the names
    `ls` lists; `cd` changes the room; `mkdir`, `touch`, `echo >`, `cp`, `mv`,
    `rm`, `rm -r` and `ls -a` each change the picture the way they change the
    folder; a locked or unknown command changes nothing; a crowded folder
    counts what does not fit and its name tags never overlap; the hero's look
    follows the pet stage through a level-up; quest and Sandbox each have their
    own cave; "Animations: off" is saved and brings the ASCII pet back; reduced
    motion still follows every command; broken or missing scene data is
    reported and the game carries on; on a small laptop screen the terminal
    grows to fill its column next to the cave;
  - **every command has its own action** — `cat` unrolls the file as a scroll
    with the lines the terminal printed; `head`, `tail`, `sort`, `uniq`, `rev`,
    `tr`, `cut`, `nl`, `wc` and `grep` each leave the scroll showing exactly
    their output; a pipe shows one chip per step and ends on the pipe's
    output; `tree` unrolls a map with a chamber for every folder, a dot for
    every file and Greppo on the room he is in; `find` and `grep word` tag the
    right doorways and things; every change (`mkdir`, `touch`, `echo >`, `cp`,
    `mv`, `chmod`, `rm`, a change behind a doorway) and every other command
    (`pwd`, `whoami`, `id`, `date`, `cal`, `history`, `du`, `df`, `stat`,
    `ps`, `top`, `kill`, `env`, `name=value`, `which`, `ping`, `curl`, `run`,
    `repeat`, `man`, `help`, `clear`, the Sandbox toys) plays the action that
    belongs to it and shows the right words or numbers; mistakes, locked
    commands and toys outside the Sandbox get their own reactions; the next
    command sweeps the last action away; everything stays inside the picture,
    also in the two phone sizes; the whole catalogue also runs with reduced
    motion; a table of actions that is missing or names something unknown is
    reported; a story of 24 commands prints the same and leaves the same
    folders with the cave on and off; and when something inside the cave is
    broken on purpose, the terminal still answers;
  - **cave sizes** — 3× on a small laptop, 4× on a big screen, 2× in a short
    or narrow window, always with a terminal of a decent width beside it and
    nothing to scroll; name tags grow with the picture;
  - **phones** — the cave runs from edge to edge (7 rows on a tall phone, 5 on
    a shorter one), the layout still fits the screen, a short screen never
    cuts off the Check button, a squeezed rail scrolls the current step back
    into view under the pinned cave, and a very short one keeps the ASCII pet;
  - **a tidy screen** — the start screen keeps the title and the explanation
    and the game hides them; six buttons and a Menu that opens above its
    button, closes on Esc, on a click elsewhere and after a choice; "How to
    play" holds the explanations; the window bar shows the secret letters,
    level, lesson and stage; the task panel shows one step and
    opens to the whole list; Greppo does not repeat the step; the short
    welcome, the one-line Sandbox intro and the `games` list; the six buttons
    fit a phone;
  - no uncaught page errors anywhere.

The cave is a canvas, so the tests read its state instead of its pixels:
`#scene` carries `data-room`, `data-lit`, `data-stage` and `data-busy`, and
every name tag is a real element (`data-n`, `data-k`, class `off` while the
room is dark). Wait for `data-busy="0"` (the `caveIdle` helper) before
asserting on what a command changed.

What an action shows is readable too. `act(page)` is the name of the action
the last command played (`#scene[data-act]`: `sheet:sort`, `map`, `dig`,
`carry`, `shrug`…); `sheet(page)` returns the scroll or board — its title, the
rows in the order they are shown, the marked words, the pipe's chips, the
totals; `tags(page)` the texts of the small tags and signs; `caveMap(page)`
the chambers of the map; `overlayFits(page)` says what sticks out of the
picture (nothing should); `caveErr(page)` must stay empty. Compare the rows
with what the terminal printed (`lines(await out(page)(cmd))`) rather than
with text typed into the test, so the test keeps proving that the cave and the
terminal agree. An action lasts a few seconds: assert right after `caveIdle`.
For a long list of commands open the page with `reducedMotion: 'reduce'` —
every action then shows its result at once.

Three helpers follow the tidy screen: `menuClick(page, id)` opens the Menu
before pressing one of its buttons, `nowText(page)` reads the step to do now,
and `allSteps(page)` opens the step list and returns every step of the lesson.

The page asks the network only for a web font; the tests block that request, so
the suite behaves the same with or without internet access.

## Running

```sh
npm install                        # Playwright (dev dependency)
npx playwright install chromium    # the browser binary
npm test                           # build content.js, validate, then integration
```

`npm test` first runs `npm run build` (compiles `content/*.json` →
`content.js`), so the tests always check the freshly built registry. CI also
fails if the committed `content.js` is out of sync with the JSON.

`npm run test:content` and `npm run test:integration` run them separately.
CI runs the same on every push/PR (`.github/workflows/ci.yml`).

## On failure
Reproduce, find the root cause, fix the code or the (genuinely wrong) test.
Never delete, weaken or skip a test to get green.
