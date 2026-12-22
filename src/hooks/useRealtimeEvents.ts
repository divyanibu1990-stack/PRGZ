import { useEffect, useRef, useState } from 'react';
import type { RealtimeEventPayload } from '../shared/types';

export function useRealtimeEvents(
  onEvent: (event: RealtimeEventPayload) => void,
  enabled = true
): { connected: boolean; lastEvent: RealtimeEventPayload | null } {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<RealtimeEventPayload | null>(null);
  const handlerRef = useRef(onEvent);
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;

    let es: EventSource | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      es = new EventSource('/api/events');

      es.onopen = () => {
        if (!closed) setConnected(true);
      };

      es.onmessage = (msg) => {
        if (closed) return;
        try {
          const payload = JSON.parse(msg.data) as RealtimeEventPayload;
          if (!payload?.id || payload.type === 'connected') return;
          // Idempotent guard so reconnect replays never double-fire callbacks
          if (seenIdsRef.current.has(payload.id)) return;
          seenIdsRef.current.add(payload.id);
          if (seenIdsRef.current.size > 200) {
            const first = seenIdsRef.current.values().next().value;
            if (first) seenIdsRef.current.delete(first);
          }
          setLastEvent(payload);
          handlerRef.current(payload);
        } catch {
          // Ignore malformed keepalive frames
        }
      };

      es.onerror = () => {
        if (!closed) setConnected(false);
      };
    };

    connect();

    return () => {
      closed = true;
      setConnected(false);
      es?.close();
    };
  }, [enabled]);

  return { connected, lastEvent };
}
