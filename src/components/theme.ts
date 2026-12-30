import { getSyncItem, setSyncItem } from "../lib/kv-storage";

// Colour palettes. The choice is read synchronously at startup (before any screen styles are built),
// so switching palettes in Settings saves the choice and restarts the app.
// Key names are shared by both palettes so no screen needs renaming.
export type PaletteKey =
  | "forest" | "coastal" | "ocean" | "midnight" | "mint" | "plum" | "lavender"
  | "rose" | "cherry" | "terracotta" | "saffron" | "graphite";
export const PALETTE_STORAGE_KEY = "travelbuddy.palette";

type Palette = {
  ink: string; forest: string; forestDark: string; leaf: string; lime: string; orange: string; accentDeep: string;
  paper: string; surface: string; line: string; hair: string; muted: string; subtle: string; paleGreen: string;
  danger: string; onBadge: string; onAvatar: string; track: string; sky: string;
  // Meaning colours (Apple-style: colour says what something *is*, not decoration).
  // Coastal maps them to the photo: sea = act, ground = go/live, sky = place, mud = waiting.
  success: string; successTint: string; onSuccessTint: string;     // live, confirmed, accepted, start point
  attention: string; attentionTint: string; onAttentionTint: string; // pending, unread counts, destination
  gold: string; goldTint: string; onGoldTint: string;               // host
  info: string; infoTint: string; onInfoTint: string;               // location, maps, nearby, tips
  mapRoute: string; mapRouteDone: string; mapStart: string; mapEnd: string; mapMe: string; mapFriend: string;
};

// --- Palette generator -------------------------------------------------------------------
// Each extra palette is built from a few seed colours, so every theme follows the same rules:
// neutral near-white backgrounds, one main colour for things you tap, and meaning colours
// (green = live/confirmed, accent = waiting/unread, blue = places) kept consistent.
function hexToRgb(hex: string) { return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); }
function mix(a: string, b: string, amountOfB: number) {
  const ca = hexToRgb(a); const cb = hexToRgb(b);
  return "#" + ca.map((v, i) => Math.round(v + (cb[i] - v) * amountOfB).toString(16).padStart(2, "0")).join("").toUpperCase();
}
function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const readableOn = (bg: string, dark: string) => ((1.05) / (luminance(bg) + 0.05) >= 3 ? "#FFFFFF" : dark);

type Seeds = { primary: string; accent: string; info?: string; success?: string; danger?: string };
function makePalette({ primary, accent, info = "#3B7DD8", success = "#2F8A57", danger = "#B3261E" }: Seeds): Palette {
  const ink = mix(primary, "#101314", 0.8);
  return {
    ink, forest: primary, forestDark: mix(primary, "#000000", 0.2), leaf: mix(primary, "#FFFFFF", 0.35),
    lime: accent, orange: accent, accentDeep: mix(accent, "#000000", 0.2),
    paper: mix(primary, "#F7F7F5", 0.96), surface: "#FFFFFF", line: mix(primary, "#E3E6E2", 0.9), hair: mix(primary, "#EFF1EE", 0.93),
    muted: mix(primary, "#5C6560", 0.85), subtle: mix(primary, "#939A96", 0.85), paleGreen: mix(primary, "#FFFFFF", 0.88),
    danger, onBadge: readableOn(accent, ink), onAvatar: ink, track: mix(primary, "#ECEEEA", 0.9), sky: info,
    success, successTint: mix(success, "#FFFFFF", 0.86), onSuccessTint: mix(success, "#000000", 0.35),
    attention: accent, attentionTint: mix(accent, "#FFFFFF", 0.85), onAttentionTint: mix(accent, "#000000", 0.45),
    gold: "#C4931D", goldTint: "#FFF1C9", onGoldTint: "#705100",
    info, infoTint: mix(info, "#FFFFFF", 0.88), onInfoTint: mix(info, "#000000", 0.4),
    mapRoute: primary, mapRouteDone: mix(primary, "#B8BDB9", 0.75), mapStart: success, mapEnd: accent, mapMe: info, mapFriend: primary,
  };
}

