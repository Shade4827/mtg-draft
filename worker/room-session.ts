// 卓の進行は SQLite だけが持つ。このクラスのフィールドに進行状態は置かない。
// Hibernation でインスタンスは消える。WebSocket の添付は、hello で確かめた参加者 ID だけ。
// 一度付けたら上書きしない。切断と再接続では SQL もアラームも更新しない。

import {
  applyClientCommand,
  type ClientCommand,
  createRoom,
  isParticipantId,
  type JoinCredential,
  KICKED_CLOSE_CODE,
  LEFT_CLOSE_CODE,
  type ParticipantRecord,
  parseClientCommand,
  ROOM_EXPIRED_CLOSE_CODE,
  type RoomCommandResult,
  type RoomErrorCode,
  type RoomMutation,
  type RoomRecord,
  roomView,
  type ServerEvent,
} from "../shared/draft-room";
import { parseStoredDraft } from "../shared/draft-progress";
import { ROOM_RETENTION_MS, SCHEMA_VERSION } from "../shared/room-retention";
import { isRoomToken, isTokenHash, sha256Hex, tokenHashesEqual } from "../shared/room-token";

const MAX_MESSAGE_CHARS = 48_000;

// 開いているソケットの readyState。WebSocket.OPEN と同じ。
const SOCKET_OPEN = 1;

export type SqlValue = string | number | null;

export interface RoomSqlCursor<T extends Record<string, SqlValue>> {
  toArray(): T[];
}

export interface RoomDurableStore {
  sql: {
    exec<T extends Record<string, SqlValue>>(
      query: string,
      ...bindings: SqlValue[]
    ): RoomSqlCursor<T>;
  };
  transactionSync(callback: () => void): void;
  getAlarm(): Promise<number | null>;
  setAlarm(scheduledTime: number): Promise<void>;
  deleteAlarm(): Promise<void>;
  deleteAll(): Promise<void>;
}

export interface RoomSocket {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

export interface RoomSessionOptions {
  now: () => number;
  random: () => number;
  nextId: () => string;
  nextToken: () => string;
  sockets: () => readonly RoomSocket[];
}

interface RoomColumns extends Record<string, SqlValue> {
  phase: string;
  host_participant_id: string;
}

interface ParticipantColumns extends Record<string, SqlValue> {
  participant_id: string;
  display_name: string;
  seat: number | null;
  joined_at: number;
  public_id: string | null;
  token_hash: string | null;
}

interface HelloAuth {
  credential?: JoinCredential;
  issuedToken?: string;
}

export class RoomSession {
  constructor(
    private readonly store: RoomDurableStore,
    private readonly options: RoomSessionOptions,
  ) {}

  ensureSchema(): void {
    if (this.schemaVersion() >= SCHEMA_VERSION) return;
    this.store.transactionSync(() => {
      this.createBaseTables();
      if (this.schemaVersion() < 1) this.migrateToV1(this.options.now());
      if (this.schemaVersion() < 2) this.migrateToV2();
    });
  }

  // 保存してある期限にアラームを合わせる。同じ時刻なら書き込まない。
  async ensureAlarm(): Promise<void> {
    const cleanupAt = this.deadline();
    if (cleanupAt == null) return;
    await this.schedule(cleanupAt);
  }

  async create(input: {
    participantId: string;
    displayName: string;
  }): Promise<{ ok: true; token: string } | { ok: false; code: RoomErrorCode }> {
    this.ensureSchema();
    const token = this.options.nextToken();
    if (!isRoomToken(token)) return { ok: false, code: "invalid_message" };
    const result = createRoom(
      this.loadRoom(),
      {
        participantId: input.participantId,
        displayName: input.displayName,
        publicId: this.options.nextId(),
        tokenHash: await sha256Hex(token),
      },
      this.options.now(),
    );
    if (!result.ok) return { ok: false, code: result.code };
    await this.persist(result);
    return { ok: true, token };
  }

  async handleMessage(socket: RoomSocket, message: string | ArrayBuffer): Promise<void> {
    this.ensureSchema();
    try {
      await this.apply(socket, message);
    } catch {
      this.send(socket, { type: "error", code: "invalid_message" });
    }
  }

  async onAlarm(): Promise<void> {
    this.ensureSchema();
    const cleanupAt = this.deadline();
    if (cleanupAt == null) return;
    if (this.options.now() < cleanupAt) {
      await this.schedule(cleanupAt);
      return;
    }
    this.tellSocketsGone();
    // deleteAll だけではアラームが残ることがあるので、先に消す。
    await this.store.deleteAlarm();
    await this.store.deleteAll();
  }

