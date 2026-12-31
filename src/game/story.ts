import type { Inv } from "./data";

export interface Solid {
  x: number; z: number; w: number; d: number; y0: number; y1: number;
  mat: "wood" | "rust" | "stone" | "white" | "roof" | "glass" | "dark" | "red" | "leaf";
  /** removed once this flag is set (locked doors) */
  door?: string;
}

export interface Puzzle { prompt: string; symbols: string[]; answer: number[]; hint: string }

export interface Poi {
  id: string;
  x: number;
  z: number;
  /** undefined = sit on the terrain */
  y?: number;
  kind: "note" | "loot" | "device" | "npc" | "puzzle";
  label: string;
  text: string;
  give?: Inv;
  need?: Inv;
  requires?: string[];
  blueprint?: string[];
  recipes?: string[];
  puzzle?: Puzzle;
  optional?: boolean;
  /** NPC walking routine radius */
  roam?: number;
}

export interface Location {
  id: string;
  chapter: number; // 0 = small procedural island
  name: string;
  kind: "island" | "ship" | "village" | "city" | "trench" | "volcano" | "harbor";
  x: number;
  z: number;
  radius: number;
  height: number;
  seed: number;
  intro: string;
  solids: Solid[];
  pois: Poi[];
  animals: { type: string; x: number; z: number }[];
}

const box = (x: number, z: number, w: number, d: number, y0: number, y1: number, mat: Solid["mat"], door?: string): Solid => ({ x, z, w, d, y0, y1, mat, door });

function stairs(x: number, z: number, dz: number, w: number, from: number, to: number, mat: Solid["mat"]): Solid[] {
  const n = Math.ceil((to - from) / 0.4);
  return Array.from({ length: n }, (_, i) => box(x, z + dz * i * 0.6, w, 0.62, from - 1.5, from + ((to - from) * (i + 1)) / n, mat));
}

function house(x: number, z: number, y: number, w: number, d: number, mat: Solid["mat"]): Solid[] {
  return [
    box(x, z - d / 2, w, 0.25, y, y + 2.6, mat),
    box(x - w / 2, z, 0.25, d, y, y + 2.6, mat),
    box(x + w / 2, z, 0.25, d, y, y + 2.6, mat),
    box(x - w / 2 + w * 0.17, z + d / 2, w * 0.34, 0.25, y, y + 2.6, mat),
    box(x + w / 2 - w * 0.17, z + d / 2, w * 0.34, 0.25, y, y + 2.6, mat),
    box(x, z, w + 0.8, d + 0.8, y + 2.6, y + 2.85, "roof"),
    box(x, z, w * 0.55, d * 0.55, y + 2.85, y + 3.5, "roof"),
  ];
}

const shipSolids: Solid[] = [
  box(0, 0, 12, 34, -3, 1.2, "rust"),
  ...stairs(0, 19, -0.6, 3, -0.2, 1.2, "wood"),
  box(-5.85, 0, 0.3, 34, 1.2, 2.2, "red"),
  box(5.85, 0, 0.3, 34, 1.2, 2.2, "red"),
  // cabins
  ...house(-3, 6, 1.2, 4.6, 4.5, "white"),
  ...house(3, -1, 1.2, 4.6, 4.5, "white"),
  // engine room with a puzzle-locked door
  box(0, -16.4, 11, 0.4, 1.2, 4.2, "rust"),
  box(-5.4, -12.5, 0.4, 8, 1.2, 4.2, "rust"),
  box(5.4, -12.5, 0.4, 8, 1.2, 4.2, "rust"),
  box(-3.5, -8.5, 4, 0.4, 1.2, 4.2, "rust"),
  box(3.5, -8.5, 4, 0.4, 1.2, 4.2, "rust"),
  box(0, -8.5, 3, 0.4, 1.2, 4.2, "dark", "shipdoor"),
  box(0, -12.5, 11.2, 8.4, 4.2, 4.5, "rust"),
  box(4, 12, 1.4, 1.4, 1.2, 6, "red"),
];

