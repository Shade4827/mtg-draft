import { describe, expect, it } from "vite-plus/test";
import {
  applyClientCommand,
  createRoom,
  hostCanKick,
  hostCanStart,
  type ParticipantRecord,
  PLAYER_COUNT,
  type RoomCommandResult,
  type RoomRecord,
  roomView,
} from "../shared/draft-room";

const ids = {
  host: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  beta: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  gamma: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  delta: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  extra: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
} as const;

const publics = {
  host: "11111111-1111-4111-8111-111111111111",
  beta: "22222222-2222-4222-8222-222222222222",
  gamma: "33333333-3333-4333-8333-333333333333",
  delta: "44444444-4444-4444-8444-444444444444",
  extra: "55555555-5555-4555-8555-555555555555",
} as const;

const tokenHash = "ab".repeat(32);

function mustRoom(result: RoomCommandResult): RoomRecord {
  if (!result.ok) throw new Error(result.code);
  return result.room;
}

function membership(id: keyof typeof ids) {
  return { publicId: publics[id], tokenHash };
}

function lobby(): RoomRecord {
  return mustRoom(
    createRoom(null, { participantId: ids.host, displayName: "ホスト", ...membership("host") }, 1),
  );
}

function join(
  room: RoomRecord,
  participantId: string,
  displayName: string,
  now: number,
): RoomRecord {
  const key = (Object.keys(ids) as (keyof typeof ids)[]).find(
    (name) => ids[name] === participantId,
  );
  if (!key) throw new Error(participantId);
  return mustRoom(
    applyClientCommand(
      room,
      { type: "hello", participantId, displayName },
      { now, random: () => 0, credential: membership(key) },
    ),
  );
}

function fullLobby(): RoomRecord {
  return join(join(join(lobby(), ids.beta, "B", 2), ids.gamma, "C", 3), ids.delta, "D", 4);
}

describe("ルームの作成と参加", () => {
  it("作成者をホストにし、席はまだ無い", () => {
    const result = createRoom(
      null,
      { participantId: ids.host, displayName: " ホスト ", ...membership("host") },
      10,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mutation.kind).toBe("create");
    expect(result.room.phase).toBe("lobby");
    expect(result.room.hostParticipantId).toBe(ids.host);
    expect(result.room.participants).toEqual([
      {
        participantId: ids.host,
        publicId: publics.host,
        tokenHash,
        displayName: "ホスト",
        seat: null,
        joinedAt: 10,
      },
    ]);
  });

  it("空の表示名と長すぎる表示名は拒否する", () => {
    expect(
      createRoom(null, { participantId: ids.host, displayName: "  ", ...membership("host") }, 1).ok,
    ).toBe(false);
    const longName = "あ".repeat(41);
    const result = createRoom(
      null,
      { participantId: ids.host, displayName: longName, ...membership("host") },
      1,
    );
    expect(result).toEqual({ ok: false, code: "invalid_name" });
    const ok = createRoom(
      null,
      { participantId: ids.host, displayName: "あ".repeat(40), ...membership("host") },
      1,
    );
    expect(ok.ok).toBe(true);
  });

  it("同じ表示名でも別の参加者として入れる", () => {
    const room = join(lobby(), ids.beta, "ホスト", 2);
    expect(room.participants.map((participant) => participant.participantId)).toEqual([
      ids.host,
      ids.beta,
    ]);
  });

  it("4人を超える参加は拒否する", () => {
    const result = applyClientCommand(
      fullLobby(),
      { type: "hello", participantId: ids.extra, displayName: "E" },
      { now: 5, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "room_full" });
  });

  it("表示名が無い hello は参加にならない", () => {
    const result = applyClientCommand(
      lobby(),
      { type: "hello", participantId: ids.beta },
      { now: 2, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "need_name" });
  });

  it("存在しないルームへの hello は状態が無いことを返す", () => {
    const result = applyClientCommand(
      null,
      { type: "hello", participantId: ids.host, displayName: "ホスト" },
      { now: 1, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "room_gone" });
  });
});

