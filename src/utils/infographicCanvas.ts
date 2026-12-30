import { ReportDraft, UnitFolderItem, formatThaiDateLong, getGrandTotal, getSectionTotal } from '../types/report';

export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1528;

const CREST_SRC = `${import.meta.env.BASE_URL}assets/aistudio/1798548146550_537e1148.jpg`;
let cachedCrestPromise: Promise<HTMLImageElement | null> | null = null;

function loadCrestImage(): Promise<HTMLImageElement | null> {
  if (!cachedCrestPromise) {
    cachedCrestPromise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = CREST_SRC;
    });
  }
  return cachedCrestPromise;
}

async function ensureFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load('700 44px "Kanit"'),
      document.fonts.load('800 84px "Kanit"'),
      document.fonts.load('600 36px "Kanit"'),
      document.fonts.load('500 28px "Kanit"'),
    ]);
    await document.fonts.ready;
  } catch {
    // Proceed with fallback system Thai font
  }
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawSkyAndClouds(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0C9BF5');
  sky.addColorStop(0.18, '#53C2FB');
  sky.addColorStop(0.38, '#B8E8FE');
  sky.addColorStop(0.62, '#EAF8FF');
  sky.addColorStop(0.84, '#BFEAFF');
  sky.addColorStop(1, '#79D1FC');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Subtle sunlit radial glow near top center behind crest
  const sunGlow = ctx.createRadialGradient(w / 2, 130, 30, w / 2, 130, 460);
  sunGlow.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  sunGlow.addColorStop(0.45, 'rgba(255, 255, 255, 0.28)');
  sunGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, 620);

  // Soft white fluffy cloud bands
  const drawCloudPuff = (cx: number, cy: number, r: number, alpha = 0.86) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.fill();
  };

  // Top-left clouds
  drawCloudPuff(110, 175, 76, 0.82);
  drawCloudPuff(180, 150, 88, 0.88);
  drawCloudPuff(265, 180, 74, 0.84);
  drawCloudPuff(340, 200, 58, 0.8);

  // Top-right clouds
  drawCloudPuff(980, 170, 82, 0.82);
  drawCloudPuff(895, 145, 92, 0.88);
  drawCloudPuff(805, 175, 78, 0.84);
  drawCloudPuff(730, 198, 60, 0.8);

  // Mid soft clouds
  drawCloudPuff(55, 510, 110, 0.55);
  drawCloudPuff(1030, 560, 120, 0.55);
  drawCloudPuff(80, 960, 125, 0.62);
  drawCloudPuff(1010, 1020, 130, 0.6);

  // Wide white cloud base across bottom-middle
  ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.fillRect(0, 210, w, 90);
}

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  width: number,
  angle: number,
  color1: string,
  color2: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const grad = ctx.createLinearGradient(0, -width, length, width);
  grad.addColorStop(0, color1);
  grad.addColorStop(1, color2);

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(length * 0.3, -width, length * 0.72, -width * 0.9, length, 0);
  ctx.bezierCurveTo(length * 0.72, width * 0.9, length * 0.3, width, 0, 0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Center leaf vein
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.lineWidth = Math.max(1.5, width * 0.08);
  ctx.beginPath();
  ctx.moveTo(length * 0.08, 0);
  ctx.quadraticCurveTo(length * 0.5, -width * 0.08, length * 0.9, 0);
  ctx.stroke();

  ctx.restore();
}

function drawLeafSprayTopLeft(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  drawLeaf(ctx, -18, 12, 165, 36, 0.14, '#1F8E24', '#69D632');
  drawLeaf(ctx, -16, 48, 150, 34, 0.42, '#1A7D1E', '#7AE03B');
  drawLeaf(ctx, -12, 95, 130, 30, 0.72, '#17751D', '#5AC929');
  drawLeaf(ctx, -20, 145, 120, 26, -0.18, '#289D24', '#8BE64B');
  drawLeaf(ctx, 20, 20, 118, 28, 0.88, '#30AA2A', '#92EB55');
  drawLeaf(ctx, -8, 195, 110, 26, -0.52, '#1E8D22', '#64D22E');
  ctx.restore();
}

