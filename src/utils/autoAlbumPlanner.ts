import {
  AlbumLayer,
  AlbumSheet,
  PhotoItem,
  PsdTemplateItem,
  SheetSpec,
  StudioAsset,
} from '../types/album';
import { createBaseBackgroundLayer, DEFAULT_LAYER_STYLE } from '../data/demoLibrary';
import { buildLayoutClipBoxes } from './layoutBuilder';
import { loadLayoutPsdAsLayers } from './psdEngine';

export const ALLOWED_BUILDER_COUNTS = [1, 4, 5, 7, 8, 9] as const;
export type AllowedBuilderCount = (typeof ALLOWED_BUILDER_COUNTS)[number];

export type AutoPhotoTag = 'big' | 'portrait' | 'landscape';

const BIG_HALF_RE = /(big|half)/i;

export function classifyAutoPhoto(photo: PhotoItem): AutoPhotoTag {
  if (BIG_HALF_RE.test(photo.name)) return 'big';
  if (photo.height > photo.width || photo.isPortrait) return 'portrait';
  return 'landscape';
}

export interface AutoSideLayoutOption {
  kind: 'builder' | 'loaded';
  id: string;
  label: string;
  slotCount: number;
  builderCount?: AllowedBuilderCount;
  rounded?: boolean;
  stroke?: boolean;
  templateId?: string;
  portraitCount?: number;
  landscapeCount?: number;
}

export interface AutoSidePlan {
  layout: AutoSideLayoutOption;
  photos: PhotoItem[];
}

export interface AutoSheetPlan {
  id: string;
  sheetNumber: number;
  title: string;
  left: AutoSidePlan;
  right: AutoSidePlan;
  backgroundAssetId?: string;
  backgroundName?: string;
}

export function buildSpecFromSize(
  widthInches: number,
  heightInches: number,
  dpi: number
): SheetSpec {
  const w = Math.max(4, Math.min(120, Number(widthInches) || 36));
  const h = Math.max(4, Math.min(80, Number(heightInches) || 12));
  const d = Math.max(72, Math.min(600, Math.round(Number(dpi) || 300)));
  const workWidth = 1200;
  const workHeight = Math.max(200, Math.round((workWidth * h) / w));
  return {
    id: `auto-${w}x${h}-${d}`,
    label: `${w}×${h} in @ ${d} DPI`,
    widthInches: w,
    heightInches: h,
    dpi: d,
    workWidth,
    workHeight,
  };
}

export function getAvailableSideLayouts(
  loadedLayouts: PsdTemplateItem[]
): AutoSideLayoutOption[] {
  const builderOptions: AutoSideLayoutOption[] = ALLOWED_BUILDER_COUNTS.map((count) => ({
    kind: 'builder',
    id: `builder-${count}`,
    label: count === 1 ? 'Builder 1 (Big Single Box)' : `Builder ${count} Boxes`,
    slotCount: count,
    builderCount: count,
  }));

  const loadedOptions: AutoSideLayoutOption[] = loadedLayouts
    .filter((tpl) => tpl.totalSlots > 0)
    .map((tpl) => ({
      kind: 'loaded',
      id: `loaded-${tpl.id}`,
      label: `Layout: ${tpl.name.replace(/\.psd$/i, '')} (${tpl.portraitCount}P/${tpl.landscapeCount}L)`,
      slotCount: tpl.totalSlots,
      templateId: tpl.id,
      portraitCount: tpl.portraitCount,
      landscapeCount: tpl.landscapeCount,
    }));

  return [...builderOptions, ...loadedOptions];
}

function sortPhotosSerially(photos: PhotoItem[]): PhotoItem[] {
  return [...photos].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
}

function makeBuilderOption(
  count: AllowedBuilderCount,
  options?: { rounded?: boolean; stroke?: boolean }
): AutoSideLayoutOption {
  const rounded = typeof options?.rounded === 'boolean' ? options.rounded : Math.random() < 0.5;
  const stroke = typeof options?.stroke === 'boolean' ? options.stroke : Math.random() < 0.65;
  return {
    kind: 'builder',
    id: `builder-${count}`,
    label: count === 1 ? 'Builder 1 (Big Single Box)' : `Builder ${count} Boxes`,
    slotCount: count,
    builderCount: count,
    rounded,
    stroke,
  };
}

