// Chapter registry. Each chapter is lazy-loaded (its own JS chunk).
export const CHAPTERS = [
  { number: 1, title: 'The Great House Escape', sub: "Don't let Mr. Pickles see you!", music: 'sneaky', load: () => import('./ch1-house.js') },
  { number: 2, title: 'Night Parkour to the Moon', sub: 'Climb all the way up!', music: 'night', load: () => import('./ch2-parkour.js') },
  { number: 3, title: 'UFO Chase', sub: 'Catch that alien!', music: 'chase', load: () => import('./ch3-chase.js') },
  { number: 4, title: 'Home Sweet Planet', sub: 'Welcome home, Pip.', music: 'home', load: () => import('./ch4-planet.js') },
];
