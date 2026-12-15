// OWNER: core (player). Movement / camera / health tuning. Values target
// modern Call of Duty feel translated to a robed wizard (see NOTES.md).
const deg = (d) => (d * Math.PI) / 180;

export const TUNING = {
  // capsule
  radius: 0.34,
  standHeight: 1.8,
  crouchHeight: 1.2,
  // eye heights (feet -> eye)
  standEye: 1.62,
  crouchEye: 1.08,
  slideEye: 0.9,
  // ground speeds (m/s)
  walkSpeed: 4.6,
  sprintSpeed: 6.6,
  crouchSpeed: 2.6,
  backMul: 0.82,          // back-pedal
  strafeMul: 0.92,        // pure strafe
  adsMul: 0.62,           // while fully aimed
  groundAccel: 46,
  groundDecel: 34,
  sprintAccel: 14,        // walk -> sprint ramp
  sprintCone: 0.64,       // cos(50°): wish direction must be this "forward" to sprint
  // air
  gravity: 20,
  jumpApex: 1.0,
  airAccel: 7.5,
  coyote: 0.1,
  jumpBuffer: 0.12,
  terminal: 55,
  hardLanding: 8.5,       // impact speed that costs momentum
  // stepping
  stepHeight: 0.45,
  snap: 0.45,
  // slide
  slide: {
    boost: 1.9, maxEntry: 9.2, minEntry: 5.0, duration: 0.9, endSpeed: 2.4,
    decel0: 3.4, decel1: 7.4, steer: deg(70), cooldown: 0.4, slope: 0.85,
    fireLock: 0.18, cancelAfter: 0.12, roll: deg(3.5),
  },
  // mantle / vault
  mantle: {
    min: 0.55, max: 2.0, vaultMin: 0.45, vaultMax: 1.15, vaultDepth: 1.0,
    reach: 0.62, facing: 0.62, dur: 0.34, durPerM: 0.11, vaultDur: 0.44,
    exitSpeed: 1.8, dip: 0.17, pitch: deg(5.5), roll: deg(3.2),
  },
  // lean
  lean: { offset: 0.45, roll: deg(9), drop: 0.05, k: 150, zeta: 1.0, probe: 0.2 },
  // camera
  camera: {
    baseFov: 72, sprintFov: 6, slideFov: 5, mantleFov: 2, dashFov: 8,
    eyeK: 240, eyeZeta: 0.92,
    landK: 150, landZeta: 0.55, landGain: 0.22, landMax: 3.2,
    landPitchK: 120, landPitchZeta: 0.6, landPitchGain: 0.05,
    stepSmooth: 16,
    strafeRoll: deg(1.6), rollRate: 9,
    walkStep: 1.55, sprintStep: 2.05, crouchStep: 1.25,
    bobWalk: 0.018, bobSprint: 0.042, bobCrouch: 0.011,
    swayWalk: 0.011, swaySprint: 0.028,
    bobRoll: deg(0.45), bobPitch: deg(0.35),
    shakeYaw: deg(2.2), shakePitch: deg(2.6), shakeRoll: deg(3.6), shakePos: 0.022, shakeDecay: 1.5, shakeFreq: 19,
  },
  health: { max: 100, regenDelay: 4.0, regenRate: 45 },
  dash: { invulnTail: 0.1, exitSpeedMax: 7.5 },
};