describe("追い出し", () => {
  it("開始前だけホストが他の参加者を追い出せる", () => {
    const room = join(lobby(), ids.beta, "B", 2);
    const kicked = applyClientCommand(
      room,
      { type: "kick", participantId: ids.host, targetId: publics.beta },
      { now: 3, random: () => 0 },
    );
    expect(kicked.ok).toBe(true);
    if (!kicked.ok) return;
    expect(kicked.mutation).toEqual({ kind: "kick", targetId: ids.beta });
    expect(kicked.omitParticipantId).toBe(ids.beta);
    expect(kicked.room.participants.map((participant) => participant.participantId)).toEqual([
      ids.host,
    ]);
  });

  it("ホスト以外は追い出せない", () => {
    const room = join(lobby(), ids.beta, "B", 2);
    const result = applyClientCommand(
      room,
      { type: "kick", participantId: ids.beta, targetId: publics.host },
      { now: 3, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "not_host" });
  });

  it("ホスト自身は追い出せない", () => {
    const result = applyClientCommand(
      lobby(),
      { type: "kick", participantId: ids.host, targetId: publics.host },
      { now: 2, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "cannot_kick_host" });
  });

  it("開始前に退室すると席が空き、ホストが抜けると先に参加した人がホストになる", () => {
    const room = join(join(lobby(), ids.beta, "B", 2), ids.gamma, "C", 3);
    const guestLeft = applyClientCommand(
      room,
      { type: "leave", participantId: ids.gamma },
      { now: 4, random: () => 0 },
    );
    expect(guestLeft.ok).toBe(true);
    if (!guestLeft.ok || guestLeft.mutation.kind !== "leave") return;
    expect(guestLeft.omitParticipantId).toBe(ids.gamma);
    expect(guestLeft.room.hostParticipantId).toBe(ids.host);
    expect(guestLeft.room.participants.map((participant) => participant.participantId)).toEqual([
      ids.host,
      ids.beta,
    ]);

    const hostLeft = applyClientCommand(
      guestLeft.room,
      { type: "leave", participantId: ids.host },
      { now: 5, random: () => 0 },
    );
    expect(hostLeft.ok).toBe(true);
    if (!hostLeft.ok || hostLeft.mutation.kind !== "leave") return;
    expect(hostLeft.room.hostParticipantId).toBe(ids.beta);
    expect(hostLeft.mutation).toEqual({
      kind: "leave",
      targetId: ids.host,
      hostParticipantId: ids.beta,
    });
  });

  it("最後の人が退室したあとの参加者がホストになる", () => {
    const emptied = applyClientCommand(
      lobby(),
      { type: "leave", participantId: ids.host },
      { now: 2, random: () => 0 },
    );
    expect(emptied.ok).toBe(true);
    if (!emptied.ok) return;
    expect(emptied.room.participants).toEqual([]);
    const joined = join(emptied.room, ids.beta, "B", 3);
    expect(joined.hostParticipantId).toBe(ids.beta);
    expect(joined.participants.map((participant) => participant.participantId)).toEqual([ids.beta]);
  });

  it("開始後は退室できない", () => {
    const started = mustRoom(
      applyClientCommand(
        fullLobby(),
        { type: "start", participantId: ids.host, mode: "self" },
        {
          now: 5,
          random: () => 0,
        },
      ),
    );
    const result = applyClientCommand(
      started,
      { type: "leave", participantId: ids.beta },
      { now: 6, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "already_started" });
  });

  it("開始後は追い出せない", () => {
    const started = mustRoom(
      applyClientCommand(
        fullLobby(),
        { type: "start", participantId: ids.host, mode: "self" },
        {
          now: 5,
          random: () => 0,
        },
      ),
    );
    const result = applyClientCommand(
      started,
      { type: "kick", participantId: ids.host, targetId: publics.beta },
      { now: 6, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "room_started" });
  });
});

