import { BUILDS, CHAR_COLORS, CROPS, DISHES, FOUNDATION_HP, GRILLABLE, ITEMS, RECIPES, TECHS, itemName, type Inv } from "./data";
import { CHAPTERS, CODES, ENDING, OPENING_NOTE, type Location, type Poi } from "./story";
import { heightAt, locationById, nearbyLocations, nodesFor } from "./terrain";
import type { Action, Animal, Debris, GameEvent, Player, Shark, Struct, World } from "./types";

export const CELL = 2;
export const DECK = 0.35;
export const LEVEL = 2.4;
export const levelY = (lv: number) => DECK + lv * LEVEL;
export const ck = (x: number, z: number) => `${x},${z}`;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/* ---------------- creation ---------------- */
export function createWorld(): World {
  const w: World = {
    v: 1, time: 0, clock: 0.3, weather: "clear", weatherT: 220, rx: 0, rz: 0, vx: 0, vz: 0,
    wind: Math.PI, heading: Math.PI, anchored: false, autopilot: false, docked: "",
    cells: {}, structs: {}, storage: {}, quest: {}, players: {}, debris: [], shark: [], animals: [],
    unlocked: 0, done: {}, flags: {}, blueprints: [], techs: [], recipes: ["getuk", "sup_kelapa"], codes: [],
    harvested: {}, stats: {}, visited: {}, events: [], chat: [], ending: false, nextId: 1, spawnT: 0, stream: 0,
  };
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 0; z++) w.cells[ck(x, z)] = { t: "f_wood", hp: 60 };
  w.shark.push({ id: w.nextId++, x: 18, y: -0.6, z: 0, yaw: 0, state: "patrol", t: 0, hp: 100, target: "", cooldown: 150, bite: 0, angle: 0 });
  for (let i = 0; i < 26; i++) spawnDebris(w, rand(-18, 18), rand(-32, 14));
  return w;
}

export function addPlayer(w: World, id: string, name: string, char: number): Player {
  let p = w.players[id];
  if (!p) {
    // A returning player (new connection, same name) gets the old body and inventory back.
    const old = Object.values(w.players).find((o) => o.name === name && !o.online);
    if (old) {
      delete w.players[old.id];
      old.id = id;
      p = w.players[id] = old;
    }
  }
  if (!p) {
    const n = Object.keys(w.players).length;
    p = w.players[id] = {
      id, name, char: char % CHAR_COLORS.length, online: true, x: ((n % 3) - 1) * 1.4, y: DECK, z: n > 2 ? -1.6 : 0, yaw: 0, pitch: -0.15,
      hp: 100, hunger: 90, thirst: 85, stamina: 100, oxygen: 30,
      inv: { hook1: 1, wood: 6, plastic: 6, leaf: 8, note: 1, coconut: 2 },
      hot: ["hook1", "coconut", "note", null, null, null, null, null, null, null], sel: 0, dur: {},
      hook: null, fish: null, moving: false, running: false, swimming: false, under: false, swing: 0, spawn: null, tp: 0, hurt: 0,
    };
  }
  p.online = true;
  p.name = name;
  p.tp++;
  return p;
}

/* ---------------- helpers ---------------- */
export function emit(w: World, e: Omit<GameEvent, "n">) {
  w.events.push({ ...e, n: w.nextId++ });
  if (w.events.length > 40) w.events.splice(0, w.events.length - 40);
}
const toast = (w: World, to: string | undefined, text: string) => emit(w, { kind: "toast", to, text });
const sfx = (w: World, name: string, x = 0, y = 0, z = 0, to?: string) => emit(w, { kind: "sfx", sfx: name, x, y, z, to });
const stat = (w: World, k: string, n = 1) => { w.stats[k] = (w.stats[k] ?? 0) + n; };

export const has = (inv: Inv, cost: Inv) => Object.entries(cost).every(([k, v]) => (inv[k] ?? 0) >= v);

export function take(p: Player, id: string, n = 1) {
  p.inv[id] = (p.inv[id] ?? 0) - n;
  if (p.inv[id] <= 0) {
    delete p.inv[id];
    delete p.dur[id];
    p.hot = p.hot.map((h) => (h === id ? null : h));
  }
}
const pay = (p: Player, cost: Inv) => Object.entries(cost).forEach(([k, v]) => take(p, k, v));

export function give(w: World, p: Player, id: string, n = 1) {
  const def = ITEMS[id];
  if (!def) return;
  if (def.cat === "quest" && id !== "note") {
    w.quest[id] = (w.quest[id] ?? 0) + n;
    return;
  }
  const had = (p.inv[id] ?? 0) > 0;
  p.inv[id] = (p.inv[id] ?? 0) + n;
  if (!had && def.cat !== "material" && !p.hot.includes(id)) {
    const slot = p.hot.indexOf(null);
    if (slot >= 0) p.hot[slot] = id;
  }
}
const giveAll = (w: World, p: Player, inv: Inv) => Object.entries(inv).forEach(([k, v]) => give(w, p, k, v));
export const describe = (inv: Inv) => Object.entries(inv).map(([k, v]) => `+${v} ${itemName(k)}`).join(", ");

function wear(w: World, p: Player, id: string) {
  const max = ITEMS[id]?.durability;
  if (!max || max > 999) return;
  p.dur[id] = (p.dur[id] ?? max) - 1;
  if (p.dur[id] <= 0) {
    delete p.dur[id];
    take(p, id);
    toast(w, p.id, `${itemName(id)} rusak!`);
    sfx(w, "break", p.x, p.y, p.z, p.id);
  }
}

export const held = (p: Player) => p.hot[p.sel];
export const maxOxygen = (p: Player) => 30 + (p.inv.mask ? 15 : 0) + (p.inv.oxygen ? 45 : 0) + (p.inv.divegear ? 120 : 0);
export const structList = (w: World) => Object.values(w.structs);
export const structAt = (w: World, x: number, z: number, lv: number, place: string) =>
  structList(w).find((s) => s.x === x && s.z === z && s.lv === lv && BUILDS[s.type].place === place);
const hasStruct = (w: World, ...types: string[]) => structList(w).some((s) => types.includes(s.type));

export function raftExtent(w: World) {
  let m = 3;
  for (const k in w.cells) {
    const [x, z] = k.split(",").map(Number);
    m = Math.max(m, Math.hypot(x, z) * CELL + 1.4);
  }
  return m;
}

export const playerOnRaft = (w: World, p: Player) => {
  const x = Math.round(p.x / CELL), z = Math.round(p.z / CELL);
  return !p.swimming && p.y >= DECK - 0.3 && (!!w.cells[ck(x, z)] || structList(w).some((s) => s.x === x && s.z === z && BUILDS[s.type].place === "floor"));
};

/* ---------------- building rules ---------------- */
export function normalizeEdge(x: number, z: number, rot: number): [number, number, number] {
  if (rot === 2) return [x, z + 1, 0];
  if (rot === 3) return [x - 1, z, 1];
  return [x, z, rot];
}

const floorAt = (w: World, x: number, z: number, lv: number) => structAt(w, x, z, lv, "floor");
/** Is there something to stand on at this cell and level? */
export const baseAt = (w: World, x: number, z: number, lv: number) => (lv === 0 ? !!w.cells[ck(x, z)] || !!floorAt(w, x, z, 0) : !!floorAt(w, x, z, lv));

function supported(w: World, x: number, z: number, lv: number) {
  const below = lv - 1;
  return structList(w).some((s) => {
    if (s.lv !== below) return false;
    const pl = BUILDS[s.type].place;
    if (pl === "object") return s.x === x && s.z === z && ["pillar", "stair", "ladder"].includes(s.type);
    if (pl !== "edge") return false;
    const [dx, dz] = s.rot === 0 ? [0, -1] : [1, 0];
    return (s.x === x && s.z === z) || (s.x + dx === x && s.z + dz === z);
  });
}

