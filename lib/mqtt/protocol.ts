import type { RoomState } from "@/types/room";

export function isNewerRoomState(current: RoomState, incoming: RoomState): boolean {
  if (incoming.room !== current.room || !incoming.hostId) return false;
  if (incoming.epoch > current.epoch) return true;
  if (incoming.epoch < current.epoch) return false;
  if (incoming.seq !== current.seq) return incoming.seq > current.seq;
  return incoming.updatedAt > current.updatedAt;
}

export function isAcceptableHost(
  current: RoomState,
  incoming: RoomState,
  remoteHostSeenAt: number,
  now = Date.now(),
  hostAliveMs = 20_000,
): boolean {
  if (!current.hostId || current.hostId === incoming.hostId) {
    return !current.hostKey || !incoming.hostKey || current.hostKey === incoming.hostKey;
  }
  return now - remoteHostSeenAt >= hostAliveMs;
}
