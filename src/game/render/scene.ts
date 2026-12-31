import * as THREE from "three";
import { BUILDS, ITEMS } from "../data";
import { CELL, DECK, canBuild, levelY, normalizeEdge, raftExtent, held, poiY } from "../sim";
import type { Location, Poi } from "../story";
import { hasTerrain, heightAt, locationById, nearbyLocations, nodesFor, noise, rng } from "../terrain";
import type { Player, World } from "../types";
import * as models from "./models";
import { add, boxG, col, cylG, M, sphG, type Human } from "./models";
import { makeOcean, makeSky, waveHeight } from "./ocean";
import { labelSprite, noiseTexture } from "./textures";

export interface View {
  x: number; y: number; z: number; yaw: number; pitch: number;
  moving: boolean; under: boolean; swimming: boolean;
  swing: number; charge: number;
  preview: { type: string; x: number; z: number; lv: number; rot: number } | null;
  demolish: string | null;
  menuCam?: boolean;
  roll?: number;
  /** kamera orang ketiga: mundur dari pemain, karakter sendiri terlihat */
  third?: boolean;
  /** layar hitam penuh (transisi opening pesawat) */
  black?: boolean;
  /** interior pesawat terbakar (opening) */
  plane?: boolean;
  /** titik fokus interaksi: ring kilau dipasang di sini */
  focus?: { x: number; y: number; z: number } | null;
  /** progres 0..1 fase jatuh opening (pesawat eksterior terlihat) */
  fallT?: number;
}

interface LocView { g: THREE.Group; loc: Location; nodes: Map<string, THREE.Object3D>; pois: Map<string, THREE.Object3D>; doors: Map<string, THREE.Object3D> }

