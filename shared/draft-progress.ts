// ピックとパスの進行。席の確定（ホストの開始）とは別に、各巡のカード選択は
// その巡のパックが 4 人分そろってから始まる。

export const ROUND_COUNT = 3;

// 仕様に無い安全のための上限。カード名の長さであり、パック枚数の規則ではない。
export const MAX_CARD_NAME_LENGTH = 180;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type DraftStep = "register" | "pick" | "complete";
export type DraftMode = "self" | "host";
export type PassDirection = "ccw" | "cw";
export type PackWarning = "confirmed_count" | "first_pack";

export interface PhysicalCard {
  cardId: string;
  oracleId: string;
  nameEn: string;
  nameJa: string | null;
}

export interface RegisteredPack {
  packId: string;
  ownerParticipantId: string | null;
  cards: PhysicalCard[];
  warnings: PackWarning[];
}

export interface DraftPlayer {
  participantId: string;
  waiting: boolean;
  selectedCardId: string | null;
  pool: PhysicalCard[];
  hand: PhysicalCard[] | null;
  queue: PhysicalCard[][];
}

export interface DraftState {
  round: number;
  step: DraftStep;
  mode: DraftMode | null;
  confirmedCount: number | null;
  firstPackCount: number | null;
  countSourcePackId: string | null;
  packs: RegisteredPack[];
  players: DraftPlayer[];
}

export type DraftErrorCode =
  | "not_host"
  | "wrong_step"
  | "need_count_confirm"
  | "need_selection"
  | "invalid_card"
  | "too_many_packs";

export type DraftClientCommand =
  | {
      type: "save_pack";
      participantId: string;
      packId?: string;
      cards: unknown[];
      confirmCount: boolean;
    }
  | { type: "select_card"; participantId: string; cardId: string }
  | { type: "confirm_pick"; participantId: string };

export interface SeatRef {
  participantId: string;
  seat: number | null;
}

export interface DraftPublicView {
  round: number;
  step: DraftStep;
  mode: DraftMode | null;
  confirmedCount: number | null;
  registeredPackCount: number;
  direction: PassDirection;
}

export interface YourPackView {
  packId: string;
  cards: PhysicalCard[];
  warnings: PackWarning[];
}

export interface YourDraftView {
  queueCount: number;
  hand: PhysicalCard[];
  selectedCardId: string | null;
  pool: PhysicalCard[];
  packs: YourPackView[];
  canRegister: boolean;
  countSourcePackId: string | null;
  firstPackCount: number | null;
}

export function initialDraft(participantIds: readonly string[], mode: DraftMode): DraftState {
  return {
    round: 1,
    step: "register",
    mode,
    confirmedCount: null,
    firstPackCount: null,
    countSourcePackId: null,
    packs: [],
    players: participantIds.map((participantId) => ({
      participantId,
      waiting: false,
      selectedCardId: null,
      pool: [],
      hand: null,
      queue: [],
    })),
  };
}

// 席番号が増える向きが反時計回り。1・3 巡目は次の番号、2 巡目は前の番号へ渡す。
export function directionForRound(round: number): PassDirection {
  return round === 2 ? "cw" : "ccw";
}

export function passTargetSeat(seat: number, round: number, playerCount: number): number {
  if (directionForRound(round) === "ccw") return seat === playerCount ? 1 : seat + 1;
  return seat === 1 ? playerCount : seat - 1;
}

export function shuffleCopy<T>(items: readonly T[], random: () => number): T[] {
  const order = [...items];
  for (let index = order.length - 1; index > 0; index -= 1) {
    const sample = random();
    if (!(sample >= 0 && sample < 1)) throw new Error("random must be in [0, 1)");
    const swapIndex = Math.min(index, Math.floor(sample * (index + 1)));
    const current = order[index];
    const swap = order[swapIndex];
    if (current === undefined || swap === undefined) throw new Error("shuffle index");
    order[index] = swap;
    order[swapIndex] = current;
  }
  return order;
}

export function applyDraftCommand(
  current: DraftState,
  input: {
    actorId: string;
    hostId: string;
    seats: readonly SeatRef[];
    playerCount: number;
    command: DraftClientCommand;
    random: () => number;
    nextId: () => string;
  },
): { ok: true; draft: DraftState } | { ok: false; code: DraftErrorCode } {
  const draft = structuredClone(current);
  if (input.command.type === "save_pack") return savePack(draft, input);
  if (input.command.type === "select_card") return selectCard(draft, input);
  return confirmPick(draft, input);
}

