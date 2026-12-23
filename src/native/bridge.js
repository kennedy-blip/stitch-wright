import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';

export const FileBridge = registerPlugin('FileBridge');

const DeviceStatus = registerPlugin('DeviceStatus');

// Facts about the Android build, or null in a browser.
export const readDevice = async () => (Capacitor.isPluginAvailable('DeviceStatus') ? DeviceStatus.read() : null);

export const nativeFiles = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FileBridge');

function webglRenderer(doc) {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name || 'WebGL2';
  } catch {
    return null;
  }
}

export function probeCapabilities(env = globalThis) {
  const renderer = env.document ? webglRenderer(env.document) : null;
  return {
    webgl2: Boolean(renderer),
    renderer,
    subtle: Boolean(env.crypto?.subtle),
    indexedDb: Boolean(env.indexedDB),
    offscreenCanvas: typeof env.OffscreenCanvas === 'function',
    nativeBridge: nativeFiles()
  };
}

export function gateState({ webgl2, subtle, indexedDb }) {
  if (!subtle || !indexedDb) return 'RESTRICTED';
  return webgl2 ? 'ACTIVE' : 'SIMULATOR ACTIVE';
}

export function listenForBack(steps) {
  if (!Capacitor.isNativePlatform()) return;
  App.addListener('backButton', () => {
    if (!steps.some((step) => step())) App.exitApp();
  });
}
