import { networkInterfaces } from "os";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const ips = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal)
    .map((n) => n!.address);
  return Response.json({ ips });
}
