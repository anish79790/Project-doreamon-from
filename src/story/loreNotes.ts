import { formatStoryText, NAMES } from '../config/names';
import type { CutsceneId } from './cutsceneTypes';

export type LoreNotePaperStyle = 'handwritten' | 'printed' | 'drawing' | 'cassette';

export interface LoreNoteDef {
  id: string;
  index: number; // 1..6 (House 1) or 1..5 (House 2/3)
  houseId: 'house1' | 'house2_garden' | 'house3_store' | 'house4_mansion' | 'hidden';
  roomLabel: string;
  title: string;
  dateLabel: string;
  paperStyle: LoreNotePaperStyle;
  /** World coordinates inside House 1 interior (flush on furniture/floor surfaces) */
  position: { x: number; y: number; z: number };
  rotationY: number;
  /** Real written lore paragraphs (supports {player}, {survivor}, {mascot}, {town} tokens) */
  bodyParagraphs: string[];
  /** Optional footer / P.S. note */
  footnote?: string;
}

export interface StoryChapterDef {
  id: string;
  number: number;
  title: string;
  cardEyebrow: string;
  summary: string;
  objectiveHint: string;
  cutsceneId?: CutsceneId;
  isStub?: boolean;
}

export interface CreatureJournalEntry {
  id: string;
  archetypeId?: string;
  name: string;
  subtitle: string;
  habitat: string;
  /** Exactly 3 concise lore lines for the Creature Journal page */
  loreLines: [string, string, string];
  behaviorNotes: string;
  /** Clear weakness hint for surviving this archetype */
  weaknessHint: string;
  survivalTip: string;
}

/**
 * 6 Collectible Lore Notes hidden inside House 1 (Nobita's House).
 * Every coordinate sits cleanly on a real table/desk/shelf surface inside NobitaInteriorScene.
 */
