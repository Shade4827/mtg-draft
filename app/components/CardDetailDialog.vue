<script setup lang="ts">
import { ref, watch } from "vue";
import type { CardDetailModel } from "../display/card-detail";
import AppIcon from "./AppIcon.vue";

const props = defineProps<{ model: CardDetailModel }>();

const emit = defineEmits<{ close: [] }>();

const hidden = ref<string[]>([]);

watch(
  () => props.model.faces.map((face) => face.src).join("\n"),
  () => {
    hidden.value = [];
  },
);

function hide(src: string): void {
  if (hidden.value.includes(src)) return;
  hidden.value = [...hidden.value, src];
}

function shown(src: string): boolean {
  return !hidden.value.includes(src);
}
</script>

<template>
  <div class="modal" role="presentation" @keydown.esc="emit('close')">
    <button
      type="button"
      class="modal-backdrop"
      aria-label="閉じる"
      @click="emit('close')"
    ></button>
    <div
      id="card-detail"
      class="modal-card detail-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-detail-title"
    >
      <div class="modal-head">
        <h2 id="card-detail-title" class="detail-title">{{ model.title }}</h2>
        <button type="button" class="btn btn-ghost btn-small" autofocus @click="emit('close')">
          <AppIcon name="close" />
          <span>閉じる</span>
        </button>
      </div>
      <div class="detail-body">
        <p v-if="model.tone === 'error'" class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{ model.message }}</span>
        </p>
        <p v-else-if="model.message" class="muted">{{ model.message }}</p>
        <div v-if="model.faces.some((face) => shown(face.src))" class="faces">
          <figure v-for="face in model.faces" v-show="shown(face.src)" :key="face.key" class="face">
            <img :src="face.src" :alt="face.alt" draggable="false" @error="hide(face.src)" />
            <figcaption v-if="face.label">{{ face.label }}</figcaption>
          </figure>
        </div>
        <dl v-if="model.fields.length > 0" class="fields">
          <template v-for="field in model.fields" :key="field.label">
            <dt>{{ field.label }}</dt>
            <dd>{{ field.value }}</dd>
          </template>
        </dl>
      </div>
    </div>
  </div>
</template>

<style scoped>
.detail-card {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  width: min(1080px, 100%);
  max-height: calc(100dvh - 1.5rem);
  overflow: hidden;
}

.detail-card .modal-head .btn {
  flex: none;
  white-space: nowrap;
}

.detail-title {
  min-width: 0;
}

.detail-body {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  min-height: 0;
  overflow: auto;
}

.faces {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: flex-start;
  gap: 0.85rem;
}

.face {
  display: flex;
  flex: 1 1 280px;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  max-width: min(100%, 488px);
  margin: 0;
}

.face img {
  display: block;
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: min(64dvh, 680px);
  object-fit: contain;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #0a0a0c;
}

.face figcaption {
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 700;
}

.fields {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.28rem 0.8rem;
  margin: 0;
}

.fields dt {
  color: var(--muted);
  font-size: 0.82rem;
  font-weight: 600;
}

.fields dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
