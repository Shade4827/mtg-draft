<script setup lang="ts">
import type { CardSearchResponse, CardSummary } from "#shared/cards";
import type { DraftPublicView, PhysicalCard, YourDraftView } from "#shared/draft-room";
import { needsConfirm } from "../display/draft-board-display";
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

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;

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
});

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
    @update:query="query = $event"
    @update:confirm-count="confirmCount = $event"
    @add="addCard"
    @remove="removeCard"
    @edit="editPack"
    @save="savePack"
    @command="emit('command', $event)"
  />
</template>
