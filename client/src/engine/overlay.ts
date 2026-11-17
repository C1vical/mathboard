import { FONT } from './render';

const TOOL_GLYPH: Record<string, string> = {
  pen: '✎', eraser: '⌫', select: '⬚', shape: '△', laser: '✦', text: 'T',
};

/** Remote cursor: coloured dot + name label + tool glyph (screen coordinates). */
export function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number, name: string, color: string, tool: string, alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const label = `${TOOL_GLYPH[tool] ?? ''} ${name}`.trim();
  ctx.font = `600 11px ${FONT}`;
  const w = ctx.measureText(label).width + 10;
  ctx.beginPath();
  ctx.roundRect(x + 8, y + 6, w, 18, 5);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 13, y + 15.5);
  ctx.restore();
}

export interface LaserPoint { x: number; y: number; t: number }
export const LASER_MS = 1500;

/** Glowing, fading laser trail (or a single dot) in screen coordinates. */
export function drawLaser(ctx: CanvasRenderingContext2D, pts: LaserPoint[], color: string, now: number, mode: 'trail' | 'dot', toScreen: (x: number, y: number) => [number, number]) {
  if (!pts.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  if (mode === 'trail') {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (b.t - a.t > 250) continue; // separate gestures
      const life = 1 - (now - b.t) / LASER_MS;
      if (life <= 0) continue;
      const [ax, ay] = toScreen(a.x, a.y), [bx, by] = toScreen(b.x, b.y);
      ctx.globalAlpha = Math.min(1, life * 1.3);
      ctx.shadowBlur = 12;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 + 5 * life;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 0.6 + 1.8 * life;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
  }
  const last = pts[pts.length - 1];
  const life = 1 - (now - last.t) / (mode === 'dot' ? 900 : LASER_MS);
  if (life > 0) {
    const [x, y] = toScreen(last.x, last.y);
    ctx.globalAlpha = Math.min(1, life * 1.5);
    ctx.shadowBlur = 18;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, mode === 'dot' ? 8 : 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(x, y, mode === 'dot' ? 3 : 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
