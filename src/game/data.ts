export type Inv = Record<string, number>;

export type ItemCat = "material" | "tool" | "food" | "water" | "equipment" | "quest" | "seed";

export interface ItemDef {
  name: string;
  cat: ItemCat;
  icon: string;
  color: string;
  /** food / drink effects */
  hunger?: number;
  thirst?: number;
  health?: number;
  desc?: string;
  durability?: number;
  tool?: "hook" | "hammer" | "spear" | "axe" | "rod" | "paddle";
  tier?: number;
  stack?: number;
}

const m = (name: string, icon: string, color: string, desc = ""): ItemDef => ({ name, cat: "material", icon, color, desc });
const f = (name: string, icon: string, color: string, hunger: number, thirst = 0, health = 0): ItemDef => ({ name, cat: "food", icon, color, hunger, thirst, health });
const t = (name: string, tool: ItemDef["tool"], tier: number, durability: number, color: string, desc = ""): ItemDef => ({ name, cat: "tool", icon: tool!, color, tool, tier, durability, desc, stack: 1 });
const q = (name: string, icon: string, color: string, desc = ""): ItemDef => ({ name, cat: "quest", icon, color, desc });
const e = (name: string, icon: string, color: string, desc: string): ItemDef => ({ name, cat: "equipment", icon, color, desc, stack: 1 });
const s = (name: string, color: string): ItemDef => ({ name, cat: "seed", icon: "seed", color });

