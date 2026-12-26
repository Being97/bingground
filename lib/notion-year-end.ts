export type YearEndStat = {
  label: string;
  value: string;
  unit: string;
  emoji: string;
};

export type YearEndMemory = {
  id: string;
  title: string;
  description: string;
  date: string;
  month: string;
  person: string;
  image: string;
  emoji: string;
  featured: boolean;
};

export type YearEndQuote = {
  id: string;
  quote: string;
  person: string;
};

export type FamilyYearReview = {
  configured: boolean;
  year: string;
  familyName: string;
  title: string;
  intro: string;
  heroImage: string;
  stats: YearEndStat[];
  memories: YearEndMemory[];
  quotes: YearEndQuote[];
};

type RichText = { plain_text?: string };
type NotionProperty = {
  type?: string;
  title?: RichText[];
  rich_text?: RichText[];
  number?: number | null;
  select?: { name?: string } | null;
  status?: { name?: string } | null;
  checkbox?: boolean;
  date?: { start?: string } | null;
  url?: string | null;
  files?: Array<{ file?: { url?: string }; external?: { url?: string } }>;
};
type NotionPage = { id: string; properties?: Record<string, NotionProperty> };

const aliases = {
  title: ["이름", "제목", "Name", "Title"],
  type: ["유형", "종류", "Type", "Category"],
  date: ["날짜", "Date"],
  description: ["설명", "내용", "Description", "Content"],
  image: ["사진", "이미지", "Photo", "Image"],
  person: ["구성원", "작성자", "Person", "Member"],
  value: ["값", "Value"],
  unit: ["단위", "Unit"],
  emoji: ["이모지", "Emoji"],
  featured: ["강조", "대표", "Featured"],
  order: ["순서", "Order"],
} as const;

function findProperty(properties: Record<string, NotionProperty>, names: readonly string[], type?: string) {
  for (const name of names) {
    if (properties[name]) return properties[name];
  }
  return type ? Object.values(properties).find((property) => property.type === type) : undefined;
}

function text(property?: NotionProperty) {
  const items = property?.title || property?.rich_text;
  if (items) return items.map((item) => item.plain_text || "").join("").trim();
  if (property?.select) return property.select.name || "";
  if (property?.status) return property.status.name || "";
  if (property?.number !== null && property?.number !== undefined) return String(property.number);
  if (property?.url) return property.url;
  return "";
}

function image(property?: NotionProperty) {
  return property?.files?.[0]?.file?.url || property?.files?.[0]?.external?.url || property?.url || "";
}

function getMonth(date: string) {
  if (!date) return "우리의 순간";
  const month = Number(date.slice(5, 7));
  return month ? `${month}월` : "우리의 순간";
}

function sampleReview(): FamilyYearReview {
  return {
    configured: false,
    year: "2026",
    familyName: "우리 가족",
    title: "함께여서 더 반짝였던 한 해",
    intro: "평범해서 더 소중했던 날들, 많이 웃고 서로의 편이 되어 준 우리의 시간을 한 장씩 펼쳐봅니다.",
    heroImage: "",
    stats: [
      { label: "함께한 여행", value: "4", unit: "번", emoji: "🧳" },
      { label: "기념한 생일", value: "5", unit: "번", emoji: "🎂" },
      { label: "남겨 둔 사진", value: "1,284", unit: "장", emoji: "📷" },
      { label: "함께 웃은 날", value: "365", unit: "일", emoji: "✨" },
    ],
    memories: [
      { id: "sample-1", title: "봄날의 첫 가족 여행", description: "벚꽃길을 오래 걷고, 작은 식당에서 다 같이 웃었던 날.", date: "2026-04-08", month: "4월", person: "온 가족", image: "", emoji: "🌸", featured: true },
      { id: "sample-2", title: "여름 바다에서", description: "파도보다 큰 목소리로 서로를 부르며 보낸 뜨거운 오후.", date: "2026-08-12", month: "8월", person: "온 가족", image: "", emoji: "🌊", featured: false },
      { id: "sample-3", title: "우리 집의 작은 축하", description: "직접 만든 케이크와 삐뚤빼뚤한 편지가 더 좋았던 밤.", date: "2026-11-03", month: "11월", person: "온 가족", image: "", emoji: "🎉", featured: false },
    ],
    quotes: [
      { id: "quote-1", quote: "올해 가장 잘한 일은, 바쁜 날에도 함께 저녁을 먹은 것!", person: "엄마" },
      { id: "quote-2", quote: "내년에도 지금처럼 서로 많이 웃게 해 주자.", person: "우리 가족" },
    ],
  };
}

export async function getFamilyYearReview(): Promise<FamilyYearReview> {
  const token = process.env.NOTION_API_KEY;
  const dataSourceId = process.env.NOTION_DATA_SOURCE_ID;
  if (!token || !dataSourceId) return sampleReview();

  const response = await fetch(`https://api.notion.com/v1/data_sources/${dataSourceId}/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": "2025-09-03",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ page_size: 100 }),
    next: { revalidate: 300 },
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Notion API 오류 (${response.status}): ${message}`);
  }

  const payload = (await response.json()) as { results?: NotionPage[] };
  const rows = (payload.results || []).map((page, index) => {
    const properties = page.properties || {};
    const title = text(findProperty(properties, aliases.title, "title"));
    const type = text(findProperty(properties, aliases.type));
    const dateProperty = findProperty(properties, aliases.date, "date");
    const date = dateProperty?.date?.start || "";
    return {
      id: page.id,
      index,
      title,
      type,
      date,
      description: text(findProperty(properties, aliases.description)),
      image: image(findProperty(properties, aliases.image)),
      person: text(findProperty(properties, aliases.person)),
      value: text(findProperty(properties, aliases.value)),
      unit: text(findProperty(properties, aliases.unit)),
      emoji: text(findProperty(properties, aliases.emoji)),
      featured: findProperty(properties, aliases.featured)?.checkbox || false,
      order: findProperty(properties, aliases.order)?.number ?? index,
    };
  });

  const settings = new Map(
    rows.filter((row) => ["설정", "setting", "settings"].includes(row.type.toLowerCase()))
      .map((row) => [row.title.toLowerCase(), row.value || row.description || row.image]),
  );
  const setting = (ko: string, en: string, fallback: string) => settings.get(ko) || settings.get(en) || fallback;
  const stats = rows.filter((row) => ["통계", "stat", "stats"].includes(row.type.toLowerCase()));
  const quotes = rows.filter((row) => ["한마디", "인용", "quote", "quotes"].includes(row.type.toLowerCase()));
  const memories = rows.filter((row) => ["추억", "기억", "memory", "memories"].includes(row.type.toLowerCase()));

  return {
    configured: true,
    year: setting("연도", "year", String(new Date().getFullYear())),
    familyName: setting("가족 이름", "family name", "우리 가족"),
    title: setting("한 해 제목", "review title", "함께여서 더 반짝였던 한 해"),
    intro: setting("소개", "intro", "우리 가족이 함께 만든 소중한 순간들을 돌아봅니다."),
    heroImage: setting("대표 사진", "hero image", ""),
    stats: stats.map((row) => ({ label: row.title, value: row.value, unit: row.unit, emoji: row.emoji || "✦" })),
    memories: memories.sort((a, b) => a.order - b.order).map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      date: row.date,
      month: getMonth(row.date),
      person: row.person,
      image: row.image,
      emoji: row.emoji || "✨",
      featured: row.featured,
    })),
    quotes: quotes.map((row) => ({ id: row.id, quote: row.description || row.value || row.title, person: row.person })),
  };
}