export function publicDraft(draft: DraftState): DraftPublicView {
  return {
    round: draft.round,
    step: draft.step,
    mode: draft.mode,
    confirmedCount: draft.confirmedCount,
    registeredPackCount: draft.packs.length,
    direction: directionForRound(draft.round),
  };
}

export function yourDraft(draft: DraftState, viewerId: string, hostId: string): YourDraftView {
  const player = draft.players.find((item) => item.participantId === viewerId);
  const canRegister =
    draft.step === "register" &&
    (draft.mode === "self" || (draft.mode === "host" && viewerId === hostId));
  return {
    queueCount: player?.queue.length ?? 0,
    hand: player?.hand ?? [],
    selectedCardId: player?.selectedCardId ?? null,
    pool: player?.pool ?? [],
    packs: visiblePacks(draft, viewerId, hostId),
    canRegister,
    countSourcePackId: canRegister ? draft.countSourcePackId : null,
    firstPackCount: canRegister && draft.mode === "host" ? draft.firstPackCount : null,
  };
}

export function playerFlags(
  draft: DraftState | null,
  participantId: string,
): { waiting: boolean; picking: boolean; registered: boolean } {
  if (!draft) return { waiting: false, picking: false, registered: false };
  const player = draft.players.find((item) => item.participantId === participantId);
  const registered =
    draft.step === "register" &&
    draft.mode === "self" &&
    draft.packs.some((pack) => pack.ownerParticipantId === participantId);
  return {
    waiting: player?.waiting ?? false,
    picking: (player?.hand?.length ?? 0) > 0,
    registered,
  };
}

function savePack(
  draft: DraftState,
  input: {
    actorId: string;
    hostId: string;
    command: DraftClientCommand;
    nextId: () => string;
    random: () => number;
    seats: readonly SeatRef[];
    playerCount: number;
  },
): { ok: true; draft: DraftState } | { ok: false; code: DraftErrorCode } {
  const command = input.command;
  if (command.type !== "save_pack") return { ok: false, code: "wrong_step" };
  if (draft.step !== "register" || !draft.mode) return { ok: false, code: "wrong_step" };
  if (draft.step === "register" && draft.mode === "host" && input.actorId !== input.hostId) {
    return { ok: false, code: "not_host" };
  }
  const requestedPackId = command.packId;
  const cards = normalizeCards(command.cards, reservedCardIds(draft, requestedPackId));
  if (!cards || cards.length === 0) return { ok: false, code: "invalid_card" };

  const existing =
    draft.mode === "self"
      ? draft.packs.find((pack) => pack.ownerParticipantId === input.actorId)
      : requestedPackId
        ? draft.packs.find((pack) => pack.packId === requestedPackId)
        : undefined;
  if (draft.mode === "host" && requestedPackId && !existing) {
    return { ok: false, code: "invalid_card" };
  }
  if (draft.mode === "self" && requestedPackId && existing?.packId !== requestedPackId) {
    return { ok: false, code: "invalid_card" };
  }
  if (!existing && draft.mode === "host" && draft.packs.length >= input.playerCount) {
    return { ok: false, code: "too_many_packs" };
  }

  const packId = existing?.packId ?? newPackId(input.nextId);
  const countChanged = !existing || existing.cards.length !== cards.length;
  const isSource = draft.countSourcePackId == null || draft.countSourcePackId === packId;
  if ((draft.confirmedCount == null || (isSource && countChanged)) && !command.confirmCount) {
    return { ok: false, code: "need_count_confirm" };
  }

  const pack: RegisteredPack = {
    packId,
    ownerParticipantId: draft.mode === "self" ? input.actorId : null,
    cards,
    warnings: [],
  };
  if (existing) {
    const index = draft.packs.findIndex((item) => item.packId === existing.packId);
    draft.packs[index] = pack;
  } else {
    draft.packs.push(pack);
  }
  if (draft.confirmedCount == null || (isSource && command.confirmCount && countChanged)) {
    draft.confirmedCount = cards.length;
    draft.countSourcePackId = packId;
  } else if (draft.countSourcePackId == null) {
    draft.countSourcePackId = packId;
  }
  const first = draft.packs[0];
  draft.firstPackCount = first ? first.cards.length : null;
  refreshWarnings(draft);
  if (readyToDeal(draft, input.playerCount)) deal(draft, input);
  return { ok: true, draft };
}

