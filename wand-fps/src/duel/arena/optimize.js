// OWNER: duel/arena. Makes the hall cheap to draw without changing the picture. Runs once at boot,
// when every system has built its objects and before anything compiles (ctx.render.beforePrewarm):
//
//  1. triangle culling   the player's eye never leaves VIEW_BOX, so triangles of the merged static
//     meshes that face away from every point of it can never be drawn: they get an index without
//     them. A camera outside the box (menus, tools) switches back to the full index.
//  2. still shadows      moon: rendered once. Nave lamp: the hall is rendered once into its own depth
//     buffer; each frame starts from a copy of it and adds only what moves (foe, debris).
//  3. depth pre-pass     positions of the large static triangles (floor, walls, piers, shelves), drawn
//     first without colour, so the expensive stone shader runs about once per pixel. Pushed back by
//     a polygon offset and still written by the real meshes: it can hide hidden work, never a pixel.
import * as THREE from 'three';

const VIEW_BOX = new THREE.Box3(new THREE.Vector3(-9.4, 0.35, -90), new THREE.Vector3(9.4, 9.5, -43.6));
const STATIC = 29, MOVING = 30;             // shadow caster layers (0 stays the picture)
const OCCLUDER = 0.03;                      // m² of the triangles in the depth pre-pass

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();