export function canBuild(w: World, type: string, x: number, z: number, lv: number, rot: number): string | null {
  const def = BUILDS[type];
  if (!def) return "Tidak dikenal";
  if (def.tech && !w.techs.includes(def.tech)) return "Perlu riset";
  if (lv < 0 || lv > 3 || Math.abs(x) > 24 || Math.abs(z) > 24) return "Terlalu jauh";
  if (def.place === "foundation") {
    if (lv !== 0) return "Fondasi hanya di permukaan laut";
    if (w.cells[ck(x, z)] || floorAt(w, x, z, 0)) return "Sudah terisi";
    if (!DIRS.some(([dx, dz]) => w.cells[ck(x + dx, z + dz)])) return "Harus menempel ke rakit";
    for (const l of nearbyLocations(w.rx + x * CELL, w.rz + z * CELL, w.unlocked, 4)) {
      const lx = w.rx + x * CELL - l.x, lz = w.rz + z * CELL - l.z;
      if (heightAt(l, lx, lz) > -0.6 || l.solids.some((s) => s.y1 > -0.5 && Math.abs(s.x - lx) < s.w / 2 + 1 && Math.abs(s.z - lz) < s.d / 2 + 1)) return "Terhalang daratan";
    }
    return null;
  }
  if (def.place === "floor") {
    if (floorAt(w, x, z, lv)) return "Sudah terisi";
    if (type === "bridge" && lv === 0) {
      if (w.cells[ck(x, z)]) return "Sudah ada fondasi";
      return DIRS.some(([dx, dz]) => baseAt(w, x + dx, z + dz, 0)) ? null : "Harus menempel ke rakit";
    }
    if (lv === 0) return "Bangun di tingkat atas (lihat dari lantai atas / pakai tombol tingkat)";
    const adj = DIRS.some(([dx, dz]) => floorAt(w, x + dx, z + dz, lv));
    return supported(w, x, z, lv) || adj ? null : "Butuh tiang/dinding penopang";
  }
  if (def.place === "edge") {
    const [ex, ez, er] = normalizeEdge(x, z, rot);
    const [dx, dz] = er === 0 ? [0, -1] : [1, 0];
    if (!baseAt(w, ex, ez, lv) && !baseAt(w, ex + dx, ez + dz, lv)) return "Butuh lantai";
    return structList(w).some((s) => BUILDS[s.type].place === "edge" && s.x === ex && s.z === ez && s.lv === lv && s.rot === er) ? "Sudah terisi" : null;
  }
  if (!baseAt(w, x, z, lv)) return "Butuh lantai";
  if (structAt(w, x, z, lv, "object")) return "Sudah terisi";
  return null;
}

function connectedWithout(w: World, key: string) {
  const keys = Object.keys(w.cells).filter((k) => k !== key);
  if (!keys.length) return false;
  const seen = new Set([keys[0]]);
  const queue = [keys[0]];
  while (queue.length) {
    const [x, z] = queue.pop()!.split(",").map(Number);
    for (const [dx, dz] of DIRS) {
      const k = ck(x + dx, z + dz);
      if (k !== key && w.cells[k] && !seen.has(k)) {
        seen.add(k);
        queue.push(k);
      }
    }
  }
  return seen.size === keys.length;
}

function destroyCell(w: World, key: string) {
  const [x, z] = key.split(",").map(Number);
  delete w.cells[key];
  for (const s of structList(w)) if (s.x === x && s.z === z && s.lv === 0 && BUILDS[s.type].place === "object") delete w.structs[s.id];
}

/* ---------------- story ---------------- */
export const target = (w: World): Location | null => (w.unlocked ? CHAPTERS[w.unlocked - 1] : null);
export const chapterDone = (w: World, ch: number) => CHAPTERS[ch - 1].pois.every((p) => p.optional || w.done[p.id]);

export function findPoi(id: string): { loc: Location; poi: Poi } | null {
  for (const loc of CHAPTERS) {
    const poi = loc.pois.find((p) => p.id === id);
    if (poi) return { loc, poi };
  }
  return null;
}
export const poiY = (l: Location, p: Poi) => p.y ?? heightAt(l, p.x, p.z);

function doPoi(w: World, p: Player, id: string, answer?: number[]) {
  const found = findPoi(id);
  if (!found) return;
  const { loc, poi } = found;
  if (loc.chapter > w.unlocked) return;
  if (dist(p.x + w.rx - loc.x, p.z + w.rz - loc.z, poi.x, poi.z) > 6 || Math.abs(p.y - poiY(loc, poi)) > 4) return;
  const story = (text: string) => emit(w, { kind: "story", to: p.id, title: poi.label, text });
  if (w.done[id]) return story(poi.text);
  const missing = (poi.requires ?? []).filter((r) => !w.done[r]);
  if (missing.length) return toast(w, p.id, `Belum bisa. Selesaikan dulu: ${missing.map((m) => findPoi(m)?.poi.label).join(", ")}`);
  if (poi.need) {
    const lacking = Object.entries(poi.need).filter(([k, v]) => (ITEMS[k].cat === "quest" ? (w.quest[k] ?? 0) : (p.inv[k] ?? 0)) < v);
    if (lacking.length) return story(`${poi.kind === "npc" ? poi.text + "\n\n" : ""}Dibutuhkan: ${lacking.map(([k, v]) => `${v} ${itemName(k)}`).join(", ")}`);
  }
  if (poi.puzzle) {
    if (!answer) return;
    if (answer.join() !== poi.puzzle.answer.join()) {
      sfx(w, "break", p.x, p.y, p.z, p.id);
      return toast(w, p.id, `Urutan salah. Petunjuk: ${poi.puzzle.hint}`);
    }
  }
  for (const [k, v] of Object.entries(poi.need ?? {})) {
    if (ITEMS[k].cat === "quest") {
      w.quest[k] -= v;
      if (w.quest[k] <= 0) delete w.quest[k];
    } else take(p, k, v);
  }
  w.done[id] = true;
  if (id === "c2door") w.flags.shipdoor = true;
  if (id === "c5puzzle") w.flags.citydoor = true;
  if (poi.give) {
    giveAll(w, p, poi.give);
    toast(w, p.id, describe(poi.give));
  }
  for (const bp of poi.blueprint ?? []) if (!w.blueprints.includes(bp)) {
    w.blueprints.push(bp);
    toast(w, undefined, `Cetak biru baru: ${TECHS.find((t) => t.id === bp)?.name}`);
  }
  for (const r of poi.recipes ?? []) if (!w.recipes.includes(r)) {
    w.recipes.push(r);
    toast(w, undefined, `Resep baru: ${itemName(r)}`);
  }
  sfx(w, "quest", p.x, p.y, p.z);
  story(poi.text);
  if (!poi.optional && chapterDone(w, loc.chapter) && !w.flags[`clear${loc.chapter}`]) {
    w.flags[`clear${loc.chapter}`] = true;
    if (loc.chapter === 8) {
      w.ending = true;
      emit(w, { kind: "ending", title: "TAMAT — Nusa Harapan", text: ENDING });
    } else {
      const code = CODES[loc.chapter + 1];
      w.codes.push(code);
      toast(w, undefined, `Bab ${loc.chapter} selesai! Kode koordinat berikutnya: ${code}. Masukkan di Penerima Radio di rakitmu.`);
    }
  }
}

/* ---------------- debris ---------------- */
const KINDS = ["plank", "plastic", "leaf", "scrap", "barrel", "crate", "bottle"];
const STREAMS = [
  [52, 18, 18, 5, 3, 1, 3], // wood
  [20, 50, 16, 5, 3, 1, 5], // plastic
  [25, 22, 24, 10, 14, 2, 3], // barrels
  [22, 22, 18, 20, 8, 6, 4], // rare goods
];

function spawnDebris(w: World, x: number, z: number, kind?: string) {
  if (!kind) {
    const weights = STREAMS[w.stream];
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    kind = KINDS.find((_, i) => (r -= weights[i]) <= 0) ?? "plank";
  }
  w.debris.push({ id: w.nextId++, kind, x, z, rot: rand(0, 6.28), speed: rand(0.75, 1.25), phase: rand(0, 6.28) });
}