function selectCard(
  draft: DraftState,
  input: { actorId: string; command: DraftClientCommand },
): { ok: true; draft: DraftState } | { ok: false; code: DraftErrorCode } {
  const command = input.command;
  if (command.type !== "select_card") return { ok: false, code: "wrong_step" };
  if (draft.step !== "pick") return { ok: false, code: "wrong_step" };
  const player = findPlayer(draft, input.actorId);
  const cardId = command.cardId;
  if (!player?.hand?.some((card) => card.cardId === cardId)) {
    return { ok: false, code: "invalid_card" };
  }
  player.selectedCardId = cardId;
  return { ok: true, draft };
}

function confirmPick(
  draft: DraftState,
  input: {
    actorId: string;
    command: DraftClientCommand;
    seats: readonly SeatRef[];
    playerCount: number;
  },
): { ok: true; draft: DraftState } | { ok: false; code: DraftErrorCode } {
  if (input.command.type !== "confirm_pick") return { ok: false, code: "wrong_step" };
  if (draft.step !== "pick") return { ok: false, code: "wrong_step" };
  const player = findPlayer(draft, input.actorId);
  if (!player) return { ok: false, code: "wrong_step" };
  const hand = player.hand;
  if (!hand || hand.length === 0) {
    player.hand = null;
    player.selectedCardId = null;
    player.waiting = true;
    deliverIfIdle(player);
    finishRound(draft);
    return { ok: true, draft };
  }
  const selected = player.selectedCardId;
  if (!selected || !hand.some((card) => card.cardId === selected)) {
    return { ok: false, code: "need_selection" };
  }
  const picked = hand.find((card) => card.cardId === selected);
  if (!picked) return { ok: false, code: "need_selection" };
  const rest = hand.filter((card) => card.cardId !== selected);
  player.pool = [...player.pool, picked];
  player.hand = null;
  player.selectedCardId = null;
  if (rest.length > 0) passPack(draft, player, rest, input.seats, input.playerCount);
  deliverIfIdle(player);
  if (player.hand != null) player.waiting = player.queue.length > 0;
  finishRound(draft);
  return { ok: true, draft };
}

function passPack(
  draft: DraftState,
  from: DraftPlayer,
  cards: PhysicalCard[],
  seats: readonly SeatRef[],
  playerCount: number,
): void {
  const seat = seats.find((item) => item.participantId === from.participantId)?.seat;
  if (seat == null) throw new Error("seat missing");
  const target = passTargetSeat(seat, draft.round, playerCount);
  const nextId = seats.find((item) => item.seat === target)?.participantId;
  if (!nextId) throw new Error("next seat missing");
  const next = findPlayer(draft, nextId);
  if (!next) throw new Error("next player missing");
  next.queue = [...next.queue, cards];
  next.waiting = true;
  deliverIfIdle(next);
}

function deliverIfIdle(player: DraftPlayer): void {
  if (player.hand != null && player.hand.length > 0) return;
  const nextPack = player.queue[0];
  if (!nextPack) return;
  player.queue = player.queue.slice(1);
  player.hand = nextPack;
  player.selectedCardId = null;
  player.waiting = player.queue.length > 0;
}

function finishRound(draft: DraftState): void {
  if (draft.step !== "pick") return;
  const idle = draft.players.every(
    (player) => (player.hand == null || player.hand.length === 0) && player.queue.length === 0,
  );
  if (!idle) return;
  if (draft.round >= ROUND_COUNT) {
    draft.step = "complete";
    draft.packs = [];
    for (const player of draft.players) {
      player.waiting = false;
      player.selectedCardId = null;
      player.hand = null;
      player.queue = [];
    }
    return;
  }
  draft.round += 1;
  draft.step = "register";
  draft.confirmedCount = null;
  draft.firstPackCount = null;
  draft.countSourcePackId = null;
  draft.packs = [];
  for (const player of draft.players) {
    player.waiting = false;
    player.selectedCardId = null;
    player.hand = null;
    player.queue = [];
  }
}

