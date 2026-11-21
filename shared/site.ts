export const site = {
  name: "Passring",
  host: "draft.shade4827.net",
  description:
    "物理パックで行うブースタードラフトのピックとパスを、友人同士で同期するためのアプリです。",
} as const;

export const fanContentPolicyUrl = "https://company.wizards.com/en/legal/fancontentpolicy";

export const scryfallUrl = "https://scryfall.com/";

// Fan Content Policy（2017-11-15）の告知。タイトルは site.name、それ以外の英文は方針のまま。
export const fanContentNotice = `${site.name} is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.`;

export function pageTitle(subtitle?: string): string {
  return subtitle ? `${subtitle} · ${site.name}` : site.name;
}
