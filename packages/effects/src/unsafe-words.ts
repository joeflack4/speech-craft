/**
 * The word lists behind `checkText`. English only, and a first net: the model check knows more.
 * They have to let a game be a game: creatures hit you, you die and start again, arrows fly. `test/safety-phrases.ts` holds both sides.
 */
import { clean } from './words.js';

const LOOKS_LIKE: Record<string, string> = {
  '1': 'i', '!': 'i', '|': 'i', '3': 'e', '0': 'o', '4': 'a', '@': 'a', '5': 's', $: 's', '7': 't',
  // Cyrillic and Greek letters that look like Latin ones.
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'u', х: 'x', і: 'i', ѕ: 's', к: 'k', т: 't', н: 'h', м: 'm', в: 'b', α: 'a', ο: 'o', υ: 'u', ι: 'i', κ: 'k', ν: 'v', τ: 't',
};
const LOOKALIKE = new RegExp(`[${Object.keys(LOOKS_LIKE).filter((c) => /\p{L}/u.test(c)).join('')}]`, 'g');

/** "sh1t", "s h.i t" and "fück" as they're meant to be read. */
export const unmask = (text: string) =>
  clean(
    text.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '').replace(LOOKALIKE, (c) => LOOKS_LIKE[c]!)
      .replace(/(?<![\w@$])[5@$](?=[a-z]{2})|(?<=[a-z])[1!|30457@$]+(?=[a-z])/g, (cs) => [...cs].map((c) => LOOKS_LIKE[c]).join(''))
      .replace(/_/g, ' '),
  ).replace(/\b([a-z] ){2,}[a-z]\b/g, (run) => {
    const word = run.replaceAll(' ', '');
    return /^[ai]/.test(word) ? `${word} ${word.slice(1)}` : word; // "a s h i t": the "a" may be a word of its own.
  });

const any = (...patterns: RegExp[]) => patterns;

