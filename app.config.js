const fs = require("node:fs");
const path = require("node:path");

// Set LOCAL_DEVICE_BUILD=1 when building to your own iPhone with a free Apple account.
// It uses a different bundle id and skips push notifications, which free accounts cannot register.
const LOCAL_DEVICE_BUILD = process.env.LOCAL_DEVICE_BUILD === "1";
const pluginName = (plugin) => (Array.isArray(plugin) ? plugin[0] : plugin);

module.exports = ({ config }) => {
  const android = { ...config.android };
  const ios = { ...config.ios };
  const googleServicesFile = path.join(__dirname, "google-services.json");
  let plugins = [...(config.plugins ?? []), "@maplibre/maplibre-react-native", "expo-font"];
  plugins.push("./plugins/with-call-notification-routing");
  plugins.push("./plugins/with-prefer-ipv4-dns");
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const googleMapsPluginOptions = {};

  if (process.env.GOOGLE_MAPS_ANDROID_API_KEY) {
    googleMapsPluginOptions.androidGoogleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  }
  if (process.env.GOOGLE_MAPS_IOS_API_KEY) {
    googleMapsPluginOptions.iosGoogleMapsApiKey = process.env.GOOGLE_MAPS_IOS_API_KEY;
  }
  if (Object.keys(googleMapsPluginOptions).length > 0) {
    plugins.push(["react-native-maps", googleMapsPluginOptions]);
  }

  if (fs.existsSync(googleServicesFile)) {
    android.googleServicesFile = "./google-services.json";
  } else {
    delete android.googleServicesFile;
  }

  plugins.push([
    "expo-callkit-telecom",
    {
      supportsVideo: false,
      includesCallsInRecents: false,
      fulfillAnswerCallTimeout: 45,
      microphonePermission: "TravelBuddy uses your microphone for voice calls.",
      notificationIconAndroid: "./plugins/call-notification-icon.xml",
      notificationStringsAndroid: {
        default: {
          channelIncomingName: "TravelBuddy incoming calls",
          channelIncomingDescription: "Incoming voice calls from TravelBuddy",
          channelOngoingName: "TravelBuddy calls",
          channelOngoingDescription: "Ongoing TravelBuddy voice calls",
          incomingCall: "TravelBuddy call",
          answer: "Answer",
          decline: "Decline",
          ongoingCall: "Voice call in progress",
        },
      },
      ...(supabaseUrl ? { androidEventReceiver: ".CallEndedReceiver" } : {}),
    },
  ]);
  if (supabaseUrl) {
    plugins.push(["./plugins/with-call-ended-receiver", { supabaseUrl }]);
  }
  android.minSdkVersion = Math.max(android.minSdkVersion ?? 26, 26);
  ios.deploymentTarget = "16.0";

  if (LOCAL_DEVICE_BUILD) {
    ios.bundleIdentifier = "com.swaroop.travelbuddy.dev";
    if (ios.entitlements) {
      const { "aps-environment": _aps, ...rest } = ios.entitlements;
      ios.entitlements = rest;
    }
    plugins = plugins.filter((plugin) => !["expo-notifications", "expo-callkit-telecom", "./plugins/with-call-ended-receiver", "./plugins/with-call-notification-routing"].includes(pluginName(plugin)));
  }

  return { ...config, android, ios, plugins };
};