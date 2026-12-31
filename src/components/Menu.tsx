"use client";
import { useEffect, useState } from "react";
import { CHAR_COLORS } from "@/game/data";
import type { Game } from "@/game/controller";
import { Settings, Window } from "./Panels";

type Sub = null | "multi" | "char" | "settings" | "help" | "exit";

function CharPicker({ game }: { game: Game }) {
  return (
    <div className="space-y-2">
      <input className="field w-full" maxLength={16} value={game.profile.name} placeholder="Nama" onChange={(e) => { game.profile.name = e.target.value; game.saveSettings(); }} />
      <div className="flex gap-2">
        {CHAR_COLORS.map((c, i) => (
          <button key={c.name} className={`card flex flex-1 flex-col items-center !p-2 ${game.profile.char === i ? "ring-2 ring-[#ffe08a]" : ""}`} onClick={() => { game.profile.char = i; game.saveSettings(); }}>
            <span className="h-7 w-7 rounded-full border-4" style={{ background: c.skin, borderColor: c.hair }} />
            <span className="h-6 w-9 rounded-t-lg" style={{ background: c.shirt }} />
            <span className="text-xs">{c.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Lobby({ game }: { game: Game }) {
  const room = game.net?.room;
  const [ips, setIps] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/lan").then((r) => r.json()).then((d) => setIps(d.ips ?? [])).catch(() => {});
  }, []);
  if (!room) return null;
  const me = room.members.find((m) => m.id === game.me);
  const host = game.net!.isHost;
  const port = typeof location !== "undefined" && location.port ? `:${location.port}` : "";
  return (
    <Window title="Lobby — Berlayar Bersama" onClose={() => game.leave()}>
      <div className="space-y-2">
        <div className="card text-center">
          <div className="text-xs opacity-70">KODE ROOM</div>
          <div className="display text-4xl tracking-[0.3em]">{room.code}</div>
          <div className="mt-1 text-xs">
            Teman membuka: <b>{location.hostname === "localhost" && ips.length ? ips.map((ip) => `http://${ip}${port}`).join("  atau  ") : location.origin}</b>
          </div>
          {ips.length > 0 && <div className="text-xs opacity-60">IP LAN server: {ips.join(", ")} {port && `· port ${location.port}`}</div>}
        </div>
        {Array.from({ length: 5 }, (_, i) => room.members[i]).map((m, i) => (
          <div key={i} className="card flex justify-between !py-1 text-sm">
            {m ? (
              <>
                <span><span className="mr-2 inline-block h-3 w-3 rounded-full" style={{ background: CHAR_COLORS[m.char].shirt }} />{m.name} {m.id === room.hostId && "👑"}</span>
                <span>{!m.online ? "terputus" : m.ready ? "✅ siap" : "⏳ belum siap"}</span>
              </>
            ) : <span className="opacity-40">Slot kosong</span>}
          </div>
        ))}
        {!host && <button className="btn w-full" onClick={() => void game.net!.ready(!me?.ready).catch((e) => game.push(e.message))}>{me?.ready ? "Batal siap" : "Saya siap"}</button>}
        {host && <button className="btn go w-full" disabled={room.members.some((m) => !m.ready)} onClick={() => void game.net!.start().catch((e) => { game.error = e.message; game.notify(); })}>Mulai permainan</button>}
        <button className="btn w-full" onClick={() => game.leave()}>Keluar room</button>
      </div>
    </Window>
  );
}

export default function Menu({ game }: { game: Game }) {
  const [sub, setSub] = useState<Sub>(null);
  const [code, setCode] = useState("");
  if (game.phase === "lobby") return <Lobby game={game} />;
  const items: [string, () => void][] = [
    ["Dunia Baru", () => game.newGame()],
    ["Lanjutkan", () => void game.continueGame()],
    ["Multiplayer", () => setSub("multi")],
    ["Karakter", () => setSub("char")],
    ["Pengaturan", () => setSub("settings")],
    ["Cara Bermain", () => setSub("help")],
    ["Keluar", () => { setSub("exit"); window.close(); }],
  ];
  return (
    <div className="menu absolute inset-0">
      <div className="flex h-full flex-col justify-center gap-1 px-[6vw] py-4">
        <div className="logo">
          <svg viewBox="0 0 220 60" className="w-56 max-w-[60vw]" fill="#f7edd2">
            <path d="M10 48q12-6 24 0t24 0 24 0 24 0 24 0 24 0 24 0 24 0 18 0v5q-12-6-24 0t-24 0-24 0-24 0-24 0-24 0-24 0-24 0-18 0z" />
            <path d="M40 44h140v-4H40zM70 40l22-28 24 28h-6L92 20 77 40zM125 40V4q22 8 20 32h-16v4zM55 22a6 6 0 1 1 .1 0zm-8 18q0-18 10-15l12 9v6z" />
          </svg>
          <h1>FYYRAFT</h1>
          <p>SURVIVE THE LOST ARCHIPELAGO</p>
        </div>
        <nav className="mt-3 flex flex-col items-start">
          {items.map(([label, fn]) => <button key={label} className="menu-item" onClick={fn}>{label}</button>)}
        </nav>
        {game.error && <p className="mt-2 max-w-sm rounded bg-black/55 p-2 text-sm text-amber-200">{game.error}</p>}
      </div>

      {sub === "multi" && (
        <Window title="Multiplayer LAN (maks. 5)" onClose={() => setSub(null)}>
          <div className="space-y-3">
            <CharPicker game={game} />
            <div className="flex gap-2">
              <button className="btn go flex-1" onClick={() => void game.openRoom("create")}>Host: dunia baru</button>
              <button className="btn flex-1" onClick={() => void game.openRoom("create", undefined, true)}>Host: lanjutkan simpanan</button>
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void game.openRoom("join", code); }}>
              <input className="field flex-1 uppercase tracking-widest" placeholder="Kode room" maxLength={5} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
              <button className="btn go" disabled={code.length !== 5}>Gabung</button>
            </form>
            {game.error && <p className="text-sm text-amber-300">{game.error}</p>}
            <p className="text-xs opacity-75">Jalankan server di komputer host, lalu teman di Wi-Fi yang sama membuka alamat IP host dan memasukkan kode. Gunakan nama yang berbeda untuk tiap pemain.</p>
          </div>
        </Window>
      )}
      {sub === "char" && <Window title="Karakter" onClose={() => setSub(null)}><CharPicker game={game} /></Window>}
      {sub === "settings" && <Window title="Pengaturan" onClose={() => setSub(null)}><Settings game={game} /><button className="btn mt-3" onClick={() => void game.continueGame(true)}>Muat simpanan cadangan</button></Window>}
      {sub === "help" && (
        <Window title="Cara Bermain" onClose={() => setSub(null)}>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Baca catatan di botol untuk menandai tujuan pertama.</li>
            <li>Tangkap kayu, plastik, dan daun dengan hook: tahan, lepas, lalu tahan lagi untuk menarik.</li>
            <li>Buat Palu (4 kayu, 2 tali; tali dari 2 daun), perluas rakit, bangun Penyuling dan Panggangan.</li>
            <li>Buat Tombak untuk mengusir hiu. Buat Meja Riset untuk membuka Layar, Kemudi, Jangkar.</li>
            <li>Berlayar, jelajahi, selesaikan objek bertanda ◆ kuning, lalu masukkan kode di Penerima Radio.</li>
          </ol>
          <p className="mt-2 text-sm">Keyboard: WASD gerak · Shift lari · Spasi lompat/naik · Ctrl menyelam · E interaksi · Q hook · Tab tas · B bangun · R putar · X tingkat · M peta · J jurnal · C karakter · T chat · V bicara · Esc jeda.</p>
          <p className="mt-1 text-sm">Sentuh: joystick kiri, geser layar untuk melihat, tombol di kanan.</p>
        </Window>
      )}
      {sub === "exit" && <Window title="Keluar" onClose={() => setSub(null)}><p className="text-sm">Progres tersimpan otomatis. Tutup tab browser untuk keluar.</p></Window>}
    </div>
  );
}
