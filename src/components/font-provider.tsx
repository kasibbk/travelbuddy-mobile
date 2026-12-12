import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFonts } from "expo-font";
import { FONT_ASSETS } from "../lib/font-assets";
import { isFontKey, type FontKey } from "../lib/fonts";

const STORAGE_KEY = "travelbuddy.font";

type FontContextValue = {
  fontKey: FontKey;
  fontsReady: boolean;
  setFontKey: (next: FontKey) => Promise<void>;
};

const FontContext = createContext<FontContextValue>({
  fontKey: "current",
  fontsReady: false,
  setFontKey: async () => undefined,
});

// The pick is stored on this device only.
export function FontProvider({ children }: PropsWithChildren) {
  const [fontKey, setFontKeyState] = useState<FontKey>("current");
  const [loaded, loadError] = useFonts(FONT_ASSETS);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => { if (isFontKey(stored)) setFontKeyState(stored); })
      .catch(() => undefined);
  }, []);

  const setFontKey = useCallback(async (next: FontKey) => {
    setFontKeyState(next);
    try { await AsyncStorage.setItem(STORAGE_KEY, next); } catch { /* still applies this session */ }
  }, []);

  const value = useMemo(
    () => ({ fontKey, fontsReady: loaded && !loadError, setFontKey }),
    [fontKey, loaded, loadError, setFontKey],
  );

  return <FontContext.Provider value={value}>{children}</FontContext.Provider>;
}

export function useAppFont() {
  return useContext(FontContext);
}