package pt.orcamentopro.app

import android.app.Activity
import android.os.Bundle
import android.util.Log
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.TextView
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : Activity() {
    private lateinit var web: WebView
    private external fun startNodeWithArguments(arguments: Array<String>): Int

    companion object {
        init {
            System.loadLibrary("node")
            System.loadLibrary("native-lib")
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val status = TextView(this).apply {
            text = "ORÇAMENTO PRO\n\nA iniciar..."
            textSize = 18f
            setPadding(32, 48, 32, 32)
        }
        setContentView(status)

        try {
            val nodeDir = File(filesDir, "nodejs-project")
            val dataDir = File(filesDir, "orcamento-data")
            dataDir.mkdirs()
            copyAssetFolder("nodejs-project", nodeDir)

            Thread {
                try {
                    startNodeWithArguments(
                        arrayOf("node", File(nodeDir, "main.js").absolutePath, dataDir.absolutePath)
                    )
                } catch (e: Exception) {
                    Log.e("ORCAMENTO_PRO", "Erro Node", e)
                }
            }.start()

            Thread {
                var ready = false
                for (i in 0 until 60) {
                    try {
                        val c = URL("http://127.0.0.1:8787/api/health")
                            .openConnection() as HttpURLConnection
                        c.connectTimeout = 1000
                        c.readTimeout = 1000
                        ready = c.responseCode == 200
                        c.disconnect()
                        if (ready) break
                    } catch (_: Exception) {}
                    Thread.sleep(500)
                }

                runOnUiThread {
                    if (ready) {
                        web = WebView(this)
                        web.settings.javaScriptEnabled = true
                        web.settings.domStorageEnabled = true
                        web.settings.allowFileAccess = false
                        web.webViewClient = WebViewClient()
                        setContentView(web)
                        web.loadUrl("http://127.0.0.1:8787")
                    } else {
                        status.text = "Não foi possível iniciar o servidor. Fecha e volta a abrir a aplicação."
                    }
                }
            }.start()
        } catch (e: Exception) {
            Log.e("ORCAMENTO_PRO", "Erro na aplicação", e)
            status.text = "Erro: ${e.message}"
        }
    }

    private fun copyAssetFolder(path: String, dest: File) {
        val entries = assets.list(path)
        if (entries.isNullOrEmpty()) {
            dest.parentFile?.mkdirs()
            assets.open(path).use { input ->
                dest.outputStream().use { output -> input.copyTo(output) }
            }
        } else {
            dest.mkdirs()
            for (entry in entries) copyAssetFolder("$path/$entry", File(dest, entry))
        }
    }

    @Deprecated("Deprecated in Android")
    override fun onBackPressed() {
        if (::web.isInitialized && web.canGoBack()) web.goBack()
        else super.onBackPressed()
    }
}
