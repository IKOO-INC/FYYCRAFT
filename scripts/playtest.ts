/* Headless acceptance test for the simulation. Run: npx tsx scripts/playtest.ts */
import assert from "node:assert/strict";
import { RECIPES, TECHS, BUILDS } from "../src/game/data";
import { CHAPTERS, CODES } from "../src/game/story";
import { CELL, addPlayer, applyAction, createWorld, findPoi, poiY, target, tick } from "../src/game/sim";
import type { World } from "../src/game/types";

const w: World = createWorld();
const p = addPlayer(w, "a", "Raka", 0);
const act = (a: Parameters<typeof applyAction>[2]) => applyAction(w, "a", a);
const run = (sec: number, each?: () => void) => {
  for (let i = 0; i < sec * 20; i++) {
    each?.();
    tick(w, 0.05);
  }
};
const hold = (item: string) => {
  let slot = p.hot.indexOf(item);
  if (slot < 0) {
    act({ a: "hotbar", slot: 9, item });
    slot = 9;
  }
  act({ a: "select", slot });
};
const ok = (m: string) => console.log("✓", m);
const cheat = (inv: Record<string, number>) => Object.entries(inv).forEach(([k, v]) => (p.inv[k] = (p.inv[k] ?? 0) + v));
const safe = () => Object.assign(p, { hp: 100, hunger: 90, thirst: 90, oxygen: 100 });

// 1-3: start, hook, inventory
assert.equal(Object.keys(w.cells).length, 6);
w.debris = [{ id: 9999, kind: "plank", x: 0, z: -9, rot: 0, speed: 0, phase: 0 }];
w.wind = 0;
hold("hook1");
const before = p.inv.wood;
// aim at the plank; release power chosen by sweeping
for (const power of [0.3, 0.4, 0.5, 0.6, 0.2, 0.7]) {
  if (p.inv.wood > before) break;
  w.debris = [{ id: 9999, kind: "plank", x: 0, z: -9, rot: 0, speed: 0, phase: 0 }];
  p.hook = null;
  act({ a: "throwHook", from: [0, 1.7, -0.5], dir: [0, 0, -1], power });
  run(3, () => { const d = w.debris.find((d) => d.id === 9999); if (d && p.hook?.state !== "water") { d.x = 0; d.z = -9; } });
  act({ a: "reel", on: true });
  run(5);
}
assert.ok(p.inv.wood > before, "hook should deliver wood");
ok("hook catches floating wood and it lands in the inventory");

// 4-6: craft, build, purifier, cooking
cheat({ wood: 200, plastic: 120, leaf: 80, rope: 60, scrap: 80, nail: 60, stone: 40, sand: 20, ingot: 60, circuit: 12, copper: 12, seaweed: 20 });
act({ a: "craft", id: "hammer" });
assert.ok(p.inv.hammer);
hold("hammer");
const build = (type: string, x: number, z: number, lv = 0, rot = 0) => {
  const n = Object.keys(w.cells).length + Object.keys(w.structs).length;
  hold("hammer");
  act({ a: "build", type, x, z, lv, rot });
  assert.equal(Object.keys(w.cells).length + Object.keys(w.structs).length, n + 1, `build ${type} at ${x},${z},${lv}: ${w.events.at(-1)?.text}`);
};
const sid = (type: string) => Object.values(w.structs).find((s) => s.type === type)!.id;
for (const [x, z] of [[2, 0], [2, -1], [-2, 0], [-2, -1], [0, 1], [1, 1], [-1, 1]]) build("f_wood", x, z);
ok("raft expands with new foundations");
build("wall", -2, -1, 0, 0);
build("wall", -2, -1, 0, 3);
build("door", -2, 0, 0, 2);
build("stair", 2, -1);
build("floor", -2, -1, 1);
build("floor", -1, -1, 1);
build("pillar", -1, -1, 1);

ok("house: walls, door, stair, upper floor");
build("purifier", 0, 0);
build("grill", 1, 0);
build("research", -1, 0);
const use = (type: string, cmd?: string) => {
  const s = w.structs[sid(type)];
  p.x = s.x * CELL + 1; p.z = s.z * CELL; p.y = 0.35;
  act({ a: "interact", sid: s.id, cmd });
};
use("purifier");
run(45, safe);
p.thirst = 40;
use("purifier");
assert.ok(p.thirst > 70);
ok("purifier turns sea water into drinking water");
cheat({ kembung: 3 });
use("grill"); run(25, safe); use("grill");
assert.ok(p.inv.grill_fish);
ok("grill cooks fish");

