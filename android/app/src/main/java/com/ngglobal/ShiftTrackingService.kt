package com.ngglobal

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.util.Log
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

class ShiftTrackingService : Service() {

    companion object {
        private const val TAG = "ShiftTrackingService"
        private const val CHANNEL_ID = "shift_tracking_channel"
        private const val NOTIFICATION_ID = 9401
        const val PREFS_NAME = "ShiftTrackingPrefs"

        const val KEY_ACTIVE = "is_active"
        const val KEY_EMP_CODE = "emp_code"
        const val KEY_EMP_NAME = "emp_name"
        const val KEY_COMP_CODE = "comp_code"
        const val KEY_BASE_URL = "base_url"
        const val KEY_API_KEY = "api_key"
        const val KEY_UNIT_NAME = "unit_name"
        const val KEY_UNIT_LAT = "unit_lat"
        const val KEY_UNIT_LON = "unit_lon"
        const val KEY_ANCHORS = "logged_anchors"
        private const val POINT_RADIUS_METERS = 50.0

        const val ACTION_START = "com.ngglobal.ACTION_START_TRACKING"
        const val ACTION_STOP = "com.ngglobal.ACTION_STOP_TRACKING"
    }

    private var fusedLocationClient: FusedLocationProviderClient? = null
    private val executor = Executors.newSingleThreadExecutor()
    private val isSending = AtomicBoolean(false)

    private var empCode: String = ""
    private var empName: String = ""
    private var compCode: String = ""
    private var baseUrl: String = ""
    private var apiKey: String = ""
    private var unitName: String = "Field Location"
    private var unitLat: Double = 0.0
    private var unitLon: Double = 0.0

    private var lastLoggedLat: Double = 0.0
    private var lastLoggedLon: Double = 0.0
    private var isOutsideUnit: Boolean = false
    private var cachedAddress: String = ""
    private var lastReverseGeoTimeMs: Long = 0L
    private var lastPingSentTimeMs: Long = 0L
    private var trackingStartTimeMs: Long = 0L

