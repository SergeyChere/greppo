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
- An arrow does to a file what it does on a real computer, and a mistake with it
  is named, explained and (in a lesson) undone.
- The real terminal answers as real bash does, and nothing it runs can get out of
  it or hold up the page.
- Every lesson of a block can be finished by its own hints and never by
  accident, on a computer and with a phone's tiles; every picture in an explanation is true. Every challenge is solved by
  its solution, not one command of it is needless, nothing is solved before
  the end, and other ways count, too. The quest and the Sandbox stay as they were.
- The cave shows what the file system holds — no more, no less — after every
  command, in both worlds, with animations off, with reduced motion and on a
  phone; and the game plays the same when the cave cannot run.
- Every command has its own action in the cave, and what an action shows is
  what the terminal printed (the scroll ends on the same lines, the tag carries
  the same number). A fault inside the cave never stops the game.
- The ghost of the goal is honest: it stands where the real thing will stand,
  it is not a thing (`ls` does not list it), it shows only names and words
  that the step's own text spells out — on every step of every project — and
  it never does a step.
- The clock of the Sandbox runs only while the child plays, only new things give
  minutes, and nothing gets lost: after a question, a few lessons or a night everything
  is where it was (the screen, the folder, the line being typed, a project, a game).
  Every question and every variant of it can be answered. What is counted is what
  worked; what went wrong comes again until it goes right, and after that what is
  hardly ever used is asked about first.
- A name with a look gets its picture (and the "written into" picture), and
  `things` lists exactly those names.
- Sounds: played when sound is on, silent (not even a sound card) when it is
  off, never a pile, never loud.
- "Once more, slowly" shows the same action again and changes nothing: no
  command runs, nothing is printed or saved.
- The map is a view of the journey: the lands that were reached are open, all
  the others are really under fog (in the pixels, not only in the data), a
  place under fog gives nothing away, and looking at the map changes nothing.
  Finishing a level opens exactly one land and always leads on to the puzzle
  piece and the next lesson — also when "Continue" is pressed at once, with
  reduced motion, and when the map cannot be drawn.
- The certificate says what it should, in pixel letters that are — dot for dot
  — the ones in `content/font.json`, for any name.
- The play screen stays light: what is always visible, what waits in the Menu
  and in "How to play", and that the game fits the window at every size — also
  with a question and its answers under the cave.

## The test suite

Six files under `tests/`, run together by `npm test` (`tests/helpers.mjs` holds
what the browser tests share):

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
  puzzle (grid = number of levels, every cell once, and a picture that is
  pixel art: a backdrop and rows of pixels, nothing with a soft edge),
  the world map (a picture without holes, in palette letters; fog colours that
  are not map colours; a place for every level, in the order of the levels,
  with a landmark; lands that are in one piece, big enough to be seen, and
  that hold their landmark whole — not even its edge may peek through the
  ragged fog; a stretch of trail between each two places; the marks the
  engine draws), the pixel letters (the right size, capitals only, and every
  glyph the certificate needs), and the cave scene (palette colours, rectangular sprites that fit a tile and
  only use palette letters, the sprites the engine needs, name rules that point
  at real sprites, one look per pet stage, colours for every level and the
  Sandbox, and the table of actions: an action for every command of the game,
  only actions the engine has — the list is compared with `index.html` — with
  the right variant, real sprites and no unknown keys; name rules with
  `word` / `has` / `ext` and a real `full` sprite, no word in two rules; the
  table of sounds: 1–8 voices of the right shape, short and quiet, every sound
  the engine plays has a recipe and every recipe is played — compared with
  `index.html`; tips may only suggest commands that exist, the Sandbox's own
  commands are read from `index.html` too), lists of files, questions with
  answers (a right answer, remarks, something to try), the pictures of the
  articles, blocks (an explanation for every lesson, lines that the real terminal
  can read, keys that are written the right way, texts that are short enough), an
  action in the cave for every command of the real terminal, and challenges (a wish that
  spells out every name it asks for and no command, an end, hints, a solution).
  Fast; the first gate in CI.
