import { BUILDS, ITEMS } from "./data";
import { GameAudio, type Mood } from "./audio";
import { Net, Voice, randomId, type NetData, type RoomInfo } from "./net";
import { groundAt, stepBody, type Body } from "./physics";
import { GameRenderer, type View } from "./render/scene";
import { waveHeight } from "./render/ocean";
import { CELL, DECK, LEVEL, TAMEABLE, addPlayer, applyAction, ck, createWorld, held, levelY, maxOxygen, poiY, promptFor, raftExtent, structList, tick } from "./sim";
import { heightAt, locationById, nearbyLocations, nodesFor } from "./terrain";
import type { Action, Player, World } from "./types";

export type Panel = null | "inventory" | "build" | "research" | "storage" | "map" | "journal" | "character" | "pause" | "settings" | "helm" | "radio" | "cook" | "puzzle" | "sign" | "chat";

export const DEFAULT_KEYS: Record<string, string> = {
  forward: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD", run: "ShiftLeft", jump: "Space", dive: "KeyC",
  interact: "KeyE", hook: "KeyQ", inventory: "Tab", build: "KeyB", rotate: "KeyR", level: "KeyX", map: "KeyM",
  journal: "KeyJ", character: "KeyC", chat: "KeyT", talk: "KeyV", eat: "KeyF", camera: "KeyY",
};
DEFAULT_KEYS.dive = "ControlLeft";

export const KEY_LABELS: Record<string, string> = {
  forward: "Maju", back: "Mundur", left: "Kiri", right: "Kanan", run: "Lari", jump: "Lompat / naik", dive: "Menyelam turun",
  interact: "Interaksi", hook: "Ambil hook", camera: "Kamera FPS/TPS", inventory: "Inventaris", build: "Menu bangun", rotate: "Putar bangunan", level: "Tingkat bangun",
  map: "Peta", journal: "Jurnal", character: "Karakter", chat: "Chat", talk: "Push to talk", eat: "Pakai item",
};

export interface Settings { sens: number; volume: number; music: number; shadows: boolean; keys: Record<string, string> }
export interface Profile { name: string; char: number; owner: string }
interface Target { kind: "debris" | "struct" | "node" | "poi" | "animal" | "player"; id: string; loc?: string; label: string; x?: number; y?: number; z?: number }

/** Durasi opening pesawat-terbakar → jatuh → hitam → bangun di rakit */
export const OPENING_LEN = 14;

