package com.travelbuddy.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class CallEndedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.getStringExtra("eventName") != "onCallEnded") return

    val session = try {
      val payload = intent.getStringExtra("payload") ?: return
      JSONObject(payload).optJSONObject("session") ?: return
    } catch (error: Exception) {
      Log.e(TAG, "Could not read the native call-end event", error)
      return
    }
    if (session.optString("origin") != "incoming") return

    val metadata = session.optJSONObject("incomingCallEvent")?.optJSONObject("metadata") ?: return
    val actionToken = metadata.optString("actionToken").takeIf { it.isNotBlank() } ?: return
    val pendingResult = goAsync()

    Thread {
      try {
        @Suppress("DEPRECATION")
        val applicationInfo = context.packageManager.getApplicationInfo(
          context.packageName,
          PackageManager.GET_META_DATA,
        )
        val supabaseUrl = applicationInfo.metaData?.getString(SUPABASE_URL_KEY)
          ?.trimEnd('/')
          ?.takeIf { it.startsWith("https://") }
          ?: throw IllegalStateException("Supabase URL is missing from Android app metadata.")

        val connection = URL("$supabaseUrl/functions/v1/process-call-action")
          .openConnection() as HttpURLConnection
        try {
          connection.requestMethod = "POST"
          connection.connectTimeout = 5_000
          connection.readTimeout = 5_000
          connection.doOutput = true
          connection.setRequestProperty("Content-Type", "application/json")
          connection.outputStream.use { output ->
            output.write(JSONObject().put("actionToken", actionToken).toString().toByteArray(Charsets.UTF_8))
          }
          val status = connection.responseCode
          if (status !in 200..299) {
            throw IllegalStateException("Call decline sync returned HTTP $status.")
          }
        } finally {
          connection.disconnect()
        }
      } catch (error: Exception) {
        Log.e(TAG, "Could not sync a native call decline", error)
      } finally {
        pendingResult.finish()
      }
    }.start()
  }

  companion object {
    private const val TAG = "CallEndedReceiver"
    private const val SUPABASE_URL_KEY = "com.travelbuddy.mobile.SUPABASE_URL"
  }
}
