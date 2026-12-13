<script setup lang="ts">
import type {
  CardDetail,
  CardDetailResponse,
  CardSearchResponse,
  CardSummary,
  DeckListLookupResponse,
  PoolArtResponse,
} from "#shared/cards";
import { CARD_DETAIL_MAX_IDS } from "#shared/card-detail-query";
import {
  DECK_LIST_MAX_CARDS,
  DECK_LIST_MAX_LOOKUP,
  deckListLookupNames,
  deckListPreview,
  emptyResolvedDeckList,
  expandDeckList,
  isPoolOracleId,
  parseDeckList,
  resolveDeckList,
  type DeckListPreviewLine,
  type PoolCardArt,
} from "#shared/deck-list";
import type { DraftPublicView, PhysicalCard, YourDraftView } from "#shared/draft-room";
import { detailCacheUpdates, detailRequestIds, type OpenCardDetail } from "../display/card-detail";
import {
  cardSearchError,
  deckListLookupError,
  poolArtLoadError,
} from "../display/draft-board-display";
import DraftBoardView from "./DraftBoardView.vue";

const props = defineProps<{
  draft: DraftPublicView;
  you: YourDraftView;
  isHost: boolean;
  playerCount: number;
}>();

const emit = defineEmits<{
  command: [
    command:
      | { type: "save_pack"; packId?: string; cards: PhysicalCard[]; confirmCount: boolean }
      | { type: "select_card"; cardId: string }
      | { type: "confirm_pick" },
  ];
}>();

const query = ref("");
const results = ref<CardSummary[]>([]);
const searching = ref(false);
const searchError = ref("");
const editor = ref<PhysicalCard[]>([]);
const editingPackId = ref<string | null>(null);
const pendingSave = ref(false);
const deckListText = ref("");
const deckListBusy = ref(false);
const deckListError = ref("");
const deckList = ref<ReturnType<typeof deckListPreview> | null>(null);
const importFailures = ref<DeckListPreviewLine[]>([]);
const listOpen = ref(false);
const poolArt = ref<PoolCardArt[]>([]);
const poolArtBusy = ref(false);
const poolArtError = ref("");
// 同じ oracle_id の結果は、この画面を開いている間は取り直さない。
const detailCache = new Map<string, CardDetail | null>();
const cardDetail = ref<OpenCardDetail | null>(null);

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;
let lookupAbort: AbortController | undefined;
let lookupSeq = 0;
let artAbort: AbortController | undefined;
let artSeq = 0;
let detailAbort: AbortController | undefined;
let detailSeq = 0;
let detailInflight = new Set<string>();

watch(
  () => props.you.packs,
  () => {
    if (!pendingSave.value) return;
    pendingSave.value = false;
    editor.value = [];
    editingPackId.value = null;
    importFailures.value = [];
  },
);

watch(deckListText, () => {
  lookupSeq += 1;
  lookupAbort?.abort();
  deckList.value = null;
  deckListError.value = "";
  deckListBusy.value = false;
  importFailures.value = [];
});

watch(
  () => (props.draft.step === "complete" ? uniqueOracleIds(props.you.pool).join("\n") : ""),
  (key) => {
    const seq = (artSeq += 1);
    artAbort?.abort();
    artAbort = undefined;
    poolArt.value = [];
    poolArtError.value = "";
    if (!key) {
      poolArtBusy.value = false;
      return;
    }
    void loadPoolArt(
      seq,
      key.split("\n").filter((id) => id.length > 0),
    );
  },
  { immediate: true },
);

watch(
  () => props.you.hand.map((card) => card.cardId).join("\n"),
  () => {
    const open = cardDetail.value;
    if (!open) return;
    if (!props.you.hand.some((card) => card.cardId === open.cardId)) cardDetail.value = null;
  },
);

watch(query, (value) => {
  if (timer) clearTimeout(timer);
  controller?.abort();
  if (value.trim().length < 2) {
    results.value = [];
    searching.value = false;
    searchError.value = "";
    return;
  }
  timer = setTimeout(() => {
    void runSearch(value);
  }, 300);
});

onUnmounted(() => {
  if (timer) clearTimeout(timer);
  controller?.abort();
  lookupAbort?.abort();
  artAbort?.abort();
  detailSeq += 1;
  detailAbort?.abort();
});

