# How changes are tested: a review

Written 26 December 2026. How to run everything is in [testing.md](testing.md); this says what the tests are worth, with
numbers measured that day. "Build server" means GitHub's free Linux runners, which have no graphics card.

## In short

- Before: 1527 unit and server tests, 630 tests of the effects library and a few browser tests ran on each push, in 7 min 25 s.
  The 15 or so play tests ran only when somebody started them.
- Now: chance repeats, three random players run through eight worlds, every item, creature and first character is
  compared with an approved picture, and the play tests run on each push with a page of pictures to look over.
- The new checks found two real faults in the game, both fixed, and one that is not fixed yet (#115).
- A run still takes about as long, because the work is side by side, but it uses about four times the runner minutes.
  They are free for this public repository.

## What runs, and when

| Kind | What it is | How many | Time on the build server |
|---|---|---|---|
| Types | the compiler reads all code | | 17 s |
| Unit and server | rules, features, saves, bots, a short load test, random players | 1586 tests in 108 files, and 630 of the effects library | 194 s |
| Container | the image is built, started and asked for its health | 1 | 17 s |
| Browser | the real page, two or three players at once, a cut wire, a restart | 21 tests in 5 files, with the pictures | 250 s |
| Pictures | items, creatures, people, bag and chest windows against approved ones | 5 pictures | in the line above |
| Play tests | a scripted player with keys and mouse, with checks, pictures and a film | 16 scenarios | four shares of 4 to 6 min |
| Nightly | the suite 10 times, the browser and play tests 5 times, 600 random worlds, 8 planted bugs | | about 2 and a half hours of runner time, side by side |

A run of all jobs took 6 min 47 s from start to end. Before, one job did it in 7 min 25 s. Together the jobs now use
about 29 minutes of runners a push, where one job used 7.

### The switches

Two repository variables say where GitHub runs them: `TESTS_ON_PR` for pull requests and `TESTS_ON_MAIN` for pushes to
`main`. Unset means on; the value `off` switches a run off, without a commit (`npm run ci -- pr off`). On the day of this
review `TESTS_ON_PR` was off and `TESTS_ON_MAIN` was unset, so on. With pull request tests off, whoever merges runs
typecheck and `npm test` first, which leaves out the browser, the pictures and the play tests: those then run on `main`,
after the merge. The run before a deploy has no switch. The label `run-tests` tests one pull request whatever the switch says.

## Which part of the game is held by what

"Rules" are unit and server tests, "random" the random players, "page" the browser tests, "play" the play tests.

| Part | Rules | Random | Page | Play |
|---|---|---|---|---|
| Digging, placing, shapes, doors | yes | yes | yes | session, survival, upgrades |
| Bag, crafting, chests, cursor | yes | yes | bag over a restart, pictures of both windows | bag, survival |
| Hearts, hunger, falling, dying, sleeping | yes | yes | falling | survival |
| Creatures, hunting, raids | yes | yes | pictures | creatures, hunting, raid |
| Friendly fire | yes | yes | | friendly |
| Farming | yes | digging and tilling | | |
| Defense plants | yes | | | garden |
| Villagers, places, landmarks | yes | | pictures | villagers |
| Water, boats, fishing | yes | boats, fishing | | water, map (boat) |
| Map | yes | | | map |
| Several players, coming back, restarts | yes | yes | yes | together, friendly, upgrades |
| Who may enter, invite codes, hosting | yes | | yes | |
| Pip | yes, with a stub in place of the model | asks | | pip |
| Menus, parents' switches, deleted worlds | the server's part | settings | deleting a world | menu |
| Voice and sound | which sound, when, and which words | | | |
| Tutorial | its steps | | | |
| How it looks | meshes and numbers | | items, creatures, people, two windows | photographed only |
| Desktop app | | | | |

### How much of the code runs

| Code | Lines run by unit and server tests |
|---|---|
| Server | 97.4% of 7440 |
| Shared rules | 99.6% of 3500 |
| Bot | 89.1% of 950 |
| Browser game | 22.3% of 9206 |

The play tests ran 80.2% of the browser game's lines (11 299 of 14 093, counted in the built page, so the total differs).
The map scenario stopped before its end in
that run, so the true figure is a little higher: counting makes its slowest stretch take 120 s in place of 70 s without a
graphics card, and one wait ran out. It passed 4 of 4 when measured again. The holes: map markers 0%,
clouds 0%, microphone 8%, voice 11%, invite code form 14%, parents' switches 31%, tutorial 41%.

A line that ran is not a line that was checked. The two faults below were in lines that ran in every test.

## What each kind cannot find

- **Unit and server tests** check what somebody thought of, one thing at a time, on a page that doesn't exist.
- **Random players** find what breaks a rule (copied things, stuck players, a page that disagrees with the server). They
  can't know that something is dull, ugly, too hard, or not what was asked for. They don't use the real page.
- **Browser tests** see the page's state, not whether it looks right. Chromium only.
- **Approved pictures** notice a change, not a mistake: a bad picture that was approved stays approved. Small changes
  pass: up to 0.3% of a creature or person, up to 8% of an item's square.
- **Play tests** walk one path. On the build server the page draws slowly, so nothing there says how smooth the game is.
- **None** listens to a sound, speaks into a microphone, asks a real model, installs the desktop app or uses a phone.

## What changed, before and after

| | Before | Now |
|---|---|---|
| Luck | different every time; a failure could not be repeated | seeded per test; a failure prints the command that repeats it |
| Is a test steady? | rerun and hope | `npm run steady`, and a nightly run with other luck |
| Things nobody thought of | nothing | eight random worlds a push (about 10 s), 600 a night |
| Play tests | by hand | on each push, in four shares, with pictures; films when they fail |
| Looks | a person, sometimes | approved pictures, and one page with every picture of the run |
| Do the checks work? | assumed | `npm run planted`: eight known bugs, each must be caught |

### Unsteady tests and their causes

Of the last 100 workflow runs before this work, 14 had failed. Each cause was confirmed before the test was changed.

| Test | Cause | Wrong |
|---|---|---|
| `hosted`, digging underfoot | a flower grew on the spot and was dug first | test |
| `hosted`, the bag after a cut wire | one dig sends the bag twice, the dirt and then seeds found in the grass; the test read it in between. The bag gains nothing by a restart | test |
| `bed-comeback` | a fall counts only 2 s of the world's own time after being moved, and a busy computer's world runs slower than the wall clock | test |
| `cursor`, two in one chest | a passing creature left seeds; failed for 3 of 10 seeds | test, fixed on `main` |
| `upgrades` play test | the friend steps aside for 0.7 s, which on a slow page is no distance, so the blow meant for the ground hit the friend | test |
| `hunting` play test, the steak | the animal ran off the edge of the made-up lawn, so its steak lay 2 to 4 blocks below the player's feet: 6 of 48 hunts, all six with this cause | test: the lawn has a fence now |
| `raid` play test | the 30 s for a fight went on walking round the wall, while the raider came through the hole it had made: 2 of 10 rounds, then 4 of 50 | test: it turns back when the raider is on the player's side, and the way round is not counted |
| `map` play test, the boat | rowed for 1.5 s and expected 3 blocks; below 20 frames a second a boat is slower than it should be | game (#115), and the test now rows by distance |
| `bag`, `hunting`, `creatures`, `pip`, `water`, `map`, `jump` play tests | fixed waits, too short for a page without a graphics card | test |
| `menu` play test, and a page's day | see the next heading | game |

### Faults found in the game

1. **The day fell behind** on a slow page or one in the background: 1.2 s of day passed in 6.1 s. Fixed, and a browser
   test fails with the old code.
2. **Leaving by Home could go without a goodbye:** 4 of 51 plain reloads did. The server then kept the player for 30 s,
   and deleting your own world answered "Somebody is playing in that world". Fixed, with a test.
3. **On a slow page a quick tap is lost, and walking, swimming and rowing are slow.** A frame counts for at most 50 ms, so
   below 20 frames a second everything a player steers falls behind: a boat went 3 blocks in the time for 9. Not fixed, as
   it changes how the game feels on a slow computer: [#115](https://github.com/joeflack4/speech-craft/issues/115).

The random players found no fault: 1200 worlds of 2 minutes on the build server kept every rule. The first 600 held
185 091 moves, 36 339 digs, 30 476 placed blocks, 972 deaths and 591 restarts.

### How the new checks were proven

- **Random players:** eight bugs were put into a scratch copy one at a time (a player stuck in water, things copied in a
  chest, by Shift click and by the cursor, a refused block that stays on the page, a save that loses something, a number that isn't
  one, an error in the server). All eight were caught, in 1 to 4 s each.
- **Pictures:** a smaller apple was caught (10.80% of its square), and a mossling without an arm (0.81%). At the first
  limit, 1%, the arm was missed, so the limit became 0.3%.
- **The day and the goodbye:** both tests fail with the old code.

### Steadiness, measured on the build server

| What | Runs | Result |
|---|---|---|
| The suite before this work, seeds 1 to 10 | 10 | all passed |
| The same, three at a time, to keep the computer busy | 9 | all passed |
| The same, seeds 101 to 110 | 10 | `cursor` failed 3 times (seeds 104, 105, 110, the same on another computer) |
| Browser tests before this work | 6 | all passed |
| Play tests before this work: garden, jump, menu, raid, session, survival, together, upgrades, villagers | 5 | all passed |
| Play tests before this work: bag, hunting, creatures / pip / water / map | 5 | 0 / 1 / 4 / 4 passed |
| All play tests, after their waits were changed | 6 | all passed |
| `hosted`, after the last change | 12 | all passed |
| `upgrades`, after the last change | 8 | all passed |
| Play tests, all of them, a wider look | 10 each, 20 for `hunting` | all passed but `raid`, 8 of 10 |
| `raid`, before its last change | 50 | 46 passed |
| `raid`, after its last change | 50 | all passed |

A few good runs are not proof. All play tests had passed 6 of 6 when `upgrades`, `hunting` and `map` each failed in a run
of the pull request, and only 10 more of each showed `raid`. A test that fails once in 10 stops every tenth push, so the
nightly run, which repeats the play tests five times as well, is there to find the rest.

## What is next

| What | Rough cost | Issue |
|---|---|---|
| Open a saved world from each past release | half a day; seconds a run | [#116](https://github.com/joeflack4/speech-craft/issues/116) |
| Play the tutorial, the parents' switches, and voice with a pretend service | two days; about 2 min of runner | [#117](https://github.com/joeflack4/speech-craft/issues/117) |
| Firefox, Safari's engine, a touch screen | a day or two; about 5 min of runner for each engine | [#118](https://github.com/joeflack4/speech-craft/issues/118) |
| Approved pictures of places in the world | a day; under a minute | [#119](https://github.com/joeflack4/speech-craft/issues/119) |
| Smoothness: count what is drawn, measure frames on a real card | a day; under a minute | [#120](https://github.com/joeflack4/speech-craft/issues/120) |
| Taps and walking on slow pages | a day | [#115](https://github.com/joeflack4/speech-craft/issues/115) |

The days are guesses for a person's work.

### What only a person can judge

- Whether it is fun, too hard or too easy, and whether a new player knows what to do.
- Whether it looks and sounds good: the art, the music, Pip's voice, how a blow feels.
- Whether speech is understood with a real voice, a real microphone and a noisy room.
- How it feels with a real mouse, on a real screen, over a real distance between two homes.
- Whether what was built is what was asked for.

The hands-on list is [#1](https://github.com/joeflack4/speech-craft/issues/1). The page of pictures from each run
(artifact `pictures`) is the quickest way to look over a change.
