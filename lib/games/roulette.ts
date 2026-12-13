import { MAX_PEOPLE, MAX_WEIGHT, MIN_WEIGHT } from "@/lib/config";
import type { RouletteEntry } from "@/types/room";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function parseRouletteLines(text: string): Array<Pick<RouletteEntry, "name" | "weight">> {
  const chunks = text.split(/[\n\r,;、]+/).map((value) => value.trim()).filter(Boolean);
  return chunks.slice(0, MAX_PEOPLE).flatMap((chunk) => {
    const match = chunk.match(/^(.+?)\s*[:：]\s*([-+]?\d+(?:\.\d+)?)\s*(?:배|x|%|X)?$/)
      ?? chunk.match(/^(.+?)\s+([-+]?\d+(?:\.\d+)?)\s*(?:배|x|%|X)?$/);
    const name = (match?.[1] ?? chunk.split(/[:：]/)[0]).trim().slice(0, 16);
    if (!name) return [];
    const parsed = match ? Number.parseFloat(match[2]) : 1;
    const weight = clamp(Number.isFinite(parsed) ? Math.round(parsed * 10) / 10 : 1, MIN_WEIGHT, MAX_WEIGHT);
    return [{ name, weight }];
  });
}

export function weightedWinner(entries: RouletteEntry[], random = Math.random): RouletteEntry | null {
  const total = entries.reduce((sum, entry) => sum + Math.max(0, entry.weight), 0);
  if (entries.length === 0 || total <= 0) return null;
  let cursor = random() * total;
  for (const entry of entries) {
    cursor -= Math.max(0, entry.weight);
    if (cursor <= 0) return entry;
  }
  return entries.at(-1) ?? null;
}
