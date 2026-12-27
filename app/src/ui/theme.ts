// Dialess design tokens: Quiet. Warm paper and ink, hairlines instead of shadows, the system
// typeface, short calm motion. Colour only for status: confirmed, needs attention, not done.
// Same palette as the website (web/styles.css, "Quiet").
//
// On iOS 26+ glass surfaces use the system material (see glass.tsx); `glass*` and `rim` are the
// translucent fallback for Android and older iPhones. `surface2` / `surface3` are translucent
// fills that sit inside glass (number fields, limit rows, avatars).
export const light = {
  bg: '#F7F6F3', surface: '#FFFFFF', surface2: 'rgba(20,19,17,0.05)', surface3: 'rgba(20,19,17,0.14)',
  raised: '#FFFFFF',
  text: '#141311', text2: '#4E4C48', muted: '#8D8A84', line: 'rgba(20,19,17,0.09)',
  accent: '#141311', accentInk: '#FFFFFF', accentSoft: 'rgba(20,19,17,0.06)',
  ok: '#2E7A4E', okSoft: 'rgba(46,122,78,0.09)', warn: '#9A6700', warnSoft: 'rgba(154,103,0,0.09)', bad: '#B03A32', badSoft: 'rgba(176,58,50,0.08)',
  end: '#B03A32',
  aiBubble: 'rgba(20,19,17,0.045)', themBubble: 'rgba(20,19,17,0.045)', youBubble: '#141311', youInk: '#FFFFFF',
  // Surfaces (the names come from the earlier glass design; they are solid now)
  glass: '#FFFFFF', glassThick: '#FFFFFF', glassClear: '#FFFFFF',
  glassTint: '#FFFFFF', rim: 'rgba(20,19,17,0.09)',
  field: '#FFFFFF', scrim: 'rgba(20,19,17,0.28)',
  backdrop: { base: '#F7F6F3', blobs: ['#F7F6F3', '#F7F6F3', '#F7F6F3'], strength: 0 },
  shadow: 'rgba(0,0,0,0)',
  dark: false,
};
export type Theme = typeof light;
export const dark: Theme = {
  bg: '#0F0F0E', surface: '#171716', surface2: 'rgba(255,255,255,0.06)', surface3: 'rgba(255,255,255,0.16)',
  raised: '#171716',
  text: '#ECEBE7', text2: '#B3B1AB', muted: '#7D7B76', line: 'rgba(255,255,255,0.08)',
  accent: '#ECEBE7', accentInk: '#141311', accentSoft: 'rgba(255,255,255,0.07)',
  ok: '#7CC495', okSoft: 'rgba(124,196,149,0.1)', warn: '#D9A44E', warnSoft: 'rgba(217,164,78,0.1)', bad: '#E2786F', badSoft: 'rgba(226,120,111,0.1)',
  end: '#E2786F',
  aiBubble: 'rgba(255,255,255,0.05)', themBubble: 'rgba(255,255,255,0.05)', youBubble: '#ECEBE7', youInk: '#141311',
  glass: '#171716', glassThick: '#1A1A19', glassClear: '#171716',
  glassTint: '#171716', rim: 'rgba(255,255,255,0.08)',
  field: '#171716', scrim: 'rgba(0,0,0,0.5)',
  backdrop: { base: '#0F0F0E', blobs: ['#0F0F0E', '#0F0F0E', '#0F0F0E'], strength: 0 },
  shadow: 'rgba(0,0,0,0)',
  dark: true,
};

// One typeface: the iPhone's own (SF Pro). Quiet weights; the 700/800 keys stay for older screens.
export const font = {
  400: 'System',
  500: 'System',
  600: 'System',
  700: 'System',
  800: 'System',
} as const;
export type Weight = keyof typeof font;

// The weight each key draws with: quiet, never heavier than semibold.
export const weight = { 400: '400', 500: '500', 600: '600', 700: '600', 800: '600' } as const;
