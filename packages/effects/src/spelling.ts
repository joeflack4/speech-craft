/** Reads a message as it was meant: texting forms, spelling as children write it, what speech recognition mishears, and amounts said in other words. */
import type { ActionSpec } from './types.js';
import { clean, same, words } from './words.js';

/** Everyday words. A word that is known is never taken for another. */
const COMMON = words(`a about above across after again against ago all almost alone along already also always am an and angry animal another answer any anyone anything apple are around arm as ask asleep at ate away awesome
baby back bad bag ball banana barn bat be beach bear beautiful because bed bedroom bee been before began behind being believe below best better between big bike bird bit bite bitty black blow blue board boat body bone book bored boring born both bottom bow box boy branch brave bread break breathe breakfast bright bring brother brown bubble bucket bug build built bump burn bus busy but butter buy by bye
cake call came camp can cannot candy car care carry carrot cat catch cave chair change chase cheese chicken cherry child children chip chocolate choose circle city class clean clear climb clock close clothes cloud club coat cold colour come cook cool corner cost could count country cousin cover cow crash crawl cream cried cross crowd crown cry cube cup cut cute
dad daddy dance danger dark day dead dear deep did die different dig dinner dirt dirty do does dog doing doll done door dot double down draw dream dress drink drive drop drum dry duck during dust
each ear early earth easy eat edge egg eight either elephant empty end enough enter even evening ever every everyone everything eye
face fact fair fall family fan far farm fast fat father favourite fear feed feel feet fell felt few field fight fill film find fine finger finish fire first fish fit five fix flag flat floor flour flower fly fold follow food foot for forest forget fork form found four fox free freezing fresh friend frog from front frozen fruit full fun funny fur
game garden gate gave get giant gift giraffe girl give glad glass glue go goal goat god going gold gone good goodbye got grab grand grandma grandpa grape grass grave gray great green grew grey ground group grow guess gum
had hair half hall hand hang happen happy hard has hat hate have he head hear heart heat heavy hello help hen her here hers hi hid hide high hill him his hit hold hole holiday home honey hood hop hope horn horse hot hour house how huge hug hungry hunt hurry hurt
i ice idea if ill important in inside instead into iron is island it its
jam jar jelly job join joke joy juice jump just
keep kept key kick kid kill kind king kiss kitchen kite kitten knee knew knife knight knock know
lady lake lamb lamp land large last late laugh lay lazy lead leaf leak learn least leather leave left leg lemon less lesson let letter lick lid lie life lift light like line lion lip list listen little live load loaf lock lonely long look lose lost lot loud love low luck lunch
mad made magic mail main make man many map mark market mash mass mat match maths matter may maybe me meal mean meat meet melon melt mend men mess met middle might mile milk mill mind mine minute miss mist mix mom money monkey monster month moon more morning most mother mount mountain mouse mouth move movie much mud mug mum mummy music must my myself
nail name nan narrow near nearly neat neck need neighbour nest net never new news next nice night nine no nobody noise none noodle noon nor north nose not note nothing now number nurse nut
oak ocean odd of off offer office often oh oil ok old on once one onion only onto open or orange other our out outside oven over owl own
pack page paid pail pain paint pair palm pan panda paper park part party pass past pat path paw pay pea peace peach pear pen pencil people pepper pet phone pick picture pie piece pig pile pill pin pine pink pipe pirate pit pizza place plain plan plane plant plate play please plug plus pocket point pole police pond pony pool poor pop port post pot potato pour power practise pray present press pretty price prince princess prize proud pull pump pup puppy purple purse push put puzzle
queen quick quiet quite quiz
rabbit race rag rail rain raise ran rat rate raw reach read ready real really reason red rest rice rich ride right ring rip rise river road roar rob robot rock rod roll roof room root rope rose rough round row rub rubber rude rug rule ruler run rush
sad safe said sail salt same sand sang sat save saw say scare scared school scout sea seal seat second secret see seed seem seen self sell send sent set seven several sew shade shake shall shape share shark sharp she shed sheep sheet shelf shell shine ship shirt shoe shoot shop shore short shot should shout show shut shy sick side sight sign silly silver sing sink sir sister sit six size skate ski skin skip skirt skull sky slam slap sled sleep slept slice slid slide slim slip slot slow small smart smash smell smile smoke snack snail snake snap snow so soap sock sofa soft soil sold some somebody someone something sometimes somewhere son song soon sore sorry sort sound soup sour south space spade speak special speed spell spend spent spider spill spin spit splash spoil spoke spoon sport spot spray spread spring square squash squeeze squirrel stable stack staff stage stair stamp stand star stare start state station stay steal steam steel steep stem step stew stick still sting stir stone stood stool stop store storm story stove straight strange straw stream street stretch string stripe strong stuck study stuff stupid such suck sudden sugar suit sum summer sun sunny super supper sure surf surprise swam swan sweat sweet swim swing switch sword
table tail take talk tall tame tan tank tap tape taste taught tax tea teach team tear tease teeth tell ten tennis tent term terrible test than thank that the their them then there these they thick thief thin thing think third this those though thought thread three threw throat through throw thumb thunder tick ticket tide tie tiger tight till time tin tiny tip tired title to toad toast today toe together toilet told tomato tomorrow tone tongue tonight too took tool tooth top torch tore toss total touch tough tour towards towel tower town toy trace track trade train trap travel tray treasure treat tree trick trip troll truck true trunk trust try tub tube tuck tug tummy tune tunnel turn turtle twelve twenty twice twin twist two type
ugly umbrella uncle under unicorn until up upon us use used useful usual
van vase very vest view village violin visit voice vote
wag wagon waist wait wake walk wall wand want war warm was wash wasp waste watch water wave way we weak wear weather web wed weed week weep weigh weird welcome well went were west wet whale what wheat wheel when where whether which while whip whisper whistle white who whole why wide wife wild will win wind window wine wing wink winter wipe wire wise wish witch with without wizard woke wolf woman won wonder wood wool word wore work world worm worn worry worse worst would wound wrap wreck wrist write wrong wrote
yard accident act actually add adult afternoon age agree ahead air allow amazing apart asleep attic autumn became become begin bend beside bite bitten bleed blind bloom boot borrow bother bounce bowl brain brick bride brilliant broke broken brought brush buddy bumpy bunch bunny burger burst button cabbage cage calm camel camera cannon cap captain card careful carpet carried cart cartoon cave ceiling centre chain chalk channel chapter chart check cheek cheer chest chew chick chief chilly chimney chin church circus claim clap claw clay clever cliff clip coach coast code coin collect comb comic common cone cook copy coral cord corn correct cosy cotton couch cough crab crack crane crayon crazy creature creep crew crisp crop crumb crush curl curly current curtain curve cushion custard custom
daily dairy damp dare dash date dawn deal decide deck deer delicious den dentist desk dessert diary dice dip dish disco dive dizzy doctor dodge dolphin donkey double dough dove dozen drag drain drama drawer dream drew drip driver drown drunk dull dump dune dungeon
eager eagle earn earth ease east eaten echo eight elbow eleven elf emerald engine enjoy enormous escape eskimo even event exact exam except excited exit explode explore extra
fade fail faint fairy faith fake false fancy fang fare fashion fault favour feast feather fed fee fence ferry fetch fever fierce fifty fig fight fin finally fir firm flame flap flash flask flavour flea fleece fleet flesh flew flick flight fling flip float flock flood floss flour flow fluff fluffy fluid flush flute foam fog foil fond forever forgot forgotten forth fortune forty foul found frame freeze fright fringe frost frown fruit fry fudge fuel fuss fuzzy
gain gala gale gallop gang gap garage gas gasp gather gaze gear gem gentle germ ghost giggle gills ginger glide glimpse globe gloom gloomy glory glove glow gnome gobble goggles golden golf goose gorilla gown grace grade grain gram granny grapes graph grasp grate gravel gravy graze grease greedy greet grew grill grim grin grind grip groan groom groove grope gross grown grumpy guard guide guilty guinea guitar gulf gulp gust gym
habit hail hairy halt hamster handle handy harm harp harsh haste hatch haul haunt hawk hay haze heal heap hearth heater heavy hedge heel height helmet hero hinge hint hip hire hiss hive hoard hobby hockey hoist hollow holly holy honest hoof hook hoot hopping horrid hose host hostel hotel hound howl huddle hull hum human humble hump hunch hundred hung hungry hurl hurrah hurray hush husk hut hutch
ignore imagine imp inch indoor ink inn insect inspect invent invite ivory ivy
jacket jade jaguar jail jealous jeans jeep jelly jerk jersey jet jewel jigsaw jingle jockey jog joint jolly jolt journey judge jug juggle juicy jumble jumper jungle junior junk
kangaroo keen kennel kettle keyboard kingdom kit knelt knew knob knot knuckle koala
label lace lack ladder laid lair lance lane lantern lap lapse larder lark lash lass lasso latch later lately lather latter lava lavender lawn layer leader leaflet league lean leap leash ledge leek leer leg legend lend length lens lent leopard level lever liar library licence lifeboat limb lime limit limp linen liner link lint liquid litre litter lizard llama loaf loan loathe lobby lobster local lodge loft log lollipop loom loop loose loot lord lorry lotion lounge lousy loyal lucky luggage lull lumber lump lunar lure lurk lush
machine madam magazine magnet maid main major male mall mammal mammoth manage mane mango manner mansion mantle manual maple marble march mare margin marine maroon marsh marvel mascot mask mason mast mate mattress meadow meagre measure medal media medicine medium meek mellow melody member memory menu mercy mere merit mermaid merry mesh metal meteor meter method metre mice midday middle midnight midst mighty mild mimic mince miner mingle mint minus mirror mischief misery mislead mister mitten mixture moan moat mob mock model modern modest moist mole moment monk monsoon mood moody moor mop moral morsel moss motel moth motion motor motto mould mound mourn moustache movement mower muck muddle muddy muffin muffle mule multiply mumble mural murder murmur muscle museum mushroom mustard mutter mutton muzzle myth
nag naked nanny nap napkin nappy narrate nasty nation native nature naughty navy neatly necklace nectar needle needy neigh nephew nerve nervous nestle nettle neutral newt nibble niece nightmare nimble nip nitrogen noble nod noisy nominate nonsense nook noose normal nostril notable notch notebook notice notion nought noun nourish novel nozzle nude nudge nuisance numb nun nursery nurture nutmeg nylon
oar oasis oath oats obey object oblige oblong observe obtain obvious occasion occupy occur octopus odds odour offend ogre ointment olive omelette omit onward ooze opal opera opinion oppose optic orbit orchard orchid ordeal order ordinary ore organ origin ornament orphan ostrich otter ouch ought ounce outback outbreak outcome outdoor outfit outing outlaw outlet outline outrage oval ovation overall overcoat overlap overtake owe oyster ozone
pace pad paddle paddock padlock pagoda pal palace pale pamper pamphlet pancake panel panic pansy pant pantry paper parade paradise paragraph parcel parch pardon parent parish parka parlour parrot parsley parsnip particle partner passage passenger passion passport password pasta paste pasture patch patient patio patrol patron patter pattern pause pave pavement pavilion paw pawn peak peal peanut pearl peasant pebble peck peculiar pedal peek peel peep peer peg pelican pellet pelt penalty pendant pending penguin penny pension peony perch perfect perform perfume perhaps peril period perish permit person pest pester petal petrol petty phantom phase pheasant phrase piano pickle picnic pier pierce pigeon piglet pigment pigtail pike pilchard pile pilgrim pillar pillow pilot pimple pinch pineapple pint pioneer pious piston pitch pitcher pity pivot pixie
pretty pretend problem promise proper protect puppet rabbit rather ready realise really remember rescue rid rotten scary scoot scream secretly shiny should shy silent simple since sleepy slimy slippery smelly smooth snowy soggy solid soon spare spooky sporty squashy squishy sticky stories story suddenly super suppose surprise swear sweep swirl swirly tasty teacher terrible terribly thirsty tickle tiny tired tomorrow tonight treat tricky trouble twinkle ugly unless untie upset usually wander wanted warmer weird wicked wiggle wiggly wobble wobbly wonder wonderful worry
asked came did done dug ate fell felt found gave got grew had heard held hid kept knew left let lost made meant met put ran rang rode said sat saw sent set shot slept sold spent stood stole swam took told tore threw thought understood woke won wore wrote built bought brought caught fought sought taught began blew broke chose drank drew drove flew forgot froze hung laid lay led lit meant paid rose sang sank shook shone shut spoke sprang stuck stung swore swung
yawn year yell yellow yes yesterday yet you young your yours yourself yum
zebra zero zip zone zoo zoom
ain't aren't can't couldn't didn't doesn't don't hadn't hasn't haven't he's here's how's i'd i'll i'm i've isn't it's let's mustn't shan't she's shouldn't that's there's they're wasn't we're weren't what's where's who's won't wouldn't you'd you'll you're you've
pip okay yeah yep nope haha lol wow yay oops ooh hmm um er please thanks presto hocus pocus abracadabra kaboom poof boom zap beam gimme wanna gonna gotta`);

