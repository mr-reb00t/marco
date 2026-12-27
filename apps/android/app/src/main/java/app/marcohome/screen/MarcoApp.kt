package app.marcohome.screen

import android.app.Application
import android.app.UiModeManager
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build

class MarcoApp : Application() {
    val prefs by lazy { Prefs(this) }
    val keeper by lazy { Keeper(shellDir = noBackupFilesDir.resolve("shell"), photoDir = cacheDir.resolve("photos")) }

    val version: String by lazy { packageManager.getPackageInfo(packageName, 0).versionName ?: "0" }

    /** What this device is, as the admin's list of connected devices shows it. */
    val platform: String by lazy {
        val tv = packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK) ||
            (getSystemService(Context.UI_MODE_SERVICE) as UiModeManager).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
        when {
            packageManager.hasSystemFeature("amazon.hardware.fire_tv") -> "Fire TV"
            tv -> "Android TV"
            Build.MANUFACTURER.equals("Amazon", ignoreCase = true) -> "Fire OS"
            else -> "Android"
        }
    }
}

val Context.marco: MarcoApp get() = applicationContext as MarcoApp
