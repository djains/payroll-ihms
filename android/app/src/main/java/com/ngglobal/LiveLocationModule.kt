package com.ngglobal

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

class LiveLocationModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "LiveLocationModule"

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
}
