package ir.kingsfall.nard

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import ir.cafebazaar.poolakey.Connection
import ir.cafebazaar.poolakey.Payment
import ir.cafebazaar.poolakey.config.PaymentConfiguration
import ir.cafebazaar.poolakey.config.SecurityCheck
import ir.cafebazaar.poolakey.entity.PurchaseInfo
import ir.cafebazaar.poolakey.entity.PurchaseState
import ir.cafebazaar.poolakey.request.PurchaseRequest
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Only signed receipts confirmed by the server can be consumed. No balances are written here. */
class BazaarBilling(private val activity: ComponentActivity, private val web: WebView) {
    companion object {
        private const val ORIGIN = "https://appassets.androidplatform.net"
        private const val ENDPOINT = "https://bqgrtkziqvxxakeazoee.supabase.co/functions/v1/nard-bazaar-billing"
        private const val APIKEY = "sb_publishable_HAwCdx2OFGSLad6DyJDD8A_64JNem1r"
        private val PRICES = mapOf("Token20" to 500000L, "tokens_50" to 1000000L)
        private val UUID = Regex("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$")
    }
    private data class Operation(val id: String, val jwt: String, val action: String,
                                 val sku: String, val reply: JavaScriptReplyProxy)
    private val handler = Handler(Looper.getMainLooper())
    private val executor = Executors.newSingleThreadExecutor()
    private var active: Operation? = null
    private var connection: Connection? = null
    private var payment: Payment? = null
    private var closed = false
    private var timeout: Runnable? = null

