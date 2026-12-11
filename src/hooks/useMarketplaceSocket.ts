import { useEffect, useRef, useState, useCallback } from 'react';
import type { WsServerEvent } from '../types';

export type WsConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

interface UseMarketplaceSocketOptions {
  token: string | null;
  onEvent: (event: WsServerEvent) => void;
}

export function useMarketplaceSocket({ token, onEvent }: UseMarketplaceSocketOptions) {
  const [status, setStatus] = useState<WsConnectionStatus>('connecting');
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const wsRef = useRef<WebSocket | null>(null);
  const onEventRef = useRef(onEvent);
  const tokenRef = useRef(token);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    tokenRef.current = token;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify(token ? { type: 'auth:identify', token } : { type: 'auth:logout' })
      );
    }
  }, [token]);

  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;
    let retryMs = 800;
    let everOpened = false;
    let consecutiveFailures = 0;

    function connect() {
      if (closedByCleanup) return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        everOpened = true;
        consecutiveFailures = 0;
        setStatus('connected');
        retryMs = 800;
        if (tokenRef.current) {
          ws.send(JSON.stringify({ type: 'auth:identify', token: tokenRef.current }));
        }
      };

      ws.onmessage = (msgEvent) => {
        try {
          const parsed = JSON.parse(msgEvent.data) as WsServerEvent;
          if (parsed.type === 'sync:init') {
            setOnlineCount(parsed.payload.onlineCount);
          } else if (parsed.type === 'presence:update') {
            setOnlineCount(parsed.payload.onlineCount);
          }
          onEventRef.current(parsed);
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (closedByCleanup) return;
        consecutiveFailures += 1;
        setStatus('reconnecting');
        // On serverless hosts (e.g. Vercel) where /ws upgrades are unsupported, avoid endless reconnect loops
        if (!everOpened && consecutiveFailures >= 2) {
          return;
        }
        if (reconnectTimer) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(() => {
          retryMs = Math.min(8000, Math.round(retryMs * 1.5));
          connect();
        }, retryMs);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    const handleOnline = () => {
      if (closedByCleanup) return;
      const state = wsRef.current?.readyState;
      if (state === WebSocket.OPEN || state === WebSocket.CONNECTING) return;
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      retryMs = 800;
      connect();
    };

    connect();
    window.addEventListener('online', handleOnline);

    return () => {
      closedByCleanup = true;
      window.removeEventListener('online', handleOnline);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const sendTyping = useCallback((threadId: string, recipientId: string, isTyping: boolean) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'typing:set',
          threadId,
          recipientId,
          isTyping,
        })
      );
    }
  }, []);

  const sendListingView = useCallback((listingId: string | null) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify(
          listingId ? { type: 'listing:view', listingId } : { type: 'listing:leave' }
        )
      );
    }
  }, []);

  return { status, onlineCount, sendTyping, sendListingView };
}
