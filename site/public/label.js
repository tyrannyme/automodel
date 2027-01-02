// What is pressed into Pip's belly. Every number comes from the model's own file.
const at = (g, text, x, y, size, weight, space) => {
  g.font = `${weight} ${size}px "Instrument Sans"`;
  if ("letterSpacing" in g) g.letterSpacing = size * space + "px";
  g.fillText(text, x, y);
};

// Red: the letters. Green: the same, soft, for the slope of their edges.
export function pressed() {
  const W = 1280,
    H = 960,
    c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#fff";
  g.textAlign = "center";
  at(g, "Pip", W / 2, 262, 330, 700, -0.045);
  g.fillRect(150, 344, W - 300, 8);
  at(g, "16,644 triangles", W / 2, 470, 122, 650, -0.03);
  at(g, "6 colours, 1 mesh", W / 2, 574, 82, 550, -0.02);
  g.fillRect(290, 628, W - 580, 8);
  at(g, "GLB, 311 KB", W / 2, 738, 78, 550, -0.02);
  at(g, "Stackable cats", W / 2, 832, 78, 550, -0.02);
  at(g, "MIT licence", W / 2, 926, 78, 550, -0.02);
  const sharp = g.getImageData(0, 0, W, H);
  // soften without ctx.filter, which Safari lacks: draw it small, then large
  let from = c;
  for (const k of [2, 4]) {
    const s = document.createElement("canvas");
    s.width = W / k;
    s.height = H / k;
    const x = s.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(from, 0, 0, W / k, H / k);
    from = s;
  }
  g.imageSmoothingQuality = "high";
  g.drawImage(from, 0, 0, W, H);
  const soft = g.getImageData(0, 0, W, H);
  for (let i = 0; i < sharp.data.length; i += 4) sharp.data[i + 1] = soft.data[i];
  g.putImageData(sharp, 0, 0);
  return c;
}
