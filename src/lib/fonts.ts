import { StyleSheet, type StyleProp, type TextStyle } from "react-native";

export const FONT_WEIGHTS = [400, 500, 600, 700, 800] as const;
export type FontWeightStep = (typeof FONT_WEIGHTS)[number];
type WeightNames = Record<FontWeightStep, string>;

// "system" is SF Pro on iOS and Roboto on Android (Apple's own design default).
// "current" keeps the original look: Georgia headings and the system font for body text.
export type FontKey = "system" | "current" | "jakarta" | "manrope" | "bricolage";
export const FONT_KEYS: FontKey[] = ["system", "current", "jakarta", "manrope", "bricolage"];
export const DEFAULT_FONT_KEY: FontKey = "system";

export function isFontKey(value: unknown): value is FontKey {
  return typeof value === "string" && (FONT_KEYS as string[]).includes(value);
}

export const FONT_OPTIONS: { key: FontKey; label: string }[] = [
  { key: "system", label: "System · SF Pro / Roboto" },
  { key: "current", label: "Classic · Georgia headings" },
  { key: "jakarta", label: "Plus Jakarta Sans" },
  { key: "manrope", label: "Manrope" },
  { key: "bricolage", label: "Bricolage Grotesque + DM Sans" },
];

const jakarta: WeightNames = { 400: "PlusJakartaSans_400Regular", 500: "PlusJakartaSans_500Medium", 600: "PlusJakartaSans_600SemiBold", 700: "PlusJakartaSans_700Bold", 800: "PlusJakartaSans_800ExtraBold" };
const manrope: WeightNames = { 400: "Manrope_400Regular", 500: "Manrope_500Medium", 600: "Manrope_600SemiBold", 700: "Manrope_700Bold", 800: "Manrope_800ExtraBold" };
const bricolage: WeightNames = { 400: "BricolageGrotesque_400Regular", 500: "BricolageGrotesque_500Medium", 600: "BricolageGrotesque_600SemiBold", 700: "BricolageGrotesque_700Bold", 800: "BricolageGrotesque_800ExtraBold" };
const dmSans: WeightNames = { 400: "DMSans_400Regular", 500: "DMSans_500Medium", 600: "DMSans_600SemiBold", 700: "DMSans_700Bold", 800: "DMSans_800ExtraBold" };

// Heading weight and tracking match travelbuddy-palette-font-test.html.
const FAMILIES: Record<Exclude<FontKey, "current" | "system">, { heading: WeightNames; body: WeightNames; headingWeight: FontWeightStep; headingTracking: number }> = {
  jakarta: { heading: jakarta, body: jakarta, headingWeight: 700, headingTracking: -0.02 },
  manrope: { heading: manrope, body: manrope, headingWeight: 800, headingTracking: -0.02 },
  bricolage: { heading: bricolage, body: dmSans, headingWeight: 700, headingTracking: -0.025 },
};

function weightStep(weight: TextStyle["fontWeight"]): FontWeightStep {
  if (weight === "bold") return 700;
  if (weight === undefined || weight === "normal") return 400;
  const value = Number(weight);
  if (!Number.isFinite(value) || value <= 400) return 400;
  if (value <= 500) return 500;
  if (value <= 600) return 600;
  if (value <= 700) return 700;
  return 800;
}

// Turns the style a screen asked for into the family that matches the chosen font.
// Styles with fontFamily "Georgia" are the app's headings. Styles with any other explicit family are left alone.
export function resolveFontStyle(style: StyleProp<TextStyle>, key: FontKey, fontsReady: boolean): TextStyle | null {
  const flat = StyleSheet.flatten(style) ?? {};
  if (key === "system") {
    // Headings drop Georgia for the system font in a bold weight, like iOS large titles.
    return flat.fontFamily === "Georgia" ? { fontFamily: undefined, fontWeight: "700", letterSpacing: typeof flat.fontSize === "number" ? flat.fontSize * -0.012 : undefined } : null;
  }
  if (key === "current" || !fontsReady) return null;
  if (flat.fontFamily && flat.fontFamily !== "Georgia") return null;
  const family = FAMILIES[key];
  const isHeading = flat.fontFamily === "Georgia";
  const step = isHeading ? family.headingWeight : weightStep(flat.fontWeight);
  return {
    fontFamily: (isHeading ? family.heading : family.body)[step],
    fontWeight: "normal",
    ...(isHeading && typeof flat.fontSize === "number" ? { letterSpacing: flat.fontSize * family.headingTracking } : null),
  };
}

// ---------------------------------------------------------------------------
// Text sizes: Apple Human Interface Guidelines type scale.
// The screens were drawn with very small sizes (7-12pt). Each old size is mapped to the nearest
// Apple text style so nothing drops below 11pt, and body text sits at 15-17pt like native iOS apps.
// On top of that, the iOS/Android "Text size" accessibility setting scales everything (Dynamic Type),
// and Settings > Text size lets you nudge it for testing.
export const TYPE = {
  largeTitle: 34, title1: 28, title2: 22, title3: 20, headline: 17, body: 17,
  callout: 16, subheadline: 15, footnote: 13, caption1: 12, caption2: 11,
} as const;

const SIZE_MAP: [maxOld: number, apple: number][] = [
  [7, TYPE.caption2], [8, TYPE.caption1], [9, TYPE.footnote], [11, TYPE.subheadline],
  [12, TYPE.callout], [17, TYPE.body], [19, TYPE.title3], [23, TYPE.title2],
  [26, TYPE.title1], [33, TYPE.largeTitle],
];

export function appleSize(old: number): number {
  for (const [max, size] of SIZE_MAP) if (old <= max) return size;
  return old;
}

export type TextScaleKey = "small" | "default" | "large";
export const TEXT_SCALES: { key: TextScaleKey; label: string; factor: number }[] = [
  { key: "small", label: "Smaller", factor: 0.92 },
  { key: "default", label: "Default", factor: 1 },
  { key: "large", label: "Larger", factor: 1.12 },
];
export function isTextScaleKey(value: unknown): value is TextScaleKey {
  return TEXT_SCALES.some((option) => option.key === value);
}

// Scales fontSize and lineHeight together so lines never clip.
export function resolveSizeStyle(style: StyleProp<TextStyle>, factor: number): TextStyle | null {
  const flat = StyleSheet.flatten(style);
  if (!flat || typeof flat.fontSize !== "number") return null;
  const size = Math.round(appleSize(flat.fontSize) * factor);
  const ratio = size / flat.fontSize;
  return {
    fontSize: size,
    ...(typeof flat.lineHeight === "number" ? { lineHeight: Math.round(flat.lineHeight * ratio) } : null),
    ...(typeof flat.letterSpacing === "number" ? { letterSpacing: flat.letterSpacing * Math.min(ratio, 1.2) } : null),
  };
}
