import { useEffect, useRef, useState } from 'react';
import { useQueryClient, QueryKey } from '@tanstack/react-query';
import { io, Socket } from 'socket.io-client';
import { API_BASE } from '../api';

let sharedSocket: Socket | null = null;

function createAdminSocket(): Socket {
  return io(API_BASE || undefined, {
    withCredentials: true,
    transports: ['websocket', 'polling'],
    autoConnect: false,
  });
}

export function getSharedAdminSocket(): Socket {
  if (!sharedSocket) {
    sharedSocket = createAdminSocket();
  }
  return sharedSocket;
}

export function connectSharedAdminSocket(): Socket {
  const socket = getSharedAdminSocket();
  if (!socket.connected) {
    socket.connect();
  }
  return socket;
}

export function reconnectSharedAdminSocket(): Socket {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
  }
  sharedSocket = createAdminSocket();
  sharedSocket.connect();
  return sharedSocket;
}

export function disconnectSharedAdminSocket(): void {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
  }
}

export function useSocketConnected(): boolean {
  const [connected, setConnected] = useState(() => getSharedAdminSocket().connected);

  useEffect(() => {
    const socket = getSharedAdminSocket();
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    setConnected(socket.connected);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  return connected;
}

/**
 * Subscribes to Socket.IO events on the single shared connection and invalidates
 * the given React Query keys with trailing throttle (`800ms` default).
 */
export function useThrottledQueryInvalidation(
  events: string[],
  queryKeys: QueryKey[],
  throttleMs = 800
): void {
  const qc = useQueryClient();
  const eventsRef = useRef(events);
  const keysRef = useRef(queryKeys);
  eventsRef.current = events;
  keysRef.current = queryKeys;

  const eventsKey = events.join('|');

  useEffect(() => {
    const socket = getSharedAdminSocket();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pendingWhileHidden = false;

    const flush = () => {
      timer = null;
      for (const key of keysRef.current) {
        qc.invalidateQueries({ queryKey: key });
      }
    };

    const schedule = () => {
      if (document.visibilityState === 'hidden') {
        pendingWhileHidden = true;
        return;
      }
      if (timer !== null) return;
      timer = setTimeout(flush, throttleMs);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && pendingWhileHidden) {
        pendingWhileHidden = false;
        flush();
      }
    };

    const evList = eventsRef.current;
    for (const ev of evList) {
      socket.on(ev, schedule);
    }
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      for (const ev of evList) {
        socket.off(ev, schedule);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== null) clearTimeout(timer);
    };
  }, [qc, eventsKey, throttleMs]);
}
