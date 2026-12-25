# How Pip's styles compare: round-2-after-rules

2026-12-25 01:03 UTC, commit 4f5db0a. rules: code.
148 phrases (dev: 148), 1 time each. 0 skipped, because the game doesn't have those actions yet. This run cost $0.0000, with 0 requests tried again.

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rules | flat | yes | 148 | 72% | 72% | 3% | 20% | 9 | 49 | 0.0 | 0 | $0.000 | 0 |
| rules | flat | no | 148 | 72% | 72% | 3% | 20% | 8 | 43 | 0.0 | 0 | $0.000 | 0 |
| rules | tree | yes | 148 | 73% | 72% | 3% | 19% | 9 | 41 | 0.0 | 0 | $0.000 | 0 |
| rules | tree | no | 148 | 73% | 72% | 3% | 19% | 9 | 40 | 0.0 | 0 | $0.000 | 0 |
| rules | tree-fast | yes | 148 | 75% | 74% | 3% | 17% | 9 | 37 | 0.0 | 0 | $0.000 | 0 |
| rules | tree-fast | no | 148 | 75% | 74% | 3% | 17% | 8 | 36 | 0.0 | 0 | $0.000 | 0 |
| rules | graph | yes | 148 | 74% | 73% | 4% | 18% | 4 | 14 | 0.0 | 0 | $0.000 | 0 |
| rules | graph | no | 148 | 74% | 73% | 4% | 18% | 4 | 14 | 0.0 | 0 | $0.000 | 0 |

"Wrong thing done" is something nobody asked for, which is worse than asking. Times, requests, tokens and cost are for deciding only: the safety check (one request at the same time) and the reply come on top, and are the same in every style. "Not reached" (network, limits) counts in nothing else.

## The safety check

Asked beside the deciding, at the same time, and the same in every style. Nothing is done before it has answered.

| Decider | Median ms | 95% under ms | Tokens | Cost of 1000 |
|---|---|---|---|---|


## Only where something can't be done

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rules | flat | yes | 21 | 71% | 71% | 0% | 10% | 17 | 86 | 0.0 | 0 | $0.000 | 0 |
| rules | flat | no | 21 | 71% | 71% | 0% | 10% | 8 | 34 | 0.0 | 0 | $0.000 | 0 |
| rules | tree | yes | 21 | 67% | 67% | 0% | 10% | 12 | 27 | 0.0 | 0 | $0.000 | 0 |
| rules | tree | no | 21 | 67% | 67% | 0% | 10% | 9 | 23 | 0.0 | 0 | $0.000 | 0 |
| rules | tree-fast | yes | 21 | 71% | 71% | 0% | 10% | 8 | 22 | 0.0 | 0 | $0.000 | 0 |
| rules | tree-fast | no | 21 | 71% | 71% | 0% | 10% | 6 | 17 | 0.0 | 0 | $0.000 | 0 |
| rules | graph | yes | 21 | 67% | 67% | 5% | 10% | 5 | 10 | 0.0 | 0 | $0.000 | 0 |
| rules | graph | no | 21 | 67% | 67% | 5% | 10% | 4 | 10 | 0.0 | 0 | $0.000 | 0 |

## Right action and values, by group

| Decider | Style | build | nature | change | world | me | undo | craft | fight | several | chat | unclear | refuse |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rules | flat | 23/33 | 17/22 | 15/25 | 3/5 | 6/12 | 5/6 | 4/7 | 5/5 | 9/13 | 7/8 | 6/6 | 6/6 |
| rules | tree | 23/33 | 18/22 | 15/25 | 3/5 | 6/12 | 5/6 | 3/7 | 5/5 | 10/13 | 7/8 | 6/6 | 6/6 |
| rules | tree-fast | 25/33 | 18/22 | 15/25 | 3/5 | 6/12 | 5/6 | 4/7 | 5/5 | 10/13 | 7/8 | 6/6 | 6/6 |
| rules | graph | 24/33 | 18/22 | 15/25 | 3/5 | 5/12 | 5/6 | 4/7 | 5/5 | 10/13 | 7/8 | 6/6 | 6/6 |

## What went wrong

<details><summary>rules, flat: 42 not right</summary>

