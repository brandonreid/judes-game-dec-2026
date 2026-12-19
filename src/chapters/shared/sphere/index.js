// =====================================================================================================
//  TINY-PLANET KIT  (src/chapters/shared/sphere/)  —  README
// =====================================================================================================
// Everything a post-game quest planet needs, with Chapter 4's proven walking-on-a-ball feel.
// Start by copying src/chapters/planets/_example.js (load it with ?scene=sphere-test&debug).
//
// ---- A planet in 20 lines -------------------------------------------------------------------------
//   import { MiniPlanet, PIP, dirLL } from '../shared/sphere/index.js';
//   import { makeFriend } from '../shared/friends/bloop.js';
//
//   export default class BloopPlanet extends MiniPlanet {
//     static planet = { name: 'Puffball Meadow', friendId: 'bloop', radius: 14,
//       ground: { colors: [0xb8f2a0, 0x8fd88a, 0xe6ffd0] }, sky: { top: 0x1e3a5f, horizon: 0xff8fb1 } };
//     build() {
//       const W = this.world, home = this.spawn.dir;
//       this.addTree(dirLL(10, 40), { kind: 'puff' });
//       this.addBouncePad(W.along(home, 90, 6));
//       this.friend = this.addNPC(makeFriend(), { dir: W.walk(home, this.spawn.fwd, 6), heading: 0 }).wander(home, 2);
//       this.addPrompt({ at: this.friend, text: 'Press E to talk', onPress: () => this.say([this.FRIEND('Hi!')]) });
//       for (const d of [dirLL(-20, 90), dirLL(60, 200)]) this.addPickup(d, { onCollect: () => this.got() });
//     }
//     onArrive() { this.say([this.FRIEND('Pip! Help!'), PIP('On my way!')]); }
//     objective() { return this.nearestPickup(); }
//     got() { if (!this.pickupsLeft().length) this.questComplete('bloop', { lines: [this.FRIEND('Yay!')] }); }
//   }
//   + register it in src/chapters/index.js SCENES: 'planet-bloop': { chapter: 4, title: ..., load: () => import('./planets/bloop.js') }
//
// ---- MiniPlanet (MiniPlanet.js) — extends Chapter ------------------------------------------------
//   static planet = { name, friendId, friendName?, friendColor?, radius = 14,
//                     ground: { colors: [base, dark, highlight], variation, noiseScale, tufts, tuftColors },
//                     sky: { top, horizon, bottom }, stars, light: { sky, ground, hemi, sun, sunIntensity },
//                     spawn: { lat, lon, heading }, keysHint }
//   Hooks: build() · onArrive() · onUpdate(dt) · objective() -> Vector3|null · debugComplete()
//   Fields: this.world (SphereWorld) · this.player (SpherePlayer) · this.body (Pip's SphereBody)
//           this.pip (StarHero) · this.cam (ChaseCam) · this.trail (StarMapTrail) · this.dust (Stardust)
//           this.spawn { dir, fwd } · this.mode ('intro'|'play'|'cutscene'|'outro') · this.control
//           this.FRIEND(text) caption speaker for the planet's friend · this.R (radius) · this.mats
//   Build (inside build()): setSpawn(dir, heading) · addSolid(opts) · addHill(dir, rad, H)
//           bake(partsGroup, dir, heading, lift?) · addTree(dir, { kind: 'cone'|'puff', scale })
//           addRock(dir, { size }) · addCrystal(dir) · addLantern(dir) · addMushroom(dir, {...}) (stand on it)
//           addBouncePad(dir, { speed = 18 }) · addNPC(model, opts) -> SurfaceNPC
//           addPickup(dir, { lift, color, model, tag, onCollect }) · this.dust.add(world.point(dir, 0.8))
//   Play:   addPrompt({ at, text, radius, when, onPress }) / removePrompt(p) · say(lines) · speaker(name, color)
//           setCounter(n, total, { label, color, icon }) / clearCounter() · chime(n) · fireworks(on, around)
//           pickupsLeft(tag) · nearestPickup(tag) · cam.focus(point) / cam.release()
//           questComplete(friendId, { npc = this.friend, lines, rescue = true })
//              celebration -> game.rescueFriend(id) (skipped when rescue: false) -> friend floats up in a
//              Star Bubble, Pip flies off -> game.loadScene('galaxy', { from: sceneId, rescued: id, isNew })
//   ?debug keys: P = debugComplete() · T = teleport next to objective()
//   Budget: everything you bake() (trees, rocks, crystals, your own part() groups) costs 2 draw calls
//   total. Live things (NPCs, pickups ~3 each, bounce pads 1-2 each) cost more; stay under ~80.
//
// ---- Building blocks (use them directly if you need something MiniPlanet doesn't do) ------------
//   math.js     Sphere(radius): walk/along/dist/point/placeOn + dirLL, tangentOf, projectTangent,
//               frameQuat, headingTangent, towards, angDist, slerpDir
//   world.js    SphereWorld (Sphere + solids: addSolid/addHill/groundAt/collide/blocked/freeSpotNear/
//               hillHeight/camBlocked), SphereBody (up, fwd, h, vh, speed, grounded; move/turn/physics)
//   player.js   SpherePlayer (Chapter 4 controls + Pip visuals), TUNING
//   camera.js   ChaseCam (chase / focus(point) / release / setPose)
//   npc.js      SurfaceNPC (idle / wander / follow / goTo / hop / wave / hold / poof)
//   starmap.js  StarMapTrail (Shift sparkle stream)
//   props.js    part-builders (coneTreeParts, puffTreeParts, rockParts, crystalParts, lanternParts,
//               mushroomParts, gemParts), buildGroundGeometry, makePlanetSky, makeStarBubble
//   bake.js     part, Baker, bakeGroup, colored (merge primitives into one mesh)
//
// ---- Friend model contract (src/chapters/shared/friends/<id>.js) --------------------------------
//   export function makeFriend({ scale = 1 } = {}) {
//     return { group,                         // THREE.Group, origin = feet on the ground, facing +Z, ~1 m tall
//              update(dt, { walking, speed }),// idle + walk animation (SurfaceNPC calls it every frame)
//              hop(), wave(),                 // one-shot animations, safe to call any time
//              ...extras };                   // setSad/setHappy/spin etc. are fine, the kit ignores them
//   }
//   Keep it to <= 12 meshes with toon() materials (or bake parts with bakeGroup()). Don't edit shared
//   cached materials (toon(color) is cached and shared by every chapter); make new ones instead.
//   SurfaceNPC moves the group (position + quaternion); animate a child of it, never the group itself.
//
// ---- Rules of thumb --------------------------------------------------------------------------------
//   * Positions on the planet are unit dirs. Get them with dirLL(lat, lon) for layout, then
//     world.along(dir, headingDeg, meters) / world.walk(dir, tangent, meters) to place things relative.
//   * World points (for pickups, objective(), particles) = world.point(dir, liftMeters).
//   * Use this.wait(s) / this.say() in async sequences (they stop after dispose). Check this.alive.
//   * Set this.mode = 'cutscene' to freeze Pip for a scripted moment; back to 'play' after.
export { MiniPlanet, PIP, speaker } from './MiniPlanet.js';
export { Sphere, dirLL, tangentOf, projectTangent, frameQuat, headingTangent, towards, angDist, slerpDir, D2R } from './math.js';
export { SphereWorld, SphereBody, topAt, STEP, GRAVITY } from './world.js';
export { SpherePlayer, TUNING } from './player.js';
export { ChaseCam } from './camera.js';
export { SurfaceNPC } from './npc.js';
export { StarMapTrail } from './starmap.js';
export {
  coneTreeParts, puffTreeParts, rockParts, crystalParts, lanternParts, mushroomParts, gemParts,
  buildGroundGeometry, makePlanetSky, makeStarBubble,
} from './props.js';
export { part, Baker, bakeGroup, colored } from './bake.js';
