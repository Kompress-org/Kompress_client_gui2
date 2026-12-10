package com.kompress.client

import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  private lateinit var contentView: View
  private var backCallback: OnBackPressedCallback? = null
  private var backPending = false

  override fun onCreate(savedInstanceState: Bundle?) {
    // The page starts black (index.html) until its theme loads, so the bars start with light icons.
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
    )
    super.onCreate(savedInstanceState)
    initKeyringContext(applicationContext)

    contentView = findViewById(android.R.id.content)
    contentView.setBackgroundColor(Color.BLACK)
    // The web view is kept out of the system bars, cutouts and keyboard. The padding shows the
    // content background, which follows the page theme through `setSystemBars`.
    ViewCompat.setOnApplyWindowInsetsListener(contentView) { view, windowInsets ->
      val bars = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      val ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
      view.setPadding(
        bars.left,
        bars.top,
        bars.right,
        maxOf(bars.bottom, ime.bottom),
      )
      WindowInsetsCompat.CONSUMED
    }
    ViewCompat.requestApplyInsets(contentView)
  }

  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(SystemBars(), "KompressAndroid")

    // Back first asks the page (src/lib/mobileViewport.ts) to close an open dialog or menu, or to
    // confirm unsaved changes before going back/exiting. Without an answer it behaves like Tauri's
    // default: back through the web history, then leave the app.
    val back = object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (backPending) return
        backPending = true
        val canGoBack = webView.canGoBack()
        webView.evaluateJavascript(
          "typeof window.__kompressAndroidBack === 'function' && window.__kompressAndroidBack($canGoBack) === true"
        ) { handled ->
          backPending = false
          when {
            handled == "true" -> Unit
            canGoBack -> webView.goBack()
            else -> dispatchDefaultBack()
          }
        }
      }
    }
    backCallback = back
    // Posted so it is registered after Tauri's own back handler; the latest callback runs first.
    webView.post { onBackPressedDispatcher.addCallback(this@MainActivity, back) }
  }

  private fun dispatchDefaultBack() {
    val callback = backCallback ?: return
    callback.isEnabled = false
    onBackPressedDispatcher.onBackPressed()
    callback.isEnabled = true
  }

  @Suppress("DEPRECATION")
  private fun applySystemBars(color: Int, dark: Boolean) {
    contentView.setBackgroundColor(color)
    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = !dark
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        isAppearanceLightNavigationBars = !dark
      }
    }
    // Below API 26, navigation bar icons stay white; add a dark scrim when the page is light.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      window.navigationBarColor = if (dark) Color.TRANSPARENT else Color.argb(0x80, 0x1b, 0x1b, 0x1b)
    }
  }

  private external fun initKeyringContext(context: android.content.Context)

  inner class SystemBars {
    @JavascriptInterface
    fun setSystemBars(red: Int, green: Int, blue: Int, dark: Boolean) {
      val color = Color.rgb(red.coerceIn(0, 255), green.coerceIn(0, 255), blue.coerceIn(0, 255))
      runOnUiThread { applySystemBars(color, dark) }
    }

    @JavascriptInterface
    fun leaveApp() {
      runOnUiThread { dispatchDefaultBack() }
    }
  }
}
