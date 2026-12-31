# Testing

Nothing here calls a model, opens a visible window or takes the mouse or microphone.

## Before every commit

```
npm run typecheck
AGENT=stub npm test
```

`AGENT=stub` keeps Pip offline. `npm test` runs the unit and server tests (`packages/*/test`) and the effects library's.

## The bot player

`packages/bot/src/bot.ts` is a player without a browser. It joins (with an invite code if needed), walks, places and
breaks blocks, chats, asks Pip, attacks, leaves and comes back, and keeps its own copy of the world so that two copies
can be compared. The server tests (`client-kit.ts`), the load test and the smoke test all use it.

## What each kind covers

| Tests | Where | What |
|---|---|---|
| Server | `packages/server/test/*.test.ts` | rules, features, saves, who may enter |
| Bot | `bots.test.ts` | the bot does what a player does |
| Same world | `bots-same-world.test.ts` | five players and Pip change one spot at once; all copies, a late joiner's and the save agree |
| Bad network | `bots-network.test.ts` | delay and jitter, a cut while building, a slow reader, two windows with one session. `packages/bot/src/proxy.ts` makes the trouble |
| Load, short | `bots-soak.test.ts` | the load test for 6 s with loose limits, after the other tests |
| Old saves | `old-worlds.test.ts` | a world saved by each past release opens with everything in it, is played in and saved ([how they are made](../packages/server/test/old-worlds/README.md)). For each new release: `npm run old-world -- v0.14.0` |
| Saving | `saving.test.ts` | a save is one moment of the world, a program stopped at any time leaves a whole one, the newest is last |
| Random players | `random-player.test.ts` | three players doing anything at random in eight worlds, held to the rules below |
| Smoke, local | `bots-smoke.test.ts` | the smoke test against a server of its own |
| Browser | `e2e/` | the real page in headless browsers: `npm run e2e`. At night in [Firefox and WebKit](#firefox-and-webkit) too |
| Pictures | `e2e/pictures.test.ts` | every item, every creature and the first characters against approved pictures; on the build server the bag and chest windows too |
| Cost of drawing | `e2e/draw-cost.test.ts` | draw calls, triangles and memory at three fixed places, with limits |
| Playtest | `playtest/` | see [playtest.md](playtest.md) |

Coming back within and after the wait is covered there and in `coming-back.test.ts`.

## Chance

Every test starts `Math.random` from `TEST_SEED` (1 unless given) and its own name (`testing/chance.ts`), so luck is the
same alone and in the whole suite, and on every computer. A failure prints the command that shows it again.

```
npm run steady                                        the suite 10 times, each with other luck
npm run steady -- packages/server/test/raid.test.ts --times 50
npm run steady -- --at-once 3                         three runs side by side, for tests that mind a busy computer
npm run steady -- --e2e --times 5                     the browser tests, after `npm run build`
```

It lists what didn't always pass, how often, and with which seeds.

A test that waits for the game should wait for the world's own time (`server.rooms.get('main').game.clock`), not for the
clock on the wall: on a busy computer the world runs slower.

## Random players

```
npm run random-player                                 20 new worlds, a minute of play in each
npm run random-player -- --seed 7 --show              world 7 again, telling each step
npm run random-player -- --seeds 300 --minutes 3 --players 4
npm run planted                                       puts nine known bugs into a scratch copy, one at a time, and expects each to be caught
```

`packages/bot/src/random-player.ts` runs the real server in one process, with pretend time and pretend wires
(`pretend.ts`), so a minute of play takes a second or two and the same seed plays the same game. The players use the
browser game's own movement. They walk, dig, place, craft, move things with every kind of click, use chests, furnaces and
workbenches, eat, throw, fight creatures and each other, die, sleep, dress, fish, row, ask Pip, change settings and
characters, leave, are cut off and come back, and the server restarts under them.

What must hold, whatever they do (`random-rules.ts`):

- nothing is copied or lost: bags, hands, armor, Pip's things, chests, furnaces and the ground are counted before and
  after each message and each beat of the world. Only what Pip builds with, boats, and seeds found by tilling are not counted
- every number is a number, and hearts and hunger stay in range
- nobody is stuck: not inside a block, and never unable to step or climb onto free ground right beside them
- after messages have arrived, every page shows the server's blocks, players, creatures, bag, hand, hearts and settings
- a save read back is the same world, and one made while they play says to the letter what the world was when it began
- the server writes no error

A new way to play goes into `Actor` as one more thing to choose. A new message that only moves things goes into `MOVES`.

## Approved pictures

`e2e/pictures.test.ts` draws them on their own, in software, with nothing moving. When one differs, the test names it and
leaves `e2e/artifacts/<name>-difference.png`, with what changed in pink. If the change is meant:
`UPDATE_PICTURES=1 npm run e2e -- pictures`, look at `e2e/approved`, and commit it. The two windows hold letters, which
every system draws its own way, so they are approved from the build server: take `window-*-now.png` from the
`e2e-failures-1`, `-2` or `-3` artifact of the run (the share that ran the pictures).

## How much drawing costs, and how long frames take

The build server has no graphics card, so it can't say how smooth the game is. It counts what doesn't depend on one.
Both use the same three places (`playtest/lib/scene.mjs`): a meadow with trees, a village with villagers and animals,
and a square of small houses with creatures and another player. The seed, noon, clear weather and everybody's place are
fixed.

**In CI**, as part of `npm run e2e`, `e2e/draw-cost.test.ts` counts draw calls, triangles, geometries, textures and the
page's memory at each place (Normal detail, 4 chunks, 640x400). Each may be 10% over the approved number, memory 20%.

```
npm run draw-cost                  count and compare
npm run draw-cost -- --approve     a meant change: write the new numbers to e2e/approved/draw-cost.json, then commit it
npm run draw-cost -- --runs 10     ten times over, to see that they are steady
```

**On a computer with a card**, `frames` plays the places in a hidden browser (never a window), at 1920x1080, Normal
detail and 8 chunks. After warming up it turns the view once round at each place and prints the frame times: median,
95th, 99th, worst, and the share over 16.7 and 33 ms, with the card's name. The frame rate isn't held to a screen's,
and each frame waits for the card to finish it, so compare these times with each other, not with the game's own meter.
Results are saved in `playtest/out/frames/` (ignored by git).

```
npm run frames                           measure this folder
npm run frames -- --compare last         and compare with the result saved before (or a file's)
npm run frames -- --against origin/main  measure that commit and this folder in turns, and compare: before and after
```

It takes 3 rounds (`--rounds`). A difference is called inside the noise unless it is bigger than the rounds differ
among themselves, no round of one side reaches the other's, and it is at least 0.4 ms or 10% (median), 1 ms or 20%
(95th), or 3 ms or 40% (99th). The worst frame is only shown. `--against` builds the other commit in
`playtest/out/against/` with the libraries installed now. It says when it drew in software, when the page was held
back as hidden, and how busy an Nvidia card was before the start. Don't trust times taken while somebody plays or does
other heavy work on the computer.

## How much of the code runs

`npm run coverage` for the unit and server tests (`coverage/index.html`). For the browser game, `testing/browser-coverage.mjs`
says how much of it the play tests ran. [testing-review.md](testing-review.md) has the numbers and what they don't say.

## Load

```
npm run soak
```

Ten bots in three worlds for two minutes, against the server in a process of its own. It reports how late the 67 ms
beat was, how long a beat's work took, how long each save held up the game and took in all, the server's peak memory and messages a second, and fails over the
limits in `packages/bot/src/soak.ts`. `SOAK_SECONDS`, `SOAK_BOTS`, `SOAK_WORLDS` and `SOAK_PREFILL` (blocks already
built in each world, 20 000 by default) change the run. The bots share the computer with the server, and Windows timers
alone make the usual beat about 12 ms late, so compare runs from the same computer.

## A running server

```
npm run smoke -- https://the-address
```

The invite code is read from `INVITE_CODE`, never from the command line, and is not printed. The address may also be in
`SMOKE_URL`. Two bots join, each places a glass block in the air above the spawn, each must see the other's, and both
blocks are taken away again. It needs a creative world and two free places. The deploy runs it after each deploy.

## Real browsers

```
npm run e2e
```

`npm run e2e` runs every file, one after another. `npm run e2e -- pictures` runs the files named, and
`E2E_PART=2/3 npm run e2e` the second of three shares ([how they are cut](../e2e/parts.mts): by the seconds each file
takes; a file not listed there is shared out too).

It builds the game, starts a server with `AGENT=stub` and a temporary data folder, and plays it with two and three
headless pages: placing and breaking blocks, walking, chat, joining late, a full server, a cut connection and a restart; and the app's page and the web version's in one online world. Before any page
script runs, pointer lock, speech and the microphone are replaced (`e2e/harness.ts`), and the browser is never shown.
It also goes through the tutorial (`tutorial.test.ts`), each switch of "For parents" in the page and on the server
(`parents.test.ts`), and talking to Pip with a pretend microphone and speech service (`voice.test.ts`,
`pretend-voice.js`).
On Windows it uses the installed Edge; elsewhere run `npx playwright-core install chromium` first
(`E2E_BROWSER_CHANNEL` picks another). A failed test leaves a screenshot and each page's messages in `e2e/artifacts/`,
and the page's errors are in the report too.

Against a running game, with the invite code in the environment:

```
E2E_URL=https://the-address E2E_CODE=the-code npm run e2e
```

It plays in that game's main world, so point it at one where a few test blocks don't matter. The full server,
cut-connection and restart tests are left out there.

### Firefox and WebKit

The hosted game may be opened in any browser, so the nightly run plays these tests once in Firefox and once in WebKit,
Safari's engine, about 3 minutes each. `E2E_BROWSER=firefox` or `webkit` picks one, after
`npx playwright-core install --with-deps firefox` (or `webkit`). To run only these two on GitHub:

```
gh workflow run nightly.yml --ref the-branch -f only=engines
```

On 2026-12-30 everything that runs passed in both. What differs from Chromium:

| What | In Firefox and WebKit |
|---|---|
| `e2e/draw-cost.test.ts` | skipped: memory is counted over CDP, which only Chromium has, and the approved numbers are Chromium's |
| `e2e/pictures.test.ts`, all 4 | skipped: the approved pictures are drawn by Chromium |
| `e2e/voice.test.ts`, speech recognition on the computer | skipped in WebKit: the one the tests have on Linux has no `MediaRecorder`. Real Safari has it, so talking to Pip that way is not checked there |
| `e2e/parents.test.ts`, Voice input | in WebKit, stops before the last step (a recording once it is on again), for the same reason |
| WebGL in Firefox on Linux | none without an X display, even headless: run it under `xvfb-run -a` on a server with no screen |
| A hosted game in WebKit | its cookies are Secure, and WebKit keeps none from plain http, not even from this computer. There the tests serve it over https with a certificate made up for the run (needs `openssl`) |

Not covered in any browser: real mouse capture, speech and the microphone are replaced before the page starts. Nor is
Safari itself, on a Mac, iPhone or iPad: WebKit on Linux is only its engine.

### A touch screen

`e2e/touch.test.ts` opens the game as a phone (a touch screen, no mouse capture). The game has no touch controls. Today:

- the title screen says that a mouse and a keyboard are needed (wherever the main way of pointing is a finger)
- **Play** works, and Pip and other players can be typed to, but tapping the world neither moves, turns, digs nor builds
- in a world a **Menu** button leads to **Home screen**, and no words name a mouse or a key (the tutorial's cards still
  do)

It also checks that a character can be finished on narrow windows, and that a browser with no WebGL is told so on the
title screen.

`.github/workflows/ci.yml` runs all of this in jobs side by side: typecheck, `npm test` (with the short load test and the
random players), the container and its `/api/health`; the browser tests in three shares (`browsers`); and the play tests in four shares
(`playtests.yml`), which end with an artifact called `pictures`: one page with every picture of the run, to look over.

`.github/workflows/nightly.yml` runs what takes too long for a push: the suite ten times and the browser tests five times
with other luck, the browser tests once each in Firefox and WebKit, the play tests five times, 600 new worlds of random
players, and the planted bugs.

## Where GitHub runs them

Two repository variables switch the runs. Unset means on. Changing one needs no commit and counts from the next run.

| Run | Switch | Off with |
|---|---|---|
| Pull requests | `TESTS_ON_PR` | `npm run ci -- pr off` (`gh variable set TESTS_ON_PR --body off`) |
| Pushes to `main` | `TESTS_ON_MAIN` | `npm run ci -- main off` (`gh variable set TESTS_ON_MAIN --body off`) |
| Before a deploy | none | always tested |
| A release (`v*` tag) | none | typecheck and `npm test`, always |

`on` switches back; `npm run ci -- status` shows both. Only the value `off` switches anything off.

- A switched-off run takes a few seconds. It shows a check named "Tests skipped by the switch" and `test` as skipped,
  so the pull request is not left waiting and does not look failed. No branch protection requires a check.
- A deploy uses a passed run of the same commit. If there is none, it runs the tests itself first. `deploy.yml` itself
  only builds and checks the container: with `TESTS_ON_MAIN` off, a push to `main` runs no typecheck or tests.
- To test a branch whatever the switches say: `npm run ci -- run [branch]` (`gh workflow run ci.yml --ref <branch>`), or
  add the label `run-tests` to its pull request.
- With pull request tests off, whoever merges first runs typecheck and the offline tests (above) on their own computer.
- A pull request from a fork cannot read the variables, so it is always tested.
