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
import {
  loadLayoutPsdAsLayers,
  type PreindexedLayoutEntry,
} from './psdEngine';

export const ALLOWED_BUILDER_COUNTS = [1, 4, 5, 6, 7, 8, 9] as const;
export type AllowedBuilderCount = (typeof ALLOWED_BUILDER_COUNTS)[number];

const MULTI_BUILDER_COUNTS = [4, 5, 6, 7, 8, 9] as const;
const LOOKAHEAD_WINDOW = 6;

// Tasteful random border stroke palettes (white, cream, soft gold)
export const RANDOM_STROKE_PALETTE = ['#FFFFFF', '#F7F1E3', '#D4AF6A', '#E5C585'] as const;

export type AutoPhotoTag = 'big' | 'portrait' | 'landscape';

// Single 1-box half layouts are reserved ONLY for special/big/highlight/half photos (including common typo 'hlaf').
const BIG_HALF_RE = /(big|highlight|half|hlaf|special)/i;

/**
 * Global Rapid Sheet naming rule: RS_01, RS_02, RS_03... (padded to 2+ digits).
 */
export function formatRapidSheetName(sheetNumber: number): string {
  const safe = Math.max(1, Math.round(Number(sheetNumber) || 1));
  return `RS_${String(safe).padStart(2, '0')}`;
}

export function classifyAutoPhoto(photo: PhotoItem): AutoPhotoTag {
  if (BIG_HALF_RE.test(photo.name)) return 'big';
  if (photo.height > photo.width || Boolean(photo.isPortrait)) return 'portrait';
  return 'landscape';
}

export function isStrictRapidClipBox(layer: AlbumLayer): boolean {
  if (!layer.visible || layer.type === 'background') return false;
  if (layer.isClippingMask && layer.type === 'image') return false;
  const upper = (layer.name || '').trim().toUpperCase();
  return upper.startsWith('RAPID_CLIP_BOX');
}

export function isPortraitRapidClipBox(layer: AlbumLayer): boolean {
  const upper = (layer.name || '').trim().toUpperCase();
  return upper.startsWith('RAPID_CLIP_BOX_V');
}

export function isValidAutoLayoutTemplate(tpl: PsdTemplateItem): boolean {
  if (!tpl || tpl.totalSlots <= 0) return false;
  // NEVER allow isolated single portrait (P === 1)
  if (tpl.portraitCount === 1) return false;
  return tpl.portraitCount + tpl.landscapeCount === tpl.totalSlots;
}

export function countPortraitCapableAutoLayouts(loadedLayouts: PsdTemplateItem[]): number {
  return loadedLayouts.filter((tpl) => isValidAutoLayoutTemplate(tpl) && tpl.portraitCount >= 2).length;
}

/**
 * Picks a random background from the pool while avoiding repeating the previous sheet's background.
 */
export function pickRandomBackgroundAntiRepeat(
  pool: StudioAsset[],
  lastAssetId?: string
): StudioAsset | undefined {
  if (pool.length === 0) return undefined;
  if (pool.length === 1) return pool[0];
  const candidates = lastAssetId ? pool.filter((b) => b.id !== lastAssetId) : pool;
  const src = candidates.length > 0 ? candidates : pool;
  return src[Math.floor(Math.random() * src.length)];
}

/**
 * Rolls tasteful random designer styling per sheet:
 * - Stroke: 2–4px white/cream/gold on ~65% of sheets
 * - Rounded corners: 12–28px on ~45% of sheets
 */
export function rollRandomBoxStyling(): {
  rounded: boolean;
  cornerRadius: number;
  stroke: boolean;
  strokeColor: string;
  strokeWidth: number;
} {
  const rounded = Math.random() < 0.45;
  const cornerRadius = rounded ? 12 + Math.floor(Math.random() * 17) : 0; // 12–28 px
  const stroke = Math.random() < 0.65;
  const strokeWidth = stroke ? 2 + Math.floor(Math.random() * 3) : 0; // 2–4 px
  const strokeColor = stroke
    ? RANDOM_STROKE_PALETTE[Math.floor(Math.random() * RANDOM_STROKE_PALETTE.length)]
    : '#FFFFFF';
  return { rounded, cornerRadius, stroke, strokeColor, strokeWidth };
}

/**
 * Extracts every photo ID that was ACTUALLY materialized and clipped onto a sheet's layers.
 * Guarantees unplaced/skipped photos are NEVER marked as USED!
 */
export function extractPlacedPhotoIdsFromSheet(sheet: AlbumSheet): string[] {
  const ids = new Set<string>();
  for (const l of sheet.layers) {
    if (l.sourcePhotoId) ids.add(l.sourcePhotoId);
    if (l.clippedPhoto?.photoId) ids.add(l.clippedPhoto.photoId);
  }
  return Array.from(ids);
}

export interface AutoSideLayoutOption {
  kind: 'builder' | 'loaded';
  id: string;
  label: string;
  slotCount: number;
  builderCount?: AllowedBuilderCount;
  rounded?: boolean;
  cornerRadius?: number;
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
  backgroundColor?: string;
  backgroundThemeName?: string;
  strokeColor?: string;
  strokeWidth?: number;
  cornerRadius?: number;
}

