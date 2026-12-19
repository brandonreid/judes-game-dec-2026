// Chapter registry. Each chapter is lazy-loaded (its own JS chunk).
export const CHAPTERS = [
  { number: 1, title: 'The Great House Escape', sub: "Don't let Mr. Pickles see you!", music: 'sneaky', load: () => import('./ch1-house.js') },
  { number: 2, title: 'Night Parkour to the Moon', sub: 'Climb all the way up!', music: 'night', load: () => import('./ch2-parkour.js') },
  { number: 3, title: 'UFO Chase', sub: 'Catch that alien!', music: 'chase', load: () => import('./ch3-chase.js') },
  { number: 4, title: 'Home Sweet Planet', sub: 'Welcome home, Pip.', music: 'home', load: () => import('./ch4-planet.js') },
];

// Extra scenes outside the chapter list (post-game galaxy). Loaded with game.loadScene(id, params).
// `chapter` = which chapter they belong to (HUD / stardust bookkeeping). title/sub/music like chapters.
// Dev shortcut: ?scene=<id> (marks the story finished so the post-game is unlocked).
export const SCENES = {
  galaxy: { chapter: 4, kicker: '', title: 'The Star Map', sub: 'Pick a planet!', music: 'title', titleHold: 1.6, load: () => import('./galaxy/GalaxyMap.js') },
  'planet-bloop':  { chapter: 4, kicker: 'Planet', title: 'Puffball Meadow', sub: "Help Bloop find the Puffpups!", music: 'home', titleHold: 1.8, load: () => import('./planets/bloop.js') },
  'planet-peeka':  { chapter: 4, kicker: 'Planet', title: 'Peekaboo Grove', sub: 'Someone shy lives here...', music: 'sneaky', titleHold: 1.8, load: () => import('./planets/peeka.js') },
  'planet-tootle': { chapter: 4, kicker: 'Planet', title: 'Jingle Rock', sub: 'Help Tootle remember the song!', music: 'night', titleHold: 1.8, load: () => import('./planets/tootle.js') },
  'planet-flurry': { chapter: 4, kicker: 'Planet', title: 'Chilly Ball', sub: 'Light up the beacons!', music: 'title', titleHold: 1.8, load: () => import('./planets/flurry.js') },
  'sphere-test': { chapter: 4, kicker: 'Test', title: 'Sphere Kit Test', sub: '', music: 'home', titleHold: 1, load: () => import('./planets/_example.js') },
};
