// Render/scene statistics recorded with every captured frame.

export function snapshotMetrics(ctx) {
  const r = ctx.render.renderer;
  const info = r.info;
  let objects = 0, meshes = 0, instanced = 0, lights = 0, instances = 0;
  const visit = (o) => {
    objects++;
    if (o.isInstancedMesh) { instanced++; instances += o.count; }
    else if (o.isMesh) meshes++;
    if (o.isLight) lights++;
  };
  ctx.render.scene.traverse(visit);
  if (ctx.render.viewmodel) ctx.render.viewmodel.scene.traverse(visit);
  return {
    calls: info.render.calls,
    triangles: info.render.triangles,
    points: info.render.points,
    lines: info.render.lines,
    programs: info.programs ? info.programs.length : 0,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    objects, meshes, instancedMeshes: instanced, instances, lights,
  };
}
