# Bingo Caller

A 75-ball bingo caller that runs in any browser. Plain HTML, CSS and JavaScript, no build step.

## Features

- Random draws (uses `crypto.getRandomValues`), with the current ball, last three calls and full history
- Optional voice announcements ("G 46. G 4 6.")
- Auto-call with a countdown (interval set in Settings)
- Pattern picker with a preview: Regular, Four Corners, Postage Stamp, X, Plus, T, L, Picture Frame, Blackout
- Click any number on the board to mark or unmark it by hand (handy with a physical ball cage)
- Undo, new game, game counter, prize, editable title
- Saves progress in the browser, so a refresh doesn't lose the game

Keyboard: `Space` call, `A` auto, `U` undo, `F` fullscreen.

## Run locally

Open `index.html` in a browser.

## Publish with GitHub Pages

1. Push this repo to GitHub.
2. On GitHub, go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*, pick `main` and `/ (root)`, then **Save**.
4. After a minute the site is live at `https://<your-username>.github.io/bingo_app/`.