    private var kalmanLat: Double = 0.0
    private var kalmanLon: Double = 0.0
    private var kalmanVariance: Double = -1.0
    private var kalmanTsMs: Long = 0L
    private var pendingJumpLat: Double = 0.0
    private var pendingJumpLon: Double = 0.0
    private var pendingJumpCount: Int = 0
    private val loggedAnchors = ArrayList<Pair<Double, Double>>()

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            result.lastLocation?.let { handleLocation(it) }
        }
    }

    override fun onCreate() {
        super.onCreate()
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this)
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopTrackingInternal()
            return START_NOT_STICKY
        }

        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (intent != null && intent.action == ACTION_START) {
            empCode = intent.getStringExtra(KEY_EMP_CODE) ?: ""
            empName = intent.getStringExtra(KEY_EMP_NAME) ?: empCode
            compCode = intent.getStringExtra(KEY_COMP_CODE) ?: ""
            baseUrl = intent.getStringExtra(KEY_BASE_URL) ?: ""
            apiKey = intent.getStringExtra(KEY_API_KEY) ?: ""
            unitName = intent.getStringExtra(KEY_UNIT_NAME) ?: "Field Location"
            unitLat = intent.getDoubleExtra(KEY_UNIT_LAT, 0.0)
            unitLon = intent.getDoubleExtra(KEY_UNIT_LON, 0.0)
            trackingStartTimeMs = System.currentTimeMillis()
            loggedAnchors.clear()

            prefs.edit()
                .putBoolean(KEY_ACTIVE, true)
                .putString(KEY_EMP_CODE, empCode)
                .putString(KEY_EMP_NAME, empName)
                .putString(KEY_COMP_CODE, compCode)
                .putString(KEY_BASE_URL, baseUrl)
                .putString(KEY_API_KEY, apiKey)
                .putString(KEY_UNIT_NAME, unitName)
                .putString(KEY_UNIT_LAT, unitLat.toString())
                .putString(KEY_UNIT_LON, unitLon.toString())
                .remove(KEY_ANCHORS)
                .apply()
        } else {
            // Restarted by OS after app kill / memory reclaim (START_STICKY)
            val isActive = prefs.getBoolean(KEY_ACTIVE, false)
            if (!isActive) {
                stopSelf()
                return START_NOT_STICKY
            }
            empCode = prefs.getString(KEY_EMP_CODE, "") ?: ""
            baseUrl = prefs.getString(KEY_BASE_URL, "") ?: ""
            apiKey = prefs.getString(KEY_API_KEY, "") ?: ""
            unitName = prefs.getString(KEY_UNIT_NAME, "Field Location") ?: "Field Location"
            unitLat = prefs.getString(KEY_UNIT_LAT, "0.0")?.toDoubleOrNull() ?: 0.0
            unitLon = prefs.getString(KEY_UNIT_LON, "0.0")?.toDoubleOrNull() ?: 0.0
            loggedAnchors.clear()
            val savedAnchors = prefs.getString(KEY_ANCHORS, "") ?: ""
            if (savedAnchors.isNotBlank()) {
                savedAnchors.split(";").forEach { entry ->
                    val parts = entry.split(",")
                    if (parts.size == 2) {
                        val aLat = parts[0].toDoubleOrNull()
                        val aLon = parts[1].toDoubleOrNull()
                        if (aLat != null && aLon != null) {
                            loggedAnchors.add(Pair(aLat, aLon))
                        }
                    }
                }
            }
        }

        if (empCode.isBlank() || baseUrl.isBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }

        startAsForeground()
        startLocationUpdates()
        return START_STICKY
    }

    private fun startAsForeground() {
        val notification = buildNotification()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (se: SecurityException) {
            Log.w(TAG, "Missing location permission for foreground service", se)
            stopSelf()
        } catch (e: Exception) {
            Log.w(TAG, "Failed to start foreground service", e)
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Duty Shift Live Tracking",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Active shift GPS tracking notification"
                setShowBadge(false)
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
        val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val pendingIntent = launchIntent?.let {
            PendingIntent.getActivity(this, 0, it, pendingFlags)
        }

        val iconRes = applicationInfo.icon.takeIf { it != 0 }
            ?: android.R.drawable.ic_menu_mylocation

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }

        builder
            .setContentTitle("Duty Shift Active")
            .setContentText("Live GPS tracking is running for $empCode")
            .setSmallIcon(iconRes)
            .setOngoing(true)

        if (pendingIntent != null) {
            builder.setContentIntent(pendingIntent)
        }

        return builder.build()
    }

    private fun hasLocationPermission(): Boolean {
        val fine = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        } else true
        val coarse = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        } else true
        return fine || coarse
    }

    private fun startLocationUpdates() {
        if (!hasLocationPermission()) {
            Log.w(TAG, "Location permission not granted; stopping tracking")
            stopTrackingInternal()
            return
        }

        val client = fusedLocationClient ?: return
        try {
            client.removeLocationUpdates(locationCallback)
        } catch (_: Exception) {}

        try {
            val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 15_000L)
                .setMinUpdateIntervalMillis(10_000L)
                .setWaitForAccurateLocation(false)
                .build()
            client.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
        } catch (e: SecurityException) {
            Log.w(TAG, "Fused location permission denied", e)
        } catch (e: Exception) {
            Log.w(TAG, "Fused location error", e)
        }
    }

    private fun handleLocation(location: Location) {
        // 1. Block Mock / Fake GPS locations
        val isMock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            location.isMock
        } else {
            @Suppress("DEPRECATION")
            location.isFromMockProvider
        }
        if (isMock) {
            Log.w(TAG, "Mock/Fake GPS location rejected")
            return
        }

        // 1b. Auto-stop after 15 hours (forgotten punch-out safety)
        val nowMs = System.currentTimeMillis()
        if (trackingStartTimeMs > 0L && (nowMs - trackingStartTimeMs) > 15L * 3600L * 1000L) {
            Log.i(TAG, "15-hour tracking limit reached; stopping service")
            stopTrackingInternal()
            return
        }

        // 2. Reject low-accuracy GPS/cell readings (> 18 meters) and stale fixes (> 10s)
        if (location.hasAccuracy() && location.accuracy > 18f) {
            return
        }
        if (location.time > 0L && (nowMs - location.time) > 10_000L) {
            return
        }

        val rawLat = location.latitude
        val rawLon = location.longitude
        if (rawLat == 0.0 || rawLon == 0.0) return

        // 2b. Adaptive 2D Kalman Filter to smooth indoor 5-15m GPS jitter
        val accMeters = if (location.hasAccuracy() && location.accuracy >= 3f) location.accuracy.toDouble() else 10.0
        val currentLat: Double
        val currentLon: Double
        if (kalmanVariance < 0.0) {
            kalmanLat = rawLat
            kalmanLon = rawLon
            kalmanVariance = accMeters * accMeters
            kalmanTsMs = nowMs
            currentLat = rawLat
            currentLon = rawLon
        } else {
            val dtSec = ((nowMs - kalmanTsMs).coerceAtLeast(100L)) / 1000.0
            val processNoise = if (location.hasSpeed() && location.speed >= 0.8f) 6.0 else 1.5
            val predVar = kalmanVariance + dtSec * processNoise
            val measVar = accMeters * accMeters
            val gain = predVar / (predVar + measVar)
            kalmanLat += gain * (rawLat - kalmanLat)
            kalmanLon += gain * (rawLon - kalmanLon)
            kalmanVariance = (1.0 - gain) * predVar
            kalmanTsMs = nowMs
            currentLat = kalmanLat
            currentLon = kalmanLon
        }

        // Enforce 30-second minimum cooldown to prevent repeated API spam
        if (lastPingSentTimeMs > 0L && (nowMs - lastPingSentTimeMs) < 30_000L) {
            return
        }

        val accuracyVal = if (location.hasAccuracy()) location.accuracy else 0f
        val speedVal = if (location.hasSpeed()) location.speed else 0f

        // 3. Movement Tracker with Hysteresis (20m inside, >30m outside to prevent boundary flip-flop)
        if (unitLat != 0.0 && unitLon != 0.0) {
            val distFromUnit = getDistanceMeters(currentLat, currentLon, unitLat, unitLon)
            if (distFromUnit <= 20.0) {
                isOutsideUnit = false
                lastLoggedLat = 0.0
                lastLoggedLon = 0.0
                return
            }

            if (!isOutsideUnit) {
                if (distFromUnit > 30.0) {
                    isOutsideUnit = true
                    val distText = "${distFromUnit.roundToInt()}m from site"
                    val nearExistingAnchor = loggedAnchors.any {
                        getDistanceMeters(currentLat, currentLon, it.first, it.second) <= POINT_RADIUS_METERS
                    }
                    if (!nearExistingAnchor) {
                        sendPingToBackend(currentLat, currentLon, distText, accuracyVal, speedVal)
                    }
                    if (!unitName.startsWith("[WFH]") && !unitName.startsWith("[OFFSITE]")) {
                        sendSiteLeaveAlert(currentLat, currentLon, distFromUnit.roundToInt(), 50)
                    }
                }
                return
            }
        }

        if (lastLoggedLat != 0.0) {
            val distFromLast = getDistanceMeters(currentLat, currentLon, lastLoggedLat, lastLoggedLon)
            val dtSec = (nowMs - lastPingSentTimeMs) / 1000L
            // Speed / teleportation filter: reject > 25 m/s (90 km/h)
            if (dtSec > 0L && (distFromLast / dtSec) > 25.0) {
                return
            }
            val minStepMeters = maxOf(POINT_RADIUS_METERS, accuracyVal.toDouble() * 2.2)
            val anchorRadius = maxOf(POINT_RADIUS_METERS, minStepMeters)
            // Anti-drift A/B/C anchor check: skip if within anchorRadius of any recently logged point
            if (loggedAnchors.any { getDistanceMeters(currentLat, currentLon, it.first, it.second) < anchorRadius }) {
                pendingJumpLat = 0.0
                pendingJumpLon = 0.0
                pendingJumpCount = 0
                return
            }
            // Same-route corridor check: skip if returning/bouncing along an already-travelled segment (< 40m)
            if (loggedAnchors.size >= 2) {
                var onExistingCorridor = false
                for (i in 0 until loggedAnchors.size - 1) {
                    val segDist = pointToSegmentMeters(
                        currentLat, currentLon,
                        loggedAnchors[i].first, loggedAnchors[i].second,
                        loggedAnchors[i + 1].first, loggedAnchors[i + 1].second
                    )
                    if (segDist < 40.0) {
                        onExistingCorridor = true
                        break
                    }
                }
                if (onExistingCorridor) {
                    pendingJumpLat = 0.0
                    pendingJumpLon = 0.0
                    pendingJumpCount = 0
                    return
                }
            }
            if (distFromLast >= minStepMeters) {
                // Multi-sample confirmation: 3 consistent samples when stationary/low-speed (Jio cell/Wi-Fi drift),
                // 2 consistent samples when actively moving (speed >= 0.8 m/s)
                val isStationary = !location.hasSpeed() || location.speed < 0.8f
                val requiredSamples = if (isStationary) 3 else 2
                if (pendingJumpLat == 0.0) {
                    pendingJumpLat = currentLat
                    pendingJumpLon = currentLon
                    pendingJumpCount = 1
                    return
                }
                val distPending = getDistanceMeters(currentLat, currentLon, pendingJumpLat, pendingJumpLon)
                if (distPending > 25.0) {
                    pendingJumpLat = currentLat
                    pendingJumpLon = currentLon
                    pendingJumpCount = 1
                    return
                }
                pendingJumpCount += 1
                if (pendingJumpCount < requiredSamples) {
                    return
                }
                pendingJumpLat = 0.0
                pendingJumpLon = 0.0
                pendingJumpCount = 0
                sendPingToBackend(currentLat, currentLon, "Moved +${distFromLast.roundToInt()}m", accuracyVal, speedVal)
            }
        } else {
            sendPingToBackend(currentLat, currentLon, "On-field tracking", accuracyVal, speedVal)
        }
    }

    private fun sendPingToBackend(
        lat: Double,
        lon: Double,
        distanceInfo: String,
        accuracy: Float = 0f,
        speed: Float = 0f
    ) {
        if (!isSending.compareAndSet(false, true)) return

        executor.execute {
            try {
                val cleanBase = baseUrl.trimEnd('/')
                val endpoint = "$cleanBase/api/attendance/tracking/location/"
                val url = URL(endpoint)
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Accept", "application/json")
                    if (apiKey.isNotBlank()) {
                        setRequestProperty("X-API-Key", apiKey)
                    }
                }

                val isoFormat = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", java.util.Locale.US).apply {
                    timeZone = java.util.TimeZone.getTimeZone("UTC")
                }
                val recordedAt = isoFormat.format(java.util.Date())

                val body = JSONObject().apply {
                    put("emp_code", empCode)
                    put("latitude", lat)
                    put("longitude", lon)
                    if (accuracy > 0f) put("accuracy", accuracy.toDouble())
                    if (speed > 0f) put("speed", speed.toDouble())
                    put("recorded_at", recordedAt)
                }.toString()

                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                    writer.write(body)
                    writer.flush()
                }

                val code = conn.responseCode
                conn.disconnect()

                if (code in 200..299) {
                    lastLoggedLat = lat
                    lastLoggedLon = lon
                    lastPingSentTimeMs = System.currentTimeMillis()
                    if (loggedAnchors.size >= 200) loggedAnchors.removeAt(0)
                    loggedAnchors.add(Pair(lat, lon))
                    val serialized = loggedAnchors.joinToString(";") { "${it.first},${it.second}" }
                    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putString(KEY_ANCHORS, serialized)
                        .apply()
                    Log.d(TAG, "Background GPS ping sent ($code): $lat, $lon")
                } else {
                    Log.w(TAG, "Background GPS ping HTTP $code")
                }
            } catch (e: Exception) {
                Log.w(TAG, "Background GPS ping error", e)
            } finally {
                isSending.set(false)
            }
        }
    }

    private fun sendSiteLeaveAlert(lat: Double, lon: Double, distanceMeters: Int, allowedRadiusMeters: Int) {
        executor.execute {
            try {
                val cleanBase = baseUrl.trimEnd('/')
                val endpoint = "$cleanBase/api/mobile/site-leave-alert/"
                val url = URL(endpoint)
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Accept", "application/json")
                    if (apiKey.isNotBlank()) {
                        setRequestProperty("X-API-Key", apiKey)
                    }
                }
                val body = JSONObject().apply {
                    put("emp_code", empCode)
                    put("emp_name", empName.ifBlank { empCode })
                    put("comp_code", compCode)
                    put("unit_name", unitName)
                    put("distance_meters", distanceMeters)
                    put("allowed_radius_meters", allowedRadiusMeters)
                    put("latitude", String.format(java.util.Locale.US, "%.6f", lat))
                    put("longitude", String.format(java.util.Locale.US, "%.6f", lon))
                }.toString()

                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                    writer.write(body)
                    writer.flush()
                }
                val code = conn.responseCode
                conn.disconnect()
                Log.d(TAG, "Site leave alert HTTP $code for $empCode ($distanceMeters m)")
            } catch (e: Exception) {
                Log.w(TAG, "Site leave alert error", e)
            }
        }
    }

    private fun reverseGeocode(lat: Double, lon: Double): String? {
        return try {
            val geoUrl = URL(
                "https://nominatim.openstreetmap.org/reverse?format=json&lat=$lat&lon=$lon&zoom=18&addressdetails=1"
            )
            val conn = (geoUrl.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 4_000
                readTimeout = 4_000
                setRequestProperty("User-Agent", "IHMS-Mobile-App/1.0")
            }
            if (conn.responseCode in 200..299) {
                val resp = conn.inputStream.bufferedReader().use { it.readText() }
                conn.disconnect()
                val json = JSONObject(resp)
                json.optString("display_name", "").trim().takeIf { it.isNotEmpty() }
            } else {
                conn.disconnect()
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun getDistanceMeters(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val r = 6371e3
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) *
            sin(dLon / 2) * sin(dLon / 2)
        val c = 2 * atan2(sqrt(a), sqrt(1 - a))
        return r * c
    }

    private fun pointToSegmentMeters(
        pLat: Double, pLon: Double,
        aLat: Double, aLon: Double,
        bLat: Double, bLon: Double
    ): Double {
        val avgLatRad = Math.toRadians((aLat + bLat) / 2.0)
        val kx = 111320.0 * cos(avgLatRad)
        val ky = 110540.0
        val px = (pLon - aLon) * kx
        val py = (pLat - aLat) * ky
        val bx = (bLon - aLon) * kx
        val by = (bLat - aLat) * ky
        val lenSq = bx * bx + by * by
        if (lenSq < 1e-6) return hypot(px, py)
        val t = ((px * bx + py * by) / lenSq).coerceIn(0.0, 1.0)
        val projX = t * bx
        val projY = t * by
        return hypot(px - projX, py - projY)
    }

    private fun stopTrackingInternal() {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ACTIVE, false)
            .apply()

        try {
            fusedLocationClient?.removeLocationUpdates(locationCallback)
        } catch (_: Exception) {}

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    override fun onDestroy() {
        try {
            fusedLocationClient?.removeLocationUpdates(locationCallback)
        } catch (_: Exception) {}
        executor.shutdownNow()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