describe("席順", () => {
  it("4人未満では開始できない", () => {
    const result = applyClientCommand(
      join(lobby(), ids.beta, "B", 2),
      { type: "start", participantId: ids.host, mode: "self" },
      { now: 3, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "not_enough_players" });
  });

  it("ホスト以外は開始できない", () => {
    const result = applyClientCommand(
      fullLobby(),
      { type: "start", participantId: ids.beta, mode: "self" },
      { now: 5, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "not_host" });
  });

  it("開始時に席をランダムに振り、参加順のままにはしない", () => {
    const samples = [0, 0, 0];
    let cursor = 0;
    const result = applyClientCommand(
      fullLobby(),
      { type: "start", participantId: ids.host, mode: "self" },
      {
        now: 5,
        random: () => {
          const sample = samples[cursor] ?? 0;
          cursor += 1;
          return sample;
        },
      },
    );
    expect(cursor).toBe(3);
    expect(result.ok).toBe(true);
    if (!result.ok || result.mutation.kind !== "start") return;
    const seats = Object.fromEntries(
      result.room.participants.map((participant) => [participant.participantId, participant.seat]),
    );
    expect(new Set(Object.values(seats))).toEqual(new Set([1, 2, 3, 4]));
    expect(result.room.participants.map((participant) => participant.seat)).not.toEqual([
      1, 2, 3, 4,
    ]);
    expect(seats[ids.host]).toBe(4);
    expect(seats[ids.beta]).toBe(1);
    expect(seats[ids.gamma]).toBe(2);
    expect(seats[ids.delta]).toBe(3);
    expect(result.mutation.seats).toHaveLength(PLAYER_COUNT);
    const view = roomView(result.room);
    expect(view.participants.map((participant) => participant.seat)).toEqual([1, 2, 3, 4]);
    expect(hostCanStart(view)).toBe(false);
  });

  it("開始後の新規参加は拒否する", () => {
    const started = mustRoom(
      applyClientCommand(
        fullLobby(),
        { type: "start", participantId: ids.host, mode: "self" },
        {
          now: 5,
          random: () => 0.999,
        },
      ),
    );
    const result = applyClientCommand(
      started,
      { type: "hello", participantId: ids.extra, displayName: "E" },
      { now: 6, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "room_started" });
    expect(started.participants.every((participant) => participant.seat != null)).toBe(true);
  });
});

describe("再接続", () => {
  it("同じ ID の hello は書き込まず、席を保つ", () => {
    const started = mustRoom(
      applyClientCommand(
        fullLobby(),
        { type: "start", participantId: ids.host, mode: "self" },
        {
          now: 5,
          random: () => 0,
        },
      ),
    );
    const before = started.participants.find(
      (participant) => participant.participantId === ids.beta,
    );
    const result = applyClientCommand(
      started,
      { type: "hello", participantId: ids.beta, displayName: "別名" },
      { now: 9, random: () => 0 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mutation.kind).toBe("none");
    expect(result.broadcast).toBe(false);
    const after = result.room.participants.find(
      (participant) => participant.participantId === ids.beta,
    );
    expect(after).toEqual(before);
  });

  it("ルームが残っていなければやり直しになる", () => {
    const result = applyClientCommand(
      null,
      { type: "hello", participantId: ids.host },
      { now: 1, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "room_gone" });
  });

  it("追い出したあとの同じ ID は、開始前なら参加し直せる", () => {
    const room = join(lobby(), ids.beta, "B", 2);
    const kicked = mustRoom(
      applyClientCommand(
        room,
        { type: "kick", participantId: ids.host, targetId: publics.beta },
        { now: 3, random: () => 0 },
      ),
    );
    const missing = applyClientCommand(
      kicked,
      { type: "hello", participantId: ids.beta },
      { now: 4, random: () => 0 },
    );
    expect(missing).toEqual({ ok: false, code: "need_name" });
    const rejoined = join(kicked, ids.beta, "B", 5);
    expect(
      rejoined.participants.map((participant: ParticipantRecord) => participant.participantId),
    ).toEqual([ids.host, ids.beta]);
  });

  it("開始前の表示は参加順で、ホストだけ開始と追い出しができる", () => {
    const room = join(lobby(), ids.beta, "B", 2);
    const hostView = roomView(room, ids.host);
    const guestView = roomView(room, ids.beta);
    expect(hostView.participants.map((participant) => participant.displayName)).toEqual([
      "ホスト",
      "B",
    ]);
    expect(hostView.youAreHost).toBe(true);
    expect(guestView.youAreHost).toBe(false);
    expect(hostCanStart(hostView)).toBe(false);
    expect(hostCanKick(hostView, publics.beta)).toBe(true);
    expect(hostCanKick(guestView, publics.host)).toBe(false);
    expect(hostCanKick(hostView, publics.host)).toBe(false);
    const shown = JSON.stringify(guestView);
    expect(shown).not.toContain(ids.host);
    expect(shown).not.toContain(ids.beta);
    expect(shown).not.toContain(tokenHash);
  });

  it("参加者 ID を公開 ID の代わりに指定しても追い出せない", () => {
    const room = join(lobby(), ids.beta, "B", 2);
    const result = applyClientCommand(
      room,
      { type: "kick", participantId: ids.host, targetId: ids.beta },
      { now: 3, random: () => 0 },
    );
    expect(result).toEqual({ ok: false, code: "not_in_room" });
  });
});
