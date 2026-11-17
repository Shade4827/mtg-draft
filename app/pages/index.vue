<script setup lang="ts">
import type { CardMetaResponse } from "#shared/cards";
import { normalizeDisplayName } from "#shared/draft-room";
import { loadParticipantId } from "#shared/participant-id";
import { roomErrorMessage } from "#shared/room-connection";
import { pageTitle, site } from "#shared/site";
import HomeScreen from "../components/HomeScreen.vue";
import { createErrorText } from "../display/home-screen";

useHead({
  title: pageTitle(),
  htmlAttrs: { lang: "ja" },
  meta: [{ name: "description", content: site.description }],
});

const { data: meta, error: metaError } = await useFetch<CardMetaResponse>("/api/cards/meta");

const displayName = ref("");
const creating = ref(false);
const createError = ref("");

async function createRoom(): Promise<void> {
  const name = normalizeDisplayName(displayName.value);
  if (!name) {
    createError.value = roomErrorMessage("invalid_name");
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
    :creating="creating"
    :create-error="createError"
    :meta="meta ?? null"
    :meta-error="metaError != null"
    @create="createRoom"
  />
</template>
