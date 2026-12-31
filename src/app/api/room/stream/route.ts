import { announce, publicRoom, rooms } from "@/lib/rooms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const room = rooms.get((url.searchParams.get("code") ?? "").toUpperCase());
  const me = room?.members.find((m) => m.token === url.searchParams.get("token"));
  if (!room || !me) return new Response("Room tidak ditemukan", { status: 404 });
  const enc = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (data: unknown) => {
        try {
          // drop world snapshots for a client that cannot keep up
          const d = data as { data?: { k?: string } };
          if (d.data?.k === "snap" && (controller.desiredSize ?? 1) < -4) return;
          controller.enqueue(enc.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          close();
        }
      };
      const ping = setInterval(() => {
        room.touched = me.seen = Date.now();
        send({ type: "ping" });
      }, 10_000);
      close = () => {
        clearInterval(ping);
        if (me.send === send) {
          me.send = null;
          me.seen = Date.now();
          announce(room);
        }
        try {
          controller.close();
        } catch {}
      };
      me.send = send;
      send({ type: "room", room: publicRoom(room) });
      announce(room);
      req.signal.addEventListener("abort", () => close());
    },
    cancel() {
      close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", Connection: "keep-alive" },
  });
}
