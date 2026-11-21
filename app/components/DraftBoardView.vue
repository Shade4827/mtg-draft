<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { CardSummary } from "#shared/cards";
import {
  formatDeckList,
  formatPoolHtml,
  trustedScryfallImageUrl,
  type DeckListLanguage,
} from "#shared/deck-list";
import {
  cardLabel,
  composerWarning,
  roundLabel,
  needsConfirm,
  registerModeText,
  warningText,
  type DraftBoardViewProps,
} from "../display/draft-board-display";
import AppIcon from "./AppIcon.vue";

const props = defineProps<DraftBoardViewProps>();

const emit = defineEmits<{
  "update:query": [value: string];
  "update:confirmCount": [value: boolean];
  "update:deckListText": [value: string];
  add: [card: CardSummary];
  remove: [cardId: string];
  edit: [packId: string];
  save: [];
  resolveDeckList: [];
  applyDeckList: [];
  command: [command: { type: "select_card"; cardId: string } | { type: "confirm_pick" }];
}>();

const form = computed(() => ({
  draft: props.draft,
  you: props.you,
  editor: props.editor,
  editingPackId: props.editingPackId,
}));
const heading = computed(() => roundLabel(props.draft));
const confirm = computed(() => needsConfirm(form.value));
const warning = computed(() => composerWarning(form.value));
const language = ref<DeckListLanguage>(props.poolLanguage);
const poolGroups = computed(() => {
  const groups: {
    key: string;
    label: string;
    count: number;
    front: string | null;
    back: string | null;
  }[] = [];
  for (const card of props.you.pool) {
    const found = groups.find((group) => group.key === card.oracleId);
    if (found) {
      found.count += 1;
      continue;
    }
    const art = props.poolArt.find((item) => item.oracleId === card.oracleId);
    groups.push({
      key: card.oracleId,
      label: cardLabel(card),
      count: 1,
      front: trustedScryfallImageUrl(art?.imageNormal),
      back: trustedScryfallImageUrl(art?.imageNormalBack),
    });
  }
  return groups;
});

watch(
  () => props.poolLanguage,
  (value) => {
    language.value = value;
  },
);

function textValue(event: Event): string {
  return event.target instanceof HTMLInputElement ? event.target.value : "";
}

function areaValue(event: Event): string {
  return event.target instanceof HTMLTextAreaElement ? event.target.value : "";
}

function checkedValue(event: Event): boolean {
  return event.target instanceof HTMLInputElement ? event.target.checked : false;
}

function resultLabel(card: CardSummary): string {
  return card.nameJa ? `${card.nameJa}（${card.nameEn}）` : card.nameEn;
}

function saveText(): void {
  const text = formatDeckList(props.you.pool, language.value);
  saveFile(
    `draft-pool-${language.value}.txt`,
    text.length > 0 ? `${text}\n` : "",
    "text/plain;charset=utf-8",
  );
}

function saveHtml(): void {
  saveFile(
    `draft-pool-${language.value}.html`,
    formatPoolHtml(props.you.pool, language.value, props.poolArt),
    "text/html;charset=utf-8",
  );
}

