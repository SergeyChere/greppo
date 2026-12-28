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
  and placeholders, a tip for every taught command, nothing destructive), and
  the puzzle (grid = number of levels, every cell once, no scripts in the
  picture). Fast; the first gate in
  CI.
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
  - no uncaught page errors anywhere.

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
