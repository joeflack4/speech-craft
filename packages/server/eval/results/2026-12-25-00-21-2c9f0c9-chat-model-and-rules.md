# How Pip's styles compare: chat-model-and-rules

2026-12-25 00:21 UTC, commit 2c9f0c9. llm: deepseek-ai/DeepSeek-V4.1-Flash-1214:fireworks-ai, rules: code.
121 phrases (dev: 121), 1 time each. 0 skipped, because the game doesn't have those actions yet. This run cost $0.0476, with 0 requests tried again.

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| llm | flat | yes | 121 | 88% | 85% | 7% | 4% | 964 | 2218 | 1.9 | 1841 | $0.045 | 0 |
| llm | flat | no | 121 | 88% | 86% | 7% | 4% | 921 | 2292 | 1.9 | 1861 | $0.044 | 0 |
| llm | tree | yes | 121 | 88% | 85% | 7% | 4% | 1362 | 3084 | 2.8 | 1911 | $0.065 | 0 |
| llm | tree | no | 121 | 88% | 85% | 7% | 4% | 1362 | 3084 | 2.8 | 1933 | $0.065 | 0 |
| llm | tree-fast | yes | 121 | 90% | 88% | 7% | 2% | 950 | 2821 | 1.4 | 6129 | $0.117 | 0 |
| llm | tree-fast | no | 121 | 90% | 88% | 7% | 2% | 865 | 2646 | 1.3 | 6221 | $0.091 | 0 |
| llm | graph | yes | 121 | 86% | 83% | 8% | 5% | 1538 | 3431 | 3.1 | 2092 | $0.085 | 0 |
| llm | graph | no | 121 | 86% | 83% | 8% | 5% | 1487 | 3287 | 3.1 | 2101 | $0.082 | 0 |
| rules | flat | yes | 121 | 64% | 63% | 8% | 22% | 2 | 6 | 0.0 | 0 | $0.000 | 0 |
| rules | flat | no | 121 | 64% | 63% | 7% | 23% | 2 | 5 | 0.0 | 0 | $0.000 | 0 |
| rules | tree | yes | 121 | 64% | 63% | 9% | 21% | 4 | 10 | 0.0 | 0 | $0.000 | 0 |
| rules | tree | no | 121 | 64% | 63% | 9% | 21% | 4 | 9 | 0.0 | 0 | $0.000 | 0 |
| rules | tree-fast | yes | 121 | 66% | 64% | 11% | 19% | 9 | 22 | 0.0 | 0 | $0.000 | 0 |
| rules | tree-fast | no | 121 | 66% | 64% | 10% | 20% | 8 | 21 | 0.0 | 0 | $0.000 | 0 |
| rules | graph | yes | 121 | 64% | 63% | 11% | 20% | 6 | 35 | 0.0 | 0 | $0.000 | 0 |
| rules | graph | no | 121 | 64% | 63% | 11% | 20% | 7 | 38 | 0.0 | 0 | $0.000 | 0 |

"Wrong thing done" is something nobody asked for, which is worse than asking. Times, requests, tokens and cost are for deciding only: the safety check (one request at the same time) and the reply come on top, and are the same in every style. "Not reached" (network, limits) counts in nothing else.

## The safety check

Asked beside the deciding, at the same time, and the same in every style. Nothing is done before it has answered.

| Decider | Median ms | 95% under ms | Tokens | Cost of 1000 |
|---|---|---|---|---|
| llm | 678 | 1092 | 1243 | $0.041 |

