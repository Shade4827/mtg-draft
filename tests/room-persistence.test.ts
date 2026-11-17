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
import { ROOM_RETENTION_MS } from "../shared/room-retention";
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

function harness() {
  const store = new SqliteRoomStore();
  const sockets: FakeSocket[] = [];
  const clock = { now: 1_700_000_000_000 };
  let serial = 1;
  const open = () =>
    new RoomSession(store, {
      now: () => clock.now,
      random: () => 0.999,
      nextId: () => {
        const id = `11111111-1111-4111-8111-${serial.toString(16).padStart(12, "0")}`;
        serial += 1;
        return id;
      },
      sockets: () => sockets,
    });
  return { store, sockets, clock, open };
}

async function boot(session: RoomSession): Promise<void> {
  session.ensureSchema();
  await session.ensureAlarm();
}

function text(command: unknown): string {
  return JSON.stringify(command);
}

function hello(participantId: string, displayName?: string): string {
  return text(
    displayName === undefined
      ? { type: "hello", participantId }
      : { type: "hello", participantId, displayName },
  );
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
    await session.create({ participantId: people.host, displayName: "ホスト" });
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
    await session.create({ participantId: people.host, displayName: "ホスト" });
    expect(cleanupAt(h.store)).toBe(h.clock.now + ROOM_RETENTION_MS);
    expect(h.store.alarmWrites).toBe(1);

    const host = new FakeSocket();
    const beta = new FakeSocket();
    const gamma = new FakeSocket();
    const delta = new FakeSocket();
    h.sockets.push(host, beta, gamma, delta);
    await session.handleMessage(host, hello(people.host));
    expect(h.store.alarmWrites).toBe(1);
    expect(host.deserializeAttachment()).toEqual({ participantId: people.host });

    h.clock.now += 60_000;
    await session.handleMessage(host, hello(people.host, "別名"));
    expect(cleanupAt(h.store)).toBe(1_700_000_000_000 + ROOM_RETENTION_MS);
    expect(lastState(host).participants[0]?.displayName).toBe("ホスト");
    expect(h.store.alarmWrites).toBe(1);

    await session.handleMessage(beta, hello(people.beta, "B"));
    await session.handleMessage(gamma, hello(people.gamma, "C"));
    await session.handleMessage(delta, hello(people.delta, "D"));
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
    await revived.handleMessage(returned, hello(people.host));
    expect(cleanupAt(h.store)).toBe(deadline);
    expect(h.store.alarmWrites).toBe(writes);
    const restored = lastState(returned);
    expect(restored.you?.selectedCardId).toBe(hand.cardId);
    expect(restored.you?.hand.map((item) => item.nameEn)).toEqual(["H1", "H2"]);
    expect(restored.participants.map((person) => person.seat)).toEqual([1, 2, 3, 4]);
    expect(restored.draft?.mode).toBe("self");
    expect(restored.hostParticipantId).toBe(people.host);

    const otherTab = new FakeSocket();
    h.sockets.push(otherTab);
    await revived.handleMessage(otherTab, hello(people.host));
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
    await revived.handleMessage(host, hello(people.host));
    await revived.handleMessage(beta, hello(people.beta));
    expect(lastState(host).you?.pool.map((item) => item.nameEn)).toEqual(["H1"]);
    expect(lastState(host).you?.hand).toEqual([]);
    expect(JSON.stringify(lastState(host))).not.toContain("H2");
    expect(lastState(beta).you?.queueCount).toBe(1);
    expect(lastState(beta).you?.hand.map((item) => item.nameEn)).toEqual(["B1", "B2"]);
    expect(JSON.stringify(lastState(beta))).not.toContain("H2");
    expect(
      lastState(beta).participants.find((person) => person.participantId === people.beta)?.waiting,
    ).toBe(true);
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
    await revived.handleMessage(host, hello(people.host));
    await revived.handleMessage(beta, hello(people.beta));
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
    await revived.handleMessage(host, hello(people.host));
    expect(lastState(host).draft?.step).toBe("complete");
    expect(lastState(host).you?.pool.map((item) => item.nameEn)).toEqual(names);
  });

  it("同じ参加者の切断と追い出しでは、残った人の期限を切らない", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    await session.create({ participantId: people.host, displayName: "ホスト" });
    const host = new FakeSocket();
    const beta = new FakeSocket();
    h.sockets.push(host, beta);
    await session.handleMessage(host, hello(people.host));
    await session.handleMessage(beta, hello(people.beta, "B"));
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
      text({ type: "kick", participantId: people.beta, targetId: people.host }),
    );
    expect(lastEvent(beta)).toEqual({ type: "error", code: "not_host" });
    const hostAgain = new FakeSocket();
    h.sockets.push(hostAgain);
    await revived.handleMessage(hostAgain, hello(people.host));
    await revived.handleMessage(
      hostAgain,
      text({ type: "kick", participantId: people.host, targetId: people.beta }),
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
    await session.create({ participantId: people.host, displayName: "ホスト" });
    const host = new FakeSocket();
    const beta = new FakeSocket();
    const gamma = new FakeSocket();
    h.sockets.push(host, beta, gamma);
    await session.handleMessage(host, hello(people.host));
    h.clock.now += 1_000;
    await session.handleMessage(beta, hello(people.beta, "B"));
    h.clock.now += 1_000;
    await session.handleMessage(gamma, hello(people.gamma, "C"));
    h.clock.now += 1_000;
    await session.handleMessage(host, text({ type: "leave", participantId: people.host }));
    expect(host.closeCode).toBe(LEFT_CLOSE_CODE);
    expect(host.closeReason).toBe("left");
    expect(lastEvent(host)).toEqual({ type: "left" });
    const view = lastState(beta);
    expect(view.hostParticipantId).toBe(people.beta);
    expect(view.participants.map((participant) => participant.participantId)).toEqual([
      people.beta,
      people.gamma,
    ]);
    expect(cleanupAt(h.store)).toBe(h.clock.now + ROOM_RETENTION_MS);
  });

  it("期限前のアラームでは消さず、期限で room_gone にしてストレージを空にする", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    await session.create({ participantId: people.host, displayName: "ホスト" });
    const host = new FakeSocket();
    h.sockets.push(host);
    await session.handleMessage(host, hello(people.host));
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
    await session.handleMessage(returned, hello(people.host, "ホスト"));
    expect(lastEvent(returned)).toEqual({ type: "error", code: "room_gone" });
    const created = await session.create({ participantId: people.host, displayName: "ホスト" });
    expect(created).toEqual({ ok: true });
  });

  it("壊れたドラフト JSON は操作を受け付けず、期限では消える", async () => {
    const h = harness();
    const session = h.open();
    await boot(session);
    const players = await seat(h, session);
    h.store.sql.exec("UPDATE draft_state SET state_json = ? WHERE id = 1", "{");
    await session.handleMessage(players.host, hello(people.host));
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

  it("列が無い既存ルームは JSON を書き換えずに期限を付け、進行を続ける", async () => {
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
    expect(version).toEqual([{ schema_version: 1 }]);

    h.clock.now += 10_000;
    const again = h.open();
    await boot(again);
    expect(cleanupAt(h.store)).toBe(1_700_000_000_000 + ROOM_RETENTION_MS);
    expect(stateJson(h.store)).toBe(json);
    expect(h.store.alarmWrites).toBe(1);

    const host = new FakeSocket();
    h.sockets.push(host);
    await again.handleMessage(host, hello(people.host));
    const restored = lastState(host);
    expect(restored.draft?.round).toBe(2);
    expect(restored.draft?.mode).toBe("self");
    expect(restored.you?.selectedCardId).toBe(openCard.cardId);
    expect(restored.you?.pool.map((item) => item.nameEn)).toEqual(["Kept"]);
    expect(restored.you?.hand.map((item) => item.nameEn)).toEqual(["Open", "Pass"]);
    expect(restored.participants.map((person) => person.seat)).toEqual([1, 2, 3, 4]);

    const beta = new FakeSocket();
    h.sockets.push(beta);
    await again.handleMessage(beta, hello(people.beta));
    expect(lastState(beta).you?.queueCount).toBe(1);
    expect(JSON.stringify(lastState(beta))).not.toContain("Queued");
    expect(JSON.stringify(lastState(host))).not.toContain("Queued");

    await again.handleMessage(host, text({ type: "confirm_pick", participantId: people.host }));
    expect(lastState(host).you?.pool.map((item) => item.nameEn)).toEqual(["Kept", "Open"]);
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
    await lobbySession.handleMessage(beta, hello(people.beta));
    expect(lastState(beta).phase).toBe("lobby");
    expect(lastState(beta).participants).toHaveLength(2);
    expect(lastState(beta).draft).toBeNull();
  });
});

async function seat(
  h: ReturnType<typeof harness>,
  session: RoomSession,
  mode: "self" | "host" = "self",
): Promise<{ host: FakeSocket; beta: FakeSocket; gamma: FakeSocket; delta: FakeSocket }> {
  await session.create({ participantId: people.host, displayName: "ホスト" });
  const host = new FakeSocket();
  const beta = new FakeSocket();
  const gamma = new FakeSocket();
  const delta = new FakeSocket();
  h.sockets.push(host, beta, gamma, delta);
  await session.handleMessage(host, hello(people.host));
  await session.handleMessage(beta, hello(people.beta, "B"));
  await session.handleMessage(gamma, hello(people.gamma, "C"));
  await session.handleMessage(delta, hello(people.delta, "D"));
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