export const HOUSE1_LORE_NOTES: readonly LoreNoteDef[] = [
  {
    id: 'note_h1_diary',
    index: 1,
    houseId: 'house1',
    roomLabel: "2F Child's Room (Desk)",
    title: "Child's Diary Page",
    dateLabel: 'August 29 — Sunny (Hottest Day)',
    paperStyle: 'handwritten',
    // Flush on top of Nobita's study desk surface (2F Y_2F = 3.35, desk top ~ 3.35 + 0.74 = 4.09)
    position: { x: 2.38, y: 4.10, z: 2.74 },
    rotationY: 0.24,
    bodyParagraphs: [
      'The hill was humming again after dinner. Dad said it was just the transformer by the tracks, but the sparrows stopped singing at six.',
      'My {mascot} helper doll stayed awake in the closet after I switched it off. Its painted smile looks wider when the hall light goes out.',
      '{survivor} told me not to answer if something calls from downstairs in Mom’s voice. I pulled the blanket over my ears and counted to a hundred.',
    ],
    footnote: 'Page torn neatly from a blue summer-homework notebook.',
  },
  {
    id: 'note_h1_school_notice',
    index: 2,
    houseId: 'house1',
    roomLabel: '1F Front Parlor (Coffee Table)',
    title: '{town} Elementary Notice',
    dateLabel: 'Municipal Circular #14-B',
    paperStyle: 'printed',
    // Flush on Parlor coffee table top (1F Y_1F = 0.25, coffee table top ~ 0.25 + 0.44 = 0.69)
    position: { x: 2.18, y: 0.70, z: 1.88 },
    rotationY: -0.32,
    bodyParagraphs: [
      'TO ALL PARENTS AND GUARDIANS OF {town} WARD:',
      'Due to an unresolved relay surge originating near the Urayama hilltop facility, all classes and club activities are suspended until further notice.',
      'Residents are strongly advised to close shutters before the 18:00 chime and refrain from approaching malfunctioning municipal helper units.',
    ],
    footnote: 'Stamped in faded red ink: "DO NOT POST OUTSIDE — KEEP INDOORS"',
  },
  {
    id: 'note_h1_grocery',
    index: 3,
    houseId: 'house1',
    roomLabel: '1F Kitchen & Dining (Dining Table)',
    title: "Mother's Grocery List",
    dateLabel: 'Pinned near the kettle',
    paperStyle: 'handwritten',
    // Flush on Kitchen dining table top (1F Y_1F = 0.25, dining table top ~ 0.25 + 0.74 = 0.99)
    position: { x: 4.65, y: 1.00, z: 9.28 },
    rotationY: 0.45,
    bodyParagraphs: [
      '— 1 carton milk, white miso, daikon radish, two sweet red-bean buns',
      '— AA batteries (check Goda Store before five)',
      '— Lock the garden latch twice.',
      '— Do not look at the living room mirror when the clock strikes six.',
      '— If it stands up on the tatami, do not run. Hold your breath. Smile back so it thinks you are asleep.',
    ],
    footnote: 'The handwriting grows shaky and pressed deep into the paper after the third line.',
  },
  {
    id: 'note_h1_drawing',
    index: 4,
    houseId: 'house1',
    roomLabel: '1F Tatami Living Room (Chabudai)',
    title: 'Drawing of {mascot}',
    dateLabel: 'Crayon on heavy sketch paper',
    paperStyle: 'drawing',
    // Flush on Tatami Living low chabudai table (1F Y_1F = 0.25, chabudai top ~ 0.25 + 0.34 = 0.59)
    position: { x: 2.72, y: 0.60, z: 5.58 },
    rotationY: -0.18,
    bodyParagraphs: [
      'A cheerful blue-teal drawing of {mascot} waving beside a sunny house and a small red bell.',
      'Across the bottom half of its face, someone has furiously scratched out the wide painted smile in black and crimson crayon until the paper nearly tore through.',
    ],
    footnote: 'Scrawled on the back in tiny pencil letters: "IT NEVER STOPS SMILING."',
  },
  {
    id: 'note_h1_timetable',
    index: 5,
    houseId: 'house1',
    roomLabel: '1F Central Hallway (Phone Stand)',
    title: '{town} Line Timetable',
    dateLabel: 'Pocket Rail Card — Outbound',
    paperStyle: 'printed',
    // Flush on Hallway phone stand shelf (1F Y_1F = 0.25, stand top ~ 0.25 + 0.78 = 1.03)
    position: { x: 5.26, y: 1.04, z: 2.96 },
    rotationY: 0.14,
    bodyParagraphs: [
      'TSUKIMIDAI STATION · LOCAL VALLEY LINE',
      '07:15  —  CANCELLED',
      '12:40  —  CANCELLED',
      '18:12  —  FINAL INBOUND ONLY  [circled three times in blue pen]',
      'Outbound departure requires full six-relay signal lock from the Urayama summit console.',
    ],
    footnote: 'Someone wrote "{player} — 6:12 PM!" in the top margin.',
  },
  {
    id: 'note_h1_cassette',
    index: 6,
    houseId: 'house1',
    roomLabel: '2F Landing (Bookshelf Edge)',
    title: 'Cassette Label — "SIDE A"',
    dateLabel: '90-Minute Chrome Tape (No Shell)',
    paperStyle: 'cassette',
    // Flush on 2F hallway/landing floor cabinet or step shelf (Y_2F = 3.35)
    position: { x: 5.38, y: 3.365, z: 5.72 },
    rotationY: -0.52,
    bodyParagraphs: [
      'SIDE A: "{survivor}\'s Summer Mix + Hill Test #3"',
      'DO NOT PLAY NEAR THE SHRINE RELAY.',
      'Handwritten inside the folded J-card: "I only turned the dial up because I wished August wouldn’t end. I didn’t know {mascot}\'s helpers would hear it too."',
    ],
    footnote: 'The magnetic tape ribbon has been wound back carefully with a pencil.',
  },
];

/**
 * 5 Collectible Lore Notes hidden inside House 2 (The Garden House).
 * Every coordinate sits cleanly on a furniture surface inside GardenHouseInteriorScene.
 */