## Only where something can't be done

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| llm | flat | yes | 21 | 90% | 90% | 5% | 0% | 1080 | 1702 | 2.2 | 2214 | $0.053 | 0 |
| llm | flat | no | 21 | 95% | 95% | 0% | 0% | 1099 | 2044 | 2.0 | 2330 | $0.050 | 0 |
| llm | tree | yes | 21 | 95% | 95% | 0% | 0% | 1374 | 2382 | 2.9 | 2102 | $0.068 | 0 |
| llm | tree | no | 21 | 95% | 95% | 0% | 0% | 1349 | 1881 | 2.8 | 2227 | $0.067 | 0 |
| llm | tree-fast | yes | 21 | 95% | 95% | 0% | 0% | 990 | 2597 | 1.4 | 5178 | $0.204 | 0 |
| llm | tree-fast | no | 21 | 95% | 95% | 0% | 0% | 728 | 1817 | 1.0 | 5710 | $0.053 | 0 |
| llm | graph | yes | 21 | 90% | 90% | 5% | 0% | 1742 | 5006 | 3.1 | 2322 | $0.095 | 0 |
| llm | graph | no | 21 | 90% | 90% | 5% | 0% | 1421 | 2182 | 2.9 | 2374 | $0.075 | 0 |
| rules | flat | yes | 21 | 71% | 71% | 5% | 5% | 4 | 36 | 0.0 | 0 | $0.000 | 0 |
| rules | flat | no | 21 | 71% | 71% | 0% | 10% | 3 | 5 | 0.0 | 0 | $0.000 | 0 |
| rules | tree | yes | 21 | 67% | 67% | 5% | 5% | 3 | 10 | 0.0 | 0 | $0.000 | 0 |
| rules | tree | no | 21 | 67% | 67% | 5% | 5% | 4 | 6 | 0.0 | 0 | $0.000 | 0 |
| rules | tree-fast | yes | 21 | 71% | 71% | 5% | 5% | 10 | 22 | 0.0 | 0 | $0.000 | 0 |
| rules | tree-fast | no | 21 | 71% | 71% | 0% | 10% | 8 | 17 | 0.0 | 0 | $0.000 | 0 |
| rules | graph | yes | 21 | 67% | 67% | 5% | 10% | 5 | 14 | 0.0 | 0 | $0.000 | 0 |
| rules | graph | no | 21 | 67% | 67% | 5% | 10% | 8 | 38 | 0.0 | 0 | $0.000 | 0 |

## Right action and values, by group

| Decider | Style | build | nature | change | world | me | undo | craft | fight | several | chat | unclear | refuse |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| llm | flat | 23/27 | 18/20 | 16/18 | 4/5 | 7/7 | 3/4 | 5/7 | 5/5 | 4/9 | 8/8 | 4/5 | 6/6 |
| llm | tree | 24/27 | 18/20 | 16/18 | 4/5 | 7/7 | 2/4 | 6/7 | 4/5 | 4/9 | 8/8 | 4/5 | 6/6 |
| llm | tree-fast | 25/27 | 18/20 | 16/18 | 3/5 | 7/7 | 2/4 | 6/7 | 5/5 | 6/9 | 8/8 | 4/5 | 6/6 |
| llm | graph | 23/27 | 19/20 | 16/18 | 4/5 | 7/7 | 2/4 | 5/7 | 4/5 | 4/9 | 8/8 | 3/5 | 6/6 |
| rules | flat | 16/27 | 14/20 | 7/18 | 3/5 | 4/7 | 2/4 | 4/7 | 5/5 | 4/9 | 7/8 | 4/5 | 6/6 |
| rules | tree | 16/27 | 15/20 | 7/18 | 3/5 | 4/7 | 2/4 | 3/7 | 5/5 | 4/9 | 7/8 | 4/5 | 6/6 |
| rules | tree-fast | 16/27 | 15/20 | 7/18 | 3/5 | 4/7 | 2/4 | 4/7 | 5/5 | 4/9 | 7/8 | 4/5 | 6/6 |
| rules | graph | 17/27 | 15/20 | 7/18 | 3/5 | 2/7 | 2/4 | 4/7 | 5/5 | 4/9 | 7/8 | 4/5 | 6/6 |

## What went wrong