export function debrisLoot(kind: string): Inv {
  const loot: Inv = {};
  const add = (k: string, n = 1) => { loot[k] = (loot[k] ?? 0) + n; };
  if (kind === "plank") add("wood", Math.random() < 0.3 ? 2 : 1);
  else if (kind === "plastic") add("plastic", Math.random() < 0.3 ? 2 : 1);
  else if (kind === "leaf") add("leaf", 2);
  else if (kind === "scrap") add("scrap");
  else if (kind === "bottle") {
    add("plastic");
    if (Math.random() < 0.6) add("rope");
    if (Math.random() < 0.5) add(pick(["seed_greens", "seed_chili", "seed_cassava", "seed_yam"]));
  } else {
    const big = kind === "crate";
    for (let i = 0; i < (big ? 7 : 4); i++) add(pick(["wood", "plastic", "leaf", "scrap", "rope"]));
    add("nail", big ? 4 : 2);
    if (big) {
      add("scrap", 2);
      if (Math.random() < 0.6) add(pick(["ingot", "copper", "battery"]), 1);
      if (Math.random() < 0.3) add("circuit");
      add(pick(["seed_banana", "seed_coconut", "seed_herb", "seed_yam"]));
    } else if (Math.random() < 0.3) add(pick(["coconut", "cassava", "yam", "stone"]), 2);
  }
  return loot;
}

function collect(w: World, p: Player, ids: number[]) {
  const total: Inv = {};
  for (const id of ids) {
    const i = w.debris.findIndex((d) => d.id === id);
    if (i < 0) continue;
    const loot = debrisLoot(w.debris[i].kind);
    w.debris.splice(i, 1);
    for (const k in loot) total[k] = (total[k] ?? 0) + loot[k];
    stat(w, "collected");
  }
  if (Object.keys(total).length) {
    giveAll(w, p, total);
    toast(w, p.id, describe(total));
    sfx(w, "pickup", p.x, p.y, p.z, p.id);
  }
}

/* ---------------- structures ---------------- */
const PURIFY: Record<string, { time: number; cups: number; thirst: number }> = {
  purifier: { time: 35, cups: 1, thirst: 35 }, purifier2: { time: 24, cups: 2, thirst: 40 },
  purifier3: { time: 16, cups: 3, thirst: 50 }, waterauto: { time: 12, cups: 6, thirst: 50 },
};
const GRILL_SLOTS: Record<string, number> = { grill: 1, grill2: 3, kitchen: 5 };

export function promptFor(w: World, p: Player, s: Struct): string {
  const d = BUILDS[s.type];
  if (PURIFY[s.type]) return s.charges ? `Minum (${s.charges})` : (s.timer ?? 0) > 0 ? `Menyuling… ${Math.ceil(s.timer!)}s` : "Isi air laut";
  if (GRILL_SLOTS[s.type]) {
    const done = s.items?.filter((i) => i.t <= 0).length ?? 0;
    if (done) return `Ambil masakan (${done})`;
    if (s.type === "kitchen") return "Masak";
    const cooking = s.items?.[0] ? ` — matang ${Math.ceil(Math.max(0, s.items[0].t))}s` : "";
    return `Panggang${cooking}`;
  }
  if (s.type === "pot") return s.items?.length ? (s.items[0].t <= 0 ? `Ambil ${itemName(s.items[0].out)}` : `Memasak… ${Math.ceil(s.items[0].t)}s`) : "Masak";
  if (s.type === "smelter") return s.items?.length ? (s.items[0].t <= 0 ? "Ambil batang logam" : `Melebur… ${Math.ceil(s.items[0].t)}s`) : "Lebur (1 bijih + 1 kayu)";
  if (s.type === "charger") return s.items?.length ? (s.items[0].t <= 0 ? "Ambil baterai" : `Mengisi… ${Math.ceil(s.items[0].t)}s`) : "Isi (1 tembaga + 1 plastik)";
  if (d.icon === "seed") return !s.seed ? "Tanam benih" : (s.grow ?? 0) >= 1 ? `Panen ${itemName(CROPS[s.seed].out)}` : `${(s.water ?? 0) > 0 ? "Tumbuh" : "Siram"} ${Math.floor((s.grow ?? 0) * 100)}%`;
  if (s.type === "net" || s.type === "trap") return `Ambil tangkapan (${Object.values(s.got ?? {}).reduce((a, b) => a + b, 0)})`;
  if (s.type === "pen") {
    const n = s.animals?.length ?? 0;
    const ready = Object.values(s.got ?? {}).reduce((a, b) => a + b, 0);
    return ready ? `Ambil hasil ternak (${ready})` : n ? `Beri makan ${n} hewan (daun)` : "Kandang kosong — dekati hewan jinak di pulau";
  }
  if (s.type === "research") return "Riset";
  if (s.type === "storage") return "Buka peti";
  if (s.type === "bed" || s.type === "hammock" || s.type === "strawbed") return "Istirahat & simpan titik bangun";
  if (s.type === "door") return s.open ? "Tutup pintu" : "Buka pintu";
  if (s.type === "sail") return s.on ? "Gulung layar" : "Bentangkan layar";
  if (s.type === "anchor") return w.anchored ? "Angkat jangkar" : "Turunkan jangkar";
  if (s.type === "rudder" || s.type === "compass") return "Kemudi";
  if (s.type === "receiver") return "Radio";
  if (s.type === "navconsole") return w.autopilot ? "Matikan autopilot" : "Aktifkan autopilot";
  if (s.type === "engine" || s.type === "engine_l") return (s.fuel ?? 0) <= 0 ? "Isi bahan bakar (5 kayu / 1 baterai)" : s.on ? `Matikan mesin (${Math.ceil(s.fuel!)}s)` : "Nyalakan mesin";
  if (s.type === "sign") return "Tulis papan";
  return d.name;
}

function takeItems(w: World, p: Player, s: Struct) {
  const done = (s.items ?? []).filter((i) => i.t <= 0);
  if (!done.length) return false;
  for (const i of done) {
    give(w, p, i.out);
    toast(w, p.id, `+1 ${itemName(i.out)}`);
    stat(w, "meals");
  }
  s.items = s.items!.filter((i) => i.t > 0);
  sfx(w, "pickup", p.x, p.y, p.z, p.id);
  return true;
}