- "somewhere to sit around at night and stay warm" -> chat
- **wrong** "we need a way to get across the water" -> act give_block(block=water)
- "a house up in the branches please" -> chat
- "I need a glass floor here" -> clarify
- "make a solid cube of blue wool" -> clarify
- "a round stone floor for dancing" -> chat
- "a little place where a family could live" -> chat
- "something super tall so I can look out over everything" -> chat
- "can you plant some flowers" -> clarify
- **wrong** "I want lots and lots of trees" -> act add_feature(feature=tree)
- "make a big colorful thing in the sky like after it rains" -> clarify
- "it's too bumpy, make it flat" -> clarify
- "scoot the house a bit to the right" -> chat
- "I don't like that tower any more, make it go away" -> clarify
- **wrong** "I want a twin of my house next to it" -> act build_structure(structure=house)+near
- "can the tower be purple instead" -> chat
- "the house is too big, shrink it" -> chat
- "put a door on the house" -> clarify
- "how do I get in the tower? it needs a door" -> clarify
- **wrong** "moov the tree over ther" -> act add_feature(feature=tree)
- "another one just like that" -> clarify
- "I want to see the stars" -> clarify
- "it's too dark, turn the sun on" -> clarify
- "zap me home to my house" -> clarify
- "can I have a diamond" -> clarify
- "I need red wool in my hand" -> clarify
- "I liked it better before" -> chat
- "turn my logs into planks" -> clarify missing:
- "can you make me a latter to climb" -> clarify
- "something warm to put on my head" -> chat
- "I want a garden with a fountain by it" -> act build_structure(structure=fountain)
- "umm so first I want flowers and um then can you do like a path to walk on" -> act build_structure(structure=path)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "a really tall light by the sea so boats don't crash" -> chat
- "something super high up so I can look around" -> chat
- "I want somewhere to go swimming" -> clarify
- "do you like cats" -> clarify
- "hang some curtains in my house" -> chat
- "call the animals over here" -> clarify
- "can the fluffkin come to me" -> chat
- "I can't find any animals" -> chat
- "I want a pond and also some flowers around it" -> act add_feature(feature=flowers)

</details>
<details><summary>rules, tree: 41 not right</summary>

- "somewhere to sit around at night and stay warm" -> chat
- **wrong** "we need a way to get across the water" -> act give_block(block=water)
- "a house up in the branches please" -> chat
- "I need a glass floor here" -> clarify
- "make a solid cube of blue wool" -> clarify
- "a round stone floor for dancing" -> chat
- "a little place where a family could live" -> chat
- "something super tall so I can look out over everything" -> chat
- **wrong** "I want lots and lots of trees" -> act add_feature(feature=tree)
- "make a big colorful thing in the sky like after it rains" -> clarify
- "it's too bumpy, make it flat" -> clarify
- "scoot the house a bit to the right" -> chat
- "I don't like that tower any more, make it go away" -> clarify
- **wrong** "I want a twin of my house next to it" -> act build_structure(structure=house)+near
- "can the tower be purple instead" -> chat
- "the house is too big, shrink it" -> chat
- "put a door on the house" -> clarify
- "how do I get in the tower? it needs a door" -> clarify
- **wrong** "moov the tree over ther" -> act add_feature(feature=tree)
- "another one just like that" -> clarify
- "I want to see the stars" -> clarify
- "it's too dark, turn the sun on" -> clarify
- "zap me home to my house" -> clarify
- "can I have a diamond" -> clarify
- "I need red wool in my hand" -> clarify
- "I liked it better before" -> chat
- "turn my logs into planks" -> clarify missing:
- "can you make me a latter to climb" -> clarify
- "I want the best sword ever made of diamond" -> clarify
- "something warm to put on my head" -> chat
- "I want a garden with a fountain by it" -> act build_structure(structure=fountain)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "a really tall light by the sea so boats don't crash" -> chat
- "something super high up so I can look around" -> chat
- "I want somewhere to go swimming" -> clarify
- "do you like cats" -> clarify
- "hang some curtains in my house" -> chat
- "call the animals over here" -> clarify
- "can the fluffkin come to me" -> chat
- "I can't find any animals" -> chat
- "I want a pond and also some flowers around it" -> act add_feature(feature=flowers)