  private async apply(socket: RoomSocket, message: string | ArrayBuffer): Promise<void> {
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
    const pinned = attachedParticipantId(socket);
    if (pinned && command.participantId !== pinned) {
      this.send(socket, { type: "error", code: "invalid_participant" });
      return;
    }
    if (!pinned && command.type !== "hello") {
      this.send(socket, { type: "error", code: "invalid_participant" });
      return;
    }
    const room = this.loadRoom();
    const auth: ({ ok: true } & HelloAuth) | { ok: false; code: RoomErrorCode } = pinned
      ? { ok: true }
      : await this.authenticateHello(room, command);
    if (!auth.ok) {
      this.send(socket, { type: "error", code: auth.code });
      return;
    }
    const result = applyClientCommand(room, command, {
      now: this.options.now(),
      random: this.options.random,
      nextId: this.options.nextId,
      credential: auth.credential,
    });
    if (!result.ok) {
      this.send(socket, { type: "error", code: result.code });
      return;
    }
    await this.persist(result);
    if (!pinned && command.type === "hello" && inRoom(result.room, command.participantId)) {
      socket.serializeAttachment({ participantId: command.participantId });
    }
    if (result.omitParticipantId) {
      this.closeParticipant(result.omitParticipantId, command.type === "leave" ? "left" : "kicked");
    }
    const issuedToken = auth.issuedToken;
    if (result.broadcast) {
      this.sendViews(result.room, result.omitParticipantId, issuedToken ? socket : undefined);
      if (issuedToken) this.sendView(socket, result.room, command.participantId, issuedToken);
    } else if (command.type === "hello") {
      this.sendToParticipant(result.room, command.participantId);
    } else this.sendView(socket, result.room, command.participantId);
  }

  // 未接続の hello だけが身元を決める。既存の参加者はトークンのハッシュが一致したときだけ通す。
  private async authenticateHello(
    room: RoomRecord | null,
    command: ClientCommand,
  ): Promise<({ ok: true } & HelloAuth) | { ok: false; code: RoomErrorCode }> {
    if (command.type !== "hello") return { ok: false, code: "invalid_participant" };
    const member = room?.participants.find(
      (participant) => participant.participantId === command.participantId,
    );
    if (member) {
      if (!(await this.tokenMatches(command.token, member.tokenHash))) {
        return { ok: false, code: "invalid_participant" };
      }
      return { ok: true };
    }
    if (!room || !isParticipantId(command.participantId)) return { ok: true };
    const issuedToken = this.options.nextToken();
    if (!isRoomToken(issuedToken)) return { ok: false, code: "invalid_message" };
    return {
      ok: true,
      issuedToken,
      credential: { publicId: this.options.nextId(), tokenHash: await sha256Hex(issuedToken) },
    };
  }

  private async tokenMatches(token: string | undefined, hash: string): Promise<boolean> {
    if (!token || !isRoomToken(token) || !isTokenHash(hash)) return false;
    return tokenHashesEqual(await sha256Hex(token), hash);
  }

  private schemaVersion(): number {
    const tables = this.rows<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'",
    );
    const table = tables[0];
    if (!table) return 0;
    const rows = this.rows<{ schema_version: SqlValue }>(
      "SELECT schema_version FROM meta WHERE id = 1",
    );
    const version = rows[0]?.schema_version;
    return typeof version === "number" ? version : 0;
  }

  private createBaseTables(): void {
    this.sql(
      `CREATE TABLE IF NOT EXISTS room (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        phase TEXT NOT NULL,
        host_participant_id TEXT NOT NULL
      )`,
    );
    this.sql(
      `CREATE TABLE IF NOT EXISTS participants (
        participant_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        seat INTEGER,
        joined_at INTEGER NOT NULL,
        public_id TEXT,
        token_hash TEXT
      )`,
    );
    this.sql(
      `CREATE TABLE IF NOT EXISTS draft_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        state_json TEXT NOT NULL
      )`,
    );
    this.sql(
      `CREATE TABLE IF NOT EXISTS meta (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        schema_version INTEGER NOT NULL
      )`,
    );
  }

  // 期限の列を足す。ドラフトの JSON は変えない。
  private migrateToV1(now: number): void {
    this.ensureColumn(
      "room",
      "activity_at",
      "ALTER TABLE room ADD COLUMN activity_at INTEGER NOT NULL DEFAULT 0",
    );
    this.ensureColumn(
      "room",
      "cleanup_at",
      "ALTER TABLE room ADD COLUMN cleanup_at INTEGER NOT NULL DEFAULT 0",
    );
    this.backfillDeadline(now);
    this.sql("INSERT INTO meta (id, schema_version) VALUES (1, 1)");
  }

