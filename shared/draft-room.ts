// ルームの参加と、ピック・パスの進行。巡の中身は draft-progress.ts。

import {
  applyDraftCommand,
  type DraftClientCommand,
  type DraftErrorCode,
  type DraftMode,
  type DraftPublicView,
  initialDraft,
  playerFlags,
  publicDraft,
  shuffleCopy,
  yourDraft,
  type YourDraftView,
} from "./draft-progress";
import { isRoomToken, isTokenHash } from "./room-token";

export type {
  DraftPublicView,
  DraftStep,
  PassDirection,
  PhysicalCard,
  YourDraftView,
  YourPackView,
} from "./draft-progress";

// 開始できる人数。4 人未満では始めず、8 人を超える参加は受けない。
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 8;

export function canStartWith(playerCount: number): boolean {
  return playerCount >= MIN_PLAYERS && playerCount <= MAX_PLAYERS;
}

// 仕様に長さは無い。空文字と過大な入力だけを落とすための上限。
export const MAX_DISPLAY_NAME_LENGTH = 40;

// 追い出し。メッセージが落ちても、このコードで再接続を止める。
export const KICKED_CLOSE_CODE = 4001;

// 保持期限が切れてストレージを消した。状態は残っていない。
export const ROOM_EXPIRED_CLOSE_CODE = 4002;

// 自分から退室した。追い出しとは閉じる理由を分け、画面の状態も分ける。
export const LEFT_CLOSE_CODE = 4003;

const PARTICIPANT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type Phase = "lobby" | "started";

export interface ParticipantRecord {
  participantId: string;
  publicId: string;
  tokenHash: string;
  displayName: string;
  seat: number | null;
  joinedAt: number;
}

export interface RoomRecord {
  phase: Phase;
  hostParticipantId: string;
  participants: ParticipantRecord[];
  draft: import("./draft-progress").DraftState | null;
}

export interface RoomParticipantView {
  publicId: string;
  displayName: string;
  seat: number | null;
  isHost: boolean;
  isYou: boolean;
  waiting: boolean;
  picking: boolean;
  registered: boolean;
}

export interface RoomView {
  phase: Phase;
  youAreHost: boolean;
  participants: RoomParticipantView[];
  draft: DraftPublicView | null;
  you: YourDraftView | null;
}

export type RoomErrorCode =
  | "invalid_participant"
  | "invalid_name"
  | "invalid_message"
  | "room_gone"
  | "room_exists"
  | "room_full"
  | "room_started"
  | "need_name"
  | "not_host"
  | "not_in_room"
  | "cannot_kick_host"
  | "not_enough_players"
  | "already_started"
  | DraftErrorCode;

export type RoomMutation =
  | { kind: "none" }
  | { kind: "create"; participant: ParticipantRecord }
  | { kind: "join"; participant: ParticipantRecord; hostParticipantId: string }
  | { kind: "kick"; targetId: string }
  | { kind: "leave"; targetId: string; hostParticipantId: string }
  | {
      kind: "start";
      seats: { participantId: string; seat: number }[];
      draft: import("./draft-progress").DraftState;
    }
  | { kind: "draft"; draft: import("./draft-progress").DraftState };

export type RoomCommandResult =
  | {
      ok: true;
      room: RoomRecord;
      mutation: RoomMutation;
      broadcast: boolean;
      omitParticipantId?: string;
    }
  | { ok: false; code: RoomErrorCode };

export type ClientCommand =
  | { type: "hello"; participantId: string; displayName?: string; token?: string }
  | { type: "kick"; participantId: string; targetId: string }
  | { type: "leave"; participantId: string }
  | { type: "start"; participantId: string; mode: DraftMode }
  | DraftClientCommand;

export type ServerEvent =
  | { type: "state"; room: RoomView; token?: string }
  | { type: "error"; code: RoomErrorCode }
  | { type: "kicked" }
  | { type: "left" };

export interface JoinCredential {
  publicId: string;
  tokenHash: string;
}

export interface RoomCommandOptions {
  now: number;
  random: () => number;
  nextId?: () => string;
  credential?: JoinCredential;
}

