import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFonts } from "expo-font";
import { FONT_ASSETS } from "../lib/font-assets";
import { DEFAULT_FONT_KEY, isFontKey, isTextScaleKey, TEXT_SCALES, type FontKey, type TextScaleKey } from "../lib/fonts";

const STORAGE_KEY = "travelbuddy.font";
const SCALE_KEY = "travelbuddy.textScale";

type FontContextValue = {
  fontKey: FontKey;
  fontsReady: boolean;
  setFontKey: (next: FontKey) => Promise<void>;
  textScale: TextScaleKey;
  textScaleFactor: number;
  setTextScale: (next: TextScaleKey) => Promise<void>;
};

const FontContext = createContext<FontContextValue>({
  fontKey: DEFAULT_FONT_KEY,
  fontsReady: false,
  setFontKey: async () => undefined,
  textScale: "default",
  textScaleFactor: 1,
  setTextScale: async () => undefined,
});

// The pick is stored on this device only.
export function FontProvider({ children }: PropsWithChildren) {
  const [fontKey, setFontKeyState] = useState<FontKey>(DEFAULT_FONT_KEY);
  const [textScale, setTextScaleState] = useState<TextScaleKey>("default");
  const [loaded, loadError] = useFonts(FONT_ASSETS);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => { if (isFontKey(stored)) setFontKeyState(stored); })
      .catch(() => undefined);
    AsyncStorage.getItem(SCALE_KEY)
      .then((stored) => { if (isTextScaleKey(stored)) setTextScaleState(stored); })
      .catch(() => undefined);
  }, []);

  const setTextScale = useCallback(async (next: TextScaleKey) => {
    setTextScaleState(next);
    try { await AsyncStorage.setItem(SCALE_KEY, next); } catch { /* still applies this session */ }
  }, []);

  const setFontKey = useCallback(async (next: FontKey) => {
    setFontKeyState(next);
    try { await AsyncStorage.setItem(STORAGE_KEY, next); } catch { /* still applies this session */ }
  }, []);

  const value = useMemo(
    () => ({
      fontKey, fontsReady: loaded && !loadError, setFontKey,
      textScale, textScaleFactor: TEXT_SCALES.find((option) => option.key === textScale)?.factor ?? 1, setTextScale,
    }),
    [fontKey, loaded, loadError, setFontKey, textScale, setTextScale],
  );

  return <FontContext.Provider value={value}>{children}</FontContext.Provider>;
}

export function useAppFont() {
  return useContext(FontContext);
}