// OWNER: hud. Procedural vector icons (hand-designed SVG paths, no assets).
// All icons use currentColor so CSS controls tint. Original designs only (R8).

/** Kill-feed / weapon-panel silhouettes, viewBox 0 0 96 24. */
export const WEAPON_ICON = {
  firefly: `
    <circle cx="6.5" cy="12" r="3.3"/>
    <path d="M9,9.7 L29,9.1 L29,14.9 L9,14.3 Z"/>
    <rect x="15.5" y="8.6" width="2.2" height="6.8" rx=".7"/>
    <rect x="21" y="8.4" width="1.6" height="7.2" rx=".6"/>
    <rect x="28.4" y="8" width="3.4" height="8" rx="1"/>
    <path d="M31.5,10.3 Q58,10.9 81,11.5 L81,12.5 Q58,13.1 31.5,13.7 Z"/>
    <path d="M88,5.2 L89.4,10.6 L95,12 L89.4,13.4 L88,18.8 L86.6,13.4 L81,12 L86.6,10.6 Z"/>
    <circle cx="93.2" cy="6.4" r=".9"/><circle cx="92.4" cy="17.6" r=".7"/>`,
  starlance: `
    <circle cx="3.6" cy="12" r="1.9"/>
    <path d="M4,11.1 L66,10.9 L66,13.1 L4,12.9 Z"/>
    <rect x="26" y="9.9" width="12" height="4.2" rx="1.2"/>
    <rect x="28" y="9.4" width="1.3" height="5.2" rx=".5"/><rect x="34.5" y="9.4" width="1.3" height="5.2" rx=".5"/>
    <path d="M46.5,8.1 L50,6 L53.5,8.1 L50,10.2 Z"/><rect x="49.4" y="9.6" width="1.2" height="1.8"/>
    <path d="M64,12 C68,4.6 74.5,3.2 79,5.6 C75,6.6 71.4,8.6 69.6,12 C71.4,15.4 75,17.4 79,18.4 C74.5,20.8 68,19.4 64,12 Z"/>
    <path d="M72.5,12 L81.5,7 L95,12 L81.5,17 Z"/>`,
  hailstone: `
    <circle cx="5.5" cy="12" r="2.6"/>
    <path d="M7.5,10.3 L29,10 L31,12 L29,14 L7.5,13.7 Z"/>
    <rect x="13" y="9.4" width="1.6" height="5.2" rx=".6"/><rect x="18" y="9.4" width="1.6" height="5.2" rx=".6"/>
    <path fill-rule="evenodd" d="M40,3.6 A8.4,8.4 0 1 1 39.99,3.6 Z M40,5.6 A6.4,6.4 0 1 0 40.01,5.6 Z"/>
    <circle cx="40" cy="12" r="3.1"/>
    <path d="M47,10.4 L73,8.8 L80,12 L73,15.2 L47,13.6 Z"/>
    <path d="M45,6.8 L63,1.8 L66.5,4.4 L47.6,9.2 Z"/>
    <path d="M45,17.2 L63,22.2 L66.5,19.6 L47.6,14.8 Z"/>
    <path d="M84,9.5 L86,12 L84,14.5 L82,12 Z"/><path d="M90,7.4 L91.3,9 L90,10.6 L88.7,9 Z"/><path d="M90,13.4 L91.3,15 L90,16.6 L88.7,15 Z"/>`,
};

