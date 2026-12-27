// Liquid Glass. On iOS 26+ every glass surface is the real system material (expo-glass-effect),
// so it refracts and catches light from whatever is behind it. Elsewhere (Android, older iPhones,
// Expo web) it falls back to a translucent fill with a bright rim, which reads the same way over
// the backdrop.
import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from '../lib/state';

function detect() {
  if (Platform.OS !== 'ios') return false;
  try { return isLiquidGlassAvailable() && isGlassEffectAPIAvailable(); } catch { return false; }
}
/** True when the system Liquid Glass material is drawing the glass. The Quiet design uses flat
 *  surfaces with a hairline everywhere, so it is off; detect() stays for a later return of glass. */
export const NATIVE_GLASS = false && detect();

export type GlassKind = 'regular' | 'clear' | 'thick';
type GlassProps = ViewProps & {
  /** regular: cards and controls. clear: very see-through, over busy areas. thick: sheets, panels, toasts (more opaque so dense text stays easy to read). */
  kind?: GlassKind;
  /** A tinted ("prominent") glass, e.g. black for the main button. */
  tint?: string;
  /** The glass reacts to touch (iOS 26). Use on buttons and chips. */
  interactive?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

export function Glass({ kind = 'regular', tint, interactive, style, children, ...rest }: GlassProps) {
  const t = useTheme();
  if (NATIVE_GLASS) {
    return (
      <GlassView {...rest} glassEffectStyle={kind === 'clear' ? 'clear' : 'regular'} tintColor={tint || (kind === 'thick' ? t.glassTint : undefined)}
        isInteractive={!!interactive} colorScheme={t.dark ? 'dark' : 'light'} style={style}>
        {children}
      </GlassView>
    );
  }
  const fill = tint || (kind === 'thick' ? t.glassThick : kind === 'clear' ? t.glassClear : t.glass);
  return (
    <View {...rest} style={[{ backgroundColor: fill, borderWidth: tint ? 0 : StyleSheet.hairlineWidth * 2, borderColor: t.rim }, style]}>
      {children}
    </View>
  );
}

// ---------- Backdrop ----------
// The soft light behind the glass: three large, blurred colour fields drifting slowly over a
// near-white (or near-black) base. Every screen draws its own copy, all driven by the same
// animation, so screens slide over each other without a seam.
const drift = [new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)];
let drifting = false;
function startDrift() {
  if (drifting) return;
  drifting = true;
  AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
    if (reduce) return;
    drift.forEach((v, i) => {
      const d = 14000 + i * 5000;
      Animated.loop(Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: d, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: d, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])).start();
    });
  }).catch(() => {});
}

export function Backdrop() {
  const t = useTheme();
  // Quiet: a plain paper (or ink) ground, nothing moving behind the content.
  if (!t.backdrop.strength) return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.backdrop.base }]} />;
  const { width: W, height: H } = useWindowDimensions();
  const id = useRef('bd' + Math.random().toString(36).slice(2, 8)).current;
  useEffect(startDrift, []);
  const b = t.backdrop;
  const fields = [
    { c: b.blobs[0], s: W * 1.35, x: -W * 0.55, y: -H * 0.14, dx: W * 0.22, dy: H * 0.06 },
    { c: b.blobs[1], s: W * 1.2, x: W * 0.3, y: H * 0.26, dx: -W * 0.24, dy: H * 0.08 },
    { c: b.blobs[2], s: W * 1.4, x: -W * 0.3, y: H * 0.6, dx: W * 0.16, dy: -H * 0.08 },
  ];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: b.base, overflow: 'hidden' }]}>
      {fields.map((f, i) => (
        <Animated.View key={i} style={{
          position: 'absolute', left: f.x, top: f.y, width: f.s, height: f.s,
          transform: [
            { translateX: drift[i].interpolate({ inputRange: [0, 1], outputRange: [0, f.dx] }) },
            { translateY: drift[i].interpolate({ inputRange: [0, 1], outputRange: [0, f.dy] }) },
          ],
        }}>
          <Svg width={f.s} height={f.s}>
            <Defs>
              <RadialGradient id={id + i} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={f.c} stopOpacity={b.strength} />
                <Stop offset="0.5" stopColor={f.c} stopOpacity={b.strength * 0.5} />
                <Stop offset="1" stopColor={f.c} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={f.s / 2} cy={f.s / 2} r={f.s / 2} fill={'url(#' + id + i + ')'} />
          </Svg>
        </Animated.View>
      ))}
    </View>
  );
}