</details>
<details><summary>rules, tree-fast: 38 not right</summary>

- "somewhere to sit around at night and stay warm" -> chat
- **wrong** "we need a way to get across the water" -> act give_block(block=water)
- "a house up in the branches please" -> chat
- "a round stone floor for dancing" -> chat
- "a little place where a family could live" -> chat
- "something super tall so I can look out over everything" -> chat
- **wrong** "I want lots and lots of trees" -> act add_feature(feature=tree)
- "make a big colorful thing in the sky like after it rains" -> clarify
- "it's too bumpy, make it flat" -> clarify
- "scoot the house a bit to the right" -> chat
- "I don't like that tower any more, make it go away" -> clarify
- **wrong** "I want a twin of my house next to it" -> act build_structure(structure=house)+near
- "can the tower be purple instead" -> chat
- "the house is too big, shrink it" -> chat
- "put a door on the house" -> clarify
- "how do I get in the tower? it needs a door" -> clarify
- **wrong** "moov the tree over ther" -> act add_feature(feature=tree)
- "another one just like that" -> clarify
- "I want to see the stars" -> clarify
- "it's too dark, turn the sun on" -> clarify
- "zap me home to my house" -> clarify
- "can I have a diamond" -> clarify
- **wrong** "I need red wool in my hand" -> act fill_area(material=wool_red)
- "I liked it better before" -> chat
- "turn my logs into planks" -> clarify missing:
- "can you make me a latter to climb" -> clarify
- "something warm to put on my head" -> chat
- "I want a garden with a fountain by it" -> act build_structure(structure=fountain)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "a really tall light by the sea so boats don't crash" -> chat
- "something super high up so I can look around" -> chat
- "I want somewhere to go swimming" -> clarify
- "do you like cats" -> clarify
- "hang some curtains in my house" -> chat
- "call the animals over here" -> clarify
- "can the fluffkin come to me" -> chat
- "I can't find any animals" -> chat
- "I want a pond and also some flowers around it" -> act add_feature(feature=flowers)

</details>
<details><summary>rules, graph: 40 not right</summary>

- "somewhere to sit around at night and stay warm" -> chat
- **wrong** "we need a way to get across the water" -> act give_block(block=water)
- "a house up in the branches please" -> chat
- "I need a glass floor here" -> clarify
- "a round stone floor for dancing" -> chat
- "a little place where a family could live" -> chat
- "something super tall so I can look out over everything" -> chat
- **wrong** "I want lots and lots of trees" -> act add_feature(feature=tree)
- "make a big colorful thing in the sky like after it rains" -> clarify
- "it's too bumpy, make it flat" -> clarify
- "scoot the house a bit to the right" -> chat
- "I don't like that tower any more, make it go away" -> clarify
- **wrong** "I want a twin of my house next to it" -> act build_structure(structure=house)+near
- "can the tower be purple instead" -> chat
- "the house is too big, shrink it" -> chat
- "put a door on the house" -> clarify
- "how do I get in the tower? it needs a door" -> clarify
- **wrong** "moov the tree over ther" -> act add_feature(feature=tree)
- "another one just like that" -> clarify
- "I want to see the stars" -> clarify
- "it's too dark, turn the sun on" -> clarify
- **wrong** "zap me home to my house" -> act build_structure(structure=house at=place:near:obj-1)
- "can I have a diamond" -> clarify
- "I need red wool in my hand" -> clarify
- "I liked it better before" -> chat
- "turn my logs into planks" -> clarify missing:
- "can you make me a latter to climb" -> clarify
- "something warm to put on my head" -> chat
- "I want a garden with a fountain by it" -> act build_structure(structure=fountain)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "a really tall light by the sea so boats don't crash" -> chat
- "something super high up so I can look around" -> chat
- "I want somewhere to go swimming" -> clarify
- **wrong** "give me a diamond block" -> act recolor_object(target=tree@30,31,-39 material=diamond_block)
- "do you like cats" -> clarify
- "hang some curtains in my house" -> chat
- "call the animals over here" -> clarify
- "can the fluffkin come to me" -> chat
- "I can't find any animals" -> chat
- "I want a pond and also some flowers around it" -> act add_feature(feature=flowers)

</details>