function pickNearestAllowedBuilderCount(targetCount: number): AllowedBuilderCount {
  if (targetCount <= 1) return 1;
  // STRICT RULE: Never return 2, 3, or 6! Only allow [1, 4, 5, 7, 8, 9].
  if (targetCount === 2 || targetCount === 3) return 4;
  if (targetCount === 6) return Math.random() < 0.5 ? 5 : 7;
  if (targetCount >= 9) return 9;
  return targetCount as AllowedBuilderCount;
}

function sortBoxesLeftToRightTopToBottom(boxes: AlbumLayer[]): AlbumLayer[] {
  return [...boxes].sort((a, b) => {
    const rowTol = Math.max(24, Math.min(a.height, b.height) * 0.35);
    if (Math.abs(a.y - b.y) > rowTol) return a.y - b.y;
    return a.x - b.x;
  });
}

function scoreLayoutSerialOrientationMatch(
  tpl: PsdTemplateItem,
  sidePhotos: PhotoItem[]
): number {
  const orderedSlots = [...tpl.slots].sort((a, b) => {
    const rowTol = Math.max(24, Math.min(a.height, b.height) * 0.35);
    if (Math.abs(a.y - b.y) > rowTol) return a.y - b.y;
    return a.x - b.x;
  });
  let score = 0;
  const n = Math.min(orderedSlots.length, sidePhotos.length);
  for (let i = 0; i < n; i++) {
    const slotIsPortrait = orderedSlots[i].orientation === 'portrait';
    const photoTag = classifyAutoPhoto(sidePhotos[i]);
    if (photoTag === 'big') {
      if (orderedSlots.length === 1) score += 2;
    } else if ((photoTag === 'portrait') === slotIsPortrait) {
      score += 2;
    }
  }
  return score;
}