function deal(draft: DraftState, input: { random: () => number; seats: readonly SeatRef[] }): void {
  const packs = draft.mode === "host" ? shuffleCopy(draft.packs, input.random) : [...draft.packs];
  if (draft.mode === "host") {
    const seated = [...input.seats]
      .filter((item): item is { participantId: string; seat: number } => item.seat != null)
      .sort((left, right) => left.seat - right.seat);
    packs.forEach((pack, index) => {
      const seat = seated[index];
      if (!seat) throw new Error("assign seat missing");
      const player = findPlayer(draft, seat.participantId);
      if (!player) throw new Error("assign player missing");
      player.hand = pack.cards;
      player.queue = [];
      player.waiting = false;
      player.selectedCardId = null;
    });
  } else {
    for (const pack of packs) {
      if (!pack.ownerParticipantId) throw new Error("owner missing");
      const player = findPlayer(draft, pack.ownerParticipantId);
      if (!player) throw new Error("owner missing");
      player.hand = pack.cards;
      player.queue = [];
      player.waiting = false;
      player.selectedCardId = null;
    }
  }
  draft.packs = [];
  draft.step = "pick";
}

function readyToDeal(draft: DraftState, playerCount: number): boolean {
  if (draft.packs.length !== playerCount) return false;
  if (draft.mode === "self") {
    const owners = new Set(draft.packs.map((pack) => pack.ownerParticipantId));
    return owners.size === playerCount;
  }
  return draft.mode === "host";
}

function refreshWarnings(draft: DraftState): void {
  const firstId = draft.packs[0]?.packId ?? null;
  for (const pack of draft.packs) {
    const warnings: PackWarning[] = [];
    if (
      draft.confirmedCount != null &&
      pack.cards.length !== draft.confirmedCount &&
      pack.packId !== draft.countSourcePackId
    ) {
      warnings.push("confirmed_count");
    }
    if (
      draft.mode === "host" &&
      draft.firstPackCount != null &&
      pack.packId !== firstId &&
      pack.cards.length !== draft.firstPackCount
    ) {
      warnings.push("first_pack");
    }
    pack.warnings = warnings;
  }
}

function visiblePacks(draft: DraftState, viewerId: string, hostId: string): YourPackView[] {
  if (draft.step !== "register") return [];
  if (draft.mode === "host") {
    if (viewerId !== hostId) return [];
    return draft.packs.map(packView);
  }
  return draft.packs.filter((pack) => pack.ownerParticipantId === viewerId).map(packView);
}

function packView(pack: RegisteredPack): YourPackView {
  return { packId: pack.packId, cards: pack.cards, warnings: pack.warnings };
}

function normalizeCards(values: unknown[], reserved: ReadonlySet<string>): PhysicalCard[] | null {
  const seen = new Set<string>();
  const cards: PhysicalCard[] = [];
  for (const value of values) {
    const card = normalizeCard(value);
    if (!card || seen.has(card.cardId) || reserved.has(card.cardId)) return null;
    seen.add(card.cardId);
    cards.push(card);
  }
  return cards;
}

// SQLite に置いた JSON を、書いたときと同じカード規則で読み戻す。
export function parseStoredDraft(value: unknown): DraftState | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const round = record.round;
  const step = record.step;
  const mode = record.mode;
  if (round !== 1 && round !== 2 && round !== 3) return null;
  if (step !== "register" && step !== "pick" && step !== "complete") return null;
  if (mode !== null && mode !== "self" && mode !== "host") return null;
  const confirmedCount = optionalCount(record.confirmedCount);
  const firstPackCount = optionalCount(record.firstPackCount);
  const countSourcePackId = optionalId(record.countSourcePackId);
  if (confirmedCount === undefined || firstPackCount === undefined) return null;
  if (countSourcePackId === undefined) return null;
  const packs = parsePacks(record.packs);
  const players = parsePlayers(record.players);
  if (!packs || !players) return null;
  return {
    round,
    step,
    mode,
    confirmedCount,
    firstPackCount,
    countSourcePackId,
    packs,
    players,
  };
}

function optionalCount(value: unknown): number | null | undefined {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return undefined;
  return value;
}

function optionalId(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) return undefined;
  return value;
}