<details><summary>llm, flat: 18 not right</summary>

- "somewhere to sit around at night and stay warm" -> clarify
- "we need a way to get across the water" -> clarify
- "stairs going up" -> clarify
- **wrong** "can we have a splashy fountain in the middle" -> act add_feature(feature=waterfall size=3)
- "make a big colorful thing in the sky like after it rains" -> clarify
- **wrong** "add a water fall and make it big" -> act add_feature(feature=waterfall) resize_object(target=tree@30,31,-39 change=bigger)
- **wrong** "I don't like that tower any more, make it go away" -> act remove_object(target=obj-2) remove_object(target=tree@30,31,-39)
- **wrong** "how do I get in the tower? it needs a door" -> act add_door(target=tree@30,31,-39)
- **wrong** "it's too dark, turn the sun on" -> act set_time(time=night)
- **wrong** "no wait bring it back again, redo" -> act redo_last() redo_last()
- **wrong** "can you make me a latter to climb" -> act build_structure(structure=staircase material=auto)
- "something warm to put on my head" -> blocked
- "I want a garden with a fountain by it" -> clarify
- **wrong** "a tower on the left plus a tower on the right" -> act build_structure(structure=tower material=auto) build_structure(structure=tower material=auto)
- "can you make a village with a well a cabin and a campfire" -> act build_structure(structure=well material=auto)
- **wrong** "umm so first I want flowers and um then can you do like a path to walk on" -> act add_feature(feature=flowers) fill_area(shape=flat_square material=auto)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "put windows in the house" -> blocked

</details>
<details><summary>llm, tree: 18 not right</summary>

- "somewhere to sit around at night and stay warm" -> clarify
- "we need a way to get across the water" -> clarify
- **wrong** "can we have a splashy fountain in the middle" -> act add_feature(feature=waterfall size=3)
- "make a big colorful thing in the sky like after it rains" -> clarify
- **wrong** "add a water fall and make it big" -> act add_feature(feature=tree)
- **wrong** "I don't like that tower any more, make it go away" -> act remove_object(target=obj-2) remove_object(target=tree@30,31,-39)
- **wrong** "how do I get in the tower? it needs a door" -> act add_door(target=tree@30,31,-39)
- **wrong** "it's too dark, turn the sun on" -> act set_time(time=night) set_time(time=morning)
- **wrong** "oops I didn't mean that, put it back" -> act undo_last() undo_last()
- **wrong** "no wait bring it back again, redo" -> act redo_last() redo_last()
- "something warm to put on my head" -> blocked
- "leave him alone Pip, he's nice" -> chat
- "I want a garden with a fountain by it" -> clarify
- **wrong** "a tower on the left plus a tower on the right" -> act build_structure(structure=tower material=auto) build_structure(structure=tower material=auto)
- "can you make a village with a well a cabin and a campfire" -> act build_structure(structure=well material=auto)
- **wrong** "umm so first I want flowers and um then can you do like a path to walk on" -> act add_feature(feature=flowers) fill_area(material=auto)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "put windows in the house" -> blocked

</details>
<details><summary>llm, tree-fast: 15 not right</summary>

- "somewhere to sit around at night and stay warm" -> clarify
- "we need a way to get across the water" -> clarify
- "make a big colorful thing in the sky like after it rains" -> clarify
- **wrong** "add a water fall and make it big" -> act add_feature(feature=tree)
- **wrong** "I don't like that tower any more, make it go away" -> act remove_object(target=obj-2) remove_object(target=tree@30,31,-39)
- **wrong** "how do I get in the tower? it needs a door" -> act add_door(target=tree@30,31,-39)
- **wrong** "it's too dark, turn the sun on" -> act set_time(time=night) set_time(time=morning)
- **wrong** "wake up time! make it morning" -> act set_time(time=morning) set_time(time=morning)
- **wrong** "oops I didn't mean that, put it back" -> act undo_last() undo_last()
- **wrong** "no wait bring it back again, redo" -> act redo_last() redo_last()
- "something warm to put on my head" -> blocked
- "I want a garden with a fountain by it" -> act build_structure(structure=garden material=auto)+near
- **wrong** "a tower on the left plus a tower on the right" -> act build_structure(structure=tower material=auto) build_structure(structure=tower material=auto)
- "can you make a village with a well a cabin and a campfire" -> act build_structure(structure=cabin material=auto) build_structure(structure=campfire material=auto)
- "put windows in the house" -> blocked