// research + recipes
for (const t of TECHS.filter((t) => !t.blueprint)) act({ a: "research", id: t.id });
assert.ok(w.techs.includes("sail") && w.techs.includes("engine"), "tiers unlock in order");
act({ a: "research", id: "receiver" });
assert.ok(!w.techs.includes("receiver"), "blueprint tech stays locked");
ok("research table unlocks tiers; blueprint tech is locked");
build("bed", -2, -1);
build("storage", -2, 0);
for (const id of ["spear1", "axe", "rod", "mask", "oxygen"]) act({ a: "craft", id });
assert.ok(p.inv.spear1 && p.inv.rod && p.inv.oxygen);
assert.equal(RECIPES.every((r) => r.out && r.cost), true);

// 7: shark attacks and can be repelled
w.time = 200;
const shark = w.shark[0];
shark.cooldown = 0; shark.t = 0;
p.x = 0; p.z = 0; p.y = 0.35;
for (let i = 0; i < 600 && shark.state !== "attack"; i++) {
  if (shark.state === "patrol") shark.cooldown = 0;
  run(0.1, safe);
}
assert.equal(shark.state, "attack");
hold("spear1");
const d = [shark.x - p.x, shark.y - 1.5, shark.z - p.z], n = Math.hypot(...d);
act({ a: "attack", from: [shark.x - (d[0] / n) * 2, shark.y - (d[1] / n) * 2, shark.z - (d[2] / n) * 2], dir: d.map((v) => v / n) });
assert.equal(shark.state, "retreat");
ok("shark attacks the raft and a spear hit drives it away");
act({ a: "use", item: "repellent" });
shark.cooldown = 1e9; // shark behaviour is covered above; keep it from eating the rest of the test raft

// farming & animals
build("crop_s", 1, -1);
cheat({ seed_greens: 1 });
use("crop_s"); use("crop_s"); run(80, safe); use("crop_s");
assert.ok(p.inv.greens);
ok("plant, water, harvest");

// fishing
hold("rod");
p.x = 0; p.z = 0;
act({ a: "cast", x: 0, z: -8 });
run(12, () => { safe(); if (p.fish && p.fish.bite > 0) act({ a: "pull" }); });
assert.ok((w.stats.fish ?? 0) >= 1);
ok("fishing rod catches fish");

// 8-10 & 14: the whole story, sailing between destinations
act({ a: "use", item: "note" });
assert.equal(w.unlocked, 1);
build("sail", 2, 0);
const sail = () => {
  const t = target(w)!;
  w.anchored = false;
  act({ a: "helm", cmd: "aim" });
  let sec = 0;
  while (w.docked !== t.id && sec < 900) {
    run(1, () => { safe(); w.weather = "clear"; });
    act({ a: "helm", cmd: "aim" });
    sec++;
  }
  assert.equal(w.docked, t.id, `raft reaches ${t.name} (now ${Math.round(w.rx)},${Math.round(w.rz)})`);
  return sec;
};
for (const ch of CHAPTERS) {
  const sec = sail();
  if (ch.chapter === 3) { build("anchor", 0, -1); use("anchor"); use("anchor"); }
  for (const poi of ch.pois) {
    const go = () => {
      safe();
      p.x = ch.x + poi.x - w.rx; p.z = ch.z + poi.z - w.rz; p.y = poiY(ch, findPoi(poi.id)!.poi); p.swimming = false;
    };
    for (const [k, v] of Object.entries(poi.need ?? {})) if (["grill_fish", "scrap", "plastic", "rope", "ingot", "circuit"].includes(k)) cheat({ [k]: v });
    go();
    act({ a: "poi", id: poi.id, answer: poi.puzzle?.answer });
    assert.ok(w.done[poi.id], `${poi.id}: ${w.events.at(-1)?.text}`);
  }
  assert.ok(w.flags[`clear${ch.chapter}`]);
  p.x = 0; p.z = 0; p.y = 0.35;
  ok(`chapter ${ch.chapter} ${ch.name} (sailed ${sec}s)`);
  if (ch.chapter === 1) {
    cheat({ wood: 20, scrap: 20, plastic: 20, nail: 20 });
    act({ a: "research", id: "receiver" });
    build("receiver", -1, 1);
    build("antenna", 0, 1);
  }
  if (ch.chapter < 8) {
    act({ a: "code", code: CODES[ch.chapter + 1] });
    assert.equal(w.unlocked, ch.chapter + 1);
  }
}
assert.ok(w.ending);
run(30, safe);
ok("ending reached and the world keeps running afterwards");

// 13: the save survives a JSON round trip and a reconnect keeps the inventory
const copy: World = JSON.parse(JSON.stringify(w));
copy.players.a.online = false;
const back = addPlayer(copy, "new-id", "Raka", 0);
assert.equal(back.inv.wood, p.inv.wood);
assert.equal(Object.keys(copy.structs).length, Object.keys(w.structs).length);
ok("save round trip + rejoin by name keeps inventory and raft");

for (const id of Object.keys(BUILDS)) assert.ok(BUILDS[id].cost);
console.log("\nAll simulation checks passed.");