function interact(w: World, p: Player, s: Struct, cmd?: string) {
  if (dist(p.x, p.z, s.x * CELL, s.z * CELL) > 6) return;
  const sx = s.x * CELL, sy = levelY(s.lv), sz = s.z * CELL;
  const need = (cost: Inv) => {
    if (has(p.inv, cost)) {
      pay(p, cost);
      return true;
    }
    toast(w, p.id, `Butuh ${Object.entries(cost).map(([k, v]) => `${v} ${itemName(k)}`).join(", ")}`);
    return false;
  };
  const pure = PURIFY[s.type];
  if (pure) {
    if (s.charges) {
      s.charges--;
      p.thirst = Math.min(100, p.thirst + pure.thirst);
      sfx(w, "drink", sx, sy, sz);
      stat(w, "drinks");
    } else if (!((s.timer ?? 0) > 0)) {
      s.timer = pure.time;
      sfx(w, "splash", sx, sy, sz);
    }
    return;
  }
  if (GRILL_SLOTS[s.type] || s.type === "pot") {
    s.items ??= [];
    if (takeItems(w, p, s)) return;
    if (cmd?.startsWith("dish:")) {
      const dish = DISHES.find((d) => d.id === cmd.slice(5));
      if (!dish || (s.type !== "pot" && s.type !== "kitchen")) return;
      if (dish.needsRecipe && !w.recipes.includes(dish.id)) return toast(w, p.id, "Resep belum ditemukan");
      if (s.items.length >= (s.type === "pot" ? 1 : GRILL_SLOTS.kitchen)) return toast(w, p.id, "Masih penuh");
      if (need(dish.cost)) s.items.push({ out: dish.out, t: dish.time });
      return;
    }
    if (s.type === "pot") return;
    const sel = held(p);
    const raw = sel && GRILLABLE[sel] ? sel : Object.keys(p.inv).find((k) => GRILLABLE[k]);
    if (!raw) return toast(w, p.id, "Tidak ada ikan, daging, atau ubi untuk dipanggang");
    if (s.items.length >= GRILL_SLOTS[s.type]) return toast(w, p.id, "Panggangan penuh");
    take(p, raw);
    s.items.push({ out: GRILLABLE[raw], t: s.type === "grill" ? 22 : 16 });
    sfx(w, "sizzle", sx, sy, sz);
    return;
  }
  if (s.type === "smelter" || s.type === "charger") {
    s.items ??= [];
    if (takeItems(w, p, s)) return;
    if (s.items.length) return;
    if (need(s.type === "smelter" ? { ore: 1, wood: 1 } : { copper: 1, plastic: 1 })) s.items.push({ out: s.type === "smelter" ? "ingot" : "battery", t: s.type === "smelter" ? 20 : 35 });
    return;
  }
  if (BUILDS[s.type].icon === "seed") {
    if (!s.seed) {
      const sel = held(p);
      const seed = sel && CROPS[sel] ? sel : Object.keys(p.inv).find((k) => CROPS[k]);
      if (!seed) return toast(w, p.id, "Kamu belum punya benih");
      take(p, seed);
      Object.assign(s, { seed, grow: 0, water: 0 });
      sfx(w, "place", sx, sy, sz);
    } else if ((s.grow ?? 0) >= 1) {
      const c = CROPS[s.seed];
      const qty = c.qty * (s.type === "crop_l" ? 3 : 1);
      give(w, p, c.out, qty);
      give(w, p, c.seed, Math.random() < 0.4 ? 2 : 1);
      toast(w, p.id, `+${qty} ${itemName(c.out)} dan benih`);
      stat(w, "harvests");
      s.seed = undefined;
      s.grow = 0;
    } else {
      s.water = 90;
      sfx(w, "splash", sx, sy, sz);
    }
    return;
  }
  if (s.type === "net" || s.type === "trap" || s.type === "pen") {
    if (s.got && Object.keys(s.got).length) {
      giveAll(w, p, s.got);
      toast(w, p.id, describe(s.got));
      s.got = {};
      sfx(w, "pickup", sx, sy, sz, p.id);
    } else if (s.type === "pen" && s.animals?.length) {
      const food = ["leaf", "greens", "banana"].find((k) => p.inv[k]);
      if (!food) return toast(w, p.id, "Butuh daun, sayur, atau pisang untuk pakan");
      take(p, food);
      s.animals.forEach((a) => (a.fed = 240));
      toast(w, p.id, "Ternak sudah diberi makan");
    }
    return;
  }
  if (s.type === "bed" || s.type === "hammock" || s.type === "strawbed") {
    p.spawn = { x: s.x, z: s.z, lv: s.lv };
    p.hp = Math.min(100, p.hp + (s.type === "bed" ? 20 : 12));
    if (w.clock > 0.75 || w.clock < 0.2) w.clock = 0.24;
    return toast(w, p.id, "Titik bangun disimpan. Kamu merasa segar.");
  }
  if (s.type === "door") s.open = !s.open;
  if (s.type === "sail") s.on = !s.on;
  if (s.type === "anchor" || s.type === "winch") {
    w.anchored = !w.anchored;
    sfx(w, "splash", sx, sy, sz);
    toast(w, p.id, w.anchored ? "Jangkar diturunkan — rakit diam di tempat." : "Jangkar diangkat — rakit hanyut lagi.");
  }
  if (s.type === "navconsole") {
    if (!target(w)) return toast(w, p.id, "Belum ada tujuan");
    w.autopilot = !w.autopilot;
  }
  if (s.type === "engine" || s.type === "engine_l") {
    if ((s.fuel ?? 0) <= 0) {
      if (p.inv.battery) {
        take(p, "battery");
        s.fuel = 240;
      } else if (need({ wood: 5 })) s.fuel = 90;
      else return;
      s.on = true;
    } else s.on = !s.on;
    sfx(w, "engine", sx, sy, sz);
  }
  if (s.type === "sign" && cmd?.startsWith("text:")) s.text = cmd.slice(5, 45);
}

/* ---------------- damage ---------------- */
function hurt(w: World, p: Player, dmg: number) {
  p.hp -= dmg;
  p.hurt++;
  sfx(w, "hurt", p.x, p.y, p.z, p.id);
}

function respawn(w: World, p: Player) {
  const s = p.spawn && baseAt(w, p.spawn.x, p.spawn.z, p.spawn.lv) ? p.spawn : null;
  const first = Object.keys(w.cells)[0].split(",").map(Number);
  p.x = (s ? s.x : first[0]) * CELL;
  p.z = (s ? s.z : first[1]) * CELL;
  p.y = levelY(s?.lv ?? 0);
  Object.assign(p, { hp: 70, hunger: Math.max(p.hunger, 45), thirst: Math.max(p.thirst, 45), oxygen: maxOxygen(p), swimming: false, under: false, hook: null });
  for (const k in p.inv) if (ITEMS[k].cat === "material") p.inv[k] = Math.ceil(p.inv[k] * 0.8);
  p.tp++;
  toast(w, p.id, "Kamu pingsan dan terbangun di rakit. Sebagian bahan hanyut.");
}