export const HOUSE2_LORE_NOTES: readonly LoreNoteDef[] = [
  {
    id: 'note_h2_diary',
    index: 1,
    houseId: 'house2_garden',
    roomLabel: "2F Girl's Bedroom (Vanity)",
    title: 'Ribbon-Tied Diary Page',
    dateLabel: 'August 30 — Golden Evening',
    paperStyle: 'handwritten',
    position: { x: 7.56, y: 4.12, z: 2.52 },
    rotationY: -1.42,
    bodyParagraphs: [
      'Father locked the upstairs study before we left for the station. He told me never to write the wall safe combination down, so I hid it in a riddle only I remember.',
      'my birthday: 0 - 7 - 1',
      'I watered the marigolds one last time before dusk. Even after the sun sank behind Urayama, every flower in the yard kept turning its petals back toward the parlor window.',
    ],
    footnote: 'A pressed yellow petal is tucked inside the fold.',
  },
  {
    id: 'note_h2_recital',
    index: 2,
    houseId: 'house2_garden',
    roomLabel: '1F Living / Music Room (Piano Stand)',
    title: 'Spring Piano Recital Program',
    dateLabel: '{town} Community Hall',
    paperStyle: 'printed',
    position: { x: 9.85, y: 1.04, z: 3.25 },
    rotationY: -0.22,
    bodyParagraphs: [
      '{town} YOUTH PIANO RECITAL — EVENING PROGRAM',
      'Piece IV: Nocturne in G — "The Quiet Garden" (Performed on Upright Piano & Violin).',
      'Written across the margin in hurried pencil: "SILENT KEYS — do not touch the ivory keys! Whatever sleeps beside the piano pedals wakes at the faintest chord."',
    ],
    footnote: 'Smudged with chalk dust near the bottom crease.',
  },
  {
    id: 'note_h2_class_photo',
    index: 3,
    houseId: 'house2_garden',
    roomLabel: '1F Japanese Tatami Room (Kotatsu)',
    title: 'Scratched Class Group Photo',
    dateLabel: '{town} Elementary — Class 5-B',
    paperStyle: 'drawing',
    position: { x: 1.9, y: 0.62, z: 2.85 },
    rotationY: 0.34,
    bodyParagraphs: [
      'A glossy schoolyard group photograph of smiling fifth-graders standing beneath the cherry blossoms.',
      'Every student wears a tiny enamel {mascot} helper pin on their collar — except on this print, every single {mascot} badge has been gouged away with a sharp compass point.',
    ],
    footnote: 'On the reverse: "We should have left the badges at school."',
  },
  {
    id: 'note_h2_mother_note',
    index: 4,
    houseId: 'house2_garden',
    roomLabel: '1F Kitchen (Dining Table)',
    title: "Mother's Kitchen Memo",
    dateLabel: 'Left beside the tea-tin',
    paperStyle: 'handwritten',
    position: { x: 8.45, y: 1.01, z: 6.85 },
    rotationY: -0.4,
    bodyParagraphs: [
      'Please keep the garden key tucked inside the tin on the counter until morning.',
      'Do not go into the music room after sunset. The smiling helper that hums at night sits right beneath the piano bench, matching its hum to the refrigerator.',
      'If the breaker trips, the whole house goes dead silent — except for its humming. Hold the washroom breaker lever firmly for three seconds to bring the lights back.',
    ],
    footnote: 'The ink is ringed by a faded teacup stain.',
  },
  {
    id: 'note_h2_locked_warning',
    index: 5,
    houseId: 'house2_garden',
    roomLabel: "2F Parents' Bedroom (Dresser)",
    title: 'Locked-Door Warning Note',
    dateLabel: 'Pinned above the latch',
    paperStyle: 'printed',
    position: { x: 10.18, y: 4.21, z: 6.15 },
    rotationY: -1.42,
    bodyParagraphs: [
      'KEEP BOTH THE STUDY DOOR AND REAR GARDEN DOOR BOLTED.',
      'I hid the brass Study Key inside the top lid of the upright piano where nobody looks — lift the wooden lid carefully without brushing the keys below.',
      'If it corners you downstairs, unlock the annex back door with the garden key or slip out the engawa glass door into the side path.',
    ],
    footnote: 'Double-underlined in red ink.',
  },
];

/**
 * 5 Collectible Lore Notes hidden inside House 3 (The Corner Store).
 * Every coordinate sits cleanly on a furniture surface inside CornerStoreInteriorScene.
 */
