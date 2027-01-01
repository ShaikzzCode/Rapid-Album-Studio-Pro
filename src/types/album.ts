import type React from 'react';
import type { PFixSettings } from '../utils/pfixEngine';

export type BlendMode =
  | 'normal'
  | 'dissolve'
  | 'darken'
  | 'multiply'
  | 'color-burn'
  | 'linear-burn'
  | 'darker-color'
  | 'lighten'
  | 'screen'
  | 'color-dodge'
  | 'linear-dodge'
  | 'lighter-color'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'vivid-light'
  | 'linear-light'
  | 'pin-light'
  | 'hard-mix'
  | 'difference'
  | 'exclusion'
  | 'subtract'
  | 'divide'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

export const PHOTOSHOP_BLEND_MODE_GROUPS: Array<{
  label: string;
  modes: Array<{ value: BlendMode; label: string; css: string }>;
}> = [
  {
    label: 'Normal',
    modes: [
      { value: 'normal', label: 'Normal', css: 'normal' },
      { value: 'dissolve', label: 'Dissolve', css: 'normal' },
    ],
  },
  {
    label: 'Darken',
    modes: [
      { value: 'darken', label: 'Darken', css: 'darken' },
      { value: 'multiply', label: 'Multiply', css: 'multiply' },
      { value: 'color-burn', label: 'Color Burn', css: 'color-burn' },
      { value: 'linear-burn', label: 'Linear Burn', css: 'multiply' },
      { value: 'darker-color', label: 'Darker Color', css: 'darken' },
    ],
  },
  {
    label: 'Lighten',
    modes: [
      { value: 'lighten', label: 'Lighten', css: 'lighten' },
      { value: 'screen', label: 'Screen', css: 'screen' },
      { value: 'color-dodge', label: 'Color Dodge', css: 'color-dodge' },
      { value: 'linear-dodge', label: 'Linear Dodge (Add)', css: 'plus-lighter' },
      { value: 'lighter-color', label: 'Lighter Color', css: 'lighten' },
    ],
  },
  {
    label: 'Contrast',
    modes: [
      { value: 'overlay', label: 'Overlay', css: 'overlay' },
      { value: 'soft-light', label: 'Soft Light', css: 'soft-light' },
      { value: 'hard-light', label: 'Hard Light', css: 'hard-light' },
      { value: 'vivid-light', label: 'Vivid Light', css: 'hard-light' },
      { value: 'linear-light', label: 'Linear Light', css: 'hard-light' },
      { value: 'pin-light', label: 'Pin Light', css: 'lighten' },
      { value: 'hard-mix', label: 'Hard Mix', css: 'hard-light' },
    ],
  },
  {
    label: 'Inversion',
    modes: [
      { value: 'difference', label: 'Difference', css: 'difference' },
      { value: 'exclusion', label: 'Exclusion', css: 'exclusion' },
      { value: 'subtract', label: 'Subtract', css: 'difference' },
      { value: 'divide', label: 'Divide', css: 'color-dodge' },
    ],
  },
  {
    label: 'Component',
    modes: [
      { value: 'hue', label: 'Hue', css: 'hue' },
      { value: 'saturation', label: 'Saturation', css: 'saturation' },
      { value: 'color', label: 'Color', css: 'color' },
      { value: 'luminosity', label: 'Luminosity', css: 'luminosity' },
    ],
  },
];

export function blendModeToCss(mode: BlendMode): React.CSSProperties['mixBlendMode'] {
  for (const g of PHOTOSHOP_BLEND_MODE_GROUPS) {
    const found = g.modes.find((m) => m.value === mode);
    if (found) return found.css as React.CSSProperties['mixBlendMode'];
  }
  return 'normal';
}

export type LayerType = 'background' | 'clip_box' | 'image' | 'text' | 'brush' | 'adjustment';

export interface LayerLockFlags {
  transparent?: boolean;
  pixels?: boolean;
  position?: boolean;
  all?: boolean;
}

export type AdjustmentType =
  | 'brightness-contrast'
  | 'levels'
  | 'curves'
  | 'exposure'
  | 'vibrance'
  | 'hue-saturation'
  | 'color-balance'
  | 'black-white'
  | 'photo-filter';

