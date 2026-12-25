// OWNER: duel/foe. Light inside the stone. Wraps the body's own 'ai-surf' material (nothing is
// created here, the shader is only extended before its first compile) with:
//   route glow   a front of heat that runs shoulder -> elbow -> blade tip (or down the left arm, or
//                out of the breastbone) while a blow is being loaded
//   blade vein   one crooked molten seam along the stone blade
//   local hits   up to four spots where a blow has cracked the shell open: they flare and cool where
//                they are, the rest of the body stays dark
//   heat colour  dark red -> orange -> yellow by strength, so nothing is a flat orange patch
import * as THREE from 'three';

export const HITS = 4;

/** Per-body uniforms + the few operations the controller needs. */
export function createSkin(mat) {
  const u = {
    foeFront: { value: new THREE.Vector4(-1, -1, -1, 0) },     // how far the heat has run: sword arm, left arm, chest
    foeGain: { value: new THREE.Vector4(0, 0, 0, 0) },         // how strong it burns behind the front; w = loose stones
    foeBase: { value: new THREE.Vector4(0.42, 1, 0, 0) },      // x resting crack level, y blade level, z whole-body flare, w ember light along his edges (seen from afar)
    foeHit: { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 0, 0)) },   // xyz rest-pose point, w strength
    foeHitR: { value: new THREE.Vector4(0.1, 0.1, 0.1, 0.1) },
    foeRim: { value: new THREE.Vector4(0.36, 0.42, 0.78, 1.1) },       // rgb light of the great window along his edges, w how much of the hall's own light the stone gives back; both only grow with distance
  };
  const before = mat.onBeforeCompile;
  const swap = (src, a, b) => { if (!src.includes(a)) throw new Error('duel/foe skin: shader text not found: ' + a.slice(0, 50)); return src.replace(a, b); };
  mat.onBeforeCompile = (sh, r) => {
    before(sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = swap(sh.vertexShader, 'attribute vec4 aCloth;', 'attribute vec4 aCloth;\nattribute vec4 aFoe;\nvarying vec4 vFoe;');
    sh.vertexShader = swap(sh.vertexShader, 'vAiCloth = aCloth;', 'vAiCloth = aCloth;\nvFoe = aFoe;');
    let f = swap(sh.fragmentShader, 'varying float vAiGlow;', /* glsl */`varying float vAiGlow;
varying vec4 vFoe;
uniform vec4 foeFront, foeGain, foeBase, foeHitR;
uniform vec4 foeHit[ ${HITS} ];
uniform vec4 foeRim;
float foeHeat = 0.0;
float foeVein = 0.0;
`);
    // after the albedo of the surface is known: vein and scorch darken the stone around the light
    f = swap(f, '// dissolve (burn away with an ember edge)', /* glsl */`
	if ( vFoe.y < 5.0 ) {
		float wob = 0.017 * sin( vAiP.y * 19.0 ) + 0.011 * sin( vAiP.y * 43.0 + 1.3 ) + 0.02 * ( mk.a - 0.5 );
		float d = abs( vFoe.y - wob );
		float w = mix( 0.0125, 0.0045, smoothstep( 0.45, 0.95, vFoe.x ) ) * ( 0.75 + 0.8 * mk.a );
		w *= 1.0 + 1.9 * smoothstep( 3.5, 9.0, length( vViewPosition ) );                      // across the hall a hair of light is nothing
		foeVein = 1.0 - smoothstep( w * 0.35, w, d );
		diffuseColor.rgb *= 1.0 - 0.55 * ( 1.0 - smoothstep( w, w + 0.018, d ) );
	}
	// dissolve (burn away with an ember edge)`);
    f = swap(f, 'float e = vAiMat.z * mix( 1.0, aiCrack * 1.6 + aiRune * aiGlow.y, step( 0.5, vAiMat.w ) );\n\t\ttotalEmissiveRadiance += aiEmis * e * aiGlow.x * pulse;', /* glsl */`
		float crack = aiCrack * 1.6 + aiRune * 0.14;
		float lit = 0.0, band = 0.0;
		int code = int( vFoe.w + 0.5 );
		if ( code == 1 || code == 2 || code == 3 ) {
			float fr = code == 1 ? foeFront.x : code == 2 ? foeFront.y : foeFront.z;
			float gn = code == 1 ? foeGain.x : code == 2 ? foeGain.y : foeGain.z;
			lit = gn * ( 1.0 - smoothstep( fr - 0.09, fr, vFoe.x ) );
			float b = ( vFoe.x - fr ) / 0.035;
			band = gn * exp( - b * b );
		}
		bool blade = vFoe.y < 5.0;
		float lvl = vFoe.z * ( blade ? foeBase.y * 0.34 : foeBase.x ) + foeBase.z * 0.8 + lit * ( 0.05 + 1.05 * vFoe.z ) + band * 0.9;
		if ( code == 3 && vFoe.z > 1.3 ) lvl = foeGain.w;                       // floor stones
		float hit = 0.0;
		for ( int i = 0; i < ${HITS}; i ++ ) {
			vec3 dh = vAiP - foeHit[ i ].xyz;
			hit += foeHit[ i ].w * exp( - dot( dh, dh ) / ( foeHitR[ i ] * foeHitR[ i ] ) );
		}
		// a struck place shows cracks the calm stone hides: the same map, read with a lower threshold
		float open = smoothstep( 0.02, 0.35, mk_g ) * 0.75 + aiCrack;
		float e = crack * lvl * min( vAiMat.z, 1.6 ) + hit * ( open * 2.4 + 0.05 );
		if ( code == 3 && vFoe.z <= 1.3 ) e += ( lit * 1.35 * mix( 1.0, 0.3, smoothstep( 0.1, 0.75, vFoe.x ) ) + band * 0.7 ) * open * open * smoothstep( 0.6, 1.1, foeGain.z );   // the light before the visor: only then do the cracks of the breast open, from the middle outward
		if ( blade ) e += foeVein * ( 0.5 * foeBase.y + lit * ( 1.05 + 0.9 * smoothstep( 3.5, 9.0, length( vViewPosition ) ) ) + band * 1.5 + foeBase.z ) + band * 0.10;
		else e += band * crack * 1.2;
		float heat = clamp( e * 0.62, 0.0, 1.0 );
		vec3 hue = mix( vec3( 1.0, 0.15, 0.025 ), vec3( 1.0, 0.36, 0.075 ), smoothstep( 0.04, 0.45, heat ) );
		hue = mix( hue, vec3( 1.0, 0.66, 0.26 ), smoothstep( 0.55, 1.0, heat ) );
		totalEmissiveRadiance += hue * e * 4.2 * aiGlow.x * pulse;
		// across the hall a dark body in front of dark wood has no outline: the window behind catches his edges, more on what faces up
		float far = smoothstep( 2.2, 6.5, length( vViewPosition ) );
		vec3 nv = normalize( mix( normal, nonPerturbedNormal, 0.6 ) );
		float edge = 1.0 - clamp( dot( nv, normalize( vViewPosition ) ), 0.0, 1.0 );
		totalEmissiveRadiance += vec3( 1.0, 0.34, 0.08 ) * foeBase.w * smoothstep( 1.5, 5.0, length( vViewPosition ) ) * edge * edge * ( 0.35 + 1.3 * crack ) * 1.5;
		totalEmissiveRadiance += far * ( foeRim.rgb * edge * edge * edge * ( 0.25 + 0.75 * smoothstep( -0.3, 0.7, nv.y ) ) * 1.05 + diffuseColor.rgb * vec3( 1.0, 0.8, 0.62 ) * foeRim.w * 0.22 * ( 0.5 + 0.5 * nv.y ) );`);
    // the crack map's darkening channel is needed again further down
    f = swap(f, 'float aiEdge = 0.0;', 'float aiEdge = 0.0;\nfloat mk_g = 0.0;');
    f = swap(f, 'aiNoise = mk.a;', 'aiNoise = mk.a;\n\tmk_g = mk.g;');
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'duel-foe-surf';
  mat.name = 'duel:foe-stone';

  const spots = Array.from({ length: HITS }, () => ({ w: 0, r: 0.1, age: 9, life: 0.5 }));
  let next = 0;
  const api = {
    u,
    front(which, at, gain) { const c = ['x', 'y', 'z'][which]; u.foeFront.value[c] = at; u.foeGain.value[c] = gain; },
    stones(v) { u.foeGain.value.w = v; },
    base(rest, blade) { u.foeBase.value.x = rest; u.foeBase.value.y = blade; },
    flare(v) { u.foeBase.value.z = v; },
    rim(v) { u.foeBase.value.w = v; },
    /** The last blow: from the wound the cracks run through all of him within a tenth of a second (t: s since). */
    shatter(t) {
      const s = spots[(next + HITS - 1) % HITS], k = Math.min(1, t / 0.1);
      s.run = true; s.w = 2.1; s.age = 0.04; s.r = 0.12 + 1.7 * k * k; s.life = 9; s.hold = 0.42 * Math.exp(-Math.max(0, t - 0.08) * 7);
      api.flare(0.62 * k * k * (0.55 + 0.45 * Math.exp(-Math.max(0, t - 0.1) * 6))); api.rim(0.8 * k);
    },
    /** The pieces go out one breath after they came apart (t: s since). */
    cool(t) { const k = Math.exp(-t * 1.6); for (const s of spots) { s.run = false; s.w = 0; } for (const h of u.foeHit.value) h.w = 0; api.flare(0.34 * k); api.rim(0.8 * k); },
    /** A blow opened the shell at rest-pose point p. */
    hit(p, strength) {
      const i = next; next = (next + 1) % HITS;
      const s = spots[i];
      s.run = false; s.w = 1.0 + 1.8 * strength; s.r = 0.075 + 0.07 * strength; s.age = 0; s.life = 0.35 + 0.45 * strength;
      u.foeHit.value[i].set(p.x, p.y, p.z, s.w); u.foeHitR.value.setComponent(i, s.r);
    },
    tick(dt) {
      for (let i = 0; i < HITS; i++) {
        const s = spots[i];
        s.age += dt;
        // a white-hot instant, then an ember that takes its time
        const k = s.run ? s.hold : s.age >= s.life ? 0 : 0.8 * Math.exp(-s.age * 15) + 0.2 * (1 - s.age / s.life);
        u.foeHit.value[i].w = s.w * k;
        u.foeHitR.value.setComponent(i, s.r * (0.9 + 0.25 * Math.min(1, s.age * 9)));
      }
    },
    /** Strongest live hit spot (tests). */
    get heat() { return Math.max(...u.foeHit.value.map((h) => h.w)); },
    reset() { for (const s of spots) { s.w = 0; s.age = 9; s.run = false; } for (const h of u.foeHit.value) h.set(0, 0, 0, 0); u.foeFront.value.set(-1, -1, -1, 0); u.foeGain.value.set(0, 0, 0, 0); u.foeBase.value.set(0.42, 1, 0, 0); },
  };
  return api;
}