- **`tests/shell.test.mjs`** — no browser. The little computer of `shell/`:
  - **the same answers as real bash** — `tests/fixtures/bash.json` holds 1232 lines
    with what bash 5.2 printed, its exit code and the files afterwards, and 127
    sequences of keys that were typed into it. Our shell has to give the same.
    (`node tests/shell.test.mjs 'sort -k2'` runs only the lines with these words.)
    To add one: run it in a real bash first, in a folder with the files of `base`,
    and write down what happened — never what ought to happen;
  - **the box** — no `eval`, no network, no storage, nothing of the page in
    `shell/`; a loop without end, a fork bomb or a hungry pipe lets the page breathe
    and ends with Ctrl+C; a computer whose files are all gone does not stumble;
  - **the examples in the explanations** print what the explanation says.
- **`tests/blocks.test.mjs`** — headless Chromium. Every step and every challenge of
  every block is played by its own answers, first as on a computer, then as on a
  phone with nothing but the tiles that are shown. A step that cannot be done, is done
  too early or lacks a tile is found here; so are a wrong answer that is taken, a
  challenge that is solved at its start or with one command left out, a ghost in the
  cave that says more than the step, and a change in the save beside `bl`. A new
  block needs no new test; add another way for a new challenge to `OTHER`.
  (`node tests/blocks.test.mjs keys` plays one block.)
- **`tests/practice.test.mjs`** — headless Chromium. Everything behind the
  Practice button in detail, with the Arrows block as the example, and the command
  line under it:
  - **arrows on the command line** — what `>`, `>>`, `>|` and `>` alone do to a
    file, with every kind of command and with pipes; the file is opened before
    the command starts (`ls > list.txt` finds itself, the trap of `cat a b >
    a`); quotes, backslashes, `echo -n`, `echo -e`, `printf`; mistakes that must
    not cost a file (a typo, a missing folder, a locked file, noclobber); lines
    left open; everything is still there after a reload;
  - **cat > file** — the lines go into the file until Ctrl+D, nothing is run
    meanwhile, and leaving in the middle does no harm;
  - **the talk about a mistake** — one arrow where two were needed (the line is
    named and put back), two where one was needed, an empty line, the trap;
  - **every lesson of Arrows** — it begins with its explanation, whose
    pictures are tried out; no step is done by looking around; every wrong answer
    is wrong and is talked about; a step of several commands is done only at its
    end; the last hint finishes the step; the ghosts in the cave show nothing the
    text does not say; nothing else in the save changes;
  - **the words have room** — on five windows, from a low laptop to a big screen, a
    lesson is played with wrong answers and hints: every answer, the command line
    and the buttons are always in view with nothing to scroll, the cave keeps one
    size and the terminal its place, and in the quest it is as big as before; the
    same for a question in the Sandbox, a project with a long hint, the longest
    challenges, and a window that changes its size;
  - **every challenge** — solved by its solution, not solved one command earlier
    or with one command left out, and solved in other ways (`OTHER` in the test:
    add a way for a new challenge); boxes, `goal`, Start over, stars, `tidy`;
  - **the Practice button** — an old save, the notices, the tabs, the cards, shut and
    open blocks (by the quest, and by the block before), the way on to the next one, going on after a reload, `next` / `back` / `stop`, the way back from
    the Sandbox and from a project, Reset;
  - **the cave** — the page that is wiped and the page that grows, `cat a b > c`,
    shields, an arrow into another room, nothing sticks out of the picture;
  - **a phone** — answers, boxes of pieces and whole lines as tiles; every command
    of every lesson and challenge is put together from the tiles that are shown;
    both arrows are always among them; nothing is cut off;
  - blocks and challenges that are broken are reported, and the game goes on.
