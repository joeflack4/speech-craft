# The villager test room

A developer's room for trying out the villagers: the six people of the cast, each in every style of drawing, standing in
a small courtyard to be looked at and talked to. Players never see it. It is only there when the server is started with
`VILLAGER_ROOM=1`, which `npm run villagers` does.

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
| G | The panel: accent, speed, say this, next line, replay, play all, reload |

Answers come from the game's model when there is a key for it (`.env` in the checkout, or a saved Hugging Face token)
and you say yes to the game's notice; else they are written lines. The game's checks and daily limits apply.

The microphone is the game's own: it needs the speech-to-text of [the game](voices.md) on this computer
(`npm run voice` fetches it, if `whisper.cpp` isn't set up already).

## Change things

- **A line:** edit [`packages/server/villager-lines.json`](../packages/server/villager-lines.json), then G, "Reload voices and models".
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

`npm run build && node playtest/villager-room.mjs` enters the room in a browser nobody sees, clicks everybody and leaves
pictures in `playtest/out/villager-room/`.

## A film of everybody

`node playtest/villager-video.mjs`, after `npm run build` and with `VILLAGER_TTS_URL` set to a running speech service,
films each person in each accent and style with the real sound, to `playtest/out/villager-video/villagers.mp4`.
