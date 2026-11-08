import { site } from "#shared/site";

export default defineEventHandler(() => {
  return {
    ok: true,
    service: site.name,
  };
});