const villageSolids: Solid[] = [
  box(0, 0, 14, 14, -1, 0.6, "wood"),
  box(0, 14, 3, 14, -0.5, 0.55, "wood"),
  box(-14, 0, 14, 3, -0.5, 0.55, "wood"),
  box(14, 0, 14, 3, -0.5, 0.55, "wood"),
  box(-23, 0, 8, 10, -1, 0.6, "wood"),
  box(23, 0, 8, 10, -1, 0.6, "wood"),
  box(0, -12, 3, 10, -0.5, 0.55, "wood"),
  box(0, -20, 12, 8, -1, 0.6, "wood"),
  ...house(-23, -1, 0.6, 5.5, 5, "wood"),
  ...house(23, -1, 0.6, 5.5, 5, "wood"),
  ...house(0, -20.5, 0.6, 8, 5.5, "wood"),
];

const citySolids: Solid[] = [
  box(0, 0, 40, 40, -2, 0.8, "stone"),
  ...stairs(0, 21.4, -0.6, 6, -0.2, 0.8, "stone"),
  ...house(-12, 8, 0.8, 8, 7, "white"),
  ...house(12, 8, 0.8, 8, 7, "white"),
  ...house(-12, -10, 0.8, 8, 7, "white"),
  // research centre, locked until power and puzzle
  box(12, -15, 12, 0.3, 0.8, 4.8, "white"),
  box(6, -10.5, 0.3, 9, 0.8, 4.8, "white"),
  box(18, -10.5, 0.3, 9, 0.8, 4.8, "white"),
  box(8, -6, 4, 0.3, 0.8, 4.8, "white"),
  box(16, -6, 4, 0.3, 0.8, 4.8, "white"),
  box(12, -6, 4, 0.3, 0.8, 4.8, "glass", "citydoor"),
  box(12, -10.5, 13, 10, 4.8, 5.1, "roof"),
];

const trenchSolids: Solid[] = [
  // surface marker tower
  box(0, 0, 4, 4, -16, 1, "dark"),
  // sunken station on the seabed
  box(0, -14, 14, 12, -16.4, -15.6, "stone"),
  box(0, -20, 14, 0.6, -15.6, -11, "stone"),
  box(-7, -14, 0.6, 12, -15.6, -11, "stone"),
  box(7, -14, 0.6, 12, -15.6, -11, "stone"),
  box(-4.5, -8, 5, 0.6, -15.6, -11, "stone"),
  box(4.5, -8, 5, 0.6, -15.6, -11, "stone"),
  box(0, -18, 14, 4, -11, -10.4, "rust"),
  box(-14, 6, 2, 2, -16, -9, "dark"),
  box(13, 8, 2, 2, -16, -7, "dark"),
];

const harborSolids: Solid[] = [
  box(0, 0, 46, 46, -2, 0.8, "wood"),
  ...stairs(0, 24.4, -0.6, 8, -0.2, 0.8, "wood"),
  ...house(-15, 10, 0.8, 8, 7, "wood"),
  ...house(15, 10, 0.8, 8, 7, "wood"),
  ...house(-15, -6, 0.8, 8, 7, "white"),
  ...house(15, -6, 0.8, 8, 7, "white"),
  ...house(0, -16, 0.8, 14, 9, "red"),
];

