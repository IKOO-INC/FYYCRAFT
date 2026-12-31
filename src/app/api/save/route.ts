import { db } from "@/db";
import { saves } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const valid = (owner: unknown): owner is string => typeof owner === "string" && /^[a-zA-Z0-9-]{16,64}$/.test(owner);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const owner = url.searchParams.get("owner");
  if (!valid(owner)) return Response.json({ error: "owner tidak valid" }, { status: 400 });
  try {
    const [row] = await db.select().from(saves).where(eq(saves.owner, owner));
    const data = url.searchParams.get("backup") ? row?.backup : row?.data;
    return Response.json({ data: data ?? null, updatedAt: row?.updatedAt ?? null });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Database tidak tersedia" }, { status: 503 });
  }
}

export async function PUT(req: Request) {
  const text = await req.text();
  if (text.length > 1_500_000) return Response.json({ error: "Save terlalu besar" }, { status: 413 });
  let body: { owner?: unknown; data?: { v?: unknown; cells?: unknown; players?: unknown } };
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "JSON tidak valid" }, { status: 400 });
  }
  const { owner, data } = body;
  if (!valid(owner) || data?.v !== 1 || !data.cells || !data.players) return Response.json({ error: "Data save tidak valid" }, { status: 400 });
  try {
    const [row] = await db.select().from(saves).where(eq(saves.owner, owner));
    const now = new Date();
    if (!row) await db.insert(saves).values({ owner, data }).onConflictDoUpdate({ target: saves.owner, set: { data, updatedAt: now } });
    else {
      const rotate = now.getTime() - row.backupAt.getTime() > 120_000 || !row.backup;
      await db.update(saves).set({ data, updatedAt: now, ...(rotate ? { backup: row.data, backupAt: now } : {}) }).where(eq(saves.owner, owner));
    }
    return Response.json({ ok: true });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Database tidak tersedia" }, { status: 503 });
  }
}
