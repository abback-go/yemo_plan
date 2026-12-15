// OWNER: world (layout, architecture, collision, nav, zones, anchors). STUB:
// a test plaza so the harness has something to render.
import * as THREE from 'three';

export default function createWorld(ctx) {
  const { scene } = ctx.render;
  const M = ctx.materials;
  const root = new THREE.Group(); root.name = 'world'; scene.add(root);
  const box = (sx, sy, sz, x, y, z, mat, surface = 'stone') => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), M.get(mat));
    m.position.set(x, y + sy / 2, z); m.castShadow = true; m.receiveShadow = true;
    root.add(m); m.updateMatrixWorld(true);
    ctx.physics.addObjectBox(m, surface); return m;
  };
  box(60, 1, 60, 0, -1, 0, 'stone_cobble');
  box(2, 6, 2, -6, 0, -10, 'stone_column');
  box(2, 6, 2, 6, 0, -10, 'stone_column');
  box(14, 1.2, 0.8, 0, 0, -4, 'stone_trim');
  box(4, 3, 4, 10, 0, 4, 'stone_ashlar');
  box(30, 10, 1, 0, 0, -20, 'stone_ashlar');

  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  return {
    root,
    playerStart: { position: v(0, 0, 8), yaw: 0, pitch: 0 },
    zones: [{ id: 'courtyard', name: '달빛 안뜰', min: v(-30, -5, -30), max: v(30, 30, 30) }],
    triggers: [], spawns: {}, coverPoints: [], lightAnchors: [], propAnchors: [],
    cameras: { test_overview: { position: v(0, 1.65, 10), yaw: 0, pitch: -0.05 } },
    nav: { nodes: [], findPath: () => [], nearestNode: () => null },
    getZone() { return 'courtyard'; },
  };
}
