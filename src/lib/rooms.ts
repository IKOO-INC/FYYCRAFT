import { randomBytes } from "crypto";

export const MAX_PLAYERS = 5;

export interface Member {
  id: string;
  token: string;
  name: string;
  char: number;
  ready: boolean;
  send: ((data: unknown) => void) | null;
  seen: number;
}

export interface Room {
  code: string;
  hostId: string;
  started: boolean;
  members: Member[];
  touched: number;
}

const store = globalThis as typeof globalThis & { __fyyraftRooms?: Map<string, Room> };
export const rooms = (store.__fyyraftRooms ??= new Map<string, Room>());

export function sweep() {
  const now = Date.now();
  for (const [code, r] of rooms) if (now - r.touched > 30 * 60_000) rooms.delete(code);
}

export function newCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do code = Array.from(randomBytes(5), (b) => A[b % A.length]).join("");
  while (rooms.has(code));
  return code;
}

export const newId = () => randomBytes(6).toString("hex");

export const publicRoom = (r: Room) => ({
  code: r.code,
  hostId: r.hostId,
  started: r.started,
  members: r.members.map((m) => ({ id: m.id, name: m.name, char: m.char, ready: m.ready, online: !!m.send })),
});

export function broadcast(r: Room, data: unknown, except?: string) {
  for (const m of r.members) if (m.id !== except) m.send?.(data);
}

export const announce = (r: Room) => broadcast(r, { type: "room", room: publicRoom(r) });
