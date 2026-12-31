import type { Inv } from "./data";

export interface Cell { t: string; hp: number }
export interface Cooking { out: string; t: number }
export interface Penned { type: string; fed: number; prod: number }

export interface Struct {
  id: number;
  type: string;
  x: number;
  z: number;
  lv: number;
  rot: number;
  open?: boolean;
  on?: boolean;
  fuel?: number;
  water?: number;
  timer?: number;
  charges?: number;
  seed?: string;
  grow?: number;
  items?: Cooking[];
  got?: Inv;
  animals?: Penned[];
  text?: string;
}

export interface Hook {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  state: "fly" | "water";
  reeling: boolean;
  tier: number;
  age: number;
  ids: number[];
  /** detik sejak hook menyentuh air; otomatis menarik kembali setelah jeda singkat */
  autoT?: number;
}

export interface Player {
  id: string;
  name: string;
  char: number;
  online: boolean;
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  hp: number; hunger: number; thirst: number; stamina: number; oxygen: number;
  inv: Inv;
  hot: (string | null)[];
  sel: number;
  dur: Inv;
  hook: Hook | null;
  fish: { x: number; z: number; t: number; bite: number } | null;
  moving: boolean;
  running: boolean;
  swimming: boolean;
  under: boolean;
  swing: number;
  spawn: { x: number; z: number; lv: number } | null;
  /** bumps whenever the host teleports the player */
  tp: number;
  hurt: number;
}

export interface Debris { id: number; kind: string; x: number; z: number; rot: number; speed: number; phase: number }

export interface Shark {
  id: number;
  x: number; y: number; z: number;
  yaw: number;
  state: "patrol" | "observe" | "approach" | "attack" | "chase" | "retreat" | "dead";
  t: number;
  hp: number;
  target: string;
  cooldown: number;
  bite: number;
  angle: number;
}

export interface Animal {
  id: string;
  type: string;
  loc: string;
  /** location-local */
  x: number; z: number;
  hx: number; hz: number;
  yaw: number;
  hp: number;
  t: number;
  bite: number;
  fed: number;
  /** sisa waktu kabur setelah diganggu pemain */
  flee?: number;
  /** sisa waktu berhenti/beristirahat (graze) */
  idle?: number;
}

export interface GameEvent {
  n: number;
  to?: string;
  kind: "toast" | "story" | "sfx" | "ending";
  text?: string;
  title?: string;
  sfx?: string;
  x?: number; y?: number; z?: number;
}

export interface World {
  v: 1;
  time: number;
  clock: number; // 0..1 day fraction
  weather: "clear" | "rain" | "storm";
  weatherT: number;
  rx: number; rz: number;
  vx: number; vz: number;
  wind: number;
  heading: number;
  anchored: boolean;
  autopilot: boolean;
  docked: string;
  cells: Record<string, Cell>;
  structs: Record<string, Struct>;
  storage: Inv;
  quest: Inv;
  players: Record<string, Player>;
  debris: Debris[];
  shark: Shark[];
  animals: Animal[];
  unlocked: number;
  done: Record<string, boolean>;
  flags: Record<string, boolean>;
  blueprints: string[];
  techs: string[];
  recipes: string[];
  codes: string[];
  harvested: Record<string, number>;
  stats: Record<string, number>;
  visited: Record<string, boolean>;
  events: GameEvent[];
  chat: { n: number; from: string; text: string }[];
  ending: boolean;
  nextId: number;
  spawnT: number;
  stream: number;
}

export type Action =
  | { a: "move"; x: number; y: number; z: number; yaw: number; pitch: number; moving: boolean; running: boolean; swimming: boolean; under: boolean }
  | { a: "select"; slot: number }
  | { a: "hotbar"; slot: number; item: string | null }
  | { a: "throwHook"; from: number[]; dir: number[]; power: number }
  | { a: "reel"; on: boolean }
  | { a: "pickup"; id: number }
  | { a: "harvest"; loc: string; node: string }
  | { a: "craft"; id: string }
  | { a: "research"; id: string }
  | { a: "build"; type: string; x: number; z: number; lv: number; rot: number }
  | { a: "demolish"; key: string }
  | { a: "repair"; key: string }
  | { a: "interact"; sid: number; cmd?: string }
  | { a: "poi"; id: string; answer?: number[] }
  | { a: "use"; item: string }
  | { a: "attack"; from: number[]; dir: number[] }
  | { a: "cast"; x: number; z: number }
  | { a: "pull" }
  | { a: "storage"; item: string; qty: number; take: boolean }
  | { a: "give"; to: string; item: string; qty: number }
  | { a: "code"; code: string }
  | { a: "helm"; cmd: "left" | "right" | "aim" | "auto" }
  | { a: "paddle"; dx: number; dz: number }
  | { a: "animal"; id: string }
  | { a: "chat"; text: string };
