import type { RoomState } from "./room";

export type PresenceMessageType = "hello" | "join" | "pres" | "sync" | "bye";

export interface PresenceMessage {
  t: PresenceMessageType;
  cid: string;
  name?: string;
  host?: boolean;
  br?: string;
}

export interface StateMessage {
  t: "state";
  from: string;
  br: string;
  s: RoomState;
}

export interface SubmissionMessage {
  t: "sub";
  room: string;
  pid: string;
  pick: [number, number];
  pickRound: number;
  at: number;
}

export interface TelepathyPickMessage {
  t: "telePick";
  room: string;
  pid: string;
  qIdx: number;
  choice: "A" | "B";
  at: number;
}

export type RoomMessage = PresenceMessage | StateMessage | SubmissionMessage | TelepathyPickMessage | { t: string; [key: string]: unknown };
