# STAR ESCAPE: Pip's Way Home — Game Design Doc

*Original idea by Jude. Designed for 9-year-olds and their friends. Target: 10–15 min first playthrough.*

## The story (one paragraph)

**Pip** is a little star who was napping in the night sky when **Zib**, a small green alien in a wobbly UFO, zoomed past and slurped up Pip's glowing **Star Map** with a tractor beam. The bump knocked Pip out of the sky, down a chimney, and into the house of **Mr. Pickles**, a pajama-wearing night owl who collects shiny things in jars. If he spots Pip, it's into the Jar of Shiny Things! Pip sneaks out, climbs the rooftops and clouds up to the friendly **Moon**, who takes a huge breath and *blows* Pip into outer space to chase the UFO. When Pip catches Zib, it turns out Zib only stole the map because Zib is lost and has no home. Pip says: "Come live on MY planet!" Together they fly home, and the map lights up Pip's little planet.

## Feel pillars

1. **Pip is the brightest, cutest thing on screen.** Every scene is dark-ish and cool-colored so the gold, glowing hero pops. Pip squashes, stretches and leaves sparkles.
2. **Fail fast, retry instantly.** Getting caught or falling = a funny "boing" and you're back at a nearby checkpoint in under 1.5 s. Never a game over.
3. **Every press pops.** Each jump, pickup and bump has a sound, particles and a little squash.
4. **Each chapter is a new toy, the controls stay the same.** Sneak, climb, fly, explore, all with WASD + Space + Shift + E.

## Shared controls

| Key | Everywhere | Ch1 Sneak | Ch2 Parkour | Ch3 Chase | Ch4 Planet |
|---|---|---|---|---|---|
| WASD / Arrows | Move | Move (camera-relative) | Move (camera-relative) | Steer up/down/left/right | Walk fwd/back, A/D turn |
| Space | Main action | Little hop (just for fun) | Jump / double jump / hold to glide | Barrel roll dodge | Jump |
| Shift (hold) | Star power | **Dim glow** (sneak) | — | — | **Star Map** (sparkle trail to the nearest seed) |
| E / Enter | Interact / skip caption | — | — | — | Use swing, telescope |
| Mouse | Camera (click to lock) | Not used (fixed camera) | Orbit camera | Not used | Turn (optional) |
| Esc | Pause menu | | | | |

## Shared systems

- **Title screen:** big game title, Pip bobbing and glowing, "Press SPACE to play" and a **Chapter Select** button.
- **Chapter Select:** 4 big cards (number, name, Pip icon). A chapter unlocks when you reach it. Each card shows the stardust you've collected there ("23/30 ✦"). Dev shortcut: `?chapter=N` in the URL jumps straight to chapter N with all chapters unlocked.
- **Save (localStorage, one key):** `{ unlocked: 1-4, stardust: {1:n,2:n,3:n,4:n}, secrets: [...], finished: bool }`.
- **Chapter title card:** black screen, "Chapter 2" small, then the name big ("Night Parkour to the Moon"), held 2.5 s, then fade in.
- **Captions/dialogue:** box at the bottom center, rounded, ≥32 px font, at most ~12 words a line. The speaker's name is shown in their color (Pip gold, Zib green, Moon cream, Mr. Pickles orange). Each line auto-advances after 3 s; E/Enter/Space skips. Gameplay keeps running during captions unless it's a cutscene.
- **HUD (as little as possible):** top-left chapter name; top-right stardust counter `✦ 12`; one chapter widget (see each chapter); bottom-center control hints that fade after 10 s or once used.
- **Pause (Esc):** Resume, Back to Checkpoint, Chapter Select, Sound On/Off.
- **Stardust:** small cyan sparkles in every chapter, a light optional collectible (~30 per chapter). Pickup: "ting" with the pitch rising on streaks.
- **Hero model (shared, build once):** Pip is a 5-point star made from an extruded star shape (0.6 m across), emissive gold, two black oval eyes, tiny cheeks, a point light (Ch2–4) plus an additive glow sprite. Same `makePip()` in all chapters.
- **Rendering budget:** `MeshToonMaterial` with a 3-step gradient made in code; one bloom pass at half resolution (strength ~0.8, threshold ~0.7) with a "Fancy Glow" toggle; no real-time shadows, but a dark blob-shadow disc under Pip (needed for platforming); `InstancedMesh` for stardust, flowers and asteroids; a `Points` starfield sky (~2,000 points); < 200 draw calls.

