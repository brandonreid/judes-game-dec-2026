// Placeholder friend for the example planet: Zib, recolored. Shows the friend-model contract the
// real friends follow (src/chapters/shared/friends/<id>.js):
//   makeFriend({ scale }) -> { group, update(dt, { walking, speed }), hop(), wave() }
//   group origin = feet, facing +Z, ~0.9 m tall.
import { PALETTE, toon } from '../../../engine/fx.js';
import { makeZib } from '../../shared/Zib.js';

export function makeFriend({ scale = 1, color = PALETTE.stardust } = {}) {
  const zib = makeZib({ scale });
  // Zib's green is a shared cached material: swap it per mesh instead of editing it.
  const green = toon(PALETTE.alien), mine = toon(color);
  zib.group.traverse((o) => {
    if (!o.material) return;
    if (o.material === green) o.material = mine;
    else if (o.isSprite) o.material.color.set(color);
    else if (o.material.toneMapped === false) o.material.color.set(color).multiplyScalar(2.2); // antenna ball
  });
  return { group: zib.group, update: zib.update, hop: zib.hop, wave: zib.wave, setSad: zib.setSad };
}
