import { useEffect } from 'react';
import { goOnline } from 'firebase/database';
import { database } from '../firebase/config';

// Keep the screen on while the quiz is open, so phones do not lock in the
// middle of a question and the host laptop does not go to sleep. When a
// device does come back from sleep, reconnect to Firebase straight away.
export function useStayAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) lock.release();
      } catch {
        // Not allowed (low battery, insecure page): the quiz still works, the screen may just dim
      }
    };

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (database) goOnline(database);
      acquire(); // the browser drops the lock whenever the page is hidden
    };

    acquire();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      lock?.release();
    };
  }, []);
}