export function createOptimizer(ctx) {
  const { scene, renderer, camera } = ctx.render;
  const swaps = [];                         // { mesh, full, lean }
  const stats = { fullTriangles: 0, leanTriangles: 0, occluderTriangles: 0, lean: true, staticRenders: 0 };
  const staticMeshes = [], lights = { moon: null, spots: [] };
  let begin = null, end = null, pre = null, dirty = true, stored = false, on = true, lean = true;
  const copies = new Map();                 // spot light -> static depth target

  const isStatic = (o) => !o.isSkinnedMesh && /^(world:|props:(?!dyn:)|door:|mission:)/.test(o.name);

  // ------------------------------------------------------------ 1. triangles that face away
  function leanIndex(geo, matrix, areas) {
    const pos = geo.attributes.position, idx = geo.index;
    const n = idx ? idx.count : pos.count;
    const at = idx ? (i) => idx.getX(i) : (i) => i;
    const centre = VIEW_BOX.getCenter(new THREE.Vector3()), half = VIEW_BOX.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const out = [];
    const same = matrix.equals(new THREE.Matrix4());
    const flip = matrix.determinant() < 0 ? -1 : 1;                // (mirrored door leaves)
    for (let i = 0; i < n; i += 3) {
      const i0 = at(i), i1 = at(i + 1), i2 = at(i + 2);
      _a.fromBufferAttribute(pos, i0); _b.fromBufferAttribute(pos, i1); _c.fromBufferAttribute(pos, i2);
      if (!same) { _a.applyMatrix4(matrix); _b.applyMatrix4(matrix); _c.applyMatrix4(matrix); }
      _b.sub(_a); _c.sub(_a);
      _n.crossVectors(_b, _c).multiplyScalar(flip);
      const l = _n.length();
      if (!(l > 0)) continue;
      // largest value of n · (eye - a) over the box
      const reach = _n.x * (centre.x - _a.x) + _n.y * (centre.y - _a.y) + _n.z * (centre.z - _a.z)
        + Math.abs(_n.x) * half.x + Math.abs(_n.y) * half.y + Math.abs(_n.z) * half.z;
      if (reach < -1e-3 * l) continue;
      out.push(i0, i1, i2);
      if (areas) areas.push(l * 0.5);
    }
    return out;
  }

  function buildLean() {
    const occPos = [], occIdx = [];
    for (const m of staticMeshes) {
      const mat = m.material;
      if (m.isInstancedMesh || Array.isArray(mat) || !m.geometry.index) continue;
      if (mat.side !== THREE.FrontSide || mat.transparent || mat.alphaTest > 0) continue;
      const areas = [];
      const keep = leanIndex(m.geometry, m.matrixWorld, areas);
      const full = m.geometry, before = full.index.count / 3;
      stats.fullTriangles += before; stats.leanTriangles += keep.length / 3;
      if (!keep.length) continue;
      const g = new THREE.BufferGeometry();
      for (const k in full.attributes) g.setAttribute(k, full.attributes[k]);
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
      if (!full.boundingSphere) full.computeBoundingSphere();
      g.boundingSphere = full.boundingSphere.clone();
      swaps.push({ mesh: m, full, lean: g });
      // the large triangles again for the pre-pass
      if (!/^world:/.test(m.name)) continue;
      const pos = full.attributes.position, map = new Map();
      for (let t = 0; t < areas.length; t++) {
        if (areas[t] < OCCLUDER) continue;
        for (let k = 0; k < 3; k++) {
          const v = keep[t * 3 + k];
          let w = map.get(v);
          if (w === undefined) {
            w = occPos.length / 3; map.set(v, w);
            _a.fromBufferAttribute(pos, v).applyMatrix4(m.matrixWorld);
            occPos.push(_a.x, _a.y, _a.z);
          }
          occIdx.push(w);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(occPos, 3));
    g.setIndex(new THREE.Uint32BufferAttribute(occIdx, 1));
    const mat = new THREE.ShaderMaterial({
      name: 'duel:prepass', colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8,
      vertexShader: 'void main() { vec4 p = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'void main() { gl_FragColor = vec4( 0.0 ); }',
    });
    pre = new THREE.Mesh(g, mat);
    pre.name = 'duel:prepass'; pre.renderOrder = -1000; pre.frustumCulled = false; pre.matrixAutoUpdate = false;
    ctx.world.root.add(pre);                 // (hidden together with the hall by the picture tools)
    stats.occluderTriangles = occIdx.length / 3;
  }

  function setLean(v) {
    if (v === lean) return;
    lean = stats.lean = v;
    for (const s of swaps) s.mesh.geometry = v ? s.lean : s.full;
    pre.visible = v;
  }

  // ------------------------------------------------------------ 2. shadows of things that never move
  const marker = (name, fn) => {
    const g = new THREE.BufferGeometry();
    // (with normals like every other caster: three names a depth program after the first geometry it meets)
    for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    g.setDrawRange(0, 0);
    const m = new THREE.Mesh(g, pre.material);
    m.name = name; m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false;
    m.layers.set(MOVING);
    m.onBeforeShadow = fn;
    return m;
  };
  function blit(from, to, size) {
    const gl = renderer.getContext(), st = renderer.state;
    const src = renderer.properties.get(from).__webglFramebuffer, dst = renderer.properties.get(to).__webglFramebuffer;
    const draw = renderer.properties.get(renderer.getRenderTarget()).__webglFramebuffer;
    if (!src || !dst) return;
    st.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
    st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    gl.blitFramebuffer(0, 0, size.x, size.y, 0, 0, size.x, size.y, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw);
  }
  const spotOf = (shadowCamera) => lights.spots.find((l) => l.shadow.camera === shadowCamera);

  function setupShadows() {
    scene.traverse((o) => {
      if (o.isDirectionalLight && o.castShadow) lights.moon = o;
      if (o.isSpotLight && o.castShadow) lights.spots.push(o);
    });
    const leanOf = new Map(swaps.map((s) => [s.mesh, s]));
    const casters = new THREE.Group();
    casters.name = 'duel:staticShadow'; casters.matrixAutoUpdate = false;
    begin = marker('duel:shadowBegin', (r, o, cam, shadowCam) => {
      const l = spotOf(shadowCam);
      if (l && !dirty) blit(copies.get(l), l.shadow.map, l.shadow.mapSize);
    });
    end = marker('duel:shadowEnd', (r, o, cam, shadowCam) => {
      const l = spotOf(shadowCam);
      if (l && dirty) { blit(l.shadow.map, copies.get(l), l.shadow.mapSize); stored = true; }
    });
    casters.add(begin);
    const all = [];
    scene.traverse((o) => { if (o.isMesh && o.castShadow) all.push(o); });
    for (const o of all) {
      if (!staticSet.has(o)) { o.layers.enable(MOVING); continue; }
      const p = o.isInstancedMesh ? o : new THREE.Mesh(leanOf.has(o) ? leanOf.get(o).full : o.geometry, o.material);
      if (p === o) { o.layers.enable(STATIC); continue; }
      p.name = 'duel:cast:' + o.name; p.castShadow = true; p.receiveShadow = o.receiveShadow;
      if (o.customDepthMaterial) p.customDepthMaterial = o.customDepthMaterial;
      p.matrixAutoUpdate = false; p.matrix.copy(o.matrixWorld);
      p.layers.set(STATIC);
      casters.add(p);
      o.castShadow = false;
    }
    casters.add(end);
    scene.add(casters);
    // the group has to come first: its last marker stores the hall before anything that moves is added
    scene.children.splice(scene.children.indexOf(casters), 1); scene.children.unshift(casters);
    casters.updateMatrixWorld(true);
    if (lights.moon) lights.moon.shadow.autoUpdate = false;
    for (const l of lights.spots) {
      const s = l.shadow.mapSize;
      copies.set(l, new THREE.WebGLRenderTarget(s.x, s.y, { depthTexture: new THREE.DepthTexture(s.x, s.y, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }));
    }
    // the boot prewarm draws this first pass: every caster takes part, so every depth program exists
    arm();
    if (lights.moon) lights.moon.shadow.camera.layers.enable(MOVING);
  }

  /** Layers of the next shadow pass: everything after a change, only what moves otherwise. */
  function arm() {
    for (const l of lights.spots) {
      l.shadow.camera.layers.set(MOVING);
      if (dirty) { l.shadow.camera.layers.enable(STATIC); const s = l.shadow.mapSize, c = copies.get(l); c.setSize(s.x, s.y); renderer.initRenderTarget(c); }
    }
    if (lights.moon && dirty) { lights.moon.shadow.camera.layers.set(STATIC); lights.moon.shadow.needsUpdate = true; }
  }

  const staticSet = new Set();
  return {
    stats, swaps, meshes: staticMeshes, view: VIEW_BOX,
    /** Last step of the boot (everything exists, nothing is compiled). */
    build() {
      scene.updateMatrixWorld(true);
      scene.traverse((o) => { if (o.isMesh && isStatic(o)) { staticMeshes.push(o); staticSet.add(o); } });
      buildLean();
      setupShadows();
      for (const s of swaps) s.mesh.geometry = s.lean;
    },
    /** Shadow maps have to be drawn again (new size). */
    invalidate() { dirty = true; },
    /** Around every ctx.render.render(). */
    before() {
      camera.updateMatrixWorld();
      setLean(on && VIEW_BOX.containsPoint(_a.setFromMatrixPosition(camera.matrixWorld)));
      stored = false;
      if (dirty) arm();
    },
    after() {
      if (!dirty || !stored) return;          // (a picture without the hall, as the tools draw them, stores nothing)
      dirty = false; stats.staticRenders++; arm();
    },
    /** Tools: false draws every triangle again (A/B pictures). */
    get enabled() { return on; }, set enabled(v) { on = v; },
    lights,
  };
}
