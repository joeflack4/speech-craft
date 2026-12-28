**For parents**, on the title screen and in the [menu](Settings.md), has four switches. They belong to the computer that runs the game, and can be changed only there (or, at a [host](Hosting.md), by its owner). In the app, your own switches also count while you visit a friend or play in an [online world](Playing-With-Friends.md#online-worlds). A sum comes first.

![The For parents window asking a sum before it shows the switches](images/parents.jpg)

| Switch | When it is off |
| --- | --- |
| **Pip's online helper** | Pip uses simple rules on this computer, and nothing you say to it goes to a company |
| **Voice input** | Holding **V** does nothing |
| **Chat between players** | Players can't read what others type |
| **Playing with friends** | No inviting, no joining, and no online worlds |

## What is sent

- **To [Pip](Pip.md), with the online helper on:** what you type or say to Pip goes to the companies that the window names, under **What is sent, and to whom**. Nothing goes to them before a grown-up has said yes at that computer.
- **Voice in the Windows app:** the sound stays on your computer.
- **Voice in a browser:** the browser's own speech service gets the sound, after a yes to that as well.
- **Worlds** are saved on the computer that runs the game.
- **Online worlds in the app:** the app contacts the online game only after you click **Play online** and type the code. From then on it asks for the list of worlds when the title screen opens. While you play there, your character's name and look, where you are, what you build and carry, what you type to the others, and what you say to Pip as text go to the online game, over an encrypted line. The sound of your voice does not. The installed app keeps the invite code, and a random mark by which your online worlds are known as yours, on your computer, encrypted for your Windows user. If Windows can't encrypt them, the app keeps them only until you close it, and asks for the code the next time. If you run the game from its source code and it can't encrypt them, as with `npm start`, they are in a file as they are. **Forget the code** removes the code; the mark stays, so that your worlds are still yours.

There are no accounts, and messages between computers on your own network are not encrypted, so invite people only on a network you trust.

The full review is in [docs/privacy-review.md](https://github.com/joeflack4/speech-craft/blob/main/docs/privacy-review.md).

## See also

- [Talking to Pip](Talking-To-Pip.md)
- [Playing with friends](Playing-With-Friends.md)
