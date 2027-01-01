import { Layer, LinkedFile, Psd, readPsd, writePsd } from 'ag-psd';
import {
  AlbumLayer,
  AlbumSheet,
  BlendMode,
  BrushStrokePath,
  ClippedPhotoState,
  GuideLine,
  HueSaturationAdjustment,
  LayerColorOverlay,
  LayerShadow,
  LayerStroke,
  LayoutPlacement,
  MaskShape,
  PhotoItem,
  PsdTemplateItem,
  StrokePosition,
  TemplateSlotMeta,
} from '../types/album';
import {
  createBaseBackgroundLayer,
  DEFAULT_LAYER_STYLE,
} from '../data/demoLibrary';
import { renderBrushStrokesToContext } from './brushEngine';
import { isPFixModified, renderPFixToCanvas } from './pfixEngine';
import { canvasToJpegWithDpi } from './jpegDpi';
import { getSmartObjectBuffer } from './smartObjectStore';
import { bakePerspectiveWarpToCanvas, isPerspectiveIdentity } from './homography';
export { renderBrushStrokesToContext } from './brushEngine';

const CLIP_BOX_V_REGEX = /RAPID_CLIP_BOX_V/i;
const CLIP_BOX_REGEX = /RAPID_CLIP_BOX(?!_V)/i;

// Cache raw untouched PSD ArrayBuffers so loaded PSDs keep original filters/masks/styles
// while honoring EVERY user deletion, background change, and edit on export!
const originalPsdBufferCache = new Map<string, ArrayBuffer>();

function classifyClipLayerName(
  name: string,
  width?: number,
  height?: number
): 'portrait' | 'landscape' | null {
  if (!name) return null;
  if (CLIP_BOX_V_REGEX.test(name)) return 'portrait';
  if (CLIP_BOX_REGEX.test(name)) {
    if (width && height && height > width * 1.05) return 'portrait';
    return 'landscape';
  }
  return null;
}

function walkLayersWithGroups(
  layers: Layer[] | undefined,
  callback: (layer: Layer, key: string, groupPath: string[]) => void,
  prefix = '',
  groupPath: string[] = []
): void {
  if (!layers) return;
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const key = prefix ? `${prefix}.${i}` : `${i}`;
    if (layer.children && layer.children.length > 0) {
      walkLayersWithGroups(layer.children, callback, key, [
        ...groupPath,
        layer.name || `Group ${i + 1}`,
      ]);
    } else {
      callback(layer, key, groupPath);
    }
  }
}

export function extractEmbeddedPsdThumbnail(buffer: ArrayBuffer): string | undefined {
  try {
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    const headerLen = 26;
    if (buffer.byteLength <= headerLen + 8) return undefined;
    if (
      bytes[0] !== 0x38 ||
      bytes[1] !== 0x42 ||
      bytes[2] !== 0x50 ||
      bytes[3] !== 0x53
    ) {
      return undefined;
    }
    const colorModeLen = view.getUint32(headerLen, false);
    let off = headerLen + 4 + colorModeLen;
    if (off + 4 > buffer.byteLength) return undefined;
    const imgResLen = view.getUint32(off, false);
    const resEnd = Math.min(buffer.byteLength, off + 4 + imgResLen);
    off += 4;
    while (off + 12 <= resEnd) {
      if (
        bytes[off] !== 0x38 ||
        bytes[off + 1] !== 0x42 ||
        bytes[off + 2] !== 0x49 ||
        bytes[off + 3] !== 0x4d
      ) {
        break;
      }
      const resId = view.getUint16(off + 4, false);
      const nameLen = bytes[off + 6];
      const paddedName = nameLen + 1 + ((nameLen + 1) % 2);
      const sizeOff = off + 6 + paddedName;
      if (sizeOff + 4 > resEnd) break;
      const dataSize = view.getUint32(sizeOff, false);
      const dataOff = sizeOff + 4;
      if (resId === 1036 && dataSize > 28 && dataOff + dataSize <= resEnd) {
        const fmt = view.getUint32(dataOff, false);
        if (fmt === 1) {
          const jpgSlice = bytes.slice(dataOff + 28, dataOff + dataSize);
          return URL.createObjectURL(new Blob([jpgSlice], { type: 'image/jpeg' }));
        }
        break;
      }
      off = dataOff + dataSize + (dataSize % 2);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

const compositeThumbnailCache = new Map<string, string>();
const compositeThumbnailInFlight = new Map<string, Promise<string | undefined>>();

async function canvasToThumbDataUrl(
  src: HTMLCanvasElement,
  maxWidth = 480
): Promise<string | undefined> {
  try {
    if (!src || src.width <= 0 || src.height <= 0) return undefined;
    const scale = Math.min(1, maxWidth / src.width);
    const tw = Math.max(2, Math.round(src.width * scale));
    const th = Math.max(2, Math.round(src.height * scale));
    const out = document.createElement('canvas');
    out.width = tw;
    out.height = th;
    const ctx = out.getContext('2d');
    if (!ctx) return undefined;
    // White backdrop for semi-transparent PSD composites so thumbnails look like Photoshop
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, tw, th);
    ctx.drawImage(src, 0, 0, tw, th);
    const blob = await new Promise<Blob | null>((res) =>
      out.toBlob(res, 'image/jpeg', 0.86)
    );
    out.width = 0;
    out.height = 0;
    if (blob) return URL.createObjectURL(blob);
  } catch {
    return undefined;
  }
  return undefined;
}

export async function generatePsdCompositeThumbnailFromBuffer(
  buffer: ArrayBuffer,
  maxWidth = 480
): Promise<string | undefined> {
  try {
    const psd = readPsd(buffer, {
      skipLayerImageData: true,
      skipCompositeImageData: false,
      skipThumbnail: false,
    });
    const srcCanvas = psd.canvas || psd.imageResources?.thumbnail;
    if (srcCanvas && srcCanvas.width > 0 && srcCanvas.height > 0) {
      const url = await canvasToThumbDataUrl(srcCanvas, maxWidth);
      if (url) return url;
    }
  } catch {
    // fall through to embedded resource thumbnail
  }
  return extractEmbeddedPsdThumbnail(buffer);
}

export function getCachedTemplateThumbnail(id: string): string | undefined {
  return compositeThumbnailCache.get(id);
}

export async function upgradeTemplateThumbnail(
  item: PsdTemplateItem
): Promise<string | undefined> {
  const cached = compositeThumbnailCache.get(item.id);
  if (cached) return cached;
  const inflight = compositeThumbnailInFlight.get(item.id);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      let buffer: ArrayBuffer | null = null;
      if (item.source === 'server' && item.fileUrl) {
        const res = await fetch(item.fileUrl);
        if (!res.ok) return undefined;
        buffer = await res.arrayBuffer();
      } else {
        const file = item.file ?? (await item.handle?.getFile());
        if (!file) return undefined;
        buffer = await file.arrayBuffer();
      }
      const url = await generatePsdCompositeThumbnailFromBuffer(buffer, 280);
      if (url) compositeThumbnailCache.set(item.id, url);
      return url;
    } catch {
      return undefined;
    } finally {
      compositeThumbnailInFlight.delete(item.id);
    }
  })();

  compositeThumbnailInFlight.set(item.id, task);
  return task;
}

export async function indexLocalPsdFile(
  file: File,
  handle?: FileSystemFileHandle
): Promise<PsdTemplateItem> {
  const buffer = await file.arrayBuffer();
  const psd = readPsd(buffer, {
    skipLayerImageData: true,
    skipCompositeImageData: false,
    skipThumbnail: false,
  });

  const srcCanvas = psd.canvas || psd.imageResources?.thumbnail;
  const thumbnailUrl =
    (srcCanvas && srcCanvas.width > 0 && srcCanvas.height > 0
      ? await canvasToThumbDataUrl(srcCanvas, 480)
      : undefined) ?? extractEmbeddedPsdThumbnail(buffer);

  const id = `local-psd-${file.name}-${file.size}-${file.lastModified}`;
  if (thumbnailUrl && srcCanvas) {
    compositeThumbnailCache.set(id, thumbnailUrl);
  }

  const psdW = psd.width || 1800;
  const psdH = psd.height || 600;
  const slots: TemplateSlotMeta[] = [];
  let portraitCount = 0;
  let landscapeCount = 0;

  walkLayersWithGroups(psd.children, (layer) => {
    const left = layer.left ?? 0;
    const top = layer.top ?? 0;
    const right = layer.right ?? left + 300;
    const bottom = layer.bottom ?? top + 300;
    const width = Math.max(10, right - left);
    const height = Math.max(10, bottom - top);
    const kind = classifyClipLayerName(layer.name || '', width, height);
    if (!kind) return;
    if (kind === 'portrait') portraitCount++;
    else landscapeCount++;

    slots.push({
      id: `psd-slot-${slots.length}`,
      name: layer.name || (kind === 'portrait' ? 'RAPID_CLIP_BOX_V' : 'RAPID_CLIP_BOX'),
      orientation: kind,
      x: (left / psdW) * 1800,
      y: (top / psdH) * 600,
      width: (width / psdW) * 1800,
      height: (height / psdH) * 600,
      area: width * height,
    });
  });

  return {
    id,
    name: file.name,
    portraitCount,
    landscapeCount,
    totalSlots: slots.length,
    width: psdW,
    height: psdH,
    slots,
    thumbnailUrl,
    source: 'local',
    handle,
    file,
    categoryLabel: 'Local PSD',
  };
}

function mapPsdBlendMode(mode?: string): BlendMode {
  switch (mode) {
    case 'multiply':
      return 'multiply';
    case 'screen':
      return 'screen';
    case 'overlay':
      return 'overlay';
    case 'darken':
      return 'darken';
    case 'lighten':
      return 'lighten';
    case 'color dodge':
      return 'color-dodge';
    case 'color burn':
      return 'color-burn';
    case 'hard light':
      return 'hard-light';
    case 'soft light':
      return 'soft-light';
    case 'difference':
      return 'difference';
    case 'exclusion':
      return 'exclusion';
    case 'hue':
      return 'hue';
    case 'saturation':
      return 'saturation';
    case 'color':
      return 'color';
    case 'luminosity':
      return 'luminosity';
    default:
      return 'normal';
  }
}

function toPsdBlendMode(mode: BlendMode): Layer['blendMode'] {
  switch (mode) {
    case 'color-dodge':
      return 'color dodge';
    case 'color-burn':
      return 'color burn';
    case 'linear-burn':
      return 'linear burn';
    case 'linear-dodge':
      return 'linear dodge';
    case 'darker-color':
      return 'darker color';
    case 'lighter-color':
      return 'lighter color';
    case 'hard-light':
      return 'hard light';
    case 'soft-light':
      return 'soft light';
    case 'vivid-light':
      return 'vivid light';
    case 'linear-light':
      return 'linear light';
    case 'pin-light':
      return 'pin light';
    case 'hard-mix':
      return 'hard mix';
    default:
      return mode;
  }
}

