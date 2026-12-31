import { AlbumLayer, SheetSpec, StudioAsset } from '../types/album';

// Default: 36 x 12 inches @ 250 DPI (exact 9000 x 3000 px on export)
export const SHEET_SPECS: SheetSpec[] = [
  {
    id: '36x12-250',
    label: '36×12 in @ 250 DPI',
    widthInches: 36,
    heightInches: 12,
    dpi: 250,
    workWidth: 1800,
    workHeight: 600,
  },
  {
    id: '36x12-300',
    label: '36×12 in @ 300 DPI',
    widthInches: 36,
    heightInches: 12,
    dpi: 300,
    workWidth: 1800,
    workHeight: 600,
  },
  {
    id: '30x10-250',
    label: '30×10 in @ 250 DPI',
    widthInches: 30,
    heightInches: 10,
    dpi: 250,
    workWidth: 1800,
    workHeight: 600,
  },
  {
    id: '24x12-250',
    label: '24×12 in @ 250 DPI',
    widthInches: 24,
    heightInches: 12,
    dpi: 250,
    workWidth: 1600,
    workHeight: 800,
  },
  {
    id: '24x8-250',
    label: '24×8 in @ 250 DPI',
    widthInches: 24,
    heightInches: 8,
    dpi: 250,
    workWidth: 1800,
    workHeight: 600,
  },
];

export const DEFAULT_LAYER_STYLE = {
  rotation: 0,
  opacity: 100,
  blendMode: 'normal' as const,
  visible: true,
  locked: false,
  isClippingMask: false,
  isSmartObject: false,
  flipX: false,
  flipY: false,
  cornerRadius: 0,
  maskShape: 'none' as const,
  stroke: { enabled: false, width: 4, color: '#ffffff' },
  shadow: {
    enabled: false,
    blur: 18,
    offsetX: 0,
    offsetY: 8,
    color: '#000000',
    opacity: 45,
  },
};

export function createBaseBackgroundLayer(
  width = 1800,
  height = 600,
  bgColor = '#ffffff',
  bgGradient?: string,
  name = 'Background'
): AlbumLayer {
  return {
    id: `bg-${Math.random().toString(36).slice(2, 9)}`,
    name,
    type: 'background',
    x: 0,
    y: 0,
    width,
    height,
    ...DEFAULT_LAYER_STYLE,
    locked: true,
    bgColor,
    bgGradient,
  };
}

export function createTextLayer(
  name: string,
  textContent: string,
  x: number,
  y: number,
  width: number,
  height: number,
  opts?: Partial<AlbumLayer>
): AlbumLayer {
  return {
    id: `txt-${Math.random().toString(36).slice(2, 9)}`,
    name,
    type: 'text',
    x,
    y,
    width,
    height,
    ...DEFAULT_LAYER_STYLE,
    textContent,
    fontFamily: 'Cormorant Garamond',
    fontSize: 48,
    fontWeight: 600,
    fontStyle: 'normal',
    textColor: '#18181b',
    textAlign: 'center',
    letterSpacing: 2,
    lineHeight: 1.15,
    ...opts,
  };
}

