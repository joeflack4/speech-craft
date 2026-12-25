# Film scripts

They record the real game for videos, without a window, sound, mouse or keyboard.

    node tools/film/shots.mjs raid-wide land-coast        # clips, 1920x1080
    node tools/film/shots.mjs --tall raid-wide            # 1080x1920
    node tools/film/shots.mjs --draft raid-wide           # into tmp/ instead of clips/
    FILM_BUILDS=rocket,igloo node tools/film/shots.mjs builds

Clips, saved worlds and contact sheets go to `D:/_Storage/projects/speech-craft-video/` (`FILM_OUT` and `FILM_TMP` change it). It needs
Edge, ffmpeg with `h264_nvenc`, and an NVIDIA card; it stops if the browser would draw in software. Ports 8530 to 8539.

How it works: the game's own server and page run on clocks that only move when told to (`clock.cjs`, `page.js`). For every
frame the server is moved on by 1/60 s, then the page, which waits until all of the land is drawn, draws at 3840x2160 with
Detail High, and hands the picture to the video encoder. So each frame is exactly 1/60 s after the last, whatever else the
computer is doing. Pip answers by its offline rules; no keys are read.

- `film.mjs`: the server, the browser, the other players, cameras, encoding
- `server.ts`: starts the game's server and lets a script look into the world and direct it
- `shots.mjs`: the list of shots, the castle's worlds, the builds; `raid.mjs`, `more.mjs` (asking, lands, weather), `life.mjs`
  (survival, night, friends, HUD pages, the end)
- `scout.mjs`: pictures of places, to choose from

What a script does that a player can't: it moves the camera freely, hides the camera player's hand and the name tags, places
the other players, sets the time and the weather, clears trees and levels ground, puts down torches and plants. What Pip
builds, how creatures behave and how everything looks is the game's own. The raid shots have the game's 24 raiders and some
74 more creatures called with the Developer menu's buttons.
