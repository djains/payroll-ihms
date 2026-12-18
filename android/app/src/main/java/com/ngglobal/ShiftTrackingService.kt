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
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.TriggerEvent
import android.hardware.TriggerEventListener
import android.location.Location
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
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
        const val KEY_UNIT_RADIUS = "unit_radius"
        private const val KEY_ANCHORS = "logged_anchors"
        private const val KEY_IS_OUTSIDE = "is_outside_unit"
        private const val KEY_START_MS = "tracking_start_ms"
        private const val KEY_SESSION_ID = "tracking_session_id"

        const val ACTION_START = "com.ngglobal.ACTION_START_TRACKING"
        const val ACTION_STOP = "com.ngglobal.ACTION_STOP_TRACKING"

        // Same as backend all-points rule (tracking_views.py): no new point within 65m of any saved point
        private const val POINT_RADIUS_METERS = 65.0
        // Heartbeat only well inside the radius so the backend surely matches the last point and updates its time
        private const val HEARTBEAT_RADIUS_METERS = 60.0
        private const val HEARTBEAT_INTERVAL_MS = 120_000L
        private const val MIN_POINT_GAP_MS = 30_000L
        private const val MAX_ACCURACY_METERS = 18f
        private const val BOUNDARY_HYSTERESIS_METERS = 10.0
        private const val CONFIRM_CLUSTER_METERS = 25.0
        private const val MOVING_SPEED_MPS = 0.8f
        private const val MAX_TRACKING_MS = 12L * 3600L * 1000L

        // Motion detection: a new point / site exit is only accepted while the phone is really moving.
        // Linear acceleration above this (m/s^2) counts as a movement sample (walking peaks ~2-4 m/s^2).
        private const val MOTION_ACCEL_THRESHOLD = 1.5f
        // At least this many movement samples within MOTION_WINDOW_MS = the user is moving
        private const val MOTION_MIN_HITS = 5
        private const val MOTION_WINDOW_MS = 5_000L
        // The phone counts as "moving" for this long after the last detected movement
        private const val MOTION_HOLD_MS = 90_000L
        // GPS speed at/above this is trusted as vehicle movement even if the accelerometer is quiet
        private const val VEHICLE_SPEED_MPS = 2.5f

        // Spike filter: a jump faster than this while the phone reports (almost) no speed is a bad fix
        private const val MAX_JUMP_SPEED_MPS = 8.0
        private const val SPIKE_REPORTED_SPEED_MPS = 2.0f
        // After this many rejected jumps in a row the new place is accepted as real (e.g. after a tunnel)
        private const val MAX_CONSECUTIVE_SPIKES = 3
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
    // Geofence radius of the base: ONSITE = unit's registered radius, WFH = 20m, OFFSITE = 0 (no base)
    private var unitRadius: Double = 0.0

    private var isOutsideUnit: Boolean = false
    private var outsideStreak: Int = 0
    @Volatile private var lastPingSentTimeMs: Long = 0L
    private var trackingStartTimeMs: Long = 0L

    private var kalmanLat: Double = 0.0
    private var kalmanLon: Double = 0.0
    private var kalmanVariance: Double = -1.0
    private var kalmanTsMs: Long = 0L
    private var pendingLat: Double = 0.0
    private var pendingLon: Double = 0.0
    private var pendingCount: Int = 0
    // Points the backend actually created in this shift (status "ok"); only touched on the main thread
    private val loggedAnchors = ArrayList<Pair<Double, Double>>()
    private var sessionId: Long = 0L
    private val mainHandler = Handler(Looper.getMainLooper())

    // ---- Motion detection (no extra permission needed) ----
    private var sensorManager: SensorManager? = null
    private var hasMotionSensor = false
    @Volatile private var lastMotionElapsedMs: Long = 0L
    private val gravity = FloatArray(3)
    private var gravityReady = false
    private val motionHitTimes = ArrayDeque<Long>()
    private var consecutiveSpikes = 0

    private val accelListener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
            if (event.values.size < 3) return
            // Low-pass = gravity, remainder = linear acceleration
            val alpha = 0.8f
            if (!gravityReady) {
                for (i in 0..2) gravity[i] = event.values[i]
                gravityReady = true
                return
            }
            var sum = 0f
            for (i in 0..2) {
                gravity[i] = alpha * gravity[i] + (1 - alpha) * event.values[i]
                val lin = event.values[i] - gravity[i]
                sum += lin * lin
            }
            if (sqrt(sum.toDouble()) < MOTION_ACCEL_THRESHOLD) return
            val tMs = event.timestamp / 1_000_000L // elapsed-realtime clock
            motionHitTimes.addLast(tMs)
            while (motionHitTimes.isNotEmpty() && tMs - motionHitTimes.first() > MOTION_WINDOW_MS) {
                motionHitTimes.removeFirst()
            }
            if (motionHitTimes.size >= MOTION_MIN_HITS) {
                lastMotionElapsedMs = tMs
            }
        }

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
    }

    // Wake-up sensor: fires on walking / driving even while the CPU sleeps (one-shot, re-armed each time)
    private val significantMotionListener = object : TriggerEventListener() {
        override fun onTrigger(event: TriggerEvent?) {
            lastMotionElapsedMs = SystemClock.elapsedRealtime()
            armSignificantMotion()
        }
    }

    private fun armSignificantMotion() {
        val sm = sensorManager ?: return
        val sig = sm.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION) ?: return
        try { sm.requestTriggerSensor(significantMotionListener, sig) } catch (_: Exception) {}
    }

    private fun startMotionDetection() {
        val sm = sensorManager ?: return
        stopMotionDetection()
        val accel = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        val sig = sm.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION)
        hasMotionSensor = accel != null || sig != null
        gravityReady = false
        motionHitTimes.clear()
        // Treat the first minutes after (re)start as moving, so a worker leaving right away is not missed
        lastMotionElapsedMs = SystemClock.elapsedRealtime()
        if (accel != null) {
            try {
                sm.registerListener(accelListener, accel, SensorManager.SENSOR_DELAY_NORMAL, mainHandler)
            } catch (_: Exception) {}
        }
        armSignificantMotion()
    }

    private fun stopMotionDetection() {
        val sm = sensorManager ?: return
        try { sm.unregisterListener(accelListener) } catch (_: Exception) {}
        val sig = sm.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION)
        if (sig != null) {
            try { sm.cancelTriggerSensor(significantMotionListener, sig) } catch (_: Exception) {}
        }
    }

    /** True while the phone is really moving (walking / vehicle). Without motion sensors: always true. */
    private fun isDeviceMoving(location: Location): Boolean {
        if (!hasMotionSensor) return true
        if (location.hasSpeed() && location.speed >= VEHICLE_SPEED_MPS &&
            location.hasAccuracy() && location.accuracy <= MAX_ACCURACY_METERS
        ) return true
        return (SystemClock.elapsedRealtime() - lastMotionElapsedMs) <= MOTION_HOLD_MS
    }

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            result.lastLocation?.let { handleLocation(it) }
        }
    }

    override fun onCreate() {
        super.onCreate()
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this)
        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopTrackingInternal()
            return START_NOT_STICKY
        }

        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (intent != null && intent.action == ACTION_START) {
            val newEmpCode = intent.getStringExtra(KEY_EMP_CODE) ?: ""
            // The app calls startTracking again on every launch / when the unit radius arrives.
            // Same employee while tracking is still active = same shift: keep its points and state.
            val sameShift = prefs.getBoolean(KEY_ACTIVE, false) &&
                (prefs.getString(KEY_EMP_CODE, "") ?: "") == newEmpCode

            empCode = newEmpCode
            empName = intent.getStringExtra(KEY_EMP_NAME) ?: empCode
            compCode = intent.getStringExtra(KEY_COMP_CODE) ?: ""
            baseUrl = intent.getStringExtra(KEY_BASE_URL) ?: ""
            apiKey = intent.getStringExtra(KEY_API_KEY) ?: ""
            unitName = intent.getStringExtra(KEY_UNIT_NAME) ?: "Field Location"
            unitLat = intent.getDoubleExtra(KEY_UNIT_LAT, 0.0)
            unitLon = intent.getDoubleExtra(KEY_UNIT_LON, 0.0)
            unitRadius = intent.getDoubleExtra(KEY_UNIT_RADIUS, 0.0)

            if (sameShift) {
                restoreShiftState(prefs)
                if (trackingStartTimeMs > 0L && (System.currentTimeMillis() - trackingStartTimeMs) > MAX_TRACKING_MS) {
                    Log.i(TAG, "12-hour tracking limit reached on start; stopping service")
                    stopTrackingInternal()
                    return START_NOT_STICKY
                }
            } else {
                trackingStartTimeMs = System.currentTimeMillis()
                loggedAnchors.clear()
                sessionId = 0L
                isOutsideUnit = false
                outsideStreak = 0
                clearPending()
            }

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
                .putString(KEY_UNIT_RADIUS, unitRadius.toString())
                .putLong(KEY_START_MS, trackingStartTimeMs)
                .apply()
            if (!sameShift) persistShiftState()
        } else {
            // Restarted by OS after app kill / memory reclaim (START_STICKY)
            val isActive = prefs.getBoolean(KEY_ACTIVE, false)
            if (!isActive) {
                stopSelf()
                return START_NOT_STICKY
            }
            empCode = prefs.getString(KEY_EMP_CODE, "") ?: ""
            empName = prefs.getString(KEY_EMP_NAME, empCode) ?: empCode
            compCode = prefs.getString(KEY_COMP_CODE, "") ?: ""
            baseUrl = prefs.getString(KEY_BASE_URL, "") ?: ""
            apiKey = prefs.getString(KEY_API_KEY, "") ?: ""
            unitName = prefs.getString(KEY_UNIT_NAME, "Field Location") ?: "Field Location"
            unitLat = prefs.getString(KEY_UNIT_LAT, "0.0")?.toDoubleOrNull() ?: 0.0
            unitLon = prefs.getString(KEY_UNIT_LON, "0.0")?.toDoubleOrNull() ?: 0.0
            unitRadius = prefs.getString(KEY_UNIT_RADIUS, "0.0")?.toDoubleOrNull() ?: 0.0
            restoreShiftState(prefs)
            if (trackingStartTimeMs > 0L && (System.currentTimeMillis() - trackingStartTimeMs) > MAX_TRACKING_MS) {
                Log.i(TAG, "12-hour tracking limit reached on restart; stopping service")
                stopTrackingInternal()
                return START_NOT_STICKY
            }
        }

        if (empCode.isBlank() || baseUrl.isBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }

        startAsForeground()
        startLocationUpdates()
        startMotionDetection()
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

        // 1b. Auto-stop after 12 hours (forgotten punch-out / shift reset safety)
        val nowMs = System.currentTimeMillis()
        if (trackingStartTimeMs > 0L && (nowMs - trackingStartTimeMs) > MAX_TRACKING_MS) {
            Log.i(TAG, "12-hour tracking limit reached; stopping service")
            stopTrackingInternal()
            return
        }

        // 2. Reject low-accuracy readings (> 18m: indoor Wi-Fi/cell fixes that cause drift) and stale fixes (> 10s)
        if (location.hasAccuracy() && location.accuracy > MAX_ACCURACY_METERS) {
            return
        }
        if (location.time > 0L && (nowMs - location.time) > 10_000L) {
            return
        }

        val rawLat = location.latitude
        val rawLon = location.longitude
        if (rawLat == 0.0 || rawLon == 0.0) return

        // 2a. Spike filter: a far jump in a few seconds while the phone itself reports no speed is a bad
        //     Wi-Fi / cell fix (the long "lines" on the map). Accepted only if it repeats 3 times in a row.
        if (kalmanVariance >= 0.0) {
            val jump = getDistanceMeters(kalmanLat, kalmanLon, rawLat, rawLon)
            val dtSec = ((nowMs - kalmanTsMs).coerceAtLeast(1_000L)) / 1000.0
            val reportedSpeed = if (location.hasSpeed()) location.speed else 0f
            if (jump / dtSec > MAX_JUMP_SPEED_MPS && reportedSpeed < SPIKE_REPORTED_SPEED_MPS) {
                consecutiveSpikes += 1
                if (consecutiveSpikes < MAX_CONSECUTIVE_SPIKES) {
                    Log.d(TAG, "GPS spike rejected: ${jump.roundToInt()}m in ${dtSec.roundToInt()}s")
                    return
                }
                // Same far place 3 times: it is real, restart the filter there
                kalmanVariance = -1.0
                clearPending()
            }
        }
        consecutiveSpikes = 0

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
            // Trust new readings less while standing still (drift), more while actually moving
            val processNoise = if (location.hasSpeed() && location.speed >= MOVING_SPEED_MPS) 6.0 else 1.5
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

        val accuracyVal = if (location.hasAccuracy()) location.accuracy else 0f
        val speedVal = if (location.hasSpeed()) location.speed else 0f
        // Standing still: 3 matching readings needed (drift); actually moving: 2
        val isMoving = location.hasSpeed() && location.speed >= MOVING_SPEED_MPS
        val requiredSamples = if (isMoving) 2 else 3
        // Phone lying still / person sitting: GPS drift must never create a point or a site exit
        val deviceMoving = isDeviceMoving(location)

        // 3. Base boundary (ONSITE unit registered radius / WFH 20m). Inside = no record at all.
        var justExited = false
        if (unitLat != 0.0 && unitLon != 0.0 && unitRadius > 0.0) {
            val distFromUnit = getDistanceMeters(currentLat, currentLon, unitLat, unitLon)
            if (distFromUnit <= unitRadius) {
                if (isOutsideUnit) {
                    isOutsideUnit = false
                    persistShiftState()
                }
                outsideStreak = 0
                clearPending()
                return
            }
            if (!isOutsideUnit) {
                // +10m band so a worker standing on the boundary does not flip in/out
                if (distFromUnit <= unitRadius + BOUNDARY_HYSTERESIS_METERS) {
                    outsideStreak = 0
                    return
                }
                // Phone not moving = drift, not a real exit
                if (!deviceMoving) {
                    outsideStreak = 0
                    return
                }
                // Exit must be confirmed by consecutive readings so drift never sends a false site-leave alert
                outsideStreak += 1
                if (outsideStreak < requiredSamples) return
                outsideStreak = 0
                isOutsideUnit = true
                persistShiftState()
                justExited = true
                if (isOnsiteMode()) {
                    sendSiteLeaveAlert(currentLat, currentLon, distFromUnit.roundToInt(), unitRadius.roundToInt())
                }
            }
        }

        // 4. Outside the base: one point per 65m area
        val lastAnchor = loggedAnchors.lastOrNull()
        val nearAnyAnchor = loggedAnchors.any {
            getDistanceMeters(currentLat, currentLon, it.first, it.second) <= POINT_RADIUS_METERS
        }
        if (nearAnyAnchor) {
            // Within 65m of an existing point: no new point. Near the latest point, refresh its time every 2 min
            // (backend updates the latest point's recorded_at instead of inserting).
            clearPending()
            if (lastAnchor != null &&
                getDistanceMeters(currentLat, currentLon, lastAnchor.first, lastAnchor.second) <= HEARTBEAT_RADIUS_METERS &&
                (nowMs - lastPingSentTimeMs) >= HEARTBEAT_INTERVAL_MS
            ) {
                sendPingToBackend(currentLat, currentLon, accuracyVal, speedVal)
            }
            return
        }

        // Not moving: the "new area" is GPS drift around the same spot, so no new point
        if (!deviceMoving) {
            clearPending()
            return
        }

        if (lastPingSentTimeMs > 0L && (nowMs - lastPingSentTimeMs) < MIN_POINT_GAP_MS) {
            return
        }

        // 5. New area: confirm with 2-3 readings in the same spot (a single drift spike never makes a point).
        //    The exit reading itself was already confirmed above.
        if (!justExited) {
            if (pendingCount == 0 ||
                getDistanceMeters(currentLat, currentLon, pendingLat, pendingLon) > CONFIRM_CLUSTER_METERS
            ) {
                pendingLat = currentLat
                pendingLon = currentLon
                pendingCount = 1
                return
            }
            pendingCount += 1
            if (pendingCount < requiredSamples) return
        }
        clearPending()
        sendPingToBackend(currentLat, currentLon, accuracyVal, speedVal)
    }

    private fun isOnsiteMode(): Boolean =
        !unitName.startsWith("[WFH]") && !unitName.startsWith("[OFFSITE]")

    private fun clearPending() {
        pendingLat = 0.0
        pendingLon = 0.0
        pendingCount = 0
    }

    private fun persistShiftState() {
        val serialized = loggedAnchors.joinToString(";") { "${it.first},${it.second}" }
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_ANCHORS, serialized)
            .putBoolean(KEY_IS_OUTSIDE, isOutsideUnit)
            .putLong(KEY_SESSION_ID, sessionId)
            .apply()
    }

    private fun restoreShiftState(prefs: android.content.SharedPreferences) {
        trackingStartTimeMs = prefs.getLong(KEY_START_MS, 0L).takeIf { it > 0L } ?: System.currentTimeMillis()
        isOutsideUnit = prefs.getBoolean(KEY_IS_OUTSIDE, false)
        sessionId = prefs.getLong(KEY_SESSION_ID, 0L)
        loggedAnchors.clear()
        val saved = prefs.getString(KEY_ANCHORS, "") ?: ""
        if (saved.isNotBlank()) {
            saved.split(";").forEach { entry ->
                val parts = entry.split(",")
                if (parts.size == 2) {
                    val aLat = parts[0].toDoubleOrNull()
                    val aLon = parts[1].toDoubleOrNull()
                    if (aLat != null && aLon != null) loggedAnchors.add(Pair(aLat, aLon))
                }
            }
        }
        outsideStreak = 0
        clearPending()
    }

    /** Called on the main thread with the backend's answer to a ping. */
    private fun onPingResult(lat: Double, lon: Double, status: String, respSessionId: Long) {
        var changed = false
        // A new backend session (new punch-in) means the old points no longer exist there
        if (respSessionId > 0L && respSessionId != sessionId) {
            sessionId = respSessionId
            loggedAnchors.clear()
            changed = true
        }
        // Only a point the backend really created becomes an anchor ("skipped" = time update / filtered)
        if (status == "ok") {
            if (loggedAnchors.size >= 200) loggedAnchors.removeAt(0)
            loggedAnchors.add(Pair(lat, lon))
            changed = true
        }
        if (changed) persistShiftState()
    }

    private fun sendPingToBackend(
        lat: Double,
        lon: Double,
        accuracy: Float = 0f,
        speed: Float = 0f
    ) {
        if (!isSending.compareAndSet(false, true)) return
        // Counted from the attempt, so a failing server is retried after the gap, not on every GPS reading
        lastPingSentTimeMs = System.currentTimeMillis()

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
                val respText = try {
                    (if (code in 200..299) conn.inputStream else conn.errorStream)
                        ?.bufferedReader()?.use { it.readText() } ?: ""
                } catch (_: Exception) {
                    ""
                }
                conn.disconnect()

                if (code in 200..299) {
                    var status = ""
                    var respSessionId = 0L
                    try {
                        val json = JSONObject(respText)
                        status = json.optString("status", "")
                        respSessionId = json.optLong("session_id", 0L)
                    } catch (_: Exception) {}
                    mainHandler.post { onPingResult(lat, lon, status, respSessionId) }
                    Log.d(TAG, "Background GPS ping ($code, $status): $lat, $lon")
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

    private fun stopTrackingInternal() {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ACTIVE, false)
            .apply()

        try {
            fusedLocationClient?.removeLocationUpdates(locationCallback)
        } catch (_: Exception) {}
        stopMotionDetection()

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
        stopMotionDetection()
        executor.shutdownNow()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
