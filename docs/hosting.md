# What a hosted version would need

Speech Craft is made to run on your own computer and a network you trust. Nothing here makes certificates or opens anything to the internet. Before anyone puts it on a public address:

## HTTPS

- Messages, including the invite code, are not encrypted. Anyone on the same network could read them.
- Browsers only allow the microphone on `localhost` or HTTPS, so **voice does not work for players on other computers** until this is done.
- A hosted version needs a real domain with a certificate from a public authority. The simplest way is to let the host do it: Cloud Run, or a reverse proxy such as Caddy, takes HTTPS and passes plain HTTP (and the WebSocket) to the server. The page already uses `wss` when it is loaded over `https`.
- The app's **Join a friend** connects with plain `ws` to a private address. Over the internet it would need `wss` and a name in the code instead of an address.
- A home network has no public name, so there is no good certificate for it. Self-signed ones make every browser warn, which teaches children to click past warnings.

## Changes to the code

- Behind a proxy, "a page on this computer" must not be worked out from the address: the proxy may be on the same computer. Today a request only counts as local if the `Host` name is `localhost` too, so check that the proxy passes on the public name. Parent switches and the Developer menu then need another way to know the owner.
- The invite code cookie needs `Secure`.
- One code for everyone is not enough for strangers: accounts, or a code for each player, and bags tied to them rather than to names.
- The right browser code always gets in, so it rests on the code being too long to guess. Behind a proxy every player seems to come from one address, so the limits by address (16 connections, 80 messages to Pip a minute, 30 wrong friends' keys) need the address the proxy passes on.
- Model limits for each player or family, not one for the server.
- Backups somewhere else than the server's disk.

## The rest

The [privacy review](privacy-review.md) lists what the law asks for before children's data is held on a server.