/* ---------------- actions ---------------- */
export function applyAction(w: World, pid: string, m: Action) {
  const p = w.players[pid];
  if (!p) return;
  switch (m.a) {
    case "move": {
      if (![m.x, m.y, m.z, m.yaw, m.pitch].every(Number.isFinite)) return;
      Object.assign(p, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: m.pitch, moving: m.moving, running: m.running, swimming: m.swimming, under: m.under });
      return;
    }
    case "select":
      p.sel = Math.max(0, Math.min(9, m.slot | 0));
      p.hook = null;
      p.fish = null;
      return;
    case "hotbar":
      if (m.slot >= 0 && m.slot < 10 && (!m.item || p.inv[m.item])) {
        p.hot = p.hot.map((h) => (h === m.item ? null : h));
        p.hot[m.slot] = m.item;
      }
      return;
    case "throwHook": {
      const item = held(p);
      if (!item || ITEMS[item].tool !== "hook" || p.hook) return;
      const tier = ITEMS[item].tier!;
      const sp = 7 + 11 * Math.max(0, Math.min(1, m.power)) * (1 + (tier - 1) * 0.18);
      p.hook = { x: m.from[0], y: m.from[1], z: m.from[2], vx: m.dir[0] * sp, vy: m.dir[1] * sp + 3, vz: m.dir[2] * sp, state: "fly", reeling: false, tier, age: 0, ids: [] };
      p.swing++;
      sfx(w, "throw", p.x, p.y, p.z);
      return;
    }
    case "reel":
      if (p.hook) p.hook.reeling = m.on;
      return;
    case "pickup": {
      const d = w.debris.find((d) => d.id === m.id);
      if (d && dist(p.x, p.z, d.x, d.z) < 4 && p.y < 2) collect(w, p, [d.id]);
      return;
    }
    case "harvest": {
      const l = locationById(m.loc);
      const n = l && nodesFor(l).find((n) => n.id === m.node);
      if (!l || !n || (w.harvested[n.id] ?? 0) > w.time) return;
      if (dist(p.x + w.rx - l.x, p.z + w.rz - l.z, n.x, n.z) > 5) return;
      const axe = held(p) === "axe" ? 2 : 1;
      const loot: Inv = {};
      if (n.type === "palm") Object.assign(loot, { wood: 3 * axe, leaf: 4, coconut: 2, ...(Math.random() < 0.3 ? { seed_coconut: 1 } : {}) });
      else if (n.type === "tree") Object.assign(loot, { wood: 5 * axe, leaf: 2, ...(Math.random() < 0.3 ? { seed_banana: 1, banana: 2 } : {}) });
      else if (n.type === "rock") loot.stone = 3 * axe;
      else if (n.type === "bush") Object.assign(loot, { [pick(["banana", "cassava", "greens", "chili", "herb", "yam"])]: 2, [pick(Object.keys(CROPS))]: 1 });
      else if (n.type === "ore") loot.ore = 2 * axe;
      else if (n.type === "copper") loot.copper = 2 * axe;
      else if (n.type === "seaweed") loot.seaweed = 2;
      else if (n.type === "coral") Object.assign(loot, { seaweed: 1, stone: 1 });
      else if (n.type === "sand") loot.sand = 3;
      else if (n.type === "wreck") Object.assign(loot, { scrap: 3 * axe, nail: 2 });
      else Object.assign(loot, { rope: 3, scrap: 2, ingot: 2, copper: 1, ...(Math.random() < 0.5 ? { circuit: 1 } : {}) });
      giveAll(w, p, loot);
      w.harvested[n.id] = w.time + (n.type === "chest" ? 1200 : 420);
      if (held(p) === "axe") wear(w, p, "axe");
      p.swing++;
      toast(w, p.id, describe(loot));
      stat(w, n.type === "chest" ? "chests" : "harvested");
      sfx(w, n.y < -1 ? "bubble" : "chop", p.x, p.y, p.z);
      return;
    }
    case "craft": {
      const r = RECIPES.find((r) => r.id === m.id);
      if (!r || (r.tech && !w.techs.includes(r.tech))) return;
      if (ITEMS[r.out].stack === 1 && p.inv[r.out]) return toast(w, p.id, "Sudah punya");
      if (!has(p.inv, r.cost)) return toast(w, p.id, "Bahan kurang");
      pay(p, r.cost);
      give(w, p, r.out, r.qty);
      stat(w, "crafted");
      toast(w, p.id, `Dibuat: ${itemName(r.out)}`);
      sfx(w, "craft", p.x, p.y, p.z, p.id);
      return;
    }
    case "research": {
      const t = TECHS.find((t) => t.id === m.id);
      if (!t || w.techs.includes(t.id)) return;
      if (!hasStruct(w, "research")) return toast(w, p.id, "Butuh Meja Riset di rakit");
      if (t.blueprint && !w.blueprints.includes(t.id)) return toast(w, p.id, "Cetak biru belum ditemukan");
      if (!t.blueprint && t.tier > 1 && !TECHS.some((o) => o.tier === t.tier - 1 && w.techs.includes(o.id))) return toast(w, p.id, `Buka dulu satu teknologi Tier ${t.tier - 1}`);
      if (!has(p.inv, t.cost)) return toast(w, p.id, "Bahan riset kurang");
      pay(p, t.cost);
      w.techs.push(t.id);
      toast(w, undefined, `${p.name} membuka teknologi: ${t.name}`);
      sfx(w, "quest", p.x, p.y, p.z);
      return;
    }
    case "build": {
      const def = BUILDS[m.type];
      if (!def || held(p) !== "hammer") return;
      const why = canBuild(w, m.type, m.x, m.z, m.lv, m.rot);
      if (why) return toast(w, p.id, why);
      if (!has(p.inv, def.cost)) return toast(w, p.id, "Bahan kurang");
      pay(p, def.cost);
      p.swing++;
      if (def.place === "foundation") w.cells[ck(m.x, m.z)] = { t: m.type, hp: FOUNDATION_HP[m.type] };
      else {
        const [x, z, rot] = def.place === "edge" ? normalizeEdge(m.x, m.z, m.rot) : [m.x, m.z, m.rot];
        const id = w.nextId++;
        w.structs[id] = { id, type: m.type, x, z, lv: m.lv, rot, ...(m.type === "sign" ? { text: "Rumahku" } : {}), ...(m.type === "sail" ? { on: true } : {}) };
      }
      stat(w, "built");
      sfx(w, "place", m.x * CELL, levelY(m.lv), m.z * CELL);
      return;
    }
    case "demolish": {
      if (held(p) !== "hammer") return;
      let cost: Inv;
      if (m.key.includes(",")) {
        const c = w.cells[m.key];
        if (!c) return;
        const [x, z] = m.key.split(",").map(Number);
        if (structList(w).some((s) => s.x === x && s.z === z)) return toast(w, p.id, "Bongkar dulu bangunan di atasnya");
        if (!connectedWithout(w, m.key)) return toast(w, p.id, "Rakit akan terbelah");
        cost = BUILDS[c.t].cost;
        delete w.cells[m.key];
      } else {
        const s = w.structs[m.key];
        if (!s) return;
        cost = BUILDS[s.type].cost;
        for (const [k, v] of Object.entries(s.got ?? {})) give(w, p, k, v);
        if (s.type === "anchor" || s.type === "winch") w.anchored = false;
        if (s.type === "navconsole") w.autopilot = false;
        delete w.structs[m.key];
      }
      for (const [k, v] of Object.entries(cost)) if (v >= 2) give(w, p, k, Math.floor(v / 2));
      p.swing++;
      sfx(w, "break", p.x, p.y, p.z);
      return;
    }
    case "repair": {
      const c = w.cells[m.key];
      if (!c || c.hp >= FOUNDATION_HP[c.t] || held(p) !== "hammer") return;
      if (!p.inv.wood) return toast(w, p.id, "Butuh 1 kayu");
      take(p, "wood");
      c.hp = FOUNDATION_HP[c.t];
      p.swing++;
      sfx(w, "place", p.x, p.y, p.z);
      return;
    }
    case "interact": {
      const s = w.structs[m.sid];
      if (s) interact(w, p, s, m.cmd);
      return;
    }
    case "poi":
      return doPoi(w, p, m.id, m.answer);
    case "use": {
      const d = ITEMS[m.item];
      if (!d || !p.inv[m.item]) return;
      if (m.item === "note") {
        emit(w, { kind: "story", to: p.id, title: "Catatan di Botol", text: OPENING_NOTE });
        if (!w.unlocked) {
          w.unlocked = 1;
          toast(w, undefined, "Peta diperbarui: Menara Suar Watu Layar (tekan M)");
        }
        return;
      }
      if (m.item === "repellent") {
        take(p, m.item);
        for (const s of w.shark) Object.assign(s, { state: "retreat", t: 30, cooldown: 240 });
        return toast(w, undefined, "Pengusir hiu ditebar. Hiu menjauh.");
      }
      if (d.cat === "food" || d.health) {
        take(p, m.item);
        p.hunger = Math.max(0, Math.min(100, p.hunger + (d.hunger ?? 0)));
        p.thirst = Math.max(0, Math.min(100, p.thirst + (d.thirst ?? 0)));
        p.hp = Math.min(100, p.hp + (d.health ?? 0));
        sfx(w, d.thirst && d.thirst > 15 ? "drink" : "eat", p.x, p.y, p.z);
      }
      return;
    }
    case "attack": {
      const item = held(p);
      const tool = item ? ITEMS[item].tool : undefined;
      p.swing++;
      sfx(w, "swing", p.x, p.y, p.z);
      const dmg = tool === "spear" ? [0, 20, 32, 48][ITEMS[item!].tier!] : tool === "axe" ? 14 : 5;
      const reach = tool === "spear" ? 4.4 : 2.8;
      const aim = (x: number, y: number, z: number, radius: number) => {
        const [ox, oy, oz] = m.from, [dx, dy, dz] = m.dir;
        const t = Math.max(0, Math.min(reach, (x - ox) * dx + (y - oy) * dy + (z - oz) * dz));
        return Math.hypot(ox + dx * t - x, oy + dy * t - y, oz + dz * t - z) < radius;
      };
      for (const s of w.shark) {
        if (s.state === "dead") continue;
        const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
        if (![1.4, 0, -1.2].some((o) => aim(s.x + fx * o, s.y, s.z + fz * o, 1.25))) continue;
        s.hp -= dmg;
        if (tool === "spear") wear(w, p, item!);
        sfx(w, "hit", s.x, s.y, s.z);
        if (s.hp <= 0) {
          Object.assign(s, { state: "dead", t: 150 });
          give(w, p, "meat", 4);
          give(w, p, "sharktooth", 2);
          toast(w, undefined, `${p.name} mengalahkan hiu!`);
          stat(w, "sharks");
        } else if (tool === "spear" && s.state !== "retreat") {
          Object.assign(s, { state: "retreat", t: 14, cooldown: rand(70, 110) });
          toast(w, p.id, "Hiu mundur!");
          stat(w, "repelled");
        }
        return;
      }
      for (const a of w.animals) {
        const l = locationById(a.loc)!;
        const x = l.x - w.rx + a.x, z = l.z - w.rz + a.z;
        const y = ["ikanbuntal", "belut"].includes(a.type) ? -12 : heightAt(l, a.x, a.z) + 0.4;
        if (!aim(x, y, z, 1)) continue;
        a.hp -= dmg;
        sfx(w, "hit", x, y, z);
        if (a.hp <= 0) {
          w.animals = w.animals.filter((o) => o !== a);
          w.harvested[a.id] = w.time + 400;
          const loot: Inv = a.type === "babi" ? { meat: 3 } : a.type === "burung" || a.type === "ayam" ? { meat: 1, feather: 2 } : { meat: 2 };
          giveAll(w, p, loot);
          toast(w, p.id, describe(loot));
        }
        return;
      }
      return;
    }
    case "animal": {
      const a = w.animals.find((a) => a.id === m.id);
      if (!a || !TAMEABLE.includes(a.type)) return;
      const l = locationById(a.loc)!;
      if (dist(p.x + w.rx - l.x, p.z + w.rz - l.z, a.x, a.z) > 4) return;
      const pen = structList(w).find((s) => s.type === "pen" && (s.animals?.length ?? 0) < 4);
      if (!pen) return toast(w, p.id, "Buat Kandang Ternak di rakit dulu (atau kandang sudah penuh)");
      const food = ["leaf", "greens", "banana"].find((k) => p.inv[k]);
      if (!food) return toast(w, p.id, "Butuh daun, sayur, atau pisang");
      take(p, food);
      a.fed++;
      if (a.fed < 3) return toast(w, p.id, `Hewan mulai percaya (${a.fed}/3)`);
      (pen.animals ??= []).push({ type: a.type, fed: 200, prod: 60 });
      w.animals = w.animals.filter((o) => o !== a);
      w.harvested[a.id] = w.time + 900;
      stat(w, "tamed");
      toast(w, undefined, `${p.name} menjinakkan ${a.type}. Ia kini di kandang rakit.`);
      return;
    }
    case "cast": {
      if (held(p) !== "rod" || dist(p.x, p.z, m.x, m.z) > 18) return;
      p.fish = { x: m.x, z: m.z, t: rand(3.5, p.inv.bait ? 6 : 10), bite: 0 };
      p.swing++;
      sfx(w, "splash", m.x, 0, m.z);
      return;
    }
    case "pull": {
      if (!p.fish) return;
      if (p.fish.bite > 0) {
        const bait = !!p.inv.bait;
        const r = Math.random() + (bait ? 0.12 : 0);
        const fish = r > 0.97 ? "lele" : r > 0.72 ? "tongkol" : r > 0.42 ? "kakap" : "kembung";
        if (bait) take(p, "bait");
        give(w, p, fish);
        wear(w, p, "rod");
        toast(w, p.id, `Dapat ${itemName(fish)}!`);
        stat(w, "fish");
        sfx(w, "splash", p.x, p.y, p.z);
      }
      p.fish = null;
      return;
    }
    case "storage": {
      const n = Math.max(1, m.qty | 0);
      if (!hasStruct(w, "storage")) return;
      if (m.take) {
        const q = Math.min(n, w.storage[m.item] ?? 0);
        if (!q) return;
        w.storage[m.item] -= q;
        if (!w.storage[m.item]) delete w.storage[m.item];
        give(w, p, m.item, q);
      } else {
        const q = Math.min(n, p.inv[m.item] ?? 0);
        if (!q) return;
        take(p, m.item, q);
        w.storage[m.item] = (w.storage[m.item] ?? 0) + q;
      }
      return;
    }
    case "give": {
      const o = w.players[m.to];
      const q = Math.min(Math.max(1, m.qty | 0), p.inv[m.item] ?? 0);
      if (!o || o === p || !q) return;
      if (dist(p.x, p.z, o.x, o.z) > 8) return toast(w, p.id, "Terlalu jauh dari teman");
      take(p, m.item, q);
      give(w, o, m.item, q);
      toast(w, o.id, `${p.name} memberimu ${q} ${itemName(m.item)}`);
      toast(w, p.id, `Diberikan ke ${o.name}`);
      return;
    }
    case "code": {
      if (!hasStruct(w, "receiver") || !hasStruct(w, "antenna")) return toast(w, p.id, "Butuh Penerima Radio dan Antena di rakit");
      const next = w.unlocked + 1;
      if (next > 8 || m.code !== CODES[next] || !w.flags[`clear${w.unlocked}`]) return toast(w, p.id, "Hanya desis statis… kode tidak cocok.");
      w.unlocked = next;
      const l = CHAPTERS[next - 1];
      emit(w, { kind: "story", title: `Sinyal diterima — Bab ${next}`, text: `Koordinat ${Math.round(l.x)}, ${Math.round(l.z)}: ${l.name}. Arahkan layarmu!` });
      sfx(w, "quest", p.x, p.y, p.z);
      return;
    }
    case "helm": {
      if (m.cmd === "left") w.heading += Math.PI / 12;
      else if (m.cmd === "right") w.heading -= Math.PI / 12;
      else {
        const t = target(w);
        if (!t) return toast(w, p.id, "Belum ada tujuan. Baca catatan di botol.");
        if (m.cmd === "auto") {
          if (!hasStruct(w, "navconsole")) return;
          w.autopilot = !w.autopilot;
        }
        w.heading = Math.atan2(t.x - w.rx, t.z - w.rz);
      }
      return;
    }
    case "paddle": {
      if (held(p) !== "paddle" || w.anchored) return;
      const n = Math.hypot(m.dx, m.dz) || 1;
      w.vx += (m.dx / n) * 0.45;
      w.vz += (m.dz / n) * 0.45;
      p.swing++;
      sfx(w, "splash", p.x, 0, p.z);
      wear(w, p, "paddle");
      return;
    }
    case "chat": {
      const text = String(m.text).slice(0, 160).trim();
      if (!text) return;
      w.chat.push({ n: w.nextId++, from: p.name, text });
      if (w.chat.length > 30) w.chat.shift();
      return;
    }
  }
}

