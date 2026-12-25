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
| Smoke, local | `bots-smoke.test.ts` | the smoke test against a server of its own |
| Browser | `e2e/` | the real page in headless browsers: `npm run e2e` |
| Playtest | `playtest/` | see [playtest.md](playtest.md) |

Tests of coming back within and after 30 s are written but skipped until the server holds a place open (issue 73).

## Load

```
npm run soak
```

Ten bots in three worlds for two minutes, against the server in a process of its own. It reports how late the 67 ms
beat was, how long a beat's work and a save took, the server's peak memory and messages a second, and fails over the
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