- **`tests/sandbox.test.mjs`** — headless Chromium. The clock of the Sandbox,
  Greppo's questions, and the Sandbox that waits as it was left. Time is played, not waited for: the page's one-second beat is
  caught (`beat`), and `secs(page, n, busy)` lets n seconds pass, with the child doing
  something all the time or nothing at all.
  - **the clock** — it runs only while the child plays (not in the quest, under a
    window, or when nobody types), survives a reload, waits for a half-typed line and
    for a text of `cat > file`, and stops a project without losing it; the card with
    its ways; minutes for new things only, never more than an hour; no clock at 100%;
  - **the questions** — asked in a quiet moment, by turns to choose and to type; after
    the answer the screen, the folder, a game and a project are where they were; a
    mistake costs one more question, three at the most, and comes again another day;
    whoever leaves finds the question at the door. **Every question of `quiz.json`**
    with all its variants, and two steps out of every block, are answered the way the
    content says;
  - **the timer** — minutes and seconds in the middle of the bar, its line, its colours,
    pale when it stands still; in every size of a window and on phones it touches nothing;
  - **the Sandbox waits as it was left** — after a lesson of the quest or of a block, an
    old level, a question, the end of the time and a reload: the folder, the screen, the
    unfinished line, the arrow key, the light, a game, a name that was asked for; the
    quest keeps a screen of its own; a broken desk, or one with foreign HTML in it, does
    no harm;
  - **what went wrong comes again** — which mistakes count (and which do not) in free
    play, the quest, a block and a project; the next question is of the same kind, the
    same one comes later with other names; each right answer takes one away; the card
    and the list in the Menu;
  - **what is used** — what is counted and what is not, the list in the Menu, which
    question, tip and lesson follow from it;
  - **a phone** — the clock, the card, the answers as tiles;
  - broken questions and numbers are reported, and without `sandbox` in the content
    the Sandbox is as free as before.
