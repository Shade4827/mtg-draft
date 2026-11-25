import type { CardDetail, CardMetaResponse, CardSummary } from "../shared/cards";
import type { DeckListPreview, DeckListPreviewLine, PoolCardArt } from "../shared/deck-list";
import { deckListCardLabel } from "../shared/deck-list";
import type { OpenCardDetail } from "../app/display/card-detail";
import {
  cardSearchError,
  poolArtLoadError,
  type DraftBoardViewProps,
} from "../app/display/draft-board-display";
import type { HomeScreenProps } from "../app/display/home-screen";
import type { RoomScreenProps } from "../app/display/room-screen";
import { directionForRound, type DraftMode, type PackWarning } from "../shared/draft-progress";
import type {
  DraftStep,
  PhysicalCard,
  RoomErrorCode,
  RoomParticipantView,
  RoomView,
  YourDraftView,
  YourPackView,
} from "../shared/draft-room";
import {
  applyRoomServerEvent,
  applyRoomSocketClose,
  type RoomConnectionState,
} from "../shared/room-connection";

export const IDS = {
  room: "55555555-5555-4555-8555-555555555555",
  host: "11111111-1111-4111-8111-111111111111",
  mina: "22222222-2222-4222-8222-222222222222",
  yuu: "33333333-3333-4333-8333-333333333333",
  rin: "44444444-4444-4444-8444-444444444444",
} as const;

export const shareUrl = `https://draft.shade4827.net/rooms/${IDS.room}`;

const roster = [
  { participantId: IDS.host, displayName: "アカリ" },
  { participantId: IDS.mina, displayName: "ミナト" },
  { participantId: IDS.yuu, displayName: "ユウ" },
  { participantId: IDS.rin, displayName: "リン" },
] as const;

export const metaReady: CardMetaResponse = {
  updatedAt: "2026-11-01T03:00:00.000Z",
  scryfallUpdatedAt: "2026-11-01T00:00:00.000Z",
  cardCount: 28411,
};

export const homeReady: HomeScreenProps = {
  displayName: "",
  creating: false,
  createError: "",
  meta: metaReady,
  metaError: false,
};

