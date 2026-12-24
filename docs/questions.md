# Open questions for Joe

Each has the default used for now.

## Safety and privacy
1. With keys set, typed and spoken requests go to TypeSafe and Hugging Face. Is that fine for a children's game, or should there be a parent switch? *Now: on whenever keys are present; noted in the README.*
2. In Chrome and Edge, browser speech recognition sends audio online. Should voice default to local whisper? *Now: browser first, local as a menu choice; the desktop app is always local.*
3. Should the helper refuse to act when no model can check a message (`requireModel`)? *Now: no, the fixed checks stand alone. Turn it on before any public release.*

## Play
4. Should "undo" be able to undo another player's helper builds? *Now: only your own.*
5. When a new build would run into an earlier one, Pip nudges it to a free spot. Or should it build exactly where you point? *Now: nudge.*
6. "Move this tree" with no destination puts it to your right. Better: ask where? *Now: right, and Pip says so.*
7. Is Pip (a lantern robot) the character you want, and the name?

## Running it
8. Are the daily limits right (500 chat-model calls, 3000 Jev calls)? A turn uses about 1-2 and 3-5.
9. Where should the portable app look for keys for other people? *Now: `%APPDATA%\Speech Craft\.env`. A settings screen would be friendlier.*
10. Sharing with friends over the internet needs HTTPS and a password first. Worth doing next?
