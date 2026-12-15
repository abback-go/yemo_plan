// OWNER: core (player controller + camera). STUB — basic walk/jump/look.
// Contract: ARCHITECTURE.md §3.player.
import * as THREE from 'three';

export default function createPlayer(ctx) {
  const { camera } = ctx.render;
  const EV = ctx.EV;
  const p = {
    team: 'player', alive: true, health: 100, maxHealth: 100,
    position: new THREE.Vector3(), velocity: new THREE.Vector3(),
    yaw: 0, pitch: 0, lean: 0, state: 'walk', grounded: true, crouch: 0,
    radius: 0.35, height: 1.8, eyeHeight: 1.65,
    eye: new THREE.Vector3(),
    /** Weapons write transient view punch (radians) every frame. */
    viewPunch: { pitch: 0, yaw: 0, roll: 0 },
    shake: 0,
    fovScale: 1,           // weapons write ADS zoom (1 = hipfire)
    moveSpeed: 0,          // horizontal speed (m/s), read by weapons/hud/audio
    teleport(pos, yaw = p.yaw, pitch = p.pitch) {
      p.position.copy(pos); p.velocity.set(0, 0, 0); p.yaw = yaw; p.pitch = pitch; p._sync();
    },
    setLook(yaw, pitch) { p.yaw = yaw; p.pitch = THREE.MathUtils.clamp(pitch, -1.5, 1.5); },
    /** Permanent aim change (recoil climb). */
    addLook(dyaw, dpitch) { p.setLook(p.yaw + dyaw, p.pitch + dpitch); },
    addShake(amount) { p.shake = Math.min(1, p.shake + amount); },
    damage(amount, info = {}) {
      if (!p.alive || ctx.flags.godMode) return;
      p.health = Math.max(0, p.health - amount);
      ctx.events.emit(EV.PLAYER_DAMAGED, { amount, health: p.health, sourcePosition: info.position || null, type: info.kind || 'spell', direction: info.direction || null });
      if (p.health <= 0) { p.alive = false; ctx.events.emit(EV.PLAYER_DEATH, { killer: info.attacker || null }); }
    },
    heal(amount) { p.health = Math.min(p.maxHealth, p.health + amount); },
    forward(out = new THREE.Vector3()) {
      return out.set(-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch));
    },
    /** Aim ray from the eye along the view direction (includes view punch). */
    getAimRay() {
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      return { origin: camera.position.clone(), direction: dir };
    },
    _sync() { p.eye.set(p.position.x, p.position.y + p.eyeHeight, p.position.z); },
    update(dt) {
      const inp = ctx.input;
      const fx = (inp.held('right') ? 1 : 0) - (inp.held('left') ? 1 : 0);
      const fz = (inp.held('forward') ? 1 : 0) - (inp.held('back') ? 1 : 0);
      const speed = inp.held('sprint') ? 6.5 : 4.2;
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      let wx = fx * cos - fz * sin, wz = -fx * sin - fz * cos;
      const len = Math.hypot(wx, wz) || 1;
      p.velocity.x = (wx / len) * speed * (fx || fz ? 1 : 0);
      p.velocity.z = (wz / len) * speed * (fx || fz ? 1 : 0);
      p.velocity.y -= 18 * dt;
      if (p.grounded && inp.pressed('jump')) { p.velocity.y = 5.4; ctx.events.emit(EV.PLAYER_JUMP, { position: p.position.clone() }); }
      const r = ctx.physics.moveCapsule(p.position, p.radius, p.height, p.velocity.clone().multiplyScalar(dt));
      p.position.copy(r.position);
      p.grounded = r.grounded;
      if (r.grounded && p.velocity.y < 0) p.velocity.y = 0;
      p.moveSpeed = Math.hypot(p.velocity.x, p.velocity.z);
      p._sync();
    },
    preRender(frameDt) {
      const look = ctx.input.consumeLook();
      p.setLook(p.yaw + look.yaw, p.pitch + look.pitch);
      p._sync();
      camera.position.copy(p.eye);
      camera.rotation.set(0, 0, 0, 'YXZ');
      camera.rotation.y = p.yaw + p.viewPunch.yaw;
      camera.rotation.x = p.pitch + p.viewPunch.pitch;
      camera.rotation.z = p.viewPunch.roll;
      camera.updateMatrixWorld(true);
      p.shake = Math.max(0, p.shake - frameDt * 1.5);
    },
  };
  const s = ctx.world.playerStart;
  p.teleport(s.position, s.yaw, s.pitch);
  return p;
}