function drawLeafSprayTopRight(ctx: CanvasRenderingContext2D, w: number): void {
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  drawLeafSprayTopLeft(ctx);
  ctx.restore();
}

function drawLeafSprayBottomLeft(ctx: CanvasRenderingContext2D, h: number): void {
  ctx.save();
  drawLeaf(ctx, -14, h - 135, 145, 32, -1.05, '#1D8C22', '#6CD732');
  drawLeaf(ctx, -14, h - 130, 165, 36, -0.68, '#27A127', '#89E547');
  drawLeaf(ctx, -10, h - 122, 145, 30, -0.35, '#1B8220', '#5CCC2A');
  drawLeaf(ctx, 5, h - 115, 112, 24, -1.35, '#34B42F', '#9AEF58');
  drawLeaf(ctx, 2, h - 115, 108, 22, -0.05, '#1F8E24', '#72DC3A');
  ctx.restore();
}

function drawLeafSprayBottomRight(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.translate(w, h - 10);
  ctx.scale(-1, 1);
  drawLeaf(ctx, -16, -125, 140, 30, -1.12, '#1D8C22', '#6CD732');
  drawLeaf(ctx, -14, -118, 155, 34, -0.74, '#27A127', '#89E547');
  drawLeaf(ctx, -10, -108, 130, 28, -0.4, '#1B8220', '#5CCC2A');
  ctx.restore();
}

function drawBottomWaves(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // Back bright blue wave
  ctx.beginPath();
  ctx.moveTo(0, h - 125);
  ctx.bezierCurveTo(w * 0.25, h - 170, w * 0.56, h - 42, w, h - 105);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  const waveBack = ctx.createLinearGradient(0, h - 150, 0, h);
  waveBack.addColorStop(0, '#1298EE');
  waveBack.addColorStop(1, '#035CB8');
  ctx.fillStyle = waveBack;
  ctx.fill();

  // Golden yellow ribbon wave
  ctx.beginPath();
  ctx.moveTo(0, h - 98);
  ctx.bezierCurveTo(w * 0.22, h - 140, w * 0.52, h - 22, w, h - 80);
  ctx.lineTo(w, h - 48);
  ctx.bezierCurveTo(w * 0.52, h + 6, w * 0.22, h - 108, 0, h - 68);
  ctx.closePath();
  const goldWave = ctx.createLinearGradient(0, h - 120, w, h - 20);
  goldWave.addColorStop(0, '#FFD400');
  goldWave.addColorStop(0.5, '#FFE84D');
  goldWave.addColorStop(1, '#FFB800');
  ctx.fillStyle = goldWave;
  ctx.fill();

  // Deep royal navy front wave
  ctx.beginPath();
  ctx.moveTo(0, h - 68);
  ctx.bezierCurveTo(w * 0.24, h - 108, w * 0.54, h + 8, w, h - 46);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  const navyWave = ctx.createLinearGradient(0, h - 80, w, h);
  navyWave.addColorStop(0, '#004DA8');
  navyWave.addColorStop(0.55, '#0763C9');
  navyWave.addColorStop(1, '#013A80');
  ctx.fillStyle = navyWave;
  ctx.fill();
}