    init {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "NardBazaar", setOf(ORIGIN),
                object : WebViewCompat.WebMessageListener {
                    override fun onPostMessage(view: WebView, message: androidx.webkit.WebMessageCompat,
                        sourceOrigin: Uri, isMainFrame: Boolean, replyProxy: JavaScriptReplyProxy) {
                        if (isMainFrame && sourceOrigin.toString().trimEnd('/') == ORIGIN && home()) {
                            receive(message.data ?: "", replyProxy)
                        }
                    }
                })
        }
    }

    private fun home(): Boolean {
        val u = Uri.parse(web.url ?: "")
        return u.scheme == "https" && u.host == "appassets.androidplatform.net" &&
            (u.port == -1 || u.port == 443) && (u.path == "/" || u.path == "/index.html")
    }
    private fun reply(proxy: JavaScriptReplyProxy, id: String, code: String) {
        try { proxy.postMessage(JSONObject().put("id", id).put("code", code).toString()) }
        catch (_: Exception) { /* navigation or process death: query inventory on next launch */ }
    }
    private fun receive(raw: String, proxy: JavaScriptReplyProxy) {
        if (closed || raw.length > 12000) return
        val req = try { JSONObject(raw) } catch (_: Exception) { return }
        val id = req.optString("id")
        if (!UUID.matches(id)) return
        if (!BuildConfig.NARD_BILLING_ENABLED) { reply(proxy, id, "disabled"); return }
        val jwt = req.optString("jwt")
        val action = req.optString("action")
        val sku = req.optString("sku")
        if (jwt.length !in 50..8000 || !jwt.matches(Regex("^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$")) ||
            action !in setOf("buy", "recover") || (action == "buy" && sku !in PRICES)) {
            reply(proxy, id, "invalid"); return
        }
        if (active != null) { reply(proxy, id, "busy"); return }
        val op = Operation(id, jwt, action, sku, proxy)
        active = op
        timeout = Runnable { finish(op, "pending") }.also { handler.postDelayed(it, 240000) }
        // Verify the live server gate and account before connecting to Bazaar.
        call(op, JSONObject().put("action", "status")) { result ->
            if (result?.optBoolean("enabled") == true) connect(op) else finish(op, "unavailable")
        }
    }

    private fun call(op: Operation, data: JSONObject, callback: (JSONObject?) -> Unit) {
        if (active !== op || closed) return
        executor.execute {
            var conn: HttpURLConnection? = null
            val result = try {
                conn = URL(ENDPOINT).openConnection() as HttpURLConnection
                conn.instanceFollowRedirects = false
                conn.connectTimeout = 15000
                conn.readTimeout = 50000
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Authorization", "Bearer " + op.jwt)
                conn.setRequestProperty("apikey", APIKEY)
                conn.setRequestProperty("Content-Type", "application/json")
                val bytes = data.toString().toByteArray(Charsets.UTF_8)
                conn.setFixedLengthStreamingMode(bytes.size)
                conn.outputStream.use { it.write(bytes) }
                if (conn.responseCode != 200) null
                else conn.inputStream.bufferedReader(Charsets.UTF_8).use { JSONObject(it.readText()) }
            } catch (_: Exception) { null } finally { conn?.disconnect() }
            handler.post { if (!closed && active === op) callback(result) }
        }
    }

    private fun connect(op: Operation) {
        if (active !== op || !home()) { finish(op, "pending"); return }
        try {
            val config = activity.assets.open("bazaar-billing-config.json").bufferedReader().use { JSONObject(it.readText()) }
            // Config is a public RSA key only; private API credentials stay on Supabase.
            val sdk = Payment(activity, PaymentConfiguration(SecurityCheck.Enable(config.getString("rsaPublicKey")), false))
            payment = sdk
            val c = sdk.connect {
                connectionSucceed { if (active === op) inventory(op, sdk) }
                connectionFailed { finish(op, "bazaar_unavailable") }
                disconnected { finish(op, "pending") }
            }
            if (active === op) connection = c else c.disconnect()
        } catch (_: Exception) { finish(op, "bazaar_unavailable") }
    }

    private fun inventory(op: Operation, sdk: Payment) {
        if (active !== op) return
        sdk.getPurchasedProducts {
            querySucceed { purchases ->
                if (active === op) {
                    val pending = purchases.filter { it.productId in PRICES && it.packageName == activity.packageName }
                    recoverNext(op, sdk, pending, 0, false)
                }
            }
            queryFailed { finish(op, "pending") }
        }
    }

    private fun recoverNext(op: Operation, sdk: Payment, list: List<PurchaseInfo>, index: Int, failed: Boolean) {
        if (active !== op) return
        if (index >= list.size) {
            if (failed) finish(op, "pending")
            else if (op.action == "recover") finish(op, if (list.isEmpty()) "no_pending" else "credited")
            else if (list.isNotEmpty()) finish(op, "recovered") // require a new explicit confirmation
            else begin(op, sdk)
            return
        }
        settle(op, sdk, list[index]) { ok ->
            recoverNext(op, sdk, list, index + 1, failed || !ok)
        }
    }

    private fun begin(op: Operation, sdk: Payment) {
        if (active !== op || !home()) { finish(op, "pending"); return }
        call(op, JSONObject().put("action", "begin").put("sku", op.sku)) { data ->
            val order = data?.optString("order_id") ?: ""
            if (data == null || !UUID.matches(order) || data.optString("sku") != op.sku ||
                data.optLong("amount_rial", -1) != PRICES[op.sku] || !home()) {
                finish(op, "unavailable"); return@call
            }
            try {
                sdk.purchaseProduct(activity.activityResultRegistry, PurchaseRequest(op.sku, order)) {
                    purchaseSucceed { info ->
                        if (active === op) {
                            if (info.productId != op.sku || info.payload != order) finish(op, "pending")
                            else settle(op, sdk, info) { ok -> finish(op, if (ok) "credited" else "pending") }
                        }
                    }
                    purchaseCanceled { finish(op, "canceled") }
                    purchaseFailed { finish(op, "pending") }
                    failedToBeginFlow { finish(op, "bazaar_unavailable") }
                }
            } catch (_: Exception) { finish(op, "pending") }
        }
    }

    private fun settle(op: Operation, sdk: Payment, info: PurchaseInfo, done: (Boolean) -> Unit) {
        if (active !== op) return
        if (info.productId !in PRICES || info.packageName != activity.packageName ||
            info.purchaseState != PurchaseState.PURCHASED || !UUID.matches(info.payload) ||
            info.purchaseToken.length !in 1..1000) { done(false); return }
        call(op, JSONObject().put("action", "settle").put("sku", info.productId)
            .put("purchaseToken", info.purchaseToken)) { data ->
            // Server must positively confirm both credit and the order ID. Never consume on a failure.
            if (data == null || !data.optBoolean("credited") || data.optString("order_id") != info.payload) {
                done(false); return@call
            }
            try {
                sdk.consumeProduct(info.purchaseToken) {
                    consumeSucceed { if (active === op) done(true) }
                    consumeFailed { if (active === op) done(false) }
                }
            } catch (_: Exception) { done(false) }
        }
    }

    private fun finish(op: Operation, code: String) {
        if (active !== op) return
        active = null
        timeout?.let { handler.removeCallbacks(it) }
        timeout = null
        val c = connection
        connection = null
        payment = null
        try { c?.disconnect() } catch (_: Exception) {}
        reply(op.reply, op.id, code)
    }

    fun onResume() {
        if (!closed && home()) web.evaluateJavascript("window.dispatchEvent(new Event('nard-bazaar-resume'))", null)
    }

    fun close() {
        closed = true
        active?.let { finish(it, "pending") }
        executor.shutdownNow()
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.removeWebMessageListener(web, "NardBazaar")
        }
    }
}
