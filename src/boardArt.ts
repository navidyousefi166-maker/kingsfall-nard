// Fixed seed keeps the walnut grain stable across redraws and devices.
export function boardArt(resolution: number) {
  const canvas = document.createElement("canvas");
  canvas.width = resolution;
  canvas.height = Math.round((resolution * 9) / 13);
  const c = canvas.getContext("2d")!;
  c.scale(canvas.width / 1300, canvas.height / 900);
  let seed = 8;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const gold = c.createLinearGradient(0, 0, 0, 900);
  [
    "#703314",
    "#f8c56d",
    "#a15a24",
    "#ffe9b2",
    "#8e4514",
    "#fff4d6",
    "#b47235",
  ].forEach((col, i) => gold.addColorStop(i / 6, col));
  c.fillStyle = "#1f181b";
  c.fillRect(0, 0, 1300, 900);
  for (const start of [0, 700]) {
    for (let i = 0; i < 6; i++)
      for (const bottom of [0, 1]) {
        const x = start + i * 100,
          y = 900 * bottom;
        const g = c.createLinearGradient(x, 0, x + 100, 0);
        const pale = (i + bottom) % 2 === 0;
        g.addColorStop(0, pale ? "#d7985d" : "#7b3917");
        g.addColorStop(0.42, pale ? "#f7c788" : "#b86328");
        g.addColorStop(1, pale ? "#e7af73" : "#854420");
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 50, bottom ? 539 : 361);
        c.lineTo(x + 100, y);
        c.closePath();
        c.fill();
        c.strokeStyle = "#ffdea43d";
        c.lineWidth = 1.2;
        c.stroke();
      }
    // A small engraved coronet and lion, mirrored across the two leaves.
    c.save();
    c.translate(start + 300, 450);
    c.fillStyle = "#cb8340";
    c.globalAlpha = 0.86;
    c.fill(
      new Path2D(
        "M-53 -60L-25 -45L-20 -66L-7 -47L0 -73L7 -47L20 -66L25 -45L53 -60L39 -33Q0 -41 -39 -33Z M-39 -29Q0 -37 39 -29L37 -24Q0 -31 -37 -24Z",
      ),
    );
    for (const dir of [1, -1]) {
      c.save();
      c.scale(dir, 1);
      c.fill(
        new Path2D(
          "M0 -21 Q17 -22 31 -15L41 -21L48 -7L43 1L53 19L41 13L44 36L29 23L32 51L17 39L14 56L0 73V52Q18 47 20 24L33 13L37 -4L18 -8L6 2L8 16L21 23Q15 37 2 32L0 23L7 18L0 17Z M12 5L28 1L22 7L16 8Z M0 37L13 36L0 44Z",
        ),
      );
      c.restore();
    }
    c.restore();
    const vignette = c.createRadialGradient(
      start + 300,
      420,
      150,
      start + 300,
      430,
      540,
    );
    vignette.addColorStop(0, "#ffb96408");
    vignette.addColorStop(0.77, "#21080020");
    vignette.addColorStop(1, "#130501b5");
    c.fillStyle = vignette;
    c.fillRect(start, 0, 600, 900);
  }
  c.fillStyle = "#32150d";
  c.fillRect(600, 0, 100, 900);
  for (let i = 0; i < 4500; i++) {
    const x = rand() * 1300,
      y = rand() * 1120 - 220;
    const wave = 2 * Math.sin(x * 0.09) + Math.sin(y * 0.03);
    c.strokeStyle = rand() > 0.42 ? "#1f090415" : "#ffb77013";
    c.lineWidth = 0.2 + rand() * 1.5;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + wave, y + 68, x + wave / 2, y + rand() * 370);
    c.stroke();
  }
  for (const start of [0, 700]) {
    c.save();
    c.beginPath();
    c.rect(start, 0, 600, 900);
    c.clip();
    c.lineWidth = 21;
    c.strokeStyle = "#120602";
    c.shadowColor = "#080100";
    c.shadowBlur = 34;
    c.shadowOffsetY = 9;
    c.strokeRect(start - 7, -3, 614, 904);
    c.restore();
  }
  const ridge = c.createLinearGradient(600, 0, 700, 0);
  [
    "#140401",
    "#73412b",
    "#442518",
    "#1a0907",
    "#73402a",
    "#542216",
    "#1c0c06",
  ].forEach((col, i) => ridge.addColorStop(i / 6, col));
  c.fillStyle = ridge;
  c.fillRect(605, 0, 90, 900);
  c.fillStyle = gold;
  for (const x of [605, 646, 652, 692]) c.fillRect(x, 0, 3, 900);
  for (const y of [81, 730])
    for (const x of [627, 645, 660]) {
      const brass = c.createLinearGradient(x, 0, x + 14, 0);
      brass.addColorStop(0, "#b16924");
      brass.addColorStop(0.35, "#fff5b4");
      brass.addColorStop(0.7, "#db9437");
      brass.addColorStop(1, "#703005");
      c.fillStyle = brass;
      c.fillRect(x, y, 14, 89);
      c.fillStyle = "#58351d";
      for (const off of [10, 78]) {
        c.beginPath();
        c.arc(x + 7, y + off, 3, 0, Math.PI * 2);
        c.fill();
      }
    }
  return canvas;
}