  // 公開 ID とトークンのハッシュを足す。無い行は NULL のまま読む。
  private migrateToV2(): void {
    this.ensureColumn(
      "participants",
      "public_id",
      "ALTER TABLE participants ADD COLUMN public_id TEXT",
    );
    this.ensureColumn(
      "participants",
      "token_hash",
      "ALTER TABLE participants ADD COLUMN token_hash TEXT",
    );
    this.sql("UPDATE meta SET schema_version = ? WHERE id = 1", SCHEMA_VERSION);
  }

  private ensureColumn(table: "room" | "participants", name: string, statement: string): void {
    const rows = this.rows<{ name: string }>(`PRAGMA table_info(${table})`);
    if (rows.some((row) => row.name === name)) return;
    this.sql(statement);
  }

  private backfillDeadline(now: number): void {
    const rows = this.rows<{ phase: string; cleanup_at: SqlValue }>(
      "SELECT phase, cleanup_at FROM room WHERE id = 1",
    );
    const row = rows[0];
    if (!row || (typeof row.cleanup_at === "number" && row.cleanup_at > 0)) return;
    if (row.phase !== "lobby" && row.phase !== "started") return;
    const cleanupAt = now + ROOM_RETENTION_MS;
    this.sql("UPDATE room SET activity_at = ?, cleanup_at = ? WHERE id = 1", now, cleanupAt);
  }

  private deadline(): number | null {
    const rows = this.rows<{ phase: string; cleanup_at: SqlValue }>(
      "SELECT phase, cleanup_at FROM room WHERE id = 1",
    );
    const row = rows[0];
    if (!row) return null;
    if (typeof row.cleanup_at === "number" && row.cleanup_at > 0) return row.cleanup_at;
    if (row.phase !== "lobby" && row.phase !== "started") return null;
    const now = this.options.now();
    const cleanupAt = now + ROOM_RETENTION_MS;
    this.sql(
      "UPDATE room SET activity_at = ?, cleanup_at = ? WHERE id = 1 AND cleanup_at = 0",
      now,
      cleanupAt,
    );
    return cleanupAt;
  }

  private loadRoom(): RoomRecord | null {
    const rows = this.rows<RoomColumns>("SELECT phase, host_participant_id FROM room WHERE id = 1");
    const row = rows[0];
    if (!row) return null;
    if (row.phase !== "lobby" && row.phase !== "started") {
      throw new Error(`unknown room phase: ${row.phase}`);
    }
    const participants = this.rows<ParticipantColumns>(
      "SELECT participant_id, display_name, seat, joined_at, public_id, token_hash FROM participants ORDER BY joined_at ASC, participant_id ASC",
    );
    return {
      phase: row.phase,
      hostParticipantId: row.host_participant_id,
      participants: participants.map((participant) => ({
        participantId: participant.participant_id,
        publicId: typeof participant.public_id === "string" ? participant.public_id : "",
        tokenHash: typeof participant.token_hash === "string" ? participant.token_hash : "",
        displayName: participant.display_name,
        seat: typeof participant.seat === "number" ? participant.seat : null,
        joinedAt: participant.joined_at,
      })),
      draft: this.loadDraft(),
    };
  }