export interface AdjustmentLayerConfig {
  kind: AdjustmentType;
  // Brightness / Contrast
  brightness?: number; // -150..150
  contrast?: number; // -100..100
  // Levels
  blackPoint?: number; // 0..253
  gamma?: number; // 0.10..9.99
  whitePoint?: number; // 2..255
  outBlackPoint?: number; // 0..255
  outWhitePoint?: number; // 0..255
  levelsChannel?: 'rgb' | 'r' | 'g' | 'b';
  // Curves (normalized control points 0..1)
  curvesChannel?: 'rgb' | 'r' | 'g' | 'b';
  curvePoints?: Array<{ x: number; y: number }>;
  curvePointsR?: Array<{ x: number; y: number }>;
  curvePointsG?: Array<{ x: number; y: number }>;
  curvePointsB?: Array<{ x: number; y: number }>;
  // Exposure
  exposure?: number; // -5..5
  offset?: number; // -0.5..0.5
  expGamma?: number; // 0.01..9.99
  // Vibrance
  vibrance?: number; // -100..100
  vibranceSaturation?: number; // -100..100
  // Hue / Saturation
  hue?: number; // -180..180
  saturation?: number; // -100..100
  lightness?: number; // -100..100
  hueRange?: 'master' | 'reds' | 'yellows' | 'greens' | 'cyans' | 'blues' | 'magentas';
  colorize?: boolean;
  // Color Balance (-100..100)
  cbShadows?: [number, number, number]; // [CR, MG, YB]
  cbMidtones?: [number, number, number];
  cbHighlights?: [number, number, number];
  preserveLuminosity?: boolean;
  // Black & White channel weights
  bwReds?: number;
  bwYellows?: number;
  bwGreens?: number;
  bwCyans?: number;
  bwBlues?: number;
  bwMagentas?: number;
  // Photo Filter
  filterPreset?: 'warming85' | 'cooling80' | 'sepia' | 'custom';
  filterColor?: string;
  filterDensity?: number; // 0..100
}

export interface LayerGlow {
  enabled: boolean;
  color: string;
  opacity: number; // 0..100
  blur: number; // 0..120
  spread?: number; // 0..100
}

export interface LayerGradientOverlay {
  enabled: boolean;
  startColor: string;
  endColor: string;
  angle: number; // 0..360
  opacity: number; // 0..100
  blendMode: BlendMode;
}

export interface PerspectiveCorners {
  nw: { x: number; y: number };
  ne: { x: number; y: number };
  se: { x: number; y: number };
  sw: { x: number; y: number };
}

export type LayerLabelColor =
  | 'none'
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'seafoam'
  | 'blue'
  | 'indigo'
  | 'magenta'
  | 'fuchsia'
  | 'violet'
  | 'gray';

export interface LayerLabelColorDef {
  id: LayerLabelColor;
  label: string;
  swatch: string;
  tint: string;
}

export const PHOTOSHOP_LABEL_COLORS: LayerLabelColorDef[] = [
  { id: 'none', label: 'No Color', swatch: 'transparent', tint: 'transparent' },
  { id: 'red', label: 'Red', swatch: '#E04843', tint: 'rgba(224, 72, 67, 0.34)' },
  { id: 'orange', label: 'Orange', swatch: '#E68A35', tint: 'rgba(230, 138, 53, 0.34)' },
  { id: 'yellow', label: 'Yellow', swatch: '#E6C235', tint: 'rgba(230, 194, 53, 0.32)' },
  { id: 'green', label: 'Green', swatch: '#47B359', tint: 'rgba(71, 179, 89, 0.34)' },
  { id: 'seafoam', label: 'Seafoam', swatch: '#3CB8A0', tint: 'rgba(60, 184, 160, 0.34)' },
  { id: 'blue', label: 'Blue', swatch: '#3B82E6', tint: 'rgba(59, 130, 230, 0.36)' },
  { id: 'indigo', label: 'Indigo', swatch: '#5E60E6', tint: 'rgba(94, 96, 230, 0.36)' },
  { id: 'magenta', label: 'Magenta', swatch: '#D64BA3', tint: 'rgba(214, 75, 163, 0.34)' },
  { id: 'fuchsia', label: 'Fuchsia', swatch: '#B84CD6', tint: 'rgba(184, 76, 214, 0.34)' },
  { id: 'violet', label: 'Violet', swatch: '#8A5CF5', tint: 'rgba(138, 92, 245, 0.36)' },
  { id: 'gray', label: 'Gray', swatch: '#7A7E87', tint: 'rgba(122, 126, 135, 0.34)' },
];