function rgbColorToHex(c?: { r?: number; g?: number; b?: number }): string {
  if (!c) return '#000000';
  const toH = (v = 0) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toH(c.r)}${toH(c.g)}${toH(c.b)}`;
}

function hexToRgbObj(hex: string): { r: number; g: number; b: number } {
  const clean = (hex || '#000000').replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2) || '0', 16) || 0,
    g: parseInt(clean.slice(2, 4) || '0', 16) || 0,
    b: parseInt(clean.slice(4, 6) || '0', 16) || 0,
  };
}

const DEFAULT_LINEAR_CONTOUR = {
  name: 'Linear',
  curve: [
    { x: 0, y: 0 },
    { x: 255, y: 255 },
  ],
};

/**
 * Ensures any Photoshop dropShadow effect read from an existing PSD has a valid
 * transfer curve (ag-psd rejects/emits empty Crv:[] which triggers Photoshop's
 * "settings in the file are invalid" dialog). Leaves everything else 100% intact.
 */
function sanitizeExistingEffects(fx: Layer['effects'] | undefined): Layer['effects'] | undefined {
  if (!fx) return undefined;
  if (Array.isArray(fx.dropShadow)) {
    for (const ds of fx.dropShadow) {
      if (!ds.contour || !Array.isArray(ds.contour.curve) || ds.contour.curve.length < 2) {
        ds.contour = {
          name: 'Linear',
          curve: [
            { x: 0, y: 0 },
            { x: 255, y: 255 },
          ],
        };
      }
    }
  }
  if (Array.isArray(fx.innerShadow)) {
    for (const is of fx.innerShadow) {
      if (!is.contour || !Array.isArray(is.contour.curve) || is.contour.curve.length < 2) {
        is.contour = {
          name: 'Linear',
          curve: [
            { x: 0, y: 0 },
            { x: 255, y: 255 },
          ],
        };
      }
    }
  }
  return fx;
}

/**
 * Builds Photoshop-spec ag-psd Layer['effects'] with valid contour curves,
 * showInDialog, present, and scale so Photoshop opens with zero warnings.
 */
export function buildPsdEffectsFromLayer(
  layer: AlbumLayer,
  scaleAvg: number
): Layer['effects'] | undefined {
  const fx: NonNullable<Layer['effects']> = { scale: 1 };
  let hasAny = false;

  if (layer.stroke.enabled && layer.stroke.width > 0) {
    const pos = layer.stroke.position || 'inside';
    const validPos: 'inside' | 'outside' | 'center' =
      pos === 'outside' || pos === 'center' ? pos : 'inside';
    fx.stroke = [
      {
        enabled: true,
        present: true,
        showInDialog: true,
        overprint: false,
        size: { value: Math.max(1, Math.round(layer.stroke.width * scaleAvg)), units: 'Pixels' },
        position: validPos,
        fillType: 'color',
        color: hexToRgbObj(layer.stroke.color),
        opacity: 1,
        blendMode: 'normal',
      },
    ];
    hasAny = true;
  }

  if (layer.shadow.enabled) {
    const ox = layer.shadow.offsetX * scaleAvg;
    const oy = layer.shadow.offsetY * scaleAvg;
    const dist = Math.max(0, Math.round(Math.hypot(ox, oy)));
    const angleDeg = dist > 0 ? Math.round((Math.atan2(oy, -ox) * 180) / Math.PI) : 120;
    fx.dropShadow = [
      {
        enabled: true,
        present: true,
        showInDialog: true,
        antialiased: false,
        layerConceals: true,
        color: hexToRgbObj(layer.shadow.color),
        opacity: Math.max(0.01, Math.min(1, layer.shadow.opacity / 100)),
        angle: angleDeg,
        useGlobalLight: false,
        distance: { value: dist, units: 'Pixels' },
        size: { value: Math.max(1, Math.round(layer.shadow.blur * scaleAvg)), units: 'Pixels' },
        choke: { value: 0, units: 'Pixels' },
        blendMode: 'multiply',
        contour: {
          name: DEFAULT_LINEAR_CONTOUR.name,
          curve: DEFAULT_LINEAR_CONTOUR.curve.map((p) => ({ ...p })),
        },
      },
    ];
    hasAny = true;
  }

  if (layer.colorOverlay?.enabled) {
    fx.solidFill = [
      {
        enabled: true,
        present: true,
        showInDialog: true,
        color: hexToRgbObj(layer.colorOverlay.color),
        opacity: Math.max(0.01, Math.min(1, layer.colorOverlay.opacity / 100)),
        blendMode: toPsdBlendMode(layer.colorOverlay.blendMode) || 'normal',
      },
    ];
    hasAny = true;
  }

  return hasAny ? fx : undefined;
}

/**
 * Generates real editable Photoshop Vector Shape Layer descriptors (vectorFill + vectorMask)
 * matching rectangle, rounded rectangle, oval, arch, or diamond frames.
 */
function buildVectorShapeLayerProps(
  left: number,
  top: number,
  width: number,
  height: number,
  maskShape: MaskShape,
  cornerRadius: number,
  fillHex: string,
  dpi = 300
): Pick<Layer, 'vectorFill' | 'vectorMask' | 'vectorOrigination'> {
  const right = left + width;
  const bottom = top + height;
  const k = 0.5522847498;
  let knots: Array<{ linked: boolean; points: number[] }>;
  let originType: number | null = null;
  let originRadius = 0;

  if (maskShape === 'oval') {
    const cx = left + width / 2;
    const cy = top + height / 2;
    const rx = width / 2;
    const ry = height / 2;
    knots = [
      { linked: true, points: [cx - rx * k, top, cx, top, cx + rx * k, top] },
      { linked: true, points: [right, cy - ry * k, right, cy, right, cy + ry * k] },
      { linked: true, points: [cx + rx * k, bottom, cx, bottom, cx - rx * k, bottom] },
      { linked: true, points: [left, cy + ry * k, left, cy, left, cy - ry * k] },
    ];
    originType = 5; // Ellipse live shape
  } else if (maskShape === 'diamond') {
    const cx = left + width / 2;
    const cy = top + height / 2;
    knots = [
      { linked: true, points: [cx, top, cx, top, cx, top] },
      { linked: true, points: [right, cy, right, cy, right, cy] },
      { linked: true, points: [cx, bottom, cx, bottom, cx, bottom] },
      { linked: true, points: [left, cy, left, cy, left, cy] },
    ];
  } else if (maskShape === 'arch') {
    const r = Math.min(width / 2, height / 2);
    knots = [
      { linked: false, points: [left, top + r, left, top + r, left, top + r * (1 - k)] },
      { linked: false, points: [left + r * (1 - k), top, left + r, top, left + r, top] },
      { linked: false, points: [right - r, top, right - r, top, right - r * (1 - k), top] },
      { linked: false, points: [right, top + r * (1 - k), right, top + r, right, top + r] },
      { linked: true, points: [right, bottom, right, bottom, right, bottom] },
      { linked: true, points: [left, bottom, left, bottom, left, bottom] },
    ];
  } else {
    const r =
      maskShape === 'rounded'
        ? Math.min(width / 2, height / 2, Math.max(cornerRadius, Math.min(width, height) * 0.1))
        : Math.min(width / 2, height / 2, Math.max(0, cornerRadius));
    originRadius = r;
    if (r > 0.5) {
      const h = r * k;
      // Exact symmetric clockwise rounded rectangle knots:
      // Each knot uses [beforeX, beforeY, anchorX, anchorY, afterX, afterY]
      knots = [
        // Top-left arc end -> top edge
        { linked: false, points: [left + r - h, top, left + r, top, left + r, top] },
        // Top edge -> top-right arc start
        { linked: false, points: [right - r, top, right - r, top, right - r + h, top] },
        // Top-right arc end -> right edge
        { linked: false, points: [right, top + r - h, right, top + r, right, top + r] },
        // Right edge -> bottom-right arc start
        { linked: false, points: [right, bottom - r, right, bottom - r, right, bottom - r + h] },
        // Bottom-right arc end -> bottom edge
        { linked: false, points: [right - r + h, bottom, right - r, bottom, right - r, bottom] },
        // Bottom edge -> bottom-left arc start
        { linked: false, points: [left + r, bottom, left + r, bottom, left + r - h, bottom] },
        // Bottom-left arc end -> left edge
        { linked: false, points: [left, bottom - r + h, left, bottom - r, left, bottom - r] },
        // Left edge -> top-left arc start
        { linked: false, points: [left, top + r, left, top + r, left, top + r - h] },
      ];
      originType = 2; // Rounded Rectangle live shape
    } else {
      knots = [
        { linked: true, points: [left, top, left, top, left, top] },
        { linked: true, points: [right, top, right, top, right, top] },
        { linked: true, points: [right, bottom, right, bottom, right, bottom] },
        { linked: true, points: [left, bottom, left, bottom, left, bottom] },
      ];
      originType = 1; // Rectangle live shape
    }
  }

  const out: Pick<Layer, 'vectorFill' | 'vectorMask' | 'vectorOrigination'> = {
    vectorFill: {
      type: 'color',
      color: hexToRgbObj(fillHex),
    },
    vectorMask: {
      paths: [
        {
          open: false,
          operation: 'combine',
          fillRule: 'non-zero',
          knots,
        },
      ],
    },
  };

  if (originType !== null) {
    out.vectorOrigination = {
      keyDescriptorList: [
        {
          keyOriginType: originType,
          keyOriginResolution: dpi,
          keyShapeInvalidated: false,
          keyOriginShapeBoundingBox: {
            top: { value: top, units: 'Pixels' },
            left: { value: left, units: 'Pixels' },
            bottom: { value: bottom, units: 'Pixels' },
            right: { value: right, units: 'Pixels' },
          },
          keyOriginBoxCorners: [
            { x: left, y: top },
            { x: right, y: top },
            { x: right, y: bottom },
            { x: left, y: bottom },
          ],
          ...(originType === 2
            ? {
                keyOriginRRectRadii: {
                  topLeft: { value: originRadius, units: 'Pixels' },
                  topRight: { value: originRadius, units: 'Pixels' },
                  bottomRight: { value: originRadius, units: 'Pixels' },
                  bottomLeft: { value: originRadius, units: 'Pixels' },
                },
              }
            : {}),
        },
      ],
    };
  }

  return out;
}

/**
 * Extracts Photoshop Layer Style / Effects (Stroke w/ position, Drop Shadow, Color Overlay, Glow)
 * so workspace displays original layer styles & fx badges identically to Photoshop!
 */
function hueSatToCssFilter(hs?: HueSaturationAdjustment): string | undefined {
  if (!hs) return undefined;
  if (!hs.hue && !hs.saturation && !hs.lightness && !hs.colorize) return undefined;
  if (hs.colorize) {
    return `grayscale(100%) sepia(100%) hue-rotate(${hs.hue - 38}deg) saturate(${Math.max(
      0,
      100 + hs.saturation * 2.5
    )}%) brightness(${Math.max(0, 100 + hs.lightness)}%)`;
  }
  return `hue-rotate(${hs.hue}deg) saturate(${Math.max(
    0,
    100 + hs.saturation
  )}%) brightness(${Math.max(0, 100 + hs.lightness)}%)`;
}

function applyHueSatToCanvas(
  src: HTMLCanvasElement,
  hs?: HueSaturationAdjustment
): HTMLCanvasElement {
  const filter = hueSatToCssFilter(hs);
  if (!filter) return src;
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d')!;
  ctx.filter = filter;
  ctx.drawImage(src, 0, 0);
  ctx.filter = 'none';
  return out;
}

function extractLayerEffects(layer: Layer, scaleAvg: number): {
  stroke: LayerStroke;
  shadow: LayerShadow;
  colorOverlay?: LayerColorOverlay;
  hasEffects: boolean;
  effectsSummary?: string;
} {
  const fx = layer.effects;
  const stroke: LayerStroke = { ...DEFAULT_LAYER_STYLE.stroke, position: 'inside' };
  const shadow: LayerShadow = { ...DEFAULT_LAYER_STYLE.shadow };
  let colorOverlay: LayerColorOverlay | undefined;
  const labels: string[] = [];

  const toArr = <T,>(v: T | T[] | undefined | null): T[] =>
    Array.isArray(v) ? v : v ? [v] : [];

  if (fx) {
    const fxScale = typeof fx.scale === 'number' && fx.scale > 0 ? fx.scale : 1;
    const strokes = toArr(fx.stroke);
    if (strokes.length > 0) {
      const s = strokes.find((x) => x && x.enabled !== false);
      if (s) {
        stroke.enabled = true;
        const rawSize =
          typeof s.size === 'number' ? s.size : (s.size?.value ?? 3);
        stroke.width = Math.max(1, Math.round(rawSize * fxScale * scaleAvg));
        stroke.color = rgbColorToHex(s.color as { r?: number; g?: number; b?: number });
        stroke.position = (s.position as StrokePosition) || 'inside';
        labels.push(`Stroke (${stroke.position})`);
      }
    }
    const shadows = toArr(fx.dropShadow);
    if (shadows.length > 0) {
      const d = shadows.find((x) => x && x.enabled !== false);
      if (d) {
        const rawDist =
          typeof d.distance === 'number' ? d.distance : (d.distance?.value ?? 6);
        const rawSize =
          typeof d.size === 'number' ? d.size : (d.size?.value ?? 10);
        const dist = rawDist * fxScale * scaleAvg;
        const rad = (((d.angle ?? 120) as number) * Math.PI) / 180;
        shadow.enabled = true;
        shadow.blur = Math.max(2, Math.round(rawSize * fxScale * scaleAvg));
        shadow.offsetX = Math.round(-Math.cos(rad) * dist);
        shadow.offsetY = Math.round(Math.sin(rad) * dist);
        shadow.color = rgbColorToHex(d.color as { r?: number; g?: number; b?: number });
        shadow.opacity = Math.round(((d.opacity ?? 0.5) as number) * 100);
        labels.push('Shadow');
      }
    }
    const overlays = toArr(fx.solidFill);
    if (overlays.length > 0) {
      const ov = overlays.find((x) => x && x.enabled !== false);
      if (ov) {
        colorOverlay = {
          enabled: true,
          color: rgbColorToHex(ov.color as { r?: number; g?: number; b?: number }),
          opacity: ov.opacity !== undefined ? Math.round(ov.opacity * 100) : 100,
          blendMode: mapPsdBlendMode(ov.blendMode),
        };
        labels.push('Color Overlay');
      }
    }
    if (fx.outerGlow && fx.outerGlow.enabled !== false) labels.push('Glow');
    if (fx.innerGlow && fx.innerGlow.enabled !== false) labels.push('Inner Glow');
    if (toArr(fx.innerShadow).some((x) => x && x.enabled !== false)) labels.push('Inner Shadow');
    if (toArr(fx.gradientOverlay).some((x) => x && x.enabled !== false)) labels.push('Gradient');
    if (fx.bevel && fx.bevel.enabled !== false) labels.push('Bevel');
  }

  return {
    stroke,
    shadow,
    colorOverlay,
    hasEffects: labels.length > 0,
    effectsSummary: labels.length > 0 ? labels.join(', ') : undefined,
  };
}

function detectShapeLayerInfo(layer: Layer): { isShape: boolean; fillColor?: string } {
  const vf = (layer as Layer & { vectorFill?: { type?: string; color?: { r?: number; g?: number; b?: number } } }).vectorFill;
  const vs = (layer as Layer & { vectorStroke?: unknown }).vectorStroke;
  const hasVector = Boolean(layer.vectorMask || vf || vs);
  const fillColor = vf?.type === 'color' && vf.color ? rgbColorToHex(vf.color) : undefined;
  return {
    isShape: hasVector || Boolean(fillColor),
    fillColor,
  };
}

async function canvasToPreviewUrl(
  source: HTMLCanvasElement,
  _scaleX: number,
  _scaleY: number,
  mime: 'image/png' | 'image/jpeg' = 'image/png',
  quality = 0.94
): Promise<string | undefined> {
  try {
    // Always preserve 100% original native resolution so layers never blur when zooming in
    const target = source;
    const blob = await new Promise<Blob | null>((res) =>
      target.toBlob(res, mime, quality)
    );
    if (target !== source) {
      target.width = 0;
      target.height = 0;
    }
    if (blob) return URL.createObjectURL(blob);
  } catch {
    return undefined;
  }
  return undefined;
}

function canvasToMaskDataUrl(
  source: HTMLCanvasElement,
  _scaleX: number,
  _scaleY: number,
  maxDim = 2400
): string | undefined {
  try {
    const rawW = Math.max(2, source.width);
    const rawH = Math.max(2, source.height);
    const capScale = Math.min(1, maxDim / Math.max(rawW, rawH));
    const pw = Math.max(2, Math.round(rawW * capScale));
    const ph = Math.max(2, Math.round(rawH * capScale));
    const scaled = document.createElement('canvas');
    scaled.width = pw;
    scaled.height = ph;
    const ctx = scaled.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(source, 0, 0, pw, ph);
    const dataUrl = scaled.toDataURL('image/png');
    scaled.width = 0;
    scaled.height = 0;
    return dataUrl;
  } catch {
    return undefined;
  }
}

function buildMaskedPreviewCanvas(layer: Layer): {
  canvas: HTMLCanvasElement | undefined;
  hasAlphaOrMask: boolean;
  hasVisiblePixels: boolean;
  hasUsableMaskArea: boolean;
} {
  const src = layer.canvas;
  if (!src || src.width === 0 || src.height === 0) {
    return {
      canvas: undefined,
      hasAlphaOrMask: false,
      hasVisiblePixels: false,
      hasUsableMaskArea: false,
    };
  }

  const probeVisible = (c: HTMLCanvasElement) => {
    let hasVisible = false;
    let hasAlpha = false;
    let opaqueInterior = 0;
    let interiorTotal = 0;
    try {
      const checkW = Math.min(48, c.width);
      const checkH = Math.min(48, c.height);
      const tmp = document.createElement('canvas');
      tmp.width = checkW;
      tmp.height = checkH;
      const tCtx = tmp.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(c, 0, 0, checkW, checkH);
        const data = tCtx.getImageData(0, 0, checkW, checkH).data;
        const x0 = Math.floor(checkW * 0.25);
        const x1 = Math.ceil(checkW * 0.75);
        const y0 = Math.floor(checkH * 0.25);
        const y1 = Math.ceil(checkH * 0.75);
        for (let y = 0; y < checkH; y++) {
          for (let x = 0; x < checkW; x++) {
            const a = data[(y * checkW + x) * 4 + 3];
            if (a > 10) hasVisible = true;
            if (a < 245) hasAlpha = true;
            if (x >= x0 && x < x1 && y >= y0 && y < y1) {
              interiorTotal++;
              if (a > 40) opaqueInterior++;
            }
          }
        }
      }
      tmp.width = 0;
      tmp.height = 0;
    } catch {
      hasVisible = true;
      opaqueInterior = 1;
      interiorTotal = 1;
    }
    const hasUsableMaskArea =
      interiorTotal === 0 || opaqueInterior / interiorTotal >= 0.08;
    return { hasVisible, hasAlpha, hasUsableMaskArea };
  };

  const mask = layer.mask;
  const hasActiveMask = Boolean(mask && !mask.disabled && mask.canvas);

  if (!hasActiveMask) {
    const { hasVisible, hasAlpha, hasUsableMaskArea } = probeVisible(src);
    return {
      canvas: src,
      hasAlphaOrMask: hasAlpha,
      hasVisiblePixels: hasVisible,
      hasUsableMaskArea,
    };
  }

  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d');
  if (!ctx) {
    return {
      canvas: src,
      hasAlphaOrMask: true,
      hasVisiblePixels: true,
      hasUsableMaskArea: true,
    };
  }

  ctx.drawImage(src, 0, 0);

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = src.width;
  maskCanvas.height = src.height;
  const mCtx = maskCanvas.getContext('2d');
  if (mCtx && mask?.canvas) {
    const defaultVal = mask.defaultColor === 0 ? 0 : 255;
    mCtx.fillStyle = `rgb(${defaultVal},${defaultVal},${defaultVal})`;
    mCtx.fillRect(0, 0, src.width, src.height);
    const dx = mask.positionRelativeToLayer
      ? (mask.left ?? 0)
      : (mask.left ?? 0) - (layer.left ?? 0);
    const dy = mask.positionRelativeToLayer
      ? (mask.top ?? 0)
      : (mask.top ?? 0) - (layer.top ?? 0);
    mCtx.drawImage(mask.canvas, dx, dy);

    const imgData = mCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = lum;
    }
    mCtx.putImageData(imgData, 0, 0);

    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(maskCanvas, 0, 0);
  }
  maskCanvas.width = 0;
  maskCanvas.height = 0;

  const { hasVisible, hasUsableMaskArea } = probeVisible(out);
  return {
    canvas: out,
    hasAlphaOrMask: true,
    hasVisiblePixels: hasVisible,
    hasUsableMaskArea,
  };
}

/**
 * Loads a PSD template preserving ALL layers, nested folder groups, effects/styles, masks, and guidelines!
 */
export async function loadPsdTemplateToLayers(
  template: PsdTemplateItem,
  targetW = 1800,
  targetH = 600
): Promise<{ layers: AlbumLayer[]; guides: GuideLine[] }> {
  let buffer: ArrayBuffer;
  if (template.source === 'server' && template.fileUrl) {
    const res = await fetch(template.fileUrl);
    buffer = await res.arrayBuffer();
  } else {
    const file = template.file ?? (await template.handle?.getFile());
    if (!file) {
      return {
        layers: [createBaseBackgroundLayer(targetW, targetH, '#ffffff')],
        guides: [],
      };
    }
    buffer = await file.arrayBuffer();
  }

  originalPsdBufferCache.set(template.id, buffer.slice(0));

  const psd = readPsd(buffer, {
    skipLayerImageData: false,
    skipCompositeImageData: true,
    skipThumbnail: true,
    useImageData: false,
  });

  const psdW = psd.width || targetW;
  const psdH = psd.height || targetH;
  const scaleX = targetW / psdW;
  const scaleY = targetH / psdH;
  const avgScale = (scaleX + scaleY) / 2;

  const guides: GuideLine[] = [];
  const rawGuides = psd.imageResources?.gridAndGuidesInformation?.guides || [];
  rawGuides.forEach((g, idx) => {
    const orientation: 'v' | 'h' = g.direction === 'vertical' ? 'v' : 'h';
    const position = Math.round(
      orientation === 'v' ? g.location * scaleX : g.location * scaleY
    );
    if (position > 0 && position < (orientation === 'v' ? targetW : targetH)) {
      guides.push({
        id: `psd-guide-${idx}-${Date.now()}`,
        orientation,
        position,
      });
    }
  });

  const rawEntries: Array<{ layer: Layer; key: string; groupPath: string[] }> = [];
  walkLayersWithGroups(psd.children, (layer, key, groupPath) => {
    rawEntries.push({ layer, key, groupPath });
  });

  const layers: AlbumLayer[] = [];

  for (const { layer, key, groupPath } of rawEntries) {
    const rawW = Math.max(10, (layer.right ?? psdW) - (layer.left ?? 0));
    const rawH = Math.max(10, (layer.bottom ?? psdH) - (layer.top ?? 0));
    const left = (layer.left ?? 0) * scaleX;
    const top = (layer.top ?? 0) * scaleY;
    const width = Math.max(12, rawW * scaleX);
    const height = Math.max(12, rawH * scaleY);
    const name = layer.name || 'Layer';
    const slotKind = classifyClipLayerName(name, rawW, rawH);
    const opacity = layer.opacity !== undefined ? Math.round(layer.opacity * 100) : 100;
    const blendMode = mapPsdBlendMode(layer.blendMode);
    const fxInfo = extractLayerEffects(layer, avgScale);
    const shapeInfo = detectShapeLayerInfo(layer);

    if (slotKind) {
      const {
        canvas: maskedCanvas,
        hasAlphaOrMask,
        hasVisiblePixels,
        hasUsableMaskArea,
      } = buildMaskedPreviewCanvas(layer);
      const useDataMask = hasAlphaOrMask && hasVisiblePixels && hasUsableMaskArea;
      const originalShapeSrc =
        maskedCanvas && hasVisiblePixels
          ? useDataMask
            ? canvasToMaskDataUrl(maskedCanvas, scaleX, scaleY)
            : await canvasToPreviewUrl(maskedCanvas, scaleX, scaleY, 'image/png')
          : undefined;
      if (maskedCanvas && maskedCanvas !== layer.canvas) {
        maskedCanvas.width = 0;
        maskedCanvas.height = 0;
      }

      layers.push({
        id: `slot-${key}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        type: 'clip_box',
        x: left,
        y: top,
        width,
        height,
        ...DEFAULT_LAYER_STYLE,
        stroke: fxInfo.stroke,
        shadow: fxInfo.shadow,
        colorOverlay: fxInfo.colorOverlay,
        isShapeLayer: shapeInfo.isShape && !useDataMask,
        shapeFillColor: shapeInfo.fillColor || '#25252b',
        opacity,
        blendMode,
        visible: !layer.hidden,
        isClippingMask: Boolean(layer.clipping),
        slotOrientation: slotKind,
        boxFillColor: shapeInfo.fillColor || '#25252b',
        originalShapeSrc,
        maskUrl: useDataMask ? originalShapeSrc : undefined,
        psdLayerKey: key,
        psdGroupPath: groupPath,
        hasEffects: fxInfo.hasEffects,
        effectsSummary: fxInfo.effectsSummary,
        clippedPhoto: null,
      });
      continue;
    }

    if (name.toLowerCase() === 'background' && key === '0') {
      let bgImageSrc: string | undefined;
      if (layer.canvas) {
        bgImageSrc = await canvasToPreviewUrl(layer.canvas, scaleX, scaleY, 'image/jpeg', 0.88);
      }
      layers.push({
        id: `bg-${key}-${Math.random().toString(36).slice(2, 6)}`,
        name: 'Background',
        type: 'background',
        x: 0,
        y: 0,
        width: targetW,
        height: targetH,
        ...DEFAULT_LAYER_STYLE,
        opacity,
        blendMode,
        visible: !layer.hidden,
        locked: true,
        bgColor: '#ffffff',
        bgImageSrc,
        colorOverlay: fxInfo.colorOverlay,
        psdLayerKey: key,
        psdGroupPath: groupPath,
        bgModified: false,
      });
      continue;
    }

    // Keep ALL other PSD layers (even non-raster adjustment/empty/shape/style layers!) so Layers Panel matches Photoshop!
    const { canvas: maskedCanvas, hasVisiblePixels } = buildMaskedPreviewCanvas(layer);
    const imageSrc =
      maskedCanvas && hasVisiblePixels
        ? await canvasToPreviewUrl(maskedCanvas, scaleX, scaleY, 'image/png')
        : undefined;
    if (maskedCanvas && maskedCanvas !== layer.canvas) {
      maskedCanvas.width = 0;
      maskedCanvas.height = 0;
    }

    const isSmart = Boolean(layer.placedLayer);
    const smartObjectData = isSmart
      ? await parseLinkedSmartObjectSheet(layer, psd.linkedFiles, psd.imageResources?.resolutionInfo?.horizontalResolution || 250)
      : undefined;

    layers.push({
      id: `lyr-${key}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      type: layer.text && !imageSrc ? 'text' : 'image',
      x: left,
      y: top,
      width,
      height,
      ...DEFAULT_LAYER_STYLE,
      stroke: fxInfo.stroke,
      shadow: fxInfo.shadow,
      colorOverlay: fxInfo.colorOverlay,
      isShapeLayer: shapeInfo.isShape,
      shapeFillColor: shapeInfo.fillColor,
      opacity,
      blendMode,
      visible: !layer.hidden,
      isClippingMask: Boolean(layer.clipping),
      isSmartObject: isSmart,
      ...(smartObjectData ? { smartObjectData } : {}),
      imageSrc,
      textContent: layer.text?.text,
      fontSize: layer.text?.style?.fontSize
        ? Math.max(14, Math.round(layer.text.style.fontSize * scaleY))
        : undefined,
      psdLayerKey: key,
      psdGroupPath: groupPath,
      hasEffects: fxInfo.hasEffects,
      effectsSummary: fxInfo.effectsSummary,
    });
  }

  if (!layers.some((l) => l.type === 'background')) {
    layers.unshift(createBaseBackgroundLayer(targetW, targetH, '#ffffff'));
  }

  return { layers, guides };
}

export interface PreindexedLayoutEntry {
  buffer: ArrayBuffer;
  psd: Psd;
  rawEntries: Array<{ layer: Layer; key: string; groupPath: string[] }>;
}

/**
 * Photoshop-style "Convert to Layers" for half-sheet Layout PSDs!
 * Positions all layers of the layout PSD centered on the Left Half, Right Half, or full Center.
 */
export async function loadLayoutPsdAsLayers(
  layout: PsdTemplateItem,
  targetW: number,
  targetH: number,
  placement: LayoutPlacement,
  customZoneRect?: { x: number; y: number; width: number; height: number },
  preindexedCache?: Map<string, PreindexedLayoutEntry>
): Promise<AlbumLayer[]> {
  const stableSourceId = `layout-src-${layout.id}`;
  let cachedEntry = preindexedCache?.get(layout.id);
  let buffer: ArrayBuffer;
  let psd: Psd;
  let rawEntries: Array<{ layer: Layer; key: string; groupPath: string[] }>;

  if (cachedEntry) {
    buffer = cachedEntry.buffer;
    psd = cachedEntry.psd;
    rawEntries = cachedEntry.rawEntries;
    if (!originalPsdBufferCache.has(stableSourceId)) {
      originalPsdBufferCache.set(stableSourceId, buffer);
    }
  } else {
    if (originalPsdBufferCache.has(stableSourceId)) {
      buffer = originalPsdBufferCache.get(stableSourceId)!;
    } else if (layout.source === 'server' && layout.fileUrl) {
      const res = await fetch(layout.fileUrl);
      buffer = await res.arrayBuffer();
      originalPsdBufferCache.set(stableSourceId, buffer);
    } else {
      const file = layout.file ?? (await layout.handle?.getFile());
      if (!file) return [];
      buffer = await file.arrayBuffer();
      originalPsdBufferCache.set(stableSourceId, buffer);
    }

    psd = readPsd(buffer, {
      skipLayerImageData: false,
      skipCompositeImageData: true,
      skipThumbnail: true,
      useImageData: false,
    });

    rawEntries = [];
    walkLayersWithGroups(psd.children, (layer, key, groupPath) => {
      rawEntries.push({ layer, key, groupPath });
    });

    if (preindexedCache) {
      preindexedCache.set(layout.id, { buffer, psd, rawEntries });
    }
  }

  // Reuse stable cache key per layout.id so Auto Album never leaks duplicate PSD buffers per sheet!
  const sourcePsdId = stableSourceId;

  const psdW = psd.width || targetW / 2;
  const psdH = psd.height || targetH;
  const zoneX = customZoneRect ? customZoneRect.x : placement === 'right' ? targetW / 2 : 0;
  const zoneY = customZoneRect ? customZoneRect.y : 0;
  const zoneW = customZoneRect ? Math.max(20, customZoneRect.width) : placement === 'center' ? targetW : targetW / 2;
  const zoneH = customZoneRect ? Math.max(20, customZoneRect.height) : targetH;

  // Fit layout proportionally inside the target zone while preserving aspect ratio
  const padFactor = customZoneRect ? 1.0 : 0.96;
  const scale = Math.min((zoneW * padFactor) / psdW, (zoneH * padFactor) / psdH);
  const drawW = psdW * scale;
  const drawH = psdH * scale;
  const offsetX = zoneX + (zoneW - drawW) / 2;
  const offsetY = zoneY + (zoneH - drawH) / 2;

  const groupLabel = `${layout.name.replace(/\.psd$/i, '')} (${
    placement === 'left' ? 'Left' : placement === 'right' ? 'Right' : 'Center'
  })`;

  const out: AlbumLayer[] = [];
  for (const { layer, key, groupPath } of rawEntries) {
    const name = layer.name || 'Layer';
    // Skip opaque full-canvas background layer when inserting layout into an existing spread
    if (name.toLowerCase() === 'background' && key === '0') continue;

    const rawW = Math.max(10, (layer.right ?? psdW) - (layer.left ?? 0));
    const rawH = Math.max(10, (layer.bottom ?? psdH) - (layer.top ?? 0));
    const left = Math.round(offsetX + (layer.left ?? 0) * scale);
    const top = Math.round(offsetY + (layer.top ?? 0) * scale);
    const width = Math.max(12, Math.round(rawW * scale));
    const height = Math.max(12, Math.round(rawH * scale));
    const slotKind = classifyClipLayerName(name, rawW, rawH);
    const opacity = layer.opacity !== undefined ? Math.round(layer.opacity * 100) : 100;
    const blendMode = mapPsdBlendMode(layer.blendMode);
    const fxInfo = extractLayerEffects(layer, scale);
    const shapeInfo = detectShapeLayerInfo(layer);

    const {
      canvas: maskedCanvas,
      hasAlphaOrMask,
      hasVisiblePixels,
      hasUsableMaskArea,
    } = buildMaskedPreviewCanvas(layer);
    const useDataMask = Boolean(slotKind && hasAlphaOrMask && hasVisiblePixels && hasUsableMaskArea);
    const previewSrc =
      maskedCanvas && hasVisiblePixels
        ? useDataMask
          ? canvasToMaskDataUrl(maskedCanvas, scale, scale)
          : await canvasToPreviewUrl(maskedCanvas, scale, scale, 'image/png')
        : undefined;
    if (maskedCanvas && maskedCanvas !== layer.canvas) {
      maskedCanvas.width = 0;
      maskedCanvas.height = 0;
    }

    if (slotKind) {
      out.push({
        id: `lay-slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        type: 'clip_box',
        x: left,
        y: top,
        width,
        height,
        ...DEFAULT_LAYER_STYLE,
        stroke: fxInfo.stroke,
        shadow: fxInfo.shadow,
        colorOverlay: fxInfo.colorOverlay,
        isShapeLayer: shapeInfo.isShape && !useDataMask,
        shapeFillColor: shapeInfo.fillColor || '#25252b',
        opacity,
        blendMode,
        visible: !layer.hidden,
        isClippingMask: Boolean(layer.clipping),
        slotOrientation: slotKind,
        boxFillColor: shapeInfo.fillColor || '#25252b',
        originalShapeSrc: previewSrc,
        maskUrl: useDataMask ? previewSrc : undefined,
        psdLayerKey: key,
        sourcePsdId,
        psdGroupPath: [groupLabel, ...groupPath],
        hasEffects: fxInfo.hasEffects,
        effectsSummary: fxInfo.effectsSummary,
        clippedPhoto: null,
      });
    } else {
      const isSmart = Boolean(layer.placedLayer);
      const smartObjectData = isSmart
        ? await parseLinkedSmartObjectSheet(layer, psd.linkedFiles, psd.imageResources?.resolutionInfo?.horizontalResolution || 250)
        : undefined;
      out.push({
        id: `lay-lyr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        type: layer.text && !previewSrc ? 'text' : 'image',
        x: left,
        y: top,
        width,
        height,
        ...DEFAULT_LAYER_STYLE,
        stroke: fxInfo.stroke,
        shadow: fxInfo.shadow,
        colorOverlay: fxInfo.colorOverlay,
        isShapeLayer: shapeInfo.isShape,
        shapeFillColor: shapeInfo.fillColor,
        opacity,
        blendMode,
        visible: !layer.hidden,
        isClippingMask: Boolean(layer.clipping),
        isSmartObject: isSmart,
        ...(smartObjectData ? { smartObjectData } : {}),
        imageSrc: previewSrc,
        textContent: layer.text?.text,
        fontSize: layer.text?.style?.fontSize
          ? Math.max(14, Math.round(layer.text.style.fontSize * scale))
          : undefined,
        psdLayerKey: key,
        sourcePsdId,
        psdGroupPath: [groupLabel, ...groupPath],
        hasEffects: fxInfo.hasEffects,
        effectsSummary: fxInfo.effectsSummary,
      });
    }
  }

  return out;
}

/**
 * Matches Portrait photos STRICTLY to Portrait clip boxes (_V or height>width),
 * Landscape photos STRICTLY to Landscape clip boxes, IN EXACT USER SELECTION ORDER!
 * Default fitMode is 'cover' so BOTH width and height fill the placeholder cleanly
 * with 100% original aspect ratio & ZERO cropped/lost pixels (Photoshop clipping mask!).
 */
export function assignPhotosToLayers(
  layers: AlbumLayer[],
  photos: PhotoItem[],
  shuffle = false,
  asSmartObject = true
): { updatedLayers: AlbumLayer[]; usedPhotoIds: string[] } {
  if (photos.length === 0) return { updatedLayers: layers, usedPhotoIds: [] };

  const slots = layers
    .map((layer, index) => ({ layer, index }))
    .filter(({ layer }) => layer.type === 'clip_box');
  if (slots.length === 0) return { updatedLayers: layers, usedPhotoIds: [] };

  const maybeShuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    if (!shuffle) return copy;
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  // Preserve exact user selection order when not shuffling!
  const highlights = maybeShuffle(photos.filter((p) => p.isHighlight));
  const portraits = maybeShuffle(photos.filter((p) => p.isPortrait && !p.isHighlight));
  const landscapes = maybeShuffle(photos.filter((p) => !p.isPortrait && !p.isHighlight));

  const assignedPhotoIds = new Set<string>();
  const slotToPhoto = new Map<string, PhotoItem>();

  const isPortraitSlot = (l: AlbumLayer) =>
    l.slotOrientation === 'portrait' || l.height > l.width * 1.05;

  // Order slots left-to-right (top-to-bottom tiebreaker) so ordered selection fills cleanly in sequence!
  const orderedSlots = [...slots].sort((a, b) => {
    if (Math.abs(a.layer.x - b.layer.x) > 40) return a.layer.x - b.layer.x;
    return a.layer.y - b.layer.y;
  });

  // For highlights only, pick the largest matching-orientation slot
  const largestSlots = [...slots].sort(
    (a, b) => b.layer.width * b.layer.height - a.layer.width * a.layer.height
  );

  // 1. Big / Highlight / Half -> largest matching-orientation slot
  for (const hero of highlights) {
    const preferred = largestSlots.find(
      (s) => !slotToPhoto.has(s.layer.id) && hero.isPortrait === isPortraitSlot(s.layer)
    );
    if (preferred) {
      slotToPhoto.set(preferred.layer.id, hero);
      assignedPhotoIds.add(hero.id);
    }
  }

  // 2. Portrait photos -> Portrait boxes STRICTLY in selection order
  const pQueue = [...portraits];
  for (const s of orderedSlots) {
    if (slotToPhoto.has(s.layer.id)) continue;
    if (isPortraitSlot(s.layer) && pQueue.length > 0) {
      const next = pQueue.shift()!;
      slotToPhoto.set(s.layer.id, next);
      assignedPhotoIds.add(next.id);
    }
  }

  // 3. Landscape photos -> Landscape boxes STRICTLY in selection order
  const lQueue = [...landscapes];
  for (const s of orderedSlots) {
    if (slotToPhoto.has(s.layer.id)) continue;
    if (!isPortraitSlot(s.layer) && lQueue.length > 0) {
      const next = lQueue.shift()!;
      slotToPhoto.set(s.layer.id, next);
      assignedPhotoIds.add(next.id);
    }
  }

  const updatedLayers = layers.map((layer) => {
    const photo = slotToPhoto.get(layer.id);
    if (!photo) return layer;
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
      fitMode: 'cover', // Fills BOTH width & height cleanly with zero distortion & zero pixel loss!
    };
    return { ...layer, clippedPhoto: clipped };
  });

  return {
    updatedLayers,
    usedPhotoIds: Array.from(assignedPhotoIds),
  };
}

export function computeFittedImageRect(
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
  fitMode: 'width' | 'contain' | 'cover',
  scale = 1,
  panX = 0,
  panY = 0
): { drawW: number; drawH: number; offsetX: number; offsetY: number } {
  const imgRatio = imgW / Math.max(1, imgH);
  const boxRatio = boxW / Math.max(1, boxH);
  let drawW = boxW;
  let drawH = boxH;

  if (fitMode === 'width') {
    drawW = boxW * scale;
    drawH = drawW / imgRatio;
  } else if (fitMode === 'contain') {
    if (imgRatio > boxRatio) {
      drawW = boxW * scale;
      drawH = drawW / imgRatio;
    } else {
      drawH = boxH * scale;
      drawW = drawH * imgRatio;
    }
  } else {
    // 'cover' — BOTH width and height cover box completely while keeping 100% original aspect ratio!
    if (imgRatio > boxRatio) {
      drawH = boxH * scale;
      drawW = drawH * imgRatio;
    } else {
      drawW = boxW * scale;
      drawH = drawW / imgRatio;
    }
  }

  return {
    drawW,
    drawH,
    offsetX: boxW / 2 - drawW / 2 + panX * boxW,
    offsetY: boxH / 2 - drawH / 2 + panY * boxH,
  };
}

// Bounded LRU decoded image cache so repeated photos/BGs/masks decode only once during batch Auto Album generation
const MAX_DECODED_IMG_CACHE = 60;
const decodedImageCache = new Map<string, HTMLImageElement>();
const inFlightImageLoads = new Map<string, Promise<HTMLImageElement | null>>();

export function clearImageDecodeCache(): void {
  decodedImageCache.clear();
  inFlightImageLoads.clear();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  const canCache = src.length < 4096; // Skip huge inline data URLs from LRU cache
  if (canCache) {
    const cached = decodedImageCache.get(src);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      // Refresh LRU position
      decodedImageCache.delete(src);
      decodedImageCache.set(src, cached);
      return Promise.resolve(cached);
    }
    const inflight = inFlightImageLoads.get(src);
    if (inflight) return inflight;
  }

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    if (!src.startsWith('blob:') && !src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (canCache && img.naturalWidth > 0) {
        decodedImageCache.set(src, img);
        if (decodedImageCache.size > MAX_DECODED_IMG_CACHE) {
          const oldest = decodedImageCache.keys().next().value;
          if (oldest) decodedImageCache.delete(oldest);
        }
      }
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  }).finally(() => {
    if (canCache) inFlightImageLoads.delete(src);
  });

  if (canCache) inFlightImageLoads.set(src, p);
  return p;
}

function releasePsdLayerCanvases(layers: Layer[] | undefined): void {
  if (!layers) return;
  for (const l of layers) {
    if (l.canvas && l.canvas.width > 0) {
      l.canvas.width = 0;
      l.canvas.height = 0;
      l.canvas = undefined;
    }
    if (l.mask?.canvas && l.mask.canvas.width > 0) {
      l.mask.canvas.width = 0;
      l.mask.canvas.height = 0;
      l.mask.canvas = undefined;
    }
    if (l.children && l.children.length > 0) {
      releasePsdLayerCanvases(l.children);
    }
  }
}

/**
 * Tightly crops every eligible layer canvas to its non-transparent alpha bounding box
 * so transparent padding around photos/shapes/masks never bloats PSD file size.
 * Skips Smart Objects, text layers, vector-masked layers, and relative layer masks.
 */
function cropPsdLayersToAlphaBounds(layers: Layer[] | undefined): void {
  if (!layers) return;
  for (const l of layers) {
    if (l.children && l.children.length > 0) {
      cropPsdLayersToAlphaBounds(l.children);
    }
    if (
      !l.canvas ||
      l.placedLayer ||
      l.text ||
      l.vectorMask ||
      (l.mask && l.mask.positionRelativeToLayer)
    ) {
      continue;
    }
    const c = l.canvas;
    const cw = c.width;
    const ch = c.height;
    if (cw <= 2 || ch <= 2) continue;
    const ctx = c.getContext('2d');
    if (!ctx) continue;
    let img: ImageData;
    try {
      img = ctx.getImageData(0, 0, cw, ch);
    } catch {
      continue;
    }
    const d = img.data;
    let minX = cw;
    let minY = ch;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < ch; y++) {
      const rowOffset = y * cw * 4;
      for (let x = 0; x < cw; x++) {
        if (d[rowOffset + x * 4 + 3] > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const baseLeft = l.left ?? 0;
    const baseTop = l.top ?? 0;
    if (maxX < minX || maxY < minY) {
      const empty = document.createElement('canvas');
      empty.width = 1;
      empty.height = 1;
      c.width = 0;
      c.height = 0;
      l.canvas = empty;
      l.left = baseLeft;
      l.top = baseTop;
      l.right = baseLeft + 1;
      l.bottom = baseTop + 1;
      continue;
    }
    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;
    // Skip copy when less than 5% area would be trimmed (e.g., full opaque Background)
    if (cropW * cropH > cw * ch * 0.95) continue;
    const cropped = document.createElement('canvas');
    cropped.width = cropW;
    cropped.height = cropH;
    const cCtx = cropped.getContext('2d');
    if (!cCtx) continue;
    cCtx.drawImage(c, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
    c.width = 0;
    c.height = 0;
    l.canvas = cropped;
    l.left = baseLeft + minX;
    l.top = baseTop + minY;
    l.right = l.left + cropW;
    l.bottom = l.top + cropH;
  }
}

function traceMaskPath(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  maskShape: MaskShape,
  cornerRadius = 0
) {
  ctx.beginPath();
  if (maskShape === 'arch') {
    const r = w / 2;
    ctx.moveTo(0, h);
    ctx.lineTo(0, Math.min(r, h * 0.65));
    ctx.arc(w / 2, Math.min(r, h * 0.65), r, Math.PI, 0, false);
    ctx.lineTo(w, h);
    ctx.closePath();
  } else if (maskShape === 'oval') {
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (maskShape === 'diamond') {
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w, h / 2);
    ctx.lineTo(w / 2, h);
    ctx.lineTo(0, h / 2);
    ctx.closePath();
  } else if (cornerRadius > 0) {
    const r = Math.min(cornerRadius, w / 2, h / 2);
    ctx.roundRect(0, 0, w, h, r);
  } else if (maskShape === 'rounded') {
    const r = Math.min(w, h) * 0.12;
    ctx.roundRect(0, 0, w, h, r);
  } else {
    ctx.rect(0, 0, w, h);
  }
}

// renderBrushStrokesToContext is re-exported from ./brushEngine (supports up to 2000px, real hardness/feather, presets, and custom PNG tips).

function blendModeToComposite(mode: BlendMode): GlobalCompositeOperation {
  switch (mode) {
    case 'multiply':
    case 'screen':
    case 'overlay':
    case 'darken':
    case 'lighten':
    case 'color-dodge':
    case 'color-burn':
    case 'hard-light':
    case 'soft-light':
    case 'difference':
    case 'exclusion':
    case 'hue':
    case 'saturation':
    case 'color':
    case 'luminosity':
      return mode;
    default:
      return 'source-over';
  }
}

function renderTextCanvas(layer: AlbumLayer, scaleX: number, scaleY: number): HTMLCanvasElement {
  const w = Math.max(2, Math.round(layer.width * scaleX));
  const h = Math.max(2, Math.round(layer.height * scaleY));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const fontSize = (layer.fontSize || 42) * scaleY;
  const weight = layer.fontWeight || 600;
  const style = layer.fontStyle || 'normal';
  const family = layer.fontFamily || 'Cormorant Garamond';
  ctx.font = `${style} ${weight} ${fontSize}px "${family}", Georgia, serif`;
  ctx.fillStyle = layer.textColor || '#18181b';
  ctx.textBaseline = 'middle';
  const align = layer.textAlign || 'center';
  ctx.textAlign = align;
  const textX = align === 'left' ? 8 * scaleX : align === 'right' ? w - 8 * scaleX : w / 2;
  const lines = (layer.textContent || '').split('\n');
  const lineH = fontSize * (layer.lineHeight || 1.15);
  const startY = h / 2 - ((lines.length - 1) * lineH) / 2;
  ctx.save();
  const tsx = layer.textScaleX ?? 1;
  const tsy = layer.textScaleY ?? 1;
  if (tsx !== 1 || tsy !== 1) {
    ctx.translate(w / 2, h / 2);
    ctx.scale(tsx, tsy);
    ctx.translate(-w / 2, -h / 2);
  }
  lines.forEach((line, i) => {
    ctx.fillText(line, textX, startY + i * lineH);
  });
  ctx.restore();
  return c;
}

function makeUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function resolveFullResDrawSource(
  fallbackSrc: string,
  smartObjectKey?: string,
  nativeSrc?: string
): Promise<{
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap | null;
  rawUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}> {
  const soBuf = getSmartObjectBuffer(smartObjectKey);
  if (soBuf) {
    if (soBuf.canvas && soBuf.canvas.width > 0 && soBuf.canvas.height > 0) {
      return {
        source: soBuf.canvas,
        rawUrl: soBuf.objectUrl || nativeSrc || fallbackSrc,
        naturalWidth: soBuf.width,
        naturalHeight: soBuf.height,
      };
    }
    if (soBuf.bitmap && soBuf.bitmap.width > 0 && soBuf.bitmap.height > 0) {
      return {
        source: soBuf.bitmap,
        rawUrl: soBuf.objectUrl || nativeSrc || fallbackSrc,
        naturalWidth: soBuf.width,
        naturalHeight: soBuf.height,
      };
    }
    if (soBuf.objectUrl) {
      const im = await loadImage(soBuf.objectUrl);
      if (im) {
        return {
          source: im,
          rawUrl: soBuf.objectUrl,
          naturalWidth: im.naturalWidth || soBuf.width,
          naturalHeight: im.naturalHeight || soBuf.height,
        };
      }
    }
  }
  const preferred = nativeSrc || fallbackSrc;
  const img = await loadImage(preferred);
  if (img) {
    return {
      source: img,
      rawUrl: preferred,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
    };
  }
  if (preferred !== fallbackSrc) {
    const fb = await loadImage(fallbackSrc);
    if (fb) {
      return {
        source: fb,
        rawUrl: fallbackSrc,
        naturalWidth: fb.naturalWidth,
        naturalHeight: fb.naturalHeight,
      };
    }
  }
  return { source: null, rawUrl: fallbackSrc, naturalWidth: 0, naturalHeight: 0 };
}

/**
 * Builds an 8-bit grayscale Photoshop-compatible Layer Mask canvas combining
 * layer.layerMaskSrc (e.g., from @imgly/background-removal) + painted maskBrushStrokes.
 */
async function buildFullLayerMaskCanvas(
  layer: AlbumLayer,
  lw: number,
  lh: number,
  sx: number,
  sy: number
): Promise<HTMLCanvasElement> {
  const tw = Math.max(2, Math.round(lw));
  const th = Math.max(2, Math.round(lh));
  const mc = document.createElement('canvas');
  mc.width = tw;
  mc.height = th;
  const mCtx = mc.getContext('2d')!;
  mCtx.imageSmoothingEnabled = true;
  mCtx.imageSmoothingQuality = 'high';
  mCtx.fillStyle = layer.layerMaskInverted ? '#000000' : '#ffffff';
  mCtx.fillRect(0, 0, tw, th);

  const hasAffine = Boolean(layer.flipX || layer.flipY || (layer.rotation && Math.abs(layer.rotation) > 0.01));
  if (hasAffine) {
    mCtx.save();
    mCtx.translate(tw / 2, th / 2);
    if (layer.rotation) mCtx.rotate((layer.rotation * Math.PI) / 180);
    mCtx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
    mCtx.translate(-tw / 2, -th / 2);
  }
  if (layer.layerMaskSrc) {
    const mImg = await loadImage(layer.layerMaskSrc);
    if (mImg) {
      mCtx.drawImage(mImg, 0, 0, tw, th);
    }
  }
  if (layer.maskBrushStrokes?.length) {
    renderBrushStrokesToContext(mCtx, layer.maskBrushStrokes, sx, sy);
  }
  if (hasAffine) {
    mCtx.restore();
  }
  return mc;
}

/**
 * Applies a layer's non-destructive mask (layerMaskSrc + brush strokes) onto a scratch canvas
 * via destination-in alpha compositing, honoring layerMaskEnabled === false!
 */
async function applyLayerMaskToCanvas(
  targetCtx: CanvasRenderingContext2D,
  lw: number,
  lh: number,
  layer: AlbumLayer,
  sx: number,
  sy: number
): Promise<void> {
  if (!layer.hasLayerMask || layer.layerMaskEnabled === false) return;
  const mCanvas = await buildFullLayerMaskCanvas(layer, lw, lh, sx, sy);
  const mCtx = mCanvas.getContext('2d');
  if (mCtx) {
    const mData = mCtx.getImageData(0, 0, mCanvas.width, mCanvas.height);
    const md = mData.data;
    for (let i = 0; i < md.length; i += 4) {
      const lum = Math.round(md[i] * 0.299 + md[i + 1] * 0.587 + md[i + 2] * 0.114);
      const effA = Math.round((lum * md[i + 3]) / 255);
      md[i] = 255;
      md[i + 1] = 255;
      md[i + 2] = 255;
      md[i + 3] = effA;
    }
    mCtx.putImageData(mData, 0, 0);
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'destination-in';
    targetCtx.drawImage(mCanvas, 0, 0, lw, lh);
    targetCtx.restore();
  }
  mCanvas.width = 0;
  mCanvas.height = 0;
}

let smartObjectExportDepth = 0;
let smartObjectImportDepth = 0;

/**
 * Recursively parses a matching embedded PSD/PSB Smart Object from psd.linkedFiles
 * so opening a PSD with multi-layer Smart Objects supports full bi-directional editing!
 */
async function parseLinkedSmartObjectSheet(
  layer: Layer,
  linkedFiles: LinkedFile[] | undefined,
  defaultDpi = 250
): Promise<AlbumSheet | undefined> {
  if (!layer.placedLayer || !linkedFiles?.length || smartObjectImportDepth >= 2) return undefined;
  const targetId = layer.placedLayer.id || layer.placedLayer.placed;
  const lf = linkedFiles.find(
    (f) => f.id === targetId || (layer.placedLayer?.placed && f.id === layer.placedLayer.placed)
  );
  if (!lf?.data || lf.data.byteLength < 26) return undefined;

  // Check magic signature "8BPS" (PSD / PSB binary)
  const isPsdMagic =
    lf.data[0] === 0x38 &&
    lf.data[1] === 0x42 &&
    lf.data[2] === 0x50 &&
    lf.data[3] === 0x53;
  const isPsdType =
    lf.type === '8BPS' ||
    lf.type === 'psd ' ||
    /\.(psd|psb)$/i.test(lf.name || '');
  if (!isPsdMagic && !isPsdType) return undefined;

  smartObjectImportDepth++;
  try {
    const copy = new Uint8Array(lf.data.byteLength);
    copy.set(lf.data);
    const subPsd = readPsd(copy.buffer, {
      skipLayerImageData: false,
      skipCompositeImageData: true,
      skipThumbnail: true,
      useImageData: false,
    });
    const sw = Math.max(16, subPsd.width || 1200);
    const sh = Math.max(16, subPsd.height || 1200);
    const dpi = subPsd.imageResources?.resolutionInfo?.horizontalResolution || defaultDpi;
    const rawEntries: Array<{ layer: Layer; key: string; groupPath: string[] }> = [];
    walkLayersWithGroups(subPsd.children, (sl, key, gp) => {
      rawEntries.push({ layer: sl, key, groupPath: gp });
    });
    const subLayers: AlbumLayer[] = [];
    for (const { layer: sl, key, groupPath } of rawEntries) {
      const rw = Math.max(2, (sl.right ?? sw) - (sl.left ?? 0));
      const rh = Math.max(2, (sl.bottom ?? sh) - (sl.top ?? 0));
      const { canvas: maskedCanvas, hasVisiblePixels } = buildMaskedPreviewCanvas(sl);
      const imageSrc =
        maskedCanvas && hasVisiblePixels
          ? await canvasToPreviewUrl(maskedCanvas, 1, 1, 'image/png')
          : undefined;
      if (maskedCanvas && maskedCanvas !== sl.canvas) {
        maskedCanvas.width = 0;
        maskedCanvas.height = 0;
      }
      const nestedSo = sl.placedLayer
        ? await parseLinkedSmartObjectSheet(sl, subPsd.linkedFiles, dpi)
        : undefined;
      subLayers.push({
        id: `so-lyr-${key}-${Math.random().toString(36).slice(2, 6)}`,
        name: sl.name || 'Layer',
        type: sl.text && !imageSrc ? 'text' : 'image',
        x: sl.left ?? 0,
        y: sl.top ?? 0,
        width: rw,
        height: rh,
        ...DEFAULT_LAYER_STYLE,
        opacity: sl.opacity !== undefined ? Math.round(sl.opacity * 100) : 100,
        blendMode: mapPsdBlendMode(sl.blendMode),
        visible: !sl.hidden,
        isClippingMask: Boolean(sl.clipping),
        isSmartObject: Boolean(sl.placedLayer),
        ...(nestedSo ? { smartObjectData: nestedSo } : {}),
        imageSrc,
        textContent: sl.text?.text,
        psdLayerKey: key,
        psdGroupPath: groupPath,
      });
    }
    return {
      id: `so-doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: (lf.name || layer.name || 'SmartObject').replace(/\.(psd|psb)$/i, ''),
      spec: {
        id: `so-spec-${sw}x${sh}`,
        label: `${sw}×${sh} px`,
        widthInches: Number((sw / dpi).toFixed(2)),
        heightInches: Number((sh / dpi).toFixed(2)),
        dpi,
        workWidth: sw,
        workHeight: sh,
      },
      layers: subLayers,
      guides: [],
    };
  } catch {
    return undefined;
  } finally {
    smartObjectImportDepth--;
  }
}

