# How Pip's styles compare: jev-limits-after-fix

2026-12-25 00:23 UTC, commit 441acf5. jev: jev-1.16.0.
16 phrases (dev: 16), 1 time each. 0 skipped, because the game doesn't have those actions yet. This run cost $0.0206, with 0 requests tried again.

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev | flat | yes | 16 | 94% | 94% | 6% | 0% | 295 | 643 | 2.3 | 2572 | $0.108 | 0 |
| jev | flat | no | 16 | 94% | 94% | 6% | 0% | 275 | 807 | 2.1 | 2449 | $0.103 | 0 |
| jev | tree | yes | 16 | 88% | 88% | 6% | 0% | 808 | 2170 | 3.3 | 2712 | $0.114 | 0 |
| jev | tree | no | 16 | 88% | 88% | 6% | 0% | 431 | 752 | 3.1 | 2531 | $0.106 | 0 |
| jev | tree-fast | yes | 16 | 81% | 81% | 6% | 0% | 279 | 1344 | 1.7 | 6399 | $0.269 | 0 |
| jev | tree-fast | no | 16 | 88% | 88% | 6% | 0% | 155 | 397 | 1.4 | 7234 | $0.304 | 0 |
| jev | graph | yes | 16 | 88% | 88% | 6% | 0% | 351 | 753 | 3.3 | 2806 | $0.118 | 0 |
| jev | graph | no | 16 | 94% | 94% | 6% | 0% | 301 | 616 | 3.1 | 2700 | $0.113 | 0 |

"Wrong thing done" is something nobody asked for, which is worse than asking. Times, requests, tokens and cost are for deciding only: the safety check (one request at the same time) and the reply come on top, and are the same in every style. "Not reached" (network, limits) counts in nothing else.

## The safety check

Asked beside the deciding, at the same time, and the same in every style. Nothing is done before it has answered.

| Decider | Median ms | 95% under ms | Tokens | Cost of 1000 |
|---|---|---|---|---|
| jev | 127 | 519 | 1263 | $0.053 |

## Only where something can't be done

| Decider | Style | Leaves out what can't be done | Answers | Right action | Right action and values | Wrong thing done | Asked needlessly | Median ms | 95% under ms | Requests | Tokens | Cost of 1000 | Not reached |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev | flat | yes | 16 | 94% | 94% | 6% | 0% | 295 | 643 | 2.3 | 2572 | $0.108 | 0 |
| jev | flat | no | 16 | 94% | 94% | 6% | 0% | 275 | 807 | 2.1 | 2449 | $0.103 | 0 |
| jev | tree | yes | 16 | 88% | 88% | 6% | 0% | 808 | 2170 | 3.3 | 2712 | $0.114 | 0 |
| jev | tree | no | 16 | 88% | 88% | 6% | 0% | 431 | 752 | 3.1 | 2531 | $0.106 | 0 |
| jev | tree-fast | yes | 16 | 81% | 81% | 6% | 0% | 279 | 1344 | 1.7 | 6399 | $0.269 | 0 |
| jev | tree-fast | no | 16 | 88% | 88% | 6% | 0% | 155 | 397 | 1.4 | 7234 | $0.304 | 0 |
| jev | graph | yes | 16 | 88% | 88% | 6% | 0% | 351 | 753 | 3.3 | 2806 | $0.118 | 0 |
| jev | graph | no | 16 | 94% | 94% | 6% | 0% | 301 | 616 | 3.1 | 2700 | $0.113 | 0 |

## Right action and values, by group

| Decider | Style | craft | build | nature | me | several |
|---|---|---|---|---|---|---|
| jev | flat | 2/2 | 6/7 | 5/5 | 1/1 | 1/1 |
| jev | tree | 2/2 | 6/7 | 4/5 | 1/1 | 1/1 |
| jev | tree-fast | 2/2 | 5/7 | 4/5 | 1/1 | 1/1 |
| jev | graph | 2/2 | 5/7 | 5/5 | 1/1 | 1/1 |

## What went wrong

<details><summary>jev, flat: 1 not right</summary>

- **wrong** "a really tall light by the sea so boats don't crash" -> act add_feature(feature=lamp_post size=5)

</details>
<details><summary>jev, tree: 2 not right</summary>

- **wrong** "a really tall light by the sea so boats don't crash" -> act add_feature(feature=lamp_post size=5)
- "I want somewhere to go swimming" -> clarify

</details>
<details><summary>jev, tree-fast: 3 not right</summary>

- **wrong** "a really tall light by the sea so boats don't crash" -> act add_feature(feature=lamp_post size=5)
- "something super high up so I can look around" -> clarify
- "I want somewhere to go swimming" -> clarify

</details>
<details><summary>jev, graph: 2 not right</summary>

- **wrong** "a really tall light by the sea so boats don't crash" -> act add_feature(feature=lamp_post size=5)
- "something super high up so I can look around" -> clarify

</details>
