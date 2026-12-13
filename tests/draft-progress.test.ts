import { describe, expect, it } from "vite-plus/test";
import { parseStoredDraft, passTargetSeat } from "../shared/draft-progress";
import {
  applyClientCommand,
  type ClientCommand,
  createRoom,
  parseServerEvent,
  type PhysicalCard,
  type RoomCommandOptions,
  type RoomCommandResult,
  type RoomRecord,
  roomView,
} from "../shared/draft-room";

const people = {
  host: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  beta: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  gamma: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  delta: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  fifth: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  sixth: "ffffffff-ffff-4fff-8fff-ffffffffffff",
  seventh: "abababab-abab-4aba-8aba-abababababab",
  eighth: "bcbcbcbc-bcbc-4bcb-8bcb-bcbcbcbcbcbc",
} as const;

const roster = [
  people.host,
  people.beta,
  people.gamma,
  people.delta,
  people.fifth,
  people.sixth,
  people.seventh,
  people.eighth,
] as const;

const publicById: Record<string, string> = {
  [people.host]: "11111111-1111-4111-8111-111111111111",
  [people.beta]: "22222222-2222-4222-8222-222222222222",
  [people.gamma]: "33333333-3333-4333-8333-333333333333",
  [people.delta]: "44444444-4444-4444-8444-444444444444",
  [people.fifth]: "55555555-5555-4555-8555-555555555555",
  [people.sixth]: "66666666-6666-4666-8666-666666666666",
  [people.seventh]: "77777777-7777-4777-8777-777777777777",
  [people.eighth]: "88888888-8888-4888-8888-888888888888",
};

const tokenHash = "cd".repeat(32);

function credential(participantId: string) {
  const publicId = publicById[participantId];
  if (!publicId) throw new Error(participantId);
  return { publicId, tokenHash };
}

let packSerial = 1;

