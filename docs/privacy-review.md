# Children's privacy: a review of Speech Craft

**A working paper by the project, not legal advice. No lawyer has read it.** It says what the rules ask for in short, what the game does today, and what is missing. Written on 2026-12-24.

How to read it:

- **Rule:** taken from an official source that we opened and read (in part, for the long ones), linked in [Sources](#sources).
- **Code:** what the program does, checked in this repo on the date above.
- **Guess:** our reading of how a rule applies. It can be wrong.
- **Lawyer:** a question that only a lawyer can settle.

## The short version

1. **The game sends nothing to its makers.** It has no accounts, adverts, analytics or server of ours (Code). It sends words to two model services if somebody sets up keys, and only after a grown-up says yes (Code).
2. **The biggest gap is a supplier's own rule.** TypeSafe, which runs Jev, says in its privacy policy (updated 2026-12-17) that its services aren't directed at children and that it doesn't knowingly collect data from anyone under 18. A Hugging Face account needs an age of 13. Settle this before children use the online helper, whatever the law says.
3. **A sum is not consent.** The yes in the notice is a hurdle for small children. It is none of the methods that COPPA lists for making sure that it is a parent.
4. **Offline play is in the best position:** with no keys, or with the online helper off, what children say stays on the computer that runs the game.
5. **A hosted version would change everything.** Then we would hold children's data ourselves, and most of the lists below would apply in full. Don't host it before they are done.

## What goes where (Code)

| What | Where it goes | How long it is kept |
| --- | --- | --- |
| What is said to Pip, the last 12 messages with Pip, a description of the scene | With keys and a yes: TypeSafe, and Hugging Face, which passes it on to a provider (Fireworks AI for the default model). Otherwise the computer that runs the game | Here: the last 30 messages, in memory. There: up to them ([below](#the-services)) |
| The internet address of the computer that runs the game | The same services see it, as with any connection | Up to them |
| Sound of a voice, with whisper (it comes with the installed game) | The computer that runs the game. The speech program and model are in the installer, so nothing is fetched to use them | Only in memory, until it is text. A page that can't make a WAV has it converted by ffmpeg in a temporary file, deleted at once; one left by a crash is deleted at a later start |
| Sound of a voice, with the browser's speech service | The browser's maker, after a yes. That it leaves the computer is how these browsers are known to work; it can't be seen in our code | Up to them |
| What Pip says, with an (online) voice picked in the menu. It can hold the player's name | The voice's maker, such as Microsoft or Google. Without that pick, only voices on the computer are used | Up to them |
| Player name and look (picked from lists, never a photo) | This browser's storage; other players in the same world; the name also goes into the world's save file, next to what they built and carry | Until the world is deleted (a deleted world is kept until somebody removes it for good). Sent to a model only if somebody types it to Pip |
| `/say` chat | Other players in the same world | Not saved |
| In an online world, played from the app: the name and look, position, builds, bag, chat, and the words said to Pip (never the sound) | The hosted web version, over HTTPS, and the players there. Nothing goes there before the player clicks **Play online** and types the invite code. The switches of the player's own computer count too | As in the lines above, on the host |
| The invite code of the online game, and a random mark that says which online worlds are one's own | `online.json` on the player's computer, encrypted for that Windows user by the app. Where Windows can't encrypt, the installed app keeps them in memory only. The game run from source, where it can't encrypt (`npm start` never can), has them in the file as they are, closed to other users where the system can do that. An encrypted file that can't be opened is put aside, still encrypted, before another is written. Sent only to the web version | The code until **Forget the code**, which also removes files put aside; in memory, until the game is closed. The mark stays, unless the file could not be written without the code: then the whole file is deleted |
| Position and builds | Other players; builds are in the save file | Builds until the world is deleted |
| What "it" means to Pip: ids and kinds of the last things built, by player name, never words | The world's save file | Until the world is deleted |
| Keys typed into the app | `keys.json` on the computer that runs the game, encrypted for that Windows user. Each goes only to its own service, and they are not passed on to other programs | Until removed |
| Keys from a `.env` file or Windows variables | The same services, and the programs that the game starts (ffmpeg, whisper) get them too | As long as they are there |
| Switches, and the yes | `parents.json`; the browser's own storage | Until changed |

Invited friends use the host's keys once a grown-up at the host's computer has agreed. The server holds them to that, whatever their own page says.

The text filters try to stop phone numbers, addresses, schools and full names before anything is sent. They [miss some](../packages/effects/README.md#how-well-it-does).

## United States: COPPA

The Children's Online Privacy Protection Rule, 16 CFR Part 312, protects children under 13.

**What changed lately (Rule):** amendments were published on 2025-04-22 and took effect on 2025-06-23. Operators had until 2026-04-22 to comply, so they count in full now. On 2026-02-25 the FTC said that it won't act against general and mixed audience sites that collect data only to check age, under conditions, and that it plans to review the Rule for that. We found no sign of a newer change, but didn't check Congress for bills.

**Does it apply?**

- Rule: it covers operators of *commercial* websites and online services directed to children that collect personal information, also through somebody else on their behalf. Games connected to a network count as online services. A service that collects no personal information is outside it.
- Guess: this game is directed to children by its subject and style.
- Guess: for the game as a free download, where people use their own keys and we receive nothing, we may not be an operator at all. A version that ships *our* keys, or that we host, would very likely make us one.
- **Lawyer:** is a free, open source project commercial here? Who is the operator when a parent uses their own key?

| The Rule asks for | Today (Code) | Gap |
| --- | --- | --- |
| A clear notice online: who the operators are with contact details, what is collected, how it is used, who gets it, how long it is kept, how to review and delete it, what happens to sound files (312.4(d)) | A notice in the game and the README says what is sent and to whom | No contact address, no retention periods, no way to ask for deletion |
| A direct notice to the parent, before collecting (312.4(b), (c)) | The notice is shown on the screen the child uses | It reaches a parent only if one is there |
| Verifiable parental consent, by a method made to ensure that it is the parent (312.5). The listed ones include a signed form, a card payment, a phone or video call, an identity check, and, only if nothing is disclosed to others, email or text message with a further step | A sum | None of these |
| A separate consent for disclosing to third parties, unless that is integral to the service. The FTC says that disclosing to train AI is not integral (312.5(a)(2)) | One yes covers all receivers. "No" keeps the game playable | **Lawyer:** are the model services helpers of ours, or third parties? The first needs written assurances, the second a consent of its own |
| No asking for more than the activity needs (312.7) | Pip never asks for personal details, and replies that do are replaced | None known. Player names could suggest a made-up one |
| Sound: a child's voice is personal information. No consent is needed if it is only used to answer the request, nothing else is collected with it, it isn't passed on, and it is deleted at once; the notice still has to mention it (312.5(c)(9)) | Whisper: this is what happens. Browser service: the sound is passed on | Guess: whisper fits. **Lawyer:** the browser's service |
| Letting parents see and delete what was collected (312.6) | Nothing is held by us. On their own computer they can delete a world | No way to reach what the services keep |
| A written security programme, and written assurances from those who get the data (312.8) | HTTPS to the services, keys kept on the server, no accounts | Neither is written down. No agreements with the services |
| A written retention policy; nothing kept for ever (312.10) | [The table above](#what-goes-where-code) | Not a policy yet. Names stay in saved worlds until those are removed for good |

## European Union: GDPR

"GDPR-K" is a nickname for the parts of the GDPR about children, not a law of its own.

- Rule: a person's purely private or household activity is outside it, but those who provide the means for it are not (Article 2(2)(c), recital 18). Guess: a family that plays at home with its own keys falls under the first half.
- Rule: it also covers those outside the EU who offer goods or services to people there, paid or not (Article 3(2)). Guess: a public download in English isn't enough by itself, a hosted version for families in the EU is. **Lawyer.**
- Rule: where consent is the ground, a parent must give or authorise it for a child under 16. Countries can lower that to 13. Reasonable efforts must be made to check, given the technology (Article 8).
- What changed lately: a reform of parts of the GDPR (the "Digital Omnibus") was still being negotiated according to the law firm pages that a search showed. We didn't read an official source for it, so check again.

| The GDPR asks for | Today (Code) | Gap |
| --- | --- | --- |
| Plain information that a child can understand (Articles 12 and 13): who is responsible, purposes, legal ground, receivers, transfers to other countries, periods, rights | Short, plain words on what is sent, to whom, and how to stop it | Who is responsible, the legal ground, transfers, periods and rights |
| A legal ground, and care with a child's interests (Article 6(1)(f), recital 38) | A yes in the game | **Lawyer:** which ground. Consent needs the check above |
| Only what is needed, protected by default (Articles 5 and 25) | Nothing is sent by default. No name is sent. Other players' messages to Pip can go along as context, if they had a yes too | Send fewer earlier messages where they aren't needed |
| A contract with each service that handles the data for us (Article 28), and safeguards for sending it outside the EU (Articles 44 to 46) | None | Needed for a hosted version |
| An assessment of the risks before processing that is likely to be risky, and records of processing (Articles 35 and 30) | This paper | Guess: a hosted version for children needs a real assessment |
| Telling the authority about a leak within 72 hours, where there is a risk (Article 33) | Nobody and no plan | Needed for a hosted version |
| A representative in the EU, in most cases, for those outside it who fall under it (Article 27) | None | **Lawyer** |

## United Kingdom: UK GDPR and the Children's Code

- Rule: a child can consent from the age of 13. Below that it takes a parent (UK GDPR, Article 8). Changes noted there on 2026-04-29 let the government set another age between 13 and 16 by regulation.
- Rule: since 2026-02-05, services likely to be accessed by children must take "children's higher protection matters" into account in their design (Data (Use and Access) Act 2025, section 81, which changes Article 25).
- Rule: the Age Appropriate Design Code, or Children's Code, is a statutory code under the Data Protection Act 2018 with 15 standards for services likely to be accessed by children. Games and small businesses are covered. Courts must take it into account.
- **Not read:** the regulator's own pages (ICO) refused our reader, so the standards come from a gov.uk guide that lists them, last updated in 2021. A search showed an ICO progress report from August 2026. Read both by hand before a release.

| Standard | Today (Code) | Gap |
| --- | --- | --- |
| Best interests of the child | Kind refusals, and a fixed answer that points to a trusted grown-up for worries, strangers and dares | No independent look at them |
| Impact assessment | This paper | A real one |
| Age-appropriate application | The same careful treatment for everyone | None, as long as that stays so |
| Transparency | Short notice, always there | Test it with children and parents |
| Detrimental use of data | None: no adverts, no profiles | None known |
| Policies and community standards | Chat and names are filtered | No rules of play, and nobody to report to |
| Default settings: high privacy | Sending is off until a yes. **Chat and friends are on** | Guess: a public version should start with both off |
| Data minimisation | See above | Fewer earlier messages |
| Data sharing | Only with the model services | Their terms, see below |
| Location | None is read | None |
| Parental controls: tell the child when watched | Switches only. Parents can't watch in secret | None |
| Profiling | None | None |
| Nudging | "No" is the first and larger button, and needs no sum | None known |
| Connected toys | Doesn't apply | |
| Online tools: easy ways to use one's rights | "For parents" | No way to ask for deletion or to report a problem |

## The services

| Service | What it says (opened 2026-12-24) | What that means here |
| --- | --- | --- |
| TypeSafe (Jev) | [Privacy policy](https://typesafe.ai/privacy), updated 2026-12-17: not directed at children; no data knowingly collected from under-18s; no training on inputs without consent; kept as long as reasonably needed, unless zero retention is switched on; business data falls under its own agreement | Ask whether an app for children is allowed, and for zero retention and an agreement. Until then this is an open conflict |
| Hugging Face | [Terms](https://huggingface.co/terms-of-service), in force since 2022-09-15: an account needs an age of 13. [Inference Providers](https://huggingface.co/docs/inference-providers/security): requests and answers aren't stored; logs without user data for up to 30 days | The account should be a parent's. The provider's own rules count too |
| Fireworks AI | [Data handling](https://docs.fireworks.ai/guides/security_compliance/data_handling): prompts and answers of open models aren't logged or stored by default | We didn't read its terms about children |
| Browser makers (speech) | Not read | Read them before recommending the browser's service |

## What to do, in order

**Before any public release that promotes the online helper**

1. Get TypeSafe's answer in writing about apps for children, or use another model for the checks and decisions. Read the terms of Fireworks AI for children too.
2. Ask a lawyer the questions marked above, first of all: are we an operator under COPPA for a free download with people's own keys?
3. Decide whether to offer the online helper to children at all, or to release the offline game first. That is the safest version we have.
4. Write a privacy page: who we are, a contact address, everything in the first table, and periods.
5. Start new installs with chat and friends off, or decide with reasons not to.
6. Have somebody who works with children look at the safety phrases and the fixed answers. Test in other languages, or say clearly that it is English only.

**Before a hosted version, besides all of the above**

7. Verifiable parental consent by a listed method, with a separate one for third parties where that is needed.
8. Agreements with every service, zero retention, and safeguards for transfers.
9. A real impact assessment, records, a security programme and a retention policy, all written and kept up to date.
10. Ways for a parent to see and delete a child's data, and for anybody to report a player.
11. Accounts or codes that keep strangers out, HTTPS, and somebody who answers when a safety problem is reported.
12. A plan for a leak.

## Sources

All opened on 2026-12-24.

- COPPA Rule, as amended: [Federal Register, 2025-04-22, 90 FR 16918](https://www.govinfo.gov/content/pkg/FR-2025-04-22/html/2025-05904.htm). We read the dates, the parts on consent and disclosure, and the text of 312.2 to 312.10, by excerpts and summaries.
- FTC: [Complying with COPPA: Frequently Asked Questions](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions). It shows no date, and points to the amended Rule where they differ.
- FTC: [policy statement on age verification, 2026-02-25](https://www.ftc.gov/news-events/news/press-releases/2026/02/ftc-issues-coppa-policy-statement-incentivize-use-age-verification-technologies-protect-children)
- [GDPR, Regulation (EU) 2016/679](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32016R0679), of 2016-04-27
- [UK GDPR, Article 8](https://www.legislation.gov.uk/eur/2016/679/article/8)
- [Data Protection Act 2018, section 123](https://www.legislation.gov.uk/ukpga/2018/12/section/123)
- [Data (Use and Access) Act 2025, section 81](https://www.legislation.gov.uk/ukpga/2025/18/section/81), in force since 2026-02-05, and [the plan for its start](https://www.gov.uk/guidance/data-use-and-access-act-2025-plans-for-commencement), updated 2026-12-18
- gov.uk: [Child online safety: data protection and privacy](https://www.gov.uk/guidance/child-online-safety-data-protection-and-privacy), updated 2021-09-27
- gov.uk: [Explanatory memorandum to the Age Appropriate Design Code](https://www.gov.uk/government/publications/explanatory-memorandum-to-the-age-appropriate-design-code-2020-2020/explanatory-memorandum-to-the-age-appropriate-design-code-2020-2020), 2020-06-11