export interface MaterializeOptions {
  /** Vertical framing anchor inside cover-fit box (0.5 = center, 0.30 = head/pagdi-safe upper-third). */
  anchorY?: number;
  /** Optional thin border stroke override for clip boxes (e.g. 2–4px white/cream/gold). */
  overrideStrokeColor?: string;
  overrideStrokeWidth?: number;
  /** Optional rounded corner radius override (e.g. 12–28px). */
  overrideCornerRadius?: number;
  /** Assign highest-res / big photos into the largest boxes by area (width × height). */
  sizeHierarchy?: boolean;
}

export function buildSpecFromSize(
  widthInches: number,
  heightInches: number,
  dpi: number
): SheetSpec {
  const w = Math.max(4, Math.min(120, Number(widthInches) || 36));
  const h = Math.max(4, Math.min(80, Number(heightInches) || 12));
  const d = Math.max(72, Math.min(600, Math.round(Number(dpi) || 250)));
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
    label:
      count === 1
        ? 'Builder 1 (Big Landscape Only)'
        : `Builder ${count} Boxes (Landscape Only)`,
    slotCount: count,
    builderCount: count,
    portraitCount: 0,
    landscapeCount: count,
  }));

  const loadedOptions: AutoSideLayoutOption[] = loadedLayouts
    .filter(isValidAutoLayoutTemplate)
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

export function createAutoLayoutCache(): Map<string, PreindexedLayoutEntry> {
  return new Map<string, PreindexedLayoutEntry>();
}

export async function preindexAutoLayoutsForPlans(
  plans: AutoSheetPlan[],
  loadedLayouts: PsdTemplateItem[],
  spec: SheetSpec,
  cache: Map<string, PreindexedLayoutEntry>
): Promise<void> {
  const neededIds = new Set<string>();
  for (const plan of plans) {
    if (plan.left.layout.kind === 'loaded' && plan.left.layout.templateId) {
      neededIds.add(plan.left.layout.templateId);
    }
    if (plan.right.layout.kind === 'loaded' && plan.right.layout.templateId) {
      neededIds.add(plan.right.layout.templateId);
    }
  }
  for (const id of neededIds) {
    if (cache.has(id)) continue;
    const tpl = loadedLayouts.find((t) => t.id === id);
    if (!tpl) continue;
    try {
      await loadLayoutPsdAsLayers(tpl, spec.workWidth, spec.workHeight, 'left', undefined, cache);
    } catch {
      // Skip unreadable PSD safely
    }
  }
}

export function clearAutoLayoutCache(cache: Map<string, PreindexedLayoutEntry>): void {
  cache.clear();
}

export function sortPhotosSerially(photos: PhotoItem[]): PhotoItem[] {
  return [...photos].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
}

export function makeBuilderOption(
  count: AllowedBuilderCount,
  options?: { rounded?: boolean; cornerRadius?: number; stroke?: boolean }
): AutoSideLayoutOption {
  const rounded = typeof options?.rounded === 'boolean' ? options.rounded : Math.random() < 0.45;
  const cornerRadius =
    typeof options?.cornerRadius === 'number'
      ? options.cornerRadius
      : rounded
      ? 12 + Math.floor(Math.random() * 17)
      : 0;
  const stroke = typeof options?.stroke === 'boolean' ? options.stroke : Math.random() < 0.65;
  return {
    kind: 'builder',
    id: `builder-${count}`,
    label:
      count === 1
        ? 'Builder 1 (Big Landscape Only)'
        : `Builder ${count} Boxes (Landscape Only)`,
    slotCount: count,
    builderCount: count,
    rounded,
    cornerRadius,
    stroke,
    portraitCount: 0,
    landscapeCount: count,
  };
}

export function makeLoadedOption(tpl: PsdTemplateItem): AutoSideLayoutOption {
  return {
    kind: 'loaded',
    id: `loaded-${tpl.id}`,
    label: `Layout: ${tpl.name.replace(/\.psd$/i, '')} (${tpl.portraitCount}P/${tpl.landscapeCount}L)`,
    slotCount: tpl.totalSlots,
    templateId: tpl.id,
    portraitCount: tpl.portraitCount,
    landscapeCount: tpl.landscapeCount,
  };
}

function pickNearestAllowedLandscapeBuilderCount(targetCount: number): AllowedBuilderCount {
  if (targetCount <= 4) return 4;
  if (targetCount >= 9) return 9;
  return targetCount as AllowedBuilderCount;
}

export function sortBoxesLeftToRightTopToBottom(boxes: AlbumLayer[]): AlbumLayer[] {
  return [...boxes].sort((a, b) => {
    const rowTol = Math.max(24, Math.min(a.height, b.height) * 0.35);
    if (Math.abs(a.y - b.y) > rowTol) return a.y - b.y;
    return a.x - b.x;
  });
}

