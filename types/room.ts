export type RoomView = "home" | "roulette" | "games" | "game" | "telepathy" | "climbing";

export interface Player {
  id: string;
  name: string;
  color: string;
  host: boolean;
}

export interface RouletteEntry {
  id: string;
  name: string;
  color: string;
  weight: number;
}

export interface SpinHistoryEntry {
  sid: string;
  name: string;
  color: string;
  ts: number;
}

export interface PublicGameState {
  phase: string;
  [key: string]: unknown;
}

export interface RoomState {
  room: string;
  hostId: string;
  hostKey: string;
  epoch: number;
  seq: number;
  updatedAt: number;
  br: string;
  players: Player[];
  spin: RouletteEntry[];
  history: SpinHistoryEntry[];
  activeSpin: Record<string, unknown> | null;
  game: PublicGameState;
  tele?: PublicGameState;
  climb?: Record<string, unknown> | null;
  viewPing: { v: RoomView; ts: number } | null;
  closed?: boolean;
  closedAt?: number;
  by?: string;
}
