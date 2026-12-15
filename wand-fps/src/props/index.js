// OWNER: props. STUB.
import * as THREE from 'three';

export default function createProps(ctx) {
  return {
    types: [],
    create(type) { const g = new THREE.Group(); g.name = 'prop:' + type; return g; },
  };
}