export const HOUSE3_LORE_NOTES: readonly LoreNoteDef[] = [
  {
    id: 'note_h3_ledger',
    index: 1,
    houseId: 'house3_store',
    roomLabel: '1F Shop Floor (Counter)',
    title: 'Handwritten Sales Ledger',
    dateLabel: 'August 31 — Final Inventory',
    paperStyle: 'handwritten',
    position: { x: 4.72, y: 1.16, z: 1.88 },
    rotationY: 0.16,
    bodyParagraphs: [
      'Aug 28: 4 crates mandarin oranges, 12 ramune, 6 red-bean buns — register balanced.',
      'Aug 30: Nobody came in after noon, yet every price tag on aisle two had a little smiling face drawn on it when I swept up.',
      'Aug 31: Locked the steel rolling shutter at 17:00 and slipped the Store Key inside the cash drawer. If the bell rings again, do not come out from behind the counter.',
    ],
    footnote: 'The final column totals are overwritten ten times with the word "OPEN".',
  },
  {
    id: 'note_h3_talent_flyer',
    index: 2,
    houseId: 'house3_store',
    roomLabel: '1F Kitchen & Dining (Dining Table)',
    title: 'Neighborhood Talent Show Flyer',
    dateLabel: '{town} Shopping Street',
    paperStyle: 'printed',
    position: { x: 8.45, y: 1.0, z: 8.2 },
    rotationY: -0.28,
    bodyParagraphs: [
      'ANNUAL {town} SUMMER RECITAL & KARAOKE NIGHT!',
      'HEADLINER: ONE-MAN CONCERT — ALL RESIDENTS REQUIRED TO ATTEND & APPLAUD!',
      'Penciled underneath in frantic handwriting: "It won’t stop singing if the room goes silent. Turn on the battery radio or the living room TV so it sings at the speaker instead of hunting you."',
    ],
    footnote: 'Printed on bright yellow handbill stock, corners softened by tape.',
  },
  {
    id: 'note_h3_mic_drawing',
    index: 3,
    houseId: 'house3_store',
    roomLabel: "2F Gian's Room (Desk)",
    title: 'Drawing of a Microphone',
    dateLabel: 'Marker on school sketchbook',
    paperStyle: 'drawing',
    position: { x: 4.35, y: 4.11, z: 9.78 },
    rotationY: 0.12,
    bodyParagraphs: [
      'A bold red-and-yellow marker sketch of an oversized stage microphone radiating jagged sound waves across a tiny room.',
      'Every window in the drawing is cracked, and a tall round-headed singer stands beside the karaoke amplifier with a wide painted smile.',
    ],
    footnote: 'Written along the bottom margin: "DON’T LET HIM GET CLOSE. MY EARS RING AND I CAN’T RUN."',
  },
  {
    id: 'note_h3_shopping_list',
    index: 4,
    houseId: 'house3_store',
    roomLabel: '1F East Stock Bay (Shelf Crate)',
    title: 'Backroom Restock & Shopping List',
    dateLabel: 'Taped near the high shelves',
    paperStyle: 'handwritten',
    position: { x: 10.74, y: 0.86, z: 0.52 },
    rotationY: 0.44,
    bodyParagraphs: [
      '— Stack two delivery crates under the high stock shelf to reach the spare relay coil.',
      '— Keep the freezer chest propped gently; letting the heavy lid drop wakes the whole block.',
      '— Spare Room Key tucked under the family altar in the tatami room. Attic pull-down hatch squeaks loud enough to hear from the street.',
    ],
    footnote: 'Smudged with frost and cardboard dust.',
  },
  {
    id: 'note_h3_walls_warning',
    index: 5,
    houseId: 'house3_store',
    roomLabel: '1F Family Tatami Living (Kotatsu)',
    title: 'Note About the Singing in the Walls',
    dateLabel: 'Torn calendar backing',
    paperStyle: 'handwritten',
    position: { x: 4.1, y: 0.62, z: 5.1 },
    rotationY: -0.35,
    bodyParagraphs: [
      'STOP SINGING IN THE WALLS.',
      'Even when it curls up asleep by the karaoke machine, I can hear it humming through the timber beams upstairs and inside the attic rafters.',
      'Whatever you hid beneath the loose attic floorboards under the cardboard box—take it and run before the shutter jams.',
    ],
    footnote: 'The letters grow jagged and deep enough to tear the paper.',
  },
];

/**
 * 5 Collectible Lore Notes hidden inside House 4 (The Hilltop Mansion).
 * Coordinates rest flush on real furniture surfaces in MansionInteriorScene (note_h4_insurance lives inside exterior Mailbox).
 */