## Color palette

| Role | Hex | Role | Hex |
|---|---|---|---|
| Night sky (background) | `#0B1033` | Pip gold | `#FFD23F` |
| Deep indigo (shadows, far objects) | `#1B1F5E` | Pip glow core / white-hot | `#FFF6C8` |
| Twilight purple | `#4B2A7B` | Stardust cyan | `#5CE1E6` |
| House walls (night-blue) | `#2E3A6B` | Lamp / flashlight warm | `#FFB347` |
| Wood / furniture | `#8B5A3C` | Vision cone (safe → alert) | `#FFE066` → `#FF5A5F` |
| Night grass | `#2D6A4F` | Cloud lavender | `#A9B8FF` |
| Moon cream | `#F4EBC1` | Moon shadow / craters | `#C9B98A` |
| Alien / UFO green | `#7CFC6B` | UFO silver | `#B8C4D6` |
| Dwarf planet boost magenta | `#FF4FD8` | Bounce pink | `#FF8FB1` |
| Planets: orange / teal / violet | `#FF8C42` `#4ECDC4` `#9B5DE5` | Home planet grass (dawn) | `#7BE07B` |
| UI text / outline | `#FFFFFF` / `#0B1033` | Mr. Pickles pajamas | `#FF9F45` + `#FFFFFF` stripes |

---

## Chapter 1 — The Great House Escape (stealth, ~3 min)

**Goal:** Get from the fireplace to the cat flap in the front door without Mr. Pickles (or his robot vacuum) seeing you.

**Camera:** a fixed high 3/4 follow camera (about 9 m up, 7 m back, 55° down) that smoothly follows Pip. There is **no ceiling**, and walls are drawn **1.5 m tall** (a dollhouse cutaway) so you can always see Pip and every vision cone. No mouse needed.

**Scale & layout** (house is 30 × 12 m on XZ; rooms run along +X; Pip is 0.6 m, Mr. Pickles 1.8 m, so the furniture feels huge):
- **Living room (x 0–10):** start in the fireplace (west wall, z 6) with a puff of ash. Mr. Pickles sits in an armchair at (7, 9) facing −Z toward a glowing TV. His head sweeps ±60° (6 s cycle) and his cone covers the middle of the room. A couch (you can hide under it), a floor lamp that makes a lit **lamp pool** (r 2 m), and a rug. The exit door is in the east wall at z 9.5–12, *behind* his chair. **Checkpoint 1** is at that door.
- **Kitchen (x 10–20):** caption: "Mr. Pickles: *Midnight snack time!*" The armchair is now empty and he patrols with a **flashlight** around a central island (x 14–16, z 4–8), clockwise at 1.6 m/s. He pauses 1.5 s at each corner and scans ±45°. At the fridge corner he opens the fridge for 3 s, which makes a lamp pool. Hiding spots: under the table, behind the trash can, in an open low cupboard. **Checkpoint 2** is at the hallway door.
- **Hallway (x 20–30):** **Sweepy**, a robot vacuum (disc, red eye), slides back and forth across the hall at 1.2 m/s with a small cone (3 m, 90°). Coat rack, umbrella stand, and a pair of boots you can hide in. Mr. Pickles occasionally peeks in from the kitchen doorway (a static cone, 4 s on, 6 s off). The **cat flap** is at (30, 6).

