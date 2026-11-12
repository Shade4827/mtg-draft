<script setup lang="ts">
import type { CardSearchResponse, CardSummary } from "#shared/cards";
import type { DraftPublicView, PhysicalCard, YourDraftView } from "#shared/draft-room";

const props = defineProps<{
  draft: DraftPublicView;
  you: YourDraftView;
  isHost: boolean;
}>();

const emit = defineEmits<{
  command: [
    command:
      | { type: "set_mode"; mode: "self" | "host" }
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

const directionText = computed(() => {
  if (props.draft.direction === "ccw") {
    return `${props.draft.round} 巡目のパスは反時計回りです。席 1→2→3→4 で、円の中心を向いたときの左へ渡します。`;
  }
  return `${props.draft.round} 巡目のパスは時計回りです。席 1→4→3→2 で、円の中心を向いたときの右へ渡します。`;
});

const isFirstPack = computed(() => {
  const first = props.you.packs[0];
  if (!first) return true;
  return editingPackId.value === first.packId;
});

const needsConfirm = computed(() => {
  if (editor.value.length === 0) return false;
  if (props.draft.confirmedCount == null) return true;
  return (
    isFirstPack.value &&
    editingPackId.value === props.you.countSourcePackId &&
    editor.value.length !== props.draft.confirmedCount
  );
});

const composerWarning = computed(() => {
  if (props.draft.confirmedCount == null || editor.value.length === 0) return "";
  if (isFirstPack.value && props.draft.confirmedCount == null) return "";
  const parts: string[] = [];
  if (!isFirstPack.value && editor.value.length !== props.draft.confirmedCount) {
    parts.push(`確認した ${props.draft.confirmedCount} 枚と違います。このまま登録できます。`);
  }
  if (
    props.you.firstPackCount != null &&
    !isFirstPack.value &&
    editor.value.length !== props.you.firstPackCount
  ) {
    parts.push(`最初のパックは ${props.you.firstPackCount} 枚です。`);
  }
  return parts.join("");
});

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
  if (needsConfirm.value && !confirmCount.value) return;
  pendingSave.value = true;
  emit("command", {
    type: "save_pack",
    packId: editingPackId.value ?? undefined,
    cards: editor.value,
    confirmCount: confirmCount.value,
  });
}

function cardLabel(card: PhysicalCard): string {
  return card.nameJa ? `${card.nameJa}（${card.nameEn}）` : card.nameEn;
}

function warningText(code: string): string {
  if (code === "confirmed_count") return "確認した枚数と違います";
  if (code === "first_pack") return "最初のパックの枚数と違います";
  return code;
}
</script>

<template>
  <section class="board">
    <p class="hint">{{ directionText }}</p>

    <div v-if="draft.step === 'choose_mode'">
      <p class="hint">
        ホストの開始では席順だけ決まります。この巡のカードを選ぶのは、4人分のパックがそろってからです。
      </p>
      <div v-if="isHost" class="actions">
        <button type="button" @click="emit('command', { type: 'set_mode', mode: 'self' })">
          各自が自分のパックを登録する
        </button>
        <button type="button" @click="emit('command', { type: 'set_mode', mode: 'host' })">
          ホストが4人分を登録して配る
        </button>
      </div>
      <p v-else class="hint">ホストが、この巡の登録方法を選ぶまで待っています。</p>
    </div>

    <div v-else-if="draft.step === 'register'">
      <p v-if="draft.confirmedCount != null" class="hint">
        この巡の確認済み枚数は {{ draft.confirmedCount }} 枚です。
      </p>
      <ul v-if="you.packs.length > 0">
        <li v-for="(pack, index) in you.packs" :key="pack.packId">
          <span>パック {{ index + 1 }}（{{ pack.cards.length }} 枚）</span>
          <span v-for="warning in pack.warnings" :key="warning" class="tag">{{
            warningText(warning)
          }}</span>
          <button type="button" @click="editPack(pack.packId)">編集</button>
          <ul>
            <li v-for="item in pack.cards" :key="item.cardId">{{ cardLabel(item) }}</li>
          </ul>
        </li>
      </ul>
      <p v-if="draft.mode === 'host' && !isHost" class="hint">
        ホストが {{ draft.registeredPackCount }} / 4 パックを登録しています。
      </p>
      <p v-else-if="!you.canRegister" class="hint">
        自分のパックは登録済みです。ほかの人を待っています。
      </p>
      <form v-else class="editor" @submit.prevent="savePack">
        <label for="pack-query">カード名</label>
        <input
          id="pack-query"
          v-model="query"
          type="search"
          autocomplete="off"
          placeholder="英語・日本語の一部"
        />
        <p v-if="searching" class="hint">検索しています…</p>
        <p v-else-if="searchError" class="hint">{{ searchError }}</p>
        <ul v-if="results.length > 0">
          <li v-for="result in results" :key="result.oracleId">
            <span>{{
              result.nameJa ? `${result.nameJa}（${result.nameEn}）` : result.nameEn
            }}</span>
            <button type="button" @click="addCard(result)">追加</button>
          </li>
        </ul>
        <p class="hint">
          いま {{ editor.length }} 枚です。同じカードを複数回追加すると、別の実物として登録します。
        </p>
        <ul>
          <li v-for="item in editor" :key="item.cardId">
            <span>{{ cardLabel(item) }}</span>
            <button type="button" @click="removeCard(item.cardId)">外す</button>
          </li>
        </ul>
        <label v-if="needsConfirm" class="check">
          <input v-model="confirmCount" type="checkbox" />
          {{ editor.length }} 枚でよい
        </label>
        <p v-if="draft.mode === 'self' && you.packs.length > 0 && !editingPackId" class="hint">
          もう一度登録すると、今のパックをこの内容に差し替えます。
        </p>
        <p v-if="composerWarning" class="hint">{{ composerWarning }}</p>
        <button type="submit" :disabled="editor.length === 0 || (needsConfirm && !confirmCount)">
          {{ editingPackId ? "登録を更新する" : "このパックを登録する" }}
        </button>
      </form>
    </div>

    <div v-else-if="draft.step === 'pick'">
      <p class="hint">
        カードを選んで確定します。確定したピックは取り消せません。確定する前は、別のカードを選べます。
      </p>
      <p class="hint">あなたに溜まっているパック: {{ you.queueCount }} 個</p>
      <p v-if="you.hand.length === 0 && you.queueCount === 0" class="hint">
        手元にパックがありません。確定すると、届くまで受け取り待ちになります。
      </p>
      <p v-else-if="you.hand.length === 0" class="hint">
        受け取り待ちです。パックが届いたら、ここに出ます。
      </p>
      <ul v-else>
        <li v-for="item in you.hand" :key="item.cardId">
          <button
            type="button"
            :class="{ selected: item.cardId === you.selectedCardId }"
            :aria-pressed="item.cardId === you.selectedCardId"
            @click="emit('command', { type: 'select_card', cardId: item.cardId })"
          >
            {{ cardLabel(item) }}
          </button>
        </li>
      </ul>
      <button
        type="button"
        :disabled="you.hand.length > 0 && you.selectedCardId == null"
        @click="emit('command', { type: 'confirm_pick' })"
      >
        確定
      </button>
    </div>

    <div v-else>
      <p class="hint">3 巡のピックが終わりました。ほかの人のピックは見えません。</p>
    </div>

    <div v-if="you.pool.length > 0">
      <h3>あなたのピック</h3>
      <ul>
        <li v-for="item in you.pool" :key="item.cardId">{{ cardLabel(item) }}</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.board,
.hint,
.actions,
.editor,
ul {
  max-width: 40rem;
}

.hint,
button,
label,
h3 {
  font-family: ui-sans-serif, system-ui, sans-serif;
}

h3 {
  margin: 1.5rem 0 0.4rem;
  font-size: 1.05rem;
}

.hint {
  margin: 0.8rem 0 0;
  color: #4a433a;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}

label {
  display: block;
  margin: 1rem 0 0.4rem;
  font-size: 0.85rem;
  color: #4a433a;
}

.check {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}

input[type="search"] {
  box-sizing: border-box;
  width: 100%;
  padding: 0.7rem 0.8rem;
  border: 1px solid #c9bfb0;
  border-radius: 0.4rem;
  font: inherit;
  color: inherit;
  background: #fffdf8;
}

button {
  margin-top: 0.75rem;
  padding: 0.45rem 0.75rem;
  border: 1px solid #1c1915;
  border-radius: 0.4rem;
  font-size: 0.9rem;
  color: #f4f0e6;
  background: #1c1915;
}

button:disabled {
  border-color: #c9bfb0;
  color: #6b6256;
  background: #e7e0d4;
}

button.selected {
  outline: 3px solid #8a5a12;
}

ul {
  margin: 0.8rem 0 0;
  padding: 0;
  list-style: none;
}

li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.75rem;
  align-items: center;
  padding: 0.45rem 0;
  border-top: 1px solid #e0d8cb;
}

li button {
  margin-top: 0;
  margin-left: auto;
}

.tag {
  font-size: 0.8rem;
  color: #8a5a12;
}
</style>
