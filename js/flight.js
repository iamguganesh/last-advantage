// SI units. Integrate world-space velocity in short steps so slopes cannot
// lift a moving aircraft and handling is consistent across render rates.
Game.flight = (() => {
  const bound = (x, a, b) => Math.max(a, Math.min(b, x));
  const damp = (x, to, k, h) => to + (x - to) * Math.exp(-k * h);
  function start(yaw) {
    return {
      yaw,
      roll: 0,
      pitch: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      speed: 0,
      height: 0,
      grounded: true,
      stall: false,
      rpm: 0,
      damage: 0,
    };
  }
  function step(s, p, model, isJet, dt, power, steer, lift, terrain, limit) {
    const n = Math.max(1, Math.ceil(dt * 100)),
      h = dt / n;
    s.damage = 0;
    for (let i = 0; i < n; i++) {
      const edge = Math.max(Math.abs(p.x), Math.abs(p.z));
      // Assisted turn before the edge of the map, without snapping the heading.
      const inward = Math.atan2(-p.x, -p.z) - s.yaw;
      const angle = Math.atan2(Math.sin(inward), Math.cos(inward));
      const margin = isJet ? Math.max(80, s.speed * 2.6) : 65;
      const returning = edge > limit - margin && Math.abs(angle) > 1.15;
      const turn = returning ? Math.sign(angle) : steer;
      // Ease descent close to the ground. A stall still limits available lift.
      const collective = lift < 0 ? Math.max(lift, -0.25 - s.height / 18) : lift;
      const g = 9.81;
      if (isJet) {
        const v = s.speed;
        const drag = 15 * (v / model.speed) ** 2 + 3 * Math.abs(s.roll) + Math.max(0, s.vy) * 0.28;
        const braking = s.grounded && power <= 0 ? 9 : 0;
        s.speed = bound(v + h * (18 * power * (power>0?bound((s.height-1)/4,0,1):1) - drag - braking), 0, model.speed);
        const authority = bound((v - 20) / 25, 0, 1);
        s.roll = damp(s.roll, s.grounded ? 0 : -turn * (.12+.96*authority), 3, h);
        const rate = s.grounded
          ? turn * Math.min(0.65, v * 0.035)
          : turn*(1-authority)*.88 + ((-g * Math.tan(s.roll)) / Math.max(28, v)) * authority;
        s.yaw += h * (returning && !s.grounded ? turn * Math.max(0.62, Math.abs(rate)) : rate);
        s.vx = s.speed * Math.sin(s.yaw);
        s.vz = s.speed * Math.cos(s.yaw);
        // Blend vertical thrust into wing lift as forward speed increases.
        const fan=1-bound((v-24)/20,0,1);
        s.rpm=damp(s.rpm,fan,4,h);
        const maxLift = 1.28 * (v / 38) ** 2 + 2.25*fan;
        const trim = 1 + collective * 1.25 - s.vy * 0.125;
        const liftG = bound(trim, 0, maxLift) * Math.cos(s.roll);
        s.vy += h * g * (liftG - 1);
        s.stall = !s.grounded && maxLift * Math.cos(s.roll) < 0.95;
        s.pitch = damp(s.pitch, Math.atan2(s.vy, Math.max(v, 30))*authority + 0.065 * lift * authority, 4, h);
      } else {
        s.rpm = damp(s.rpm, 1, 1.8, h);
        s.yaw += h * turn * model.turn * s.rpm;
        s.pitch = damp(s.pitch, -0.42 * power, 3, h);
        s.roll = damp(s.roll, -0.32 * turn, 4, h);
        const target = power * (power < 0 ? 15 : model.speed);
        const response = (s.grounded ? 0.12 : 0.68) * s.rpm;
        s.vx = damp(s.vx, Math.sin(s.yaw) * target, response, h);
        s.vz = damp(s.vz, Math.cos(s.yaw) * target, response, h);
        s.speed = Math.hypot(s.vx, s.vz);
        const tilt = Math.cos(s.roll) * Math.cos(s.pitch);
        const thrust = bound(g / tilt + collective * 13 - s.vy * 1.12, 0, 23) * s.rpm * s.rpm;
        s.vy += h * (thrust * tilt - g);
      }
      if (s.height > model.ceiling - 12) s.vy = Math.min(s.vy, Math.max(0, model.ceiling - s.height));
      const lastFloor = p.y - s.height - 1.7;
      p.x = bound(p.x + h * s.vx, -limit, limit);
      p.z = bound(p.z + h * s.vz, -limit, limit);
      p.y += h * s.vy;
      const ground = terrain(p.x, p.z);
      s.height = p.y - ground - 1.7;
      if (s.height <= 0.0001) {
        const impact = (ground - lastFloor) / h - s.vy;
        if (!s.grounded || impact > 10)
          s.damage += Math.max(0, impact - 5) * 14 + Math.max(0, Math.abs(s.roll) - 0.3) * 80;
        p.y = ground + 1.7;
        s.vy = 0;
        s.height = 0;
        s.grounded = true;
        s.stall = false;
        if (s.damage >= 150) break;
      } else s.grounded = false;
    }
  }
  return { start, step };
})();