export type ClipOrientation = 'portrait' | 'landscape';

export type ToolMode =
  | 'move'
  | 'marquee_rect'
  | 'marquee_ellipse'
  | 'object_select'
  | 'quick_select'
  | 'magic_wand'
  | 'lasso'
  | 'lasso_poly'
  | 'patch'
  | 'spot_heal'
  | 'brush'
  | 'eraser'
  | 'transform'
  | 'text'
  | 'shape'
  | 'zoom';

export type ShapeKind =
  | 'rect'
  | 'rounded_rect'
  | 'ellipse'
  | 'triangle'
  | 'polygon'
  | 'line'
  | 'heart'
  | 'badge';

export interface ShapeToolOptions {
  kind: ShapeKind;
  fillColor: string;
  fillEnabled: boolean;
  strokeColor: string;
  strokeWidth: number;
  strokeDash: 'solid' | 'dashed' | 'dotted';
  cornerRadius: number;
  polygonSides: number;
  starIndent: number;
}

export interface SelectionPoint {
  x: number;
  y: number;
}

export type SelectionCombineOp = 'replace' | 'add' | 'subtract' | 'intersect';

export type SelectionShapeKind = 'freehand' | 'rect' | 'ellipse' | 'polygon';

export interface SelectionSubPath {
  op: 'add' | 'subtract' | 'intersect';
  kind: SelectionShapeKind;
  points: SelectionPoint[]; // closed polygon vertices in logical sheet coords
}

export interface ActiveSelectionMask {
  paths: SelectionSubPath[];
  inverted?: boolean;
  feather: number; // 0..250 px
}

export type MaskShape =
  | 'none'
  | 'rounded'
  | 'arch'
  | 'oval'
  | 'diamond'
  | 'vignette'
  | 'soft_edges';

export type StrokePosition = 'inside' | 'outside' | 'center';

export interface LayerStroke {
  enabled: boolean;
  width: number;
  color: string;
  position?: StrokePosition; // default 'inside'
}

export interface LayerColorOverlay {
  enabled: boolean;
  color: string;
  opacity: number; // 0..100
  blendMode: BlendMode;
}

export interface LayerShadow {
  enabled: boolean;
  blur: number;
  offsetX: number;
  offsetY: number;
  color: string;
  opacity: number;
}

export type BrushPresetId =
  | 'soft-round'
  | 'hard-round'
  | 'airbrush'
  | 'chalk'
  | 'splatter'
  | 'cloud'
  | 'grunge'
  | 'spray'
  | 'flat'
  | 'custom';

export interface CustomBrushTip {
  id: string;
  name: string;
  src: string; // data URL or object URL of PNG brush tip
}

export interface BrushSettings {
  size: number; // 1..2000 px in work coords
  opacity: number; // 1..100 %
  hardness: number; // 0..100 % (real Photoshop inner opaque core)
  feather: number; // 0..100 % (extra outer falloff / edge softness)
  flow: number; // 1..100 %
  spacing: number; // 1..200 % dab spacing
  sizeJitter?: number; // 0..100 %
  angleJitter?: number; // 0..100 %
  scatter?: number; // 0..200 %
  flipXJitter?: boolean;
  flipYJitter?: boolean;
  color: string; // default '#000000'
  presetId: BrushPresetId;
  customBrushId?: string;
  customBrushSrc?: string;
  customBrushName?: string;
  useCustomBrushColor: boolean; // true = tint PNG with brush color, false = use PNG as-is
}

export interface BrushStrokePath {
  id: string;
  points: Array<{ x: number; y: number }>;
  size: number; // 1..2000
  opacity: number; // 0..1
  hardness?: number; // 0..100
  feather: number; // 0..100
  flow?: number; // 0..1
  spacing?: number; // 1..200
  sizeJitter?: number;
  angleJitter?: number;
  scatter?: number;
  flipXJitter?: boolean;
  flipYJitter?: boolean;
  color: string;
  isEraser?: boolean;
  presetId?: BrushPresetId;
  customBrushSrc?: string;
  useCustomBrushColor?: boolean;
}

