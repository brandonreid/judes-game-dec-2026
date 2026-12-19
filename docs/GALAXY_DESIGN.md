# STAR ESCAPE — Galaxy Friends (post-game addendum)

> **File layout (tech lead):** the galaxy map lives in `src/chapters/galaxy/GalaxyMap.js` (scene id `galaxy`), mini-planets in `src/chapters/planets/<id>.js` (scene ids `planet-bloop`, `planet-peeka`, `planet-tootle`, `planet-flurry`), friend models in `src/chapters/shared/friends/<id>.js`, and the `FRIENDS` table in `src/chapters/shared/friends/index.js`. The tiny-planet kit is `src/chapters/shared/sphere/`. Load scenes with `game.loadScene(id, params)`. These paths override the "suggested file paths" in Build notes.

*Idea by Jude: "go up the chimney... go into other planets... do little mini quests for other aliens and get more on your planet... make the population go up on every alien I bring."*

**Loop:** Home planet → walk into Pip's house → hop in the fireplace → **3-2-1 BLAST** up the chimney → **Galaxy Map** → pick a planet → help a lonely alien (2–4 min, no fail) → they float to Pip's planet in a Star Bubble → the population sign counts up → you see them hanging out at home. Rescue all 4 for a Wish Tree party.

**Scope guardrails:** exactly 4 mini-planets, one scene loaded at a time, no new controls, no fail states, no timers, no inventory. More planets later would be "data + one new quest", not a new system.

**Controls (same as Chapter 4):** ↑/↓ walk, ←/→ turn, Space / ✕ jump, Shift = Star Map sparkle trail, E / □ = talk or use, Esc = pause (adds **Back to Galaxy Map**). Gamepad works through the existing Input mapping.

---

## 1. Pip's house (interior + blast-off)

- **Unlock:** when `save.finished` is true, the dome house door glows and opens. Walking into the door fades into the interior scene.
- **Room:** 8 × 8 m, flat floor, walls 3 m. Use a fixed 3/4 camera like Chapter 1 (no ceiling; walls in front cut away) so there are no camera clipping problems. Arrows move camera-relative. Props (≤ 12): bed, round rug, little table + 2 stools, bookshelf, window with stars, lamp, a **Friend Photo Wall** (5 frames: Zib already filled in; each rescued friend adds a tiny 3D portrait), and the **fireplace** on the far wall with a cozy blue-and-gold fire (2 flame cones + sparks).
- **Door:** walking back out returns you to the home planet next to the house.
- **Blast-off:** step into the fireplace (trigger box 1.5 × 1.5 m). Caption "Ready? 3... 2... 1..." (0.6 s per number, rising beeps). Pip squashes down, the camera snaps to looking up the chimney, then **BLAST!** with a whoosh, Pip stretched tall, sparks, and screen shake. The camera follows Pip up a dark brick tube (one cylinder, 1.2 s), pops out into a starfield streak (0.8 s), then fades to the Galaxy Map. Total ≈ 4 s; E or Space skips it after the first time.
- **Coming home:** choosing Home on the map plays the reverse. Pip slides *down* the chimney and plops out of the fireplace in an ash puff (a callback to the start of Chapter 1). You land in the interior.

## 2. Galaxy Map

