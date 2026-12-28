type MessageHandler = (msg: Record<string, unknown>) => void;

class SignalingClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<MessageHandler>();
  private queue: string[] = [];
  private reconnectTimer: number | null = null;
  private stopped = false;
  private identity: { userId: string; displayName: string; photoURL: string } | null = null;
  public peerId: string | null = null;

  public connect(): void {
    this.stopped = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.identity) {
        this.send({ type: 'identity:set', ...this.identity });
      }
      while (this.queue.length > 0) {
        const next = this.queue.shift();
        if (next && ws.readyState === WebSocket.OPEN) {
          ws.send(next);
        }
      }
      this.send({ type: 'rooms:request' });
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as Record<string, unknown>;
        if (parsed.type === 'connected' && typeof parsed.peerId === 'string') {
          this.peerId = parsed.peerId;
        }
        for (const handler of this.listeners) {
          handler(parsed);
        }
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onclose = () => {
      this.ws = null;
      if (!this.stopped && this.reconnectTimer === null) {
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, 1800);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  public setIdentity(userId: string, displayName: string, photoURL: string): void {
    this.identity = { userId, displayName, photoURL };
    this.send({ type: 'identity:set', userId, displayName, photoURL });
  }

  public send(payload: Record<string, unknown>): void {
    const raw = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
    } else {
      if (this.queue.length < 40) this.queue.push(raw);
      this.connect();
    }
  }

  public subscribe(handler: MessageHandler): () => void {
    this.listeners.add(handler);
    this.connect();
    return () => {
      this.listeners.delete(handler);
    };
  }
}

export const signaling = new SignalingClient();