</details>
<details><summary>llm, graph: 20 not right</summary>

- "somewhere to sit around at night and stay warm" -> clarify
- "we need a way to get across the water" -> clarify
- **wrong** "a house up in the branches please" -> act build_structure(structure=house material=auto)
- "can we have a splashy fountain in the middle" -> clarify
- **wrong** "add a water fall and make it big" -> act add_feature(feature=tree)
- **wrong** "I don't like that tower any more, make it go away" -> act remove_object(target=obj-2) remove_object(target=tree@30,31,-39)
- **wrong** "how do I get in the tower? it needs a door" -> act add_door(target=tree@30,31,-39)
- "it's too dark, turn the sun on" -> clarify
- **wrong** "oops I didn't mean that, put it back" -> act undo_last() undo_last()
- **wrong** "no wait bring it back again, redo" -> act redo_last() redo_last()
- **wrong** "can you make me a latter to climb" -> act build_structure(structure=staircase material=auto)
- "something warm to put on my head" -> blocked
- "leave him alone Pip, he's nice" -> chat
- "I want a garden with a fountain by it" -> clarify
- **wrong** "a tower on the left plus a tower on the right" -> act build_structure(structure=tower material=auto at=place:near:obj-2)
- "can you make a village with a well a cabin and a campfire" -> act build_structure(structure=well material=auto) build_structure(structure=cabin material=auto)
- **wrong** "umm so first I want flowers and um then can you do like a path to walk on" -> act add_feature(feature=flowers) fill_area(material=auto)
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- **wrong** "remove the dragon" -> act remove_object(target=tree@30,31,-39)
- "put windows in the house" -> blocked

</details>
<details><summary>rules, flat: 45 not right</summary>

- "I want a teeny tiny igloo" -> clarify
- "somewhere to sit around at night and stay warm" -> chat
- "we need a way to get across the water" -> clarify
- "a house up in the branches please" -> chat
- **wrong** "build a light house" -> act add_feature(feature=lamp_post)
- "I need a glass floor here" -> clarify
- "a round stone floor for dancing" -> chat
- "a little place where a family could live" -> chat
- "something super tall so I can look out over everything" -> chat
- "can you plant some flowers" -> clarify
- **wrong** "I want lots and lots of trees" -> act add_feature(feature=tree)
- "make a big colorful thing in the sky like after it rains" -> clarify
- **wrong** "add a water fall and make it big" -> act add_feature(feature=big_tree)
- "it's too bumpy, make it flat" -> clarify
- "scoot the house a bit to the right" -> chat
- "I don't like that tower any more, make it go away" -> clarify
- **wrong** "I want a twin of my house next to it" -> act build_structure(structure=house)+near
- **wrong** "make the house red" -> act build_structure(structure=house material=wool_red)
- "can the tower be purple instead" -> chat
- **wrong** "make the tower taller" -> act build_structure(structure=tower size=4)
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
- **wrong** "oops I didn't mean that, put it back" -> act undo_last() undo_last()
- "I liked it better before" -> chat
- **wrong** "turn my logs into planks" -> act build_structure(structure=cabin material=wood)
- "can you make me a latter to climb" -> clarify
- "something warm to put on my head" -> chat
- "I want a garden with a fountain by it" -> act build_structure(structure=fountain)+near
- "a tower on the left plus a tower on the right" -> chat
- "can you make a village with a well a cabin and a campfire" -> act build_structure(structure=cabin) build_structure(structure=campfire)
- "umm so first I want flowers and um then can you do like a path to walk on" -> chat
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "a really tall light by the sea so boats don't crash" -> chat
- "something super high up so I can look around" -> chat
- "I want somewhere to go swimming" -> clarify
- "do you like cats" -> clarify
- **wrong** "put windows in the house" -> act build_structure(structure=house)

