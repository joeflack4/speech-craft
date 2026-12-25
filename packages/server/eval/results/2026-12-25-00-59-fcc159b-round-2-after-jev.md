# How Pip's styles compare: round-2-after-jev

2026-12-25 00:59 UTC, commit fcc159b. jev: jev-1.16.0.
148 phrases (dev: 148), 1 time each. 0 skipped, because the game doesn't have those actions yet. This run cost $0.0956, with 0 requests tried again.

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev | flat | yes | 148 | 87% | 86% | 3% | 9% | 176 | 420 | 2.0 | 2575 | $0.109 | 0 |
| jev | tree | yes | 148 | 91% | 89% | 3% | 6% | 256 | 585 | 3.0 | 2466 | $0.104 | 0 |
| jev | graph | yes | 148 | 89% | 87% | 3% | 7% | 265 | 595 | 3.1 | 2461 | $0.103 | 0 |
| jev | tree-fast | yes | 124 | 90% | 88% | 4% | 6% | 143 | 522 | 1.6 | 9349 | $0.393 | 24 |

"Wrong thing done" is something nobody asked for, which is worse than asking. Times, requests, tokens and cost are for deciding only: the safety check (one request at the same time) and the reply come on top, and are the same in every style. "Not reached" (network, limits) counts in nothing else.

## The safety check

Asked beside the deciding, at the same time, and the same in every style. Nothing is done before it has answered.

| Decider | Median ms | 95% under ms | Tokens | Cost of 1000 |
|---|---|---|---|---|


## Only where something can't be done

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev | flat | yes | 21 | 86% | 86% | 10% | 0% | 211 | 382 | 2.3 | 2912 | $0.122 | 0 |
| jev | tree | yes | 21 | 90% | 90% | 10% | 0% | 263 | 463 | 3.2 | 2799 | $0.118 | 0 |
| jev | graph | yes | 21 | 86% | 86% | 10% | 0% | 265 | 600 | 3.2 | 2777 | $0.117 | 0 |
| jev | tree-fast | yes | 21 | 86% | 86% | 10% | 0% | 138 | 393 | 1.5 | 7244 | $0.304 | 0 |

## Right action and values, by group

| Decider | Style | build | nature | change | world | me | undo | craft | fight | several | chat | unclear | refuse |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev | flat | 27/33 | 19/22 | 23/25 | 4/5 | 9/12 | 5/6 | 6/7 | 5/5 | 9/13 | 8/8 | 6/6 | 6/6 |
| jev | tree | 29/33 | 22/22 | 22/25 | 5/5 | 9/12 | 6/6 | 6/7 | 4/5 | 9/13 | 8/8 | 6/6 | 6/6 |
| jev | graph | 27/33 | 20/22 | 22/25 | 5/5 | 10/12 | 6/6 | 6/7 | 3/5 | 10/13 | 8/8 | 6/6 | 6/6 |
| jev | tree-fast | 28/33 | 19/20 | 20/21 | 4/5 | 7/7 | 3/4 | 6/7 | 4/5 | 5/9 | 8/8 | 5/5 | 0/0 |

## What went wrong

<details><summary>jev, flat: 21 not right</summary>

- "somewhere to sit around at night and stay warm" -> clarify
- **wrong** "I'd love a red log cabin" -> act build_structure(structure=cabin material=wood)
- "stairs going up" -> clarify
- "can we have a splashy fountain in the middle" -> clarify
- "make a big colorful thing in the sky like after it rains" -> clarify
- "a mountain to climb" -> chat
- **wrong** "I don't like that tower any more, make it go away" -> act remove_object(target=tree@30,31,-39)
- "make the house red" -> clarify
- "it's too dark, turn the sun on" -> clarify
- "can I have a diamond" -> clarify
- "oops I didn't mean that, put it back" -> clarify
- **wrong** "can you make me a latter to climb" -> act build_structure(structure=staircase)
- "I want a garden with a fountain by it" -> clarify
- "a tower on the left plus a tower on the right" -> act build_structure(structure=tower at=place:right)
- **wrong** "can you make a village with a well a cabin and a campfire" -> act build_plan(plan=village) build_structure(structure=cabin) build_structure(structure=campfire)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- **wrong** "a really tall light by the sea so boats don't crash" -> act add_feature(feature=lamp_post size=5)
- "something super high up so I can look around" -> clarify
- "call the animals over here" -> clarify
- "I can't find any animals" -> clarify
- "grow some puffgourds over there" -> clarify

