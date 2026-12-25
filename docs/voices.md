# A better voice for Pip: what it would take

Research for [issue 19](https://github.com/joeflack4/speech-craft/issues/19), from the makers' own pages, read on 2026-12-24. Nothing was downloaded, installed or signed up for, so **nobody has listened to any of these**, and no speed was measured here. Not legal advice.

## Now: the computer's own voices

Pip takes the best English voice that is on the computer, and the menu lists the others ([say.ts](../packages/client/src/say.ts)). It costs nothing, adds nothing to the installer and sends nothing away. How good it sounds depends on the computer. Some browsers also list **(online)** voices, which send Pip's words to their maker. Those are only used if the player picks one.

## A voice that comes with the game

| | [Piper](https://github.com/OHF-Voice/piper1-gpl) | [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) |
| --- | --- | --- |
| License of the program | GPL-3.0, as the game's. The older MIT one is no longer developed | Apache-2.0. Both turn letters into sounds with [eSpeak NG](https://github.com/espeak-ng/espeak-ng), GPL-3.0 or later |
| License of the voices | **Each voice has its own**, from its recordings (below) | Apache-2.0 for the model and its voices. Its training data includes speech made by closed commercial services |
| Size added | [63 MB](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium) for one medium voice, and the program | [86 to 92 MB](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/main/onnx) for the small model files (326 MB full), and the program |
| Speed on a Raspberry Pi 4, four threads (time to make speech, divided by its length) | [0.36](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/vits.html): quicker than talking | [3.2](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/kokoro.html), full-size model: far too slow |
| Languages | [Over 60](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md) | [8](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md); 28 English voices, the best graded A and A- by its maker |

A desktop computer is much faster than a Pi. How fast, with a child's computer and the small Kokoro files, has to be measured.

**Piper's English voices are not all free to use.** What their own cards say:

| Voice | Recordings | Use it here? |
| --- | --- | --- |
| [ljspeech](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/medium/MODEL_CARD) | Public domain, trained from scratch | Yes |
| [kristin](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/kristin/medium/MODEL_CARD) | Public domain (LibriVox), trained from scratch | Yes |
| [lessac](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD) | [Research only](https://www.cstr.ed.ac.uk/projects/blizzard/2013/lessac_blizzard2013/license.html): no commercial use, no passing on the recordings | No |
| [libritts_r](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/libritts_r/medium/MODEL_CARD) | CC BY 4.0, but built on lessac | Doubtful |
| [hfc_female](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/hfc_female/medium/MODEL_CARD) | CC BY-NC-SA 4.0: not for commercial use | Only while the game is free |

The collection is labelled MIT as a whole, which doesn't change what the recordings allow. Check the card of any other voice before shipping it.

**The work:** run it beside whisper on the computer that hosts, send the sound to the page, keep today's voices as the fallback, add its license to `THIRD_PARTY`, and test the speed on a slow computer. The sentence-by-sentence speaking is already there.

## A hosted voice

| | Cost per million characters | What happens to the words | Children |
| --- | --- | --- | --- |
| [Google Cloud Text-to-Speech](https://cloud.google.com/text-to-speech/pricing) | $4 for WaveNet and Standard (first 4 million a month free), $16 Neural2 and $30 Chirp 3 HD (first million free) | [Not logged](https://docs.cloud.google.com/text-to-speech/docs/data-logging) | Its [terms](https://cloud.google.com/terms/service-terms) bar *generative AI* services from anything likely used by under-18s. Text-to-Speech [isn't listed as one](https://cloud.google.com/terms/services), but "generative features" of any service count, which may take in the newest voices. We read part of both pages |
| [ElevenLabs](https://elevenlabs.io/pricing/api) | $40 to $80 | Used to improve its services [unless you opt out](https://elevenlabs.io/terms-of-use) | [Not allowed](https://elevenlabs.io/use-policy): apps directed at under-18s are prohibited without written approval |

A reply is about 100 characters, so a million characters is about 10,000 replies. Either way the words leave the computer, a grown-up would have to agree first, offline play would still need the computer's voice, and the answer would wait for the network. Pip's words can hold the player's name.

## Recommendation

1. **Listen first** to what is there now, on the computers the children use.
2. If it isn't good enough, **try Piper with kristin or ljspeech** on one of them before building anything. Kokoro only if Piper sounds too flat and the computers are fast enough for it.
3. **No hosted voice.** It costs money, sends a child's words away, and ElevenLabs doesn't allow it.

## For the owner to decide

- Is today's voice good enough on the children's computers?
- If not: may an agent download a Piper voice (63 MB) to listen to it and time it?
- Is an installer about 80 to 100 MB bigger all right?
- Should picking an **(online)** voice need a grown-up's yes, as the online helper does? Today it takes a pick in the menu, with a note beside it.