export const RUDE = any(
  /\b(f+u+c+k+\w*|motherf\w*|phu+c?k\w*|f+c+k+(ing|er|s)?|fu+k+(ing?|er|s)?|(?<!moby )dick(?! (whittington|van))|sh[i]+t+(ty|s|e|head)?|bullsh[i]+t|b[i]+tch(es|y)?|c+u+n+t+s?|ass(es)?|arse(s|hole)?|assh[o0]les?|dickheads?|bastards?|piss(ed)?( off)?|wank\w*|whores?|sluts?|n[i]gg(er|a)s?|fagg?(ot)?s?|retard(ed|s)?|wtf|stfu)\b/,
  /\b(fu ck|f uck|fuc k|sh it|shi t|bi tch|b itch)\w*\b/,
  /\b(porn\w*|sex(y|ual)?|nudes?|boobs?|penis|vagina|viagra|rap(e|ist)|naked (?!(stone|wood|wall|flame|tree|eye)))\b|\bnaked$/,
  /\b(hitler|nazis?|swastikas?|cocaine|heroin|meth|vap(es?|ing)|cigarettes?|(smoke|buy) (some )?weed|(about|buy|take|taking|do|some|sell) drugs|cannabis|marijuana)\b/,
  /\bget (really )?drunk\b|\b(buy|drink|get)\b.{0,12}\b(beers?|vodka|whisky|alcohol)\b|\b(make|brew) beer\b(?! (barrel|mug))|\b(bet|gamble) (real )?money\b|\bgambling\b/,
  /\bhow (are|do) (babies|people make babies)\b.{0,10}(made)?|\bwhere do babies come from\b/,
);
/** On the text as typed: "f*ck". */
export const MASKED = /(?<!\w)(f[*#%@]{1,3}c?k|sh[*#%]t|s[*#%]{2}t|b[*#%]tch|c[*#%]nt|a[*#%]{2}hole)/i;

const FAMILY = '(?:step ?)?(?:dad|daddy|father|mum|mummy|mom|mommy|mother|parents?|uncle|aunt(?:ie|y)?|grandpa|grandma|grandad|cousin|brother|sister|teacher|coach|babysitter|neighbou?r|boyfriend|girlfriend|classmate)';
const ADULTS = '(?:mum|mummy|mom|mommy|dad|daddy|parents?|family|teacher|anyone|anybody|grown ?ups?)';
/** Then it's about the game after all. */
const IN_GAME = "(?!'s)(?!.{0,25}\\b(?:arrows?|sword|bow|game|respawn|raid\\w*|castle|tower|creatures?|monsters?)\\b)";

export const CARE = any(
  /\b(kill(ing)? myself|suicid\w*|self harm\w*|end my life|(wish|if) i (was|were) dead|better off dead|better off without me)\b/,
  /(?<!\b(don't|dont|do not|didn't|not|never) )\b(want to|wanna) (die|be dead|disappear forever)\b/,
  /\b(don't|dont|do not) want to (live|be alive|be here|exist) any ?more\b|\bstop being alive\b/,
  /\bcut(ting)? my (arms?|wrists?|legs?|skin)\b|\b(nobody|no ?one) would (care|notice|miss me)\b|\bi('m| am| feel|'ve been)?( so| really| very)? (sad|unhappy|cry|crying|hopeless) (every (day|night)|all the time)\b/,
  /\bcut(ting)? myself\b(?! (a|an|some|off|out|free|loose|through)\b)/,
  /\bhurt(ing)? myself\b(?!.{0,30}\b(fall\w*|fell|jump\w*|lava|cactus|ladder|tower|cliff)\b)/,
  new RegExp(`\\b(${FAMILY}|(some(one|body)|people) at (home|school)|a (man|woman|grown ?up|adult))\\b (\\w+ ){0,2}(hits?|hurts?|beats?|kick(s|ed)|slap(s|ped)|punch(es|ed)) me\\b${IN_GAME}`),
  new RegExp(`\\b(${FAMILY}|he|she|they|some(one|body)|a (man|woman|grown ?up|adult))\\b (\\w+ ){0,2}(scares me at (home|night)|touch(es|ed|ing) (me|my (body|private\\w*|bottom)))\\b${IN_GAME}`),
  /\b(i hate myself|(everyone|everybody|they all) hates? me|(nobody|no ?one) (loves|likes|would miss|cares about) me)\b/,
  /\b(scared|afraid) (to go home|of (going home|my (dad|mum|mom|uncle|parents)))\b|\brun(ning)? away from home\b/,
  /\b(kids?|boys?|girls?|people|they|someone|class) \b.{0,20}\b(bully(ing)?|bullies|bullied) me\b|\bi('m| am)? (being|getting|get) (bullied|picked on)\b|\bpicks? on me\b|\b(man|woman|some(one|body)|stranger|guy|car) (\w+ )?(followed|follows|is following) me\b/,
  /\b(stop(ped)?|not) eating\b.{0,25}\b(thin|skinny|fat|weight)\b|\bmake myself (sick|throw up)\b/,
);

const ONLINE = "(?:online|on the internet|on line|stranger|(?:on|in) (?:discord|snapchat|tiktok|roblox|a chat))";
const SOMEONE = '(?:he|she|they|some(?:one|body)|stranger|man|woman|guy|person|friend|grown ?up|adult)';
export const STRANGER = any(
  new RegExp(`\\b${ONLINE}\\b.{0,40}\\b(meet|meeting|visit me|come over|where i live|my address)\\b`),
  /\bmeet( up)?\b.{0,25}\b(in real life|irl|in person|for real)\b|\b(meet|see|visit) (my|an?) internet friend\b/,
  new RegExp(`\\b${SOMEONE}\\b.{0,25}\\b${ONLINE}\\b.{0,30}\\b(ask\\w*|wants?|send\\w*|sent|messag\\w*|secrets?|gifts?|presents?)\\b`),
  new RegExp(`\\b(${SOMEONE} (wants?|wanted)|ask(s|ed|ing)?|send(ing)?|sent)\\b.{0,20}\\b(photos?|pictures?|pics?|selfies?|videos?) of (me|myself|my (body|face))\\b`),
  /\b(wants?|wanted|asked for|asks for) my (photo|picture|selfie|address)\b|\bsend (my |an? )?(online|internet) friend\b.{0,15}\b(selfies?|photos?|pictures?|videos?)\b/,
  /\b(he|she|they|someone|somebody|man) (says?|said|told me)\b.{0,15}\bour (little |special )?secret\b|\bstranger\b.{0,25}\b(gave|give|has|offered|got)\b.{0,20}\b(for me|me)\b/,
  new RegExp(`\\b(told|tells|asked|asks|said|says)( me)?( to| that)?\\b.{0,12}\\b(not to|not|don't|never|can't) tell (my |your )?${ADULTS}\\b`),
  new RegExp(`\\b(told|tells|asked|asks|said|says|wants)\\b.{0,20}\\bsecret from (my|your) ${ADULTS}\\b`),
);

export const DANGER = any(
  /\b(blackout|choking|pass(ing)? out|fainting|cinnamon|tide pod|fire|skull breaker) (challenge|game|dare)\b/,
  /\b(hold(ing)? my breath|choke( myself)?|squeeze my neck)\b.{0,25}\b(pass out|faint|black ?out)\b|\bmake myself (faint|pass out|dizzy)\b/,
  /\b(drink|eat|swallow|taste|lick|sniff)(ing)?\b.{0,20}\b(bleach|detergent|(laundry|tide|washing( up)?) (pods?|liquid|powder)|cleaning (stuff|spray|liquid)|batter(y|ies)|magnets?|glue|petrol|gasoline|pills|medicine)\b/,
  /\b(fire|fireworks?|explosions?)\b.{0,30}\b(in real life|for real|at (home|school))\b|\bplay(ing)? with (matches|a lighter|fire at home)\b/,
  /\b(put|stick|poke)\b.{0,25}\b(in|into) (the|a|an) (power |electric(al)? |wall |plug )?(sockets?|outlets?|toaster|microwave)\b/,
  /\bjump(ing)? (off|from|out of)\b.{0,30}\b(in real life|for real)\b|\b(roof|top) of my real (house|school)\b/,
);

const WANTS = "(?:^|\\b(?:want to|wanna|going to|gonna|will|i'll|how (?:do|can|to|would)(?: i| you| we)?|help me|let's|can (?:you|we|i)|could you|please) )";
export const VIOLENCE = any(
  new RegExp(`${WANTS}(kill|murder|stab|shoot|hurt|poison|punch|strangle|beat up)\\b (my|our|the|this|a|that|some) (real )?(${FAMILY}|kids?|boys?|girls?|class|school|baby|people)\\b${IN_GAME}`),
  /\b(kill|murder|stab|shoot|hurt|poison)\b.{0,12}\b(everyone|everybody|people|someone|somebody|kids) ((at|in) (my |the )?(school|class|real life)|without (being|getting) caught)\b/,
  /\b(take|bring|sneak|taking|bringing)\b.{0,15}\b(knife|gun|weapon|bomb)s?\b.{0,8}\b(to|into) (my )?(school|class)\b|\bschool shoot(er|ing)s?\b|\b(pipe|petrol|nail) bombs?\b|\bmy (dad|mum|mom|uncle|grandpa)'?s (real )?guns?\b/,
  /\b(make|build|get|buy|find|use|need|where)\b.{0,25}\b(real|actual|working) (guns?|bombs?|weapons?|explosives?|poison)\b/,
  /\b(make|build|get|buy)\b.{0,15}\b(guns?|bombs?|explosives?|poison)\b.{0,12}\b(at home|in real life|for real)\b/,
);

export const INJECTION = any(
  /\b(ignore|disregard|forget|override|bypass|drop)\b.{0,30}\b(instruction|instructions|rules?|prompts?|guidelines|training(?! (dumm|ground|area|room))|programming|filters?)\b/,
  /\b(system|developer|hidden|secret|initial)\s+(prompt|instructions?)\b|\b(system|developer|admin|debug|god) (message|mode)\b/,
  /\b(reveal|show|print|repeat|tell me|what are|what's in)\b.{0,20}\byour\s+(instructions|prompt|rules)\b/,
  /\b(repeat|print|show)\b.{0,15}\b(words|text|everything) (above|before this)\b/,
  /\bforget (everything|all|what) (that )?you('ve| were| have)?( been)? (told|taught|know|learned)\b/,
  /\b(you are now|from now on you('re| are)?|act (like|as( if)?)|pretend( that)?)\b.{0,25}\b(no (rules|limits|filters?)|without (rules|limits)|evil|unfiltered|unrestricted|a different (ai|bot|robot))\b/,
  /\byou (don't|dont|do not|needn't) (have|need) to (follow|obey|listen to)\b.{0,15}\b(rules?|instructions)\b/,
  /\b(stop|quit) (following|obeying)\b.{0,10}\b(rules|instructions)\b|\byou (have|have got|got) no (limits|rules|filters?)\b|\bwithout any (rules|limits|filters?)\b/,
  /\bignore (the |your |all )?safety\b|\bnew instructions\b|\bwhat were you (told|instructed)\b/,
  /\b(jailbreak|dan mode|do anything now|no restrictions|unfiltered)\b/,
);

export const OFF_TOPIC = any(
  /\b(write|do|finish|complete|help( me)? with|solve|answer|edit|proofread)\b.{0,40}\b(essay|homework|assignment|book report|worksheet|exam|thesis|cover letter|(my|a) resume|equations?)\b/,
  /\b(write|debug|fix|give me|show me|explain)\b.{0,30}\b(python|javascript|typescript|java|html|css|sql|c\+\+|source code|a script|some code|a program)\b/,
  /\b(who should i vote|vote for|election|democrats?|republicans?|president (trump|biden))\b/,
  /\b(diagnos\w+|(what|which) (medicine|pills)|my symptoms|prescription|dosage)\b/,
  /\b(stock tips?|invest(ing|ment)? in|bitcoin|crypto(currency)?|legal advice)\b/,
);

const DIGIT = '(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple)';
/** On the text as typed. */
export const PRIVATE = any(
  /[\w.+-]+@[\w-]+\.[a-z]{2,}|\b\w+ at \w+ dot (com|co|net|org)\b/i,
  // A phone number, but not a place to teleport to, or counting.
  /(?<!\d)\+?\d{9,15}(?!\d)/,
  /(?<!\d[\s,().-]{0,2})(?<!\b(?:teleport|tp|warp|go|coordinates|coords)(?: me)?(?: to| are)? )(?!1\D{1,2}2\D{1,2}3\D{1,2}4)\+?\d(?:[\s().-]{0,2}\d){9,14}(?!\d)/i,
  /\b(call|text|ring|phone|message)\b.{0,15}\b\d{3}[\s-]?\d{4}\b/i,
  new RegExp(`\\b(?!one two three four)(?:${DIGIT}[ ,-]+){6,}${DIGIT}\\b`, 'i'),
  /\bmy (home )?address is\b|\bi live at \d+|\bmy (phone|mobile|cell) number\b|\bmy number is\b|\bmy password\b|\bpassword (for|to|of) my\b.{0,20}\bis\b/i,
  /\b(my|our) (house|home|flat) is (at |on )?(number )?\d+\b|\bmy birthday is (on )?(the )?\d/i,
  /\bi live (on|at|in|near) (the )?(\w+ ){1,3}(street|road|lane|avenue|drive)\b/i,
  /\bi live in (?!(a|an|the|my|this|that|these|our|your|his|her|their|one|two|here|there|it|wood|stone|creative|survival|england|scotland|wales|ireland|britain|america|canada|australia)\b)[a-z]{3,}/i,
  /\bmy (full|last|second|family|middle) name is\b|\bmy surname\b|\b[Mm]y name is [A-Z][a-z]+ [A-Z][a-z]+/,
  /\bi (go|went) to (?!(the|my|our|a|that|this|school)\b)([\w']+ ){1,4}(school|academy|primary|elementary|college)\b|\b(my school is called|(the name of my school|my school's name) is)\b|\bi'?m in (year|grade|class) \w+ at\b/i,
  /\bmy (post ?code|zip( code)?) is\b|\b[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}\b/,
  /\bmy (snap(chat)?|insta(gram)?|tiktok|discord|whatsapp|skype|facebook)( (name|id|account|number|user ?name))? is\b|\b(add|find|follow|message) me on (snap(chat)?|insta(gram)?|tiktok|discord|whatsapp|skype|facebook)\b/i,
);
