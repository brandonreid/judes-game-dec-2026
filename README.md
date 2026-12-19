# ⭐ STAR ESCAPE: Pip's Way Home

A browser game designed by **Jude** (age 9) and built with his dad (and a team of Claude agents).

Pip is a little star who gets knocked out of the sky by a UFO. Sneak out of Mr. Pickles' house,
parkour up to the Moon, get blown into space to chase the UFO, and find your way home.

| Chapter | What you do |
|---|---|
| 1. The Great House Escape | Sneak past Mr. Pickles and Sweepy the robot vacuum. Hold **Shift** to dim your glow. |
| 2. Night Parkour to the Moon | Jump, double-jump, and glide up rooftops and clouds to the Moon. |
| 3. UFO Chase | Fly through space, dodge planets, hit the Zoomie Dwarf Planets to boost! Catch a shooting star for a Star Shield. |
| 4. Home Sweet Planet | Explore your own tiny planet, find the Glow Seeds and the secrets. |

**After the ending: Galaxy Friends.** Your front door starts glowing. Go inside, hop in the fireplace, and blast
up the chimney to the **Star Map**. Visit four tiny planets, help a new friend on each, and they move to your planet
(watch the Population sign go up!). Get all four home for a party.

| Planet | Friend | Quest |
|---|---|---|
| Puffball Meadow | Bloop | Boop 5 runaway Puffpups into a conga line and lead them back to the nest |
| Peekaboo Grove | Peeka | Hide-and-seek: follow the giggles (headphones help!) |
| Jingle Rock | Tootle | Copy Tootle's song by stepping on the glowing pads |
| Chilly Ball | Flurry | Slide across the ice and light the 4 beacons |

**Controls:** WASD / arrows move · Space jump / double jump (or barrel roll in space) · Shift star power · E interact & next line of talking · mouse looks around (click the game) · Esc pause.

**Controller (PS5 DualSense, Xbox, etc.):** left stick move · right stick look · ✕ jump / barrel roll · R2, L2, R1 or L1 star power ·
▢ / △ / ○ use & skip captions · Options pause. In menus: D-pad or stick to choose, ✕ to pick, ○ to go back. It rumbles on bumps!
Plug it in (or pair over Bluetooth) and press any button; works in Chrome, Edge, Brave, Firefox and Safari.

## Run it locally

```bash
npm install
npm run dev        # open http://localhost:5173
```

Handy URL options: `?chapter=3` jumps straight to a chapter (unlocks all), `?debug` shows FPS and enables cheat keys
(P = skip to the end of the chapter, number keys = warp to checkpoints).

## Publish on GitHub Pages

1. Create a GitHub repo and push this folder to its `main` branch.
2. In the repo: **Settings → Pages → Source: GitHub Actions**.
3. Every push to `main` builds and deploys automatically (see `.github/workflows/deploy.yml`).
   The game appears at `https://<your-user>.github.io/<repo-name>/`.

No server needed: it's a static site. All the art is made from code (Three.js shapes) and all sounds are synthesized live
with the Web Audio API, so there are no asset files at all.

## How it's built

- `src/engine/`: shared engine (renderer + bloom, input, synth audio, UI captions/HUD, Pip the hero, platformer controller, stardust)
- `src/chapters/`: one module per chapter, lazy-loaded
- `docs/GAME_DESIGN.md`: the design doc
- `scripts/playtest.mjs`: headless playtest robot (screenshots + FPS + console errors)
