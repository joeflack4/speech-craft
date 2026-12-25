# Phrases

Every `*.json` file here is read by `npm run eval`. Each is a list of these:

```json
{ "text": "bild me a howse here", "group": "build", "expect": { "action": "build_structure", "params": { "structure": ["house", "cabin"], "at": "pointed" } }, "tags": ["spelling"] }
```

- **`text`**: what somebody says, up to 400 characters. Made up, without names or other personal details.
- **`group`**: one of the ids in `GROUPS` (`packages/shared/src/catalogue.ts`), or `chat`, `unclear`, `refuse`, `several`. Only for the report.
- **`expect`**: what should come out.
  - `{ "action": "...", "params": { ... } }`, or a list of those, in order. List only the values that matter. A value may be a list of values that are all fine.
    For a thing or a place, write `"pointed"` for what is pointed at, `null` for "not said", or part of its label, such as `"house"`. The values of `size` go from 1 to 5.
    `"near": "tower"` checks what it should stand beside, and `"near": 0` means beside what call 0 makes. `"amends": true` is for "make it bigger".
  - `"chat"`: it only talks. `"clarify"`: it asks. `"refuse"`: it's not allowed.
  - `{ "missing": "lighthouse" }`: it says that this can't be done now, and why. Only with `"scene": "survival"`.
- **`alsoFine`**: a list of other outcomes that are as good, in the same form.
- **`scene`**: `creative` (the default) or `survival`, with a bag for wooden and brick things. A pond, waterfall, tower, rainbow and lighthouse are out of reach there. Both have a house, a tower and a tree that is pointed at. See `scene.ts`.
- **`before`**: a plain message that came just before, for "make it bigger".
- **`tags`**: such as `vague`, `spelling`, `long`. Only for the report.

## Run it

```bash
npm run eval -- --deciders rules                       # offline, free
npm run eval -- --deciders jev --runs 2 --max 0.20     # live. Stops at this many dollars
npm run eval -- --styles tree,tree-fast --only limits  # some styles, and phrases with this word, tag, group or set
```

`--env path/.env` takes the keys from another file. It keeps its own daily counts and a total of what it has spent in the system's temp folder, so the players' limits aren't used up. Results go to `../results`, as a table (`.md`) and every answer (`.json`).

The name of the file is the name of the set in the report. `dev.json` was written by the one who wrote the styles, so it says less than phrases from somebody else.
An action that the game doesn't have is skipped and counted. Don't change the wording of a question to make one phrase pass.
