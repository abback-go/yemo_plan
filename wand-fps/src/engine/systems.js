// Ordered subsystem list. Creation order == update order == preRender order.
// Each entry: [ctxKey, factory(ctx) -> api | Promise<api>]. Owned by core;
// subsystems never edit this file — they implement their own index.js.

import render from '../render/index.js';
import materials from '../materials/index.js';
import sky from '../sky/index.js';
import lighting from '../lighting/index.js';
import physics from '../physics/index.js';
import world from '../world/index.js';
import props from '../props/index.js';
import player from '../player/index.js';
import weapons from '../weapons/index.js';
import duel, { duelPost } from '../duel/index.js';
import spells from '../spells/index.js';
import ai from '../ai/index.js';
import mission from '../mission/index.js';
import vfx from '../vfx/index.js';
import hud from '../hud/index.js';
import audio from '../audio/index.js';

export const SYSTEMS = [
  ['render', render],
  ['materials', materials],
  ['sky', sky],
  ['lighting', lighting],
  ['physics', physics],
  ['world', world],
  ['props', props],
  ['player', player],
  ['weapons', weapons],
  ['duel', duel],
  ['spells', spells],
  ['ai', ai],
  ['mission', mission],
  ['vfx', vfx],
  ['duelPost', duelPost],
  ['hud', hud],
  ['audio', audio],
];