export interface ThemeColors {
  bg: string;
  panel: string;
  panelAlt: string;
  panelElevated: string;
  canvasBg: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  dot: string;
}

export interface StudioThemeDef {
  id: string;
  label: string;
  desc: string;
  colors: ThemeColors;
  isCustom?: boolean;
}

export type AppThemeId = string;

export interface StudioDefaultPaths {
  layouts: string;
  autoLayouts?: string; // <-- ADD THIS LINE
  psdTemplates: string;
  masks: string;
  backgrounds: string;
  stickers: string;
  overlays: string;
  defaultImages?: string;
}

export interface VoiceCommandRule {
  id: string;
  label: string;
  action: string;
  phrases: string[];
  enabled?: boolean;
  description?: string;
}

export interface VoiceSettings {
  enablePhoneMic: boolean;
  enablePcMic: boolean;
  language: 'en-IN' | 'hi-IN' | 'en-US';
  commands: VoiceCommandRule[];
}

export interface StudioSettings {
  theme: AppThemeId;
  customThemes?: StudioThemeDef[];
  customColors?: ThemeColors;
  useCustomColors?: boolean;
  showTooltips?: boolean;
  uiFontSize?: number; // 10..18px
  mouseDpi?: number; // 400..2400 DPI
  pointerAcceleration?: boolean;
  controllerPort?: number;
  controllerAutoStart?: boolean;
  defaultSheetWidth?: number;
  defaultSheetHeight?: number;
  defaultSheetDpi?: number;
  randomBg?: boolean;
  voice?: VoiceSettings;
  controllerStudioLayout?: Array<{
    id: string;
    label: string;
    subtitle?: string;
    kind: 'section' | 'action' | 'custom';
    visible: boolean;
    actionType: 'voice' | 'combo' | 'key' | 'hold_key' | 'builder_section' | 'layouts_section' | 'images_section';
    actionValue: string;
    accent?: 'default' | 'green' | 'amber' | 'sky';
  }>;
  systemAutoAlbumCuratedLayouts?: string[];
  performance?: {
    memoryLimitMb?: number;
    useGpu?: boolean;
  };
  photoshopExePath?: string;
  defaultPaths: StudioDefaultPaths;
}

export interface CopiedLayerStyle {
  opacity: number;
  blendMode: BlendMode;
  cornerRadius: number;
  maskShape: MaskShape;
  stroke: LayerStroke;
  shadow: LayerShadow;
  colorOverlay?: LayerColorOverlay;
  shapeFillColor?: string;
}

export interface GuideLine {
  id: string;
  orientation: 'v' | 'h';
  position: number; // logical workWidth or workHeight coordinate
  locked?: boolean;
}

export interface HueSaturationAdjustment {
  hue: number; // -180..180
  saturation: number; // -100..100
  lightness: number; // -100..100
  colorize?: boolean;
}

export interface ClippedPhotoState {
  photoId: string;
  photoName: string; // ALWAYS preserves exact original filename
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  scale: number; // 1 = fit, >1 = zoom
  panX: number;
  panY: number;
  flipX: boolean;
  flipY: boolean;
  isSmartObject: boolean;
  fitMode: 'width' | 'contain' | 'cover'; // 'width' = fit by box width, NEVER crop!
  lockedRect?: {
    x: number;
    y: number;
    width: number;
    height: number;
  }; // Unlinked sheet-space photo bounds so resizing the box does NOT resize the photo!
  pfix?: PFixSettings;
  pfixHistory?: PFixSettings[];
  pfixRedoHistory?: PFixSettings[];
  pfixOriginalSrc?: string;
  pfixPreviewSrc?: string;
  pfixBgHidesOriginal?: boolean; // Hides original clipped photo while a P-Fix BG-removed duplicate sits above
  nativeSrc?: string; // Untouched full native-resolution image URL for lossless Smart Object editing
  smartObjectKey?: string; // Pointer into full-resolution in-memory Smart Object registry
  smartObjectData?: AlbumSheet; // Editable embedded Smart Object document (Photoshop .psb)
}