function drawYellowFolders(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.translate(w - 96, h - 74);
  ctx.scale(0.84, 0.84);
  ctx.rotate(-0.14);

  // Soft shadow on wave
  ctx.fillStyle = 'rgba(2, 42, 92, 0.35)';
  ctx.beginPath();
  ctx.ellipse(4, 72, 92, 20, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Back folder
  roundRectPath(ctx, -50, -68, 128, 146, 14);
  ctx.fillStyle = '#F5A600';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#C97B00';
  ctx.stroke();

  // Folder tab
  roundRectPath(ctx, -38, -84, 62, 26, 8);
  ctx.fillStyle = '#FFC619';
  ctx.fill();
  ctx.stroke();

  // Front sheets peek
  roundRectPath(ctx, -60, -56, 124, 138, 12);
  ctx.fillStyle = '#FFF9DB';
  ctx.fill();

  // Front folder cover
  ctx.save();
  ctx.rotate(0.06);
  const fGrad = ctx.createLinearGradient(-64, -52, 68, 86);
  fGrad.addColorStop(0, '#FFE45C');
  fGrad.addColorStop(0.55, '#FFCC1F');
  fGrad.addColorStop(1, '#F29D00');
  roundRectPath(ctx, -68, -50, 126, 140, 14);
  ctx.fillStyle = fGrad;
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#D48400';
  ctx.stroke();

  // Subtle shine stripe
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-50, -34);
  ctx.lineTo(36, -34);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawTopEmblemAndRibbons(
  ctx: CanvasRenderingContext2D,
  w: number,
  crestImg: HTMLImageElement | null,
): void {
  const cy = 122;
  const radius = 104;

  // Left & Right yellow + navy horizontal ribbon bars
  const drawSideRibbons = (dir: -1 | 1) => {
    const startX = w / 2 + dir * (radius + 6);
    const barW = 290;

    // Yellow bar
    ctx.beginPath();
    ctx.moveTo(startX, cy - 12);
    ctx.lineTo(startX + dir * barW, cy - 12);
    ctx.lineTo(startX + dir * (barW - 14), cy + 5);
    ctx.lineTo(startX, cy + 5);
    ctx.closePath();
    const yg = ctx.createLinearGradient(0, cy - 12, 0, cy + 5);
    yg.addColorStop(0, '#FFE94D');
    yg.addColorStop(1, '#F5B800');
    ctx.fillStyle = yg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Navy bar
    ctx.beginPath();
    ctx.moveTo(startX, cy + 12);
    ctx.lineTo(startX + dir * (barW - 18), cy + 12);
    ctx.lineTo(startX + dir * (barW - 34), cy + 29);
    ctx.lineTo(startX, cy + 29);
    ctx.closePath();
    const ng = ctx.createLinearGradient(0, cy + 12, 0, cy + 29);
    ng.addColorStop(0, '#0D529E');
    ng.addColorStop(1, '#062E63');
    ctx.fillStyle = ng;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  };

  drawSideRibbons(-1);
  drawSideRibbons(1);

  // White outer halo & shadow for crest
  ctx.save();
  ctx.shadowColor = 'rgba(0, 60, 120, 0.25)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.arc(w / 2, cy, radius + 5, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Clip authentic R.151 crest cleanly inside circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(w / 2, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(w / 2 - radius, cy - radius, radius * 2, radius * 2);

  if (crestImg) {
    // Draw the crisp shield logo preserving its exact aspect ratio inside the circular emblem
    const natW = crestImg.naturalWidth || 382;
    const natH = crestImg.naturalHeight || 473;
    const aspect = natW / natH;
    const drawH = radius * 1.84;
    const drawW = drawH * aspect;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(crestImg, w / 2 - drawW / 2, cy - drawH / 2 + 2, drawW, drawH);
  } else {
    // Fallback red shield emblem if asset ever fails
    ctx.fillStyle = '#C81E1E';
    ctx.beginPath();
    ctx.moveTo(w / 2, cy - 68);
    ctx.lineTo(w / 2 + 48, cy - 42);
    ctx.lineTo(w / 2 + 56, cy + 40);
    ctx.lineTo(w / 2, cy + 72);
    ctx.lineTo(w / 2 - 56, cy + 40);
    ctx.lineTo(w / 2 - 48, cy - 42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFD700';
    ctx.font = '700 28px "Kanit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ร.151', w / 2, cy + 2);
  }
  ctx.restore();

  // Crisp gold ring border
  ctx.beginPath();
  ctx.arc(w / 2, cy, radius, 0, Math.PI * 2);
  const ringGrad = ctx.createLinearGradient(w / 2 - radius, cy - radius, w / 2 + radius, cy + radius);
  ringGrad.addColorStop(0, '#FFD43B');
  ringGrad.addColorStop(0.5, '#FFF099');
  ringGrad.addColorStop(1, '#E6A100');
  ctx.lineWidth = 6;
  ctx.strokeStyle = ringGrad;
  ctx.stroke();
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontWeight: number,
  baseSize: number,
  minSize: number,
  color: string,
  align: CanvasTextAlign = 'center',
): number {
  let size = baseSize;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  while (size >= minSize) {
    ctx.font = `${fontWeight} ${size}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  return size;
}

function drawTitleBanner(ctx: CanvasRenderingContext2D, w: number, titleText: string): void {
  const x = 44;
  const y = 246;
  const bw = w - 88;
  const bh = 96;

  // Soft shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 74, 153, 0.2)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  roundRectPath(ctx, x, y, bw, bh, bh / 2);
  const bg = ctx.createLinearGradient(0, y, 0, y + bh);
  bg.addColorStop(0, '#CBEBFF');
  bg.addColorStop(0.45, '#A6DDFF');
  bg.addColorStop(1, '#84CCFF');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  // Inner white glossy rim
  roundRectPath(ctx, x + 5, y + 5, bw - 10, bh - 10, (bh - 10) / 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke();

  // Outer blue border
  roundRectPath(ctx, x, y, bw, bh, bh / 2);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#3891DF';
  ctx.stroke();

  drawFittedText(ctx, titleText, w / 2, y + bh / 2 + 2, bw - 68, 700, 52, 28, '#083D78', 'center');
}

function drawCalendarClockIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Main calendar body
  roundRectPath(ctx, -44, -36, 86, 78, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#1E4E8C';
  ctx.stroke();

  // Blue header bar
  ctx.save();
  roundRectPath(ctx, -44, -36, 86, 26, 10);
  ctx.clip();
  ctx.fillStyle = '#2B7EE6';
  ctx.fillRect(-46, -38, 90, 28);
  ctx.restore();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1E4E8C';
  ctx.beginPath();
  ctx.moveTo(-44, -10);
  ctx.lineTo(42, -10);
  ctx.stroke();

  // Calendar rings
  [-24, 22].forEach((rx) => {
    roundRectPath(ctx, rx - 6, -47, 12, 22, 6);
    ctx.fillStyle = '#E63946';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#1E4E8C';
    ctx.stroke();
  });

  // Grid cells
  ctx.fillStyle = '#A8D2FA';
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      if (row === 1 && col === 3) continue;
      ctx.fillRect(-34 + col * 17, 1 + row * 15, 11, 10);
    }
  }

  // Clock badge bottom-right
  ctx.beginPath();
  ctx.arc(32, 28, 22, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1E4E8C';
  ctx.stroke();

  // Clock hands
  ctx.beginPath();
  ctx.moveTo(32, 28);
  ctx.lineTo(32, 16);
  ctx.moveTo(32, 28);
  ctx.lineTo(41, 31);
  ctx.strokeStyle = '#1E4E8C';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

function drawBurstTicks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: -1 | 1,
  color = '#FFC700',
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';

  const rays = [
    { a: -0.62, r1: 8, r2: 26 },
    { a: 0, r1: 10, r2: 30 },
    { a: 0.62, r1: 8, r2: 26 },
  ];
  for (const ray of rays) {
    ctx.beginPath();
    ctx.moveTo(dir * Math.cos(ray.a) * ray.r1, Math.sin(ray.a) * ray.r1);
    ctx.lineTo(dir * Math.cos(ray.a) * ray.r2, Math.sin(ray.a) * ray.r2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDateBanner(ctx: CanvasRenderingContext2D, w: number, dateIso: string): void {
  const x = 82;
  const y = 368;
  const bw = w - 164;
  const bh = 86;

  // Yellow capsule
  ctx.save();
  ctx.shadowColor = 'rgba(200, 140, 0, 0.16)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;
  roundRectPath(ctx, x, y, bw, bh, bh / 2);
  const bg = ctx.createLinearGradient(0, y, 0, y + bh);
  bg.addColorStop(0, '#FFF8CC');
  bg.addColorStop(1, '#FFE88A');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  roundRectPath(ctx, x, y, bw, bh, bh / 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#EBB726';
  ctx.stroke();

  // Burst ticks on left & right outside banner
  drawBurstTicks(ctx, x - 18, y + bh / 2, -1, '#FFC400');
  drawBurstTicks(ctx, x + bw + 18, y + bh / 2, 1, '#FFC400');

  // Calendar icon on left
  drawCalendarClockIcon(ctx, x + 104, y + bh / 2 - 2);

  // Date text
  const label = `ประจำวันที่ ${formatThaiDateLong(dateIso)}`;
  drawFittedText(ctx, label, x + 188, y + bh / 2 + 2, bw - 220, 700, 48, 28, '#08325E', 'left');
}

function drawCurlyBrace(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  bottomY: number,
  braceWidth: number,
  color: string,
): void {
  const midY = (topY + bottomY) / 2;
  const r = Math.min(22, (bottomY - topY) / 4);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(x, topY);
  ctx.quadraticCurveTo(x + braceWidth * 0.52, topY, x + braceWidth * 0.52, topY + r);
  ctx.lineTo(x + braceWidth * 0.52, midY - r);
  ctx.quadraticCurveTo(x + braceWidth * 0.52, midY, x + braceWidth, midY);
  ctx.quadraticCurveTo(x + braceWidth * 0.52, midY, x + braceWidth * 0.52, midY + r);
  ctx.lineTo(x + braceWidth * 0.52, bottomY - r);
  ctx.quadraticCurveTo(x + braceWidth * 0.52, bottomY, x, bottomY);
  ctx.stroke();

  ctx.restore();
}

interface SectionTheme {
  headerTop: string;
  headerBottom: string;
  headerBorder: string;
  cardBorder: string;
  bullet: string;
  countPillBg: string;
  countText: string;
  brace: string;
  sumBoxBg: string;
  sumBoxBorder: string;
  sumNumber: string;
}

const GREEN_THEME: SectionTheme = {
  headerTop: '#78DC2A',
  headerBottom: '#2B9408',
  headerBorder: '#FFFFFF',
  cardBorder: '#3AA614',
  bullet: '#56C61A',
  countPillBg: '#D8F5C4',
  countText: '#1F7A04',
  brace: '#21750B',
  sumBoxBg: '#DFF7C9',
  sumBoxBorder: '#79CC41',
  sumNumber: '#1D7A05',
};

const BLUE_THEME: SectionTheme = {
  headerTop: '#36A3FF',
  headerBottom: '#0652B8',
  headerBorder: '#FFFFFF',
  cardBorder: '#2688EA',
  bullet: '#1D84F0',
  countPillBg: '#CEE8FF',
  countText: '#0950A8',
  brace: '#0A55B8',
  sumBoxBg: '#D6ECFF',
  sumBoxBorder: '#4BA4F5',
  sumNumber: '#074DA8',
};

function drawSectionCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  topY: number,
  cardH: number,
  headerTitle: string,
  items: UnitFolderItem[],
  totalCount: number,
  theme: SectionTheme,
): void {
  const cardX = 34;
  const cardW = w - 68;
  const cardBodyTop = topY + 34;
  const cardBodyH = cardH - 34;

  // Outer card white surface with drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(10, 60, 100, 0.12)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 7;
  roundRectPath(ctx, cardX, cardBodyTop, cardW, cardBodyH, 42);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  roundRectPath(ctx, cardX, cardBodyTop, cardW, cardBodyH, 42);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = theme.cardBorder;
  ctx.stroke();

  // Header glossy pill overlapping top edge
  const pillW = Math.min(cardW - 140, Math.max(600, headerTitle.length * 36 + 110));
  const pillX = w / 2 - pillW / 2;
  const pillY = topY;
  const pillH = 82;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 40, 80, 0.2)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;
  roundRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  const hGrad = ctx.createLinearGradient(0, pillY, 0, pillY + pillH);
  hGrad.addColorStop(0, theme.headerTop);
  hGrad.addColorStop(0.5, theme.headerTop);
  hGrad.addColorStop(1, theme.headerBottom);
  ctx.fillStyle = hGrad;
  ctx.fill();
  ctx.restore();

  // White outline around header pill
  roundRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = theme.headerBorder;
  ctx.stroke();

  // Subtle glossy highlight inside header pill
  ctx.save();
  roundRectPath(ctx, pillX + 18, pillY + 8, pillW - 36, pillH * 0.34, 20);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
  ctx.fill();
  ctx.restore();

  drawFittedText(ctx, headerTitle, w / 2, pillY + pillH / 2 + 2, pillW - 60, 700, 50, 30, '#FFFFFF', 'center');

  // Content geometry inside card with generous breathing room
  const innerTop = pillY + pillH + 26;
  const innerBottom = cardBodyTop + cardBodyH - 28;
  const innerH = innerBottom - innerTop;

  // Summary box on right (slightly slimmer so left name column stays roomy)
  const sumW = 208;
  const sumH = Math.min(220, Math.max(176, innerH - 20));
  const sumX = cardX + cardW - sumW - 24;
  const sumY = innerTop + (innerH - sumH) / 2;

  // Soft summary box
  roundRectPath(ctx, sumX, sumY, sumW, sumH, 36);
  ctx.fillStyle = theme.sumBoxBg;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = theme.sumBoxBorder;
  ctx.stroke();

  // Small yellow outward rays at top-right corner of summary box
  ctx.save();
  ctx.translate(sumX + sumW - 8, sumY + 6);
  ctx.rotate(-0.62);
  drawBurstTicks(ctx, 4, 0, 1, '#FFC400');
  ctx.restore();

  // Summary text
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0B355B';
  ctx.font = '700 30px "Kanit", "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('รวมทั้งสิ้น', sumX + sumW / 2, sumY + sumH * 0.23);

  const totalStr = String(totalCount);
  const sumNumSize = totalStr.length >= 3 ? 72 : 90;
  ctx.fillStyle = theme.sumNumber;
  ctx.font = `800 ${sumNumSize}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
  ctx.fillText(totalStr, sumX + sumW / 2, sumY + sumH * 0.56);

  ctx.fillStyle = '#0B355B';
  ctx.font = '700 30px "Kanit", "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('แฟ้ม', sumX + sumW / 2, sumY + sumH * 0.84);

  // Curly brace between items and summary box
  const braceX = sumX - 54;
  const braceTop = innerTop + 6;
  const braceBottom = innerBottom - 6;
  drawCurlyBrace(ctx, braceX, braceTop, braceBottom, 36, theme.brace);

  // Item rows with crisp vertical rhythm
  const displayItems = items.length > 0 ? items : [{ id: 'empty', name: 'ไม่มีรายการ', count: 0 }];
  const rowCount = displayItems.length;
  const rowStep = innerH / rowCount;
  const rowFontSize = rowCount >= 7 ? 32 : rowCount >= 5 ? 35 : 37;
  const numFontSize = rowCount >= 7 ? 34 : 38;
  const bulletR = rowCount >= 7 ? 11 : 12.5;

  const bulletX = cardX + 58;
  const nameX = bulletX + 34;
  const qtyStartX = cardX + 412;
  const pillCenterX = cardX + 566;
  const unitLabelX = cardX + 626;
  const maxNameWidth = qtyStartX - nameX - 24;

  displayItems.forEach((item, idx) => {
    const ry = innerTop + rowStep * idx + rowStep / 2;

    // Colored circular bullet dot
    ctx.beginPath();
    ctx.arc(bulletX, ry, bulletR, 0, Math.PI * 2);
    ctx.fillStyle = theme.bullet;
    ctx.fill();

    // Unit name (auto-fits smoothly so long names like "คณะทำงานฯ คณะที่ 3" never touch "จำนวน")
    drawFittedText(ctx, item.name, nameX, ry + 1, maxNameWidth, 600, rowFontSize, 22, '#082E54', 'left');

    // "จำนวน" label
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#082E54';
    ctx.font = `600 ${Math.max(28, rowFontSize - 2)}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
    ctx.fillText('จำนวน', qtyStartX, ry + 1);

    // Count rounded capsule (always comfortably tall & readable!)
    const countStr = String(Math.max(0, Math.floor(item.count || 0)));
    const cpW = Math.max(66, Math.min(96, countStr.length * 24 + 38));
    const cpH = Math.min(44, Math.max(36, rowStep - 14));
    roundRectPath(ctx, pillCenterX - cpW / 2, ry - cpH / 2, cpW, cpH, cpH / 2);
    ctx.fillStyle = theme.countPillBg;
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.countText;
    const fittedNumSize = countStr.length >= 3 ? numFontSize - 8 : numFontSize;
    ctx.font = `700 ${fittedNumSize}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
    ctx.fillText(countStr, pillCenterX, ry + 2);

    // "แฟ้ม" label
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#082E54';
    ctx.font = `600 ${Math.max(28, rowFontSize - 2)}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
    ctx.fillText('แฟ้ม', unitLabelX, ry + 1);
  });
}

function drawGrandTotalBanner(
  ctx: CanvasRenderingContext2D,
  w: number,
  y: number,
  grandTotal: number,
  isApproved = false,
): void {
  const x = 44;
  const bw = w - 88;
  const bh = 126;

  ctx.save();
  ctx.shadowColor = 'rgba(180, 120, 0, 0.18)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 7;
  roundRectPath(ctx, x, y, bw, bh, bh / 2);
  const bg = ctx.createLinearGradient(0, y, 0, y + bh);
  bg.addColorStop(0, '#FFF8C4');
  bg.addColorStop(1, '#FFE680');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  roundRectPath(ctx, x, y, bw, bh, bh / 2);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#EBB726';
  ctx.stroke();

  const prefixText = isApproved ? 'อนุมัติ รวมทั้งหมด ' : 'รวมทั้งหมด ';
  const numText = String(grandTotal);
  const suffixText = ' แฟ้ม';

  const maxTextWidth = bw - 88;
  let labelFontSize = isApproved ? 56 : 66;
  let numFontSize = numText.length >= 4 ? 76 : numText.length >= 3 ? 86 : isApproved ? 88 : 98;
  let gap = isApproved ? 16 : 22;

  ctx.textBaseline = 'middle';
  let wPrefix = 0;
  let wNum = 0;
  let wSuffix = 0;
  let totalWidth = 0;

  while (labelFontSize >= 34) {
    ctx.font = `700 ${labelFontSize}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
    wPrefix = ctx.measureText(prefixText).width;
    wSuffix = ctx.measureText(suffixText).width;

    ctx.font = `800 ${numFontSize}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
    wNum = ctx.measureText(numText).width;

    totalWidth = wPrefix + wNum + wSuffix + gap * 2;
    if (totalWidth <= maxTextWidth) break;
    labelFontSize -= 3;
    numFontSize = Math.max(48, numFontSize - 4);
    gap = Math.max(10, gap - 1);
  }

  let cursorX = w / 2 - totalWidth / 2;
  const midY = y + bh / 2;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#073059';
  ctx.font = `700 ${labelFontSize}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
  ctx.fillText(prefixText, cursorX, midY + 3);
  cursorX += wPrefix + gap;

  const numStartX = cursorX;
  ctx.fillStyle = '#D90B0B';
  ctx.font = `800 ${numFontSize}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
  ctx.fillText(numText, cursorX, midY + 1);
  cursorX += wNum + gap;

  // Dynamic curved red underline beneath total number
  ctx.beginPath();
  ctx.moveTo(numStartX - 14, midY + Math.round(numFontSize * 0.46));
  ctx.quadraticCurveTo(
    numStartX + wNum / 2 + 10,
    midY + Math.round(numFontSize * 0.34),
    numStartX + wNum + 30,
    midY + Math.round(numFontSize * 0.48),
  );
  ctx.strokeStyle = '#E01E1E';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.fillStyle = '#073059';
  ctx.font = `700 ${labelFontSize}px "Kanit", "IBM Plex Sans Thai", sans-serif`;
  ctx.fillText(suffixText, cursorX, midY + 3);
}

function computeSectionCardHeight(rowCount: number): number {
  const safeCount = Math.max(1, rowCount);
  const rowStep = safeCount <= 3 ? 64 : safeCount <= 5 ? 58 : safeCount <= 7 ? 56 : 54;
  const innerH = Math.max(216, safeCount * rowStep);
  // 82px pill overlap + 26px top inner padding + innerH + 28px bottom inner padding
  return 136 + innerH;
}

export async function renderReportToCanvas(
  canvas: HTMLCanvasElement,
  report: ReportDraft,
): Promise<{ width: number; height: number }> {
  await ensureFontsLoaded();
  const crestImg = await loadCrestImage();

  const cmdItems = report.hideZeroItems
    ? report.commanderItems.filter((i) => i.count > 0)
    : report.commanderItems;
  const depItems = report.hideZeroItems
    ? report.deputyItems.filter((i) => i.count > 0)
    : report.deputyItems;

  const cmdTotal = getSectionTotal(report.commanderItems);
  const depTotal = getSectionTotal(report.deputyItems);
  const grandTotal = getGrandTotal(report);

  // Dynamically grow canvas height so rows NEVER feel cramped or squished
  const sectionStartY = 478;
  const sectionGap = 30;
  const cmdCardH = computeSectionCardHeight(cmdItems.length);
  const depCardH = computeSectionCardHeight(depItems.length);
  const totalBannerY = sectionStartY + cmdCardH + sectionGap + depCardH + 30;
  const footerY = totalBannerY + 126 + 44;
  const extraReporterH = report.showReporterOnImage && report.reporterName.trim() ? 38 : 0;
  const dynamicHeight = Math.max(CANVAS_HEIGHT, footerY + extraReporterH + 168);

  canvas.width = CANVAS_WIDTH;
  canvas.height = dynamicHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { width: CANVAS_WIDTH, height: dynamicHeight };

  const w = CANVAS_WIDTH;
  const h = dynamicHeight;

  ctx.clearRect(0, 0, w, h);

  // 1. Background sky & clouds
  drawSkyAndClouds(ctx, w, h);

  // 2. Corner foliage sprays
  drawLeafSprayTopLeft(ctx);
  drawLeafSprayTopRight(ctx, w);
  drawLeafSprayBottomLeft(ctx, h);
  drawLeafSprayBottomRight(ctx, w, h);

  // 3. Bottom waves
  drawBottomWaves(ctx, w, h);

  // 4. Top emblem & flanking horizontal ribbons
  drawTopEmblemAndRibbons(ctx, w, crestImg);

  // 5. Title & Date banners
  drawTitleBanner(ctx, w, report.titleText);
  drawDateBanner(ctx, w, report.dateIso);

  // 6. Spacious Section Cards
  drawSectionCard(
    ctx,
    w,
    sectionStartY,
    cmdCardH,
    report.commanderSectionTitle,
    cmdItems,
    cmdTotal,
    GREEN_THEME,
  );

  drawSectionCard(
    ctx,
    w,
    sectionStartY + cmdCardH + sectionGap,
    depCardH,
    report.deputySectionTitle,
    depItems,
    depTotal,
    BLUE_THEME,
  );

  // 7. Grand total yellow banner
  drawGrandTotalBanner(ctx, w, totalBannerY, grandTotal, Boolean(report.isCommanderApproved));

  // 8. Footer note line (generous clearance above waves & bottom-right folder)
  if (report.footerNote.trim()) {
    drawFittedText(
      ctx,
      report.footerNote.trim(),
      w / 2,
      footerY,
      w - 220,
      700,
      30,
      20,
      '#082D54',
      'center',
    );
  }

  if (report.showReporterOnImage && report.reporterName.trim()) {
    drawFittedText(
      ctx,
      `ผู้รายงาน: ${report.reporterName.trim()}`,
      w / 2,
      footerY + 38,
      w - 280,
      500,
      22,
      16,
      '#144675',
      'center',
    );
  }

  // 9. Tilted golden folders in bottom right
  drawYellowFolders(ctx, w, h);

  return { width: w, height: h };
}

export function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.94): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}
