package com.qbrowse.android.data

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.ServiceConnection
import android.os.Build
import android.os.IBinder
import androidx.localbroadcastmanager.content.LocalBroadcastManager
import com.qbrowse.android.engine.GeckoEngine
import com.qbrowse.android.model.TorConnectionState
import com.qbrowse.android.model.TorExitCountry
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import net.freehaven.tor.control.TorControlConnection
import org.torproject.jni.TorService

class TorManager(
    private val context: Context,
    private val scope: CoroutineScope,
) {
    private val appContext = context.applicationContext
    private val _state = MutableStateFlow(TorConnectionState())
    val state: StateFlow<TorConnectionState> = _state.asStateFlow()

    private var torService: TorService? = null
    private var isBound = false
    private var receiverRegistered = false
    private var pollJob: Job? = null
    private var proxyAppliedPort: Int = 0

    private val statusReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            val status = intent?.getStringExtra(TorService.EXTRA_STATUS).orEmpty()
            if (status.isNotBlank()) {
                _state.update {
                    val pct = if (status == TorService.STATUS_ON) 100 else it.bootstrapPercent
                    it.copy(status = status, bootstrapPercent = pct, error = null)
                }
                if (status == TorService.STATUS_ON) {
                    syncControlDetailsAndProxy()
                }
            }
        }
    }

    private val serviceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            val binder = service as? TorService.LocalBinder ?: return
            torService = binder.service
            isBound = true
            startPollingStatus()
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            torService = null
            isBound = false
            pollJob?.cancel()
            proxyAppliedPort = 0
            _state.update {
                it.copy(
                    status = "ERROR",
                    bootstrapPercent = 0,
                    error = "Tor service disconnected",
                )
            }
        }
    }

    fun startTor(exitCountry: TorExitCountry = _state.value.exitCountry) {
        GeckoEngine.setTorProxyPort(0, required = true)
        _state.update {
            it.copy(
                status = "STARTING",
                bootstrapPercent = 5,
                exitCountry = exitCountry,
                error = null,
            )
        }
        if (!receiverRegistered) {
            runCatching {
                LocalBroadcastManager.getInstance(appContext).registerReceiver(
                    statusReceiver,
                    IntentFilter(TorService.ACTION_STATUS),
                )
                receiverRegistered = true
            }
        }
        val intent = Intent(appContext, TorService::class.java).apply {
            action = TorService.ACTION_START
        }
        runCatching {
            if (!isBound) {
                appContext.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE)
            }
        }.onFailure { err ->
            _state.update { it.copy(status = "ERROR", error = err.message ?: "Failed to start Tor") }
        }
    }

    fun stopTor() {
        pollJob?.cancel()
        pollJob = null
        runCatching { clearWebViewProxy() }
        if (receiverRegistered) {
            runCatching {
                LocalBroadcastManager.getInstance(appContext).unregisterReceiver(statusReceiver)
            }
            receiverRegistered = false
        }
        if (isBound) {
            runCatching { appContext.unbindService(serviceConnection) }
            isBound = false
        }
        runCatching {
            appContext.stopService(Intent(appContext, TorService::class.java))
        }
        torService = null
        proxyAppliedPort = 0
        _state.value = TorConnectionState()
    }

    fun requestNewIdentity(onDone: (Boolean) -> Unit = {}) {
        scope.launch(Dispatchers.IO) {
            val ok = runCatching {
                val conn: TorControlConnection? = torService?.torControlConnection
                conn?.signal("NEWNYM")
                conn != null
            }.getOrDefault(false)
            onDone(ok)
        }
    }

    fun setExitCountry(country: TorExitCountry, onDone: (Boolean) -> Unit = {}) {
        _state.update { it.copy(exitCountry = country) }
        scope.launch(Dispatchers.IO) {
            val ok = applyExitCountryToControl(country)
            onDone(ok)
        }
    }

    private fun startPollingStatus() {
        pollJob?.cancel()
        pollJob = scope.launch(Dispatchers.IO) {
            val startedAtMs = System.currentTimeMillis()
            var exitCountryApplied = false
            while (true) {
                if (System.currentTimeMillis() - startedAtMs > 60_000L) {
                    _state.update {
                        it.copy(
                            status = "ERROR",
                            error = "Tor bootstrap timed out. Tap Retry to try again.",
                        )
                    }
                    break
                }
                val conn = torService?.torControlConnection
                if (conn != null) {
                    val phase = runCatching { conn.getInfo("status/bootstrap-phase") }.getOrNull().orEmpty()
                    val pct = Regex("PROGRESS=(\\d+)").find(phase)?.groupValues?.getOrNull(1)?.toIntOrNull()
                    val socksRaw = runCatching { conn.getConf("SocksPort").firstOrNull()?.value }.getOrNull().orEmpty()
                    val port = socksRaw.substringBefore(" ").toIntOrNull()?.takeIf { it in 1..65535 } ?: 9050

                    if (!exitCountryApplied && _state.value.exitCountry != TorExitCountry.AUTO) {
                        exitCountryApplied = applyExitCountryToControl(_state.value.exitCountry)
                    }

                    val resolvedPct = pct ?: _state.value.bootstrapPercent
                    val resolvedStatus = if (resolvedPct >= 100) "ON" else "STARTING"
                    _state.update {
                        it.copy(
                            status = resolvedStatus,
                            bootstrapPercent = resolvedPct,
                            socksPort = port,
                            error = null,
                        )
                    }
                    if (resolvedPct >= 100 && proxyAppliedPort != port) {
                        applyWebViewProxy(port)
                    }
                    if (resolvedPct >= 100) break
                }
                delay(700L)
            }
        }
    }

    private fun syncControlDetailsAndProxy() {
        scope.launch(Dispatchers.IO) {
            val conn = torService?.torControlConnection ?: return@launch
            val socksRaw = runCatching { conn.getConf("SocksPort").firstOrNull()?.value }.getOrNull().orEmpty()
            val port = socksRaw.substringBefore(" ").toIntOrNull()?.takeIf { it in 1..65535 } ?: 9050
            if (_state.value.exitCountry != TorExitCountry.AUTO) {
                applyExitCountryToControl(_state.value.exitCountry)
            }
            _state.update { it.copy(status = "ON", bootstrapPercent = 100, socksPort = port) }
            if (proxyAppliedPort != port) {
                applyWebViewProxy(port)
            }
        }
    }

    private fun applyExitCountryToControl(country: TorExitCountry): Boolean {
        val conn = torService?.torControlConnection ?: return false
        return runCatching {
            if (country.code.isNullOrBlank()) {
                conn.resetConf(listOf("ExitNodes", "StrictNodes"))
            } else {
                conn.setConf("ExitNodes", "{${country.code}}")
                conn.setConf("StrictNodes", "1")
            }
            conn.signal("NEWNYM")
            true
        }.getOrDefault(false)
    }

    private fun applyWebViewProxy(socksPort: Int) {
        proxyAppliedPort = socksPort
        GeckoEngine.setTorProxyPort(socksPort, required = true)
    }

    private fun clearWebViewProxy() {
        proxyAppliedPort = 0
        GeckoEngine.setTorProxyPort(0, required = false)
    }
}
