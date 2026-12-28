# Greppo

A safe, kid-friendly game for learning the **Linux terminal**, right in the browser.

Children explore a pretend file system with real commands, first learning each
command and then recalling it from memory. Collect the hidden letters, spell the
secret word, and watch your ASCII pet **Greppo** evolve from egg to MEGA across
**16 levels** in a 12-region world map.

Nothing on a real computer is ever touched — the whole file system lives in
memory. There is no real shell and no `eval`.

## Play

It's a single self-contained `index.html`. Open it in any modern browser, or
play the hosted version via GitHub Pages.

## Features

- **16 levels across 12 regions**, from navigation and files up to pipes,
  variables, permissions, processes, networking and scripts — each kept
  kid-friendly. A world **Map** shows progress; finished regions can be
  replayed in a **Practice** run that never touches real progress.
- Commands taught: `pwd ls cd cat tree mkdir touch echo cp mv rm find grep head
  tail wc sort uniq rev tr cut nl whoami date cal history chmod id du df stat ps
  kill top env which ping curl run repeat`, plus wildcards, pipes (`a | b | c`)
  and variables (`name=value`, `$name`).
- **Learn → recall** lessons with checkpoints and spaced review. A short
  **mini-article** with examples opens every lesson that brings something new.
  Task text says *what* to do but not *which* command, so children recall it; a
  **two-step Hint** reveals it gently. **Random variants** keep replays fresh.
- Help that teaches: `man ls` re-opens the lesson's page, a mistyped command
  gets "did you mean…?", and a near miss gets "Almost!" instead of silence.
- An evolving, animated ASCII pet (17 stages) that motivates finishing.
- A free-play **Sandbox**: the child's **own world, saved** between visits,
  that unlocks commands as they are earned. After each command Greppo suggests
  a next thing to try with the child's own files, using only commands already
  learned. Each finished level opens a **Project** there — a secret base, a
  detective case, a pizza shop, a robot — a guided build with the child's own
  names. Plus easter-eggs (`meow`, `dance`, `rainbow`, `fortune`, …) and
  mini-games: tic-tac-toe, battleship, sudoku.
- A **reward puzzle**: every finished level wins one piece of a big picture.
  All 16 pieces complete it and open a printable **certificate** with the
  child's name.
- Keyboard shortcuts behind a **Hot keys** panel: `Enter`, `↑/↓` history, `Tab`
  completion, `Home/End`, `Ctrl+L` clear, `Ctrl+U`/`Esc` erase line.
- Original 8-bit intro story + chiptune. Progress saved locally in the browser.

## Tests

`npm install && npx playwright install chromium && npm test` runs a browserless
content validator plus headless integration tests (also on every push via
GitHub Actions). See `docs/testing.md`.

## License

MIT
