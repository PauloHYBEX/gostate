import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { API_BASE } from './api';

let sharedSocket: Socket | null = null;
let lastToken: string | null = null;

export function getSharedSocket(): Socket | null {
  const token = localStorage.getItem('gostate:token');
  if (!token) {
    if (sharedSocket) {
      sharedSocket.disconnect();
      sharedSocket = null;
      lastToken = null;
    }
    return null;
  }

  if (sharedSocket && lastToken === token) {
    return sharedSocket;
  }

  if (sharedSocket) {
    sharedSocket.disconnect();
  }

  lastToken = token;
  sharedSocket = io(API_BASE || window.location.origin, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 8000,
  });

  return sharedSocket;
}

export function disconnectSharedSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
    lastToken = null;
  }
}

export function useThrottledQueryInvalidation(
  events: readonly string[],
  queryKeys: readonly QueryKey[],
  throttleMs = 800,
  enabled = true
) {
  const queryClient = useQueryClient();
  const eventsRef = useRef(events);
  const keysRef = useRef(queryKeys);
  eventsRef.current = events;
  keysRef.current = queryKeys;

  const eventsSignature = events.join('|');
  const keysSignature = JSON.stringify(queryKeys);

  useEffect(() => {
    if (!enabled) return;
    const socket = getSharedSocket();
    if (!socket) return;

    let lastFlush = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pendingWhileHidden = false;

    const flush = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        pendingWhileHidden = true;
        return;
      }
      pendingWhileHidden = false;
      lastFlush = Date.now();
      for (const key of keysRef.current) {
        queryClient.invalidateQueries({ queryKey: key });
      }
    };

    const scheduleFlush = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        pendingWhileHidden = true;
        return;
      }
      const elapsed = Date.now() - lastFlush;
      if (elapsed >= throttleMs && !timer) {
        flush();
      } else if (!timer) {
        timer = setTimeout(flush, Math.max(50, throttleMs - elapsed));
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && pendingWhileHidden) {
        flush();
      }
    };

    const activeEvents = eventsRef.current;
    for (const ev of activeEvents) {
      socket.on(ev, scheduleFlush);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      if (timer) clearTimeout(timer);
      for (const ev of activeEvents) {
        socket.off(ev, scheduleFlush);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [enabled, eventsSignature, keysSignature, queryClient, throttleMs]);
}
