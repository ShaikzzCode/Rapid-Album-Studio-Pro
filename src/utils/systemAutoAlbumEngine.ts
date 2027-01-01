import { PhotoItem, PsdTemplateItem, StudioAsset } from '../types/album';
import {
  AutoSheetPlan,
  AutoSideLayoutOption,
  classifyAutoPhoto,
  formatRapidSheetName,
  makeBuilderOption,
  makeLoadedOption,
  pickRandomBackgroundAntiRepeat,
  rollRandomBoxStyling,
  sortPhotosSerially,
  type AllowedBuilderCount,
} from './autoAlbumPlanner';

export const SYSTEM_LOOKAHEAD_WINDOW = 18;
export const SYSTEM_ANTI_REPEAT_WINDOW = 4; // cooldown: currentSheetIndex - lastUsedSheetIndex >= 4
export const SYSTEM_HEAD_SAFE_ANCHOR_Y = 0.30;

/**
 * Exact default 45-item editable curated layout list for SettingsModal ("System Auto Album Curated Layouts").
 */
export const DEFAULT_SYSTEM_CURATED_LAYOUTS: string[] = [
  '2 boxes 1',
  '2 boxes 2',
  '3 boxes 4',
  '3 boxes 5(1)',
  '3 boxes 5(2)',
  '3 boxes 5',
  '3 boxes 6',
  '3 boxes 7',
  '3 boxes 8',
  '3 boxes 9',
  '3 boxes 10',
  '3 boxes 11',
  '3 boxes 12',
  '3 boxes 13',
  '3 boxes 14',
  "3 P's",
  '4 (2P+2L) M1',
  '4 (2P+2L) M2',
  '4 (2P+2L) M3',
  '4 boxes 6',
  '4 boxes 7(1)',
  '4 boxes 7(2)',
  '4 boxes 7(3)',
  '4 boxes 7(4)',
  '5 boxes 4(1)',
  '5 boxes 4(2)',
  '5 boxes 4(3)',
  '5 boxes 4(4)',
  '5 boxes 4(5)',
  '7 boxes 4',
  '7 boxes 5',
  '8 boxes 2',
  '8 boxes 3(1)',
  '8 boxes 3(2)',
  '8 boxes 3(3)',
  '8 boxes 3(4)',
  '8 boxes 3',
  'PSD FRAME (0)',
  'PSD FRAME (1)',
  'PSD FRAME (2)',
  'PSD FRAME (3)',
  'PSD FRAME (4)',
  'PSD FRAME (5)',
  'PSD FRAME (6)',
  'PSD FRAME (7)',
];

/**
 * Lowercased curated stem pool kept for backward compatibility.
 */
export const CURATED_PORTRAIT_MIXED_NAMES: string[] = DEFAULT_SYSTEM_CURATED_LAYOUTS.map((n) =>
  n.trim().toLowerCase()
);

// Exact allowed Left/Right splits per target total sheet photo count
export const ALLOWED_SHEET_SPLITS: Array<{ total: number; left: number; right: number }> = [
  { total: 8, left: 4, right: 4 },
  { total: 9, left: 5, right: 4 },
  { total: 9, left: 4, right: 5 },
  { total: 10, left: 5, right: 5 },
  { total: 11, left: 5, right: 6 },
  { total: 11, left: 6, right: 5 },
  { total: 11, left: 4, right: 7 },
  { total: 12, left: 6, right: 6 },
  { total: 12, left: 5, right: 7 },
  { total: 12, left: 4, right: 8 },
  { total: 13, left: 6, right: 7 },
  { total: 13, left: 7, right: 6 },
  { total: 14, left: 7, right: 7 },
  { total: 14, left: 6, right: 8 },
  { total: 14, left: 8, right: 6 },
  { total: 14, left: 5, right: 9 },
  { total: 14, left: 9, right: 5 },
  { total: 18, left: 9, right: 9 }, // Strictly guarded by <= 3 persons/faces check!
];

const CROWD_FILENAME_RE = /(group|stage|family|crowd|baraat|reception[_\s-]?group|all[_\s-]?family|team)/i;

export interface EditorialThemePreset {
  id: string;
  name: string;
  bgColor: string;
  strokeColor: string;
  strokeWidth: number;
  swatchText: string;
}

export const EDITORIAL_THEMES: EditorialThemePreset[] = [
  {
    id: 'warm-ivory',
    name: 'Warm Ivory',
    bgColor: '#F6F1E7',
    strokeColor: '#C9A96E',
    strokeWidth: 2,
    swatchText: 'Ivory + Gold 2px',
  },
  {
    id: 'muted-champagne',
    name: 'Muted Champagne',
    bgColor: '#EAE0D0',
    strokeColor: '#FFFFFF',
    strokeWidth: 3,
    swatchText: 'Champagne + White 3px',
  },
  {
    id: 'classic-charcoal',
    name: 'Classic Charcoal',
    bgColor: '#1E1D1B',
    strokeColor: '#D4AF6A',
    strokeWidth: 2,
    swatchText: 'Charcoal + Gold 2px',
  },
  {
    id: 'deep-maroon',
    name: 'Deep Maroon',
    bgColor: '#3E161C',
    strokeColor: '#DFBF82',
    strokeWidth: 2,
    swatchText: 'Maroon + Gold 2px',
  },
];

export interface IndexedSystemTemplate {
  key: string;
  kind: 'loaded' | 'builder';
  portraitCount: number;
  landscapeCount: number;
  totalSlots: number;
  isHeroSingle: boolean;
  isCurated: boolean;
  label: string;
  template?: PsdTemplateItem;
  builderCount?: AllowedBuilderCount;
}

export interface SystemTemplateIndexResult {
  all: IndexedSystemTemplate[];
  loadedValid: IndexedSystemTemplate[];
  curatedLoaded: IndexedSystemTemplate[];
  portraitCapable: IndexedSystemTemplate[];
  landscapeOnly: IndexedSystemTemplate[];
  skippedCount: number;
}