/** How people type to a friend, and what is heard as something else. */
const SAID: [RegExp, string][] = [
  [/\bu\b/g, 'you'], [/\bur\b/g, 'your'], [/\br\b/g, 'are'], [/\b(kan|cn)\b/g, 'can'], [/\bcud\b/g, 'could'], [/\bwud\b(?! be)/g, 'wood'], [/\b(pls|plz|pleez|pleeze|plees|plse)\b/g, 'please'],
  [/\bsum\b/g, 'some'], [/\b(dat|thaat)\b/g, 'that'], [/\bwot\b/g, 'what'], [/\bgimme\b/g, 'give me'], [/\bgiv\b/g, 'give'], [/\bwanna\b/g, 'want to'], [/\bgonna\b/g, 'going to'], [/\bim\b/g, "i'm"], [/\bdont\b/g, "don't"],
  [/\bcant\b/g, "can't"], [/\b2 (?=the|my|be|a\b|make|build|go)/g, 'to '], [/\bme 2 /g, 'me to '], [/\b4 (?=me|us|the|my)/g, 'for '], [/\bab(le)? 2\b/g, 'able to'], [/\bno wot\b/g, 'know what'], [/\bu no\b/g, 'you know'],
  [/\b(nite|nitey)\b/g, 'night'], [/\bmourning\b/g, 'morning'], [/\b(pretty please )?with (sugar and )?a cherry on (the )?top\b/g, 'please'], [/\b(moov|moove)\b/g, 'move'], [/\bshud\b/g, 'should'], [/\bteh\b/g, 'the'], [/\blatter\b/g, 'ladder'], [/\brane\b/g, 'rain'], [/\bmagic me (?=some|a )/g, 'give me '], [/\blite\b/g, 'light'], [/\bbrite\b/g, 'bright'], [/\b(a|sum|some) (?=water ?fall)/g, 'a '],
  // Heard as another word where only one of the two makes sense.
  [/\b(dig|make|big) (a |an )?(\w+ )?whole\b(?! \w)/g, '$1 $2$3hole'], [/\bput (a|the) pawn\b/g, 'put $1 pond'], [/^(can you |could you |please )?(bill|billed|bilt|billd)\b/g, '$1build'], [/\bbill(ed)? (me|us|a|an|the)\b/g, 'build $2'],
  [/\b(some|sum|plant|the) flours\b/g, '$1 flowers'], [/\bhow's\b(?! it)/g, 'house'], [/\b(tayk|taek)\b/g, 'take'],
  // Amounts and sizes, said another way.
  [/\b(as (big|tall|large|high) as (a |an |the )?(mountain|sky|world|house|elephant|planet)|(up|right up|all the way) to the (sky|clouds|moon))\b/g, 'huge'],
  [/\b((for|fit for) a giant|in the (whole )?(wide )?(world|universe))\b/g, 'huge'], [/\b(the size of|as (small|little|big) as) (a |an )?(puddle|mouse|ant|pea|fingernail|shoe)\b/g, 'tiny'], [/\bfor a (mouse|baby|fairy|ant|hamster)\b/g, 'tiny'],
  [/\b(itsy[ -]?bitsy|itty[ -]?bitty|teeny[ -]?weeny|teeny[ -]?tiny|teeny|teensy|weeny|baby[ -]sized|littlest|tiniest|smallest)\b/g, 'tiny'],
  [/\b(biggest|hugest|tallest|largest|mega( huge| big)?|super duper( big| long)?|ginormous|humongous|gigantic)\b/g, 'huge'],
  [/\b(a|one) hundred\b/g, 'huge lots of'], [/\bloads( and loads)?\b/g, 'lots'], [/\b(a )?couple( of)?\b/g, 'two'], [/\b(a )?dozen\b/g, '12'],
];

interface Lexicon { known: Set<string>; targets: Map<string, number>; sounds: Map<string, string>; meant: Map<string, string | undefined> }

/** Roughly how a word sounds: its consonants, after the usual spellings of one sound are made one. */
export function soundOf(word: string): string {
  const w = word.replace(/'/g, '').replace(/^kn|^gn/, 'n').replace(/^wr/, 'r').replace(/^wh/, 'w').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k')
    .replace(/(?<=[aeiou])gh/g, '').replace(/z/g, 's').replace(/x/g, 'ks').replace(/dg/g, 'j').replace(/st(?=le)/g, 's');
  return w.charAt(0).replace(/[eiouy]/, 'a') + w.slice(1).replace(/(?<=[aeiouy])[wh]/g, '').replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
}

/** Edits between two words, where two letters the wrong way round count once. */
function slips(a: string, b: string): number {
  const d = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    d[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/** What is asked with. A slip is more likely for one of these than for another word. */
const ASKING = words('build make want need put give can please remove delete take undo dig plant where there here over some more with house bridge night rain tree');

const lexicons = new WeakMap<readonly ActionSpec[], Lexicon>();
function lexiconOf(actions: readonly ActionSpec[]): Lexicon {
  let found = lexicons.get(actions);
  if (found) return found;
  const names: string[] = [];
  const other: string[] = [];
  for (const a of actions) {
    other.push(...words([a.title, ...a.examples, a.clues ?? ''].join(' ')));
    for (const p of Object.values(a.params)) {
      if (p.kind !== 'choice') continue;
      for (const o of p.options) {
        names.push(...words(`${o.label} ${o.id.replace(/[_-]/g, ' ')}`));
        other.push(...words(`${o.hint ?? ''} ${o.clues ?? ''}`));
      }
    }
  }
  const targets = new Map<string, number>();
  for (const [list, rank] of [[other, 1], [names, 2], [ASKING, 3]] as const) for (const w of list) if (w.length > 2) targets.set(w, rank);
  found = { known: new Set([...COMMON, ...names, ...other]), targets, sounds: new Map([...targets.keys()].map((w) => [w, soundOf(w)])), meant: new Map() };
  lexicons.set(actions, found);
  return found;
}

const isKnown = (w: string, { known }: Lexicon) =>
  known.has(w) || /\d/.test(w) || [/s$/, /es$/, /ed$/, /d$/, /ing$/, /er$/, /est$/, /y$/, /ly$/, /'s$/].some((end) => end.test(w) && known.has(w.replace(end, ''))) || known.has(w.replace(/([b-df-hj-np-tvz])\1(er|est|ing|ed)$/, '$1'))
  || (w.endsWith('ing') && known.has(`${w.slice(0, -3)}e`));

/** The one known word that this is most likely meant to be, if there is one. */
function meant(word: string, lexicon: Lexicon): string | undefined {
  if (lexicon.meant.has(word)) return lexicon.meant.get(word);
  const found = closest(word, lexicon);
  if (lexicon.meant.size > 2000) lexicon.meant.clear();
  lexicon.meant.set(word, found);
  return found;
}

function closest(word: string, lexicon: Lexicon): string | undefined {
  const w = word.replace(/'/g, '');
  if (w.length < 3) return undefined;
  const key = soundOf(w);
  const vowels = (s: string) => s.replace(/[^aeiou]/g, '');
  let best: string[] = [];
  let low = Infinity;
  for (const [target, rank] of lexicon.targets) {
    if (Math.abs(target.length - w.length) > 3) continue;
    const sounds = lexicon.sounds.get(target) === key;
    if (!sounds && (w.length < 4 || target[0] !== w[0])) continue;
    const off = slips(w, target);
    // Sounding the same allows more letters to differ. Otherwise it's one slip, or two in a long word.
    if (off > (sounds ? Math.min(3, Math.ceil(w.length / 2) + 1) : w.length >= 8 ? 2 : 1)) continue;
    const cost = off - (sounds ? 0.6 : 0) - rank * 0.1 - (vowels(target).includes(vowels(w)) ? 0.15 : 0);
    if (cost < low - 0.01) [best, low] = [[target], cost];
    else if (cost < low + 0.01) best.push(target);
  }
  return best.length === 1 ? best[0] : undefined;
}

/** The message in the words the catalogue knows. Punctuation stays, for splitting it into steps. */
export function tidy(text: string, actions: readonly ActionSpec[], guessed?: Map<string, string>): string {
  const lexicon = lexiconOf(actions);
  let said = text.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  for (const [from, to] of SAID) said = said.replace(from, to);
  const parts = said.split(/([a-z0-9']+)/);
  for (let i = 1; i < parts.length; i += 2) {
    const word = parts[i]!;
    const next = parts[i + 2];
    // "Rain bow", "tree howse": one word that was split.
    if (next !== undefined && /^ +$/.test(parts[i + 1]!) && word.length > 2 && next.length > 1) {
      const both = `${word}${next}`.replace(/'/g, '');
      const whole = lexicon.targets.get(both) === 2 ? both : both.length > 6 && !(isKnown(word, lexicon) && isKnown(next, lexicon)) ? meant(both, lexicon) : undefined;
      if (whole && whole.length > 6 && lexicon.targets.get(whole) === 2) {
        parts.splice(i, 3, whole);
        continue;
      }
    }
    const guess = isKnown(word, lexicon) ? undefined : meant(word, lexicon);
    if (guess) {
      parts[i] = guess;
      guessed?.set(same(guess), word);
    }
  }
  return parts.join('');
}

export const tidied = (text: string, actions: readonly ActionSpec[]) => clean(tidy(text, actions));
