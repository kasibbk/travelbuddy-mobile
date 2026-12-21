import type { ComponentRef, Ref } from "react";
import { Text, TextInput, type TextInputProps, type TextProps } from "react-native";
import { useAppFont } from "./font-provider";
import { resolveFontStyle, resolveSizeStyle, type FontKey } from "../lib/fonts";

// Drop-in replacements for react-native's Text and TextInput.
// They follow the font and text size chosen in Settings, map old tiny sizes onto Apple's type scale,
// and grow with the phone's own Text Size / Dynamic Type setting (capped so layouts don't break).
// `fontKey` previews a specific font (used by the font picker).
type AppTextProps = TextProps & { fontKey?: FontKey; ref?: Ref<ComponentRef<typeof Text>> };
type AppTextInputProps = TextInputProps & { fontKey?: FontKey; ref?: Ref<ComponentRef<typeof TextInput>> };

const MAX_DYNAMIC_TYPE = 1.6;

export function AppText({ style, fontKey, maxFontSizeMultiplier = MAX_DYNAMIC_TYPE, ...props }: AppTextProps) {
  const font = useAppFont();
  return <Text {...props} maxFontSizeMultiplier={maxFontSizeMultiplier} style={[style, resolveSizeStyle(style, font.textScaleFactor), resolveFontStyle(style, fontKey ?? font.fontKey, font.fontsReady)]} />;
}

export function AppTextInput({ style, fontKey, maxFontSizeMultiplier = MAX_DYNAMIC_TYPE, ...props }: AppTextInputProps) {
  const font = useAppFont();
  return <TextInput {...props} maxFontSizeMultiplier={maxFontSizeMultiplier} style={[style, resolveSizeStyle(style, font.textScaleFactor), resolveFontStyle(style, fontKey ?? font.fontKey, font.fontsReady)]} />;
}