function normalizeTemplateStem(name: string): string {
  return name.replace(/\.psd$/i, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildNormalizedCuratedList(curatedLayoutNames?: string[]): string[] {
  const source =
    Array.isArray(curatedLayoutNames) && curatedLayoutNames.length > 0
      ? curatedLayoutNames
      : DEFAULT_SYSTEM_CURATED_LAYOUTS;
  return source
    .map((s) => normalizeTemplateStem(String(s || '')))
    .filter(Boolean);
}

function isCuratedTemplateName(name: string, normalizedList: string[]): boolean {
  const stem = normalizeTemplateStem(name);
  return normalizedList.some((c) => stem === c || stem.includes(c));
}

/**
 * STAGE 1: Pre-index all loaded Auto Layouts PSD templates once.
 * Detects exact (RAPID_CLIP_BOX_V count, RAPID_CLIP_BOX count) and prioritizes the editable curated pool.
 * Rejects/skips ANY loaded PSD with P === 1 or (P === 0 && (L === 2 || L === 3)).
 */
export function indexSystemTemplates(
  loadedLayouts: PsdTemplateItem[],
  curatedLayoutNames?: string[]
): SystemTemplateIndexResult {
  const curatedList = buildNormalizedCuratedList(curatedLayoutNames);
  const loadedValid: IndexedSystemTemplate[] = [];
  let skippedCount = 0;

  for (const tpl of loadedLayouts) {
    if (!tpl || tpl.totalSlots <= 0) {
      skippedCount++;
      continue;
    }
    const p = Math.max(0, tpl.portraitCount);
    const l = Math.max(0, tpl.landscapeCount);
    if (p + l !== tpl.totalSlots) {
      skippedCount++;
      continue;
    }
    if (p === 1) {
      skippedCount++;
      continue;
    }
    if (p === 0 && (l === 2 || l === 3)) {
      skippedCount++;
      continue;
    }

    loadedValid.push({
      key: `loaded-${tpl.id}`,
      kind: 'loaded',
      portraitCount: p,
      landscapeCount: l,
      totalSlots: tpl.totalSlots,
      isHeroSingle: p === 0 && l === 1,
      isCurated: isCuratedTemplateName(tpl.name, curatedList),
      label: `${tpl.name.replace(/\.psd$/i, '')} (${p}P/${l}L)`,
      template: tpl,
    });
  }

  const builderCounts: AllowedBuilderCount[] = [1, 4, 5, 6, 7, 8, 9];
  const builderEntries: IndexedSystemTemplate[] = builderCounts.map((count) => ({
    key: `builder-${count}`,
    kind: 'builder',
    portraitCount: 0,
    landscapeCount: count,
    totalSlots: count,
    isHeroSingle: count === 1,
    isCurated: false,
    label: count === 1 ? 'Builder 1 (Hero Landscape)' : `Builder ${count} (Landscape)`,
    builderCount: count,
  }));

  const all = [...loadedValid, ...builderEntries];
  const curatedLoaded = loadedValid.filter((t) => t.isCurated);
  const portraitCapable = loadedValid.filter((t) => t.portraitCount >= 2);
  const landscapeOnly = all.filter((t) => t.portraitCount === 0);

  return {
    all,
    loadedValid,
    curatedLoaded,
    portraitCapable,
    landscapeOnly,
    skippedCount,
  };
}

/**
 * Lightweight person-count heuristic for the 18-photo (9+9) guard:
 * Returns TRUE if every photo in the candidate list looks like <= 3 people (safe for 9+9).
 */
export function isPhotoSafeForNineGrid(
  photo: PhotoItem,
  personCountCache?: Map<string, number>
): boolean {
  if (CROWD_FILENAME_RE.test(photo.name)) return false;
  const cached = personCountCache?.get(photo.id);
  if (typeof cached === 'number' && cached > 3) return false;
  return true;
}

/**
 * Optional async fast pre-scan using browser FaceDetector API (or lightweight skin-cluster heuristic
 * on tiny canvases) so 18-photo (9+9) sheets never pack group/crowd shots into tiny boxes.
 */
export async function estimatePersonCountsForPhotos(
  photos: PhotoItem[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const FaceDetectorCtor = (
    window as unknown as {
      FaceDetector?: new (opts?: { maxDetectedFaces?: number; fastMode?: boolean }) => {
        detect: (img: HTMLImageElement | HTMLCanvasElement) => Promise<unknown[]>;
      };
    }
  ).FaceDetector;
  const detector = FaceDetectorCtor ? new FaceDetectorCtor({ maxDetectedFaces: 10, fastMode: true }) : null;

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 64;
  sampleCanvas.height = 48;
  const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  try {
    const slice = photos.filter((p) => !CROWD_FILENAME_RE.test(p.name)).slice(0, 80);
    for (const p of slice) {
      const src = p.thumbnailSrc || p.src;
      if (!src) continue;
      const img = new Image();
      img.decoding = 'async';
      const loaded = await new Promise<boolean>((resolve) => {
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = src;
      });
      if (!loaded) continue;

      if (detector) {
        try {
          const faces = await detector.detect(img);
          counts.set(p.id, Array.isArray(faces) ? faces.length : 1);
          continue;
        } catch {
          // fall through to heuristic
        }
      }

      if (sCtx) {
        sCtx.clearRect(0, 0, 64, 48);
        sCtx.drawImage(img, 0, 0, 64, 48);
        const data = sCtx.getImageData(0, 0, 64, 48).data;
        const colHits = new Uint8Array(16);
        for (let y = 4; y < 32; y += 2) {
          for (let x = 0; x < 64; x += 2) {
            const idx = (y * 64 + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const isSkin =
              r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15;
            if (isSkin) colHits[Math.floor(x / 4)]++;
          }
        }
        let peaks = 0;
        let inPeak = false;
        for (let c = 0; c < 16; c++) {
          if (colHits[c] >= 5 && !inPeak) {
            peaks++;
            inPeak = true;
          } else if (colHits[c] < 3) {
            inPeak = false;
          }
        }
        counts.set(p.id, peaks);
      }
    }
  } finally {
    sampleCanvas.width = 0;
    sampleCanvas.height = 0;
  }
  return counts;
}

function toSideLayoutOption(
  entry: IndexedSystemTemplate,
  styling: { rounded: boolean; cornerRadius: number; stroke: boolean }
): AutoSideLayoutOption {
  if (entry.kind === 'loaded' && entry.template) {
    return makeLoadedOption(entry.template);
  }
  return makeBuilderOption(entry.builderCount ?? 4, {
    rounded: styling.rounded,
    cornerRadius: styling.cornerRadius,
    stroke: styling.stroke,
  });
}

/**
 * Estimates optimal sheet count targeting ~10–12 photos/sheet across the exact split rules.
 */
export function suggestOptimalSheetCount(
  photos: PhotoItem[],
  index: SystemTemplateIndexResult
): number {
  if (photos.length === 0) return 10;
  let bigCount = 0;
  let portraitCount = 0;
  let landscapeCount = 0;
  for (const p of photos) {
    const tag = classifyAutoPhoto(p);
    if (tag === 'big') bigCount++;
    else if (tag === 'portrait') portraitCount++;
    else landscapeCount++;
  }

  const placeableNormal =
    index.portraitCapable.length > 0 ? portraitCount + landscapeCount : landscapeCount;
  const normalSheets = Math.ceil(placeableNormal / 11);
  const bigSheets = Math.ceil(bigCount * 0.6);
  return Math.max(
    1,
    Math.min(200, Math.max(normalSheets, 1) + (bigCount > 0 ? Math.max(0, Math.ceil(bigSheets / 2)) : 0))
  );
}

/**
 * Fisher-Yates shuffle returning a new randomized array.
 */
function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Non-repeating background deck: pops every background once before reshuffling.
 */
class BackgroundDeck {
  private pool: StudioAsset[];
  private deck: StudioAsset[] = [];
  private lastId: string | undefined;

  constructor(pool: StudioAsset[]) {
    this.pool = [...pool];
    this.refill();
  }

  private refill() {
    if (this.pool.length === 0) {
      this.deck = [];
      return;
    }
    const shuffled = fisherYatesShuffle(this.pool);
    // Avoid immediate back-to-back repeat across deck boundary
    if (shuffled.length > 1 && this.lastId && shuffled[shuffled.length - 1].id === this.lastId) {
      [shuffled[0], shuffled[shuffled.length - 1]] = [shuffled[shuffled.length - 1], shuffled[0]];
    }
    this.deck = shuffled;
  }

  next(): StudioAsset | null {
    if (this.pool.length === 0) return null;
    if (this.deck.length === 0) this.refill();
    const picked = this.deck.pop() || null;
    if (picked) this.lastId = picked.id;
    return picked;
  }
}

interface LayoutUsageTracker {
  usageCount: Map<string, number>;
  lastUsedSheetIndex: Map<string, number>;
}

function createUsageTracker(): LayoutUsageTracker {
  return {
    usageCount: new Map<string, number>(),
    lastUsedSheetIndex: new Map<string, number>(),
  };
}

function recordLayoutUsage(tracker: LayoutUsageTracker, key: string, sheetIndex: number) {
  tracker.usageCount.set(key, (tracker.usageCount.get(key) || 0) + 1);
  tracker.lastUsedSheetIndex.set(key, sheetIndex);
}

/**
 * Selects the best matching template using strict (usageCount ascending, cooldown >= 4 sheets).
 */
function rankAndSelectTemplate(
  candidates: IndexedSystemTemplate[],
  tracker: LayoutUsageTracker,
  sheetIndex: number,
  preferPortraitCurated: boolean
): IndexedSystemTemplate {
  if (candidates.length === 1) return candidates[0];

  const cooldownEligible = candidates.filter((tpl) => {
    const last = tracker.lastUsedSheetIndex.get(tpl.key);
    return last === undefined || sheetIndex - last >= SYSTEM_ANTI_REPEAT_WINDOW;
  });

  const pool = cooldownEligible.length > 0 ? cooldownEligible : candidates;

  const scored = pool.map((tpl) => {
    const uses = tracker.usageCount.get(tpl.key) || 0;
    const last = tracker.lastUsedSheetIndex.get(tpl.key);
    const gap = last === undefined ? 9999 : sheetIndex - last;
    const curatedBonus = preferPortraitCurated && tpl.portraitCount > 0 && tpl.isCurated ? -0.45 : tpl.kind === 'loaded' ? -0.15 : 0;
    return {
      tpl,
      uses,
      gap,
      curatedBonus,
      tieBreak: Math.random(),
    };
  });

  scored.sort((a, b) => {
    // 1. Lowest usage count first (strict minimal-repeat rule)
    if (a.uses !== b.uses) return a.uses - b.uses;
    // 2. Prefer curated Auto Layouts for portrait/mixed sides
    if (Math.abs(a.curatedBonus - b.curatedBonus) > 0.05) return a.curatedBonus - b.curatedBonus;
    // 3. Longest cooldown gap
    if (a.gap !== b.gap) return b.gap - a.gap;
    // 4. Random tie-break among equally fresh options
    return a.tieBreak - b.tieBreak;
  });

  const bestUses = scored[0].uses;
  const bestGroup = scored.filter((s) => s.uses === bestUses && Math.abs(s.curatedBonus - scored[0].curatedBonus) <= 0.1);
  return bestGroup[Math.floor(Math.random() * Math.min(3, bestGroup.length))].tpl;
}

function pickSideTemplateForExactCount(
  queue: PhotoItem[],
  targetSlots: number,
  index: SystemTemplateIndexResult,
  tracker: LayoutUsageTracker,
  sheetIndex: number,
  excludeKeys?: Set<string>,
  personCountCache?: Map<string, number>,
  allowHero = false
): { entry: IndexedSystemTemplate; pulled: PhotoItem[] } | null {
  if (queue.length < targetSlots || targetSlots <= 0) return null;

  const isNineBox = targetSlots === 9;
  const windowSize = Math.min(queue.length, Math.max(SYSTEM_LOOKAHEAD_WINDOW, targetSlots + 10));
  const portIndices: number[] = [];
  const landIndices: number[] = [];

  for (let i = 0; i < windowSize; i++) {
    const p = queue[i];
    const tag = classifyAutoPhoto(p);
    if (tag === 'big' && !(allowHero && targetSlots === 1)) continue;
    if (isNineBox && !isPhotoSafeForNineGrid(p, personCountCache)) continue;
    if (tag === 'portrait') portIndices.push(i);
    else landIndices.push(i);
  }

  let exactCandidates = index.all.filter((tpl) => {
    if (!allowHero && tpl.isHeroSingle) return false;
    if (tpl.totalSlots !== targetSlots) return false;
    if (excludeKeys && excludeKeys.has(tpl.key)) return false;
    return portIndices.length >= tpl.portraitCount && landIndices.length >= tpl.landscapeCount;
  });

  // If 9-box guard filtered too tightly, retry without excluding keys
  if (exactCandidates.length === 0 && excludeKeys && excludeKeys.size > 0) {
    exactCandidates = index.all.filter((tpl) => {
      if (!allowHero && tpl.isHeroSingle) return false;
      if (tpl.totalSlots !== targetSlots) return false;
      return portIndices.length >= tpl.portraitCount && landIndices.length >= tpl.landscapeCount;
    });
  }

  if (exactCandidates.length === 0) return null;

  const frontIsPortrait = classifyAutoPhoto(queue[0]) === 'portrait';
  const chosen = rankAndSelectTemplate(exactCandidates, tracker, sheetIndex, frontIsPortrait);

  const pickedIdx = new Set<number>();
  for (let k = 0; k < chosen.portraitCount; k++) pickedIdx.add(portIndices[k]);
  for (let k = 0; k < chosen.landscapeCount; k++) pickedIdx.add(landIndices[k]);

  const orderedDesc = Array.from(pickedIdx).sort((a, b) => b - a);
  const pulled: PhotoItem[] = [];
  for (const idx of orderedDesc) {
    pulled.push(queue.splice(idx, 1)[0]);
  }
  pulled.reverse();

  return { entry: chosen, pulled };
}

function getHeroPick(
  queue: PhotoItem[],
  index: SystemTemplateIndexResult,
  tracker: LayoutUsageTracker,
  sheetIndex: number
): { entry: IndexedSystemTemplate; pulled: PhotoItem[] } | null {
  const bigIdx = queue.findIndex((p) => classifyAutoPhoto(p) === 'big');
  if (bigIdx === -1) return null;
  const heroCandidates = index.landscapeOnly.filter((t) => t.isHeroSingle);
  if (heroCandidates.length === 0) return null;
  const chosen = rankAndSelectTemplate(heroCandidates, tracker, sheetIndex, false);
  return { entry: chosen, pulled: [queue.splice(bigIdx, 1)[0]] };
}

function findBestLayoutForCounts(
  portrait: number,
  landscape: number,
  index: SystemTemplateIndexResult,
  tracker: LayoutUsageTracker,
  sheetIndex: number,
  excludeKey?: string
): IndexedSystemTemplate | null {
  const exact = index.all.filter(
    (t) =>
      t.portraitCount === portrait &&
      t.landscapeCount === landscape &&
      (!excludeKey || t.key !== excludeKey)
  );
  if (exact.length > 0) {
    return rankAndSelectTemplate(exact, tracker, sheetIndex, portrait > 0);
  }
  const exactAny = index.all.filter(
    (t) => t.portraitCount === portrait && t.landscapeCount === landscape
  );
  if (exactAny.length > 0) {
    return rankAndSelectTemplate(exactAny, tracker, sheetIndex, portrait > 0);
  }
  return null;
}

/**
 * Fallback helper: picks a fresh valid half directly from the full source pool (controlled reuse)
 * ONLY when remaining unused photos are exhausted before reaching the exact requested sheet count N.
 */
function buildControlledReuseHalf(
  allPhotos: PhotoItem[],
  targetSlots: number,
  index: SystemTemplateIndexResult,
  tracker: LayoutUsageTracker,
  sheetIndex: number,
  excludeKeys?: Set<string>,
  seedOffset = 0
): { entry: IndexedSystemTemplate; pulled: PhotoItem[] } | null {
  const normals = allPhotos.filter((p) => classifyAutoPhoto(p) !== 'big');
  const pool = normals.length > 0 ? normals : allPhotos;
  if (pool.length === 0) return null;

  const rotated = [...pool.slice(seedOffset % pool.length), ...pool.slice(0, seedOffset % pool.length)];
  const ports = rotated.filter((p) => classifyAutoPhoto(p) === 'portrait');
  const lands = rotated.filter((p) => classifyAutoPhoto(p) !== 'portrait');

  const candidates = index.all.filter((tpl) => {
    if (tpl.totalSlots !== targetSlots || tpl.totalSlots <= 0) return false;
    if (excludeKeys && excludeKeys.has(tpl.key)) return false;
    return ports.length >= tpl.portraitCount && lands.length >= tpl.landscapeCount;
  });

  if (candidates.length === 0) return null;
  const chosen = rankAndSelectTemplate(candidates, tracker, sheetIndex, ports.length > 0);
  const pulled: PhotoItem[] = [
    ...ports.slice(0, chosen.portraitCount),
    ...lands.slice(0, chosen.landscapeCount),
  ];
  return { entry: chosen, pulled };
}

/**
 * Builds a System Auto Album plan obeying:
 * - ZERO repeating images globally across the entire album plan (assignedPhotoIds Set)
 * - Strict orientation matching (Portrait -> RAPID_CLIP_BOX_V, Landscape -> RAPID_CLIP_BOX)
 * - Serial order progression for normal landscapes & portraits
 * - Valid splits 8, 9, 10, 11, 12, 13, 14, 18 (with <= 3 persons guard on 18 / 9+9)
 * - Usage-count + cooldown (>= 4 sheets) minimal-repeat template queue
 * - Non-repeating Fisher-Yates background deck
 */
export function buildSystemAlbumPlan(params: {
  photos: PhotoItem[];
  sheetCount: number;
  loadedLayouts: PsdTemplateItem[];
  backgroundAssets: StudioAsset[];
  editorialTheme: EditorialThemePreset;
  personCountCache?: Map<string, number>;
  curatedLayoutNames?: string[];
}): { plans: AutoSheetPlan[]; unplacedCount: number; skippedTemplates: number } {
  const safeSheetCount = Math.max(1, Math.min(200, Math.round(params.sheetCount) || 1));
  const index = indexSystemTemplates(params.loadedLayouts, params.curatedLayoutNames);
  // Deduplicate incoming photos strictly by id while keeping serial order
  const seenInputIds = new Set<string>();
  const sourcePhotos = sortPhotosSerially(params.photos).filter((p) => {
    if (!p?.id || seenInputIds.has(p.id)) return false;
    seenInputIds.add(p.id);
    return true;
  });
  const queue = [...sourcePhotos];
  const assignedPhotoIds = new Set<string>();
  const { personCountCache } = params;

  const plans: AutoSheetPlan[] = [];
  const tracker = createUsageTracker();
  const bgDeck = new BackgroundDeck(params.backgroundAssets);

  const makeBgMeta = () => {
    const styling = rollRandomBoxStyling();
    const bgPick = bgDeck.next();
    return {
      styling,
      meta: bgPick
        ? {
            backgroundAssetId: bgPick.id,
            backgroundName: bgPick.name,
            backgroundColor: params.editorialTheme.bgColor,
            backgroundThemeName: params.editorialTheme.name,
            strokeColor: styling.stroke ? styling.strokeColor : params.editorialTheme.strokeColor,
            strokeWidth: styling.stroke ? styling.strokeWidth : params.editorialTheme.strokeWidth,
            cornerRadius: styling.rounded ? styling.cornerRadius : undefined,
          }
        : {
            backgroundName: params.editorialTheme.name,
            backgroundColor: params.editorialTheme.bgColor,
            backgroundThemeName: params.editorialTheme.name,
            strokeColor: styling.stroke ? styling.strokeColor : params.editorialTheme.strokeColor,
            strokeWidth: styling.stroke ? styling.strokeWidth : params.editorialTheme.strokeWidth,
            cornerRadius: styling.rounded ? styling.cornerRadius : undefined,
          },
    };
  };

  const commitSheetPick = (
    sheetNumber: number,
    leftPick: { entry: IndexedSystemTemplate; pulled: PhotoItem[] },
    rightPick: { entry: IndexedSystemTemplate; pulled: PhotoItem[] }
  ) => {
    // Strictly guarantee ZERO duplicate photo IDs across the whole album plan
    const uniqueLeft = leftPick.pulled.filter((p) => {
      if (assignedPhotoIds.has(p.id)) return false;
      assignedPhotoIds.add(p.id);
      return true;
    });
    const uniqueRight = rightPick.pulled.filter((p) => {
      if (assignedPhotoIds.has(p.id)) return false;
      assignedPhotoIds.add(p.id);
      return true;
    });
    if (uniqueLeft.length === 0 && uniqueRight.length === 0) return;

    recordLayoutUsage(tracker, leftPick.entry.key, sheetNumber);
    recordLayoutUsage(tracker, rightPick.entry.key, sheetNumber);

    const { styling, meta } = makeBgMeta();
    plans.push({
      id: `sys-sheet-plan-${sheetNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      sheetNumber,
      title: formatRapidSheetName(sheetNumber),
      left: { layout: toSideLayoutOption(leftPick.entry, styling), photos: uniqueLeft },
      right: { layout: toSideLayoutOption(rightPick.entry, styling), photos: uniqueRight },
      ...meta,
    });
  };

  if (sourcePhotos.length === 0) {
    return { plans: [], unplacedCount: 0, skippedTemplates: index.skippedCount };
  }

  // Primary pass: pull ONLY unique unassigned photos from queue (ZERO repeats allowed!)
  for (let s = 1; s <= safeSheetCount; s++) {
    if (queue.length === 0) break;
    const remainingSheets = Math.max(1, safeSheetCount - s + 1);
    const frontIsBig = queue.length > 0 && classifyAutoPhoto(queue[0]) === 'big';

    // Case A: Big / half / highlight / special photo takes a 1-box hero half + valid partner half
    if (frontIsBig && queue.length >= 2) {
      const heroPick = getHeroPick(queue, index, tracker, s);
      if (heroPick) {
        const idealPartner = Math.max(
          1,
          Math.min(9, Math.round((queue.length - 1) / remainingSheets) || 5)
        );
        const partnerCandidates = [idealPartner, 5, 6, 4, 7, 8, 9, 3, 2, 1].filter(
          (v, idx, arr) => v <= queue.length && arr.indexOf(v) === idx
        );
        let partnerPick: { entry: IndexedSystemTemplate; pulled: PhotoItem[] } | null = null;
        for (const pc of partnerCandidates) {
          partnerPick = pickSideTemplateForExactCount(
            queue,
            pc,
            index,
            tracker,
            s,
            new Set([heroPick.entry.key]),
            personCountCache,
            pc === 1
          );
          if (partnerPick) break;
        }
        if (partnerPick) {
          const heroOnLeft = s % 2 === 1;
          commitSheetPick(
            s,
            heroOnLeft ? heroPick : partnerPick,
            heroOnLeft ? partnerPick : heroPick
          );
          continue;
        } else {
          queue.unshift(...heroPick.pulled);
        }
      }
    }

    // Case B: Pick an exact allowed split from [8, 9, 10, 11, 12, 13, 14, 18]
    const idealTotal = Math.max(8, Math.min(18, Math.round(queue.length / remainingSheets)));
    const candidateSplits = ALLOWED_SHEET_SPLITS.filter((sp) => sp.total <= queue.length)
      .map((sp) => ({
        sp,
        score: Math.abs(sp.total - idealTotal) + Math.random() * 1.4,
      }))
      .sort((a, b) => a.score - b.score)
      .map((x) => x.sp);

    let placedSheet: {
      left: { entry: IndexedSystemTemplate; pulled: PhotoItem[] };
      right: { entry: IndexedSystemTemplate; pulled: PhotoItem[] };
    } | null = null;

    for (const sp of candidateSplits) {
      const snapshot = [...queue];
      const leftPick = pickSideTemplateForExactCount(
        queue,
        sp.left,
        index,
        tracker,
        s,
        undefined,
        personCountCache
      );
      if (!leftPick) {
        queue.length = 0;
        queue.push(...snapshot);
        continue;
      }

      const rightPick = pickSideTemplateForExactCount(
        queue,
        sp.right,
        index,
        tracker,
        s,
        new Set([leftPick.entry.key]),
        personCountCache
      );

      if (!rightPick) {
        queue.length = 0;
        queue.push(...snapshot);
        continue;
      }

      placedSheet = { left: leftPick, right: rightPick };
      break;
    }

    // Case C: Balanced smaller non-empty split when fewer than 8 photos remain (zero empty halves, ZERO duplicates!)
    if (!placedSheet && queue.length >= 2) {
      const targetEach = Math.max(1, Math.min(9, Math.floor(queue.length / Math.max(2, remainingSheets * 2))));
      const tryCounts = [targetEach, 7, 6, 5, 4, 3, 2, 1].filter(
        (v, idx, arr) => v >= 1 && v <= 9 && arr.indexOf(v) === idx
      );
      for (const lc of tryCounts) {
        if (queue.length < lc + 1) continue;
        const snapshot = [...queue];
        const lp = pickSideTemplateForExactCount(
          queue,
          lc,
          index,
          tracker,
          s,
          undefined,
          personCountCache,
          lc === 1
        );
        if (!lp) {
          queue.length = 0;
          queue.push(...snapshot);
          continue;
        }
        let rp: { entry: IndexedSystemTemplate; pulled: PhotoItem[] } | null = null;
        for (const rc of tryCounts) {
          if (queue.length < rc) continue;
          rp = pickSideTemplateForExactCount(
            queue,
            rc,
            index,
            tracker,
            s,
            new Set([lp.entry.key]),
            personCountCache,
            rc === 1
          );
          if (rp) break;
        }
        if (rp) {
          placedSheet = { left: lp, right: rp };
          break;
        }
        queue.length = 0;
        queue.push(...snapshot);
      }
    }

    // Never duplicate already-placed photos — if the unique queue is exhausted, stop cleanly!
    if (!placedSheet) {
      if (queue.length === 1) break;
      continue;
    }

    commitSheetPick(plans.length + 1, placedSheet.left, placedSheet.right);
  }

  // SECOND PASS: Guarantee unplaced unique photos are placed onto least-crowded sheet halves
  // that have an exact matching (P, L) template — strictly maintaining ZERO duplicates!
  if (queue.length > 0 && plans.length > 0) {
    const leftovers = queue.filter((p) => !assignedPhotoIds.has(p.id));
    queue.length = 0;

    for (const photo of leftovers) {
      if (assignedPhotoIds.has(photo.id)) continue;
      const pTag = classifyAutoPhoto(photo);
      const isPort = pTag === 'portrait';
      let placed = false;

      const candidates: Array<{ planIdx: number; side: 'left' | 'right'; count: number }> = [];
      for (let i = 0; i < plans.length; i++) {
        candidates.push({ planIdx: i, side: 'left', count: plans[i].left.photos.length });
        candidates.push({ planIdx: i, side: 'right', count: plans[i].right.photos.length });
      }
      candidates.sort((a, b) => a.count - b.count);

      for (const c of candidates) {
        const plan = plans[c.planIdx];
        const half = plan[c.side];
        if (half.photos.length >= 9) continue;
        if (half.photos.length + 1 === 9 && !isPhotoSafeForNineGrid(photo, personCountCache)) continue;

        let curP = 0;
        let curL = 0;
        for (const existing of half.photos) {
          if (classifyAutoPhoto(existing) === 'portrait') curP++;
          else curL++;
        }
        const nextP = curP + (isPort ? 1 : 0);
        const nextL = curL + (isPort ? 0 : 1);
        const upgraded = findBestLayoutForCounts(
          nextP,
          nextL,
          index,
          tracker,
          plan.sheetNumber
        );
        if (upgraded) {
          const styling = {
            rounded: Boolean(plan.cornerRadius && plan.cornerRadius > 0),
            cornerRadius: plan.cornerRadius || 0,
            stroke: Boolean(plan.strokeWidth && plan.strokeWidth > 0),
          };
          plan[c.side] = {
            layout: toSideLayoutOption(upgraded, styling),
            photos: [...half.photos, photo],
          };
          assignedPhotoIds.add(photo.id);
          recordLayoutUsage(tracker, upgraded.key, plan.sheetNumber);
          placed = true;
          break;
        }
      }

      if (!placed) {
        queue.push(photo);
      }
    }
  }

  return {
    plans,
    unplacedCount: queue.length,
    skippedTemplates: index.skippedCount,
  };
}

export interface ManualSheetSessionState {
  usedLayoutCounts: Record<string, number>;
  lastUsedLayoutSheet: Record<string, number>;
  usedBackgroundIds: string[];
  lastBackgroundId?: string;
}

/**
 * Single-sheet planner for Interactive [Manual Save] Mode.
 * Pulls ONLY unique photos from remainingPhotosQueue (zero duplicates), respects serial order,
 * uses the exact same usage-count + cooldown queue & non-repeating background selection.
 */
export function planNextManualSystemSheet(params: {
  remainingPhotosQueue: PhotoItem[];
  sheetNumber: number;
  totalSheetsTarget: number;
  loadedLayouts: PsdTemplateItem[];
  backgroundAssets: StudioAsset[];
  editorialTheme: EditorialThemePreset;
  curatedLayoutNames?: string[];
  sessionState: ManualSheetSessionState;
}): {
  plan: AutoSheetPlan | null;
  usedPhotos: PhotoItem[];
  remainingPhotosQueue: PhotoItem[];
  nextSessionState: ManualSheetSessionState;
} {
  const index = indexSystemTemplates(params.loadedLayouts, params.curatedLayoutNames);
  const seenIds = new Set<string>();
  const queue = params.remainingPhotosQueue.filter((p) => {
    if (!p?.id || seenIds.has(p.id)) return false;
    seenIds.add(p.id);
    return true;
  });

  if (queue.length === 0) {
    return {
      plan: null,
      usedPhotos: [],
      remainingPhotosQueue: [],
      nextSessionState: params.sessionState,
    };
  }

  const tracker = createUsageTracker();
  for (const [k, cnt] of Object.entries(params.sessionState.usedLayoutCounts || {})) {
    tracker.usageCount.set(k, cnt);
  }
  for (const [k, last] of Object.entries(params.sessionState.lastUsedLayoutSheet || {})) {
    tracker.lastUsedSheetIndex.set(k, last);
  }

  const remainingSheets = Math.max(1, params.totalSheetsTarget - params.sheetNumber + 1);
  const s = params.sheetNumber;

  let placedSheet: {
    left: { entry: IndexedSystemTemplate; pulled: PhotoItem[] };
    right: { entry: IndexedSystemTemplate; pulled: PhotoItem[] };
  } | null = null;

  const frontIsBig = classifyAutoPhoto(queue[0]) === 'big';
  if (frontIsBig && queue.length >= 2) {
    const heroPick = getHeroPick(queue, index, tracker, s);
    if (heroPick) {
      const idealPartner = Math.max(
        1,
        Math.min(9, Math.round((queue.length - 1) / remainingSheets) || 5)
      );
      const partnerCandidates = [idealPartner, 5, 6, 4, 7, 8, 9, 3, 2, 1].filter(
        (v, idx, arr) => v <= queue.length && arr.indexOf(v) === idx
      );
      let partnerPick: { entry: IndexedSystemTemplate; pulled: PhotoItem[] } | null = null;
      for (const pc of partnerCandidates) {
        partnerPick = pickSideTemplateForExactCount(
          queue,
          pc,
          index,
          tracker,
          s,
          new Set([heroPick.entry.key]),
          undefined,
          pc === 1
        );
        if (partnerPick) break;
      }
      if (partnerPick) {
        const heroOnLeft = s % 2 === 1;
        placedSheet = {
          left: heroOnLeft ? heroPick : partnerPick,
          right: heroOnLeft ? partnerPick : heroPick,
        };
      } else {
        queue.unshift(...heroPick.pulled);
      }
    }
  }

  if (!placedSheet) {
    const idealTotal = Math.max(8, Math.min(18, Math.round(queue.length / remainingSheets)));
    const candidateSplits = ALLOWED_SHEET_SPLITS.filter((sp) => sp.total <= queue.length)
      .map((sp) => ({
        sp,
        score: Math.abs(sp.total - idealTotal) + Math.random() * 1.2,
      }))
      .sort((a, b) => a.score - b.score)
      .map((x) => x.sp);

    for (const sp of candidateSplits) {
      const snapshot = [...queue];
      const lp = pickSideTemplateForExactCount(queue, sp.left, index, tracker, s);
      if (!lp) {
        queue.length = 0;
        queue.push(...snapshot);
        continue;
      }
      const rp = pickSideTemplateForExactCount(
        queue,
        sp.right,
        index,
        tracker,
        s,
        new Set([lp.entry.key])
      );
      if (!rp) {
        queue.length = 0;
        queue.push(...snapshot);
        continue;
      }
      placedSheet = { left: lp, right: rp };
      break;
    }
  }

  if (!placedSheet && queue.length >= 2) {
    const targetEach = Math.max(1, Math.min(9, Math.floor(queue.length / Math.max(2, remainingSheets * 2))));
    const tryCounts = [targetEach, 7, 6, 5, 4, 3, 2, 1].filter(
      (v, idx, arr) => v >= 1 && v <= 9 && arr.indexOf(v) === idx
    );
    for (const lc of tryCounts) {
      if (queue.length < lc + 1) continue;
      const snapshot = [...queue];
      const lp = pickSideTemplateForExactCount(queue, lc, index, tracker, s, undefined, undefined, lc === 1);
      if (!lp) {
        queue.length = 0;
        queue.push(...snapshot);
        continue;
      }
      let rp: { entry: IndexedSystemTemplate; pulled: PhotoItem[] } | null = null;
      for (const rc of tryCounts) {
        if (queue.length < rc) continue;
        rp = pickSideTemplateForExactCount(queue, rc, index, tracker, s, new Set([lp.entry.key]), undefined, rc === 1);
        if (rp) break;
      }
      if (rp) {
        placedSheet = { left: lp, right: rp };
        break;
      }
      queue.length = 0;
      queue.push(...snapshot);
    }
  }

  // Final single-photo safety net so last remaining photo never strands
  if (!placedSheet && queue.length === 1) {
    const single = queue.splice(0, 1);
    const soloOpt: IndexedSystemTemplate = index.landscapeOnly.find((t) => t.isHeroSingle) || {
      key: 'builder-1',
      kind: 'builder',
      portraitCount: 0,
      landscapeCount: 1,
      totalSlots: 1,
      isHeroSingle: true,
      isCurated: false,
      label: 'Builder 1 (Hero Landscape)',
      builderCount: 1,
    };
    const emptyOpt: IndexedSystemTemplate = {
      key: 'builder-empty',
      kind: 'builder',
      portraitCount: 0,
      landscapeCount: 0,
      totalSlots: 0,
      isHeroSingle: false,
      isCurated: false,
      label: 'Empty',
      builderCount: 1,
    };
    placedSheet = {
      left: { entry: soloOpt, pulled: single },
      right: { entry: emptyOpt, pulled: [] },
    };
  }

  if (!placedSheet) {
    return {
      plan: null,
      usedPhotos: [],
      remainingPhotosQueue: queue,
      nextSessionState: params.sessionState,
    };
  }

  recordLayoutUsage(tracker, placedSheet.left.entry.key, s);
  if (placedSheet.right.entry.totalSlots > 0) {
    recordLayoutUsage(tracker, placedSheet.right.entry.key, s);
  }

  // Non-repeating random background deck persisted across manual sheets
  let usedBgIds = [...(params.sessionState.usedBackgroundIds || [])];
  let chosenBg: StudioAsset | undefined;
  if (params.backgroundAssets.length > 0) {
    let available = params.backgroundAssets.filter((b) => !usedBgIds.includes(b.id));
    if (available.length === 0) {
      usedBgIds = [];
      available = params.backgroundAssets.filter(
        (b) => params.backgroundAssets.length === 1 || b.id !== params.sessionState.lastBackgroundId
      );
    }
    chosenBg = available[Math.floor(Math.random() * available.length)] || params.backgroundAssets[0];
    if (chosenBg) usedBgIds.push(chosenBg.id);
  }

  const styling = rollRandomBoxStyling();
  const plan: AutoSheetPlan = {
    id: `manual-sheet-plan-${s}-${Date.now()}`,
    sheetNumber: s,
    title: formatRapidSheetName(s),
    left: {
      layout: toSideLayoutOption(placedSheet.left.entry, styling),
      photos: placedSheet.left.pulled,
    },
    right: {
      layout: toSideLayoutOption(placedSheet.right.entry, styling),
      photos: placedSheet.right.pulled,
    },
    backgroundAssetId: chosenBg?.id,
    backgroundName: chosenBg?.name || params.editorialTheme.name,
    backgroundColor: params.editorialTheme.bgColor,
    backgroundThemeName: params.editorialTheme.name,
    strokeColor: styling.stroke ? styling.strokeColor : params.editorialTheme.strokeColor,
    strokeWidth: styling.stroke ? styling.strokeWidth : params.editorialTheme.strokeWidth,
    cornerRadius: styling.rounded ? styling.cornerRadius : undefined,
  };

  const nextUsedCounts: Record<string, number> = {};
  tracker.usageCount.forEach((v, k) => { nextUsedCounts[k] = v; });
  const nextLastUsed: Record<string, number> = {};
  tracker.lastUsedSheetIndex.forEach((v, k) => { nextLastUsed[k] = v; });

  return {
    plan,
    usedPhotos: [...placedSheet.left.pulled, ...placedSheet.right.pulled],
    remainingPhotosQueue: queue,
    nextSessionState: {
      usedLayoutCounts: nextUsedCounts,
      lastUsedLayoutSheet: nextLastUsed,
      usedBackgroundIds: usedBgIds,
      lastBackgroundId: chosenBg?.id,
    },
  };
}

/**
 * One-click "Re-Shuffle Sheet": keeps exact photos on this RS_XX sheet,
 * swaps Left/Right halves or picks fresh matching layouts + random anti-repeat background & framing.
 */
export function reshuffleSingleSystemSheet(
  plan: AutoSheetPlan,
  loadedLayouts: PsdTemplateItem[],
  editorialTheme: EditorialThemePreset,
  backgroundAssets: StudioAsset[],
  curatedLayoutNames?: string[]
): AutoSheetPlan {
  const index = indexSystemTemplates(loadedLayouts, curatedLayoutNames);
  const styling = rollRandomBoxStyling();

  const pickAltForPhotos = (
    photos: PhotoItem[],
    currentId: string
  ): AutoSideLayoutOption | null => {
    let portrait = 0;
    let landscape = 0;
    let big = 0;
    for (const p of photos) {
      const t = classifyAutoPhoto(p);
      if (t === 'portrait') portrait++;
      else if (t === 'big') big++;
      else landscape++;
    }
    const effectiveL = landscape + big;
    const isSingleBig = photos.length === 1 && big === 1;

    const candidates = index.all.filter((tpl) => {
      if (tpl.portraitCount !== portrait || tpl.landscapeCount !== effectiveL) return false;
      if (tpl.isHeroSingle && !isSingleBig) return false;
      return true;
    });

    if (candidates.length === 0) return null;
    const different = candidates.filter((c) => c.key !== currentId);
    const pool = different.length > 0 ? different : candidates;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    return toSideLayoutOption(chosen, styling);
  };

  const swapSides = Math.random() < 0.5;
  const nextLeftPhotos = swapSides ? [...plan.right.photos] : [...plan.left.photos];
  const nextRightPhotos = swapSides ? [...plan.left.photos] : [...plan.right.photos];
  const prevLeftId = swapSides ? plan.right.layout.id : plan.left.layout.id;
  const prevRightId = swapSides ? plan.left.layout.id : plan.right.layout.id;

  const altLeft = pickAltForPhotos(nextLeftPhotos, prevLeftId);
  const altRight = pickAltForPhotos(nextRightPhotos, prevRightId);

  const bgPick = pickRandomBackgroundAntiRepeat(backgroundAssets, plan.backgroundAssetId);
  const bgPatch: Partial<AutoSheetPlan> = bgPick
    ? {
        backgroundAssetId: bgPick.id,
        backgroundName: bgPick.name,
        strokeColor: styling.stroke ? styling.strokeColor : editorialTheme.strokeColor,
        strokeWidth: styling.stroke ? styling.strokeWidth : editorialTheme.strokeWidth,
        cornerRadius: styling.rounded ? styling.cornerRadius : undefined,
      }
    : {
        strokeColor: styling.stroke ? styling.strokeColor : editorialTheme.strokeColor,
        strokeWidth: styling.stroke ? styling.strokeWidth : editorialTheme.strokeWidth,
        cornerRadius: styling.rounded ? styling.cornerRadius : undefined,
      };

  return {
    ...plan,
    ...bgPatch,
    left: {
      layout: altLeft ?? (swapSides ? plan.right.layout : plan.left.layout),
      photos: nextLeftPhotos,
    },
    right: {
      layout: altRight ?? (swapSides ? plan.left.layout : plan.right.layout),
      photos: nextRightPhotos,
    },
  };
}
