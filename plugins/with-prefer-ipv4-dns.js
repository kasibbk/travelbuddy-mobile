const { withMainApplication } = require("@expo/config-plugins");

const marker = "configurePreferIpv4Dns";

function injectPreferIpv4Dns(contents) {
  if (contents.includes(marker)) return contents;

  const loadCall = "    loadReactNative(this)";
  const onConfigMethod = "  override fun onConfigurationChanged(newConfig: Configuration) {";
  if (!contents.includes(loadCall) || !contents.includes(onConfigMethod)) {
    throw new Error("Could not find the expected Expo MainApplication methods for IPv4-preferred DNS.");
  }

  contents = contents.replace(
    loadCall,
    `    ${marker}()\n${loadCall}`,
  );
  contents = contents.replace(
    onConfigMethod,
    `  private fun ${marker}() {
    val preferIpv4Dns = object : okhttp3.Dns {
      override fun lookup(hostname: String): List<java.net.InetAddress> =
        okhttp3.Dns.SYSTEM.lookup(hostname).sortedBy { it !is java.net.Inet4Address }
    }
    com.facebook.react.modules.network.OkHttpClientProvider.setOkHttpClientFactory {
      com.facebook.react.modules.network.OkHttpClientProvider
        .createClientBuilder(applicationContext)
        .dns(preferIpv4Dns)
        .build()
    }
  }

${onConfigMethod}`,
  );
  return contents;
}

module.exports = function withPreferIpv4Dns(config) {
  return withMainApplication(config, (modConfig) => {
    modConfig.modResults.contents = injectPreferIpv4Dns(modConfig.modResults.contents);
    return modConfig;
  });
};