const lerpAngle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(72, 1, 0.08, 900);
  private vmScene = new THREE.Scene();
  private vmCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  private vm = models.viewModel();
  private vmItem: string | null | undefined = undefined;
  private ocean = makeOcean();
  private sky = makeSky();
  private sun = new THREE.DirectionalLight("#fff1d6", 2.6);
  private hemi = new THREE.HemisphereLight("#bfe9f5", "#6a5536", 1.15);
  private vmLight = new THREE.DirectionalLight("#fff1d6", 1.8);
  private vmHemi = new THREE.HemisphereLight("#cfeefa", "#6a5536", 1.4);
  private raft = new THREE.Group();
  private cells = new Map<string, { g: THREE.Group; type: string }>();
  private structs = new Map<number, { g: THREE.Group; key: string; extra: string }>();
  private debris = new Map<number, THREE.Group>();
  private humans = new Map<string, { h: Human; item: string | null | undefined; label: THREE.Sprite; t: number }>();
  private animals = new Map<string, THREE.Group>();
  private locs = new Map<string, LocView>();
  private sharks: THREE.Group[] = [];
  private hooks = new Map<string, { head: THREE.Group; line: THREE.Line }>();
  private ghost: THREE.Group | null = null;
  private ghostKey = "";
  private ghostMat = new THREE.MeshBasicMaterial({ color: "#8dff70", transparent: true, opacity: 0.55, depthWrite: false });
  private demoBox = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.4, 2.05), new THREE.MeshBasicMaterial({ color: "#ff5544", transparent: true, opacity: 0.45, depthWrite: false }));
  private rain: THREE.Points;
  private bubbles: THREE.Points;
  private splashes: THREE.Points;
  private splashData: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number }[] = [];
  private reef = new Map<string, THREE.Group>();
  private deepFloor: THREE.Mesh;
  private time = 0;
  private myVel = 0;
  private sandTex = noiseTexture("#d7c28c", 5000, 0.14, 71);
  private causticTime = { value: 0 };
  /** interior pesawat untuk opening (dipasang mengelilingi kamera) */
  private plane = new THREE.Group();
  private planeFire!: THREE.PointLight;
  private cabinFlicker: THREE.MeshBasicMaterial[] = [];
  private cabinFire: THREE.MeshBasicMaterial[] = [];
  private cabinSmoke: THREE.Points | null = null;
  private planeExt: THREE.Group | null = null;
  private planeSmoke: { arr: Float32Array; geo: THREE.BufferGeometry } | null = null;
  private planeDebris: THREE.Object3D[] = [];
  private extFireLight: THREE.PointLight | null = null;
  private lastFov = 72;
  /** ring kilau pada target interaksi (pohon, puing, batu, dsb.) */
  private focusRing = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 8, 36), new THREE.MeshBasicMaterial({ color: "#cfeeff", transparent: true, opacity: 0, depthWrite: false }));
  private focusGlow = new THREE.PointLight("#9fdcff", 0, 4);
  private cellSig = "";
  private cfg: { shadows: boolean };

  constructor(canvas: HTMLCanvasElement, cfg: { shadows: boolean }) {
    this.cfg = cfg;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, cfg.shadows ? 1.6 : 1.25));
    this.renderer.shadowMap.enabled = cfg.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.autoClear = false;
    this.scene.fog = new THREE.Fog("#8fd0dc", 70, 280);
    this.sun.castShadow = cfg.shadows;
    this.sun.shadow.mapSize.set(1536, 1536);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -18;
    sc.right = sc.top = 18;
    sc.far = 90;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sky.mesh, this.ocean.mesh, this.sun, this.sun.target, this.hemi, this.raft, this.demoBox);
    // --- interior kabin pesawat (opening): kursi, bagasi, jendela, lampu berkedip, asap ---
    {
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 13, 24, 1, true), new THREE.MeshStandardMaterial({ color: "#4b5158", roughness: 0.9, side: THREE.BackSide }));
      hull.rotation.x = Math.PI / 2;
      this.plane.add(hull);
      const floorP = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 13), new THREE.MeshStandardMaterial({ color: "#3a3f46", roughness: 1 }));
      floorP.position.y = -1.5;
      this.plane.add(floorP);
      const carpet = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.03, 13), new THREE.MeshStandardMaterial({ color: "#6e2430", roughness: 1 }));
      carpet.position.y = -1.42;
      this.plane.add(carpet);
      // lampu plafon (berkedip saat darurat)
      const lightM = new THREE.MeshBasicMaterial({ color: "#ffe9bb" });
      this.cabinFlicker.push(lightM);
      for (const sx of [-0.55, 0.55]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 12), lightM);
        strip.position.set(sx, 1.92, 0);
        this.plane.add(strip);
      }
      const ceil = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 13), new THREE.MeshStandardMaterial({ color: "#6a7076", roughness: 0.9 }));
      ceil.position.y = 1.98;
      this.plane.add(ceil);
      // kursi penumpang: 7 baris x 2 sisi (baris depan kanan dekat api hangus)
      const seatM = new THREE.MeshStandardMaterial({ color: "#54677f", roughness: 0.95 });
      const burntM = new THREE.MeshStandardMaterial({ color: "#6b4a3a", roughness: 1 });
      const frameM = new THREE.MeshStandardMaterial({ color: "#2c3036", roughness: 0.7, metalness: 0.3 });
      for (let i = 0; i < 7; i++) {
        const zz = -4.6 + i * 1.55;
        for (const sx of [-1.02, 1.02]) {
          const mat = sx > 0 && i < 2 ? burntM : seatM;
          const cushion = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.16, 0.62), mat);
          cushion.position.set(sx, -0.98, zz);
          const backr = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.14), mat);
          backr.position.set(sx, -0.42, zz + 0.36);
          backr.rotation.x = 0.18;
          const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.12), mat);
          head.position.set(sx, 0.14, zz + 0.44);
          head.rotation.x = 0.18;
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.55), frameM);
          arm.position.set(sx + (sx < 0 ? 0.55 : -0.55), -0.78, zz);
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 0.4), frameM);
          leg.position.set(sx, -1.28, zz + 0.05);
          this.plane.add(cushion, backr, head, arm, leg);
        }
      }
      // jendela: kiri biru langit, kanan depan menyala oranye api
      const skyM = new THREE.MeshBasicMaterial({ color: "#a8d4f2" });
      const fireWinM = new THREE.MeshBasicMaterial({ color: "#ff7a2b" });
      this.cabinFire.push(fireWinM);
      for (let i = 0; i < 7; i++) {
        const zz = -4.6 + i * 1.55;
        const wl = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), skyM);
        wl.position.set(-2.08, 0.5, zz); wl.rotation.y = Math.PI / 2;
        const wr = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), i < 2 ? fireWinM : skyM);
        wr.position.set(2.08, 0.5, zz); wr.rotation.y = -Math.PI / 2;
        this.plane.add(wl, wr);
      }
      // rak bagasi atas + koper berjejal
      const binM = new THREE.MeshStandardMaterial({ color: "#5d646c", roughness: 0.9 });
      for (const sx of [-1.5, 1.5]) {
        const bin = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.42, 12.4), binM);
        bin.position.set(sx, 1.45, 0);
        bin.rotation.z = sx > 0 ? 0.18 : -0.18;
        this.plane.add(bin);
      }
      const bagCols = ["#7a4a52", "#3f5a72", "#6b5a34", "#4a5d4f", "#8a5a2b", "#5a4a72"];
      for (let i = 0; i < 6; i++) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.32, 0.9), new THREE.MeshStandardMaterial({ color: bagCols[i], roughness: 0.9 }));
        bag.position.set(i % 2 ? 1.5 : -1.5, 1.8, -4.5 + i * 1.8);
        bag.rotation.y = (i % 3) * 0.15;
        this.plane.add(bag);
      }
      // koper di lantai; satu tergeletak di lorong
      const suit = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, 0.22), new THREE.MeshStandardMaterial({ color: "#8a7a5c", roughness: 1 }));
      suit.position.set(-0.72, -1.05, 2.2); suit.rotation.y = 0.4;
      const suit2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.8), new THREE.MeshStandardMaterial({ color: "#7a3a3a", roughness: 0.9 }));
      suit2.position.set(0.25, -1.32, -1.4); suit2.rotation.y = -0.7;
      this.plane.add(suit, suit2);
      // masker oksigen menggantung dari plafon
      const maskM = new THREE.MeshStandardMaterial({ color: "#e8c832", roughness: 0.7 });
      for (let i = 0; i < 5; i++) {
        const zz = -3.4 + i * 1.7;
        const str = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.55, 5), frameM);
        str.position.set(0, 1.68, zz);
        const mask = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.24), maskM);
        mask.position.set(0, 1.36, zz);
        mask.rotation.x = 0.4;
        this.plane.add(str, mask);
      }
      // dinding depan: panel listrik retak dengan percikan api
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 0.25), new THREE.MeshStandardMaterial({ color: "#2c333c", roughness: 0.9 }));
      panel.position.set(0, 0.35, -6.2);
      this.plane.add(panel);
      const sparkM = new THREE.MeshBasicMaterial({ color: "#ffd23a" });
      this.cabinFire.push(sparkM);
      for (let i = 0; i < 3; i++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), sparkM);
        sp.position.set(-0.7 + i * 0.7, 0.7 - (i % 2) * 0.5, -6.05);
        sp.rotation.z = i * 0.8;
        this.plane.add(sp);
      }
      // kobaran api di jendela kanan depan
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), new THREE.MeshBasicMaterial({ color: "#ff7a2b", transparent: true, opacity: 0.9 }));
      flame.position.set(1.85, 0.15, -4.4);
      flame.scale.set(0.7, 1.5, 1.4);
      this.plane.add(flame);
      this.planeFire = new THREE.PointLight("#ff8a3b", 60, 15, 1.6);
      this.planeFire.position.set(1.6, 0.5, -4.2);
      this.plane.add(this.planeFire);
      // asap tipis melayang di kabin
      const smokeGeo = new THREE.BufferGeometry();
      const spArr = new Float32Array(220 * 3);
      const sr = rng(42);
      for (let i = 0; i < 220; i++) { spArr[i * 3] = (sr() - 0.5) * 3.6; spArr[i * 3 + 1] = sr() * 3 - 1.3; spArr[i * 3 + 2] = (sr() - 0.5) * 12; }
      smokeGeo.setAttribute("position", new THREE.BufferAttribute(spArr, 3));
      this.cabinSmoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({ color: "#9aa0a8", size: 0.4, transparent: true, opacity: 0.16, depthWrite: false }));
      this.cabinSmoke.frustumCulled = false;
      this.plane.add(this.cabinSmoke);
      this.plane.visible = false;
      this.scene.add(this.plane);
    }
    // pesawat eksterior terbakar untuk fase jatuh opening
    this.planeExt = models.airplane();
    this.planeExt.visible = false;
    this.scene.add(this.planeExt);
    {
      const ud = this.planeExt.userData as { smoke?: { arr: Float32Array; geo: THREE.BufferGeometry }; debris?: THREE.Object3D[] };
      this.planeSmoke = ud.smoke ?? null;
      this.planeDebris = ud.debris ?? [];
      this.extFireLight = (this.planeExt.getObjectByName("extFire") as THREE.PointLight | undefined) ?? null;
    }
    // ring kilau fokus interaksi
    this.focusRing.rotation.x = Math.PI / 2;
    this.focusRing.visible = false;
    this.scene.add(this.focusRing, this.focusGlow);
    this.demoBox.visible = false;
    this.vm.right.scale.setScalar(0.68);
    this.vm.left.scale.setScalar(0.8);
    this.vmScene.add(this.vm.root, this.vmHemi, this.vmLight);
    this.vmLight.position.set(1, 2, 1);

    const points = (n: number, color: string, size: number, spread: () => [number, number, number], opacity: number) => {
      const g = new THREE.BufferGeometry();
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set(spread(), i * 3);
      g.setAttribute("position", new THREE.BufferAttribute(a, 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false }));
      p.frustumCulled = false;
      this.scene.add(p);
      return p;
    };
    const r = rng(8);
    this.rain = points(1400, "#cfe8f5", 0.07, () => [(r() - 0.5) * 40, r() * 20, (r() - 0.5) * 40], 0.7);
    this.bubbles = points(260, "#bfe9ff", 0.05, () => [(r() - 0.5) * 24, (r() - 0.5) * 14, (r() - 0.5) * 24], 0.55);
    this.splashes = points(260, "#f2fdff", 0.14, () => [0, -100, 0], 0.85);
    this.deepFloor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), this.caustic(new THREE.MeshStandardMaterial({ color: "#4d7a72", roughness: 1 })));
    this.deepFloor.rotation.x = -Math.PI / 2;
    this.deepFloor.position.y = -20;
    this.scene.add(this.deepFloor);
  }

  private caustic(m: THREE.MeshStandardMaterial) {
    m.onBeforeCompile = (s) => {
      s.uniforms.uCT = this.causticTime;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <fog_vertex>", "#include <fog_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vW; uniform float uCT;")
        .replace("#include <dithering_fragment>", `#include <dithering_fragment>
          if (vW.y < -0.2) {
            vec2 p = vW.xz * 1.1;
            float c = sin(p.x + sin(p.y * 1.3 + uCT)) + sin(p.y + sin(p.x * 1.1 - uCT * 0.8)) + sin((p.x + p.y) * 0.7 + uCT * 0.6);
            gl_FragColor.rgb += vec3(0.12, 0.3, 0.3) * pow(max(0.0, 1.0 - abs(c) * 0.9), 4.0) * smoothstep(-22.0, -2.0, vW.y);
          }`);
    };
    return m;
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = this.vmCam.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vmCam.updateProjectionMatrix();
  }

  splash(x: number, y: number, z: number, n = 26, power = 1) {
    for (let i = 0; i < n; i++)
      this.splashData.push({ x: x + (Math.random() - 0.5) * 0.8, y, z: z + (Math.random() - 0.5) * 0.8, vx: (Math.random() - 0.5) * 2.4 * power, vy: (1.5 + Math.random() * 3) * power, vz: (Math.random() - 0.5) * 2.4 * power, life: 1.2 });
    if (this.splashData.length > 260) this.splashData.splice(0, this.splashData.length - 260);
  }

  /** Dense instanced kelp, coral and boulders. at() returns a seabed point. */
  private flora(seed: number, count: number, at: (r: () => number) => [number, number, number] | null) {
    const g = new THREE.Group();
    const r = rng(seed);
    const o = new THREE.Object3D();
    const make = (geo: THREE.BufferGeometry, color: string, n: number, pose: (x: number, y: number, z: number) => void, glow = 0.18) => {
      const mat = this.caustic(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.9, side: THREE.DoubleSide }));
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      let i = 0;
      for (let clump = 0; i < n && clump < n; clump++) {
        const c = at(r);
        if (!c) continue;
        for (let k = 0; k < 6 && i < n; k++) {
          o.rotation.set(0, 0, 0);
          o.scale.setScalar(1);
          pose(c[0] + (r() - 0.5) * 2, c[1], c[2] + (r() - 0.5) * 2);
          o.updateMatrix();
          mesh.setMatrixAt(i++, o.matrix);
        }
      }
      mesh.count = i;
      mesh.frustumCulled = false;
      g.add(mesh);
    };
    const blade = models.leafBlade(1, 0.5, 0.1);
    for (const color of ["#3fa83a", "#1f7f46"])
      make(blade, color, count, (x, y, z) => {
        o.position.set(x, y - 0.1, z);
        o.rotation.set(Math.PI / 2 - 0.25 + r() * 0.5, r() * 6.28, (r() - 0.5) * 0.3, "YXZ");
        const h = 0.7 + r() * r() * 4;
        o.scale.set(0.8 + r(), 1, h);
      });
    const stalk = new THREE.CylinderGeometry(0.05, 0.1, 1, 6);
    stalk.translate(0, 0.5, 0);
    for (const color of ["#a8405a", "#7d4a96", "#c2784a"])
      make(stalk, color, Math.round(count * 0.16), (x, y, z) => {
        o.position.set(x, y - 0.1, z);
        o.rotation.set((r() - 0.5) * 0.8, r() * 6, (r() - 0.5) * 0.8);
        o.scale.set(0.7 + r(), 0.4 + r() * 1.6, 0.7 + r());
      });
    make(new THREE.DodecahedronGeometry(1, 0), "#4f6a6e", Math.round(count * 0.12), (x, y, z) => {
      o.position.set(x, y, z);
      o.rotation.set(r() * 3, r() * 3, 0);
      o.scale.set(0.3 + r() * r() * 2.6, 0.3 + r() * 1.6, 0.3 + r() * 1.8);
    }, 0.04);
    return g;
  }

  /* ---------- locations ---------- */
  private buildLocation(loc: Location): LocView {
    const g = new THREE.Group();
    const view: LocView = { g, loc, nodes: new Map(), pois: new Map(), doors: new Map() };
    const m = M();
    if (hasTerrain(loc)) {
      const size = loc.radius * 4.2;
      const seg = Math.min(170, Math.round(size * 1.1));
      const geo = new THREE.PlaneGeometry(size, size, seg, seg);
      geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position;
      const colors = new Float32Array(p.count * 3);
      const c = new THREE.Color();
      const volcano = loc.kind === "volcano";
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), h = heightAt(loc, x, z);
        p.setY(i, h);
        const n = noise(x * 0.35, z * 0.35, loc.seed);
        if (h < -4) c.set("#5f8a78").lerp(new THREE.Color("#9fae86"), n);
        else if (h < 1.1) c.set("#e6d29a").lerp(new THREE.Color("#d2b97e"), n);
        else if (volcano) c.set(h > loc.height * 0.8 ? "#4a3c3a" : "#35383a").lerp(new THREE.Color(h < 7 ? "#3f5a3a" : "#56505a"), n);
        else c.set("#4f8a3a").lerp(new THREE.Color(n > 0.6 ? "#8a7a52" : "#37702f"), n);
        colors.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const tex = this.sandTex.clone();
      tex.repeat.set(size / 5, size / 5);
      const mesh = new THREE.Mesh(geo, this.caustic(new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, roughness: 1 })));
      mesh.receiveShadow = true;
      g.add(mesh);
      // grass tufts
      const r = rng(loc.seed + 9);
      const blade = models.leafBlade(0.55, 0.16, 0.4);
      const inst = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ color: volcano ? "#6d7a55" : "#5ea53f", side: THREE.DoubleSide }), Math.round(loc.radius * loc.radius * 0.9));
      const o = new THREE.Object3D();
      let n = 0;
      for (let i = 0; i < inst.count * 2 && n < inst.count; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * loc.radius * 0.85;
        const x = Math.cos(a) * d, z = Math.sin(a) * d, h = heightAt(loc, x, z);
        if (h < 1.2) continue;
        o.position.set(x, h, z);
        o.rotation.set(0.9 + r() * 0.5, r() * 6.28, 0, "YXZ");
        o.scale.setScalar(0.6 + r());
        o.updateMatrix();
        inst.setMatrixAt(n++, o.matrix);
      }
      inst.count = n;
      g.add(inst);
    } else {
      const floor = new THREE.Mesh(new THREE.CircleGeometry(loc.radius * 1.9, 48), this.caustic(new THREE.MeshStandardMaterial({ color: "#8aa88c", map: this.sandTex, roughness: 1 })));
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -16.05;
      g.add(floor);
    }
    const solidMat: Record<string, THREE.Material> = {
      wood: m.wood[1], rust: m.rust, stone: m.stone, white: m.white, roof: m.roof, dark: m.dark, red: m.rust, leaf: m.roof,
      glass: new THREE.MeshStandardMaterial({ color: "#8fd8ff", transparent: true, opacity: 0.45, roughness: 0.05 }),
    };
    for (const s of loc.solids) {
      const geo = new THREE.BoxGeometry(s.w, s.y1 - s.y0, s.d);
      // world-scale UVs so large surfaces don't stretch
      const uv = geo.attributes.uv, nor = geo.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        const du = Math.abs(nor.getX(i)) > 0.5 ? s.d : s.w;
        const dv = Math.abs(nor.getY(i)) > 0.5 ? s.d : s.y1 - s.y0;
        uv.setXY(i, (uv.getX(i) * du) / 2.5, (uv.getY(i) * dv) / 2.5);
      }
      const mesh = add(g, geo, solidMat[s.mat], [s.x, (s.y0 + s.y1) / 2, s.z]);
      if (s.door) view.doors.set(s.door, mesh);
    }
    g.add(this.flora(loc.seed + 100, 1300, (r) => {
      const a = r() * Math.PI * 2, d = loc.radius * ((hasTerrain(loc) ? 1.05 : 0.7) + r() * 0.8);
      const x = Math.cos(a) * d, z = Math.sin(a) * d, y = heightAt(loc, x, z);
      return y < -2.5 && !loc.solids.some((s) => Math.abs(s.x - x) < s.w / 2 + 1.5 && Math.abs(s.z - z) < s.d / 2 + 1.5) ? [x, y, z] : null;
    }));
    this.decorate(loc, g);
    for (const n of nodesFor(loc)) {
      const o = models.resource(n.type, Math.floor(n.s * 997));
      o.position.set(n.x, n.y, n.z);
      o.scale.setScalar(n.s);
      o.rotation.y = n.s * 17;
      g.add(o);
      view.nodes.set(n.id, o);
    }
    for (const poi of loc.pois) {
      const o = this.poiModel(loc, poi);
      o.position.set(poi.x, poiY(loc, poi), poi.z);
      g.add(o);
      view.pois.set(poi.id, o);
    }
    return view;
  }

  private decorate(loc: Location, g: THREE.Group) {
    const m = M();
    if (loc.id === "ch1") {
      const y = 3.4;
      for (let i = 0; i < 6; i++) add(g, cylG(1.9 - (i + 1) * 0.17, 1.9 - i * 0.17, 2, 16), i % 2 ? m.rust : m.white, [0, y + 1 + i * 2, 0]);
      add(g, cylG(1.15, 1.15, 0.2, 16), m.dark, [0, y + 12.1, 0]);
      add(g, cylG(0.7, 0.7, 1.2, 12), new THREE.MeshStandardMaterial({ color: "#ffe9a0", emissive: "#a87b20", transparent: true, opacity: 0.8 }), [0, y + 12.8, 0]);
      add(g, models.coneG(1.2, 1.1, 12), m.rust, [0, y + 14, 0]);
    } else if (loc.id === "ch2") {
      add(g, cylG(0.3, 0.4, 14, 10), m.dark, [0, 8, 2]);
      add(g, cylG(0.12, 0.12, 8, 8), m.dark, [0, 12, 2], [0, 0, Math.PI / 2]);
      add(g, cylG(1.2, 1.4, 4, 14), m.rust, [0, 6, -12.5]);
      for (const z of [-17, 17]) add(g, models.coneG(6, 8, 4), m.rust, [0, -2, z * 1.22], [z > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI / 4, 0], [1, 1, 0.4]);
    } else if (loc.kind === "city") {
      const glass = new THREE.MeshStandardMaterial({ color: "#a8e6ff", transparent: true, opacity: 0.18, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
      for (const [x, z, r] of [[-12, 8, 7.5], [12, 8, 7.5], [-12, -10, 7.5], [12, -10.5, 9.5]]) {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 1.55, 0, Math.PI / 2), glass);
        dome.position.set(x, 0.8, z);
        const ribs = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(r + 0.02, 10, 5, 0, Math.PI * 1.55, 0, Math.PI / 2)), new THREE.LineBasicMaterial({ color: "#d9b465" }));
        ribs.position.copy(dome.position);
        g.add(dome, ribs);
      }
      // tiered joglo tower
      for (let i = 0; i < 3; i++) {
        add(g, cylG(0.5, 0.6, 3, 8), m.white, [0, 2.3 + i * 3.4, -4]);
        add(g, models.coneG(4 - i, 1.4, 4), m.roof, [0, 4.4 + i * 3.4, -4], [0, Math.PI / 4, 0]);
      }
    } else if (loc.kind === "village" || loc.kind === "harbor") {
      const r = rng(loc.seed);
      const half = loc.kind === "harbor" ? 22 : 6.4;
      for (let i = 0; i < 26; i++) {
        const x = (r() < 0.5 ? -1 : 1) * half, z = -half + r() * half * 2;
        const onX = r() < 0.5;
        add(g, cylG(0.09, 0.11, 1.4, 6), m.dark, [onX ? x : z, loc.kind === "harbor" ? 1.4 : 1.2, onX ? z : -half]);
      }
      for (let i = 0; i < 6; i++) {
        const x = -10 + i * 4;
        add(g, cylG(0.07, 0.07, 6, 6), m.dark, [x, 3.6, loc.kind === "harbor" ? 21 : -5]);
        add(g, boxG(1.4, 0.8, 0.04), col(i % 2 ? "#d9382b" : "#f4f1e8"), [x + 0.75, 6.1, loc.kind === "harbor" ? 21 : -5]);
      }
    } else if (loc.kind === "trench") {
      add(g, cylG(0.12, 0.12, 5, 8), m.rust, [0, 3.5, 0]);
      add(g, sphG(0.35, 10), new THREE.MeshBasicMaterial({ color: "#ff4438" }), [0, 6.2, 0]);
      const glow = new THREE.PointLight("#58e0ff", 40, 26);
      glow.position.set(0, -12.5, -15);
      g.add(glow);
      for (const x of [-4, 4]) add(g, boxG(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial({ color: "#58e0ff" }), [x, -11.4, -12]);
    } else if (loc.id === "ch3") {
      add(g, cylG(0.08, 0.08, 6, 6), col("#9aa4ae", 0.3, 0.8), [3, 12, -12]);
    } else if (loc.id === "ch7") {
      add(g, cylG(3, 3.2, 3, 18), m.white, [14, 15.2, -12]);
      add(g, new THREE.SphereGeometry(3, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), col("#8c98a3", 0.3, 0.7), [14, 16.7, -12]);
      add(g, cylG(0.45, 0.55, 4, 12), col("#3c4146", 0.3, 0.8), [14, 18.6, -10.5], [0.8, 0, 0]);
      for (let i = 0; i < 18; i++) add(g, sphG(2.4, 7), new THREE.MeshBasicMaterial({ color: "#d5e2e8", transparent: true, opacity: 0.09, depthWrite: false }), [Math.cos(i * 2.4) * (20 + i), 10 + (i % 4) * 3, Math.sin(i * 2.4) * (20 + i)], [0, 0, 0], [2, 0.6, 2]);
    }
  }

  private poiModel(loc: Location, p: Poi) {
    const g = new THREE.Group();
    const m = M();
    if (p.kind === "npc") {
      const h = models.human(p.id.length + p.x);
      g.add(h.g);
      g.userData.human = h;
    } else if (p.kind === "note") {
      add(g, cylG(0.05, 0.07, 0.8, 6), m.dark, [0, 0.4, 0]);
      add(g, boxG(0.6, 0.45, 0.06), m.wood[2], [0, 0.95, 0]);
      add(g, boxG(0.44, 0.32, 0.02), col("#f0e6cb", 1), [0, 0.95, 0.045]);
    } else if (p.kind === "loot") {
      g.add(models.resource("chest", 1));
    } else if (p.kind === "device") {
      add(g, boxG(0.8, 1, 0.5), col("#4d6a7a", 0.4, 0.6), [0, 0.5, 0]);
      add(g, boxG(0.5, 0.3, 0.02), new THREE.MeshBasicMaterial({ color: "#ff9d3a" }), [0, 0.75, 0.27]);
      add(g, cylG(0.03, 0.03, 0.7, 6), col("#aab4bd", 0.3, 0.9), [0.3, 1.35, 0]);
    } else {
      add(g, cylG(0.18, 0.25, 1, 8), m.stone, [0, 0.5, 0]);
      add(g, new THREE.OctahedronGeometry(0.3, 0), col("#d9a441", 0.25, 0.9), [0, 1.3, 0]);
    }
    // Ring kilau halus di kaki objek (pengganti penanda kuning lama):
    // berputar pelan & berkilau saat pemain mendekat dan mengarahkannya.
    const marker = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.035, 8, 40),
      new THREE.MeshBasicMaterial({ color: "#bfefff", transparent: true, opacity: 0 })
    );
    marker.rotation.x = Math.PI / 2;
    marker.position.y = 0.12;
    g.add(marker);
    g.userData.marker = marker;
    const label = labelSprite(p.label);
    label.position.y = 2.75;
    g.add(label);
    g.userData.label = label;
    return g;
  }

  private syncLocations(w: World, t: number) {
    const near = nearbyLocations(w.rx, w.rz, w.unlocked, 290);
    for (const [id, v] of this.locs)
      if (!near.some((l) => l.id === id)) {
        this.scene.remove(v.g);
        v.g.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry.type === "PlaneGeometry") o.geometry.dispose(); });
        this.locs.delete(id);
      }
    for (const loc of near) {
      let v = this.locs.get(loc.id);
      if (!v) {
        v = this.buildLocation(loc);
        this.locs.set(loc.id, v);
        this.scene.add(v.g);
      }
      v.g.position.set(loc.x - w.rx, 0, loc.z - w.rz);
      for (const [id, o] of v.nodes) o.visible = !((w.harvested[id] ?? 0) > w.time);
      for (const [flag, o] of v.doors) o.visible = !w.flags[flag];
      for (const poi of loc.pois) {
        const o = v.pois.get(poi.id)!;
        const px = loc.x - w.rx + poi.x, pz = loc.z - w.rz + poi.z;
        const dPoi = Math.hypot(px - this.camera.position.x, pz - this.camera.position.z);
        const ring = o.userData.marker as THREE.Mesh;
        const ringMat = ring.material as THREE.MeshBasicMaterial;
        const done = !!w.done[poi.id];
        // kilau hanya muncul saat dekat (interaksi): makin dekat makin terang berdenyut
        const target = done ? 0 : Math.max(0, Math.min(1, 1 - (dPoi - 2) / 5)) * (0.55 + Math.sin(t * 5) * 0.25);
        ringMat.opacity += (target - ringMat.opacity) * 0.18;
        ring.visible = ringMat.opacity > 0.02;
        ring.rotation.z = t * 0.8;
        (o.userData.label as THREE.Sprite).visible = dPoi < 6;
        const h = o.userData.human as Human | undefined;
        if (h) {
          // daily routine: stroll between two spots, pause to look around
          const phase = (t * 0.12 + poi.x) % 2;
          const roam = poi.roam ?? 0;
          const walking = roam > 0 && phase % 1 < 0.6;
          const k = Math.min(1, (phase % 1) / 0.6);
          h.g.position.x = roam ? ((phase < 1 ? k : 1 - k) - 0.5) * Math.min(roam, 3) : 0;
          h.g.rotation.y = walking ? (phase < 1 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(this.camera.position.x - px, this.camera.position.z - pz);
          models.poseHuman(h, t, walking, false, 0, false);
        }
      }
    }
    const isles = this.ocean.uniforms.uIsles.value;
    const land = near.filter(hasTerrain).sort((a, b) => Math.hypot(a.x - w.rx, a.z - w.rz) - Math.hypot(b.x - w.rx, b.z - w.rz));
    isles.forEach((v, i) => (land[i] ? v.set(land[i].x - w.rx, land[i].z - w.rz, land[i].radius * 0.99) : v.set(0, 0, -1)));
  }

  private syncReef(w: World, under: boolean) {
    const S = 36;
    const cx = Math.round((w.rx + this.camera.position.x) / S), cz = Math.round((w.rz + this.camera.position.z) / S);
    const want = new Set<string>();
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) want.add(`${cx + i},${cz + j}`);
    for (const [k, g] of this.reef) if (!want.has(k)) { this.scene.remove(g); this.reef.delete(k); }
    for (const k of want) {
      let g = this.reef.get(k);
      const [i, j] = k.split(",").map(Number);
      if (!g) {
        g = new THREE.Group();
        const r = rng(i * 911 + j * 357 + 5);
        for (let n = 0; n < 30; n++) {
          const type = ["seaweed", "seaweed", "coral", "rock", "seaweed"][Math.floor(r() * 5)];
          const o = models.resource(type, Math.floor(r() * 99));
          o.position.set((r() - 0.5) * S, -20, (r() - 0.5) * S);
          o.scale.setScalar(type === "rock" ? 2 + r() * 4 : 1.3 + r() * 2);
          g.add(o);
        }
        g.add(this.flora(i * 17 + j * 53 + 2, 200, (rr) => [(rr() - 0.5) * S, -20, (rr() - 0.5) * S]));
        this.reef.set(k, g);
        this.scene.add(g);
      }
      g.position.set(i * S - w.rx, 0, j * S - w.rz);
      g.visible = under;
    }
  }

  /* ---------- raft ---------- */
  private syncRaft(w: World, t: number) {
    const sig = Object.keys(w.cells).join(";");
    if (sig !== this.cellSig) {
      this.cellSig = sig;
      this.ocean.setMask(Object.keys(w.cells));
    }
    for (const [k, v] of this.cells) if (w.cells[k]?.t !== v.type) { this.raft.remove(v.g); this.cells.delete(k); }
    for (const k in w.cells) {
      const c = w.cells[k];
      let v = this.cells.get(k);
      const [x, z] = k.split(",").map(Number);
      if (!v) {
        v = { g: models.foundation(c.t, Math.abs(x * 7 + z * 13)), type: c.t };
        v.g.position.set(x * CELL, DECK, z * CELL);
        this.raft.add(v.g);
        this.cells.set(k, v);
      }
      const max = c.t === "f_wood" ? 60 : c.t === "f_reinf" ? 140 : 9999;
      const dmg = 1 - c.hp / max;
      v.g.position.y = DECK - dmg * 0.12;
      v.g.rotation.z = dmg * 0.07;
    }
    for (const [id, v] of this.structs) if (!w.structs[id]) { this.raft.remove(v.g); this.structs.delete(id); }
    for (const s of Object.values(w.structs)) {
      const key = `${s.type}|${s.x}|${s.z}|${s.lv}|${s.text ?? ""}`;
      let v = this.structs.get(s.id);
      if (!v || v.key !== key) {
        if (v) this.raft.remove(v.g);
        const g = models.structure(s.type, s.text);
        g.position.set(s.x * CELL, levelY(s.lv), s.z * CELL);
        g.rotation.y = -s.rot * (Math.PI / 2);
        this.raft.add(g);
        v = { g, key, extra: "" };
        this.structs.set(s.id, v);
      }
      const u = v.g.userData;
      if (u.leaf) u.leaf.rotation.y = THREE.MathUtils.lerp(u.leaf.rotation.y, s.open ? -1.7 : 0, 0.15);
      if (u.water) u.water.visible = !!s.charges;
      if (u.fire) { u.fire.visible = s.type === "smelter" ? !!s.items?.some((i) => i.t > 0) : true; u.fire.scale.y = 1 + Math.sin(t * 13 + s.id) * 0.25; }
      if (u.cloth) { u.cloth.visible = !!s.on; u.rolled.visible = !s.on; v.g.rotation.y = w.heading; u.cloth.scale.z = 1 + Math.sin(t * 2.3) * 0.1; }
      if (u.wheel && s.on) u.wheel.rotation.z += 0.12;
      if (u.spin) u.spin.rotation.y = t;
      if (u.crop) {
        u.crop.visible = !!s.seed;
        u.crop.scale.setScalar(0.25 + 0.75 * (s.grow ?? 0));
        u.fruit.visible = (s.grow ?? 0) >= 1;
      }
      const food = `${(s.items ?? []).map((i) => (i.t <= 0 ? "!" : "") + i.out).join()}|${(s.animals ?? []).map((a) => a.type).join()}`;
      if (food !== v.extra) {
        v.extra = food;
        const old = v.g.getObjectByName("food");
        if (old) v.g.remove(old);
        const holder = new THREE.Group();
        holder.name = "food";
        (s.items ?? []).forEach((it, i) => {
          const o = models.cooked(it.out);
          const n = s.items!.length;
          o.position.set((i - (n - 1) / 2) * 0.32, s.type === "pot" ? 0.75 : s.type === "kitchen" ? 1 : s.type === "smelter" ? 0.15 : 0.9, s.type === "smelter" ? 0.75 : 0);
          o.scale.setScalar(s.type.startsWith("grill") ? 2 : 1.3);
          holder.add(o);
        });
        (s.animals ?? []).forEach((a, i) => {
          const o = models.animal(a.type);
          o.scale.setScalar(0.62);
          o.position.set(((i % 2) - 0.5) * 0.8, 0.05, (Math.floor(i / 2) - 0.5) * 0.8);
          o.rotation.y = i * 2;
          holder.add(o);
        });
        v.g.add(holder);
      }
    }
  }

  /* ---------- per-frame ---------- */
  update(w: World, meId: string, view: View, dt: number) {
    this.time += dt;
    const t = this.time;
    const me = w.players[meId];
    const storm = w.weather === "storm" ? 0.9 : w.weather === "rain" ? 0.25 : 0;
    const ext = raftExtent(w);
    const wh = (x: number, z: number) => waveHeight(x, z, t, w.rx, w.rz, ext, storm);
    const k = Math.min(1, dt * 12);

    // camera
    const under = view.under;
    this.myVel = THREE.MathUtils.lerp(this.myVel, view.moving && !view.swimming ? 1 : 0, k);
    const bob = Math.sin(t * 9) * 0.035 * this.myVel;
    if (view.black) {
      this.camera.position.set(view.x, view.y, view.z);
      this.scene.background = new THREE.Color(0x000000);
    } else {
      this.scene.background = null;
      if (view.third) {
        const eye = view.y + (view.swimming ? 0.9 : 1.55);
        const dist = 4.4, up = 1.5;
        const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
        this.camera.position.set(view.x - Math.sin(view.yaw) * cp * dist, eye + -sp * dist * -1 + up * 0.4, view.z - Math.cos(view.yaw) * cp * dist);
        this.camera.position.y = eye - sp * dist + up;
        const look = new THREE.Vector3(view.x + Math.sin(view.yaw) * 2, eye - 0.25, view.z + Math.cos(view.yaw) * 2);
        this.camera.lookAt(look);
        this.camera.rotation.z += view.roll ?? 0;
      } else {
        this.camera.position.set(view.x, view.y + (view.swimming ? 0.45 : 1.62) + bob, view.z);
        this.camera.rotation.set(view.pitch, view.yaw, (view.roll ?? 0) + Math.sin(t * 0.8) * 0.006 * (1 + storm * 2), "YXZ");
      }
    }

    // sky & light
    const ang = (w.clock - 0.25) * Math.PI * 2;
    const day = THREE.MathUtils.clamp(Math.sin(ang) * 2 + 0.35, 0.1, 1);
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.7, Math.max(-0.3, Math.sin(ang)), 0.45).normalize();
    const horizon = new THREE.Color("#0b1a33").lerp(new THREE.Color("#93d8df"), day);
    if (Math.abs(Math.sin(ang)) < 0.35 && Math.cos(ang) !== 0) horizon.lerp(new THREE.Color("#f0a46a"), (0.35 - Math.abs(Math.sin(ang))) * 1.8);
    horizon.lerp(new THREE.Color("#5f7580"), Math.min(1, storm));
    const fog = this.scene.fog as THREE.Fog;
    if (under) {
      const depth = THREE.MathUtils.clamp(-this.camera.position.y / 18, 0, 1);
      fog.color.set("#1279ad").lerp(new THREE.Color("#073466"), depth).multiplyScalar(0.3 + 0.7 * day);
      fog.near = 1;
      fog.far = me?.inv.mask ? 58 : 38;
    } else {
      fog.color.copy(horizon);
      fog.near = 60;
      fog.far = w.weather === "clear" ? 290 : 160;
    }
    this.sky.mesh.visible = !under;
    this.renderer.setClearColor(fog.color);
    // interior pesawat mengelilingi kamera saat opening
    this.plane.visible = !!view.plane;
    if (view.plane) {
      this.plane.position.copy(this.camera.position);
      this.plane.quaternion.copy(this.camera.quaternion);
      this.planeFire.intensity = 45 + Math.sin(t * 23) * 18 + Math.sin(t * 41) * 10;
      const fl = Math.sin(t * 31.7) + Math.sin(t * 47.3) > 1.35 ? 0.15 : 1;
      for (const m of this.cabinFlicker) m.color.setRGB(fl, fl * 0.92, fl * 0.73);
      for (const m of this.cabinFire) { const k = 0.7 + Math.sin(t * 23) * 0.3; m.color.setRGB(k, k * 0.48, k * 0.16); }
      if (this.cabinSmoke) {
        this.cabinSmoke.rotation.y = Math.sin(t * 0.13) * 0.07;
        this.cabinSmoke.position.z = Math.sin(t * 0.35) * 0.4;
      }
    }
    // pesawat eksterior yang terbakar & berputar jatuh selama fase jatuh
    const ft = view.fallT;
    if (this.planeExt) {
      this.planeExt.visible = ft !== undefined;
      if (ft !== undefined) {
        const dist = 30 + ft * 55;
        const fx = -Math.sin(view.yaw), fz = -Math.cos(view.yaw);
        this.planeExt.position.set(this.camera.position.x + fx * dist - fz * 7, this.camera.position.y + 15 + ft * 30, this.camera.position.z + fz * dist + fx * 7);
        this.planeExt.rotation.set(-0.25 + ft * 1.5, view.yaw + ft * 1.1, ft * 2.4, "YXZ");
        if (this.extFireLight) this.extFireLight.intensity = 110 + Math.sin(t * 27) * 40;
        if (this.planeSmoke) {
          const arr = this.planeSmoke.arr;
          for (let i = 0; i < arr.length; i += 3) {
            arr[i + 2] += dt * 16;
            arr[i] += Math.sin(t * 3 + i) * dt * 0.8;
            arr[i + 1] += dt * 1.2;
            if (arr[i + 2] > 30) {
              arr[i] = (i % 6 === 0 ? 4.9 : -4.9) + (Math.random() - 0.5) * 0.7;
              arr[i + 1] = -1.75 + (Math.random() - 0.5) * 0.7;
              arr[i + 2] = 1.4;
            }
          }
          (this.planeSmoke.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        }
        for (const d of this.planeDebris) { d.rotation.x = t * 2.1; d.rotation.y = t * 1.7; }
      }
    }
    // FOV melebar dramatis saat jatuh bebas
    const wantFov = ft !== undefined ? 72 + ft * 16 : 72;
    if (Math.abs(wantFov - this.lastFov) > 0.05) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
      this.lastFov = wantFov;
    }
    // ring kilau pada target yang sedang diarahkan pemain (alam & laut)
    const f = view.focus;
    if (f && !view.black) {
      const pulse = 0.55 + Math.sin(t * 6) * 0.3;
      this.focusRing.visible = true;
      this.focusRing.position.set(f.x, f.y - 0.35, f.z);
      this.focusRing.rotation.z = t * 1.4;
      const fm = this.focusRing.material as THREE.MeshBasicMaterial;
      fm.color.setHSL(0.54, 0.85, 0.72 + Math.sin(t * 6) * 0.12);
      fm.opacity = pulse;
      this.focusRing.scale.setScalar(1 + Math.sin(t * 6) * 0.08);
      this.focusGlow.position.set(f.x, f.y + 0.4, f.z);
      this.focusGlow.intensity = 3.2 + Math.sin(t * 6) * 1.4;
    } else {
      this.focusRing.visible = false;
      this.focusGlow.intensity = 0;
    }
    this.sky.mesh.position.copy(this.camera.position);
    this.sky.uniforms.uTime.value = t;
    this.sky.uniforms.uDay.value = day;
    this.sky.uniforms.uStorm.value = Math.min(1, storm);
    this.sky.uniforms.uSun.value.copy(sunDir);
    this.sky.uniforms.uHorizon.value.copy(horizon);
    const o = this.ocean.uniforms;
    o.uTime.value = t;
    o.uOff.value.set(w.rx, w.rz);
    o.uCenter.value.set(view.x, view.z);
    o.uExt.value = ext;
    o.uStorm.value = storm;
    o.uDay.value = day;
    o.uSun.value.copy(sunDir);
    o.uFog.value.copy(fog.color);
    o.uSky.value.copy(horizon).lerp(new THREE.Color("#1f7fc0"), 0.35 * day);
    this.sun.intensity = (under ? 1 : 2.5) * day * (1 - storm * 0.5) + 0.15;
    this.sun.position.set(view.x + sunDir.x * 35, Math.max(8, sunDir.y * 35), view.z + sunDir.z * 35);
    this.sun.target.position.set(view.x, view.y, view.z);
    this.hemi.intensity = 0.35 + 0.9 * day + (under ? 0.8 : 0);
    this.hemi.color.set(under ? "#4fa8d8" : "#c4ecf8");
    this.vmHemi.intensity = 0.4 + day;
    this.vmLight.intensity = 0.3 + 1.6 * day;
    this.causticTime.value = t * 1.6;

    this.syncRaft(w, t);
    this.syncLocations(w, t);
    this.syncReef(w, under);
    this.deepFloor.visible = under;
    this.deepFloor.position.set(view.x, -20.05, view.z);

    // debris
    const alive = new Set<number>();
    for (const d of w.debris) {
      alive.add(d.id);
      let g = this.debris.get(d.id);
      if (!g) {
        g = models.debris(d.kind, d.id);
        g.position.set(d.x, 0, d.z);
        this.scene.add(g);
        this.debris.set(d.id, g);
      }
      g.position.x = THREE.MathUtils.lerp(g.position.x, d.x, k);
      g.position.z = THREE.MathUtils.lerp(g.position.z, d.z, k);
      g.position.y = wh(g.position.x, g.position.z) + 0.02;
      g.rotation.set(Math.sin(t * 1.3 + d.phase) * 0.12, d.rot, Math.cos(t * 1.1 + d.phase) * 0.12);
    }
    for (const [id, g] of this.debris) if (!alive.has(id)) { this.scene.remove(g); this.debris.delete(id); }

    // sharks
    w.shark.forEach((s, i) => {
      let g = this.sharks[i];
      if (!g) {
        g = this.sharks[i] = models.shark();
        g.position.set(s.x, s.y, s.z);
        g.scale.setScalar(1.25);
        g.rotation.order = "YXZ";
        this.scene.add(g);
      }
      g.visible = s.state !== "dead";
      g.position.lerp(new THREE.Vector3(s.x, s.y + (s.state === "attack" ? 0.4 : 0), s.z), k);
      g.rotation.y = lerpAngle(g.rotation.y, s.yaw, k);
      const biting = s.state === "attack";
      g.rotation.x = biting ? -0.22 + Math.sin(t * 12) * 0.08 : 0;
      g.rotation.z = biting ? Math.sin(t * 9) * 0.18 : 0;
      g.userData.tail.rotation.y = Math.sin(t * (s.state === "patrol" ? 4 : 9)) * 0.4;
      if (biting && Math.random() < 0.35) this.splash(s.x + Math.sin(s.yaw), 0, s.z + Math.cos(s.yaw), 4, 0.8);
    });

    // animals
    const seen = new Set<string>();
    for (const a of w.animals) {
      const l = locationById(a.loc);
      if (!l) continue;
      seen.add(a.id);
      let g = this.animals.get(a.id);
      const x = l.x - w.rx + a.x, z = l.z - w.rz + a.z;
      const sea = a.type === "ikanbuntal" || a.type === "belut";
      const solidTop = l.solids.reduce((m, s) => (s.y1 < 2 && Math.abs(s.x - a.x) < s.w / 2 && Math.abs(s.z - a.z) < s.d / 2 ? Math.max(m, s.y1) : m), -99);
      const y = sea ? -12 + Math.sin(t + a.hx) : Math.max(heightAt(l, a.x, a.z), solidTop) + (a.type === "burung" ? 1.6 + Math.sin(t * 2 + a.hz) * 0.5 : 0);
      if (!g) {
        g = models.animal(a.type);
        g.position.set(x, y, z);
        this.scene.add(g);
        this.animals.set(a.id, g);
      }
      g.position.lerp(new THREE.Vector3(x, y, z), k);
      g.rotation.y = lerpAngle(g.rotation.y, a.yaw, k);
    }
    for (const [id, g] of this.animals) if (!seen.has(id)) { this.scene.remove(g); this.animals.delete(id); }

    // other players
    const players = Object.values(w.players).filter((p) => p.online && p.id !== meId);
    for (const [id, v] of this.humans) if (!players.some((p) => p.id === id)) { this.scene.remove(v.h.g, v.label); this.humans.delete(id); }
    for (const p of players) {
      let v = this.humans.get(p.id);
      if (!v) {
        v = { h: models.human(p.char), item: undefined, label: labelSprite(p.name), t: 0 };
        v.h.g.position.set(p.x, p.y, p.z);
        this.scene.add(v.h.g, v.label);
        this.humans.set(p.id, v);
      }
      const item = held(p);
      if (item !== v.item) {
        v.item = item;
        v.h.holder.clear();
        v.h.holder.add(models.tool(item));
      }
      v.h.g.position.lerp(new THREE.Vector3(p.x, p.y, p.z), k);
      v.h.g.rotation.y = lerpAngle(v.h.g.rotation.y, p.yaw + Math.PI, k);
      if ((p.swing ?? 0) !== v.h.g.userData.swing) { v.h.g.userData.swing = p.swing; v.t = 0.4; }
      v.t = Math.max(0, v.t - dt);
      models.poseHuman(v.h, t, p.moving, p.swimming, v.t / 0.4, !!item);
      v.label.position.set(v.h.g.position.x, v.h.g.position.y + 2.15, v.h.g.position.z);
    }

    this.syncHooks(w, meId, t, wh);
    this.syncGhost(w, view);
    this.syncParticles(w, view, dt);
    this.syncViewModel(me, view, t);

    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (!view.menuCam && !view.third && !view.black && !view.plane && view.fallT === undefined) {
      this.renderer.clearDepth();
      this.renderer.render(this.vmScene, this.vmCam);
    }
  }

  private syncHooks(w: World, meId: string, t: number, wh: (x: number, z: number) => number) {
    const active = new Set<string>();
    for (const p of Object.values(w.players)) {
      const target = p.hook ? p.hook : p.fish ? { x: p.fish.x, y: 0.05, z: p.fish.z, state: "water" } : null;
      if (!target || !p.online) continue;
      const key = `${p.id}:${p.hook ? "h" : "f"}`;
      active.add(key);
      let v = this.hooks.get(key);
      if (!v) {
        const head = new THREE.Group();
        if (p.hook) {
          const c = col(ITEMS[held(p) ?? "hook1"]?.color ?? "#c0522f", 0.4, 0.4);
          add(head, cylG(0.04, 0.04, 0.4, 6), col("#24272b"), [0, 0.1, 0]);
          for (let i = 0; i < 3; i++) add(head, models.torG(0.16, 0.03, 3.6), c, [0, -0.08, 0], [0, (i * Math.PI * 2) / 3, Math.PI]);
        } else {
          add(head, sphG(0.09, 10), col("#d9382b"), [0, 0.05, 0]);
          add(head, sphG(0.07, 10), col("#f4f1e8"), [0, 0.13, 0]);
        }
        const line = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(16 * 3), 3)), new THREE.LineBasicMaterial({ color: p.hook ? "#c9a35c" : "#eeeeee" }));
        line.frustumCulled = false;
        head.position.set(target.x, target.y, target.z);
        this.scene.add(head, line);
        v = { head, line };
        this.hooks.set(key, v);
      }
      let y = target.y;
      if (target.state === "water" && Math.hypot(target.x - p.x, target.z - p.z) > 3) y = wh(target.x, target.z) + (p.fish && p.fish.bite > 0 ? -0.12 + Math.sin(t * 20) * 0.06 : 0.04);
      v.head.position.lerp(new THREE.Vector3(target.x, y, target.z), p.hook?.state === "fly" ? 0.7 : 0.35);
      // rope from the hand, sagging
      const from = new THREE.Vector3();
      if (p.id === meId) from.set(0.28, -0.2, -0.75).applyQuaternion(this.camera.quaternion).add(this.camera.position);
      else from.set(p.x + Math.cos(p.yaw) * 0.3, p.y + 1.1, p.z - Math.sin(p.yaw) * 0.3);
      const arr = v.line.geometry.attributes.position as THREE.BufferAttribute;
      const sag = p.hook?.state === "fly" ? 0.15 : p.hook?.reeling ? 0.1 : 0.6;
      for (let i = 0; i < 16; i++) {
        const u = i / 15;
        arr.setXYZ(i, from.x + (v.head.position.x - from.x) * u, from.y + (v.head.position.y - from.y) * u - Math.sin(u * Math.PI) * sag, from.z + (v.head.position.z - from.z) * u);
      }
      arr.needsUpdate = true;
    }
    for (const [key, v] of this.hooks) if (!active.has(key)) { this.scene.remove(v.head, v.line); this.hooks.delete(key); }
  }

  private syncGhost(w: World, view: View) {
    const p = view.preview;
    const key = p ? p.type : "";
    if (key !== this.ghostKey) {
      if (this.ghost) this.scene.remove(this.ghost);
      this.ghost = null;
      this.ghostKey = key;
      if (p) {
        this.ghost = BUILDS[p.type].place === "foundation" ? models.foundation(p.type, 1) : models.structure(p.type);
        this.ghost.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = this.ghostMat; o.castShadow = false; } });
        this.ghost.renderOrder = 5;
        this.scene.add(this.ghost);
      }
    }
    if (p && this.ghost) {
      const place = BUILDS[p.type].place;
      const [x, z, rot] = place === "edge" ? normalizeEdge(p.x, p.z, p.rot) : [p.x, p.z, p.rot];
      this.ghost.position.set(x * CELL, levelY(p.lv) + (place === "foundation" ? 0.03 : 0), z * CELL);
      this.ghost.rotation.y = place === "foundation" ? 0 : -rot * (Math.PI / 2);
      this.ghostMat.color.set(canBuild(w, p.type, p.x, p.z, p.lv, p.rot) ? "#ff5a4a" : "#8dff70");
    }
    const demo = view.demolish;
    this.demoBox.visible = !!demo;
    if (demo?.includes(",")) {
      const [x, z] = demo.split(",").map(Number);
      this.demoBox.position.set(x * CELL, DECK, z * CELL);
      this.demoBox.scale.set(1, 1, 1);
    } else if (demo && w.structs[demo]) {
      const s = w.structs[demo];
      const edge = BUILDS[s.type].place === "edge";
      this.demoBox.position.set(s.x * CELL + (edge && s.rot === 1 ? 1 : 0), levelY(s.lv) + 0.7, s.z * CELL - (edge && s.rot === 0 ? 1 : 0));
      this.demoBox.scale.set(edge && s.rot === 1 ? 0.15 : 0.9, 3.4, edge && s.rot === 0 ? 0.15 : 0.9);
    } else if (demo) this.demoBox.visible = false;
  }

  private syncParticles(w: World, view: View, dt: number) {
    this.rain.visible = w.weather !== "clear" && !view.under;
    if (this.rain.visible) {
      const a = this.rain.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) a.setY(i, (a.getY(i) - dt * 16 + 20) % 20);
      a.needsUpdate = true;
      this.rain.position.set(view.x, view.y - 2, view.z);
    }
    this.bubbles.visible = view.under;
    if (view.under) {
      const a = this.bubbles.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) a.setY(i, ((a.getY(i) + dt * 0.5 + 7) % 14) - 7);
      a.needsUpdate = true;
      this.bubbles.position.set(view.x, Math.min(-7.2, view.y), view.z);
    }
    const a = this.splashes.geometry.attributes.position as THREE.BufferAttribute;
    this.splashData = this.splashData.filter((s) => (s.life -= dt) > 0);
    for (let i = 0; i < a.count; i++) {
      const s = this.splashData[i];
      if (!s) { a.setXYZ(i, 0, -100, 0); continue; }
      s.vy -= 9.8 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      a.setXYZ(i, s.x, s.y, s.z);
    }
    a.needsUpdate = true;
  }

  private syncViewModel(me: Player | undefined, view: View, t: number) {
    const item = me ? held(me) : null;
    if (item !== this.vmItem) {
      this.vmItem = item;
      this.vm.holder.clear();
      this.vm.holder.add(models.tool(item));
    }
    const d = item ? ITEMS[item] : null;
    const swing = view.swing > 0 ? Math.sin((1 - view.swing) * Math.PI) : 0;
    const narrow = this.camera.aspect < 1;
    const R = this.vm.right, L = this.vm.left;
    R.position.set(narrow ? 0.19 : 0.46, -0.34 + Math.sin(t * 1.7) * 0.006 + Math.abs(Math.sin(t * 9)) * 0.012 * this.myVel, -0.68);
    R.rotation.set(0, 0, 0);
    const h = this.vm.holder;
    h.position.set(0, 0, 0);
    h.rotation.set(-0.25, 0, 0.12);
    if (d?.tool === "spear") {
      h.rotation.set(-1.25, 0, 0.42);
      R.position.z -= swing * 0.55;
      R.position.x -= swing * 0.2;
    } else if (d?.tool === "rod") {
      h.rotation.set(-0.85 - swing * 0.6, 0, 0.25);
    } else if (d?.tool) {
      R.rotation.x = -view.charge * -0.7 - swing * 1.2;
      R.rotation.z = view.charge * -0.25;
      R.position.z -= swing * 0.15;
    } else R.position.z -= swing * 0.25;
    // left hand only visible when swimming
    L.visible = view.swimming;
    if (view.swimming) {
      const s = view.moving ? Math.sin(t * 4) : Math.sin(t * 1.5) * 0.3;
      L.position.set(narrow ? -0.2 : -0.38 - s * 0.08, -0.32, -0.62 - s * 0.14);
    }
  }

  dispose() {
    this.renderer.dispose();
  }
}