function swatch(color: string, label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="66" height="92" viewBox="0 0 66 92"><rect width="66" height="92" fill="${color}"/><text x="33" y="48" text-anchor="middle" font-size="8" font-family="sans-serif" fill="#1c1915">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function summary(
  oracleId: string,
  nameEn: string,
  nameJa: string | null,
  setCode: string,
  setName: string,
  color: string,
  back: string | null = null,
): CardSummary {
  return {
    oracleId,
    nameEn,
    nameJa,
    typeLine: "Instant",
    manaCost: "{R}",
    colors: ["R"],
    rarity: "common",
    setCode,
    setName,
    releasedAt: "2024-02-23",
    imageSmall: swatch(color, nameJa ?? nameEn),
    imageNormal: null,
    imageSmallBack: back,
    imageNormalBack: null,
  };
}

export const oracle = {
  bolt: "c0ffee00-0000-4000-8000-000000000001",
  counter: "c0ffee00-0000-4000-8000-000000000002",
  birds: "c0ffee00-0000-4000-8000-000000000003",
  sol: "c0ffee00-0000-4000-8000-000000000004",
  fable: "c0ffee00-0000-4000-8000-000000000005",
} as const;

export const catalog = {
  bolt: summary(oracle.bolt, "Lightning Bolt", "稲妻", "clu", "Ravnica: Clue Edition", "#e7c7b0"),
  counter: summary(
    oracle.counter,
    "Counterspell",
    "対抗呪文",
    "mh2",
    "モダンホライゾン2",
    "#b7cbe0",
  ),
  birds: summary(
    oracle.birds,
    "Birds of Paradise",
    "極楽鳥",
    "mh2",
    "モダンホライゾン2",
    "#c9d7b8",
  ),
  sol: summary(oracle.sol, "Sol Ring", "太陽の指輪", "cmm", "統率者マスターズ", "#e6d7a8"),
  fable: summary(
    oracle.fable,
    "Fable of the Mirror-Breaker // Reflection of Kiki-Jiki",
    "鏡割りの寓話",
    "neo",
    "神河：輝ける世界",
    "#e4c2b0",
    swatch("#d7c4e4", "裏面"),
  ),
};

export const searchHits = [catalog.bolt, catalog.counter, catalog.fable];

function physical(id: string, card: CardSummary): PhysicalCard {
  return {
    cardId: id,
    oracleId: card.oracleId,
    nameEn: card.nameEn,
    nameJa: card.nameJa,
  };
}

const cardIds = {
  bolt: "d0000000-0000-4000-8000-000000000001",
  counter: "d0000000-0000-4000-8000-000000000002",
  birds: "d0000000-0000-4000-8000-000000000003",
  sol: "d0000000-0000-4000-8000-000000000004",
  fable: "d0000000-0000-4000-8000-000000000005",
  pool1: "d0000000-0000-4000-8000-000000000011",
  pool2: "d0000000-0000-4000-8000-000000000012",
  pool3: "d0000000-0000-4000-8000-000000000013",
  hand2: "d0000000-0000-4000-8000-000000000022",
  hand3: "d0000000-0000-4000-8000-000000000023",
} as const;

export const packId = "e0000000-0000-4000-8000-000000000001";
export const secondPackId = "e0000000-0000-4000-8000-000000000002";

export const editorCards = [
  physical(cardIds.bolt, catalog.bolt),
  physical(cardIds.counter, catalog.counter),
  physical(cardIds.birds, catalog.birds),
];

const roundOnePicks = [
  physical(cardIds.pool1, catalog.bolt),
  physical(cardIds.pool2, catalog.birds),
];
const laterPicks = [...roundOnePicks, physical(cardIds.pool3, catalog.sol)];

export interface Scene {
  participantId: string;
  room: RoomView;
  board: DraftBoardViewProps | null;
}

function person(
  index: number,
  flags: Partial<Pick<RoomParticipantView, "seat" | "waiting" | "picking" | "registered">>,
): RoomParticipantView {
  const entry = roster[index];
  if (!entry) throw new Error("roster");
  return {
    participantId: entry.participantId,
    displayName: entry.displayName,
    seat: flags.seat ?? null,
    isHost: entry.participantId === IDS.host,
    waiting: flags.waiting ?? false,
    picking: flags.picking ?? false,
    registered: flags.registered ?? false,
  };
}

export function lobby(count: 1 | 2 | 3 | 4, viewerId: string): Scene {
  return {
    participantId: viewerId,
    room: {
      phase: "lobby",
      hostParticipantId: IDS.host,
      participants: roster.slice(0, count).map((_, index) => person(index, {})),
      draft: null,
      you: null,
    },
    board: null,
  };
}

function youView(partial: Partial<YourDraftView>): YourDraftView {
  return {
    queueCount: 0,
    hand: [],
    selectedCardId: null,
    pool: [],
    packs: [],
    canRegister: false,
    countSourcePackId: null,
    firstPackCount: null,
    ...partial,
  };
}

function pack(id: string, cards: PhysicalCard[], warnings: PackWarning[]): YourPackView {
  return { packId: id, cards, warnings };
}

export function draftScene(input: {
  viewerId: string;
  round: number;
  step: DraftStep;
  mode: DraftMode;
  confirmedCount: number | null;
  registeredPackCount: number;
  you: Partial<YourDraftView>;
  flags?: Partial<
    Record<string, Partial<Pick<RoomParticipantView, "waiting" | "picking" | "registered">>>
  >;
  form?: Partial<
    Pick<
      DraftBoardViewProps,
      | "query"
      | "results"
      | "searching"
      | "searchError"
      | "editor"
      | "editingPackId"
      | "deckListText"
      | "listOpen"
      | "deckListBusy"
      | "deckListError"
      | "deckList"
      | "importFailures"
      | "poolLanguage"
      | "poolArt"
      | "poolArtBusy"
      | "poolArtError"
      | "cardDetail"
    >
  >;
}): Scene {
  const you = youView(input.you);
  const draft: DraftBoardViewProps["draft"] = {
    round: input.round,
    step: input.step,
    mode: input.mode,
    confirmedCount: input.confirmedCount,
    registeredPackCount: input.registeredPackCount,
    direction: directionForRound(input.round),
  };
  const flags = input.flags ?? {};
  return {
    participantId: input.viewerId,
    room: {
      phase: "started",
      hostParticipantId: IDS.host,
      participants: roster.map((entry, index) =>
        person(index, { seat: index + 1, ...flags[entry.participantId] }),
      ),
      draft,
      you,
    },
    board: {
      draft,
      you,
      isHost: input.viewerId === IDS.host,
      query: "",
      results: [],
      searching: false,
      searchError: "",
      editor: [],
      editingPackId: null,
      deckListText: "",
      deckListBusy: false,
      deckListError: "",
      deckList: null,
      importFailures: [],
      poolLanguage: "ja",
      poolArt: [],
      poolArtBusy: false,
      poolArtError: "",
      cardDetail: null,
      ...input.form,
    },
  };
}

export function seatsOnly(viewerId: string): Scene {
  return {
    participantId: viewerId,
    room: {
      phase: "started",
      hostParticipantId: IDS.host,
      participants: roster.map((entry, index) => person(index, { seat: index + 1 })),
      draft: null,
      you: null,
    },
    board: null,
  };
}

export const searchMiss = cardSearchError;

export const deckListSample = `Deck
1 Lightning Bolt (2XM) 117
2 対抗呪文 (MH2) 267
極楽鳥

Sideboard
1 Sol Ring`;

export function matchedDeckLine(
  lineNumber: number,
  count: number,
  card: CardSummary,
): DeckListPreviewLine {
  return {
    key: `m-${lineNumber}`,
    lineNumber,
    status: "matched",
    summary: `${count} × ${deckListCardLabel(card)}`,
  };
}

export function failedDeckLine(
  lineNumber: number,
  raw: string,
  reason: string,
): DeckListPreviewLine {
  return {
    key: `f-${lineNumber}`,
    lineNumber,
    status: "failed",
    summary: `${raw} — ${reason}`,
  };
}

export function deckListView(
  lines: DeckListPreviewLine[],
  extra: Partial<Pick<DeckListPreview, "warning" | "violation">> = {},
): DeckListPreview {
  const matchedCount = lines
    .filter((line) => line.status === "matched")
    .reduce((sum, line) => sum + leadingCount(line.summary), 0);
  return {
    lines,
    matchedCount,
    failureCount: lines.filter((line) => line.status === "failed").length,
    warning: extra.warning ?? "",
    violation: extra.violation ?? "",
  };
}

function leadingCount(summary: string): number {
  const match = summary.match(/^(\d+)/);
  return match?.[1] ? Number(match[1]) : 0;
}

export function registerSelf(
  viewerId: string,
  form?: Parameters<typeof draftScene>[0]["form"],
): Scene {
  return draftScene({
    viewerId,
    round: 1,
    step: "register",
    mode: "self",
    confirmedCount: null,
    registeredPackCount: 0,
    you: { canRegister: true },
    form,
  });
}

export function savedPack(warnings: PackWarning[] = []): YourPackView {
  return pack(packId, editorCards, warnings);
}

export const roundPools = { first: roundOnePicks, later: laterPicks };

export const downloadOracle = {
  bolt: "4457ed35-7c10-48c8-9776-456485fdf070",
  birds: "d3a0b660-358c-41bd-9cd2-41fbf3491b1a",
  sol: "6ad8011d-3471-4369-9d68-b264cc027487",
  opt: "713332c1-5bd8-400f-bfff-c1ca0697a043",
  delver: "edd531b9-f615-4399-8c8c-1c5e18c4acbf",
} as const;

const downloadCardIds = {
  bolt1: "d1000000-0000-4000-8000-000000000001",
  bolt2: "d1000000-0000-4000-8000-000000000002",
  birds: "d1000000-0000-4000-8000-000000000003",
  sol: "d1000000-0000-4000-8000-000000000004",
  opt: "d1000000-0000-4000-8000-000000000005",
  delver: "d1000000-0000-4000-8000-000000000006",
} as const;

export const downloadPool = [
  physical(downloadCardIds.bolt1, {
    ...catalog.bolt,
    oracleId: downloadOracle.bolt,
  }),
  physical(downloadCardIds.bolt2, {
    ...catalog.bolt,
    oracleId: downloadOracle.bolt,
  }),
  physical(downloadCardIds.birds, {
    ...catalog.birds,
    oracleId: downloadOracle.birds,
  }),
  physical(downloadCardIds.sol, {
    ...catalog.sol,
    oracleId: downloadOracle.sol,
  }),
  {
    cardId: downloadCardIds.opt,
    oracleId: downloadOracle.opt,
    nameEn: "Opt",
    nameJa: null,
  },
  {
    cardId: downloadCardIds.delver,
    oracleId: downloadOracle.delver,
    nameEn: "Delver of Secrets // Insectile Aberration",
    nameJa: "秘密を掘り下げる者 // 昆虫の変異体",
  },
];

export const downloadPoolArt: PoolCardArt[] = [
  {
    oracleId: downloadOracle.bolt,
    imageNormal:
      "https://cards.scryfall.io/normal/front/7/6/7673784e-db4b-43a1-8d55-1bb9fc1e284f.jpg",
    imageNormalBack: null,
  },
  {
    oracleId: downloadOracle.birds,
    imageNormal:
      "https://cards.scryfall.io/normal/front/4/9/492c2f9a-51e7-4e0f-9899-23bf43ea988b.jpg",
    imageNormalBack: null,
  },
  {
    oracleId: downloadOracle.sol,
    imageNormal:
      "https://cards.scryfall.io/normal/front/f/c/fc817e07-c1f3-469f-9cf7-0945dea7400f.jpg",
    imageNormalBack: null,
  },
  {
    oracleId: downloadOracle.opt,
    imageNormal:
      "https://cards.scryfall.io/normal/front/b/b/bbc99a51-1501-4525-a3cc-f48249b64bed.jpg",
    imageNormalBack: null,
  },
  {
    oracleId: downloadOracle.delver,
    imageNormal:
      "https://cards.scryfall.io/normal/front/6/9/6904ea20-e504-47da-95a0-08739fdde260.jpg",
    imageNormalBack:
      "https://cards.scryfall.io/normal/back/6/9/6904ea20-e504-47da-95a0-08739fdde260.jpg",
  },
];

export const poolArtError = poolArtLoadError;

const boltImage =
  "https://cards.scryfall.io/normal/front/7/6/7673784e-db4b-43a1-8d55-1bb9fc1e284f.jpg";
const delverFront =
  "https://cards.scryfall.io/normal/front/6/9/6904ea20-e504-47da-95a0-08739fdde260.jpg";
const delverBack =
  "https://cards.scryfall.io/normal/back/6/9/6904ea20-e504-47da-95a0-08739fdde260.jpg";

function openDetail(
  cardId: string,
  status: OpenCardDetail["status"],
  detail: CardDetail | null,
): OpenCardDetail {
  return { cardId, status, detail };
}

export const boltDetailReady = openDetail(cardIds.bolt, "ready", {
  oracleId: oracle.bolt,
  nameEn: catalog.bolt.nameEn,
  nameJa: catalog.bolt.nameJa,
  typeLine: "Instant",
  manaCost: "{R}",
  colors: ["R"],
  rarity: "common",
  setCode: "clu",
  setName: "Ravnica: Clue Edition",
  releasedAt: "2024-02-23",
  imageNormal: boltImage,
  imageNormalBack: null,
});

export const boltDetailLoading = openDetail(cardIds.bolt, "loading", null);
export const boltDetailError = openDetail(cardIds.bolt, "error", null);
export const boltDetailMissing = openDetail(cardIds.bolt, "missing", null);

export const delverDetailReady = openDetail(cardIds.fable, "ready", {
  oracleId: oracle.fable,
  nameEn: "Delver of Secrets // Insectile Aberration",
  nameJa: "秘密を掘り下げる者 // 昆虫の変異体",
  typeLine: "Creature — Human Wizard // Creature — Human Insect",
  manaCost: "{U}",
  colors: ["U"],
  rarity: "common",
  setCode: "isd",
  setName: "Innistrad",
  releasedAt: "2011-09-30",
  imageNormal: delverFront,
  imageNormalBack: delverBack,
});

export function doubleFaceHand(): PhysicalCard[] {
  return [
    physical(cardIds.bolt, catalog.bolt),
    physical(cardIds.fable, {
      ...catalog.fable,
      nameEn: "Delver of Secrets // Insectile Aberration",
      nameJa: "秘密を掘り下げる者 // 昆虫の変異体",
    }),
    physical(cardIds.counter, catalog.counter),
  ];
}

export function hand(): PhysicalCard[] {
  return [
    physical(cardIds.bolt, catalog.bolt),
    physical(cardIds.hand2, catalog.counter),
    physical(cardIds.hand3, catalog.birds),
    physical(cardIds.sol, catalog.sol),
  ];
}

export const selectedCardId = cardIds.counter;

export function blankConnection(): RoomConnectionState {
  return {
    presence: "connecting",
    room: null,
    actionError: "",
    stopped: false,
    kicked: false,
    pendingName: null,
    nameInput: "",
  };
}

export function joined(scene: Scene): RoomConnectionState {
  const self = scene.room.participants.find(
    (participant) => participant.participantId === scene.participantId,
  );
  return {
    presence: "in_room",
    room: scene.room,
    actionError: "",
    stopped: false,
    kicked: false,
    pendingName: null,
    nameInput: self?.displayName ?? "",
  };
}

export function roomProps(
  state: RoomConnectionState,
  participantId: string,
  copied = false,
): RoomScreenProps {
  return {
    presence: state.presence,
    shareUrl,
    copied,
    nameInput: state.nameInput,
    room: state.room,
    participantId,
    actionError: state.actionError,
  };
}

export function afterServer(
  state: RoomConnectionState,
  code: RoomErrorCode,
  participantId: string,
) {
  return applyRoomServerEvent(state, { type: "error", code }, participantId);
}

export function afterClose(state: RoomConnectionState, code: number) {
  return applyRoomSocketClose(state, code).state;
}

export { pack };
