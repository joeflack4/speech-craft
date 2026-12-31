# Running Speech Craft at a host

Speech Craft is made for your own computer and a network you trust. It can also run at a host (one small server behind the host's HTTPS proxy, such as Cloud Run), for a few friends who have the link and the invite code.

## The two kinds of access

The server is one or the other from the moment it starts. `packages/server/src/access.ts` holds both; nothing else decides who somebody is.

| | On this computer | At a host |
|---|---|---|
| When | the usual | `HOSTED=1`, or `K_SERVICE` is set (Cloud Run sets it) |
| The owner | a page on the computer itself | whoever typed the owner code |
| Friends | type the invite code, if the server listens on the network | type the invite code |
| A request's address | the connection's | the last `X-Forwarded-For` hop, which the proxy wrote |
| The code cookie | `HttpOnly; SameSite=Strict` | the same, and `Secure` |
| Listens on | `127.0.0.1` unless `HOST` says otherwise | `0.0.0.0` unless `HOST` says otherwise |

The owner has the grown-up switches, deleting anybody's world, Pip's usage, removing a player, and the world's own settings in play.

At a host:

- Nobody is "on this computer", even a request from the server itself.
- The owner types the owner code at `POST /api/owner` with `{ "code": "..." }`. The answer sets a cookie (`HttpOnly; Secure; SameSite=Strict`, 30 days) that holds a mark made from the code, not the code. `DELETE /api/owner` takes it away. Thirty wrong tries in a minute and everybody waits; the right code still works.
- Without `OWNER_CODE` there is no owner: nobody can change the switches.
- The owner needs no invite code.
- "Invite friends" opens no second port. `GET /api/friends` tells the owner the link and the invite code.
- `Join a friend` (the relay to another computer's game) and `Online worlds` (the way to the web version) are not there.
- `GET /api/health` says only `{ "ok": true }` to anybody but the owner. The owner also sees [how the server keeps up](#how-the-server-keeps-up).
- The invite code is not printed, as a host keeps what is printed.

Whose world is whose: there are no accounts, so each browser gets a cookie (`speech-craft-me`, a random number, a year), and a world keeps a mark made from its maker's cookie. `GET /api/worlds` says of each world whether it is `made` (it came with the game), `mine` or `other`, who made it (the name they played under), and how many are in it now. Only a world's maker can rename it; the ready-made world keeps its name. Its maker can also delete it, bring it back and remove it for good, and so can the owner. Clearing the cookies makes a browser a stranger to its own worlds: it can still play in them, but not rename or delete them. One browser can have five worlds at a host, and five deleted ones.

`GET /api/me` answers `{ owner, hosted, needsCode, protocol }` for either kind, so the page never guesses from its address. `protocol` tells the app, before it joins, whether it fits.

## The app plays here too

The app's page only ever speaks to the app's own server. For **Online worlds** that server (`packages/server/src/online.ts`) speaks to the web version, at one fixed address (`SPEECH_CRAFT_ONLINE_URL` replaces it; https only, but for this computer).

- **Routes**, all under `/api/online` and only for the owner's own page: what is known (`GET /api/online`, contacts nothing), the code (`POST` and `DELETE /api/online/code`), and the worlds, by the same paths as here (`/api/online/worlds`, `/api/online/deleted-worlds`). The WebSocket `/online` passes the game's messages on, through the same code and the same "For parents" switches as **Join a friend**.
- **What it holds:** the invite code and the browser mark, in `online.json` in the data folder, encrypted by the app for the Windows user. Where Windows can't encrypt, the installed app keeps them in memory only; run from source (`npm start` never can), the file is not encrypted, only closed to other users where the system can do that. An encrypted file that can't be opened is renamed (`online.json.unreadable-…`) before another is written; "Forget the code" removes those too. They are never in an answer to the page, or in a log. To the web version the app is one more browser with those two cookies; it can't be the owner.
- **Contact:** nothing before the player types the code. Then the list is asked for when the title screen opens, on **Refresh**, before joining, and every 30 seconds for at most four minutes while somebody is at the title screen, so that the server here can sleep.

**When `PROTOCOL` changes, release the app and deploy the web version together.** Until both are out, one of them can't play online: an app that is older is sent to the newest release, and one that is newer is asked to wait. Deploy first, then release at once, so that the update the app points to is already there or minutes away.

## Settings

All read once at the start, in `packages/server/src/settings.ts`. A value that can't be right stops the server with a message that doesn't repeat it.

| Variable | Means | Usual at home | Usual at a host |
|---|---|---|---|
| `HOSTED` | `1` for a host | off | on when `K_SERVICE` is set |
| `OWNER_CODE` | what the owner types; at least 8 characters; a secret | not used | none: no owner |
| `INVITE_CODE` | fixes the invite code: 8 to 40 letters and digits (spaces and dashes don't count, capitals don't matter) | made and kept in the data folder | the same, so set it: the disk is wiped when the server sleeps |
| `MAX_PLAYERS` | players in all worlds together | no limit | 10 |
| `MAX_PLAYERS_PER_WORLD` | players in one world | 16 | 6 |
| `MAX_WORLDS_OPEN` | worlds with somebody in them at once | no limit | 3 |
| `IDLE_MINUTES` | a player who does nothing for this long is let go, so that an empty server can sleep; `0` for never | never | 15 |
| `PORT`, `HOST`, `DATA_DIR`, `CLIENT_DIR` | as before | | |

Somebody who doesn't fit gets `{ type: 'closing', why: 'full' }`, then a kind sentence saying what to do, and the connection ends.

With `INVITE_CODE` set, the code can't be changed from the game ("new code" answers 409), and removing a player doesn't keep them from coming back with it. Change the variable to do that.

## What the page and the server agree on

- `hello` carries `v`, the page's `PROTOCOL`. A page from another version gets `{ type: 'reload' }` and loads itself again. The app's server turns that into words for its page, which would only load the same version again.
- Coming back: a connection that is cut without a goodbye keeps its player's place for 30 seconds (`RESUME_MS`). A `hello` with the same `session` for the same world in that time takes the player up again: the same id, place, health and bag, `welcome` has `resumed: true`, and the others are told nothing. Meanwhile the player stands still and can't be hurt. The same holds when the old connection hasn't noticed it is dead; it is closed. After 30 seconds the others see the player leave, and coming back is joining anew. A page that closes properly leaves at once.
- `{ type: 'closing', why }` comes before the server ends a connection on purpose: `restart` when the server stops (it then closes with code 1001; try again soon), `idle` for a player who did nothing for `IDLE_MINUTES` (standing still doesn't count as doing something), `full` when there is no room. After `idle` and `full` a sentence to show follows as `{ type: 'error', message }`.
- The page itself is sent with `Cache-Control: no-store`; the files under `/assets` have their contents in their names and are kept for a year.
- At a host every answer carries `Strict-Transport-Security`.

## HTTPS

- The server speaks plain HTTP. The host's proxy takes HTTPS and passes HTTP and the WebSocket on; the page uses `wss` when it was loaded over `https`. The proxy must pass on the public `Host` name: requests whose `Origin` doesn't match it are refused.
- Browsers only allow the microphone on `localhost` or HTTPS, so voice works for everybody at a host, and only on the computer itself at home.
- Only one copy of the server may run: the worlds live in its memory.

## The copy on Cloud Run

One small server on Google Cloud Run, for Joe and his friends. It is invite-only and hidden from search engines (`robots.txt` disallows everything).

- **Address:** `https://speech-craft-358109219573.us-central1.run.app`, or the short link `jf4.dev/speech-craft`. The first visit after a quiet spell takes a few seconds longer, while the server wakes.
- **Size:** never more than one copy (the worlds live in its memory), 1 CPU, 512 MiB, none kept running. It stays awake while somebody is connected and sleeps about 15 minutes after the last player leaves. A connection lasts an hour at most; the page then comes back by itself.
- **Pip:** offline rules only (`AGENT=stub`). No model keys are on the server, so nothing a player says goes to a model.
- **Deploys:** `.github/workflows/deploy.yml`. On every push to `main` the CI workflow runs the tests (unless [switched off](testing.md#where-github-runs-them)) and `deploy.yml` builds and checks the container, but **nothing is deployed until somebody asks**: `gh workflow run deploy.yml`. It then waits for the CI workflow on the same commit, deploys, and has two bot players meet on the live server (`npm run smoke`). Sign-in to Google is keyless; no Google key is kept in GitHub. To undo: revert the commit, push, and deploy again.
- **Deploy when nobody is playing.** A deploy sends everybody away for a moment (the page comes back by itself), because the old copy hands the saves to the new one. Nothing is lost, but it interrupts the game, and it can do so two or three times: until the host has moved everybody to the new copy, it may start the old one again, which takes the saves back for a moment.
- **One-time setup:** `scripts/hosting-setup.sh` (the server's account, the bucket, the secrets), then the repository variables `GCP_*` and `BACKUP_BUCKET`.

### Saves

The server's disk is wiped whenever it sleeps, so `packages/server/src/backup.ts` keeps a copy of `DATA_DIR` in the storage bucket `speech-craft-saves-358109219573`:

- While somebody plays, a world is written every 10 seconds without holding up the game (`packages/server/src/save-file.ts`): the world at that moment is held still, turned into text a few milliseconds at a time and written in the background, to a temporary file that then takes the save's place. Saves are written one after another. When nobody is left in any world, a save is written in one go, as the host stops the clock soon after.
- When the server wakes, it fetches the folder before any world is read. If it can't, it doesn't start: an empty disk must never replace the kept world.
- While it runs, changed files are copied up in the background (a moment after a save, and every 30 seconds), never on the game's beat. Half-written files are never copied.
- When it is told to stop, it saves and copies once more. The host allows ten seconds for that.
- The bucket keeps older copies of each file for 7 days. To go back to one, see `gcloud storage ls -a gs://speech-craft-saves-358109219573/data/`.

Without `BACKUP_BUCKET` the saves stay on the server's disk only.

### How the server keeps up

The owner's `GET /api/health` (open it in the browser that typed the owner code; at home, on the computer itself) has these, in milliseconds. Each gives the `count`, the `usual`, the one that 99 in 100 stay under (`p99`) and the `worst`.

| Figure | What it is |
|---|---|
| `beatLateMs` | how late the world's beat (every 67 ms) came, over the last 5 minutes of play |
| `beatWorkMs` | how long the worlds' own work in a beat took |
| `saveHeldMs` | the longest that each of the last 200 saves held up the game |
| `saveMs` | how long each took in all, most of it in the background |

They are counted from when the server woke. `npm run soak` reads the same figures ([testing.md](testing.md#load)).

### Two copies at once

The host is told to run one copy at most, but for a moment there can be two: at a deploy, or when one copy is being put to sleep while another wakes. Each holds its own worlds in memory, so `packages/server/src/lease.ts` makes sure only one owns the saves:

- One small file in the bucket (`lease/lease.json`) says which copy owns them. It is only ever written over the version that was read, so two copies can't both win.
- A copy that starts claims the file and waits, up to 20 seconds, before it fetches anything. The owner notices within 5 seconds, tells its players `closing: restart`, saves, copies up once, hands over and stops. The players' pages come back by themselves, on the new copy.
- A copy that is put to sleep says the saves are free after its last copy, so the next one starts at once.
- An owner that hasn't been heard for 30 seconds (asleep with its clock stopped, or gone) is taken over from without waiting. If it wakes later it finds out and writes nothing.
- As a second lock, every save is written only over the version this copy last saw. If another copy wrote it meanwhile, this one stops copying, tells the owner's phone, and stops.

So a save can't be written over by an older world. What can still be lost is the last moment of play on a copy that was taken over while asleep and hadn't copied up yet; saves are copied a third of a second after they are made to keep that small.

### Telling the owner

`packages/server/src/alerts.ts` sends one short push to the owner's phone through ntfy (the only outside address the server speaks to, besides Google's storage) when:

- 8 or more players are on,
- somebody is turned away because it is full,
- more than 30 different visitors came in a day (UTC),
- a save or a backup failed.

At most one of each kind an hour. The words are fixed: no names, no addresses, nothing a player typed. Visitors are counted by a salted hash that is thrown away each day.

### The codes

Both codes and the phone topic are secrets in Secret Manager; nothing in the repository or the logs holds them. To see or change them (project `portfolio-demos-517703`):

```sh
gcloud secrets versions access latest --secret speech-craft-invite-code --project portfolio-demos-517703
gcloud secrets versions access latest --secret speech-craft-owner-code --project portfolio-demos-517703
# A new invite code: add a version, then deploy again so the server reads it.
printf 'new-code-here' | gcloud secrets versions add speech-craft-invite-code --data-file=- --project portfolio-demos-517703
```

### More settings at this host

| Variable | Means |
|---|---|
| `BACKUP_BUCKET` | the storage bucket for the saves |
| `BACKUP_PREFIX` | a folder inside it (default `data/`) |
| `BACKUP_LEASE_PREFIX` | where the file that says which copy owns the saves is kept (default `lease/`) |
| `ALERT_NTFY_TOPIC` | the ntfy topic for the owner's phone; a secret |

### What it costs

Cloud Run bills only while the server is awake: about 9 cents an hour of play for this size, less the monthly free allowance, so a few evenings a week stay within a few dollars a month. The bucket holds a few megabytes: cents a month. Joe's spend cap on Cloud Run applies.

The player wiki's own site is a second, separate service on Cloud Run, deployed after the game when the wiki has changed: see [wiki-site.md](wiki-site.md).

## Cutting a release

Before tagging `vX.Y.Z`, commit everything, run `npm run old-world -- vX.Y.Z` and commit the folder it makes
([old worlds](../packages/server/test/old-worlds/README.md)).

## Still to do before strangers

- One code for everyone is not enough for strangers: accounts, or a code for each player, and bags tied to them rather than to names.
- Model limits for each player or family, not one for the server.
- The [privacy review](privacy-review.md) lists what the law asks for before children's data is held on a server.
