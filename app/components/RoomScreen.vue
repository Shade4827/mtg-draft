<script setup lang="ts">
import { computed } from "vue";
import { hostCanKick, hostCanStart, PLAYER_COUNT } from "#shared/draft-room";
import { site } from "#shared/site";
import type { RoomScreenProps } from "../display/room-screen";

const props = defineProps<RoomScreenProps>();

const emit = defineEmits<{
  copy: [];
  "update:nameInput": [value: string];
  submitName: [];
  start: [mode: "self" | "host"];
  kick: [targetId: string];
}>();

const isHost = computed(
  () => props.room != null && props.room.hostParticipantId === props.participantId,
);
const canStart = computed(
  () => props.room != null && hostCanStart(props.room, props.participantId),
);

function canKick(targetId: string): boolean {
  return props.room != null && hostCanKick(props.room, props.participantId, targetId);
}

function textValue(event: Event): string {
  return event.target instanceof HTMLInputElement ? event.target.value : "";
}
</script>

<template>
  <main>
    <p class="eyebrow">{{ site.host }}</p>
    <h1>ルーム</h1>
    <p v-if="presence === 'invalid'" class="hint">この URL のルームは見つかりません。</p>
    <template v-else>
      <p class="lead">共有 URL を開いた人が、表示名を入れて参加します。ログインはありません。</p>
      <div class="share">
        <label for="room-url">共有 URL</label>
        <input id="room-url" :value="shareUrl" readonly />
        <button type="button" @click="emit('copy')">
          {{ copied ? "コピーしました" : "コピー" }}
        </button>
      </div>

      <p v-if="presence === 'connecting'" class="hint">接続しています…</p>
      <p v-else-if="presence === 'reconnecting'" class="hint">再接続しています…</p>
      <p v-else-if="presence === 'room_gone'" class="hint">
        このルームは残っていません。最初からやり直してください。
      </p>
      <p v-else-if="presence === 'room_started'" class="hint">開始後は参加できません。</p>
      <p v-else-if="presence === 'room_full'" class="hint">満員です。4人までです。</p>
      <p v-else-if="presence === 'kicked'" class="hint">
        このルームから出されました。参加し直す場合は、表示名を入れてください。
      </p>

      <form
        v-if="presence === 'need_name' || presence === 'kicked'"
        class="join"
        @submit.prevent="emit('submitName')"
      >
        <label for="display-name">表示名</label>
        <input
          id="display-name"
          :value="nameInput"
          type="text"
          autocomplete="nickname"
          @input="emit('update:nameInput', textValue($event))"
        />
        <button type="submit">参加する</button>
      </form>

      <section v-if="room">
        <h2>{{ room.phase === "lobby" ? "開始前" : "卓" }}</h2>
        <p class="hint">
          <template v-if="room.phase === 'lobby' && room.participants.length < PLAYER_COUNT">
            {{ room.participants.length }} / {{ PLAYER_COUNT }} 人。4人揃うまで開始できません。
          </template>
          <template v-else-if="room.phase === 'lobby'">
            4人そろいました。ホストが、3巡とも使う登録方法を選んで開始します。
          </template>
          <template v-else-if="room.draft?.step === 'register'">
            {{ room.draft.round }} 巡目。パックの登録 {{ room.draft.registeredPackCount }} / 4。
          </template>
          <template v-else-if="room.draft?.step === 'pick'">
            {{ room.draft.round }} 巡目。ピック中です。
          </template>
          <template v-else-if="room.draft?.step === 'complete'">3 巡が終わりました。</template>
          <template v-else
            >席順は決まっています。ピックの状態がないので、ルームを作り直してください。</template
          >
        </p>
        <ul>
          <li v-for="person in room.participants" :key="person.participantId">
            <span class="name">{{ person.displayName }}</span>
            <span v-if="person.isHost" class="tag">ホスト</span>
            <span v-if="person.participantId === participantId" class="tag">あなた</span>
            <span v-if="person.seat != null" class="tag">席 {{ person.seat }}</span>
            <span v-if="person.registered" class="tag">登録済み</span>
            <span v-if="person.picking" class="tag">ピック中</span>
            <span v-if="person.waiting" class="tag">受け取り待ち</span>
            <button
              v-if="canKick(person.participantId)"
              type="button"
              @click="emit('kick', person.participantId)"
            >
              追い出す
            </button>
          </li>
        </ul>
        <div v-if="isHost && room.phase === 'lobby'" class="actions">
          <button type="button" :disabled="!canStart" @click="emit('start', 'self')">
            各自が登録して開始
          </button>
          <button type="button" :disabled="!canStart" @click="emit('start', 'host')">
            ホストが登録して開始
          </button>
        </div>
        <slot name="board" />
      </section>
      <p v-if="actionError" class="hint">{{ actionError }}</p>
    </template>
    <p class="back"><NuxtLink to="/">トップへ</NuxtLink></p>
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

.eyebrow,
label,
.hint,
.tag,
button,
.back {
  font-family: ui-sans-serif, system-ui, sans-serif;
}

.eyebrow {
  margin: 0 0 0.75rem;
  font-size: 0.8rem;
  letter-spacing: 0.08em;
  text-transform: lowercase;
  color: #6b6256;
}

h1 {
  margin: 0;
  font-size: clamp(2.5rem, 6vw, 4rem);
  font-weight: 600;
  letter-spacing: -0.03em;
}

h2 {
  margin: 2rem 0 0.5rem;
  font-size: 1.4rem;
  font-weight: 600;
}

.lead,
.hint,
.share,
.join,
ul {
  max-width: 36rem;
}

.lead {
  margin: 1.25rem 0 0;
  font-size: 1.05rem;
  line-height: 1.7;
}

.share,
.join {
  margin-top: 1.5rem;
}

label {
  display: block;
  margin-bottom: 0.4rem;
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
  margin: 1rem 0 0;
  color: #4a433a;
}

ul {
  margin: 1rem 0 0;
  padding: 0;
  list-style: none;
}

li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  padding: 0.75rem 0;
  border-top: 1px solid #e0d8cb;
}

li button {
  margin-top: 0;
  margin-left: auto;
}

.name {
  font-size: 1.15rem;
}

.tag {
  font-size: 0.8rem;
  color: #6b6256;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  max-width: 40rem;
}

.actions button {
  margin-top: 0.75rem;
}

.back {
  margin-top: 2.5rem;
}

a {
  color: inherit;
}
</style>
