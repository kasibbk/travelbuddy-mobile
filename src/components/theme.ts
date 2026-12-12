import Storage from "expo-sqlite/kv-store";

// Two colour palettes. The choice is read synchronously at startup (before any screen styles are built),
// so switching palettes in Settings saves the choice and restarts the app.
// Key names are shared by both palettes so no screen needs renaming.
export type PaletteKey = "forest" | "coastal";
export const PALETTE_STORAGE_KEY = "travelbuddy.palette";

type Palette = {
  ink: string; forest: string; forestDark: string; leaf: string; lime: string; orange: string; accentDeep: string;
  paper: string; surface: string; line: string; hair: string; muted: string; subtle: string; paleGreen: string;
  danger: string; onBadge: string; onAvatar: string; track: string; sky: string;
  // Meaning colours (Apple-style: colour says what something *is*, not decoration).
  // Coastal maps them to the photo: sea = act, ground = go/live, sky = place, mud = waiting.
  success: string; successTint: string; onSuccessTint: string;     // live, confirmed, accepted, start point
  attention: string; attentionTint: string; onAttentionTint: string; // pending, unread counts, destination
  info: string; infoTint: string; onInfoTint: string;               // location, maps, nearby, tips
  mapRoute: string; mapRouteDone: string; mapStart: string; mapEnd: string; mapMe: string; mapFriend: string;
};

const PALETTES: Record<PaletteKey, Palette> = {
  // Forest + ochre (the current look).
  forest: {
    ink: "#14302A", forest: "#1F5B45", forestDark: "#174735", leaf: "#7FA38A", lime: "#E2A93B", orange: "#E2A93B",
    accentDeep: "#B07714", paper: "#F6F7F1", surface: "#FFFFFF", line: "#E1E8DE", hair: "#EDF1E9", muted: "#5C6E65",
    subtle: "#8FA096", paleGreen: "#E4EFE6", danger: "#9B493C", onBadge: "#14302A", onAvatar: "#14302A",
    track: "#E9EEE7", sky: "#9CBEE6",
    success: "#2F8A57", successTint: "#E3F1E4", onSuccessTint: "#1F6B3A",
    attention: "#E2A93B", attentionTint: "#FBEFD9", onAttentionTint: "#8A5A0C",
    info: "#7FA38A", infoTint: "#E4EFE6", onInfoTint: "#1F5B45",
    mapRoute: "#1F5B45", mapRouteDone: "#89968E", mapStart: "#1F5B45", mapEnd: "#E2A93B", mapMe: "#276EF1", mapFriend: "#1F5B45",
  },
  // Coastal: ocean bay #608C86, clear skies #9CBEE6, prairie #B2B854, warm hay #A5771F.
  // Ocean bay is deepened a little for buttons so white text on it stays readable (WCAG contrast).
  coastal: {
    ink: "#1B3431", forest: "#4A7770", forestDark: "#3B625C", leaf: "#608C86", lime: "#B2B854", orange: "#A5771F",
    accentDeep: "#A5771F", paper: "#F4F7F7", surface: "#FFFFFF", line: "#DCE6E5", hair: "#E9EFEF", muted: "#566966",
    subtle: "#8B9C99", paleGreen: "#E2EEEC", danger: "#9B493C", onBadge: "#FFFFFF", onAvatar: "#1B3431",
    track: "#E4ECEB", sky: "#9CBEE6",
    // Ground: prairie. Text on prairie is too faint in white, so chips use a deep olive on a pale prairie tint.
    success: "#B2B854", successTint: "#EEF1D4", onSuccessTint: "#555A17",
    // Mud: warm hay.
    attention: "#A5771F", attentionTint: "#F5EBD8", onAttentionTint: "#6E4E12",
    // Sky: clear skies (deepened for icons so they stay visible on white).
    info: "#5E8FC7", infoTint: "#E7EFFA", onInfoTint: "#2D5786",
    // Map: the sea is the road you take; you start on the ground, end at the hay barn, sky-blue is you.
    mapRoute: "#608C86", mapRouteDone: "#A9B8B6", mapStart: "#8E9437", mapEnd: "#A5771F", mapMe: "#5E8FC7", mapFriend: "#4A7770",
  },
};

export const PALETTE_OPTIONS: { key: PaletteKey; label: string; swatches: string[] }[] = [
  { key: "forest", label: "Forest", swatches: ["#1F5B45", "#7FA38A", "#E2A93B", "#E4EFE6"] },
  { key: "coastal", label: "Coastal", swatches: ["#608C86", "#9CBEE6", "#B2B854", "#A5771F"] },
];

function readPalette(): PaletteKey {
  try {
    const stored = Storage.getItemSync(PALETTE_STORAGE_KEY);
    return stored === "coastal" ? "coastal" : "forest";
  } catch {
    return "forest";
  }
}

export const activePalette: PaletteKey = readPalette();
export const colors: Palette = PALETTES[activePalette];

export function savePalette(key: PaletteKey) {
  try { Storage.setItemSync(PALETTE_STORAGE_KEY, key); } catch { /* falls back to Forest */ }
}
