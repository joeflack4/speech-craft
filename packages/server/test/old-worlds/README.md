# Saved worlds of past releases

One small world per release, saved by **that release's own code**, never by today's. `../old-worlds.test.ts` opens every
folder here, checks `expected.json` (what must still be there), has the random players play in it for a minute, saves it
and reads it back. A new folder needs no new code.

Don't edit or remake an old folder to make the test pass: a world that no longer loads is a bug that players would meet.

## Making one

```
npm run old-world                 the newest tag
npm run old-world -- v0.14.0      that tag; before the tag exists, from HEAD (commit first)
```

`testing/old-worlds/make.mjs` unpacks the release outside the repository, links this checkout's packages to it (it runs
`npm ci` there if the release asks for others) and runs `testing/old-worlds/drive.mts`, which plays in that release's
server with the game's own messages and pretend time: a creative player lays out a yard and has Pip build a tower, then
in survival fills chests and a furnace, sows crops at different times, puts on armor, plants, sleeps in a bed, launches
a boat, gives Pip things, makes a friend of an animal and walks round for the map. The one thing done by hand is the
starting bag, which is written into the release's save between two runs of its server.

Nobody's own saves are used.

## What a world holds

| Release | In it |
|---|---|
| v0.1.0 to v0.3.0 | creative: blocks placed by hand, a tower Pip built (there was no survival yet) |
| v0.4.0 and later | survival: a double chest and a lit furnace with things in them, a bag, defense plants (mod on) |
| v0.5.0 and later | and a farm with crops at different stages, armor worn, a worn hoe |
| v0.6.0 and later | and a named animal friend and other animals |
| v0.7.0 and later | and a bed of the player's own |
| v0.8.0 and later | and an explored map and a boat |
| v0.9.0 and later | and Pip's things |
| v0.12.0 and later | and map markers |

When a release adds something that is saved, teach `drive.mts` to make it before cutting the release, and add it to
`expected.json` and the test.