const PALETTES: Record<PaletteKey, Palette> = {
  // Forest + ochre (the current look).
  forest: {
    ink: "#14302A", forest: "#1F5B45", forestDark: "#174735", leaf: "#7FA38A", lime: "#E2A93B", orange: "#E2A93B",
    accentDeep: "#B07714", paper: "#F6F7F1", surface: "#FFFFFF", line: "#E1E8DE", hair: "#EDF1E9", muted: "#5C6E65",
    subtle: "#8FA096", paleGreen: "#E4EFE6", danger: "#9B493C", onBadge: "#14302A", onAvatar: "#14302A",
    track: "#E9EEE7", sky: "#9CBEE6",
    success: "#2F8A57", successTint: "#E3F1E4", onSuccessTint: "#1F6B3A",
    attention: "#E2A93B", attentionTint: "#FBEFD9", onAttentionTint: "#8A5A0C",
    gold: "#C4931D", goldTint: "#FFF1C9", onGoldTint: "#705100",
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
    gold: "#C4931D", goldTint: "#FFF1C9", onGoldTint: "#705100",
    // Sky: clear skies (deepened for icons so they stay visible on white).
    info: "#5E8FC7", infoTint: "#E7EFFA", onInfoTint: "#2D5786",
    // Map: the sea is the road you take; you start on the ground, end at the hay barn, sky-blue is you.
    mapRoute: "#608C86", mapRouteDone: "#A9B8B6", mapStart: "#8E9437", mapEnd: "#A5771F", mapMe: "#5E8FC7", mapFriend: "#4A7770",
  },
  // Blues
  ocean: makePalette({ primary: "#1F5FA8", accent: "#E8A33A", info: "#1E8C9A" }),          // deep sea blue + sand
  midnight: makePalette({ primary: "#3445A0", accent: "#F2B84B", info: "#2A93B8" }),       // indigo night + starlight gold
  mint: makePalette({ primary: "#0F7A6C", accent: "#E9915A", info: "#3B86D1" }),           // fresh teal + peach
  // Purples
  plum: makePalette({ primary: "#6B3FA0", accent: "#E06C8E", info: "#4A7FD6" }),           // rich purple + pink
  lavender: makePalette({ primary: "#6A58B0", accent: "#E5A14A", info: "#4E8BD8" }),       // soft violet + honey
  // Reds and warm tones
  rose: makePalette({ primary: "#A8336A", accent: "#E8A13A", info: "#4A82D0" }),           // raspberry rose + amber
  cherry: makePalette({ primary: "#B3263A", accent: "#E9A23B", info: "#3F7FD4", danger: "#7E1A12" }), // bold red; delete stays a darker brick red
  terracotta: makePalette({ primary: "#A84A26", accent: "#D9A13B", info: "#3F82C8", danger: "#8A2318" }), // clay road + desert sand
  saffron: makePalette({ primary: "#B4570F", accent: "#D94F6A", info: "#3F7FD4", danger: "#8A2318" }), // marigold orange + rose
  // Neutral
  graphite: makePalette({ primary: "#2E3238", accent: "#E8891F", info: "#3B7DD8" }),       // Apple-like black/grey + orange
};

export const PALETTE_OPTIONS: { key: PaletteKey; label: string }[] = [
  { key: "forest", label: "Forest" }, { key: "coastal", label: "Coastal" }, { key: "ocean", label: "Ocean" },
  { key: "midnight", label: "Midnight" }, { key: "mint", label: "Mint" }, { key: "plum", label: "Plum" },
  { key: "lavender", label: "Lavender" }, { key: "rose", label: "Rose" }, { key: "cherry", label: "Cherry" },
  { key: "terracotta", label: "Terracotta" }, { key: "saffron", label: "Saffron" }, { key: "graphite", label: "Graphite" },
];

/** Colours shown on the Settings picker for each palette: main, accent, meaning green, background tint. */
export function paletteSwatches(key: PaletteKey) {
  const palette = PALETTES[key];
  return { main: palette.forest, accent: palette.attention, light: palette.leaf, tint: palette.paleGreen };
}

function readPalette(): PaletteKey {
  try {
    const stored = getSyncItem(PALETTE_STORAGE_KEY);
    return stored && stored in PALETTES ? (stored as PaletteKey) : "forest";
  } catch {
    return "forest";
  }
}

export const activePalette: PaletteKey = readPalette();
export const colors: Palette = PALETTES[activePalette];

export function savePalette(key: PaletteKey) {
  try { setSyncItem(PALETTE_STORAGE_KEY, key); } catch { /* falls back to Forest */ }
}