export interface AlbumLayer {
  id: string;
  name: string;
  type: LayerType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number; // degrees
  opacity: number; // 0..100
  fillOpacity?: number; // 0..100 (Photoshop Fill: fades interior WITHOUT fading fx!)
  blendMode: BlendMode;
  visible: boolean;
  locked: boolean;
  lockFlags?: LayerLockFlags;
  isClippingMask: boolean;
  isClipContainer?: boolean; // Reactive name-driven RAPID_CLIP_BOX / RAPID_CLIP_BOX_V flag
  isSmartObject?: boolean;
  nativeSrc?: string; // Untouched full native-resolution source buffer URL
  smartObjectKey?: string;
  perspectiveCorners?: PerspectiveCorners; // Relative offsets from layer x,y (for Ctrl+Drag Free Distort)
  flipX: boolean;
  flipY: boolean;
  cornerRadius: number; // px in work coords (0..220)
  stroke: LayerStroke;
  shadow: LayerShadow;
  outerGlow?: LayerGlow;
  innerGlow?: LayerGlow;
  colorOverlay?: LayerColorOverlay; // Real Photoshop Color Overlay effect!
  gradientOverlay?: LayerGradientOverlay;
  adjustment?: AdjustmentLayerConfig; // Non-destructive Adjustment Layer
  hueSat?: HueSaturationAdjustment; // Real Photoshop Ctrl+U Hue/Saturation adjustment!
  pfix?: PFixSettings; // Non-destructive P-Fix retouching & color state
  pfixHistory?: PFixSettings[];
  pfixRedoHistory?: PFixSettings[];
  pfixOriginalSrc?: string;
  pfixPreviewSrc?: string;
  pfixSourceLayerId?: string; // Links clipped P-Fix duplicate layer back to untouched original underneath
  pfixHiddenByBgRemoval?: boolean; // True when auto-hidden solely so a BG-removed (P-Fix) duplicate shows transparency
  smartObjectData?: AlbumSheet; // Editable embedded Smart Object document (Photoshop .psb)
  isShapeLayer?: boolean; // True for PSD vector/shape layers & editable boxes
  shapeFillColor?: string;
  shapeKind?: ShapeKind;
  shapeOptions?: ShapeToolOptions;
  maskShape: MaskShape;
  maskUrl?: string;
  originalShapeSrc?: string; // Untouched original PSD clip_box artwork/mask pixels!
  psdLayerKey?: string; // Matches layer back to untouched original PSD on export
  sourcePsdId?: string; // Source layout PSD ID in originalPsdBufferCache (Convert to Layers)
  psdGroupPath?: string[]; // Exact nested PSD folder hierarchy (e.g. ['Left Side', 'Photos'])
  labelColor?: LayerLabelColor; // Photoshop-style layer/group preview label color
  bgModified?: boolean; // Tracks if user changed background image/color on a loaded PSD
  hasEffects?: boolean; // True when original PSD layer had Photoshop fx (stroke/shadow/glow)
  effectsSummary?: string; // Short fx badge hint (e.g. 'Stroke, Shadow, Color Overlay')
  effectsModified?: boolean; // True only when user explicitly edited stroke/shadow/colorOverlay
  effectsCollapsed?: boolean; // Collapse fx sub-rows in Layers Panel
  shapeModified?: boolean; // True when user edited shape geometry, fill, radius, or maskShape
  hasLayerMask?: boolean; // Photoshop-style reveal/hide layer mask
  layerMaskEnabled?: boolean; // false = disabled (red X over mask thumbnail)
  layerMaskLinked?: boolean; // chain link between layer & mask (default true)
  layerMaskSrc?: string; // 8-bit grayscale alpha PNG mask (e.g., from @imgly/background-removal)
  layerMaskOffsetX?: number; // independent offset when unlinked
  layerMaskOffsetY?: number;
  layerMaskScaleX?: number;
  layerMaskScaleY?: number;
  maskModified?: boolean; // True only when user explicitly added or painted a layer mask
  layerMaskInverted?: boolean; // true = Alt+Mask (black hide-all mask; paint white to reveal!)
  maskBrushStrokes?: BrushStrokePath[]; // black strokes hide, white strokes reveal
  photoMask?: {
    enabled: boolean;
    inverted: boolean;
    strokes: BrushStrokePath[];
    modified?: boolean;
  }; // Independent mask strictly for clippedPhoto inside clip_box (leaves box/shape visible!)

