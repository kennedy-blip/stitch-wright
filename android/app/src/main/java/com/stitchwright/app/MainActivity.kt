package com.stitchwright.app

import android.os.Bundle
import com.getcapacitor.BridgeActivity

/** Hosts the bundled web app and adds the two native helpers it may call. */
class MainActivity : BridgeActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(FileBridgePlugin::class.java)
        registerPlugin(DeviceStatus::class.java)
        super.onCreate(savedInstanceState)
    }
}
