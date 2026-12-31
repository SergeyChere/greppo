# Greppo

A safe, kid-friendly game for learning the **Linux terminal**, right in the browser.

Children explore a pretend file system with real commands, first learning each
command and then recalling it from memory. Collect the hidden letters, spell the
secret word, and watch your pet **Greppo** evolve from egg to MEGA across
**16 levels** in a 12-region world — a map that lies under fog until you get
there. Next to the terminal a pixel-art **cave** shows the folder you are in,
and every command changes it.

Nothing on a real computer is ever touched — the whole file system lives in
memory. There is no real shell and no `eval`.

## Play

Static files, nothing to install: open `index.html` in any modern browser, or play
the hosted version via GitHub Pages.

## Features

- **16 levels across 12 regions**, from navigation and files up to pipes,
  variables, permissions, processes, networking and scripts — each kept
  kid-friendly. Finished levels can be replayed from the map; that never touches
  real progress.
- **Practice**: more to do beside the quest, behind one button.
  - **Lessons**: the terminal from the first step on, taken apart point by point.
    Every lesson explains one thing, asks three questions about it ("what is in the
    file now?" — a wrong answer says why, and what to try) and lets the child do it
    a few times. The lessons come in 24 blocks — folders and paths, reading files,
    arrows, quick keys, search, pipes, patterns, sed and awk, errors, rights, programs at
    work, archives, the network, editors, scripts, loops — in three stages: Beginner,
    Confident, Skilled. Together they are a whole course: more than 300 lessons and 1600
    steps. A block opens with a level of the quest, or when the block before it is done.
  - they are played on a **real terminal**: a little Linux written for this game, with
    about 170 commands, `less`, `nano`, `vim` and `top`, quotes, loops and scripts. It
    was compared with real bash on more than a thousand lines — and like everything
    here it lives in memory only.
  - **Challenges**: one wish, many ways. The files at the start are given, the
    child does whatever he likes, and only the end is compared — mend a book,
    tidy up a mess, find the right treasure map, pass the exam. Two stars for
    solving one without a hint.
  - the Sandbox **projects** (see below).
- **A map to uncover.** The **Map** is a pixel-art adventure map: every level
  is a place on it — a house, a workshop, a bridge, a tower — and every land
  lies under fog until its level is reached. Finish a level and the fog lifts
  from the next land, a flag goes up, and Greppo walks over along the trail.
  A place under fog keeps its secret: no name, no commands, only "???". The map
  fills the window: drag it, or press "Whole map" to see all of it.
- Commands taught: `pwd ls cd cat tree mkdir touch echo cp mv rm find grep head
  tail wc sort uniq rev tr cut nl whoami date cal history chmod id du df stat ps
  kill top env which ping curl run repeat printf`, plus arrows with every command
  (`>`, `>>`, `>|`, `cat > file`, the noclobber guard), quotes, wildcards, pipes
  (`a | b | c`) and variables (`name=value`, `$name`). What an arrow does to a
  file was compared with a real bash.
- **Learn → recall** lessons with checkpoints and spaced review. A short
  **mini-article** with examples opens every lesson that brings something new.
  Task text says *what* to do but not *which* command, so children recall it; a
  **two-step Hint** reveals it gently. **Random variants** keep replays fresh.
- Help that teaches: `man ls` re-opens the lesson's page, a mistyped command
  gets "did you mean…?", and a near miss gets "Almost!" instead of silence. One
  arrow where two were needed? The game says which line was wiped, puts it back
  and asks which arrow would have kept it.
- **The cave** — the terminal as a little cartoon. The folder you are in is a
  room, sub-folders are doorways, files are things on the floor and Greppo is
  the hero, and **every command has its own action that shows what it means**:
  `ls` lights the torches, `cd` walks through a doorway, `mkdir` digs a new
  one, `cat` unrolls the file as a scroll, `>` lets the old lines of a page
  fall off before the new one is written and `>>` slides it in under them,
  `sort` makes its lines walk into order, `grep` runs a magnifier over them, a
  pipe sends the scroll through one command after another, `tree` unrolls a map
  of the tunnels, `find` sends a light into every one of them, `mv` carries a
  thing to a doorway, `chmod` snaps a padlock shut, `ps` shows the programs as
  little creatures, `ping` throws a ball to another computer… Each level has
  its own cave colours and Greppo gets new gear at every one of his 17 stages.
  **Animations** in the Menu brings the classic ASCII pet back, and "reduce
  motion" is respected.
- **The goal is in the picture.** What the step wants stands in the cave as a
  ghost: a dotted doorway for the folder to make, a pale bowl for `bowl.txt`,
  a quill and the word that must be written, a red cross on what must go,
  Greppo's shadow in the doorway to walk through. It shows *what*, never
  *which command* — and only what the step's own text says, so riddles keep
  their answers.
- **Short sounds** for what happens (the torches, the pickaxe, the scroll…),
  and **once more, slowly**: tap the cave to see the last action again.
- A free-play **Sandbox**: the child's **own world, saved** between visits,
  that unlocks commands as they are earned. After each command Greppo suggests
  a next thing to try with the child's own files, using only commands already
  learned. Each finished level opens a **Project** there — a secret base, a
  detective case, a pizza shop, a robot — a guided build with the child's own
  names. **The Sandbox is a house to furnish**: the name of a file decides
  its look (`touch lamp.txt`, `sofa.txt`, `rocket.txt`… — `things` lists
  them all), and some things change when you write into them (`echo on >>
  lamp.txt` switches the lamp on). Plus easter-eggs (`meow`, `dance`,
  `rainbow`, `fortune`, …) and mini-games: tic-tac-toe, battleship, sudoku.
- **Play and learn in turns.** The Sandbox has a timer that everybody can see: 15
  minutes, and it runs only while the child plays there. When it is over, a card
  offers something new — the next step of the quest, a lesson, a challenge — and each
  of them gives more minutes; once the whole game is done, the timer goes away. The
  Sandbox waits meanwhile **just as it was left**: the folder, the screen, the
  half-typed line, a game, a project. Now and then Greppo asks a question
  between two commands, and after the answer the play goes on exactly where it was.
- **What went wrong comes again.** A wrong answer, a step that needed the whole hint,
  a command that failed twice: questions of the same kind return, each time with other
  names, until they are answered right.
  Greppo also notices which commands the child uses there (this stays in the browser):
  what was learned but is hardly ever used comes up again in questions, tips and
  lessons, and for the favourites there is more to learn. **My commands** in the
  Menu shows it. All numbers and questions are content, not code.
- A **reward puzzle**: every finished level wins one piece of a big pixel-art
  picture. All 16 pieces complete it and open an **8-bit certificate** with
  the child's name — set in pixel letters, with the finished picture, a medal
  and Greppo himself — to print or save as a picture.
- **A light screen**: the cave, Greppo's words, the step to do now and the
  terminal — the game fills the window and the cave is drawn as big as the
  screen allows. Level, lesson and stage sit in the window bar; the rest
  (How to play, Hot keys, Story, Sound, Animations, Reset) waits in a **Menu**.
- **Full screen**: the button in the corner of the window bar (on a phone: in the
  Menu) fills the whole screen, and everything grows with it — the cave, the
  words, the map, the puzzle. (Not on an iPhone: its browser allows this only
  for videos.)
- Keyboard shortcuts in the **Hot keys** panel: `Enter`, `↑/↓` history, `Tab`
  completion, `Home/End`, `Ctrl+L` clear, `Ctrl+U`/`Esc` erase line.
- Original 8-bit intro story + chiptune. Progress saved locally in the browser.

## Tests

`npm install && npx playwright install chromium && npm test` runs a content
validator, compares the terminal with the answers of real bash, and plays the whole
game in a headless browser, every step of every block included (also on every push
via GitHub Actions). See `docs/testing.md`.

## License

MIT
