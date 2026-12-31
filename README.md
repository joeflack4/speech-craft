# Speech Craft

A small, original voxel sandbox where you change the world by talking to **Pip**, a lantern-robot helper who can also walk beside you as a friend.
Point somewhere and say "build me a house here", "add a waterfall here" or "move this tree". For all ages, multiplayer, runs on your own computer.

![Another player by a house built by asking, with Pip hovering nearby](docs/screenshots/multiplayer-builds.jpg)

**[Player wiki](https://github.com/joeflack4/speech-craft/wiki):** how to play, every recipe, creature and setting, and the Defense plants mod step by step.

More: [asking Pip](docs/screenshots/helper-scene.jpg), [how Pip decided](docs/screenshots/decision-trace.jpg). Open questions: [docs/questions.md](docs/questions.md).

## Install and play (Windows)

**Just want to play? [Download for Windows](https://github.com/joeflack4/speech-craft/releases/latest/download/SpeechCraft-Setup.exe)** and run it. No Node.js or admin rights needed. It is not code-signed, so if Windows SmartScreen warns, choose **More info**, then **Run anyway**.

**Talking works straight away:** hold **V** and speak. The speech program and its model come inside the installer, which is why it is about 190 MB, and the sound never leaves your computer. It understands English.

To run the latest code instead:

1. Install [Node.js](https://nodejs.org) 22 or newer (the LTS download is fine).
2. Get the code: `git clone https://github.com/joeflack4/speech-craft.git`, or **Code > Download ZIP** on GitHub and unzip it.
3. In that folder, double-click **`Install and Play.cmd`**.

The first time takes a few minutes. It installs what it needs, puts a **Speech Craft (latest code)** icon on your Desktop and opens the game in its own window.

**After that, double-click the Desktop icon.** It rebuilds by itself when the code has changed. Closing the game window stops everything.

On the title screen, pick your [character](#characters) and a world, or make a new one (creative or survival), then press **Play**. Every world is saved by itself, also when you go back to the home screen or exit. **Rename** and **Delete** are under the list, for the worlds you made; whoever runs the game can delete any. Delete asks a grown-up's sum, and the world moves to **Deleted worlds**, where **Bring back** returns it; only **Remove for good** there erases it. New here? **Tutorial** on the title screen shows you the game in 20 short tasks.
In the game: click the world to look around, press **T** to type to Pip or hold **V** to talk. All keys are under [Controls](#controls).

### Characters

**Characters**, on the title screen and in the menu (**Esc**), shows who you are. Make up to five, and swap whenever you like, also in the middle of a world: everybody sees the new look and name at once.

![Making a character: a person turning on the left, choices on the right](docs/screenshots/characters.jpg)

- Pick skin, eyes, mouth, hair, clothes, colours and extras such as glasses, hats, a scarf or hearing aids. **Surprise me** makes a look that goes together. Drag the picture to turn it.
- The character's name is your name in the game.
- **Each character has their own bag, bed, pets and map in every world,** because those are saved by name. Swapping puts one's things away and takes out the other's; nothing is lost, and swapping back returns them. A new name for a character starts with an empty bag, and the old name keeps the old one.
- They are kept in this browser or app, not on the server.

### Play with friends

**Online, from anywhere:** the app and the web version play in the same worlds. On the title screen, under **Online worlds**, click **Play online** and type the invite code. The list shows who is playing in each world. The app contacts the online game only once you have asked for that; **Forget the code** ends it. An app that is older than the online game says so, with a button to the update.

**On the same Wi-Fi or network,** with the game on each computer:

1. The host opens a world, presses **Esc** and clicks **Invite friends**. If Windows asks about the firewall, choose **Allow**.
2. Each friend clicks **Join a friend** on the title screen and types the host's code.

Friends can build and talk to Pip in that world, using the host's Pip keys and daily limits. Their words go to the online helper only once a grown-up has agreed at the host's computer (and at theirs). The world is saved on the host's computer, and the invitation ends when the host leaves it or clicks **Stop inviting**. Each invitation has a new code. Messages between the computers are not encrypted, so only invite people on a network you trust.

**Remove a player:** the host presses **Esc** and clicks **Remove** beside their name. They go back to the title screen with a kind message, what they built stays, and a new code is made, so the old one no longer lets them in. Those still playing stay.

The **Developer** group of the menu is only for the player on the computer that runs the game. Friends can still change what the other sections change for everyone, such as creative mode, Peaceful and mods.

### Optional extras

- **Smarter Pip:** in the app, open **For parents**, then **Keys for Pip's helper**, and paste a [TypeSafe](https://console.typesafe.ai/keys) key (Jev) and a Hugging Face token ([more](#keys-limits-and-where-they-are-read)). Without them Pip uses simple offline rules.
- **Talking to Pip in the game from the latest code:** run `npm run voice` once in the folder. It fetches the same speech program and model as the installed game has (about 68 MB; needs Visual Studio or its Build Tools for some of Microsoft's files). A copy of [whisper.cpp](https://github.com/ggml-org/whisper.cpp) that you set up yourself is used first ([where it looks](#settings-environment-variables-or-a-env-file)). Chrome and Edge can use their own speech recognition instead, once a grown-up agrees ([Voice](#voice)).
- **A normal installer:** `npm install`, then `npm run dist:win`, makes `release/SpeechCraft-Setup.exe`, the same kind as the download above. The first time, it fetches the speech program and model from whisper.cpp's GitHub releases and Hugging Face, and checks their SHA-256 sums; it needs Visual Studio or its Build Tools for Microsoft's Visual C++ files. It needs no admin rights or Node.js, and adds Desktop and Start menu icons. The installed copy stays as it was built until you run a newer installer. It shares its saved world with the icon above.

## Play in a browser, or with other players

**Play in a browser with friends, nothing to install:** open [jf4.dev/speech-craft](https://jf4.dev/speech-craft) in Chrome or Edge, on a computer with a mouse and a keyboard, and type the invite code the owner gave you. It is invite-only. The [Windows app](#play-with-friends) plays in the same worlds. The title screen lists the ready-made world, the worlds you made, and other players' worlds, and says how many are playing in each, so you can find your friends. Anybody with the code can make a world (five each); only its maker can rename it. The first visit after a quiet spell takes a few seconds longer, while the server wakes. Pip uses his simple offline rules there. [How it is hosted](docs/hosting.md).

To run it yourself instead:

```sh
npm install
npm run build
npm start               # then open http://localhost:8080 in Chrome or Edge
```

Only this computer can open it. Ctrl+C stops it. This world is saved separately from the app's.

**To let others on your network play,** start it with `HOST=0.0.0.0` (in `.env`, or `$env:HOST='0.0.0.0'; npm start` in PowerShell). It prints the address and an invite code, which the host also sees in the menu (**Esc**). They open the address and type the code. The code is long, stays the same after a restart (it is kept in `browser-code.json` in `DATA_DIR`), and changes when somebody is removed or the host clicks **New code** in the menu. After 30 wrong codes in a minute, wrong ones are told to wait; the right one still gets in. Messages are not encrypted, so only do this on a network you trust. Browsers only allow the microphone on `localhost` or HTTPS, so voice does not work for those players yet ([what hosting would need](docs/hosting.md)).

**If you played this way before:** the server used to be open to the whole network with no code. Now you must set `HOST=0.0.0.0`, and players need the code. If your `.env` already says `HOST=0.0.0.0`, only the code is new for them.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Server with reload on :8080 plus Vite on http://localhost:5173 |
| `npm run build` | Builds the agent library first, then client and server |
| `npm start` | Runs the built server, which also serves the game |
| `npm test` | All tests, offline (no model is called) |
| `npm run typecheck` | Type checks |
| `npm run wiki:check` | Checks the player wiki: links, headings, pictures and the sidebar (also part of `npm test`) |
| `npm run wiki:build -- <folder>` | Writes the wiki into a checkout of the GitHub wiki |
| `npm run desktop` | Opens the game in its own window (Electron) |
| `npm run dist:win` | Packages an installer (`SpeechCraft-Setup.exe`) and a portable exe in `release/` (unsigned, so Windows SmartScreen may warn) |

The player wiki is written in [docs/wiki](docs/wiki/Home.md): change the pages there, not on GitHub, where they are overwritten. `.github/workflows/wiki.yml` copies them to the wiki with every release tag, or when somebody runs it by hand. The wiki also has [its own site](docs/wiki-site.md), with search and a help assistant, updated by the deploy.

Docker, for a later Cloud Run deploy: `docker build -t speech-craft . && docker run -p 8080:8080 speech-craft`. The invite code is in the container's log.

## Controls

| Key | Action |
| --- | --- |
| W A S D | Walk |
| Mouse (click the world first) or arrow keys left/right | Look |
| Space | Jump, swim up, climb out of water (against a bank up to one block above it), fly up |
| Shift | Run; fly down |
| F, or Space twice | Fly on/off (landing turns it off too) |
| Left / right click | Break / place a block; right click also opens and shuts doors, gates and trapdoors, and opens chests, furnaces and workbenches. In survival, hold left to dig, and right click also eats |
| W or Space on a ladder, Shift | Climb; hold still (otherwise you slide down slowly) |
| 1-9, mouse wheel | Pick a block |
| Hold right click with a bow | Draw; let go to shoot (survival) |
| Hold right click with a shield | Block what comes from the front; you walk slowly (survival) |
| Tab or E | Bag and recipe book (survival), or all blocks to fill your hotbar (creative), in groups; start typing to search them. Also closes a chest or furnace (as does Esc) |
| Q / Ctrl+Q | Drop one of what you hold, or the whole stack (survival). Walk over things to pick them up |
| M | Your map, over the whole screen (survival: once you have made one) |
| B | Put a boat on the water you look at (creative) |
| T or Enter | Type to Pip |
| /say hello | Chat to other players |
| Hold V, or the Talk button | Speak to Pip |
| H | Show or hide Pip (hidden, Pip does not fight) |
| F4 | Show how Pip decided (also in the menu) |
| F11 | Full screen on/off (also in the menu). The app starts in full screen and remembers your choice; Alt+Tab works as usual, and Esc never leaves it. In a browser, F11 and Esc are the browser's own |
| Esc or P | Menu (Creative mode on or off, peaceful, tutorial, settings, music, home screen, exit game) |

## Things to find

New worlds have places to come across: old ruins, abandoned camps, mine tunnels with a way back up, hidden rooms under a ring of stones with a ladder down, and friendly villages where nothing frightening appears. One little camp is a short walk from where you start. Their chests are filled the first time anyone opens them. Worlds made before keep their land as it was, without places.

- **Map and compass.** In survival you make the map first: 2 planks and 1 stick in your bag. In creative you always have it. **M** shows all the land you have walked, however far, with your bed, the places you have found and your own markers. Drag to look around, zoom with the wheel or the buttons, and click to add a marker with a label, colour and picture (drag it to move it). Markers are yours alone. A minimap in the corner shows what is close, north up or turning with you. The compass, which everyone has, points to your bed, or to where you started.
- **Ask Pip.** "Is there anything to find here?" or "where is the nearest village?" gives the way and roughly how far, for places within about 300 blocks. This works offline.
- **Boats.** 5 planks at a workbench. Right click water to put one down (creative: **B**), right click the boat to get in, W A S D to row, Shift to get out, left click an empty boat to pick it up. There is room for one friend.
- **Fishing** (survival). A rod is 3 sticks and a white wool, at a workbench. Right click water, wait for the float to dip, and right click again. Cook the fish in a furnace.

## Villagers

A few villagers live in each village. They stroll about by day and stand by their doors at night (or go in, if a door is open). Right click one: they turn to you, make a voice of their own and say a line about their village or a place nearby. Nothing can hurt them, and they never open a door. They work offline; no model is asked.

## Caves and ores

Under new worlds there are winding tunnels and large caverns. Some open on hillsides, so you can walk in without digging. It is dark down there: take torches.

| Material | Where to look | Pickaxe needed (survival) |
| --- | --- | --- |
| Coal | Common, near the surface and in hills | Wood |
| Iron | Deeper down | Stone |
| Diamond | Rare, near the bottom | Iron |
| Lanternstone | Glowing crystals on cave walls | Stone |
| Breezestone | Pale stone inside high hills | Wood |

When diamond lies within about 8 blocks, even behind rock, Pip's lantern flickers slowly and softly, more strongly the closer you are. It says nothing about which way, and ore that somebody placed doesn't count. Switch it off in the menu (Esc) with **Pip's lantern flickers near rare finds**; it also needs Pip to be showing.

Each has a storage block, and you can ask Pip for any of them or to build with the blocks.
Worlds saved before caves were added keep their ground exactly as it was. Make a new world to get caves.

## Light and dark

The sky lights everything under it. Closed rooms and caves are dark, and light from lamps and torches fades as it goes, round corners but not through walls. Night outdoors is dim but easy to see in.

- **Torches:** 1 coal and 1 stick make 4, by hand. Right click a floor or the side of a wall. If what holds one goes, you get it back. In creative, pick them from **E** or ask Pip to "give me a torch".
- **What shines:** torches, Glow Lamps (and Pip's campfire, which has one on top), lanternstone and a lit furnace.
- **What lets light through:** glass, fences, gates, ladders, and open doors and trapdoors. Water and leaves dim it a little. Whole blocks, slabs, stairs and shut doors stop it.
- **Brightness in the dark** (menu): lifts the darkest places, just for you. It does not change where creatures appear.

## Looks

Puffy clouds drift over, the sun and moon are round, sunrise and sunset are warm, and rain brings a grey cover. Water stirs and darkens where it is deep, flowers sway, and small bits fly when you dig, build, splash, light a torch or ask Pip for something. All of it is drawn by the game itself.

![A pink sunset with drifting clouds over willows and a pond](docs/screenshots/sunset.jpg)
![Fluffkins and other creatures on a meadow, each with a soft shadow](docs/screenshots/meadow-friends.jpg)

**Less movement** in the menu stops the swaying and drifting. It starts on if your computer asks programs to reduce motion.

## Slow computers

**Detail** in the menu (**Esc**) can be:

- **Low:** a plainer and softer picture, and less far unless you have set how far.
- **Normal:** everything above.
- **High:** also rustling leaves and real shadows from the sun. For a computer with strength to spare.
- **Automatic**, the usual choice: Normal, turning to Low and saying so if the game stays slow. It never picks High.

Creatures, plants, light and warnings look after you in all of them. To measure speed: `npm run build`, then `npx tsx packages/client/bench/run.ts hills` (see the top of that file).

## Music

- **Title screen:** plays straight away in the app, or after your first click in a browser. **Next tune** goes through the four title tunes and remembers your choice; **Mute** turns all music off.
- **In the game:** a tune drifts in at random, with 10 to 20 quiet minutes between, so music plays about 18% of the time. That copies Minecraft's timing ([the sums](docs/music.md)).
- **Menu (Esc):** on/off, volume, how often, and a list of the six in-game tunes to play or stop at any time.
- An [enemy raid](#enemy-raid) has a tune of its own while it lasts.
- Music drops while you hold V and while Pip speaks.

## Sound

- Digging, breaking, placing and footsteps sound like what the block is made of. Doors, chests, water, ladders, your bag, tools, eating, the garden and Pip have sounds of their own.
- Fighting: a swing, hits that sound heavier the harder they land, the bow and its arrows, being hurt, and each creature's warning, attack, hurt and going.
- In a raid, blocks crack with each blow and break with the sound of their kind, doors and fences most of all.
- Sounds in the world come from where they are and fade with distance. Caves echo, and now and then there is wind on hills, water, crickets at night and drips underground.
- Menu (**Esc**): sounds on or off and their volume, next to the music's, and a separate volume for Pip's voice. Sounds get quieter while Pip speaks or the microphone is on, and rest while the window is hidden.
- Nothing is told by sound alone: a creature winding up shows a **!** and a block being broken shows cracks, and both are pointed to at the edge of the screen when out of view.

All of them are made in code as the game runs (`packages/client/src/sound-recipes.ts`), with no samples.

## Survival

Pick **Survival** when you make a world, or switch **Creative mode** off in the menu at any time. What you have built and what is in your bag stay.

- **Digging** takes a moment, quicker with the right tool. What you dig goes into your bag. Stone gives cobblestone, and needs a pickaxe.
- **Bag** (**E**): 9 hotbar slots and 27 more. Craft planks, sticks, wooden tools, a stone pickaxe, a bow and arrows there. Point at anything to see its name and what it does. The bag, workbench, furnace, chest and gear slots work like this:
  - Click picks up or puts down a stack, adds to the same thing, or swaps. Right click takes half, or puts down one.
  - Drag while carrying to share a stack out evenly; drag with the right button to put one in each.
  - Shift click sends a stack across; hold Shift and drag to send each one you pass. Double click gathers the same thing into one stack.
  - 1 to 9 over a slot swaps it with that hotbar square. Q drops one from a slot, Ctrl+Q the stack. Click outside the window to drop what you carry (right click: one).
  - Closing the window puts what you carry back in your bag, or on the ground if there is no room.
- **Recipe book** (in the bag): pictures of what you can make and what is missing. Click to make one, Shift click to make as many as you can. A recipe appears, with a star, the first time you hold one of its materials.
- **Workbench** (4 planks): right click it to make chests, furnaces, glow lamps and wool as well. There are no sheep: wool is pressed out of leaves, then coloured.
- **Furnace** (8 cobblestone, at a workbench): put something on top and coal, logs, planks or sticks below. Raw iron becomes iron, sand glass, cobblestone stone, dirt brick and logs coal. It carries on while closed, as long as someone is in the world.
- **Chest** (8 planks, at a workbench): 27 slots, or 54 with two side by side (to place the second, point at the ground beside the first). A little picture above shows what there is most of. Breaking it puts everything in your bag, and it stays if that won't fit. Chests and furnaces work in creative too.
- **Ask Pip** "how do I make a pickaxe?" and the answer comes from the recipe list, without any model.
- **Food:** you slowly get hungry, faster when running. Leaves sometimes give berries, and apples near a trunk. Cooked in a furnace, food fills much more, such as raw meat, fish and moonroot, and bread, soup and pie are baked there too. Well fed, you heal; empty, you weaken but keep one heart.
- **Danger:** long falls and staying under water hurt, and there is no flying. Landing on breezestone (the ore or the block) does a third of the harm, so a fall of up to 5 blocks onto it doesn't hurt at all. If you run out of hearts you keep your bag, unless you switch that off (when making the world, or in the menu at any time). Then your things fall where you were, an arrow and a beam of light show the way, and they wait until someone walks over them.
- **Things on the ground:** what you dig with a full bag, and doors, ladders and torches that fall, lie there to be picked up by walking close. They vanish after 5 minutes, except a fallen bag.
- **Pip** builds only with blocks you have collected, and says what is missing. Cobblestone will do for stone, and dirt for grass. Water, leaves and flowers are free. Taking down or undoing something Pip built gives back the blocks you paid.
- **Pip and chests:** moving a build takes the chests and furnaces in it along, contents and all. Pip won't remove, resize, recolour, undo or build over one with things in it.

### Tools and weapons

Every one comes from the table in `packages/shared/src/features/tools.ts`. **Wood** ones are made by hand (so is the first stone pickaxe); the rest need a workbench.

| Material | Speed (times the block's own) | Uses | Pickaxe can mine | Sword / axe / pickaxe / shovel / hoe damage |
| --- | --- | --- | --- | --- |
| Wood | 2 | 60 | Stone, coal | 5 / 4 / 3 / 3 / 2 |
| Stone | 4 | 130 | and iron, lanternstone | 6 / 5 / 4 / 4 / 3 |
| Iron | 6 | 250 | and diamond | 7 / 6 / 5 / 5 / 4 |
| Diamond | 8 | 600 | everything | 8 / 7 / 6 / 6 / 5 |
| Breezestone (pickaxe, axe, shovel) | 12 | 45 | as stone | - / 5 / 4 / 4 / - |
| Lanternstone (pickaxe, sword) | 4 | 180 | as stone | 6 / - / 4 / - / - |

- A **hoe** (2 of the material and 2 sticks, in wood, stone, iron or diamond) tills the ground for a field.
- Each step up is better at everything. Breezestone is the fastest there is and wears out soon. A lanternstone pickaxe finds one more in an ore about one time in three; a lanternstone sword does 3 more to hostile creatures at night.
- **Upgraded tools:** wooden, stone and iron tools also come as **+1** to **+4**. They can't be made, only won from creatures. Each step does 10% more than the plain tool to creatures and blocks and lasts 10% longer (so +4 is 40% more). From +2 they are also quicker to dig with and to swing again: +2 15%, +3 25%, +4 35%. Each has its level's colour (green, blue, purple, gold) and that many marks.
- **Shears** (2 iron) make quick work of leaves and wool, and leaves always come away whole.
- **Without the right tool** a block takes one and a half times its own time, and never less than 3 seconds, which is 10 swings (`WRONG_TOOL` in `packages/shared/src/items.ts`). What no tool is meant for, such as glass, torches and beds, comes away as before.
- **Monsters** feel all of a sword's blow or an arrow, half of any other tool's, and a third of a hand's or anything else's (`NOT_A_WEAPON`). Animals and other players feel all of it.
- **Swinging:** a hand does 2. A hit does full damage 0.7 seconds after the last one, and less if you are quicker, so fast clicking never pays. The little bar under the crosshair fills as you recover.
- **Bow** (3 sticks, 3 leaves) and **arrows** (1 stick and 1 cobblestone make 4): hold the right button to draw, let go to shoot. A full draw takes a second and does 8. Arrows fly in an arc, stop at blocks, and can be picked up again if they miss.
- **Friendly fire:** in survival, blows and arrows hurt other players too, with the same recharge, tools, armor and shield as against creatures, and half a second of safety after each hit (3 seconds after coming back, or joining). The menu's **Friendly fire: players can hurt each other** switch, on unless unticked, turns it off for the whole world. Nobody is hurt in creative or asleep in bed, and Pip never attacks players.
- **Wear:** a tool shows a bar as it wears, turns red and warns you before it breaks. **Tools wear out** in the menu turns this off for the whole world.

### Armor and shield

Four pieces (helmet or cap, chest, legs, boots), made at a workbench from the table in `packages/shared/src/features/armor.ts`. In the bag, click an empty armor box to put on the best piece you have, or Shift click a piece. Shift click a worn one to take it off. A row of shields above your hearts shows how much it helps, and friends see what you wear.

| Set | Made from | A full set takes off | Blows each piece lasts | Its own power |
| --- | --- | --- | --- | --- |
| Cloth | White wool | 24% | 40 | |
| Iron | Iron | 50% | 150 | |
| Diamond | Diamonds | 70% | 400 | |
| Breezestone | Breezestone | 36% | 100 | Each piece takes an eighth off a fall (half with all four) |
| Lanternstone | Lanternstone | 40% | 150 | Each piece makes creatures notice you from 10% nearer (40% with all four) |

- **Pieces:** the helmet gives 20% of its set's share, the chest 40%, legs 25% and boots 15%. They take 4, 7, 5 and 3 of the material, and can be mixed.
- **Limits:** no mix takes off more than 70%, and at least half a heart point (one of your 20) always gets through. Falls, drowning and hunger are not reduced by ordinary armor.
- **Why these numbers:** a mossling's 3 points become about 2.3 in cloth, 1.5 in iron and 1 in diamond, so each step is felt while creatures still matter. Cloth is cheap and helps on the first night. The two ore sets protect less than iron and give a reason to choose them instead.
- **Shield** (5 planks and 1 iron): hold it and hold the right button. It stops three quarters of what comes from in front (70 degrees to each side), before your armor takes its share. Raised within 0.4 seconds before a creature's blow, it pushes the creature back. It lasts 150 blocked blows. Doors and chests still open when you point at them.
- **Wear** follows **Tools wear out**, with a warning before a piece breaks. Worn armor is kept or dropped by the same rule as your bag.
- **Creative** has no armor: nothing is shown or worn, and what you wore is there again in survival.

## Friendly animals

Creative, survival and peaceful worlds have a few gentle animals on grass and snow. You can hunt them for meat; friends you have tamed can't be hurt.

| Animal | Comes for | Right click a grown one for |
| --- | --- | --- |
| Fluffkin | flowers or goldtuft | white wool |
| Butterbun | leaves or moonroot | a cup of milk |
| Tumblet | any seeds | an egg (fry it in a furnace) |
| Nuzzlet | berries, apples or saplings | a present of seeds, once it is your friend |

Hold their food to lead them, into a fenced pen for example. Feed two of a kind and they have a baby. Feed a nuzzlet three times and it is your friend: right click it to name it and have it follow, sit or stay. Ask Pip "where is Biscuit?" or "how do I tame a nuzzlet?". Animals you have fed or befriended stay for good. The menu has a switch to turn animals off.

**Hunting.** Left click an animal to hit it: it flinches and runs, and a bigger one takes more hits. In survival a grown one leaves 1 to 3 raw meat (puff chops, butter steaks, tumblet drumsticks or nuzzlet cutlets); babies leave nothing, and nothing drops in creative. Raw meat fills a little, and cooked in a furnace it fills much more. A tamed friend can't be hurt by anyone, and neither Pip nor creatures hunt animals. New ones keep arriving where there are few.

## Creatures

In survival, creatures come by day, and three times as often at night. They can hurt you, and you can fight back with your hands, a tool, a sword or a bow. Before each attack a yellow **!** appears and by day the eyes glow orange: step back, or hit a small one to stop it.

| Creature | What it does | Hearts it takes | Hits from a hand | Leaves you | From night |
| --- | --- | --- | --- | --- | --- |
| Mossling | A mossy stump that chases you | 1.5 | 18 | Berries | 1 |
| Dustnip | Little fast dust fluffs | 0.5 | 6 | Goldtuft seeds | 1 |
| Glumcap | A sulky mushroom that lobs glowing spores and backs away | 1.5 | 15 | A glowcap (2 and a stick make a lamp) and moonroot seeds | 3 |
| Grumblestone | A slow walking boulder that hits hard | 3 | 45 | Apples | 4 |

- Now and then one also leaves an upgraded tool, any kind alike: **+1** one time in 10, **+2** in 100, **+3** in 1,000, **+4** in 10,000. Dustnips and mosslings leave wooden ones, glumcaps stone, grumblestones iron. Raiders leave nothing, and diamond tools never come this way.
- The first nights are gentle: two at most near you to begin with, six from the fourth night. By day the most is a third of that (at least one): after dawn the extra ones lose interest in you and slip away once out of sight. A "night" here is ten minutes of play in that world.
- They never appear close by, in plain sight, near where you start, where a torch, lamp or other light is shining (a torch keeps them 9 steps away), or in buildings (under a roof or on a floor that was placed, or right beside something Pip built).
- **At night** (by the clock, not by how dark a place is) every one takes its night form: red eyes and teeth, a fifth faster, and a third stronger both ways (its blows do 1.33 times as much, and yours count 1.33 times less). One that lasts through dawn or dusk changes over and keeps its share of hearts.
- **Packs:** of the times one appears, about 1 in 10 is a pack of 2 or 3 of a kind, and about 1 in 50 a pack of 7 with a leader: half as big again, 3.5 times the hearts and 1.33 times the damage (on top of the night's). The rest come alone.
- Easier ones come more often: of those that can appear, dustnips most, then mosslings, glumcaps and grumblestones. In a world's first 10 minutes of play they come half as often.
- They don't all leave at sunrise: some stay about by day. They can't open doors, break blocks or climb.
- **Peaceful** in the menu sends them all away.
- Creative worlds have none unless you switch on **Night creatures in creative** (menu, off by default). Those only wander about: they can't hurt you and break nothing. Peaceful wins over it, and a new creative world is peaceful.
- **Developer > Creatures** turns them on or off, and sets how often they come, the most at once and how much damage they do.

## Enemy raid

**Start enemy raid** in the menu, for everyone in the world. It is off until somebody starts it, and **Stop raid** ends it. The screen edges turn red (a steady tint, never flashing, which each player can switch off), spooky music plays at your usual volume, and a bar at the top shows the time left and how many raiders are left.

- After five seconds the creatures above come in waves from some way off, more of them with more players. They go for what you have built, and for you if you get close.
- They break blocks slowly: cracks and dust show first, so chase them off and the block is safe.
- They can break what Pip built (not scenery such as hills and ponds) and blocks placed by hand near players, doors and fences too. They never touch the land, natural trees, chests, furnaces, garden plants, or anything you are standing on. If they break the soil under a plant, the plant lies on the ground as usual, and repair puts back the soil.
- It ends after three minutes, when every wave is beaten, or when you stop it, and then says what was saved and what was damaged.
- **Repair everything** (in the menu and on the result) puts back what raiders broke, free, wherever nothing new has been built. It is saved with the world until you use it. Pip mends a damaged build before moving, changing, removing or undoing it.
- Raiders leave nothing behind. Winning in survival gives each player a **Brave Badge**, which makes nothing, so raids are no way to farm things.
- It works in creative too, where raiders only go for buildings. A raid needs **Peaceful** off; the button can switch it off just for the raid.
- **Developer > Raid** sets the number of raiders and waves, the length, the raiders' health and damage, how close before they turn on you, how tough blocks are, how many come at once, and whether buildings and players are targets.

## Pip as a helper

**Others' Pips.** You see each player's Pip near them, in the look they picked, with their name on it ("Tess's Pip"), and it points where it has just built. **Show other players' Pips** in the menu hides them. What somebody says to their Pip is only shown as before, under the chat switch.

**"It".** Pip remembers, for each player in each world, what "it" and the last thing were, also after the game has been closed. Only ids and kinds are saved, never what was said. If you have made nothing yet, say "it" and point at nothing, Pip takes the newest build close by and says which, but asks before removing what somebody else built.

**Looks.** **Pip looks like** in the menu picks the lantern robot (the usual one) or a friend shaped like a person, in lantern colours with a little lantern, a glowing heart and a name tag, who walks beside you, jumps up steps and hops over to you if left behind or in deep water. It is your own choice, and others see the one you picked.

**Fighting.** Pip joins in when you hit a creature or a creature hurts you, or when you ask: "attack that mossling", "protect me", "get them off me". "Stop fighting" or "leave it alone" stops it until you ask again.

- A hit is a quarter of what yours would be with what you hold (the lanternstone bonus at night too), never less than a quarter of a heart, about every 1.2 seconds.
- Only hostile creatures within 10 blocks of you that you could see, and Pip stays within 8. Never players, plants or builds.
- Creatures never go for Pip and nothing can hurt it. Its hits don't turn a creature round or stop its blow, so it is no shield.
- What Pip finishes counts as yours, drops and all. Your tool is not worn by Pip.
- It helps against raiders, in creative too. **Pip helps in fights** in the menu switches it off for you.

**Crafting.** "Craft me a pickaxe", "make me some arrows". In survival Pip uses your bag and the rules of the crafting screen: a workbench or furnace must be within 6 blocks (a furnace also needs something to burn, and Pip does the baking at once). It makes the simple steps on the way, such as planks and sticks, all or nothing, and says what is missing. "A pickaxe" means the best one it can make, saving diamonds and other rare things until nothing else will do. In creative everything is free, so Pip just hands you the block.

"Undo" never takes back crafting or fighting. Pip says so, and asking again takes back the building before that.

## Things to build

Pip can build a house, cabin, tower, castle wall, bridge, fountain, well, robot statue, staircase, pyramid, igloo, treehouse, path, fenced pen, flower garden, campfire and lighthouse, and:

| Say | What you get |
| --- | --- |
| "build a pirate ship" | a ship with sails, a gangway and a captain's cabin; it floats on water, and the bigger ones have a hold with a chest |
| "build a rocket" | a rocket on its pad with a pilot's seat; the big ones have a launch tower |
| "make a treasure cave" | a rocky mound with a way in, and a chest, gold and glowing crystals at the back |
| "build a playground" | a slide, swings, a seesaw and a bench inside a fence |
| "build a windmill" | a round tower with four sails |
| "build a market stall" | striped awnings over tables of things to sell, up to three stalls |
| "build a dinosaur", "make a dragon" | a long-necked dinosaur, or a sitting dragon with wings |
| "build a maze" | a hedge maze with a chest to find |
| "build a snowman" | three snowballs with a scarf, a hat and stick arms |

Each comes in five sizes ("tiny" to "huge") and in other materials ("a brick windmill"). It can also add a waterfall, pond, river, hill, pit, tree, big tree, flowers, little forest, lamp post or rainbow.

**Turning.** "Turn the house around", "turn it left", "turn it right" or "make it face me". Everything turns with it: doors, ladders, stairs, torches, furniture and chests with what is in them. To move and turn, say both: "move the boat over there and turn it". If there is no room, Pip says so and leaves it as it was.

## Big builds

Ask for a whole place: "make a castle", "build a village here", "I want a farm", "make a harbour", "make a treehouse camp" or "build me a fortress". Pip says what is in it, and it goes up part by part. It is one thing: "undo", "move it", "make it bigger", "make it brick" and "add a door" act on all of it. The ground is levelled first, and what you built by hand, chests and plants are left alone. In survival the whole of it has to be in your bag. See [docs/plans.md](docs/plans.md).

## Mods

**Mods**, under **This world** in the menu (**Esc**), lists optional add-ons. They are off until someone switches one on, for everyone in that world.

### Defense plants

Plants that guard your home from creatures. Plant them on grass, dirt, sand or snow, one to a square, like placing a block. In creative, press **R** for the plant tray (they are in the block list on **E** too). In survival you make them by hand in the bag screen, and **Pip** can tell you how.

| Plant | What it does | Health | Grows in | Made from (survival) |
| --- | --- | --- | --- | --- |
| Dewcup | Gathers 1 glimmerdew every 20 s, holds 5 | 4 hearts | 10 s | 2 glimmerdew, 3 planks |
| Breezebell | Blows a puff of wind every 1.8 s at creatures up to 9 blocks away (1 heart) | 5 | 6 s | 3 glimmerdew, 2 sticks, 2 leaves |
| Rootknot | Stands in the way | 30 | 5 s | 2 glimmerdew, 2 logs |
| Syrupmoss | Slows creatures within 2.2 blocks to 0.4 of their speed | 7 | 4 s | 2 glimmerdew, 2 dirt |
| Pinchfern | Pinches a creature close by (3 hearts), then rests 3 s | 8 | 8 s | 4 glimmerdew, 2 cobblestone |
| Bangleberry | Bursts once when a creature comes near, hurting all within 2.8 blocks (7 hearts) | 3 | 6 s | 3 glimmerdew, 3 leaves |

- **Glimmerdew** is what plants cost. Your first comes from leaves (8 make 1), and after that from Dewcups: walk up to one to collect.
- **In creative** planting costs glimmerdew too (the drops in each recipe), and each kind has a short wait. You start with 20, get a free one every 5 s, and collect more from Dewcups.
- **Developer > Defense plants** (host only) changes the costs, waits, starting dew, trickle, plant damage and health, and has **Send test pests**.
- A new plant sits on a little mound while it grows. A hurt one droops and turns brown. Right click it with glimmerdew in your hand to mend half its health (free and whole in creative).
- Plants only fight creatures that are hostile, raiders included. They never hurt players, friends or Pip's things, and don't shoot through walls. Players can't hurt them either.
- Dig one up to get it back. It keeps the harm it has taken, and grows from the start when planted again. If the ground under it goes, it drops as an item.
- A world holds 48 plants. Plants work while a player is within 48 blocks.
- Switching the mod off puts the plants to sleep. They stay, do nothing and can't be hurt, and wake when it is on again.

## How the helper works

1. The client sends your words, where you stand and what you point at.
2. The server turns that into a short summary and a list of **candidates**: places ("where you are pointing", "by the water") and objects ("the stone house you built", "a tree 6 blocks away").
3. The agent library ([packages/effects](packages/effects/README.md)) breaks the request into steps and answers small closed questions: which action from the **catalogue** (`packages/shared/src/catalogue.ts`), which size, which object. It can only choose; it never writes code or coordinates.
4. Who answers, in order: **Jev** (TypeSafe's decision model, about 0.1-0.2 s), then a **Hugging Face chat model**, then **offline rules**. Fixed safety checks run first, then a model check. If no model answers, Pip refuses.
5. The **executor** checks each choice against the catalogue, finds a sensible spot, runs a generator and sends the block changes to everyone. Every change to the world can be undone.
6. The chat model writes Pip's reply from what really happened. Refusals and bad news use fixed words.

A typical request takes 1-2 seconds. Press **F4** to see every question, who answered it, how sure it was and how long it took.

Pip also follows on: "make it bigger", "actually make it out of stone", "now move it over there", "add a waterfall next to it", "build a house here and put a pond next to it".

The code that connects the game to the library is `packages/server/src/agent/index.ts`. `AGENT=stub` swaps in a keyword helper, which the tests use.

### Keys, limits and where they are read

| How you run it | Where keys come from |
| --- | --- |
| `npm start`, `npm run dev` | `.env` in the repo root (never committed) or the environment |
| The "latest code" icon | `.env` in the repo root, else as the next row |
| Installed app, portable exe, `npm run desktop` | The first of: `$SPEECH_CRAFT_ENV_FILE`, `%APPDATA%\Speech Craft\.env`, a `.env` next to the exe. The environment also counts |
| Docker / Cloud Run | Environment variables |

**Keys saved in the app** (**For parents**, then **Keys for Pip's helper**) come before all of these. They are kept in `%APPDATA%\Speech Craft\keys.json`, encrypted for your Windows user, are never shown again, and count from the next start of the game. Saving one doesn't switch the online helper on: [the switches and the notice](#for-parents) still decide.

Keys in a `.env` file, or in Windows variables, are passed on to the programs the game starts (ffmpeg, whisper). Keys saved in the app are not. Invited friends use the host's keys once the host has agreed.

The Hugging Face token is also picked up from `hf auth login`. Daily limits keep a runaway loop cheap: 500 chat-model calls and 3000 Jev calls (change them in `.env`); once both are used up, Pip asks you to come back later, because no model can check what is said. The offline rules still work with the online helper switched off ([For parents](#for-parents)). Each player may ask 20 times a minute. When Pip is without a model, players see a small sign and are told once in words; the host sees the day's calls under **Developer > Pip's daily limit**. A turn costs about $0.0002.

### Privacy

- **With keys set, and only after a grown-up has said yes (at the host's computer, and in the player's own page),** what you type or say to Pip, a short description of your surroundings and the last few messages go to TypeSafe and Hugging Face (and its inference provider). The first message brings up a notice that says so. **No, keep it on this computer** gives you Pip with the offline rules. Without keys nothing leaves the computer that runs the game, and there is no notice.
- The server only passes on a message that comes with that yes. What was said without it doesn't reach a model later on as context either.
- Messages with phone numbers, addresses, passwords or worrying content are stopped before any model sees them, by English word lists. A model then checks the rest.
- **When no model can check a message, Pip refuses it,** kindly: with keys set, but the service down or over its daily limit. Without keys, or with the online helper off, nothing is sent and the replies are fixed templates, so Pip goes on with the word lists alone. If only the chat model has a key, it does the checking as well.
- Player-to-player `/say` chat is never sent to a model, and player names only if somebody types one to Pip; rude or private ones are hidden.
- This is a careful start, not a finished safeguard. [What the privacy laws for children ask, and what is missing](docs/privacy-review.md). The [phrases it is tested with](packages/effects/README.md#safety).

### For parents

**For parents**, on the title screen and in the menu, has four switches. All start on, so that the game plays as it did, and because the steps that send something away wait for a yes of their own.

| Switch | Off means |
| --- | --- |
| Pip's online helper | Pip uses the offline rules only |
| Voice input | Nothing is recorded, and the server takes no recordings |
| Chat between players | Nobody reads what others type, to each other or to Pip |
| Playing with friends | No inviting, no joining, no online worlds in the app, and no playing in a browser on another computer |

- The switches are kept in `parents.json` in `DATA_DIR` and count for everyone who plays on that computer's server. The server keeps to them; they are not only hidden. They can only be changed in a browser on that computer. In Docker, or without a screen, edit the file (`{"helper":false,"voice":true,"chat":true,"friends":true}`) and restart.
- When you visit a friend's world or play in an online one, your own computer's switches count as well as those there.
- The yes to the notice is kept in the browser, for each browser. If somebody new gets the words, it asks again.
- **The computer that hosts has to agree too.** A yes or no given in a browser on that computer is also kept in `parents.json`, and the server sends nothing online without a yes there, so guests can't switch the helper on for themselves. A server that nobody opens on its own computer, such as one in Docker or Cloud Run, stays offline unless `parents.json` there has `"agreed":{"yes":true,"to":"..."}`, where `to` is the list from `/api/parents` joined with `; `.
- **A small hurdle, not real protection:** all this is behind a multiplication sum. After a wrong answer there is a short, growing wait and a new sum. An older child can do it, look it up, or edit the file.

### Voice

The game listens only while you hold **V** or the Talk button, with a red sign on the screen that says where the sound goes.

- **Whisper on this computer comes first.** The installed game brings it along: [whisper.cpp](https://github.com/ggml-org/whisper.cpp) 1.9.2 and the small English model `base.en` (quantized), on the processor, without a graphics card ([licenses](THIRD_PARTY)). Run from the code, it is what you set up or what `npm run voice` fetched ([where it looks](#settings-environment-variables-or-a-env-file)). The page sends the recording as a WAV file, so ffmpeg is only needed by a browser that can't make one. The recording is kept in memory until it has become words, and is not saved.
- It takes a second or a few from letting go of **V** to the words, longer on an old or busy computer. A recording stops by itself after 20 seconds.
- **The browser's speech recognition** is used only where whisper isn't set up (or if you pick it in the menu), and only after a grown-up has read the notice and said yes. In Chrome and Edge it **sends the sound to the browser maker's online service**. Chrome's works; Edge's sent back no words when we tried it. The game opens the microphone itself, so the one picked in the menu (**Talking to Pip**, with a test) is the one used. The desktop app doesn't have it.
- With neither, Pip says so, and you can type.
- Spoken replies use the best English voice on the computer. The menu (**Esc**, **Voice and microphone**, "Pip's voice") lists others, with speed, pitch and **Try it**. Some browsers list **(online)** voices, which send Pip's words to their maker: those are only used if you pick one. [What an even better voice would take](docs/voices.md).
- Pip stops talking when you hold **V** or ask something new. If an answer takes long, Pip says something like "Let me think" first.

## How large a world can grow

Each limit is far past what play reaches. Nothing somebody built is thrown away to get under one: what would add more is refused with a short message.

| What | Most in one world |
| --- | --- |
| Blocks changed from the land as it was made | 1,000,000 (those already changed can still be changed) |
| Things Pip built | 2,000, of 1,500,000 blocks between them |
| Chests and furnaces that have been opened | 2,000 |
| Undo and redo | 30 steps each, remembering 600,000 blocks. The oldest are forgotten |
| Players whose bag is remembered by name | 200. A name with an empty bag makes way for a new one |
| Things from players' bags on the ground | 500. Past that, you keep your bag |

Saves are written to a new file first and then put in place. The save before is kept as `world.json.bak`. If `world.json` is missing, the copy is loaded; if it is damaged, move it aside and the copy is used. If a save fails, the host is told in the game, and again when saving works.

## Settings (environment variables, or a `.env` file)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8080` | Server port |
| `HOST` | `127.0.0.1` | `0.0.0.0` lets others on your network in, with the invite code |
| `DATA_DIR` | `./data` | Where worlds are saved, every 10 s and when the last player leaves: the first one in `world.json`, the others under `worlds/`, deleted ones under `deleted-worlds/`. The desktop app uses its own user-data folder |
| `FRIENDS_HOST` | `0.0.0.0` | Network address that **Invite friends** listens on (ports 38420 to 38423), only while inviting |
| `SPEECH_CRAFT_ONLINE_URL` | the web version | Where **Online worlds** are: another hosted copy, over https (or this computer, for tests). Not used at a host |
| `WORLD_SEED` | `1337` | Seed for the first world (others get a random one) |
| `TYPESAFE_API_KEY`, `HF_TOKEN` | none (HF: saved login) | Switch on Jev and the chat model |
| `LLM_MAX_CALLS_PER_DAY`, `JEV_MAX_CALLS_PER_DAY` (and `..._TOKENS_...`) | `500`, `3000` | Daily limits |
| `EFFECTS_DECIDERS`, `EFFECTS_REPLIES`, `AGENT` | `jev,llm,rules`, `llm` | Who decides; `templates` replies; `AGENT=stub` |
| `WHISPER_CPP_BIN` | the installed game's own, else `~/tools/whisper.cpp/Release/whisper-cli.exe`, else `desktop/voice` | whisper.cpp program |
| `WHISPER_MODEL` | the installed game's own, else `ggml-base.en.bin` or `ggml-small.en.bin` in `~/.cache/whisper.cpp`, else `desktop/voice` | Speech model |
| `FFMPEG_BIN` | `ffmpeg` | Audio converter, only for a page that couldn't send a WAV |

## Layout

```
packages/shared    blocks, terrain, world, generators, action catalogue, protocol, agent contract
packages/server    express + WebSocket server, saved state, context builder, executor, agent seam, speech-to-text
packages/client    three.js client: meshing worker, player, other players, Pip, chat, voice, music
packages/effects   generic "user says something, app changes" agent library (its own README)
desktop            Electron wrapper
```

To add creatures, survival rules, events or mods, see [docs/entities.md](docs/entities.md).

## Known gaps

- The word lists know only English, and the model check can be wrong. Do not run this for strangers yet.
- No accounts, no TLS. Not ready for the open internet ([what it would need](docs/hosting.md)). All players share the daily model limits.
- Pip cannot name a sign or add windows. It can put a door on a building, one wall that faces you.
- It can pick a wrong option when two are alike; F4 shows what happened and "undo" puts it back.
- The chat model sometimes embellishes, or suggests something a little beyond what the game can do.
- A new build may be nudged a few blocks to avoid earlier builds.
- Tools: other players see your tool and swing, but not an arrow on your bowstring.
- Water spreads 5 blocks from where it stands and falls any height, but only near players, and only in new worlds unless "Water flows" is switched on. It washes nothing away, and boats don't drift with it.
- Sounds: you don't hear other players' footsteps, digging or swings. A browser plays nothing until your first click or key press.
- A shut door or gate, a fence, or a wall two blocks high keeps creatures out, so they can be shot from somewhere they can't get to.
- Things on the ground: with more than 100, the oldest vanishes. Anyone can pick up another player's fallen bag, and the arrow points to one thing of it at a time, the nearest. A block placed over a flower still loses the flower, and an arrow lying where it landed still goes after a minute.
- Food can't be cooked yet. Old worlds, made before caves, have no ores, so they have no iron or diamond.
- A chest's picture is hidden if a block is right on top of it. Chests, furnaces and workbenches look the same from every side.
- Copying a build leaves its chests and furnaces behind.
- Bags, beds, pets and maps are saved by player name, which is your character's name, whatever the capitals. Without accounts, anyone who joins with your name gets your bag, and everyone called "Builder" shares one.
- Falls and drowning are worked out from positions each player's own game reports, so a changed game can avoid them.
- Light: a held torch does not light the way until it is put down, and Pip cannot place one. Pip's own lantern body always glows. A campfire Pip built before torches came, with red wool on top, hides its lamp: break the wool.
- Doors, ladders, stairs, slabs, fences, gates and trapdoors come in wood (stairs and slabs in stone too). Two slabs don't join into one block, stairs don't turn corners, and creatures can't open doors or climb.
- A door or ladder that Pip or a raid removes the support of stays where it is; only breaking the block by hand takes it down. Torches fall either way.
- Moving something keeps the way it faces; ask to turn it too. Without a model, "turn the house" with no way named can be taken for building one. Only things Pip built can be resized or recoloured.
- Natural trees are recognised by their logs and leaves, so two touching trees can move together.
- Each joining player gets every changed block of the world at once, compressed: at 200,000 blocks 0.5 MB and about a tenth of a second to load, at 1,000,000 (the limit) 2.4 MB and about half a second.
- Windows is the only platform tried. Touch screens are not supported.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE). All block art, the music, the sound effects, the helper character and the code are original to this project. The music is synthesised from the scores in `packages/client/music`, and the sounds from the table in `packages/client/src/sound-recipes.ts`, both with no samples.

The installed game also brings other people's work for voice: whisper.cpp, OpenAI's Whisper model and Microsoft's Visual C++ runtime. Their licenses are in [THIRD_PARTY](THIRD_PARTY), and next to the program in the installed app.

## Issues

[Issues](https://github.com/joeflack4/speech-craft/issues). For Joe: the [board](https://jf4.dev/speech-craft-board), and the [private board](https://jf4.dev/speech-craft-private-board) with its [private repo](https://github.com/joeflack4/speech-craft-private) for security, accounts and hosting.