function saveFile(filename: string, contents: string, mime: string): void {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
</script>

<template>
  <section class="board stack">
    <div class="section-head">
      <h2>{{ heading }}</h2>
      <p v-if="draft.step === 'register'" class="muted">
        {{ registerModeText(draft.mode, isHost) }}
      </p>
    </div>

    <div v-if="draft.step === 'register'" class="stack">
      <p v-if="draft.confirmedCount != null" class="chip">
        この巡は {{ draft.confirmedCount }} 枚で揃えています。
      </p>
      <ul v-if="you.packs.length > 0" class="plain-list">
        <li v-for="(pack, index) in you.packs" :key="pack.packId" class="pack">
          <div class="section-head">
            <span>パック {{ index + 1 }} · {{ pack.cards.length }}枚</span>
            <button
              type="button"
              class="btn btn-small btn-ghost"
              @click="emit('edit', pack.packId)"
            >
              <AppIcon name="pencil" />
              <span>編集</span>
            </button>
          </div>
          <p v-if="pack.warnings.length > 0" class="warning">
            <span v-for="item in pack.warnings" :key="item">{{ warningText(item) }}</span>
          </p>
          <ul class="plain-list names">
            <li v-for="item in pack.cards" :key="item.cardId">{{ cardLabel(item) }}</li>
          </ul>
        </li>
      </ul>
      <p v-if="draft.mode === 'host' && !isHost" class="muted">
        主催者が {{ draft.registeredPackCount }} / 4
        パックを登録しています。4つそろうとピックが始まります。
      </p>
      <p v-else-if="!you.canRegister" class="muted">
        あなたのパックは登録済みです。ほかの参加者の登録を待っています。
      </p>
      <form v-else class="editor" @submit.prevent="emit('save')">
        <div class="editor-main stack">
          <label class="field">
            <span>カード名</span>
            <input
              id="pack-query"
              :value="query"
              type="search"
              autocomplete="off"
              placeholder="カード名の一部"
              @input="emit('update:query', textValue($event))"
            />
          </label>
          <p v-if="searching" class="muted">検索しています…</p>
          <p v-else-if="searchError" class="error-banner" role="alert">
            <AppIcon name="alert" />
            <span>{{ searchError }}</span>
          </p>
          <p v-else-if="query.trim().length === 1" class="muted">
            カード名は2文字以上で検索できます。
          </p>
          <p v-else-if="query.trim().length >= 2 && results.length === 0" class="muted">
            その名前のカードは見つかりません。
          </p>
          <ul v-if="results.length > 0" class="plain-list">
            <li v-for="result in results" :key="result.oracleId" class="hit">
              <span class="thumbs">
                <img v-if="result.imageSmall" :src="result.imageSmall" :alt="resultLabel(result)" />
                <img v-if="result.imageSmallBack" :src="result.imageSmallBack" alt="" />
              </span>
              <span class="hit-name">{{ resultLabel(result) }}</span>
              <button type="button" class="btn btn-small btn-ghost" @click="emit('add', result)">
                <AppIcon name="plus" />
                <span>追加</span>
              </button>
            </li>
          </ul>

          <label class="field">
            <span>カードリスト</span>
            <textarea
              id="deck-list"
              :value="deckListText"
              rows="6"
              spellcheck="false"
              autocomplete="off"
              placeholder="1 Lightning Bolt"
              @input="emit('update:deckListText', areaValue($event))"
            ></textarea>
          </label>
          <p class="muted">リストを貼るとまとめて入れられます。セットと番号は無視します。</p>
          <button
            type="button"
            class="btn btn-ghost"
            :disabled="deckListBusy || deckListText.trim().length === 0"
            @click="emit('resolveDeckList')"
          >
            <AppIcon name="search" />
            <span>{{ deckListBusy ? "読み取っています…" : "リストを読み取る" }}</span>
          </button>
          <p v-if="deckListError" class="error-banner" role="alert">
            <AppIcon name="alert" />
            <span>{{ deckListError }}</span>
          </p>
          <div v-if="deckList" class="stack">
            <p v-if="deckList.lines.length > 0" class="muted">
              一致 {{ deckList.matchedCount }} 枚<template v-if="deckList.failureCount > 0"
                >。読み取れない行 {{ deckList.failureCount }} 件</template
              >。
            </p>
            <ul v-if="deckList.lines.length > 0" class="plain-list names">
              <li v-for="line in deckList.lines" :key="line.key">
                <span class="faint">{{ line.lineNumber }}行目</span>
                <span v-if="line.status === 'failed'" class="error-line">
                  <AppIcon name="alert" />
                  <span>{{ line.summary }}</span>
                </span>
                <span v-else>{{ line.summary }}</span>
              </li>
            </ul>
            <p v-if="deckList.warning" class="warning-banner">{{ deckList.warning }}</p>
            <p v-if="deckList.violation" class="error-banner" role="alert">
              <AppIcon name="alert" />
              <span>{{ deckList.violation }}</span>
            </p>
            <p v-if="deckList.matchedCount > 0 && !deckList.violation" class="muted">
              編集中のカードを、この {{ deckList.matchedCount }} 枚に置き換えます。
            </p>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="deckList.violation.length > 0 || deckList.matchedCount === 0"
              @click="emit('applyDeckList')"
            >
              <AppIcon name="plus" />
              <span>{{ deckList.matchedCount }}枚をパックに入れる</span>
            </button>
          </div>
        </div>

        <div class="editor-side stack">
          <p class="muted">いま {{ editor.length }} 枚です。同じカードも1枚ずつ入れてください。</p>
          <ul class="plain-list">
            <li v-for="item in editor" :key="item.cardId" class="hit">
              <span class="hit-name">{{ cardLabel(item) }}</span>
              <button
                type="button"
                class="btn btn-small btn-ghost"
                @click="emit('remove', item.cardId)"
              >
                <AppIcon name="close" />
                <span>外す</span>
              </button>
            </li>
          </ul>
          <label v-if="confirm" class="check">
            <input
              :checked="confirmCount"
              type="checkbox"
              @change="emit('update:confirmCount', checkedValue($event))"
            />
            <span>{{ editor.length }} 枚で登録する</span>
          </label>
          <p v-if="draft.mode === 'self' && you.packs.length > 0 && !editingPackId" class="muted">
            もう一度登録すると、いまのパックの中身を置き換えます。
          </p>
          <p v-if="warning" class="warning-banner">{{ warning }}</p>
        </div>
        <button
          type="submit"
          class="btn btn-primary editor-submit"
          :disabled="editor.length === 0 || (confirm && !confirmCount)"
        >
          <AppIcon name="layers" />
          <span>{{ editingPackId ? "更新する" : "登録する" }}</span>
        </button>
      </form>
    </div>

    <div v-else-if="draft.step === 'pick'" class="stack">
      <p class="muted">
        1枚選んで確定すると、そのカードがあなたのピックになり、残りは次の人に回ります。
      </p>
      <p class="chip">まだ届いていないパック {{ you.queueCount }}</p>
      <p v-if="you.hand.length === 0 && you.queueCount === 0" class="muted">
        手元にパックはありません。確定すると、次のパックが届くまで待ちます。
      </p>
      <p v-else-if="you.hand.length === 0" class="muted">
        前の人のピックを待っています。パックが届いたら、ここに出ます。
      </p>
      <ul v-else class="hand">
        <li v-for="item in you.hand" :key="item.cardId">
          <button
            type="button"
            class="btn choice"
            :class="{ selected: item.cardId === you.selectedCardId }"
            :aria-pressed="item.cardId === you.selectedCardId"
            @click="emit('command', { type: 'select_card', cardId: item.cardId })"
          >
            <span>{{ cardLabel(item) }}</span>
            <AppIcon v-if="item.cardId === you.selectedCardId" name="check" />
          </button>
        </li>
      </ul>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="you.hand.length > 0 && you.selectedCardId == null"
        @click="emit('command', { type: 'confirm_pick' })"
      >
        <AppIcon name="check" />
        <span>このピックを確定</span>
      </button>
    </div>

    <p v-else class="muted">
      3巡が終わりました。<template v-if="you.pool.length > 0"
        >下は、あなたが選んだカードです。</template
      >
    </p>

    <div v-if="you.pool.length > 0" class="stack">
      <h3>あなたのピック</h3>
      <ul class="pool" :class="{ cards: poolGroups.some((group) => group.front) }">
        <li v-for="group in poolGroups" :key="group.key" class="pool-card">
          <div v-if="group.front" class="pool-frame">
            <img :src="group.front" :alt="group.label" />
            <img v-if="group.back" :src="group.back" :alt="`${group.label}（裏面）`" />
            <span class="count-badge">{{ group.count }}</span>
          </div>
          <p v-else class="chip">{{ group.count }}</p>
          <p class="pool-name">{{ group.label }}</p>
        </li>
      </ul>
      <div v-if="draft.step === 'complete'" class="export stack">
        <fieldset class="language">
          <legend class="legend">保存する言語</legend>
          <div class="choices">
            <label class="check">
              <input v-model="language" name="pool-language" type="radio" value="ja" />
              日本語
            </label>
            <label class="check">
              <input v-model="language" name="pool-language" type="radio" value="en" />
              英語
            </label>
          </div>
        </fieldset>
        <p class="muted">
          選んだ言語でファイルを保存します。日本語名がないカードは英語名になります。セットと番号は入りません。
        </p>
        <div class="row-actions">
          <button type="button" class="btn btn-ghost" @click="saveText">
            <AppIcon name="file" />
            <span>テキストで保存</span>
          </button>
          <button type="button" class="btn btn-primary" :disabled="poolArtBusy" @click="saveHtml">
            <AppIcon name="download" />
            <span>{{ poolArtBusy ? "画像を読み込んでいます…" : "HTMLで保存" }}</span>
          </button>
        </div>
        <p v-if="poolArtError" class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{ poolArtError }}</span>
        </p>
        <p class="muted">HTMLを開くと、カード画像を Scryfall から読み込みます。</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.board {
  min-width: 0;
}