export const ITEMS: Record<string, ItemDef> = {
  wood: m("Papan Kayu", "plank", "#a8743f"),
  plastic: m("Plastik", "bottle", "#7fc8d8"),
  leaf: m("Daun Palem", "leaf", "#4f9a3c"),
  rope: m("Tali", "rope", "#c9a35c"),
  scrap: m("Besi Rongsok", "scrap", "#8d8f94"),
  nail: m("Paku", "nail", "#b9bec4"),
  stone: m("Batu", "rock", "#8b8680"),
  sand: m("Pasir", "pile", "#d9c38a"),
  ore: m("Bijih Logam", "rock", "#b0714f"),
  copper: m("Tembaga", "rock", "#d08a52"),
  ingot: m("Batang Logam", "ingot", "#c4ccd4"),
  seaweed: m("Rumput Laut", "weed", "#2f8a5a"),
  circuit: m("Sirkuit", "chip", "#3fa36b"),
  battery: m("Baterai", "battery", "#e3b23c"),
  feather: m("Bulu", "leaf", "#e8e0d0"),
  sharktooth: m("Gigi Hiu", "nail", "#f2efe6"),
  bait: m("Umpan", "bait", "#c96f5b"),

  hook1: t("Kait Kayu", "hook", 1, 40, "#c0522f", "Kait sederhana. Tahan untuk melempar lebih jauh."),
  hook2: t("Kait Berlapis", "hook", 2, 80, "#d97a2b", "Lebih jauh dan awet."),
  hook3: t("Kait Logam", "hook", 3, 160, "#9aa4ae", "Menarik peti besar dengan cepat."),
  hook4: t("Kait Penarik Canggih", "hook", 4, 320, "#3bb6c4", "Jangkauan terjauh, menarik banyak benda."),
  hammer: t("Palu Bangun", "hammer", 1, 9999, "#8a5a32", "Membangun, memperbaiki, membongkar."),
  spear1: t("Tombak Kayu", "spear", 1, 30, "#a8743f"),
  spear2: t("Tombak Logam", "spear", 2, 80, "#aab4bd"),
  spear3: t("Tombak Berlapis", "spear", 3, 160, "#d9a441"),
  axe: t("Kapak", "axe", 1, 60, "#aab4bd", "Menebang pohon dan memecah batu/bijih lebih banyak."),
  rod: t("Joran Pancing", "rod", 1, 40, "#c9a35c", "Lempar ke laut, tarik saat ada gigitan."),
  paddle: t("Dayung", "paddle", 1, 120, "#a8743f", "Tahan klik untuk mendayung ke arah pandangan."),

  mask: e("Masker Selam", "mask", "#3bb6c4", "Pandangan jernih & oksigen +15 dtk."),
  oxygen: e("Tabung Oksigen", "tank", "#e06b3b", "Oksigen +45 dtk."),
  fins: e("Sirip Renang", "fins", "#3f7fd0", "Berenang 45% lebih cepat."),
  divegear: e("Perlengkapan Selam Canggih", "tank", "#8e5bd6", "Oksigen +120 dtk."),
  repellent: { name: "Pengusir Hiu", cat: "equipment", icon: "flask", color: "#9bd14b", desc: "Gunakan: hiu menjauh 4 menit." },
  herbalmed: { name: "Jamu Pemulih", cat: "equipment", icon: "flask", color: "#d9a441", health: 45, thirst: 5 },
  perban: { name: "Perban Herbal", cat: "equipment", icon: "leaf", color: "#9bd14b", health: 30, desc: "Balut luka dengan daun herbal." },
  kulitair: { name: "Kantong Air", cat: "water", icon: "cup", color: "#7fc8d8", thirst: 45, desc: "Seteguk air bersih dari kantong kulit karet." },

  coconut: f("Kelapa", "coconut", "#8a5a32", 12, 22),
  banana: f("Pisang", "fruit", "#e9cf45", 18, 3),
  cassava: f("Singkong", "tuber", "#b88a5a", 10),
  yam: f("Ubi", "tuber", "#a2486a", 12),
  chili: f("Cabai", "chili", "#d9382b", 3, -4),
  greens: f("Sayur", "leaf", "#69b84a", 9, 5),
  herb: f("Daun Herbal", "weed", "#7bbf6a", 3, 0, 8),
  egg: f("Telur", "egg", "#f1e3c6", 14),
  milk: f("Susu Kambing", "cup", "#f7f4ec", 10, 30),
  meat: f("Daging Mentah", "meat", "#c05a50", 8, -5, -5),
  kembung: f("Ikan Kembung", "fish", "#7a9db8", 8, -4),
  kakap: f("Ikan Kakap", "fish", "#d0705a", 11, -4),
  tongkol: f("Ikan Tongkol", "fish", "#4d647e", 14, -4),
  lele: f("Ikan Arus Emas", "fish", "#d9a441", 18, -2),
  grill_fish: f("Ikan Panggang", "fish", "#8a4a26", 38, 0, 8),
  grill_meat: f("Daging Panggang", "meat", "#8a4a26", 45, 0, 10),
  grill_yam: f("Ubi Bakar", "tuber", "#7a3550", 30, 0, 4),
  getuk: f("Getuk Samudra", "bowl", "#d8b46a", 55, 5, 5),
  sup_kelapa: f("Sup Kelapa Karang", "bowl", "#e8dcc0", 55, 40, 15),
  sambal_bakar: f("Ikan Bakar Sambal Layar", "bowl", "#c4532f", 75, 0, 30),
  sayur_lontar: f("Sayur Lontar Terapung", "bowl", "#7fb45a", 50, 35, 20),
  bubur_nusa: f("Bubur Nusa Harapan", "bowl", "#e6c98a", 90, 45, 50),

  seed_coconut: s("Tunas Kelapa", "#8a5a32"),
  seed_banana: s("Anakan Pisang", "#e9cf45"),
  seed_cassava: s("Stek Singkong", "#b88a5a"),
  seed_yam: s("Bibit Ubi", "#a2486a"),
  seed_chili: s("Biji Cabai", "#d9382b"),
  seed_greens: s("Biji Sayur", "#69b84a"),
  seed_herb: s("Biji Herbal", "#7bbf6a"),

  note: q("Catatan Penyintas", "note", "#e8dcc0", "Berisi petunjuk jaringan radio."),
  lens: q("Lensa Suar", "lens", "#9fe0ff"),
  fuse: q("Sekring Kapal", "chip", "#e3b23c"),
  logbook: q("Log Sri Samudra", "note", "#b04a3a"),
  relaykey: q("Kunci Relay", "chip", "#7bd66a"),
  pumppart: q("Katup Pompa", "scrap", "#3bb6c4"),
  corekey: q("Kartu Inti Kubah", "chip", "#6ac2ff"),
  crystal: q("Kristal Gantari", "lens", "#b58cff"),
  starplate: q("Lempeng Bintang", "note", "#ffd36a"),
  seedvault: q("Arsip Pasang", "note", "#9bd1c4"),
};

