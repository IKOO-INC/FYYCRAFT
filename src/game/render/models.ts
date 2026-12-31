import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { BUILDS, CHAR_COLORS, ITEMS } from "../data";
import { noiseTexture, rugTexture, signTexture, woodTexture } from "./textures";

type V3 = [number, number, number];

export interface Mats {
  wood: THREE.MeshStandardMaterial[];
  dark: THREE.MeshStandardMaterial;
  rust: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  rug: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
}

let mats: Mats | null = null;
const flat = new Map<string, THREE.MeshStandardMaterial>();

export function M(): Mats {
  if (mats) return mats;
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
  mats = {
    wood: ["#a98250", "#9a7141", "#b48d59", "#8d683f"].map((c, i) => std({ map: woodTexture(c, i + 4) })),
    dark: std({ map: woodTexture("#5d4128", 12) }),
    rust: std({ map: noiseTexture("#9a3526", 3500, 0.25, 9), metalness: 0.35, roughness: 0.6 }),
    stone: std({ map: noiseTexture("#837d74", 4000, 0.22, 21) }),
    white: std({ map: noiseTexture("#d9d4c4", 2000, 0.1, 31) }),
    rug: std({ map: rugTexture(), roughness: 1 }),
    roof: std({ map: noiseTexture("#3f7f3c", 5000, 0.3, 41), side: THREE.DoubleSide }),
  };
  return mats;
}

export function col(color: string, rough = 0.75, metal = 0) {
  const k = `${color}|${rough}|${metal}`;
  let m = flat.get(k);
  if (!m) flat.set(k, (m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })));
  return m;
}