async function loadPoolArt(seq: number, oracleIds: string[]): Promise<void> {
  const current = new AbortController();
  artAbort = current;
  poolArtBusy.value = true;
  const cards: PoolCardArt[] = [];
  try {
    for (let index = 0; index < oracleIds.length; index += DECK_LIST_MAX_LOOKUP) {
      const response = await $fetch<PoolArtResponse>("/api/cards/pool-art", {
        method: "POST",
        body: { oracleIds: oracleIds.slice(index, index + DECK_LIST_MAX_LOOKUP) },
        signal: current.signal,
      });
      if (seq !== artSeq) return;
      cards.push(...response.cards);
    }
    if (seq !== artSeq) return;
    poolArt.value = cards;
  } catch {
    if (seq !== artSeq) return;
    poolArtError.value = poolArtLoadError;
    poolArt.value = [];
  } finally {
    if (seq === artSeq) poolArtBusy.value = false;
  }
}

function uniqueOracleIds(cards: readonly { oracleId: string }[]): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const card of cards) {
    if (!isPoolOracleId(card.oracleId) || seen.has(card.oracleId)) continue;
    seen.add(card.oracleId);
    ids.push(card.oracleId);
  }
  return ids;
}

async function runSearch(value: string): Promise<void> {
  controller?.abort();
  const current = new AbortController();
  controller = current;
  searching.value = true;
  searchError.value = "";
  try {
    const response = await $fetch<CardSearchResponse>("/api/cards/search", {
      query: { q: value },
      signal: current.signal,
    });
    if (controller !== current) return;
    results.value = response.cards;
  } catch {
    if (controller !== current) return;
    searchError.value = cardSearchError;
    results.value = [];
  } finally {
    if (controller === current) searching.value = false;
  }
}

function addCard(card: CardSummary): void {
  editor.value = [
    ...editor.value,
    {
      cardId: crypto.randomUUID(),
      oracleId: card.oracleId,
      nameEn: card.nameEn,
      nameJa: card.nameJa,
    },
  ];
}

function removeCard(cardId: string): void {
  editor.value = editor.value.filter((item) => item.cardId !== cardId);
}

function editPack(packId: string): void {
  const pack = props.you.packs.find((item) => item.packId === packId);
  if (!pack) return;
  editingPackId.value = pack.packId;
  editor.value = pack.cards.map((item) => ({ ...item }));
  pendingSave.value = false;
}

async function resolveList(): Promise<void> {
  const current = (lookupSeq += 1);
  lookupAbort?.abort();
  lookupAbort = undefined;
  deckListError.value = "";
  const parsed = parseDeckList(deckListText.value);
  const names = deckListLookupNames(parsed.entries);
  if (parsed.tooLong || parsed.entries.length === 0 || names.length > DECK_LIST_MAX_LOOKUP) {
    deckListBusy.value = false;
    deckList.value = deckListPreview({
      parsed,
      resolved: emptyResolvedDeckList(),
      warning: "",
    });
    return;
  }

  const currentAbort = new AbortController();
  lookupAbort = currentAbort;
  deckListBusy.value = true;
  try {
    const response = await $fetch<DeckListLookupResponse>("/api/cards/deck-list", {
      method: "POST",
      body: { names },
      signal: currentAbort.signal,
    });
    if (current !== lookupSeq) return;
    const resolved = resolveDeckList(parsed.entries, response.cards);
    const preview = deckListPreview({ parsed, resolved, warning: "" });
    if (preview.violation || resolved.matchedCount === 0) {
      deckList.value = preview;
      return;
    }
    const cards = expandDeckList(resolved.matched).map((card) => ({
      cardId: crypto.randomUUID(),
      oracleId: card.oracleId,
      nameEn: card.nameEn,
      nameJa: card.nameJa,
    }));
    if (cards.length === 0 || cards.length > DECK_LIST_MAX_CARDS) {
      deckList.value = preview;
      return;
    }
    editor.value = cards;
    importFailures.value = preview.lines.filter((line) => line.status === "failed");
    deckList.value = null;
    listOpen.value = false;
  } catch {
    if (current !== lookupSeq) return;
    deckListError.value = deckListLookupError;
    deckList.value = null;
  } finally {
    if (current === lookupSeq) deckListBusy.value = false;
  }
}

