<script setup lang="ts">
import { site } from "#shared/site";
import { formatUpdated, type HomeScreenProps } from "../display/home-screen";

defineProps<HomeScreenProps>();

const emit = defineEmits<{
  "update:displayName": [value: string];
  "update:query": [value: string];
  create: [];
}>();

function textValue(event: Event): string {
  return event.target instanceof HTMLInputElement ? event.target.value : "";
}
</script>

<template>
  <main>
    <p class="eyebrow">{{ site.host }}</p>
    <h1>{{ site.name }}</h1>
    <p class="lead">{{ site.description }}</p>

    <section class="room">
      <h2>ルームを作る</h2>
      <p class="hint">
        ログインはありません。共有 URL と表示名で参加します。4人揃うまで開始できません。
      </p>
      <form @submit.prevent="emit('create')">
        <label for="display-name">表示名</label>
        <input
          id="display-name"
          :value="displayName"
          type="text"
          autocomplete="nickname"
          @input="emit('update:displayName', textValue($event))"
        />
        <button type="submit" :disabled="creating">
          {{ creating ? "作成しています…" : "ルームを作る" }}
        </button>
      </form>
      <p v-if="createError" class="hint">{{ createError }}</p>
    </section>

    <form class="search" role="search" @submit.prevent>
      <label for="card-query">カード名</label>
      <input
        id="card-query"
        :value="query"
        type="search"
        name="q"
        autocomplete="off"
        placeholder="英語・日本語の一部"
        @input="emit('update:query', textValue($event))"
      />
    </form>

    <p v-if="reason === 'too_short'" class="hint">2文字以上で検索します。</p>
    <p v-else-if="searching" class="hint">検索しています…</p>
    <p v-else-if="searchError" class="hint">検索に失敗しました。</p>
    <p v-else-if="meta && meta.cardCount === 0 && query.trim().length === 0" class="hint">
      カードデータはまだ取り込まれていません。
    </p>
    <p v-else-if="query.trim().length >= 2 && cards.length === 0" class="hint">
      該当するカードがありません。
    </p>

    <ul v-if="cards.length > 0" class="results">
      <li v-for="card in cards" :key="card.oracleId">
        <div class="thumbs">
          <img v-if="card.imageSmall" :src="card.imageSmall" :alt="card.nameEn" />
          <img v-if="card.imageSmallBack" :src="card.imageSmallBack" alt="" />
        </div>
        <div>
          <p class="name-en">{{ card.nameEn }}</p>
          <p v-if="card.nameJa" class="name-ja">{{ card.nameJa }}</p>
          <p class="set">{{ card.setName }}（{{ card.setCode }}）</p>
        </div>
      </li>
    </ul>

    <footer>
      <p v-if="metaError">カードデータベースに接続できません。</p>
      <p v-else>
        カードデータ更新日:
        <time v-if="meta?.updatedAt" :datetime="meta.updatedAt">{{
          formatUpdated(meta.updatedAt)
        }}</time>
        <span v-else>未取り込み</span>
      </p>
    </footer>
  </main>
</template>

<style scoped>
main {
  box-sizing: border-box;
  min-height: 100vh;
  margin: 0;
  padding: 4.5rem 1.5rem 3rem;
  font-family: "Iowan Old Style", Palatino, "Palatino Linotype", "Hiragino Mincho ProN", serif;
  color: #1c1915;
  background: #f4f0e6;
}

.eyebrow {
  margin: 0 0 0.75rem;
  font-family: ui-sans-serif, system-ui, sans-serif;
  font-size: 0.8rem;
  letter-spacing: 0.08em;
  text-transform: lowercase;
  color: #6b6256;
}

h1 {
  margin: 0;
  font-size: clamp(2.5rem, 6vw, 4.5rem);
  font-weight: 600;
  letter-spacing: -0.03em;
}

.lead {
  max-width: 36rem;
  margin: 1.25rem 0 0;
  font-size: 1.15rem;
  line-height: 1.7;
}

.search {
  max-width: 36rem;
  margin-top: 2rem;
}

label {
  display: block;
  margin-bottom: 0.4rem;
  font-family: ui-sans-serif, system-ui, sans-serif;
  font-size: 0.85rem;
  color: #4a433a;
}

input {
  box-sizing: border-box;
  width: 100%;
  padding: 0.7rem 0.8rem;
  border: 1px solid #c9bfb0;
  border-radius: 0.4rem;
  font: inherit;
  color: inherit;
  background: #fffdf8;
}

.hint,
.set,
footer,
h2,
button {
  font-family: ui-sans-serif, system-ui, sans-serif;
}

h2 {
  margin: 0;
  font-size: 1.3rem;
  font-weight: 600;
}

.room {
  max-width: 36rem;
  margin-top: 2.5rem;
}

button {
  margin-top: 0.75rem;
  padding: 0.55rem 0.9rem;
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

.hint {
  max-width: 36rem;
  margin: 1rem 0 0;
  color: #4a433a;
}

.results {
  max-width: 40rem;
  margin: 1.5rem 0 0;
  padding: 0;
  list-style: none;
}

.results li {
  display: flex;
  gap: 0.9rem;
  align-items: center;
  padding: 0.75rem 0;
  border-top: 1px solid #e0d8cb;
}

.thumbs {
  display: flex;
  gap: 0.35rem;
  flex: none;
}

img {
  display: block;
  width: 66px;
  height: 92px;
  object-fit: cover;
  border-radius: 0.25rem;
  background: #e7e0d4;
}

.name-en,
.name-ja,
.set {
  margin: 0;
}

.name-en {
  font-size: 1.15rem;
}

.name-ja {
  margin-top: 0.15rem;
}

.set {
  margin-top: 0.3rem;
  font-size: 0.85rem;
  color: #6b6256;
}

footer {
  max-width: 36rem;
  margin-top: 2.5rem;
  font-size: 0.85rem;
  color: #6b6256;
}
</style>
