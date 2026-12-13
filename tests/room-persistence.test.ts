import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import { describe, expect, it } from "vite-plus/test";
import { initialDraft, type PhysicalCard } from "../shared/draft-progress";
import {
  KICKED_CLOSE_CODE,
  LEFT_CLOSE_CODE,
  parseServerEvent,
  ROOM_EXPIRED_CLOSE_CODE,
  type RoomView,
  type ServerEvent,
} from "../shared/draft-room";
import { ROOM_RETENTION_MS, SCHEMA_VERSION } from "../shared/room-retention";
import { sha256Hex } from "../shared/room-token";
import { RoomSession, type RoomSocket, type SqlValue } from "../worker/room-session";

const people = {
  host: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  beta: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  gamma: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  delta: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
} as const;

function card(number: number, name: string): PhysicalCard {
  const id = `00000000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
  return { cardId: id, oracleId: id, nameEn: name, nameJa: null };
}

class FakeSocket implements RoomSocket {
  readyState = 1;
  sent: string[] = [];
  closeCode: number | null = null;
  closeReason = "";
  private attachment: unknown = null;

  send(data: string): void {
    if (this.readyState !== 1) throw new Error("closed");
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3;
    this.closeCode = code ?? null;
    this.closeReason = reason ?? "";
  }

  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }

  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }
}

class SqliteRoomStore {
  readonly db = new DatabaseSync(":memory:");
  alarm: number | null = null;
  alarmWrites = 0;

  readonly sql = {
    exec: <T extends Record<string, SqlValue>>(query: string, ...bindings: SqlValue[]) => {
      const statement = this.db.prepare(query);
      const reads = /^(select|pragma|with)\b/i.test(query.trimStart());
      if (!reads) {
        statement.run(...bindings);
        return { toArray: (): T[] => [] };
      }
      const rows = statement.all(...bindings).map((row) => normalizeRow(row));
      return { toArray: () => rows as T[] };
    },
  };

  transactionSync(callback: () => void): void {
    this.db.exec("BEGIN");
    try {
      callback();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async getAlarm(): Promise<number | null> {
    return this.alarm;
  }

  async setAlarm(scheduledTime: number): Promise<void> {
    this.alarm = scheduledTime;
    this.alarmWrites += 1;
  }

  async deleteAlarm(): Promise<void> {
    this.alarm = null;
  }

  async deleteAll(): Promise<void> {
    const names = this.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[];
    for (const row of names) {
      if (!/^[A-Za-z0-9_]+$/.test(row.name)) continue;
      this.db.exec(`DROP TABLE "${row.name}"`);
    }
    this.alarm = null;
  }
}

function normalizeRow(row: Record<string, SQLOutputValue>): Record<string, SqlValue> {
  const out: Record<string, SqlValue> = {};
  for (const [key, value] of Object.entries(row)) out[key] = normalizeValue(value);
  return out;
}

function normalizeValue(value: SQLOutputValue): SqlValue {
  if (value == null) return null;
  if (typeof value === "number" || typeof value === "string") return value;
  if (typeof value === "bigint") return Number(value);
  throw new Error("unexpected sqlite value");
}

let tokens = new Map<string, string>();

function harness() {
  const store = new SqliteRoomStore();
  const sockets: FakeSocket[] = [];
  const clock = { now: 1_700_000_000_000 };
  tokens = new Map();
  let serial = 1;
  let tokenSerial = 1;
  const open = () =>
    new RoomSession(store, {
      now: () => clock.now,
      random: () => 0.999,
      nextId: () => {
        const id = `11111111-1111-4111-8111-${serial.toString(16).padStart(12, "0")}`;
        serial += 1;
        return id;
      },
      nextToken: () => {
        const token = tokenSerial.toString(16).padStart(64, "0");
        tokenSerial += 1;
        return token;
      },
      sockets: () => sockets,
    });
  return { store, sockets, clock, open, tokens };
}

async function boot(session: RoomSession): Promise<void> {
  session.ensureSchema();
  await session.ensureAlarm();
}

function text(command: unknown): string {
  return JSON.stringify(command);
}

function hello(participantId: string, displayName?: string): string {
  const token = tokens.get(participantId);
  const command: { type: "hello"; participantId: string; displayName?: string; token?: string } = {
    type: "hello",
    participantId,
  };
  if (displayName !== undefined) command.displayName = displayName;
  if (token) command.token = token;
  return text(command);
}

function remember(socket: FakeSocket, participantId: string): void {
  const event = lastEvent(socket);
  if (event.type === "state" && event.token) tokens.set(participantId, event.token);
}

async function createHost(session: RoomSession): Promise<{ ok: true; token: string }> {
  const created = await session.create({ participantId: people.host, displayName: "ホスト" });
  if (!created.ok) throw new Error(created.code);
  tokens.set(people.host, created.token);
  return created;
}

async function sayHello(
  session: RoomSession,
  socket: FakeSocket,
  participantId: string,
  displayName?: string,
): Promise<void> {
  await session.handleMessage(socket, hello(participantId, displayName));
  remember(socket, participantId);
}

function publicId(view: RoomView, displayName: string): string {
  const person = view.participants.find((item) => item.displayName === displayName);
  if (!person) throw new Error(displayName);
  return person.publicId;
}

function lastEvent(socket: FakeSocket): ServerEvent {
  const raw = socket.sent.at(-1);
  if (!raw) throw new Error("no event");
  const event = parseServerEvent(JSON.parse(raw));
  if (!event) throw new Error(raw);
  return event;
}

function lastState(socket: FakeSocket): RoomView {
  const event = lastEvent(socket);
  if (event.type !== "state") throw new Error(event.type);
  return event.room;
}

function cleanupAt(store: SqliteRoomStore): number | null {
  const rows = store.sql
    .exec<{ cleanup_at: SqlValue }>("SELECT cleanup_at FROM room WHERE id = 1")
    .toArray();
  const value = rows[0]?.cleanup_at;
  return typeof value === "number" ? value : null;
}

function stateJson(store: SqliteRoomStore): string | null {
  const rows = store.sql
    .exec<{ state_json: SqlValue }>("SELECT state_json FROM draft_state WHERE id = 1")
    .toArray();
  const value = rows[0]?.state_json;
  return typeof value === "string" ? value : null;
}

describe("保持期限", () => {
  it("未開始も進行中も終了後も、最後の変更から 24 時間", () => {
    expect(ROOM_RETENTION_MS).toBe(24 * 60 * 60 * 1000);
  });
});

describe("Durable Object の SQLite", () => {
  it("消えたアラームは、保存してある期限のまま付け直す", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    await createHost(session);
    const deadline = cleanupAt(h.store);
    h.store.alarm = null;
    h.clock.now += 60_000;
    const revived = h.open();
    await boot(revived);
    expect(h.store.alarm).toBe(deadline);
    expect(cleanupAt(h.store)).toBe(deadline);
    expect(h.store.alarmWrites).toBe(2);
  });

  it("再接続では行もアラームも更新せず、休止後も選択と席が戻る", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    await createHost(session);
    expect(cleanupAt(h.store)).toBe(h.clock.now + ROOM_RETENTION_MS);
    expect(h.store.alarmWrites).toBe(1);

    const host = new FakeSocket();
    const beta = new FakeSocket();
    const gamma = new FakeSocket();
    const delta = new FakeSocket();
    h.sockets.push(host, beta, gamma, delta);
    await sayHello(session, host, people.host);
    expect(h.store.alarmWrites).toBe(1);
    expect(host.deserializeAttachment()).toEqual({ participantId: people.host });

    h.clock.now += 60_000;
    await sayHello(session, host, people.host, "別名");
    expect(cleanupAt(h.store)).toBe(1_700_000_000_000 + ROOM_RETENTION_MS);
    expect(lastState(host).participants[0]?.displayName).toBe("ホスト");
    expect(h.store.alarmWrites).toBe(1);

    await sayHello(session, beta, people.beta, "B");
    await sayHello(session, gamma, people.gamma, "C");
    await sayHello(session, delta, people.delta, "D");
    expect(cleanupAt(h.store)).toBe(h.clock.now + ROOM_RETENTION_MS);

    h.clock.now += 1_000;
    await session.handleMessage(
      host,
      text({ type: "start", participantId: people.host, mode: "self" }),
    );
    expect(cleanupAt(h.store)).toBe(h.clock.now + ROOM_RETENTION_MS);
    expect(lastState(host).participants.map((person) => person.seat)).toEqual([1, 2, 3, 4]);

    const packs = [
      [people.host, host, [card(11, "H1"), card(12, "H2")]],
      [people.beta, beta, [card(21, "B1"), card(22, "B2")]],
      [people.gamma, gamma, [card(31, "G1"), card(32, "G2")]],
      [people.delta, delta, [card(41, "D1"), card(42, "D2")]],
    ] as const;
    for (const [id, socket, cards] of packs) {
      await session.handleMessage(
        socket,
        text({ type: "save_pack", participantId: id, cards, confirmCount: true }),
      );
    }
    const hand = lastState(host).you?.hand[0];
    if (!hand) throw new Error("hand");
    h.clock.now += 1_000;
    await session.handleMessage(
      host,
      text({ type: "select_card", participantId: people.host, cardId: hand.cardId }),
    );
    const savedJson = stateJson(h.store);
    const writes = h.store.alarmWrites;
    const deadline = cleanupAt(h.store);

    host.readyState = 3;
    h.clock.now += 30_000;
    const revived = h.open();
    await boot(revived);
    expect(h.store.alarmWrites).toBe(writes);
    expect(cleanupAt(h.store)).toBe(deadline);
    expect(stateJson(h.store)).toBe(savedJson);

    const returned = new FakeSocket();
    h.sockets.push(returned);
    await sayHello(revived, returned, people.host);
    expect(cleanupAt(h.store)).toBe(deadline);
    expect(h.store.alarmWrites).toBe(writes);
    const restored = lastState(returned);
    expect(restored.you?.selectedCardId).toBe(hand.cardId);
    expect(restored.you?.hand.map((item) => item.nameEn)).toEqual(["H1", "H2"]);
    expect(restored.participants.map((person) => person.seat)).toEqual([1, 2, 3, 4]);
    expect(restored.draft?.mode).toBe("self");
    expect(restored.youAreHost).toBe(true);

    const otherTab = new FakeSocket();
    h.sockets.push(otherTab);
    await sayHello(revived, otherTab, people.host);
    expect(lastState(otherTab).you?.selectedCardId).toBe(hand.cardId);
    expect(lastState(returned).you?.selectedCardId).toBe(hand.cardId);

    const betaCard = lastState(beta).you?.hand[0];
    if (!betaCard) throw new Error("beta hand");
    const before = returned.sent.length;
    h.clock.now += 1_000;
    await revived.handleMessage(
      beta,
      text({ type: "select_card", participantId: people.beta, cardId: betaCard.cardId }),
    );
    expect(returned.sent.length).toBeGreaterThan(before);
    expect(lastState(returned).you?.selectedCardId).toBe(hand.cardId);
    expect(h.store.alarmWrites).toBe(writes + 1);
  });

  it("確定したプールとキューは、メモリを捨てたあとも本人にだけ戻る", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    const players = await seat(h, session);
    const packs = [
      [people.host, players.host, [card(11, "H1"), card(12, "H2")]],
      [people.beta, players.beta, [card(21, "B1"), card(22, "B2")]],
      [people.gamma, players.gamma, [card(31, "G1"), card(32, "G2")]],
      [people.delta, players.delta, [card(41, "D1"), card(42, "D2")]],
    ] as const;
    for (const [id, socket, cards] of packs) {
      await session.handleMessage(
        socket,
        text({ type: "save_pack", participantId: id, cards, confirmCount: true }),
      );
    }
    const picked = lastState(players.host).you?.hand[0];
    if (!picked) throw new Error("picked");
    await session.handleMessage(
      players.host,
      text({ type: "select_card", participantId: people.host, cardId: picked.cardId }),
    );
    await session.handleMessage(
      players.host,
      text({ type: "confirm_pick", participantId: people.host }),
    );

    const revived = h.open();
    await boot(revived);
    const host = new FakeSocket();
    const beta = new FakeSocket();
    h.sockets.push(host, beta);
    await sayHello(revived, host, people.host);
    await sayHello(revived, beta, people.beta);
    expect(lastState(host).you?.pool.map((item) => item.nameEn)).toEqual(["H1"]);
    expect(lastState(host).you?.hand).toEqual([]);
    expect(JSON.stringify(lastState(host))).not.toContain("H2");
    expect(lastState(beta).you?.queueCount).toBe(1);
    expect(lastState(beta).you?.hand.map((item) => item.nameEn)).toEqual(["B1", "B2"]);
    expect(JSON.stringify(lastState(beta))).not.toContain("H2");
    expect(lastState(beta).participants.find((person) => person.isYou)?.waiting).toBe(true);
  });

  it("ホスト方式のパックは、休止後もホストにだけ戻る", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    const players = await seat(h, session, "host");
    await session.handleMessage(
      players.host,
      text({
        type: "save_pack",
        participantId: people.host,
        cards: [card(1, "Secret")],
        confirmCount: true,
      }),
    );
    const revived = h.open();
    await boot(revived);
    const host = new FakeSocket();
    const beta = new FakeSocket();
    h.sockets.push(host, beta);
    await sayHello(revived, host, people.host);
    await sayHello(revived, beta, people.beta);
    const hostView = lastState(host);
    const betaView = lastState(beta);
    expect(hostView.draft?.mode).toBe("host");
    expect(hostView.you?.canRegister).toBe(true);
    expect(hostView.you?.packs.map((pack) => pack.cards.map((item) => item.nameEn))).toEqual([
      ["Secret"],
    ]);
    expect(betaView.you?.canRegister).toBe(false);
    expect(betaView.you?.packs).toEqual([]);
    expect(JSON.stringify(betaView)).not.toContain("Secret");
  });

  it("3 巡が終わっても期限は最後の変更から 24 時間で、プールは戻る", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    const players = await seat(h, session);
    let serial = 100;
    for (let round = 0; round < 3; round += 1) {
      for (const [id, socket] of entries(players)) {
        const dealt = card(serial, `${id.slice(0, 1)}${round}`);
        serial += 1;
        await session.handleMessage(
          socket,
          text({ type: "save_pack", participantId: id, cards: [dealt], confirmCount: true }),
        );
      }
      for (const [id, socket] of entries(players)) {
        const hand = lastState(socket).you?.hand[0];
        if (!hand) throw new Error("hand");
        await session.handleMessage(
          socket,
          text({ type: "select_card", participantId: id, cardId: hand.cardId }),
        );
        if (round === 2 && id === people.delta) h.clock.now += 5_000;
        await session.handleMessage(socket, text({ type: "confirm_pick", participantId: id }));
      }
    }
    expect(lastState(players.host).draft?.step).toBe("complete");
    expect(lastState(players.host).you?.pool).toHaveLength(3);
    expect(cleanupAt(h.store)).toBe(h.clock.now + ROOM_RETENTION_MS);

    const names = lastState(players.host).you?.pool.map((item) => item.nameEn);
    const revived = h.open();
    await boot(revived);
    const host = new FakeSocket();
    h.sockets.push(host);
    await sayHello(revived, host, people.host);
    expect(lastState(host).draft?.step).toBe("complete");
    expect(lastState(host).you?.pool.map((item) => item.nameEn)).toEqual(names);
  });

  it("同じ参加者の切断と追い出しでは、残った人の期限を切らない", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    await createHost(session);
    const host = new FakeSocket();
    const beta = new FakeSocket();
    h.sockets.push(host, beta);
    await sayHello(session, host, people.host);
    await sayHello(session, beta, people.beta, "B");
    const deadline = cleanupAt(h.store);
    const writes = h.store.alarmWrites;
    host.readyState = 3;
    h.clock.now += 60_000;
    const revived = h.open();
    await boot(revived);
    expect(cleanupAt(h.store)).toBe(deadline);
    expect(h.store.alarmWrites).toBe(writes);
    expect(lastState(beta).participants).toHaveLength(2);

    h.clock.now += 1_000;
    await revived.handleMessage(
      beta,
      text({
        type: "kick",
        participantId: people.beta,
        targetId: publicId(lastState(beta), "ホスト"),
      }),
    );
    expect(lastEvent(beta)).toEqual({ type: "error", code: "not_host" });
    const hostAgain = new FakeSocket();
    h.sockets.push(hostAgain);
    await sayHello(revived, hostAgain, people.host);
    await revived.handleMessage(
      hostAgain,
      text({
        type: "kick",
        participantId: people.host,
        targetId: publicId(lastState(hostAgain), "B"),
      }),
    );
    expect(beta.closeCode).toBe(KICKED_CLOSE_CODE);
    expect(lastEvent(beta).type).toBe("kicked");
    expect(lastState(hostAgain).participants).toHaveLength(1);
    expect(cleanupAt(h.store)).toBe(h.clock.now + ROOM_RETENTION_MS);
  });

  it("開始前の退室は参加者を外し、ホストが抜けると次の人へ渡す", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    await createHost(session);
    const host = new FakeSocket();
    const beta = new FakeSocket();
    const gamma = new FakeSocket();
    h.sockets.push(host, beta, gamma);
    await sayHello(session, host, people.host);
    h.clock.now += 1_000;
    await sayHello(session, beta, people.beta, "B");
    h.clock.now += 1_000;
    await sayHello(session, gamma, people.gamma, "C");
    h.clock.now += 1_000;
    await session.handleMessage(host, text({ type: "leave", participantId: people.host }));
    expect(host.closeCode).toBe(LEFT_CLOSE_CODE);
    expect(host.closeReason).toBe("left");
    expect(lastEvent(host)).toEqual({ type: "left" });
    const view = lastState(beta);
    expect(view.youAreHost).toBe(true);
    expect(view.participants.map((participant) => participant.displayName)).toEqual(["B", "C"]);
    expect(view.participants.map((participant) => participant.isHost)).toEqual([true, false]);
    const shown = JSON.stringify(view);
    expect(shown).not.toContain(people.host);
    expect(shown).not.toContain(people.beta);
    expect(shown).not.toContain(people.gamma);
    expect(cleanupAt(h.store)).toBe(h.clock.now + ROOM_RETENTION_MS);
  });

  it("期限前のアラームでは消さず、期限で room_gone にしてストレージを空にする", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    await createHost(session);
    const host = new FakeSocket();
    h.sockets.push(host);
    await sayHello(session, host, people.host);
    const deadline = cleanupAt(h.store);
    if (deadline == null) throw new Error("deadline");
    h.clock.now = deadline - 1;
    await session.onAlarm();
    expect(cleanupAt(h.store)).toBe(deadline);
    expect(h.store.alarm).toBe(deadline);
    expect(host.closeCode).toBeNull();

    h.clock.now = deadline;
    await session.onAlarm();
    expect(host.closeCode).toBe(ROOM_EXPIRED_CLOSE_CODE);
    expect(host.closeReason).toBe("room_gone");
    expect(lastEvent(host)).toEqual({ type: "error", code: "room_gone" });
    expect(h.store.alarm).toBeNull();

    const returned = new FakeSocket();
    h.sockets.push(returned);
    await sayHello(session, returned, people.host, "ホスト");
    expect(lastEvent(returned)).toEqual({ type: "error", code: "room_gone" });
    const created = await createHost(session);
    expect(created.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it("壊れたドラフト JSON は操作を受け付けず、期限では消える", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    const players = await seat(h, session);
    h.store.sql.exec("UPDATE draft_state SET state_json = ? WHERE id = 1", "{");
    await sayHello(session, players.host, people.host);
    expect(lastEvent(players.host)).toEqual({ type: "error", code: "invalid_message" });
    const deadline = cleanupAt(h.store);
    if (deadline == null) throw new Error("deadline");
    h.clock.now = deadline;
    await session.onAlarm();
    expect(h.store.alarm).toBeNull();
    const names = h.store.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'room'",
      )
      .toArray();
    expect(names).toEqual([]);
  });

  it("列が無い既存ルームは JSON を書き換えずに期限を付け、トークンが無い hello では落ちない", async () => {
    const h = harness();
    const draft = initialDraft([people.host, people.beta, people.gamma, people.delta], "self");
    draft.round = 2;
    draft.step = "pick";
    const hostPlayer = draft.players.find((player) => player.participantId === people.host);
    const betaPlayer = draft.players.find((player) => player.participantId === people.beta);
    if (!hostPlayer || !betaPlayer) throw new Error("players");
    const openCard = card(2, "Open");
    hostPlayer.hand = [openCard, card(3, "Pass")];
    hostPlayer.selectedCardId = openCard.cardId;
    hostPlayer.pool = [card(1, "Kept")];
    betaPlayer.queue = [[card(4, "Queued")]];
    betaPlayer.waiting = true;
    const json = JSON.stringify(draft);
    createLegacyRoom(h.store, "started", json);
    h.store.sql.exec(
      "INSERT INTO participants (participant_id, display_name, seat, joined_at) VALUES (?, ?, ?, ?)",
      people.beta,
      "B",
      2,
      2,
    );
    h.store.sql.exec(
      "INSERT INTO participants (participant_id, display_name, seat, joined_at) VALUES (?, ?, ?, ?)",
      people.gamma,
      "C",
      3,
      3,
    );
    h.store.sql.exec(
      "INSERT INTO participants (participant_id, display_name, seat, joined_at) VALUES (?, ?, ?, ?)",
      people.delta,
      "D",
      4,
      4,
    );

    const session = h.open();
    await boot(session);
    expect(stateJson(h.store)).toBe(json);
    expect(cleanupAt(h.store)).toBe(h.clock.now + ROOM_RETENTION_MS);
    expect(h.store.alarm).toBe(h.clock.now + ROOM_RETENTION_MS);
    const version = h.store.sql
      .exec<{ schema_version: number }>("SELECT schema_version FROM meta WHERE id = 1")
      .toArray();
    expect(version).toEqual([{ schema_version: 2 }]);

    h.clock.now += 10_000;
    const again = h.open();
    await boot(again);
    expect(cleanupAt(h.store)).toBe(1_700_000_000_000 + ROOM_RETENTION_MS);
    expect(stateJson(h.store)).toBe(json);
    expect(h.store.alarmWrites).toBe(1);

    const host = new FakeSocket();
    h.sockets.push(host);
    await sayHello(again, host, people.host);
    expect(lastEvent(host)).toEqual({ type: "error", code: "invalid_participant" });
    expect(host.deserializeAttachment()).toBeNull();
    expect(stateJson(h.store)).toBe(json);
    await again.handleMessage(host, text({ type: "confirm_pick", participantId: people.host }));
    expect(lastEvent(host)).toEqual({ type: "error", code: "invalid_participant" });
    expect(stateJson(h.store)).toBe(json);
  });

  it("終わっている既存ルームも未開始の既存ルームも 24 時間で数える", async () => {
    const finished = harness();
    const draft = initialDraft([people.host, people.beta, people.gamma, people.delta], "host");
    draft.step = "complete";
    draft.round = 3;
    const player = draft.players.find((item) => item.participantId === people.host);
    if (!player) throw new Error("player");
    player.pool = [card(9, "Mine")];
    const json = JSON.stringify(draft);
    createLegacyRoom(finished.store, "started", json);
    const session = finished.open();
    await boot(session);
    expect(stateJson(finished.store)).toBe(json);
    expect(cleanupAt(finished.store)).toBe(finished.clock.now + ROOM_RETENTION_MS);

    const lobby = harness();
    createLegacyRoom(lobby.store, "lobby", null);
    lobby.store.sql.exec(
      "INSERT INTO participants (participant_id, display_name, seat, joined_at) VALUES (?, ?, NULL, ?)",
      people.beta,
      "B",
      2,
    );
    const lobbySession = lobby.open();
    await boot(lobbySession);
    expect(cleanupAt(lobby.store)).toBe(lobby.clock.now + ROOM_RETENTION_MS);
    const beta = new FakeSocket();
    lobby.sockets.push(beta);
    await sayHello(lobbySession, beta, people.beta);
    expect(lastEvent(beta)).toEqual({ type: "error", code: "invalid_participant" });
    expect(beta.deserializeAttachment()).toBeNull();
    expect(cleanupAt(lobby.store)).toBe(lobby.clock.now + ROOM_RETENTION_MS);
  });
});

function storedParticipantId(index: number): string {
  const known = [people.host, people.beta, people.gamma, people.delta];
  return known[index - 1] ?? `a0a0a0a0-a0a0-4a0a-8a0a-${index.toString(16).padStart(12, "0")}`;
}

function storedPublicId(index: number): string {
  return `12121212-1212-4121-8121-${index.toString(16).padStart(12, "0")}`;
}

async function createStoredV2(
  store: SqliteRoomStore,
  input: {
    phase: "lobby" | "started";
    count: number;
    draft: ReturnType<typeof initialDraft> | null;
  },
): Promise<void> {
  store.sql.exec(
    `CREATE TABLE room (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      phase TEXT NOT NULL,
      host_participant_id TEXT NOT NULL,
      activity_at INTEGER NOT NULL DEFAULT 0,
      cleanup_at INTEGER NOT NULL DEFAULT 0
    )`,
  );
  store.sql.exec(
    `CREATE TABLE participants (
      participant_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      seat INTEGER,
      joined_at INTEGER NOT NULL,
      public_id TEXT,
      token_hash TEXT
    )`,
  );
  store.sql.exec(
    `CREATE TABLE draft_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      state_json TEXT NOT NULL
    )`,
  );
  store.sql.exec(
    `CREATE TABLE meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      schema_version INTEGER NOT NULL
    )`,
  );
  store.sql.exec(
    "INSERT INTO room (id, phase, host_participant_id, activity_at, cleanup_at) VALUES (1, ?, ?, ?, ?)",
    input.phase,
    people.host,
    1_700_000_000_000,
    1_700_000_000_000 + ROOM_RETENTION_MS,
  );
  store.sql.exec("INSERT INTO meta (id, schema_version) VALUES (1, ?)", SCHEMA_VERSION);
  for (let index = 1; index <= input.count; index += 1) {
    const participantId = storedParticipantId(index);
    const token = index.toString(16).padStart(64, "0");
    tokens.set(participantId, token);
    store.sql.exec(
      "INSERT INTO participants (participant_id, display_name, seat, joined_at, public_id, token_hash) VALUES (?, ?, ?, ?, ?, ?)",
      participantId,
      index === 1 ? "ホスト" : `P${index}`,
      input.phase === "started" ? index : null,
      index,
      storedPublicId(index),
      await sha256Hex(token),
    );
  }
  if (input.draft) {
    store.sql.exec(
      "INSERT INTO draft_state (id, state_json) VALUES (1, ?)",
      JSON.stringify(input.draft),
    );
  }
}

function storedIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => storedParticipantId(index + 1));
}

function schemaVersion(store: SqliteRoomStore): number | null {
  const rows = store.sql
    .exec<{ schema_version: SqlValue }>("SELECT schema_version FROM meta WHERE id = 1")
    .toArray();
  const version = rows[0]?.schema_version;
  return typeof version === "number" ? version : null;
}

describe("版 2 の人数", () => {
  it("4 人の開始済み卓は、パックが 4 つそろうまで配らず、表の版も列も変えない", async () => {
    const h = harness();
    const draft = initialDraft(storedIds(4), "host");
    await createStoredV2(h.store, { phase: "started", count: 4, draft });
    const session = h.open();
    await boot(session);
    expect(schemaVersion(h.store)).toBe(2);
    const columns = h.store.sql
      .exec<{ name: string }>("PRAGMA table_info(room)")
      .toArray()
      .map((row) => row.name);
    expect(columns).not.toContain("player_count");

    const host = new FakeSocket();
    h.sockets.push(host);
    await sayHello(session, host, people.host);
    await session.handleMessage(
      host,
      text({
        type: "save_pack",
        participantId: people.host,
        cards: [card(1, "One")],
        confirmCount: true,
      }),
    );
    expect(lastState(host).draft?.step).toBe("register");
    expect(lastState(host).draft?.registeredPackCount).toBe(1);
    for (let index = 2; index <= 4; index += 1) {
      await session.handleMessage(
        host,
        text({
          type: "save_pack",
          participantId: people.host,
          cards: [card(index, `C${index}`)],
          confirmCount: true,
        }),
      );
    }
    expect(lastState(host).draft?.step).toBe("pick");
    expect(schemaVersion(h.store)).toBe(2);
  });

  it("8 人の開始済み卓は、8 つ目のパックで配る", async () => {
    const h = harness();
    const draft = initialDraft(storedIds(8), "host");
    await createStoredV2(h.store, { phase: "started", count: 8, draft });
    const session = h.open();
    await boot(session);
    const host = new FakeSocket();
    h.sockets.push(host);
    await sayHello(session, host, people.host);
    for (let index = 1; index <= 7; index += 1) {
      await session.handleMessage(
        host,
        text({
          type: "save_pack",
          participantId: people.host,
          cards: [card(10 + index, `E${index}`)],
          confirmCount: true,
        }),
      );
      expect(lastState(host).draft?.step).toBe("register");
    }
    await session.handleMessage(
      host,
      text({
        type: "save_pack",
        participantId: people.host,
        cards: [card(18, "E8")],
        confirmCount: true,
      }),
    );
    expect(lastState(host).draft?.step).toBe("pick");
    expect(schemaVersion(h.store)).toBe(2);
  });

  it("3 人と 9 人の開始済み卓は操作を拒否し、JSON を残す", async () => {
    for (const count of [3, 9]) {
      const h = harness();
      const draft = initialDraft(storedIds(count), "self");
      const json = JSON.stringify(draft);
      await createStoredV2(h.store, { phase: "started", count, draft });
      const session = h.open();
      await boot(session);
      const host = new FakeSocket();
      h.sockets.push(host);
      await sayHello(session, host, people.host);
      await session.handleMessage(
        host,
        text({
          type: "save_pack",
          participantId: people.host,
          cards: [card(30 + count, "Late")],
          confirmCount: true,
        }),
      );
      expect(lastEvent(host)).toEqual({ type: "error", code: "wrong_step" });
      expect(stateJson(h.store)).toBe(json);
      expect(schemaVersion(h.store)).toBe(2);
    }
  });

  it("版 2 のロビーは 3 人では始められず、4 人にはまだ入れ、8 人を超えると拒む", async () => {
    const short = harness();
    await createStoredV2(short.store, { phase: "lobby", count: 3, draft: null });
    const shortSession = short.open();
    await boot(shortSession);
    const shortHost = new FakeSocket();
    short.sockets.push(shortHost);
    await sayHello(shortSession, shortHost, people.host);
    await shortSession.handleMessage(
      shortHost,
      text({ type: "start", participantId: people.host, mode: "self" }),
    );
    expect(lastEvent(shortHost)).toEqual({ type: "error", code: "not_enough_players" });

    const open = harness();
    await createStoredV2(open.store, { phase: "lobby", count: 4, draft: null });
    const openSession = open.open();
    await boot(openSession);
    const fifth = new FakeSocket();
    open.sockets.push(fifth);
    const fifthId = storedParticipantId(5);
    await sayHello(openSession, fifth, fifthId, "E");
    expect(lastState(fifth).participants).toHaveLength(5);
    expect(schemaVersion(open.store)).toBe(2);

    const full = harness();
    await createStoredV2(full.store, { phase: "lobby", count: 8, draft: null });
    const fullSession = full.open();
    await boot(fullSession);
    const ninth = new FakeSocket();
    full.sockets.push(ninth);
    await sayHello(fullSession, ninth, storedParticipantId(9), "I");
    expect(lastEvent(ninth)).toEqual({ type: "error", code: "room_full" });
    const names = full.store.sql
      .exec<{ participant_id: string }>("SELECT participant_id FROM participants")
      .toArray();
    expect(names).toHaveLength(8);
    expect(schemaVersion(full.store)).toBe(2);
  });
});

describe("なりすまし", () => {
  it("他人の ID やトークンでは hello も操作も拒否し、配る状態に秘密を含めない", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    const created = await createHost(session);
    const host = new FakeSocket();
    const beta = new FakeSocket();
    h.sockets.push(host, beta);
    await sayHello(session, host, people.host);
    await sayHello(session, beta, people.beta, "B");
    const betaToken = tokens.get(people.beta);
    if (!betaToken) throw new Error("beta token");
    const hostHash = await sha256Hex(created.token);

    const betaRaw = beta.sent.join("\n");
    const hostRaw = host.sent.join("\n");
    expect(betaRaw).not.toContain(people.host);
    expect(betaRaw).not.toContain(people.beta);
    expect(betaRaw).not.toContain(created.token);
    expect(betaRaw).not.toContain(hostHash);
    expect(betaRaw).toContain(betaToken);
    expect(hostRaw).not.toContain(betaToken);
    expect(hostRaw).not.toContain(people.host);
    expect(hostRaw).not.toContain(people.beta);
    expect(hostRaw).not.toContain(created.token);
    expect(hostRaw).not.toContain(hostHash);
    expect(lastState(beta).youAreHost).toBe(false);
    expect(lastState(host).youAreHost).toBe(true);
    const hostPublicId = publicId(lastState(beta), "ホスト");

    const stranger = new FakeSocket();
    h.sockets.push(stranger);
    await session.handleMessage(stranger, text({ type: "hello", participantId: people.host }));
    expect(lastEvent(stranger)).toEqual({ type: "error", code: "invalid_participant" });
    expect(stranger.deserializeAttachment()).toBeNull();
    await session.handleMessage(
      stranger,
      text({ type: "hello", participantId: people.host, token: betaToken }),
    );
    expect(lastEvent(stranger)).toEqual({ type: "error", code: "invalid_participant" });
    expect(stranger.deserializeAttachment()).toBeNull();
    await session.handleMessage(
      stranger,
      text({ type: "hello", participantId: people.host, token: "0".repeat(64) }),
    );
    expect(lastEvent(stranger)).toEqual({ type: "error", code: "invalid_participant" });
    expect(stranger.deserializeAttachment()).toBeNull();

    await sayHello(session, stranger, people.host);
    expect(lastEvent(stranger).type).toBe("state");
    expect(stranger.deserializeAttachment()).toEqual({ participantId: people.host });
    expect(JSON.stringify(lastState(stranger))).not.toContain(people.beta);

    await session.handleMessage(
      beta,
      text({ type: "hello", participantId: people.host, token: created.token }),
    );
    expect(lastEvent(beta)).toEqual({ type: "error", code: "invalid_participant" });
    expect(beta.deserializeAttachment()).toEqual({ participantId: people.beta });

    const before = stateJson(h.store);
    const forged = [
      { type: "kick", participantId: people.host, targetId: hostPublicId },
      { type: "start", participantId: people.host, mode: "self" },
      { type: "leave", participantId: people.host },
      {
        type: "select_card",
        participantId: people.host,
        cardId: "00000000-0000-4000-8000-000000000001",
      },
      { type: "confirm_pick", participantId: people.host },
      {
        type: "save_pack",
        participantId: people.host,
        cards: [card(1, "Secret")],
        confirmCount: true,
      },
    ];
    for (const command of forged) {
      await session.handleMessage(beta, text(command));
      expect(lastEvent(beta)).toEqual({ type: "error", code: "invalid_participant" });
      expect(beta.deserializeAttachment()).toEqual({ participantId: people.beta });
      expect(JSON.stringify(lastEvent(beta))).not.toContain("Secret");
    }
    expect(stateJson(h.store)).toBe(before);

    const fresh = new FakeSocket();
    h.sockets.push(fresh);
    await session.handleMessage(fresh, text({ type: "confirm_pick", participantId: people.host }));
    expect(lastEvent(fresh)).toEqual({ type: "error", code: "invalid_participant" });
    expect(fresh.deserializeAttachment()).toBeNull();
    await session.handleMessage(
      fresh,
      text({ type: "kick", participantId: people.host, targetId: hostPublicId }),
    );
    expect(lastEvent(fresh)).toEqual({ type: "error", code: "invalid_participant" });

    await session.handleMessage(beta, text({ type: "leave", participantId: people.beta }));
    expect(lastEvent(beta).type).toBe("left");
    expect(beta.closeCode).toBe(LEFT_CLOSE_CODE);
  });
});

async function seat(
  h: ReturnType<typeof harness>,
  session: RoomSession,
  mode: "self" | "host" = "self",
): Promise<{ host: FakeSocket; beta: FakeSocket; gamma: FakeSocket; delta: FakeSocket }> {
  await createHost(session);
  const host = new FakeSocket();
  const beta = new FakeSocket();
  const gamma = new FakeSocket();
  const delta = new FakeSocket();
  h.sockets.push(host, beta, gamma, delta);
  await sayHello(session, host, people.host);
  await sayHello(session, beta, people.beta, "B");
  await sayHello(session, gamma, people.gamma, "C");
  await sayHello(session, delta, people.delta, "D");
  await session.handleMessage(host, text({ type: "start", participantId: people.host, mode }));
  return { host, beta, gamma, delta };
}

function entries(players: {
  host: FakeSocket;
  beta: FakeSocket;
  gamma: FakeSocket;
  delta: FakeSocket;
}): [string, FakeSocket][] {
  return [
    [people.host, players.host],
    [people.beta, players.beta],
    [people.gamma, players.gamma],
    [people.delta, players.delta],
  ];
}

function createLegacyRoom(
  store: SqliteRoomStore,
  phase: "lobby" | "started",
  json: string | null,
): void {
  store.sql.exec(
    `CREATE TABLE room (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      phase TEXT NOT NULL,
      host_participant_id TEXT NOT NULL
    )`,
  );
  store.sql.exec(
    `CREATE TABLE participants (
      participant_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      seat INTEGER,
      joined_at INTEGER NOT NULL
    )`,
  );
  store.sql.exec(
    `CREATE TABLE draft_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      state_json TEXT NOT NULL
    )`,
  );
  store.sql.exec(
    "INSERT INTO room (id, phase, host_participant_id) VALUES (1, ?, ?)",
    phase,
    people.host,
  );
  store.sql.exec(
    "INSERT INTO participants (participant_id, display_name, seat, joined_at) VALUES (?, ?, ?, ?)",
    people.host,
    "ホスト",
    phase === "started" ? 1 : null,
    1,
  );
  if (json != null) {
    store.sql.exec("INSERT INTO draft_state (id, state_json) VALUES (1, ?)", json);
  }
}