.section-head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.75rem;
  align-items: center;
  justify-content: space-between;
}

.pack,
.hit {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.7rem;
  align-items: center;
  padding: 0.7rem 0;
  border-top: 1px solid var(--line);
}

.pack {
  align-items: stretch;
  flex-direction: column;
}

.names li {
  padding: 0.35rem 0;
}

.hit .btn {
  margin-left: auto;
}

.hit-name {
  min-width: 0;
}

.thumbs {
  display: flex;
  gap: 0.3rem;
}

.thumbs img {
  display: block;
  width: 63px;
  height: 88px;
  object-fit: cover;
  border-radius: 4px;
  background: var(--surface-2);
}

.editor {
  display: grid;
  gap: 1rem;
}

.hand {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.choice {
  width: 100%;
  justify-content: space-between;
  border-color: var(--line);
  background: var(--surface-2);
  color: var(--ink);
  text-align: left;
}

.choice.selected {
  border-color: var(--accent);
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.editor-submit {
  justify-self: start;
}

.pool {
  display: grid;
  gap: 0.55rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pool.cards {
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  gap: 0.65rem;
}

.pool-card {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  align-items: flex-start;
  padding: 0.45rem;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface-2);
}

.pool-frame {
  position: relative;
  width: 100%;
}

.pool-frame img,
.pool-card img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 6px;
  background: #0a0a0c;
}

.count-badge {
  position: absolute;
  top: 0.35rem;
  left: 0.35rem;
  min-width: 1.35rem;
  padding: 0.05rem 0.35rem;
  border-radius: 999px;
  background: rgba(8, 8, 10, 0.86);
  color: #fff;
  font-size: 0.75rem;
  font-weight: 700;
  text-align: center;
}

.pool-name {
  font-size: 0.82rem;
  line-height: 1.35;
}

.language {
  margin: 0;
  padding: 0.55rem 0.8rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: 12px;
}

.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1.25rem;
}

.language .check {
  margin: 0;
}

@media (min-width: 860px) {
  .editor {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
    align-items: start;
  }

  .editor-submit {
    grid-column: 1 / -1;
  }

  .hand {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