export const HOUSE4_LORE_NOTES: readonly LoreNoteDef[] = [
  {
    id: 'note_h4_ledger',
    index: 1,
    houseId: 'house4_mansion',
    roomLabel: '1F Study & Storage (Mahogany Desk)',
    title: 'Collection Ledger',
    dateLabel: 'Leather-Bound Display Catalog',
    paperStyle: 'printed',
    position: { x: 17.15, y: 1.03, z: 6.15 },
    rotationY: 0.28,
    bodyParagraphs: [
      'PRIVATE CURATION LEDGER — LOT #014 TO #088 (DO NOT TOUCH)',
      'Upstairs Display Case Tumbler Order (Read clockwise in the Heir\'s Room): Crown — Star — Key — Mirror.',
      'A neat red-ink note clips the margin: "The fourth shelf piece arrived wrapped in velvet. Even when the house lights go out, it keeps checking its reflection in the glass."',
    ],
    footnote: 'Stamped in gold foil: "EXHIBITION CONDITION ONLY"',
  },
  {
    id: 'note_h4_insurance',
    index: 2,
    houseId: 'house4_mansion',
    roomLabel: 'Front Gate Mailbox',
    title: 'Insurance & Security Letter',
    dateLabel: 'Sealed Municipal Notice',
    paperStyle: 'printed',
    position: { x: 1.45, y: 1.05, z: 1.15 },
    rotationY: 0.12,
    bodyParagraphs: [
      'TSUKIMIDAI ASSURANCE & VAULT SERVICES — POLICY #8804-H4',
      'Dear Homeowner: Per estate request, the two-key basement vault requires BOTH Master Vault Keys (Dining China Cabinet & Heir\'s Trophy) turned simultaneously.',
      'Side Gate Master Key enclosed. Please keep the perimeter intercom manned after dusk; our laser and CCTV array automatically summons the gallery guardian for 20 seconds upon any breach.',
    ],
    footnote: 'Envelope already slit open — left waiting inside the brass mailbox.',
  },
  {
    id: 'note_h4_birthday_card',
    index: 3,
    houseId: 'house4_mansion',
    roomLabel: "2F Suneo's Bedroom (Model Shelf)",
    title: 'Birthday Card Crayon Drawing',
    dateLabel: 'Folded Card · Crayon & Glitter',
    paperStyle: 'drawing',
    position: { x: 1.85, y: 4.28, z: 0.72 },
    rotationY: 0.18,
    bodyParagraphs: [
      'A folded birthday card drawn in cheerful green and gold crayon: {mascot} stands in a glass exhibition case beside three cakes and an RC airplane.',
      'Across the open inside flap, heavy black marker repeats in tidy rows: "NEVER OPEN THE CASE. STAY BRAND NEW."',
    ],
    footnote: 'Signed carefully in tiny blue ink at the bottom corner.',
  },
  {
    id: 'note_h4_security_log',
    index: 4,
    houseId: 'house4_mansion',
    roomLabel: '1F Secret Security Room (Monitor Desk)',
    title: 'Security Patrol Log',
    dateLabel: 'Night-Shift Monitoring Sheet',
    paperStyle: 'handwritten',
    position: { x: 17.95, y: 1.04, z: 8.1 },
    rotationY: -0.32,
    bodyParagraphs: [
      '00:14 — Garage junction fuse tripped; exterior cameras blind for 30 s.',
      '02:40 — Trophy Gallery shutters tested (20 s lockdown cycle verified).',
      '04:05 — Warning: When all eight cameras go silent, the hum in the stairwell walls matches the statue case upstairs. Turn your flashlight off down the corridors — it spots beams twice as far.',
    ],
    footnote: 'Keycard swipe overrides cameras (60 s) or lasers (45 s) with a 25 s panel cooldown.',
  },
  {
    id: 'note_h4_invitation',
    index: 5,
    houseId: 'house4_mansion',
    roomLabel: '1F Dining Area (Banquet Table)',
    title: 'Torn Talent Show Invitation',
    dateLabel: 'Golden Foil Embossed Card',
    paperStyle: 'handwritten',
    position: { x: 11.6, y: 1.05, z: 7.8 },
    rotationY: -0.45,
    bodyParagraphs: [
      'YOU ARE CORDIALLY INVITED TO THE {town} AUTUMN STAGE SHOWCASE — HOSTED AT {town} MIDDLE HALL.',
      'Right half of the card is torn cleanly down the crest. Handwritten across the back: "Wait inside the kitchen dumbwaiter if you must send heavy hardware upstairs quietly—though the cables groan loudly."',
    ],
    footnote: 'Ripped right down the gold seal; smelling faintly of wax polish.',
  },
];

