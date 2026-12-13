export type TelepathyChoice = "A" | "B";

export function scoreTelepathyRound(
  participantIds: string[],
  heroId: string,
  picks: Readonly<Record<string, TelepathyChoice | undefined>>,
): string[] {
  const heroPick = picks[heroId];
  if (!heroPick) return [];
  return participantIds.filter((id) => id !== heroId && picks[id] === heroPick);
}

export function applyTelepathyScores(
  scores: Readonly<Record<string, number>>,
  matchedIds: string[],
): Record<string, number> {
  const next = { ...scores };
  matchedIds.forEach((id) => {
    next[id] = (next[id] ?? 0) + 1;
  });
  return next;
}
