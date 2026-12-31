import { BUILDS } from "./data";
import { CELL, DECK, LEVEL, ck, levelY, structList } from "./sim";
import { hasTerrain, heightAt, nearbyLocations } from "./terrain";
import type { World } from "./types";

export interface Body { x: number; y: number; z: number; vy: number; swimming: boolean; grounded: boolean }
export interface Move { f: number; s: number; up: number; jump: boolean; run: boolean; yaw: number; pitch: number; speedMul: number; fins: boolean }

const NONE = -999;
const SOLID_OBJECTS = new Set(["storage", "table", "kitchen", "research", "smelter", "grill", "grill2", "pot", "sail", "engine", "engine_l", "charger", "rudder", "purifier", "purifier2", "purifier3", "waterauto", "crop_s", "crop_l", "pillar", "antenna", "receiver", "navconsole"]);

const locationsAt = (w: World, x: number, z: number) => nearbyLocations(w.rx + x, w.rz + z, w.unlocked, 45);

/** Highest walkable surface under (x,z) reachable from height y. */
export function groundAt(w: World, x: number, z: number, y: number): number {
  let best = NONE;
  const put = (h: number, reach = 0.65) => { if (h <= y + reach && h > best) best = h; };
  const cx = Math.round(x / CELL), cz = Math.round(z / CELL);
  if (w.cells[ck(cx, cz)]) put(DECK, 0.75);
  for (const s of structList(w)) {
    if (s.x !== cx || s.z !== cz) continue;
    if (BUILDS[s.type].place === "floor") put(levelY(s.lv));
    else if (s.type === "stair") {
      const th = -s.rot * (Math.PI / 2);
      const lz = (x - cx * CELL) * Math.sin(th) + (z - cz * CELL) * Math.cos(th);
      put(levelY(s.lv) + Math.max(0, Math.min(1, (1 - lz) / 1.8)) * LEVEL);
    }
  }
  for (const l of locationsAt(w, x, z)) {
    const lx = w.rx + x - l.x, lz = w.rz + z - l.z;
    if (hasTerrain(l)) {
      if (Math.hypot(lx, lz) < l.radius * 2) put(heightAt(l, lx, lz), 1.8);
    } else if (Math.hypot(lx, lz) < l.radius * 1.9) put(-16);
    for (const s of l.solids) {
      if (s.door && w.flags[s.door]) continue;
      if (Math.abs(lx - s.x) <= s.w / 2 && Math.abs(lz - s.z) <= s.d / 2) put(s.y1);
    }
  }
  return best;
}

function blocked(w: World, x: number, z: number, y: number, swimming: boolean): boolean {
  const R = 0.28;
  const cx = Math.round(x / CELL), cz = Math.round(z / CELL);
  if (swimming && y > -1.3 && w.cells[ck(cx, cz)]) return true; // bump into the hull
  for (const s of structList(w)) {
    if (Math.abs(s.x - cx) > 1 || Math.abs(s.z - cz) > 1) continue;
    const base = levelY(s.lv);
    if (y < base - 1.4 || y > base + 2) continue;
    const place = BUILDS[s.type].place;
    if (place === "edge") {
      if (s.type === "door" && s.open) continue;
      if ((s.type === "halfwall" || s.type === "fence") && y > base + 0.7) continue;
      const px = s.x * CELL + (s.rot === 1 ? 1 : 0), pz = s.z * CELL - (s.rot === 0 ? 1 : 0);
      if (s.rot === 0 ? Math.abs(z - pz) < R && Math.abs(x - px) < 1.05 : Math.abs(x - px) < R && Math.abs(z - pz) < 1.05) return true;
    } else if (place === "object" && SOLID_OBJECTS.has(s.type) && y > base - 0.4 && y < base + 0.9) {
      if (Math.hypot(x - s.x * CELL, z - s.z * CELL) < (s.type === "pillar" ? 0.3 : 0.55)) return true;
    }
  }
  for (const l of locationsAt(w, x, z)) {
    const lx = w.rx + x - l.x, lz = w.rz + z - l.z;
    for (const s of l.solids) {
      if (s.door && w.flags[s.door]) continue;
      if (s.y1 > y + 0.65 && s.y0 < y + 1.5 && Math.abs(lx - s.x) < s.w / 2 + R && Math.abs(lz - s.z) < s.d / 2 + R) return true;
    }
  }
  return false;
}