const store = {
  get<T>(k: string, d: T): T {
    try {
      return { ...d, ...JSON.parse(localStorage.getItem(k) ?? "{}") };
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
};

export class Game {
  phase: "menu" | "lobby" | "game" = "menu";
  mode: "solo" | "host" | "client" = "solo";
  world: World = createWorld();
  me = "local";
  panel: Panel = null;
  panelArg: number | string = 0;
  toasts: { id: number; text: string }[] = [];
  stories: { title: string; text: string }[] = [];
  ending: string | null = null;
  target: Target | null = null;
  hint = "";
  buildType: string | null = "f_wood";
  demolish = false;
  charge = 0;
  cine = 0;
  /** "fps" = orang pertama, "tps" = orang ketiga */
  viewMode: "fps" | "tps" = "fps";
  toggleViewMode() {
    this.viewMode = this.viewMode === "fps" ? "tps" : "fps";
    this.notify();
  }
  paused = false;
  waypoint: { x: number; z: number; name: string } | null = null;
  preview: View["preview"] = null;
  waiting = false;
  error = "";
  tutorial: Record<string, boolean> = {};
  net: Net | null = null;
  voice: Voice | null = null;
  settings: Settings;
  profile: Profile;
  touch = false;
  saveState = "";
  audio = new GameAudio();
  joystick = { x: 0, y: 0 };
  touchRun = false;
  touchUp = 0;

  private renderer: GameRenderer;
  private menuWorld = this.showcase();
  private body: Body = { x: 0, y: DECK, z: 0, vy: 0, swimming: false, grounded: true };
  yaw = 0;
  pitch = -0.2;
  private keys = new Set<string>();
  private primary = false;
  private rotOffset = 0;
  private levelOffset = 0;
  private demoKey: string | null = null;
  private lastRaft = { x: 0, z: 0 };
  private lastEvent = 0;
  private tp = -1;
  private cooldown = 0;
  private swing = 0;
  private sendT = 0;
  private uiT = 0;
  private saveT = 0;
  private toastId = 1;
  private danger = 0;
  private last = performance.now();
  private raf = 0;
  private worker: Worker;
  private dragging = false;
  private reeling = false;
  private listeners = new Set<() => void>();
  private cleanup: (() => void)[] = [];
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.touch = window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
    this.settings = store.get<Settings>("fyy-settings", { sens: 1, volume: 0.7, music: 0.5, shadows: !this.touch, keys: DEFAULT_KEYS });
    this.settings.keys = { ...DEFAULT_KEYS, ...this.settings.keys };
    this.profile = store.get<Profile>("fyy-profile", { name: "Raka", char: 0, owner: "" });
    if (!this.profile.owner) {
      this.profile.owner = randomId();
      store.set("fyy-profile", this.profile);
    }
    this.audio.volume = this.settings.volume;
    this.audio.musicVolume = this.settings.music;
    this.renderer = new GameRenderer(canvas, { shadows: this.settings.shadows });
    this.bind();
    // Web workers are not throttled in background tabs, so a hosting player keeps the world alive.
    this.worker = new Worker(URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),80)"], { type: "text/javascript" })));
    this.worker.onmessage = () => {
      if (document.hidden && this.phase === "game" && this.mode === "host") this.frame(performance.now(), false);
    };
    const loop = (t: number) => {
      this.frame(t, true);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  notify() {
    this.listeners.forEach((f) => f());
  }
  get player(): Player | undefined {
    return this.world.players[this.me];
  }
  get position() {
    return this.body;
  }

  saveSettings() {
    this.audio.volume = this.settings.volume;
    this.audio.musicVolume = this.settings.music;
    store.set("fyy-settings", this.settings);
    store.set("fyy-profile", this.profile);
    this.notify();
  }

  private showcase(): World {
    const w = createWorld();
    for (let x = -3; x <= 2; x++) for (let z = -3; z <= 1; z++) w.cells[ck(x, z)] = { t: "f_wood", hp: 60 };
    let id = 1000;
    const put = (type: string, x: number, z: number, lv = 0, rot = 0) => (w.structs[++id] = { id, type, x, z, lv, rot, on: true, text: type === "sign" ? "Rumah Terapung" : undefined, seed: type.startsWith("crop") ? "seed_greens" : undefined, grow: 1 });
    for (const x of [-3, -2, -1]) { put("wall", x, -3); put("floor", x, -3, 1); put("floor", x, -2, 1); put("fence", x, -3, 1); }
    put("wall", -3, -3, 0, 3); put("window", -3, -2, 0, 3); put("pillar", -1, -2); put("pillar", -3, -1); put("stair", 0, -3);
    put("crop_l", -2, -2, 1); put("plant", -1, -3, 1); put("rug", -1, -1); put("chair", -1, -1); put("grill2", 1, -1); put("storage", -2, -2);
    put("lamp", -3, 0); put("sign", 1, -3); put("fence", 2, -3, 0, 1); put("fence", 2, -2, 0, 1); put("fence", 2, -1, 0, 1); put("sail", 1, -2); put("crop_s", -3, 1); put("flag", 2, 1);
    const p = addPlayer(w, "npc", "", 0);
    Object.assign(p, { x: -1.2, z: -0.6, yaw: Math.PI * 0.9, hot: Array(10).fill(null) });
    w.debris = w.debris.slice(0, 14);
    w.clock = 0.36;
    return w;
  }

  /* ---------- session ---------- */
  private enterWorld(w: World, fresh: boolean) {
    this.world = w;
    this.phase = "game";
    this.panel = null;
    this.paused = false;
    this.ending = null;
    this.stories = [];
    this.toasts = [];
    this.tp = -1;
    this.lastRaft = { x: w.rx, z: w.rz };
    this.lastEvent = w.nextId - 1;
    this.tutorial = fresh ? {} : { move: true, note: true, hook: true, craft: true, build: true, inventory: true };
    this.cine = fresh ? OPENING_LEN : 0;
    this.yaw = 0;
    this.pitch = -0.25;
    this.saveT = 8;
    this.notify();
  }

  newGame() {
    this.audio.start();
    this.mode = "solo";
    this.me = "local";
    const w = createWorld();
    addPlayer(w, this.me, this.profile.name, this.profile.char);
    this.enterWorld(w, true);
  }

  async loadSave(backup = false): Promise<World | null> {
    type Saved = World & { savedAt?: number };
    let local: Saved | null = null;
    try {
      local = JSON.parse(localStorage.getItem(backup ? "fyy-backup" : "fyy-save") ?? "null");
    } catch {}
    let remote: Saved | null = null;
    try {
      const r = await fetch(`/api/save?owner=${this.profile.owner}${backup ? "&backup=1" : ""}`);
      if (r.ok) remote = (await r.json()).data;
    } catch {}
    const best = (remote?.savedAt ?? 0) > (local?.savedAt ?? 0) ? remote : (local ?? remote);
    if (!best || best.v !== 1) return null;
    for (const p of Object.values(best.players)) Object.assign(p, { online: false, hook: null, fish: null });
    best.events = [];
    return best;
  }

  async continueGame(backup = false) {
    this.audio.start();
    const w = await this.loadSave(backup);
    if (!w) {
      this.error = "Belum ada data simpanan.";
      return this.notify();
    }
    this.mode = "solo";
    this.me = "local";
    addPlayer(w, this.me, this.profile.name, this.profile.char);
    this.enterWorld(w, false);
  }

  async save() {
    if (this.mode === "client" || this.phase !== "game") return;
    const data = { ...this.world, events: [], savedAt: Date.now() };
    try {
      const old = localStorage.getItem("fyy-save");
      if (old) localStorage.setItem("fyy-backup", old);
      localStorage.setItem("fyy-save", JSON.stringify(data));
    } catch {}
    try {
      const r = await fetch("/api/save", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner: this.profile.owner, data }) });
      this.saveState = r.ok ? "Tersimpan" : "Tersimpan di browser saja";
    } catch {
      this.saveState = "Tersimpan di browser saja";
    }
    this.notify();
  }

  private token() {
    let t = sessionStorage.getItem("fyy-token");
    if (!t) sessionStorage.setItem("fyy-token", (t = randomId()));
    return t;
  }

  async openRoom(op: "create" | "join", code?: string, loadWorld = false) {
    this.audio.start();
    this.error = "";
    const net = new Net(this.token());
    try {
      const saved = loadWorld ? await this.loadSave() : null;
      if (loadWorld && !saved) throw new Error("Belum ada data simpanan untuk dilanjutkan.");
      await net.enter(op, this.profile.name, this.profile.char, code);
      this.net = net;
      this.voice = new Voice(net);
      this.me = net.id;
      this.mode = op === "create" ? "host" : "client";
      this.phase = "lobby";
      if (op === "create") this.world = saved ?? createWorld();
      this.fresh = !saved;
      net.onRoom = (r) => this.onRoom(r);
      net.onMessage = (from, d) => this.onMessage(from, d);
      net.onStatus = () => {
        if (net.status === "closed") {
          this.leave();
          this.error = "Room ditutup oleh host atau koneksi hilang. Host dapat melanjutkan dari simpanan.";
        }
        this.notify();
      };
    } catch (e) {
      this.error = (e as Error).message;
    }
    this.notify();
  }

  private fresh = true;

  private onRoom(r: RoomInfo) {
    if (this.mode === "host" && r.started) {
      for (const m of r.members) {
        const p = this.world.players[m.id];
        if (!p && m.online) addPlayer(this.world, m.id, m.name, m.char);
        else if (p && p.online !== m.online) {
          if (m.online) addPlayer(this.world, m.id, m.name, m.char);
          else {
            p.online = false;
            p.hook = null;
          }
          this.push(`${m.name} ${m.online ? "tersambung kembali" : "terputus"}`);
        }
      }
      for (const p of Object.values(this.world.players)) if (!r.members.some((m) => m.id === p.id)) p.online = false;
    }
    if (this.phase === "lobby" && r.started) {
      if (this.mode === "host") {
        for (const m of r.members) addPlayer(this.world, m.id, m.name, m.char);
        this.enterWorld(this.world, this.fresh);
      } else {
        this.waiting = true;
        this.enterWorld(createWorld(), false);
      }
    }
    this.notify();
  }

  private onMessage(from: string, d: NetData) {
    if (d.k === "snap" && this.mode === "client") {
      const w = d.w as World;
      if (this.waiting) {
        if (!w.players[this.me]) return;
        this.waiting = false;
        this.lastRaft = { x: w.rx, z: w.rz };
        this.lastEvent = w.nextId - 1;
        this.cine = w.time < 20 ? 9 : 0;
        this.tutorial = w.time < 120 ? {} : { move: true, note: true, hook: true, craft: true, build: true, inventory: true };
      }
      this.world = w;
      // keep the optimistic hotbar selection until the host confirms it
      if (this.pendingSel !== undefined && this.player) {
        if (this.player.sel === this.pendingSel) this.pendingSel = undefined;
        else this.player.sel = this.pendingSel;
      }
    } else if (d.k === "act" && this.mode === "host" && this.phase === "game") applyAction(this.world, from, d.a);
    else if (d.k === "rtc" || d.k === "voice-on") this.voice?.signal(from, d as never);
  }
  private pendingSel: number | undefined;

  leave() {
    if (this.mode !== "client" && this.phase === "game") this.save();
    this.net?.leave();
    this.voice?.dispose();
    this.net = null;
    this.voice = null;
    this.phase = "menu";
    this.mode = "solo";
    this.panel = null;
    this.paused = false;
    this.waiting = false;
    this.world = createWorld();
    document.exitPointerLock?.();
    this.notify();
  }

  act(a: Action) {
    if (this.mode === "client") {
      if (a.a === "select" && this.player) {
        this.player.sel = a.slot;
        this.pendingSel = a.slot;
      }
      this.net?.send("host", { k: "act", a });
    } else applyAction(this.world, this.me, a);
  }

  push(text: string) {
    const id = this.toastId++;
    this.toasts = [...this.toasts.slice(-4), { id, text }];
    setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== id);
      this.notify();
    }, 4200);
  }

  open(panel: Panel, arg: number | string = 0) {
    this.panel = panel;
    this.panelArg = arg;
    this.paused = panel === "pause" || panel === "settings";
    if (panel === "inventory") this.tutorial.inventory = true;
    this.releasePrimary(true);
    if (panel) {
      this.keys.clear();
      document.exitPointerLock?.();
    }
    this.notify();
  }
  toggle(panel: Panel) {
    this.open(this.panel === panel ? null : panel);
  }

  selectSlot(slot: number) {
    this.charge = 0;
    this.primary = false;
    this.act({ a: "select", slot });
    this.notify();
  }

  /* ---------- input ---------- */
  private bind() {
    const on = <K extends keyof WindowEventMap>(t: Window | HTMLElement | Document, ev: K | string, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(ev, fn as EventListener, opts);
      this.cleanup.push(() => t.removeEventListener(ev, fn as EventListener, opts));
    };
    const typing = (e: Event) => (e.target as HTMLElement)?.tagName === "INPUT";
    on(window, "keydown", (e: KeyboardEvent) => {
      if (this.phase !== "game" || typing(e)) return;
      const K = this.settings.keys;
      const code = e.code;
      if (["Tab", "Space"].includes(code) || e.ctrlKey) e.preventDefault();
      if (this.cine > 0 && (code === "Space" || code === "Escape")) { this.cine = 0.01; return; }
      if (code === "Escape") return this.open(this.panel ? null : "pause");
      if (this.stories.length && (code === K.interact || code === "Enter")) return this.closeStory();
      if (code === K.inventory) return this.toggle("inventory");
      if (code === K.map) return this.toggle("map");
      if (code === K.journal) return this.toggle("journal");
      if (code === K.character) return this.toggle("character");
      if (code === K.build) {
        if (!this.ensureHammer()) return;
        return this.toggle("build");
      }
      if (code === K.chat) {
        e.preventDefault();
        return this.open("chat");
      }
      if (this.panel) return;
      this.keys.add(code);
      if (code.startsWith("Digit")) this.selectSlot((Number(code.slice(5)) + 9) % 10);
      if (e.repeat) return;
      if (code === K.interact) this.interact();
      if (code === K.hook) this.equipTool("hook");
      if (code === (K as Record<string, string>).camera) this.toggleViewMode();
      if (code === K.rotate) this.rotate();
      if (code === K.level) this.cycleLevel();
      if (code === K.eat) this.useHeld();
      if (code === K.talk) this.talk(true);
    });
    on(window, "keyup", (e: KeyboardEvent) => {
      this.keys.delete(e.code);
      if (e.code === this.settings.keys.talk) this.talk(false);
    });
    on(window, "blur", () => { this.keys.clear(); this.releasePrimary(true); this.talk(false); });
    on(window, "beforeunload", () => void this.save());
    // Browsers swallow Esc while the pointer is locked, so losing the lock opens the pause menu.
    on(document, "pointerlockchange", () => {
      if (!document.pointerLockElement && this.phase === "game" && !this.panel && !this.stories.length && !this.ending) this.open("pause");
    });
    on(this.canvas, "contextmenu", (e: Event) => e.preventDefault());
    on(this.canvas, "pointerdown", (e: PointerEvent) => {
      if (e.pointerType === "touch" || this.phase !== "game") return;
      this.audio.start();
      this.dragging = true;
      if (document.pointerLockElement !== this.canvas) {
        try {
          void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => {});
        } catch {}
      }
      if (e.button === 2) {
        if (this.player && held(this.player) === "hammer") this.open("build");
      } else if (!this.panel) this.pressPrimary();
    });
    on(window, "pointerup", (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      this.dragging = false;
      this.releasePrimary();
    });
    on(window, "mousemove", (e: MouseEvent) => {
      if (this.phase !== "game" || this.panel) return;
      if (document.pointerLockElement === this.canvas || this.dragging) this.look(e.movementX, e.movementY);
    });
    on(this.canvas, "wheel", (e: WheelEvent) => {
      if (this.phase === "game" && !this.panel && this.player) this.selectSlot((this.player.sel + (e.deltaY > 0 ? 1 : 9)) % 10);
    }, { passive: true });
  }

  look(dx: number, dy: number) {
    if (this.cine > 0) return;
    const s = 0.0024 * this.settings.sens;
    this.yaw -= dx * s;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * s));
  }
  rotate() {
    this.rotOffset = (this.rotOffset + 1) % 4;
  }
  cycleLevel() {
    this.levelOffset = (this.levelOffset + 1) % 2;
    this.push(this.levelOffset ? "Mode bangun: satu tingkat di atas" : "Mode bangun: tingkat saat ini");
  }
  talk(v: boolean) {
    if (!this.voice) return;
    if (v && !this.voice.enabled) void this.voice.enable().then((ok) => { if (!ok) this.push(this.voice!.error); });
    this.voice.setTalking(v);
    this.notify();
  }

  equipTool(kind: string) {
    const p = this.player;
    if (!p) return false;
    const best = Object.keys(p.inv).filter((k) => ITEMS[k].tool === kind).sort((a, b) => ITEMS[b].tier! - ITEMS[a].tier!)[0];
    if (!best) {
      this.push(kind === "hammer" ? "Buat Palu Bangun dulu (Tab → Alat): 4 kayu, 2 tali" : "Kamu belum punya alat itu");
      return false;
    }
    let slot = p.hot.indexOf(best);
    if (slot < 0) {
      slot = p.hot.indexOf(null);
      if (slot < 0) slot = 9;
      this.act({ a: "hotbar", slot, item: best });
    }
    this.selectSlot(slot);
    return true;
  }
  ensureHammer() {
    return (this.player && held(this.player) === "hammer") || this.equipTool("hammer");
  }

  useHeld() {
    const p = this.player;
    const item = p && held(p);
    if (!item) return;
    const d = ITEMS[item];
    if (d.cat === "food" || d.health || item === "note" || item === "repellent") {
      this.act({ a: "use", item });
      if (item === "note") this.tutorial.note = true;
      this.swing = 1;
    }
  }

  pressPrimary() {
    const p = this.player;
    if (!p || this.cine > 0 || this.panel || this.stories.length) return;
    const item = held(p);
    const tool = item ? ITEMS[item].tool : undefined;
    this.primary = true;
    if (tool === "hook") {
      if (p.hook) {
        this.reeling = true;
        this.act({ a: "reel", on: true });
      } else this.charge = 0.01;
    } else if (tool === "hammer") this.hammer();
    else if (tool === "rod") {
      if (p.fish) this.act({ a: "pull" });
      else {
        const eye = this.body.y + 1.6;
        const d = this.pitch < -0.12 ? Math.min(15, Math.max(3, eye / Math.tan(-this.pitch))) : 9;
        this.act({ a: "cast", x: this.body.x - Math.sin(this.yaw) * d, z: this.body.z - Math.cos(this.yaw) * d });
        this.swing = 1;
      }
    } else if (tool === "paddle") this.cooldown = 0;
    else if (tool === "spear") this.attack();
    else if (this.target?.kind === "node" || this.target?.kind === "debris") this.interact();
    else if (tool === "axe" || !item) this.attack();
    else this.useHeld();
  }

  releasePrimary(cancel = false) {
    if (!this.primary) return;
    this.primary = false;
    if (this.reeling) {
      this.reeling = false;
      this.act({ a: "reel", on: false });
    }
    if (this.charge > 0 && !cancel && this.player && !this.player.hook) {
      const dir = this.direction();
      const eye = this.body.y + (this.body.swimming ? 0.45 : 1.45);
      this.act({ a: "throwHook", from: [this.body.x + dir[0] * 0.6, eye, this.body.z + dir[2] * 0.6], dir, power: this.charge });
      this.swing = 1;
    }
    this.charge = 0;
  }

  private direction(): [number, number, number] {
    const c = Math.cos(this.pitch);
    return [-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c];
  }

  private attack() {
    if (this.cooldown > 0) return;
    this.cooldown = 0.55;
    this.swing = 1;
    this.act({ a: "attack", from: [this.body.x, this.body.y + (this.body.swimming ? 0.45 : 1.62), this.body.z], dir: this.direction() });
  }

  private hammer() {
    if (this.cooldown > 0) return;
    this.cooldown = 0.3;
    this.swing = 1;
    if (this.demolish) {
      if (this.demoKey) this.act({ a: "demolish", key: this.demoKey });
      return;
    }
    const aim = this.aimCell();
    const cell = this.world.cells[ck(aim.x, aim.z)];
    if (cell && cell.hp < (cell.t === "f_wood" ? 60 : cell.t === "f_reinf" ? 140 : 9999) && this.buildType && BUILDS[this.buildType].place === "foundation") return this.act({ a: "repair", key: ck(aim.x, aim.z) });
    if (this.preview) {
      this.act({ a: "build", ...this.preview });
      this.tutorial.build = true;
    } else this.open("build");
  }

  interact() {
    const t = this.target;
    const p = this.player;
    if (!t || !p) return;
    this.swing = 1;
    if (t.kind === "debris") this.act({ a: "pickup", id: Number(t.id) });
    else if (t.kind === "node") this.act({ a: "harvest", loc: t.loc!, node: t.id });
    else if (t.kind === "animal") this.act({ a: "animal", id: t.id });
    else if (t.kind === "player") this.open("inventory", t.id);
    else if (t.kind === "poi") {
      const l = locationById(t.loc!)!;
      const poi = l.pois.find((x) => x.id === t.id)!;
      if (poi.puzzle && !this.world.done[poi.id] && (poi.requires ?? []).every((r) => this.world.done[r])) this.open("puzzle", poi.id);
      else this.act({ a: "poi", id: t.id });
    } else {
      const s = this.world.structs[t.id];
      if (!s) return;
      if (s.type === "research") this.open("research");
      else if (s.type === "storage") this.open("storage");
      else if (s.type === "rudder" || s.type === "compass") this.open("helm");
      else if (s.type === "receiver") this.open("radio");
      else if (s.type === "sign") this.open("sign", s.id);
      else if ((s.type === "pot" && !s.items?.length) || (s.type === "kitchen" && !s.items?.some((i) => i.t <= 0))) this.open("cook", s.id);
      else this.act({ a: "interact", sid: s.id });
    }
  }

  closeStory() {
    this.stories = this.stories.slice(1);
    this.notify();
  }

  /* ---------- per frame ---------- */
  private aimCell() {
    const base = Math.max(0, Math.min(3, Math.floor((this.body.y - DECK + 0.4) / LEVEL)));
    const lv = Math.min(3, base + this.levelOffset);
    const eye = this.body.y + 1.62, plane = levelY(lv);
    const dir = this.direction();
    let d = dir[1] !== 0 ? (plane - eye) / dir[1] : -1;
    const flat = Math.hypot(dir[0], dir[2]) || 1;
    if (d < 0 || d * flat > 6) d = 3.2 / flat;
    const hx = this.body.x + dir[0] * d, hz = this.body.z + dir[2] * d;
    return { x: Math.round(hx / CELL), z: Math.round(hz / CELL), lv, hx, hz };
  }

  private updateBuild(p: Player) {
    this.preview = null;
    this.demoKey = null;
    if (held(p) !== "hammer" || this.panel) return;
    const a = this.aimCell();
    if (this.demolish) {
      if (this.target?.kind === "struct") this.demoKey = this.target.id;
      else {
        const s = structList(this.world).find((s) => s.x === a.x && s.z === a.z && s.lv === a.lv);
        this.demoKey = s ? String(s.id) : this.world.cells[ck(a.x, a.z)] ? ck(a.x, a.z) : null;
      }
      return;
    }
    if (!this.buildType) return;
    const def = BUILDS[this.buildType];
    const facing = ((Math.round(-this.yaw / (Math.PI / 2)) % 4) + 4) % 4;
    let rot = (facing + this.rotOffset) % 4;
    if (def.place === "edge") {
      const ox = a.hx - a.x * CELL, oz = a.hz - a.z * CELL;
      const near = Math.abs(ox) > Math.abs(oz) ? (ox > 0 ? 1 : 3) : oz > 0 ? 2 : 0;
      rot = (near + this.rotOffset) % 4;
    }
    this.preview = { type: this.buildType, x: a.x, z: a.z, lv: def.place === "foundation" ? 0 : def.id === "roof" || def.id === "floor" || def.id === "balcony" ? Math.max(1, a.lv) : a.lv, rot };
  }

  private findTarget(p: Player): Target | null {
    const w = this.world, b = this.body;
    const eye = b.y + (b.swimming ? 0.45 : 1.62);
    const [dx, dy, dz] = this.direction();
    let best: Target | null = null, score = 1e9;
    const test = (x: number, y: number, z: number, radius: number, max: number, make: () => Target) => {
      const ox = x - b.x, oy = y - eye, oz = z - b.z;
      const t = ox * dx + oy * dy + oz * dz;
      if (t < 0 || t > max) return;
      const off = Math.hypot(ox - dx * t, oy - dy * t, oz - dz * t);
      const s = t + off * 2.5;
      if (off < radius && s < score) { score = s; best = make(); }
    };
    for (const d of w.debris) if (Math.hypot(d.x - b.x, d.z - b.z) < 4 && b.y < 2) test(d.x, 0.1, d.z, 0.9, 4, () => ({ kind: "debris", id: String(d.id), label: "Ambil" }));
    for (const s of structList(w)) {
      if (["floor", "roof", "wall", "halfwall", "window", "fence", "pillar", "stair", "rug", "balcony", "bridge", "lamp", "flag", "plant", "ornament", "ladder", "antenna", "chair", "table", "radar"].includes(s.type)) continue;
      const edge = BUILDS[s.type].place === "edge";
      const x = s.x * CELL + (edge && s.rot === 1 ? 1 : 0), z = s.z * CELL - (edge && s.rot === 0 ? 1 : 0);
      test(x, levelY(s.lv) + (edge ? 1.1 : s.type === "net" || s.type.startsWith("crop") ? 0.3 : 0.8), z, 0.95, 4.2, () => ({ kind: "struct", id: String(s.id), label: promptFor(w, p, s) }));
    }
    for (const l of nearbyLocations(w.rx + b.x, w.rz + b.z, w.unlocked, 10)) {
      const ox = l.x - w.rx, oz = l.z - w.rz;
      for (const n of nodesFor(l)) {
        if ((w.harvested[n.id] ?? 0) > w.time || Math.abs(ox + n.x - b.x) > 6 || Math.abs(oz + n.z - b.z) > 6) continue;
        const tall = n.type === "palm" || n.type === "tree";
        const names: Record<string, string> = { palm: "Tebang pohon kelapa", tree: "Tebang pohon", rock: "Pecah batu", bush: "Petik tanaman", ore: "Tambang bijih logam", copper: "Tambang tembaga", seaweed: "Ambil rumput laut", sand: "Gali pasir", chest: "Buka peti", wreck: "Ambil rongsokan", coral: "Ambil karang" };
        test(ox + n.x, n.y + (tall ? 1.4 : 0.4), oz + n.z, tall ? 1.3 : 1, tall ? 4 : 4.2, () => ({ kind: "node", id: n.id, loc: l.id, label: names[n.type] }));
      }
      for (const poi of l.pois) test(ox + poi.x, poiY(l, poi) + 1.1, oz + poi.z, 1.3, 5, () => ({ kind: "poi", id: poi.id, loc: l.id, label: `${poi.kind === "npc" ? "Bicara dengan " : ""}${poi.label}` }));
    }
    for (const a of w.animals) {
      if (!TAMEABLE.includes(a.type)) continue;
      const l = locationById(a.loc)!;
      const x = l.x - w.rx + a.x, z = l.z - w.rz + a.z;
      if (Math.hypot(x - b.x, z - b.z) < 5) test(x, Math.max(heightAt(l, a.x, a.z), groundAt(w, x, z, b.y + 1)) + 0.4, z, 0.8, 4, () => ({ kind: "animal", id: a.id, label: `Beri makan / jinakkan ${a.type}` }));
    }
    for (const o of Object.values(w.players)) if (o.online && o.id !== this.me) test(o.x, o.y + 1.1, o.z, 0.7, 4, () => ({ kind: "player", id: o.id, label: `Beri barang ke ${o.name}` }));
    return best;
  }

  private processEvents() {
    const w = this.world;
    for (const e of w.events) {
      if (e.n <= this.lastEvent) continue;
      this.lastEvent = e.n;
      if (e.kind === "sfx") {
        const dx = (e.x ?? 0) - this.body.x, dz = (e.z ?? 0) - this.body.z;
        const positional = !e.to && e.sfx !== "arrive" && e.sfx !== "quest" && e.sfx !== "danger";
        if (e.to && e.to !== this.me) continue;
        if (positional && Math.hypot(dx, dz) > 45) continue;
        this.audio.play(e.sfx!, positional ? { x: dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw), y: (e.y ?? 0) - this.body.y, z: -dx * Math.sin(this.yaw) - dz * Math.cos(this.yaw) } : undefined);
        if (e.sfx === "splash" || e.sfx === "bite") this.renderer.splash(e.x ?? 0, 0.05, e.z ?? 0, e.sfx === "bite" ? 30 : 16);
        if (e.sfx === "pickup" && e.to === this.me) this.tutorial.hook = true;
        if (e.sfx === "craft") this.tutorial.craft = true;
        if (e.sfx === "danger") this.danger = 20;
      } else if (e.to && e.to !== this.me) continue;
      else if (e.kind === "toast") this.push(e.text!);
      else if (e.kind === "story") {
        this.stories = [...this.stories, { title: e.title!, text: e.text! }];
        this.releasePrimary(true);
        this.keys.clear();
        document.exitPointerLock?.();
      } else if (e.kind === "ending") {
        this.ending = e.text!;
        document.exitPointerLock?.();
        void this.save();
      }
    }
  }

  private frame(now: number, render: boolean) {
    const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const t = now / 1000;
    if (this.phase !== "game" || this.waiting) {
      const w = this.menuWorld;
      tick(w, dt);
      w.players.npc.hp = 100;
      w.players.npc.hunger = w.players.npc.thirst = 90;
      w.shark[0].cooldown = 999;
      if (render) {
        const a = Math.sin(t * 0.06) * 0.12;
        this.resize();
        this.renderer.update(w, "cam", { x: 6.6 + Math.sin(a) * 2, y: 0.9, z: 7.6, yaw: 0.78 + a, pitch: -0.07, moving: false, under: false, swimming: false, swing: 0, charge: 0, preview: null, demolish: null, menuCam: true }, dt);
      }
      return;
    }
    const w = this.world;
    if (this.mode === "solo" && this.paused) {
      if (render) this.draw(0);
      return;
    }
    if (this.mode !== "client") tick(w, dt);
    const p = this.player;
    if (!p) return;
    const b = this.body;

    // adopt host teleports (spawn, respawn, rejoin), and drift with the world when off the raft
    if (p.tp !== this.tp) {
      this.tp = p.tp;
      Object.assign(b, { x: p.x, y: p.y, z: p.z, vy: 0, swimming: false });
    } else {
      const mx = w.rx - this.lastRaft.x, mz = w.rz - this.lastRaft.z;
      const onRaft = !b.swimming && b.y >= DECK - 0.3 && (!!w.cells[ck(Math.round(b.x / CELL), Math.round(b.z / CELL))] || b.y > 1.5);
      if (!onRaft) { b.x -= mx; b.z -= mz; }
    }
    this.lastRaft = { x: w.rx, z: w.rz };

    const K = this.settings.keys;
    const down = (k: string) => this.keys.has(K[k]);
    const frozen = !!this.panel || this.cine > 0 || this.stories.length > 0 || !!this.ending;
    const f = frozen ? 0 : (down("forward") || this.keys.has("ArrowUp") ? 1 : 0) - (down("back") || this.keys.has("ArrowDown") ? 1 : 0) - this.joystick.y;
    const s = frozen ? 0 : (down("right") || this.keys.has("ArrowRight") ? 1 : 0) - (down("left") || this.keys.has("ArrowLeft") ? 1 : 0) + this.joystick.x;
    const run = (down("run") || this.touchRun) && p.stamina > 4;
    const jump = !frozen && (down("jump") || this.touchUp > 0);
    const up = frozen ? 0 : (jump ? 1 : 0) - (down("dive") || this.touchUp < 0 ? 1 : 0);
    const oldX = b.x, oldZ = b.z;
    stepBody(w, b, { f: Math.max(-1, Math.min(1, f)), s: Math.max(-1, Math.min(1, s)), up, jump, run, yaw: this.yaw, pitch: this.pitch, speedMul: p.hunger < 15 || p.thirst < 10 ? 0.65 : p.stamina < 5 ? 0.8 : 1, fins: !!p.inv.fins }, dt);
    const moving = Math.hypot(b.x - oldX, b.z - oldZ) > dt * 0.5;
    if (moving && Math.hypot(f, s) > 0.3) this.tutorial.move = true;
    const under = b.swimming && b.y + 0.45 < -0.02;

    const move: Action = { a: "move", x: b.x, y: b.y, z: b.z, yaw: this.yaw, pitch: this.pitch, moving, running: run && moving, swimming: b.swimming, under };
    this.sendT -= dt;
    if (this.mode === "client") {
      if (this.sendT <= 0) { this.sendT = 0.09; this.net?.send("host", { k: "act", a: move }); }
    } else {
      applyAction(w, this.me, move);
      if (this.mode === "host" && this.sendT <= 0) {
        this.sendT = 0.11;
        for (const k in w.harvested) if (w.harvested[k] < w.time) delete w.harvested[k];
        this.net?.snapshot({ k: "snap", w });
      }
    }

    this.cooldown -= dt;
    this.swing = Math.max(0, this.swing - dt * 3);
    const item = held(p);
    const tool = item ? ITEMS[item].tool : undefined;
    if (this.charge > 0) this.charge = Math.min(1, this.charge + dt * 0.9);
    if (this.primary && tool === "paddle" && this.cooldown <= 0) {
      this.cooldown = 0.7;
      this.swing = 1;
      this.act({ a: "paddle", dx: -Math.sin(this.yaw), dz: -Math.cos(this.yaw) });
    }
    if (this.primary && tool === "spear") this.attack();

    this.target = frozen ? null : this.findTarget(p);
    this.updateBuild(p);
    this.processEvents();
    this.hint = this.hintFor(p);

    if (this.cine > 0) this.cine = Math.max(0, this.cine - dt);
    this.saveT -= dt;
    if (this.saveT <= 0 && this.mode !== "client") { this.saveT = 25; void this.save(); }

    // audio
    this.danger -= dt;
    const island = w.docked ? 1 : 0;
    const threat = w.shark.some((s) => s.state === "attack" || s.state === "chase") || (this.danger > 0 && w.shark.some((s) => s.state === "approach"));
    const mood: Mood = threat ? "danger" : this.stories.length || this.ending || w.docked.startsWith("ch") ? "story" : island ? "adventure" : "calm";
    this.audio.update({ under, rain: w.weather === "storm" ? 1 : w.weather === "rain" ? 0.5 : 0, speed: Math.hypot(w.vx, w.vz), engine: structList(w).some((s) => s.type.startsWith("engine") && s.on && (s.fuel ?? 0) > 0), island, mood }, dt);
    if (this.voice) {
      const d: Record<string, number> = {};
      for (const o of Object.values(w.players)) d[o.id] = Math.hypot(o.x - b.x, o.z - b.z);
      this.voice.spatial(d);
    }

    if (render) this.draw(dt, under, moving);
    this.uiT -= dt;
    if (this.uiT <= 0) { this.uiT = 0.1; this.notify(); }
  }

  private resize() {
    const c = this.canvas;
    const w = c.clientWidth, h = c.clientHeight;
    const r = this.renderer.renderer.getPixelRatio();
    if (w && h && (Math.abs(c.width - Math.floor(w * r)) > 1 || Math.abs(c.height - Math.floor(h * r)) > 1)) this.renderer.resize(w, h);
  }

  private draw(dt: number, under = false, moving = false) {
    this.resize();
    const b = this.body;
    const bob = b.swimming && !under ? waveHeight(b.x, b.z, performance.now() / 1000, this.world.rx, this.world.rz, raftExtent(this.world), 0) * 0.4 : 0;
    let { yaw, pitch } = this;
    let y = b.y + bob, roll = 0;
    let plane = false, black = false;
    let fallT: number | undefined;
    if (this.cine > 0) {
      // Opening: 0–5s di pesawat terbakar → 5–8.5s jatuh → 8.5–10.5s hitam → 10.5–14s bangun di rakit
      const t = OPENING_LEN - this.cine;
      const ease = (a: number, z: number) => { const u = Math.max(0, Math.min(1, (t - a) / (z - a))); return u * u * (3 - 2 * u); };
      if (t < 5) {
        plane = true;
        const shake = 1 - t * 0.06;
        pitch = -0.15 + Math.sin(t * 9.3) * 0.05 * shake;
        yaw = this.yaw + Math.sin(t * 7.1) * 0.06 * shake + Math.sin(t * 0.55) * 0.38 * ease(1.2, 3.5);
        roll = Math.sin(t * 11.7) * 0.09 * shake + ease(3.5, 5) * -0.5;
        y = b.y + 24;
      } else if (t < 8.5) {
        const fall = ease(5, 8.5);
        fallT = fall;
        y = b.y + 24 * (1 - fall) + 2;
        pitch = 0.28 - fall * 1.5 + Math.sin(t * 6) * 0.03;
        yaw = this.yaw + fall * 0.6;
        roll = -0.5 * (1 - fall) + Math.sin(t * 8) * 0.05;
      } else if (t < 10.5) {
        black = true;
        y = b.y - 1.25;
        pitch = 1.25;
      } else {
        const rise = ease(10.8, 13);
        y = b.y - (1 - rise) * 1.25;
        pitch = 1.25 * (1 - rise) + this.pitch * ease(13, 14) - 0.05 * rise;
        yaw = this.yaw + Math.sin(ease(11, 13.8) * Math.PI * 2) * 1.5;
        roll = (1 - rise) * 0.35;
      }
    }
    const tg = this.target;
    const focus = tg && tg.x !== undefined ? { x: tg.x, y: tg.y ?? 0.5, z: tg.z ?? 0 } : null;
    this.renderer.update(this.world, this.me, { x: b.x, y, z: b.z, yaw, pitch, roll, moving, under, swimming: b.swimming, swing: this.swing, charge: this.charge, preview: this.preview, demolish: this.demoKey, third: this.viewMode === "tps" && this.cine <= 0, black, plane, fallT, focus }, dt);
  }

  private hintFor(p: Player) {
    const item = held(p);
    const tool = item ? ITEMS[item].tool : undefined;
    const t = this.touch;
    if (this.body.swimming && this.body.y > -0.6) return t ? "Tombol ▲ untuk naik ke rakit" : "Spasi: naik ke rakit/daratan · lihat ke bawah + W untuk menyelam";
    if (tool === "hook") return p.hook ? "Hook kembali sendiri…" : t ? "Tahan tombol PAKAI lalu lepas untuk melempar — hook pulang otomatis" : "Tahan klik kiri, lepas untuk melempar — hook pulang otomatis";
    if (tool === "hammer") return this.demolish ? "Mode bongkar · klik untuk membongkar" : `${this.buildType ? BUILDS[this.buildType].name : ""} · ${t ? "PUTAR / MENU" : "R putar · B menu · X tingkat"}`;
    if (tool === "rod") return p.fish ? (p.fish.bite > 0 ? "❗ TARIK!" : "Menunggu gigitan…") : "Klik untuk melempar pancing";
    if (tool === "paddle") return "Tahan untuk mendayung ke arah pandangan";
    if (item && (ITEMS[item].cat === "food" || item === "note")) return t ? "PAKAI untuk menggunakan" : "Klik kiri / F untuk menggunakan";
    return "";
  }

  maxOxygen() {
    return this.player ? maxOxygen(this.player) : 30;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.worker.terminate();
    this.cleanup.forEach((f) => f());
    this.net?.leave();
    this.voice?.dispose();
    this.audio.stop();
    this.renderer.dispose();
  }
}
