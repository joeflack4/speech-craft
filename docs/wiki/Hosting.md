You can run the game as a small server and let others play in their browser.

## On your own network

With [Node.js](https://nodejs.org) 22 or newer and the [source code](https://github.com/joeflack4/speech-craft):

```sh
npm install
npm run build
npm start
```

Then open `http://localhost:8080`. Only that computer can open it. To let others on your network in, start it with the setting `HOST=0.0.0.0`. It then shows the address and an [invite code](Playing-With-Friends.md#online-worlds).

## On the internet

The settings for a real host are explained in [docs/hosting.md](https://github.com/joeflack4/speech-craft/blob/main/docs/hosting.md). These are the usual limits:

| Limit | At home | At a host |
| --- | --- | --- |
| Players in all worlds together | None | 10 |
| Players in one world | 16 | 6 |
| Worlds open at once | None | 3 |
| Sent away after doing nothing | Never | 15 minutes |

## The owner

At home, the owner is whoever plays on the computer that runs the game. At a host, it is whoever types the owner code, under **I run this game** on the title screen in a browser. The app has no place for the owner code. The owner can delete any world, remove players, change the [privacy switches](Privacy-And-Switches.md) and tune the game under **Developer**.

## See also

- [Playing with friends](Playing-With-Friends.md)
- [Making and keeping worlds](Making-Worlds.md)
- [Troubleshooting](Troubleshooting.md)
