import { CHAPTERS, type Location } from "./story";

export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export function noise(x: number, z: number, seed = 0) {
  const h = (i: number, j: number) => {
    const v = Math.sin(i * 127.1 + j * 311.7 + seed * 17.3) * 43758.5453;
    return v - Math.floor(v);
  };
  const xi = Math.floor(x), zi = Math.floor(z);
  const u = smooth(x - xi), v = smooth(z - zi);
  return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - v) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * v;
}

export const SEABED = -16;
export const hasTerrain = (l: Location) => l.kind === "island" || l.kind === "volcano";

const FLATS: Record<string, { x: number; z: number; r: number; h: number }[]> = {
  ch1: [{ x: 0, z: 0, r: 8, h: 3.4 }],
  ch3: [{ x: 0, z: -7, r: 11, h: 2.4 }],
  ch7: [{ x: 8, z: -9, r: 16, h: 14 }],
};

/** Terrain height in location-local coordinates. */
export function heightAt(l: Location, x: number, z: number): number {
  if (!hasTerrain(l)) return SEABED;
  const d = Math.hypot(x, z);
  const wob = 1 + (noise(Math.atan2(z, x) * 3, 1, l.seed) - 0.5) * 0.22;
  const r = d / (l.radius * wob);
  if (r >= 1) return Math.max(SEABED, -0.2 - 16 * smooth((r - 1) / 0.75));
  const hill = smooth((1 - r) / 0.7);
  const beach = -0.2 + 1.1 * smooth((1 - r) / 0.14);
  let h = beach + hill * l.height * (0.75 + 0.5 * noise(x * 0.09, z * 0.09, l.seed));
  for (const f of FLATS[l.id] ?? []) {
    const k = smooth((f.r * 1.7 - Math.hypot(x - f.x, z - f.z)) / (f.r * 0.7));
    h = h * (1 - k) + f.h * k;
  }
  return h;
}

/** Small procedural islands scattered on a world grid. */
const CELL = 240;
const smallCache = new Map<string, Location | null>();

export function smallIsland(cx: number, cz: number): Location | null {
  const key = `${cx},${cz}`;
  const hit = smallCache.get(key);
  if (hit !== undefined) return hit;
  const r = rng((cx * 73856093) ^ (cz * 19349663) ^ 991);
  let out: Location | null = null;
  if (r() < 0.55) {
    const x = cx * CELL + (r() - 0.5) * 120;
    const z = cz * CELL + (r() - 0.5) * 120;
    const far = Math.hypot(x, z) > 340 && CHAPTERS.every((c) => Math.hypot(c.x - x, c.z - z) > c.radius + 90);
    if (far) {
      const radius = 14 + r() * 14;
      // Habitat unik per pulau kecil: tema satwa ditentukan seed
      const theme = Math.floor(r() * 6);
      const pick = (arr: string[]) => arr[Math.floor(r() * arr.length)];
      const A = (type: string, x: number, z: number) => ({ type, x, z });
      const habitats: { name: string; intro: string; animals: { type: string; x: number; z: number }[] }[] = [
        { name: "Pulau Kandang", intro: "Padang rumput kecil: ayam & kambing liar berkeliaran.", animals: [A("ayam", 3, 2), A("ayam", -4, -3), A(pick(["kambing", "kancil"]), 6, -5), A("burung", -2, 6)] },
        { name: "Pulau Rimba", intro: "Hutan kecil berisiko: babi hutan & kera menghuni sini.", animals: [A("babi", -5, -3), A("kera", 5, 4), A("burung", 0, -6), A("ayam", 4, -2)] },
        { name: "Pulau Sarang", intro: "Pantai sarang burung laut; terdengar kicau dari segala arah.", animals: [A("burung", 2, 2), A("burung", -5, -4), A("burung", 6, -3), A("ayam", -3, 5)] },
        { name: "Pulau Napas", intro: "Pantai sepi ditempati biawak besar yang berjemur.", animals: [A("biawak", 4, 3), A("kambing", -5, -2), A("burung", 0, 6)] },
        { name: "Pulau Kancil", intro: "Pintu rusa kancil yang gesit berlindung di semak.", animals: [A("kancil", 3, 4), A("kancil", -4, -5), A("ayam", 6, -2), A("burung", -2, 6)] },
        { name: "Pulau Liar", intro: "Perburuan liar: babi hutan dan biawak berkeliaran. Hati-hati!", animals: [A("babi", -4, -4), A("babi", 5, 3), A("biawak", 2, -6), A("kera", -6, 4)] },
      ];
      const hab = habitats[theme];
      out = {
        id: `s${cx}_${cz}`, chapter: 0, name: hab.name, kind: "island", x, z, radius, height: 2.5 + r() * 4,
        seed: Math.floor(r() * 9999), intro: hab.intro,
        solids: [], pois: [], animals: hab.animals,
      };
    }
  }
  smallCache.set(key, out);
  return out;
}

