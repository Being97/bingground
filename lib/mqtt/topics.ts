import { TOPIC_PREFIX } from "@/lib/config";

export function roomTopics(room: string) {
  const normalized = room.toUpperCase();
  return {
    state: `${TOPIC_PREFIX}${normalized}/state`,
    message: `${TOPIC_PREFIX}${normalized}/msg`,
    videoWildcard: `${TOPIC_PREFIX}${normalized}/vid/#`,
    videoChunk: (playerId: string, index: number) => `${TOPIC_PREFIX}${normalized}/vid/${playerId}/${index}`,
  } as const;
}
