# Play tests

Play tests play the game and check what happened, and each run leaves a video. There are two ways to run them.

```
npm run build
npm run playtest                        # every scenario, quietly
npm run playtest -- survival pip        # just these
npm run playtest -- --repeat 10         # ten times over, to see that they are steady
npm run playtest -- --software          # draw without a graphics card, as a build server does
```

**Quiet** is what you get unless you ask otherwise. The game runs in a browser nobody sees, on a server of its own,
and your mouse, keyboard and speakers stay yours. It is the default so that nothing takes over the computer by
accident.

**Real** plays the desktop app in view, with the mouse moved by Windows itself. It takes over the mouse and keyboard
until it ends, so it warns first and waits eight seconds. Press Ctrl+C then to stop. Windows only.

```
npm run playtest -- --real                        # every scenario that runs this way
npm run playtest -- edges --real                  # looking around, with the window in five places
npm run playtest -- edges --real --old            # with the old mouse capture, to see the camera bug
npm run playtest -- session --real --my-world --only bottom
```

| Option | What it does |
| --- | --- |
| `--real` | The desktop app in view, with real mouse and keyboard input. |
| `--repeat <n>` | Runs what was chosen that many times. A failed round keeps its folder. |
| `--software` | Quiet runs: draws in software, with less to draw. |
| `--part 2/3` | The second of three shares of about the same length, for jobs side by side. |
| `--only inside,bottom,right,left,full` | Real runs: which window places to use. `session` uses the first one. |
| `--old` | Real runs: captures the mouse the way the game did before the camera fix. |
| `--my-world` | Plays a copy of the world saved by the installed game. The original is never touched. |
| `--world <folder>` | Plays a copy of that saved world. |

Scenarios make their own worlds from the game's fixed seed, with the time of day, the weather and what is in the bag
set as they need. `--world` and `--my-world` replace that world, so only `session` is sure to pass with them.

## The scenarios

Each takes under a minute on a computer with a graphics card.

| Name | What is played |
| --- | --- |
| `session` | Walking, breaking, placing, flying, the bag, the menu and chat, with the four-direction look check after each. |
| `survival` | Digging a tree, a workbench, a pickaxe, eating, a bed and sleeping until morning. |
| `jump` | Space pressed over and over: one jump at a time in survival, and flying in creative. |
| `bag` | The bag and a chest worked with the mouse: take, share, gather, swap, throw down, the label and the seed pictures. Quiet only. |
| `creatures` | A mossling called from the menu, hearts lost, a fight, night bringing another, the night form and a leader's pack. |
| `hunting` | A butterbun called, chased and beaten, its steak cooked in a furnace and eaten. |
| `raid` | An enemy raid on a wall: it is damaged, the raiders are beaten, the wall is repaired. |
| `garden` | Defense plants switched on, planted, and seeing off a mossling. |
| `pip` | Typing to Pip, with the offline rules: build, "it", undo, a preview with no and yes, what can't be done. |
| `map` | Asking after a camp, walking there, the map, and a boat on the lake. Then in survival: making a map, a marker, zoom kept over a reload, a small and a large window, and drawing times over a huge explored land. |
| `menu` | A new world, Esc and the menu, the parents' switches, deleting a world and bringing it back. |
| `villagers` | Flying to a village, speaking with a villager, and finding them at their doors at night. |
| `water` | Falling into a pool and climbing out onto the bank, walking and holding only Space. |
| `together` | Two players: one builds by hand, the other sees it, leaves and comes back with the same bag. Quiet only. |
| `friendly` | Two players in survival: one hits the other, the hearts go down, the switch goes off and nothing happens. Quiet only. |
| `upgrades` | Upgraded tools in the bag and in hand, seen by a second player, and the Developer drop button. Quiet only. |
| `edges` | Looking around with the window in five places on the screen. Real only. |

No model is called: Pip uses its offline rules, the server gets none of this computer's keys and reads no `.env`.

## What you get

`playtest/out/<name>/` holds `video.webm`, pictures, `result.json` and, in a quiet run, `server.log`. A second
player has a folder of their own inside. The strip at the top of the window says what the test is doing and what it
measured, so the video explains itself. The command ends with a list of PASS and FAIL lines and exits with 0 if all
passed, 1 if anything failed and 2 if it was asked for something it can't do.

A scenario that stops also prints the line it was on, what it was waiting for, and what was on the screen then: where
the player stood, whether the menu or a window was open, who had the mouse, the hotbar and the hint.

## Calling it from somewhere else

One command after `npm run build`: `npm run playtest -- --software`. It needs Node and a Chromium:
`npx playwright-core install --with-deps chromium` gets one, and without it the Edge or Chrome of the computer is
used (`PLAYTEST_BROWSER=msedge`, `chrome` or `chromium` picks one). Read the exit code, and keep `playtest/out/` when
it isn't 0. The server takes a free port from 8490 to 8499, or any if those are busy.

