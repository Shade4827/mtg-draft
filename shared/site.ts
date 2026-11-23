export const site = {
  name: "Passring",
  host: "draft.shade4827.net",
  url: "https://draft.shade4827.net",
  // ブラウザのテーマカラー。画面の背景色に合わせる。
  themeColor: "#0e0e10",
  locale: "ja_JP",
  description:
    "リアルカードでオンラインドラフトを。開けたMTGのパックを登録し、友人とピックを同期して、終了後のプールを手元に保存します。",
  imagePath: "/og.png",
  imageAlt: "Passring。リアルカードでオンラインドラフトを。",
} as const;

export const fanContentPolicyUrl = "https://company.wizards.com/en/legal/fancontentpolicy";

export const scryfallUrl = "https://scryfall.com/";

// Fan Content Policy（2017-11-15）の告知。タイトルは site.name、それ以外の英文は方針のまま。
export const fanContentNotice = `${site.name} is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.`;

// 文書タイトルの区切り。nuxt.config の titleTemplate も同じ文字を使う。
export const titleSeparator = "|";

// ページ名が無いときはサイト名だけ。あるときは「ページ名 | Passring」。
export function pageTitle(subtitle?: string): string {
  return subtitle ? `${subtitle} ${titleSeparator} ${site.name}` : site.name;
}

export function siteUrl(path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return new URL(normalized, `${site.url}/`).href;
}

export const ogImageUrl = siteUrl(site.imagePath);

export type PageRobots = "noindex";

type HeadMeta = { property: "og:url"; content: string } | { name: "robots"; content: PageRobots };

// ページごとの title はページ名だけ。共有カードの題名はサイト共通のまま、URL だけページに合わせる。
export function pageMeta(options: {
  path: string;
  title?: string;
  robots?: PageRobots;
  canonical?: boolean;
}): {
  title?: string;
  meta: HeadMeta[];
  link: { rel: "canonical"; href: string }[];
} {
  const url = siteUrl(options.path);
  const meta: HeadMeta[] = [{ property: "og:url", content: url }];
  if (options.robots) meta.push({ name: "robots", content: options.robots });
  return {
    ...(options.title ? { title: options.title } : {}),
    meta,
    link: options.canonical === false ? [] : [{ rel: "canonical", href: url }],
  };
}
