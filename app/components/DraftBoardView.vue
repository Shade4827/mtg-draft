<script setup lang="ts">
import { computed } from "vue";
import type { CardSummary } from "#shared/cards";
import {
  cardLabel,
  composerWarning,
  directionText,
  needsConfirm,
  warningText,
  type DraftBoardViewProps,
} from "../display/draft-board-display";

const props = defineProps<DraftBoardViewProps>();

const emit = defineEmits<{
  "update:query": [value: string];
  "update:confirmCount": [value: boolean];
  add: [card: CardSummary];
  remove: [cardId: string];
  edit: [packId: string];
  save: [];
  command: [command: { type: "select_card"; cardId: string } | { type: "confirm_pick" }];
}>();

const form = computed(() => ({
  draft: props.draft,
  you: props.you,
  editor: props.editor,
  editingPackId: props.editingPackId,
}));
const heading = computed(() => directionText(props.draft));
const confirm = computed(() => needsConfirm(form.value));
const warning = computed(() => composerWarning(form.value));

function textValue(event: Event): string {
  return event.target instanceof HTMLInputElement ? event.target.value : "";
}

function checkedValue(event: Event): boolean {
  return event.target instanceof HTMLInputElement ? event.target.checked : false;
}

function resultLabel(card: CardSummary): string {
  return card.nameJa ? `${card.nameJa}（${card.nameEn}）` : card.nameEn;
}
</script>

<template>
  <section class="board">
    <p class="hint">{{ heading }}</p>
    <p v-if="draft.step === 'register' || draft.step === 'pick'" class="hint">
      {{
        draft.mode === "host"
          ? "このドラフトは、ホストが4人分のパックを登録します。方法は開始のときに決まり、3巡とも変わりません。"
          : "このドラフトは、各自が自分のパックを登録します。方法は開始のときに決まり、3巡とも変わりません。"
      }}
    </p>

    <div v-if="draft.step === 'register'">
      <p v-if="draft.confirmedCount != null" class="hint">
        この巡の確認済み枚数は {{ draft.confirmedCount }} 枚です。
      </p>
      <ul v-if="you.packs.length > 0">
        <li v-for="(pack, index) in you.packs" :key="pack.packId">
          <span>パック {{ index + 1 }}（{{ pack.cards.length }} 枚）</span>
          <span v-for="item in pack.warnings" :key="item" class="tag">{{ warningText(item) }}</span>
          <button type="button" @click="emit('edit', pack.packId)">編集</button>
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
      <form v-else class="editor" @submit.prevent="emit('save')">
        <label for="pack-query">カード名</label>
        <input
          id="pack-query"
          :value="query"
          type="search"
          autocomplete="off"
          placeholder="英語・日本語の一部"
          @input="emit('update:query', textValue($event))"
        />
        <p v-if="searching" class="hint">検索しています…</p>
        <p v-else-if="searchError" class="hint">{{ searchError }}</p>
        <ul v-if="results.length > 0">
          <li v-for="result in results" :key="result.oracleId">
            <span>{{ resultLabel(result) }}</span>
            <button type="button" @click="emit('add', result)">追加</button>
          </li>
        </ul>
        <p class="hint">
          いま {{ editor.length }} 枚です。同じカードを複数回追加すると、別の実物として登録します。
        </p>
        <ul>
          <li v-for="item in editor" :key="item.cardId">
            <span>{{ cardLabel(item) }}</span>
            <button type="button" @click="emit('remove', item.cardId)">外す</button>
          </li>
        </ul>
        <label v-if="confirm" class="check">
          <input
            :checked="confirmCount"
            type="checkbox"
            @change="emit('update:confirmCount', checkedValue($event))"
          />
          {{ editor.length }} 枚でよい
        </label>
        <p v-if="draft.mode === 'self' && you.packs.length > 0 && !editingPackId" class="hint">
          もう一度登録すると、今のパックをこの内容に差し替えます。
        </p>
        <p v-if="warning" class="hint">{{ warning }}</p>
        <button type="submit" :disabled="editor.length === 0 || (confirm && !confirmCount)">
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