/**
 * Hidden Journal Page unlocked after Midpoint Cutscene C5 (Stage 3/6 at Hub).
 */
export const HIDDEN_WISH_NOTE: LoreNoteDef = {
  id: 'note_hidden_the_wish',
  index: 99,
  houseId: 'hidden',
  roomLabel: 'Urayama Hill Shrine (Cassette Recording)',
  title: 'The Wish',
  dateLabel: 'Hidden Recording — Three Weeks Ago',
  paperStyle: 'cassette',
  position: { x: 0, y: 0, z: 0 },
  rotationY: 0,
  bodyParagraphs: [
    'Transcribed from the hidden cassette inside the Signal Repair Machine — {survivor}\'s voice, younger and trembling:',
    '"If you\'re hearing this, I got it wrong. The night the machine overloaded, I wished the town would never change."',
    '"It heard me. That\'s why they smile. They\'re keeping everything exactly as it was."',
    '"The return machine will end it... and with the town, whatever remembers me."',
  ],
  footnote: 'Flag recorded: midpoint_seen. {survivor} stood silently behind you when the tape stopped.',
};

export const ALL_LORE_NOTES: readonly LoreNoteDef[] = [
  ...HOUSE1_LORE_NOTES,
  ...HOUSE2_LORE_NOTES,
  ...HOUSE3_LORE_NOTES,
  ...HOUSE4_LORE_NOTES,
  HIDDEN_WISH_NOTE,
];

export const STORY_CHAPTERS: readonly StoryChapterDef[] = [
  {
    id: 'ch1_last_train',
    number: 1,
    title: 'Chapter 1: The Last Train',
    cardEyebrow: 'Chapter 1',
    summary:
      '{player} steps off the final 6:12 PM local train into an unnaturally empty {town}. {survivor}\'s letter warns to reach Urayama Shrine before dark.',
    objectiveHint: 'Climb the hill trail to Urayama Shrine.',
    cutsceneId: 'C1',
  },
  {
    id: 'ch2_quiet_town',
    number: 2,
    title: 'Chapter 2: The Quiet Town',
    cardEyebrow: 'Chapter 2',
    summary:
      '{survivor} explains how {mascot}\'s overloaded wonder machine left smiling helper mascots sleeping inside the houses by day and roaming the streets at night.',
    objectiveHint: 'Head down to House 1 before dusk falls.',
    cutsceneId: 'C2',
  },
  {
    id: 'ch3_house1',
    number: 3,
    title: 'Chapter 3: The First Door',
    cardEyebrow: 'Chapter 3',
    summary:
      'Inside House 1, every clock still ticks and every toy still waits. Move quietly, find the repair parts, and do not wake what sleeps on the tatami.',
    objectiveHint: 'Find the repair parts in House 1 and deliver them to the shrine.',
    cutsceneId: 'C3',
  },
  {
    id: 'ch4_the_smile',
    number: 4,
    title: 'Chapter 4: The Smile',
    cardEyebrow: 'Chapter 4',
    summary:
      'Face to face with a sleeping helper mascot. Even in darkness, its painted grin catches the torch beam—and it listens for every creak and footstep.',
    objectiveHint: 'Survive the neighborhood houses and return all parts to Urayama Shrine before night.',
    cutsceneId: 'C4',
  },
  {
    id: 'ch5_midpoint',
    number: 5,
    title: 'Chapter 5: The Wish',
    cardEyebrow: 'Chapter 5',
    summary:
      'With half the relay cores restored, a hidden cassette starts by itself inside the machine—revealing the wish {survivor} made the night {town} froze.',
    objectiveHint: 'Decide what to do. Continue to the next house.',
    cutsceneId: 'C5',
  },
  {
    id: 'ch6_finale',
    number: 6,
    title: 'Chapter 6: Last Departure (Coming Soon)',
    cardEyebrow: 'Chapter 6',
    summary:
      'All six relay sets converge at Urayama Shrine as the final outbound train whistle echoes across {town}.',
    objectiveHint: 'Power the summit machine and escape {town}.',
    cutsceneId: 'C6',
    isStub: true,
  },
];