export interface Recipe {
  id: string;
  out: string;
  qty: number;
  cost: Inv;
  cat: "Alat" | "Senjata" | "Material" | "Selam" | "Lainnya";
  tech?: string;
}

export const RECIPES: Recipe[] = [
  { id: "rope", out: "rope", qty: 1, cost: { leaf: 2 }, cat: "Material" },
  { id: "nail", out: "nail", qty: 4, cost: { scrap: 1 }, cat: "Material" },
  { id: "bait", out: "bait", qty: 3, cost: { leaf: 1, seaweed: 1 }, cat: "Material", tech: "rod" },
  { id: "circuit", out: "circuit", qty: 1, cost: { copper: 2, plastic: 3, ingot: 1 }, cat: "Material", tech: "smelter" },
  { id: "battery", out: "battery", qty: 1, cost: { copper: 2, plastic: 2, ingot: 1 }, cat: "Material", tech: "battery" },
  { id: "hook1", out: "hook1", qty: 1, cost: { wood: 4, rope: 2 }, cat: "Alat" },
  { id: "hook2", out: "hook2", qty: 1, cost: { wood: 6, rope: 3, scrap: 2 }, cat: "Alat", tech: "hook2" },
  { id: "hook3", out: "hook3", qty: 1, cost: { ingot: 3, rope: 4, wood: 4 }, cat: "Alat", tech: "metaltools" },
  { id: "hook4", out: "hook4", qty: 1, cost: { ingot: 6, circuit: 2, rope: 6 }, cat: "Alat", tech: "advdive" },
  { id: "hammer", out: "hammer", qty: 1, cost: { wood: 4, rope: 2 }, cat: "Alat" },
  { id: "axe", out: "axe", qty: 1, cost: { wood: 4, rope: 2, scrap: 1 }, cat: "Alat" },
  { id: "paddle", out: "paddle", qty: 1, cost: { wood: 6, rope: 1 }, cat: "Alat" },
  { id: "rod", out: "rod", qty: 1, cost: { wood: 6, rope: 4 }, cat: "Alat", tech: "rod" },
  { id: "spear1", out: "spear1", qty: 1, cost: { wood: 6, rope: 2, nail: 2 }, cat: "Senjata" },
  { id: "spear2", out: "spear2", qty: 1, cost: { wood: 6, rope: 2, ingot: 2 }, cat: "Senjata", tech: "metaltools" },
  { id: "spear3", out: "spear3", qty: 1, cost: { ingot: 4, rope: 3, sharktooth: 3 }, cat: "Senjata", tech: "metaltools" },
  { id: "mask", out: "mask", qty: 1, cost: { plastic: 6, rope: 2 }, cat: "Selam" },
  { id: "fins", out: "fins", qty: 1, cost: { plastic: 8, rope: 2 }, cat: "Selam" },
  { id: "oxygen", out: "oxygen", qty: 1, cost: { plastic: 8, scrap: 4, rope: 3 }, cat: "Selam" },
  { id: "divegear", out: "divegear", qty: 1, cost: { ingot: 4, circuit: 1, plastic: 8 }, cat: "Selam", tech: "advdive" },
  { id: "repellent", out: "repellent", qty: 1, cost: { seaweed: 3, chili: 2, plastic: 1 }, cat: "Lainnya" },
  { id: "herbalmed", out: "herbalmed", qty: 1, cost: { herb: 2, coconut: 1 }, cat: "Lainnya" },
  { id: "perban", out: "perban", qty: 2, cost: { leaf: 3, herb: 1 }, cat: "Lainnya" },
  { id: "kulitair", out: "kulitair", qty: 1, cost: { plastic: 4, rope: 2, leaf: 2 }, cat: "Lainnya" },
];

