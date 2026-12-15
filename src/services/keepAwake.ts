import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';
import { Platform } from 'react-native';

const KEEP_AWAKE_TAG = 'hymnsheet-performance';

type WakeLockSentinelLike = {
  release: () => Promise<void>;
};

type NavigatorWithWakeLock = {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
};

/**
 * Keeps the device screen awake while Musician / Performance Mode is active.
 * Uses `expo-keep-awake` on iOS/Android and safely falls back to the Web Wake Lock API on browsers.
 */
export function useKeepScreenAwake(active: boolean) {
  useEffect(() => {
    if (!active) return;

    if (Platform.OS === 'web') {
      let sentinel: WakeLockSentinelLike | null = null;
      let cancelled = false;
      const nav =
        typeof navigator !== 'undefined'
          ? (navigator as unknown as NavigatorWithWakeLock)
          : undefined;

      nav?.wakeLock
        ?.request('screen')
        .then(lock => {
          if (cancelled) {
            lock.release().catch(() => {});
          } else {
            sentinel = lock;
          }
        })
        .catch(() => {});

      return () => {
        cancelled = true;
        sentinel?.release().catch(() => {});
      };
    }

    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      try {
        deactivateKeepAwake(KEEP_AWAKE_TAG);
      } catch {
        // Ignore cleanup errors on unmount
      }
    };
  }, [active]);
}