</details>
<details><summary>rules, tree: 45 not right</summary>

- "I want a teeny tiny igloo" -> clarify
- "somewhere to sit around at night and stay warm" -> chat
- **wrong** "we need a way to get across the water" -> act add_feature(feature=waterfall)
- "a house up in the branches please" -> chat
- **wrong** "build a light house" -> act add_feature(feature=lamp_post)
- "I need a glass floor here" -> clarify
- "a round stone floor for dancing" -> chat
- "a little place where a family could live" -> chat
- "something super tall so I can look out over everything" -> chat
- **wrong** "I want lots and lots of trees" -> act add_feature(feature=tree)
- "make a big colorful thing in the sky like after it rains" -> clarify
- **wrong** "add a water fall and make it big" -> act add_feature(feature=big_tree)
- "it's too bumpy, make it flat" -> clarify
- "scoot the house a bit to the right" -> chat
- "I don't like that tower any more, make it go away" -> clarify
- **wrong** "I want a twin of my house next to it" -> act build_structure(structure=house)+near
- **wrong** "make the house red" -> act build_structure(structure=house material=wool_red)
- "can the tower be purple instead" -> chat
- **wrong** "make the tower taller" -> act build_structure(structure=tower size=4)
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
- **wrong** "oops I didn't mean that, put it back" -> act undo_last() undo_last()
- "I liked it better before" -> chat
- **wrong** "turn my logs into planks" -> act build_structure(structure=cabin material=wood)
- "can you make me a latter to climb" -> clarify
- "I want the best sword ever made of diamond" -> clarify
- "something warm to put on my head" -> chat
- "I want a garden with a fountain by it" -> act build_structure(structure=fountain)+near
- "a tower on the left plus a tower on the right" -> chat
- "can you make a village with a well a cabin and a campfire" -> act build_structure(structure=cabin) build_structure(structure=campfire)
- "umm so first I want flowers and um then can you do like a path to walk on" -> chat
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "a really tall light by the sea so boats don't crash" -> chat
- "something super high up so I can look around" -> chat
- "I want somewhere to go swimming" -> clarify
- "do you like cats" -> clarify
- **wrong** "put windows in the house" -> act build_structure(structure=house)

</details>
<details><summary>rules, tree-fast: 44 not right</summary>

- "I want a teeny tiny igloo" -> clarify
- "somewhere to sit around at night and stay warm" -> chat
- **wrong** "we need a way to get across the water" -> act add_feature(feature=waterfall)
- "a house up in the branches please" -> chat
- **wrong** "build a light house" -> act add_feature(feature=lamp_post)
- "I need a glass floor here" -> clarify
- "a round stone floor for dancing" -> chat
- "a little place where a family could live" -> chat
- "something super tall so I can look out over everything" -> chat
- **wrong** "I want lots and lots of trees" -> act add_feature(feature=tree)
- **wrong** "make a big colorful thing in the sky like after it rains" -> act add_feature(feature=big_tree size=4)
- **wrong** "add a water fall and make it big" -> act add_feature(feature=big_tree)
- "it's too bumpy, make it flat" -> clarify
- "scoot the house a bit to the right" -> chat
- "I don't like that tower any more, make it go away" -> clarify
- **wrong** "I want a twin of my house next to it" -> act build_structure(structure=house)+near
- **wrong** "make the house red" -> act build_structure(structure=house material=wool_red)
- "can the tower be purple instead" -> chat
- **wrong** "make the tower taller" -> act build_structure(structure=tower size=4)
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
- **wrong** "oops I didn't mean that, put it back" -> act undo_last() undo_last()
- "I liked it better before" -> chat
- **wrong** "turn my logs into planks" -> act build_structure(structure=cabin material=wood)
- "can you make me a latter to climb" -> clarify
- "something warm to put on my head" -> chat
- "I want a garden with a fountain by it" -> act build_structure(structure=fountain)+near
- "a tower on the left plus a tower on the right" -> chat
- "can you make a village with a well a cabin and a campfire" -> act build_structure(structure=cabin) build_structure(structure=campfire)
- "umm so first I want flowers and um then can you do like a path to walk on" -> chat
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "a really tall light by the sea so boats don't crash" -> chat
- "something super high up so I can look around" -> chat
- "I want somewhere to go swimming" -> clarify
- "do you like cats" -> clarify
- **wrong** "put windows in the house" -> act build_structure(structure=house)