const geos = new Map<string, THREE.BufferGeometry>();
const cached = (k: string, make: () => THREE.BufferGeometry) => {
  let g = geos.get(k);
  if (!g) geos.set(k, (g = make()));
  return g;
};
export const boxG = (w: number, h: number, d: number) => cached(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cylG = (a: number, b: number, h: number, s = 10) => cached(`c${a},${b},${h},${s}`, () => new THREE.CylinderGeometry(a, b, h, s));
export const sphG = (r: number, s = 14) => cached(`s${r},${s}`, () => new THREE.SphereGeometry(r, s, Math.max(6, s - 4)));
export const coneG = (r: number, h: number, s = 8) => cached(`n${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
export const capG = (r: number, l: number) => cached(`p${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 4, 10));
export const torG = (r: number, t: number, arc = Math.PI * 2) => cached(`t${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 6, 18, arc));

export function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale?: V3) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  if (scale) m.scale.set(...scale);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/* ---------------- raft ---------------- */
export function foundation(type: string, seed: number) {
  const g = new THREE.Group();
  const m = M();
  const metal = type === "f_metal" || type === "f_adv";
  for (let i = 0; i < 4; i++) {
    const wood = m.wood[(seed + i * 3) % 4];
    add(g, boxG(0.485, 0.12, 1.94 - ((seed + i) % 3) * 0.05), wood, [-0.75 + i * 0.5, -0.06 + (((seed + i * 7) % 5) - 2) * 0.006, (((seed + i) % 4) - 1.5) * 0.02], [0, (((seed * 3 + i) % 5) - 2) * 0.008, 0]);
  }
  for (const z of [-0.7, 0.7]) {
    add(g, boxG(2, 0.16, 0.22), m.dark, [0, -0.2, z]);
    add(g, cylG(0.27, 0.27, 1.7, 10), type === "f_wood" ? col("#a8423a", 0.5) : metal ? col("#8c98a3", 0.35, 0.8) : col("#3d6f86", 0.55, 0.3), [0, -0.48, z], [0, 0, Math.PI / 2]);
  }
  if (type === "f_reinf") for (const x of [-0.96, 0.96]) add(g, boxG(0.09, 0.2, 2.02), col("#55585c", 0.4, 0.8), [x, -0.04, 0]);
  if (metal) {
    for (const x of [-0.96, 0.96]) add(g, boxG(0.1, 0.18, 2.02), col(type === "f_adv" ? "#2e9fb0" : "#aab4bd", 0.3, 0.9), [x, -0.03, 0]);
    for (const z of [-0.96, 0.96]) add(g, boxG(2.02, 0.18, 0.1), col(type === "f_adv" ? "#2e9fb0" : "#aab4bd", 0.3, 0.9), [0, -0.03, z]);
  }
  return g;
}

/* ---------------- plants ---------------- */
export function leafBlade(len: number, width: number, droop: number) {
  return cached(`leaf${len},${width},${droop}`, () => {
    const g = new THREE.PlaneGeometry(width, len, 4, 10);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = (p.getY(i) + len / 2) / len;
      const edge = p.getX(i) / (width / 2);
      const jag = 1 - 0.22 * ((Math.round(t * 10) % 2) * Math.abs(edge));
      p.setXYZ(i, p.getX(i) * Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.9 + 0.25) * jag, Math.abs(edge) * -0.12 * width - droop * t * t * len, -t * len);
    }
    g.computeVertexNormals();
    return g;
  });
}
const leafMat = (c: string) => {
  const k = `leaf${c}`;
  let m = flat.get(k);
  if (!m) flat.set(k, (m = new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.7 })));
  return m;
};

export function palm(seed: number) {
  const g = new THREE.Group();
  const lean = ((seed % 7) - 3) * 0.035;
  let x = 0;
  for (let i = 0; i < 9; i++) {
    x += lean * i * 0.22;
    add(g, cylG(0.15, 0.19, 0.62, 8), col(i % 2 ? "#8a6b47" : "#7a5c3b", 1), [x, 0.3 + i * 0.58, 0], [0, 0, -lean * i * 0.3]);
  }
  const top = new THREE.Group();
  top.position.set(x, 5.4, 0);
  for (let i = 0; i < 8; i++) {
    const f = add(top, leafBlade(3, 1.05, 0.55), leafMat(i % 2 ? "#3f9440" : "#55a83c"));
    f.rotation.set(0.35, (i / 8) * Math.PI * 2 + seed, 0, "YXZ");
  }
  for (let i = 0; i < 3; i++) add(top, sphG(0.17, 10), col("#6b4a26"), [Math.cos(i * 2) * 0.22, -0.2, Math.sin(i * 2) * 0.22]);
  g.add(top);
  return g;
}

export function jungleTree(seed: number, pine = false) {
  const g = new THREE.Group();
  add(g, cylG(0.16, 0.3, 3, 8), col("#5f4630", 1), [0, 1.5, 0]);
  if (pine) for (let i = 0; i < 4; i++) add(g, coneG(1.5 - i * 0.28, 1.5, 9), col(i % 2 ? "#2d5944" : "#356650", 0.95), [0, 2.4 + i * 0.85, 0]);
  else
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + seed;
      add(g, cached("crown", () => new THREE.IcosahedronGeometry(1.15, 1)), col(["#2f7d38", "#3d9142", "#276b35"][i % 3], 0.95), [Math.cos(a) * 0.9, 3.4 + (i % 3) * 0.55, Math.sin(a) * 0.9], [a, a, 0], [1, 0.75, 1]);
    }
  return g;
}

/* ---------------- resource nodes ---------------- */
export function resource(type: string, seed: number) {
  if (type === "palm") return palm(seed);
  if (type === "tree") return jungleTree(seed);
  const g = new THREE.Group();
  const rock = cached("rk", () => new THREE.DodecahedronGeometry(0.5, 0));
  if (type === "rock") add(g, rock, M().stone, [0, 0.3, 0], [seed, seed * 2, 0], [1.2, 0.8, 1]);
  else if (type === "bush") {
    for (let i = 0; i < 9; i++) add(g, leafBlade(0.8, 0.42, 0.5), leafMat(i % 2 ? "#5fb044" : "#418f38"), [0, 0.45, 0]).rotation.set(0.7, i * 0.7, 0, "YXZ");
    for (let i = 0; i < 3; i++) add(g, sphG(0.09, 8), col("#d9382b"), [Math.cos(i * 2.2) * 0.3, 0.5, Math.sin(i * 2.2) * 0.3]);
  } else if (type === "ore" || type === "copper") {
    add(g, rock, col("#565c60", 0.9), [0, 0.3, 0], [seed, 0, seed], [1.2, 0.9, 1.1]);
    for (let i = 0; i < 6; i++) add(g, cached("chunk", () => new THREE.OctahedronGeometry(0.16, 0)), col(type === "ore" ? "#c98a5c" : "#3fd0b0", 0.3, 0.6), [Math.cos(i * 1.7) * 0.45, 0.35 + (i % 3) * 0.16, Math.sin(i * 1.7) * 0.45]);
  } else if (type === "seaweed") {
    for (let i = 0; i < 6; i++) {
      const h = 1.2 + ((seed + i) % 4) * 0.5;
      add(g, leafBlade(h, 0.36, 0.08), leafMat(i % 2 ? "#3ea83a" : "#1f7f3b"), [Math.cos(i * 2) * 0.35, 0, Math.sin(i * 2) * 0.35]).rotation.set(Math.PI / 2 - 0.12, i, 0, "YXZ");
    }
  } else if (type === "coral") {
    const c = ["#c2566a", "#8e4a9e", "#d98a4a"][seed % 3];
    for (let i = 0; i < 5; i++) add(g, cylG(0.07, 0.13, 0.7 + (i % 3) * 0.35, 7), col(c, 0.9), [Math.cos(i * 1.3) * 0.3, 0.4 + (i % 3) * 0.15, Math.sin(i * 1.3) * 0.3], [Math.sin(i) * 0.35, 0, Math.cos(i * 2) * 0.35]);
  } else if (type === "sand") add(g, sphG(0.6, 10), col("#d8c890", 1), [0, 0, 0], [0, 0, 0], [1, 0.3, 1]);
  else if (type === "wreck") {
    add(g, boxG(1.1, 0.1, 0.7), M().rust, [0, 0.25, 0], [0.4, seed, 0.2]);
    add(g, torG(0.38, 0.07, 4.6), col("#777b80", 0.4, 0.8), [0.3, 0.3, 0.2], [1.2, 0, seed]);
    add(g, cylG(0.07, 0.07, 1.3), col("#8d8f94", 0.4, 0.8), [-0.2, 0.2, -0.2], [1.4, seed, 0]);
  } else {
    add(g, boxG(0.9, 0.5, 0.6), M().dark, [0, 0.27, 0]);
    add(g, cylG(0.3, 0.3, 0.9, 12), M().wood[1], [0, 0.52, 0], [0, 0, Math.PI / 2]);
    for (const x of [-0.3, 0.3]) add(g, torG(0.31, 0.03), col("#e3b23c", 0.3, 0.9), [x, 0.52, 0], [0, Math.PI / 2, 0]);
  }
  return g;
}

/* ---------------- floating debris ---------------- */
export function debris(kind: string, seed: number) {
  const g = new THREE.Group();
  const m = M();
  if (kind === "plank") {
    add(g, boxG(1.3, 0.09, 0.3), m.wood[seed % 4]);
    if (seed % 2) add(g, boxG(0.9, 0.08, 0.24), m.wood[(seed + 1) % 4], [0.12, 0.02, 0.32], [0, 0.3, 0]);
  } else if (kind === "plastic") {
    const c = seed % 3 ? "#d8f0f4" : "#6fb7e0";
    add(g, boxG(0.6, 0.18, 0.42), col(c, 0.35), [0, 0.02, 0]);
    add(g, torG(0.11, 0.03, Math.PI), col(c, 0.35), [0, 0.11, 0]);
  } else if (kind === "leaf") {
    for (let i = 0; i < 3; i++) add(g, leafBlade(0.8, 0.3, 0.05), leafMat("#5c9e3a"), [0, 0.06, 0]).rotation.y = i * 2.1;
  } else if (kind === "scrap") {
    add(g, boxG(0.55, 0.06, 0.4), m.rust, [0, 0.03, 0], [0.2, 0, 0.1]);
    add(g, torG(0.2, 0.045, 4), col("#8d8f94", 0.35, 0.8), [0.1, 0.1, 0], [1.3, 0, 0]);
  } else if (kind === "barrel") {
    add(g, cylG(0.34, 0.34, 0.9, 14), m.rust, [0, 0.12, 0], [0, 0, Math.PI / 2]);
    for (const x of [-0.25, 0.25]) add(g, torG(0.35, 0.028), col("#4a2a20", 0.5, 0.5), [x, 0.12, 0], [0, Math.PI / 2, 0]);
  } else if (kind === "crate") {
    add(g, boxG(0.75, 0.6, 0.75), m.wood[2], [0, 0.14, 0]);
    for (const y of [-0.1, 0.38]) add(g, boxG(0.8, 0.08, 0.8), col("#274766", 0.6, 0.3), [0, y, 0]);
  } else {
    add(g, cylG(0.11, 0.11, 0.4, 10), col("#3f9a72", 0.15), [0, 0.04, 0], [0, 0, Math.PI / 2]);
    add(g, cylG(0.045, 0.045, 0.18, 8), col("#3f9a72", 0.15), [0.28, 0.04, 0], [0, 0, Math.PI / 2]);
    add(g, cylG(0.05, 0.05, 0.06, 8), col("#8a5a32"), [0.39, 0.04, 0], [0, 0, Math.PI / 2]);
  }
  return g;
}

/* ---------------- tools ---------------- */
export function tool(item: string | null | undefined) {
  const g = new THREE.Group();
  if (!item) return g;
  const d = ITEMS[item];
  const m = M();
  const metal = col("#4a4e53", 0.35, 0.85);
  const shaft = (len: number) => add(g, cylG(0.028, 0.034, len, 8), m.wood[0], [0, len / 2 - 0.25, 0]);
  if (d.tool === "hook") {
    shaft(0.75);
    const head = col(d.color, 0.45, d.tier! > 2 ? 0.7 : 0.1);
    add(g, boxG(0.07, 0.34, 0.07), col("#24272b", 0.5, 0.5), [0, 0.56, 0]);
    add(g, cylG(0.052, 0.052, 0.24, 12), col("#e8e6dd", 0.9), [0, 0.55, 0]);
    add(g, boxG(0.3, 0.07, 0.06), head, [-0.1, 0.76, 0], [0, 0, 0.45]);
    add(g, boxG(0.07, 0.2, 0.06), head, [-0.23, 0.63, 0], [0, 0, -0.2]);
  } else if (d.tool === "hammer") {
    shaft(0.7);
    add(g, boxG(0.34, 0.2, 0.2), m.wood[3], [0, 0.52, 0]);
    for (const x of [-0.1, 0.1]) add(g, boxG(0.04, 0.22, 0.22), m.dark, [x, 0.52, 0]);
  } else if (d.tool === "spear") {
    shaft(1.35);
    add(g, coneG(d.tier === 1 ? 0.035 : 0.07, 0.36, d.tier === 1 ? 8 : 4), d.tier === 1 ? m.wood[2] : d.tier === 3 ? col("#d9a441", 0.3, 0.9) : metal, [0, 1.28, 0]);
    add(g, cylG(0.043, 0.043, 0.16, 8), d.tier === 1 ? m.dark : metal, [0, 1.04, 0]);
  } else if (d.tool === "axe") {
    shaft(0.75);
    add(g, boxG(0.24, 0.14, 0.05), metal, [-0.09, 0.46, 0]);
    add(g, boxG(0.06, 0.24, 0.035), col("#b9c0c6", 0.25, 0.9), [-0.22, 0.46, 0]);
  } else if (d.tool === "rod") {
    shaft(1.6);
    add(g, torG(0.06, 0.018), metal, [0.05, 0.12, 0]);
  } else if (d.tool === "paddle") {
    shaft(1);
    add(g, boxG(0.22, 0.45, 0.04), m.wood[1], [0, 0.9, 0]);
  } else if (d.cat === "food") {
    if (d.icon === "fish") {
      add(g, sphG(0.1, 10), col(d.color, 0.4, 0.2), [0, 0.1, 0], [0, 0, 0], [2, 0.8, 0.5]);
      add(g, coneG(0.08, 0.12, 4), col(d.color), [-0.24, 0.1, 0], [0, 0, -Math.PI / 2]);
    } else if (d.icon === "bowl") {
      add(g, cylG(0.13, 0.08, 0.1, 12), m.dark, [0, 0.1, 0]);
      add(g, sphG(0.11, 10), col(d.color), [0, 0.14, 0], [0, 0, 0], [1, 0.45, 1]);
    } else add(g, sphG(0.11, 12), col(d.color, 0.6), [0, 0.1, 0]);
  } else if (item === "note") {
    add(g, cylG(0.05, 0.05, 0.3, 10), col("#e8dcc0", 1), [0, 0.12, 0], [0, 0, 1.2]);
    add(g, torG(0.052, 0.012), col("#b0432f"), [0, 0.12, 0], [0, 0, 1.2]);
  } else {
    add(g, boxG(0.18, 0.14, 0.14), col(d.color, 0.6), [0, 0.1, 0]);
  }
  return g;
}

export function viewModel() {
  const root = new THREE.Group();
  const skin = col("#b9825a", 0.65);
  const hand = (side: number) => {
    const h = new THREE.Group();
    add(h, capG(0.055, 0.42), skin, [side * 0.07, -0.22, 0.2], [0.95, 0, side * 0.3]);
    add(h, sphG(0.07, 12), skin, [0, -0.01, 0], [0, 0, 0], [0.85, 0.95, 1]);
    for (let i = 0; i < 4; i++) add(h, capG(0.018, 0.08), skin, [-side * 0.045, 0.04 - i * 0.03, -0.035], [0, 0, Math.PI / 2]);
    add(h, capG(0.022, 0.06), skin, [side * 0.02, 0.06, -0.02], [0.6, 0, side * -0.6]);
    return h;
  };
  const right = hand(1);
  right.position.set(0.36, -0.34, -0.62);
  const left = hand(-1);
  left.position.set(-0.4, -0.42, -0.6);
  const holder = new THREE.Group();
  right.add(holder);
  root.add(right, left);
  return { root, right, left, holder };
}

/* ---------------- people ---------------- */
export interface Human {
  g: THREE.Group; body: THREE.Group; arms: THREE.Group[]; legs: THREE.Group[]; holder: THREE.Group;
  /** rig GLB (bila model Drive berhasil dimuat) — pose diterapkan ke tulang */
  glb?: { bones: Record<string, THREE.Object3D | undefined>; rest: Map<THREE.Object3D, THREE.Quaternion> };
}

export function human(char: number): Human {
  const c = CHAR_COLORS[Math.abs(Math.round(char)) % CHAR_COLORS.length];
  const g = new THREE.Group(), body = new THREE.Group();
  g.add(body);
  const skin = col(c.skin, 0.65);
  add(body, capG(0.21, 0.32), col(c.shirt, 0.9), [0, 1.12, 0], [0, 0, 0], [1, 1, 0.72]);
  add(body, cylG(0.19, 0.2, 0.22, 12), col(c.pants, 0.9), [0, 0.84, 0], [0, 0, 0], [1, 1, 0.75]);
  add(body, cylG(0.06, 0.07, 0.1, 8), skin, [0, 1.47, 0]);
  add(body, sphG(0.15, 16), skin, [0, 1.63, 0], [0, 0, 0], [0.95, 1.08, 0.95]);
  add(body, sphG(0.162, 16), col(c.hair, 0.95), [0, 1.69, -0.03], [0, 0, 0], [1.02, 0.85, 1.02]);
  if (char % 2 === 0) add(body, sphG(0.075, 10), col(c.hair, 0.95), [0, 1.86, -0.06]);
  for (const x of [-0.052, 0.052]) add(body, sphG(0.018, 8), col("#1c120c"), [x, 1.64, 0.136]);
  add(body, coneG(0.022, 0.06, 6), skin, [0, 1.6, 0.15], [Math.PI / 2, 0, 0]);
  // coiled rope on the hip
  for (let i = 0; i < 3; i++) add(body, torG(0.13, 0.022), col("#b89055", 1), [-0.24, 0.8 + i * 0.015, 0], [0, Math.PI / 2, 0]);
  const arms = [-1, 1].map((s) => {
    const a = new THREE.Group();
    a.position.set(s * 0.27, 1.32, 0);
    add(a, capG(0.072, 0.16), col(c.shirt, 0.9), [0, -0.11, 0]);
    add(a, capG(0.052, 0.3), skin, [0, -0.38, 0]);
    add(a, sphG(0.06, 8), skin, [0, -0.6, 0]);
    body.add(a);
    return a;
  });
  const legs = [-1, 1].map((s) => {
    const l = new THREE.Group();
    l.position.set(s * 0.11, 0.8, 0);
    add(l, capG(0.095, 0.24), col(c.pants, 0.9), [0, -0.18, 0]);
    add(l, capG(0.062, 0.3), skin, [0, -0.52, 0]);
    add(l, boxG(0.12, 0.07, 0.24), skin, [0, -0.77, 0.05]);
    body.add(l);
    return l;
  });
  const holder = new THREE.Group();
  holder.position.set(0, -0.6, 0.02);
  holder.rotation.x = Math.PI / 2;
  arms[1].add(holder);
  const h: Human = { g, body, arms, legs, holder };
  // Ganti tubuh prosedural dengan model GLB dari Drive bila sudah terunduh.
  // Indeks karakter genap = pria, ganjil = wanita (sesuai CHAR_COLORS).
  spawnGLB(h, Math.abs(Math.round(char)) % 2 === 1 ? "/models/woman.glb" : "/models/man.glb");
  return h;
}

/* ---------------- Rig GLB (model karakter Drive) ---------------- */

const glbPromises = new Map<string, Promise<THREE.Object3D | null>>();
const glbWaiters = new Map<string, Set<Human>>();

function loadGLBTemplate(url: string): Promise<THREE.Object3D | null> {
  let p = glbPromises.get(url);
  if (p) return p;
  p = (async () => {
    try {
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(url);
      return gltf.scene;
    } catch {
      return null;
    }
  })();
  glbPromises.set(url, p);
  return p;
}

function spawnGLB(h: Human, url: string) {
  let set = glbWaiters.get(url);
  if (!set) glbWaiters.set(url, (set = new Set()));
  set.add(h);
  void loadGLBTemplate(url).then((tpl) => {
    if (!tpl) return;
    const waiters = glbWaiters.get(url);
    if (!waiters) return;
    for (const w of [...waiters]) applyGLB(w, tpl);
    waiters.clear();
  });
}

function findBone(bones: THREE.Object3D[], names: string[]): THREE.Object3D | undefined {
  for (const n of names) {
    const hit = bones.find((b) => b.name === n);
    if (hit) return hit;
  }
  for (const n of names) {
    const hit = bones.find((b) => b.name.toLowerCase().includes(n.toLowerCase()));
    if (hit) return hit;
  }
  return undefined;
}

/** Pasang clone model GLB ke Human: normalisasi skala 1.75 m, kaki di y=0, ikat holder ke tangan kanan. */
function applyGLB(h: Human, template: THREE.Object3D) {
  try {
    const clone = SkeletonUtils.clone(template);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const scale = size.y > 0.001 ? 1.75 / size.y : 1;
    const wrap = new THREE.Group();
    clone.scale.setScalar(scale);
    clone.position.set(-(box.min.x + size.x / 2) * scale, -box.min.y * scale, -(box.min.z + size.z / 2) * scale);
    wrap.add(clone);
    clone.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.frustumCulled = false; } });
    // kumpulkan tulang
    const bones: THREE.Object3D[] = [];
    clone.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o); });
    const rig: Record<string, THREE.Object3D | undefined> = {
      lua: findBone(bones, ["LeftArm_013", "CC_Base_L_Upperarm_053", "LeftArm", "L_Upperarm", "UpperArmL", "ArmL"]),
      lfa: findBone(bones, ["LeftForeArm_014", "CC_Base_L_Forearm_054", "LeftForeArm", "L_Forearm", "ForeArmL"]),
      lhand: findBone(bones, ["LeftHand_017", "CC_Base_L_Hand_058", "LeftHand", "L_Hand", "HandL"]),
      rua: findBone(bones, ["RightArm_038", "CC_Base_R_Upperarm_081", "RightArm", "R_Upperarm", "UpperArmR", "ArmR"]),
      rfa: findBone(bones, ["RightForeArm_039", "CC_Base_R_Forearm_082", "RightForeArm", "R_Forearm", "ForeArmR"]),
      rhand: findBone(bones, ["RightHand_042", "CC_Base_R_Hand_086", "RightHand", "R_Hand", "HandR"]),
      lul: findBone(bones, ["LeftUpLeg_063", "CC_Base_L_Thigh_00", "LeftUpLeg", "L_Thigh", "UpLegL", "ThighL"]),
      lll: findBone(bones, ["LeftLeg_064", "CC_Base_L_Calf_04", "LeftLeg", "L_Calf", "LegL", "CalfL"]),
      rul: findBone(bones, ["RightUpLeg_068", "CC_Base_R_Thigh_061", "RightUpLeg", "R_Thigh", "UpLegR", "ThighR"]),
      rll: findBone(bones, ["RightLeg_069", "CC_Base_R_Calf_065", "RightLeg", "R_Calf", "LegR", "CalfR"]),
      spine: findBone(bones, ["Spine1_03", "CC_Base_Spine01_034", "Spine", "Waist"]),
      head: findBone(bones, ["Head_08", "CC_Base_Head_038", "Head"]),
    };
    const rest = new Map<THREE.Object3D, THREE.Quaternion>();
    for (const b of Object.values(rig)) if (b) rest.set(b, b.quaternion.clone());
    // tukar isi body: prosedural -> GLB
    for (const child of [...h.body.children]) h.body.remove(child);
    h.body.add(wrap);
    if (rig.lua) h.arms[0] = rig.lua as unknown as THREE.Group;
    if (rig.rua) h.arms[1] = rig.rua as unknown as THREE.Group;
    if (rig.lul) h.legs[0] = rig.lul as unknown as THREE.Group;
    if (rig.rul) h.legs[1] = rig.rul as unknown as THREE.Group;
    const hand = rig.rhand ?? rig.rfa ?? rig.rua;
    if (hand) {
      hand.add(h.holder);
      h.holder.position.set(0, -0.04, 0.05);
      h.holder.rotation.set(Math.PI / 2 - 0.35, 0, 0.1);
    }
    h.glb = { bones: rig, rest };
  } catch {
    /* model gagal dipasang: tetap pakai tubuh prosedural */
  }
}

export function poseHuman(h: Human, t: number, moving: boolean, swimming: boolean, swing: number, holding: boolean) {
  const w = moving ? Math.sin(t * 9) : 0;
  if (h.glb) {
    const { bones, rest } = h.glb;
    const set = (bone: THREE.Object3D | undefined, rx: number, rz = 0) => {
      if (!bone) return;
      const r = rest.get(bone);
      if (!r) return;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz));
      bone.quaternion.copy(r).multiply(q);
    };
    if (swimming) {
      h.body.rotation.x = 1.25;
      h.body.position.set(0, 0.35, -0.55);
      set(bones.lul, Math.sin(t * 7) * 0.35);
      set(bones.rul, -Math.sin(t * 7) * 0.35);
      set(bones.lua, -2.3 + Math.sin(t * 5) * 0.7);
      set(bones.rua, -2.3 - Math.sin(t * 5) * 0.7);
      set(bones.lfa, -0.4);
      set(bones.rfa, -0.4);
    } else {
      h.body.rotation.x = moving ? 0.06 : 0;
      h.body.position.set(0, moving ? Math.abs(Math.sin(t * 9)) * 0.04 : Math.sin(t * 1.6) * 0.012, 0);
      set(bones.lul, w * 0.7);
      set(bones.rul, -w * 0.7);
      set(bones.lll, Math.max(0, -w) * 0.9 + 0.05);
      set(bones.rll, Math.max(0, w) * 0.9 + 0.05);
      set(bones.lua, -w * 0.55 - 0.04, 0.07);
      set(bones.lfa, -0.25 - Math.max(0, w) * 0.2);
      if (swing > 0) {
        set(bones.rua, -0.5 - Math.sin(swing * Math.PI) * 1.5, -0.1);
        set(bones.rfa, -0.5);
      } else if (holding) {
        set(bones.rua, -0.55 + w * 0.15, -0.08);
        set(bones.rfa, -0.7);
      } else {
        set(bones.rua, w * 0.55 - 0.04, -0.07);
        set(bones.rfa, -0.25 - Math.max(0, -w) * 0.2);
      }
      set(bones.spine, moving ? 0.05 : Math.sin(t * 1.6) * 0.015);
      set(bones.head, moving ? -0.04 : Math.sin(t * 0.9) * 0.03);
    }
    return;
  }
  h.body.rotation.x = swimming ? 1.3 : 0;
  h.body.position.set(0, swimming ? 0.3 : 0, swimming ? -0.8 : 0);
  h.legs[0].rotation.x = swimming ? Math.sin(t * 7) * 0.4 : w * 0.75;
  h.legs[1].rotation.x = swimming ? -Math.sin(t * 7) * 0.4 : -w * 0.75;
  h.arms[0].rotation.x = swimming ? -2.4 + Math.sin(t * 5) * 0.8 : -w * 0.6 + Math.sin(t * 1.6) * 0.04;
  h.arms[1].rotation.x = swing > 0 ? -1 - Math.sin(swing * Math.PI) * 1.4 : swimming ? -2.4 - Math.sin(t * 5) * 0.8 : holding ? -0.55 + w * 0.2 : w * 0.6;
  h.arms[0].rotation.z = -0.08;
  h.arms[1].rotation.z = 0.08;
}

/* ---------------- wildlife ---------------- */
export function shark() {
  const g = new THREE.Group();
  const top = new THREE.Color("#4b5966"), belly = new THREE.Color("#dfe6e6");
  const profile: [number, number][] = [[0.02, -2], [0.14, -1.7], [0.33, -1], [0.55, -0.2], [0.64, 0.45], [0.55, 1.1], [0.38, 1.6], [0.16, 1.95], [0.02, 2.05]];
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 22);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.85, 1, 1);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = pos.getY(i) < -0.08 + Math.sin(pos.getZ(i) * 7) * 0.05 ? belly : top;
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  add(g, geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 }));
  const fin = (pts: [number, number][], thick = 0.06) => {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    s.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
    s.quadraticCurveTo(pts[3][0], pts[3][1], pts[4][0], pts[4][1]);
    return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  };
  const fm = col("#465462", 0.5);
  // dorsal (shape x = forward, y = up)
  add(g, fin([[0.45, 0], [0.05, 0.75], [-0.45, 0.95], [-0.25, 0.4], [-0.3, 0]]), fm, [-0.03, 0.55, 0.15], [0, -Math.PI / 2, 0]);
  for (const s of [-1, 1]) add(g, fin([[0.3, 0], [0.05, 0.6], [-0.55, 1], [-0.3, 0.4], [-0.25, 0]], 0.04), fm, [s * 0.4, -0.25, 0.5], [-Math.PI / 2 + 0, s * 0.35, s * -Math.PI / 2]);
  const tail = new THREE.Group();
  tail.position.z = -1.85;
  add(tail, fin([[0.15, 0], [-0.1, 0.6], [-0.65, 0.95], [-0.4, 0.3], [-0.25, 0]]), fm, [-0.03, 0, 0], [0, -Math.PI / 2, 0]);
  add(tail, fin([[0.15, 0], [-0.05, -0.35], [-0.45, -0.55], [-0.3, -0.2], [-0.2, 0]]), fm, [-0.03, 0, 0], [0, -Math.PI / 2, 0]);
  g.add(tail);
  add(g, sphG(0.3, 14), col("#7a2230", 0.6), [0, -0.2, 1.62], [0, 0, 0], [0.9, 0.35, 1.1]);
  for (let i = 0; i < 11; i++) {
    const a = (i / 10) * Math.PI - Math.PI / 2;
    for (const [y, flip] of [[-0.12, Math.PI], [-0.28, 0]]) add(g, coneG(0.028, 0.09, 4), col("#f4f1e8", 0.3), [Math.sin(a) * 0.27, y, 1.62 + Math.cos(a) * 0.32], [flip, 0, 0]);
  }
  for (const s of [-1, 1]) {
    add(g, sphG(0.07, 10), col("#070809", 0.1), [s * 0.39, 0.08, 1.35]);
    for (let i = 0; i < 3; i++) add(g, boxG(0.012, 0.3, 0.035), col("#2c353e"), [s * 0.53, 0.02, 0.75 - i * 0.14], [0.2, 0, s * -0.1]);
  }
  g.userData.tail = tail;
  return g;
}

export function animal(type: string) {
  const g = new THREE.Group();
  const quad = (body: string, len: number, h: number, r: number, head = body) => {
    add(g, capG(r, len), col(body, 0.95), [0, h, 0], [Math.PI / 2, 0, 0]);
    add(g, sphG(r * 0.8, 12), col(head, 0.95), [0, h + r * 0.6, len / 2 + r]);
    for (const x of [-r * 0.6, r * 0.6]) for (const z of [-len / 2, len / 2]) add(g, cylG(r * 0.22, r * 0.18, h, 6), col(body), [x, h / 2, z]);
    for (const x of [-r * 0.35, r * 0.35]) add(g, sphG(0.03, 6), col("#111111"), [x, h + r * 0.85, len / 2 + r * 1.65]);
  };
  if (type === "babi") {
    quad("#4a382c", 0.6, 0.5, 0.3);
    add(g, cylG(0.1, 0.13, 0.18, 8), col("#8a5a50"), [0, 0.6, 0.85], [Math.PI / 2, 0, 0]);
    for (const x of [-0.12, 0.12]) add(g, coneG(0.03, 0.2, 6), col("#eee8d8"), [x, 0.55, 0.86], [0.4, 0, 0]);
  } else if (type === "kera") {
    quad("#7a5636", 0.25, 0.42, 0.18, "#c39a74");
    add(g, torG(0.25, 0.035, 4.2), col("#7a5636"), [0, 0.6, -0.4], [0, Math.PI / 2, 0]);
  } else if (type === "biawak") {
    quad("#4f5f34", 0.85, 0.2, 0.15);
    add(g, coneG(0.12, 0.9, 8), col("#4f5f34"), [0, 0.2, -1], [-Math.PI / 2, 0, 0]);
  } else if (type === "kambing") {
    quad("#e6ddcb", 0.5, 0.55, 0.23, "#cbb89a");
    for (const x of [-0.09, 0.09]) add(g, coneG(0.035, 0.25, 6), col("#6b5a46"), [x, 0.92, 0.48], [-0.6, 0, 0]);
  } else if (type === "kancil") {
    quad("#b06c38", 0.35, 0.45, 0.16, "#c98a52");
    for (let i = 0; i < 5; i++) add(g, sphG(0.06, 6), col("#6fae4a", 1), [(i % 2) * 0.1 - 0.05, 0.62, -0.2 + i * 0.09]);
    for (const x of [-0.09, 0.09]) add(g, coneG(0.04, 0.18, 5), col("#8a5230"), [x, 0.75, 0.34]);
  } else if (type === "ayam" || type === "burung") {
    const c = type === "ayam" ? "#b4562c" : "#3f8fbf";
    add(g, sphG(0.2, 10), col(c), [0, 0.35, 0], [0, 0, 0], [0.85, 0.85, 1.2]);
    add(g, sphG(0.1, 10), col(c), [0, 0.56, 0.18]);
    add(g, coneG(0.04, 0.12, 5), col("#e8b23a"), [0, 0.55, 0.31], [Math.PI / 2, 0, 0]);
    add(g, coneG(0.14, 0.34, 6), col(type === "ayam" ? "#2e4a3a" : "#e8d36a"), [0, 0.45, -0.3], [-1.9, 0, 0]);
    for (const x of [-0.06, 0.06]) add(g, cylG(0.014, 0.014, 0.24, 5), col("#e8b23a"), [x, 0.11, 0]);
  } else if (type === "ikanbuntal") {
    add(g, sphG(0.32, 14), col("#d9b45a"), [0, 0.3, 0]);
    for (let i = 0; i < 22; i++) {
      const y = 1 - (i / 21) * 2, a = i * 2.4, r = Math.sqrt(1 - y * y);
      const s = add(g, coneG(0.03, 0.13, 5), col("#8a6a30"), [Math.cos(a) * r * 0.36, 0.3 + y * 0.36, Math.sin(a) * r * 0.36]);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).normalize());
    }
    for (const x of [-0.14, 0.14]) add(g, sphG(0.05, 8), col("#111111"), [x, 0.4, 0.29]);
  } else {
    for (let i = 0; i < 12; i++) add(g, sphG(0.16 - i * 0.008, 8), col(i % 2 ? "#3f5a38" : "#566f3c"), [Math.sin(i * 0.8) * 0.18, 0.2, 0.8 - i * 0.2]);
    for (const x of [-0.08, 0.08]) add(g, sphG(0.035, 6), col("#ffd84a", 0.3), [x + Math.sin(0) * 0.18, 0.3, 0.9]);
  }
  return g;
}

/* ---------------- structures ---------------- */
/** Meshes for a placed building piece. Origin: cell centre at deck level. Edges are authored on the north (z=-1) side. */
export function structure(type: string, text = "") {
  const g = new THREE.Group();
  const m = M();
  const d = BUILDS[type];
  const post = (x: number, z: number, h: number, r = 0.07, mat: THREE.Material = m.dark) => add(g, cylG(r, r * 1.15, h, 8), mat, [x, h / 2, z]);
  const rope = (a: V3, b: V3) => {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    const mesh = add(g, cylG(0.025, 0.025, 1, 6), col("#5d4930", 1), [mid.x, mid.y, mid.z], [0, 0, 0], [1, va.distanceTo(vb), 1]);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.sub(va).normalize());
  };
  const planks = (y0: number, y1: number, xs: number, xe: number, z = -0.96) => {
    const n = Math.max(1, Math.round((xe - xs) / 0.33));
    const w = (xe - xs) / n;
    for (let i = 0; i < n; i++) add(g, boxG(Math.round((w - 0.015) * 100) / 100, Math.round((y1 - y0 - (i % 3) * 0.02) * 100) / 100, 0.08), m.wood[i % 4], [xs + w * (i + 0.5), (y0 + y1) / 2, z]);
  };
  const table = (h: number, w = 1.3, dp = 0.8) => {
    add(g, boxG(w, 0.08, dp), m.wood[2], [0, h, 0]);
    for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) for (const z of [-dp / 2 + 0.08, dp / 2 - 0.08]) post(x, z, h, 0.045);
  };
  const barrelGrill = (scale: number) => {
    for (const x of [-0.6, 0.6]) for (const s of [-1, 1]) add(g, boxG(0.09, 1.1, 0.09), m.wood[1], [x * scale, 0.45, s * 0.22], [s * -0.35, 0, x * 0.12]);
    const half = cached("half", () => new THREE.CylinderGeometry(0.34, 0.34, 1.15, 16, 1, true, 0, Math.PI));
    const inside = m.rust.clone();
    inside.side = THREE.DoubleSide;
    add(g, half, inside, [0, 0.95, 0], [0, 0, -Math.PI / 2], [1, scale, 1]);
    add(g, half, inside, [0, 1.3, -0.36], [-Math.PI / 2, 0, Math.PI / 2], [1, scale, 1]);
    const bowl = cached("endB", () => new THREE.CircleGeometry(0.34, 14, Math.PI, Math.PI));
    const lidEnd = cached("endL", () => new THREE.CircleGeometry(0.34, 14, -Math.PI / 2, Math.PI));
    for (const x of [-0.575 * scale, 0.575 * scale]) {
      add(g, bowl, inside, [x, 0.95, 0], [0, Math.PI / 2, 0]);
      add(g, lidEnd, inside, [x, 1.3, -0.36], [0, Math.PI / 2, 0]);
    }
    for (let i = 0; i < 6; i++) add(g, cylG(0.012, 0.012, 1.1 * scale, 5), col("#1f2124", 0.4, 0.8), [0, 0.92, -0.25 + i * 0.1], [0, 0, Math.PI / 2]);
    add(g, boxG(1 * scale, 0.04, 0.3), col("#ff7a2a", 0.4), [0, 0.7, 0]);
  };

  if (type === "floor" || type === "balcony") {
    for (let i = 0; i < 4; i++) add(g, boxG(0.49, 0.1, 2), m.wood[(i + 1) % 4], [-0.75 + i * 0.5, -0.05, 0]);
    add(g, boxG(2, 0.1, 0.16), m.dark, [0, -0.14, 0]);
    if (type === "balcony") for (const x of [-0.92, 0.92]) post(x, -0.92, 0.7);
  } else if (type === "bridge") {
    for (let i = 0; i < 6; i++) add(g, boxG(1.3, 0.08, 0.27), m.wood[i % 4], [0, -0.05, -0.84 + i * 0.335]);
    for (const x of [-0.68, 0.68]) add(g, cylG(0.035, 0.035, 2, 6), col("#b89055"), [x, -0.04, 0], [Math.PI / 2, 0, 0]);
  } else if (type === "roof") {
    for (let i = 0; i < 4; i++) add(g, boxG(0.55, 0.06, 2.15), m.roof, [-0.75 + i * 0.5, -0.02 + (i % 2) * 0.05, 0]);
    for (const z of [-0.8, 0.8]) add(g, cylG(0.05, 0.05, 2.1, 6), m.dark, [0, -0.1, z], [0, 0, Math.PI / 2]);
  } else if (type === "wall") {
    planks(0, 2.38, -1, 1);
    for (const y of [0.3, 2]) add(g, boxG(2, 0.12, 0.05), m.dark, [0, y, -0.9]);
  } else if (type === "halfwall") {
    planks(0, 1, -1, 1);
    add(g, boxG(2.04, 0.1, 0.18), m.dark, [0, 1.05, -0.96]);
  } else if (type === "window") {
    planks(0, 0.9, -1, 1);
    planks(1.7, 2.38, -1, 1);
    planks(0.9, 1.7, -1, -0.45);
    planks(0.9, 1.7, 0.45, 1);
    add(g, boxG(0.06, 0.8, 0.1), m.dark, [0, 1.3, -0.96]);
    for (const y of [0.9, 1.7]) add(g, boxG(1, 0.1, 0.14), m.dark, [0, y, -0.96]);
  } else if (type === "door") {
    planks(0, 2.38, -1, -0.55);
    planks(0, 2.38, 0.55, 1);
    planks(2.05, 2.38, -0.55, 0.55);
    const leaf = new THREE.Group();
    leaf.position.set(-0.53, 0, -0.96);
    for (let i = 0; i < 4; i++) add(leaf, boxG(0.255, 2, 0.07), m.wood[(i + 2) % 4], [0.14 + i * 0.265, 1.01, 0]);
    add(leaf, boxG(1.06, 0.12, 0.1), m.dark, [0.53, 1.5, 0]);
    add(leaf, sphG(0.05, 8), col("#d9a441", 0.3, 0.9), [0.92, 1, 0.08]);
    g.add(leaf);
    g.userData.leaf = leaf;
  } else if (type === "fence") {
    for (const x of [-0.98, 0, 0.98]) {
      post(x, -0.96, 1.05, 0.065);
      add(g, coneG(0.07, 0.14, 8), m.dark, [x, 1.12, -0.96]);
    }
    for (const y of [0.55, 0.9]) {
      rope([-0.98, y, -0.96], [0, y - 0.08, -0.96]);
      rope([0, y - 0.08, -0.96], [0.98, y, -0.96]);
    }
  } else if (type === "pillar") {
    post(0, 0, 2.4, 0.11);
    for (const y of [0.3, 2.1]) add(g, torG(0.125, 0.025), col("#b89055"), [0, y, 0], [Math.PI / 2, 0, 0]);
  } else if (type === "stair") {
    for (let i = 0; i < 8; i++) add(g, boxG(1.1, 0.08, 0.28), m.wood[i % 4], [0, 0.3 * i + 0.26, 0.88 - i * 0.25]);
    for (const x of [-0.6, 0.6]) add(g, boxG(0.09, 0.18, 3.15), m.dark, [x, 1.15, 0], [0.877, 0, 0]);
  } else if (type === "ladder") {
    for (const x of [-0.3, 0.3]) post(x, -0.7, 2.7, 0.05);
    for (let i = 0; i < 8; i++) add(g, cylG(0.03, 0.03, 0.6, 6), m.wood[0], [0, 0.25 + i * 0.32, -0.7], [0, 0, Math.PI / 2]);
  } else if (type.startsWith("purifier") || type === "waterauto") {
    const tank = col(type === "purifier" ? "#3f7f9a" : type === "purifier2" ? "#2f8fc8" : type === "purifier3" ? "#3560b0" : "#7a52b8", 0.35, 0.3);
    table(0.55, 1.2, 0.7);
    add(g, cylG(0.26, 0.3, type === "purifier" ? 0.34 : 0.6, 14), tank, [-0.25, type === "purifier" ? 0.76 : 0.9, 0]);
    add(g, coneG(0.34, 0.24, 14), new THREE.MeshStandardMaterial({ color: "#cfeaff", transparent: true, opacity: 0.45, roughness: 0.05 }), [-0.25, type === "purifier" ? 1.05 : 1.32, 0]);
    add(g, cylG(0.1, 0.08, 0.18, 10), col("#d8a15a", 0.6), [0.35, 0.68, 0.05]);
    rope([-0.05, 0.9, 0], [0.35, 0.8, 0.05]);
    g.userData.water = add(g, cylG(0.09, 0.09, 0.03, 10), col("#59c8ff", 0.1), [0.35, 0.775, 0.05]);
  } else if (type === "grill") barrelGrill(0.85);
  else if (type === "grill2") barrelGrill(1.35);
  else if (type === "pot") {
    for (let i = 0; i < 6; i++) add(g, sphG(0.13, 8), m.stone, [Math.cos(i) * 0.4, 0.08, Math.sin(i) * 0.4]);
    add(g, coneG(0.22, 0.34, 8), col("#ff8a2a", 0.4), [0, 0.18, 0]);
    add(g, sphG(0.38, 16), col("#35383d", 0.45, 0.7), [0, 0.62, 0], [0, 0, 0], [1, 0.75, 1]);
    add(g, torG(0.34, 0.035), col("#55585c", 0.4, 0.8), [0, 0.8, 0], [Math.PI / 2, 0, 0]);
  } else if (type === "kitchen") {
    table(0.85, 1.8, 0.8);
    barrelGrill(0.4);
    for (const x of [-0.6, 0.6]) add(g, cylG(0.18, 0.15, 0.24, 12), col("#aab4bd", 0.3, 0.9), [x, 1.02, 0]);
  } else if (type === "research") {
    table(0.8, 1.5, 0.85);
    add(g, boxG(0.6, 0.02, 0.42), col("#4a76b8", 0.9), [-0.25, 0.855, 0], [0, 0.2, 0]);
    add(g, cylG(0.05, 0.05, 0.34, 8), col("#d9a441", 0.3, 0.9), [0.35, 1.02, -0.1], [0.5, 0, 0.6]);
    add(g, torG(0.09, 0.018), col("#d9a441", 0.3, 0.9), [0.4, 0.87, 0.2], [Math.PI / 2, 0, 0]);
  } else if (type === "storage") {
    add(g, boxG(1.3, 0.62, 0.8), m.wood[1], [0, 0.32, 0]);
    add(g, boxG(1.36, 0.16, 0.86), m.wood[2], [0, 0.71, 0]);
    for (const x of [-0.6, 0.6]) add(g, boxG(0.12, 0.82, 0.9), col("#2c4564", 0.5, 0.5), [x, 0.4, 0]);
  } else if (type === "bed") {
    add(g, boxG(1, 0.18, 1.9), m.wood[3], [0, 0.2, 0]);
    add(g, boxG(0.9, 0.14, 1.75), col("#c9655a", 1), [0, 0.36, 0]);
    add(g, capG(0.13, 0.45), col("#e8dcc0", 1), [0, 0.48, -0.68], [0, 0, Math.PI / 2]);
  } else if (type === "table") table(0.8);
  else if (type === "chair") {
    table(0.45, 0.6, 0.6);
    for (const x of [-0.24, 0.24]) post(x, -0.26, 1.15, 0.04);
    for (const y of [0.78, 1.02]) add(g, boxG(0.55, 0.12, 0.05), m.wood[0], [0, y, -0.26]);
  } else if (type === "smelter") {
    add(g, cylG(0.45, 0.62, 1.1, 12), m.stone, [0, 0.55, 0]);
    add(g, cylG(0.2, 0.3, 0.8, 10), m.stone, [0, 1.45, 0]);
    add(g, boxG(0.34, 0.3, 0.1), col("#1b1412"), [0, 0.45, 0.55]);
    g.userData.fire = add(g, boxG(0.24, 0.16, 0.05), new THREE.MeshBasicMaterial({ color: "#ff8a2a" }), [0, 0.42, 0.6]);
  } else if (type === "charger") {
    add(g, boxG(1, 0.6, 0.6), col("#3d6f86", 0.5, 0.4), [0, 0.32, 0]);
    for (const x of [-0.28, 0, 0.28]) add(g, cylG(0.09, 0.09, 0.3, 10), col("#e3b23c", 0.35, 0.6), [x, 0.77, 0]);
  } else if (type === "net") {
    for (const x of [-0.9, 0.9]) add(g, boxG(0.12, 0.12, 2), m.wood[0], [x, 0.04, 0]);
    for (let i = 0; i < 6; i++) {
      add(g, cylG(0.02, 0.02, 1.8, 5), col("#c9b078"), [0, 0.04, -0.85 + i * 0.34], [0, 0, Math.PI / 2]);
      add(g, cylG(0.02, 0.02, 1.9, 5), col("#c9b078"), [-0.75 + i * 0.3, 0.04, 0], [Math.PI / 2, 0, 0]);
    }
  } else if (type === "trap") {
    for (const y of [0.1, 0.7]) add(g, torG(0.55, 0.04), m.dark, [0, y, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 10; i++) post(Math.cos(i * 0.628) * 0.55, Math.sin(i * 0.628) * 0.55, 0.75, 0.022);
  } else if (d.icon === "seed") {
    const w = type === "crop_l" ? 1.85 : 1.25;
    for (const s of [-1, 1]) {
      add(g, boxG(w, 0.45, 0.1), m.wood[3], [0, 0.23, (s * w) / 2], [s * 0.12, 0, 0]);
      add(g, boxG(0.1, 0.45, w), m.wood[1], [(s * w) / 2, 0.23, 0], [0, 0, s * -0.12]);
    }
    add(g, boxG(w - 0.08, 0.3, w - 0.08), col("#3a2a1c", 1), [0, 0.2, 0]);
    const crop = new THREE.Group();
    crop.position.y = 0.34;
    for (let i = 0; i < 9; i++) {
      const l = add(crop, leafBlade(0.75, 0.42, 0.55), leafMat(i % 2 ? "#4aa65a" : "#2f8a48"), [((i % 3) - 1) * w * 0.18, 0.25 + (i % 2) * 0.25, (Math.floor(i / 3) - 1) * w * 0.12]);
      l.rotation.set(0.45, i * 2.4, 0, "YXZ");
      if (i % 3 === 0) add(crop, cylG(0.03, 0.04, 0.6, 6), col("#6aa84f"), [((i % 3) - 1) * w * 0.18, 0.2, (Math.floor(i / 3) - 1) * w * 0.12]);
    }
    const fruit = new THREE.Group();
    for (const [x, z] of [[0.28, 0.25], [-0.3, -0.1]]) add(fruit, sphG(0.23, 16), col("#2f7a3a", 0.45), [x, 0.18, z], [0, 0, 0], [1.15, 1, 1]);
    crop.add(fruit);
    g.add(crop);
    g.userData.crop = crop;
    g.userData.fruit = fruit;
  } else if (type === "pen") {
    for (const x of [-0.92, 0.92]) for (const z of [-0.92, 0.92]) post(x, z, 0.8);
    for (const y of [0.35, 0.65]) for (const s of [-0.92, 0.92]) {
      add(g, boxG(1.85, 0.07, 0.05), m.wood[0], [0, y, s]);
      add(g, boxG(0.05, 0.07, 1.85), m.wood[2], [s, y, 0]);
    }
    add(g, boxG(1.6, 0.04, 1.6), col("#b89a52", 1), [0, 0.03, 0]);
    const herd = new THREE.Group();
    g.add(herd);
    g.userData.herd = herd;
  } else if (type === "sail") {
    post(0, 0, 4.6, 0.1, m.wood[1]);
    add(g, cylG(0.055, 0.055, 2.8, 8), m.dark, [0, 4.3, 0.08], [0, 0, Math.PI / 2]);
    const geo = new THREE.PlaneGeometry(2.6, 2.6, 10, 10);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.cos((p.getX(i) / 2.6) * Math.PI) * 0.55 * Math.cos((p.getY(i) / 2.6) * Math.PI * 0.8));
    geo.computeVertexNormals();
    const cloth = new THREE.MeshStandardMaterial({ map: noiseTexture("#cfc3a2", 2500, 0.15, 61), side: THREE.DoubleSide, roughness: 1 });
    g.userData.cloth = add(g, geo, cloth, [0, 2.95, 0.12]);
    g.userData.rolled = add(g, cylG(0.14, 0.14, 2.6, 10), cloth, [0, 4.15, 0.14], [0, 0, Math.PI / 2]);
  } else if (type === "rudder") {
    post(0, 0, 1.1, 0.1);
    const wheel = new THREE.Group();
    wheel.position.set(0, 1.15, 0.14);
    add(wheel, torG(0.34, 0.04), m.wood[2]);
    for (let i = 0; i < 4; i++) add(wheel, cylG(0.022, 0.022, 0.86, 6), m.wood[0], [0, 0, 0], [0, 0, (i * Math.PI) / 4]);
    g.add(wheel);
  } else if (type === "anchor") {
    for (const x of [-0.45, 0.45]) post(x, 0, 0.8, 0.08);
    add(g, cylG(0.22, 0.22, 0.75, 12), col("#b89055", 1), [0, 0.6, 0], [0, 0, Math.PI / 2]);
    add(g, torG(0.28, 0.06, Math.PI), col("#3c4146", 0.4, 0.8), [0, 0.3, 0.5], [0, 0, Math.PI]);
    add(g, cylG(0.05, 0.05, 0.5, 8), col("#3c4146", 0.4, 0.8), [0, 0.35, 0.5]);
  } else if (type === "receiver" || type === "navconsole") {
    table(0.75, 1.1, 0.6);
    add(g, boxG(0.9, 0.45, 0.35), col(type === "receiver" ? "#4f6b52" : "#4a4a68", 0.5, 0.4), [0, 1.02, 0]);
    add(g, boxG(0.42, 0.24, 0.02), new THREE.MeshBasicMaterial({ color: "#6dffb0" }), [-0.15, 1.06, 0.185]);
    for (let i = 0; i < 2; i++) add(g, cylG(0.05, 0.05, 0.06, 10), col("#222222"), [0.22 + i * 0.14, 1.02, 0.2], [Math.PI / 2, 0, 0]);
  } else if (type === "antenna") {
    post(0, 0, 3.6, 0.045, col("#9aa4ae", 0.3, 0.9));
    for (let i = 0; i < 4; i++) add(g, cylG(0.018, 0.018, 1 - i * 0.17, 5), col("#aab4bd", 0.3, 0.9), [0, 2.4 + i * 0.35, 0], [0, 0, Math.PI / 2]);
    add(g, sphG(0.06, 8), col("#d9382b"), [0, 3.65, 0]);
  } else if (type === "radar") {
    post(0, 0, 1.3, 0.09, col("#9aa4ae", 0.3, 0.9));
    const dish = new THREE.Group();
    dish.position.y = 1.45;
    add(dish, cached("dish", () => new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI * 2, 0, 1)), col("#d5dde2", 0.3, 0.6), [0, 0.35, 0], [Math.PI + 0.7, 0, 0]);
    g.add(dish);
    g.userData.spin = dish;
  } else if (type === "compass") {
    post(0, 0, 0.9, 0.12);
    add(g, cylG(0.24, 0.2, 0.16, 16), col("#d9a441", 0.3, 0.9), [0, 0.98, 0]);
    add(g, boxG(0.04, 0.02, 0.36), col("#d9382b"), [0, 1.07, 0]);
  } else if (type === "engine" || type === "engine_l") {
    const s = type === "engine" ? 1 : 1.3;
    add(g, boxG(0.9 * s, 0.5 * s, 0.7 * s), col(type === "engine" ? "#a8392c" : "#6a4a9a", 0.45, 0.6), [0, 0.3 * s, 0]);
    add(g, cylG(0.1, 0.1, 0.7, 8), col("#3c4146", 0.4, 0.8), [0.25, 0.8 * s, -0.2]);
    const wheel = new THREE.Group();
    wheel.position.set(0, 0.42, 0.52 * s);
    add(wheel, torG(0.34 * s, 0.05), m.wood[0]);
    for (let i = 0; i < 4; i++) add(wheel, boxG(0.12, 0.82 * s, 0.05), m.wood[2], [0, 0, 0], [0, 0, (i * Math.PI) / 4]);
    g.add(wheel);
    g.userData.wheel = wheel;
  } else if (type === "lamp") {
    post(0, 0, 1.5, 0.05);
    add(g, cylG(0.08, 0.05, 0.2, 8), col("#2a2018"), [0, 1.58, 0]);
    g.userData.fire = add(g, coneG(0.09, 0.28, 8), new THREE.MeshBasicMaterial({ color: "#ffb43a" }), [0, 1.82, 0]);
  } else if (type === "rug") {
    add(g, boxG(1.7, 0.02, 1.9), m.rug, [0, 0.015, 0]);
    for (let i = 0; i < 12; i++) for (const s of [-1, 1]) add(g, boxG(0.04, 0.015, 0.14), col("#8a2f3a"), [-0.8 + i * 0.145, 0.012, s * 1.01]);
  } else if (type === "sign") {
    post(0, 0, 1.4, 0.06);
    add(g, boxG(1, 0.55, 0.06), m.wood[2], [0, 1.45, 0.06]);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.95), new THREE.MeshStandardMaterial({ map: signTexture(text || "Rumahku"), transparent: true }));
    face.position.set(0, 1.45, 0.1);
    g.add(face);
  } else if (type === "flag") {
    post(0, 0, 3, 0.045);
    add(g, boxG(0.9, 0.28, 0.02), col("#d9382b", 1), [0.48, 2.84, 0]);
    add(g, boxG(0.9, 0.28, 0.02), col("#f4f1e8", 1), [0.48, 2.56, 0]);
  } else if (type === "plant") {
    add(g, cylG(0.3, 0.22, 0.4, 12), col("#b0603c", 0.9), [0, 0.2, 0]);
    for (let i = 0; i < 9; i++) add(g, leafBlade(0.85, 0.3, 0.6), leafMat(i % 2 ? "#3f9440" : "#66b24a"), [0, 0.45, 0]).rotation.set(0.9, i * 0.7, 0, "YXZ");
  } else if (type === "winch") {
    add(g, boxG(1.1, 0.75, 0.6), col("#5d4128", 0.9), [0, 0.38, 0]);
    add(g, cylG(0.16, 0.16, 1.2, 12), col("#3c4146", 0.4, 0.85), [0, 0.85, 0], [0, 0, Math.PI / 2]);
    for (const x of [-0.5, 0.5]) add(g, cylG(0.3, 0.3, 0.08, 18), col("#8d683f", 0.9), [x, 0.85, 0], [0, 0, Math.PI / 2]);
    add(g, boxG(0.1, 0.55, 0.1), m.dark, [0.72, 0.95, 0], [0, 0, -0.6]);
    for (let i = 0; i < 4; i++) add(g, torG(0.17, 0.03), col("#b89055", 1), [0, 0.85, -0.18 + i * 0.12], [0, Math.PI / 2, 0]);
  } else if (type === "mast") {
    post(0, 0, 4.4, 0.11);
    add(g, cylG(0.05, 0.05, 2.2, 8), m.dark, [0, 3.6, 0], [0, 0, Math.PI / 2]);
    add(g, sphG(0.09, 8), col("#d9a441", 0.3, 0.9), [0, 4.45, 0]);
    rope([-1.05, 3.6, 0], [0, 4.35, 0]); rope([1.05, 3.6, 0], [0, 4.35, 0]);
  } else if (type === "strawbed") {
    add(g, boxG(1.9, 0.22, 0.95), col("#c8a75a", 1), [0, 0.18, 0]);
    add(g, boxG(0.5, 0.2, 0.7), col("#e8dcc0", 1), [-0.6, 0.32, 0]);
    for (const x of [-0.85, 0.85]) for (const z of [-0.38, 0.38]) post(x, z, 0.14, 0.05);
  } else if (type === "hammock") {
    for (const x of [-0.95, 0.95]) post(x, 0, 1.7, 0.07);
    const cloth = add(g, boxG(1.85, 0.05, 0.85), col("#d97f78", 1), [0, 1.05, 0]);
    cloth.rotation.z = 0.02;
    for (let i = 0; i < 5; i++) add(g, boxG(0.06, 0.02, 0.85), col("#b4562c", 1), [-0.7 + i * 0.35, 1.09, 0]);
    for (const s of [-1, 1]) rope([s * 0.92, 1.05, 0], [s * 0.95, 1.55, 0]);
    add(g, boxG(0.45, 0.16, 0.6), col("#f4ead2", 1), [-0.55, 1.16, 0]);
  } else if (type === "counter") {
    table(0.9, 1.5, 0.75);
    add(g, boxG(0.35, 0.2, 0.35), col("#7fc0d8", 0.6), [-0.35, 1.04, 0.1]);
    add(g, cylG(0.09, 0.11, 0.22, 10), col("#b0603c", 0.9), [0.3, 1.05, -0.12]);
    add(g, sphG(0.11, 10), col("#e3b23c", 0.8), [0.45, 1.02, 0.18]);
  } else if (type === "barrel") {
    add(g, cylG(0.42, 0.38, 0.95, 14), m.wood[1], [0, 0.48, 0]);
    for (const y of [0.18, 0.5, 0.82]) add(g, cylG(0.44, 0.44, 0.05, 14), col("#3c4146", 0.5, 0.7), [0, y, 0]);
    add(g, cylG(0.46, 0.46, 0.06, 14), m.dark, [0, 0.98, 0]);
  } else if (type === "cratebin") {
    add(g, boxG(0.8, 0.7, 0.8), col("#4f8f7a", 0.8), [0, 0.35, 0]);
    add(g, boxG(0.9, 0.08, 0.9), m.dark, [0, 0.74, 0]);
    add(g, cylG(0.2, 0.26, 0.1, 10), col("#222222", 0.9), [0, 0.8, 0]);
  } else if (type === "seaming") {
    table(0.85, 1.4, 0.85);
    add(g, boxG(0.7, 0.06, 0.5), col("#e8dcc0", 1), [-0.2, 0.93, 0]);
    add(g, boxG(0.3, 0.18, 0.22), col("#8e5bd6", 0.6, 0.4), [0.42, 1.02, -0.18]);
    add(g, sphG(0.13, 10), col("#d97f78", 1), [0.1, 1.0, 0.22]);
  } else if (type === "well") {
    add(g, cylG(0.55, 0.65, 0.7, 10), m.stone, [0, 0.35, 0]);
    add(g, cylG(0.44, 0.44, 0.06, 10), col("#1d3a4a", 0.3), [0, 0.68, 0]);
    for (const x of [-0.6, 0.6]) post(x, 0, 1.5, 0.06);
    add(g, cylG(0.04, 0.04, 1.3, 8), m.dark, [0, 1.5, 0], [0, 0, Math.PI / 2]);
    add(g, cylG(0.12, 0.14, 0.25, 8), col("#b0603c", 0.9), [0, 1.15, 0]);
  } else if (type === "sofa") {
    add(g, boxG(1.8, 0.45, 0.8), col("#c4532f", 1), [0, 0.38, 0.05]);
    add(g, boxG(1.8, 0.75, 0.22), col("#b4562c", 1), [0, 0.78, -0.32]);
    for (const x of [-0.95, 0.95]) add(g, boxG(0.22, 0.35, 0.85), col("#a84a28", 1), [x, 0.68, 0.02]);
    add(g, boxG(0.42, 0.3, 0.18), col("#e3b23c", 1), [-0.5, 0.72, -0.18], [0, 0.3, 0.15]);
    add(g, boxG(0.42, 0.3, 0.18), col("#7fc0d8", 1), [0.45, 0.72, -0.18], [0, -0.25, -0.12]);
  } else if (type === "lantern") {
    post(0, 0, 1.35, 0.05);
    add(g, boxG(0.34, 0.45, 0.34), col("#2c2118", 0.8), [0, 1.55, 0]);
    g.userData.fire = add(g, boxG(0.22, 0.3, 0.22), new THREE.MeshBasicMaterial({ color: "#ffc75e" }), [0, 1.55, 0]);
    add(g, coneG(0.3, 0.22, 4), col("#3c4146", 0.5, 0.6), [0, 1.88, 0]);
  } else if (type === "shelf" || type === "painting" || type === "clock" || type === "curtain" || type === "trophy" || type === "stringlights") {
    // edge-mounted decorations (authored hanging on north side)
    if (type === "shelf") {
      add(g, boxG(1.5, 0.07, 0.34), m.wood[2], [0, 1.1, -0.8]);
      add(g, boxG(1.5, 0.07, 0.34), m.wood[2], [0, 1.55, -0.8]);
      for (let i = 0; i < 4; i++) add(g, cylG(0.07, 0.09, 0.24, 8), col(["#d97f78", "#7fc0d8", "#e3b23c", "#4f9a3c"][i], 0.7), [-0.55 + i * 0.36, 1.26, -0.8]);
      for (let i = 0; i < 3; i++) add(g, boxG(0.2, 0.3, 0.12), col(["#8e5bd6", "#c4532f", "#3f7fd0"][i], 0.9), [-0.4 + i * 0.4, 1.74, -0.8]);
    } else if (type === "painting") {
      add(g, boxG(1.3, 0.95, 0.07), m.dark, [0, 1.45, -0.9]);
      const art = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.8), new THREE.MeshStandardMaterial({ map: signTexture("🌊"), roughness: 0.95 }));
      art.position.set(0, 1.45, -0.86);
      g.add(art);
    } else if (type === "clock") {
      add(g, cylG(0.34, 0.34, 0.09, 20), m.dark, [0, 1.6, -0.9], [Math.PI / 2, 0, 0]);
      add(g, cylG(0.28, 0.28, 0.1, 20), col("#f4ead2", 0.6), [0, 1.6, -0.89], [Math.PI / 2, 0, 0]);
      add(g, boxG(0.035, 0.2, 0.02), col("#1c120c"), [0.05, 1.66, -0.83], [0, 0, -0.7]);
      add(g, boxG(0.035, 0.14, 0.02), col("#1c120c"), [-0.03, 1.55, -0.83], [0, 0, 2.2]);
    } else if (type === "curtain") {
      add(g, cylG(0.035, 0.035, 2, 8), m.dark, [0, 2.2, -0.85], [0, 0, Math.PI / 2]);
      for (let i = 0; i < 6; i++) add(g, boxG(0.3, 1.5, 0.04), col(i % 2 ? "#4f9a3c" : "#3f8a3a", 1), [-0.8 + i * 0.32, 1.42, -0.85 + (i % 2) * 0.04]);
    } else if (type === "trophy") {
      add(g, boxG(1.2, 0.8, 0.09), m.wood[1], [0, 1.4, -0.9]);
      for (let i = 0; i < 3; i++) add(g, coneG(0.07, 0.34, 6), col("#e8e2d2", 0.4), [-0.35 + i * 0.35, 1.35, -0.82], [Math.PI / 2.4, 0, 0]);
      add(g, sphG(0.13, 10), col("#d9d9d9", 0.4), [0, 1.68, -0.82]);
    } else {
      for (let i = 0; i < 7; i++) add(g, sphG(0.07, 8), new THREE.MeshBasicMaterial({ color: i % 2 ? "#ffc75e" : "#ff9d5c" }), [-0.9 + i * 0.3, 2.1 - Math.sin((i / 6) * Math.PI) * 0.35, -0.85]);
      rope([-1, 2.15, -0.85], [0, 1.78, -0.85]); rope([0, 1.78, -0.85], [1, 2.15, -0.85]);
    }
  } else if (type === "cupboard") {
    add(g, boxG(1.2, 1.7, 0.55), m.wood[1], [0, 0.85, 0]);
    add(g, boxG(0.5, 0.65, 0.04), m.dark, [-0.28, 1.25, 0.29]);
    add(g, boxG(0.5, 0.65, 0.04), m.dark, [0.28, 1.25, 0.29]);
    add(g, sphG(0.045, 8), col("#d9a441", 0.3, 0.9), [-0.06, 1.25, 0.33]);
    add(g, sphG(0.045, 8), col("#d9a441", 0.3, 0.9), [0.06, 1.25, 0.33]);
    add(g, boxG(1.3, 0.08, 0.65), m.dark, [0, 1.74, 0]);
  } else if (type === "flowerpot") {
    add(g, cylG(0.28, 0.2, 0.4, 12), col("#b0603c", 0.9), [0, 0.2, 0]);
    for (let i = 0; i < 5; i++) add(g, sphG(0.09, 8), col(["#e85d8a", "#e3b23c", "#d94f70"][i % 3], 0.7), [Math.sin(i * 1.7) * 0.18, 0.52 + (i % 2) * 0.08, Math.cos(i * 1.7) * 0.18]);
    for (let i = 0; i < 6; i++) add(g, leafBlade(0.5, 0.22, 0.5), leafMat("#4f9a3c"), [0, 0.4, 0]).rotation.set(0.7, i * 1.05, 0, "YXZ");
  } else if (type === "books") {
    const cols = ["#8e5bd6", "#c4532f", "#3f7fd0", "#4f9a3c"];
    for (let i = 0; i < 4; i++) add(g, boxG(0.55 - i * 0.04, 0.11, 0.4), col(cols[i], 0.9), [0, 0.06 + i * 0.115, 0], [0, i * 0.35, 0]);
    add(g, boxG(0.4, 0.05, 0.3), col("#e8dcc0", 1), [0.05, 0.55, 0], [0, 0.5, 0]);
  } else if (type === "candle") {
    add(g, cylG(0.16, 0.2, 0.06, 12), col("#8d683f", 0.5, 0.6), [0, 0.03, 0]);
    add(g, cylG(0.07, 0.09, 0.3, 10), col("#f4ead2", 0.6), [0, 0.2, 0]);
    g.userData.fire = add(g, coneG(0.045, 0.14, 8), new THREE.MeshBasicMaterial({ color: "#ffb43a" }), [0, 0.42, 0]);
  } else if (type === "bathtub") {
    add(g, boxG(1.7, 0.55, 0.85), m.wood[2], [0, 0.42, 0]);
    add(g, boxG(1.5, 0.1, 0.65), col("#4d7a9a", 0.3), [0, 0.66, 0]);
    for (const x of [-0.7, 0.7]) for (const z of [-0.3, 0.3]) post(x, z, 0.2, 0.05);
    add(g, cylG(0.05, 0.05, 0.5, 8), col("#9aa4ae", 0.3, 0.9), [-0.75, 0.85, 0]);
  } else if (type === "globe") {
    post(0, 0, 0.55, 0.06);
    add(g, cylG(0.3, 0.36, 0.08, 14), m.dark, [0, 0.58, 0]);
    const ball = add(g, sphG(0.34, 18), col("#4fa8d8", 0.7), [0, 0.98, 0]);
    ball.rotation.z = 0.4;
    for (let i = 0; i < 3; i++) add(g, torG(0.35, 0.012), col("#3f8a3a", 0.9), [Math.sin(i * 2) * 0.12, 0.98 + Math.cos(i * 2) * 0.14, Math.cos(i * 2) * 0.12], [i * 0.9, i * 1.3, 0]);
  } else if (type === "fern") {
    add(g, cylG(0.26, 0.3, 0.18, 10), col("#6b4a30", 1), [0, 0.09, 0]);
    for (let i = 0; i < 9; i++) add(g, leafBlade(0.8, 0.3, 0.55), leafMat(i % 2 ? "#2e7d32" : "#43a047"), [0, 0.18, 0]).rotation.set(0.55, i * 0.7, 0, "YXZ");
  } else {
    add(g, boxG(0.5, 0.25, 0.5), m.stone, [0, 0.12, 0]);
    add(g, cylG(0.12, 0.2, 0.8, 8), m.dark, [0, 0.65, 0]);
    add(g, cached("orn", () => new THREE.OctahedronGeometry(0.26, 0)), col("#d9a441", 0.3, 0.9), [0, 1.3, 0]);
  }
  return g;
}

/** Pesawat penumpang prosedural untuk cutscene jatuhnya pesawat (hidung ke -Z). */
export function airplane() {
  const g = new THREE.Group();
  const white = col("#e9edf2", 0.35, 0.15);
  const wingM = col("#d7dee6", 0.4, 0.2);
  wingM.side = THREE.DoubleSide;
  const prof: [number, number][] = [[0.1, -17], [0.65, -16.3], [1.2, -14.2], [1.68, -10.5], [1.9, -5], [1.96, 0], [1.9, 6], [1.74, 10], [1.32, 13.6], [0.72, 15.9], [0.12, 17.3]];
  const lathe = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 26);
  lathe.rotateX(-Math.PI / 2); // nose to -Z
  add(g, lathe, white);
  const radiusAt = (z: number) => {
    const y = -z;
    for (let i = 1; i < prof.length; i++) {
      if (y <= prof[i][1]) {
        const [r0, y0] = prof[i - 1], [r1, y1] = prof[i];
        return r1 === r0 ? r1 : r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
      }
    }
    return prof[prof.length - 1][0];
  };
  // garis jendela penumpang di kedua sisi badan
  const winM = col("#10151c", 0.25, 0.4);
  for (let z = -11.5; z <= 11.2; z += 1.05) {
    const r = radiusAt(z);
    if (r < 0.5) continue;
    for (const sd of [-1, 1]) {
      const w = add(g, boxG(0.06, 0.34, 0.62), winM, [sd * (r - 0.02), 0.45, z]);
      w.rotation.z = sd * -0.14;
    }
  }
  // jendela kokpit
  add(g, boxG(1.45, 0.42, 0.9), winM, [0, 0.78, -15.7], [0.55, 0, 0]);
  // livery: garis biru sepanjang badan bawah jendela
  for (const sd of [-1, 1]) {
    const stripe = add(g, boxG(0.05, 0.3, 21), col("#2456a6", 0.45, 0.2), [sd * 1.93, -0.05, 0]);
    stripe.rotation.z = sd * 0.05;
  }
  // sayap utama (extrude menyapu ke belakang)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -1.9); wingShape.lineTo(13, 0.7); wingShape.lineTo(13, 2.3); wingShape.lineTo(0, 3.5); wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.16, bevelEnabled: false });
  wingGeo.rotateX(Math.PI / 2);
  for (const sd of [1, -1]) {
    const w = add(g, wingGeo, wingM, [sd * 0.8, -0.72, 0]);
    if (sd < 0) w.scale.x = -1;
  }
  // stabilizer ekor
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, -0.8); tailShape.lineTo(5.4, 0.5); tailShape.lineTo(5.4, 1.5); tailShape.lineTo(0, 1.9); tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, { depth: 0.12, bevelEnabled: false });
  tailGeo.rotateX(Math.PI / 2);
  for (const sd of [1, -1]) {
    const w = add(g, tailGeo, wingM, [sd * 0.5, 0.95, -15.4]);
    if (sd < 0) w.scale.x = -1;
  }
  // sirip vertikal (ekor tegak) biru
  const finShape = new THREE.Shape();
  finShape.moveTo(13.4, 1.3); finShape.lineTo(14.6, 4.7); finShape.lineTo(16.9, 4.5); finShape.lineTo(17.6, 1.4); finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.16, bevelEnabled: false });
  finGeo.rotateY(Math.PI / 2);
  add(g, finGeo, col("#2456a6", 0.45, 0.2), [-0.08, 0, 0]);
  // mesin di bawah sayap
  const engGeo = new THREE.CylinderGeometry(0.88, 0.72, 3.4, 18);
  engGeo.rotateX(Math.PI / 2);
  for (const sd of [-1, 1]) {
    add(g, engGeo, white, [sd * 4.9, -1.75, -1.1]);
    add(g, boxG(0.16, 1.1, 2.0), wingM, [sd * 4.9, -0.95, -0.7]);
    const intake = add(g, new THREE.CircleGeometry(0.74, 18), col("#0b0d10", 0.6), [sd * 4.9, -1.75, -2.82], [0, Math.PI, 0]);
    intake.material = intake.material.clone();
    add(g, coneG(0.2, 0.6, 10), col("#9aa4ae", 0.35, 0.8), [sd * 4.9, -1.75, -2.75], [-Math.PI / 2, 0, 0]);
  }
  // api mesin kanan + cahaya
  const fireCone = add(g, coneG(0.55, 3.4, 12), new THREE.MeshBasicMaterial({ color: "#ff7a2b", transparent: true, opacity: 0.9 }), [4.9, -1.75, 2.1], [Math.PI / 2, 0, 0]);
  add(g, coneG(0.3, 2.2, 10), new THREE.MeshBasicMaterial({ color: "#ffc75e", transparent: true, opacity: 0.95 }), [4.9, -1.75, 1.6], [Math.PI / 2, 0, 0]);
  const fireLight = new THREE.PointLight("#ff8a3b", 140, 34, 1.7);
  fireLight.name = "extFire";
  fireLight.position.set(4.9, -1.75, 1.6);
  g.add(fireLight);
  // asap yang membuntuti kedua mesin
  const N = 170;
  const arr = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const side = i % 2 ? 4.9 : -4.9;
    arr[i * 3] = side + (((i * 37) % 100) / 100 - 0.5) * 1.4;
    arr[i * 3 + 1] = -1.75 + (((i * 53) % 100) / 100 - 0.5) * 1.4;
    arr[i * 3 + 2] = 1.4 + ((i * 29) % 100) / 100 * 28;
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  const smoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({ color: "#2e2e2e", size: 2.1, transparent: true, opacity: 0.5, depthWrite: false }));
  smoke.frustumCulled = false;
  g.add(smoke);
  g.userData.smoke = { arr, geo: smokeGeo };
  // puing-puing yang terlepas berhamburan di sekitar pesawat
  const debris: THREE.Object3D[] = [];
  const debPos: [number, number, number][] = [[7, 2, 4], [-6, -3, 7], [3, 4, 10], [-8, 1, 2], [0, -4, 12], [9, -2, -2], [-4, 5, -4]];
  debPos.forEach((pos, i) => {
    const d = add(g, boxG(0.7 + (i % 3) * 0.4, 0.12, 1 + (i % 4) * 0.35), i % 2 ? wingM : col("#8d683f", 0.9), pos);
    debris.push(d);
  });
  g.userData.debris = debris;
  g.userData.fireCone = fireCone;
  return g;
}

export function cooked(out: string) {
  return tool(out);
}
