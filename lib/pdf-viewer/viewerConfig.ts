export const PDF_VIEWER_ZOOM = {
  /** Low enough for a whole A4 page width to fit on a narrow phone. */
  min: 0.25,
  max: 2,
} as const;

export const PDF_VIEWER_FALLBACK_FONT = {
  key: 'noto-sans-devanagari',
  familyName: 'Noto Sans Devanagari',
  path: '/fonts/NotoSansDevanagari-Regular.ttf',
} as const;

export const PDF_VIEWER_DESKTOP_QUERY = '(min-width: 768px)';

export const PDF_VIEWER_READING_MODES = ['light', 'sepia', 'dark'] as const;

export type PdfReadingMode = (typeof PDF_VIEWER_READING_MODES)[number];

type PdfReadingTheme = {
  label: string;
  /** Toolbar and sidebar surfaces. */
  chrome: string;
  /** Area behind the pages. */
  canvas: string;
  /** Secondary text, such as page labels. */
  muted: string;
  /** Hover and selected state of chrome controls. */
  hover: string;
  active: string;
  /** Applied to the rendered page image only. */
  pageFilter: string;
  /** How highlight colour mixes with the page, so text stays readable. */
  highlightBlend: string;
};

export const PDF_VIEWER_THEMES: Record<PdfReadingMode, PdfReadingTheme> = {
  light: {
    label: 'Light',
    chrome: 'border-slate-200 bg-white text-slate-700',
    canvas: 'bg-slate-100',
    muted: 'text-slate-500',
    hover: 'hover:bg-slate-100 hover:text-slate-900',
    active: 'bg-blue-50 text-blue-700',
    pageFilter: '',
    highlightBlend: 'mix-blend-multiply',
  },
  sepia: {
    label: 'Sepia',
    chrome: 'border-amber-200 bg-amber-50 text-stone-700',
    canvas: 'bg-[#efe6d2]',
    muted: 'text-stone-500',
    hover: 'hover:bg-amber-100 hover:text-stone-900',
    active: 'bg-amber-200/70 text-stone-900',
    pageFilter: '[filter:sepia(0.35)]',
    highlightBlend: 'mix-blend-multiply',
  },
  dark: {
    label: 'Dark',
    chrome: 'border-slate-700 bg-slate-900 text-slate-200',
    canvas: 'bg-slate-950',
    muted: 'text-slate-400',
    hover: 'hover:bg-slate-800 hover:text-white',
    active: 'bg-blue-500/20 text-blue-300',
    pageFilter: '[filter:invert(0.9)_hue-rotate(180deg)]',
    highlightBlend: 'mix-blend-screen',
  },
};
