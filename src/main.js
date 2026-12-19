import { Game } from './engine/Game.js';

const game = new Game(document.getElementById('game-canvas'), document.getElementById('ui'));
game.start();