function openCardDetail(cardId: string): void {
  const card = props.you.hand.find((item) => item.cardId === cardId);
  if (!card) return;
  if (!isPoolOracleId(card.oracleId)) {
    cardDetail.value = { cardId, status: "missing", detail: null };
    return;
  }
  if (detailCache.has(card.oracleId)) {
    cardDetail.value = detailFromCache(cardId, detailCache.get(card.oracleId) ?? null);
    return;
  }
  cardDetail.value = { cardId, status: "loading", detail: null };
  if (detailInflight.has(card.oracleId)) return;
  const ids = detailRequestIds(
    props.you.hand.map((item) => item.oracleId),
    card.oracleId,
    new Set(detailCache.keys()),
    CARD_DETAIL_MAX_IDS,
  );
  if (ids.length === 0) {
    cardDetail.value = { cardId, status: "missing", detail: null };
    return;
  }
  void loadCardDetails(ids);
}

function closeCardDetail(): void {
  cardDetail.value = null;
}

function detailFromCache(cardId: string, stored: CardDetail | null): OpenCardDetail {
  if (stored) return { cardId, status: "ready", detail: stored };
  return { cardId, status: "missing", detail: null };
}

async function loadCardDetails(ids: string[]): Promise<void> {
  const seq = (detailSeq += 1);
  detailAbort?.abort();
  const current = new AbortController();
  detailAbort = current;
  detailInflight = new Set(ids);
  try {
    const response = await $fetch<CardDetailResponse>("/api/cards/detail", {
      method: "POST",
      body: { oracleIds: ids },
      signal: current.signal,
    });
    if (seq !== detailSeq) return;
    if (!response || !Array.isArray(response.cards)) throw new Error("invalid_response");
    for (const update of detailCacheUpdates(ids, response.cards)) {
      detailCache.set(update.oracleId, update.card);
    }
    publishOpenDetail();
  } catch (error) {
    if (seq !== detailSeq || isAbort(error)) return;
    const open = cardDetail.value;
    if (!open || open.status !== "loading") return;
    const waiting = props.you.hand.find((item) => item.cardId === open.cardId);
    if (!waiting || !ids.includes(waiting.oracleId)) return;
    cardDetail.value = { cardId: open.cardId, status: "error", detail: null };
  } finally {
    if (seq === detailSeq) detailInflight = new Set();
  }
}

function publishOpenDetail(): void {
  const open = cardDetail.value;
  if (!open || open.status !== "loading") return;
  const card = props.you.hand.find((item) => item.cardId === open.cardId);
  if (!card || !detailCache.has(card.oracleId)) return;
  cardDetail.value = detailFromCache(open.cardId, detailCache.get(card.oracleId) ?? null);
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function savePack(): void {
  if (editor.value.length === 0) return;
  pendingSave.value = true;
  emit("command", {
    type: "save_pack",
    packId: editingPackId.value ?? undefined,
    cards: editor.value,
    confirmCount: true,
  });
}
</script>

<template>
  <DraftBoardView
    :draft="draft"
    :you="you"
    :is-host="isHost"
    :player-count="playerCount"
    :query="query"
    :results="results"
    :searching="searching"
    :search-error="searchError"
    :editor="editor"
    :editing-pack-id="editingPackId"
    :deck-list-text="deckListText"
    :list-open="listOpen"
    :deck-list-busy="deckListBusy"
    :deck-list-error="deckListError"
    :deck-list="deckList"
    :import-failures="importFailures"
    pool-language="ja"
    :pool-art="poolArt"
    :pool-art-busy="poolArtBusy"
    :pool-art-error="poolArtError"
    :card-detail="cardDetail"
    @update:query="query = $event"
    @update:deck-list-text="deckListText = $event"
    @update:list-open="listOpen = $event"
    @add="addCard"
    @remove="removeCard"
    @edit="editPack"
    @save="savePack"
    @resolve-deck-list="void resolveList()"
    @command="emit('command', $event)"
    @open-detail="openCardDetail"
    @close-detail="closeCardDetail"
  />
</template>