  // Background props
  bgColor?: string;
  bgGradient?: string;
  bgImageSrc?: string;

  // Image / sticker / overlay props
  imageSrc?: string;
  sourcePhotoId?: string;
  assetCategory?: AssetCategory;
  naturalWidth?: number;
  naturalHeight?: number;
  imageCrop?: {
    scale: number;
    panX: number;
    panY: number;
    fitMode: 'cover' | 'contain';
  };

  // Clip box props
  slotOrientation?: ClipOrientation;
  clippedPhoto?: ClippedPhotoState | null;
  boxFillColor?: string;

  // Brush layer props
  brushStrokes?: BrushStrokePath[];

  // Text props
  textContent?: string;
  fontFamily?: string;
  fontSize?: number;
  textScaleX?: number; // Free Transform Shift+Drag non-proportional horizontal scale
  textScaleY?: number; // Free Transform Shift+Drag non-proportional vertical scale
  fontWeight?: number;
  fontStyle?: 'normal' | 'italic';
  textTransform?: 'none' | 'uppercase';
  textColor?: string;
  textAlign?: 'left' | 'center' | 'right';
  letterSpacing?: number;
  lineHeight?: number;
}

export interface SheetSpec {
  id: string;
  label: string;
  widthInches: number;
  heightInches: number;
  dpi: number;
  workWidth: number;
  workHeight: number;
}

export interface SmartObjectSourceRef {
  parentDocId: string;
  targetLayerId: string;
  targetKind: 'image' | 'clip_photo';
  origWidth: number;
  origHeight: number;
  nativeSrc?: string;
}

export interface AlbumSheet {
  id: string;
  title: string;
  spec: SheetSpec;
  layers: AlbumLayer[]; // bottom-to-top order (Photoshop stack)
  guides: GuideLine[];
  templateId?: string;
  filePath?: string;
  savedAt?: number;
  isDirty?: boolean;
  isLazyStub?: boolean;
  smartObjectSource?: SmartObjectSourceRef;
}

export interface PhotoItem {
  id: string;
  name: string;
  src: string; // full-res URL (objectURL or /api/fs/file)
  thumbnailSrc: string; // fast 240px cached thumbnail!
  width: number;
  height: number;
  isPortrait: boolean;
  isHighlight: boolean; // contains "big" or "highlight" case-insensitive
  size: number;
  lastModified: number;
  handle?: FileSystemFileHandle;
  file?: File;
  serverDir?: string;
}

export interface TemplateSlotMeta {
  id: string;
  name: string;
  orientation: ClipOrientation;
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
  rotation?: number;
  maskShape?: MaskShape;
}

export interface PsdTemplateItem {
  id: string;
  name: string;
  portraitCount: number; // RAPID_CLIP_BOX_V
  landscapeCount: number; // RAPID_CLIP_BOX (excluding _V)
  totalSlots: number;
  width: number;
  height: number;
  slots: TemplateSlotMeta[];
  thumbnailUrl?: string;
  source: 'local' | 'server';
  handle?: FileSystemFileHandle;
  file?: File;
  fileUrl?: string;
  serverDir?: string;
  categoryLabel?: string;
}

export type AssetCategory = 'backgrounds' | 'stickers' | 'masks' | 'overlays';

export interface StudioAsset {
  id: string;
  name: string;
  category: AssetCategory;
  src: string;
  maskShape?: MaskShape;
  bgColor?: string;
  bgGradient?: string;
  defaultBlendMode?: BlendMode;
  defaultOpacity?: number;
  defaultWidth?: number;
  defaultHeight?: number;
  isLocal?: boolean;
}

export interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  layerId: string | null;
  stackedLayerIds: string[]; // all layers under right-click cursor top-to-bottom
}

export interface ToastNotice {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export type LayoutPlacement = 'left' | 'right' | 'center';
