# The villager test room

A developer's room for trying out villagers, standing in a courtyard to be looked at and talked to. Players never see it.
It is only there when the server is started with `VILLAGER_ROOM=1`, which `npm run villagers` does.

It shows one set at a time, chosen in the panel and remembered:

- **Cat people** (the first time): four of an invented folk with a cat's ears and tail, each on a stage for every style of
  drawing (`paper`, `ink`, `paint`, `semi`, `life`, from the flattest to the most lifelike). The stages stand on an arc
  round where you appear, with a sign naming the style; turn a little to see the ends.
- **People**: the six of the cast, in `chibi` and `real`, in two rows.

## Start it

- `npm run villagers` from the checkout. Closing the window stops everything and frees the graphics card.
- With no terminal: `scripts\villagers.ps1`. For a Desktop icon, once: `powershell -ExecutionPolicy Bypass -File scripts\villagers.ps1 -Shortcut`.
- What it printed is in `.villager-room\villagers.log` and `villagers.log.errors` (after the script).
- It uses port 8477, and has its own world and window profile under `.villager-room\`. Your saved worlds aren't touched.

## In the room

| Do | What happens |
| --- | --- |
| Click somebody | They say their next written line |
| T (or Enter), then type | The nearest one answers |
| Hold V | The same, by voice |
| G | The panel: set, style, villager, accent, speed, time of day, turntable, say this, next line, replay, play all, reload |

In the panel:

- **Set** changes who stands there, at once.
- **Style** brings you to that style's stage, and is what **Play all** goes through (the first style if none is chosen).
  With the people, whose rows are in view from where you appear, it only chooses the row.
- **Time of day**: noon, evening or night. **Turntable** turns every figure slowly, for looking at them from all sides.

Answers come from the game's model when there is a key for it (`.env` in the checkout, or a saved Hugging Face token)
and you say yes to the game's notice; else they are written lines. The game's checks and daily limits apply.

The microphone is the game's own: it needs the speech-to-text of [the game](voices.md) on this computer
(`npm run voice` fetches it, if `whisper.cpp` isn't set up already).

## Change things

- **A line:** edit [`packages/server/villager-lines.json`](../packages/server/villager-lines.json), then G, "Reload voices and models".
- **A cat person's line, name or role:** the same lines file, and `packages/shared/src/features/villager-cats.ts`.
- **A cat person's model:** `packages/client/src/cats/`. A new style added to `CAT_STYLES` gets a stage, signs and a place
  in the panel by itself.
- **A voice:** put `<number>.wav` and `<number>.txt` (its exact words) in `D:\_Storage\projects\speech-craft-voices\voices\speech-craft`
  (`VILLAGER_CLIPS` for another folder). Which number each person uses is in `packages/shared/src/features/villager-cast.ts`
  (restart the room after changing that). A missing clip gives a babble and "voice not here yet".
- **A model:** change `packages/client/src/villager-chibi.ts` (the drawing), `villager-rig.ts` (ages and movement) or
  `villager-models.ts` (the styles). The page is rebuilt as you save; press G, "Reload".
  The realistic people are files in `packages/client/villagers-dev`, made by `tools/villagers/make.py` and moved by
  `villager-real.ts`. The cat people of the `semi` style are there too (`tools/villagers/semi_make.py`, `cats/semi.ts`). Only this room hands them out; the game's builds leave them out.
- **Server code** (the courtyard, the answers): close the window and start again.

## The voices

`scripts/villagers/speech.py` runs on this computer only (127.0.0.1), with the Python of `VILLAGER_PYTHON`
(by default `D:\_Storage\projects\speech-craft-video\work\venv-tts`) and the Qwen3-TTS 1.7B Base model that is already
in the Hugging Face cache. It downloads nothing. Made lines are kept in `.villager-room\voices`, so each is made once;
delete the folder to make them again. The written lines are made ahead of time. A new line takes about one and a half
times as long as it lasts (RTX 3090): 5 to 7 seconds for a short sentence or two.

The clips belong to a private repository. Never copy them into this one.

## Check it

`npm run build && node playtest/villager-room.mjs` enters the room in a browser nobody sees, clicks everybody in both
sets and leaves pictures in `playtest/out/villager-room/`. Name `cats` or `people` to check only those.

## A film of everybody

`node playtest/villager-video.mjs`, after `npm run build` and with `VILLAGER_TTS_URL` set to a running speech service,
films each person in each accent and style of a set with the real sound, each style beginning with a slow turn round one
figure, to `playtest/out/villager-video/villagers-cats.mp4`. `--set people` films the cast, `--styles ink,paint` only
those styles, `american` or `british` only that accent. The camera's numbers are at the top of the script.