export interface Tech {
  id: string;
  name: string;
  tier: number;
  cost: Inv;
  /** Needs a story blueprint instead of only materials */
  blueprint?: boolean;
  desc: string;
}

export const TECHS: Tech[] = [
  { id: "hook2", name: "Kait Berlapis", tier: 1, cost: { wood: 4, scrap: 2 }, desc: "Kait lebih kuat." },
  { id: "purifier2", name: "Penyuling Lanjutan", tier: 1, cost: { plastic: 6, leaf: 4 }, desc: "Air jadi lebih cepat." },
  { id: "grill", name: "Panci & Panggangan", tier: 1, cost: { scrap: 3, wood: 4 }, desc: "Panggangan besar dan panci masak." },
  { id: "storage", name: "Gudang", tier: 1, cost: { wood: 6, nail: 4 }, desc: "Peti bersama & furnitur." },
  { id: "rod", name: "Memancing", tier: 1, cost: { wood: 4, rope: 3 }, desc: "Joran, umpan, dan jaring." },
  { id: "reinforced", name: "Fondasi Diperkuat", tier: 2, cost: { wood: 10, scrap: 6 }, desc: "Tahan gigitan hiu." },
  { id: "farm", name: "Kebun Rakit", tier: 2, cost: { wood: 6, leaf: 6, plastic: 4 }, desc: "Petak tanam dan kandang." },
  { id: "sail", name: "Layar & Kemudi", tier: 2, cost: { wood: 8, rope: 6, leaf: 6 }, desc: "Berlayar menuju tujuan." },
  { id: "anchor", name: "Jangkar", tier: 1, cost: { stone: 4, rope: 4 }, desc: "Menahan rakit di tempat (E pada Jangkar/Winch)." },
  { id: "decor", name: "Dekorasi Rakit", tier: 1, cost: { wood: 4, leaf: 4 }, desc: "Sofa, lentera, rak, lukisan, dan pernak-pernik rakit." },
  { id: "net", name: "Jaring Pengumpul", tier: 2, cost: { rope: 8, plastic: 4 }, desc: "Menangkap sampah otomatis." },
  { id: "smelter", name: "Tungku Lebur", tier: 3, cost: { stone: 6, sand: 4, scrap: 4 }, desc: "Lebur bijih jadi logam." },
  { id: "metaltools", name: "Alat Logam", tier: 3, cost: { ingot: 3, rope: 4 }, desc: "Kait & tombak logam, fondasi logam." },
  { id: "advstorage", name: "Gudang Lanjutan", tier: 3, cost: { ingot: 2, wood: 10 }, desc: "Perabot & dekorasi lanjutan." },
  { id: "engine", name: "Mesin Kapal", tier: 3, cost: { ingot: 4, circuit: 1, scrap: 6 }, desc: "Dorongan bertenaga." },
  { id: "battery", name: "Baterai", tier: 3, cost: { ingot: 2, copper: 3, plastic: 4 }, desc: "Baterai & pengisi daya." },
  { id: "receiver", name: "Penerima Radio & Antena", tier: 4, cost: { wood: 4, scrap: 4, plastic: 4 }, blueprint: true, desc: "Cetak biru dari Menara Suar." },
  { id: "radar", name: "Radar & Konsol Navigasi", tier: 4, cost: { ingot: 3, circuit: 2 }, blueprint: true, desc: "Cetak biru dari Nusa Cakrawala." },
  { id: "largeengine", name: "Mesin Besar", tier: 5, cost: { ingot: 8, circuit: 3 }, blueprint: true, desc: "Cetak biru dari Nusa Cakrawala." },
  { id: "autowater", name: "Sistem Air Otomatis", tier: 5, cost: { ingot: 4, circuit: 1, plastic: 10 }, blueprint: true, desc: "Cetak biru dari Kampung Layarwangi." },
  { id: "advfarm", name: "Pertanian Lanjutan", tier: 5, cost: { wood: 12, ingot: 2, seaweed: 6 }, blueprint: true, desc: "Cetak biru dari Rimba Raksamala." },
  { id: "advdive", name: "Selam Canggih", tier: 5, cost: { ingot: 4, circuit: 1 }, blueprint: true, desc: "Cetak biru dari Kapal Sri Samudra." },
];

