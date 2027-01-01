# Entities, health, settings and mods: where features plug in

Everything here runs on the server and is drawn by the clients. With no feature switched on, the game is plain creative building.
The hostile creatures (`features/creatures.ts` in all three packages) use nearly every hook, and the garden mod (`features/garden.ts`) shows [how to write a mod](#writing-a-mod). `features/test-creature.ts` is a smaller example that only the tests spawn.

## Adding a feature

A feature is up to three new files, each with **one import line**:

| Part | File | Add the line to |
| --- | --- | --- |
| Shared: kinds, settings, mods, recipes | `packages/shared/src/features/<name>.ts` | `packages/shared/src/features/index.ts` (`export * from './<name>';`) |
| Server: behaviour and rules | `packages/server/src/features/<name>.ts` | `packages/server/src/features/index.ts` (`import './<name>';`) |
| Client: models, menu, HUD | `packages/client/src/features/<name>.ts` | `packages/client/src/features/index.ts` (`import './<name>';`) |

Prefix names with the feature (`raid:start`, `raid_brute`), because every registry refuses a name used twice. An error in a hook is logged once and does not stop the world.

## Shared

- `registerEntityKind({ kind, name, width, height, hp, speed, faction, saved?, rooted?, safe? })`. `saved` keeps it with the world (plants); `rooted` ignores knockback; `safe` can't be hurt: shots pass, and a player's blow only reaches the `hurt` behaviour, with 0; `planted` is for what stands in a plant block (below). A kind whose safety depends on who strikes gives a `spared` behaviour instead. `flies` is for projectiles and `item` for things on the ground (both below). Faction is `hostile`, `friendly` or `neutral`.
- `registerFeatureSettings(feature, fields)`: `number`, `toggle` and `choice` fields with defaults. Only declared settings are accepted, and numbers are kept in range. `{ host: true }` is for tuning that only the host's Developer menu shows: a guest's changes to it are dropped.
- `registerMod({ id, name, description })`: a switch in the Mods section, off by default.
- `registerRecipe({ id, name, inputs, output, feature?, place? })`, `craftRecipes(feature?)`, `canCraft(recipe, have)`. Items are strings: a block key or your own id. Recipes without a `place` are made by hand in the bag screen (`handRecipes(settings)`); give the others one, such as `'workbench'`. A recipe with `place: 'furnace'` has one input and `seconds`; fuels and the station recipes are in `features/stations.ts`. The bag shows a recipe once the player has held one of its inputs (`seen` in their record).
- World settings are `{ mode, peaceful, mods, features }`. Changing the mode also sets `peaceful` (creative: on, survival: off) unless the same change sets it.

Items (`packages/shared/src/items.ts`): `registerItem({ id, name, stack?, food?, tool?, colour? })`, `itemDef(id)`; every block is already an item under its key. `digSeconds(block, held)` and `blockDrops(block, held)` say how survival digging works, from the `dig` part of each block. Block ids come in ranges for each feature, listed at the top of `blocks.ts`.

The ores' items (`coal`, `raw_iron`, `diamond`, `lanternstone`, `breezestone`, and the metal `iron`) and the nine-to-a-block recipes are in `features/materials.ts`. The furnace turns `raw_iron` into `iron`.
A block that shines is listed in `glows` (`blocks.ts`) to be drawn at full brightness, and in `LIGHT_SOURCES` (`shared/src/light.ts`) with how strongly it lights what is round it, 14 at most.

## Light

`shared/src/light.ts` has the rules, with a list of what lets light through. Levels are never saved. `chunkLight` works out a chunk and its margin from the 3x3 chunks, for the mesh worker; `skyLight` and `blockLight` answer for one cell by searching outward, for the server, and give the same numbers. A new block that isn't a whole cube lets light through unless `COST` says otherwise.

On screen, `client/src/light.ts` adds the light in the shader. Models of entities and players take the light where they are by themselves: use `MeshLambertMaterial`, and `MeshBasicMaterial` for what should show in the dark, such as eyes and warnings.

Shaped blocks (`shape-table.ts`, `shapes.ts`): one id for each family, direction, half and open state, but one item for each family. Two slabs join into a whole block (`slabJoined`). Stairs turn corners, worked out from their neighbours by `fenceJoins`, which therefore must be passed to `blockBoxes` for stairs too. After code of Pip's changes blocks, `dropLoose` takes down the doors, ladders and torches left unheld. Chests and furnaces have a front and an id for each way: use `boxKind` or `unturned`, never `=== B.chest`. `isLeaves` covers the leaves Pip makes for free. `blockBoxes(id)` is the outline and `bumpBoxes(id)` what you walk into (pass `fenceJoins` for fences); `bumps` tests a box against the world. `isSolid` and `isOpaque` are true for whole blocks only. `placement` gives the edits for placing one. Only `game.edit` (a change by hand) keeps door halves together and takes down unsupported doors, ladders and torches (`dropTorches` does the torches for code that changes blocks itself), so code that breaks blocks for a player should use it. `raycast` hits the real shape.

## Terrain and its versions

`GENERATOR` (`terrain.ts`) is the version new worlds get. Each world saves its own (`generator` in `world.json`, missing means 1) and sends it as `gen` in `welcome`. Pass it on: `new World(seed, gen)`, `generateChunk(seed, cx, cz, gen)`, `heightAt`, `biomeAt`, `findSpawn` and `seaLevel(gen)` (20 in version 1, 32 from version 2). Left out, it is the newest.

Never change what a released version makes, or the ground moves under people's builds. `packages/shared/test/generator.test.ts` holds a stored hash of version 1; a change to the land, caves (`caves.ts`) or ores (`ores.ts`) needs a new version.
Version 4 adds places (`places.ts`) to version 3's land: at most one in each `REGION` square, planned from the seed alone and stamped into the chunks it covers, so a chunk never needs its neighbours. Nothing is within `PLACE_CLEAR` of the start but the little first camp. `placesNear` lists them, `buildPlace` gives a place's blocks and chests, `yardAt` its levelled ground and `calmAt` where creatures don't appear. A new kind is a line in `PlaceKind`, its `fit` rule and a function in `DRAW`. The server fills chests once (`features/places.ts`).

Version 3 (`biomes.ts`) has more kinds of land, rivers, and its own woods, grounds and small plants (ids 200-215). Code that means "a trunk", "leaves", "a small plant" or "ground to dig" uses `isLog`, `isLeaves`, `isFlower` and `isEarth`, not one block id. Each kind of leaves also has a `freeLeaf` form that gives none back, for those Pip puts down in survival (ids 225-230).

`world.groundY` is the surface: where a cave opens on a hillside it gives the height the hill had, unless someone has changed that block.

## Map, boats and fishing

`features/map.ts` keeps each player's walked land, found places and markers by name (limits in `MAP`; the land is one bit for each chunk, by regions of 32 by 32); `markFound` puts a place on one, and `hasMap` says whether the map works for a player. On the client, `map-tiles.ts` paints the ground at several distances, `map-full.ts` is the whole-screen map and `map-mini.ts` the corner one. `features/boats.ts`: a boat is a saved flying entity with `pick`, so it can be pointed at; its rower's game moves it and the server checks each move with `boatFits`. `features/fishing.ts` keeps each line, when it bites and whether the pull was in time.

## Weather (`features/weather.ts`)

`game.state.weather` is `{ kind: 'clear' | 'rain' | 'storm', left }`, saved with the world; change it with `state.setWeather`. The server tells clients `weather:now` and, in storms, `weather:thunder`. `fallsAt` says whether a column gets rain, snow or nothing, `keepsRainOut` and `skyOpen` what is a roof, and `rainedOn(game, x, y, z)` (server) whether a block is being watered. On the client, set `weatherDetail.low` to draw less.

On the client, `game.batch.add(object)` draws an object's plain boxes (and geometry marked `userData.shared`) together with the entities'; `remove` it when it goes. Other players' Pips use it (`client/src/other-pips.ts`).

## Flowing water (`features/water.ts`, `server/src/water.ts`)

`B.water` is a source. Ids 231-236 are water on the move: use `isWet(id)` for "any water" and `isFlow(id)` for the moving kind; `=== B.water` means a source only. Flowing water is never an edit. On the server, `state.get` counts it as air (for building, digging and undo) and `state.wet` and `game.getBlock` show it (for whatever moves or looks). It flows only into air, so every block holds it back. Sources that Pip stood up above a build's pools (`held`), such as a waterfall's sheet, never run. `state.set` and `state.commit` tell it what changed; code that changes blocks any other way must call `stir`. It is saved apart, as `flow` and `stirred` in `world.json`. The water mesh has a `flow` attribute, which way it runs at each corner (y below 0 where it falls), for a shader to use.

## Looks

`client/src/look.ts` says how fancy the picture is (`look.level`: `low`, `normal` or `high`) and whether **Less movement** is on (`look.calm`); put anything that costs much behind it, and nothing at all on Low. `surface.ts` adds to the chunk shaders: variants by place, rustling (High), swaying and moving water, all from the time and place. A new tile that looks the same any way up can join `TURN` there. `particles.ts` is the one pool of flying bits (`features/particles.ts` says when), `blobs.ts` the soft shadows, `dome.ts` and `clouds.ts` the sky.

## Server (`hooks.ts`, `game.ts`)

- `registerBehaviour(kind, tick | { tick, hurt, died, interact })`: what entities of a kind do. `walk` is cleared every tick, so call `game.moveToward` in each one.
- `registerSystem({ id, start, tick, playerJoined, playerLeft, playerDied, playerRespawned, playerHurt, playerAttacks, allowEdit, edited, useBlock, entityDied, settingsChanged })`: all optional apart from `id`. `playerHurt` (which is told where a blow came from) and `playerAttacks` can return a different amount; `allowEdit` can return false.
- `registerClientMessage(name, (game, player, data) => ...)`: messages from `game.tell` on the client. **Check the data**, any client can send it. With `{ host: true }` only the player on the hosting computer is heard (`isHost`), as for everything the Developer menu does.

The `game` object (one for each open world):

- Slowing: set `entity.slow` (a share of its speed) from a system's `tick`; it lasts that tick.
- Entities: `spawn(kind, pos, { yaw, state, faction, maxHp })`, `despawn`, `damageEntity(entity, amount, { player | entity | cause }, from?)`, `entities`, `entity(id)`. `spawn` returns undefined at the limit of 150.
- Finding: `nearestPlayer`, `nearestEntity(pos, faction, range, match)`, `nearestStructure` (things Pip built), `canSee(from, to)`, `eyes(who)`.
- Moving: `moveToward`, `moveAway`, `face`, `jump`. Blocks: `getBlock`, `setBlock`. For something in the air, set `entity.vel` yourself; gravity still applies.
- Players: `players`, `alive`, `damagePlayer(player, amount, cause, from?)`, `healPlayer`, `sendVitals` (after changing `player.vitals`, such as hunger), `sinceHurt`. The cause reads as "Ended by ___".
- Settings: `settings`, `mod(id)`, `options(feature)`, `changeSettings(patch)`.
- Saving: `data(feature, fresh)` is an object saved with the world; call `markDirty()` after changing it. `scratch(feature, fresh)` is forgotten when the world closes.
- Events: `startEvent(name, payload)`, `stopEvent(name)`, `eventAge(name)`. Players who join in the middle are told too.
- `tell(name, data, player?)` reaches `registerServerMessage` on one client or all.

`entity.state` is sent to clients (keep it small). `entity.memory` stays on the server. `entity.age` is in seconds, so it works as a timer.

The world ticks 15 times a second while someone is in it. Entities further than 48 blocks from every player stand still.

## Projectiles (`packages/server/src/projectiles.ts`)

For anything that flies: arrows now, and thrown or shot things for other features.

1. Shared: `registerEntityKind({ kind: 'raid_bolt', ..., speed: 0, flies: true })`. A flying kind has no gravity, walking or knockback of its own, can't be hit, moves however far the players are, and isn't saved.
2. Server: `registerProjectile('raid_bolt')` once. Client: `registerEntityModel('raid_bolt', ...)`, pointing toward -z; `entity.vel` gives its tilt, and `state.stuck` and `state.pitch` once it has landed.
3. `launch(game, kind, from, velocity, { damage, by, gravity, pickup, hurtsPlayers, spares, only, flySeconds, stuckSeconds })`.

`by` is who shot it (`{ entity }`, `{ player }` or `{ cause }`) and is never hit. Players are passed through unless `hurtsPlayers` is set; a raid's shots would set it. `pickup` is an item left lying after a miss. Each tick the whole path is checked against block shapes and entity boxes, so nothing is skipped over at any speed. There are at most 40 in a world; the oldest goes.

## Tools (`features/tools.ts`)

`TOOL_MATERIALS` and `KINDS` in the shared file make every tool, and `tool-upgrades.ts` the +1 to +4 ones (`tool.level`, `boost`, `haste`; no recipes). What enemies leave is in `enemy-drops.ts`; **Developer > Upgraded tools** drops one of each level. A tool's `material`, `extraFinds` and `nightDamage` are on `item.tool`. `toolDrops(block, held, roll)` is what digging gives, `swingDamage(damage, since)` the swing rule. In survival the client keeps the server told which slot is picked; what others see in your hand is read from the server's copy of the bag. Wear is `wear(game, player)` in the server's survival feature, which heeds the `tools.wear` setting.

## People

A look is a pick from each list in `LOOK_PARTS` (`shared/src/person.ts`), written as a short text with one letter or digit for each part. Only add to the end of a list, or saved looks change. `readLook` makes the best of anything damaged, and `lookFor(id)` is the look of somebody who sent none.

On the client, `person-shape.ts` makes the shape: everything somebody has on is one mesh, coloured by its corners, and each corner follows one bone. So a person is one draw call, and one more for lanternstone's lights and one for the name. `person.ts` moves it: `new Person(look)`, `live(dt, { speed, pose })` each frame, `hands` to put things in (set `userData.busy` on one you place yourself; the arm reaches for it), `head` and `body` to hang things on, `wear(itemIds)`, and `dispose()`. Those who look alike share a shape. `studio.ts` takes pictures of people for the bag and the menus. `remote.ts` has the other players: `figures`, `hands`, `people` and `poses`.

The villagers of the test room have an age, and a face that speaks. `villager-chibi.ts` draws each of the six from the same pieces in a player's size, `villager-rig.ts` fits that to their age with a `Frame` (heights, head, stoop) and moves it, and the mouth, brows and eyelids are morphs of the one mesh. `makeVillager(id, style)` in `villager-models.ts` makes one in a style; a new style is one more function in `STYLES` there. `npm run villager-pictures` puts pictures of them in `playtest/out`.

The `real` style (`villager-real.ts`) loads one file for each of the six from `packages/client/villagers-dev`. That folder is outside `public`, so the development server has it at `/villagers-dev/` and no build, image or installer does. `python tools/villagers/make.py` makes the files (Python 3 with numpy and Pillow) from MakeHuman's free data, which is not in the repository: `VILLAGER_SOURCE` says where it is. `people.py` there says who they are, `wear.py` makes what the data doesn't have. `npm run villager-pictures -- real` shows them in the game's own light.

The cat people's `semi` style (`cats/semi.ts`) works the same way: `semi-<who>.glb`, made by `python tools/villagers/semi_make.py` (also needs scipy). `semi_people.py` says who they are, `semi_face.py` shapes and paints the head, `semi_hair.py` makes hair in locks, ears and tails, `semi_wear.py` cuts and paints the clothes, and `semi_thin.py` takes out triangles. Beside the bones of the real ones they have `earL`/`earR`, a chain `tail0` to `tail7`, `gripL`/`gripR` and after them `curlL`/`curlR` that close the fingers, `hairL`/`hairR`/`hairB` where hair is loose, and under a skirt or a long coat eight pairs `skirt0`/`hem0` and so on, which `SemiCat.follow()` puts where the legs are: call it after a pose has moved them. Fur is a few layers of one shape; which layer a place is in stands in its texture place. `semi-<who>-light.glb` is the same person with half the triangles, three meshes and two pictures (`makeSemi(id, undefined, true)`), for a headset and for Low detail. `semi-moves.ts` has the poses of `CAT_POSES`, each person's own; `semi-rig.ts` puts hands and feet where a pose wants them, and `semi-things.ts` shapes what they hold. `npm run villager-pictures -- cats semi` shows them, `--light` the light ones, and `--poses` each of them in every pose.

The `life` style of the cat people (`cats/life.ts`) is made the same way, by `python tools/villagers/life_cats.py` (scipy too). `life_body.py` adds a cat's share to the face, ears, a tail and bones for bending far; `life_fur.py` the coats, fur, hair and eyes; `life_wear.py` cuts the clothes from the body's own shape; `life_thin.py` takes triangles out. In the game `cats/life-look.ts` draws fur as layers of one mesh, with one file's `_COMB` saying how hair lies, and the weave of cloth close up. A `pose` on a `LifeCat` holds the body some way: skirt, tail and the bones between the joints follow. `node playtest/cats-life.mjs` takes pictures of them, and `bend` in it shows them sitting, curled up, stretching and dancing.

`characters.ts` keeps up to five characters in the browser, and `creator.ts` is their window. `hello` carries the name and look; the message `character` changes them. The server's `change` (`connection.ts`) has a player with a new name leave and come in again where they stand, through `playerLeft` and `playerJoined`. So what a feature keeps by name must be put away in the first and taken out in the second.

## Armor and shield (`features/armor.ts`)

`ARMOR_MATERIALS` and `ARMOR_PIECES` in the shared file make every piece; `item.armor` has its slot and share, and `usesOf(item)` how long anything lasts. The server keeps the four worn slots in the player's survival record (`wornOf`), and its `playerHurt` hook takes off `softened(amount, shield, armor)`. Causes in `UNARMORED` go past it, so give a new harm of that sort a name listed there. Only harm with a `from` can be blocked.

On the client, `person.wear(itemIds)` puts pieces on somebody (see [People](#people)), and `drawArmor` in `person-shape.ts` has their shapes. `heldThings` in `features/tools.ts` gives an item a shape and pose of its own, and `bagAddon` in `features/survival.ts` adds to the bag window.

## Hostile creatures (`features/creatures.ts`)

Every number is in the shared file: `CREATURES` (each with a rough `strength` for making up raids, and a `chance` that goes down as strength goes up), `NIGHTS`, `WORLD_LIMIT`, `DAY_EVERY`, `DAY_FEWER`, `NEW_WORLD`, `NIGHT_FORM`, `PACKS` and `LEADER`. Developer > Creatures (`creatures` settings) scales them, and the menu's `creative_night` lets them into creative, where those that come by themselves only wander. The server file has:

- `spawnCreature(game, kind, pos, { target, stays, noDrops, yaw, health, attack, notice, leader, ownNumbers })`. `target` is where to go when no player is within 8 blocks: a position or a `Target`. `stays` keeps it when far from players. `leader` makes it a pack's leader, and `ownNumbers` gives it the night's look without the night's strength. Those spawned this way don't count toward the night's limits. `setTarget(entity, target)` changes it later.
- `Target` is `{ pos, height, alive(), hurt(game, amount, cause, from) }`. `placeTarget(pos, hit)` makes one for a spot or a block (the blow only calls `hit`; breaking anything is up to you), `entityTarget(game, entity)` for an entity.
- While `isNight`, a creature's `state.night` is set: clients draw its night form, and it is quicker and stronger. A leader has `state.leader` and `state.size`, which `rayToEntity` and `distanceToEntity` go by (`entitySize`); on the server its `def` is a bigger copy of the kind's. A behaviour's `takes(entity, game, amount)` says how much of a blow gets through.
- `addTargets((game, creature) => Target[])`: more things for every creature to go for, such as plants. `chooseTarget` is the one place that decides. Creatures have `faction: 'hostile'`, so plants find them with `game.nearestEntity(pos, 'hostile', range)`.
- `mayAppear(game, kind, pos)` is the rule for appearing by itself. Darkness is `isDark` in `server/src/darkness.ts`: block light of `DARK_BLOCK` or less, by night or with sky light of `DARK_SKY` or less.
- `loot(game, pos, stack, killer)` leaves drops on the ground if a player won.
- `dice.roll` is where every random choice comes from; tests replace it.

`creature-path.ts` has `walkTo(game, entity, to)`: straight there if the way is clear, else a search of at most `SEARCH_LIMIT` squares, `SEARCHES_PER_TICK` searches in a tick. It steps up one (a little more out of water), drops at most three, swims, and never opens doors. With `far` set, as for raiders, a search that gets no nearer is followed by one long search of `LONG_LIMIT` squares, one a tick for the whole world.

A projectile's `spares` is a faction it passes through. A client model may have `leaving(left, dt)` to draw its own way of going.

## Writing a mod

A mod is a feature with a switch. Defense plants is the example: `features/garden.ts` in each package, and `client/src/garden-art.ts` for its pictures.

1. **Switch.** `registerMod({ id: 'garden', name, description })` in the shared file. It shows up in the Mods section, off.
2. **Hide everything while off.**
   - Recipes: give them `feature: '<mod id>'`. `bookRecipes` then leaves them out of the bag, the workbench, crafting on the server and Pip's answers.
   - Items: `registerItem({ ..., mod: '<mod id>' })`, or `mod` on a `BlockDef`. `shownItems(settings)` leaves them out of the block list on **E** and Pip's answers, and the creative hotbar lets go of them.
   - Behaviour: check `game.mod(id)` first in every hook, on the server and in the client. Say nothing while off.
3. **Keep what people made.** Don't delete anything when the switch goes off. The garden's behaviours just return, so plants sleep. An entity kind with `mod` set can't be hurt while its mod is off (`planted` ones).
4. **Numbers** go in one table in the shared file (`PLANTS`).
5. **Something you place in the world** that needs health or state: a block of kind `plant` (ids 70-79 are the garden's) with an entity in the same cell, registered with `planted`, `rooted` and `saved`.
   - The block gives placing, holding, digging and dropping for free. It isn't solid, isn't drawn, hides nothing from sight and lets shots through.
   - The entity is never moved, can't be hit or attacked by players, and doesn't count toward the limit of 150, so set a limit of your own in `allowEdit` (`PLANT_LIMIT`).
   - `allowEdit` refuses bad places, `edited` spawns and despawns the entity, and a system `tick` removes the ones whose ground or block has gone.
   - Pip refuses to build over a plant block.
6. **Creatures:** find them with `game.nearestEntity(pos, 'hostile', range)`; let them come for yours with `addTargets`.
7. **Other players** see the same without extra work: blocks, entities, `entity.state` and settings are all sent to everyone. Check anything a client sends.

## Enemy raid (`features/raid.ts`)

A world event (`startEvent('raid', { seconds })`) with `raid:start`, `raid:stop` and `raid:repair` messages from any player, and `raid:status`, `raid:crack`, `raid:result` and `raid:hint` back. Numbers, limits and settings are in the shared file, with `waveSizes` and `waveKinds`.

- Raiders are creatures made with `spawnCreature` (`stays`, `noDrops`, and `leavesPlayers` in creative), so they are `hostile` and go for whatever `addTargets` gives, such as plants. Their `target` is a `placeTarget` on a block, or a player.
- `breakable(game, at)` is the only rule for what they may break. Scenery Pip made, natural trees, chests and furnaces are already safe.
- `raid-damage.ts` holds `state.broken` (saved in `world.json`): `breakBlock` moves a block from the world to the list and `mend` moves it back. Raids give no items. Code that changes what Pip built should call `mendObject` first, as the executor does.
- `startRaid`, `stopRaid`, `repair` and `raiding` are exported for other features.

## Villagers (`features/villagers.ts`)

Numbers, looks and names are in the shared file. They are `neutral`, `safe` and not saved: the server makes the folk of a village (`folkOf`, `who`, the same for the same village) when a player is within `VILLAGERS.near` of it and takes them away past `gone`. They use `walkTo`, so they never open doors. A right click sends `villagers:say` (id, text, voice) to everybody near; `lines` has what can be said.

## Friendly animals (`features/animals.ts`)

Fluffkins, butterbuns, tumblets and nuzzlets. Kinds, foods, gifts, limits, timers, Pip's two actions and "how do I tame a ...?" are in the shared file; a new animal is a line in `ANIMALS`, a model, and a call in `CALLS` (`sound-recipes.ts`).

- `spawnAnimal(game, kind, pos, { baby })` keeps to the world's limit of 60. `meadow(game, x, z)` says whether one may appear there, and `penned(game, entity)` whether it is shut in.
- They are `friendly` and `saved`. Their `spared` behaviour lets only a player's own blow or shot do harm, never Pip's, and never to a tamed friend. A grown one hunted in survival leaves its `meat`, which the furnace cooks.
- Everything lasting is in `entity.state`, with timers in whole seconds.
- One that was fed or befriended is never removed. Untouched ones far from everyone make room when new ones are wanted.
- Creative hotbars are only known to the player's own screen, which sends `animals:hold`; in survival the server reads the bag.
- `useNameCheck` gives it the check that player names go through. Until then every pet name is refused.
- The `animals.on` setting switches them off.

## Pip (`features/pip.ts`)

- Shared: `PIP_FIGHT` holds every number; `PIP_ACTIONS` (`attack`, `stop_fighting`, `craft_item`) are added to `CATALOGUE`. `catalogueFor(settings)` is the catalogue for one world, without the items of mods that are off; pass it to `validateCall`. A choice option marked `quiet` is not a sign of which action is meant.
- Server: `pipTurn(game, player, context, text)` adds creature candidates (`refType: 'creature'`) and gives the executor Pip's actions. Fighting is a system: the server picks the target and deals the hits, with `{ player, pip: true }` as who did it. Behaviour that reacts to a player's hit should ignore those. `pip-craft.ts` plans crafting on a copy of the bag. Hearts and equipment for Pip (issue 63) would go on `Fighter` and `strength`.
- Client: `pip:options` tells the server the player's switches; `pip:aim` and `pip:strike` say what each player's Pip is doing. Where Pip is on screen is the client's business: `avatar.ts` (both looks) and `pip-friend.ts` (walking).

## Big builds (`plan-build.ts`)

A plan is one `WorldObject` with a recipe of type `plan`. Its parts and ground are all in its cells, so undo, raids, repair and chests work as for any build. Move and copy make the ground ready again where it lands. See [plans.md](plans.md).

## Client (`hooks.ts`, `menu.ts`)

- `registerEntityModel(kind, (entity) => ({ object, update?, dispose? }))`: feet at the origin, facing -z. Make new materials for each one, because they flash red when hit (`MeshLambertMaterial` only). Kinds without a model are drawn as a purple box. Plain boxes, and shapes marked `userData.shared`, are drawn together (`batch.ts`): move, hide and recolour them as you like, but make the whole model at the start, and keep within 2 blocks or so of its middle.
- `registerClientFeature({ id, entered, frame, settingsChanged, vitalsChanged, died, respawned, message, editing, edited, pipDid, key, mouse })`: `message` sees each server message and `editing` your own edit before the world changes. `key` and `mouse` can return true to replace the usual action, such as breaking a block.
- `registerServerMessage(name, handler)` and `registerWorldEvent(name, { start(game, payload, elapsed), stop })`.
- `registerMenuSection({ id, title, group, order, render(root, game) })` and `registerDeveloperSection(...)`, a sub-section of Developer. `group` is the folded part of the menu it goes in: `friends`, `play` (raid and tutorial), `world` (the default), `pip`, `voice`, `parents`, `developer`, or `top`, which is always in view (keep that one short). `order` sorts within the group. `unfoldGroup(root)` opens the group for something going on right now. The groups are in `index.html`; one with nothing to show is hidden. They are drawn again when settings change.
- Controls from `menu.ts`: `numberControl`, `toggleControl`, `choiceControl`, `buttonControl`, `rowOf`, `note`, and `settingControls(game, feature)`, which makes controls for everything in `registerFeatureSettings`.

The client's `game` object has `worldId`, `menuOpen`, `closeMenu`, `me`, `player`, `world`, `scene`, `settings`, `entities`, `heldBlock`, `dayTime`, `mod`, `options`, `changeSettings`, `send`, `tell`, `edit`, `hint` and `log`, and:

- `lantern(strength)` makes Pip's lantern flicker, 0 to 1, and says false if Pip is hidden or the menu switch is off. `features/lantern.ts` uses it for natural rare ore (`RARE` in `src/lantern.ts`, searched by the client itself; `world.placed` tells placed blocks apart).

- `tint(id, colour | null, pulse?)` colours the screen.
- `music(id, track | null)` loops `packages/client/public/music/<track>.ogg` instead of the usual music. It follows the player's volume and mute.
- `openPanel(element, onClose?)` and `closePanel()` show a window, such as an inventory, and free the mouse.

## Sounds (`packages/client/src/sounds.ts`)

`play(name, { at?, volume? })` plays a sound. With `at` it comes from that side and fades with distance. The table is `RECIPES` in `sound-recipes.ts`; a feature adds its own with `registerSound(name, recipe)`, in layers of soft tones and filtered noise:

```ts
registerSound('mymod_ping', { layers: [{ wave: 'sine', freq: 880, length: 0.2, gain: 0.2 }], far: 20 });
play('mymod_ping', { at: pos });
```

- `gap` is the least seconds between two of the same name, `far` how many blocks it carries, `important` marks a warning (kept over a crowd and less quietened by speech), `vary` how much the pitch changes. There is room for 14 sounds at once, 20 with warnings, and a limiter at the end.
- When each plays is in `features/sounds.ts`, mostly worked out from the server's messages (the `message` hook), so a feature's server part needs nothing extra.
- A block gets its digging, breaking, placing and step sounds from `materialOf`, by its key (stone if nothing else matches). A creature needs `_idle`, `_warn`, `_attack`, `_hurt` and `_gone`; give it a voice and an attack in `VOICES` and `ATTACKS`.
- What a sound tells must also be seen.
- `await window.sounds.render(name)` in the console renders one without playing it, for checking its length and peak.

## Health

20 points, shown as 10 hearts: always in survival, and in creative only after being hurt. In creative it comes back slowly. In survival it comes back only while well fed; hunger, falls and drowning are in `features/survival.ts` on the server. Landing with breezestone ore or a breezestone block under any part of the feet (`SOFT`) does a third of the fall harm, rounded down. Damage has half a second of safety after each hit, and three seconds after a respawn.

## Items on the ground (`packages/server/src/dropped-items.ts`)

For anything that should lie about to be picked up, such as what a creature leaves behind:

```ts
import { dropItem } from '../dropped-items';
dropItem(game, pos, { item: 'apple', count: 2 });
```

`dropItem(game, pos, stack, { owner?, velocity? })` moves `pos` to the nearest place with room (also from below the world), splits or merges stacks, and ignores unknown items. Whoever walks close in survival gets what fits in their bag. Creative players pick nothing up, so decide whether loot should drop there at all.

- There are at most 100 ordinary ones; the oldest goes. They vanish after 5 minutes, counted only while a player is within 48 blocks.
- With an `owner` (a player's name) they are part of a fallen bag: no limit, never vanishing, and that player is shown the way.
- They are entities of kind `dropped_item` (`item: true`): saved with the world, not counted in the limit of 150, never returned by `nearestEntity`, and can't be hit. Code that walks `game.entities` should skip `e.def.item`.
- Whether a player keeps their bag is the world setting `survival.keepBag`, on unless switched off.

## Survival: bags, slots and Pip

- Server (`inventory.ts`): `Slots` is `(Stack | null)[]`. `newSlots(n)`, `addItem(slots, stack, from?, to?)` (returns what didn't fit), `takeItems(slots, item, count)` (all or nothing), `countItems(slots)`, `moveSlot(from, i, to, j, half?)` and `quickMove(from, i, to, start?, end?)`. `bagOf(game, player)` is the player's 36 slots, the first 9 the hotbar; call `sendBag(game, player)` after changing it.
- Windows of slots are worked as in Minecraft. The stack on the cursor is the player's record's `cursor`, and `server/src/features/cursor.ts` makes every move (message `cursor:act`) over the bag, an open chest or furnace, armor and Pip's gear; `stow` (`dropped-items.ts`) puts it away. A new area of slots is added there.
- Client: `slots.ts` has `new SlotPicker(send)` with `.grid(area, slots, start?, end?)`, shared by all the grids of one window, and `.easy(button, act)` for a one-click shortcut; `slotContents(stack)`.
- Labels: `label.ts`. `setLabel(element, () => ({ name, colour?, lines }))` instead of `title`, `itemLabel(stack)` for an item, and `labelExtras.push((label, stack) => ...)` to add a line or colour a name. `item-icons.ts` has `itemIcon(id)` and `registerItemIcon(id, (ctx, item) => ...)` on a 16 by 16 canvas. 
- To make right click use a block instead of placing against it, add its id to `usableBlocks` in the client's `features/survival.ts`; the server's `useBlock` hook then runs.
- A hotbar of your own: the client feature hook `hotbar(game)`.
- Breaking by hand arrives as an ordinary edit to air, allowed after `survival:dig` and long enough. The `edited` hook sees the block that was there.
- Pip (`materials.ts`): `executeCalls` takes the bag in survival. Each object remembers what was `paid` for it and each undo entry what it `spent`, so nothing is made from nothing. A change dug into since can't be undone.
- Saved in `game.data('survival')`: bag, health and hunger by lower-case player name. There are no accounts, so a reused name gets the same bag.

## Blocks that hold items

Chests and furnaces keep their slots in `state.containers`, by kind and position, saved with the world (`server/src/containers.ts`). The players' side, the furnace tick and the chest pictures are in `server/src/features/containers.ts`, the windows in `client/src/features/containers.ts`.

- A block and its contents only move together: `lift` and `putDown`. A moved build's containers are listed in the transaction's `carried`, so undo and redo bring them back.
- Anything that changes blocks for Pip must not remove a container with things in it: the executor checks with `fullInside` and `overwritten`, and undo with `replayProblem`.
- `game.setBlock` from a new feature does not check. Leave container blocks alone there, or use `contentsAt` first.

## Farming (`features/farming.ts`)

Blocks 80-99 are in `shared/src/crop-table.ts`: tilled soil (dry and wet), four stages for each of the `CROPS`, and two sapling stages. A block of kind `crop` is drawn like a flower, walked through and seen through, and Pip and raiders leave it alone. The stage is the block, so nothing else is saved; `state.farm` holds where they are. The server grows them once a second while anyone is in the world, twice as fast with water within `WATER_REACH`, and turns unused soil back to dirt. Random choices come from `farmDice`. Cooked food is ordinary furnace and workbench recipes. Pip's `plant_field` is in `server/src/field.ts`.

## Furniture (`features/furniture.ts`)

Blocks 165-199 are in `shared/src/furniture-table.ts` and what they look like, bump into and need is in `shared/src/furniture.ts`: add a piece there and it is drawn, outlined, given an icon and placed. A piece that hangs on a wall, the foot of a bed and the top of a wardrobe have no direction of their own; `fenceJoins` works it out from the neighbours. `partnerOf` gives the other cell of a door, bed or wardrobe.

The server says who is sitting or lying where (`furniture:pose`); `poseOf` and `getUp` are exported. The player's own position stays beside the seat or bed, and only the camera and what others see move. Each player's bed is in `game.data('furniture')`. Pip's furnishing is `planFurniture` in `server/src/furnish.ts`.

## Creative, survival and the tutorial

The switch and the table of differences are in `packages/client/src/features/mode.ts`. When a survival rule starts to work, take `soon` off its row there and change the note under the switch.
The tutorial's tasks are in `packages/client/src/tutorial-steps.ts`. Each one watches the player (`see`) or waits for something to happen (`hear`).

## Not here yet

- `game.moveToward` has no path finding: it walks straight and feels its way round small walls. The creatures' `walkTo` does find a way.
- Health and hunger are only saved in survival.
- Any player, guests too, can change settings and use Developer (#37).
- Players' positions come from their own game, so falls are measured from what that game says.
- The Music, Sounds and Play with friends parts of the menu, and the Picture group, are still plain HTML.
- When messages or blocks change, raise `PROTOCOL` in `packages/shared/src/protocol.ts`.
