/*
 * Reachability test: flood-fills every story location with the real movement physics, starting in the water
 * south of it, and checks each story object can be walked or swum to. Run: npx tsx scripts/reach.ts
 */
import { CHAPTERS } from "../src/game/story";
import { stepBody, type Body, type Move } from "../src/game/physics";
import { addPlayer, createWorld, poiY } from "../src/game/sim";

let failed = 0;
for (const loc of CHAPTERS) {
  const w = createWorld();
  addPlayer(w, "a", "Raka", 0);
  w.unlocked = loc.chapter;
  w.structs = {};
  w.cells = {};
  w.rx = loc.x;
  w.rz = loc.z;
  if (loc.id === "ch2") w.flags.shipdoor = true; // opened by its puzzle
  if (loc.id === "ch5") w.flags.citydoor = true;
  const start: Body = { x: 0, y: -0.2, z: loc.radius + 8, vy: 0, swimming: true, grounded: false };
  const key = (b: Body) => `${Math.round(b.x / 0.8)},${Math.round(b.y / 0.5)},${Math.round(b.z / 0.8)}`;
  const seen = new Set([key(start)]);
  const queue: Body[] = [start];
  const left = new Set(loc.pois.map((p) => p.id));
  const moves: Partial<Move>[] = [];
  for (let i = 0; i < 8; i++) {
    const yaw = (i * Math.PI) / 4;
    moves.push({ yaw, f: 1 }, { yaw, f: 1, jump: true, up: 1 });
  }
  moves.push({ up: -1 }, { up: 1, jump: true });
  // best-first: always expand the state closest to an unreached object
  const score = (b: Body) => Math.min(...loc.pois.filter((p) => left.has(p.id)).map((p) => Math.hypot(b.x - p.x, b.z - p.z) + Math.abs(b.y - poiY(loc, p)) * 1.5));
  for (let n = 0; queue.length && left.size && n < 20000; n++) {
    let best = 0, bs = Infinity;
    for (let i = 0; i < queue.length; i++) { const v = score(queue[i]); if (v < bs) { bs = v; best = i; } }
    const from = queue.splice(best, 1)[0];
    for (const m of moves) {
      const b = { ...from };
      const move: Move = { f: 0, s: 0, up: 0, jump: false, run: false, yaw: 0, pitch: 0, speedMul: 1, fins: false, ...m };
      for (let s = 0; s < 4; s++) stepBody(w, b, move, 0.08);
      const k = key(b);
      if (seen.has(k) || Math.hypot(b.x, b.z) > loc.radius * 2 + 10 || b.y < -18) continue;
      seen.add(k);
      queue.push(b);
      for (const p of loc.pois)
        if (left.has(p.id) && Math.hypot(b.x - p.x, b.z - p.z) < 4 && Math.abs(b.y - poiY(loc, p)) < 2.5) left.delete(p.id);
    }
  }
  console.log(left.size ? "✗" : "✓", loc.name, left.size ? `unreachable: ${[...left].join(", ")}` : `all ${loc.pois.length} objects reachable`);
  failed += left.size;
}
process.exit(failed ? 1 : 0);