export type BuildCat = "Fondasi" | "Struktur" | "Fasilitas" | "Navigasi" | "Dekorasi";
/** cell = whole tile, edge = tile side, object = furniture in tile */
export type Placement = "foundation" | "floor" | "edge" | "object";

export interface BuildDef {
  id: string;
  name: string;
  cat: BuildCat;
  place: Placement;
  cost: Inv;
  tech?: string;
  icon: string;
  color: string;
}

const b = (id: string, name: string, cat: BuildCat, place: Placement, cost: Inv, icon: string, color: string, tech?: string): BuildDef => ({ id, name, cat, place, cost, icon, color, tech });

export const BUILD_LIST: BuildDef[] = [
  b("f_wood", "Fondasi Kayu", "Fondasi", "foundation", { wood: 2, plastic: 2 }, "plank", "#a8743f"),
  b("f_reinf", "Fondasi Diperkuat", "Fondasi", "foundation", { wood: 3, plastic: 2, scrap: 1 }, "plank", "#7d6a55", "reinforced"),
  b("f_metal", "Fondasi Logam", "Fondasi", "foundation", { ingot: 1, wood: 2, plastic: 2 }, "ingot", "#9aa4ae", "metaltools"),
  b("f_adv", "Fondasi Canggih", "Fondasi", "foundation", { ingot: 2, circuit: 1 }, "ingot", "#3bb6c4", "largeengine"),
  b("floor", "Lantai Atas", "Struktur", "floor", { wood: 2 }, "plank", "#b98a52"),
  b("bridge", "Jembatan", "Struktur", "floor", { wood: 2, rope: 1 }, "plank", "#8a6a42"),
  b("balcony", "Balkon", "Struktur", "floor", { wood: 3, rope: 1 }, "plank", "#c79a62"),
  b("wall", "Dinding", "Struktur", "edge", { wood: 3 }, "wall", "#9a6b3c"),
  b("halfwall", "Dinding Setengah", "Struktur", "edge", { wood: 2 }, "wall", "#b07c46"),
  b("window", "Jendela", "Struktur", "edge", { wood: 3 }, "window", "#9a6b3c"),
  b("door", "Pintu", "Struktur", "edge", { wood: 4, nail: 2 }, "door", "#8a5a32"),
  b("fence", "Pagar Tali", "Struktur", "edge", { wood: 2, rope: 1 }, "fence", "#8a6a42"),
  b("pillar", "Tiang", "Struktur", "object", { wood: 2 }, "nail", "#8a5a32"),
  b("stair", "Tangga", "Struktur", "object", { wood: 4 }, "stair", "#a8743f"),
  b("ladder", "Tangga Panjat", "Struktur", "object", { wood: 3, rope: 1 }, "stair", "#c9a35c"),
  b("roof", "Atap Daun", "Struktur", "floor", { wood: 2, leaf: 3 }, "leaf", "#4f9a3c"),

  b("purifier", "Penyuling Surya Sederhana", "Fasilitas", "object", { leaf: 4, plastic: 4 }, "cup", "#7fc8d8"),
  b("purifier2", "Penyuling Lanjutan", "Fasilitas", "object", { plastic: 6, scrap: 2, wood: 4 }, "cup", "#4fa8d8", "purifier2"),
  b("purifier3", "Filter Air Canggih", "Fasilitas", "object", { ingot: 2, plastic: 8 }, "cup", "#3f7fd0", "smelter"),
  b("waterauto", "Sistem Air Otomatis", "Fasilitas", "object", { ingot: 4, circuit: 1, plastic: 6 }, "cup", "#8e5bd6", "autowater"),
  b("grill", "Panggangan Sederhana", "Fasilitas", "object", { wood: 4, plastic: 2, scrap: 1 }, "fire", "#c0522f"),
  b("grill2", "Panggangan Besar", "Fasilitas", "object", { wood: 4, scrap: 4, nail: 4 }, "fire", "#d97a2b", "grill"),
  b("pot", "Panci Masak", "Fasilitas", "object", { wood: 4, scrap: 4, stone: 2 }, "bowl", "#8d8f94", "grill"),
  b("kitchen", "Dapur Lanjutan", "Fasilitas", "object", { ingot: 3, wood: 8 }, "bowl", "#c4ccd4", "advstorage"),
  b("research", "Meja Riset", "Fasilitas", "object", { wood: 6, leaf: 2, scrap: 1 }, "note", "#6a8fd8"),
  b("storage", "Peti Penyimpanan", "Fasilitas", "object", { wood: 6, rope: 2 }, "chest", "#8a5a32"),
  b("bed", "Tempat Tidur", "Fasilitas", "object", { wood: 6, leaf: 6 }, "bed", "#c96f5b", "storage"),
  b("table", "Meja", "Fasilitas", "object", { wood: 4 }, "table", "#a8743f", "storage"),
  b("chair", "Kursi", "Fasilitas", "object", { wood: 3 }, "table", "#b98a52", "storage"),
  b("smelter", "Tungku Lebur", "Fasilitas", "object", { stone: 6, sand: 4, scrap: 2 }, "fire", "#8b8680", "smelter"),
  b("charger", "Pengisi Baterai", "Fasilitas", "object", { ingot: 2, copper: 2, plastic: 4 }, "battery", "#e3b23c", "battery"),
  b("net", "Jaring Ikan / Pengumpul", "Fasilitas", "object", { wood: 2, rope: 6 }, "fence", "#c9a35c", "net"),
  b("trap", "Perangkap Ikan Canggih", "Fasilitas", "object", { ingot: 1, rope: 6, plastic: 4 }, "fish", "#4d647e", "metaltools"),
  b("crop_s", "Petak Tanam Kecil", "Fasilitas", "object", { wood: 4, leaf: 4 }, "seed", "#69b84a", "farm"),
  b("crop_l", "Petak Tanam Besar", "Fasilitas", "object", { wood: 8, leaf: 6, nail: 4 }, "seed", "#3f8a3a", "advfarm"),
  b("pen", "Kandang Ternak", "Fasilitas", "object", { wood: 8, rope: 4 }, "fence", "#d9a441", "farm"),

  b("sail", "Layar", "Navigasi", "object", { wood: 8, rope: 4, leaf: 8 }, "sail", "#e8dcc0", "sail"),
  b("rudder", "Kemudi", "Navigasi", "object", { wood: 6, rope: 2, scrap: 1 }, "wheel", "#8a5a32", "sail"),
  b("anchor", "Jangkar", "Navigasi", "object", { stone: 4, rope: 4, wood: 2 }, "anchor", "#8b8680", "anchor"),
  b("receiver", "Penerima Radio", "Navigasi", "object", { wood: 4, scrap: 3, plastic: 3 }, "chip", "#3fa36b", "receiver"),
  b("antenna", "Antena", "Navigasi", "object", { scrap: 3, nail: 4 }, "antenna", "#aab4bd", "receiver"),
  b("radar", "Radar", "Navigasi", "object", { ingot: 2, circuit: 1 }, "antenna", "#3bb6c4", "radar"),
  b("navconsole", "Konsol Navigasi (autopilot)", "Navigasi", "object", { ingot: 2, circuit: 2, wood: 4 }, "chip", "#8e5bd6", "radar"),
  b("compass", "Kompas Canggih", "Navigasi", "object", { ingot: 1, wood: 2 }, "lens", "#d9a441", "radar"),
  b("engine", "Mesin Kapal", "Navigasi", "object", { ingot: 4, scrap: 4, circuit: 1 }, "engine", "#d9382b", "engine"),
  b("engine_l", "Mesin Besar", "Navigasi", "object", { ingot: 8, circuit: 2 }, "engine", "#8e5bd6", "largeengine"),

  b("winch", "Winch Jangkar", "Navigasi", "object", { scrap: 6, wood: 4, rope: 3 }, "anchor", "#7d6a55", "anchor"),
  b("mast", "Tiang Layar", "Navigasi", "object", { wood: 6, rope: 3 }, "sail", "#c9a35c", "sail"),
  b("strawbed", "Alas Tidur Jerami", "Fasilitas", "object", { leaf: 10, wood: 4 }, "bed", "#d9a441"),
  b("hammock", "Tempat Tidur Gantung", "Fasilitas", "object", { leaf: 6, rope: 4, wood: 2 }, "bed", "#7fc0d8", "storage"),
  b("counter", "Meja Kerja", "Fasilitas", "object", { wood: 4, plastic: 2 }, "table", "#b98a52", "storage"),
  b("barrel", "Tong Penyimpanan", "Fasilitas", "object", { wood: 6, rope: 2, scrap: 2 }, "chest", "#a8743f", "storage"),
  b("cratebin", "Petik Sampah", "Fasilitas", "object", { plastic: 4, scrap: 2 }, "pile", "#4f8f7a", "storage"),
  b("seaming", "Meja Jahit", "Fasilitas", "object", { wood: 5, scrap: 2, rope: 2 }, "table", "#8e5bd6", "anchor"),
  b("well", "Sumur Kerang", "Fasilitas", "object", { stone: 4, wood: 3, leaf: 2 }, "cup", "#7fc8d8", "purifier2"),

  b("lamp", "Lampu Obor", "Dekorasi", "object", { wood: 2, rope: 1 }, "fire", "#e3b23c"),
  b("rug", "Karpet Anyaman", "Dekorasi", "object", { leaf: 6, rope: 1 }, "pile", "#c4532f"),
  b("sign", "Papan Nama", "Dekorasi", "object", { wood: 2, nail: 2 }, "note", "#e8dcc0"),
  b("flag", "Bendera", "Dekorasi", "object", { wood: 2, leaf: 2, rope: 1 }, "flag", "#d9382b"),
  b("plant", "Tanaman Pot", "Dekorasi", "object", { wood: 2, leaf: 3 }, "leaf", "#4f9a3c"),
  b("ornament", "Ornamen Ukir", "Dekorasi", "object", { wood: 4, stone: 2 }, "lens", "#d9a441", "advstorage"),
  b("sofa", "Sofa Kardus", "Dekorasi", "object", { wood: 4, leaf: 8, rope: 1 }, "table", "#c4532f", "decor"),
  b("lantern", "Lentera", "Dekorasi", "object", { wood: 3, scrap: 4 }, "fire", "#e3b23c", "decor"),
  b("shelf", "Rak Dinding", "Dekorasi", "edge", { wood: 4, plastic: 2 }, "table", "#a8743f", "decor"),
  b("cupboard", "Lemari", "Dekorasi", "object", { wood: 6, plastic: 3, scrap: 2 }, "chest", "#8a5a32", "decor"),
  b("painting", "Lukisan Laut", "Dekorasi", "edge", { wood: 3, leaf: 6, feather: 2 }, "note", "#7fc0d8", "decor"),
  b("clock", "Jam Dinding", "Dekorasi", "edge", { wood: 6, plastic: 3, scrap: 4, ingot: 1 }, "lens", "#d9a441", "decor"),
  b("curtain", "Tirai Daun", "Dekorasi", "edge", { leaf: 6, rope: 2 }, "leaf", "#4f9a3c", "decor"),
  b("flowerpot", "Pot Bunga", "Dekorasi", "object", { clay: 1, flower: 1, leaf: 2 }, "leaf", "#e3b23c", "decor"),
  b("books", "Tumpukan Buku", "Dekorasi", "object", { leaf: 4, feather: 3 }, "note", "#8e5bd6", "decor"),
  b("candle", "Lilin", "Dekorasi", "object", { scrap: 3, leaf: 1 }, "fire", "#f4e8c8", "decor"),
  b("trophy", "Trofi Hiu", "Dekorasi", "edge", { wood: 4, nail: 2, sharktooth: 2 }, "lens", "#9aa4ae", "decor"),
  b("bathtub", "Bak Mandi", "Dekorasi", "object", { wood: 6, plastic: 4, scrap: 2 }, "table", "#7fc8d8", "decor"),
  b("globe", "Bola Dunia", "Dekorasi", "object", { wood: 6, scrap: 4, plastic: 2 }, "lens", "#4fa8d8", "decor"),
  b("fern", "Pakau Hias", "Dekorasi", "object", { leaf: 3, sand: 1 }, "leaf", "#3f8a3a", "decor"),
  b("stringlights", "Lampu Rentang", "Dekorasi", "edge", { scrap: 8, rope: 2 }, "fire", "#e3b23c", "decor"),
];

