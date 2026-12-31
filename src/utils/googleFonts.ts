// Preloaded Top 50 Curated Luxury Wedding Album Fonts grouped into 3 categories

export interface FontCategory {
  id: string;
  label: string;
  fonts: string[];
}

export const WEDDING_FONT_CATEGORIES: FontCategory[] = [
  {
    id: 'calligraphy',
    label: 'Romantic Calligraphy & Signature Scripts',
    fonts: [
      'Great Vibes',
      'Alex Brush',
      'Allura',
      'Parisienne',
      'Sacramento',
      'Pinyon Script',
      'Tangerine',
      'Herr Von Muellerhoff',
      'Petit Formal Script',
      'Mr De Haviland',
      'Rouge Script',
      'Italianno',
      'Marck Script',
      'Satisfy',
      'Dancing Script',
      'Yellowtail',
      'Cookie',
      'Bilbo Swash Caps',
    ],
  },
  {
    id: 'serif',
    label: 'Royal Editorial & Classic Wedding Serifs',
    fonts: [
      'Cinzel',
      'Cinzel Decorative',
      'Cormorant Garamond',
      'Playfair Display',
      'Bodoni Moda',
      'Libre Baskerville',
      'Lora',
      'EB Garamond',
      'Marcellus',
      'Forum',
      'Prata',
      'Spectral',
      'Yeseva One',
      'Unna',
      'Cardo',
      'Crimson Pro',
      'Alice',
      'Rozha One',
    ],
  },
  {
    id: 'sans',
    label: 'Modern Minimalist & Clean Sans-Serifs',
    fonts: [
      'Montserrat',
      'Poppins',
      'Raleway',
      'Josefin Sans',
      'Tenor Sans',
      'Questrial',
      'Lato',
      'Nunito Sans',
      'Open Sans',
      'Work Sans',
      'Quicksand',
      'Mulish',
      'DM Sans',
      'Plus Jakarta Sans',
    ],
  },
];

export const POPULAR_GOOGLE_FONTS: string[] = WEDDING_FONT_CATEGORIES.flatMap((c) => c.fonts);

// Alias support for common spelling variant
const FONT_ALIAS_MAP: Record<string, string> = {
  'rouges script': 'Rouge Script',
};

const loadedFonts = new Set<string>(['Manrope', 'JetBrains Mono']);
const RECENT_FONTS_KEY = 'rapidalbum_recent_fonts_v1';

export function resolveFontFamilyName(raw: string): string {
  const clean = raw.trim();
  const alias = FONT_ALIAS_MAP[clean.toLowerCase()];
  return alias || clean;
}

export function loadGoogleFont(fontFamily: string): void {
  const clean = resolveFontFamilyName(fontFamily);
  if (!clean || loadedFonts.has(clean)) return;
  loadedFonts.add(clean);

  const familyParam = clean.replace(/\s+/g, '+');
  const href = `https://fonts.googleapis.com/css2?family=${familyParam}:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&display=swap`;

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset.googleFont = clean;
  document.head.appendChild(link);

  // Trigger browser font face fetch & decode immediately
  if (typeof document !== 'undefined' && 'fonts' in document) {
    void document.fonts.load(`400 24px "${clean}"`).catch(() => {});
  }
}

let preloadedAll = false;

/**
 * Batch-preloads all 50 curated luxury wedding album fonts via compact Google Fonts CSS2 bundles
 * so every font renders live in the Text dropdown with zero missing-font fallback!
 */
export function preloadWeddingFonts(): void {
  if (preloadedAll || typeof document === 'undefined') return;
  preloadedAll = true;

  // Batch into 3 stylesheet requests (one per category) for instant parallel fetch
  for (const cat of WEDDING_FONT_CATEGORIES) {
    const newFonts = cat.fonts.filter((f) => !loadedFonts.has(f));
    if (newFonts.length === 0) continue;
    newFonts.forEach((f) => loadedFonts.add(f));

    const query = newFonts
      .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700`)
      .join('&');
    const href = `https://fonts.googleapis.com/css2?${query}&display=swap`;

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.googleFontBundle = cat.id;
    document.head.appendChild(link);

    // Hint document.fonts to load faces quietly in the background
    if ('fonts' in document) {
      link.addEventListener('load', () => {
        for (const f of newFonts) {
          void document.fonts.load(`400 20px "${f}"`).catch(() => {});
        }
      });
    }
  }
}

export function getRecentFonts(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_FONTS_KEY);
    if (!raw) return ['Great Vibes', 'Cinzel', 'Montserrat'];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x) => typeof x === 'string' && x.trim().length > 0).slice(0, 6);
    }
  } catch {
    // ignore
  }
  return ['Great Vibes', 'Cinzel', 'Montserrat'];
}

export function pushRecentFont(fontFamily: string): string[] {
  const clean = resolveFontFamilyName(fontFamily);
  if (!clean) return getRecentFonts();
  const prev = getRecentFonts().filter((f) => f.toLowerCase() !== clean.toLowerCase());
  const next = [clean, ...prev].slice(0, 6);
  try {
    localStorage.setItem(RECENT_FONTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