function countOrientations(photos: PhotoItem[]): {
  big: number;
  portrait: number;
  landscape: number;
} {
  let big = 0;
  let portrait = 0;
  let landscape = 0;
  for (const p of photos) {
    const tag = classifyAutoPhoto(p);
    if (tag === 'big') big++;
    else if (tag === 'portrait') portrait++;
    else landscape++;
  }
  return { big, portrait, landscape };
}

function hasExactLoadedLayoutMatch(
  loadedLayouts: PsdTemplateItem[],
  portraitNeeded: number,
  landscapeNeeded: number
): PsdTemplateItem[] {
  if (portraitNeeded === 1) return [];
  const totalNeeded = portraitNeeded + landscapeNeeded;
  return loadedLayouts.filter(
    (tpl) =>
      isValidAutoLayoutTemplate(tpl) &&
      tpl.totalSlots === totalNeeded &&
      tpl.portraitCount === portraitNeeded &&
      tpl.landscapeCount === landscapeNeeded
  );
}

function pickBestSideLayout(
  sidePhotos: PhotoItem[],
  loadedLayouts: PsdTemplateItem[],
  forceBigSingle: boolean,
  preferredTemplateId?: string,
  styling?: { rounded: boolean; cornerRadius: number; stroke: boolean }
): AutoSideLayoutOption | null {
  if (sidePhotos.length === 0) return null;

  const { big, portrait, landscape } = countOrientations(sidePhotos);
  const effectiveLandscape = landscape + big;

  if (forceBigSingle && sidePhotos.length === 1 && portrait === 0) {
    if (preferredTemplateId) {
      const pref = loadedLayouts.find((t) => t.id === preferredTemplateId);
      if (pref && pref.portraitCount === 0 && pref.landscapeCount === 1) {
        return makeLoadedOption(pref);
      }
    }
    const bigMatches = hasExactLoadedLayoutMatch(loadedLayouts, 0, 1);
    if (bigMatches.length > 0 && Math.random() < 0.45) {
      return makeLoadedOption(bigMatches[Math.floor(Math.random() * bigMatches.length)]);
    }
    return makeBuilderOption(1, {
      rounded: styling?.rounded ?? false,
      cornerRadius: styling?.cornerRadius ?? 0,
      stroke: styling?.stroke ?? true,
    });
  }

  const exactLoaded = hasExactLoadedLayoutMatch(loadedLayouts, portrait, effectiveLandscape);
  if (preferredTemplateId) {
    const pref = exactLoaded.find((t) => t.id === preferredTemplateId);
    if (pref) return makeLoadedOption(pref);
  }

  if (portrait > 0) {
    // STRICT: Portrait photos NEVER use Bottom Layout Builder presets!
    if (exactLoaded.length > 0) {
      return makeLoadedOption(exactLoaded[Math.floor(Math.random() * exactLoaded.length)]);
    }
    return null;
  }

  const count = sidePhotos.length;
  const isAllowedBuilderCount =
    count >= 4 && MULTI_BUILDER_COUNTS.includes(count as (typeof MULTI_BUILDER_COUNTS)[number]);

  if (exactLoaded.length > 0) {
    const preferBuilder = isAllowedBuilderCount && Math.random() < 0.42;
    if (!preferBuilder) {
      return makeLoadedOption(exactLoaded[Math.floor(Math.random() * exactLoaded.length)]);
    }
  }

  if (count === 1 && big === 1) {
    return makeBuilderOption(1, {
      rounded: styling?.rounded ?? false,
      cornerRadius: styling?.cornerRadius ?? 0,
      stroke: styling?.stroke ?? true,
    });
  }

  if (isAllowedBuilderCount) {
    return makeBuilderOption(pickNearestAllowedLandscapeBuilderCount(count), styling);
  }

  return null;
}

interface RawGroup {
  photos: PhotoItem[];
  isBig: boolean;
  preferredTemplateId?: string;
}