export const BUILDS: Record<string, BuildDef> = Object.fromEntries(BUILD_LIST.map((x) => [x.id, x]));

export const FOUNDATION_HP: Record<string, number> = { f_wood: 60, f_reinf: 140, f_metal: 9999, f_adv: 9999 };

export interface CropDef { seed: string; out: string; qty: number; time: number }
export const CROPS: Record<string, CropDef> = {
  seed_coconut: { seed: "seed_coconut", out: "coconut", qty: 3, time: 180 },
  seed_banana: { seed: "seed_banana", out: "banana", qty: 4, time: 150 },
  seed_cassava: { seed: "seed_cassava", out: "cassava", qty: 3, time: 110 },
  seed_yam: { seed: "seed_yam", out: "yam", qty: 3, time: 100 },
  seed_chili: { seed: "seed_chili", out: "chili", qty: 4, time: 90 },
  seed_greens: { seed: "seed_greens", out: "greens", qty: 3, time: 75 },
  seed_herb: { seed: "seed_herb", out: "herb", qty: 3, time: 90 },
};

export const GRILLABLE: Record<string, string> = {
  kembung: "grill_fish", kakap: "grill_fish", tongkol: "grill_fish", lele: "grill_fish", meat: "grill_meat", yam: "grill_yam",
};

