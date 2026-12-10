# GAME BIBLE
WORKING TITLE: "Tsukimidai Nights" (placeholder)
GENRE: first-person story-driven horror-stealth + exploration. Mobile first (Android Chrome, landscape, touch joystick), desktop supported. Single-player first. Multiplayer co-op only at the very end.
TONE: nostalgic 90s Japanese suburb in anime cel style, daylight calm turning uncanny at dusk. Teen-rated: tension, uncanny, no gore.

PREMISE: The player arrives by train in a quiet suburb that seems abandoned. A cheerful helper machine's gadgets failed and corrupted the neighborhood's friendly helper-mascots into uncanny creatures. By day they sleep inside houses; at night they roam the streets. The player must collect the parts of a repair device from the houses and rebuild it at the hill shrine (Urayama) to restart the train line and escape.

CORE LOOP (one "day"):
1. HUB (Urayama hill, safe zone: no monsters, save, talk to the survivor NPC, attach parts, map highlights the next house).
2. DAY (real-time, 10:00 min, configurable): streets are safe. Enter the target house, find the parts, avoid waking the sleeping creature inside.
3. DUSK (last 1:00): sky turns orange, a bell rings, the creatures begin to wake.
4. NIGHT: creatures roam the streets. Reach the hub before being caught. If caught: back to the hub, parts carried this run are lost, house resets.
5. Repair progress after each house. 6 houses = the ending. Parts per house: 3, 4, 5, 7, 7, 8.

PLAYER: walk 2.2 m/s, run 4.2 m/s (stamina 6 s, recharge 8 s), crouch 1.1 m/s. Eye height 1.35 m (crouch 0.9).
NOISE RADII (m): crouch 2, walk 5, run 11, sliding door 6, light switch 3, knocked prop 9-12. A creature hears noise inside its radius and investigates the spot.
CREATURE STATES: Sleeping, Suspicious, Investigating, Chasing, Searching, Returning. Houses 5-6 have 2 creatures. Hiding spots: closet (oshiire), under the low table, behind curtains, under the stairs, bathtub.
STORY (draft beats, in-engine cutscenes with subtitles): C1 train arrival, C2 hill hub meeting, C3 before house 1, C4 first creature sighting, C5 midpoint twist, C6 finale. Cutscenes are scripted camera + dialogue, no video files.

ART: anime cel look (toon shading + thin outlines), pastel palette, warm light by day, cool blue at night.
NAMES: all character/place names are PLACEHOLDERS in one names config (src/config/names.ts). Never hardcode names in logic or UI. Monsters and mascots will be ORIGINAL designs later.

ENGINEERING RULES (important):
- TypeScript, modular files. Never rewrite whole files unless asked. Never remove a working feature. Fix bugs with targeted edits.
- All gameplay numbers live in src/config/gameConfig.ts.
- An event bus for game events: noise, pickup, interact, caught, timeChange, cutscene.
- Respect Low/Medium/High quality. Target 30+ fps on a mid Android phone, 60 on High.
- After every task: update NOTES.md, run a self-check, list known issues.
BUILD ORDER: 1 Feel pass, 2 Core loop, 3 Noise + creature AI, 4 Hiding + knockable props, 5 Story/cutscenes, 6 Houses 2-6, 7 Polish and optimization. Co-op last.