**Pip tuning:** bright speed 5 m/s; **dimmed (hold Shift) 2.5 m/s**. When dimmed, Pip's glow shrinks, the emissive drops, and Pip shrinks 10%. Hop: 0.8 m, cosmetic only.

**Detection (all watchers use one `Watcher` class):** a watcher can see Pip when Pip is inside its cone angle AND within range AND not in a hiding spot AND the 2D line on the floor isn't blocked by a "blocker" rectangle (walls, island, couch).
- Mr. Pickles: 70° cone, range 8 m. **If Pip is dimmed, the range is 45% (3.6 m)**, unless Pip stands in a lamp pool, where the full range applies.
- Sweepy: sees only *bright* Pip.
- Cones are drawn as flat translucent fans on the floor (`#FFE066` at 30% opacity) that blend to red as suspicion rises.
- **Suspicion meter:** fills in 0.8 s (bright) or 1.4 s (dim) and drains at 0.5/s. A "?" appears over the watcher's head above 0, a "!" at full. While suspicious, the watcher stops and stares.

**Caught:** "Ooh! Something SHINY!" There's a white flash, Pip squirts out of his hands with a "boing", and after a 0.6 s fade Pip is back at the last checkpoint with watchers reset to their start. **Assist:** after 3 catches in the same room, the watcher gets "sleepy" (yawn caption, ranges −25%).

**Win/hand-off:** Pip squishes through the cat flap with a big squash-stretch. Outside: Pip looks up and the camera tilts to the Moon, with a tiny UFO zipping past it. Pip: "My map! It's up there!" Fade to Chapter 2.

**HUD widget:** an eye icon that's closed (hidden), half-open (dim) or open (bright).
**Stardust:** 25, some placed to tempt you into risky spots.

---

## Chapter 2 — Night Parkour to the Moon (platformer, ~4 min)

**Goal:** Climb from the backyard up through rooftops and clouds to the Moon.

**Camera:** third-person orbit. Click to lock the pointer; the mouse orbits (pitch −10° to 60°), at 7 m distance, and gently drifts behind Pip when the mouse is idle. Movement is camera-relative. No camera collision is needed (the level is open air).

**Pip tuning:** run 7 m/s (accelerates in 0.1 s); gravity 22 m/s²; jump 9 m/s (≈1.8 m high); **double jump** 8 m/s with a sparkle burst; **glide** (hold Space while falling) caps fall speed at 2.5 m/s; air control 80%; coyote time 0.12 s; jump buffer 0.12 s. A single jump crosses about 5.5 m, a double jump about 9 m. **Design gaps ≤ 4 m (single) and ≤ 7 m (double).** No platform is smaller than 2 × 2 m.

**Collision:** Pip is a sphere (r 0.35) against axis-aligned boxes only. Every platform is a box collider, even round-looking clouds and roofs (draw a sloped roof on top of a flat box). Platforms come from one data array `{pos, size, type}`.

