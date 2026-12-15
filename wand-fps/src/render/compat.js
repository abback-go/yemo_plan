// OWNER: post. Output-convention shim for display-referred shaders.
//
// The post pipeline renders every scene pass into a LINEAR HDR target and
// applies the tone curve once at the end. A few ShaderMaterials were tuned
// against the old stub (straight to the sRGB canvas) and write their colour
// WITHOUT <tonemapping_fragment>/<colorspace_fragment>, i.e. their numbers
// are display values. Fed to a linear target they come out ~5-10× too bright
// (lighting's moon shafts and flame halos washed the library out).
//
// For the materials listed here we append one line to the fragment shader at
// prewarm (before the first compile, so no extra program): clamp to the
// display range they were tuned in and decode sRGB → linear. Owners can opt
// out by outputting linear themselves and setting material.userData.linearOutput
// = true (see NOTES.md, request to lighting).
// name → linear gain after the decode. Additive layers lose presence when they are added in
// linear instead of display space (a faint layer over a mid-grey wall), so the beams get a lift.
const DISPLAY_REFERRED = new Map([['lighting:shafts', 2.2], ['lighting:halos', 1.0]]);

const decode = (gain) => /* glsl */`
	gl_FragColor.rgb = clamp( gl_FragColor.rgb, 0.0, 1.0 );
	gl_FragColor.rgb = mix( pow( gl_FragColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), gl_FragColor.rgb * 0.0773993808, vec3( lessThanEqual( gl_FragColor.rgb, vec3( 0.04045 ) ) ) );
	gl_FragColor.rgb *= ${gain.toFixed(4)};
`;

/** Patch display-referred materials in `root` (idempotent). Returns the names patched this call. */
export function linearizeDisplayReferred(root) {
  const done = [];
  root.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (!m.isShaderMaterial || !DISPLAY_REFERRED.has(m.name)) continue;
      if (m.userData.linearOutput || m.userData.postLinearized) continue;
      const src = m.fragmentShader;
      const end = src.lastIndexOf('}');
      if (end < 0) continue;
      m.fragmentShader = src.slice(0, end) + decode(DISPLAY_REFERRED.get(m.name)) + src.slice(end);
      m.userData.postLinearized = true;
      m.needsUpdate = true;
      done.push(m.name);
    }
  });
  return done;
}
