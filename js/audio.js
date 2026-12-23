// Synthesized positional sound. Web Audio starts only after a user gesture.
Game.audio = (() => {
  let ctx, engine;
  function unlock() {
    if (!window.AudioContext) return;
    ctx ||= new AudioContext();
    if (ctx.state === "suspended") ctx.resume();
  }
  function init() {
    for (const name of ["keydown", "pointerdown"]) window.addEventListener(name, unlock);
  }
  function place(node, p) {
    const cam = Game.scene.activeCamera,
      d = p.subtract(cam.position);
    const right = cam.getDirection(BABYLON.Axis.X);
    node.pan.pan.value = BABYLON.Scalar.Clamp(BABYLON.Vector3.Dot(d.normalizeToNew(), right), -1, 1);
    node.gain.gain.value = node.volume / (1 + d.length() / 65);
  }
  function tone(type, hz, volume, p) {
    const osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner();
    osc.type = type;
    osc.frequency.value = hz;
    osc.connect(gain).connect(pan).connect(ctx.destination);
    const node = { osc, gain, pan, volume };
    if (p) place(node, p);
    else gain.gain.value = volume;
    osc.start();
    return node;
  }
  function sound(kind, p) {
    if (!ctx) return;
    const lock = kind === "lock",
      blast = kind === "blast",
      duration = lock ? 0.12 : blast ? 1.25 : 0.22;
    const n = tone(
      lock ? "sine" : "sawtooth",
      lock ? 970 : blast ? 125 : 245,
      lock ? 0.08 : blast ? 0.32 : 0.1,
      p,
    );
    const t = ctx.currentTime + duration;
    n.osc.frequency.exponentialRampToValueAtTime(lock ? 1350 : 25, t);
    n.gain.gain.exponentialRampToValueAtTime(0.0001, t);
    n.osc.stop(t);
  }
  function update() {
    const air = Game.aircraft;
    if (!ctx || !air.running || !Game.player.active) {
      if (engine) {
        engine.osc.stop();
        engine = null;
      }
      return;
    }
    const jet = air.type === "jet";
    engine ||= tone(jet ? "sawtooth" : "triangle", 60, 0.045, air.position);
    engine.osc.frequency.value = jet ? 110 + air.speed * 1.4 : 52 + Math.sin(ctx.currentTime * 62) * 11;
    place(engine, air.position);
  }
  return { init, update, sound };
})();
