import { StyleSheet, type StyleProp, type TextStyle } from "react-native";

export const FONT_WEIGHTS = [400, 500, 600, 700, 800] as const;
export type FontWeightStep = (typeof FONT_WEIGHTS)[number];
type WeightNames = Record<FontWeightStep, string>;

// "current" keeps the original look: Georgia headings and the system font for body text.
export type FontKey = "current" | "jakarta" | "manrope" | "bricolage";
export const FONT_KEYS: FontKey[] = ["current", "jakarta", "manrope", "bricolage"];

export function isFontKey(value: unknown): value is FontKey {
  return typeof value === "string" && (FONT_KEYS as string[]).includes(value);
}

export const FONT_OPTIONS: { key: FontKey; label: string }[] = [
  { key: "current", label: "Current · Georgia headings" },
  { key: "jakarta", label: "Plus Jakarta Sans" },
  { key: "manrope", label: "Manrope" },
  { key: "bricolage", label: "Bricolage Grotesque + DM Sans" },
];

const jakarta: WeightNames = { 400: "PlusJakartaSans_400Regular", 500: "PlusJakartaSans_500Medium", 600: "PlusJakartaSans_600SemiBold", 700: "PlusJakartaSans_700Bold", 800: "PlusJakartaSans_800ExtraBold" };
const manrope: WeightNames = { 400: "Manrope_400Regular", 500: "Manrope_500Medium", 600: "Manrope_600SemiBold", 700: "Manrope_700Bold", 800: "Manrope_800ExtraBold" };
const bricolage: WeightNames = { 400: "BricolageGrotesque_400Regular", 500: "BricolageGrotesque_500Medium", 600: "BricolageGrotesque_600SemiBold", 700: "BricolageGrotesque_700Bold", 800: "BricolageGrotesque_800ExtraBold" };
const dmSans: WeightNames = { 400: "DMSans_400Regular", 500: "DMSans_500Medium", 600: "DMSans_600SemiBold", 700: "DMSans_700Bold", 800: "DMSans_800ExtraBold" };

// Heading weight and tracking match travelbuddy-palette-font-test.html.
const FAMILIES: Record<Exclude<FontKey, "current">, { heading: WeightNames; body: WeightNames; headingWeight: FontWeightStep; headingTracking: number }> = {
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
  if (key === "current" || !fontsReady) return null;
  const flat = StyleSheet.flatten(style) ?? {};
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