**Layout:** the route runs generally toward +Z and up, and the **Moon is always in view ahead** (center (0, 100, 200), radius 20). Its face watches Pip: the pupils track Pip, and it smiles and shouts encouragement at checkpoints.
- **A. Backyard (z 0–30, y 0–6):** grass, fence (1.5 m), trash cans, a **backyard trampoline** (launch 14 m/s), shed roof. Teaches jump and double jump. CP A at the start.
- **B. Rooftops (z 30–80, y 4–18):** 4 house roofs at rising heights, chimneys as stepping pillars, a clothesline (a thin box) to walk across, and a big tree with branch platforms spiraling up. **CP B** is on a TV antenna.
- **C. Cloud Steps (z 80–140, y 18–55):** lavender clouds. Types: normal; **bounce** (pink, launch 16 m/s); **moving** (2 m/s, 6 m travel); **puff** (wobbles, vanishes 1 s after you land, and comes back 3 s later). A trail of stardust shows the path. **CP C** is on a lantern.
- **D. Sleepy Star Bridge (z 140–180, y 55–85):** stepping stones that are small sleeping stars. They wake up and glow when you land on them (cute and helps you see where you've been). Two slow-rotating bar platforms. **CP D** is halfway. The last pink super-bounce cloud (launch 22 m/s) throws Pip onto the **Moon's chin ledge** (8 × 8 m at y ≈ 82).

**Fail:** falling below (current checkpoint y − 12) gives a soft "poof" and Pip reappears at that checkpoint in < 1 s. Section A has a ground floor, so you can't fail there.

**Win/hand-off (cutscene, ~10 s):** Moon: "A UFO took your map? I saw it zoom that way! Hold on tight..." The Moon's cheeks puff up (scale 1.4) and it **BLOWS**: a wind particle cone, screen shake, and Pip tumbles away into the stars. Hard cut to Chapter 3.

**HUD widget:** a vertical progress bar from house to Moon.
**Stardust:** 30.

---

## Chapter 3 — UFO Chase (auto-flying runner, ~2.5 min)

**Goal:** Catch Zib's UFO before it gets away, dodging planets and asteroids. Fly through **Zoomie Dwarf Planets** (Jude's idea!) to boost and catch up.

**Setup (cheap):** Pip stays near the origin. The world moves toward Pip along +Z at the current speed; objects come from a **pool of about 40** and are recycled once they pass the camera. Starfield streaks (stretched points) sell the speed.

**Camera:** behind and slightly above Pip (4 m back, 1.5 m up), lagging a little behind steering. FOV goes 70° → 85° while boosting.

**Pip tuning:** forward speed 40 m/s, **boosted 64 m/s for 3 s**. Steering moves Pip at 12 m/s inside a box of x ±8, y ±5, with Pip banking up to 30° and soft edges. **Space = barrel roll:** 0.5 s of dodge (pass through obstacles), 1.5 s cooldown.

**The Gap:** a meter from **100 (far) to 0 (caught)**. The UFO hovers visibly ahead at z = −(20 + 1.2 × gap) m, so it gets bigger as you close in.
- Flying cleanly closes 0.6 per second.
- **Dwarf planet ring:** −8 plus the boost. A small magenta planet with a big glowing ring (3 m hole radius). Fly through the hole: WHOOSH, flash, speed lines. One spawns every 8–10 s.
- Stardust: −0.5 each.
- **Bump an obstacle:** +6, 1 s wobble, screen shake, the obstacle shatters into chunks. No lives, no game over.
- Gap never goes above 100. **Safety net:** after 3:00, Zib's UFO "runs out of gas" (sputter puffs) and the gap shrinks 3/s.

**Phases (by elapsed time):**
1. **0–35 s, Warm-up:** sparse tumbling asteroids (flat-shaded icosahedrons, r 1–2.5). Caption: "Zib: *Nyeh nyeh! Can't catch me!*"
2. **35–80 s, Planet Alley:** big ringed planets (r 6–12) placed half-in the flight box so you swerve around them; comets cross sideways.
3. **80 s on, Junk Storm:** the UFO drops **space junk** (spinning boxes, socks and a toaster made of primitives, telegraphed by flashing as it falls). Denser asteroids, more dwarf planets.

**Win/hand-off (cutscene):** at gap 0, Pip catches the UFO's tow beam. The UFO stops and its hatch opens. Zib (small green alien, big eyes, antenna with a glowing ball) sniffles: "I'm sorry... I'm lost. I just wanted to find a home." Pip: "You can come live on MY planet!" The Star Map floats back to Pip and shines a beam into the distance. Pip and the UFO fly off together. Fade to Chapter 4.

**HUD widget:** a horizontal chase bar with a Pip icon sliding toward a UFO icon.
**Stardust:** about 40 in arcs.

---

## Chapter 4 — Home Sweet Planet (free-roam, no fail, 3–5 min)

