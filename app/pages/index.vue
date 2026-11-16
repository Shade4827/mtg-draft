<script setup lang="ts">
import type { CardMetaResponse, CardSearchResponse, CardSummary } from "#shared/cards";
import { normalizeDisplayName } from "#shared/draft-room";
import { loadParticipantId } from "#shared/participant-id";
import { pageTitle, site } from "#shared/site";
import HomeScreen from "../components/HomeScreen.vue";
import { createErrorText } from "../display/home-screen";

useHead({
  title: pageTitle("カード検索"),
  htmlAttrs: { lang: "ja" },
  meta: [{ name: "description", content: site.description }],
});

const { data: meta, error: metaError } = await useFetch<CardMetaResponse>("/api/cards/meta");

const displayName = ref("");
const creating = ref(false);
const createError = ref("");
const query = ref("");
const cards = ref<CardSummary[]>([]);
const searching = ref(false);
const searchError = ref(false);
const reason = ref<CardSearchResponse["reason"] | null>(null);

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;
let requestSeq = 0;

watch(query, (value) => {
  if (timer) clearTimeout(timer);
  controller?.abort();
  const trimmed = value.trim();
  if ([...trimmed].length < 2) {
    cards.value = [];
    searching.value = false;
    searchError.value = false;
    reason.value = trimmed.length === 0 ? null : "too_short";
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
  const seq = ++requestSeq;
  searching.value = true;
  searchError.value = false;
  try {
    const response = await $fetch<CardSearchResponse>("/api/cards/search", {
      query: { q: value },
      signal: current.signal,
    });
    if (seq !== requestSeq) return;
    cards.value = response.cards;
    reason.value = response.reason ?? null;
  } catch (error) {
    if (isAbort(error) || seq !== requestSeq) return;
    searchError.value = true;
    cards.value = [];
  } finally {
    if (seq === requestSeq) searching.value = false;
  }
}

function isAbort(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("name" in error)) {
    const cause = error && typeof error === "object" && "cause" in error ? error.cause : undefined;
    return Boolean(
      cause && typeof cause === "object" && "name" in cause && cause.name === "AbortError",
    );
  }
  if (error.name === "AbortError") return true;
  const cause = "cause" in error ? error.cause : undefined;
  return Boolean(
    cause && typeof cause === "object" && "name" in cause && cause.name === "AbortError",
  );
}

async function createRoom(): Promise<void> {
  const name = normalizeDisplayName(displayName.value);
  if (!name) {
    createError.value = "表示名は1文字以上40文字以内にしてください。";
    return;
  }
  creating.value = true;
  createError.value = "";
  try {
    const result = await $fetch<{ roomId: string }>("/api/rooms", {
      method: "POST",
      body: { participantId: loadParticipantId(), displayName: name },
    });
    await navigateTo(`/rooms/${result.roomId}`);
  } catch (error) {
    createError.value = createErrorText(error);
  } finally {
    creating.value = false;
  }
}
</script>

<template>
  <HomeScreen
    v-model:display-name="displayName"
    v-model:query="query"
    :creating="creating"
    :create-error="createError"
    :cards="cards"
    :searching="searching"
    :search-error="searchError"
    :reason="reason"
    :meta="meta ?? null"
    :meta-error="metaError != null"
    @create="createRoom"
  />
</template>