- **`tests/integration.test.mjs`** — headless Chromium via Playwright. Loads
  `index.html`, seeds `localStorage` for determinism, and drives the page like a
  child would. It covers: clean boot (no content errors), the region commands
  (`chmod` lock, pipes, variables, `ps`/`kill`, `ping`/`curl`, `run`/`repeat`),
  goal-only task text + the two-level Hint, completing a checkpoint → secret
  word → level-up (also after wandering through lessons and the map), replaying a
  finished level (and that it leaves real progress untouched), **every lesson of the
  quest on its own** (right after the page was opened each step can be done, and finds
  the files that an earlier lesson has made), random task variants,
  the Hot keys panel, file-vs-folder checks, in-level lesson review,
  mini-articles and the story → article → task order, the phone tap builder,
  and:
  - **the Sandbox world** — saved, separate from the quest world, cleared by
    Reset; `rm`/`mv` cannot destroy the home folder;
  - **free-play tips** — they use the child's own file / folder / variable,
    never suggest a locked command, stay silent after a failed one, every
    suggestion in the content runs as written, and phones offer it as tiles;
  - **Sandbox projects** — unlocking by level, own names, open steps, the
    wrong-folder tip, resume after a reload, the solo star, what happens when the
    place of a project was moved or deleted, and a run that builds **all** projects
    by following their own hints;
  - **the reward puzzle** — pieces for already finished levels, the award after
    a level-up (the map first, then the piece), graduation, the certificate
    (shown, saved as PNG), and that replaying the quest keeps the picture;
  - **the world map** — with three levels finished: sixteen places, three
    finished, one in play, twelve under fog; the pixels of the open lands show
    their landmarks, a flag on each finished place and Greppo beside the place
    in play, the pixels of every other land are fog and hide the landmark, and
    the frame is never under fog; a finished place shows its word and offers
    Replay, the place in play says "you are here", a place under fog shows
    "???" and neither its name, nor its commands, nor its word; the places work
    from the keyboard; closing the map leaves the save and the terminal byte
    for byte the same; the very beginning (one land) and the end (no fog);
    while a finished level is replayed the map shows the real journey;
  - **a new land appears** — after the story the map opens with the next land
    still under fog and nothing to choose while it moves; while the show is
    still on, the fog is seen lifting and Greppo is seen arriving; then the fog
    is gone from that land and only from it, the finished place has its flag;
    Replay is not offered during the show and pressing Map does not swallow
    it; "Continue" leads to the puzzle piece and the next lesson — also when
    pressed at once; the level is saved before the show; with every letter
    found but the word not yet typed the place is still the one in play; a
    second quest promises no piece and hands none out; with reduced motion and
    with "Animations: off" the land is simply there; after the last level the
    map says the journey is done;
  - **the map on phones, on big screens and with broken data** — on two phones, a
    phone held sideways, a tablet and two computers it fills the window from edge
    to edge, or, far, all of it is in view; every map pixel is a whole number of
    screen pixels; every place can be chosen, and then no word lies over it or
    over its name (long names, places at the edge); the map is moved with the
    mouse, the wheel and the keyboard, two fingers and Ctrl + wheel change
    between near and far, and moving it chooses nothing; a tap chooses and Replay
    starts; a smaller window refits it; without map data the old list of regions
    is shown and Replay works there; broken map data is reported, the list is
    shown and a level-up goes straight to the puzzle piece; without the cave's
    art a pin stands for Greppo;
  - **full screen** — on a laptop, two big screens and a wide one a click on the
    button fills the screen to the edges with nothing to scroll; the cave and the
    words are bigger, the terminal still has 76 letters a line and more, what the
    actions show stays inside the cave, and the map, the puzzle, the Practice
    list, the story and the windows over the game fit; one can type on at once;
    another click brings back exactly what was before; programs on the real
    terminal hear of the new size (`stty size`); on a phone the button is in the
    Menu; without the browser's help there is no button; if the browser says no,
    the game says so; F11 is noticed;
  - **the pixel picture and the 8-bit certificate** — the picture is flat
    squares (drawn at two screen pixels per pixel, every 2 × 2 block is one
    colour); the pieces are cut at right angles and still fill the picture
    exactly (the areas add up); the certificate is read out word for word
    (`aria-label`), has no ordinary font anywhere, and — drawn the way it is
    saved — every dot of every line is where `content/font.json` puts it; the
    picture of the puzzle is on it pixel for pixel and Greppo beside it; a
    Cyrillic name is pixels too, a long name is set smaller, a name the
    letters cannot spell falls back to an ordinary font; the "Master builder"
    line; on six screens (big desktop, a laptop at 125 %, a small laptop, two
    phones, an artifact frame) the whole certificate is in view — crisp where
    the screen allows, smoothed where it does not — and a smaller window refits
    it; broken or missing letters are reported and the certificate is still
    there;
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
  - **the ghost of the goal** — level 2 step by step: the dotted doorway for
    the folder to make stands exactly where the real one is then dug, it is
    not listed by `ls` and does not do the step; a star in the doorway when
    the wanted thing is in another room (or outside); a pale bowl for
    `bowl.txt`; a quill and the word for a word to write; Greppo's shadow in
    the doorway to go through; a red cross for what must go, a ghost padlock
    for what must be locked; a rename is a cross and a ghost side by side; a
    step about a typed command has no ghost; the detective's "who did it?"
    shows `solved.txt` but never the thief's name, and "do what the message
    tells you" shows nothing; the ghost steps aside while an action plays,
    works with reduced motion, and the step is done the same with the cave
    off. While **every project** is played by its hints, every ghost on the
    way is checked against the step's text (`dishonest()`);
  - **a room you furnish** — `lamp.txt`, `tv.txt`, `sofa.txt` get their
    pictures, `lampoon.txt` does not; writing into the lamp and the tv
    switches them on, and the file still holds the word; a word among
    several, in the plural or in capitals counts; every word rule of the
    data is tried with a real file (and the "written" look); `things` lists
    every name and is locked in the quest;
  - **sounds** (with a pretend sound card that records what it is asked to
    play) — the torch at the first `ls`, a pop at the second, knocks and the
    opening doorway for `mkdir`, the scroll for `cat`; six files at once make
    one sound; an action cut short stays silent; one sound card, nothing
    loud; with sound off nothing is played and no sound card is made, and the
    Menu switch turns the cave's sounds on; one sound per action with reduced
    motion; no sounds table → a silent cave that still plays;
  - **once more, slowly** — nothing to show before the first command; a click
    shows the last action again at half speed (`data-replay`, `data-slow`)
    with the same lines on the scroll; the terminal text and the save are
    byte for byte the same afterwards; `mkdir` is dug again but the folder
    exists once and is empty; `cd` starts again from where the walk began
    while the prompt never moves; a shrug can be seen again; not offered in
    another world; the sounds come again; a tap on a phone does not open the
    keyboard; with reduced motion nothing breaks; "How to play" explains it;
  - **cave sizes** — 3× on a small laptop, 4× on a big screen, 2× in a short
    or narrow window, always with a terminal of a decent width beside it and
    nothing to scroll; name tags grow with the picture;
  - **phones** — the cave runs from edge to edge (7 rows on a tall phone, 5 on
    a shorter one), the layout still fits the screen, a short screen never
    cuts off the Check button, a squeezed rail scrolls the current step back
    into view under the pinned cave, and a very short one keeps the ASCII pet;
  - **a tidy screen** — the start screen keeps the title and the explanation
    and the game hides them; six buttons and a Menu that opens above its
    button, fits the window (also on a phone held sideways), closes on Esc, on a
    click elsewhere and after a choice; "How to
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

