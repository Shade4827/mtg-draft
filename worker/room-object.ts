import { DurableObject } from "cloudflare:workers";
import {
  applyClientCommand,
  createRoom,
  type ParticipantRecord,
  parseClientCommand,
  type RoomMutation,
  type RoomRecord,
  roomView,
  type ServerEvent,
} from "../shared/draft-room";

const MAX_MESSAGE_CHARS = 48_000;

interface RoomRow extends Record<string, SqlStorageValue> {
  phase: string;
  host_participant_id: string;
}

interface ParticipantRow extends Record<string, SqlStorageValue> {
  participant_id: string;
  display_name: string;
  seat: number | null;
  joined_at: number;
}

// 1 ルームが 1 オブジェクト。待機中はアラームもタイマーも持たず、Hibernation に入る。
// 書き込みは作成、参加、追い出し、開始、登録、選択、確定だけ。
// 再接続と切断では SQL を更新しない。ドラフトは draft_state の 1 行だけを更新する。
export class DraftRoom extends DurableObject<Cloudflare.Env> {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    void this.ctx.blockConcurrencyWhile(async () => {
      this.ensureSchema();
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
    try {
      this.handleMessage(socket, message);
    } catch {
      this.send(socket, { type: "error", code: "invalid_message" });
    }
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

  private ensureSchema(): void {
    // ピックの巡はまだ表にしない。参加者の行を残したまま、あとから足す。
    this.ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS room (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        phase TEXT NOT NULL,
        host_participant_id TEXT NOT NULL
      )`,
    );
    this.ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS participants (
        participant_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        seat INTEGER,
        joined_at INTEGER NOT NULL
      )`,
    );
    // ピックの状態は 1 行の JSON。新しいクラスや migration は足さない。
    this.ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS draft_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        state_json TEXT NOT NULL
      )`,
    );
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
    const result = createRoom(
      this.loadRoom(),
      {
        participantId: typeof record.participantId === "string" ? record.participantId : "",
        displayName: typeof record.displayName === "string" ? record.displayName : "",
      },
      Date.now(),
    );
    if (!result.ok) return Response.json({ error: result.code }, { status: 400 });
    this.persist(result.mutation);
    return Response.json({ ok: true });
  }

  private handleMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    const text = typeof message === "string" ? message : new TextDecoder().decode(message);
    if (text.length > MAX_MESSAGE_CHARS) {
      this.send(socket, { type: "error", code: "invalid_message" });
      return;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      this.send(socket, { type: "error", code: "invalid_message" });
      return;
    }
    const command = parseClientCommand(payload);
    if (!command) {
      this.send(socket, { type: "error", code: "invalid_message" });
      return;
    }
    const result = applyClientCommand(this.loadRoom(), command, {
      now: Date.now(),
      random: randomUnit,
      nextId: () => crypto.randomUUID(),
    });
    if (!result.ok) {
      this.send(socket, { type: "error", code: result.code });
      return;
    }
    this.persist(result.mutation);
    if (command.type === "hello")
      socket.serializeAttachment({ participantId: command.participantId });
    if (result.omitParticipantId) this.closeParticipant(result.omitParticipantId);
    if (result.broadcast) this.sendViews(result.room, result.omitParticipantId);
    else this.sendView(socket, result.room, command.participantId);
  }

  private loadRoom(): RoomRecord | null {
    const rows = this.ctx.storage.sql
      .exec<RoomRow>("SELECT phase, host_participant_id FROM room WHERE id = 1")
      .toArray();
    const row = rows[0];
    if (!row) return null;
    if (row.phase !== "lobby" && row.phase !== "started") {
      throw new Error(`unknown room phase: ${row.phase}`);
    }
    const participants = this.ctx.storage.sql
      .exec<ParticipantRow>(
        "SELECT participant_id, display_name, seat, joined_at FROM participants ORDER BY joined_at ASC, participant_id ASC",
      )
      .toArray();
    return {
      phase: row.phase,
      hostParticipantId: row.host_participant_id,
      participants: participants.map((participant) => ({
        participantId: participant.participant_id,
        displayName: participant.display_name,
        seat: typeof participant.seat === "number" ? participant.seat : null,
        joinedAt: participant.joined_at,
      })),
      draft: this.loadDraft(),
    };
  }

  private loadDraft(): RoomRecord["draft"] {
    const rows = this.ctx.storage.sql
      .exec<{ state_json: string }>("SELECT state_json FROM draft_state WHERE id = 1")
      .toArray();
    const json = rows[0]?.state_json;
    if (!json) return null;
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== "object") throw new Error("draft state");
    return parsed as RoomRecord["draft"];
  }

  private persist(mutation: RoomMutation): void {
    if (mutation.kind === "none") return;
    this.ctx.storage.transactionSync(() => {
      this.writeMutation(mutation);
    });
  }

  private writeMutation(mutation: Exclude<RoomMutation, { kind: "none" }>): void {
    const sql = this.ctx.storage.sql;
    if (mutation.kind === "create") {
      sql.exec(
        "INSERT INTO room (id, phase, host_participant_id) VALUES (1, 'lobby', ?)",
        mutation.participant.participantId,
      );
      this.insertParticipant(mutation.participant);
      return;
    }
    if (mutation.kind === "join") {
      this.insertParticipant(mutation.participant);
      return;
    }
    if (mutation.kind === "kick") {
      sql.exec("DELETE FROM participants WHERE participant_id = ?", mutation.targetId);
      return;
    }
    if (mutation.kind === "start") {
      for (const seat of mutation.seats) {
        sql.exec(
          "UPDATE participants SET seat = ? WHERE participant_id = ?",
          seat.seat,
          seat.participantId,
        );
      }
      sql.exec("UPDATE room SET phase = 'started' WHERE id = 1");
      sql.exec(
        "INSERT INTO draft_state (id, state_json) VALUES (1, ?)",
        JSON.stringify(mutation.draft),
      );
      return;
    }
    sql.exec("UPDATE draft_state SET state_json = ? WHERE id = 1", JSON.stringify(mutation.draft));
  }

  private insertParticipant(participant: ParticipantRecord): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO participants (participant_id, display_name, seat, joined_at) VALUES (?, ?, NULL, ?)",
      participant.participantId,
      participant.displayName,
      participant.joinedAt,
    );
  }

  private closeParticipant(participantId: string): void {
    const event: ServerEvent = { type: "kicked" };
    for (const socket of this.ctx.getWebSockets()) {
      if (attachedParticipantId(socket) !== participantId) continue;
      this.send(socket, event);
      socket.close(4001, "kicked");
    }
  }

  private sendViews(room: RoomRecord, omitParticipantId?: string): void {
    for (const socket of this.ctx.getWebSockets()) {
      const viewer = attachedParticipantId(socket);
      if (!viewer || viewer === omitParticipantId) continue;
      if (socket.readyState !== WebSocket.OPEN) continue;
      this.sendView(socket, room, viewer);
    }
  }

  private sendView(socket: WebSocket, room: RoomRecord, viewerId: string): void {
    const event: ServerEvent = { type: "state", room: roomView(room, viewerId) };
    this.send(socket, event);
  }

  private send(socket: WebSocket, event: ServerEvent): void {
    try {
      socket.send(JSON.stringify(event));
    } catch {
      // 閉じたソケットへは送らない。卓の状態は SQLite 側に残る。
    }
  }
}

function attachedParticipantId(socket: WebSocket): string | null {
  const value: unknown = socket.deserializeAttachment();
  if (!value || typeof value !== "object" || !("participantId" in value)) return null;
  const participantId = value.participantId;
  return typeof participantId === "string" ? participantId : null;
}

function randomUnit(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  const value = values[0];
  if (value === undefined) return 0;
  return value / 2 ** 32;
}