function card(number: number, name: string): PhysicalCard {
  const id = `00000000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
  return { cardId: id, oracleId: id, nameEn: name, nameJa: null };
}

function must(result: RoomCommandResult): RoomRecord {
  if (!result.ok) throw new Error(result.code);
  return result.room;
}

function options(random: () => number = () => 0.999): RoomCommandOptions {
  return {
    now: 10,
    random,
    nextId: () => {
      const id = `11111111-1111-4111-8111-${packSerial.toString(16).padStart(12, "0")}`;
      packSerial += 1;
      return id;
    },
  };
}

function run(room: RoomRecord, command: ClientCommand, random?: () => number): RoomRecord {
  return must(applyClientCommand(room, command, options(random)));
}

function table(mode: "self" | "host" = "self"): RoomRecord {
  return sizedTable(4, mode);
}

function sizedTable(count: number, mode: "self" | "host" = "self"): RoomRecord {
  const ids = roster.slice(0, count);
  const host = ids[0];
  if (!host || ids.length !== count) throw new Error("count");
  let room = must(
    createRoom(null, { participantId: host, displayName: "ホスト", ...credential(host) }, 1),
  );
  ids.slice(1).forEach((id, index) => {
    room = must(
      applyClientCommand(
        room,
        { type: "hello", participantId: id, displayName: `P${index + 2}` },
        {
          now: index + 2,
          random: () => 0,
          credential: credential(id),
        },
      ),
    );
  });
  return run(room, { type: "start", participantId: host, mode });
}

function save(
  room: RoomRecord,
  participantId: string,
  cards: PhysicalCard[],
  confirmCount = true,
  packId?: string,
): RoomRecord {
  return run(room, {
    type: "save_pack",
    participantId,
    packId,
    cards,
    confirmCount,
  });
}

describe("席とパスの向き", () => {
  it("1 と 3 は次の席、2 は前の席へ渡す", () => {
    expect(passTargetSeat(1, 1, 4)).toBe(2);
    expect(passTargetSeat(4, 1, 4)).toBe(1);
    expect(passTargetSeat(1, 2, 4)).toBe(4);
    expect(passTargetSeat(2, 2, 4)).toBe(1);
    expect(passTargetSeat(4, 3, 4)).toBe(1);
    expect(passTargetSeat(8, 1, 8)).toBe(1);
    expect(passTargetSeat(1, 2, 8)).toBe(8);
    expect(passTargetSeat(7, 2, 8)).toBe(6);
    expect(passTargetSeat(8, 3, 8)).toBe(1);
  });
});

describe("パック登録", () => {
  it("開始すると、そのとき選んだ方法で 1 巡目の登録が始まる", () => {
    const room = table("self");
    expect(room.draft?.round).toBe(1);
    expect(room.draft?.step).toBe("register");
    expect(room.draft?.mode).toBe("self");
    const again = applyClientCommand(
      room,
      { type: "start", participantId: people.host, mode: "host" },
      options(),
    );
    expect(again).toEqual({ ok: false, code: "already_started" });
    expect(room.draft?.mode).toBe("self");
    expect(room.participants.find((person) => person.participantId === people.host)?.seat).toBe(1);
    expect(room.participants.find((person) => person.participantId === people.delta)?.seat).toBe(4);
  });

  it("開始時の登録方法のまま、最初のパックの枚数がこの巡の枚数になる", () => {
    let room = table();
    const duplicate = applyClientCommand(
      room,
      {
        type: "save_pack",
        participantId: people.host,
        cards: [card(1, "Lightning Bolt"), card(1, "Lightning Bolt")],
        confirmCount: false,
      },
      options(),
    );
    expect(duplicate).toEqual({ ok: false, code: "invalid_card" });

    const saved = applyClientCommand(
      room,
      {
        type: "save_pack",
        participantId: people.host,
        cards: [card(1, "Lightning Bolt"), card(2, "Bolt")],
        confirmCount: false,
      },
      options(),
    );
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    room = saved.room;
    expect(room.draft?.confirmedCount).toBe(2);
    expect(room.draft?.mode).toBe("self");

    const hostView = roomView(room, people.host);
    const betaView = roomView(room, people.beta);
    expect(JSON.stringify(betaView)).not.toContain("Lightning Bolt");
    expect(JSON.stringify(hostView.you)).toContain("Lightning Bolt");
    expect(betaView.participants.find((person) => person.isHost)?.registered).toBe(true);
  });

  it("枚数が違っても警告して保存でき、ホスト方式は最初のパックとも比べる", () => {
    let room = table("host");
    room = save(room, people.host, [card(1, "One"), card(2, "Two")]);
    const outsider = applyClientCommand(
      room,
      {
        type: "save_pack",
        participantId: people.beta,
        cards: [card(3, "Three")],
        confirmCount: true,
      },
      options(),
    );
    expect(outsider).toEqual({ ok: false, code: "not_host" });
    room = save(room, people.host, [card(3, "Three")], false);
    const pack = roomView(room, people.host).you?.packs[1];
    expect(pack?.warnings).toEqual(["confirmed_count", "first_pack"]);
    expect(room.draft?.step).toBe("register");
    expect(JSON.stringify(roomView(room, people.beta))).not.toContain("Three");
  });

  it("各自の登録が 4 人そろうと、自分のパックが手元に来る", () => {
    let room = table();
    room = save(room, people.host, [card(1, "Host")]);
    room = save(room, people.beta, [card(2, "Beta")]);
    room = save(room, people.gamma, [card(3, "Gamma")]);
    room = save(room, people.delta, [card(4, "Delta")]);
    expect(room.draft?.step).toBe("pick");
    const beta = roomView(room, people.beta);
    expect(beta.you?.hand.map((item) => item.nameEn)).toEqual(["Beta"]);
    expect(JSON.stringify(beta)).not.toContain('"nameEn":"Host"');
    expect(JSON.stringify(roomView(room, people.host))).not.toContain('"nameEn":"Beta"');
    const closed = applyClientCommand(
      room,
      {
        type: "save_pack",
        participantId: people.host,
        cards: [card(5, "Late")],
        confirmCount: true,
      },
      options(),
    );
    expect(closed).toEqual({ ok: false, code: "wrong_step" });
  });

  it("ホストが登録した 4 パックは席へランダムに配る", () => {
    let room = table("host");
    room = save(room, people.host, [card(1, "A")]);
    room = save(room, people.host, [card(2, "B")]);
    room = save(room, people.host, [card(3, "C")]);
    room = save(room, people.host, [card(4, "D")], true, undefined);
    expect(room.draft?.step).toBe("pick");
    const names = [people.host, people.beta, people.gamma, people.delta].map((id) => {
      return room.draft?.players.find((player) => player.participantId === id)?.hand?.[0]?.nameEn;
    });
    // random が 0.999 のときは並びを変えない。席 1 から A, B, C, D。
    expect(names).toEqual(["A", "B", "C", "D"]);
  });

  it("8 人では 8 パックで配り、最後の席から 1 へ渡す", () => {
    let room = sizedTable(8);
    const ids = roster.slice(0, 8);
    ids.forEach((id, index) => {
      room = save(room, id, [
        card(100 + index * 2, `A${index}`),
        card(101 + index * 2, `B${index}`),
      ]);
      if (index < 7) expect(room.draft?.step).toBe("register");
    });
    expect(room.draft?.step).toBe("pick");
    const last = ids[7];
    const picked = room.draft?.players.find((player) => player.participantId === last)?.hand?.[0];
    if (!last || !picked) throw new Error("hand");
    expect(picked.nameEn).toBe("A7");
    room = run(room, { type: "select_card", participantId: last, cardId: picked.cardId });
    room = run(room, { type: "confirm_pick", participantId: last });
    const host = room.draft?.players.find((player) => player.participantId === ids[0]);
    expect(host?.queue[0]?.map((item) => item.nameEn)).toEqual(["B7"]);
  });

  it("ホスト方式は参加人数を超えるパックを拒否する", () => {
    for (const count of [4, 8]) {
      let room = sizedTable(count, "host");
      for (let index = 0; index < count - 1; index += 1) {
        room = save(room, people.host, [card(400 + count * 10 + index, `P${count}-${index}`)]);
        expect(room.draft?.step).toBe("register");
      }
      const packs = room.draft?.packs;
      const sample = packs?.[0];
      if (!packs || !sample) throw new Error("packs");
      packs.push({
        ...sample,
        packId: `12121212-1212-4121-8121-${count.toString(16).padStart(12, "0")}`,
      });
      const rejected = applyClientCommand(
        room,
        {
          type: "save_pack",
          participantId: people.host,
          cards: [card(490 + count, `Over${count}`)],
          confirmCount: true,
        },
        options(),
      );
      expect(rejected).toEqual({ ok: false, code: "too_many_packs" });
    }
  });
});

describe("ピックとパス", () => {
  function dealt(): RoomRecord {
    let room = table();
    const packs = [
      [people.host, [card(11, "H1"), card(12, "H2")]],
      [people.beta, [card(21, "B1"), card(22, "B2")]],
      [people.gamma, [card(31, "G1"), card(32, "G2")]],
      [people.delta, [card(41, "D1"), card(42, "D2")]],
    ] as const;
    for (const [id, cards] of packs) room = save(room, id, [...cards]);
    return room;
  }

  it("確定すると次の席が受け取り待ちになり、その人が確定したあとパックを受け取る", () => {
    let room = dealt();
    const hostHand = room.draft?.players.find(
      (player) => player.participantId === people.host,
    )?.hand;
    const hostCard = hostHand?.[0];
    if (!hostCard) throw new Error("hand");
    room = run(room, { type: "select_card", participantId: people.host, cardId: hostCard.cardId });
    const selected = applyClientCommand(
      room,
      { type: "hello", participantId: people.host },
      options(),
    );
    expect(selected.ok && selected.mutation.kind).toBe("none");
    room = must(selected);
    expect(roomView(room, people.host).you?.selectedCardId).toBe(hostCard.cardId);

    room = run(room, { type: "confirm_pick", participantId: people.host });
    const beta = room.draft?.players.find((player) => player.participantId === people.beta);
    expect(beta?.waiting).toBe(true);
    expect(beta?.queue).toHaveLength(1);
    expect(beta?.queue[0]?.map((item) => item.nameEn)).toEqual(["H2"]);
    expect(beta?.hand?.map((item) => item.nameEn)).toEqual(["B1", "B2"]);
    expect(roomView(room, people.host).you?.pool.map((item) => item.nameEn)).toEqual(["H1"]);
    expect(JSON.stringify(roomView(room, people.host))).not.toContain("H2");
    expect(JSON.stringify(roomView(room, people.beta))).not.toContain("H2");
    expect(roomView(room, people.beta).you?.queueCount).toBe(1);

    const betaCard = beta?.hand?.[0];
    if (!betaCard) throw new Error("beta hand");
    room = run(room, { type: "select_card", participantId: people.beta, cardId: betaCard.cardId });
    room = run(room, { type: "confirm_pick", participantId: people.beta });
    const betaAfter = room.draft?.players.find((player) => player.participantId === people.beta);
    expect(betaAfter?.pool.map((item) => item.nameEn)).toEqual(["B1"]);
    expect(betaAfter?.hand?.map((item) => item.nameEn)).toEqual(["H2"]);
    expect(betaAfter?.waiting).toBe(false);
    const gamma = room.draft?.players.find((player) => player.participantId === people.gamma);
    expect(gamma?.waiting).toBe(true);
    expect(gamma?.queue[0]?.map((item) => item.nameEn)).toEqual(["B2"]);
  });

  it("手元が空の確定は受け取り待ちになり、届いたパックをすぐ受け取る", () => {
    let room = table();
    room = save(room, people.host, [card(1, "Only")]);
    room = save(room, people.beta, [card(2, "B")]);
    room = save(room, people.gamma, [card(3, "G")]);
    room = save(room, people.delta, [card(4, "D1"), card(5, "D2")], false);
    const only = room.draft?.players.find((player) => player.participantId === people.host)
      ?.hand?.[0];
    if (!only) throw new Error("only");
    room = run(room, { type: "select_card", participantId: people.host, cardId: only.cardId });
    room = run(room, { type: "confirm_pick", participantId: people.host });
    room = run(room, { type: "confirm_pick", participantId: people.host });
    expect(
      room.draft?.players.find((player) => player.participantId === people.host)?.waiting,
    ).toBe(true);
    const delta = room.draft?.players.find((player) => player.participantId === people.delta);
    const keep = delta?.hand?.find((item) => item.nameEn === "D1");
    if (!keep) throw new Error("delta");
    room = run(room, { type: "select_card", participantId: people.delta, cardId: keep.cardId });
    room = run(room, { type: "confirm_pick", participantId: people.delta });
    const host = room.draft?.players.find((player) => player.participantId === people.host);
    expect(host?.hand?.map((item) => item.nameEn)).toEqual(["D2"]);
    expect(host?.waiting).toBe(false);
  });

  it("2 巡目は時計回りに渡し、3 巡が終わると完了する", () => {
    let room = table();
    room = save(room, people.host, [card(1, "H")]);
    room = save(room, people.beta, [card(2, "B")]);
    room = save(room, people.gamma, [card(3, "G")]);
    room = save(room, people.delta, [card(4, "D")]);
    for (const id of [people.host, people.beta, people.gamma, people.delta]) {
      const hand = room.draft?.players.find((player) => player.participantId === id)?.hand?.[0];
      if (!hand) throw new Error(id);
      room = run(room, { type: "select_card", participantId: id, cardId: hand.cardId });
      room = run(room, { type: "confirm_pick", participantId: id });
    }
    expect(room.draft?.round).toBe(2);
    expect(room.draft?.step).toBe("register");
    expect(room.draft?.mode).toBe("self");

    room = save(room, people.host, [card(11, "H1"), card(12, "H2")]);
    room = save(room, people.beta, [card(21, "B1")]);
    room = save(room, people.gamma, [card(31, "G1")]);
    room = save(room, people.delta, [card(41, "D1")]);
    const first = room.draft?.players.find((player) => player.participantId === people.host)
      ?.hand?.[0];
    if (!first || first.nameEn !== "H1") throw new Error("round 2 hand");
    room = run(room, { type: "select_card", participantId: people.host, cardId: first.cardId });
    room = run(room, { type: "confirm_pick", participantId: people.host });
    const delta = room.draft?.players.find((player) => player.participantId === people.delta);
    expect(delta?.waiting).toBe(true);
    expect(delta?.queue[0]?.map((item) => item.nameEn)).toEqual(["H2"]);

    const view = roomView(room, people.host);
    const parsed = parseServerEvent({ type: "state", room: view });
    expect(parsed?.type).toBe("state");
  });

  it("保存した JSON は同じドラフトに戻り、oracle_id の UUID は緩まない", () => {
    let room = table("host");
    room = save(room, people.host, [card(1, "A"), card(2, "B")]);
    room = save(room, people.host, [card(3, "C")]);
    expect(room.draft?.packs[1]?.warnings).toEqual(["confirmed_count", "first_pack"]);
    expect(parseStoredDraft(JSON.parse(JSON.stringify(room.draft)))).toEqual(room.draft);

    room = dealt();
    const hand = room.draft?.players.find((player) => player.participantId === people.host)?.hand;
    const picked = hand?.[0];
    if (!picked) throw new Error("hand");
    room = run(room, { type: "select_card", participantId: people.host, cardId: picked.cardId });
    room = run(room, { type: "confirm_pick", participantId: people.host });
    expect(parseStoredDraft(JSON.parse(JSON.stringify(room.draft)))).toEqual(room.draft);

    const broken = structuredClone(room.draft);
    const poolCard = broken?.players.find((player) => player.participantId === people.host)
      ?.pool[0];
    if (!broken || !poolCard) throw new Error("pool");
    poolCard.oracleId = poolCard.oracleId.toUpperCase();
    expect(parseStoredDraft(broken)).toBeNull();
    poolCard.oracleId = "not-a-uuid";
    expect(parseStoredDraft(broken)).toBeNull();
  });
});
