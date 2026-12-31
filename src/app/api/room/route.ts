import { MAX_PLAYERS, announce, broadcast, newCode, newId, publicRoom, rooms, sweep, type Member } from "@/lib/rooms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > 600_000) return fail("Pesan terlalu besar", 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return fail("JSON tidak valid");
  }
  const op = String(body.op);
  const token = String(body.token ?? "").slice(0, 64);
  if (token.length < 8) return fail("Token tidak valid");
  const name = String(body.name ?? "Penyintas").trim().slice(0, 16) || "Penyintas";
  const char = Math.max(0, Math.min(4, Number(body.char) || 0));
  const member = (): Member => ({ id: newId(), token, name, char, ready: false, send: null, seen: Date.now() });

  if (op === "create") {
    sweep();
    if (rooms.size > 200) return fail("Server penuh", 503);
    const m = member();
    m.ready = true;
    const room = { code: newCode(), hostId: m.id, started: false, members: [m], touched: Date.now() };
    rooms.set(room.code, room);
    return Response.json({ id: m.id, room: publicRoom(room) });
  }

  const room = rooms.get(String(body.code ?? "").toUpperCase());
  if (!room) return fail("Room tidak ditemukan", 404);
  room.touched = Date.now();
  let me = room.members.find((m) => m.token === token);

  if (op === "join") {
    if (!me) {
      // a disconnected player with the same name frees their seat
      const ghost = room.members.find((m) => m.name === name && !m.send && m.id !== room.hostId && Date.now() - m.seen > 5000);
      if (ghost) room.members = room.members.filter((m) => m !== ghost);
      if (room.members.length >= MAX_PLAYERS) return fail("Room penuh (maks. 5 pemain)", 409);
      if (room.members.some((m) => m.name === name)) return fail("Nama sudah dipakai di room ini", 409);
      me = member();
      room.members.push(me);
      announce(room);
    }
    return Response.json({ id: me.id, room: publicRoom(room) });
  }
  if (!me) return fail("Bukan anggota room", 403);
  me.seen = Date.now();

  if (op === "ready") {
    me.ready = !!body.ready;
    announce(room);
  } else if (op === "start") {
    if (me.id !== room.hostId) return fail("Hanya host", 403);
    if (room.members.some((m) => !m.ready)) return fail("Belum semua pemain siap", 409);
    room.started = true;
    announce(room);
  } else if (op === "leave") {
    room.members = room.members.filter((m) => m !== me);
    if (me.id === room.hostId) {
      broadcast(room, { type: "closed" });
      rooms.delete(room.code);
    } else announce(room);
  } else if (op === "send") {
    const to = String(body.to ?? "host");
    const msg = { type: "msg", from: me.id, data: body.data };
    if (to === "all") broadcast(room, msg, me.id);
    else room.members.find((m) => m.id === (to === "host" ? room.hostId : to))?.send?.(msg);
  } else return fail("Operasi tidak dikenal");
  return Response.json({ ok: true });
}
