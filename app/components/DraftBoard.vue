<script setup lang="ts">
import type {
  CardSearchResponse,
  CardSummary,
  DeckListLookupResponse,
  PoolArtResponse,
} from "#shared/cards";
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
  type MatchedDeckEntry,
  type PoolCardArt,
} from "#shared/deck-list";
import type { DraftPublicView, PhysicalCard, YourDraftView } from "#shared/draft-room";
import { composerWarning, needsConfirm } from "../display/draft-board-display";
import DraftBoardView from "./DraftBoardView.vue";

const props = defineProps<{
  draft: DraftPublicView;
  you: YourDraftView;
  isHost: boolean;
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
const confirmCount = ref(false);
const pendingSave = ref(false);
const deckListText = ref("");
const deckListBusy = ref(false);
const deckListError = ref("");
const deckList = ref<ReturnType<typeof deckListPreview> | null>(null);
const matchedEntries = ref<MatchedDeckEntry[]>([]);
const poolArt = ref<PoolCardArt[]>([]);
const poolArtBusy = ref(false);
const poolArtError = ref("");

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;
let lookupAbort: AbortController | undefined;
let lookupSeq = 0;
let artAbort: AbortController | undefined;
let artSeq = 0;

watch(
  () => props.you.packs,
  () => {
    if (!pendingSave.value) return;
    pendingSave.value = false;
    editor.value = [];
    editingPackId.value = null;
    confirmCount.value = false;
  },
);

watch(deckListText, () => {
  lookupSeq += 1;
  lookupAbort?.abort();
  deckList.value = null;
  deckListError.value = "";
  matchedEntries.value = [];
  deckListBusy.value = false;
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
    poolArtError.value =
      "カード画像を読み込めません。ローカルではカードデータの取り込みが必要です。テキストはそのまま保存できます。";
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
    searchError.value = "カード検索が使えません。ローカルではカードデータの取り込みが必要です。";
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
  confirmCount.value = false;
}

function removeCard(cardId: string): void {
  editor.value = editor.value.filter((item) => item.cardId !== cardId);
  confirmCount.value = false;
}

function editPack(packId: string): void {
  const pack = props.you.packs.find((item) => item.packId === packId);
  if (!pack) return;
  editingPackId.value = pack.packId;
  editor.value = pack.cards.map((item) => ({ ...item }));
  confirmCount.value = false;
  pendingSave.value = false;
}

async function resolveList(): Promise<void> {
  const current = (lookupSeq += 1);
  lookupAbort?.abort();
  lookupAbort = undefined;
  deckListError.value = "";
  const parsed = parseDeckList(deckListText.value);
  if (parsed.tooLong || parsed.entries.length === 0) {
    matchedEntries.value = [];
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
      body: { names: deckListLookupNames(parsed.entries) },
      signal: currentAbort.signal,
    });
    if (current !== lookupSeq) return;
    const resolved = resolveDeckList(parsed.entries, response.cards);
    matchedEntries.value = resolved.matched;
    deckList.value = deckListPreview({
      parsed,
      resolved,
      warning: ruleWarning(resolved.matchedCount),
    });
  } catch {
    if (current !== lookupSeq) return;
    deckListError.value =
      "カードデータの照合に失敗しました。ローカルではカードデータの取り込みが必要です。";
    deckList.value = null;
    matchedEntries.value = [];
  } finally {
    if (current === lookupSeq) deckListBusy.value = false;
  }
}

function applyDeckList(): void {
  const preview = deckList.value;
  const matched = matchedEntries.value;
  if (!preview || preview.violation || matched.length === 0) return;
  const cards = expandDeckList(matched).map((card) => ({
    cardId: crypto.randomUUID(),
    oracleId: card.oracleId,
    nameEn: card.nameEn,
    nameJa: card.nameJa,
  }));
  if (cards.length === 0 || cards.length > DECK_LIST_MAX_CARDS) return;
  editor.value = cards;
  confirmCount.value = false;
  deckList.value = null;
  matchedEntries.value = [];
}

function ruleWarning(matchedCount: number): string {
  if (matchedCount === 0) return "";
  const blank: PhysicalCard = {
    cardId: "00000000-0000-4000-8000-000000000000",
    oracleId: "00000000-0000-4000-8000-000000000000",
    nameEn: "card",
    nameJa: null,
  };
  return composerWarning({
    draft: props.draft,
    you: props.you,
    editor: Array.from({ length: matchedCount }, () => blank),
    editingPackId: editingPackId.value,
  });
}

function savePack(): void {
  if (editor.value.length === 0) return;
  if (
    needsConfirm({
      draft: props.draft,
      you: props.you,
      editor: editor.value,
      editingPackId: editingPackId.value,
    }) &&
    !confirmCount.value
  ) {
    return;
  }
  pendingSave.value = true;
  emit("command", {
    type: "save_pack",
    packId: editingPackId.value ?? undefined,
    cards: editor.value,
    confirmCount: confirmCount.value,
  });
}
</script>

<template>
  <DraftBoardView
    :draft="draft"
    :you="you"
    :is-host="isHost"
    :query="query"
    :results="results"
    :searching="searching"
    :search-error="searchError"
    :editor="editor"
    :editing-pack-id="editingPackId"
    :confirm-count="confirmCount"
    :deck-list-text="deckListText"
    :deck-list-busy="deckListBusy"
    :deck-list-error="deckListError"
    :deck-list="deckList"
    pool-language="ja"
    :pool-art="poolArt"
    :pool-art-busy="poolArtBusy"
    :pool-art-error="poolArtError"
    @update:query="query = $event"
    @update:confirm-count="confirmCount = $event"
    @update:deck-list-text="deckListText = $event"
    @add="addCard"
    @remove="removeCard"
    @edit="editPack"
    @save="savePack"
    @resolve-deck-list="void resolveList()"
    @apply-deck-list="applyDeckList"
    @command="emit('command', $event)"
  />
</template>
