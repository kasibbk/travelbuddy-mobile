import type { ComponentRef, Ref } from "react";
import { Text, TextInput, type TextInputProps, type TextProps } from "react-native";
import { useAppFont } from "./font-provider";
import { resolveFontStyle, type FontKey } from "../lib/fonts";

// Drop-in replacements for react-native's Text and TextInput that follow the font chosen in Settings.
// `fontKey` previews a specific font (used by the font picker).
type AppTextProps = TextProps & { fontKey?: FontKey; ref?: Ref<ComponentRef<typeof Text>> };
type AppTextInputProps = TextInputProps & { fontKey?: FontKey; ref?: Ref<ComponentRef<typeof TextInput>> };

export function AppText({ style, fontKey, ...props }: AppTextProps) {
  const font = useAppFont();
  return <Text {...props} style={[style, resolveFontStyle(style, fontKey ?? font.fontKey, font.fontsReady)]} />;
}

export function AppTextInput({ style, fontKey, ...props }: AppTextInputProps) {
  const font = useAppFont();
  return <TextInput {...props} style={[style, resolveFontStyle(style, fontKey ?? font.fontKey, font.fontsReady)]} />;
}