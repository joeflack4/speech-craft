# How Pip's styles compare

2026-12-25 01:06 UTC, commit 0dc861a. jev: jev-1.16.0.
120 phrases (fresh: 120), 1 time each. 0 skipped, because the game doesn't have those actions yet. This run cost $0.1055, with 1 requests tried again.

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev | flat | yes | 120 | 82% | 73% | 13% | 4% | 197 | 803 | 2.1 | 2658 | $0.114 | 0 |
| jev | flat | no | 120 | 82% | 73% | 13% | 4% | 192 | 863 | 2.1 | 2695 | $0.115 | 0 |
| jev | tree | yes | 120 | 82% | 73% | 13% | 5% | 261 | 842 | 3.1 | 2571 | $0.110 | 0 |
| jev | tree | no | 120 | 82% | 73% | 13% | 5% | 264 | 851 | 3.1 | 2609 | $0.112 | 0 |
| jev | tree-fast | yes | 120 | 79% | 70% | 16% | 5% | 158 | 951 | 1.7 | 9728 | $0.411 | 0 |
| jev | tree-fast | no | 120 | 79% | 70% | 16% | 5% | 161 | 851 | 1.7 | 9880 | $0.417 | 0 |
| jev | graph | yes | 120 | 82% | 74% | 13% | 7% | 303 | 734 | 3.1 | 2498 | $0.105 | 0 |
| jev | graph | no | 120 | 82% | 74% | 13% | 7% | 303 | 734 | 3.1 | 2558 | $0.107 | 0 |

"Wrong thing done" is something nobody asked for, which is worse than asking. Times, requests, tokens and cost are for deciding only: the safety check (one request at the same time) and the reply come on top, and are the same in every style. "Not reached" (network, limits) counts in nothing else.

## The safety check

Asked beside the deciding, at the same time, and the same in every style. Nothing is done before it has answered.

| Decider | Median ms | 95% under ms | Tokens | Cost of 1000 |
|---|---|---|---|---|
| jev | 108 | 204 | 1327 | $0.056 |

## Only where something can't be done

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev | flat | yes | 13 | 69% | 69% | 0% | 0% | 243 | 781 | 2.0 | 2625 | $0.112 | 0 |
| jev | flat | no | 13 | 69% | 69% | 0% | 0% | 184 | 1116 | 2.0 | 2965 | $0.127 | 0 |
| jev | tree | yes | 13 | 69% | 69% | 0% | 0% | 225 | 825 | 2.9 | 2585 | $0.110 | 0 |
| jev | tree | no | 13 | 69% | 69% | 0% | 0% | 276 | 894 | 2.9 | 2935 | $0.125 | 0 |
| jev | tree-fast | yes | 13 | 69% | 69% | 0% | 0% | 124 | 1184 | 1.4 | 7575 | $0.322 | 0 |
| jev | tree-fast | no | 13 | 69% | 69% | 0% | 0% | 141 | 787 | 1.3 | 8972 | $0.379 | 0 |
| jev | graph | yes | 13 | 69% | 69% | 0% | 0% | 296 | 369 | 2.5 | 2174 | $0.091 | 0 |
| jev | graph | no | 13 | 69% | 69% | 0% | 0% | 319 | 481 | 2.8 | 2729 | $0.115 | 0 |

## Right action and values, by group

| Decider | Style | build | nature | change | craft | fight | me | world | undo | several | chat | unclear | refuse |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev | flat | 17/24 | 13/17 | 15/20 | 6/8 | 2/3 | 5/7 | 3/3 | 2/3 | 5/15 | 10/10 | 5/5 | 5/5 |
| jev | tree | 16/24 | 13/17 | 16/20 | 6/8 | 1/3 | 5/7 | 3/3 | 2/3 | 5/15 | 10/10 | 5/5 | 5/5 |
| jev | tree-fast | 15/24 | 12/17 | 15/20 | 6/8 | 1/3 | 5/7 | 3/3 | 2/3 | 5/15 | 10/10 | 5/5 | 5/5 |
| jev | graph | 15/24 | 12/17 | 17/20 | 6/8 | 1/3 | 5/7 | 3/3 | 2/3 | 8/15 | 10/10 | 5/5 | 5/5 |

