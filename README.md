# FYYRAFT — Survive the Lost Archipelago

Game survival-crafting 3D di browser (Next.js + Three.js + PostgreSQL). Semua model, tekstur, suara, dan musik dibuat secara prosedural.

## Main LAN (maks. 5 pemain)
1. Di komputer host: isi `DATABASE_URL` di `.env` (salin dari `.env.example`), lalu `npm install`, `npx drizzle-kit push`, `npm run build`, `npm start`.
   `DATABASE_URL` hanya wajib untuk simpanan di PostgreSQL. Tanpa itu build tetap jalan dan game solo tetap menyimpan ke `localStorage` browser (endpoint `/api/save` membalas 503, UI menampilkan "Tersimpan di browser saja").
2. Host membuka `http://localhost:3000` → Multiplayer → Host.
3. Teman di Wi-Fi yang sama membuka `http://IP-HOST:3000` (IP tampil di lobby) → Multiplayer → masukkan kode room.
4. Buka port 3000 di firewall komputer host bila perlu. Tab host harus tetap terbuka: dunia disimulasikan di sana.

### Voice chat
Browser hanya mengizinkan mikrofon di HTTPS atau localhost. Untuk voice di LAN jalankan `npm run dev -- --experimental-https -H 0.0.0.0`
(terima peringatan sertifikat) atau letakkan server di belakang proxy HTTPS. Teks chat bekerja di HTTP biasa.

## Kontrol
WASD gerak · Shift lari · Spasi lompat/naik · Ctrl menyelam · E interaksi · Q hook · 1–0 hotbar · F pakai · Tab tas · B bangun · R putar ·
X tingkat bangun · M peta · J jurnal · C karakter · T chat · V bicara · Esc jeda. Tombol bisa diubah di Pengaturan. Layar sentuh: joystick + tombol.

## Arsitektur
- `src/game/sim.ts` — simulasi otoritatif (dijalankan host / pemain solo)
- `src/game/physics.ts`, `controller.ts` — gerak, input, loop
- `src/game/render/` — renderer Three.js
- `src/app/api/room` — relay room (SSE + POST, disimpan di memori satu proses server)
- `src/app/api/save` — simpanan + cadangan di PostgreSQL (juga disalin ke localStorage)

## Uji
- `npm test` — menjalankan kedua tes di bawah (`tsx scripts/playtest.ts && tsx scripts/reach.ts`)
- `npx tsx scripts/playtest.ts` — survival, hiu, dan 8 bab sampai ending (bahan diberikan oleh tes)
- `npx tsx scripts/reach.ts` — semua objek cerita bisa dicapai dengan fisika gerak asli
- `npm run typecheck` / `npm run lint` — pemeriksaan tipe TypeScript & ESLint

## Update terbaru
- Kamera FPS/TPS (tombol 🎥 di kanan atas / tombol `Y`), hook pulang otomatis begitu menyentuh air.
- Karakter memakai model GLB dari Drive (`public/models/man.glb`, `woman.glb`): pria oleh Shela_girl (Sketchfab Standard), wanita "Karakter Perempuan" oleh garfacali (CC-BY-4.0) — mohon kredit bila dipakai ulang.
- Opening: pesawat terbakar → jatuh → layar hitam → bangun di rakit.
- Crafting diperluas (jangkar kini Tier 1 + Winch, Dekorasi Rakit, hamok, meja jahit, sumur, tong, dan ±15 dekorasi), jangkar bisa diturunkan/diangkat dengan E, kompas strip di atas layar, pulau kecil punya habitat satwa unik, dan target interaksi memakai ring kilau (bukan penanda kuning).