export interface Dish { id: string; out: string; cost: Inv; time: number; needsRecipe?: boolean }
export const DISHES: Dish[] = [
  { id: "getuk", out: "getuk", cost: { cassava: 2, coconut: 1 }, time: 30 },
  { id: "sup_kelapa", out: "sup_kelapa", cost: { coconut: 1, greens: 1, kembung: 1 }, time: 40 },
  { id: "sambal_bakar", out: "sambal_bakar", cost: { kakap: 1, chili: 2 }, time: 40, needsRecipe: true },
  { id: "sayur_lontar", out: "sayur_lontar", cost: { greens: 2, seaweed: 1, coconut: 1 }, time: 35, needsRecipe: true },
  { id: "bubur_nusa", out: "bubur_nusa", cost: { yam: 2, egg: 1, milk: 1 }, time: 45, needsRecipe: true },
];

export const CHAR_COLORS = [
  { name: "Raka", shirt: "#d8b978", pants: "#6fa8d0", hair: "#2a1c14", skin: "#b9825a" },
  { name: "Sekar", shirt: "#d97f78", pants: "#7fc0d8", hair: "#3b2416", skin: "#c99468" },
  { name: "Bima", shirt: "#4f8f7a", pants: "#6b5a46", hair: "#17100c", skin: "#8f5d3c" },
  { name: "Ayu", shirt: "#e3b23c", pants: "#4a5d8a", hair: "#1b1210", skin: "#d5a57a" },
  { name: "Danu", shirt: "#7a68b8", pants: "#3f4a52", hair: "#4a2f1c", skin: "#a87048" },
];

export const itemName = (id: string) => ITEMS[id]?.name ?? id;