const ROOM_ERROR_CODES: readonly RoomErrorCode[] = [
  "invalid_participant",
  "invalid_name",
  "invalid_message",
  "room_gone",
  "room_exists",
  "room_full",
  "room_started",
  "need_name",
  "not_host",
  "not_in_room",
  "cannot_kick_host",
  "not_enough_players",
  "already_started",
  "wrong_step",
  "need_count_confirm",
  "need_selection",
  "invalid_card",
  "too_many_packs",
];

export function isParticipantId(value: string): boolean {
  return PARTICIPANT_ID_PATTERN.test(value);
}

export function isRoomId(value: string): boolean {
  return isParticipantId(value);
}

export function normalizeDisplayName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const length = codePointLength(trimmed);
  if (length === 0 || length > MAX_DISPLAY_NAME_LENGTH) return null;
  return trimmed;
}

export function createRoom(
  existing: RoomRecord | null,
  input: { participantId: string; displayName: string; publicId: string; tokenHash: string },
  now: number,
): RoomCommandResult {
  if (!isParticipantId(input.participantId)) return fail("invalid_participant");
  if (!validCredential(input.participantId, input)) return fail("invalid_participant");
  const displayName = normalizeDisplayName(input.displayName);
  if (!displayName) return fail("invalid_name");
  if (existing) return fail("room_exists");
  const participant: ParticipantRecord = {
    participantId: input.participantId,
    publicId: input.publicId,
    tokenHash: input.tokenHash,
    displayName,
    seat: null,
    joinedAt: now,
  };
  return succeed(
    {
      phase: "lobby",
      hostParticipantId: input.participantId,
      participants: [participant],
      draft: null,
    },
    { kind: "create", participant },
    false,
  );
}

export function applyClientCommand(
  existing: RoomRecord | null,
  command: ClientCommand,
  options: RoomCommandOptions,
): RoomCommandResult {
  if (command.type === "hello") return applyHello(existing, command, options);
  if (command.type === "kick") return applyKick(existing, command);
  if (command.type === "leave") return applyLeave(existing, command);
  if (command.type === "start") return applyStart(existing, command, options.random);
  return applyDraft(existing, command, options);
}

export function roomView(room: RoomRecord, viewerId: string | null = null): RoomView {
  const indexed = room.participants.map((participant, index) => ({ participant, index }));
  indexed.sort((left, right) => {
    const leftSeat = left.participant.seat;
    const rightSeat = right.participant.seat;
    if (leftSeat != null && rightSeat != null && leftSeat !== rightSeat)
      return leftSeat - rightSeat;
    if (left.participant.joinedAt !== right.participant.joinedAt) {
      return left.participant.joinedAt - right.participant.joinedAt;
    }
    return left.index - right.index;
  });
  return {
    phase: room.phase,
    youAreHost: viewerId != null && viewerId === room.hostParticipantId,
    participants: indexed.map(({ participant }, index) => {
      const flags = playerFlags(room.draft, participant.participantId);
      return {
        publicId: participant.publicId || `seat-${participant.seat ?? index + 1}`,
        displayName: participant.displayName,
        seat: participant.seat,
        isHost: participant.participantId === room.hostParticipantId,
        isYou: viewerId != null && participant.participantId === viewerId,
        waiting: flags.waiting,
        picking: flags.picking,
        registered: flags.registered,
      };
    }),
    draft: room.draft ? publicDraft(room.draft) : null,
    you: room.draft && viewerId ? yourDraft(room.draft, viewerId, room.hostParticipantId) : null,
  };
}

export function hostCanStart(view: RoomView): boolean {
  return view.phase === "lobby" && view.youAreHost && canStartWith(view.participants.length);
}

export function hostCanKick(view: RoomView, targetPublicId: string): boolean {
  const target = view.participants.find((participant) => participant.publicId === targetPublicId);
  return (
    view.phase === "lobby" && view.youAreHost && target != null && !target.isYou && !target.isHost
  );
}

