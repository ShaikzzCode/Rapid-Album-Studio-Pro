import { AlbumLayer, ClippedPhotoState, PhotoItem, SheetSpec } from '../types/album';
import { DEFAULT_LAYER_STYLE } from '../data/demoLibrary';

export type BuilderSide = 'left' | 'right';

export interface BuilderOptions {
  rounded: boolean;
  stroke: boolean;
}

interface RawRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Generates 1–9 layout box rectangles matching drawRectangles() in Rapid Album.jsx.
 * Coordinates are computed in full-resolution sheet pixels and scaled to spec.workWidth/workHeight.
 * Reference constants from the JSX target a 36×12 @ 250 DPI (9000×3000 px) spread and scale
 * proportionally when the open sheet has a different size or DPI.
 */
function computeJsxLayoutRects(
  layoutCount: number,
  side: BuilderSide,
  W: number,
  H: number,
  dpi: number
): RawRect[] {
  const pxX = W / 9000;
  const pxY = H / 3000;
  const spacing = 20 * pxX;
  const spacingY = 20 * pxY;
  const inch = dpi;

  const outerMargin = Math.min(inch, W * 0.08);
  const innerMarginFromCenter = Math.min(inch, W * 0.08);
  const marginY = Math.min(inch, H * 0.14);
  const halfWUsable = W / 2 - outerMargin - innerMarginFromCenter;
  const halfStartX = side === 'left' ? outerMargin : W / 2 + innerMarginFromCenter;

  const rects: RawRect[] = [];

  if (layoutCount === 1) {
    // fullhalf
    const fhH = H - 2 * marginY;
    const fhW = W / 2 - 2 * outerMargin;
    const x = side === 'left' ? outerMargin : W / 2 + outerMargin;
    const y = marginY;
    rects.push({ x, y, w: fhW, h: fhH });
  } else if (layoutCount === 2) {
    // stack2 (random vertical or horizontal)
    const modelType = Math.random() < 0.5 ? 'vertical' : 'horizontal';
    if (modelType === 'vertical') {
      const s2W = (halfWUsable - spacing) / 2;
      const s2UsableH = H - 2 * marginY;
      const s2H = (s2UsableH - spacingY) / 2;
      for (let i = 0; i < 2; i++) {
        const x = side === 'left' ? halfStartX : W - s2W - outerMargin;
        const y = marginY + i * (s2H + spacingY);
        rects.push({ x, y, w: s2W, h: s2H });
      }
    } else {
      const h2W = (halfWUsable - spacing) / 2;
      const h2H = 1240 * pxY;
      for (let j = 0; j < 2; j++) {
        const x =
          (side === 'left' ? halfStartX : W - halfWUsable - outerMargin) +
          j * (h2W + spacing);
        const y = marginY;
        rects.push({ x, y, w: h2W, h: h2H });
      }
    }
  } else if (layoutCount === 3) {
    // stack3 (random vertical or horizontal)
    const orientation = Math.random() < 0.5 ? 'vertical' : 'horizontal';
    const s3H = 890 * pxY;
    if (orientation === 'vertical') {
      const s3W = 1465 * pxX;
      const s3StartY = marginY / 2;
      for (let i = 0; i < 3; i++) {
        const x = side === 'left' ? halfStartX : W - s3W - outerMargin;
        const y = s3StartY + i * (s3H + spacingY);
        rects.push({ x, y, w: s3W, h: s3H });
      }
    } else {
      const halfCanvasStart = side === 'left' ? outerMargin : W / 2 + innerMarginFromCenter;
      const s3W = (halfWUsable - 2 * spacing) / 3;
      const s3Y = marginY / 2;
      for (let i = 0; i < 3; i++) {
        const x = halfCanvasStart + i * (s3W + spacing);
        rects.push({ x, y: s3Y, w: s3W, h: s3H });
      }
    }
  } else if (layoutCount === 4) {
    // grid2x2
    const cellW = (halfWUsable - spacing) / 2;
    const usableH = H - 2 * marginY;
    const cellH = (usableH - spacingY) / 2;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        rects.push({
          x: halfStartX + c * (cellW + spacing),
          y: marginY + r * (cellH + spacingY),
          w: cellW,
          h: cellH,
        });
      }
    }
  } else if (layoutCount === 5) {
    // model1 (top: 2 cols, bottom: 3 cols)
    const topH = 1450 * pxY;
    const botH = 1033 * pxY;
    const topW = (halfWUsable - spacing) / 2;
    const topY = marginY;
    rects.push({ x: halfStartX, y: topY, w: topW, h: topH });
    rects.push({ x: halfStartX + topW + spacing, y: topY, w: topW, h: topH });

    const botW = (halfWUsable - 2 * spacing) / 3;
    const botY = topY + topH + spacingY;
    for (let i = 0; i < 3; i++) {
      rects.push({ x: halfStartX + i * (botW + spacing), y: botY, w: botW, h: botH });
    }
  } else if (layoutCount === 6) {
    // grid3x2 (random 3x2 or 2x3)
    const modelType = Math.random() < 0.5 ? '3x2' : '2x3';
    let gW: number;
    let gH: number;
    let rows: number;
    let cols: number;
    let blockStartX: number;
    let blockStartY: number;

    if (modelType === '3x2') {
      gW = 1260 * pxX;
      gH = 820 * pxY;
      rows = 3;
      cols = 2;
      const totalW = gW * cols + (cols - 1) * spacing;
      blockStartX = side === 'left' ? outerMargin : W - totalW - outerMargin;
      blockStartY = marginY;
    } else {
      rows = 2;
      cols = 3;
      const margin = 0.6 * dpi;
      const usableW = W / 2 - margin * 2;
      gH = 1020 * pxY;
      gW = (usableW - spacing * (cols - 1)) / cols;
      const totalH = gH * rows + spacingY * (rows - 1);
      blockStartX = side === 'left' ? margin : W / 2 + margin;
      blockStartY = (H - totalH) / 2;
    }

    for (let gr = 0; gr < rows; gr++) {
      for (let gc = 0; gc < cols; gc++) {
        rects.push({
          x: blockStartX + gc * (gW + spacing),
          y: blockStartY + gr * (gH + spacingY),
          w: gW,
          h: gH,
        });
      }
    }
  } else if (layoutCount === 7) {
    // 7boxes (3 columns: [2, 3, 2])
    const usableH = H - 2 * marginY;
    const colW = (halfWUsable - 2 * spacing) / 3;
    const colXs = [
      halfStartX,
      halfStartX + (colW + spacing),
      halfStartX + 2 * (colW + spacing),
    ];

    const twoRowH = 840 * pxY;
    const threeRowH = (usableH - 2 * spacingY) / 3;
    const totalCol1H = twoRowH * 2 + spacingY;
    const totalCol2H = threeRowH * 3 + 2 * spacingY;
    const totalCol3H = twoRowH * 2 + spacingY;
    const blockHeight = Math.max(totalCol1H, totalCol2H, totalCol3H);
    const startY = (H - blockHeight) / 2;

    const colDefs = [
      { rows: 2, rowH: twoRowH, totalH: totalCol1H },
      { rows: 3, rowH: threeRowH, totalH: totalCol2H },
      { rows: 2, rowH: twoRowH, totalH: totalCol3H },
    ];
    for (let c = 0; c < colDefs.length; c++) {
      const def = colDefs[c];
      const offsetY = (blockHeight - def.totalH) / 2;
      for (let r = 0; r < def.rows; r++) {
        rects.push({
          x: colXs[c],
          y: startY + offsetY + r * (def.rowH + spacingY),
          w: colW,
          h: def.rowH,
        });
      }
    }
  } else if (layoutCount === 8) {
    // 8boxes (3 columns with rows [3, 2, 3] shuffled with Fisher-Yates)
    const usableH = H - 2 * marginY;
    const colW = (halfWUsable - 2 * spacing) / 3;
    const colXs = [
      halfStartX,
      halfStartX + (colW + spacing),
      halfStartX + 2 * (colW + spacing),
    ];
    const cols = [
      { rows: 3, rowH: 0, totalH: 0 },
      { rows: 2, rowH: 0, totalH: 0 },
      { rows: 3, rowH: 0, totalH: 0 },
    ];
    for (let s = cols.length - 1; s > 0; s--) {
      const r = Math.floor(Math.random() * (s + 1));
      const tmp = cols[s];
      cols[s] = cols[r];
      cols[r] = tmp;
    }
    for (const col of cols) {
      col.rowH = col.rows === 3 ? (usableH - 2 * spacingY) / 3 : 920 * pxY;
      col.totalH = col.rowH * col.rows + (col.rows - 1) * spacingY;
    }
    const blockHeight = Math.max(cols[0].totalH, cols[1].totalH, cols[2].totalH);
    const blockStartY = (H - blockHeight) / 2;

    for (let ci = 0; ci < cols.length; ci++) {
      const col = cols[ci];
      const offsetY = (blockHeight - col.totalH) / 2;
      for (let r = 0; r < col.rows; r++) {
        rects.push({
          x: colXs[ci],
          y: blockStartY + offsetY + r * (col.rowH + spacingY),
          w: colW,
          h: col.rowH,
        });
      }
    }
  } else {
    // 9boxes (3x3 grid centered vertically)
    const usableH = H - 2 * marginY;
    const cellW = (halfWUsable - 2 * spacing) / 3;
    const cellH = (usableH - 2 * spacingY) / 3;
    const totalGridHeight = cellH * 3 + 2 * spacingY;
    const gridStartY = (H - totalGridHeight) / 2;

    for (let ry = 0; ry < 3; ry++) {
      for (let cx = 0; cx < 3; cx++) {
        rects.push({
          x: halfStartX + cx * (cellW + spacing),
          y: gridStartY + ry * (cellH + spacingY),
          w: cellW,
          h: cellH,
        });
      }
    }
  }

  return rects;
}