export function isHighlightFilename(name: string): boolean {
  return /big|highlight|half/i.test(name);
}

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Lightweight vector studio assets (no demo photos or demo PSD templates!)
export const BUILTIN_ASSETS: StudioAsset[] = [
  // Masks — can be added directly even with NO layer selected!
  {
    id: 'msk-rect',
    name: 'Rectangle Mask',
    category: 'masks',
    maskShape: 'none',
    defaultWidth: 420,
    defaultHeight: 320,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100"><rect x="8" y="8" width="104" height="84" fill="#ffffff"/></svg>`),
  },
  {
    id: 'msk-rounded',
    name: 'Rounded Frame',
    category: 'masks',
    maskShape: 'rounded',
    defaultWidth: 420,
    defaultHeight: 320,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect x="10" y="10" width="100" height="100" rx="22" fill="#ffffff"/></svg>`),
  },
  {
    id: 'msk-arch',
    name: 'Cathedral Arch',
    category: 'masks',
    maskShape: 'arch',
    defaultWidth: 320,
    defaultHeight: 440,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140"><path d="M12 128V60C12 31 33 10 60 10C87 10 108 31 108 60V128H12Z" fill="#ffffff"/></svg>`),
  },
  {
    id: 'msk-oval',
    name: 'Cameo Oval',
    category: 'masks',
    maskShape: 'oval',
    defaultWidth: 340,
    defaultHeight: 420,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140"><ellipse cx="60" cy="70" rx="46" ry="58" fill="#ffffff"/></svg>`),
  },
  {
    id: 'msk-diamond',
    name: 'Editorial Diamond',
    category: 'masks',
    maskShape: 'diamond',
    defaultWidth: 340,
    defaultHeight: 340,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><polygon points="60,8 112,60 60,112 8,60" fill="#ffffff"/></svg>`),
  },
  {
    id: 'msk-soft-edges',
    name: 'Feathered Fade',
    category: 'masks',
    maskShape: 'soft_edges',
    defaultWidth: 420,
    defaultHeight: 320,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><radialGradient id="rg" cx="50%" cy="50%" r="50%"><stop offset="55%" stop-color="#ffffff" stop-opacity="1"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><rect width="120" height="120" fill="url(#rg)"/></svg>`),
  },

  // Solid studio backgrounds
  {
    id: 'bg-pure-white',
    name: 'Pure White',
    category: 'backgrounds',
    bgColor: '#ffffff',
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="60"><rect width="180" height="60" fill="#ffffff"/></svg>`),
  },
  {
    id: 'bg-ivory-linen',
    name: 'Ivory Linen',
    category: 'backgrounds',
    bgColor: '#f5f1e9',
    bgGradient: 'linear-gradient(135deg, #f8f5ee 0%, #eae2d3 100%)',
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="60"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f8f5ee"/><stop offset="100%" stop-color="#eae2d3"/></linearGradient></defs><rect width="180" height="60" fill="url(#g)"/></svg>`),
  },
  {
    id: 'bg-obsidian-matte',
    name: 'Obsidian Matte',
    category: 'backgrounds',
    bgColor: '#141416',
    bgGradient: 'linear-gradient(135deg, #1b1b1f 0%, #0d0d0f 100%)',
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="60"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1b1b1f"/><stop offset="100%" stop-color="#0d0d0f"/></linearGradient></defs><rect width="180" height="60" fill="url(#g)"/></svg>`),
  },
  {
    id: 'bg-warm-stone',
    name: 'Warm Limestone',
    category: 'backgrounds',
    bgColor: '#d9cfc1',
    bgGradient: 'linear-gradient(120deg, #dfd6c8 0%, #c8bba9 100%)',
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="60"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#dfd6c8"/><stop offset="100%" stop-color="#c8bba9"/></linearGradient></defs><rect width="180" height="60" fill="url(#g)"/></svg>`),
  },

  // Minimal vector frames / overlays
  {
    id: 'stk-brass-frame',
    name: 'Double Brass Border',
    category: 'stickers',
    defaultWidth: 420,
    defaultHeight: 280,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 280" fill="none"><rect x="8" y="8" width="404" height="264" stroke="#d4af63" stroke-width="2"/><rect x="18" y="18" width="384" height="244" stroke="#d4af63" stroke-width="1"/></svg>`),
  },
  {
    id: 'stk-corner-ornament',
    name: 'Corner Flourish',
    category: 'stickers',
    defaultWidth: 160,
    defaultHeight: 160,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" fill="none"><path d="M16 144V16H144" stroke="#e5c57c" stroke-width="2"/><path d="M28 118V28H118" stroke="#e5c57c" stroke-width="1"/><circle cx="16" cy="16" r="5" fill="#e5c57c"/></svg>`),
  },
  {
    id: 'ovl-golden-leak',
    name: 'Golden Light Leak',
    category: 'overlays',
    defaultBlendMode: 'screen',
    defaultOpacity: 50,
    defaultWidth: 1800,
    defaultHeight: 600,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 300"><defs><radialGradient id="l1" cx="12%" cy="18%" r="48%"><stop offset="0%" stop-color="#ffd28a" stop-opacity="0.85"/><stop offset="55%" stop-color="#e59a40" stop-opacity="0.28"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient></defs><rect width="900" height="300" fill="url(#l1)"/></svg>`),
  },
  {
    id: 'ovl-soft-vignette',
    name: 'Cinema Vignette',
    category: 'overlays',
    defaultBlendMode: 'multiply',
    defaultOpacity: 55,
    defaultWidth: 1800,
    defaultHeight: 600,
    src: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 300"><defs><radialGradient id="vg" cx="50%" cy="50%" r="65%"><stop offset="48%" stop-color="#000000" stop-opacity="0"/><stop offset="100%" stop-color="#000000" stop-opacity="0.88"/></radialGradient></defs><rect width="900" height="300" fill="url(#vg)"/></svg>`),
  },
];
