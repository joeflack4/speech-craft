# Music

## How often it plays

The waits copy the *timing* of Minecraft: Java Edition, and nothing else of it.

| Where | Silence between tracks | Source |
| --- | --- | --- |
| Title screen | random, 1 to 30 seconds | [Minecraft Wiki: Music](https://minecraft.wiki/w/Music) |
| In a world (survival and creative) | random, 10 to 20 minutes, counted from the end of the last track | [Music](https://minecraft.wiki/w/Music), [Options](https://minecraft.wiki/w/Options) |
| "Music Frequency" option, added for 1.21.6 (2025) | Default 10 to 20 minutes, Frequent 10 minutes, Constant 5 seconds | [snapshot 25w20a](https://minecraft.wiki/w/Java_Edition_25w20a), [Options](https://minecraft.wiki/w/Options) |

The next track is picked at random from those allowed in that place.

**Share of time with music** = average track length / (average track length + average silence). The average silence is (10 + 20) / 2 = 15 minutes. Track lengths are from the wiki's tables.

| Tracks | Average length | Default | Frequent |
| --- | --- | --- | --- |
| The 12 oldest survival tracks | 2:53 | 2.88 / 17.88 = **16%** | 22% |
| All 32 survival tracks that are not tied to a biome | 3:57 | 3.95 / 18.95 = **21%** | 28% |
| Creative: those 32 plus its 6 own | 4:23 | 4.38 / 19.38 = **23%** | 30% |

So music plays about **one fifth** of the time. This treats every track as equally likely; the real game weights some, and biomes with their own list differ a little.

Speech Craft's six tracks average 3:17, which gives 3.29 / 18.29 = **18%**. `packages/client/test/music.test.ts` simulates 1000 hours and checks it.

Two choices of ours: the same track never plays twice running, and the first wait after joining is also 10 to 20 minutes (the wiki does not say what Minecraft does there).

## The tracks

All ten are original, written as notes in `packages/client/music/tracks.mjs` and played by a small synthesiser in `synth.mjs`. No samples, no AI music service. Licence: GPL-3.0-or-later, like the code.

```sh
node packages/client/music/render.mjs                 # all, about 25 s, needs ffmpeg with libopus
node packages/client/music/render.mjs kite-weather    # one
node packages/client/music/check.mjs                  # length, level, clicks, silences, clashing notes
```

To add one: write it in `tracks.mjs`, render it, and list it in `packages/client/src/music-tracks.ts`.
