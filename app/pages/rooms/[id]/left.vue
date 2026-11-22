<script setup lang="ts">
import { isRoomId, normalizeDisplayName } from "#shared/draft-room";
import { loadDisplayName, saveDisplayName, saveRejoinName } from "#shared/display-name";
import { roomErrorMessage } from "#shared/room-connection";
import { pageTitle } from "#shared/site";
import RejoinScreen from "../../../components/RejoinScreen.vue";

const route = useRoute();
const rawId = computed(() => (typeof route.params.id === "string" ? route.params.id : ""));
const roomId = computed(() => (isRoomId(rawId.value) ? rawId.value : ""));

useHead({
  title: pageTitle("退室"),
  htmlAttrs: { lang: "ja" },
});

const displayName = ref("");
const error = ref("");

onMounted(() => {
  if (!roomId.value) {
    error.value = "この部屋は見つかりません。";
    return;
  }
  displayName.value = loadDisplayName(roomId.value);
});

function rejoin(): void {
  if (!roomId.value) return;
  const name = normalizeDisplayName(displayName.value);
  if (!name) {
    error.value = roomErrorMessage("invalid_name");
    return;
  }
  saveDisplayName(roomId.value, name);
  saveRejoinName(roomId.value, name);
  void navigateTo(`/rooms/${roomId.value}`);
}
</script>

<template>
  <RejoinScreen v-model:display-name="displayName" :error="error" @rejoin="rejoin" />
</template>
