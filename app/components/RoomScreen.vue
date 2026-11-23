<script setup lang="ts">
import { computed, ref } from "vue";
import { hostCanKick, hostCanStart, PLAYER_COUNT } from "#shared/draft-room";
import {
  leavePromptCopy,
  presenceIsFailure,
  presenceNotice,
  roomStatusIsFailure,
  roomStatusLabel,
  type RoomScreenProps,
} from "../display/room-screen";
import AppIcon from "./AppIcon.vue";
import AppShell from "./AppShell.vue";

const props = defineProps<RoomScreenProps>();

const emit = defineEmits<{
  copy: [];
  "update:nameInput": [value: string];
  submitName: [];
  start: [mode: "self" | "host"];
  kick: [targetId: string];
  leave: [];
}>();

const askingLeave = ref(Boolean(props.confirmLeave));

const isHost = computed(
  () => props.room != null && props.room.hostParticipantId === props.participantId,
);
const canStart = computed(
  () => props.room != null && hostCanStart(props.room, props.participantId),
);
const notice = computed(() => presenceNotice(props.presence));
const failure = computed(() => presenceIsFailure(props.presence));
const showJoin = computed(() => props.presence === "need_name" || props.presence === "kicked");
const prompt = computed(() => leavePromptCopy(props.room?.phase));

function canKick(targetId: string): boolean {
  return props.room != null && hostCanKick(props.room, props.participantId, targetId);
}

function textValue(event: Event): string {
  return event.target instanceof HTMLInputElement ? event.target.value : "";
}

function confirmLeave(): void {
  askingLeave.value = false;
  emit("leave");
}
</script>

<template>
  <AppShell>
    <div v-if="showJoin" class="center-stage">
      <form class="panel stack center-card" @submit.prevent="emit('submitName')">
        <p v-if="notice">{{ notice }}</p>
        <label class="field">
          <span>表示名</span>
          <input
            id="display-name"
            :value="nameInput"
            type="text"
            autocomplete="nickname"
            @input="emit('update:nameInput', textValue($event))"
          />
        </label>
        <p v-if="actionError" class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{ actionError }}</span>
        </p>
        <button class="btn btn-primary btn-block" type="submit">
          <AppIcon name="enter" />
          <span>この部屋に参加する</span>
        </button>
      </form>
    </div>

    <div v-else-if="failure" class="center-stage">
      <section class="panel stack center-card">
        <p class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{ notice }}</span>
        </p>
        <p v-if="actionError" class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{ actionError }}</span>
        </p>
      </section>
    </div>

    <div v-else class="room-page stack">
      <p v-if="notice" class="status">{{ notice }}</p>
      <p v-if="actionError" class="error-banner" role="alert">
        <AppIcon name="alert" />
        <span>{{ actionError }}</span>
      </p>

      <div
        v-if="presence !== 'invalid'"
        class="room-grid"
        :class="{ 'has-board': room?.phase === 'started' }"
      >
        <section v-if="room?.phase === 'lobby'" class="panel stack">
          <label class="field">
            <span>この部屋のリンク</span>
            <input id="room-url" :value="shareUrl" readonly />
          </label>
          <button type="button" class="btn btn-ghost" @click="emit('copy')">
            <AppIcon :name="copied ? 'check' : 'copy'" />
            <span>{{ copied ? "コピーしました" : "コピー" }}</span>
          </button>
        </section>

        <section v-if="room" class="panel stack">
          <div class="section-head">
            <h2>参加者</h2>
            <p :class="roomStatusIsFailure(room) ? 'error' : 'chip'">{{ roomStatusLabel(room) }}</p>
          </div>
          <ul class="person-list">
            <li v-for="person in room.participants" :key="person.participantId" class="person">
              <span class="name">{{ person.displayName }}</span>
              <span v-if="person.isHost" class="chip">主催者</span>
              <span v-if="person.participantId === participantId" class="chip chip-ink"
                >あなた</span
              >
              <span v-if="person.registered" class="chip">登録済み</span>
              <span v-if="person.picking" class="chip">ピック中</span>
              <span v-if="person.waiting" class="chip">パック待ち</span>
              <button
                v-if="canKick(person.participantId)"
                type="button"
                class="btn btn-small btn-danger"
                @click="emit('kick', person.participantId)"
              >
                <AppIcon name="kick" />
                <span>追い出す</span>
              </button>
            </li>
          </ul>
          <p
            v-if="!isHost && room.phase === 'lobby' && room.participants.length === PLAYER_COUNT"
            class="muted"
          >
            主催者の開始待ち
          </p>
          <div v-if="isHost && room.phase === 'lobby'" class="actions">
            <button
              type="button"
              class="btn btn-primary"
              :disabled="!canStart"
              @click="emit('start', 'self')"
            >
              <AppIcon name="users" />
              <span>各自が自分のパックを登録して始める</span>
            </button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="!canStart"
              @click="emit('start', 'host')"
            >
              <AppIcon name="star" />
              <span>主催者が4人分を登録して始める</span>
            </button>
          </div>
          <button type="button" class="btn btn-danger" @click="askingLeave = true">
            <AppIcon name="leave" />
            <span>{{ prompt.action }}</span>
          </button>
        </section>

        <section v-if="room?.phase === 'started'" class="panel board-panel">
          <slot name="board" />
        </section>
      </div>
    </div>

    <div v-if="askingLeave" class="modal" role="presentation" @keydown.esc="askingLeave = false">
      <button
        type="button"
        class="modal-backdrop"
        aria-label="キャンセル"
        @click="askingLeave = false"
      ></button>
      <div
        class="modal-card leave-card stack"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-title"
      >
        <h2 id="leave-title">{{ prompt.title }}</h2>
        <p>{{ prompt.body }}</p>
        <div class="row-actions">
          <button type="button" class="btn btn-ghost" autofocus @click="askingLeave = false">
            <AppIcon name="close" />
            <span>キャンセル</span>
          </button>
          <button type="button" class="btn btn-danger-solid" @click="confirmLeave">
            <AppIcon name="leave" />
            <span>{{ prompt.confirm }}</span>
          </button>
        </div>
      </div>
    </div>
  </AppShell>
</template>

<style scoped>
.room-grid {
  display: grid;
  gap: 0.9rem;
}

.center-card {
  width: min(24rem, 100%);
}

.room-grid:not(.has-board) {
  width: min(34rem, 100%);
  margin-inline: auto;
}

.section-head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  justify-content: space-between;
}

.board-panel {
  min-width: 0;
  order: -1;
}

.leave-card {
  width: min(420px, 100%);
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}

.actions .btn {
  width: 100%;
  min-height: 2.75rem;
  white-space: normal;
  text-align: center;
  justify-content: center;
  text-wrap: balance;
}

.actions .btn span {
  min-width: 0;
  text-wrap: balance;
}

@media (min-width: 960px) {
  .room-grid.has-board {
    grid-template-columns: 280px minmax(0, 1fr);
    align-items: start;
  }

  .board-panel {
    order: 0;
    grid-column: 2;
    grid-row: 1;
  }
}
</style>