export const CHAPTERS: Location[] = [
  {
    id: "ch1", chapter: 1, name: "Menara Suar Watu Layar", kind: "island", x: 90, z: -240, radius: 26, height: 5, seed: 11,
    intro: "Sebuah menara suar tua berdiri di atas karang. Lampunya sudah lama padam.",
    solids: [],
    pois: [
      { id: "c1note", x: 5, z: 9, kind: "note", label: "Catatan Penjaga Suar", text: "\"Hari ke-40 setelah Pasang Nusantara. Generator suar rusak. Kalau kau membaca ini: bawa besi rongsok dan plastik, hidupkan pemancarnya. Kami pergi mencari kapal Sri Samudra.\"" },
      { id: "c1loot", x: -8, z: 3, kind: "loot", label: "Peti Perkakas", text: "Lensa suar dan beberapa perkakas masih utuh.", give: { lens: 1, scrap: 5, plastic: 4, nail: 6 } },
      { id: "c1fix", x: 2.6, z: 0, kind: "device", label: "Pemancar Suar", text: "Lensa terpasang. Lampu suar menyala kembali dan pemancar mendengung!", need: { lens: 1, scrap: 4, plastic: 2 }, requires: ["c1note"] },
      { id: "c1blue", x: -3, z: -5, kind: "loot", label: "Lemari Cetak Biru", text: "Cetak biru Penerima Radio & Antena ditemukan. Riset di Meja Riset, lalu pasang di rakit.", blueprint: ["receiver"], requires: ["c1fix"] },
      { id: "c1cache", x: 10, z: -10, kind: "loot", label: "Peti Tersembunyi", text: "Bekal penjaga suar.", give: { coconut: 3, seed_cassava: 2, seed_greens: 2 }, optional: true },
    ],
    animals: [{ type: "ayam", x: 8, z: 4 }, { type: "burung", x: -6, z: -8 }, { type: "burung", x: 12, z: -4 }, { type: "ayam", x: -10, z: 6 }],
  },
  {
    id: "ch2", chapter: 2, name: "Kapal Sri Samudra", kind: "ship", x: -180, z: -520, radius: 22, height: 0, seed: 22,
    intro: "Kapal niaga raksasa miring di atas gosong karang. Naiklah lewat tangga buritan.",
    solids: shipSolids,
    pois: [
      { id: "c2log", x: -3, z: 5, y: 1.2, kind: "note", label: "Log Kapten", text: "\"Kode pintu mesin mengikuti urutan pelayaran kami: MATAHARI terbit, lalu OMBAK, ANGIN, dan terakhir BINTANG.\"", give: { logbook: 1 } },
      { id: "c2loot", x: 3, z: -2, y: 1.2, kind: "loot", label: "Loker Awak", text: "Sekring cadangan dan bahan logam.", give: { fuse: 1, scrap: 6, copper: 4, ingot: 2 } },
      {
        id: "c2door", x: 0, z: -7.4, y: 1.2, kind: "puzzle", label: "Panel Pintu Ruang Mesin", text: "Pintu ruang mesin terbuka dengan derit panjang.", requires: ["c2log"],
        puzzle: { prompt: "Tekan simbol sesuai urutan pelayaran.", symbols: ["🌊 Ombak", "⭐ Bintang", "☀️ Matahari", "🍃 Angin"], answer: [2, 0, 3, 1], hint: "Baca Log Kapten: matahari terbit dahulu." },
      },
      { id: "c2core", x: 0, z: -13, y: 1.2, kind: "device", label: "Panel Mesin Utama", text: "Daya pulih. Dokumen mesin menyebut stasiun riset di Rimba Raksamala. Cetak biru Selam Canggih diperoleh.", need: { fuse: 1 }, blueprint: ["advdive"], requires: ["c2door"] },
      { id: "c2food", x: -4, z: -14, y: 1.2, kind: "loot", label: "Gudang Dapur", text: "Resep Ikan Bakar Sambal Layar!", recipes: ["sambal_bakar"], give: { chili: 3, seed_chili: 3 }, optional: true },
    ],
    animals: [{ type: "burung", x: 4, z: 10 }],
  },
  {
    id: "ch3", chapter: 3, name: "Pulau Rimba Raksamala", kind: "island", x: -620, z: -640, radius: 55, height: 10, seed: 33,
    intro: "Hutan lebat menutupi pulau. Terdengar lengkingan kera dan dengus babi hutan.",
    solids: [...house(0, -10, 6.2, 7, 6, "white"), box(0, -10, 8, 7, 0, 6.2, "stone"), ...stairs(0, -0.8, -0.6, 3, 2.4, 6.2, "stone")],
    pois: [
      { id: "c3note", x: 8, z: 30, kind: "note", label: "Catatan Peneliti", text: "\"Tiga relay di hutan harus menyala sebelum stasiun bisa dibuka. Masing-masing butuh kunci relay dari pondok kami.\"" },
      { id: "c3key", x: -22, z: 14, kind: "loot", label: "Pondok Peneliti", text: "Tiga kunci relay.", give: { relaykey: 3, seed_banana: 2, seed_herb: 2 } },
      { id: "c3r1", x: 28, z: 8, kind: "device", label: "Relay Timur", text: "Relay timur aktif.", need: { relaykey: 1 }, requires: ["c3key"] },
      { id: "c3r2", x: -26, z: -18, kind: "device", label: "Relay Barat", text: "Relay barat aktif.", need: { relaykey: 1 }, requires: ["c3key"] },
      { id: "c3r3", x: 12, z: -34, kind: "device", label: "Relay Utara", text: "Relay utara aktif.", need: { relaykey: 1 }, requires: ["c3key"] },
      { id: "c3lab", x: 0, z: -11, y: 6.2, kind: "device", label: "Terminal Stasiun Riset", text: "Data riset: kenaikan air dimulai dari retakan palung. Cetak biru Pertanian Lanjutan diperoleh. Sebuah kampung apung menyiarkan sinyal darurat.", blueprint: ["advfarm"], requires: ["c3r1", "c3r2", "c3r3"] },
    ],
    animals: [
      { type: "babi", x: 18, z: 18 }, { type: "babi", x: -16, z: -28 }, { type: "babi", x: -28, z: 22 }, { type: "kera", x: -10, z: 22 }, { type: "kera", x: 24, z: -16 }, { type: "kera", x: 36, z: 10 },
      { type: "biawak", x: 30, z: -6 }, { type: "biawak", x: -34, z: -10 }, { type: "kambing", x: 4, z: 36 }, { type: "kancil", x: -30, z: 4 }, { type: "kancil", x: 20, z: -30 }, { type: "ayam", x: 14, z: 34 }, { type: "burung", x: -20, z: 30 },
    ],
  },
  {
    id: "ch4", chapter: 4, name: "Kampung Apung Layarwangi", kind: "village", x: -880, z: -260, radius: 34, height: 0, seed: 44,
    intro: "Rumah-rumah panggung terapung saling terikat. Penduduknya menyambut dengan hati-hati.",
    solids: villageSolids,
    pois: [
      { id: "c4elder", x: 0, z: -14, y: 0.6, kind: "npc", label: "Nek Sari (tetua)", text: "\"Dulu laut hanya setinggi mata kaki rumah kami. Dalam tiga malam, semuanya tenggelam. Anak muda, pompa air kami rusak. Kami haus.\"" },
      { id: "c4pak", x: -14, z: 0, y: 0.6, kind: "npc", label: "Pak Darma (tukang)", text: "\"Katup pompa hanyut. Aku simpan cadangannya, tapi aku lapar. Bawakan 2 ikan panggang, katupnya milikmu.\"", need: { grill_fish: 2 }, give: { pumppart: 1 }, requires: ["c4elder"], roam: 5 },
      { id: "c4kid", x: 14, z: 0, y: 0.6, kind: "npc", label: "Lintang (anak)", text: "\"Ayah bilang ada kota berkubah yang terapung, Nusa Cakrawala! Ini gambarnya. Kakak boleh ambil benihku juga.\"", give: { seed_yam: 3, seed_coconut: 1 }, optional: true, roam: 4 },
      { id: "c4pump", x: 4, z: 4, y: 0.6, kind: "device", label: "Pompa Distribusi Air", text: "Air bersih mengalir lagi! Warga bersorak dan memberimu cetak biru Sistem Air Otomatis serta petunjuk kota kubah.", need: { pumppart: 1, scrap: 4, rope: 3 }, blueprint: ["autowater"], recipes: ["sayur_lontar"], requires: ["c4pak"] },
      { id: "c4trade", x: 23, z: 2.4, y: 0.6, kind: "npc", label: "Bu Ratih (pedagang)", text: "\"Kambing dan ayam bisa dipelihara di rakitmu kalau kau punya kandang. Beri mereka daun.\"", give: { herbalmed: 2 }, optional: true, roam: 2 },
    ],
    animals: [{ type: "ayam", x: 3, z: -3 }, { type: "kambing", x: -4, z: 3 }],
  },
  {
    id: "ch5", chapter: 5, name: "Kota Kubah Nusa Cakrawala", kind: "city", x: -520, z: 180, radius: 36, height: 0, seed: 55,
    intro: "Kubah kaca retak menaungi atap-atap joglo bertingkat. Kota ini gelap dan sunyi.",
    solids: citySolids,
    pois: [
      { id: "c5cells", x: -12, z: 8, y: 0.8, kind: "loot", label: "Gudang Daya", text: "Sel daya kota.", give: { battery: 2, circuit: 2, ingot: 4, copper: 4 } },
      { id: "c5power", x: -2, z: 4, y: 0.8, kind: "device", label: "Generator Kubah", text: "Lampu kota menyala satu per satu!", need: { battery: 2 }, requires: ["c5cells"] },
      { id: "c5doc", x: -12, z: -10, y: 0.8, kind: "note", label: "Arsip Penduduk", text: "\"Urutan sandi pusat riset sama dengan susunan atap joglo kami: tiga tingkat, satu tingkat, lalu dua.\"", requires: ["c5power"] },
      {
        id: "c5puzzle", x: 12, z: -4.8, y: 0.8, kind: "puzzle", label: "Gerbang Pusat Riset", text: "Gerbang kaca bergeser terbuka.", requires: ["c5doc"],
        puzzle: { prompt: "Susun atap sesuai arsip.", symbols: ["Atap 1 tingkat", "Atap 2 tingkat", "Atap 3 tingkat"], answer: [2, 0, 1], hint: "Tiga, satu, dua." },
      },
      { id: "c5core", x: 12, z: -11, y: 0.8, kind: "device", label: "Inti Riset Cakrawala", text: "Cetak biru Radar, Konsol Navigasi, dan Mesin Besar diunduh. Sinyal lemah berasal dari Palung Karang Gantari — jauh di bawah air.", blueprint: ["radar", "largeengine"], give: { corekey: 1 }, requires: ["c5puzzle"] },
    ],
    animals: [{ type: "kera", x: 4, z: -12 }, { type: "kera", x: -16, z: 14 }, { type: "burung", x: 18, z: 10 }, { type: "burung", x: -8, z: -20 }],
  },
  {
    id: "ch6", chapter: 6, name: "Palung Karang Gantari", kind: "trench", x: 40, z: 420, radius: 24, height: 0, seed: 66,
    intro: "Hanya pucuk menara yang tersisa. Fasilitasnya tidur di dasar laut — siapkan alat selam.",
    solids: trenchSolids,
    pois: [
      { id: "c6buoy", x: 1.4, z: 1.4, y: 1, kind: "note", label: "Pelampung Rekaman", text: "\"Rekaman 7: fasilitas berada tepat di utara menara, kedalaman enam belas meter. Jangan menyelam tanpa masker dan tabung.\"" },
      { id: "c6log", x: -4, z: -16, y: -15.6, kind: "note", label: "Catatan Riset Tenggelam", text: "\"Bor energi kami membuka retakan di palung. Panasnya mengubah arus dan melelehkan cadangan es lebih cepat dari perkiraan...\"", requires: ["c6buoy"] },
      { id: "c6crystal", x: 4, z: -17, y: -15.6, kind: "loot", label: "Brankas Kristal", text: "Kristal Gantari — komponen penstabil yang dicari observatorium Arunika.", give: { crystal: 1, ingot: 3 }, requires: ["c6log"] },
      { id: "c6chest", x: 16, z: -6, y: -16, kind: "loot", label: "Peti Harta Palung", text: "Harta karun lama.", give: { circuit: 2, ingot: 4, sharktooth: 2 }, optional: true },
    ],
    animals: [],
  },
  {
    id: "ch7", chapter: 7, name: "Pulau Arunika", kind: "volcano", x: 640, z: 260, radius: 60, height: 24, seed: 77,
    intro: "Batu vulkanik hitam, pinus pegunungan, dan kabut dingin. Observatorium ada di punggung gunung.",
    solids: [],
    pois: [
      { id: "c7note", x: 6, z: 42, kind: "note", label: "Papan Pendaki", text: "\"Kubah observatorium membaca rasi: LAYAR, PARI, lalu WALUKU. Energi panas bumi di lereng barat harus dinyalakan dulu.\"" },
      { id: "c7energy", x: -30, z: 6, kind: "device", label: "Turbin Panas Bumi", text: "Turbin berputar. Observatorium mendapat daya.", need: { crystal: 1 }, requires: ["c7note"] },
      {
        id: "c7stars", x: 14, z: -6, kind: "puzzle", label: "Teleskop Observatorium", text: "Rasi selaras. Peta bintang menunjuk tepat ke satu titik: Nusa Harapan.", requires: ["c7energy"],
        puzzle: { prompt: "Arahkan teleskop ke rasi sesuai urutan.", symbols: ["✦ Waluku", "✧ Pari", "✶ Lumbung", "✵ Layar"], answer: [3, 1, 0], hint: "Layar, Pari, Waluku." },
      },
      { id: "c7hist", x: 0, z: -12, kind: "note", label: "Sejarah Pasang", text: "\"Pasang Nusantara bukan murka laut. Ia buatan tangan kita: bor Gantari. Kristal penstabil bisa menutup retakan — bawa pengetahuan ini ke Nusa Harapan.\"", give: { starplate: 1 }, requires: ["c7stars"] },
    ],
    animals: [{ type: "biawak", x: 20, z: 24 }, { type: "biawak", x: -14, z: -26 }, { type: "kambing", x: -20, z: 30 }, { type: "babi", x: -24, z: -20 }, { type: "babi", x: 28, z: -14 }, { type: "kancil", x: 30, z: 10 }, { type: "burung", x: 0, z: 30 }, { type: "burung", x: -30, z: 14 }],
  },
  {
    id: "ch8", chapter: 8, name: "Nusa Harapan", kind: "harbor", x: 1000, z: -320, radius: 42, height: 0, seed: 88,
    intro: "Bendera berkibar, anak-anak berlarian di dermaga. Kau berhasil sampai.",
    solids: harborSolids,
    pois: [
      { id: "c8greet", x: 0, z: 16, y: 0.8, kind: "npc", label: "Penjaga Dermaga", text: "\"Selamat datang di Nusa Harapan! Temui Ibu Kirana di balai merah. Lihat-lihat dulu pasar dan klinik kami.\"", roam: 6 },
      { id: "c8market", x: -15, z: 10, y: 0.8, kind: "loot", label: "Pasar Terapung", text: "Warga berbagi bekal dan resep Bubur Nusa Harapan.", recipes: ["bubur_nusa"], give: { getuk: 3, coconut: 4 } },
      { id: "c8clinic", x: 15, z: -6, y: 0.8, kind: "device", label: "Bengkel Penstabil", text: "Penstabil dirakit dari lempeng bintang.", need: { starplate: 1, ingot: 4, circuit: 1 }, give: { seedvault: 1 }, requires: ["c8greet"] },
      { id: "c8leader", x: 0, z: -17, y: 0.8, kind: "npc", label: "Ibu Kirana (pemimpin)", text: "\"Kau membawa arsip itu... Kami akan menutup retakan Gantari bersama. Laut takkan surut sehari semalam, tapi anak cucu kita akan melihat daratan lagi.\"", need: { seedvault: 1 }, requires: ["c8clinic", "c8market"] },
    ],
    animals: [{ type: "ayam", x: -6, z: 4 }, { type: "ayam", x: 10, z: -4 }, { type: "kambing", x: 6, z: 2 }, { type: "burung", x: -14, z: 12 }],
  },
];

/** Receiver codes that reveal chapter N+1 (chapter 1 comes from the opening note). */
export const CODES: Record<number, string> = { 2: "2047", 3: "3915", 4: "4482", 5: "5120", 6: "6633", 7: "7254", 8: "8008" };

export const OPENING_NOTE =
  "\"Jika kau terbangun di atas rakit ini, jangan menyerah. Ada jaringan radio para penyintas. Mulailah dari Menara Suar Watu Layar — sudah kutandai di petamu. Ujungnya adalah Nusa Harapan. — R.\"";

export const ENDING =
  "Dari balai merah Nusa Harapan, radio menyiarkan namamu ke seluruh kepulauan. Kebenaran tentang Pasang Nusantara kini diketahui: bencana itu lahir dari tangan manusia, dan tangan manusia pula yang akan memperbaikinya. Rakitmu masih terikat di dermaga. Laut masih luas. Berlayarlah sesukamu.";
