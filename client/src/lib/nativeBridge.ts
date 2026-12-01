interface AndroidBridgeApi {
  exitApp?: () => void;
  hapticTap?: () => void;
  openExternalUrl?: (url: string) => void;
  setKeepScreenOn?: (keepOn: boolean) => void;
  consumePendingOAuthUrl?: () => string;
}

declare global {
  interface Window {
    AndroidBridge?: AndroidBridgeApi;
  }
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.AndroidBridge ||
      window.location.protocol === 'capacitor:' ||
      (window.location.hostname === 'localhost' && !window.location.port)
  );
}

export function hapticTap(): void {
  try {
    if (window.AndroidBridge?.hapticTap) {
      window.AndroidBridge.hapticTap();
    } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  } catch {
    // ignore
  }
}

export function openExternalUrl(url: string): void {
  try {
    if (window.AndroidBridge?.openExternalUrl) {
      window.AndroidBridge.openExternalUrl(url);
      return;
    }
    window.location.assign(url);
  } catch {
    window.location.assign(url);
  }
}

export function exitAndroidApp(): void {
  try {
    window.AndroidBridge?.exitApp?.();
  } catch {
    // ignore
  }
}

export function setKeepScreenOn(keepOn: boolean): void {
  try {
    window.AndroidBridge?.setKeepScreenOn?.(keepOn);
  } catch {
    // ignore
  }
}

export function consumePendingOAuthUrl(): string {
  try {
    return window.AndroidBridge?.consumePendingOAuthUrl?.() || '';
  } catch {
    return '';
  }
}