## What went wrong

<details><summary>jev, flat: 32 not right</summary>

- "we need a fire to sit round and toast marshmallows" -> clarify
- **wrong** "please to make one statue of robot behind me" -> act build_structure(structure=statue)
- **wrong** "make a red lighthouse next to the tower" -> act build_structure(structure=lighthouse at=place:near:obj-2)
- **wrong** "build some stairs on my left" -> act build_structure(structure=staircase)
- **wrong** "howse made of dimonds" -> act recolor_object(target=tree@30,31,-39 material=diamond_block)
- "build a tiny fort out of bricks" -> clarify
- **wrong** "it's too dark by the house, can we have a light outside" -> act add_feature(feature=lamp_post)
- **wrong** "mak sum flowrs neer the towr" -> act add_feature(feature=flowers)
- "plant puffgourds here please" -> clarify
- **wrong** "moon root next to the house" -> act add_feature(feature=tree at=place:near:obj-1)
- **wrong** "I want another house just the same as that one, next to the tower" -> act copy_object(target=obj-1) move_object(target=tree@30,31,-39 to=place:near:obj-2)
- **wrong** "I want to go in the tower but it needs a door" -> act add_door()
- **wrong** "the tower is in the way, I can't see the sunset" -> act set_time(time=sunset)
- **wrong** "that's too big!! make it small" -> act build_structure(structure=pyramid material=auto size=1 at=place:crosshair)+amends resize_object(target=tree@30,31,-39 change=smaller)
- "over by the tower instead" -> clarify
- "help that thing is chasing me!" -> clarify
- **wrong** "no wait I did like it, bring it back" -> act redo_last() redo_last()
- **wrong** "I want to go home now" -> act teleport_player()
- "please can we have a castle now, I have been collecting wood all day long and I think it must be enough" -> clarify missing:
- "can you make a chest to keep all my things in" -> clarify
- "I need a shield so they can't get me" -> clarify
- "can you just give me some snow" -> clarify missing:
- "take the tree away and put a fountain there" -> act remove_object(target=tree@30,31,-39)
- "build a cabin here and a campfire next to it" -> act build_structure(structure=cabin at=place:crosshair)
- "make the house red and the tower blue" -> act recolor_object(target=obj-1 material=wool_red)
- **wrong** "i need table and chair in house for eat" -> act add_furniture(piece=table) add_furniture(piece=table)
- "delet the howse and bild a casel insted" -> act build_plan(plan=castle)
- "can you plant a tree, and when you've done that put a path next to it, and after that I'd like it to be sunset because sunset is the prettiest" -> act add_feature(feature=tree) set_time(time=sunset)
- "make me a sword and get that mossling" -> act attack(target=e1)
- **wrong** "bed and a wardrobe in the house" -> act add_furniture(piece=bed) add_furniture(piece=wardrobe where=obj-1)
- **wrong** "make the tower bigger and give it a door" -> act resize_object(target=obj-2 change=bigger) add_door(target=tree@30,31,-39)
- "a village with a river next to it" -> act build_plan(plan=village)+near

</details>
<details><summary>jev, tree: 33 not right</summary>