The ghost, the sounds and the replay are readable the same way.
`goal(page)` is the list of ghosts (`#scene[data-goal]`: `door:den@5`,
`thing:bowl.txt@0`, `write:bowl.txt:food`, `gone:spare.txt`, `lock:vault.txt`,
`go:games`, `via:den`, with `..` for the way out); `wantTags(page)` the dotted
tags; `dishonest(ghosts, text)` says which name or word of a ghost the step's
text does not spell (it must return `''`). The dotted tags have class `want`
and are **not** things: `cave(page)` leaves them out, and so must anything
else that compares name tags with `ls`. The step changes a moment after the
picture has caught up, so wait about 0.3 s after `caveIdle` before reading the
ghost of the *next* step. `fakeAudio` (pass it as `init` to `freshPage`,
together with `muted: false` in the seed) replaces the sound card with one
that only writes down what it is asked to play (`window.__au`); `heard(page)`
is the list of sounds the last command played in the cave (`data-snd`).

The map is a canvas too, and it is read both ways. `mapOpen`, `mapPick(page,
i)` and `mapReplay(page, i)` press what a child would press; `mapSpots(page)`
is the state and the spoken name of every place, `mapData(page)` the numbers
on `#mapbox`, `mapSays(page)` the heading, the tag and the panel; `mapGeo(page)`
(in the test itself) says whether the map fills the window and which places have
words lying over them. And
`mapLook(page)` reads the **pixels**: for every place, how much of its land is
the colour of fog, how much of its landmark and of a flag can be seen, and how
many pixels beside it are neither map nor fog (Greppo). Use it whenever the
claim is about what is *hidden* — the data saying "fog" proves nothing about
the picture. When a level is finished the map moves for a few seconds:
`mapSettled(page)` waits for the end, `mapGo(page)` presses "Continue". To
read the first frame of the show, press `#mxGo` and read in the same
`page.evaluate` (the tests pass `mapLookFn` into the page for that).
`certRead(page)` draws the certificate the way "Save as picture" does and
compares its dots with the font; `certView(page)` says how it sits on the
screen (its width, whether all of it is in view, how many screen pixels a dot
gets).

Three helpers follow the tidy screen: `menuClick(page, id)` opens the Menu
before pressing one of its buttons, `nowText(page)` reads the step to do now,
and `allSteps(page)` opens the step list and returns every step of the lesson.

The page asks the network only for a web font; the tests block that request, so
the suite behaves the same with or without internet access.

## Running

```sh
npm install                        # Playwright (dev dependency)
npx playwright install chromium    # the browser binary
npm test                           # build content.js, validate, the shell, then the browser tests
```

`npm test` first runs `npm run build` (compiles `content/*.json` →
`content.js`), so the tests always check the freshly built registry. CI also
fails if the committed `content.js` is out of sync with the JSON.

`npm run test:content`, `test:shell`, `test:blocks`, `test:practice`, `test:sandbox`
and `test:integration` run them separately.
CI runs the same on every push/PR (`.github/workflows/ci.yml`).

## On failure
Reproduce, find the root cause, fix the code or the (genuinely wrong) test.
Never delete, weaken or skip a test to get green.