  private loadDraft(): RoomRecord["draft"] {
    const rows = this.rows<{ state_json: string }>(
      "SELECT state_json FROM draft_state WHERE id = 1",
    );
    const json = rows[0]?.state_json;
    if (typeof json !== "string") return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error("draft state");
    }
    const draft = parseStoredDraft(parsed);
    if (!draft) throw new Error("draft state");
    return draft;
  }

  private async persist(result: Extract<RoomCommandResult, { ok: true }>): Promise<void> {
    const mutation = result.mutation;
    if (mutation.kind === "none") return;
    const now = this.options.now();
    const cleanupAt = now + ROOM_RETENTION_MS;
    this.store.transactionSync(() => {
      this.writeMutation(mutation);
      this.sql("UPDATE room SET activity_at = ?, cleanup_at = ? WHERE id = 1", now, cleanupAt);
    });
    try {
      await this.schedule(cleanupAt);
    } catch {
      // 行は残っている。次の起動でアラームを付け直す。
    }
  }

  private async schedule(cleanupAt: number): Promise<void> {
    const scheduled = await this.store.getAlarm();
    if (scheduled === cleanupAt) return;
    await this.store.setAlarm(cleanupAt);
  }

  private writeMutation(mutation: Exclude<RoomMutation, { kind: "none" }>): void {
    if (mutation.kind === "create") {
      this.sql(
        "INSERT INTO room (id, phase, host_participant_id) VALUES (1, 'lobby', ?)",
        mutation.participant.participantId,
      );
      this.insertParticipant(mutation.participant);
      return;
    }
    if (mutation.kind === "join") {
      this.insertParticipant(mutation.participant);
      this.sql("UPDATE room SET host_participant_id = ? WHERE id = 1", mutation.hostParticipantId);
      return;
    }
    if (mutation.kind === "kick") {
      this.sql("DELETE FROM participants WHERE participant_id = ?", mutation.targetId);
      return;
    }
    if (mutation.kind === "leave") {
      this.sql("DELETE FROM participants WHERE participant_id = ?", mutation.targetId);
      this.sql("UPDATE room SET host_participant_id = ? WHERE id = 1", mutation.hostParticipantId);
      return;
    }
    if (mutation.kind === "start") {
      for (const seat of mutation.seats) {
        this.sql(
          "UPDATE participants SET seat = ? WHERE participant_id = ?",
          seat.seat,
          seat.participantId,
        );
      }
      this.sql("UPDATE room SET phase = 'started' WHERE id = 1");
      this.sql(
        "INSERT INTO draft_state (id, state_json) VALUES (1, ?)",
        JSON.stringify(mutation.draft),
      );
      return;
    }
    this.sql("UPDATE draft_state SET state_json = ? WHERE id = 1", JSON.stringify(mutation.draft));
  }

  private insertParticipant(participant: ParticipantRecord): void {
    this.sql(
      "INSERT INTO participants (participant_id, display_name, seat, joined_at, public_id, token_hash) VALUES (?, ?, NULL, ?, ?, ?)",
      participant.participantId,
      participant.displayName,
      participant.joinedAt,
      participant.publicId,
      participant.tokenHash,
    );
  }

  private closeParticipant(participantId: string, reason: "kicked" | "left"): void {
    const event: ServerEvent = reason === "left" ? { type: "left" } : { type: "kicked" };
    const code = reason === "left" ? LEFT_CLOSE_CODE : KICKED_CLOSE_CODE;
    for (const socket of this.options.sockets()) {
      if (attachedParticipantId(socket) !== participantId) continue;
      this.send(socket, event);
      try {
        socket.close(code, reason);
      } catch {
        // 閉じたソケットは無視する。卓の行は残る。
      }
    }
  }

  private sendViews(room: RoomRecord, omitParticipantId?: string, skip?: RoomSocket): void {
    for (const socket of this.options.sockets()) {
      if (socket === skip) continue;
      const viewer = attachedParticipantId(socket);
      if (!viewer || viewer === omitParticipantId) continue;
      if (socket.readyState !== SOCKET_OPEN) continue;
      this.sendView(socket, room, viewer);
    }
  }

  // 同じ参加者の開いているタブ全部へ、最新の状態を送り直す。
  private sendToParticipant(room: RoomRecord, participantId: string): void {
    for (const socket of this.options.sockets()) {
      if (socket.readyState !== SOCKET_OPEN) continue;
      if (attachedParticipantId(socket) !== participantId) continue;
      this.sendView(socket, room, participantId);
    }
  }

  private sendView(socket: RoomSocket, room: RoomRecord, viewerId: string, token?: string): void {
    const event: ServerEvent = token
      ? { type: "state", room: roomView(room, viewerId), token }
      : { type: "state", room: roomView(room, viewerId) };
    this.send(socket, event);
  }

  private tellSocketsGone(): void {
    const event: ServerEvent = { type: "error", code: "room_gone" };
    for (const socket of this.options.sockets()) {
      if (socket.readyState !== SOCKET_OPEN) continue;
      this.send(socket, event);
      try {
        socket.close(ROOM_EXPIRED_CLOSE_CODE, "room_gone");
      } catch {
        // 閉じたソケットは無視する。
      }
    }
  }

  private send(socket: RoomSocket, event: ServerEvent): void {
    try {
      socket.send(JSON.stringify(event));
    } catch {
      // 閉じたソケットへは送らない。卓の状態は SQLite 側に残る。
    }
  }

  private sql(query: string, ...bindings: SqlValue[]): void {
    this.store.sql.exec(query, ...bindings);
  }

  private rows<T extends Record<string, SqlValue>>(query: string, ...bindings: SqlValue[]): T[] {
    return this.store.sql.exec<T>(query, ...bindings).toArray();
  }
}

function attachedParticipantId(socket: RoomSocket): string | null {
  const value: unknown = socket.deserializeAttachment();
  if (!value || typeof value !== "object" || !("participantId" in value)) return null;
  const participantId = value.participantId;
  return typeof participantId === "string" ? participantId : null;
}

function inRoom(room: RoomRecord, participantId: string): boolean {
  return room.participants.some((participant) => participant.participantId === participantId);
}
