<script setup lang="ts">
import {
  isRoomId,
  normalizeDisplayName,
  parseServerEvent,
  type ServerEvent,
} from "#shared/draft-room";
import { saveDisplayName, takeRejoinName } from "#shared/display-name";
import { loadParticipantId, loadRoomToken, saveRoomToken } from "#shared/participant-id";
import {
  applyRoomServerEvent,
  applyRoomSocketClose,
  leaveRoomLocally,
  roomErrorMessage,
  type RoomConnectionState,
  type RoomPresence,
} from "#shared/room-connection";
import DraftBoard from "../../../components/DraftBoard.vue";
import RoomScreen from "../../../components/RoomScreen.vue";

const route = useRoute();
const requestUrl = useRequestURL();
const rawId = computed(() => (typeof route.params.id === "string" ? route.params.id : ""));
const roomId = computed(() => (isRoomId(rawId.value) ? rawId.value : ""));
const shareUrl = computed(() => new URL(`/rooms/${roomId.value}`, requestUrl.origin).href);

useSiteHead({ title: "部屋", robots: "noindex" });

const presence = ref<RoomPresence>(roomId.value ? "connecting" : "invalid");
const room = ref<RoomConnectionState["room"]>(null);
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

const isHost = computed(() => room.value?.youAreHost === true);

onMounted(() => {
  if (!roomId.value) return;
  participantId.value = loadParticipantId();
  const returning = takeRejoinName(roomId.value);
  if (returning) {
    nameInput.value = returning;
    pendingName = returning;
  }
  connect();
});

watch(presence, (value) => {
  if (value !== "left" || !roomId.value) return;
  saveDisplayName(roomId.value, nameInput.value);
  void navigateTo(`/rooms/${roomId.value}/left`);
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
  next.addEventListener("close", (event) => {
    if (socket === next) socket = null;
    // 離脱または追い出しのあとは、表示を更新しない。
    if (stopped || kicked) return;
    const outcome = applyRoomSocketClose(connection(), event.code);
    commit(outcome.state);
    if (!outcome.retry) return;
    const delay = Math.min(8_000, 1_000 * 2 ** attempt);
    attempt += 1;
    retryTimer = setTimeout(connect, delay);
  });
}

function sendHello(): void {
  if (!socket || socket.readyState !== WebSocket.OPEN || !participantId.value) return;
  const token = loadRoomToken(roomId.value);
  const command: { type: "hello"; participantId: string; displayName?: string; token?: string } = {
    type: "hello",
    participantId: participantId.value,
  };
  if (token) command.token = token;
  if (pendingName) command.displayName = pendingName;
  socket.send(JSON.stringify(command));
}

function submitName(): void {
  const displayName = normalizeDisplayName(nameInput.value);
  if (!displayName) {
    actionError.value = roomErrorMessage("invalid_name");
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

function leaveRoom(): void {
  if (room.value?.phase === "lobby") {
    send({ type: "leave", participantId: participantId.value });
    return;
  }
  commit(leaveRoomLocally(connection()));
  socket?.close();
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

function connection(): RoomConnectionState {
  return {
    presence: presence.value,
    room: room.value,
    actionError: actionError.value,
    stopped,
    kicked,
    pendingName,
    nameInput: nameInput.value,
  };
}

function commit(next: RoomConnectionState): void {
  presence.value = next.presence;
  room.value = next.room;
  actionError.value = next.actionError;
  stopped = next.stopped;
  kicked = next.kicked;
  pendingName = next.pendingName;
  nameInput.value = next.nameInput;
}

function applyEvent(event: ServerEvent): void {
  if (event.type === "state" && event.token) saveRoomToken(roomId.value, event.token);
  const current = connection();
  const next = applyRoomServerEvent(current, event);
  commit(next);
  if ((next.stopped && !current.stopped) || (next.kicked && !current.kicked)) socket?.close();
}

async function copyUrl(): Promise<void> {
  try {
    await navigator.clipboard.writeText(shareUrl.value);
    copied.value = true;
  } catch {
    copied.value = false;
  }
}
</script>

<template>
  <RoomScreen
    v-model:name-input="nameInput"
    :presence="presence"
    :share-url="shareUrl"
    :copied="copied"
    :room="room"
    :action-error="actionError"
    @copy="copyUrl"
    @submit-name="submitName"
    @start="start"
    @kick="kick"
    @leave="leaveRoom"
  >
    <template #board>
      <DraftBoard
        v-if="room && room.phase === 'started' && room.draft && room.you"
        :draft="room.draft"
        :you="room.you"
        :is-host="isHost"
        :player-count="room.participants.length"
        @command="sendDraft"
      />
    </template>
  </RoomScreen>
</template>
