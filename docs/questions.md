# Open questions for Joe

Each has the default used for now.

## Safety and privacy
1. ~~Is it fine that requests go to TypeSafe and Hugging Face, or should there be a parent switch?~~ **Done:** "For parents" has a switch, and nothing is sent before a grown-up has said yes to a notice. Still open: **TypeSafe's privacy policy says its services aren't for under-18s.** Ask them, or use another model for children? See the [privacy review](privacy-review.md).
2. ~~Should voice default to local whisper?~~ **Done:** local first; the browser's service only after a yes.
3. ~~Should the helper refuse when no model can check a message?~~ **Done:** yes, whenever messages can go to a model. Without keys, Pip goes on with the offline rules.
11. The yes in the notice is behind a sum, like the switches. Right, or should a child be able to agree alone? *Now: a sum; "No" needs none.*
12. All four switches start on. Should chat and friends start off for new installs? *Now: on, because joining needs a code and rude or private chat is hidden. The UK Children's Code would lean to off.*
13. ~~Should whisper come with the installer, so that voice works without setting anything up?~~ **Done:** yes, whisper.cpp and the `base.en` model are inside it, and nothing is fetched on first use. The installer grew from about 135 MB to 193 MB. Still open: it has only been tried with the computer's own voices. Does it understand your children well enough? If not, the next step is the `small.en` model, about 120 MB more.

## Play
4. Should "undo" be able to undo another player's helper builds? *Now: only your own.*
5. When a new build would run into an earlier one, Pip nudges it to a free spot. Or should it build exactly where you point? *Now: nudge, also away from blocks placed by hand. With "Ask before big builds" on, you see the spot first and can move it.*
6. "Move this tree" with no destination puts it to your right. Better: ask where? *Now: right, and Pip says so.*
7. Is Pip (a lantern robot) the character you want, and the name?

## Running it
8. Are the daily limits right (500 chat-model calls, 3000 Jev calls)? A turn uses about 1-2 and 3-5.
9. Where should the portable app look for keys for other people? *Now: `%APPDATA%\Speech Craft\.env`. A settings screen would be friendlier.*
10. Sharing with friends over the internet needs HTTPS and accounts first ([what it would need](hosting.md)). Worth doing next?