/* ---------------- tick ---------------- */
export const TAMEABLE = ["ayam", "kambing", "burung", "kancil"];
const HOSTILE: Record<string, number> = { babi: 10, biawak: 6, ikanbuntal: 8, belut: 12 };

function moveRaft(w: World, dt: number, online: Player[]) {
  const wx = Math.sin(w.wind), wz = Math.cos(w.wind);
  let tx = wx * 0.45, tz = wz * 0.45;
  const t = target(w);
  if (w.autopilot && t) w.heading = Math.atan2(t.x - w.rx, t.z - w.rz);
  const sails = structList(w).filter((s) => s.type === "sail" && s.on).length;
  let power = sails ? 4 + Math.min(2, sails - 1) * 0.6 : 0;
  for (const s of structList(w)) {
    if ((s.type === "engine" || s.type === "engine_l") && s.on && (s.fuel ?? 0) > 0) {
      power += s.type === "engine" ? 3.5 : 6;
      s.fuel! -= dt;
      if (s.fuel! <= 0) {
        s.on = false;
        toast(w, undefined, "Mesin kehabisan bahan bakar");
      }
    }
  }
  if (w.weather === "storm" && sails) power += 1;
  power = Math.min(power, 11);
  if (power) {
    tx = Math.sin(w.heading) * power;
    tz = Math.cos(w.heading) * power;
  }
  if (w.anchored) tx = tz = w.vx = w.vz = 0;
  const k = Math.min(1, dt * 0.5);
  w.vx += (tx - w.vx) * k;
  w.vz += (tz - w.vz) * k;
  let dx = w.vx * dt, dz = w.vz * dt;
  const ext = raftExtent(w);
  let docked = "";
  for (const l of nearbyLocations(w.rx, w.rz, w.unlocked, 60)) {
    const stop = l.radius + ext + 3;
    const now = dist(w.rx, w.rz, l.x, l.z), next = dist(w.rx + dx, w.rz + dz, l.x, l.z);
    if (next < stop + 8) {
      docked = l.id;
      if (next < stop && next < now) {
        if (l.id === t?.id) {
          // arrived at the destination: stop at the shore
          dx = dz = 0;
          w.vx = w.vz = 0;
          w.autopilot = false;
        } else {
          // any other island: slide around its coast
          const nx = (w.rx - l.x) / now, nz = (w.rz - l.z) / now;
          const side = -nz * dx + nx * dz >= 0 ? 1 : -1;
          const len = Math.hypot(dx, dz);
          dx = -nz * side * len;
          dz = nx * side * len;
        }
      }
    }
  }
  if (docked && docked !== w.docked) {
    const l = locationById(docked)!;
    w.visited[l.id] = true;
    emit(w, { kind: "story", title: l.name, text: `${l.intro}\n\nRakit merapat. Turunkan jangkar, lalu berenang atau melompat ke daratan.` });
    sfx(w, "arrive");
  }
  w.docked = docked;
  w.rx += dx;
  w.rz += dz;
  if (dx || dz) for (const p of online) if (!playerOnRaft(w, p)) { p.x -= dx; p.z -= dz; }
  for (const p of online) if (p.hook) { p.hook.x -= dx * 0.2; p.hook.z -= dz * 0.2; }
  return { dx, dz };
}

