export interface Card { r: number; s: number }
export interface HandEvaluation { cat: number; score: number[]; name: string }

const RANK: Record<number, string> = { 2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9", 10: "10", 11: "J", 12: "Q", 13: "K", 14: "A" };

export function evaluateHand(cards: Card[]): HandEvaluation {
  if (cards.length !== 5) throw new Error("포커 패는 정확히 5장이어야 합니다.");
  const ranks = cards.map((card) => card.r).sort((a, b) => b - a);
  const flush = cards.every((card) => card.s === cards[0].s);
  const count = new Map<number, number>();
  ranks.forEach((rank) => count.set(rank, (count.get(rank) ?? 0) + 1));
  const groups = [...count].map(([r, n]) => ({ r, n })).sort((a, b) => b.n - a.n || b.r - a.r);
  const unique = [...new Set(ranks)];
  const regularStraight = unique.length === 5 && unique[0] - unique[4] === 4;
  const wheelStraight = unique.join(",") === "14,5,4,3,2";
  const straight = regularStraight || wheelStraight;
  const straightHigh = wheelStraight ? 5 : unique[0];

  if (straight && flush) return { cat: 8, score: [8, straightHigh], name: `스트레이트 플러시${straightHigh === 14 ? " (로열)" : ` (${RANK[straightHigh]})`}` };
  if (groups[0].n === 4) return { cat: 7, score: [7, groups[0].r, groups[1].r], name: `포카드 (${RANK[groups[0].r]})` };
  if (groups[0].n === 3 && groups[1].n === 2) return { cat: 6, score: [6, groups[0].r, groups[1].r], name: `풀하우스 (${RANK[groups[0].r]}, ${RANK[groups[1].r]})` };
  if (flush) return { cat: 5, score: [5, ...ranks], name: `플러시 (${RANK[ranks[0]]})` };
  if (straight) return { cat: 4, score: [4, straightHigh], name: `스트레이트 (${wheelStraight ? "A-5" : RANK[straightHigh]})` };
  if (groups[0].n === 3) return { cat: 3, score: [3, groups[0].r, ...groups.slice(1).map((group) => group.r)], name: `트리플 (${RANK[groups[0].r]})` };
  if (groups[0].n === 2 && groups[1].n === 2) {
    const pairs = [groups[0].r, groups[1].r].sort((a, b) => b - a);
    return { cat: 2, score: [2, pairs[0], pairs[1], groups[2].r], name: `투페어 (${RANK[pairs[0]]}, ${RANK[pairs[1]]})` };
  }
  if (groups[0].n === 2) return { cat: 1, score: [1, groups[0].r, ...groups.slice(1).map((group) => group.r)], name: `원페어 (${RANK[groups[0].r]})` };
  return { cat: 0, score: [0, ...ranks], name: `하이카드 (${RANK[ranks[0]]})` };
}

export function compareHands(left: HandEvaluation, right: HandEvaluation): number {
  for (let index = 0; index < Math.max(left.score.length, right.score.length); index += 1) {
    const difference = (right.score[index] ?? 0) - (left.score[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}