export const CREATURE_JOURNAL_ENTRIES: readonly CreatureJournalEntry[] = [
  {
    id: 'house_sleeper',
    archetypeId: 'generic',
    name: `${NAMES.archetypes.generic} (Sleeper)`,
    subtitle: `Behavior: ${NAMES.archetypeBehaviors.generic} · ${NAMES.houses.house1}`,
    habitat: `Slumped asleep inside ${NAMES.houses.house1} during daylight.`,
    loreLines: [
      'A standard municipal helper mascot left dormant on the tatami after the relay surge.',
      'Its glossy round head keeps a cheerful painted smile even as its limbs twitch to every creak.',
      'Once stirred awake, it opens interior doors and peers into closets and under low tables.',
    ],
    behaviorNotes:
      'Remains dormant until footsteps, slammed doors, or fallen objects fill its alert meter. Once awake, it sweeps rooms, opens doors, and peers into closets and under tables.',
    weaknessHint:
      'Crouch to move quietly, turn off your torch to halve its vision range, and HOLD BREATH if it checks your hiding spot.',
    survivalTip:
      'Crouch to move quietly, turn off your torch to halve its vision range, and HOLD BREATH if it checks your hiding spot.',
  },
  {
    id: 'hostess',
    archetypeId: 'hostess',
    name: NAMES.archetypes.hostess,
    subtitle: `Behavior: ${NAMES.archetypeBehaviors.hostess} · ${NAMES.houses.house2}`,
    habitat: `Curled beneath the upright piano inside ${NAMES.houses.house2}.`,
    loreLines: [
      'Dressed in a pastel ribbon and ruffled apron, she still carries a lacquered tea tray for guests who never arrive.',
      'Her soft, echoing hum grows louder down the hall whenever a door is left ajar or a drawer stands open.',
      'Obsessed with keeping the rooms spotless, she closes doors and straightens fallen props behind her—sealing off escape routes.',
    ],
    behaviorNotes:
      'Drawn to open doors, open drawers, and moved or fallen props more than to footsteps. Closes doors and resets props behind her. Hearing x0.9, sight x1.0, speed 3.4 m/s.',
    weaknessHint:
      'Close drawers and doors behind you so she has no mess trail to follow—or intentionally leave a single prop out of place in another room as a decoy while listening for her hum.',
    survivalTip:
      'Close drawers and doors behind you, listen for her rising hum, and avoid brushing the upright piano keys.',
  },
  {
    id: 'crooner',
    archetypeId: 'crooner',
    name: NAMES.archetypes.crooner,
    subtitle: `Behavior: ${NAMES.archetypeBehaviors.crooner} · ${NAMES.houses.house3}`,
    habitat: `Booms down the aisles of ${NAMES.houses.house3} (placeholder chapter).`,
    loreLines: [
      'A broad, stage-lit mascot clutching an oversized microphone in bright red and spotlight yellow.',
      'His wobbly, booming ballad rattles windows within eight meters, blurring vision and draining breath as you sprint.',
      'He barely looks where he walks, yet a sudden hush makes him suspicious enough to search every corner for an audience.',
    ],
    behaviorNotes:
      'Sings constantly; within 8 m shakes and blurs the screen and drains sprint stamina faster. Hearing x1.6, sight x0.5, speed 2.8 m/s walking / 3.9 m/s chasing.',
    weaknessHint:
      'Turn on a radio or TV, or toss a prop to distract his super-sharp ears (x1.6), and slip past his narrow eyesight (x0.5) while keeping outside his 8 m song aura.',
    survivalTip:
      'Use radios, TVs, or thrown objects as distractions, and keep over 8 m away to avoid his stamina-draining song.',
  },
  {
    id: 'collector',
    archetypeId: 'collector',
    name: NAMES.archetypes.collector,
    subtitle: `Behavior: ${NAMES.archetypeBehaviors.collector} · ${NAMES.houses.house4}`,
    habitat: `Stands motionless inside a glass showcase inside the 2F Trophy Gallery of ${NAMES.houses.house4}.`,
    loreLines: [
      'A vain mascot in a gold-trimmed cape blazer with a sharp hair tuft and a polished hand mirror.',
      'He hunts almost entirely by sight across a wide 90-degree sweep and spots a flashlight beam from twice as far away.',
      'Linked directly to the mansion’s eight security cameras and laser beams, he sprints straight to any room bathed in red alert.',
    ],
    behaviorNotes:
      'Sight-first hunter (90° cone, 18 m range, spots torchlight at 2x range = 36 m, hearing x0.6, speed 3.6 m/s). Security cameras and laser beams trigger 20 s room-wide red alerts & Gallery locks that summon him.',
    weaknessHint:
      'Find the Keycard in the Purple Sedan\'s glove box and slip behind the Study\'s secret bookshelf to disable cameras or lasers—and keep your flashlight off down hallways.',
    survivalTip:
      'Kill your torch around corners, use junction boxes for quick 30 s blinds, and crouch or jump cleanly past Trophy Gallery laser grids.',
  },
  {
    id: 'perfectionist',
    archetypeId: 'perfectionist',
    name: NAMES.archetypes.perfectionist,
    subtitle: `Behavior: ${NAMES.archetypeBehaviors.perfectionist} · ${NAMES.houses.house5}`,
    habitat: `Inspects the spotless rooms of ${NAMES.houses.house5} (placeholder chapter).`,
    loreLines: [
      'Wearing round glasses and a crisp blue-and-white vest, he logs every corner on a wooden clipboard.',
      'He remembers the last three hiding spots and routes you favored, sweeping rooms in cold, methodical order.',
      'Whenever he leaves a room he bolts the door behind him, and every empty hiding spot he checks only lengthens his search.',
    ],
    behaviorNotes:
      'Remembers last 3 hiding spots and checks them first, sweeps room-by-room, locks doors behind him, and gains bonus search time for each empty hiding spot checked. Hearing x1.0, sight x1.2, speed 3.5 m/s.',
    weaknessHint:
      'Never reuse the same hiding spot twice in a row, vary your rooms between searches, and keep spare keys or time ready to force-open bolted doors.',
    survivalTip:
      'Rotate hiding spots every chase so his 3-spot memory leads him to empty closets far from you.',
  },
  {
    id: 'finale_pair',
    archetypeId: 'finale_boss',
    name: NAMES.archetypes.finale_pair,
    subtitle: `Behavior: Dual Patrol · ${NAMES.houses.house6}`,
    habitat: `Echoing corridors of ${NAMES.houses.house6} (placeholder chapter).`,
    loreLines: [
      `Inside ${NAMES.houses.house6}, ${NAMES.archetypes.hostess} and ${NAMES.archetypes.crooner} patrol the halls together in eerie harmony.`,
      'His booming song masks footsteps while her silent tidying seals off classroom doors behind unwary runners.',
      `Rumors on the cassette whisper of a third figure—${NAMES.archetypes.finale_boss}—waiting at the assembly hall.`,
    ],
    behaviorNotes:
      'Dual-archetype patrol combining Tidy mess-tracking and door-closing with Sing aura disruption and high-sensitivity hearing, alongside a future finale boss placeholder.',
    weaknessHint:
      'Separate the pair by triggering a distant audio distraction for The Crooner while closing doors cleanly behind you so The Hostess loses your trail.',
    survivalTip:
      'Split their patrol routes using noise decoys for The Crooner and neat, closed doors against The Hostess.',
  },
  {
    id: 'night_patrol',
    archetypeId: 'generic',
    name: NAMES.creatures.streetMascot,
    subtitle: 'Nocturnal Patroller · {town} Streets',
    habitat: 'Emerges across neighborhood streets and bridges after dusk turns to night.',
    loreLines: [
      'When the evening bell finishes tolling, dormant mascots spill out onto the quiet residential lanes.',
      'They march between streetlamps and bridge approaches, listening intently for running footsteps.',
      'Only the torii boundary of Urayama Hill Shrine keeps their painted smiles at bay.',
    ],
    behaviorNotes:
      'Follows street intersections and listens for sprinting footsteps. Drawn toward the northern hill approach when lights are on, but cannot cross Urayama Shrine\'s safe boundary.',
    weaknessHint:
      'Return to Urayama Hill Shrine before nightfall, or cut through dark side alleys with your torch switched off.',
    survivalTip:
      'Return to the Urayama Shrine hill before the second bell. If caught out at night, cut across alleys with your torch off.',
  },
];

export function formatLoreNote(note: LoreNoteDef): LoreNoteDef {
  return {
    ...note,
    title: formatStoryText(note.title),
    dateLabel: formatStoryText(note.dateLabel),
    bodyParagraphs: note.bodyParagraphs.map((p) => formatStoryText(p)),
    footnote: note.footnote ? formatStoryText(note.footnote) : undefined,
  };
}