They run on Linux in CI, in four jobs side by side (`.github/workflows/playtests.yml`). A failed run keeps its videos. Every
run keeps one page with all its pictures, the artifact `pictures`; `npm run pictures` makes the same page from
`playtest/out`. By hand, to see whether some are steady there:
`gh workflow run playtests.yml -f scenarios="bag pip" -f repeat=5`.

The browser tests in [`e2e/`](../e2e/play.test.ts) check what players see of each other: blocks, chat, joining late. Play
tests play through the game's features instead.

## What a quiet run can't find

The browser is told that it has captured the mouse when it has not (`playtest/lib/no-capture.js`, shared with the
tests in `e2e/`). Movement, keys and buttons are the browser's own input commands. So a quiet run says nothing about:

- the real capture of the mouse, raw or plain, and how looking around feels (the stuck camera bug would pass)
- what the browser really does on Esc, and whether it lets the game capture the mouse again
- window places, full screen, screens with different scaling and more than one screen
- the desktop app itself: its window, its saved settings and keys, the installer
- sound, music, Pip's voice and the microphone
- how fast the game is on a real computer

Run `--real` for the first four after changing anything that touches them, when nobody is using the computer.

## How it works

- **Quiet** (`playtest/lib/quiet.mjs`) starts the built server with a made-up data folder, and a headless browser.
- **Real** (`playtest/lib/real.mjs`) starts the Electron app with its own settings folder. Mouse movement and Esc go
  through Windows (`input.mjs` and `input.ps1`), so the browser treats them as a hand on the mouse.
- **Both** read the game's state through `window.speechcraft`, and note what the page sends and hears
  (`page-hooks.js`).
- **Window places** (`places.mjs`) are worked out from the screens Electron reports.
- **The look check** is `game.checkLook()`: move right, left, down and up, and compare how far the view turned with
  how far the mouse moved.

## Writing a scenario

A scenario is a file in `playtest/scenarios/` that exports `about` and `run(options)`, returns a list of results,
and is named in `SCENARIOS` in `run.mjs`. Export `only = 'quiet'` or `'real'` if it can't run both ways.

```js
const game = await startGame({ name: 'my-test', world: { time: 0.4, players: { Builder: { bag: [['apple', 2]] } } } });
await game.enter();                       // press Play
await game.say('Walking to the tree');    // shown in the video
await game.walkTo([30, -40]);             // turns and walks as a player would
await game.aim([30.5, 38, -40.5]);        // turns the view with the mouse
await game.button('left');                // mouse button
await game.press('Tab');                  // press a key
await game.esc();                         // Esc
const answer = await game.ask('build me a house here');
await game.need('The bag opened', () => !!document.querySelector('#bag'));  // waits; ends the scenario if not
await game.expect('Pip built', answer.results.some((r) => r.ok));
return [{ name: 'My test', ...(await game.finish()) }];
```

Wait for a state and not for a time, so that a slow computer passes too: the build server draws a few pictures a second,
and a page that draws slowly moves slowly. Something that is over in a blink is best noted from what the server says
(`window.__play.got`). The same goes for someone standing on the ground while Space is held: they jump again at once.
Keys move the player for as long as they are down, so don't count on tapping to an exact spot: walk into something that
stops them. Where creatures are fought or watched, switch off Pip's fighting. `world.mjs` writes the saved world
(`lawn()` gives level ground), and `play.mjs` has digging, crafting, fighting and the like.

## Running the real way without taking the owner's mouse

Looked into, and not set up or tried.

- **A second Windows desktop** (`CreateDesktop`) won't do. Only the desktop that is on screen takes input: from
  another one, `SendInput` and `SetCursorPos` can't move the mouse, and switching to it takes the screen away from
  whoever is at the computer. A window there also isn't drawn by the desktop compositor, so the video would likely
  be empty.
- **Windows Sandbox** could. It is a small virtual machine with a mouse, keyboard and screen of its own, so input
  made inside it stays inside. It needs: the "Windows Sandbox" optional feature switched on (Windows 11 Pro has it,
  it is off on the development PC; needs virtualization, administrator rights and a restart); a `.wsb` file that maps
  in the repo and a portable Node read-only and `playtest/out` for writing, switches the virtual graphics card on,
  and runs `node playtest/run.mjs --real` at logon. Unsure, and to try first: whether raw mouse capture behaves there
  as on real hardware, and whether input still arrives with the sandbox window minimized (remote desktop sessions can
  stop drawing then). It has one screen, so several screens and scalings still need the real computer.
- **A separate virtual machine** (Hyper-V) has the same trade-offs, with a Windows licence and more upkeep.

## Real input on Mac and Linux

Not written, since there is no machine here to try it on. `input.mjs` would need a helper that takes the same lines
as `input.ps1` (`move`, `at`, `click`, `key`, `where`):

- **Mac:** Quartz events (`CGEventPost`), with the movement in the event's delta fields, which is what a captured
  mouse reads. The terminal needs the Accessibility permission.
- **Linux:** `xdotool mousemove_relative` under X11; under Wayland, `ydotool` and access to `/dev/uinput`. On a build
  server, X11 in a virtual screen (`xvfb`) might run the real way with nobody's mouse to take.

`places.mjs` and the key codes are Windows's too and would need the same care.
