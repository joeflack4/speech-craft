# Play tests

Play tests start the real desktop game, play it, and check what happened. They exist because some bugs only show
with a real mouse in a real window, where ordinary tests can't reach. Each run leaves a video.

```
npm run build
npm run playtest                      # everything
npm run playtest -- edges             # looking around, with the window in five places
npm run playtest -- session           # a longer stretch of play
npm run playtest -- edges --old       # with the old mouse capture, to see the camera bug
npm run playtest -- session --my-world --only bottom
```

The mouse and keyboard are in use while a play test runs, so leave them alone until it ends. Windows only for now.

| Option | What it does |
| --- | --- |
| `--only inside,bottom,right,left,full` | Which window places to use. `session` uses the first one. |
| `--old` | Captures the mouse the way the game did before the camera fix. |
| `--my-world` | Plays a copy of the world saved by the installed game. The original is never touched. |
| `--world <folder>` | Plays a copy of that saved world. |

Without `--world`, every run starts a new world from the game's fixed seed, so the land is the same each time.

## What you get

`playtest/out/<run>/` holds `video.webm`, a picture after each check, and `result.json`. The strip at the top of
the window says what the test is doing and what it measured, so the video explains itself. The command ends with a
list of PASS and FAIL lines and a non-zero exit code if anything failed.

## How it works

- **The game** is the real Electron app, started by Playwright with its own settings folder (`playtest/lib/game.mjs`).
  Playwright presses keys and mouse buttons and reads the game's state through `window.speechcraft`.
- **Mouse movement, and Esc,** go through Windows itself (`playtest/lib/input.mjs` and `input.ps1`), so the browser
  treats them as a hand on the mouse. Movement made up inside the browser skips the part that captures the mouse,
  which is where the camera bug was.
- **Window places** (`playtest/lib/places.mjs`) are worked out from the screens Electron reports: in the middle of
  the biggest screen, hanging off its bottom, right and left edges, and full screen.
- **The main check** is `game.checkLook()`: move the real mouse right, left, down and up, and compare how far the
  view turned with how far the mouse moved. It fails if the view turned too little, or turned the other way too.

## Writing a scenario

A scenario is a file in `playtest/scenarios/` that exports `about` and `run(options)`, and returns what
`game.finish()` gives. The pieces:

```js
const game = await startGame({ name: 'my-test', window: bounds(places().inside) });
await game.enter();                     // press Play
await game.say('Walking to the tree');  // shown in the video
await game.hold('KeyW', 1500);          // hold a key
await game.press('Tab');                // press a key
await game.look(300, 0);                // real mouse movement; returns what the view did
await game.button('left');              // mouse button
await game.input.key(27);               // a real key press (Esc)
await game.checkLook('After the tree'); // the four-direction camera check
await game.expect('The bag opened', ok);
return [{ name: 'My test', ...(await game.finish()) }];
```

`session.mjs` checks the camera after every step of a longer chain. To hunt a bug that happens "sometimes", add the
steps you suspect there and let the check after each step say where it first goes wrong.
