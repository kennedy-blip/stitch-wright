package com.stitchwright.app

import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Read-only facts for the Inspector. It collects no identifiers and stores nothing. */
@CapacitorPlugin(name = "DeviceStatus")
class DeviceStatus : Plugin() {

    /** Capacitor calls this on its own thread, but Android stops the app if a WebView is used outside the main thread. */
    @PluginMethod
    fun read(call: PluginCall) {
        bridge.executeOnMainThread {
            val userAgent = bridge.webView.settings.userAgentString
            val installed = installedPackage()
            val result = JSObject()
                .put("androidVersion", Build.VERSION.RELEASE)
                .put("apiLevel", Build.VERSION.SDK_INT)
                .put("webView", userAgent.substringAfter("Chrome/", "").substringBefore(' '))
                .put("appVersion", installed.versionName)
                .put("permissions", JSArray(installed.requestedPermissions?.toList() ?: emptyList<String>()))
                .put("freeBytes", context.filesDir.usableSpace)
            call.resolve(result)
        }
    }

    /** The permissions come from the installed package, so the Inspector shows what Android really sees. */
    private fun installedPackage(): PackageInfo {
        val manager = context.packageManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val flags = PackageManager.PackageInfoFlags.of(PackageManager.GET_PERMISSIONS.toLong())
            return manager.getPackageInfo(context.packageName, flags)
        }
        @Suppress("DEPRECATION")
        return manager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
    }
}