**Goal:** Explore Pip's tiny planet and find the **5 Glow Seeds** to wake it up. Find secrets. Enjoy the ending.

**Planet choice: a real tiny sphere (radius 25 m).** *Why:* walking all the way around a little world is the "wow" payoff of Jude's "your own planet", and it's actually cheap without a physics engine. Pip's state is just a surface direction and a heading. "Up" is the normal from the planet's center, gravity points to the center, and every prop is placed by spherical coordinates. Collisions are simple angular-distance checks against prop radii. There are no edges to fall off and no terrain heightmap. One lap takes about 26 s.

**Controls/camera:** W/S walk at 6 m/s; A/D turn at 150°/s; the mouse also turns if locked. Jump 8 m/s, gravity 20. Chase camera 6 m behind and 3 m above *in Pip's local frame*, with up = surface normal, smoothed.

**On the surface (each prop is a few primitives):** Pip's dome house, Zib's parked UFO, a pond (a walkable blue disc; splash particles), 6 cone trees, the tall **Wish Tree**, a mushroom grove with 3 **bounce mushrooms** (launch 18 m/s), a crystal arch, a swing, a telescope, and about 200 instanced flowers that start closed and grey-ish.

**Glow Seeds (5):** at the pond, behind the house, under the crystal arch, on top of the tallest mushroom (bounce to reach it), and at the telescope hill. Each pickup: chime, flowers bloom in a 10 m circle around it, and the sky shifts one step from night navy toward dawn purple-pink. **Shift = Star Map:** sparkles stream from Pip toward the nearest seed (no getting lost). **Zib** follows Pip (lerps 2 m behind, hops) and says hints ("I saw something shiny by the pond!").

**Secrets (3, saved):** (1) a **crown** floating above the Wish Tree. Reach it via a bounce mushroom; Pip wears it in every chapter from then on. (2) The **telescope** (E): the camera zooms to a far-off Earth window with a tiny Mr. Pickles: "Mr. Pickles is still looking for shiny things!" (3) The **swing** (E): Pip swings, "Wheee!"

**Ending (all 5 seeds):** every flower blooms, fireworks (particle bursts) go off, and the camera pulls back to show the whole glowing planet with the Moon winking in the distance. Pip: "Welcome home, Zib." Text: **THE END — A game by Jude** (+ "and Dad"). Then "Keep exploring!" and free-roam resumes; Esc goes to the menu. Save `finished: true`, which adds a gold star to the title screen.

**HUD widget:** `Seeds 2/5`.
**Stardust:** 30 (just for fun).

---

## Juice list (cheap, high impact)

- **Squash & stretch:** Pip squashes on landing (scale y 0.7 → 1, 0.15 s), stretches on jumps and on the cat-flap squeeze.
- **Pip's idle:** slow spin plus a bob, and a blink every 3–5 s.
- **Sparkle trail:** a ribbon or fading particle trail behind Pip (longest in Ch3).
- **Particles:** stardust "pop" ring on pickup; dust puff on landing; ash puff in the fireplace; cloud puffs; asteroid shatter; fireworks. One shared pooled particle system.
- **Screen shake:** short and small (bump, Moon blow, caught). Max 0.3 s.
- **Hit-stop:** freeze for 60 ms when caught or bumped.
- **Speed feel (Ch3):** FOV kick, streaking stars, whoosh on boost.
- **Faces:** the Moon's pupils follow Pip; Mr. Pickles' "?" and "!" pop with a bounce; Zib's antenna wobbles.
- **Sound cues (WebAudio synth):** jump bloop (rising sine), double-jump twinkle (two-note arpeggio), landing thud (low noise burst), stardust ting (pitch climbs with streaks), suspicion rising tone, caught "boing", checkpoint chime, boost whoosh (filtered noise sweep), bump crunch, seed chord.
- **Music loops (one per chapter):** Ch1 tiptoe pizzicato; Ch2 bouncy major arpeggios; Ch3 driving bass and fast arps; Ch4 soft pads. Music ducks during captions.