function parsePacks(value: unknown): RegisteredPack[] | null {
  if (!Array.isArray(value)) return null;
  const packs: RegisteredPack[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const record = item as Record<string, unknown>;
    const packId = optionalId(record.packId);
    const ownerParticipantId = optionalId(record.ownerParticipantId);
    if (typeof packId !== "string" || ownerParticipantId === undefined) return null;
    const cards = parseCardList(record.cards);
    const warnings = parseWarnings(record.warnings);
    if (!cards || !warnings) return null;
    packs.push({ packId, ownerParticipantId, cards, warnings });
  }
  return packs;
}

function parseWarnings(value: unknown): PackWarning[] | null {
  if (!Array.isArray(value)) return null;
  const warnings: PackWarning[] = [];
  for (const item of value) {
    if (item !== "confirmed_count" && item !== "first_pack") return null;
    warnings.push(item);
  }
  return warnings;
}

function parsePlayers(value: unknown): DraftPlayer[] | null {
  if (!Array.isArray(value)) return null;
  const players: DraftPlayer[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const record = item as Record<string, unknown>;
    const participantId = optionalId(record.participantId);
    const selectedCardId = optionalId(record.selectedCardId);
    if (typeof participantId !== "string" || selectedCardId === undefined) return null;
    if (typeof record.waiting !== "boolean") return null;
    const pool = parseCardList(record.pool);
    const queue = parseQueue(record.queue);
    if (!pool || !queue) return null;
    let hand: PhysicalCard[] | null;
    if (record.hand === null) hand = null;
    else {
      const parsed = parseCardList(record.hand);
      if (!parsed) return null;
      hand = parsed;
    }
    players.push({
      participantId,
      waiting: record.waiting,
      selectedCardId,
      pool,
      hand,
      queue,
    });
  }
  return players;
}

function parseQueue(value: unknown): PhysicalCard[][] | null {
  if (!Array.isArray(value)) return null;
  const queue: PhysicalCard[][] = [];
  for (const item of value) {
    const cards = parseCardList(item);
    if (!cards) return null;
    queue.push(cards);
  }
  return queue;
}

function parseCardList(value: unknown): PhysicalCard[] | null {
  if (!Array.isArray(value)) return null;
  const cards: PhysicalCard[] = [];
  for (const item of value) {
    const card = normalizeCard(item);
    if (!card) return null;
    cards.push(card);
  }
  return cards;
}

function normalizeCard(value: unknown): PhysicalCard | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.cardId !== "string" || !UUID_PATTERN.test(record.cardId)) return null;
  if (typeof record.oracleId !== "string" || !UUID_PATTERN.test(record.oracleId)) return null;
  if (typeof record.nameEn !== "string") return null;
  const nameEn = record.nameEn.trim();
  if (codePointLength(nameEn) === 0 || codePointLength(nameEn) > MAX_CARD_NAME_LENGTH) return null;
  let nameJa: string | null = null;
  if (record.nameJa != null) {
    if (typeof record.nameJa !== "string") return null;
    const trimmed = record.nameJa.trim();
    if (trimmed.length === 0) nameJa = null;
    else if (codePointLength(trimmed) > MAX_CARD_NAME_LENGTH) return null;
    else nameJa = trimmed;
  }
  return { cardId: record.cardId, oracleId: record.oracleId, nameEn, nameJa };
}

function reservedCardIds(draft: DraftState, editingPackId: string | undefined): Set<string> {
  const ids = new Set<string>();
  const take = (cards: readonly PhysicalCard[]) => {
    for (const card of cards) ids.add(card.cardId);
  };
  for (const pack of draft.packs) {
    if (pack.packId === editingPackId) continue;
    take(pack.cards);
  }
  for (const player of draft.players) {
    take(player.pool);
    if (player.hand) take(player.hand);
    for (const queued of player.queue) take(queued);
  }
  return ids;
}

function newPackId(nextId: () => string): string {
  const id = nextId();
  if (!UUID_PATTERN.test(id)) throw new Error("pack id");
  return id;
}

function findPlayer(draft: DraftState, participantId: string): DraftPlayer | undefined {
  return draft.players.find((player) => player.participantId === participantId);
}

function codePointLength(value: string): number {
  let length = 0;
  for (let index = 0; index < value.length;) {
    const code = value.codePointAt(index);
    if (code === undefined) break;
    index += code > 0xffff ? 2 : 1;
    length += 1;
  }
  return length;
}