/** Equipment icons, viewBox 0 0 48 48 (stroke art). */
export const EQUIP_ICON = {
  shockwave: `
    <circle cx="24" cy="24" r="6.4" fill="currentColor" stroke="none"/>
    <path d="M24,20.2 L27.4,26 L20.6,26 Z" fill="#0b0e16" stroke="none" opacity=".85"/>
    <circle cx="24" cy="24" r="11" fill="none" stroke-width="1.6" stroke-dasharray="4.6 2.6"/>
    <g stroke-width="2.2" stroke-linecap="round">
      <path d="M24,9 V5.5"/><path d="M37,16.5 L40,14.7"/><path d="M37,31.5 L40,33.3"/>
      <path d="M24,39 V42.5"/><path d="M11,31.5 L8,33.3"/><path d="M11,16.5 L8,14.7"/>
    </g>`,
  ward: `
    <path d="M7,35 A17,17 0 0 1 41,35" fill="none" stroke-width="2.6"/>
    <path d="M13.5,35 A10.5,10.5 0 0 1 34.5,35" fill="none" stroke-width="1.3" opacity=".65"/>
    <path d="M24,18 V35 M12,23 L24,35 M36,23 L24,35" fill="none" stroke-width="1" opacity=".45"/>
    <path d="M4,36.5 H44" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M24,9.5 L25.3,13.4 L29.2,14.7 L25.3,16 L24,19.9 L22.7,16 L18.8,14.7 L22.7,13.4 Z" fill="currentColor" stroke="none"/>`,
  blink: `
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9,14 L19,24 L9,34" stroke-width="3" opacity=".32"/>
      <path d="M18,14 L28,24 L18,34" stroke-width="3" opacity=".62"/>
      <path d="M27,14 L37,24 L27,34" stroke-width="3.4"/>
      <path d="M3,20 H8 M2,28 H7" stroke-width="1.8" opacity=".5"/>
    </g>
    <circle cx="41.5" cy="24" r="2.2" fill="currentColor" stroke="none"/>`,
};

/** Headshot glyph: reticle around a hooded head, viewBox 0 0 24 24. */
export const HEADSHOT_ICON = `
  <circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <path d="M12,0.8 V4.6 M12,19.4 V23.2 M0.8,12 H4.6 M19.4,12 H23.2" stroke="currentColor" stroke-width="1.6"/>
  <circle cx="12" cy="10.3" r="3.1" fill="currentColor"/>
  <path d="M6.9,17.9 C7.6,15.3 9.5,14.2 12,14.2 C14.5,14.2 16.4,15.3 17.1,17.9 Z" fill="currentColor"/>`;

/** Objective waypoint diamond, viewBox 0 0 24 24. */
export const OBJECTIVE_ICON = `
  <path d="M12,1.6 L22.4,12 L12,22.4 L1.6,12 Z" fill="rgba(10,12,18,0.55)" stroke="currentColor" stroke-width="1.7"/>
  <path d="M12,6.6 L17.4,12 L12,17.4 L6.6,12 Z" fill="currentColor"/>`;

/** Vitality flame (등불 서약단 emblem motif), viewBox 0 0 16 16. */
export const FLAME_ICON = `
  <path fill="currentColor" d="M8,1.2 C10.6,4.8 12.2,6.7 12.2,9.6 C12.2,12.3 10.3,14.6 8,14.6 C5.7,14.6 3.8,12.3 3.8,9.6 C3.8,7.5 5,6.2 5.9,4.8 C6.2,6.7 6.9,7.5 7.8,7.9 C7.4,5.7 7.6,3.4 8,1.2 Z"/>
  <path fill="rgba(10,12,18,0.7)" d="M8,9 C9,10.2 9.6,11 9.6,12 C9.6,12.9 8.9,13.6 8,13.6 C7.1,13.6 6.4,12.9 6.4,12 C6.4,11 7,10.2 8,9 Z"/>`;

/** Mana crystal glyph for the weapon panel, viewBox 0 0 12 16. */
export const MANA_ICON = `
  <path fill="currentColor" d="M6,0.8 L11,6.4 L6,15.2 L1,6.4 Z"/>
  <path fill="rgba(255,255,255,0.55)" d="M6,0.8 L6,15.2 L1,6.4 Z"/>`;

const star4 = (x, y, r) => `M${x},${y - r} L${x + r * 0.26},${y - r * 0.26} L${x + r},${y} L${x + r * 0.26},${y + r * 0.26} L${x},${y + r} L${x - r * 0.26},${y + r * 0.26} L${x - r},${y} L${x - r * 0.26},${y - r * 0.26} Z`;