export function parseClientCommand(value: unknown): ClientCommand | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.participantId !== "string") return null;
  if (record.type === "hello") {
    if (record.token !== undefined && typeof record.token !== "string") return null;
    const token =
      typeof record.token === "string" && record.token.length > 0 ? record.token : undefined;
    if (record.displayName === undefined) {
      return token
        ? { type: "hello", participantId: record.participantId, token }
        : { type: "hello", participantId: record.participantId };
    }
    if (typeof record.displayName !== "string") return null;
    return token
      ? {
          type: "hello",
          participantId: record.participantId,
          displayName: record.displayName,
          token,
        }
      : {
          type: "hello",
          participantId: record.participantId,
          displayName: record.displayName,
        };
  }
  if (record.type === "start") {
    if (record.mode !== "self" && record.mode !== "host") return null;
    return { type: "start", participantId: record.participantId, mode: record.mode };
  }
  const draftCommand = parseDraftCommand(record);
  if (draftCommand) return draftCommand;
  if (record.type === "kick") {
    if (typeof record.targetId !== "string") return null;
    return { type: "kick", participantId: record.participantId, targetId: record.targetId };
  }
  if (record.type === "leave") return { type: "leave", participantId: record.participantId };
  return null;
}

export function parseServerEvent(value: unknown): ServerEvent | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.type === "kicked") return { type: "kicked" };
  if (record.type === "left") return { type: "left" };
  if (record.type === "error" && isRoomErrorCode(record.code)) {
    return { type: "error", code: record.code };
  }
  if (record.type === "state" && isRoomView(record.room)) {
    if (typeof record.token !== "string" || !isRoomToken(record.token)) {
      return { type: "state", room: record.room };
    }
    return { type: "state", room: record.room, token: record.token };
  }
  return null;
}

function applyHello(
  existing: RoomRecord | null,
  command: Extract<ClientCommand, { type: "hello" }>,
  options: RoomCommandOptions,
): RoomCommandResult {
  if (!isParticipantId(command.participantId)) return fail("invalid_participant");
  if (!existing) return fail("room_gone");
  if (findParticipant(existing, command.participantId)) {
    return succeed(existing, { kind: "none" }, false);
  }
  if (existing.phase !== "lobby") return fail("room_started");
  if (existing.participants.length >= MAX_PLAYERS) return fail("room_full");
  if (command.displayName === undefined) return fail("need_name");
  const displayName = normalizeDisplayName(command.displayName);
  if (!displayName) return fail("invalid_name");
  const credential = options.credential;
  if (!credential || !validCredential(command.participantId, credential)) {
    return fail("invalid_participant");
  }
  if (existing.participants.some((participant) => participant.publicId === credential.publicId)) {
    return fail("invalid_participant");
  }
  const participant: ParticipantRecord = {
    participantId: command.participantId,
    publicId: credential.publicId,
    tokenHash: credential.tokenHash,
    displayName,
    seat: null,
    joinedAt: options.now,
  };
  const participants = [...existing.participants, participant];
  const hostPresent = existing.participants.some(
    (member) => member.participantId === existing.hostParticipantId,
  );
  const hostParticipantId = hostPresent ? existing.hostParticipantId : command.participantId;
  return succeed(
    { ...existing, hostParticipantId, participants },
    { kind: "join", participant, hostParticipantId },
    true,
  );
}

// 開始前だけ席を空ける。開始後の席はドラフトに必要なので、ここでは外さない。
function applyLeave(
  existing: RoomRecord | null,
  command: Extract<ClientCommand, { type: "leave" }>,
): RoomCommandResult {
  if (!isParticipantId(command.participantId)) return fail("invalid_participant");
  if (!existing) return fail("room_gone");
  if (existing.phase !== "lobby") return fail("already_started");
  if (!findParticipant(existing, command.participantId)) return fail("not_in_room");
  const participants = existing.participants.filter(
    (participant) => participant.participantId !== command.participantId,
  );
  const hostParticipantId =
    existing.hostParticipantId === command.participantId
      ? (nextHostId(participants) ?? existing.hostParticipantId)
      : existing.hostParticipantId;
  return succeed(
    { ...existing, hostParticipantId, participants },
    { kind: "leave", targetId: command.participantId, hostParticipantId },
    true,
    command.participantId,
  );
}

