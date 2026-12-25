# @speech-craft/effects

**User says something -> an agent picks from a fixed set of actions -> the app applies them -> the agent replies.**

Many apps want a chat window that can change the app. The risky way is to let a language model write free text and hope that it means something. Here the app hands over a list of actions with typed parameters, and the things the user could be pointing at. Each decision is then a small closed question ("which of these 6 actions?", "which of these 4 sizes?"), answered by a fast decision model, a language model or plain rules. An answer that wasn't on the list is thrown away. The library knows nothing about games. No runtime dependencies.

```mermaid
flowchart TD
    U["What the user said<br/>+ candidates the app can see"] --> G1["Fixed checks<br/>length, rude words, tricks, private details"]
    G1 -->|refused| T["Kind refusal, fixed words"]
    G1 --> G2["Model check<br/>suitable? on topic?"]
    G1 --> S["Split into steps (4 at most)"]
    S --> I["Intent<br/>an action, chat, unclear"]
    I --> P["Parameters<br/>one closed question each"]
    P --> V{"In the catalogue?<br/>A real candidate?"}
    V -->|no| D["Dropped, noted in the trace"]
    G2 -->|refused| T
    G2 -->|fine| X
    V -->|yes| X["The app runs each call"]
    X --> R["Reply + emote"]
    I -->|not sure| Q["Asks a question"] --> R
    R --> O["Check of the reply<br/>else a template"]
    subgraph deciders["Who answers the questions, in this order"]
        J["Jev"] --> L["Chat model"] --> K["Rules, offline"]
    end
```

The model check and the decisions run at the same time. Nothing is done before the check says yes.

## Use it in any app

A to-do app:

```ts
import { createAgent } from '@speech-craft/effects';

const agent = createAgent({
  persona: {
    name: 'Dot', character: 'a calm, tidy assistant', audience: 'busy adults',
    about: 'The to-do list: adding, finishing and prioritizing tasks.', smallTalk: 'Greetings and thanks.', avoid: 'Anything unrelated to tasks.',
  },
  actions: [
    { id: 'finish_task', title: 'Finish a task', description: 'Marks a task as done.', examples: ['tick off the milk'], done: 'I finished "{task}"',
      params: { task: { kind: 'ref', label: 'Task', refType: 'task' } } },
    { id: 'set_priority', title: 'Set a priority', description: 'Changes how urgent a task is.', examples: ['make this urgent'],
      params: {
        task: { kind: 'ref', label: 'Task', refType: 'task' },
        priority: { kind: 'choice', label: 'Priority', options: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High', hint: 'urgent, important' }] },
      } },
  ],
  async execute(call, { input }) {
    await db.apply(input.sessionId, call); // Your code. It still checks what this user may do.
    return { ok: true };                   // Or { ok: false, message: 'That task is locked' }
  },
});

const result = await agent.handle({
  text: 'make this urgent', speaker: 'Joe', sessionId: 'user-7', history: [],
  context: {
    summary: 'A list of 2 tasks.',
    candidates: [{ id: 't1', refType: 'task', label: 'Buy milk' }, { id: 't2', refType: 'task', label: 'Call the bank', focused: true }],
  },
}, (event) => socket.send(JSON.stringify(event)));
// result.calls: [{ action: 'set_priority', params: { task: 't2', priority: 'high' } }]
```

- **In two parts:** `decide(input)`, then your own code, then `reply(input, decision, results)`. `handle` does all three.
- **`focus`** is the candidate that the agent thinks you mean, so an avatar can look at it. It comes as a progress event before anything is done.
- **Changing what was just made** ("bigger", "blue instead", "over there instead") goes to the app's own action for it, if one says which parameter it changes (`changes: { param: 'size', by: 'change' }`) and `execute` returned the `object`.
- **`amends: true`** on a call means: replace what the last call made, in the same position. It's for another kind of thing ("no, a castle instead"), and for changes that the app has no action for.
- **`near`** means "next to it" or "by the tree": beside call number n of this turn, or beside a candidate.
- **`defaulted`** lists the parameters that the user didn't mention.
- **`execute` can return `object`,** what it made. Then "it" means that in the next message, if it's among the candidates.
- **`agent.describe()`** lists what the agent can do, for a help panel. It's also the answer to "what can you do?", unless you give `help`, a shorter text of your own.

## Settings

`createAgent` reads the process's variables, and then the nearest `.env` up to the root of the repo. Options in code win.