/**
 * Ashcrail Collegium crest (original): a lancet-arched shield holding the
 * ashen spire rising from a sea of mist under a crescent moon, with the
 * lantern flame burning in its window. viewBox 0 0 200 240.
 */
export const CREST = `
  <defs>
    <linearGradient id="whCrestGold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fbe9b6"/><stop offset=".5" stop-color="#d9b56e"/><stop offset="1" stop-color="#8e6c33"/>
    </linearGradient>
    <linearGradient id="whCrestField" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1d2640" stop-opacity=".88"/><stop offset="1" stop-color="#0a0d16" stop-opacity=".92"/>
    </linearGradient>
    <radialGradient id="whCrestGlow" cx=".5" cy=".58" r=".5">
      <stop offset="0" stop-color="#ffd58a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd58a" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <path d="M100,6 C134,26 172,54 176,112 L176,168 C176,203 140,223 100,236 C60,223 24,203 24,168 L24,112 C28,54 66,26 100,6 Z"
        fill="url(#whCrestField)" stroke="url(#whCrestGold)" stroke-width="3.2"/>
  <path d="M100,17 C129,35 163,59 166,113 L166,167 C166,196 135,213 100,225 C65,213 34,196 34,167 L34,113 C37,59 71,35 100,17 Z"
        fill="none" stroke="url(#whCrestGold)" stroke-width="1" opacity=".55"/>
  <circle cx="100" cy="140" r="46" fill="url(#whCrestGlow)"/>
  <path d="M141,52 A18,18 0 1 0 157,82 A14.5,14.5 0 1 1 141,52 Z" fill="url(#whCrestGold)"/>
  <path d="${star4(62, 74, 5)} ${star4(76, 52, 3.4)} ${star4(136, 104, 3)} ${star4(55, 100, 2.4)}" fill="#efd9a0"/>
  <g fill="url(#whCrestGold)">
    <path d="M86,98 L114,98 L114,190 L86,190 Z"/>
    <path d="M82,100 L100,30 L118,100 Z"/>
    <path d="M99,30 L101,30 L101,17 L99,17 Z"/><circle cx="100" cy="15" r="3"/>
    <path d="M66,128 L76,128 L76,190 L66,190 Z"/><path d="M63.5,130 L71,98 L78.5,130 Z"/>
    <path d="M124,128 L134,128 L134,190 L124,190 Z"/><path d="M121.5,130 L129,98 L136.5,130 Z"/>
    <path d="M76,152 Q80,140 86,136 L86,141 Q81,145 76,158 Z"/>
    <path d="M124,152 Q120,140 114,136 L114,141 Q119,145 124,158 Z"/>
  </g>
  <path d="M93.5,160 L93.5,134 Q100,121 106.5,134 L106.5,160 Z" fill="#0c101b"/>
  <path d="M100,133 C103.2,138 104.6,141 104.6,145.4 C104.6,149.6 102.4,152.6 100,152.6 C97.6,152.6 95.4,149.6 95.4,145.4 C95.4,142.6 97,140.6 98,138.6 C98.4,141 99,142 99.8,142.6 C99.4,139.6 99.5,136.2 100,133 Z" fill="#ffd27c"/>
  <path d="M69,140 L73,140 L73,150 L69,150 Z M127,140 L131,140 L131,150 L127,150 Z M98,110 L102,110 L102,120 L98,120 Z" fill="#0c101b"/>
  <g fill="none" stroke="url(#whCrestGold)" stroke-linecap="round">
    <path d="M40,192 Q55,185 70,192 T100,192 T130,192 T160,192" stroke-width="2.6"/>
    <path d="M48,202 Q62,196 76,202 T104,202 T132,202 T156,202" stroke-width="1.8" opacity=".75"/>
    <path d="M60,211 Q72,206 84,211 T108,211 T140,211" stroke-width="1.2" opacity=".5"/>
  </g>`;
