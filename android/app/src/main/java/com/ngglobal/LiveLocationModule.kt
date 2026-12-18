package com.ngglobal

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import java.io.File

class LiveLocationModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "LiveLocationModule"

    companion object {
        const val GPS_FIX_EVENT = "GpsFixUpdate"
        // A cached fix is shown instantly only if it is this fresh and this good
        private const val CACHED_FIX_MAX_AGE_MS = 30_000L
        private const val CACHED_FIX_MAX_ACCURACY = 50f
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val fusedClient by lazy { LocationServices.getFusedLocationProviderClient(reactContext) }

    // Single in-flight accurate-fix request (punch screen)
    private var fixCallback: LocationCallback? = null
    private var fixTimeout: Runnable? = null
    private var fixPromise: Promise? = null
    private var bestFix: Location? = null

    private fun hasLocationPermission(): Boolean =
        reactContext.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            reactContext.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun isMockFix(loc: Location): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) loc.isMock
        else @Suppress("DEPRECATION") loc.isFromMockProvider

    private fun fixAgeMs(loc: Location): Long =
        (SystemClock.elapsedRealtimeNanos() - loc.elapsedRealtimeNanos) / 1_000_000L

    private fun fixToMap(loc: Location, final: Boolean, source: String): WritableMap =
        Arguments.createMap().apply {
            putDouble("latitude", loc.latitude)
            putDouble("longitude", loc.longitude)
            putDouble("accuracy", if (loc.hasAccuracy()) loc.accuracy.toDouble() else -1.0)
            putBoolean("isMock", isMockFix(loc))
            putBoolean("final", final)
            putString("source", source)
            putDouble("ageMs", fixAgeMs(loc).toDouble())
        }

    private fun emitFix(loc: Location, final: Boolean, source: String) {
        try {
            reactContext.emitDeviceEvent(GPS_FIX_EVENT, fixToMap(loc, final, source))
        } catch (_: Exception) {}
    }

    private fun isBetter(candidate: Location, current: Location?): Boolean {
        if (current == null) return true
        if (!candidate.hasAccuracy()) return false
        if (!current.hasAccuracy()) return true
        return candidate.accuracy < current.accuracy
    }

    // Required by NativeEventEmitter on the JS side
    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Double) {}

    /**
     * Fast + accurate location for punching:
     *  1. A fresh cached fix (< 30s, <= 50m) is emitted at once, so the screen is ready immediately.
     *  2. High-accuracy GPS updates every second are emitted as they improve.
     *  3. Resolves as soon as accuracy <= targetAccuracy, or with the best fix after maxWaitMs.
     * Every fix carries isMock so the screen can block fake GPS.
     */
    @ReactMethod
    fun getAccurateLocation(targetAccuracy: Double, maxWaitMs: Double, promise: Promise) {
        mainHandler.post {
            if (!hasLocationPermission()) {
                promise.reject("NO_PERMISSION", "Location permission not granted")
                return@post
            }
            // A newer request replaces the older one (the older promise gets the best fix so far)
            finishAccurateFix()

            fixPromise = promise
            bestFix = null
            val target = targetAccuracy.toFloat().coerceAtLeast(5f)
            val waitMs = maxWaitMs.toLong().coerceIn(3_000L, 60_000L)

            try {
                fusedClient.lastLocation.addOnSuccessListener { cached ->
                    if (fixPromise !== promise || cached == null || isMockFix(cached)) return@addOnSuccessListener
                    if (fixAgeMs(cached) <= CACHED_FIX_MAX_AGE_MS && cached.hasAccuracy() &&
                        cached.accuracy <= CACHED_FIX_MAX_ACCURACY && isBetter(cached, bestFix)
                    ) {
                        bestFix = cached
                        emitFix(cached, false, "cache")
                    }
                }
            } catch (_: SecurityException) {}

            val callback = object : LocationCallback() {
                override fun onLocationResult(result: LocationResult) {
                    if (fixPromise !== promise) return
                    for (loc in result.locations) {
                        if (isMockFix(loc)) {
                            bestFix = loc
                            finishAccurateFix()
                            return
                        }
                        if (isBetter(loc, bestFix)) bestFix = loc
                        emitFix(loc, false, "gps")
                        if (loc.hasAccuracy() && loc.accuracy <= target) {
                            bestFix = loc
                            finishAccurateFix()
                            return
                        }
                    }
                }
            }
            fixCallback = callback
            try {
                val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 1_000L)
                    .setMinUpdateIntervalMillis(500L)
                    .setWaitForAccurateLocation(false)
                    .build()
                fusedClient.requestLocationUpdates(request, callback, Looper.getMainLooper())
            } catch (e: SecurityException) {
                finishAccurateFix()
                return@post
            }

            val timeout = Runnable { finishAccurateFix() }
            fixTimeout = timeout
            mainHandler.postDelayed(timeout, waitMs)
        }
    }

    /** Stops the in-flight request and resolves its promise with the best fix (or rejects if none). */
    private fun finishAccurateFix() {
        fixCallback?.let { cb -> try { fusedClient.removeLocationUpdates(cb) } catch (_: Exception) {} }
        fixCallback = null
        fixTimeout?.let { mainHandler.removeCallbacks(it) }
        fixTimeout = null
        val p = fixPromise ?: return
        fixPromise = null
        val best = bestFix
        bestFix = null
        if (best != null) {
            emitFix(best, true, "final")
            p.resolve(fixToMap(best, true, "final"))
        } else {
            p.reject("NO_FIX", "Could not get a GPS fix. Please check that Location is ON.")
        }
    }

    @ReactMethod
    fun cancelAccurateLocation() {
        mainHandler.post { finishAccurateFix() }
    }

    /**
     * Pre-warm: one high-accuracy fix in the background (e.g. when the dashboard opens), so the
     * punch screen later gets a fresh cached fix instantly. Never prompts for permission.
     */
    @ReactMethod
    fun warmUpLocation() {
        if (!hasLocationPermission()) return
        try {
            val req = CurrentLocationRequest.Builder()
                .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
                .setDurationMillis(20_000L)
                .setMaxUpdateAgeMillis(10_000L)
                .build()
            fusedClient.getCurrentLocation(req, null)
        } catch (_: Exception) {}
    }

    @ReactMethod
    fun startTracking(
        empCode: String,
        empName: String,
        compCode: String,
        baseUrl: String,
        apiKey: String,
        unitName: String,
        unitLat: Double,
        unitLon: Double,
        unitRadius: Double,
        promise: Promise?
    ) {
        try {
            val intent = Intent(reactContext, ShiftTrackingService::class.java).apply {
                action = ShiftTrackingService.ACTION_START
                putExtra(ShiftTrackingService.KEY_EMP_CODE, empCode)
                putExtra(ShiftTrackingService.KEY_EMP_NAME, empName)
                putExtra(ShiftTrackingService.KEY_COMP_CODE, compCode)
                putExtra(ShiftTrackingService.KEY_BASE_URL, baseUrl)
                putExtra(ShiftTrackingService.KEY_API_KEY, apiKey)
                putExtra(ShiftTrackingService.KEY_UNIT_NAME, unitName)
                putExtra(ShiftTrackingService.KEY_UNIT_LAT, unitLat)
                putExtra(ShiftTrackingService.KEY_UNIT_LON, unitLon)
                putExtra(ShiftTrackingService.KEY_UNIT_RADIUS, unitRadius)
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactContext.startForegroundService(intent)
            } else {
                reactContext.startService(intent)
            }
            promise?.resolve(true)
        } catch (e: Exception) {
            promise?.reject("START_TRACKING_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun stopTracking(promise: Promise?) {
        try {
            val intent = Intent(reactContext, ShiftTrackingService::class.java).apply {
                action = ShiftTrackingService.ACTION_STOP
            }
            reactContext.startService(intent)
            promise?.resolve(true)
        } catch (e: Exception) {
            try {
                reactContext.stopService(Intent(reactContext, ShiftTrackingService::class.java))
            } catch (_: Exception) {}
            promise?.resolve(false)
        }
    }

    @ReactMethod
    fun saveExcelToDownloads(fileName: String, content: String, promise: Promise) {
        try {
            val isXlsx = fileName.endsWith(".xlsx", ignoreCase = true)
            val safeName = if (isXlsx || fileName.endsWith(".xls", ignoreCase = true)) fileName else "$fileName.xlsx"
            val mimeType = if (isXlsx) {
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            } else {
                "application/vnd.ms-excel"
            }
            val bytes = if (isXlsx) {
                Base64.decode(content, Base64.DEFAULT)
            } else {
                content.toByteArray(Charsets.UTF_8)
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = reactContext.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("Could not create file in Downloads")
                resolver.openOutputStream(uri)?.use { out ->
                    out.write(bytes)
                    out.flush()
                } ?: throw IllegalStateException("Could not open output stream")

                val doneValues = ContentValues().apply {
                    put(MediaStore.Downloads.IS_PENDING, 0)
                }
                resolver.update(uri, doneValues, null, null)
                showDownloadNotification(safeName, uri, mimeType)
                promise.resolve("Downloads/$safeName")
            } else {
                @Suppress("DEPRECATION")
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                if (!dir.exists()) dir.mkdirs()
                val file = File(dir, safeName)
                file.writeBytes(bytes)
                showDownloadNotification(safeName, Uri.fromFile(file), mimeType)
                promise.resolve(file.absolutePath)
            }
        } catch (e: Exception) {
            promise.reject("EXCEL_SAVE_ERROR", e.message, e)
        }
    }

    private fun showDownloadNotification(fileName: String, fileUri: Uri, mimeType: String) {
        try {
            val nm = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val channelId = "ihms_downloads"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val ch = NotificationChannel(channelId, "Downloads", NotificationManager.IMPORTANCE_DEFAULT)
                nm.createNotificationChannel(ch)
            }
            val openIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(fileUri, mimeType)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            val pi = PendingIntent.getActivity(reactContext, fileName.hashCode(), openIntent, flags)
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                android.app.Notification.Builder(reactContext, channelId)
            } else {
                @Suppress("DEPRECATION")
                android.app.Notification.Builder(reactContext)
            }
            val notif = builder
                .setContentTitle("Excel Downloaded")
                .setContentText("$fileName saved to Downloads")
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build()
            nm.notify(fileName.hashCode(), notif)
        } catch (_: Exception) {}
    }

    @ReactMethod
    fun getDeviceId(promise: Promise) {
        try {
            val id = Settings.Secure.getString(reactContext.contentResolver, Settings.Secure.ANDROID_ID) ?: ""
            promise.resolve(id)
        } catch (e: Exception) {
            promise.reject("DEVICE_ID_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun isGpsEnabled(promise: Promise) {
        try {
            val lm = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            val enabled = if (lm == null) {
                false
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                lm.isLocationEnabled
            } else {
                lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                    lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
            }
            promise.resolve(enabled)
        } catch (_: Exception) {
            promise.resolve(true)
        }
    }
}