- **Scene:** fixed camera at 3/4 above. Night-sky background and starfield `Points`. Draw calls ≤ 40.
- **Nodes:** 5 slowly spinning planet balls (radius 1.5–2.5) on a loop path of instanced glowing dots (~60). **Home** is at the bottom center, then clockwise: Puffball Meadow → Peekaboo Grove → Jingle Rock → Chilly Ball → back to Home.
- **Moving:** ← / → hop to the previous or next node along the loop (↑ / ↓ do the same, so nobody gets stuck). Pip hops in a 0.45 s arc with a "bloop" sound. Space / ✕ enters: Pip dives at the planet, the camera zooms, then fade.
- **Labels (DOM):** over the selected node, the planet name plus either "Help **Bloop**!" or "✓ Bloop lives with you!". Rescued nodes show a ✓ flag and a small model of their friend standing on top (`makeFriend(id)` at 0.4 scale).
- **Unlock order: all 4 open at once.** Each node also has a numbered flag 1–4 for the suggested easy-to-hard order, and a bouncing arrow sits over the lowest-numbered planet not yet rescued. Kids get to choose, and the arrow still guides them.
- **Replays:** a rescued planet can be replayed. The quest runs the same way, but it only ends in confetti (the save doesn't change).
- **After a rescue:** the map opens with a Star Bubble (holding the friend) floating from that node along the path to Home (1.5 s), and the ✓ pops onto the node.

## 3. Mini-planets (shared rules)

- **Size:** radius 12–15 m. That's a lap in about 13–16 s at 6 m/s.
- **Budget per planet:** ≤ 25 prop groups, ≤ 80 draw calls, Pip's point light plus one hemisphere light. Repeated small things (flowers, snowflakes, fireflies) use `InstancedMesh` or `Points`.
- **Arrival:** Pip arrives in a Star Bubble pop with the friend standing about 6 m ahead facing Pip, and the friend says 2–3 intro lines.
- **Star Map (Shift):** the sparkle trail goes to whatever `getHintTarget()` returns. Each planet's target is listed below.
- **Finishing:** every quest ends with the shared **Quest Complete flow** (see Build notes).

---

## 4. Puffball Meadow: Bloop (`bloop`), suggested #1

- **Theme:** a sunny candy meadow. Radius **14**. Palette: grass `#B8F2A0`, sky `#1E3A5F`, pink `#FF8FB1`, puff white `#FFF4FA`, gold `#FFD23F`.
- **Props (~18 groups):** a nest (torus + disc, radius 2.5) near the spawn point, 6 round bushes, 4 lollipop trees, 2 grassy mounds (1.5 m tall, jumpable), a little bridge over a stream decal, and instanced flowers.
- **Friend:** **Bloop**, a pink jelly blob (sphere scaled 1 × 0.8 × 1, wobbles), big eyes, and a green leaf-cone hat. Bubbly, worried, talks fast.
  - "Pip! My Puffpups ran away! All FIVE!"
  - "They follow anyone who boops them!"
  - "Bring them back to the nest, please!"
  - "You found everybody! You're a super-star!"
- **Quest: conga line.** 5 **Puffpups** (fuzzy white balls, radius 0.35, tiny eyes) wander slowly (0.5 m/s, within 3 m of their spot). Two are out in the open, one is on top of a mound (you have to jump), one is behind the trees, and one is on the far side of the planet.
  - Touching a Puffpup (within 1.2 m) makes it squeak and join the conga line. Follower *k* walks Pip's breadcrumb trail at 1.1 × *k* m behind Pip.
  - A follower that falls more than 6 m behind hop-teleports to catch up, so jumps never lose anyone.
  - Walking into the nest ring drops everyone in, one hop every 0.3 s on a rising note. Partial trips are fine.
- **Star Map:** points to the nearest wandering Puffpup; once all of them are following, to the nest.
- **Reward:** the Puffpups bounce together in the nest, Bloop triple-bounces, confetti. Bloop: "Can we live with you? Puffpups are pets, so they don't count!"
- **At home: the pond.** Bloop bounces around the pond's edge, with the 5 Puffpups following in a conga line (pets, not population). Line when Pip walks up: "The pond is perfect for jelly-floating!"

## 5. Peekaboo Grove: Peeka (`peeka`), suggested #2

- **Theme:** a twilight mushroom forest with fireflies. Radius **13**. Palette: ground `#3B2A5C`, caps `#5CE1E6` / `#FF4FD8`, stems `#F4EBC1`, firefly `#FFF6C8`, Peeka `#6EC6FF`.
- **Props (~20 groups):** 8 big mushrooms, 4 hollow logs, 3 bushes, 1 giant stump, and firefly `Points` (~150). The 8 hiding spots are next to these props.
- **Friend:** **Peeka**, a small blue teardrop with the biggest eyes in the game and a leaf antenna. When hiding, Peeka covers both eyes with two little hand spheres. Super shy at first and giggly once Peeka warms up.
  - "Oh! Um... hi. Do you... like hide-and-seek?"
  - "Close your eyes! No peeking!"
  - "Eep! You found me!"
  - "You're the best finder EVER. Can I come home with you?"
- **Quest: hide-and-seek, 4 rounds.** Each round, Peeka hides at the next spot in a fixed order (each one farther away than the last). Only the top of Peeka's head and two glowing eyes poke out.
  - **Giggle hints:** a giggle plays every 4 s, panned left or right toward Peeka and louder the closer Pip is (volume = 1 − d / 25).
  - Within 6 m, Peeka's eyes blink brighter.
  - Walking within 1.8 m counts as found: Peeka pops up and says "Eep!". The screen dims for a "1... 2... 3!" count while Peeka moves to the next spot.
- **Star Map:** the trail points the right way but fades out 5 m before the hiding spot, so it's still a search.
- **Reward:** Peeka does a happy spin and a fanfare plays.
- **At home: the mushroom grove** (the tall mushroom). Peeka peeks out from behind the stem every few seconds and ducks back. Line: "Hee hee! You found me again!"

## 6. Jingle Rock: Tootle (`tootle`), suggested #3

- **Theme:** a musical crystal planet. Radius **12**. Palette: ground `#2B2D6B`, stage `#F4EBC1`, pads red `#FF5A5F`, yellow `#FFD23F`, green `#7CFC6B`, blue `#5CE1E6`.
- **Props (~16 groups):** a round stage (cylinder, radius 5, 0.3 m tall) with **4 glowing pads** (2 m wide, in a diamond 3 m from the center), 6 crystal pillars that chime when bumped, 4 drum mushrooms (bounce plus a drum sound), and floating ♪ notes.
- **Friend:** **Tootle**, an orange round alien with a long trumpet nose (a flared cone), floppy ears and a curly antenna. Dramatic, loves to sing.
  - "Oh nooo! I forgot my song! My beautiful song!"
  - "Listen, then hop on the pads in the same order!"
  - "Oops! Let's listen again."
  - "THAT'S MY SONG! Toot toot! You're amazing!"
- **Quest: "Simon says" with music.** Talk to Tootle (E) to start.
  - Each pad plays one note: C5 523 Hz, E5 659, G5 784, C6 1047. There are 3 rounds of 3, 4 and 5 notes, and each round adds to the previous one.
  - Tootle plays the sequence first: the pad lights up with its note for 0.6 s, with a 0.2 s gap between notes.
  - Pip steps on the pads in order. A pad counts when Pip lands or walks onto it; to use the same pad twice, step off and back on.
  - **Wrong pad:** a soft "bwomp" and Tootle replays the same round. After 3 misses in a round, the next correct pad glows faintly (an assist).
- **Star Map:** before the quest, to Tootle. During your turn, to the next correct pad, but only after a mistake in that round. Otherwise a toast says "Listen to Tootle!"
- **Reward:** the whole melody plays as a fanfare with every pad flashing, and Tootle sings along.
- **At home: the crystal arch.** Tootle stands under it and toots a quiet 4-note tune every ~8 s (volume fades with distance), and the arch crystals glow on each note. Line: "Listen! The crystals sing along with me!"

## 7. Chilly Ball: Flurry (`flurry`), suggested #4

- **Theme:** an icy snowball planet that has gone dark. Radius **15**. Palette: snow `#EAF6FF`, ice `#9FD8FF`, sky `#1B3B6F`, unlit beacon `#5A6A80`, lit beacon `#FFB347`, aurora `#7CFC6B` / `#FF4FD8`.
- **Props (~20 groups):** Flurry's igloo (half sphere), **4 beacon lanterns** (post + lamp sphere + cone cap), 3 snowmen, 6 ice spikes (cones), 3 snow drifts (jumpable domes, 1.5 m tall), **2 ice rinks** (flat light-blue discs, radius 4–5), and falling snow `Points`.
- **Friend:** **Flurry**, a fluffy white ball with a long red scarf, a blue nose and mitten hands. Shivers constantly (a position jitter). Upbeat anyway.
  - "B-b-brr! Hi! My beacons went out!"
  - "Your star warmth can light them! Just touch one!"
  - "Careful, the ice is sliiiippery! Wheee!"
  - "I'm toasty! Can I come where it's cozy?"
- **Quest: light the beacons.** Touch each of the 4 beacons to light it. Beacon placement:
  - one near the igloo (easy)
  - one across the big ice rink
  - one on top of a snow drift (needs a jump)
  - one on a tiny island in the middle of the second rink
- **On ice:** Pip slides. Acceleration 4 m/s², slow-down 1.5 m/s², top speed 8 m/s. Turning changes where Pip faces right away, but the slide takes a moment to follow. On snow, Pip moves normally.
- **Each beacon lit:** a warm light pool appears, a chime plays, and nearby snow sparkles.
- **Star Map:** to the nearest unlit beacon.
- **Reward:** with all 4 lit, aurora ribbons appear (3 curved planes with additive vertex colors) and Flurry stops shivering.
- **At home: the swing.** Flurry wanders near the swing (3 m away, so Pip can still use it) and spins happily with the scarf flapping. Line: "I never had a swing before! Wheee!"

---

## 8. Home planet after rescues

- **Population** = 2 (Pip + Zib) + `save.friends.length`. The sign already has `setPopulation()`.
- **First-homecoming celebration:** for each friend in `save.friends` but not in `save.friendsWelcomed`, the first time Pip walks out of the house:
  - the camera frames the sign
  - the number flips up with confetti and a chime
  - caption: "Population: 3! Welcome home, Bloop!"
  - the camera swings to the friend waving at their home spot
  - then the friend is marked as welcomed.
- **Home spots:** Bloop → pond, Peeka → mushroom grove, Tootle → crystal arch, Flurry → swing. Each friend wanders within 3 m of their spot (it uses the existing solids list for collision) with their own idle animation. When Pip comes within 2.5 m, they say their line (10 s cooldown).
- **Finale (all 4 home, plays once):** after a fade, everyone (Zib too) stands in a circle around the **Wish Tree**. Fireworks, a fanfare, each friend hops in turn, and party-hat cones appear on everyone (they keep them). The sign reads **"Population: 6 ♥"**. Caption: "Pip's planet is full of friends!" Then free roam continues.

---

## 9. Build notes (shared pieces)

**Friend ids (stable, lowercase, usable as file names):** `bloop`, `peeka`, `tootle`, `flurry` (and `zib`, which already exists).

**Suggested files:**
- `src/galaxy/house.js`
- `src/galaxy/map.js`
- `src/galaxy/MiniPlanet.js`
- `src/galaxy/friends.js`
- `src/galaxy/planets/{bloop,peeka,tootle,flurry}.js`

**Friend model API (`friends.js`).** `makeFriend(id, { scale = 1 })` returns:
```js
{ id, name, color, group,           // ~1 m tall, ≤ 12 meshes, toon materials
  update(dt),                       // idle bob/wobble + any active animation
  hop(), wave(), spin(),            // one-shot tweens, safe to call repeatedly
  lookAt(worldPos), setMood('happy'|'sad'|'shy'),
  homeIdle(dt),                     // the at-home idle (bounce/peek/toot/scarf-spin)
  line }                            // their at-home line
```
Also export `FRIENDS = { bloop: { name: 'Bloop', planet: 'Puffball Meadow', order: 1, homeSpot: 'pond' }, ... }`. That's the single source of truth for the map, the sign captions and the home spots. The Puffpups come from `makePuffpup()` in the same file.

**MiniPlanet base.** Reuse `ch4/sphere.js`, but its `R = 25` is hard-coded: make the radius a parameter (`walk(dir, t, m, out, R)` or a `createSphere(R)` factory). The base provides the walk/jump/camera, solids, the Star Map trail driven by `getHintTarget()`, the "Press E" prompt and talk helper, arrival in a bubble, and a pause menu with "Back to Galaxy Map". Each planet file only adds its props, its friend and its quest logic (~300–500 lines).

**Quest Complete flow (`completeQuest(id)`):**
1. Freeze input.
2. The friend does `hop()` ×3 then `wave()`, with confetti and a fanfare.
3. Reward caption.
4. A Star Bubble (transparent sphere) wraps the friend and floats up (1.5 s).
5. If `id` isn't already in `save.friends`, push it and save.
6. Fade, then go to the Galaxy Map with `arrivedFrom = id` so the map plays the bubble-to-Home animation.

On a replay, skip step 5.

**Save additions (default them when loading older saves):**
```js
save.friends = []            // rescue order, e.g. ['bloop', 'peeka']
save.friendsWelcomed = []    // sign celebration already shown
save.partyDone = false       // Wish Tree finale shown
save.galaxyNode = 'home'     // where Pip stands on the map
```
The house door opens and the galaxy unlocks when `save.finished` is true. Nothing new is needed for that.

**Performance:**
- Only one scene is loaded at a time: home, house, map or a mini-planet. Dispose its geometry and materials on exit.
- Home-planet additions: 4 friends × ≤ 12 meshes plus 5 Puffpups (~60 small meshes). Merge each friend into ≤ 3 meshes if draw calls get tight.
- Notes and chimes use the existing `Audio.tone` / `noise`. Peeka's giggle panning needs one small engine addition: a `pan` option (a `StereoPannerNode` bus) on `tone` / `noise`. No audio files.