function pickBestSideLayout(
  sidePhotos: PhotoItem[],
  loadedLayouts: PsdTemplateItem[],
  forceBigSingle: boolean
): AutoSideLayoutOption {
  if (forceBigSingle) {
    return makeBuilderOption(1, { rounded: false, stroke: true });
  }

  const count = Math.max(1, sidePhotos.length);
  const nearestCount = pickNearestAllowedBuilderCount(count);
  const isExactAllowedBuilder = ALLOWED_BUILDER_COUNTS.includes(count as AllowedBuilderCount);

  // Collect matching user-loaded layouts (matching slot count + orientation score)
  const candidates = loadedLayouts
    .filter((tpl) => tpl.totalSlots === count)
    .map((tpl) => ({
      tpl,
      score: scoreLayoutSerialOrientationMatch(tpl, sidePhotos),
    }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.tpl.name.localeCompare(b.tpl.name, undefined, { numeric: true }));

  if (candidates.length > 0) {
    // Randomly mix between matching Loaded Layouts (~60%) and allowed Builder presets (~40%)
    // so generated albums feel varied instead of picking the exact same first layout every time.
    const preferBuilder = isExactAllowedBuilder && Math.random() < 0.38;
    if (!preferBuilder) {
      const topScore = candidates[0].score;
      const topPool = candidates.filter((c) => c.score >= topScore - 2);
      const chosen = topPool[Math.floor(Math.random() * topPool.length)].tpl;
      return {
        kind: 'loaded',
        id: `loaded-${chosen.id}`,
        label: `Layout: ${chosen.name.replace(/\.psd$/i, '')} (${chosen.portraitCount}P/${chosen.landscapeCount}L)`,
        slotCount: chosen.totalSlots,
        templateId: chosen.id,
        portraitCount: chosen.portraitCount,
        landscapeCount: chosen.landscapeCount,
      };
    }
  }

  return makeBuilderOption(nearestCount);
}

/**
 * Balanced, deterministic capacities across sides (strictly NO shuffling).
 */
function buildSerialSideCapacities(totalPhotos: number, sideCount: number): number[] {
  if (sideCount <= 0) return [];
  if (totalPhotos <= 0) return new Array(sideCount).fill(0);
  const base = Math.floor(totalPhotos / sideCount);
  const remainder = totalPhotos % sideCount;
  const caps = new Array(sideCount).fill(base);
  for (let i = 0; i < remainder; i++) {
    caps[i] += 1;
  }
  return caps;
}

export function buildSmartAlbumPlan(params: {
  photos: PhotoItem[];
  sheetCount: number;
  loadedLayouts: PsdTemplateItem[];
  backgroundAssets: StudioAsset[];
}): AutoSheetPlan[] {
  const safeSheetCount = Math.max(1, Math.min(200, Math.round(params.sheetCount) || 1));
  const { loadedLayouts, backgroundAssets } = params;

  // STRICT NATURAL FILENAME SERIAL ORDER (IMG_001, IMG_002, IMG_003...)
  const serialPhotos = sortPhotosSerially(params.photos);

  // Build empty sheet shells in exact order (Sheet 01, Sheet 02, ...)
  const sheets: AutoSheetPlan[] = [];
  for (let i = 0; i < safeSheetCount; i++) {
    const bgPick =
      backgroundAssets.length > 0 ? backgroundAssets[i % backgroundAssets.length] : undefined;
    sheets.push({
      id: `auto-sheet-plan-${i + 1}-${Date.now()}-${i}`,
      sheetNumber: i + 1,
      title: `Sheet ${String(i + 1).padStart(2, '0')}`,
      left: { layout: makeBuilderOption(4), photos: [] },
      right: { layout: makeBuilderOption(4), photos: [] },
      backgroundAssetId: bgPick?.id,
      backgroundName: bgPick?.name,
    });
  }

  // Gather all sides strictly Left -> Right across Sheet 1..N
  const allSides: Array<{ sheetIndex: number; side: 'left' | 'right' }> = [];
  for (let i = 0; i < safeSheetCount; i++) {
    allSides.push({ sheetIndex: i, side: 'left' });
    allSides.push({ sheetIndex: i, side: 'right' });
  }

  // Assign photos strictly in serial sequence:
  // If a photo is tagged 'big'/'half', give it a dedicated single-box side IN EXACT SERIAL ORDER
  // without jumping or shuffling any surrounding photos!
  const remainingBigIndices = new Set<number>();
  serialPhotos.forEach((p, idx) => {
    if (classifyAutoPhoto(p) === 'big') remainingBigIndices.add(idx);
  });

  const targetCapacities = buildSerialSideCapacities(
    Math.max(0, serialPhotos.length - remainingBigIndices.size),
    Math.max(1, allSides.length - remainingBigIndices.size)
  );
  let capCursor = 0;
  let cursor = 0;

  for (let s = 0; s < allSides.length; s++) {
    const { sheetIndex, side } = allSides[s];
    if (cursor >= serialPhotos.length) {
      sheets[sheetIndex][side] = {
        layout: makeBuilderOption(4),
        photos: [],
      };
      continue;
    }

    const currentPhoto = serialPhotos[cursor];
    if (classifyAutoPhoto(currentPhoto) === 'big') {
      cursor += 1;
      sheets[sheetIndex][side] = {
        layout: pickBestSideLayout([currentPhoto], loadedLayouts, true),
        photos: [currentPhoto],
      };
      continue;
    }

    const sidesLeft = allSides.length - s;
    const isLastSide = sidesLeft === 1;
    let takeCount = isLastSide
      ? serialPhotos.length - cursor
      : Math.max(1, targetCapacities[capCursor++] || 4);

    // Collect strictly consecutive serial photos until takeCount or next 'big' photo
    const slice: PhotoItem[] = [];
    while (cursor < serialPhotos.length && slice.length < takeCount) {
      const candidate = serialPhotos[cursor];
      if (!isLastSide && slice.length > 0 && classifyAutoPhoto(candidate) === 'big') {
        break;
      }
      slice.push(candidate);
      cursor += 1;
    }

    sheets[sheetIndex][side] = {
      layout: pickBestSideLayout(slice, loadedLayouts, false),
      photos: slice,
    };
  }

  // Append any overflow strictly in serial order to the final sheet's right side
  if (cursor < serialPhotos.length) {
    const leftovers = serialPhotos.slice(cursor);
    const lastRight = sheets[sheets.length - 1].right;
    lastRight.photos.push(...leftovers);
    lastRight.layout = pickBestSideLayout(lastRight.photos, loadedLayouts, false);
  }

  return sheets;
}

export function summarizeSidePhotos(photos: PhotoItem[]): string {
  if (photos.length === 0) return 'Empty (0)';
  const big = photos.filter((p) => classifyAutoPhoto(p) === 'big').length;
  if (big === 1 && photos.length === 1) return '1 Big Photo';
  const p = photos.filter((ph) => classifyAutoPhoto(ph) === 'portrait').length;
  const l = photos.filter((ph) => classifyAutoPhoto(ph) === 'landscape').length;
  const parts: string[] = [];
  if (big > 0) parts.push(`${big} Big`);
  if (p > 0) parts.push(`${p}P`);
  if (l > 0) parts.push(`${l}L`);
  return `${photos.length} Photo${photos.length === 1 ? '' : 's'} (${parts.join(', ')})`;
}

/**
 * Places a non-destructive Aspect-Fill (Cover) clipping mask photo layer directly above targetBox.
 */
function buildClippedPhotoLayerAboveBox(
  box: AlbumLayer,
  photo: PhotoItem,
  sideLabel: 'Left' | 'Right',
  asSmartObject: boolean,
  uniqueSeed: string
): AlbumLayer {
  const pw = Math.max(1, photo.width || 1200);
  const ph = Math.max(1, photo.height || 800);
  const bw = Math.max(1, box.width);
  const bh = Math.max(1, box.height);
  const coverScale = Math.max(bw / pw, bh / ph);
  const fitW = Math.round(pw * coverScale);
  const fitH = Math.round(ph * coverScale);
  const fitX = Math.round(box.x + (bw - fitW) / 2);
  const fitY = Math.round(box.y + (bh - fitH) / 2);

  return {
    id: `auto-img-${uniqueSeed}-${Math.random().toString(36).slice(2, 6)}`,
    name: photo.name,
    type: 'image',
    x: fitX,
    y: fitY,
    width: fitW,
    height: fitH,
    ...DEFAULT_LAYER_STYLE,
    rotation: box.rotation || 0,
    isClippingMask: true,
    imageSrc: photo.src,
    sourcePhotoId: photo.id,
    naturalWidth: pw,
    naturalHeight: ph,
    isSmartObject: asSmartObject,
    imageCrop: { scale: 1, panX: 0, panY: 0, fitMode: 'cover' },
    psdGroupPath: box.psdGroupPath ? [...box.psdGroupPath] : [sideLabel],
  };
}

function matchPhotosToBoxes(boxes: AlbumLayer[], photos: PhotoItem[]): Array<[AlbumLayer, PhotoItem]> {
  // STRICT SERIAL ORDER: sort boxes Left-to-Right, Top-to-Bottom and photos by natural filename
  const orderedBoxes = sortBoxesLeftToRightTopToBottom(boxes);
  const remainingPhotos = sortPhotosSerially(photos);
  const pairs: Array<[AlbumLayer, PhotoItem]> = [];

  for (const box of orderedBoxes) {
    if (remainingPhotos.length === 0) break;
    const boxIsPortrait = box.height > box.width * 1.04;
    const firstTag = classifyAutoPhoto(remainingPhotos[0]);
    const firstMatches =
      firstTag === 'big'
        ? orderedBoxes.length === 1
        : (firstTag === 'portrait') === boxIsPortrait;

    let chosenIdx = 0;
    if (!firstMatches) {
      // Unavoidable orientation mismatch: take the NEXT immediate matching serial photo
      // while leaving skipped photo(s) at the very front of the queue for the next box!
      const nextMatchIdx = remainingPhotos.findIndex((p, idx) => {
        if (idx === 0) return false;
        const tag = classifyAutoPhoto(p);
        if (tag === 'big') return orderedBoxes.length === 1;
        return (tag === 'portrait') === boxIsPortrait;
      });
      chosenIdx = nextMatchIdx !== -1 ? nextMatchIdx : 0;
    }

    const [photo] = remainingPhotos.splice(chosenIdx, 1);
    pairs.push([box, photo]);
  }

  return pairs;
}

export async function materializeSideLayers(
  side: 'left' | 'right',
  sidePlan: AutoSidePlan,
  spec: SheetSpec,
  loadedLayouts: PsdTemplateItem[],
  asSmartObject: boolean
): Promise<AlbumLayer[]> {
  const sideLabel: 'Left' | 'Right' = side === 'left' ? 'Left' : 'Right';
  const layout = sidePlan.layout;
  let baseLayers: AlbumLayer[] = [];

  if (layout.kind === 'loaded' && layout.templateId) {
    const tpl = loadedLayouts.find((t) => t.id === layout.templateId);
    if (tpl) {
      try {
        baseLayers = await loadLayoutPsdAsLayers(tpl, spec.workWidth, spec.workHeight, side);
      } catch {
        baseLayers = [];
      }
    }
  }

  // Fallback or Builder preset (STRICTLY never 2 or 3!)
  if (baseLayers.length === 0) {
    const safeCount: AllowedBuilderCount =
      layout.builderCount && ALLOWED_BUILDER_COUNTS.includes(layout.builderCount)
        ? layout.builderCount
        : pickNearestAllowedBuilderCount(sidePlan.photos.length || 4);
    const rounded = typeof layout.rounded === 'boolean' ? layout.rounded : Math.random() < 0.55;
    const stroke = typeof layout.stroke === 'boolean' ? layout.stroke : Math.random() < 0.65;
    baseLayers = buildLayoutClipBoxes(safeCount, side, { rounded, stroke }, spec);
  }

  // Find clip boxes in stack order and clip photos via non-destructive Clipping Mask layers
  const clipBoxes = baseLayers.filter((l) => l.type === 'clip_box' || l.isShapeLayer);
  const pairs = matchPhotosToBoxes(clipBoxes, sidePlan.photos);
  const clipMap = new Map<string, PhotoItem>();
  for (const [box, photo] of pairs) {
    clipMap.set(box.id, photo);
  }

  const finalLayers: AlbumLayer[] = [];
  for (let i = 0; i < baseLayers.length; i++) {
    const layer = baseLayers[i];
    finalLayers.push(layer);
    const matchedPhoto = clipMap.get(layer.id);
    if (matchedPhoto) {
      finalLayers.push(
        buildClippedPhotoLayerAboveBox(
          layer,
          matchedPhoto,
          sideLabel,
          asSmartObject,
          `${side}-${i}-${Date.now()}`
        )
      );
    }
  }

  return finalLayers;
}

export async function materializeSheetFromPlan(
  plan: AutoSheetPlan,
  spec: SheetSpec,
  loadedLayouts: PsdTemplateItem[],
  backgroundAssets: StudioAsset[],
  asSmartObject: boolean
): Promise<AlbumSheet> {
  let baseLayer = createBaseBackgroundLayer(spec.workWidth, spec.workHeight, '#ffffff');
  if (plan.backgroundAssetId) {
    const bgAsset = backgroundAssets.find((a) => a.id === plan.backgroundAssetId);
    if (bgAsset) {
      baseLayer = {
        ...baseLayer,
        name: `Background — ${bgAsset.name}`,
        bgColor: bgAsset.bgColor || '#ffffff',
        bgGradient: bgAsset.bgGradient,
        bgImageSrc: bgAsset.isLocal ? bgAsset.src : undefined,
        bgModified: true,
      };
    }
  }

  const [leftLayers, rightLayers] = await Promise.all([
    materializeSideLayers('left', plan.left, spec, loadedLayouts, asSmartObject),
    materializeSideLayers('right', plan.right, spec, loadedLayouts, asSmartObject),
  ]);

  return {
    id: `sheet-auto-${plan.sheetNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    title: plan.title,
    spec: { ...spec },
    layers: [baseLayer, ...leftLayers, ...rightLayers],
    guides: [],
    isDirty: false,
  };
}
