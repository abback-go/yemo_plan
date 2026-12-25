// OWNER: duel/fx. Small things every file of this module uses: vectors, curves, colours.
import * as THREE from 'three';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP = V(0, 1, 0);
export const WHITE = [1, 1, 1];
export const EMBER = [1.0, 0.30, 0.05];
/** What burns inside the statue. His blade, his stones, his steps: this colour and never the player's. */
export const LAVA = [1.0, 0.42, 0.10];
/** Spell colours as drawn: a breath deeper than the runes, or bloom bleaches them all to the same white. */
export const DRAWN = { steel: [0.60, 0.82, 1.0], lance: [0.30, 0.60, 1.0], parry: [1.0, 0.78, 0.36], dash: [0.62, 0.46, 1.0], gold: [1.0, 0.62, 0.16] };
/** Ground limestone in the air: it catches far more of the candles than the paving under it. */
export const PALE = [1.2, 1.08, 0.95];
