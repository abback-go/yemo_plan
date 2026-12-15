// OWNER: sky. Global atmospheric fog (ShaderChunk injection, installed at
// module load — before any material compiles).
//
// Replaces three's fog_* chunks for EVERY fogged material (built-ins, the
// materials system's onBeforeCompile families, props, enemies, ShaderMaterials
// that merge UniformsLib.fog) with no extra programs:
//
//   optical depth  tau = fogDensity * d                          scene.fog (FogExp2 object; σ used linearly) — zone-blended
//                      + ground mist  a·e^(-b(y-h0)) integrated   along the view ray (outdoors only)
//                      + fog sea      a·e^(-b(y-h0)) integrated   (the "sea of fog" below the plateau)
//   colour         skyBase(viewDir)  — the same function the sky dome paints, so a fully fogged
//                  surface is indistinguishable from the sky behind it (no banding seam), mixed
//                  toward a warm interior haze colour inside the library / scriptorium / walks.
//
// three applies fog AFTER tone mapping + output encoding, so the fog colour is
// pushed through the same toneMapping() / linearToOutputTexel() before mixing
// (correct whether the frame goes straight to the canvas or into a linear RT).
// A tiny ordered dither is added in display space to keep long dark fog
// gradients free of 8-bit banding.
//
// Uniforms are shared by reference (clone() returns the same object), so the
// sky system mutates them once per frame and every program sees the change.
import * as THREE from 'three';
import { SKY_PARS, SKY_BASE } from './glsl.js';

class SharedVector3 extends THREE.Vector3 { clone() { return this; } }
class SharedVector4 extends THREE.Vector4 { clone() { return this; } }

/** Shared sky / fog uniforms (also used directly by the dome material). */
export const SKYU = {
  skyZen: { value: new SharedVector3(0.004, 0.0075, 0.019) },
  skyHor: { value: new SharedVector3(0.032, 0.046, 0.072) },
  skyGlow: { value: new SharedVector3(0.30, 0.38, 0.52) },
  skyGlowP: { value: new SharedVector4(0.10, 60.0, 0.035, 5.0) },
  skyMoonD: { value: new SharedVector4(-0.732, 0.671, 0.122, 0.35) },
  skyMood: { value: new SharedVector4(0, 0, 0, 0) },
  // fog
  skyFogA: { value: new SharedVector4(0.012, 0.0, 0.45, 0.0) },   // mist a, h0, b, camera indoor factor
  skyFogB: { value: new SharedVector4(0.55, -30.0, 0.22, 1.0) },  // sea a, h0, b, max opacity
  skyFogD: { value: new SharedVector4(1.0, 1.0 / 255, 70, 0) },   // mist gain (camera zone), dither amplitude, mist path cap (m)
  skyFogIn: { value: new SharedVector3(0.018, 0.013, 0.010) },    // interior haze radiance
  // interior boxes: [min.xyz, weight], [max.xyz, soft] × (library, scriptorium, cloister, garth-cutout)
  skyFogBx: { value: Array.from({ length: 8 }, () => new SharedVector4(1e5, 1e5, 1e5, 0)) },
};

const PARS_V = /* glsl */`
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogWorld;
#endif
`;

const VERT = /* glsl */`
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vFogWorld = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif
`;

const PARS_F = /* glsl */`
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogWorld;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
	${SKY_PARS}
	uniform vec4 skyFogA;
	uniform vec4 skyFogB;
	uniform vec4 skyFogD;
	uniform vec3 skyFogIn;
	uniform vec4 skyFogBx[ 8 ];
	${SKY_BASE}
	float skyBoxM( vec3 p, vec4 mn, vec4 mx ) {
		vec3 a = clamp( ( p - mn.xyz ) / mx.w + 0.5, 0.0, 1.0 ) * clamp( ( mx.xyz - p ) / mx.w + 0.5, 0.0, 1.0 );
		return a.x * a.y * a.z * mn.w;
	}
	float skyIndoor( vec3 p ) {
		float lib = skyBoxM( p, skyFogBx[ 0 ], skyFogBx[ 1 ] );
		float scr = skyBoxM( p, skyFogBx[ 2 ], skyFogBx[ 3 ] );
		float clo = skyBoxM( p, skyFogBx[ 4 ], skyFogBx[ 5 ] ) * ( 1.0 - skyBoxM( p, skyFogBx[ 6 ], skyFogBx[ 7 ] ) );
		return max( max( lib, scr ), clo );
	}
	// optical depth of an exponential height layer a·e^(-b (y - h0)) along a ray from y0 rising dy over length dist
	float skyLayerTau( float y0, float dy, float dist, float a, float h0, float b ) {
		float e0 = clamp( - b * ( y0 - h0 ), - 80.0, 80.0 );
		float k = b * dy;
		float f = abs( k ) > 1e-3 ? ( 1.0 - exp( clamp( - k, - 80.0, 80.0 ) ) ) / k : 1.0 - 0.5 * k;
		return a * exp( e0 ) * f * dist;
	}
#endif
`;

const FRAG = /* glsl */`
#ifdef USE_FOG
{
	vec3 skV = vFogWorld;
	float skD = length( skV );
	vec3 skDir = skV / max( skD, 1e-4 );
	float skIn = 0.5 * ( skyFogA.w + skyIndoor( cameraPosition + skV ) );
	#ifdef FOG_EXP2
		// scene.fog is owned by sky: its density is used as a LINEAR extinction σ (1/m) here
		// (aerial perspective must reach ~600 m; exp2 would clip it). Others' exp2 use of the
		// same value only affects their short-range additive sprites.
		float skTau = fogDensity * skD;
	#else
		float skTau = - log( 1.0 - min( smoothstep( fogNear, fogFar, vFogDepth ), 0.999 ) );
	#endif
	float skMd = min( skD, skyFogD.z );       // ground mist is local: its path is capped
	skTau += ( 1.0 - skIn ) * skyFogD.x * skyLayerTau( cameraPosition.y, skV.y * ( skMd / max( skD, 1e-4 ) ), skMd, skyFogA.x, skyFogA.y, skyFogA.z );
	skTau += skyLayerTau( cameraPosition.y, skV.y, skD, skyFogB.x, skyFogB.y, skyFogB.z );
	float fogFactor = min( 1.0 - exp( - skTau ), skyFogB.w );
	vec3 skC = mix( skyBase( normalize( vec3( skDir.x, max( skDir.y, 0.0 ), skDir.z ) + vec3( 0.0, 1e-4, 0.0 ) ) ), skyFogIn, skIn );
	#ifdef TONE_MAPPING
		skC = toneMapping( skC );
	#endif
	skC = linearToOutputTexel( vec4( skC, 1.0 ) ).rgb;
	gl_FragColor.rgb = mix( gl_FragColor.rgb, skC, fogFactor );
	#ifdef TONE_MAPPING
		gl_FragColor.rgb += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) * ( skyFogD.y * fogFactor );
	#endif
}
#endif
`;

let installed = false;
/** Patch the fog chunks + inject the shared uniforms. Idempotent. */
export function installSkyFog() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = PARS_V;
  C.fog_vertex = VERT;
  C.fog_pars_fragment = PARS_F;
  C.fog_fragment = FRAG;
  const extra = { ...SKYU };
  Object.assign(THREE.UniformsLib.fog, extra);
  for (const lib of Object.values(THREE.ShaderLib)) {
    if (lib && lib.uniforms && lib.uniforms.fogDensity) Object.assign(lib.uniforms, extra);
  }
}

installSkyFog();
