// Game registry, in home-screen order.

import orbpop from './orbpop.js';
import keepup from './keepup.js';
import echo from './echo.js';
import pour from './pour.js';
import silhouette from './silhouette.js';
import storm from './storm.js';
import volley from './volley.js';
import smash from './smash.js';
import paint from './paint.js';
import simon from './simon.js';
import beat from './beat.js';
import gloom from './gloom.js';

export const GAMES = [orbpop, beat, keepup, echo, pour, gloom, silhouette, storm, volley, smash, paint, simon];

export const gameById = (id) => GAMES.find((g) => g.id === id) ?? null;

// Games playable with the current tracking setup.
export const availableGames = (handModel) => GAMES.filter((g) => handModel || !g.needsHandModel);
