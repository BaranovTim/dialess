// Dialess design tokens: Liquid Glass. Black, grey and white glass over a soft, slowly drifting
// backdrop. Light blue only for the user's own bubbles. Green / yellow / red only for status:
// confirmed, needs attention, not done.
//
// On iOS 26+ glass surfaces use the system material (see glass.tsx); `glass*` and `rim` are the
// translucent fallback for Android and older iPhones. `surface2` / `surface3` are translucent
// fills that sit inside glass (number fields, limit rows, avatars).
export const light = {
  bg: '#ECEEF2', surface: 'rgba(255,255,255,0.62)', surface2: 'rgba(118,118,128,0.12)', surface3: 'rgba(118,118,128,0.24)',
  raised: 'rgba(255,255,255,0.94)',
  text: '#0A0A0A', text2: '#48484D', muted: '#86868B', line: 'rgba(0,0,0,0.08)',
  accent: '#0A0A0A', accentInk: '#FFFFFF', accentSoft: 'rgba(118,118,128,0.14)',
  ok: '#12A150', okSoft: 'rgba(18,161,80,0.14)', warn: '#C27A00', warnSoft: 'rgba(214,140,0,0.16)', bad: '#E0364C', badSoft: 'rgba(224,54,76,0.13)',
  end: '#E0364C',
  aiBubble: 'rgba(255,255,255,0.74)', themBubble: 'rgba(118,118,128,0.14)', youBubble: 'rgba(186,222,255,0.9)', youInk: '#0A0A0A',
  // Glass
  glass: 'rgba(255,255,255,0.56)', glassThick: 'rgba(248,249,251,0.9)', glassClear: 'rgba(255,255,255,0.32)',
  glassTint: 'rgba(255,255,255,0.45)', rim: 'rgba(255,255,255,0.88)',
  field: 'rgba(255,255,255,0.72)', scrim: 'rgba(16,18,24,0.22)',
  backdrop: { base: '#ECEEF2', blobs: ['#BCD6FF', '#DCD3F5', '#FFFFFF'], strength: 0.95 },
  shadow: 'rgba(0,0,0,0.07)',
  dark: false,
};
export type Theme = typeof light;
export const dark: Theme = {
  bg: '#07080A', surface: 'rgba(58,58,64,0.5)', surface2: 'rgba(118,118,128,0.22)', surface3: 'rgba(118,118,128,0.36)',
  raised: 'rgba(255,255,255,0.16)',
  text: '#F5F5F7', text2: '#C2C2C7', muted: '#8A8A90', line: 'rgba(255,255,255,0.09)',
  accent: '#F5F5F7', accentInk: '#0A0A0A', accentSoft: 'rgba(118,118,128,0.24)',
  ok: '#3DD68C', okSoft: 'rgba(61,214,140,0.16)', warn: '#F5B544', warnSoft: 'rgba(245,181,68,0.16)', bad: '#FF6B7D', badSoft: 'rgba(255,107,125,0.16)',
  end: '#E0364C',
  aiBubble: 'rgba(64,64,70,0.62)', themBubble: 'rgba(118,118,128,0.24)', youBubble: 'rgba(159,208,255,0.9)', youInk: '#0A0A0A',
  glass: 'rgba(40,40,44,0.58)', glassThick: 'rgba(22,22,25,0.9)', glassClear: 'rgba(40,40,44,0.3)',
  glassTint: 'rgba(18,18,20,0.45)', rim: 'rgba(255,255,255,0.14)',
  field: 'rgba(255,255,255,0.07)', scrim: 'rgba(0,0,0,0.42)',
  backdrop: { base: '#07080A', blobs: ['#173152', '#2A1E45', '#2B2D33'], strength: 0.9 },
  shadow: 'rgba(0,0,0,0.5)',
  dark: true,
};

export const font = {
  400: 'Figtree_400Regular',
  500: 'Figtree_500Medium',
  600: 'Figtree_600SemiBold',
  700: 'Figtree_700Bold',
  800: 'Figtree_800ExtraBold',
} as const;
export type Weight = keyof typeof font;