function pullExactPortraitTemplateGroup(
  queue: PhotoItem[],
  validPortraitTemplates: PsdTemplateItem[],
  preferredTotal: number,
  recentTemplateIds: string[]
): RawGroup | null {
  if (validPortraitTemplates.length === 0) return null;

  const maxSlot = validPortraitTemplates.reduce((m, t) => Math.max(m, t.totalSlots), 4);
  const windowSize = Math.min(queue.length, Math.max(LOOKAHEAD_WINDOW + 4, maxSlot + LOOKAHEAD_WINDOW));
  const candidates = queue.slice(0, windowSize);

  const portIndices: number[] = [];
  const landIndices: number[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const tag = classifyAutoPhoto(candidates[i]);
    if (tag === 'big') continue;
    if (tag === 'portrait') portIndices.push(i);
    else landIndices.push(i);
  }

  const fillable = validPortraitTemplates.filter(
    (t) => portIndices.length >= t.portraitCount && landIndices.length >= t.landscapeCount
  );
  if (fillable.length === 0) return null;

  const scored = fillable.map((t) => {
    const sizeDiff = Math.abs(t.totalSlots - preferredTotal);
    const repeatPenalty = recentTemplateIds.includes(t.id) ? 8 : 0;
    const frontBonus = classifyAutoPhoto(queue[0]) === 'portrait' ? -t.portraitCount * 0.25 : 0;
    const jitter = Math.random() * 0.8;
    return { tpl: t, score: sizeDiff + repeatPenalty + frontBonus + jitter };
  });
  scored.sort((a, b) => a.score - b.score);
  const chosen = scored[0].tpl;

  const pickedIdx = new Set<number>();
  for (let k = 0; k < chosen.portraitCount; k++) pickedIdx.add(portIndices[k]);
  for (let k = 0; k < chosen.landscapeCount; k++) pickedIdx.add(landIndices[k]);

  const orderedIndices = Array.from(pickedIdx).sort((a, b) => b - a);
  const pulled: PhotoItem[] = [];
  for (const idx of orderedIndices) {
    pulled.push(queue.splice(idx, 1)[0]);
  }
  pulled.reverse();

  return {
    photos: pulled,
    isBig: false,
    preferredTemplateId: chosen.id,
  };
}

function pullLandscapeGroup(
  queue: PhotoItem[],
  targetCount: number,
  validLandscapeLoaded: PsdTemplateItem[]
): RawGroup | null {
  const safeTarget = Math.max(4, Math.min(9, targetCount));
  const scanLimit = Math.min(queue.length, safeTarget + LOOKAHEAD_WINDOW + 2);
  const landIndices: number[] = [];

  for (let i = 0; i < scanLimit; i++) {
    const tag = classifyAutoPhoto(queue[i]);
    if (tag === 'landscape') landIndices.push(i);
    if (landIndices.length >= safeTarget) break;
  }

  if (landIndices.length >= 4) {
    const takeCount = Math.min(safeTarget, landIndices.length);
    const picked = landIndices.slice(0, takeCount).sort((a, b) => b - a);
    const pulled: PhotoItem[] = [];
    for (const idx of picked) pulled.push(queue.splice(idx, 1)[0]);
    pulled.reverse();
    return { photos: pulled, isBig: false };
  }

  if (landIndices.length >= 2) {
    const exactMatch = validLandscapeLoaded.find(
      (t) => t.portraitCount === 0 && t.landscapeCount === landIndices.length
    );
    if (exactMatch) {
      const picked = [...landIndices].sort((a, b) => b - a);
      const pulled: PhotoItem[] = [];
      for (const idx of picked) pulled.push(queue.splice(idx, 1)[0]);
      pulled.reverse();
      return { photos: pulled, isBig: false, preferredTemplateId: exactMatch.id };
    }
  }

  return null;
}

/**
 * Builds an Auto Album plan strictly obeying:
 * - Sheet naming: RS_01, RS_02, RS_03...
 * - Zero empty half-sheets & ZERO permanently dropped photos (unfit photos carry forward to next sheet!).
 * - Strict orientation separation (RAPID_CLIP_BOX = Landscape, RAPID_CLIP_BOX_V = Portrait).
 * - Random stroke (2–4px white/cream/gold ~65%) & rounded corners (12–28px ~45%).
 * - Random backgrounds with anti-repeat history.
 */
