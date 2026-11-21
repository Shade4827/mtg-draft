<script setup lang="ts">
export type IconName =
  | "plus"
  | "enter"
  | "copy"
  | "check"
  | "download"
  | "leave"
  | "kick"
  | "play"
  | "layers"
  | "search"
  | "help"
  | "close"
  | "file"
  | "users"
  | "star"
  | "alert";

defineProps<{ name: IconName }>();
</script>

<template>
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <template v-if="name === 'plus'">
      <path d="M12 5v14M5 12h14" />
    </template>
    <template v-else-if="name === 'enter'">
      <path d="M14 4h5v16h-5" />
      <path d="M3 12h11" />
      <path d="M11 8l4 4-4 4" />
    </template>
    <template v-else-if="name === 'copy'">
      <rect x="8" y="8" width="11" height="11" rx="2" />
      <path d="M6 16V5h11" />
    </template>
    <template v-else-if="name === 'check'">
      <path d="M5 12.5 9.2 17 19 7" />
    </template>
    <template v-else-if="name === 'download'">
      <path d="M12 4v11" />
      <path d="m7 11 5 5 5-5" />
      <path d="M5 20h14" />
    </template>
    <template v-else-if="name === 'leave'">
      <path d="M10 5H5v14h5" />
      <path d="M10 12h10" />
      <path d="m16 8 4 4-4 4" />
    </template>
    <template v-else-if="name === 'kick'">
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c.7-2.7 2.8-4 5.5-4s4.8 1.3 5.5 4" />
      <path d="M17 8l4 4M21 8l-4 4" />
    </template>
    <template v-else-if="name === 'play'">
      <path d="M8 6.5v11l9-5.5-9-5.5z" />
    </template>
    <template v-else-if="name === 'layers'">
      <path d="m12 4 8 4-8 4-8-4 8-4z" />
      <path d="m4 12 8 4 8-4" />
      <path d="m4 16 8 4 8-4" />
    </template>
    <template v-else-if="name === 'search'">
      <circle cx="11" cy="11" r="6" />
      <path d="m16 16 4 4" />
    </template>
    <template v-else-if="name === 'help'">
      <circle cx="12" cy="12" r="8" />
      <path d="M9.5 9.5a2.5 2.5 0 0 1 4.2 1.8c0 1.5-2.2 1.7-2.2 3.2" />
      <path d="M12 17.2h.01" />
    </template>
    <template v-else-if="name === 'close'">
      <path d="M6 6l12 12M18 6 6 18" />
    </template>
    <template v-else-if="name === 'file'">
      <path d="M7 3h7l5 5v13H7z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6M9 17h4" />
    </template>
    <template v-else-if="name === 'users'">
      <circle cx="9" cy="9" r="3" />
      <path d="M3.5 19c.7-2.6 2.7-4 5.5-4s4.8 1.4 5.5 4" />
      <circle cx="17" cy="9" r="2.2" />
      <path d="M16 15.2c1.6.2 3 .9 4 2.3" />
    </template>
    <template v-else-if="name === 'star'">
      <path d="m12 3.6 2.1 4.4 4.8.7-3.5 3.4.8 4.8L12 14.7 7.8 17l.8-4.8L5.1 8.7l4.8-.7z" />
    </template>
    <template v-else>
      <path d="M12 4 3.2 20h17.6L12 4z" />
      <path d="M12 10v4.2" />
      <path d="M12 16.8h.01" />
    </template>
  </svg>
</template>
