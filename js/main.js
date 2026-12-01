/**
 * main.js
 * Entry point for G1475: Bonsai Monochord.
 */

import { Game } from './game.js';

window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('game-canvas');
  const game = new Game(canvas);
  game.start();

  // Expose debug handle strictly for read-only inspection if needed
  window.__bonsaiGame = game;
});
