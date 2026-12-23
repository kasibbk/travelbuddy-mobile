const fs = require("node:fs/promises");
const path = require("node:path");
const { withAndroidManifest, withDangerousMod } = require("@expo/config-plugins");

const pluginDirectory = path.dirname(require.resolve("./with-call-ended-receiver"));
const metadataName = "com.travelbuddy.mobile.SUPABASE_URL";

function withSupabaseUrlMetadata(config, supabaseUrl) {
  return withAndroidManifest(config, (modConfig) => {
    const application = modConfig.modResults.manifest.application?.[0];
    if (!application) throw new Error("Android application node is missing from the manifest.");

    application["meta-data"] = application["meta-data"] || [];
    const existing = application["meta-data"].find((item) => item.$?.["android:name"] === metadataName);
    if (existing) {
      existing.$["android:value"] = supabaseUrl;
    } else {
      application["meta-data"].push({
        $: { "android:name": metadataName, "android:value": supabaseUrl },
      });
    }
    return modConfig;
  });
}

function withCallEndedReceiverSource(config) {
  return withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const packageName = modConfig.android.package;
      if (!packageName) throw new Error("Android package name is required for the call event receiver.");
      const sourceDirectory = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "java",
        ...packageName.split("."),
      );
      await fs.mkdir(sourceDirectory, { recursive: true });
      const source = await fs.readFile(path.join(pluginDirectory, "CallEndedReceiver.kt"), "utf8");
      await fs.writeFile(
        path.join(sourceDirectory, "CallEndedReceiver.kt"),
        source.replace("package com.travelbuddy.mobile", `package ${packageName}`),
      );
      return modConfig;
    },
  ]);
}

module.exports = function withCallEndedReceiver(config, { supabaseUrl }) {
  if (typeof supabaseUrl !== "string" || !supabaseUrl.startsWith("https://")) {
    throw new Error("EXPO_PUBLIC_SUPABASE_URL must be an HTTPS URL to configure native call actions.");
  }
  return withCallEndedReceiverSource(withSupabaseUrlMetadata(config, supabaseUrl));
};
