// Dialess design tokens: black, grey and white. Light blue only for the user's own bubbles.
// Green / yellow / red only for status: confirmed, needs attention, not done.
export const light = {
  bg: '#F5F5F5', surface: '#FFFFFF', surface2: '#EFEFEF', surface3: '#E0E0E0',
  text: '#0A0A0A', text2: '#4D4D4D', muted: '#8C8C8C', line: '#E6E6E6',
  accent: '#0A0A0A', accentInk: '#FFFFFF', accentSoft: '#EDEDED',
  ok: '#12A150', okSoft: '#E3F6EA', warn: '#C27A00', warnSoft: '#FFF3D9', bad: '#E0364C', badSoft: '#FDE7EA',
  end: '#E0364C',
  aiBubble: '#FFFFFF', themBubble: '#EBEBEB', youBubble: '#CFE8FF', youInk: '#0A0A0A',
  shadow: 'rgba(0,0,0,0.07)',
  dark: false,
};
export type Theme = typeof light;
export const dark: Theme = {
  bg: '#0A0A0A', surface: '#161616', surface2: '#1F1F1F', surface3: '#2E2E2E',
  text: '#F5F5F5', text2: '#BDBDBD', muted: '#808080', line: '#262626',
  accent: '#F5F5F5', accentInk: '#0A0A0A', accentSoft: '#242424',
  ok: '#3DD68C', okSoft: '#10301F', warn: '#F5B544', warnSoft: '#33270C', bad: '#FF6B7D', badSoft: '#3A1219',
  end: '#E0364C',
  aiBubble: '#1F1F1F', themBubble: '#262626', youBubble: '#9FD0FF', youInk: '#0A0A0A',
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