/**
 * Creates 1–9 RAPID_CLIP_BOX AlbumLayers positioned on the chosen half of the open sheet.
 * Every created box is strictly named "RAPID_CLIP_BOX".
 */
export function buildLayoutClipBoxes(
  count: number,
  side: BuilderSide,
  options: BuilderOptions,
  spec: SheetSpec
): AlbumLayer[] {
  const clamped = Math.max(1, Math.min(9, Math.round(count)));
  const fullW = Math.max(100, spec.widthInches * spec.dpi);
  const fullH = Math.max(100, spec.heightInches * spec.dpi);
  const sx = spec.workWidth / fullW;
  const sy = spec.workHeight / fullH;
  const avgScale = (sx + sy) / 2;
  const refScale = (fullW / 9000 + fullH / 3000) / 2;

  const rawRects = computeJsxLayoutRects(clamped, side, fullW, fullH, spec.dpi);
  const cornerRadius = options.rounded
    ? Math.max(2, Math.round(100 * refScale * avgScale))
    : 0;
  const strokeWidth = Math.max(1, Math.round(10 * refScale * avgScale));
  const stamp = Date.now();

  const layers: AlbumLayer[] = rawRects.map((r, i) => {
    const x = Math.round(r.x * sx);
    const y = Math.round(r.y * sy);
    const width = Math.max(12, Math.round(r.w * sx));
    const height = Math.max(12, Math.round(r.h * sy));
    const slotOrientation: 'portrait' | 'landscape' =
      height > width * 1.05 ? 'portrait' : 'landscape';

    return {
      id: `builder-box-${stamp}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      name: 'RAPID_CLIP_BOX',
      type: 'clip_box',
      x,
      y,
      width,
      height,
      ...DEFAULT_LAYER_STYLE,
      cornerRadius,
      maskShape: options.rounded ? 'rounded' : 'none',
      stroke: {
        enabled: options.stroke,
        width: strokeWidth,
        color: '#ffffff',
        position: 'inside',
      },
      isShapeLayer: true,
      shapeFillColor: '#000000',
      boxFillColor: '#000000',
      shapeModified: true,
      effectsModified: true,
      slotOrientation,
      psdGroupPath: [side === 'left' ? 'Left' : 'Right'],
      clippedPhoto: null,
    };
  });

  // LayersPanel and Photoshop PSD store layers bottom-to-top and display top-to-bottom.
  // Reverse so Rect 1 (top / top-left) sits at the TOP of the Layers panel, matching JSX PLACEATEND.
  return layers.reverse();
}

/**
 * Directly clips ordered selected photos into the provided layout boxes (matching JSX clipImageToBox:
 * fit-cover, centered, preserving aspect ratio and optional Smart Object flag).
 */
export function clipPhotosIntoBoxes(
  boxes: AlbumLayer[],
  photos: PhotoItem[],
  asSmartObject: boolean
): AlbumLayer[] {
  // boxes are stored bottom-to-top ([last, ..., first]); assign photos top-to-bottom
  // so selected photo #1 clips into the first (top / top-left) box.
  const total = boxes.length;
  return boxes.map((box, idx) => {
    const photo = photos[total - 1 - idx];
    if (!photo) return box;
    const clipped: ClippedPhotoState = {
      photoId: photo.id,
      photoName: photo.name,
      src: photo.src,
      naturalWidth: photo.width,
      naturalHeight: photo.height,
      scale: 1,
      panX: 0,
      panY: 0,
      flipX: false,
      flipY: false,
      isSmartObject: asSmartObject,
      fitMode: 'cover',
    };
    return { ...box, clippedPhoto: clipped };
  });
}
