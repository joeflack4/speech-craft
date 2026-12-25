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

The owner has the grown-up switches, renaming and deleting worlds, Pip's usage, removing a player, and the world's own settings in play.

At a host:

- Nobody is "on this computer", even a request from the server itself.
- The owner types the owner code at `POST /api/owner` with `{ "code": "..." }`. The answer sets a cookie (`HttpOnly; Secure; SameSite=Strict`, 30 days) that holds a mark made from the code, not the code. `DELETE /api/owner` takes it away. Thirty wrong tries in a minute and everybody waits; the right code still works.
- Without `OWNER_CODE` there is no owner: nobody can change the switches.
- The owner needs no invite code.
- "Invite friends" opens no second port. `GET /api/friends` tells the owner the link and the invite code.
- `Join a friend` (the relay to another computer's game) is not there.
- `GET /api/health` says only `{ "ok": true }` to anybody but the owner.
- The invite code is not printed, as a host keeps what is printed.

`GET /api/me` answers `{ owner, hosted, needsCode }` for either kind, so the page never guesses from its address.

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
| `PORT`, `HOST`, `DATA_DIR`, `CLIENT_DIR` | as before | | |

Somebody who doesn't fit gets `{ type: 'closing', why: 'full' }`, then a kind sentence saying what to do, and the connection ends.

With `INVITE_CODE` set, the code can't be changed from the game ("new code" answers 409), and removing a player doesn't keep them from coming back with it. Change the variable to do that.

## What the page and the server agree on

- `hello` carries `v`, the page's `PROTOCOL`. A page from another version gets `{ type: 'reload' }` and loads itself again.
- The page itself is sent with `Cache-Control: no-store`; the files under `/assets` have their contents in their names and are kept for a year.
- At a host every answer carries `Strict-Transport-Security`.

## HTTPS

- The server speaks plain HTTP. The host's proxy takes HTTPS and passes HTTP and the WebSocket on; the page uses `wss` when it was loaded over `https`. The proxy must pass on the public `Host` name: requests whose `Origin` doesn't match it are refused.
- Browsers only allow the microphone on `localhost` or HTTPS, so voice works for everybody at a host, and only on the computer itself at home.
- Only one copy of the server may run: the worlds live in its memory.

## Still to do before strangers

- One code for everyone is not enough for strangers: accounts, or a code for each player, and bags tied to them rather than to names.
- Model limits for each player or family, not one for the server.
- The [privacy review](privacy-review.md) lists what the law asks for before children's data is held on a server.
