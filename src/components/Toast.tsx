import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

export type ToastType = 'loading' | 'success' | 'error' | 'info';

export interface ToastOptions {
  id?: string;
  duration?: number;
}

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  duration: number;
}

type ToastEvent =
  | { action: 'upsert'; item: ToastItem }
  | { action: 'dismiss'; id?: string };

type ToastListener = (event: ToastEvent) => void;
const listeners = new Set<ToastListener>();

const DEFAULT_DURATIONS: Record<ToastType, number> = {
  loading: 0,
  success: 2800,
  info: 2800,
  error: 4200,
};

function emitUpsert(type: ToastType, message: string, options?: ToastOptions): string {
  const id = options?.id || `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const duration = options?.duration !== undefined ? options.duration : DEFAULT_DURATIONS[type];
  listeners.forEach((fn) => fn({ action: 'upsert', item: { id, type, message, duration } }));
  return id;
}

export const toast = {
  loading: (message: string, options?: ToastOptions) => emitUpsert('loading', message, options),
  success: (message: string, options?: ToastOptions) => emitUpsert('success', message, options),
  error: (message: string, options?: ToastOptions) => emitUpsert('error', message, options),
  info: (message: string, options?: ToastOptions) => emitUpsert('info', message, options),
  dismiss: (id?: string) => {
    listeners.forEach((fn) => fn({ action: 'dismiss', id }));
  },
};

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const clearTimer = (id: string) => {
      const existing = timersRef.current.get(id);
      if (existing) {
        clearTimeout(existing);
        timersRef.current.delete(id);
      }
    };

    const handleEvent: ToastListener = (event) => {
      if (event.action === 'dismiss') {
        if (!event.id) {
          timersRef.current.forEach((timer) => clearTimeout(timer));
          timersRef.current.clear();
          setToasts([]);
          return;
        }
        clearTimer(event.id);
        setToasts((prev) => prev.filter((t) => t.id !== event.id));
        return;
      }

      const { item } = event;
      clearTimer(item.id);

      setToasts((prev) => {
        const exists = prev.some((t) => t.id === item.id);
        const next = exists
          ? prev.map((t) => (t.id === item.id ? item : t))
          : [...prev, item];
        return next.slice(-3);
      });

      if (item.duration > 0) {
        const timer = setTimeout(() => {
          timersRef.current.delete(item.id);
          setToasts((prev) => prev.filter((t) => t.id !== item.id));
        }, item.duration);
        timersRef.current.set(item.id, timer);
      }
    };

    listeners.add(handleEvent);
    return () => {
      listeners.delete(handleEvent);
      timersRef.current.forEach((timer) => clearTimeout(timer));
      timersRef.current.clear();
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[9999] flex flex-col items-end gap-1.5 pointer-events-none select-none"
    >
      {toasts.map((item) => {
        const dotColor =
          item.type === 'success'
            ? 'bg-emerald-500'
            : item.type === 'error'
            ? 'bg-rose-500'
            : 'bg-zinc-400';

        return (
          <div
            key={item.id}
            role="status"
            title={item.message}
            className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded bg-zinc-900 border border-zinc-800 text-foreground shadow-md text-xs max-w-[calc(100vw-2rem)] sm:max-w-[420px]"
          >
            {item.type === 'loading' ? (
              <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-zinc-400" />
            ) : (
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
            )}

            <span className="truncate select-text leading-snug">
              {item.message}
            </span>
          </div>
        );
      })}
    </div>
  );
};