function tickDebris(w: World, dt: number, move: { dx: number; dz: number }, online: Player[]) {
  // velocity of the water relative to the raft
  let rx = Math.sin(w.wind) * 0.9 - (move.dx / dt) * 0.45;
  let rz = Math.cos(w.wind) * 0.9 - (move.dz / dt) * 0.45;
  const sp = Math.hypot(rx, rz);
  if (sp > 2.6) { rx *= 2.6 / sp; rz *= 2.6 / sp; }
  const ux = sp > 0.05 ? rx / Math.hypot(rx, rz) : 0, uz = sp > 0.05 ? rz / Math.hypot(rx, rz) : 1;
  w.spawnT -= dt;
  if (w.spawnT <= 0 && w.debris.length < 80) {
    w.spawnT = 2 / (0.8 + 0.25 * online.length);
    if (Math.random() < 0.04) w.stream = Math.floor(Math.random() * STREAMS.length);
    const off = rand(-16, 16), far = rand(30, 46);
    for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) spawnDebris(w, -ux * far - uz * off + rand(-2, 2), -uz * far + ux * off + rand(-2, 2));
  }
  const nets = structList(w).filter((s) => s.type === "net");
  for (let i = w.debris.length - 1; i >= 0; i--) {
    const d = w.debris[i];
    let nx = d.x + rx * d.speed * dt, nz = d.z + rz * d.speed * dt;
    const net = nets.find((n) => dist(nx, nz, n.x * CELL, n.z * CELL) < 1.9);
    if (net) {
      net.got ??= {};
      const loot = debrisLoot(d.kind);
      for (const k in loot) net.got[k] = (net.got[k] ?? 0) + loot[k];
      w.debris.splice(i, 1);
      continue;
    }
    // bump against the hull and slide around it
    const cx = Math.round(nx / CELL), cz = Math.round(nz / CELL);
    if (w.cells[ck(cx, cz)]) {
      const side = d.x - rz * 0 >= cx * CELL ? 1 : -1;
      nx = d.x + -uz * side * dt * 1.2 - ux * dt * 0.3;
      nz = d.z + ux * side * dt * 1.2 - uz * dt * 0.3;
    }
    d.x = nx;
    d.z = nz;
    d.rot += dt * 0.15 * (d.speed - 1);
    if (Math.hypot(d.x, d.z) > 60) w.debris.splice(i, 1);
  }
}

function tickHook(w: World, p: Player, dt: number) {
  const h = p.hook;
  if (!h) return;
  h.age += dt;
  const px = p.x, py = p.y + 1.2, pz = p.z;
  if (h.state === "fly") {
    h.vy -= 9.8 * dt;
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.z += h.vz * dt;
    const max = 14 + h.tier * 6;
    if (h.y <= 0.05 || Math.hypot(h.x - px, h.z - pz) > max) {
      h.state = "water";
      h.y = 0.05;
      sfx(w, "splash", h.x, 0, h.z);
    }
  } else {
    // Hook menarik diri sendiri kembali begitu menyentuh air (tanpa input ulang)
    h.autoT = (h.autoT ?? 0) + dt;
    if (h.autoT > 0.3) h.reeling = true;
  }
  if (h.state === "water" && h.reeling) {
    const dx = px - h.x, dy = py - h.y, dz = pz - h.z;
    const d = Math.hypot(dx, dz) || 1;
    const sp = (9 + h.tier * 2.2) * dt;
    h.x += (dx / d) * sp;
    h.z += (dz / d) * sp;
    h.y = d < 3 ? h.y + Math.min(dy, sp) : 0.05;
  }
  const radius = 1.1 + h.tier * 0.25;
  if (h.state === "water") {
    for (const d of w.debris) {
      const heavy = d.kind === "crate" && h.tier < 2 && h.ids.length > 0;
      if (!heavy && !h.ids.includes(d.id) && h.ids.length < h.tier * 4 && dist(d.x, d.z, h.x, h.z) < radius) {
        h.ids.push(d.id);
        sfx(w, "hit", d.x, 0, d.z);
      }
    }
    for (const id of h.ids) {
      const d = w.debris.find((d) => d.id === id);
      if (d) { d.x = h.x + ((id % 3) - 1) * 0.3; d.z = h.z + ((id % 2) - 0.5) * 0.4; }
    }
  }
  if (h.state === "water" && h.reeling && Math.hypot(h.x - px, h.z - pz) < 2.0) {
    if (h.ids.length) {
      collect(w, p, h.ids);
      wear(w, p, held(p) ?? "");
    }
    p.hook = null;
  } else if (h.age > 60) p.hook = null;
}

function tickShark(w: World, s: Shark, dt: number, online: Player[]) {
  const ext = raftExtent(w);
  if (s.state === "dead") {
    s.t -= dt;
    if (s.t <= 0) Object.assign(s, { state: "patrol", hp: 100, x: ext + 25, z: 0, cooldown: 90 });
    return;
  }
  s.t -= dt;
  s.cooldown -= dt;
  s.bite -= dt;
  const goto = (tx: number, ty: number, tz: number, speed: number) => {
    const dx = tx - s.x, dy = ty - s.y, dz = tz - s.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const step = Math.min(d, speed * dt);
    s.x += (dx / d) * step;
    s.y += (dy / d) * step;
    s.z += (dz / d) * step;
    if (Math.hypot(dx, dz) > 0.3) {
      const diff = Math.atan2(Math.sin(Math.atan2(dx, dz) - s.yaw), Math.cos(Math.atan2(dx, dz) - s.yaw));
      s.yaw += diff * Math.min(1, dt * 4);
    }
    return d;
  };
  const prey = online.find((p) => p.swimming && p.hp > 0 && Math.hypot(p.x, p.z) < 45 && dist(p.x, p.z, s.x, s.z) < 30);
  if (prey && s.state !== "retreat" && w.time > 45 && s.cooldown < 45) s.state = "chase";
  switch (s.state) {
    case "patrol":
    case "observe": {
      s.angle += dt * (s.state === "observe" ? 0.5 : 0.25);
      const r = ext + (s.state === "observe" ? 4 : 11);
      goto(Math.cos(s.angle) * r, s.state === "observe" ? -0.55 : -1.4, Math.sin(s.angle) * r, s.state === "observe" ? 5 : 3.6);
      if (s.cooldown <= 0 && w.time > 150 && !w.docked && online.length) {
        if (s.state === "patrol") Object.assign(s, { state: "observe", t: 6 });
        else if (s.t <= 0) {
          const edges = Object.keys(w.cells).filter((k) => {
            const [x, z] = k.split(",").map(Number);
            return w.cells[k].t !== "f_metal" && w.cells[k].t !== "f_adv" && DIRS.some(([dx, dz]) => !w.cells[ck(x + dx, z + dz)]);
          });
          if (!edges.length) s.cooldown = 60;
          else {
            Object.assign(s, { state: "approach", target: pick(edges), t: 20 });
            toast(w, undefined, "⚠ Hiu mendekati rakit! Pukul dengan tombak.");
            sfx(w, "danger", s.x, 0, s.z);
          }
        }
      }
      break;
    }
    case "approach":
    case "attack": {
      if (!w.cells[s.target]) { s.state = "retreat"; s.t = 10; break; }
      const [cx, cz] = s.target.split(",").map(Number);
      const out = DIRS.find(([dx, dz]) => !w.cells[ck(cx + dx, cz + dz)]) ?? DIRS[0];
      const tx = cx * CELL + out[0] * 2.3, tz = cz * CELL + out[1] * 2.3;
      const d = goto(tx, -0.15, tz, 5);
      if (s.state === "approach") {
        if (d < 0.5) Object.assign(s, { state: "attack", t: 9, bite: 1.5 });
        else if (s.t < 0) Object.assign(s, { state: "retreat", t: 8 });
        break;
      }
      s.yaw = Math.atan2(cx * CELL - s.x, cz * CELL - s.z);
      if (s.bite <= 0) {
        s.bite = 1.5;
        const c = w.cells[s.target];
        c.hp -= c.t === "f_reinf" ? 6 : 9;
        sfx(w, "bite", tx, 0, tz);
        if (c.hp <= 0) {
          if (Object.keys(w.cells).length > 1) {
            destroyCell(w, s.target);
            toast(w, undefined, "Hiu menghancurkan satu fondasi!");
          } else c.hp = 1;
          s.t = 0;
        }
      }
      if (s.t <= 0) Object.assign(s, { state: "retreat", t: 12, cooldown: rand(80, 130) * (online.length > 1 ? 0.85 : 1.15) });
      break;
    }
    case "chase": {
      if (!prey) { s.state = "patrol"; break; }
      const d = goto(prey.x, Math.min(-0.3, prey.y), prey.z, 3.4);
      if (d < 2.1 && s.bite <= 0) {
        s.bite = 3;
        hurt(w, prey, 14);
        Object.assign(s, { state: "retreat", t: 7, cooldown: 25 });
      }
      break;
    }
    case "retreat": {
      const n = Math.hypot(s.x, s.z) || 1;
      goto((s.x / n) * (ext + 22), -2.5, (s.z / n) * (ext + 22), 7);
      if (s.t <= 0) { s.state = "patrol"; s.angle = Math.atan2(s.z, s.x); }
      break;
    }
  }
}