export function stepBody(w: World, b: Body, m: Move, dt: number) {
  const fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw);
  const rx = Math.cos(m.yaw), rz = -Math.sin(m.yaw);
  let dx = fx * m.f + rx * m.s, dz = fz * m.f + rz * m.s;
  const len = Math.hypot(dx, dz);
  if (len > 1) { dx /= len; dz /= len; }
  const under = groundAt(w, b.x, b.z, b.y);
  b.swimming = b.y <= 0.02 && under < -0.6 && under < b.y + 0.05;
  const speed = (b.swimming ? (m.fins ? 4 : 2.8) * (m.run ? 1.35 : 1) : m.run ? 5.6 : 3.4) * m.speedMul;
  let vx = dx * speed, vz = dz * speed;
  if (b.swimming) {
    const flat = Math.cos(m.pitch);
    const forwardShare = m.f > 0 ? m.f : 0;
    vx *= 1 - forwardShare * (1 - flat);
    vz *= 1 - forwardShare * (1 - flat);
  }
  const tryAxis = (nx: number, nz: number) => {
    if (blocked(w, nx, nz, b.y, b.swimming) && !blocked(w, b.x, b.z, b.y, b.swimming)) return;
    b.x = nx;
    b.z = nz;
  };
  tryAxis(b.x + vx * dt, b.z);
  tryAxis(b.x, b.z + vz * dt);

  if (b.swimming) {
    // strong current circling the Gantari trench
    for (const l of locationsAt(w, b.x, b.z)) {
      const ox = w.rx + b.x - l.x, oz = w.rz + b.z - l.z, d = Math.hypot(ox, oz);
      if (l.kind === "trench" && b.y < -4 && d > 25 && d < 38) tryAxis(b.x - (oz / d) * 1.5 * dt, b.z + (ox / d) * 1.5 * dt);
    }
    let vert = m.up * 2.4 + (m.f > 0 ? Math.sin(m.pitch) * speed * m.f : 0);
    if (!m.up && Math.abs(m.pitch) < 0.25 && b.y > -1.4) vert += 0.7; // buoyancy near the surface
    b.y = Math.min(-0.2, b.y + vert * dt);
    const hull = !!w.cells[ck(Math.round(b.x / CELL), Math.round(b.z / CELL))];
    if (hull && b.y > -1.35) b.y = Math.max(-1.6, b.y - dt * 3);
    b.vy = 0;
    b.grounded = false;
    const floor = groundAt(w, b.x, b.z, b.y);
    if (floor > NONE && b.y < floor) b.y = floor;
    // climb out of the water
    if (m.jump && b.y > -0.6) {
      for (const d of [0, 0.7, 1.3]) {
        const px = b.x + fx * d, pz = b.z + fz * d;
        const g = groundAt(w, px, pz, 1.4);
        if (g > -0.3 && !blocked(w, px, pz, g, false)) {
          Object.assign(b, { x: px, z: pz, y: g + 0.05, vy: 1.5, swimming: false });
          break;
        }
      }
    }
    return;
  }
  // ladders
  const onLadder = structList(w).some((s) => s.type === "ladder" && Math.hypot(b.x - s.x * CELL, b.z - s.z * CELL) < 1.1 && b.y >= levelY(s.lv) - 0.2 && b.y < levelY(s.lv + 1) + 0.15);
  if (onLadder && (m.jump || m.f > 0.5)) b.vy = 3;
  else {
    if (m.jump && b.grounded) b.vy = 5.2;
    b.vy -= 14 * dt;
  }
  const prevY = b.y;
  b.y += b.vy * dt;
  const g = groundAt(w, b.x, b.z, Math.max(prevY, b.y));
  b.grounded = false;
  if (g > NONE && b.y <= g + (b.vy <= 0 && prevY - g < 0.45 && g > -0.6 ? 0.12 : 0) && b.vy <= 0.01) {
    b.y = g;
    b.vy = 0;
    b.grounded = true;
  }
  if (b.y < -0.2 && g < -0.6) {
    b.y = Math.min(b.y, -0.2);
    b.vy *= 0.3;
  }
}
