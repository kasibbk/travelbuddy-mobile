#!/usr/bin/env node
// Swaps react-native's Text and TextInput for AppText / AppTextInput in every .tsx file under src/,
// by aliasing the import, so no JSX has to change. Safe to run twice.
// Run from the repo root:  node scripts/use-app-text.mjs --dry-run   then   node scripts/use-app-text.mjs
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

const dryRun = process.argv.includes("--dry-run");
const srcRoot = join(process.cwd(), "src");
const target = join(srcRoot, "components", "app-text");
const skip = ["components/app-text.tsx", "components/font-provider.tsx"];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (name.endsWith(".tsx")) yield path;
  }
}

let changed = 0;
for (const file of walk(srcRoot)) {
  const rel = relative(srcRoot, file).split(sep).join("/");
  if (skip.includes(rel)) continue;
  const source = readFileSync(file, "utf8");
  if (/from\s+["'][^"']*app-text["']/.test(source)) continue;

  const match = source.match(/import\s*\{([^}]*)\}\s*from\s*["']react-native["'];?/);
  if (!match) continue;
  const names = match[1].split(",").map((name) => name.trim()).filter(Boolean);
  const aliases = [];
  if (names.includes("Text")) aliases.push("AppText as Text");
  if (names.includes("TextInput")) aliases.push("AppTextInput as TextInput");
  if (!aliases.length) continue;

  const remaining = names.filter((name) => name !== "Text" && name !== "TextInput");
  let path = relative(dirname(file), target).split(sep).join("/");
  if (!path.startsWith(".")) path = "./" + path;
  const rnImport = remaining.length ? `import { ${remaining.join(", ")} } from "react-native";\n` : "";
  const replacement = `${rnImport}import { ${aliases.join(", ")} } from "${path}";`;

  const next = source.replace(match[0], replacement);
  changed += 1;
  if (!dryRun) writeFileSync(file, next);
  console.log(`${dryRun ? "would update" : "updated"} src/${rel}`);
}
console.log(`\n${changed} files ${dryRun ? "would change" : "changed"}. Next: npx tsc --noEmit`);