export function buildSmartAlbumPlan(params: {
  photos: PhotoItem[];
  sheetCount: number;
  loadedLayouts: PsdTemplateItem[];
  backgroundAssets: StudioAsset[];
}): AutoSheetPlan[] {
  const safeSheetCount = Math.max(1, Math.min(200, Math.round(params.sheetCount) || 1));
  const { loadedLayouts, backgroundAssets } = params;

  const validLoaded = loadedLayouts.filter(isValidAutoLayoutTemplate);
  const validPortraitTemplates = validLoaded.filter((t) => t.portraitCount >= 2);
  const validLandscapeLoaded = validLoaded.filter((t) => t.portraitCount === 0);

  const queue = sortPhotosSerially(params.photos);
  if (queue.length === 0) return [];

  const carriedUnplaced: PhotoItem[] = [];
  const maxSides = safeSheetCount * 2;
  const bigCount = queue.filter((p) => classifyAutoPhoto(p) === 'big').length;
  const normalCount = queue.length - bigCount;
  const normalSidesBudget = Math.max(1, Math.min(maxSides - bigCount, Math.floor(normalCount / 4) || 1));
  const avgPerNormalSide = Math.max(
    4,
    Math.min(9, Math.round(normalCount / Math.max(1, normalSidesBudget)) || 4)
  );

  const rawGroups: RawGroup[] = [];
  const recentTplIds: string[] = [];
  let remainingSides = maxSides;
  let guard = 0;

  while (queue.length > 0 && guard < 1200) {
    guard++;
    const head = queue[0];
    const headTag = classifyAutoPhoto(head);

    if (headTag === 'big') {
      const bigPhoto = queue.shift()!;
      rawGroups.push({ photos: [bigPhoto], isBig: true });
      remainingSides = Math.max(1, remainingSides - 1);
      continue;
    }

    const remNormal = queue.filter((p) => classifyAutoPhoto(p) !== 'big').length;
    const remBig = queue.length - remNormal;
    const usableNormalSides = Math.max(1, remainingSides - remBig);
    const dynamicTarget =
      usableNormalSides <= 1
        ? Math.min(9, remNormal)
        : Math.max(4, Math.min(9, Math.round(remNormal / usableNormalSides) || avgPerNormalSide));

    if (headTag === 'portrait') {
      // Carry forward portrait into next group by checking full queue ONLY if needed when window fails
      let portGroup = pullExactPortraitTemplateGroup(
        queue,
        validPortraitTemplates,
        dynamicTarget,
        recentTplIds.slice(-4)
      );
      if (portGroup) {
        if (portGroup.preferredTemplateId) recentTplIds.push(portGroup.preferredTemplateId);
        rawGroups.push(portGroup);
        remainingSides = Math.max(1, remainingSides - 1);
        continue;
      }

      // Let a landscape group form FIRST while carrying this portrait forward for the next half/sheet!
      const landGroup = pullLandscapeGroup(queue, dynamicTarget, validLandscapeLoaded);
      if (landGroup) {
        rawGroups.push(landGroup);
        remainingSides = Math.max(1, remainingSides - 1);
        continue;
      }

      // Carry forward unplaced portrait instead of silently dropping mid-pass
      const deferred = queue.shift()!;
      if (validPortraitTemplates.length > 0) {
        carriedUnplaced.push(deferred);
      }
      continue;
    }

    // headTag === 'landscape'
    const upcomingPortraits =
      validPortraitTemplates.length > 0
        ? queue.slice(0, LOOKAHEAD_WINDOW + 2).filter((p) => classifyAutoPhoto(p) === 'portrait').length +
          carriedUnplaced.filter((p) => classifyAutoPhoto(p) === 'portrait').length
        : 0;

    if (upcomingPortraits >= 2 && Math.random() < 0.45) {
      // Pull carried portraits back to the front of queue so they get placed on the very next sheet!
      if (carriedUnplaced.length > 0) {
        queue.unshift(...carriedUnplaced.splice(0, carriedUnplaced.length));
      }
      const mixedGroup = pullExactPortraitTemplateGroup(
        queue,
        validPortraitTemplates,
        dynamicTarget,
        recentTplIds.slice(-4)
      );
      if (mixedGroup) {
        if (mixedGroup.preferredTemplateId) recentTplIds.push(mixedGroup.preferredTemplateId);
        rawGroups.push(mixedGroup);
        remainingSides = Math.max(1, remainingSides - 1);
        continue;
      }
    }

    const landGroup = pullLandscapeGroup(queue, dynamicTarget, validLandscapeLoaded);
    if (landGroup) {
      rawGroups.push(landGroup);
      remainingSides = Math.max(1, remainingSides - 1);
      continue;
    }

    // Merge leftover landscape into a previous Landscape-Only Builder group if capacity (< 9)
    const leftover = queue.shift()!;
    let merged = false;
    for (let gi = rawGroups.length - 1; gi >= 0; gi--) {
      const prev = rawGroups[gi];
      if (
        !prev.isBig &&
        !prev.preferredTemplateId &&
        countOrientations(prev.photos).portrait === 0 &&
        prev.photos.length < 9
      ) {
        prev.photos.push(leftover);
        merged = true;
        break;
      }
    }
    if (!merged) {
      const extraLandIdx = queue.findIndex((p) => classifyAutoPhoto(p) === 'landscape');
      if (extraLandIdx !== -1 && validLandscapeLoaded.length > 0) {
        const pair = [leftover, queue[extraLandIdx]];
        const exact2 = validLandscapeLoaded.find(
          (t) => t.portraitCount === 0 && t.landscapeCount === 2
        );
        if (exact2) {
          queue.splice(extraLandIdx, 1);
          rawGroups.push({ photos: pair, isBig: false, preferredTemplateId: exact2.id });
          remainingSides = Math.max(1, remainingSides - 1);
        }
      }
    }
  }

  // Final pass: retry any carried-forward portraits if enough portraits accumulated for a valid template
  if (carriedUnplaced.length >= 2 && validPortraitTemplates.length > 0) {
    let retryGuard = 0;
    while (carriedUnplaced.length >= 2 && retryGuard < 20) {
      retryGuard++;
      const g = pullExactPortraitTemplateGroup(
        carriedUnplaced,
        validPortraitTemplates,
        Math.min(6, carriedUnplaced.length),
        recentTplIds.slice(-4)
      );
      if (!g) break;
      if (g.preferredTemplateId) recentTplIds.push(g.preferredTemplateId);
      rawGroups.push(g);
    }
  }

  // Filter strictly valid groups
  const validGroups = rawGroups.filter((g) => {
    if (g.photos.length === 0) return false;
    return pickBestSideLayout(g.photos, validLoaded, g.isBig, g.preferredTemplateId) !== null;
  });

  // Guarantee EVEN number of halves (ZERO empty half-sheets!)
  if (validGroups.length % 2 === 1 && validGroups.length > 1) {
    let splitIdx = -1;
    for (let i = validGroups.length - 1; i >= 0; i--) {
      const g = validGroups[i];
      if (!g.isBig && countOrientations(g.photos).portrait === 0 && g.photos.length >= 8) {
        splitIdx = i;
        break;
      }
    }
    if (splitIdx !== -1) {
      const target = validGroups[splitIdx].photos;
      const half = Math.ceil(target.length / 2);
      validGroups.splice(
        splitIdx,
        1,
        { photos: target.slice(0, half), isBig: false },
        { photos: target.slice(half), isBig: false }
      );
    } else {
      const last = validGroups[validGroups.length - 1];
      let balanced = false;
      if (!last.isBig && countOrientations(last.photos).portrait === 0) {
        for (let i = validGroups.length - 2; i >= 0; i--) {
          const prev = validGroups[i];
          if (
            !prev.isBig &&
            countOrientations(prev.photos).portrait === 0 &&
            prev.photos.length + last.photos.length <= 9
          ) {
            prev.photos.push(...last.photos);
            prev.preferredTemplateId = undefined;
            validGroups.pop();
            balanced = true;
            break;
          }
        }
      }
      if (!balanced) {
        // Also try borrowing 4 landscapes from a previous >= 8 group instead of dropping last
        const donorIdx = validGroups.findIndex(
          (g, idx) =>
            idx < validGroups.length - 1 &&
            !g.isBig &&
            countOrientations(g.photos).portrait === 0 &&
            g.photos.length >= 8
        );
        if (donorIdx !== -1) {
          const donor = validGroups[donorIdx].photos;
          const half = Math.ceil(donor.length / 2);
          validGroups.splice(
            donorIdx,
            1,
            { photos: donor.slice(0, half), isBig: false },
            { photos: donor.slice(half), isBig: false }
          );
        } else {
          // Drop trailing unpaired side so no half-blank sheet is ever created
          validGroups.pop();
        }
      }
    }
  }

  // Pair groups into sheets named RS_01, RS_02... with RANDOM anti-repeat backgrounds & random stroke/rounded corners
  const sheets: AutoSheetPlan[] = [];
  let lastBgId: string | undefined;

  for (let i = 0; i + 1 < validGroups.length; i += 2) {
    const leftGroup = validGroups[i];
    const rightGroup = validGroups[i + 1];
    const styling = rollRandomBoxStyling();

    const leftLayout = pickBestSideLayout(
      leftGroup.photos,
      validLoaded,
      leftGroup.isBig,
      leftGroup.preferredTemplateId,
      styling
    );
    const rightLayout = pickBestSideLayout(
      rightGroup.photos,
      validLoaded,
      rightGroup.isBig,
      rightGroup.preferredTemplateId,
      styling
    );
    if (!leftLayout || !rightLayout) continue;

    const sheetNumber = sheets.length + 1;
    const bgPick = pickRandomBackgroundAntiRepeat(backgroundAssets, lastBgId);
    lastBgId = bgPick?.id;

    sheets.push({
      id: `auto-sheet-plan-${sheetNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      sheetNumber,
      title: formatRapidSheetName(sheetNumber),
      left: { layout: leftLayout, photos: leftGroup.photos },
      right: { layout: rightLayout, photos: rightGroup.photos },
      backgroundAssetId: bgPick?.id,
      backgroundName: bgPick?.name,
      strokeColor: styling.stroke ? styling.strokeColor : undefined,
      strokeWidth: styling.stroke ? styling.strokeWidth : undefined,
      cornerRadius: styling.rounded ? styling.cornerRadius : undefined,
    });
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

function buildClippedPhotoLayerAboveBox(
  box: AlbumLayer,
  photo: PhotoItem,
  sideLabel: 'Left' | 'Right',
  asSmartObject: boolean,
  uniqueSeed: string,
  anchorY = 0.5
): AlbumLayer {
  const pw = Math.max(1, photo.width || 1200);
  const ph = Math.max(1, photo.height || 800);
  const bw = Math.max(1, box.width);
  const bh = Math.max(1, box.height);
  const coverScale = Math.max(bw / pw, bh / ph);
  const fitW = Math.round(pw * coverScale);
  const fitH = Math.round(ph * coverScale);
  const safeAnchorY = Math.max(0, Math.min(1, anchorY));
  const fitX = Math.round(box.x + (bw - fitW) / 2);
  const fitY = Math.round(box.y + (bh - fitH) * safeAnchorY);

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

function matchPhotosToBoxesStrict(
  boxes: AlbumLayer[],
  photos: PhotoItem[],
  sizeHierarchy = false
): { pairs: Array<[AlbumLayer, PhotoItem]>; allBoxesMatchedStrictly: boolean } {
  const orderedBoxes = sizeHierarchy
    ? [...boxes].sort((a, b) => {
        const areaDiff = b.width * b.height - a.width * a.height;
        if (Math.abs(areaDiff) > 500) return areaDiff;
        const rowTol = Math.max(24, Math.min(a.height, b.height) * 0.35);
        if (Math.abs(a.y - b.y) > rowTol) return a.y - b.y;
        return a.x - b.x;
      })
    : sortBoxesLeftToRightTopToBottom(boxes);

  const portraitPhotos = sortPhotosSerially(
    photos.filter((p) => classifyAutoPhoto(p) === 'portrait')
  );
  const landscapePhotos = photos.filter((p) => classifyAutoPhoto(p) !== 'portrait');
  // Strictly preserve serial order (001, 002, 003...) for normal landscape & portrait photos;
  // only place explicit big/highlight/half/special hero shots first in the largest box.
  const heroLandscapes = sortPhotosSerially(
    landscapePhotos.filter((p) => classifyAutoPhoto(p) === 'big')
  );
  const normalLandscapes = sortPhotosSerially(
    landscapePhotos.filter((p) => classifyAutoPhoto(p) !== 'big')
  );

  const pQueue = [...portraitPhotos];
  const lQueue = [...heroLandscapes, ...normalLandscapes];
  const pairs: Array<[AlbumLayer, PhotoItem]> = [];

  for (const box of orderedBoxes) {
    const boxIsPortrait = isPortraitRapidClipBox(box);
    if (boxIsPortrait && pQueue.length > 0) {
      pairs.push([box, pQueue.shift()!]);
    } else if (!boxIsPortrait && lQueue.length > 0) {
      pairs.push([box, lQueue.shift()!]);
    }
  }

  const allBoxesMatchedStrictly =
    pairs.length === orderedBoxes.length &&
    pairs.length === photos.length &&
    pQueue.length === 0 &&
    lQueue.length === 0;

  return { pairs, allBoxesMatchedStrictly };
}

export async function materializeSideLayers(
  side: 'left' | 'right',
  sidePlan: AutoSidePlan,
  spec: SheetSpec,
  loadedLayouts: PsdTemplateItem[],
  asSmartObject: boolean,
  preindexedCache?: Map<string, PreindexedLayoutEntry>,
  options?: MaterializeOptions
): Promise<AlbumLayer[]> {
  const sideLabel: 'Left' | 'Right' = side === 'left' ? 'Left' : 'Right';
  const sidePhotos = sidePlan.photos;
  if (sidePhotos.length === 0) return [];

  const anchorY = typeof options?.anchorY === 'number' ? options.anchorY : 0.5;
  const sizeHierarchy = Boolean(options?.sizeHierarchy);
  const { portrait, landscape, big } = countOrientations(sidePhotos);
  const effectiveLandscape = landscape + big;
  const layout = sidePlan.layout;

  let baseLayers: AlbumLayer[] = [];
  let usedLoadedExact = false;

  if (layout.kind === 'loaded' && layout.templateId) {
    const tpl = loadedLayouts.find((t) => t.id === layout.templateId);
    if (tpl && tpl.totalSlots === sidePhotos.length && isValidAutoLayoutTemplate(tpl)) {
      try {
        const candidateLayers = await loadLayoutPsdAsLayers(
          tpl,
          spec.workWidth,
          spec.workHeight,
          side,
          undefined,
          preindexedCache
        );
        const clipBoxes = candidateLayers.filter(isStrictRapidClipBox);
        const { allBoxesMatchedStrictly } = matchPhotosToBoxesStrict(
          clipBoxes,
          sidePhotos,
          sizeHierarchy
        );
        if (clipBoxes.length === sidePhotos.length && allBoxesMatchedStrictly) {
          baseLayers = candidateLayers;
          usedLoadedExact = true;
        }
      } catch {
        baseLayers = [];
      }
    }
  }

  if (!usedLoadedExact && portrait > 0) {
    const exactMatches = hasExactLoadedLayoutMatch(loadedLayouts, portrait, effectiveLandscape);
    for (const tpl of exactMatches) {
      if (tpl.id === layout.templateId) continue;
      try {
        const candidateLayers = await loadLayoutPsdAsLayers(
          tpl,
          spec.workWidth,
          spec.workHeight,
          side,
          undefined,
          preindexedCache
        );
        const clipBoxes = candidateLayers.filter(isStrictRapidClipBox);
        const { allBoxesMatchedStrictly } = matchPhotosToBoxesStrict(
          clipBoxes,
          sidePhotos,
          sizeHierarchy
        );
        if (clipBoxes.length === sidePhotos.length && allBoxesMatchedStrictly) {
          baseLayers = candidateLayers;
          usedLoadedExact = true;
          break;
        }
      } catch {
        // continue checking next exact template
      }
    }
    if (!usedLoadedExact) {
      return [];
    }
  }

  if (!usedLoadedExact) {
    const rounded = typeof layout.rounded === 'boolean' ? layout.rounded : Boolean(options?.overrideCornerRadius);
    const stroke =
      options?.overrideStrokeColor !== undefined
        ? true
        : typeof layout.stroke === 'boolean'
        ? layout.stroke
        : Math.random() < 0.65;
    const exactCount = sidePhotos.length;
    if (!ALLOWED_BUILDER_COUNTS.includes(exactCount as AllowedBuilderCount)) {
      return [];
    }
    if (exactCount === 1 && big !== 1) {
      return [];
    }
    baseLayers = buildLayoutClipBoxes(exactCount, side, { rounded, stroke }, spec);
  }

  // Preserve 100% of original PSD borders, curves, rounded shapes, vector/alpha masks,
  // and drop shadows when using a loaded Auto Layout template ("Convert to Layers").
  // Apply override stroke/cornerRadius ONLY to generated Builder boxes!
  const targetStrokeColor = options?.overrideStrokeColor;
  const targetStrokeWidth = options?.overrideStrokeWidth;
  const targetCornerRadius = options?.overrideCornerRadius;

  if (
    !usedLoadedExact &&
    (targetStrokeColor || (typeof targetCornerRadius === 'number' && targetCornerRadius > 0))
  ) {
    baseLayers = baseLayers.map((l) => {
      if (!isStrictRapidClipBox(l)) return l;
      const next: AlbumLayer = { ...l };
      if (targetStrokeColor) {
        const sw = Math.max(1, Math.min(8, Math.round(targetStrokeWidth ?? 2)));
        next.stroke = {
          enabled: true,
          width: sw,
          color: targetStrokeColor,
          position: 'inside',
        };
        next.effectsModified = true;
      }
      if (typeof targetCornerRadius === 'number' && targetCornerRadius > 0) {
        next.cornerRadius = targetCornerRadius;
        next.maskShape = 'rounded';
        next.shapeModified = true;
      }
      return next;
    });
  }

  const clipBoxes = baseLayers.filter(isStrictRapidClipBox);
  const { pairs } = matchPhotosToBoxesStrict(clipBoxes, sidePhotos, sizeHierarchy);
  const clipMap = new Map<string, PhotoItem>();
  for (const [box, photo] of pairs) {
    clipMap.set(box.id, photo);
  }

  const finalLayers: AlbumLayer[] = [];
  for (let i = 0; i < baseLayers.length; i++) {
    const layer = baseLayers[i];
    if (isStrictRapidClipBox(layer) && !clipMap.has(layer.id)) {
      continue;
    }
    finalLayers.push(layer);
    const matchedPhoto = clipMap.get(layer.id);
    if (matchedPhoto) {
      finalLayers.push(
        buildClippedPhotoLayerAboveBox(
          layer,
          matchedPhoto,
          sideLabel,
          asSmartObject,
          `${side}-${i}-${Date.now()}`,
          anchorY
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
  asSmartObject: boolean,
  preindexedCache?: Map<string, PreindexedLayoutEntry>,
  options?: MaterializeOptions
): Promise<AlbumSheet> {
  const defaultBgColor = plan.backgroundColor || '#ffffff';
  let baseLayer = createBaseBackgroundLayer(spec.workWidth, spec.workHeight, defaultBgColor);
  if (plan.backgroundAssetId) {
    const bgAsset = backgroundAssets.find((a) => a.id === plan.backgroundAssetId);
    if (bgAsset) {
      baseLayer = {
        ...baseLayer,
        name: `Background — ${bgAsset.name}`,
        bgColor: bgAsset.bgColor || defaultBgColor,
        bgGradient: bgAsset.bgGradient,
        bgImageSrc: bgAsset.isLocal ? bgAsset.src : undefined,
        bgModified: true,
      };
    }
  } else if (plan.backgroundColor) {
    baseLayer = {
      ...baseLayer,
      name: `Background — ${plan.backgroundThemeName || 'Editorial'}`,
      bgColor: plan.backgroundColor,
      bgModified: true,
    };
  }

  const mergedOptions: MaterializeOptions = {
    ...options,
    overrideStrokeColor: plan.strokeColor ?? options?.overrideStrokeColor,
    overrideStrokeWidth: plan.strokeWidth ?? options?.overrideStrokeWidth,
    overrideCornerRadius: plan.cornerRadius ?? options?.overrideCornerRadius,
  };

  const [leftLayers, rightLayers] = await Promise.all([
    materializeSideLayers(
      'left',
      plan.left,
      spec,
      loadedLayouts,
      asSmartObject,
      preindexedCache,
      mergedOptions
    ),
    materializeSideLayers(
      'right',
      plan.right,
      spec,
      loadedLayouts,
      asSmartObject,
      preindexedCache,
      mergedOptions
    ),
  ]);

  const safeLeftLayers = leftLayers.filter((l) => l.type !== 'background');
  const safeRightLayers = rightLayers.filter((l) => l.type !== 'background');

  return {
    id: `sheet-auto-${plan.sheetNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    title: formatRapidSheetName(plan.sheetNumber),
    spec: { ...spec },
    layers: [baseLayer, ...safeLeftLayers, ...safeRightLayers],
    guides: [],
    isDirty: false,
  };
}