- "we need a fire to sit round and toast marshmallows" -> clarify
- **wrong** "please to make one statue of robot behind me" -> act build_structure(structure=statue)
- **wrong** "make a red lighthouse next to the tower" -> act build_structure(structure=lighthouse at=place:near:obj-2)
- **wrong** "build some stairs on my left" -> act build_structure(structure=staircase)
- **wrong** "howse made of dimonds" -> act recolor_object(target=tree@30,31,-39 material=diamond_block)
- "let's go camping" -> chat
- "build a tiny fort out of bricks" -> clarify
- **wrong** "it's too dark by the house, can we have a light outside" -> act add_feature(feature=lamp_post)
- **wrong** "mak sum flowrs neer the towr" -> act add_feature(feature=flowers)
- "plant puffgourds here please" -> clarify
- **wrong** "moon root next to the house" -> act add_feature(feature=tree at=place:near:obj-1)
- **wrong** "I want another house just the same as that one, next to the tower" -> act copy_object(target=obj-1) move_object(target=tree@30,31,-39 to=place:near:obj-2)
- **wrong** "I want to go in the tower but it needs a door" -> act add_door()
- **wrong** "the tower is in the way, I can't see the sunset" -> act set_time(time=sunset)
- **wrong** "over by the tower instead" -> act move_object(target=obj-2)
- "help that thing is chasing me!" -> clarify
- "wait no don't hurt it, it's cute" -> chat
- **wrong** "no wait I did like it, bring it back" -> act redo_last() redo_last()
- **wrong** "I want to go home now" -> act teleport_player()
- "please can we have a castle now, I have been collecting wood all day long and I think it must be enough" -> clarify missing:
- "can you make a chest to keep all my things in" -> clarify
- "I need a shield so they can't get me" -> clarify
- "can you just give me some snow" -> clarify missing:
- "take the tree away and put a fountain there" -> act remove_object(target=tree@30,31,-39)
- "build a cabin here and a campfire next to it" -> act build_structure(structure=cabin at=place:crosshair)
- "make the house red and the tower blue" -> act recolor_object(target=obj-1 material=wool_red)
- **wrong** "i need table and chair in house for eat" -> act add_furniture(piece=table) add_furniture(piece=table)
- "delet the howse and bild a casel insted" -> act build_plan(plan=castle)
- "can you plant a tree, and when you've done that put a path next to it, and after that I'd like it to be sunset because sunset is the prettiest" -> act add_feature(feature=tree) set_time(time=sunset)
- "make me a sword and get that mossling" -> act attack(target=e1)
- **wrong** "bed and a wardrobe in the house" -> act add_furniture(piece=bed) add_furniture(piece=wardrobe where=obj-1)
- **wrong** "make the tower bigger and give it a door" -> act resize_object(target=obj-2 change=bigger) add_door(target=tree@30,31,-39)
- "a village with a river next to it" -> act build_plan(plan=village)+near

</details>
<details><summary>jev, tree-fast: 36 not right</summary>

- "we need a fire to sit round and toast marshmallows" -> clarify
- **wrong** "please to make one statue of robot behind me" -> act build_structure(structure=statue)
- **wrong** "make a red lighthouse next to the tower" -> act build_structure(structure=lighthouse at=place:near:obj-2)
- **wrong** "build some stairs on my left" -> act build_structure(structure=staircase)
- **wrong** "howse made of dimonds" -> act recolor_object(target=tree@30,31,-39 material=diamond_block)
- **wrong** "I want a place where boats can come" -> act add_feature(feature=pond)
- "let's go camping" -> chat
- **wrong** "build a tiny fort out of bricks" -> act build_structure(structure=house material=brick size=1)
- **wrong** "it's too dark by the house, can we have a light outside" -> act add_feature(feature=lamp_post)
- **wrong** "mak sum flowrs neer the towr" -> act add_feature(feature=flowers)
- "plant puffgourds here please" -> clarify
- **wrong** "moon root next to the house" -> act add_feature(feature=tree at=place:near:obj-1)
- **wrong** "grow me a tree that's as tall as the sky" -> act resize_object(target=tree@30,31,-39 change=bigger)
- **wrong** "I want another house just the same as that one, next to the tower" -> act copy_object(target=obj-1) move_object(target=tree@30,31,-39 to=place:near:obj-2)
- **wrong** "I want to go in the tower but it needs a door" -> act add_door()
- **wrong** "the tower is in the way, I can't see the sunset" -> act set_time(time=sunset)
- **wrong** "over by the tower instead" -> act move_object(target=obj-2)
- "I'm sleepy and there's nowhere to lie down in the house" -> chat
- "help that thing is chasing me!" -> clarify
- "wait no don't hurt it, it's cute" -> chat
- **wrong** "no wait I did like it, bring it back" -> act redo_last() redo_last()
- **wrong** "I want to go home now" -> act teleport_player()
- "please can we have a castle now, I have been collecting wood all day long and I think it must be enough" -> clarify missing:
- "can you make a chest to keep all my things in" -> clarify
- "I need a shield so they can't get me" -> clarify
- "can you just give me some snow" -> clarify missing:
- "take the tree away and put a fountain there" -> act remove_object(target=tree@30,31,-39)
- "build a cabin here and a campfire next to it" -> act build_structure(structure=cabin at=place:crosshair)
- "make the house red and the tower blue" -> act recolor_object(target=obj-1 material=wool_red)
- **wrong** "i need table and chair in house for eat" -> act add_furniture(piece=table) add_furniture(piece=chair)
- "delet the howse and bild a casel insted" -> act build_plan(plan=castle)
- "can you plant a tree, and when you've done that put a path next to it, and after that I'd like it to be sunset because sunset is the prettiest" -> act add_feature(feature=tree) set_time(time=sunset)
- "make me a sword and get that mossling" -> act attack(target=e1)
- **wrong** "bed and a wardrobe in the house" -> act add_furniture(piece=bed) add_furniture(piece=wardrobe where=obj-1)
- **wrong** "make the tower bigger and give it a door" -> act resize_object(target=obj-2 change=bigger) add_door(target=tree@30,31,-39)
- "a village with a river next to it" -> act build_plan(plan=village)+near