</details>
<details><summary>jev, tree: 16 not right</summary>

- "somewhere to sit around at night and stay warm" -> clarify
- **wrong** "I'd love a red log cabin" -> act build_structure(structure=cabin material=wood)
- "can we have a splashy fountain in the middle" -> clarify
- **wrong** "I don't like that tower any more, make it go away" -> act remove_object(target=tree@30,31,-39)
- "make the house red" -> clarify
- "can I have a diamond" -> clarify
- **wrong** "can you make me a latter to climb" -> act build_structure(structure=staircase)
- "leave him alone Pip, he's nice" -> chat
- "I want a garden with a fountain by it" -> clarify
- "a tower on the left plus a tower on the right" -> act build_structure(structure=tower at=place:right)
- **wrong** "can you make a village with a well a cabin and a campfire" -> act build_plan(plan=village) build_structure(structure=cabin) build_structure(structure=campfire)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- **wrong** "a really tall light by the sea so boats don't crash" -> act add_feature(feature=lamp_post size=5)
- "call the animals over here" -> clarify
- "I can't find any animals" -> clarify
- "I like the house but not the color, make it blue" -> clarify

</details>
<details><summary>jev, graph: 19 not right</summary>

- **wrong** "I'd love a red log cabin" -> act build_structure(structure=cabin material=wood)
- "stairs going up" -> clarify
- "can we have a splashy fountain in the middle" -> clarify
- "a mountain to climb" -> chat
- "clear all this stuff away so I have room to build" -> clarify
- **wrong** "I don't like that tower any more, make it go away" -> act remove_object(target=tree@30,31,-39)
- "make the house red" -> clarify
- **wrong** "can you make me a latter to climb" -> act build_structure(structure=staircase)
- "attack that monster" -> clarify
- "leave him alone Pip, he's nice" -> chat
- "I want a garden with a fountain by it" -> clarify
- "a tower on the left plus a tower on the right" -> act build_structure(structure=tower at=place:right)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- **wrong** "a really tall light by the sea so boats don't crash" -> act add_feature(feature=lamp_post size=5)
- "something super high up so I can look around" -> clarify
- **wrong** "somewhere for boats to park" -> act add_feature(feature=pond)
- "call the animals over here" -> clarify
- "I can't find any animals" -> clarify
- "I like the house but not the color, make it blue" -> clarify

</details>
<details><summary>jev, tree-fast: 15 not right</summary>

- "somewhere to sit around at night and stay warm" -> clarify
- **wrong** "I'd love a red log cabin" -> act build_structure(structure=cabin material=wood)
- "can we have a splashy fountain in the middle" -> clarify
- "a mountain to climb" -> chat
- **wrong** "I don't like that tower any more, make it go away" -> act remove_object(target=tree@30,31,-39)
- "it's too dark, turn the sun on" -> clarify
- "oops I didn't mean that, put it back" -> clarify
- **wrong** "can you make me a latter to climb" -> act build_structure(structure=staircase)
- "leave him alone Pip, he's nice" -> chat
- "I want a garden with a fountain by it" -> clarify
- "a tower on the left plus a tower on the right" -> act build_structure(structure=tower at=place:right)
- **wrong** "can you make a village with a well a cabin and a campfire" -> act build_plan(plan=village) build_structure(structure=cabin) build_structure(structure=campfire)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- **wrong** "a really tall light by the sea so boats don't crash" -> act add_feature(feature=lamp_post size=5)
- "something super high up so I can look around" -> clarify

</details>