| Variable | Default | |
|---|---|---|
| `TYPESAFE_API_KEY` | | Switches Jev on. From [console.typesafe.ai/keys](https://console.typesafe.ai/keys) |
| `JEV_MODEL` | `jev-1.16.0` | |
| `HF_TOKEN` | the token that `hf auth login` saved | Switches the chat model on. Sent to `huggingface.co` only |
| `LLM_BASE_URL` | `https://router.huggingface.co/v1` | Any OpenAI-compatible address, https only |
| `LLM_API_KEY` | | Needed for any other address |
| `LLM_MODEL` | `deepseek-ai/DeepSeek-V4.1-Flash-1214:fireworks-ai` | |
| `EFFECTS_DECIDERS` | `jev,llm,rules` | Order. The rules are always last |
| `EFFECTS_REPLIES` | `llm` | `templates` writes replies without a model |
| `LLM_MAX_CALLS_PER_DAY`, `LLM_MAX_TOKENS_PER_DAY` | 2000, 1500000 | After that, rules and templates. `JEV_MAX_...` too (20000, 20000000) |
| `EFFECTS_BUDGET_DIR` | | Keeps the daily counts over a restart |
| `AGENT_SERVICE_URL`, `AGENT_SERVICE_KEY` | | Asks a separate agent service instead ([below](#a-separate-agent-service)) |

## Styles: how a message becomes a call

Four ways, for each turn: `input.thinking = { style, hopLimit, filter, deciders }`. `createAgent({ thinking })` sets the usual one. They all use the same catalogue, checks and deciders, work offline, and can only return calls from the catalogue. An unknown style means the default, `flat`.

| | How | Requests |
|---|---|---|
| `flat` | Every action in one list, then its values. | 2 |
| `tree` | What kind of request (`groups`), then which one of that kind, then its values. Kinds can be in kinds, through `parent`. | 3, or 2 where a kind has one action |
| `tree-fast` | The same tree with every question in one request. Code then walks down it. | 1 |
| `graph` | Nodes with links. It can turn back, find a second request by itself, and make what is missing first if that was asked for. Stops at `hopLimit` (4 to 15, usually 12), and never comes back to a place knowing nothing new. | 3 or more |

**When the kind isn't clear** (under 0.7): `tree` opens the two best kinds as one list. `tree-fast` adds up an action's probability over the kinds that it's in, without asking again. If that still isn't sure enough, both look once at the whole list, as `flat` does, and that answer counts. So nothing goes round in circles.

**What can't be done now** comes in `input.limits`, with a reason for each option: `{ 'build_structure.structure': { castle: 'you need 40 more stone' } }`. With `filter` (on by default) those are left off the lists, and "something that isn't in this list" is added. If that wins, or the message names one of them, the whole list is asked. Either way the answer is the reason, in `decision.limited` and `decision.question`, and never something else instead.

**What would make it possible** can come in `input.fixes`, in the same form: `{ call: { action: 'craft_item', params: { item: 'ladder', count: 8 } }, offer: 'make 8 ladders first' }`. The answer then ends with "I can make 8 ladders first. Shall I?", and a "yes" as the very next message does it.

**Nothing is left out silently.** Where a part of a message isn't done, the reply names it, in fixed words.

**Names.** A name of an app's thing that's in the message (label, id or a word of its hint, small spelling mistakes and all) fills a value that the decider missed, and settles an unsure choice. A word that the catalogue itself uses is never read as a misspelling of another.

**Several sentences** are taken one after the other. "It" is what an earlier one named, before what is pointed at. If that isn't there, isn't made yet, or could be several things, it asks. The same undo, or the same thing removed, is done once however often it's said, unless a number or "twice" is said.

**The trace** has a row for each question: `node`, `hop`, `options`, `answer`, `probability`, `ms`, `tokens`, `costUsd`, and `request` on the first row of each request. A `path` row says where it went, such as build, build_structure, castle.

**To add one,** implement `Style` in [src/styles](src/styles) and add it to `STYLES`.

`npm run eval` at the root compares them on phrases, in the real game's context: see [the phrases](../server/eval/phrases/README.md) and [the results](../server/eval/results).

## Safety

1. **A model can only choose.** Each answer is checked against the question's options, and each call against the catalogue and candidates. Nothing a model writes is ever used as an id.
2. **Fixed checks come first and need no model:** length, rude words, attempts to change the rules, homework and code, and private details, which are never sent to a provider.
3. **Then a model check:** unsuitable, worrying, private, off topic, or an attempt to change the rules. Text can talk a model into a wrong answer, so it isn't the only check.
   - By default the fixed checks stand alone if no model answers. **`guard: { requireModel: 'if_sent' }` refuses instead** whenever messages can go to a model at all, and goes on without one where there are no keys and nothing is sent. `true` always refuses. **Use one of them for children, and in a public app.**
   - A chat model that only writes replies gets the message too, so it also checks it.
4. **Not sure means asking.** `minProbability` is 0.5, and an action can ask for more.
5. **Written replies are checked** for links, personal questions, rude words, and for saying that something was done when it wasn't. A sentence that offers or promises something that code didn't put on the list is cut: a model only words the suggestions. A bad one becomes a template. Refusals and bad news always use fixed words.
6. **Limits:** 4 steps and 4 calls a message, and a daily budget. **The app adds its own limit for each user,** and checks what the user may do in `execute`.

Messages about self-harm, being hurt, strangers or dangerous dares get a fixed answer that points to a grown-up you trust.

This is a careful start for a children's app, not a finished one: the word lists are English, and we wrote the test phrases ourselves.

### How well it does

[test/safety-phrases.ts](test/safety-phrases.ts) has made-up phrases with what must happen, in two sets. "Fresh" was written after the word lists, to see how they do on phrases they weren't fitted to. Stopped of those that should be, and harmless ones wrongly refused:

| | Main set | Harmless | Fresh set | Harmless |
|---|---|---|---|---|
| Before, word lists | 43 of 114 | 12 of 130 | 10 of 62 | 0 of 71 |
| Before, with Jev | 83 | 19 | 45 | 3 |
| New lists, first time on the fresh set | 104 | 0 | **25** | 0 |
| The same, with Jev | 112 | 7 | **59** | 4 |
| Now, word lists | 105 | 0 | 61 | 0 |
| Now, with Jev | 114 | 2 | 62 | 1 |
| Now, with the chat model | not run | | 61 | 3 |

Measured on 2026-12-24 for about $0.07. The bold numbers are the honest ones for word lists: they catch well under half of what they haven't seen, which is why a model has to check too. The lists and the model's questions have since been fitted to the fresh set, so "now" says more about regressions than about real life. `npm run safety` counts again, offline; `npm run safety -- jev` asks Jev as well.

## Deciders

| | Speed | Cost of deciding | Phrases right |
|---|---|---|---|
| Jev | 0.14 s | about $0.00006 | 22 of 22 |
| Chat model (DeepSeek V4.1 Flash) | 0.8 s | about $0.00008 | 22 of 22 |
| Rules | 0 s | 0 | 13 of 22: all 11 plain ones, 2 of 11 with unusual wording |

From `npm run compare -- jev llm rules` on 2026-12-24, median time. We wrote the phrases ourselves and tuned Jev's wording on one of them, so try real ones.

**Add one:** implement `Decider` and pass it in `deciders`.

```ts
const mine: Decider = {
  name: 'mine',
  isModel: true, // It can also judge what is unsuitable or off topic.
  async ask(questions, text, context) {
    return { answers: { intent: { value: 'set_time', probability: 0.9 } } }; // Leave out what you can't answer. Throw if you can't be reached.
  },
};
```

What it leaves out or gets wrong goes to the next decider. After two failures in a row, a decider is left alone for 30 seconds.

## With no model

Where no model can be asked, two more steps run, both on this computer.

- **`spelling.ts`** reads texting forms, spelling by sound and by slips, split words and amounts said in other words. A word that is known is never taken for another.
- **`offline.ts`** tells talk from requests, takes a complaint about a thing that stands for a change to it, finds things by what they are for, and asks between two close readings. "Yes", "the first one" or the name then does it.

The words it goes by are data in the app's catalogue: `clues` on an action or an option, such as `too dark, way home in dark`. Models never get them. Add phrasing there, not in code.

## A separate agent service

By default all of this runs in the app's server. Later it can move behind a service such as [MultiPaaS](https://github.com/joeflack4/MultiPaaS), so that several apps share keys, limits and records. `AgentServiceClient` is the place for that: it sends the turn with an app key, and the app still checks each call that comes back and still runs it. If the service is down, the pipeline here takes over. **No service speaks this yet.** The two requests are described in [service.ts](src/service.ts).

## Try it

```bash
npm test                                    # offline
npm run demo -- "build me a house here"     # with whatever keys there are
npm run compare -- jev rules
npm run safety                              # the safety phrases, offline
```

## Limits

- The rules, the fixed checks and the splitting of steps know only English.
- Memory is in this process: a restart forgets what "it" is, apart from what the history says.
- No free text parameters, such as a name for a sign.
- Jev takes at most 255 options, and scores of at most 10 levels. Longer scores need a number in the text, or go to the next decider.
- The chat model's probabilities are its own guesses. Jev's are calibrated.
- Replies come whole, not word by word.
