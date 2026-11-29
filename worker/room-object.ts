import { DurableObject } from "cloudflare:workers";
import { type RoomDurableStore, RoomSession } from "./room-session";

// 1 ルームが 1 オブジェクト。待機中のタイマーは持たない。
// アラームは保持期限の 1 つだけで、鳴るまでは Hibernation に入る。
// 書き込みは作成、参加、追い出し、開始、登録、選択、確定だけ。
// 再接続と切断では SQL もアラームも更新しない。
export class DraftRoom extends DurableObject<Cloudflare.Env> {
  private readonly session: RoomSession;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    // 進行状態はこのフィールドに置かない。休止するとインスタンスごと消える。
    this.session = new RoomSession(durableStore(ctx.storage), {
      now: () => Date.now(),
      random: randomUnit,
      nextId: () => crypto.randomUUID(),
      nextToken: randomToken,
      sockets: () => this.ctx.getWebSockets(),
    });
    void this.ctx.blockConcurrencyWhile(async () => {
      this.session.ensureSchema();
      await this.session.ensureAlarm();
    });
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/create")
      return this.createFromRequest(request);
    return new Response("not found", { status: 404 });
  }

  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.session.handleMessage(socket, message);
  }

  override async webSocketClose(
    _socket: WebSocket,
    _code: number,
    _reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    // 切断では参加者を消さない。状態が残っている間は同じ ID で戻れる。
  }

  override async webSocketError(_socket: WebSocket, _error: unknown): Promise<void> {
    // ソケットのエラーでも卓の行は変えない。
  }

  override async alarm(): Promise<void> {
    await this.session.onAlarm();
  }

  private async createFromRequest(request: Request): Promise<Response> {
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return Response.json({ error: "invalid_message" }, { status: 400 });
    }
    if (!payload || typeof payload !== "object") {
      return Response.json({ error: "invalid_message" }, { status: 400 });
    }
    const record = payload as { participantId?: unknown; displayName?: unknown };
    const result = await this.session.create({
      participantId: typeof record.participantId === "string" ? record.participantId : "",
      displayName: typeof record.displayName === "string" ? record.displayName : "",
    });
    if (!result.ok) return Response.json({ error: result.code }, { status: 400 });
    return Response.json({ ok: true, token: result.token });
  }
}

function durableStore(storage: DurableObjectState["storage"]): RoomDurableStore {
  return {
    sql: {
      exec(query, ...bindings) {
        return storage.sql.exec(query, ...bindings);
      },
    },
    transactionSync(callback) {
      storage.transactionSync(callback);
    },
    getAlarm() {
      return storage.getAlarm();
    },
    setAlarm(scheduledTime) {
      return storage.setAlarm(scheduledTime);
    },
    deleteAlarm() {
      return storage.deleteAlarm();
    },
    deleteAll() {
      return storage.deleteAll();
    },
  };
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

function randomUnit(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  const value = values[0];
  if (value === undefined) return 0;
  return value / 2 ** 32;
}
