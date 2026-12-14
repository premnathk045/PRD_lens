import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdsToastAppearance, AdsToastItem } from '../components/ads';

export function useToast(autoDismissMs = 4500) {
  const [toasts, setToasts] = useState<AdsToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (params: {
      appearance: AdsToastAppearance;
      title: string;
      description?: string;
    }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, ...params }]);
      if (autoDismissMs > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, autoDismissMs);
        timersRef.current.set(id, timer);
      }
    },
    [autoDismissMs, dismissToast],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  return {
    toasts,
    showToast,
    dismissToast,
  };
}