function tickAnimals(w: World, dt: number, online: Player[]) {
  const near = nearbyLocations(w.rx, w.rz, w.unlocked, 50);
  for (const l of near) {
    const list = [...l.animals, { type: "ikanbuntal", x: l.radius * 1.3, z: 3 }, { type: "ikanbuntal", x: -l.radius * 1.2, z: -8 }, { type: "belut", x: 4, z: -l.radius * 1.4 }];
    list.forEach((a, i) => {
      const id = `${l.id}:a${i}`;
      if ((w.harvested[id] ?? 0) > w.time || w.animals.some((o) => o.id === id)) return;
      w.animals.push({ id, type: a.type, loc: l.id, x: a.x, z: a.z, hx: a.x, hz: a.z, yaw: 0, hp: a.type === "babi" ? 60 : 30, t: 0, bite: 0, fed: 0 });
    });
  }
  w.animals = w.animals.filter((a) => near.some((l) => l.id === a.loc));
  for (const a of w.animals as Animal[]) {
    const l = locationById(a.loc)!;
    const ox = l.x - w.rx, oz = l.z - w.rz;
    const sea = a.type === "ikanbuntal" || a.type === "belut";
    a.t -= dt;
    a.bite -= dt;
    a.flee = Math.max(0, (a.flee ?? 0) - dt);
    a.idle = Math.max(0, (a.idle ?? 0) - dt);
    let speed = a.type === "burung" ? 2.4 : 1.15;
    const hostile = !!HOSTILE[a.type];
    const prey = hostile ? online.find((p) => dist(p.x - ox, p.z - oz, a.x, a.z) < (sea ? 6 : 9) && (sea ? p.y < -7 : !p.swimming)) : undefined;
    const nearPlayer = !hostile ? online.find((p) => dist(p.x - ox, p.z - oz, a.x, a.z) < 4 && !p.swimming) : undefined;
    if (nearPlayer && (a.flee ?? 0) <= 0) a.flee = 1.2;
    if (prey) {
      a.yaw = Math.atan2(prey.x - ox - a.x, prey.z - oz - a.z);
      speed = sea ? 2.6 : 3.4;
      if (dist(prey.x - ox, prey.z - oz, a.x, a.z) < 1.4 && a.bite <= 0) {
        a.bite = 2;
        hurt(w, prey, HOSTILE[a.type]);
      }
    } else if ((a.flee ?? 0) > 0 && nearPlayer) {
      a.yaw = Math.atan2(a.x - (nearPlayer.x - ox), a.z - (nearPlayer.z - oz));
      speed = a.type === "burung" ? 3.2 : 2.6;
    } else if (a.idle > 0 && !sea) {
      speed = 0;
    } else if (a.t <= 0) {
      a.t = rand(1.5, 5);
      if (!sea && Math.random() < 0.35) a.idle = rand(1.5, 4);
      a.yaw = dist(a.x, a.z, a.hx, a.hz) > 9 ? Math.atan2(a.hx - a.x, a.hz - a.z) : rand(-3.14, 3.14);
    }
    const nx = a.x + Math.sin(a.yaw) * speed * dt, nz = a.z + Math.cos(a.yaw) * speed * dt;
    if (l.kind !== "island" && l.kind !== "volcano" ? dist(nx, nz, a.hx, a.hz) < 6 : sea || heightAt(l, nx, nz) > 0.3) {
      a.x = nx;
      a.z = nz;
    } else a.yaw += Math.PI;
  }
}

export function tick(w: World, dt: number) {
  dt = Math.min(dt, 0.1);
  const online = Object.values(w.players).filter((p) => p.online);
  if (!online.length) return;
  w.time += dt;
  w.clock = (w.clock + dt / 720) % 1;
  w.weatherT -= dt;
  if (w.weatherT <= 0) {
    w.weather = w.weather !== "clear" ? "clear" : Math.random() < 0.7 ? "rain" : "storm";
    w.weatherT = w.weather === "clear" ? rand(240, 420) : rand(45, 90);
  }
  w.wind += Math.sin(w.time * 0.013) * dt * 0.01;
  const move = moveRaft(w, dt, online);
  tickDebris(w, dt, move, online);

  for (const p of online) {
    tickHook(w, p, dt);
    if (p.fish) {
      if (p.fish.bite > 0) {
        p.fish.bite -= dt;
        if (p.fish.bite <= 0) p.fish.t = rand(3, 8);
      } else {
        p.fish.t -= dt;
        if (p.fish.t <= 0) {
          p.fish.bite = 2.2;
          sfx(w, "bite", p.fish.x, 0, p.fish.z, p.id);
          toast(w, p.id, "❗ Ada gigitan! Tarik sekarang!");
        }
      }
    }
    // survival — about 16 minutes of food and 13 of water from full
    p.hunger = Math.max(0, p.hunger - dt * (p.running ? 0.15 : 0.1));
    p.thirst = Math.max(0, p.thirst - dt * (p.running ? 0.19 : 0.125));
    const maxSt = p.hunger < 20 ? 50 : 100;
    const effort = (p.running && p.moving) || (p.swimming && p.moving);
    p.stamina = Math.max(0, Math.min(maxSt, p.stamina + dt * (effort ? (p.swimming ? (p.inv.fins ? -2 : -4) : -8) : 14)));
    const maxO = maxOxygen(p);
    if (p.under) {
      p.oxygen = Math.max(0, p.oxygen - dt);
      if (p.oxygen <= 0) p.hp -= dt * 7;
    } else p.oxygen = Math.min(maxO, p.oxygen + dt * 25);
    if (p.hunger <= 0 || p.thirst <= 0) p.hp -= dt * 0.5;
    else if (p.hunger > 35 && p.thirst > 35) p.hp = Math.min(100, p.hp + dt * 0.5);
    if (p.hp <= 0 || p.y < -40) respawn(w, p);
  }

  for (const s of structList(w)) {
    const pure = PURIFY[s.type];
    if (pure) {
      if (s.type === "waterauto" && !(s.timer! > 0) && (s.charges ?? 0) < pure.cups) s.timer = pure.time;
      if ((s.timer ?? 0) > 0) {
        s.timer! -= dt * (w.clock > 0.25 && w.clock < 0.75 ? 1.15 : 0.85);
        if (s.timer! <= 0) s.charges = s.type === "waterauto" ? (s.charges ?? 0) + 1 : pure.cups;
      }
    }
    for (const i of s.items ?? []) i.t -= dt;
    if (s.seed && (s.grow ?? 0) < 1) {
      if (w.weather !== "clear") s.water = 30;
      if ((s.water ?? 0) > 0) {
        s.water! -= dt;
        s.grow = Math.min(1, (s.grow ?? 0) + dt / CROPS[s.seed].time);
      }
    }
    if (s.type === "trap") {
      s.timer = (s.timer ?? 45) - dt;
      if (s.timer <= 0) {
        s.timer = 45;
        s.got ??= {};
        const f = pick(["kembung", "kembung", "kakap", "tongkol"]);
        if ((s.got[f] ?? 0) < 5) s.got[f] = (s.got[f] ?? 0) + 1;
      }
    }
    for (const a of s.animals ?? []) {
      if (a.fed <= 0) continue;
      a.fed -= dt;
      a.prod -= dt;
      if (a.prod <= 0) {
        a.prod = 75;
        s.got ??= {};
        const out = a.type === "kambing" ? "milk" : a.type === "kancil" ? "herb" : a.type === "burung" && Math.random() < 0.5 ? "feather" : "egg";
        s.got[out] = Math.min(6, (s.got[out] ?? 0) + 1);
      }
    }
  }
  for (const s of w.shark) tickShark(w, s, dt, online);
  tickAnimals(w, dt, online);
}
