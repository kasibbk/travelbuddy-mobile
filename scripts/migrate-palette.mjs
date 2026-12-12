#!/usr/bin/env node
// Moves hard-coded old-palette colors to the new palette, fixes text colors on ochre badges,
// and lists orange backgrounds you should eyeball (white text on ochre is hard to read).
// Run from the repo root:  node scripts/migrate-palette.mjs --dry-run   then   node scripts/migrate-palette.mjs
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const dryRun = process.argv.includes("--dry-run");
const root = join(process.cwd(), "src");

const hexMap = {
  "#193A32": "#14302A", "#214E3D": "#1F5B45", "#719176": "#7FA38A", "#D4ED72": "#E2A93B",
  "#DF8054": "#E2A93B", "#F5F6F0": "#F6F7F1", "#E5E9E0": "#E1E8DE", "#7D8B82": "#5C6E65",
  "#A1AAA1": "#8FA096", "#E8EDDF": "#E4EFE6", "#EEF0E9": "#EDF1E9",
};

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.tsx?$/.test(name)) yield path;
  }
}

let files = 0;
const review = [];

for (const file of walk(root)) {
  const rel = relative(process.cwd(), file);
  if (rel.endsWith("components/theme.ts")) continue;
  const source = readFileSync(file, "utf8");
  let next = source;

  for (const [from, to] of Object.entries(hexMap)) next = next.replace(new RegExp(from, "gi"), to);
  // Text that sits on an ochre badge uses ink instead of white.
  next = next.replace(/\b(notificationBadgeText|badgeText|unreadBadgeText):\s*\{\s*color:\s*[^,}]+/g, "$1: { color: colors.onBadge");
  // Map pins use the deeper ochre so they stay readable on light backgrounds.
  next = next.replace(/<MapPin color=\{colors\.orange\}/g, "<MapPin color={colors.accentDeep}");

  next.split("\n").forEach((line, index) => {
    if (/backgroundColor:\s*colors\.orange/.test(line)) review.push(`${rel}:${index + 1}`);
  });

  if (next !== source) {
    files += 1;
    if (!dryRun) writeFileSync(file, next);
    console.log(`${dryRun ? "would update" : "updated"} ${rel}`);
  }
}

console.log(`\n${files} files ${dryRun ? "would change" : "changed"}.`);
if (review.length) {
  console.log("\nCheck these ochre backgrounds. If the text on them is white, change it to colors.onBadge:");
  review.forEach((entry) => console.log("  " + entry));
}