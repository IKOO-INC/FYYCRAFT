"use client";
import { useState } from "react";
import { BUILDS, ITEMS } from "@/game/data";
import type { Game } from "@/game/controller";
import { target } from "@/game/sim";
import Icon, { ItemIcon } from "./Icon";

const drop = "M16 3s9 11 9 17a9 9 0 0 1-18 0c0-6 9-17 9-17z";
const drum = "M20 4a8 8 0 0 1 8 8c0 6-7 10-12 9l-4 4a3 3 0 1 1-3 3 3 3 0 1 1-2-5 3 3 0 0 1 4-2l1-4c-1-6 2-13 8-13z";
const heart = "M16 28C6 21 3 16 3 11a6.500 6.500 0 0 1 13-2 6.500 6.500 0 0 1 13 2c0 5-3 10-13 17z";

function Bar({ icon, value, color }: { icon: string; value: number; color: string }) {
  return (
    <div className="bar">
      <span className="bar-icon">
        <svg viewBox="0 0 32 32" width="70%" height="70%"><path d={icon} fill="#5a3718" /></svg>
      </span>
      <span className="bar-track">
        <span className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
        <i />
      </span>
    </div>
  );
}

export function Hotbar({ game }: { game: Game }) {
  const p = game.player!;
  return (
    <div className="hotbar">
      {p.hot.map((id, i) => {
        const max = id ? ITEMS[id]?.durability : undefined;
        return (
          <button key={i} className={`slot ${p.sel === i ? "sel" : ""}`} onClick={() => game.selectSlot(i)} title={id ? ITEMS[id].name : `Slot ${i + 1}`}>
            {id && <ItemIcon id={id} />}
            {id && ITEMS[id].stack !== 1 && <b className="qty">{p.inv[id] ?? 0}</b>}
            {id && max && max < 999 && (
              <span className="dur"><span style={{ width: `${(100 * (p.dur[id] ?? max)) / max}%` }} /></span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const TUTORIAL: [string, string, string][] = [
  ["move", "Bergerak: WASD + mouse", "Bergerak: joystick kiri, geser layar"],
  ["note", "Baca catatan di botol (slot 3, klik)", "Pilih catatan di slot 3, tekan PAKAI"],
  ["hook", "Tangkap sampah dengan hook (tahan klik, lepas, tahan lagi)", "Hook: tahan PAKAI, lepas, tahan untuk tarik"],
  ["craft", "Buat Palu Bangun (Tab → Alat)", "Buat Palu (TAS → Alat)"],
  ["build", "Perluas rakit (pegang palu, klik)", "Perluas rakit (pegang palu, PAKAI)"],
  ["inventory", "Buka inventaris (Tab)", "Buka inventaris (TAS)"],
];

export default function Hud({ game }: { game: Game }) {
  const p = game.player;
  const [chatOpen] = useState(true);
  const [chatSeen, setChatSeen] = useState({ n: 0, at: 0 });
  if (!p) return null;
  const w = game.world;
  const b = game.position;
  const wx = w.rx + b.x, wz = w.rz + b.z;
  const t = target(w);
  const goal = game.waypoint ?? (t ? { x: t.x, z: t.z, name: t.name } : null);
  const bearing = goal ? Math.atan2(goal.x - wx, goal.z - wz) : 0;
  const rel = Math.atan2(Math.sin(bearing - (game.yaw + Math.PI)), Math.cos(bearing - (game.yaw + Math.PI)));
  const tutorial = TUTORIAL.filter(([k]) => !game.tutorial[k]);
  // Kompas atas: arah hadap dari yaw kamera (bearing = yaw+π, sama seperti panah quest)
  const headingDeg = (((game.yaw + Math.PI) * (180 / Math.PI)) % 360 + 360) % 360;
  const goalRelDeg = goal ? rel * (180 / Math.PI) : null;
  const CARD: Record<number, string> = { 0: "U", 45: "TL", 90: "T", 135: "TG", 180: "S", 225: "BD", 270: "B", 315: "BL" };
  const last = w.chat.at(-1);
  // Pola "adjust state during render" (didukung resmi React): catat chat
  // terbaru saat render, React langsung me-render ulang sebelum commit.
  if (last && last.n !== chatSeen.n) setChatSeen({ n: last.n, at: w.time });
  const showChat = chatOpen && w.time - chatSeen.at < 12;
  const under = b.swimming && b.y < -0.47;

  if (game.cine > 0) {
    // caption mengikuti fase opening pesawat (14 dtk): terbakar → jatuh → hitam → bangun
    const cap =
      game.cine > 10.5 ? "“Penumpang sekalian, kita mengalami gangguan mesin… PEGANGAN!” Asap memenuhi kabin, api menjilat dinding pesawat."
      : game.cine > 8.5 ? "Pesawat terbelah di udara — kau terlempar keluar, jatuh menuju laut…"
      : game.cine > 5.5 ? ""
      : game.cine > 3.5 ? "…gelap. Ombak membawamu pergi."
      : "Matahari menyengat. Kayu rakit berderit di bawah punggungmu. Bertahanlah.";
    return (
      <div className="pointer-events-none absolute inset-0">
        <div className="cine-bar top-0" />
        <div className="cine-bar bottom-0 flex flex-col items-center justify-center gap-1">
          {cap && <p className="display text-lg text-[#f3e2bd] sm:text-2xl">{cap}</p>}
          <button className="pointer-events-auto text-xs text-white/70 underline" onClick={() => (game.cine = 0.01)}>Lewati (Spasi)</button>
        </div>
      </div>
    );
  }

  return (
    <div className={`hud pointer-events-none absolute inset-0 ${game.touch ? "is-touch" : ""}`}>
      {p.hurt > 0 && <div key={p.hurt} className="hurt" />}
      {under && <div className="underwater" />}
      {!game.panel && (
        <div className="crosshair">
          <span />
          {game.charge > 0 && <div className="charge"><div style={{ width: `${game.charge * 100}%` }} /></div>}
        </div>
      )}
      {game.target && !game.panel && (
        <div className="prompt"><kbd>{game.touch ? "AKSI" : "E"}</kbd> {game.target.label}</div>
      )}
      <div className="hint">
        {game.hint}
        {game.preview && <Cost game={game} />}
      </div>

      <div className="vitals">
        {(under || p.oxygen < game.maxOxygen() - 1) && <Bar icon="M16 5a11 11 0 1 0 .1 0zm-3 6a4 4 0 1 1-.1 0z" value={(p.oxygen / game.maxOxygen()) * 100} color="#7fd4f2" />}
        {p.stamina < 99 && <div className="stamina"><span style={{ width: `${p.stamina}%` }} /></div>}
        <Bar icon={drop} value={p.thirst} color="#d9bb7a" />
        <Bar icon={drum} value={p.hunger} color="#d9bb7a" />
        <Bar icon={heart} value={p.hp} color="#b04a35" />
      </div>

      <div className="pointer-events-auto absolute bottom-2 left-1/2 -translate-x-1/2">
        <Hotbar game={game} />
      </div>

      <div className="compass" aria-label="Kompas">
        <div className="compass-strip">
          {Array.from({ length: 25 }, (_, i) => {
            const relDeg = -75 + i * 6.25;
            const abs = ((headingDeg + relDeg) % 360 + 360) % 360;
            const rounded = (Math.round(abs / 15) * 15) % 360;
            const major = Math.round(abs) % 45 === 0;
            return (
              <span key={i} className={`compass-tick ${major ? "major" : ""}`} style={{ left: `${50 + (relDeg / 150) * 100}%` }}>
                {major ? CARD[rounded] ?? `${rounded}°` : ""}
              </span>
            );
          })}
          {goalRelDeg !== null && Math.abs(goalRelDeg) <= 75 && (
            <span className="compass-goal" style={{ left: `${50 + (goalRelDeg / 150) * 100}%` }} title={goal?.name}>◆</span>
          )}
        </div>
        <div className="compass-needle" />
        <div className="compass-deg">{Math.round(headingDeg)}°</div>
      </div>

      <div className="topright">
        <button className="chip pointer-events-auto" onClick={() => game.toggleViewMode()} title="Ganti kamera FPS/TPS (Y)">
          🎥 {game.viewMode === "tps" ? "TPS" : "FPS"} · {Math.round(wx)}, {Math.round(wz)} · {Math.hypot(w.vx, w.vz).toFixed(1)} m/dtk {w.anchored ? "⚓" : ""} · {w.clock > 0.25 && w.clock < 0.75 ? "☀" : "☾"}{w.weather === "rain" ? " 🌧" : w.weather === "storm" ? " ⛈" : ""}
        </button>
        <div className="chip quest">
          {w.ending ? "Cerita tamat · mode bebas" : t ? `Bab ${w.unlocked}: ${t.name}` : "Baca catatan di botolmu"}
          {goal && (
            <span className="flex items-center justify-end gap-1">
              <span className="inline-block" style={{ transform: `rotate(${-rel}rad)` }}>▲</span> {Math.round(Math.hypot(goal.x - wx, goal.z - wz))} m
            </span>
          )}
        </div>
      </div>

      {tutorial.length > 0 && (
        <div className="tutorial">
          <div className="display text-sm text-[#ffe9b8]">Panduan awal</div>
          {tutorial.slice(0, 3).map(([k, a, c]) => <div key={k}>○ {game.touch ? c : a}</div>)}
          <button className="pointer-events-auto underline opacity-70" onClick={() => TUTORIAL.forEach(([k]) => (game.tutorial[k] = true))}>sembunyikan</button>
        </div>
      )}

      <div className="toasts">
        {game.toasts.map((t) => <div key={t.id} className="toast">{t.text}</div>)}
      </div>

      {showChat && <div className="chatlog">{w.chat.slice(-5).map((c) => <div key={c.n}><b>{c.from}:</b> {c.text}</div>)}</div>}

      {game.net && (
        <div className="netinfo">
          {Object.values(w.players).filter((o) => o.online).map((o) => <span key={o.id}>● {o.name} {Math.round(o.hp)}♥</span>)}
          {game.net.status === "reconnecting" && <span className="text-amber-300">Menyambung ulang…</span>}
          {game.voice && (game.voice.talking || game.voice.open) && <span className="text-lime-300">🎙 bicara</span>}
        </div>
      )}
      {game.waiting && <div className="absolute inset-0 grid place-items-center bg-black/50 text-[#f3e2bd]">Menunggu dunia dari host…</div>}
    </div>
  );
}

function Cost({ game }: { game: Game }) {
  const def = BUILDS[game.preview!.type];
  const p = game.player!;
  return (
    <div className="mt-1 flex justify-center gap-1">
      {Object.entries(def.cost).map(([k, v]) => (
        <span key={k} className={`cost ${(p.inv[k] ?? 0) >= v ? "" : "lack"}`}>
          <ItemIcon id={k} size={22} />
          {p.inv[k] ?? 0}/{v}
        </span>
      ))}
      <span className="cost"><Icon name={def.icon} color={def.color} size={22} />{def.name}</span>
    </div>
  );
}
