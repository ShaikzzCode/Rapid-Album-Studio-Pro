/**
 * Photoshop 2025 Shape Tool Suite Engine (U / Shift+U).
 * Renders crisp anti-aliased vector shapes (Rect, Rounded Rect, Ellipse, Triangle,
 * Polygon/Star, Line, Heart, Wedding Badge) into transparent PNG data URLs sized
 * cleanly to the drawn bounds so any shape layer can act directly as a base clipping
 * container (Ctrl+Alt+G) and export losslessly to layered PSD.
 */

import { ShapeKind, ShapeToolOptions } from '../types/album';

export const DEFAULT_SHAPE_OPTIONS: ShapeToolOptions = {
  kind: 'rounded_rect',
  fillColor: '#e5a93c',
  fillEnabled: true,
  strokeColor: '#ffffff',
  strokeWidth: 0,
  strokeDash: 'solid',
  cornerRadius: 24,
  polygonSides: 6,
  starIndent: 0,
};

export const SHAPE_LABELS: Array<{ id: ShapeKind; label: string }> = [
  { id: 'rect', label: 'Rectangle' },
  { id: 'rounded_rect', label: 'Rounded Rect' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'polygon', label: 'Polygon / Star' },
  { id: 'line', label: 'Line' },
  { id: 'heart', label: 'Heart' },
  { id: 'badge', label: 'Badge' },
];

export function renderShapeToDataUrl(
  width: number,
  height: number,
  options: ShapeToolOptions
): string {
  const sw = Math.max(0, options.strokeWidth || 0);
  const w = Math.max(8, Math.round(width));
  const h = Math.max(8, Math.round(height));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const pad = Math.ceil(sw / 2) + 1;
  const x0 = pad;
  const y0 = pad;
  const rw = Math.max(2, w - pad * 2);
  const rh = Math.max(2, h - pad * 2);
  const cx = w / 2;
  const cy = h / 2;

  ctx.beginPath();
  switch (options.kind) {
    case 'rect': {
      ctx.rect(x0, y0, rw, rh);
      break;
    }
    case 'rounded_rect': {
      const r = Math.min(options.cornerRadius || 0, rw / 2, rh / 2);
      ctx.roundRect(x0, y0, rw, rh, r);
      break;
    }
    case 'ellipse': {
      ctx.ellipse(cx, cy, rw / 2, rh / 2, 0, 0, Math.PI * 2);
      break;
    }
    case 'triangle': {
      ctx.moveTo(cx, y0);
      ctx.lineTo(x0 + rw, y0 + rh);
      ctx.lineTo(x0, y0 + rh);
      ctx.closePath();
      break;
    }
    case 'polygon': {
      const sides = Math.max(3, Math.min(12, Math.round(options.polygonSides || 6)));
      const indent = Math.max(0, Math.min(0.85, (options.starIndent || 0) / 100));
      const rx = rw / 2;
      const ry = rh / 2;
      const totalPts = indent > 0.01 ? sides * 2 : sides;
      for (let i = 0; i < totalPts; i++) {
        const angle = (i * Math.PI * 2) / totalPts - Math.PI / 2;
        const scale = indent > 0.01 && i % 2 === 1 ? 1 - indent : 1;
        const px = cx + Math.cos(angle) * rx * scale;
        const py = cy + Math.sin(angle) * ry * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
    case 'line': {
      ctx.moveTo(x0, cy);
      ctx.lineTo(x0 + rw, cy);
      break;
    }
    case 'heart': {
      const topCurveHeight = rh * 0.3;
      ctx.moveTo(cx, y0 + rh);
      ctx.bezierCurveTo(x0, y0 + rh * 0.65, x0, y0 + topCurveHeight * 0.2, cx, y0 + topCurveHeight);
      ctx.bezierCurveTo(x0 + rw, y0 + topCurveHeight * 0.2, x0 + rw, y0 + rh * 0.65, cx, y0 + rh);
      ctx.closePath();
      break;
    }
    case 'badge': {
      const scallops = 12;
      const outerRx = rw / 2;
      const outerRy = rh / 2;
      const innerRx = outerRx * 0.84;
      const innerRy = outerRy * 0.84;
      for (let i = 0; i < scallops * 2; i++) {
        const angle = (i * Math.PI) / scallops - Math.PI / 2;
        const rx = i % 2 === 0 ? outerRx : innerRx;
        const ry = i % 2 === 0 ? outerRy : innerRy;
        const px = cx + Math.cos(angle) * rx;
        const py = cy + Math.sin(angle) * ry;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
  }

  if (options.kind !== 'line' && options.fillEnabled) {
    ctx.fillStyle = options.fillColor || '#e5a93c';
    ctx.fill();
  }

  const effectiveStroke = options.kind === 'line' ? Math.max(2, sw || 4) : sw;
  if (effectiveStroke > 0) {
    ctx.strokeStyle =
      options.kind === 'line'
        ? options.strokeColor || options.fillColor || '#e5a93c'
        : options.strokeColor || '#ffffff';
    ctx.lineWidth = effectiveStroke;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (options.strokeDash === 'dashed') ctx.setLineDash([effectiveStroke * 3, effectiveStroke * 2]);
    else if (options.strokeDash === 'dotted') ctx.setLineDash([effectiveStroke, effectiveStroke * 1.8]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  return canvas.toDataURL('image/png');
}
