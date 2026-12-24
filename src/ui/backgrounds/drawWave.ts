// Project the rows of a rippled surface from the far edge towards the viewer.
// A narrower pitch in depth near the folds makes the round dots bunch together.
export function drawWave(ctx: CanvasRenderingContext2D, width: number, height: number, time: number) {
  const { sin, cos, PI } = Math;
  const pitch = Math.max(6.6, width / 205);
  const span = Math.min(height * .57, width * .405);
  const top = (height - span) * .70;
  const rows = Math.max(26, Math.round(span * .62 / pitch));
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = 'black';

  for (let row = 0; row <= rows; row++) {
    const z = row / rows;
    const step = pitch * (.88 + .20 * z);
    const radius = pitch * (.072 + .18 * z);
    const angle = time * .23 + z * 4.9;
    const drift = .020 * sin(angle) + .012 * cos(2 * angle - time * .1);
    const center = .5 + drift;
    const count = Math.ceil(.60 * width / step);
    ctx.globalAlpha = (.06 + .94 * sin(z * PI / 2)) * .86;
    ctx.beginPath();
    for (let col = -count; col <= count; col++) {
      const u = .5 + col * step / width;
      const x = (center + u - .5 + .012 * sin(13 * u + angle)) * width;
      if (x < -radius || x > width + radius) continue;
      const crest = .123 * sin(6.7 * u - 2.99 + .52 * z + .26 * sin(time * .19));
      const roll = .094 * cos(12.2 * u - 3.3 * z + .36 * sin(time * .25)) * (1 - z * .52);
      const fold = .053 * sin(23 * u + 5.3 * z - time * .24);
      const ripple = .018 * cos(39 * u - 7.8 * z + time * .33);
      const y = top + span * (.062 + .31 * u + .56 * z + crest + roll + fold + ripple);
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, 2 * PI);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
