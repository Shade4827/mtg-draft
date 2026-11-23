<script setup lang="ts">
import { pageTitle } from "#shared/site";
import LicensesScreen from "../components/LicensesScreen.vue";

useHead({
  title: pageTitle("ライセンス"),
  htmlAttrs: { lang: "ja" },
});
</script>

<template>
  <LicensesScreen />
</template>
