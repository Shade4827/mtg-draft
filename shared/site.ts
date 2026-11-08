export const site = {
  name: "MTG Draft",
  host: "draft.shade4827.net",
  description:
    "物理パックで行うブースタードラフトのピックとパスを、友人同士で同期するためのアプリです。",
} as const;

export function pageTitle(subtitle?: string): string {
  return subtitle ? `${subtitle} · ${site.name}` : site.name;
}
