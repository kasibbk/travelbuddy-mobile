const { withMainActivity } = require("@expo/config-plugins");

const answerAction = "expo.modules.callkittelecom.ACTION_ANSWER";
const callIdExtra = "expo.modules.callkittelecom.EXTRA_CALL_ID";
const routeMarker = "routeCallNotificationIntent";

module.exports = function withCallNotificationRouting(config) {
  return withMainActivity(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    if (contents.includes(routeMarker)) return modConfig;

    const onCreateCall = "    super.onCreate(null)";
    const mainComponentCall = '  override fun getMainComponentName(): String = "main"';
    if (!contents.includes(onCreateCall) || !contents.includes(mainComponentCall)) {
      throw new Error("Could not find the expected Expo MainActivity methods for call notification routing.");
    }

    contents = contents.replace(
      onCreateCall,
      `    routeCallNotificationIntent(intent)\n${onCreateCall}`,
    );
    contents = contents.replace(
      mainComponentCall,
      `  override fun onNewIntent(intent: android.content.Intent) {
    routeCallNotificationIntent(intent)
    setIntent(intent)
    super.onNewIntent(intent)
  }

  private fun routeCallNotificationIntent(intent: android.content.Intent) {
    if (intent.action == "${answerAction}") return
    val callId = intent.getStringExtra("${callIdExtra}") ?: return
    try {
      java.util.UUID.fromString(callId)
    } catch (_: IllegalArgumentException) {
      return
    }
    intent.data = android.net.Uri.parse("travelbuddy:///call/$callId")
  }

${mainComponentCall}`,
    );
    modConfig.modResults.contents = contents;
    return modConfig;
  });
};