## Out of scope (do not build)

Multiplayer, leaderboards, online anything; mobile/touch/gamepad; imported models, textures or audio files; real physics engine; enemy pathfinding/AI beyond fixed patrols; Mr. Pickles chasing you; voice acting; cutscene animation beyond simple tweens and captions; a combat system or health/lives; inventory, shops or upgrades beyond the crown; procedural/infinite levels (Ch3 runs a fixed spawn timeline); terrain heightmaps; dynamic shadows; settings beyond sound and the glow toggle; accounts and cloud saves.

## Integration notes for chapter developers

Each chapter is a self-contained module that owns its scene, builds its level from a data array, and uses the shared engine (`src/engine/`: `Input` with `Shift`/`Jump`/`Action` aliases, `UI` captions/HUD/fades, `Audio` sfx/music), plus shared `makePip()`, the palette constants and the particle pool. The chapter calls the engine's "complete" hook at its hand-off moment and must free its geometry and materials on exit. The tech lead's architecture doc is the final word on the exact interface.

---

## Design review notes

I wrote a first draft, playtested it on paper twice (as a 9-year-old and as an engineer), then revised it.

**As a 9-year-old playtester:**
- *"I keep getting caught and it's not fair."* → Added a suspicion meter (a "?" warning before "!"), 3 checkpoints in a 3-room house, respawn under 1.5 s, and a hidden "sleepy" assist after 3 catches.
- *"Why don't I just hold Shift the whole time?"* → Dimming now halves your speed, lamp pools cancel it, and stardust sits in risky spots. Sweepy (sees only bright Pip) re-teaches the trade-off.
- *"Falling all the way down is the worst."* → Checkpoints about every 15–20 m of height, a kill plane only 12 m under the checkpoint, double jump plus glide, and no platform smaller than 2 × 2 m.
- *"Where do I go?"* → The Moon is always in front of you in Ch2 and talks to you. Stardust trails mark paths. In Ch4 the recovered **Star Map** (Shift) points to the seeds, so the stolen item becomes a tool.
- *"Crashing in space should be fun, not losing."* → Ch3 has no lives: bumps just widen the gap, and the UFO runs out of gas after 3:00 so everyone catches Zib.
- *"Why is the alien bad?"* → Zib is lonely, not evil. The chase ends with a new friend who follows you around your planet, which gives Ch4 heart.
- *"The planet chapter is boring if there's nothing to do."* → Added 5 seeds that visibly change the world, 3 secrets, a crown that carries over to replays, and a real ending screen with Jude's name.

**As an engineer (budget ~600–1000 lines per chapter):**
- A free orbit camera indoors would need wall-collision and occlusion fixes. → Ch1 uses a fixed 3/4 camera with a cutaway house (no ceiling, low walls). Line of sight is a 2D segment-vs-rectangle test.
- Mr. Pickles investigating or chasing means pathfinding. → Cut. Watchers only follow fixed loops, pause and stare. Ch1 runs two Mr. Pickles instances, one active at a time.
- Rounded platforms need complex collision. → Everything in Ch2 is a box collider; round shapes are only visuals.
- An endless world in Ch3 risks float drift and garbage-collection stutter. → Pip stays at the origin, a pool of about 40 objects is recycled, and spawning follows a fixed timeline.
- Walking on a sphere sounded risky. → Kept, because it's the payoff. But no physics: Pip is a direction plus a heading, props use spherical coordinates, and collisions are angular distance checks. Fallback if it slips: a flat round island with the same props.
- Bloom on a laptop at full resolution costs too much. → Half-resolution bloom with a toggle, no shadow maps (blob shadow instead), instancing for repeated things, a shared Pip model and particle pool so the 4 developers don't build them 4 times.
- Cutscenes. → Done as captions plus a few tweens (Moon cheek puff, UFO stop, camera pull-back). No animation system.
