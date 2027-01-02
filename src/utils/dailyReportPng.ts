import { stripEmoji } from './emoji';

export interface DailyReportStats {
  totalQ: number;
  totalAnswered: number;
  accuracy: number;
  streak: number;
  totalDue: number;
  todayCount: number;
  subjectBars: Array<{ name: string; pct: number; acc: number }>;
  days14: Array<{ label: string; count: number }>;
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const MONO_FONT = '"JetBrains Mono", "SF Mono", "Menlo", "Consolas", monospace';
const SANS_FONT = '"Inter", "SF Pro Display", "Segoe UI", "PingFang SC", sans-serif';

function drawKnurledCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  teeth: number,
  fill: string
) {
  ctx.beginPath();
  const steps = teeth * 2;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawRecessedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  text: string,
  fill: string,
  textColor: string,
  fontSize: number
) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();

  // Subtle recessed inner bevel
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, Math.max(0, r - 1));
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = `700 ${fontSize}px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

export function exportDailyReportPng(stats: DailyReportStats): void {
  const w = 1080;
  const h = 2160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const now = new Date();
  const weekday = WEEKDAYS[now.getDay()];
  const datePill = `${MONTHS[now.getMonth()]}.${now.getDate()}`;
  const timeText = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const overallPct = stats.totalQ > 0 ? Math.min(1, stats.totalAnswered / stats.totalQ) : 0;

  // 1. Signal orange hardware body background
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#F35F27');
  bg.addColorStop(0.5, '#F05A22');
  bg.addColorStop(1, '#EB541D');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle matte grain texture lines
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.015)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 1);
  }
  ctx.restore();

  // 2. Top bar: SUN | SUMMARY | DEC.26
  drawRecessedPill(ctx, 56, 48, 172, 66, 12, weekday, '#D54815', '#151210', 30);
  drawRecessedPill(ctx, w - 56 - 208, 48, 208, 66, 12, datePill, '#D54815', '#151210', 30);

  ctx.fillStyle = '#151210';
  ctx.font = `700 40px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SUMMARY', w / 2, 81);

  // 3. Top hero block: TODAY / 306Q / [STREAK 5D]
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#151210';
  ctx.font = `700 44px ${MONO_FONT}`;
  ctx.fillText('TODAY', 56, 224);

  const heroNum = String(stats.todayCount);
  ctx.font = `800 164px ${MONO_FONT}`;
  ctx.fillText(heroNum, 52, 376);
  const numWidth = ctx.measureText(heroNum).width;
  ctx.font = `700 104px ${MONO_FONT}`;
  ctx.fillText('Q', 52 + numWidth + 10, 372);

  // Right black-outlined pill badge mirroring "SHOW MORE"
  const pillW = 304;
  const pillH = 88;
  const pillX = w - 56 - pillW;
  const pillY = 278;
  ctx.strokeStyle = '#151210';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 20);
  ctx.stroke();

  ctx.fillStyle = '#151210';
  ctx.font = `700 32px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`STREAK ${stats.streak}D`, pillX + pillW / 2, pillY + pillH / 2 + 2);

  // 4. Giant off-center matte-black rotary dial (clipped on right edge)
  const dialCx = 795;
  const dialCy = 1220;
  const dialOuterR = 742;
  const dialInnerR = 724;

  // Soft elevation shadow under the dial
  ctx.save();
  ctx.beginPath();
  ctx.arc(dialCx, dialCy, dialOuterR + 4, 0, Math.PI * 2);
  ctx.shadowColor = 'rgba(20, 12, 8, 0.35)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetX = -6;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#111214';
  ctx.fill();
  ctx.restore();

  drawKnurledCircle(ctx, dialCx, dialCy, dialOuterR, dialInnerR, 120, '#111214');

  // Subtle matte radial surface sheen
  const dialGrad = ctx.createRadialGradient(dialCx - 160, dialCy - 180, 60, dialCx, dialCy, dialInnerR);
  dialGrad.addColorStop(0, '#1B1D20');
  dialGrad.addColorStop(0.55, '#121316');
  dialGrad.addColorStop(1, '#0D0E10');
  ctx.beginPath();
  ctx.arc(dialCx, dialCy, dialInnerR - 4, 0, Math.PI * 2);
  ctx.fillStyle = dialGrad;
  ctx.fill();

  // Outer fine tick ring (60 subtle dark-gray ticks)
  ctx.save();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isMajor = i % 5 === 0;
    const r1 = dialInnerR - 22;
    const r2 = r1 - (isMajor ? 48 : 26);
    ctx.strokeStyle = isMajor ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.1)';
    ctx.lineWidth = isMajor ? 4 : 2.5;
    ctx.beginPath();
    ctx.moveTo(dialCx + Math.cos(a) * r1, dialCy + Math.sin(a) * r1);
    ctx.lineTo(dialCx + Math.cos(a) * r2, dialCy + Math.sin(a) * r2);
    ctx.stroke();
  }
  ctx.restore();

  // Recessed metallic LCD pill (current time HH:MM)
  drawRecessedPill(ctx, 646, 650, 276, 74, 24, timeText, '#8C939A', '#111214', 40);

  // Lower-left radial signal-orange equalizer rays reflecting days14 activity
  ctx.save();
  const rayCount = 22;
  const maxActivity = Math.max(1, ...stats.days14.map((d) => d.count));
  const startAngle = Math.PI * 0.62;
  const endAngle = Math.PI * 1.18;
  for (let i = 0; i < rayCount; i++) {
    const t = i / (rayCount - 1);
    const a = startAngle + (endAngle - startAngle) * t;
    const day = stats.days14[i % Math.max(1, stats.days14.length)];
    const norm = day ? day.count / maxActivity : 0.25;
    const barLen = 84 + norm * 196 + (i % 3 === 0 ? 32 : 0);
    const rIn = 352;
    const rOut = Math.min(dialInnerR - 64, rIn + barLen);
    ctx.strokeStyle = norm > 0.05 ? '#F05A22' : 'rgba(240, 90, 34, 0.42)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(dialCx + Math.cos(a) * rIn, dialCy + Math.sin(a) * rIn);
    ctx.lineTo(dialCx + Math.cos(a) * rOut, dialCy + Math.sin(a) * rOut);
    ctx.stroke();
  }
  ctx.restore();

  // Left pointer chevron '>' + white accuracy metric (mirroring 4.98KM)
  ctx.save();
  const chevX = dialCx - dialInnerR + 2;
  ctx.fillStyle = '#F05A22';
  ctx.beginPath();
  ctx.moveTo(chevX, dialCy - 56);
  ctx.lineTo(chevX + 58, dialCy);
  ctx.lineTo(chevX, dialCy + 56);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#111214';
  ctx.beginPath();
  ctx.moveTo(chevX, dialCy - 36);
  ctx.lineTo(chevX + 36, dialCy);
  ctx.lineTo(chevX, dialCy + 36);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#F5F6F7';
  ctx.font = `800 72px ${MONO_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const accStr = `${stats.accuracy}`;
  ctx.fillText(accStr, chevX + 82, dialCy + 2);
  const accW = ctx.measureText(accStr).width;
  ctx.font = `700 46px ${MONO_FONT}`;
  ctx.fillStyle = 'rgba(245, 246, 247, 0.85)';
  ctx.fillText('%', chevX + 82 + accW + 4, dialCy + 10);
  ctx.restore();

  // Inner recessed circular hub (SOLVED + answered · total + DUE badge)
  const hubCx = 824;
  const hubCy = 1220;
  const hubR = 328;

  // Metallic outer bevel ring
  const bevelGrad = ctx.createLinearGradient(hubCx - hubR, hubCy - hubR, hubCx + hubR, hubCy + hubR);
  bevelGrad.addColorStop(0, 'rgba(255,255,255,0.28)');
  bevelGrad.addColorStop(0.45, 'rgba(255,255,255,0.04)');
  bevelGrad.addColorStop(1, 'rgba(255,255,255,0.16)');
  ctx.beginPath();
  ctx.arc(hubCx, hubCy, hubR + 5, 0, Math.PI * 2);
  ctx.strokeStyle = bevelGrad;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(hubCx, hubCy, hubR, 0, Math.PI * 2);
  ctx.fillStyle = '#141619';
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#8C939A';
  ctx.font = `700 32px ${MONO_FONT}`;
  ctx.fillText('SOLVED', hubCx - 230, hubCy - 86);

  // Huge white numeric readout mirroring "11 · 324"
  const leftNum = String(stats.totalAnswered);
  const rightNum = String(stats.totalQ);
  ctx.fillStyle = '#F5F6F7';
  ctx.font = `800 112px ${MONO_FONT}`;
  const leftW = ctx.measureText(leftNum).width;
  const rightW = ctx.measureText(rightNum).width;
  const dotSpace = 44;
  const totalReadoutW = leftW + dotSpace + rightW;
  const startX = Math.max(hubCx - hubR + 40, hubCx - totalReadoutW / 2 - 26);
  ctx.fillText(leftNum, startX, hubCy + 28);

  ctx.fillStyle = '#858B94';
  ctx.beginPath();
  ctx.arc(startX + leftW + dotSpace / 2, hubCy - 6, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F5F6F7';
  ctx.fillText(rightNum, startX + leftW + dotSpace, hubCy + 28);

  // Orange DUE badge mirroring "121BMP"
  const dueText = `${stats.totalDue} DUE`;
  const dueW = 248;
  const dueH = 66;
  const dueX = hubCx - dueW / 2 - 18;
  const dueY = hubCy + 102;
  ctx.fillStyle = '#F05A22';
  ctx.beginPath();
  ctx.roundRect(dueX, dueY, dueW, dueH, 33);
  ctx.fill();
  ctx.fillStyle = '#141210';
  ctx.font = `800 32px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(dueText, dueX + dueW / 2, dueY + dueH / 2 + 1);

  // 5. Upper-left overlapping orange rotary knob
  const knobCx = 262;
  const knobCy = 635;
  const knobOuterR = 198;
  const knobInnerR = 186;

  drawKnurledCircle(ctx, knobCx, knobCy, knobOuterR, knobInnerR, 76, '#141210');

  ctx.beginPath();
  ctx.arc(knobCx, knobCy, knobInnerR - 4, 0, Math.PI * 2);
  ctx.fillStyle = '#F05A22';
  ctx.fill();

  // Center black pivot dot
  ctx.beginPath();
  ctx.arc(knobCx, knobCy, 32, 0, Math.PI * 2);
  ctx.fillStyle = '#141210';
  ctx.fill();

  // Needle angled by overall completion percentage
  const needleAngle = -Math.PI * 0.75 + overallPct * Math.PI * 1.5;
  ctx.save();
  ctx.strokeStyle = '#141210';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(knobCx + Math.cos(needleAngle) * 112, knobCy + Math.sin(needleAngle) * 112);
  ctx.lineTo(knobCx + Math.cos(needleAngle) * 156, knobCy + Math.sin(needleAngle) * 156);
  ctx.stroke();
  ctx.restore();

  // Curved stepped bracket arc nestled below-right on black dial with 4 discipline tags
  const arcR = 268;
  const arcStart = 0.06 * Math.PI;
  const arcEnd = 0.44 * Math.PI;
  ctx.save();
  ctx.strokeStyle = '#F05A22';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(knobCx, knobCy, arcR, arcStart, arcEnd);
  ctx.stroke();

  const arcLabels = [
    stats.subjectBars[0]?.name || 'CV',
    stats.subjectBars[1]?.name || 'LLM',
    stats.subjectBars[2]?.name || 'NLP',
    'FSRS',
  ];
  arcLabels.forEach((lbl, idx) => {
    const t = idx / (arcLabels.length - 1);
    const a = arcStart + (arcEnd - arcStart) * t;
    const x1 = knobCx + Math.cos(a) * arcR;
    const y1 = knobCy + Math.sin(a) * arcR;
    const x2 = knobCx + Math.cos(a) * (arcR + 28);
    const y2 = knobCy + Math.sin(a) * (arcR + 28);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const lx = knobCx + Math.cos(a) * (arcR + 58);
    const ly = knobCy + Math.sin(a) * (arcR + 58);
    ctx.fillStyle = '#F05A22';
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stripEmoji(lbl).slice(0, 4), lx, ly);
  });
  ctx.restore();

  // 6. Bottom-left L / M / H intensity teardrop dial
  const intCx = 166;
  const intCy = 1915;
  const intR = 104;
  const scaleR = 148;

  // Curved intensity arc
  const intAngles = [-Math.PI * 0.55, -Math.PI * 0.28, 0];
  const intLabels = ['L', 'M', 'H'];
  ctx.save();
  ctx.strokeStyle = '#151210';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(intCx, intCy, scaleR, intAngles[0] - 0.14, intAngles[2] + 0.14);
  ctx.stroke();

  intAngles.forEach((a, idx) => {
    ctx.beginPath();
    ctx.moveTo(intCx + Math.cos(a) * (scaleR - 14), intCy + Math.sin(a) * (scaleR - 14));
    ctx.lineTo(intCx + Math.cos(a) * (scaleR + 12), intCy + Math.sin(a) * (scaleR + 12));
    ctx.stroke();

    ctx.fillStyle = '#151210';
    ctx.font = `800 34px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(intLabels[idx], intCx + Math.cos(a) * (scaleR + 48), intCy + Math.sin(a) * (scaleR + 48));
  });

  const activeIdx = stats.todayCount >= 40 ? 2 : stats.todayCount >= 15 ? 1 : 0;
  const ptrAngle = intAngles[activeIdx];

  // Teardrop circle body + pointer beak
  ctx.save();
  ctx.translate(intCx, intCy);
  ctx.rotate(ptrAngle);
  ctx.fillStyle = '#141210';
  ctx.beginPath();
  ctx.arc(0, 0, intR, 0.52, Math.PI * 2 - 0.52);
  ctx.lineTo(intR + 42, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Geometric orange spark/bolt icon inside teardrop dial
  ctx.save();
  ctx.translate(intCx, intCy);
  ctx.fillStyle = '#F05A22';
  ctx.beginPath();
  ctx.moveTo(10, -48);
  ctx.lineTo(-28, 6);
  ctx.lineTo(-2, 6);
  ctx.lineTo(-10, 48);
  ctx.lineTo(28, -6);
  ctx.lineTo(2, -6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // 7. Bottom subtle brand stamp + white home indicator bar
  ctx.fillStyle = 'rgba(21, 18, 16, 0.58)';
  ctx.font = `700 22px ${SANS_FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('TIKU STUDIO · FSRS', w - 56, 2060);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.roundRect((w - 376) / 2, h - 42, 376, 12, 6);
  ctx.fill();

  const link = document.createElement('a');
  link.download = `tiku-report-${now.toISOString().slice(0, 10)}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