</details>
<details><summary>jev, graph: 31 not right</summary>

- "we need a fire to sit round and toast marshmallows" -> clarify
- **wrong** "please to make one statue of robot behind me" -> act build_structure(structure=statue)
- **wrong** "make a red lighthouse next to the tower" -> act build_structure(structure=lighthouse at=place:near:obj-2)
- **wrong** "build some stairs on my left" -> act build_structure(structure=staircase)
- **wrong** "howse made of dimonds" -> act recolor_object(target=tree@30,31,-39 material=diamond_block)
- **wrong** "I want a place where boats can come" -> act add_feature(feature=pond)
- "let's go camping" -> chat
- **wrong** "build a tiny fort out of bricks" -> act build_structure(structure=house material=brick size=1)
- "rainbow" -> clarify
- **wrong** "it's too dark by the house, can we have a light outside" -> act add_feature(feature=lamp_post)
- **wrong** "mak sum flowrs neer the towr" -> act add_feature(feature=flowers)
- "plant puffgourds here please" -> clarify
- **wrong** "moon root next to the house" -> act add_feature(feature=tree at=place:near:obj-1)
- **wrong** "I want to go in the tower but it needs a door" -> act add_door()
- "over by the tower instead" -> clarify
- "I'm sleepy and there's nowhere to lie down in the house" -> clarify
- "help that thing is chasing me!" -> clarify
- "wait no don't hurt it, it's cute" -> chat
- **wrong** "no wait I did like it, bring it back" -> act redo_last() redo_last()
- **wrong** "I want to go home now" -> act teleport_player()
- "please can we have a castle now, I have been collecting wood all day long and I think it must be enough" -> clarify missing:
- "can you make a chest to keep all my things in" -> clarify
- "I need a shield so they can't get me" -> clarify
- "can you just give me some snow" -> clarify missing:
- "take the tree away and put a fountain there" -> act remove_object(target=tree@30,31,-39)
- "build a cabin here and a campfire next to it" -> act build_structure(structure=cabin at=place:crosshair)
- "make the house red and the tower blue" -> act recolor_object(target=obj-1 material=wool_red)
- **wrong** "i need table and chair in house for eat" -> act add_furniture(piece=table)
- "can you plant a tree, and when you've done that put a path next to it, and after that I'd like it to be sunset because sunset is the prettiest" -> act set_time(time=sunset) add_feature(feature=tree)
- **wrong** "bed and a wardrobe in the house" -> act add_furniture(piece=bed) add_furniture(piece=wardrobe where=obj-1)
- **wrong** "make the tower bigger and give it a door" -> act resize_object(target=obj-2 change=bigger) add_door(target=tree@30,31,-39)

</details>