export function nearbyLocations(wx: number, wz: number, unlocked: number, range = 300): Location[] {
  const out: Location[] = CHAPTERS.filter((c) => c.chapter <= unlocked && Math.hypot(c.x - wx, c.z - wz) < range + c.radius);
  const cx = Math.round(wx / CELL), cz = Math.round(wz / CELL);
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) {
      const s = smallIsland(cx + i, cz + j);
      if (s && Math.hypot(s.x - wx, s.z - wz) < range + s.radius) out.push(s);
    }
  return out;
}

export function locationById(id: string): Location | null {
  if (id.startsWith("ch")) return CHAPTERS.find((c) => c.id === id) ?? null;
  const [a, b] = id.slice(1).split("_").map(Number);
  return smallIsland(a, b);
}

export type NodeType = "palm" | "tree" | "rock" | "bush" | "ore" | "copper" | "seaweed" | "sand" | "chest" | "wreck" | "coral";
export interface ResNode { id: string; type: NodeType; x: number; y: number; z: number; s: number }

const nodeCache = new Map<string, ResNode[]>();

export function nodesFor(l: Location): ResNode[] {
  const hit = nodeCache.get(l.id);
  if (hit) return hit;
  const r = rng(l.seed * 31 + 5);
  const out: ResNode[] = [];
  const add = (type: NodeType, x: number, z: number) => out.push({ id: `${l.id}:${out.length}`, type, x, z, y: heightAt(l, x, z), s: 0.8 + r() * 0.5 });
  const clear = (x: number, z: number) => l.pois.every((p) => Math.hypot(p.x - x, p.z - z) > 3) && l.solids.every((s) => Math.abs(s.x - x) > s.w / 2 + 1.5 || Math.abs(s.z - z) > s.d / 2 + 1.5);
  const scatter = (type: NodeType, count: number, minR: number, maxR: number, need: (h: number) => boolean) => {
    let placed = 0;
    for (let i = 0; i < count * 8 && placed < count; i++) {
      const a = r() * Math.PI * 2, d = (minR + r() * (maxR - minR)) * l.radius;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (need(heightAt(l, x, z)) && clear(x, z)) {
        add(type, x, z);
        placed++;
      }
    }
  };
  if (hasTerrain(l)) {
    const big = l.radius > 40;
    scatter(l.kind === "volcano" ? "tree" : "palm", big ? 34 : 8, 0.1, 0.9, (h) => h > 0.5);
    if (l.id === "ch3") scatter("tree", 70, 0.15, 0.85, (h) => h > 0.8);
    scatter("rock", big ? 20 : 5, 0.1, 0.95, (h) => h > 0.3);
    scatter("bush", big ? 16 : 4, 0.1, 0.8, (h) => h > 0.6);
    if (l.kind === "volcano") scatter("ore", 10, 0.3, 0.8, (h) => h > 3);
  }
  const under = (h: number) => h < -3;
  const inner = hasTerrain(l) ? 1.1 : 0.9;
  const outer = hasTerrain(l) ? 1.7 : 1.5;
  scatter("seaweed", 26, inner, outer, under);
  scatter("coral", 18, inner, outer, under);
  scatter("ore", 7, inner, outer, under);
  scatter("copper", 5, inner, outer, under);
  scatter("sand", 6, inner, outer, under);
  scatter("wreck", 4, inner, outer, under);
  scatter("chest", l.chapter ? 2 : 1, inner, outer, under);
  nodeCache.set(l.id, out);
  return out;
}
