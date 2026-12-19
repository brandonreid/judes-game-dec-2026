// The four alien friends from the post-game galaxy (docs/GALAXY_DESIGN.md).
// One table that the galaxy map, the home planet (population sign, home spots) and the mini-planets
// all read from. Models are lazy-loaded so a scene only pays for the friends it shows.
//
//   import { FRIENDS, friendById, loadFriendModel } from '../shared/friends/index.js';
//   const make = await loadFriendModel('bloop');   // -> makeFriend function
//   const f = make();                              // { group, update(dt,{walking,speed}), hop(), wave() }

export const FRIENDS = [
  { id: 'bloop',  name: 'Bloop',  planet: 'Puffball Meadow', scene: 'planet-bloop',  order: 1, color: 0xff8fb1, icon: '🩷', homeSpot: 'pond',     homeLine: 'The pond is perfect for jelly-floating!' },
  { id: 'peeka',  name: 'Peeka',  planet: 'Peekaboo Grove',  scene: 'planet-peeka',  order: 2, color: 0x6ec6ff, icon: '👀', homeSpot: 'mushroom', homeLine: 'Hee hee! You found me again!' },
  { id: 'tootle', name: 'Tootle', planet: 'Jingle Rock',     scene: 'planet-tootle', order: 3, color: 0xff9f45, icon: '🎺', homeSpot: 'arch',     homeLine: 'Listen! The crystals sing along with me!' },
  { id: 'flurry', name: 'Flurry', planet: 'Chilly Ball',     scene: 'planet-flurry', order: 4, color: 0xeaf6ff, icon: '❄️', homeSpot: 'swing',    homeLine: 'I never had a swing before! Wheee!' },
];

export const friendById = (id) => FRIENDS.find((f) => f.id === id);

const MODELS = {
  bloop: () => import('./bloop.js'),
  peeka: () => import('./peeka.js'),
  tootle: () => import('./tootle.js'),
  flurry: () => import('./flurry.js'),
};

/** Resolves to the friend's makeFriend(opts) function. */
export async function loadFriendModel(id) {
  const mod = await MODELS[id]();
  return mod.makeFriend;
}