function nextHostId(participants: readonly ParticipantRecord[]): string | null {
  const ordered = [...participants].sort((left, right) => {
    if (left.joinedAt !== right.joinedAt) return left.joinedAt - right.joinedAt;
    if (left.participantId < right.participantId) return -1;
    if (left.participantId > right.participantId) return 1;
    return 0;
  });
  return ordered[0]?.participantId ?? null;
}

function applyKick(
  existing: RoomRecord | null,
  command: Extract<ClientCommand, { type: "kick" }>,
): RoomCommandResult {
  if (!isParticipantId(command.participantId) || !isParticipantId(command.targetId)) {
    return fail("invalid_participant");
  }
  if (!existing) return fail("room_gone");
  if (existing.hostParticipantId !== command.participantId) return fail("not_host");
  if (existing.phase !== "lobby") return fail("room_started");
  const target = findByPublicId(existing, command.targetId);
  if (!target) return fail("not_in_room");
  if (target.participantId === existing.hostParticipantId) return fail("cannot_kick_host");
  return succeed(
    {
      ...existing,
      participants: existing.participants.filter(
        (participant) => participant.participantId !== target.participantId,
      ),
    },
    { kind: "kick", targetId: target.participantId },
    true,
    target.participantId,
  );
}

function applyStart(
  existing: RoomRecord | null,
  command: Extract<ClientCommand, { type: "start" }>,
  random: () => number,
): RoomCommandResult {
  if (!isParticipantId(command.participantId)) return fail("invalid_participant");
  if (!existing) return fail("room_gone");
  if (existing.hostParticipantId !== command.participantId) return fail("not_host");
  if (existing.phase !== "lobby") return fail("already_started");
  if (existing.participants.length < MIN_PLAYERS) return fail("not_enough_players");
  if (existing.participants.length > MAX_PLAYERS) return fail("room_full");
  if (command.mode !== "self" && command.mode !== "host") return fail("invalid_message");
  const participants = assignSeats(existing.participants, random);
  const seats = participants.map((participant) => {
    if (participant.seat == null) throw new Error("seat missing");
    return { participantId: participant.participantId, seat: participant.seat };
  });
  const draft = initialDraft(
    participants.map((participant) => participant.participantId),
    command.mode,
  );
  return succeed(
    { ...existing, phase: "started", participants, draft },
    { kind: "start", seats, draft },
    true,
  );
}

function applyDraft(
  existing: RoomRecord | null,
  command: DraftClientCommand,
  options: RoomCommandOptions,
): RoomCommandResult {
  if (!isParticipantId(command.participantId)) return fail("invalid_participant");
  if (!existing) return fail("room_gone");
  if (!findParticipant(existing, command.participantId)) return fail("not_in_room");
  if (existing.phase !== "started" || !existing.draft) return fail("wrong_step");
  const playerCount = seatedPlayerCount(existing);
  if (playerCount == null) return fail("wrong_step");
  if (!options.nextId) throw new Error("nextId is required");
  const result = applyDraftCommand(existing.draft, {
    actorId: command.participantId,
    hostId: existing.hostParticipantId,
    seats: existing.participants.map((participant) => ({
      participantId: participant.participantId,
      seat: participant.seat,
    })),
    playerCount,
    command,
    random: options.random,
    nextId: options.nextId,
  });
  if (!result.ok) return fail(result.code);
  return succeed(
    { ...existing, draft: result.draft },
    { kind: "draft", draft: result.draft },
    true,
  );
}

// 席番号は 1 から参加人数まで。番号が増える向きが反時計回りで、1・3 巡目のパスと同じ。
function assignSeats(
  participants: readonly ParticipantRecord[],
  random: () => number,
): ParticipantRecord[] {
  // 席番号の 1 から人数までは反時計回り。シャッフルは誰が何番かを決めるだけで、向きは変えない。
  const order = shuffleCopy(
    participants.map((participant) => participant.participantId),
    random,
  );
  const seatOf = new Map(order.map((id, index) => [id, index + 1]));
  return participants.map((participant) => ({
    ...participant,
    seat: seatOf.get(participant.participantId) ?? null,
  }));
}

