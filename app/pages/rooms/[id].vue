<script setup lang="ts">
import {
  hostCanKick,
  hostCanStart,
  isRoomId,
  normalizeDisplayName,
  parseServerEvent,
  PLAYER_COUNT,
  type RoomErrorCode,
  type RoomView,
  type ServerEvent,
} from "#shared/draft-room";
import { loadParticipantId } from "#shared/participant-id";
import { pageTitle, site } from "#shared/site";

const route = useRoute();
const requestUrl = useRequestURL();
const rawId = computed(() => (typeof route.params.id === "string" ? route.params.id : ""));
const roomId = computed(() => (isRoomId(rawId.value) ? rawId.value : ""));
const shareUrl = computed(() => new URL(`/rooms/${roomId.value}`, requestUrl.origin).href);

useHead({
  title: pageTitle("ルーム"),
  htmlAttrs: { lang: "ja" },
});

type Presence =
  | "connecting"
  | "reconnecting"
  | "need_name"
  | "in_room"
  | "kicked"
  | "room_gone"
  | "room_started"
  | "room_full"
  | "invalid";

const presence = ref<Presence>(roomId.value ? "connecting" : "invalid");
const room = ref<RoomView | null>(null);
const participantId = ref("");
const nameInput = ref("");
const actionError = ref("");
const copied = ref(false);

let socket: WebSocket | null = null;
let stopped = false;
let kicked = false;
let attempt = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let pendingName: string | null = null;

const isHost = computed(
  () => room.value != null && room.value.hostParticipantId === participantId.value,
);
const canStart = computed(
  () => room.value != null && hostCanStart(room.value, participantId.value),
);

onMounted(() => {
  if (!roomId.value) return;
  participantId.value = loadParticipantId();
  connect();
});

onUnmounted(() => {
  stopped = true;
  if (retryTimer) clearTimeout(retryTimer);
  socket?.close();
});

function connect(): void {
  if (stopped || kicked || !roomId.value) return;
  if (
    socket &&
    (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const next = new WebSocket(`${protocol}//${location.host}/rooms/${roomId.value}/ws`);
  socket = next;
  next.addEventListener("open", () => {
    if (socket !== next) return;
    attempt = 0;
    sendHello();
  });
  next.addEventListener("message", (event) => {
    if (socket !== next || typeof event.data !== "string") return;
    let payload: unknown;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }
    const message = parseServerEvent(payload);
    if (message) applyEvent(message);
  });
  next.addEventListener("close", () => {
    if (socket === next) socket = null;
    if (stopped || kicked) return;
    if (presence.value === "in_room") presence.value = "reconnecting";
    const delay = Math.min(8_000, 1_000 * 2 ** attempt);
    attempt += 1;
    retryTimer = setTimeout(connect, delay);
  });
}

function sendHello(): void {
  if (!socket || socket.readyState !== WebSocket.OPEN || !participantId.value) return;
  const command: { type: "hello"; participantId: string; displayName?: string } = {
    type: "hello",
    participantId: participantId.value,
  };
  if (pendingName) command.displayName = pendingName;
  socket.send(JSON.stringify(command));
}

function submitName(): void {
  const displayName = normalizeDisplayName(nameInput.value);
  if (!displayName) {
    actionError.value = "表示名は1文字以上40文字以内にしてください。";
    return;
  }
  pendingName = displayName;
  actionError.value = "";
  kicked = false;
  stopped = false;
  presence.value = "connecting";
  if (socket && socket.readyState === WebSocket.OPEN) sendHello();
  else connect();
}

function start(mode: "self" | "host"): void {
  send({ type: "start", participantId: participantId.value, mode });
}

function kick(targetId: string): void {
  send({ type: "kick", participantId: participantId.value, targetId });
}

function sendDraft(command: {
  type: "save_pack" | "select_card" | "confirm_pick";
  packId?: string;
  cards?: unknown;
  confirmCount?: boolean;
  cardId?: string;
}): void {
  send({ ...command, participantId: participantId.value });
}

function send(command: {
  type: string;
  participantId: string;
  targetId?: string;
  mode?: "self" | "host";
}): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    actionError.value = "接続が切れています。";
    return;
  }
  socket.send(JSON.stringify(command));
}

function applyEvent(event: ServerEvent): void {
  if (event.type === "state") {
    room.value = event.room;
    presence.value = "in_room";
    actionError.value = "";
    pendingName = null;
    const self = event.room.participants.find(
      (participant) => participant.participantId === participantId.value,
    );
    if (self) nameInput.value = self.displayName;
    return;
  }
  if (event.type === "kicked") {
    kicked = true;
    room.value = null;
    presence.value = "kicked";
    socket?.close();
    return;
  }
  actionError.value = errorMessage(event.code);
  if (event.code === "need_name") {
    presence.value = "need_name";
    return;
  }
  if (room.value) return;
  if (event.code === "room_gone") presence.value = "room_gone";
  else if (event.code === "room_started") presence.value = "room_started";
  else if (event.code === "room_full") presence.value = "room_full";
  if (event.code === "room_gone" || event.code === "room_started" || event.code === "room_full") {
    stopped = true;
    socket?.close();
  }
}

function errorMessage(code: RoomErrorCode): string {
  switch (code) {
    case "invalid_name":
    case "need_name":
      return "表示名は1文字以上40文字以内にしてください。";
    case "invalid_participant":
      return "参加者の識別子が不正です。ページを読み込み直してください。";
    case "room_gone":
      return "このルームは残っていません。最初からやり直してください。";
    case "room_full":
      return "満員です。4人までです。";
    case "room_started":
      return "開始後は参加できません。";
    case "not_host":
      return "ホストだけが実行できます。";
    case "not_in_room":
      return "参加者ではありません。";
    case "cannot_kick_host":
      return "ホストは追い出せません。";
    case "not_enough_players":
      return "4人揃うまで開始できません。";
    case "already_started":
      return "すでに開始しています。";
    case "wrong_step":
      return "いまはその操作ができません。";
    case "need_count_confirm":
      return "枚数を確認してから登録してください。";
    case "need_selection":
      return "カードを選んでから確定してください。";
    case "invalid_card":
      return "登録できないカードです。";
    case "too_many_packs":
      return "この巡のパックは4つまでです。";
    default:
      return "操作できませんでした。";
  }
}

async function copyUrl(): Promise<void> {
  try {
    await navigator.clipboard.writeText(shareUrl.value);
    copied.value = true;
  } catch {
    copied.value = false;
  }
}

function canKick(targetId: string): boolean {
  return room.value != null && hostCanKick(room.value, participantId.value, targetId);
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
        <button type="button" @click="copyUrl">{{ copied ? "コピーしました" : "コピー" }}</button>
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
        @submit.prevent="submitName"
      >
        <label for="display-name">表示名</label>
        <input id="display-name" v-model="nameInput" type="text" autocomplete="nickname" />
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
              @click="kick(person.participantId)"
            >
              追い出す
            </button>
          </li>
        </ul>
        <div v-if="isHost && room.phase === 'lobby'" class="actions">
          <button type="button" :disabled="!canStart" @click="start('self')">
            各自が登録して開始
          </button>
          <button type="button" :disabled="!canStart" @click="start('host')">
            ホストが登録して開始
          </button>
        </div>
        <DraftBoard
          v-if="room.phase === 'started' && room.draft && room.you"
          :draft="room.draft"
          :you="room.you"
          :is-host="isHost"
          @command="sendDraft"
        />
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