/** Ensures ag-psd always receives a real browser HTMLCanvasElement (never OffscreenCanvas). */
function toHtmlCanvas(
  source: HTMLCanvasElement | OffscreenCanvas | HTMLImageElement | ImageBitmap | null | undefined
): HTMLCanvasElement | undefined {
  if (!source) return undefined;
  if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
    return source.width > 0 && source.height > 0 ? source : undefined;
  }
  const w =
    source instanceof HTMLImageElement
      ? source.naturalWidth || source.width
      : (source as { width?: number }).width || 0;
  const h =
    source instanceof HTMLImageElement
      ? source.naturalHeight || source.height
      : (source as { height?: number }).height || 0;
  if (w < 1 || h < 1) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  try {
    ctx.drawImage(source as CanvasImageSource, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return undefined;
  }
}

function buildTransformedQuad(
  pLeft: number,
  pTop: number,
  pW: number,
  pH: number,
  transform?: {
    flipX?: boolean;
    flipY?: boolean;
    rotation?: number;
    perspectiveCorners?: AlbumLayer['perspectiveCorners'];
  }
): number[] {
  const cx = pLeft + pW / 2;
  const cy = pTop + pH / 2;
  const sx = transform?.flipX ? -1 : 1;
  const sy = transform?.flipY ? -1 : 1;
  const rad = ((transform?.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const pc = transform?.perspectiveCorners;
  const corners: Array<[number, number]> = pc
    ? [
        [pc.nw.x - pW / 2, pc.nw.y - pH / 2],
        [pc.ne.x - pW / 2, pc.ne.y - pH / 2],
        [pc.se.x - pW / 2, pc.se.y - pH / 2],
        [pc.sw.x - pW / 2, pc.sw.y - pH / 2],
      ]
    : [
        [-pW / 2, -pH / 2],
        [pW / 2, -pH / 2],
        [pW / 2, pH / 2],
        [-pW / 2, pH / 2],
      ];
  const quad: number[] = [];
  for (const [lx, ly] of corners) {
    const fx = lx * sx;
    const fy = ly * sy;
    quad.push(cx + fx * cos - fy * sin, cy + fx * sin + fy * cos);
  }
  return quad;
}

async function embedSmartObjectPlacedLayer(
  srcUrl: string,
  name: string,
  pLeft: number,
  pTop: number,
  pW: number,
  pH: number,
  origW: number,
  origH: number,
  dpi: number,
  linkedFiles: LinkedFile[],
  smartObjectData?: AlbumSheet,
  transform?: {
    flipX?: boolean;
    flipY?: boolean;
    rotation?: number;
    perspectiveCorners?: AlbumLayer['perspectiveCorners'];
  }
): Promise<Layer['placedLayer'] | undefined> {
  try {
    const id = makeUuid();
    const cleanBase = (name || 'Smart_Object').replace(/\.(jpg|jpeg|png|webp|psd|psb)$/i, '') || 'Smart_Object';
    let rawBytes: Uint8Array | null = null;
    let fileType = 'psd ';
    let fileName = `${cleanBase}.psb`;
    let docW = Math.max(1, Math.round(origW));
    let docH = Math.max(1, Math.round(origH));

    // 1. Serialize multi-layer internal Smart Object document as a real embedded .psb binary!
    if (
      smartObjectData &&
      Array.isArray(smartObjectData.layers) &&
      smartObjectData.layers.length > 0 &&
      smartObjectExportDepth < 2
    ) {
      smartObjectExportDepth++;
      try {
        const nestedBuf = await buildSheetPsdBuffer(smartObjectData);
        if (nestedBuf && nestedBuf.byteLength > 256) {
          rawBytes = new Uint8Array(nestedBuf);
          docW = Math.max(1, Math.round(smartObjectData.spec.workWidth || origW));
          docH = Math.max(1, Math.round(smartObjectData.spec.workHeight || origH));
        }
      } catch {
        rawBytes = null;
      } finally {
        smartObjectExportDepth--;
      }
    }

    // 2. Guaranteed non-empty fallback: build a genuine 1-layer .psb backed by a standard HTMLCanvasElement!
    if (!rawBytes && srcUrl) {
      const img = await loadImage(srcUrl);
      const innerCanvas = toHtmlCanvas(img);
      if (innerCanvas) {
        docW = innerCanvas.width;
        docH = innerCanvas.height;
        const internalPsd: Psd = {
          width: docW,
          height: docH,
          channels: 3,
          bitsPerChannel: 8,
          colorMode: 3,
          canvas: innerCanvas,
          children: [
            {
              name: cleanBase,
              left: 0,
              top: 0,
              right: docW,
              bottom: docH,
              opacity: 1,
              blendMode: 'normal',
              hidden: false,
              canvas: innerCanvas,
            },
          ],
        };
        const psbBuf = writePsd(internalPsd, {
          generateThumbnail: false,
          invalidateTextLayers: false,
          compress: true,
        });
        rawBytes = new Uint8Array(psbBuf);
        fileType = 'psd ';
        fileName = `${cleanBase}.psb`;
      } else {
        // Last resort raw fetch if image decode failed (e.g. CORS)
        const resp = await fetch(srcUrl);
        rawBytes = new Uint8Array(await resp.arrayBuffer());
        const isPng = /\.png$/i.test(name) || srcUrl.startsWith('data:image/png');
        fileType = isPng ? 'PNGf' : 'JPEG';
        fileName = name;
      }
    }

    if (!rawBytes || rawBytes.byteLength === 0) return undefined;

    linkedFiles.push({
      id,
      name: fileName,
      type: fileType,
      creator: '8BIM',
      data: rawBytes,
    });
    const quad = buildTransformedQuad(pLeft, pTop, pW, pH, transform);
    return {
      id,
      placed: id,
      type: 'raster',
      transform: quad,
      nonAffineTransform: quad,
      width: docW,
      height: docH,
      resolution: { value: dpi, units: 'Density' },
    };
  } catch {
    return undefined;
  }
}

async function buildClippedPhotoPsdLayer(
  cp: ClippedPhotoState,
  left: number,
  top: number,
  lw: number,
  lh: number,
  opacity: number,
  hidden: boolean,
  blendMode: BlendMode,
  dpi: number,
  linkedFiles: LinkedFile[],
  options?: { scaleX?: number; scaleY?: number; hueSat?: HueSaturationAdjustment }
): Promise<{ layer: Layer; photoCanvas: HTMLCanvasElement; fitted: ReturnType<typeof computeFittedImageRect> } | null> {
  const baseSrc = cp.pfixOriginalSrc || cp.src;
  const resolved = await resolveFullResDrawSource(baseSrc, cp.smartObjectKey, cp.nativeSrc);
  if (!resolved.source) return null;

  let drawSource: HTMLImageElement | HTMLCanvasElement | ImageBitmap = resolved.source;
  const hasPFix = isPFixModified(cp.pfix);
  if (hasPFix && cp.pfix && resolved.source instanceof HTMLImageElement) {
    const baked = await renderPFixToCanvas(resolved.source, cp.pfix, 0);
    if (baked) drawSource = baked;
  }

  const origW = resolved.naturalWidth || cp.naturalWidth;
  const origH = resolved.naturalHeight || cp.naturalHeight;
  let fitted: ReturnType<typeof computeFittedImageRect>;
  let pW: number;
  let pH: number;
  let pLeft: number;
  let pTop: number;

  if (cp.lockedRect && options?.scaleX && options?.scaleY) {
    pLeft = Math.round(cp.lockedRect.x * options.scaleX);
    pTop = Math.round(cp.lockedRect.y * options.scaleY);
    pW = Math.max(2, Math.round(cp.lockedRect.width * options.scaleX));
    pH = Math.max(2, Math.round(cp.lockedRect.height * options.scaleY));
    fitted = { drawW: pW, drawH: pH, offsetX: pLeft - left, offsetY: pTop - top };
  } else {
    fitted = computeFittedImageRect(
      origW,
      origH,
      lw,
      lh,
      cp.fitMode,
      cp.scale,
      cp.panX,
      cp.panY
    );
    pW = Math.max(2, Math.round(fitted.drawW));
    pH = Math.max(2, Math.round(fitted.drawH));
    pLeft = Math.round(left + fitted.offsetX);
    pTop = Math.round(top + fitted.offsetY);
  }

  const photoCanvas = document.createElement('canvas');
  photoCanvas.width = pW;
  photoCanvas.height = pH;
  const pCtx = photoCanvas.getContext('2d')!;
  pCtx.imageSmoothingEnabled = true;
  pCtx.imageSmoothingQuality = 'high';
  pCtx.save();
  const hsFilter = hueSatToCssFilter(options?.hueSat);
  if (hsFilter) pCtx.filter = hsFilter;
  pCtx.translate(pW / 2, pH / 2);
  pCtx.scale(cp.flipX ? -1 : 1, cp.flipY ? -1 : 1);
  pCtx.drawImage(drawSource, -pW / 2, -pH / 2, pW, pH);
  pCtx.restore();

  let placedLayer: Layer['placedLayer'] | undefined;
  if (cp.isSmartObject && (!hasPFix || (cp.smartObjectData && cp.smartObjectData.layers.length > 0))) {
    placedLayer = await embedSmartObjectPlacedLayer(
      resolved.rawUrl,
      cp.photoName,
      pLeft,
      pTop,
      pW,
      pH,
      origW,
      origH,
      dpi,
      linkedFiles,
      cp.smartObjectData,
      { flipX: cp.flipX, flipY: cp.flipY, rotation: 0 }
    );
  }

  return {
    photoCanvas,
    fitted,
    layer: {
      name: cp.photoName,
      left: pLeft,
      top: pTop,
      right: pLeft + pW,
      bottom: pTop + pH,
      clipping: true,
      opacity,
      hidden,
      blendMode: toPsdBlendMode(blendMode),
      canvas: photoCanvas,
      ...(placedLayer ? { placedLayer } : {}),
    },
  };
}

function scaleVectorMaskPaths(
  vectorMask: NonNullable<Layer['vectorMask']>,
  origL: number,
  origT: number,
  origW: number,
  origH: number,
  dstL: number,
  dstT: number,
  dstW: number,
  dstH: number
): NonNullable<Layer['vectorMask']> {
  const sx = dstW / Math.max(1, origW);
  const sy = dstH / Math.max(1, origH);
  const mapX = (x: number) => dstL + (x - origL) * sx;
  const mapY = (y: number) => dstT + (y - origT) * sy;
  return {
    ...vectorMask,
    paths: vectorMask.paths.map((p) => ({
      ...p,
      knots: p.knots.map((k) => ({
        ...k,
        points: k.points.map((v, idx) => (idx % 2 === 0 ? mapX(v) : mapY(v))),
      })),
    })),
  };
}

function resizeCanvasExact(src: HTMLCanvasElement, dstW: number, dstH: number): HTMLCanvasElement {
  const tw = Math.max(2, Math.round(dstW));
  const th = Math.max(2, Math.round(dstH));
  if (src.width === tw && src.height === th) return src;
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  c.getContext('2d')!.drawImage(src, 0, 0, tw, th);
  return c;
}

/**
 * Reuses the EXACT untouched original ag-psd Layer object from a cached Layout PSD
 * ("Convert to Layers" — preserves original layer styles, effects, vector masks,
 * Smart Objects, blend modes, and pixel data without redrawing!).
 */
async function buildOriginalLayoutPsdLayer(
  layer: AlbumLayer,
  targetScaleX: number,
  targetScaleY: number,
  dpi: number,
  linkedFiles: LinkedFile[],
  layoutCache: Map<string, { psd: Psd; layerMap: Map<string, Layer> }>,
  buildMaskCanvas: (l: AlbumLayer, lw: number, lh: number, sx: number, sy: number) => Promise<HTMLCanvasElement>
): Promise<Layer[] | null> {
  if (!layer.sourcePsdId || !layer.psdLayerKey) return null;
  let entry = layoutCache.get(layer.sourcePsdId);
  if (!entry) {
    const rawBuf = originalPsdBufferCache.get(layer.sourcePsdId);
    if (!rawBuf) return null;
    const layoutPsd = readPsd(rawBuf.slice(0), {
      skipLayerImageData: false,
      skipCompositeImageData: true,
      skipThumbnail: true,
    });
    const layerMap = new Map<string, Layer>();
    const indexNodes = (nodes: Layer[] | undefined, prefix = '') => {
      if (!nodes) return;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const key = prefix ? `${prefix}.${i}` : `${i}`;
        if (n.children && n.children.length > 0) {
          indexNodes(n.children, key);
        } else {
          layerMap.set(key, n);
        }
      }
    };
    indexNodes(layoutPsd.children);
    if (layoutPsd.linkedFiles?.length) {
      for (const lf of layoutPsd.linkedFiles) {
        if (!linkedFiles.some((x) => x.id === lf.id)) {
          linkedFiles.push(lf);
        }
      }
    }
    entry = { psd: layoutPsd, layerMap };
    layoutCache.set(layer.sourcePsdId, entry);
  }

  const orig = entry.layerMap.get(layer.psdLayerKey);
  if (!orig) return null;

  const dstL = Math.round(layer.x * targetScaleX);
  const dstT = Math.round(layer.y * targetScaleY);
  const dstW = Math.max(2, Math.round(layer.width * targetScaleX));
  const dstH = Math.max(2, Math.round(layer.height * targetScaleY));
  const origL = orig.left ?? 0;
  const origT = orig.top ?? 0;
  const origW = Math.max(1, (orig.right ?? origL + dstW) - origL);
  const origH = Math.max(1, (orig.bottom ?? origT + dstH) - origT);
  const avgScale = (targetScaleX + targetScaleY) / 2;

  const cloned: Layer = {
    ...orig,
    name: layer.name,
    hidden: !layer.visible,
    opacity: Math.max(0, Math.min(1, layer.opacity / 100)),
    left: dstL,
    top: dstT,
    right: dstL + dstW,
    bottom: dstT + dstH,
  };

  if (layer.blendMode !== mapPsdBlendMode(orig.blendMode)) {
    cloned.blendMode = toPsdBlendMode(layer.blendMode);
  }
  if (Boolean(orig.clipping) !== layer.isClippingMask) {
    cloned.clipping = layer.isClippingMask;
  }

  // Keep original effects UNTOUCHED unless user explicitly edited them!
  if (layer.effectsModified) {
    const nextFx = buildPsdEffectsFromLayer(layer, avgScale);
    if (nextFx) {
      const mergedFx: NonNullable<Layer['effects']> = {
        ...(orig.effects || {}),
        scale: orig.effects?.scale ?? 1,
      };
      if (layer.stroke.enabled) mergedFx.stroke = nextFx.stroke;
      else delete mergedFx.stroke;
      if (layer.shadow.enabled) mergedFx.dropShadow = nextFx.dropShadow;
      else delete mergedFx.dropShadow;
      if (layer.colorOverlay?.enabled) mergedFx.solidFill = nextFx.solidFill;
      else delete mergedFx.solidFill;
      cloned.effects = sanitizeExistingEffects(mergedFx);
    } else if (orig.effects) {
      const cleaned: NonNullable<Layer['effects']> = { ...orig.effects };
      delete cleaned.stroke;
      delete cleaned.dropShadow;
      delete cleaned.solidFill;
      cloned.effects = Object.keys(cleaned).length > 1 ? sanitizeExistingEffects(cleaned) : undefined;
    }
  } else if (orig.effects) {
    cloned.effects = sanitizeExistingEffects(orig.effects);
  }

  // Preserve custom maskUrl (user dropped a PNG/JPG mask) — NEVER replace it with a rectangular vector mask!
  const hasCustomMaskUrl = Boolean(layer.maskUrl && layer.maskUrl !== layer.originalShapeSrc);
  if (hasCustomMaskUrl && layer.maskUrl) {
    const mImg = await loadImage(layer.maskUrl);
    if (mImg) {
      const mCanvas = document.createElement('canvas');
      mCanvas.width = dstW;
      mCanvas.height = dstH;
      const mCtx = mCanvas.getContext('2d')!;
      if (layer.type === 'clip_box') {
        mCtx.drawImage(mImg, 0, 0, dstW, dstH);
      } else {
        if (orig.canvas) {
          mCtx.drawImage(resizeCanvasExact(orig.canvas, dstW, dstH), 0, 0);
        }
        mCtx.globalCompositeOperation = 'destination-in';
        mCtx.drawImage(mImg, 0, 0, dstW, dstH);
      }
      cloned.canvas = applyHueSatToCanvas(mCanvas, layer.hueSat);
      delete cloned.vectorMask;
      delete cloned.vectorFill;
    }
  } else if (
    layer.shapeModified &&
    layer.isShapeLayer &&
    !layer.maskUrl &&
    (orig.vectorFill || orig.vectorMask || !orig.canvas)
  ) {
    const radiusScaled = Math.round((layer.cornerRadius || 0) * avgScale);
    const vecProps = buildVectorShapeLayerProps(
      dstL,
      dstT,
      dstW,
      dstH,
      layer.maskShape,
      radiusScaled,
      layer.shapeFillColor || layer.boxFillColor || '#26262d'
    );
    cloned.vectorFill = vecProps.vectorFill;
    cloned.vectorMask = vecProps.vectorMask;
    delete cloned.canvas;
  } else {
    if (orig.vectorMask) {
      cloned.vectorMask = scaleVectorMaskPaths(
        orig.vectorMask,
        origL,
        origT,
        origW,
        origH,
        dstL,
        dstT,
        dstW,
        dstH
      );
    }
    if (orig.canvas) {
      cloned.canvas = applyHueSatToCanvas(
        resizeCanvasExact(orig.canvas, dstW, dstH),
        layer.hueSat
      );
    }
  }

  // Keep original Photoshop Smart Object placement transform synced to new position/size
  if (orig.placedLayer) {
    cloned.placedLayer = {
      ...orig.placedLayer,
      transform: [dstL, dstT, dstL + dstW, dstT, dstL + dstW, dstT + dstH, dstL, dstT + dstH],
    };
  }

  // Keep original mask untouched unless user explicitly painted/created a new mask
  if (layer.maskModified && layer.hasLayerMask) {
    cloned.mask = {
      left: dstL,
      top: dstT,
      right: dstL + dstW,
      bottom: dstT + dstH,
      defaultColor: layer.layerMaskInverted ? 0 : 255,
      positionRelativeToLayer: false,
      disabled: layer.layerMaskEnabled === false,
      canvas: await buildMaskCanvas(layer, dstW, dstH, targetScaleX, targetScaleY),
    };
  } else if (orig.mask) {
    const ml = orig.mask.left ?? origL;
    const mt = orig.mask.top ?? origT;
    const mw = Math.max(1, (orig.mask.right ?? ml + origW) - ml);
    const mh = Math.max(1, (orig.mask.bottom ?? mt + origH) - mt);
    const sx = dstW / origW;
    const sy = dstH / origH;
    const newML = Math.round(dstL + (ml - origL) * sx);
    const newMT = Math.round(dstT + (mt - origT) * sy);
    const newMW = Math.max(2, Math.round(mw * sx));
    const newMH = Math.max(2, Math.round(mh * sy));
    cloned.mask = {
      ...orig.mask,
      left: newML,
      top: newMT,
      right: newML + newMW,
      bottom: newMT + newMH,
      ...(orig.mask.canvas ? { canvas: resizeCanvasExact(orig.mask.canvas, newMW, newMH) } : {}),
    };
  }

  const out: Layer[] = [cloned];
  if (layer.type === 'clip_box' && layer.clippedPhoto) {
    const built = await buildClippedPhotoPsdLayer(
      layer.clippedPhoto,
      dstL,
      dstT,
      dstW,
      dstH,
      layer.opacity / 100,
      !layer.visible,
      layer.blendMode,
      dpi,
      linkedFiles,
      { scaleX: targetScaleX, scaleY: targetScaleY, hueSat: layer.hueSat }
    );
    if (built) {
      if (layer.photoMask?.enabled) {
        const pmCanvas = document.createElement('canvas');
        pmCanvas.width = dstW;
        pmCanvas.height = dstH;
        const pmCtx = pmCanvas.getContext('2d')!;
        pmCtx.fillStyle = layer.photoMask.inverted ? '#000000' : '#ffffff';
        pmCtx.fillRect(0, 0, dstW, dstH);
        if (layer.photoMask.strokes.length > 0) {
          renderBrushStrokesToContext(pmCtx, layer.photoMask.strokes, targetScaleX, targetScaleY);
        }
        built.layer.mask = {
          left: dstL,
          top: dstT,
          right: dstL + dstW,
          bottom: dstT + dstH,
          defaultColor: layer.photoMask.inverted ? 0 : 255,
          positionRelativeToLayer: false,
          disabled: false,
          canvas: pmCanvas,
        };
      }
      out.push(built.layer);
    }
  }
  return out;
}

/**
 * Builds the exact PSD binary ArrayBuffer matching RapidAlbum Studio workspace state:
 * - Honors EVERY deleted original PSD layer (never resurrects deleted layers!)
 * - Honors modified/replaced backgrounds (never reverts to old PSD bg!)
 * - Preserves untouched original PSD filters, masks, styles, and groups on kept layers!
 * - Always writes a crisp real `psd.canvas` composite thumbnail!
 */
export async function buildSheetPsdBuffer(sheet: AlbumSheet): Promise<ArrayBuffer> {
  if (document.fonts) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }

  const w = Math.round(sheet.spec.widthInches * sheet.spec.dpi);
  const h = Math.round(sheet.spec.heightInches * sheet.spec.dpi);
  const scaleX = w / sheet.spec.workWidth;
  const scaleY = h / sheet.spec.workHeight;
  const avgScale = (scaleX + scaleY) / 2;

  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = w;
  compositeCanvas.height = h;
  const compCtx = compositeCanvas.getContext('2d')!;
  compCtx.fillStyle = '#ffffff';
  compCtx.fillRect(0, 0, w, h);

  const buildLayerMaskCanvas = (layer: AlbumLayer, lw: number, lh: number, sx: number, sy: number) =>
    buildFullLayerMaskCanvas(layer, lw, lh, sx, sy);

  // Paint real composite thumbnail canvas strictly matching sheet.layers (clipping stacks, stretched images, perspective warps, shadows, strokes, overlays, masks & brush!)
  const renderLayerToTmp = async (
    layer: AlbumLayer,
    lw: number,
    lh: number,
    left: number,
    top: number,
    radius: number
  ): Promise<{ tmp: HTMLCanvasElement; drew: boolean }> => {
    const tmp = document.createElement('canvas');
    tmp.width = lw;
    tmp.height = lh;
    const tCtx = tmp.getContext('2d')!;
    let drew = false;

    if (layer.type === 'brush' && layer.brushStrokes?.length) {
      tCtx.save();
      tCtx.translate(-left, -top);
      renderBrushStrokesToContext(tCtx, layer.brushStrokes, scaleX, scaleY);
      tCtx.restore();
      return { tmp, drew: true };
    }

    if (layer.type === 'clip_box') {
      if (layer.clippedPhoto) {
        const cp = layer.clippedPhoto;
        const img = await loadImage(cp.pfixOriginalSrc || cp.src);
        if (img) {
          let drawSrc: HTMLImageElement | HTMLCanvasElement = img;
          if (isPFixModified(cp.pfix) && cp.pfix) {
            const baked = await renderPFixToCanvas(img, cp.pfix, 0);
            if (baked) drawSrc = baked;
          }
          const fitted = cp.lockedRect
            ? {
                drawW: cp.lockedRect.width * scaleX,
                drawH: cp.lockedRect.height * scaleY,
                offsetX: cp.lockedRect.x * scaleX - left,
                offsetY: cp.lockedRect.y * scaleY - top,
              }
            : computeFittedImageRect(
                img.naturalWidth || cp.naturalWidth,
                img.naturalHeight || cp.naturalHeight,
                lw,
                lh,
                cp.fitMode,
                cp.scale,
                cp.panX,
                cp.panY
              );
          tCtx.save();
          if (layer.maskUrl) {
            const mImg = await loadImage(layer.maskUrl);
            tCtx.translate(fitted.offsetX + fitted.drawW / 2, fitted.offsetY + fitted.drawH / 2);
            tCtx.scale(cp.flipX ? -1 : 1, cp.flipY ? -1 : 1);
            tCtx.drawImage(drawSrc, -fitted.drawW / 2, -fitted.drawH / 2, fitted.drawW, fitted.drawH);
            tCtx.restore();
            if (mImg) {
              tCtx.save();
              tCtx.globalCompositeOperation = 'destination-in';
              tCtx.drawImage(mImg, 0, 0, lw, lh);
              tCtx.restore();
            }
          } else {
            traceMaskPath(tCtx, lw, lh, layer.maskShape, radius);
            tCtx.clip();
            tCtx.translate(fitted.offsetX + fitted.drawW / 2, fitted.offsetY + fitted.drawH / 2);
            tCtx.scale(cp.flipX ? -1 : 1, cp.flipY ? -1 : 1);
            tCtx.drawImage(drawSrc, -fitted.drawW / 2, -fitted.drawH / 2, fitted.drawW, fitted.drawH);
            tCtx.restore();
          }
          drew = true;
        }
      } else if (layer.maskUrl) {
        const mImg = await loadImage(layer.maskUrl);
        if (mImg) {
          tCtx.drawImage(mImg, 0, 0, lw, lh);
          drew = true;
        }
      } else if (layer.originalShapeSrc) {
        const sImg = await loadImage(layer.originalShapeSrc);
        if (sImg) {
          tCtx.drawImage(sImg, 0, 0, lw, lh);
          drew = true;
        }
      } else if (layer.shapeFillColor || layer.boxFillColor) {
        traceMaskPath(tCtx, lw, lh, layer.maskShape, radius);
        tCtx.fillStyle = layer.shapeFillColor || layer.boxFillColor || '#26262d';
        tCtx.fill();
        drew = true;
      }
    } else if (layer.type === 'text' && layer.textContent) {
      tCtx.drawImage(renderTextCanvas(layer, scaleX, scaleY), 0, 0);
      drew = true;
    } else if (layer.type === 'image') {
      if (layer.imageSrc) {
        const img = await loadImage(layer.pfixOriginalSrc || layer.imageSrc);
        if (img) {
          let drawSrc: HTMLImageElement | HTMLCanvasElement = img;
          if (isPFixModified(layer.pfix) && layer.pfix) {
            const baked = await renderPFixToCanvas(img, layer.pfix, 0);
            if (baked) drawSrc = baked;
          }
          if (!layer.maskUrl && (radius > 0 || layer.maskShape !== 'none')) {
            traceMaskPath(tCtx, lw, lh, layer.maskShape, radius);
            tCtx.clip();
          }
          const crop = layer.imageCrop;
          const r = crop
            ? computeFittedImageRect(
                img.naturalWidth || lw,
                img.naturalHeight || lh,
                lw,
                lh,
                crop.fitMode || 'cover',
                crop.scale ?? 1,
                crop.panX ?? 0,
                crop.panY ?? 0
              )
            : { offsetX: 0, offsetY: 0, drawW: lw, drawH: lh };
          tCtx.save();
          tCtx.translate(r.offsetX + r.drawW / 2, r.offsetY + r.drawH / 2);
          tCtx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
          tCtx.drawImage(drawSrc, -r.drawW / 2, -r.drawH / 2, r.drawW, r.drawH);
          tCtx.restore();
          if (layer.maskUrl) {
            const mImg = await loadImage(layer.maskUrl);
            if (mImg) {
              tCtx.save();
              tCtx.globalCompositeOperation = 'destination-in';
              tCtx.drawImage(mImg, 0, 0, lw, lh);
              tCtx.restore();
            }
          }
          drew = true;
        }
      } else if (layer.isShapeLayer && layer.shapeFillColor) {
        traceMaskPath(tCtx, lw, lh, layer.maskShape, radius);
        tCtx.fillStyle = layer.shapeFillColor;
        tCtx.fill();
        drew = true;
      }
      if (layer.brushStrokes?.length) {
        renderBrushStrokesToContext(tCtx, layer.brushStrokes, scaleX, scaleY);
        drew = true;
      }
    }

    if (!drew) return { tmp, drew: false };

    if (layer.colorOverlay?.enabled) {
      tCtx.save();
      tCtx.globalCompositeOperation = 'source-atop';
      tCtx.globalAlpha = layer.colorOverlay.opacity / 100;
      tCtx.fillStyle = layer.colorOverlay.color;
      tCtx.fillRect(0, 0, lw, lh);
      tCtx.restore();
    }

    await applyLayerMaskToCanvas(tCtx, lw, lh, layer, scaleX, scaleY);
    return { tmp, drew: true };
  };

  const drawLayerOnto = async (
    targetCtx: CanvasRenderingContext2D,
    layer: AlbumLayer,
    overrideComposite?: GlobalCompositeOperation
  ) => {
    const left = Math.round(layer.x * scaleX);
    const top = Math.round(layer.y * scaleY);
    const lw = Math.max(2, Math.round(layer.width * scaleX));
    const lh = Math.max(2, Math.round(layer.height * scaleY));
    const radius = Math.round((layer.cornerRadius || 0) * avgScale);

    const { tmp, drew } = await renderLayerToTmp(layer, lw, lh, left, top, radius);
    if (!drew) {
      tmp.width = 0;
      tmp.height = 0;
      return;
    }

    const hasWarp =
      Boolean(layer.perspectiveCorners) &&
      !isPerspectiveIdentity(layer.width, layer.height, layer.perspectiveCorners);

    targetCtx.save();
    targetCtx.globalAlpha = layer.opacity / 100;
    targetCtx.globalCompositeOperation = overrideComposite ?? blendModeToComposite(layer.blendMode);
    const hsFilterComp = hueSatToCssFilter(layer.hueSat);
    if (hsFilterComp) targetCtx.filter = hsFilterComp;

    if (layer.shadow.enabled && !overrideComposite) {
      const sc = hexToRgbObj(layer.shadow.color);
      targetCtx.shadowColor = `rgba(${sc.r},${sc.g},${sc.b},${layer.shadow.opacity / 100})`;
      targetCtx.shadowBlur = layer.shadow.blur * avgScale;
      targetCtx.shadowOffsetX = layer.shadow.offsetX * avgScale;
      targetCtx.shadowOffsetY = layer.shadow.offsetY * avgScale;
    }

    if (hasWarp && layer.perspectiveCorners) {
      const pc = layer.perspectiveCorners;
      const scaledCorners = {
        nw: { x: pc.nw.x * scaleX, y: pc.nw.y * scaleY },
        ne: { x: pc.ne.x * scaleX, y: pc.ne.y * scaleY },
        se: { x: pc.se.x * scaleX, y: pc.se.y * scaleY },
        sw: { x: pc.sw.x * scaleX, y: pc.sw.y * scaleY },
      };
      const baked = bakePerspectiveWarpToCanvas(tmp, lw, lh, scaledCorners, 2048);
      if (baked) {
        targetCtx.drawImage(baked.canvas, left + baked.offsetX, top + baked.offsetY, baked.width, baked.height);
        baked.canvas.width = 0;
        baked.canvas.height = 0;
      } else {
        targetCtx.drawImage(tmp, left, top);
      }
    } else if (layer.type === 'brush') {
      targetCtx.drawImage(tmp, left, top);
    } else {
      targetCtx.translate(left + lw / 2, top + lh / 2);
      targetCtx.rotate((layer.rotation * Math.PI) / 180);
      targetCtx.drawImage(tmp, -lw / 2, -lh / 2);
      targetCtx.filter = 'none';

      if (layer.stroke.enabled && layer.stroke.width > 0 && !overrideComposite) {
        targetCtx.shadowColor = 'transparent';
        targetCtx.translate(-lw / 2, -lh / 2);
        const sw = layer.stroke.width * avgScale;
        const pos = layer.stroke.position || 'inside';
        targetCtx.lineWidth = pos === 'center' ? sw : sw * 2;
        targetCtx.strokeStyle = layer.stroke.color;
        if (pos === 'inside') {
          traceMaskPath(targetCtx, lw, lh, layer.maskShape, radius);
          targetCtx.clip();
          traceMaskPath(targetCtx, lw, lh, layer.maskShape, radius);
          targetCtx.stroke();
        } else {
          traceMaskPath(targetCtx, lw, lh, layer.maskShape, radius);
          targetCtx.stroke();
        }
      }
    }

    targetCtx.restore();
    tmp.width = 0;
    tmp.height = 0;
  };

  for (let i = 0; i < sheet.layers.length; i++) {
    const layer = sheet.layers[i];
    if (!layer.visible) continue;

    if (layer.type === 'background') {
      compCtx.fillStyle = layer.bgColor || '#ffffff';
      compCtx.fillRect(0, 0, w, h);
      if (layer.bgImageSrc) {
        const bgImg = await loadImage(layer.bgImageSrc);
        if (bgImg) {
          const r = computeFittedImageRect(bgImg.naturalWidth, bgImg.naturalHeight, w, h, 'cover');
          compCtx.drawImage(bgImg, r.offsetX, r.offsetY, r.drawW, r.drawH);
        }
      }
      if (layer.colorOverlay?.enabled) {
        compCtx.save();
        compCtx.globalAlpha = layer.colorOverlay.opacity / 100;
        compCtx.globalCompositeOperation = blendModeToComposite(layer.colorOverlay.blendMode);
        compCtx.fillStyle = layer.colorOverlay.color;
        compCtx.fillRect(0, 0, w, h);
        compCtx.restore();
      }
      continue;
    }

    // Collect any consecutive visible clipping-mask layers directly above this base layer!
    const clippedRun: AlbumLayer[] = [];
    let j = i + 1;
    while (j < sheet.layers.length && sheet.layers[j].isClippingMask) {
      if (sheet.layers[j].visible) clippedRun.push(sheet.layers[j]);
      j++;
    }

    if (clippedRun.length > 0 && !layer.isClippingMask) {
      const grpCanvas = document.createElement('canvas');
      grpCanvas.width = w;
      grpCanvas.height = h;
      const gCtx = grpCanvas.getContext('2d')!;
      await drawLayerOnto(gCtx, layer);
      for (const cl of clippedRun) {
        await drawLayerOnto(gCtx, cl, 'source-atop');
      }
      compCtx.save();
      compCtx.drawImage(grpCanvas, 0, 0);
      compCtx.restore();
      grpCanvas.width = 0;
      grpCanvas.height = 0;
      i = j - 1;
    } else if (!layer.isClippingMask) {
      await drawLayerOnto(compCtx, layer);
    }
  }

  // LOSSLESS SYNC PATH for loaded PSDs (HONORS DELETIONS & BG CHANGES!)
  const cachedOrigBuffer = sheet.templateId
    ? originalPsdBufferCache.get(sheet.templateId)
    : undefined;

  if (cachedOrigBuffer) {
    const origPsd = readPsd(cachedOrigBuffer.slice(0), {
      skipLayerImageData: false,
      skipCompositeImageData: true,
      skipThumbnail: true,
    });
    const outW = origPsd.width || w;
    const outH = origPsd.height || h;
    const origScaleX = outW / sheet.spec.workWidth;
    const origScaleY = outH / sheet.spec.workHeight;
    const linkedFiles: LinkedFile[] = origPsd.linkedFiles ? [...origPsd.linkedFiles] : [];

    const byKey = new Map<string, AlbumLayer>();
    for (const l of sheet.layers) {
      // Exclude imported Layout PSD layers so their keys never collide with the base template!
      if (l.psdLayerKey && !l.sourcePsdId) byKey.set(l.psdLayerKey, l);
    }
    const layoutPsdCache = new Map<string, { psd: Psd; layerMap: Map<string, Layer> }>();

    const syncTree = async (children: Layer[] | undefined, prefix = ''): Promise<Layer[]> => {
      if (!children) return [];
      const out: Layer[] = [];
      for (let i = 0; i < children.length; i++) {
        const origLayer = children[i];
        const key = prefix ? `${prefix}.${i}` : `${i}`;
        if (origLayer.children && origLayer.children.length > 0) {
          const nextKids = await syncTree(origLayer.children, key);
          if (nextKids.length > 0) {
            out.push({ ...origLayer, children: nextKids });
          }
          continue;
        }

        // CRITICAL FIX: If user DELETED this layer in workspace, DO NOT resurrect it!
        const matched = byKey.get(key);
        if (!matched) continue;

        // If user replaced/changed the background, rebuild its canvas cleanly!
        if (matched.type === 'background' && matched.bgModified) {
          const bgCanvas = document.createElement('canvas');
          bgCanvas.width = outW;
          bgCanvas.height = outH;
          const bCtx = bgCanvas.getContext('2d')!;
          bCtx.fillStyle = matched.bgColor || '#ffffff';
          bCtx.fillRect(0, 0, outW, outH);
          if (matched.bgImageSrc) {
            const bgImg = await loadImage(matched.bgImageSrc);
            if (bgImg) {
              const r = computeFittedImageRect(bgImg.naturalWidth, bgImg.naturalHeight, outW, outH, 'cover');
              bCtx.drawImage(bgImg, r.offsetX, r.offsetY, r.drawW, r.drawH);
            }
          }
          out.push({
            ...origLayer,
            name: matched.name,
            hidden: !matched.visible,
            opacity: matched.opacity / 100,
            canvas: bgCanvas,
          });
          continue;
        }

        // Preserve original untouched Photoshop Shape Layer vectors, filters, effects, masks & blend modes!
        const origAvgScale = (origScaleX + origScaleY) / 2;
        origLayer.name = matched.name;
        origLayer.hidden = !matched.visible;
        origLayer.opacity = Math.max(0, Math.min(1, matched.opacity / 100));

        // Only update blendMode / clipping if user actually changed them
        if (matched.blendMode !== mapPsdBlendMode(origLayer.blendMode)) {
          origLayer.blendMode = toPsdBlendMode(matched.blendMode);
        }
        if (Boolean(origLayer.clipping) !== matched.isClippingMask) {
          origLayer.clipping = matched.isClippingMask;
        }

        // CRITICAL FIX: NEVER overwrite untouched original Photoshop layer effects!
        // Overwriting them with synthetic descriptors breaks Photoshop's layer style validation
        // ("Problems occurred... settings in the file are invalid").
        if (matched.effectsModified) {
          const nextFx = buildPsdEffectsFromLayer(matched, origAvgScale);
          if (nextFx) {
            const mergedFx: NonNullable<Layer['effects']> = {
              ...(origLayer.effects || {}),
              scale: origLayer.effects?.scale ?? 1,
            };
            if (matched.stroke.enabled) mergedFx.stroke = nextFx.stroke;
            else delete mergedFx.stroke;
            if (matched.shadow.enabled) mergedFx.dropShadow = nextFx.dropShadow;
            else delete mergedFx.dropShadow;
            if (matched.colorOverlay?.enabled) mergedFx.solidFill = nextFx.solidFill;
            else delete mergedFx.solidFill;
            origLayer.effects = sanitizeExistingEffects(mergedFx);
          } else if (origLayer.effects) {
            const cleaned: NonNullable<Layer['effects']> = { ...origLayer.effects };
            delete cleaned.stroke;
            delete cleaned.dropShadow;
            delete cleaned.solidFill;
            origLayer.effects = Object.keys(cleaned).length > 1 ? sanitizeExistingEffects(cleaned) : undefined;
          }
        } else if (origLayer.effects) {
          origLayer.effects = sanitizeExistingEffects(origLayer.effects);
        }

        // Update Shape Layer / Clip Box geometry & vectorFill/vectorMask whenever user modified attributes!
        const mlLeftNew = Math.round(matched.x * origScaleX);
        const mlTopNew = Math.round(matched.y * origScaleY);
        const mlWNew = Math.max(2, Math.round(matched.width * origScaleX));
        const mlHNew = Math.max(2, Math.round(matched.height * origScaleY));
        const origWBox = (origLayer.right ?? mlLeftNew + mlWNew) - (origLayer.left ?? mlLeftNew);
        const origHBox = (origLayer.bottom ?? mlTopNew + mlHNew) - (origLayer.top ?? mlTopNew);
        const boundsChanged =
          Math.abs((origLayer.left ?? mlLeftNew) - mlLeftNew) > 2 ||
          Math.abs((origLayer.top ?? mlTopNew) - mlTopNew) > 2 ||
          Math.abs(origWBox - mlWNew) > 2 ||
          Math.abs(origHBox - mlHNew) > 2;

        const hasCustomMaskUrl = Boolean(matched.maskUrl && matched.maskUrl !== matched.originalShapeSrc);
        if (hasCustomMaskUrl && matched.maskUrl) {
          origLayer.left = mlLeftNew;
          origLayer.top = mlTopNew;
          origLayer.right = mlLeftNew + mlWNew;
          origLayer.bottom = mlTopNew + mlHNew;
          const mImg = await loadImage(matched.maskUrl);
          if (mImg) {
            const mc = document.createElement('canvas');
            mc.width = mlWNew;
            mc.height = mlHNew;
            const mCtx = mc.getContext('2d')!;
            if (matched.type === 'clip_box') {
              mCtx.drawImage(mImg, 0, 0, mlWNew, mlHNew);
            } else {
              if (origLayer.canvas) {
                mCtx.drawImage(resizeCanvasExact(origLayer.canvas, mlWNew, mlHNew), 0, 0);
              }
              mCtx.globalCompositeOperation = 'destination-in';
              mCtx.drawImage(mImg, 0, 0, mlWNew, mlHNew);
            }
            origLayer.canvas = applyHueSatToCanvas(mc, matched.hueSat);
            delete origLayer.vectorMask;
            delete origLayer.vectorFill;
          }
        } else if (matched.shapeModified || (matched.type === 'clip_box' && boundsChanged)) {
          origLayer.left = mlLeftNew;
          origLayer.top = mlTopNew;
          origLayer.right = mlLeftNew + mlWNew;
          origLayer.bottom = mlTopNew + mlHNew;

          if (
            matched.shapeModified &&
            matched.isShapeLayer &&
            !matched.maskUrl &&
            (origLayer.vectorFill || origLayer.vectorMask || !origLayer.canvas)
          ) {
            const radiusScaled = Math.round((matched.cornerRadius || 0) * origAvgScale);
            const fillHex =
              matched.shapeFillColor || matched.boxFillColor || '#26262d';
            const vecProps = buildVectorShapeLayerProps(
              mlLeftNew,
              mlTopNew,
              mlWNew,
              mlHNew,
              matched.maskShape,
              radiusScaled,
              fillHex
            );
            origLayer.vectorFill = vecProps.vectorFill;
            origLayer.vectorMask = vecProps.vectorMask;
            if (!origLayer.canvas) {
              delete origLayer.canvas;
            }
          }
        } else if (origLayer.canvas && matched.hueSat) {
          origLayer.canvas = applyHueSatToCanvas(origLayer.canvas, matched.hueSat);
        }

        // Only overwrite Photoshop layer mask when user explicitly created/painted one!
        if (matched.maskModified && matched.hasLayerMask) {
          const mlLeft = origLayer.left ?? mlLeftNew;
          const mlTop = origLayer.top ?? mlTopNew;
          const mlw = Math.max(2, (origLayer.right ?? mlLeftNew + mlWNew) - mlLeft);
          const mlh = Math.max(2, (origLayer.bottom ?? mlTopNew + mlHNew) - mlTop);
          const maskCanvas = await buildLayerMaskCanvas(matched, mlw, mlh, origScaleX, origScaleY);
          origLayer.mask = {
            left: mlLeft,
            top: mlTop,
            right: mlLeft + mlw,
            bottom: mlTop + mlh,
            defaultColor: matched.layerMaskInverted ? 0 : 255,
            positionRelativeToLayer: false,
            disabled: matched.layerMaskEnabled === false,
            canvas: maskCanvas,
          };
        }
        out.push(origLayer);

        if (matched.type === 'clip_box' && matched.clippedPhoto) {
          // ALWAYS respect unlinked resize (lockedRect) & keep clipped photo aspect ratio exact!
          const useMatchedBounds = matched.shapeModified || boundsChanged;
          const pLeft = useMatchedBounds ? mlLeftNew : (origLayer.left ?? mlLeftNew);
          const pTop = useMatchedBounds ? mlTopNew : (origLayer.top ?? mlTopNew);
          const pW = useMatchedBounds
            ? mlWNew
            : Math.max(2, (origLayer.right ?? mlLeftNew + mlWNew) - pLeft);
          const pH = useMatchedBounds
            ? mlHNew
            : Math.max(2, (origLayer.bottom ?? mlTopNew + mlHNew) - pTop);
          const built = await buildClippedPhotoPsdLayer(
            matched.clippedPhoto,
            pLeft,
            pTop,
            pW,
            pH,
            matched.opacity / 100,
            !matched.visible,
            matched.blendMode,
            sheet.spec.dpi,
            linkedFiles,
            { scaleX: origScaleX, scaleY: origScaleY, hueSat: matched.hueSat }
          );
          if (built) {
            if (matched.photoMask?.enabled) {
              const pmCanvas = document.createElement('canvas');
              pmCanvas.width = pW;
              pmCanvas.height = pH;
              const pmCtx = pmCanvas.getContext('2d')!;
              pmCtx.fillStyle = matched.photoMask.inverted ? '#000000' : '#ffffff';
              pmCtx.fillRect(0, 0, pW, pH);
              if (matched.photoMask.strokes.length > 0) {
                renderBrushStrokesToContext(pmCtx, matched.photoMask.strokes, origScaleX, origScaleY);
              }
              built.layer.mask = {
                left: pLeft,
                top: pTop,
                right: pLeft + pW,
                bottom: pTop + pH,
                defaultColor: matched.photoMask.inverted ? 0 : 255,
                positionRelativeToLayer: false,
                disabled: false,
                canvas: pmCanvas,
              };
            }
            out.push(built.layer);
            exportedNodeByLayerId.set(matched.id, built.layer);
          }
        }
        if (!exportedNodeByLayerId.has(matched.id)) {
          exportedNodeByLayerId.set(matched.id, origLayer);
        }
      }
      return out;
    };

    const exportedNodeByLayerId = new Map<string, Layer>();
    const preservedChildren = await syncTree(origPsd.children);

    // Helper to insert a newly added PSD Layer directly RIGHT ABOVE its predecessor layer
    // (preserving exact workspace z-order instead of pushing everything to the very top!)
    const insertAboveNode = (nodes: Layer[], targetNode: Layer | null, toInsert: Layer[]): boolean => {
      if (!targetNode) {
        nodes.push(...toInsert);
        return true;
      }
      const idx = nodes.indexOf(targetNode);
      if (idx !== -1) {
        nodes.splice(idx + 1, 0, ...toInsert);
        return true;
      }
      for (const n of nodes) {
        if (n.children && insertAboveNode(n.children, targetNode, toInsert)) {
          return true;
        }
      }
      return false;
    };

    // If user replaced background with a brand new one that had no psdLayerKey
    const activeBg = sheet.layers.find((l) => l.type === 'background' && !l.psdLayerKey);
    if (activeBg) {
      const bgCanvas = document.createElement('canvas');
      bgCanvas.width = outW;
      bgCanvas.height = outH;
      const bCtx = bgCanvas.getContext('2d')!;
      bCtx.fillStyle = activeBg.bgColor || '#ffffff';
      bCtx.fillRect(0, 0, outW, outH);
      if (activeBg.bgImageSrc) {
        const bgImg = await loadImage(activeBg.bgImageSrc);
        if (bgImg) {
          const r = computeFittedImageRect(bgImg.naturalWidth, bgImg.naturalHeight, outW, outH, 'cover');
          bCtx.drawImage(bgImg, r.offsetX, r.offsetY, r.drawW, r.drawH);
        }
      }
      const bgNode: Layer = {
        name: activeBg.name,
        left: 0,
        top: 0,
        right: outW,
        bottom: outH,
        opacity: activeBg.opacity / 100,
        hidden: !activeBg.visible,
        canvas: bgCanvas,
      };
      preservedChildren.unshift(bgNode);
      exportedNodeByLayerId.set(activeBg.id, bgNode);
    }

    // Insert all newly added layers (including untouched Layout PSD layers via "Convert to Layers"!) at their EXACT z-order position!
    for (let i = 0; i < sheet.layers.length; i++) {
      const layer = sheet.layers[i];
      if ((layer.psdLayerKey && !layer.sourcePsdId) || layer.type === 'background') continue;
      let prevNode: Layer | null = null;
      for (let j = i - 1; j >= 0; j--) {
        const cand = exportedNodeByLayerId.get(sheet.layers[j].id);
        if (cand) {
          prevNode = cand;
          break;
        }
      }
      const createdNodes: Layer[] = [];
      const left = Math.round(layer.x * origScaleX);
      const top = Math.round(layer.y * origScaleY);
      const lw = Math.max(2, Math.round(layer.width * origScaleX));
      const lh = Math.max(2, Math.round(layer.height * origScaleY));
      const origAvg = (origScaleX + origScaleY) / 2;

      // Real Photoshop "Convert to Layers": reuse original untouched Layout PSD layer node!
      if (layer.sourcePsdId && layer.psdLayerKey) {
        const origNodes = await buildOriginalLayoutPsdLayer(
          layer,
          origScaleX,
          origScaleY,
          sheet.spec.dpi,
          linkedFiles,
          layoutPsdCache,
          buildLayerMaskCanvas
        );
        if (origNodes && origNodes.length > 0) {
          createdNodes.push(...origNodes);
          if (!insertAboveNode(preservedChildren, prevNode, createdNodes)) {
            preservedChildren.push(...createdNodes);
          }
          exportedNodeByLayerId.set(layer.id, createdNodes[createdNodes.length - 1]);
          continue;
        }
      }

      if (layer.type === 'brush' && layer.brushStrokes?.length) {
        const bCanvas = document.createElement('canvas');
        bCanvas.width = outW;
        bCanvas.height = outH;
        renderBrushStrokesToContext(bCanvas.getContext('2d')!, layer.brushStrokes, origScaleX, origScaleY);
        const bFx = buildPsdEffectsFromLayer(layer, origAvg);
        createdNodes.push({
          name: layer.name,
          left: 0,
          top: 0,
          right: outW,
          bottom: outH,
          opacity: layer.opacity / 100,
          hidden: !layer.visible,
          blendMode: toPsdBlendMode(layer.blendMode),
          clipping: layer.isClippingMask,
          ...(bFx ? { effects: bFx } : {}),
          canvas: bCanvas,
        });
      } else if (layer.type === 'clip_box') {
        const radiusScaled = Math.round((layer.cornerRadius || 0) * origAvg);
        const fx = buildPsdEffectsFromLayer(layer, origAvg);
        if (layer.maskUrl) {
          const boxCanvas = document.createElement('canvas');
          boxCanvas.width = lw;
          boxCanvas.height = lh;
          const bCtx = boxCanvas.getContext('2d')!;
          const mImg = await loadImage(layer.maskUrl);
          if (mImg) bCtx.drawImage(mImg, 0, 0, lw, lh);
          createdNodes.push({
            name: layer.name,
            left,
            top,
            right: left + lw,
            bottom: top + lh,
            opacity: layer.opacity / 100,
            hidden: !layer.visible,
            clipping: layer.isClippingMask,
            ...(fx ? { effects: fx } : {}),
            canvas: boxCanvas,
          });
        } else {
          const vecProps = buildVectorShapeLayerProps(
            left,
            top,
            lw,
            lh,
            layer.maskShape,
            radiusScaled,
            layer.shapeFillColor || layer.boxFillColor || '#26262d'
          );
          createdNodes.push({
            name: layer.name,
            left,
            top,
            right: left + lw,
            bottom: top + lh,
            opacity: layer.opacity / 100,
            hidden: !layer.visible,
            clipping: layer.isClippingMask,
            ...vecProps,
            ...(fx ? { effects: fx } : {}),
          });
        }
        if (layer.clippedPhoto) {
          const built = await buildClippedPhotoPsdLayer(
            layer.clippedPhoto,
            left,
            top,
            lw,
            lh,
            layer.opacity / 100,
            !layer.visible,
            layer.blendMode,
            sheet.spec.dpi,
            linkedFiles,
            { scaleX: origScaleX, scaleY: origScaleY, hueSat: layer.hueSat }
          );
          if (built) createdNodes.push(built.layer);
        }
      } else if (layer.type === 'text') {
        const txtCanvas = renderTextCanvas(layer, origScaleX, origScaleY);
        const fx = buildPsdEffectsFromLayer(layer, origAvg);
        createdNodes.push({
          name: layer.name,
          left,
          top,
          right: left + lw,
          bottom: top + lh,
          opacity: layer.opacity / 100,
          hidden: !layer.visible,
          clipping: layer.isClippingMask,
          ...(fx ? { effects: fx } : {}),
          canvas: txtCanvas,
          text: { text: layer.textContent || '', style: { fontSize: (layer.fontSize || 42) * origScaleY } },
        });
      } else if (layer.type === 'image' && !layer.imageSrc && layer.isShapeLayer) {
        // Real editable Vector Shape Layer (e.g. "Decor" box!)
        const radiusScaled = Math.round((layer.cornerRadius || 0) * origAvg);
        const fx = buildPsdEffectsFromLayer(layer, origAvg);
        const vecProps = buildVectorShapeLayerProps(
          left,
          top,
          lw,
          lh,
          layer.maskShape,
          radiusScaled,
          layer.shapeFillColor || layer.boxFillColor || '#e5a93c'
        );
        createdNodes.push({
          name: layer.name,
          left,
          top,
          right: left + lw,
          bottom: top + lh,
          opacity: layer.opacity / 100,
          hidden: !layer.visible,
          blendMode: toPsdBlendMode(layer.blendMode),
          clipping: layer.isClippingMask,
          ...vecProps,
          ...(fx ? { effects: fx } : {}),
        });
      } else if (layer.type === 'image' && (layer.imageSrc || layer.brushStrokes?.length)) {
        const ic = document.createElement('canvas');
        ic.width = lw;
        ic.height = lh;
        const iCtx = ic.getContext('2d')!;
        if (layer.imageSrc) {
          const img = await loadImage(layer.pfixOriginalSrc || layer.imageSrc);
          if (img) {
            let drawSrc: HTMLImageElement | HTMLCanvasElement = img;
            if (isPFixModified(layer.pfix) && layer.pfix) {
              const baked = await renderPFixToCanvas(img, layer.pfix, 0);
              if (baked) drawSrc = baked;
            }
            const crop = layer.imageCrop;
            const r = crop
              ? computeFittedImageRect(
                  img.naturalWidth || lw,
                  img.naturalHeight || lh,
                  lw,
                  lh,
                  crop.fitMode || 'cover',
                  crop.scale ?? 1,
                  crop.panX ?? 0,
                  crop.panY ?? 0
                )
              : { offsetX: 0, offsetY: 0, drawW: lw, drawH: lh };
            iCtx.save();
            iCtx.translate(r.offsetX + r.drawW / 2, r.offsetY + r.drawH / 2);
            iCtx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
            iCtx.drawImage(drawSrc, -r.drawW / 2, -r.drawH / 2, r.drawW, r.drawH);
            iCtx.restore();
          }
        }
        if (layer.brushStrokes?.length) {
          renderBrushStrokesToContext(iCtx, layer.brushStrokes, origScaleX, origScaleY);
        }
        if (layer.maskUrl) {
          const mImg = await loadImage(layer.maskUrl);
          if (mImg) {
            iCtx.save();
            iCtx.globalCompositeOperation = 'destination-in';
            iCtx.drawImage(mImg, 0, 0, lw, lh);
            iCtx.restore();
          }
        }
        let placedLayerStandalone: Layer['placedLayer'] | undefined;
        if (
          layer.isSmartObject &&
          layer.imageSrc &&
          (!isPFixModified(layer.pfix) ||
            (layer.smartObjectData && layer.smartObjectData.layers.length > 0))
        ) {
          const resolvedSo = await resolveFullResDrawSource(
            layer.imageSrc,
            layer.smartObjectKey,
            layer.nativeSrc
          );
          if (resolvedSo.rawUrl) {
            placedLayerStandalone = await embedSmartObjectPlacedLayer(
              resolvedSo.rawUrl,
              layer.name,
              left,
              top,
              lw,
              lh,
              resolvedSo.naturalWidth || lw,
              resolvedSo.naturalHeight || lh,
              sheet.spec.dpi,
              linkedFiles,
              layer.smartObjectData,
              {
                flipX: layer.flipX,
                flipY: layer.flipY,
                rotation: layer.rotation,
                ...(layer.perspectiveCorners ? { perspectiveCorners: layer.perspectiveCorners } : {}),
              }
            );
          }
        }
        const fx = buildPsdEffectsFromLayer(layer, origAvg);
        createdNodes.push({
          name: layer.name,
          left,
          top,
          right: left + lw,
          bottom: top + lh,
          opacity: layer.opacity / 100,
          hidden: !layer.visible,
          blendMode: toPsdBlendMode(layer.blendMode),
          clipping: layer.isClippingMask,
          ...(placedLayerStandalone ? { placedLayer: placedLayerStandalone } : {}),
          ...(fx ? { effects: fx } : {}),
          ...(layer.hasLayerMask
            ? {
                mask: {
                  left,
                  top,
                  right: left + lw,
                  bottom: top + lh,
                  defaultColor: layer.layerMaskInverted ? 0 : 255,
                  positionRelativeToLayer: false,
                  disabled: layer.layerMaskEnabled === false,
                  canvas: await buildLayerMaskCanvas(layer, lw, lh, origScaleX, origScaleY),
                },
              }
            : {}),
          canvas: applyHueSatToCanvas(ic, layer.hueSat),
        });
      }

      if (createdNodes.length > 0) {
        if (!insertAboveNode(preservedChildren, prevNode, createdNodes)) {
          preservedChildren.push(...createdNodes);
        }
        exportedNodeByLayerId.set(layer.id, createdNodes[createdNodes.length - 1]);
      }
    }

    const scaledComp = document.createElement('canvas');
    scaledComp.width = outW;
    scaledComp.height = outH;
    scaledComp.getContext('2d')!.drawImage(compositeCanvas, 0, 0, outW, outH);

    // Generate crisp aspect-ratio-preserved JPEG thumbnail (max 256×256 px) for Windows Explorer / Bridge / Photoshop
    const thumbMax = 256;
    const thumbScale = Math.min(1, thumbMax / Math.max(outW, outH, 1));
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = Math.max(1, Math.round(outW * thumbScale));
    thumbCanvas.height = Math.max(1, Math.round(outH * thumbScale));
    const tCtx = thumbCanvas.getContext('2d');
    if (tCtx) {
      tCtx.fillStyle = '#ffffff';
      tCtx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
      tCtx.imageSmoothingEnabled = true;
      tCtx.imageSmoothingQuality = 'high';
      tCtx.drawImage(scaledComp, 0, 0, thumbCanvas.width, thumbCanvas.height);
    }

    const outPsd: Psd = {
      ...origPsd,
      canvas: scaledComp,
      children: preservedChildren,
      ...(linkedFiles.length > 0 ? { linkedFiles } : {}),
      imageResources: {
        ...origPsd.imageResources,
        resolutionInfo: origPsd.imageResources?.resolutionInfo ?? {
          horizontalResolution: sheet.spec.dpi,
          horizontalResolutionUnit: 'PPI',
          widthUnit: 'Inches',
          verticalResolution: sheet.spec.dpi,
          verticalResolutionUnit: 'PPI',
          heightUnit: 'Inches',
        },
        thumbnail: thumbCanvas,
        ...(sheet.guides.length > 0
          ? {
              gridAndGuidesInformation: {
                guides: sheet.guides.map((g) => ({
                  location: Math.round(
                    g.orientation === 'v' ? g.position * origScaleX : g.position * origScaleY
                  ),
                  direction: (g.orientation === 'v' ? 'vertical' : 'horizontal') as
                    | 'vertical'
                    | 'horizontal',
                })),
              },
            }
          : {}),
      },
    };

    cropPsdLayersToAlphaBounds(preservedChildren);
    const outBuf = writePsd(outPsd, {
      generateThumbnail: false,
      invalidateTextLayers: false,
      compress: true,
    });
    scaledComp.width = 0;
    scaledComp.height = 0;
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;
    compositeCanvas.width = 0;
    compositeCanvas.height = 0;
    return outBuf;
  }

  // STANDARD PATH: Blank / user-created PSD
  const psdChildren: Layer[] = [];
  const layerGroupSpans: Array<{ groupName?: string; nodes: Layer[] }> = [];
  const linkedFiles: LinkedFile[] = [];
  const layoutPsdCache = new Map<string, { psd: Psd; layerMap: Map<string, Layer> }>();

  for (const layer of sheet.layers) {
    const spanStart = psdChildren.length;
    const finishSpan = () => {
      const added = psdChildren.slice(spanStart);
      if (added.length > 0) {
        layerGroupSpans.push({ groupName: layer.psdGroupPath?.[0], nodes: added });
      }
    };
    const left = Math.round(layer.x * scaleX);
    const top = Math.round(layer.y * scaleY);
    const lw = Math.max(2, Math.round(layer.width * scaleX));
    const lh = Math.max(2, Math.round(layer.height * scaleY));
    const radius = Math.round((layer.cornerRadius || 0) * avgScale);

    // Real Photoshop "Convert to Layers": reuse original untouched Layout PSD layer node!
    if (layer.sourcePsdId && layer.psdLayerKey) {
      const origNodes = await buildOriginalLayoutPsdLayer(
        layer,
        scaleX,
        scaleY,
        sheet.spec.dpi,
        linkedFiles,
        layoutPsdCache,
        buildLayerMaskCanvas
      );
      if (origNodes && origNodes.length > 0) {
        psdChildren.push(...origNodes);
        finishSpan();
        continue;
      }
    }

    if (layer.type === 'background') {
      const bgImg = layer.bgImageSrc ? await loadImage(layer.bgImageSrc) : null;
      const bgCanvas = document.createElement('canvas');
      bgCanvas.width = w;
      bgCanvas.height = h;
      const bCtx = bgCanvas.getContext('2d')!;
      bCtx.fillStyle = layer.bgColor || '#ffffff';
      bCtx.fillRect(0, 0, w, h);
      if (bgImg) {
        const r = computeFittedImageRect(bgImg.naturalWidth, bgImg.naturalHeight, w, h, 'cover');
        bCtx.drawImage(bgImg, r.offsetX, r.offsetY, r.drawW, r.drawH);
      }
      psdChildren.push({
        name: layer.name,
        left: 0,
        top: 0,
        right: w,
        bottom: h,
        opacity: layer.opacity / 100,
        hidden: !layer.visible,
        canvas: bgCanvas,
      });
      finishSpan();
      continue;
    }

    if (layer.type === 'clip_box') {
      const fx = buildPsdEffectsFromLayer(layer, avgScale);
      const rasterMaskSrc =
        layer.maskUrl || (layer.originalShapeSrc && !layer.isShapeLayer ? layer.originalShapeSrc : undefined);
      if (rasterMaskSrc) {
        const boxCanvas = document.createElement('canvas');
        boxCanvas.width = lw;
        boxCanvas.height = lh;
        const ctx = boxCanvas.getContext('2d')!;
        const mImg = await loadImage(rasterMaskSrc);
        ctx.save();
        if (layer.flipX || layer.flipY || (layer.rotation && Math.abs(layer.rotation) > 0.01)) {
          ctx.translate(lw / 2, lh / 2);
          if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
          ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
          ctx.translate(-lw / 2, -lh / 2);
        }
        if (mImg) ctx.drawImage(mImg, 0, 0, lw, lh);
        else {
          traceMaskPath(ctx, lw, lh, layer.maskShape, radius);
          ctx.fillStyle = layer.shapeFillColor || layer.boxFillColor || '#26262d';
          ctx.fill();
        }
        ctx.restore();
        psdChildren.push({
          name: layer.name,
          left,
          top,
          right: left + lw,
          bottom: top + lh,
          opacity: layer.opacity / 100,
          hidden: !layer.visible,
          blendMode: toPsdBlendMode(layer.blendMode),
          clipping: layer.isClippingMask,
          ...(fx ? { effects: fx } : {}),
          ...(layer.hasLayerMask
            ? {
                mask: {
                  left,
                  top,
                  right: left + lw,
                  bottom: top + lh,
                  defaultColor: layer.layerMaskInverted ? 0 : 255,
                  positionRelativeToLayer: false,
                  disabled: layer.layerMaskEnabled === false,
                  canvas: await buildLayerMaskCanvas(layer, lw, lh, scaleX, scaleY),
                },
              }
            : {}),
          canvas: boxCanvas,
        });
      } else {
        // Real editable Photoshop Live Vector Shape Layer!
        const vecProps = buildVectorShapeLayerProps(
          left,
          top,
          lw,
          lh,
          layer.maskShape,
          radius,
          layer.shapeFillColor || layer.boxFillColor || '#26262d',
          sheet.spec.dpi
        );
        psdChildren.push({
          name: layer.name,
          left,
          top,
          right: left + lw,
          bottom: top + lh,
          opacity: layer.opacity / 100,
          hidden: !layer.visible,
          blendMode: toPsdBlendMode(layer.blendMode),
          clipping: layer.isClippingMask,
          ...vecProps,
          ...(fx ? { effects: fx } : {}),
          ...(layer.hasLayerMask
            ? {
                mask: {
                  left,
                  top,
                  right: left + lw,
                  bottom: top + lh,
                  defaultColor: layer.layerMaskInverted ? 0 : 255,
                  positionRelativeToLayer: false,
                  disabled: layer.layerMaskEnabled === false,
                  canvas: await buildLayerMaskCanvas(layer, lw, lh, scaleX, scaleY),
                },
              }
            : {}),
        });
      }
      if (layer.clippedPhoto) {
        const built = await buildClippedPhotoPsdLayer(
          layer.clippedPhoto,
          left,
          top,
          lw,
          lh,
          layer.opacity / 100,
          !layer.visible,
          layer.blendMode,
          sheet.spec.dpi,
          linkedFiles,
          { scaleX, scaleY, hueSat: layer.hueSat }
        );
        if (built) psdChildren.push(built.layer);
      }
      finishSpan();
      continue;
    }

    if (layer.type === 'brush' && layer.brushStrokes?.length) {
      const bCanvas = document.createElement('canvas');
      bCanvas.width = w;
      bCanvas.height = h;
      renderBrushStrokesToContext(bCanvas.getContext('2d')!, layer.brushStrokes, scaleX, scaleY);
      psdChildren.push({
        name: layer.name,
        left: 0,
        top: 0,
        right: w,
        bottom: h,
        opacity: layer.opacity / 100,
        hidden: !layer.visible,
        blendMode: toPsdBlendMode(layer.blendMode),
        clipping: layer.isClippingMask,
        ...(buildPsdEffectsFromLayer(layer, avgScale)
          ? { effects: buildPsdEffectsFromLayer(layer, avgScale) }
          : {}),
        canvas: bCanvas,
      });
      finishSpan();
      continue;
    }

    if (layer.type === 'text') {
      const txtCanvas = renderTextCanvas(layer, scaleX, scaleY);
      psdChildren.push({
        name: layer.name,
        left,
        top,
        right: left + lw,
        bottom: top + lh,
        opacity: layer.opacity / 100,
        hidden: !layer.visible,
        blendMode: toPsdBlendMode(layer.blendMode),
        clipping: layer.isClippingMask,
        ...(buildPsdEffectsFromLayer(layer, avgScale)
          ? { effects: buildPsdEffectsFromLayer(layer, avgScale) }
          : {}),
        canvas: txtCanvas,
        text: {
          text: layer.textContent || '',
          style: { fontSize: (layer.fontSize || 42) * scaleY },
        },
      });
      finishSpan();
      continue;
    }

    if (layer.type === 'image' && !layer.imageSrc && layer.isShapeLayer) {
      const fx = buildPsdEffectsFromLayer(layer, avgScale);
      const vecProps = buildVectorShapeLayerProps(
        left,
        top,
        lw,
        lh,
        layer.maskShape,
        radius,
        layer.shapeFillColor || layer.boxFillColor || '#e5a93c'
      );
      psdChildren.push({
        name: layer.name,
        left,
        top,
        right: left + lw,
        bottom: top + lh,
        opacity: layer.opacity / 100,
        hidden: !layer.visible,
        blendMode: toPsdBlendMode(layer.blendMode),
        clipping: layer.isClippingMask,
        ...vecProps,
        ...(fx ? { effects: fx } : {}),
      });
      finishSpan();
      continue;
    }

    if (layer.type === 'image' && (layer.imageSrc || layer.brushStrokes?.length)) {
      const imgCanvas = document.createElement('canvas');
      imgCanvas.width = lw;
      imgCanvas.height = lh;
      const iCtx = imgCanvas.getContext('2d')!;
      if (!layer.maskUrl && (radius > 0 || layer.maskShape !== 'none')) {
        traceMaskPath(iCtx, lw, lh, layer.maskShape, radius);
        iCtx.clip();
      }
      if (layer.imageSrc) {
        const img = await loadImage(layer.pfixOriginalSrc || layer.imageSrc);
        if (img) {
          let drawSrc: HTMLImageElement | HTMLCanvasElement = img;
          if (isPFixModified(layer.pfix) && layer.pfix) {
            const baked = await renderPFixToCanvas(img, layer.pfix, 0);
            if (baked) drawSrc = baked;
          }
          const crop = layer.imageCrop;
          const r = crop
            ? computeFittedImageRect(
                img.naturalWidth || lw,
                img.naturalHeight || lh,
                lw,
                lh,
                crop.fitMode || 'cover',
                crop.scale ?? 1,
                crop.panX ?? 0,
                crop.panY ?? 0
              )
            : { offsetX: 0, offsetY: 0, drawW: lw, drawH: lh };
          iCtx.save();
          iCtx.translate(r.offsetX + r.drawW / 2, r.offsetY + r.drawH / 2);
          iCtx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
          iCtx.drawImage(drawSrc, -r.drawW / 2, -r.drawH / 2, r.drawW, r.drawH);
          iCtx.restore();
        }
      }
      if (layer.brushStrokes?.length) {
        renderBrushStrokesToContext(iCtx, layer.brushStrokes, scaleX, scaleY);
      }
      if (layer.maskUrl) {
        const mImg = await loadImage(layer.maskUrl);
        if (mImg) {
          iCtx.save();
          iCtx.globalCompositeOperation = 'destination-in';
          iCtx.drawImage(mImg, 0, 0, lw, lh);
          iCtx.restore();
        }
      }
      let standalonePlaced: Layer['placedLayer'] | undefined;
      if (
        layer.isSmartObject &&
        layer.imageSrc &&
        (!isPFixModified(layer.pfix) ||
          (layer.smartObjectData && layer.smartObjectData.layers.length > 0))
      ) {
        const resolvedSo = await resolveFullResDrawSource(
          layer.imageSrc,
          layer.smartObjectKey,
          layer.nativeSrc
        );
        if (resolvedSo.rawUrl) {
          standalonePlaced = await embedSmartObjectPlacedLayer(
            resolvedSo.rawUrl,
            layer.name,
            left,
            top,
            lw,
            lh,
            resolvedSo.naturalWidth || lw,
            resolvedSo.naturalHeight || lh,
            sheet.spec.dpi,
            linkedFiles,
            layer.smartObjectData,
            {
              flipX: layer.flipX,
              flipY: layer.flipY,
              rotation: layer.rotation,
              ...(layer.perspectiveCorners ? { perspectiveCorners: layer.perspectiveCorners } : {}),
            }
          );
        }
      }
      const fx = buildPsdEffectsFromLayer(layer, avgScale);
      psdChildren.push({
        name: layer.name,
        left,
        top,
        right: left + lw,
        bottom: top + lh,
        opacity: layer.opacity / 100,
        hidden: !layer.visible,
        blendMode: toPsdBlendMode(layer.blendMode),
        clipping: layer.isClippingMask,
        ...(standalonePlaced ? { placedLayer: standalonePlaced } : {}),
        ...(fx ? { effects: fx } : {}),
        ...(layer.hasLayerMask
          ? {
              mask: {
                left,
                top,
                right: left + lw,
                bottom: top + lh,
                defaultColor: layer.layerMaskInverted ? 0 : 255,
                positionRelativeToLayer: false,
                disabled: layer.layerMaskEnabled === false,
                canvas: await buildLayerMaskCanvas(layer, lw, lh, scaleX, scaleY),
              },
            }
          : {}),
        canvas: applyHueSatToCanvas(imgCanvas, layer.hueSat),
      });
      finishSpan();
    }
  }

  // Collapse contiguous layers sharing top-level psdGroupPath[0] into real Photoshop folders (e.g. Left / Right)
  const finalPsdChildren: Layer[] = [];
  for (const span of layerGroupSpans) {
    if (!span.groupName) {
      finalPsdChildren.push(...span.nodes);
      continue;
    }
    const last = finalPsdChildren[finalPsdChildren.length - 1];
    if (last && last.name === span.groupName && Array.isArray(last.children)) {
      last.children.push(...span.nodes);
    } else {
      finalPsdChildren.push({
        name: span.groupName,
        opened: true,
        children: [...span.nodes],
      });
    }
  }

  const exportGuides: Array<{ location: number; direction: 'horizontal' | 'vertical' }> = [
    { location: Math.round(w / 2), direction: 'vertical' },
    ...sheet.guides.map((g) => ({
      location: Math.round(g.orientation === 'v' ? g.position * scaleX : g.position * scaleY),
      direction: (g.orientation === 'v' ? 'vertical' : 'horizontal') as 'vertical' | 'horizontal',
    })),
  ];

  // Generate crisp aspect-ratio-preserved JPEG thumbnail (max 256×256 px) for Windows Explorer / Bridge / Photoshop
  const thumbMax = 256;
  const thumbScale = Math.min(1, thumbMax / Math.max(w, h, 1));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(1, Math.round(w * thumbScale));
  thumbCanvas.height = Math.max(1, Math.round(h * thumbScale));
  const tCtx = thumbCanvas.getContext('2d');
  if (tCtx) {
    tCtx.fillStyle = '#ffffff';
    tCtx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = 'high';
    tCtx.drawImage(compositeCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }

  const psd: Psd = {
    width: w,
    height: h,
    channels: 4,
    bitsPerChannel: 8,
    colorMode: 3,
    canvas: compositeCanvas,
    imageResources: {
      resolutionInfo: {
        horizontalResolution: sheet.spec.dpi,
        horizontalResolutionUnit: 'PPI',
        widthUnit: 'Inches',
        verticalResolution: sheet.spec.dpi,
        verticalResolutionUnit: 'PPI',
        heightUnit: 'Inches',
      },
      gridAndGuidesInformation: {
        guides: exportGuides,
      },
      thumbnail: thumbCanvas,
    },
    ...(linkedFiles.length > 0 ? { linkedFiles } : {}),
    children: finalPsdChildren,
  };

  cropPsdLayersToAlphaBounds(finalPsdChildren);
  const outBuf = writePsd(psd, {
    generateThumbnail: false,
    invalidateTextLayers: false,
    compress: true,
  });
  releasePsdLayerCanvases(finalPsdChildren);
  compositeCanvas.width = 0;
  compositeCanvas.height = 0;
  thumbCanvas.width = 0;
  thumbCanvas.height = 0;
  return outBuf;
}

export async function exportSheetToPsd(sheet: AlbumSheet, customBaseName?: string): Promise<void> {
  const arrayBuffer = await buildSheetPsdBuffer(sheet);
  const cleanBase =
    (customBaseName || sheet.title).replace(/(\.psd)+$/i, '').replace(/\s+/g, '_') || 'spread';
  const blob = new Blob([arrayBuffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cleanBase}.psd`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Renders an AlbumSheet (such as a Smart Object .psb tab) into a flattened PNG/JPEG dataURL
 * preserving transparency, P-Fix adjustments, masks, brush strokes, and text layers.
 */
export async function renderSheetToDataUrl(
  sheet: AlbumSheet,
  maxDim = 1800
): Promise<string> {
  const srcW = Math.max(2, sheet.spec.workWidth);
  const srcH = Math.max(2, sheet.spec.workHeight);
  const fit = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(2, Math.round(srcW * fit));
  const h = Math.max(2, Math.round(srcH * fit));
  const scaleX = w / srcW;
  const scaleY = h / srcH;
  const avgScale = (scaleX + scaleY) / 2;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const hasVisibleBg = sheet.layers.some((l) => l.type === 'background' && l.visible);

  for (const layer of sheet.layers) {
    if (!layer.visible) continue;
    const left = layer.x * scaleX;
    const top = layer.y * scaleY;
    const lw = Math.max(2, layer.width * scaleX);
    const lh = Math.max(2, layer.height * scaleY);
    const radius = (layer.cornerRadius || 0) * avgScale;

    if (layer.type === 'background') {
      ctx.save();
      ctx.globalAlpha = layer.opacity / 100;
      ctx.fillStyle = layer.bgColor || '#ffffff';
      ctx.fillRect(0, 0, w, h);
      if (layer.bgImageSrc) {
        const bgImg = await loadImage(layer.bgImageSrc);
        if (bgImg) {
          const r = computeFittedImageRect(bgImg.naturalWidth, bgImg.naturalHeight, w, h, 'cover');
          ctx.drawImage(bgImg, r.offsetX, r.offsetY, r.drawW, r.drawH);
        }
      }
      ctx.restore();
      continue;
    }

    if (layer.type === 'brush' && layer.brushStrokes?.length) {
      ctx.save();
      ctx.globalAlpha = layer.opacity / 100;
      ctx.globalCompositeOperation = blendModeToComposite(layer.blendMode);
      renderBrushStrokesToContext(ctx, layer.brushStrokes, scaleX, scaleY);
      ctx.restore();
      continue;
    }

    // Render layer onto isolated offscreen canvas so non-destructive Layer Masks composite identically!
    const tmpLayer = document.createElement('canvas');
    tmpLayer.width = Math.max(2, Math.round(lw));
    tmpLayer.height = Math.max(2, Math.round(lh));
    const lCtx = tmpLayer.getContext('2d')!;
    lCtx.imageSmoothingEnabled = true;
    lCtx.imageSmoothingQuality = 'high';
    let drew = false;

    if (layer.type === 'text' && layer.textContent) {
      const tc = renderTextCanvas(layer, scaleX, scaleY);
      lCtx.drawImage(tc, 0, 0, tmpLayer.width, tmpLayer.height);
      drew = true;
    } else if (layer.type === 'clip_box') {
      if (layer.clippedPhoto) {
        const cp = layer.clippedPhoto;
        const resolved = await resolveFullResDrawSource(
          cp.pfixOriginalSrc || cp.src,
          cp.smartObjectKey,
          cp.nativeSrc
        );
        if (resolved.source) {
          let drawSrc: HTMLImageElement | HTMLCanvasElement | ImageBitmap = resolved.source;
          if (isPFixModified(cp.pfix) && cp.pfix && resolved.source instanceof HTMLImageElement) {
            const baked = await renderPFixToCanvas(resolved.source, cp.pfix, 0);
            if (baked) drawSrc = baked;
          }
          const f = computeFittedImageRect(
            resolved.naturalWidth || cp.naturalWidth,
            resolved.naturalHeight || cp.naturalHeight,
            tmpLayer.width,
            tmpLayer.height,
            cp.fitMode,
            cp.scale,
            cp.panX,
            cp.panY
          );
          lCtx.save();
          if (!layer.maskUrl) {
            traceMaskPath(lCtx, tmpLayer.width, tmpLayer.height, layer.maskShape, radius);
            lCtx.clip();
          }
          lCtx.translate(f.offsetX + f.drawW / 2, f.offsetY + f.drawH / 2);
          lCtx.scale(cp.flipX ? -1 : 1, cp.flipY ? -1 : 1);
          lCtx.drawImage(drawSrc, -f.drawW / 2, -f.drawH / 2, f.drawW, f.drawH);
          lCtx.restore();
          if (layer.maskUrl) {
            const mImg = await loadImage(layer.maskUrl);
            if (mImg) {
              lCtx.save();
              lCtx.globalCompositeOperation = 'destination-in';
              lCtx.drawImage(mImg, 0, 0, tmpLayer.width, tmpLayer.height);
              lCtx.restore();
            }
          }
          drew = true;
        }
      } else if (layer.shapeFillColor || layer.boxFillColor) {
        traceMaskPath(lCtx, tmpLayer.width, tmpLayer.height, layer.maskShape, radius);
        lCtx.fillStyle = layer.shapeFillColor || layer.boxFillColor || '#26262d';
        lCtx.fill();
        drew = true;
      }
    } else if (layer.type === 'image') {
      if (layer.imageSrc) {
        const resolved = await resolveFullResDrawSource(
          layer.pfixOriginalSrc || layer.imageSrc,
          layer.smartObjectKey,
          layer.nativeSrc
        );
        if (resolved.source) {
          let drawSrc: HTMLImageElement | HTMLCanvasElement | ImageBitmap = resolved.source;
          if (isPFixModified(layer.pfix) && layer.pfix && resolved.source instanceof HTMLImageElement) {
            const baked = await renderPFixToCanvas(resolved.source, layer.pfix, 0);
            if (baked) drawSrc = baked;
          }
          const crop = layer.imageCrop;
          const r = computeFittedImageRect(
            resolved.naturalWidth || tmpLayer.width,
            resolved.naturalHeight || tmpLayer.height,
            tmpLayer.width,
            tmpLayer.height,
            crop?.fitMode || 'contain',
            crop?.scale ?? 1,
            crop?.panX ?? 0,
            crop?.panY ?? 0
          );
          lCtx.save();
          lCtx.translate(r.offsetX + r.drawW / 2, r.offsetY + r.drawH / 2);
          lCtx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
          lCtx.drawImage(drawSrc, -r.drawW / 2, -r.drawH / 2, r.drawW, r.drawH);
          lCtx.restore();
          if (layer.maskUrl) {
            const mImg = await loadImage(layer.maskUrl);
            if (mImg) {
              lCtx.save();
              lCtx.globalCompositeOperation = 'destination-in';
              lCtx.drawImage(mImg, 0, 0, tmpLayer.width, tmpLayer.height);
              lCtx.restore();
            }
          }
          drew = true;
        }
      } else if (layer.isShapeLayer && layer.shapeFillColor) {
        traceMaskPath(lCtx, tmpLayer.width, tmpLayer.height, layer.maskShape, radius);
        lCtx.fillStyle = layer.shapeFillColor;
        lCtx.fill();
        drew = true;
      }
    }

    if (drew) {
      await applyLayerMaskToCanvas(lCtx, tmpLayer.width, tmpLayer.height, layer, scaleX, scaleY);
      ctx.save();
      ctx.globalAlpha = layer.opacity / 100;
      ctx.globalCompositeOperation = blendModeToComposite(layer.blendMode);
      const hsFilter = hueSatToCssFilter(layer.hueSat);
      if (hsFilter) ctx.filter = hsFilter;
      ctx.translate(left + lw / 2, top + lh / 2);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.drawImage(tmpLayer, -lw / 2, -lh / 2, lw, lh);
      ctx.restore();
    }
    tmpLayer.width = 0;
    tmpLayer.height = 0;
  }

  const out = hasVisibleBg ? canvas.toDataURL('image/png') : canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return out;
}

export async function buildSheetJpgBytes(
  sheet: AlbumSheet,
  overrideDpi?: number,
  quality = 0.93
): Promise<Uint8Array> {
  if (document.fonts) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }

  const effectiveDpi = overrideDpi || sheet.spec.dpi;
  const w = Math.round(sheet.spec.widthInches * effectiveDpi);
  const h = Math.round(sheet.spec.heightInches * effectiveDpi);
  const scaleX = w / sheet.spec.workWidth;
  const scaleY = h / sheet.spec.workHeight;
  const avgScale = (scaleX + scaleY) / 2;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // Helper: render a single layer into an isolated offscreen canvas sized strictly to (lw, lh)
  const renderLayerToOffscreen = async (
    layer: AlbumLayer,
    lw: number,
    lh: number,
    left: number,
    top: number,
    radius: number
  ): Promise<{ canvas: HTMLCanvasElement; drew: boolean }> => {
    const tmpLayer = document.createElement('canvas');
    tmpLayer.width = Math.max(2, Math.round(lw));
    tmpLayer.height = Math.max(2, Math.round(lh));
    const lCtx = tmpLayer.getContext('2d')!;
    lCtx.imageSmoothingEnabled = true;
    lCtx.imageSmoothingQuality = 'high';
    let drew = false;

    if (layer.type === 'clip_box') {
      if (layer.clippedPhoto) {
        const cp = layer.clippedPhoto;
        const resolved = await resolveFullResDrawSource(
          cp.pfixOriginalSrc || cp.src,
          cp.smartObjectKey,
          cp.nativeSrc
        );
        if (resolved.source) {
          let drawSrc: HTMLImageElement | HTMLCanvasElement | ImageBitmap = resolved.source;
          if (isPFixModified(cp.pfix) && cp.pfix && resolved.source instanceof HTMLImageElement) {
            const baked = await renderPFixToCanvas(resolved.source, cp.pfix, 0);
            if (baked) drawSrc = baked;
          }
          const fitted = cp.lockedRect
            ? {
                drawW: cp.lockedRect.width * scaleX,
                drawH: cp.lockedRect.height * scaleY,
                offsetX: cp.lockedRect.x * scaleX - left,
                offsetY: cp.lockedRect.y * scaleY - top,
              }
            : computeFittedImageRect(
                resolved.naturalWidth || cp.naturalWidth,
                resolved.naturalHeight || cp.naturalHeight,
                tmpLayer.width,
                tmpLayer.height,
                cp.fitMode,
                cp.scale,
                cp.panX,
                cp.panY
              );
          lCtx.save();
          if (!layer.maskUrl) {
            traceMaskPath(lCtx, tmpLayer.width, tmpLayer.height, layer.maskShape, radius);
            lCtx.clip();
          }
          lCtx.translate(fitted.offsetX + fitted.drawW / 2, fitted.offsetY + fitted.drawH / 2);
          lCtx.scale(cp.flipX ? -1 : 1, cp.flipY ? -1 : 1);
          lCtx.drawImage(drawSrc, -fitted.drawW / 2, -fitted.drawH / 2, fitted.drawW, fitted.drawH);
          lCtx.restore();
          if (layer.maskUrl) {
            const mImg = await loadImage(layer.maskUrl);
            if (mImg) {
              lCtx.save();
              lCtx.globalCompositeOperation = 'destination-in';
              lCtx.drawImage(mImg, 0, 0, tmpLayer.width, tmpLayer.height);
              lCtx.restore();
            }
          }
          drew = true;
        }
      } else if (layer.maskUrl) {
        const mImg = await loadImage(layer.maskUrl);
        if (mImg) {
          lCtx.drawImage(mImg, 0, 0, tmpLayer.width, tmpLayer.height);
          drew = true;
        }
      } else if (layer.originalShapeSrc) {
        const sImg = await loadImage(layer.originalShapeSrc);
        if (sImg) {
          lCtx.drawImage(sImg, 0, 0, tmpLayer.width, tmpLayer.height);
          drew = true;
        }
      } else {
        traceMaskPath(lCtx, tmpLayer.width, tmpLayer.height, layer.maskShape, radius);
        lCtx.fillStyle = layer.boxFillColor || '#24242a';
        lCtx.fill();
        drew = true;
      }
    } else if (layer.type === 'text') {
      const txtCanvas = renderTextCanvas(layer, scaleX, scaleY);
      lCtx.drawImage(txtCanvas, 0, 0, tmpLayer.width, tmpLayer.height);
      drew = true;
    } else if (layer.type === 'image' && layer.imageSrc) {
      const resolved = await resolveFullResDrawSource(
        layer.pfixOriginalSrc || layer.imageSrc,
        layer.smartObjectKey,
        layer.nativeSrc
      );
      if (resolved.source) {
        let drawSrc: HTMLImageElement | HTMLCanvasElement | ImageBitmap = resolved.source;
        if (isPFixModified(layer.pfix) && layer.pfix && resolved.source instanceof HTMLImageElement) {
          const baked = await renderPFixToCanvas(resolved.source, layer.pfix, 0);
          if (baked) drawSrc = baked;
        }
        const crop = layer.imageCrop;
        const r = computeFittedImageRect(
          resolved.naturalWidth || tmpLayer.width,
          resolved.naturalHeight || tmpLayer.height,
          tmpLayer.width,
          tmpLayer.height,
          crop?.fitMode || 'contain',
          crop?.scale ?? 1,
          crop?.panX ?? 0,
          crop?.panY ?? 0
        );
        lCtx.save();
        if (!layer.maskUrl && (radius > 0 || layer.maskShape !== 'none')) {
          traceMaskPath(lCtx, tmpLayer.width, tmpLayer.height, layer.maskShape, radius);
          lCtx.clip();
        }
        lCtx.translate(r.offsetX + r.drawW / 2, r.offsetY + r.drawH / 2);
        lCtx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
        lCtx.drawImage(drawSrc, -r.drawW / 2, -r.drawH / 2, r.drawW, r.drawH);
        lCtx.restore();
        if (layer.maskUrl) {
          const mImg = await loadImage(layer.maskUrl);
          if (mImg) {
            lCtx.save();
            lCtx.globalCompositeOperation = 'destination-in';
            lCtx.drawImage(mImg, 0, 0, tmpLayer.width, tmpLayer.height);
            lCtx.restore();
          }
        }
        drew = true;
      }
    }

    if (drew) {
      await applyLayerMaskToCanvas(lCtx, tmpLayer.width, tmpLayer.height, layer, scaleX, scaleY);
    }
    return { canvas: tmpLayer, drew };
  };

  // Helper: render a base layer's pure alpha silhouette (in sheet coordinates) onto a target mask canvas
  const renderBaseMaskSilhouette = async (
    base: AlbumLayer,
    maskCtx: CanvasRenderingContext2D,
    offX: number,
    offY: number
  ): Promise<boolean> => {
    maskCtx.save();
    maskCtx.translate(-offX, -offY);

    if (base.type === 'brush' && base.brushStrokes?.length) {
      renderBrushStrokesToContext(maskCtx, base.brushStrokes, scaleX, scaleY);
      maskCtx.restore();
      return true;
    }

    const left = base.x * scaleX;
    const top = base.y * scaleY;
    const lw = Math.max(2, base.width * scaleX);
    const lh = Math.max(2, base.height * scaleY);
    const radius = (base.cornerRadius || 0) * avgScale;

    // Resolve explicit alpha mask source (matches CanvasEditor baseMaskStyle precedence)
    const explicitMaskSrc =
      base.maskUrl ||
      (base.originalShapeSrc && (!base.isShapeLayer || !base.shapeModified)
        ? base.originalShapeSrc
        : base.type === 'image' && base.imageSrc
        ? base.pfixPreviewSrc || base.imageSrc
        : undefined);

    const tmpMask = document.createElement('canvas');
    tmpMask.width = Math.max(2, Math.round(lw));
    tmpMask.height = Math.max(2, Math.round(lh));
    const tmCtx = tmpMask.getContext('2d')!;
    let built = false;

    if (explicitMaskSrc) {
      const mImg = await loadImage(explicitMaskSrc);
      if (mImg) {
        if (base.type === 'image') {
          const crop = base.imageCrop;
          const r = computeFittedImageRect(
            mImg.naturalWidth || tmpMask.width,
            mImg.naturalHeight || tmpMask.height,
            tmpMask.width,
            tmpMask.height,
            crop?.fitMode || 'contain',
            crop?.scale ?? 1,
            crop?.panX ?? 0,
            crop?.panY ?? 0
          );
          tmCtx.save();
          if (!base.maskUrl && (radius > 0 || base.maskShape !== 'none')) {
            traceMaskPath(tmCtx, tmpMask.width, tmpMask.height, base.maskShape, radius);
            tmCtx.clip();
          }
          tmCtx.translate(r.offsetX + r.drawW / 2, r.offsetY + r.drawH / 2);
          tmCtx.scale(base.flipX ? -1 : 1, base.flipY ? -1 : 1);
          tmCtx.drawImage(mImg, -r.drawW / 2, -r.drawH / 2, r.drawW, r.drawH);
          tmCtx.restore();
          if (base.maskUrl) {
            const lm = await loadImage(base.maskUrl);
            if (lm) {
              tmCtx.save();
              tmCtx.globalCompositeOperation = 'destination-in';
              tmCtx.drawImage(lm, 0, 0, tmpMask.width, tmpMask.height);
              tmCtx.restore();
            }
          }
        } else {
          tmCtx.drawImage(mImg, 0, 0, tmpMask.width, tmpMask.height);
        }
        built = true;
      }
    }

    if (!built && base.type === 'text') {
      const txtCanvas = renderTextCanvas(base, scaleX, scaleY);
      tmCtx.drawImage(txtCanvas, 0, 0, tmpMask.width, tmpMask.height);
      built = true;
    }

    if (!built) {
      traceMaskPath(tmCtx, tmpMask.width, tmpMask.height, base.maskShape, radius);
      tmCtx.fillStyle = '#000000';
      tmCtx.fill();
      built = true;
    }

    await applyLayerMaskToCanvas(tmCtx, tmpMask.width, tmpMask.height, base, scaleX, scaleY);

    maskCtx.translate(left + lw / 2, top + lh / 2);
    maskCtx.rotate(((base.rotation || 0) * Math.PI) / 180);
    maskCtx.drawImage(tmpMask, -lw / 2, -lh / 2, lw, lh);
    maskCtx.restore();

    tmpMask.width = 0;
    tmpMask.height = 0;
    return built;
  };

  // Group each non-clipped base layer with consecutive visible clipped children above it
  const drawGroups: Array<{ base: AlbumLayer; clippedChildren: AlbumLayer[] }> = [];
  for (let i = 0; i < sheet.layers.length; i++) {
    const layer = sheet.layers[i];
    if (layer.type === 'background') {
      if (layer.visible) drawGroups.push({ base: layer, clippedChildren: [] });
      continue;
    }
    if (layer.isClippingMask) {
      // Attach to previous base layer if one exists and is not background
      const prevGroup = drawGroups[drawGroups.length - 1];
      if (prevGroup && prevGroup.base.type !== 'background') {
        if (layer.visible) {
          prevGroup.clippedChildren.push(layer);
        }
        continue;
      }
      // Orphan clipped layer: render standalone if visible
      if (layer.visible) drawGroups.push({ base: layer, clippedChildren: [] });
      continue;
    }
    if (!layer.visible) {
      // Base is hidden: skip any clipped layers attached directly to this hidden base
      while (i + 1 < sheet.layers.length && sheet.layers[i + 1].isClippingMask) {
        i++;
      }
      continue;
    }
    drawGroups.push({ base: layer, clippedChildren: [] });
  }

  for (const group of drawGroups) {
    const layer = group.base;
    const left = layer.x * scaleX;
    const top = layer.y * scaleY;
    const lw = layer.width * scaleX;
    const lh = layer.height * scaleY;
    const radius = (layer.cornerRadius || 0) * avgScale;

    if (layer.type === 'background') {
      ctx.save();
      ctx.globalAlpha = layer.opacity / 100;
      ctx.fillStyle = layer.bgColor || '#ffffff';
      ctx.fillRect(0, 0, w, h);
      if (layer.bgImageSrc) {
        const bgImg = await loadImage(layer.bgImageSrc);
        if (bgImg) {
          const r = computeFittedImageRect(bgImg.naturalWidth, bgImg.naturalHeight, w, h, 'cover');
          ctx.drawImage(bgImg, r.offsetX, r.offsetY, r.drawW, r.drawH);
        }
      }
      ctx.restore();
      continue;
    }

    // 1. Draw the base layer normally onto main canvas
    if (layer.type === 'brush' && layer.brushStrokes) {
      ctx.save();
      ctx.globalAlpha = layer.opacity / 100;
      ctx.globalCompositeOperation = blendModeToComposite(layer.blendMode);
      renderBrushStrokesToContext(ctx, layer.brushStrokes, scaleX, scaleY);
      ctx.restore();
    } else {
      const { canvas: tmpLayer, drew } = await renderLayerToOffscreen(
        layer,
        lw,
        lh,
        left,
        top,
        radius
      );
      if (drew) {
        ctx.save();
        ctx.globalAlpha = layer.opacity / 100;
        ctx.globalCompositeOperation = blendModeToComposite(layer.blendMode);
        const hsFilterJpg = hueSatToCssFilter(layer.hueSat);
        if (hsFilterJpg) ctx.filter = hsFilterJpg;
        ctx.translate(left + lw / 2, top + lh / 2);
        ctx.rotate((layer.rotation * Math.PI) / 180);

        if (layer.shadow.enabled) {
          ctx.shadowColor = layer.shadow.color;
          ctx.shadowBlur = layer.shadow.blur * avgScale;
          ctx.shadowOffsetX = layer.shadow.offsetX * avgScale;
          ctx.shadowOffsetY = layer.shadow.offsetY * avgScale;
        }
        ctx.drawImage(tmpLayer, -lw / 2, -lh / 2, lw, lh);
        ctx.filter = 'none';

        if (layer.type === 'clip_box' && layer.stroke.enabled) {
          ctx.save();
          ctx.shadowColor = 'transparent';
          ctx.translate(-lw / 2, -lh / 2);
          traceMaskPath(ctx, lw, lh, layer.maskShape, radius);
          ctx.lineWidth = layer.stroke.width * avgScale;
          ctx.strokeStyle = layer.stroke.color;
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }
      tmpLayer.width = 0;
      tmpLayer.height = 0;
    }

    // 2. If this base layer has clipped child layers, mask every child strictly to the base alpha silhouette
    if (group.clippedChildren.length > 0) {
      let bx0 = 0;
      let by0 = 0;
      let bx1 = w;
      let by1 = h;

      if (layer.type !== 'brush') {
        const rotRad = ((layer.rotation || 0) * Math.PI) / 180;
        const cx = left + lw / 2;
        const cy = top + lh / 2;
        const hw = lw / 2;
        const hh = lh / 2;
        const cosR = Math.abs(Math.cos(rotRad));
        const sinR = Math.abs(Math.sin(rotRad));
        const aabbW = hw * cosR + hh * sinR;
        const aabbH = hw * sinR + hh * cosR;
        bx0 = Math.max(0, Math.floor(cx - aabbW) - 4);
        by0 = Math.max(0, Math.floor(cy - aabbH) - 4);
        bx1 = Math.min(w, Math.ceil(cx + aabbW) + 4);
        by1 = Math.min(h, Math.ceil(cy + aabbH) + 4);
      }

      const maskW = Math.max(2, bx1 - bx0);
      const maskH = Math.max(2, by1 - by0);
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = maskW;
      maskCanvas.height = maskH;
      const maskCtx = maskCanvas.getContext('2d')!;
      maskCtx.imageSmoothingEnabled = true;
      maskCtx.imageSmoothingQuality = 'high';

      const hasMask = await renderBaseMaskSilhouette(layer, maskCtx, bx0, by0);
      if (hasMask) {
        for (const child of group.clippedChildren) {
          const cLeft = child.x * scaleX;
          const cTop = child.y * scaleY;
          const cW = child.width * scaleX;
          const cH = child.height * scaleY;
          const cRadius = (child.cornerRadius || 0) * avgScale;

          const clipBuf = document.createElement('canvas');
          clipBuf.width = maskW;
          clipBuf.height = maskH;
          const cBufCtx = clipBuf.getContext('2d')!;
          cBufCtx.imageSmoothingEnabled = true;
          cBufCtx.imageSmoothingQuality = 'high';

          if (child.type === 'brush' && child.brushStrokes) {
            cBufCtx.save();
            cBufCtx.translate(-bx0, -by0);
            renderBrushStrokesToContext(cBufCtx, child.brushStrokes, scaleX, scaleY);
            cBufCtx.restore();
          } else {
            const { canvas: tmpChild, drew: childDrew } = await renderLayerToOffscreen(
              child,
              cW,
              cH,
              cLeft,
              cTop,
              cRadius
            );
            if (!childDrew) {
              tmpChild.width = 0;
              tmpChild.height = 0;
              clipBuf.width = 0;
              clipBuf.height = 0;
              continue;
            }
            cBufCtx.save();
            const hsChild = hueSatToCssFilter(child.hueSat);
            if (hsChild) cBufCtx.filter = hsChild;
            cBufCtx.translate(cLeft - bx0 + cW / 2, cTop - by0 + cH / 2);
            cBufCtx.rotate(((child.rotation || 0) * Math.PI) / 180);
            cBufCtx.drawImage(tmpChild, -cW / 2, -cH / 2, cW, cH);
            cBufCtx.filter = 'none';
            cBufCtx.restore();
            tmpChild.width = 0;
            tmpChild.height = 0;
          }

          // Strictly clip child pixels to base layer's exact alpha silhouette
          cBufCtx.save();
          cBufCtx.globalCompositeOperation = 'destination-in';
          cBufCtx.drawImage(maskCanvas, 0, 0);
          cBufCtx.restore();

          ctx.save();
          ctx.globalAlpha = child.opacity / 100;
          ctx.globalCompositeOperation = blendModeToComposite(child.blendMode);
          ctx.drawImage(clipBuf, bx0, by0);
          ctx.restore();

          clipBuf.width = 0;
          clipBuf.height = 0;
        }
      }

      maskCanvas.width = 0;
      maskCanvas.height = 0;
    }
  }

  const jpegBytes = await canvasToJpegWithDpi(canvas, effectiveDpi, quality);
  canvas.width = 0;
  canvas.height = 0;
  return jpegBytes;
}

export async function exportSheetToJpg(sheet: AlbumSheet): Promise<void> {
  const bytes = await buildSheetJpgBytes(sheet, sheet.spec.dpi, 0.93);
  const safeCopy = new Uint8Array(bytes);
  const blob = new Blob([safeCopy], { type: 'image/jpeg' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sheet.title.replace(/(\.psd)+$/i, '').replace(/\s+/g, '_')}.jpg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