// 開始済みの席が 1 から人数まで一通りあるとき、その人数を返す。
function seatedPlayerCount(room: RoomRecord): number | null {
  if (room.phase !== "started" || room.draft == null) return null;
  const count = room.participants.length;
  if (!canStartWith(count)) return null;
  const seats = new Set<number>();
  const ids = new Set<string>();
  for (const participant of room.participants) {
    const seat = participant.seat;
    if (seat == null || seat < 1 || seat > count || seats.has(seat)) return null;
    seats.add(seat);
    ids.add(participant.participantId);
  }
  if (seats.size !== count || ids.size !== count) return null;
  if (room.draft.players.length !== count) return null;
  for (const player of room.draft.players) {
    if (!ids.has(player.participantId)) return null;
  }
  return count;
}

function findParticipant(room: RoomRecord, participantId: string): ParticipantRecord | undefined {
  return room.participants.find((participant) => participant.participantId === participantId);
}

function findByPublicId(room: RoomRecord, publicId: string): ParticipantRecord | undefined {
  return room.participants.find((participant) => participant.publicId === publicId);
}

function validCredential(
  participantId: string,
  credential: { publicId: string; tokenHash: string },
): boolean {
  return (
    isParticipantId(credential.publicId) &&
    credential.publicId !== participantId &&
    isTokenHash(credential.tokenHash)
  );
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

function fail(code: RoomErrorCode): RoomCommandResult {
  return { ok: false, code };
}

function succeed(
  room: RoomRecord,
  mutation: RoomMutation,
  broadcast: boolean,
  omitParticipantId?: string,
): RoomCommandResult {
  return { ok: true, room, mutation, broadcast, omitParticipantId };
}

function isRoomErrorCode(value: unknown): value is RoomErrorCode {
  return typeof value === "string" && ROOM_ERROR_CODES.some((code) => code === value);
}

function parseDraftCommand(record: Record<string, unknown>): DraftClientCommand | null {
  if (typeof record.participantId !== "string") return null;
  if (record.type === "save_pack") {
    if (!Array.isArray(record.cards) || typeof record.confirmCount !== "boolean") return null;
    const packId = record.packId;
    if (packId !== undefined && typeof packId !== "string") return null;
    return {
      type: "save_pack",
      participantId: record.participantId,
      packId,
      cards: record.cards,
      confirmCount: record.confirmCount,
    };
  }
  if (record.type === "select_card") {
    if (typeof record.cardId !== "string") return null;
    return { type: "select_card", participantId: record.participantId, cardId: record.cardId };
  }
  if (record.type === "confirm_pick") {
    return { type: "confirm_pick", participantId: record.participantId };
  }
  return null;
}

function isRoomView(value: unknown): value is RoomView {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (record.phase !== "lobby" && record.phase !== "started") return false;
  if (typeof record.youAreHost !== "boolean") return false;
  if (!Array.isArray(record.participants) || !record.participants.every(isParticipantView)) {
    return false;
  }
  if (record.draft == null) return record.you == null;
  return isDraftPublic(record.draft) && (record.you == null || isYourDraft(record.you));
}

function isParticipantView(value: unknown): value is RoomParticipantView {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.publicId === "string" &&
    typeof record.displayName === "string" &&
    (record.seat === null || typeof record.seat === "number") &&
    typeof record.isHost === "boolean" &&
    typeof record.isYou === "boolean" &&
    typeof record.waiting === "boolean" &&
    typeof record.picking === "boolean" &&
    typeof record.registered === "boolean"
  );
}

function isDraftPublic(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.round === "number" &&
    (record.step === "register" || record.step === "pick" || record.step === "complete") &&
    (record.mode === null || record.mode === "self" || record.mode === "host") &&
    (record.confirmedCount === null || typeof record.confirmedCount === "number") &&
    typeof record.registeredPackCount === "number" &&
    (record.direction === "ccw" || record.direction === "cw")
  );
}

function isYourDraft(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.queueCount === "number" &&
    Array.isArray(record.hand) &&
    (record.selectedCardId === null || typeof record.selectedCardId === "string") &&
    Array.isArray(record.pool) &&
    Array.isArray(record.packs) &&
    typeof record.canRegister === "boolean" &&
    (record.countSourcePackId === null || typeof record.countSourcePackId === "string") &&
    (record.firstPackCount === null || typeof record.firstPackCount === "number")
  );
}