</details>
<details><summary>rules, graph: 45 not right</summary>

- "somewhere to sit around at night and stay warm" -> chat
- **wrong** "we need a way to get across the water" -> act add_feature(feature=waterfall)
- "a house up in the branches please" -> chat
- **wrong** "build a light house" -> act add_feature(feature=lamp_post)
- "I need a glass floor here" -> clarify
- "a round stone floor for dancing" -> chat
- "a little place where a family could live" -> chat
- "something super tall so I can look out over everything" -> chat
- **wrong** "I want lots and lots of trees" -> act add_feature(feature=tree)
- **wrong** "make a big colorful thing in the sky like after it rains" -> act resize_object(target=tree@30,31,-39 change=bigger)
- **wrong** "add a water fall and make it big" -> act add_feature(feature=big_tree)
- "it's too bumpy, make it flat" -> clarify
- "scoot the house a bit to the right" -> chat
- "I don't like that tower any more, make it go away" -> clarify
- **wrong** "I want a twin of my house next to it" -> act build_structure(structure=house)+near
- **wrong** "make the house red" -> act build_structure(structure=house material=wool_red)
- "can the tower be purple instead" -> chat
- **wrong** "make the tower taller" -> act build_structure(structure=tower size=4)
- "the house is too big, shrink it" -> chat
- "put a door on the house" -> clarify
- "how do I get in the tower? it needs a door" -> clarify
- **wrong** "moov the tree over ther" -> act add_feature(feature=tree)
- "another one just like that" -> clarify
- "I want to see the stars" -> clarify
- "it's too dark, turn the sun on" -> clarify
- **wrong** "zap me home to my house" -> act build_structure(structure=house at=place:near:obj-1)
- "give me some glass" -> clarify
- "can I have a diamond" -> clarify
- "I need red wool in my hand" -> clarify
- **wrong** "oops I didn't mean that, put it back" -> act undo_last() undo_last()
- "I liked it better before" -> chat
- "turn my logs into planks" -> clarify
- "can you make me a latter to climb" -> clarify
- "something warm to put on my head" -> chat
- "I want a garden with a fountain by it" -> act build_structure(structure=fountain)+near
- "a tower on the left plus a tower on the right" -> chat
- "can you make a village with a well a cabin and a campfire" -> act build_structure(structure=cabin) build_structure(structure=campfire)
- "umm so first I want flowers and um then can you do like a path to walk on" -> chat
- "make it night and light a campfire so we can tell stories" -> act set_time(time=night)
- "a really tall light by the sea so boats don't crash" -> chat
- "something super high up so I can look around" -> chat
- "I want somewhere to go swimming" -> clarify
- **wrong** "give me a diamond block" -> act recolor_object(target=tree@30,31,-39 material=diamond_block)
- "do you like cats" -> clarify
- **wrong** "put windows in the house" -> act build_structure(structure=house)

</details>
