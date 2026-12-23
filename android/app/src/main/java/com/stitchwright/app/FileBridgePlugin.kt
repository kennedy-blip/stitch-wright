package com.stitchwright.app

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.util.Base64
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Moves files between the web app and the system file picker in chunks of at most 256 KiB.
 *
 * The user picks every file, so the app needs no storage permission and never sees a file path.
 * JavaScript holds a random token for each open file. A token stops working when the transfer ends.
 */
@CapacitorPlugin(name = "FileBridge")
class FileBridgePlugin : Plugin() {

    private class Import(val stream: InputStream)

    private class Export(val uri: Uri, val stream: OutputStream)

    private val imports = ConcurrentHashMap<String, Import>()
    private val exports = ConcurrentHashMap<String, Export>()

    // Import: beginImport -> readChunk until done -> finishImport

    @PluginMethod
    fun beginImport(call: PluginCall) {
        val types = call.getArray("mimeTypes")?.toList<String>()?.toTypedArray() ?: emptyArray()
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(ANY_TYPE)
        if (types.isNotEmpty()) intent.putExtra(Intent.EXTRA_MIME_TYPES, types)
        showPicker(call, intent, "onImportPicked")
    }

    @ActivityCallback
    private fun onImportPicked(call: PluginCall?, result: ActivityResult) {
        val uri = pickedUri(call, result) ?: return
        execute {
            answer(call) {
                val stream = context.contentResolver.openInputStream(uri) ?: throw IOException("The file could not be opened.")
                val token = UUID.randomUUID().toString()
                imports[token] = Import(stream)
                val (name, size) = describe(uri)
                JSObject().put("token", token).put("name", name).put("size", size)
            }
        }
    }

    @PluginMethod
    fun readChunk(call: PluginCall) {
        answer(call) {
            val source = imports[tokenOf(call)] ?: throw IOException(CLOSED)
            val wanted = (call.getInt("maxBytes") ?: MAX_CHUNK).coerceIn(1, MAX_CHUNK)
            val buffer = ByteArray(wanted)
            var filled = 0
            var ended = false
            while (filled < wanted && !ended) {
                val count = source.stream.read(buffer, filled, wanted - filled)
                if (count < 0) ended = true else filled += count
            }
            JSObject().put("base64", Base64.encodeToString(buffer, 0, filled, Base64.NO_WRAP)).put("done", ended)
        }
    }

    @PluginMethod
    fun finishImport(call: PluginCall) {
        answer(call) {
            imports.remove(tokenOf(call))?.stream?.close()
            JSObject()
        }
    }

    // Export: beginExport -> writeChunk for each slice -> finishExport, or cancelExport to remove the partial file

    @PluginMethod
    fun beginExport(call: PluginCall) {
        val name = call.getString("name")?.filterNot { it in FORBIDDEN_IN_NAMES || it.isISOControl() }?.take(MAX_NAME)
        if (name.isNullOrBlank()) {
            call.reject("The file needs a name.", "INVALID_NAME")
            return
        }
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mime") ?: "application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, name)
        showPicker(call, intent, "onExportPicked")
    }

    @ActivityCallback
    private fun onExportPicked(call: PluginCall?, result: ActivityResult) {
        val uri = pickedUri(call, result) ?: return
        execute {
            answer(call) {
                val stream = context.contentResolver.openOutputStream(uri, "wt") ?: throw IOException("The file could not be created.")
                val token = UUID.randomUUID().toString()
                exports[token] = Export(uri, stream)
                JSObject().put("token", token)
            }
        }
    }

    @PluginMethod
    fun writeChunk(call: PluginCall) {
        answer(call) {
            val target = exports[tokenOf(call)] ?: throw IOException(CLOSED)
            val encoded = call.getString("base64") ?: throw IOException("The chunk is empty.")
            if (encoded.length > MAX_ENCODED) throw IOException("The chunk is larger than 256 KiB.")
            target.stream.write(Base64.decode(encoded, Base64.DEFAULT))
            JSObject()
        }
    }

    @PluginMethod
    fun finishExport(call: PluginCall) {
        answer(call) {
            val target = exports.remove(tokenOf(call)) ?: throw IOException(CLOSED)
            target.stream.use { it.flush() }
            JSObject()
        }
    }

    @PluginMethod
    fun cancelExport(call: PluginCall) {
        exports.remove(tokenOf(call))?.let(::discard)
        call.resolve()
    }

    override fun handleOnDestroy() {
        imports.values.forEach { runCatching { it.stream.close() } }
        exports.values.forEach(::discard)
        imports.clear()
        exports.clear()
    }

    private fun tokenOf(call: PluginCall): String = call.getString("token").orEmpty()

    private fun showPicker(call: PluginCall, intent: Intent, callback: String) {
        try {
            startActivityForResult(call, intent, callback)
        } catch (missing: ActivityNotFoundException) {
            call.reject("This device has no system file picker.", "NO_PICKER", missing)
        }
    }

    /** Returns null after it has answered the call, or when Android dropped the call while the picker was open. */
    private fun pickedUri(call: PluginCall?, result: ActivityResult): Uri? {
        val uri = result.data?.data
        if (result.resultCode == Activity.RESULT_OK && uri != null) return uri
        call?.reject("Cancelled.", "CANCELLED")
        return null
    }

    /** Runs file work and turns any failure into a rejected call, never a crash. */
    private fun answer(call: PluginCall?, work: () -> JSObject) {
        try {
            val result = work()
            call?.resolve(result)
        } catch (error: IOException) {
            call?.reject(error.message ?: "The file could not be read or written.", "FILE_ERROR", error)
        } catch (error: SecurityException) {
            call?.reject("Android refused access to that file.", "FILE_ERROR", error)
        } catch (error: IllegalArgumentException) {
            call?.reject("The file data is damaged.", "FILE_ERROR", error)
        }
    }

    private fun describe(uri: Uri): Pair<String, Long> {
        val columns = arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        context.contentResolver.query(uri, columns, null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val name = cursor.getString(0) ?: "file"
                val size = if (cursor.isNull(1)) 0L else cursor.getLong(1)
                return name to size
            }
        }
        return "file" to 0L
    }

    /** Closes an unfinished export and removes the partial file. Some providers cannot delete; then the file stays. */
    private fun discard(export: Export) {
        runCatching { export.stream.close() }
        runCatching { DocumentsContract.deleteDocument(context.contentResolver, export.uri) }
    }

    private companion object {
        const val ANY_TYPE = "*/*"
        const val MAX_CHUNK = 256 * 1024
        const val MAX_ENCODED = (MAX_CHUNK + 2) / 3 * 4
        const val MAX_NAME = 120
        const val FORBIDDEN_IN_NAMES = "/\\:*?\"<>|"
        const val CLOSED = "That file is no longer open."
    }
}
