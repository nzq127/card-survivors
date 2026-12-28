export function startLoop(update: (dt: number) => void): void {
  let last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    update(dt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}