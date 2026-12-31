"use client";
import { useState, type ReactNode } from "react";
import { BUILD_LIST, CHAR_COLORS, DISHES, ITEMS, RECIPES, TECHS, itemName, type BuildCat, type Inv, type ItemCat, type Recipe } from "@/game/data";
import { KEY_LABELS, type Game } from "@/game/controller";
import { CHAPTERS, CODES } from "@/game/story";
import { nearbyLocations } from "@/game/terrain";
import { findPoi, target } from "@/game/sim";
import Icon, { ItemIcon } from "./Icon";
import { Hotbar } from "./Hud";

export function Window({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/35 p-2" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`wood-panel flex max-h-[94dvh] w-full flex-col ${wide ? "max-w-4xl" : "max-w-lg"}`}>
        <div className="flex items-center justify-between border-b border-[#f3e2bd33] px-3 py-2">
          <h2 className="display text-xl text-[#f7e7c3]">{title}</h2>
          <button className="btn !px-3" onClick={onClose}>✕</button>
        </div>
        <div className="overflow-y-auto p-3">{children}</div>
      </div>
    </div>
  );
}

const Cost = ({ cost, inv }: { cost: Inv; inv: Inv }) => (
  <div className="flex flex-wrap gap-1">
    {Object.entries(cost).map(([k, v]) => (
      <span key={k} className={`cost ${(inv[k] ?? 0) >= v ? "" : "lack"}`} title={itemName(k)}>
        <ItemIcon id={k} size={20} /> {itemName(k)} {inv[k] ?? 0}/{v}
      </span>
    ))}
  </div>
);

function Slot({ id, qty, active, onClick }: { id: string; qty: number; active?: boolean; onClick: () => void }) {
  return (
    <button className={`slot ${active ? "sel" : ""}`} onClick={onClick} title={itemName(id)}>
      <ItemIcon id={id} />
      <b className="qty">{qty}</b>
    </button>
  );
}

const CATS: [Recipe["cat"], string, string][] = [["Alat", "hammer", "#c9a35c"], ["Senjata", "spear", "#aab4bd"], ["Material", "rope", "#c9a35c"], ["Selam", "mask", "#3bb6c4"], ["Lainnya", "flask", "#9bd14b"]];
const TABS: [string, ItemCat[]][] = [["Semua", []], ["Bahan", ["material"]], ["Alat", ["tool"]], ["Makanan", ["food", "seed"]], ["Perlengkapan", ["equipment"]], ["Misi", ["quest"]]];

function Inventory({ game }: { game: Game }) {
  const p = game.player!;
  const w = game.world;
  const [cat, setCat] = useState<Recipe["cat"]>("Alat");
  const [rid, setRid] = useState("hammer");
  const [tab, setTab] = useState(0);
  const [item, setItem] = useState<string | null>(null);
  const list = RECIPES.filter((r) => r.cat === cat && (!r.tech || w.techs.includes(r.tech)));
  const recipe = list.find((r) => r.id === rid) ?? list[0];
  const all: Inv = { ...p.inv, ...w.quest };
  const shown = Object.entries(all).filter(([k]) => !TABS[tab][1].length || TABS[tab][1].includes(ITEMS[k].cat));
  const sel = item && all[item] ? item : null;
  const friends = Object.values(w.players).filter((o) => o.online && o.id !== p.id);

  return (
    <div className="grid gap-3 md:grid-cols-[1.1fr_1fr]">
      <section>
        <h3 className="sub">Crafting</h3>
        <div className="mb-2 flex gap-1">
          {CATS.map(([c, icon, color]) => (
            <button key={c} className={`slot ${cat === c ? "sel" : ""}`} onClick={() => setCat(c)} title={c}><Icon name={icon} color={color} size="75%" /></button>
          ))}
        </div>
        <div className="mb-2 flex flex-wrap gap-1">
          {list.map((r) => (
            <button key={r.id} className={`slot ${recipe?.id === r.id ? "sel" : ""}`} onClick={() => setRid(r.id)} title={itemName(r.out)}><ItemIcon id={r.out} /></button>
          ))}
        </div>
        {recipe && (
          <div className="card">
            <div className="display text-lg">{itemName(recipe.out)} {recipe.qty > 1 && `×${recipe.qty}`}</div>
            <p className="mb-2 text-xs opacity-80">{ITEMS[recipe.out].desc}</p>
            <Cost cost={recipe.cost} inv={p.inv} />
            <button className="btn go mt-2" onClick={() => game.act({ a: "craft", id: recipe.id })}>BUAT</button>
          </div>
        )}
        <p className="mt-2 text-xs opacity-70">Resep lain terbuka lewat Meja Riset.</p>
      </section>
      <section>
        <h3 className="sub">Inventaris</h3>
        <div className="mb-2 flex flex-wrap gap-1">
          {TABS.map(([n], i) => <button key={n} className={`btn !text-xs ${tab === i ? "go" : ""}`} onClick={() => setTab(i)}>{n}</button>)}
        </div>
        <div className="grid grid-cols-6 gap-1">
          {shown.map(([k, v]) => <Slot key={k} id={k} qty={v} active={sel === k} onClick={() => setItem(k)} />)}
          {Array.from({ length: Math.max(0, 18 - shown.length) }, (_, i) => <div key={i} className="slot empty" />)}
        </div>
        {sel && (
          <div className="card mt-2">
            <div className="display">{itemName(sel)}</div>
            <p className="text-xs opacity-80">
              {ITEMS[sel].desc} {ITEMS[sel].hunger ? `Lapar ${ITEMS[sel].hunger! > 0 ? "+" : ""}${ITEMS[sel].hunger} ` : ""}{ITEMS[sel].thirst ? `Haus ${ITEMS[sel].thirst! > 0 ? "+" : ""}${ITEMS[sel].thirst} ` : ""}{ITEMS[sel].health ? `HP ${ITEMS[sel].health! > 0 ? "+" : ""}${ITEMS[sel].health}` : ""}
            </p>
            {p.inv[sel] && (
              <div className="mt-2 flex flex-wrap gap-1">
                {(ITEMS[sel].cat === "food" || ITEMS[sel].health || sel === "note" || sel === "repellent") && <button className="btn go" onClick={() => { game.act({ a: "use", item: sel }); if (sel === "note") { game.tutorial.note = true; game.open(null); } }}>Pakai</button>}
                <button className="btn" onClick={() => game.act({ a: "hotbar", slot: p.sel, item: sel })}>Taruh di slot {p.sel + 1}</button>
                {friends.map((o) => (
                  <button key={o.id} className={`btn ${game.panelArg === o.id ? "go" : ""}`} onClick={() => game.act({ a: "give", to: o.id, item: sel, qty: ITEMS[sel].cat === "material" ? 5 : 1 })}>Beri {o.name}</button>
                ))}
              </div>
            )}
          </div>
        )}
        <h3 className="sub mt-3">Hotbar</h3>
        <div className="overflow-x-auto"><Hotbar game={game} /></div>
      </section>
    </div>
  );
}

function Build({ game }: { game: Game }) {
  const [cat, setCat] = useState<BuildCat>("Fondasi");
  const p = game.player!;
  const choose = (id: string | null) => {
    game.demolish = id === null;
    if (id) game.buildType = id;
    game.open(null);
  };
  return (
    <>
      <div className="mb-2 flex flex-wrap gap-1">
        {(["Fondasi", "Struktur", "Fasilitas", "Navigasi", "Dekorasi"] as BuildCat[]).map((c) => <button key={c} className={`btn ${cat === c ? "go" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
        <button className="btn !bg-[#8e3527]" onClick={() => choose(null)}>🔨 Bongkar / pindah</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
        {BUILD_LIST.filter((b) => b.cat === cat).map((b) => {
          const locked = b.tech && !game.world.techs.includes(b.tech);
          return (
            <button key={b.id} disabled={!!locked} className={`card text-left ${game.buildType === b.id && !game.demolish ? "ring-2 ring-[#ffe08a]" : ""} disabled:opacity-45`} onClick={() => choose(b.id)}>
              <div className="flex items-center gap-2"><Icon name={b.icon} color={b.color} size={28} /><span className="display leading-tight">{b.name}</span></div>
              {locked ? <div className="text-xs">🔒 Riset: {TECHS.find((t) => t.id === b.tech)?.name}</div> : <div className="mt-1"><Cost cost={b.cost} inv={p.inv} /></div>}
            </button>
          );
        })}
      </div>
    </>
  );
}

function Research({ game }: { game: Game }) {
  const p = game.player!;
  const w = game.world;
  return (
    <div className="space-y-3">
      {[1, 2, 3, 4, 5].map((tier) => (
        <div key={tier}>
          <h3 className="sub">Tier {tier} — {["Bertahan", "Ekspansi", "Industri", "Navigasi", "Lanjutan"][tier - 1]}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {TECHS.filter((t) => t.tier === tier).map((t) => {
              const done = w.techs.includes(t.id);
              const locked = t.blueprint && !w.blueprints.includes(t.id);
              return (
                <div key={t.id} className={`card ${done ? "!bg-[#46632f]" : ""}`}>
                  <div className="display">{t.name} {done && "✓"}</div>
                  <p className="text-xs opacity-80">{t.desc}</p>
                  {!done && (locked ? <p className="text-xs">🔒 Butuh cetak biru dari lokasi cerita</p> : (
                    <>
                      <Cost cost={t.cost} inv={p.inv} />
                      <button className="btn go mt-1 !text-xs" onClick={() => game.act({ a: "research", id: t.id })}>RISET</button>
                    </>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function Storage({ game }: { game: Game }) {
  const p = game.player!;
  const w = game.world;
  const grid = (inv: Inv, take: boolean) => (
    <div className="grid grid-cols-6 gap-1">
      {Object.entries(inv).map(([k, v]) => <Slot key={k} id={k} qty={v} onClick={() => game.act({ a: "storage", item: k, qty: ITEMS[k].cat === "material" ? 10 : 1, take })} />)}
      {Array.from({ length: Math.max(0, 18 - Object.keys(inv).length) }, (_, i) => <div key={i} className="slot empty" />)}
    </div>
  );
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div><h3 className="sub">Peti bersama (ketuk untuk ambil)</h3>{grid(w.storage, true)}</div>
      <div><h3 className="sub">Tasmu (ketuk untuk simpan)</h3>{grid(p.inv, false)}</div>
    </div>
  );
}

function MapPanel({ game }: { game: Game }) {
  const w = game.world;
  const [zoom, setZoom] = useState(1400);
  const b = game.position;
  const t = target(w);
  const radar = Object.values(w.structs).some((s) => s.type === "radar");
  const islands = nearbyLocations(w.rx, w.rz, w.unlocked, radar ? 700 : 280).filter((l) => !l.chapter);
  const visited = Object.keys(w.visited).filter((k) => k.startsWith("s")).map((k) => k.slice(1).split("_").map(Number));
  const known = CHAPTERS.filter((c) => c.chapter <= w.unlocked);
  const S = zoom / 100;
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <button className="btn" onClick={() => setZoom(Math.max(500, zoom / 1.5))}>+</button>
        <button className="btn" onClick={() => setZoom(Math.min(3600, zoom * 1.5))}>−</button>
        <span>Rakit {Math.round(w.rx)}, {Math.round(w.rz)} · ketuk peta untuk waypoint</span>
        {game.waypoint && <button className="btn" onClick={() => { game.waypoint = null; game.notify(); }}>Hapus waypoint</button>}
      </div>
      <svg
        className="aspect-[4/3] w-full rounded-lg bg-[#1d5f78]"
        viewBox={`${w.rx - zoom / 2} ${w.rz - zoom * 0.375} ${zoom} ${zoom * 0.75}`}
        onClick={(e) => {
          const svg = e.currentTarget;
          const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
          game.waypoint = { x: pt.x, z: pt.y, name: "Waypoint" };
          game.notify();
        }}
      >
        {Array.from({ length: 21 }, (_, i) => {
          const x = Math.round(w.rx / 200) * 200 + (i - 10) * 200, z = Math.round(w.rz / 200) * 200 + (i - 10) * 200;
          return (
            <g key={i} stroke="#ffffff22" strokeWidth={S / 6}>
              <line x1={x} x2={x} y1={w.rz - zoom} y2={w.rz + zoom} />
              <line y1={z} y2={z} x1={w.rx - zoom} x2={w.rx + zoom} />
            </g>
          );
        })}
        {known.some((c) => c.chapter === 6) && <circle cx={40} cy={420} r={110} fill="#d9382b22" stroke="#d9382b" strokeDasharray={`${S} ${S}`} strokeWidth={S / 4} />}
        {islands.map((l) => <circle key={l.id} cx={l.x} cy={l.z} r={Math.max(l.radius, S)} fill="#7fae5c" />)}
        {visited.map(([i, j]) => {
          const l = nearbyLocations(i * 240, j * 240, 0, 100).find((l) => l.id === `s${i}_${j}`);
          return l && <circle key={l.id} cx={l.x} cy={l.z} r={Math.max(l.radius, S)} fill="#cdb46a" />;
        })}
        {known.map((c) => (
          <g key={c.id}>
            <circle cx={c.x} cy={c.z} r={Math.max(c.radius, S * 1.6)} fill={w.flags[`clear${c.chapter}`] ? "#7fae5c" : "#ffd35a"} stroke="#4a2c12" strokeWidth={S / 4} />
            <text x={c.x} y={c.z - Math.max(c.radius, S * 2) - S / 2} fontSize={S * 2.2} fill="#fff4d6" textAnchor="middle">{c.chapter}. {c.name}</text>
          </g>
        ))}
        {t && <line x1={w.rx} y1={w.rz} x2={t.x} y2={t.z} stroke="#ffd35a" strokeWidth={S / 3} strokeDasharray={`${S * 2} ${S}`} />}
        {game.waypoint && <text x={game.waypoint.x} y={game.waypoint.z} fontSize={S * 4} fill="#ff7a5a" textAnchor="middle">⚑</text>}
        {Object.values(w.players).filter((p) => p.online).map((p) => <circle key={p.id} cx={w.rx + p.x} cy={w.rz + p.z} r={S * 0.6} fill="#8ff" />)}
        <g transform={`translate(${w.rx + b.x} ${w.rz + b.z}) rotate(${(-w.heading * 180) / Math.PI})`}>
          <path d={`M0 ${S * 3} L${S * 1.6} ${-S * 2} L0 ${-S} L${-S * 1.6} ${-S * 2}Z`} fill="#fff" stroke="#000" strokeWidth={S / 5} />
        </g>
      </svg>
      <p className="mt-2 text-xs opacity-80">Kuning: tujuan cerita · hijau: pulau dekat / selesai · lingkaran merah: perairan berbahaya. Radar memperluas jangkauan deteksi.</p>
    </>
  );
}

const ACHIEVEMENTS: [string, (s: Record<string, number>, g: Game) => boolean][] = [
  ["Pemulung Laut — 50 sampah", (s) => s.collected >= 50], ["Tukang Rakit — 30 bangunan", (s) => s.built >= 30],
  ["Kapal Raksasa — 80 fondasi", (_, g) => Object.keys(g.world.cells).length >= 80], ["Pemancing — 10 ikan", (s) => s.fish >= 10],
  ["Petani — 10 panen", (s) => s.harvests >= 10], ["Sahabat Satwa", (s) => s.tamed >= 1], ["Penakluk Hiu", (s) => s.sharks >= 1],
  ["Pemburu Harta — 5 peti", (s) => s.chests >= 5], ["Ilmuwan — semua teknologi", (_, g) => g.world.techs.length >= TECHS.length],
  ["Penjelajah Nusantara — 8 lokasi", (_, g) => CHAPTERS.every((c) => g.world.visited[c.id])],
  ["Pelayar Harapan — tamat", (_, g) => g.world.ending], ["Kilat — tamat di bawah 3 jam", (_, g) => g.world.ending && g.world.time < 10800],
];

function Journal({ game }: { game: Game }) {
  const w = game.world;
  return (
    <div className="space-y-3 text-sm">
      {!w.unlocked && <p className="card">Buka botol berisi catatan (ada di tasmu) untuk memulai cerita.</p>}
      {CHAPTERS.filter((c) => c.chapter <= w.unlocked).reverse().map((c) => (
        <div key={c.id} className="card">
          <div className="display text-base">Bab {c.chapter}: {c.name} {w.flags[`clear${c.chapter}`] && "✓"}</div>
          {c.pois.map((p) => (
            <div key={p.id} className={w.done[p.id] ? "opacity-60" : ""}>
              {w.done[p.id] ? "☑" : "☐"} {p.label}{p.optional ? " (opsional)" : ""}
              {!w.done[p.id] && p.need && <span className="opacity-70"> — butuh {Object.entries(p.need).map(([k, v]) => `${v} ${itemName(k)}`).join(", ")}</span>}
              {w.done[p.id] && p.kind === "note" && <p className="italic">{findPoi(p.id)?.poi.text}</p>}
            </div>
          ))}
        </div>
      ))}
      {w.codes.length > 0 && <p className="card">Kode koordinat: {w.codes.join(" · ")}</p>}
      <div className="card">
        <div className="display">Pencapaian</div>
        {ACHIEVEMENTS.map(([n, f]) => <div key={n} className={f(w.stats, game) ? "text-[#c8f58a]" : "opacity-55"}>{f(w.stats, game) ? "★" : "☆"} {n}</div>)}
      </div>
    </div>
  );
}

function Character({ game }: { game: Game }) {
  const p = game.player!;
  const c = CHAR_COLORS[p.char];
  return (
    <div className="space-y-2 text-sm">
      <div className="card flex items-center gap-3">
        <span className="h-12 w-12 rounded-full border-4" style={{ background: c.shirt, borderColor: c.hair }} />
        <div><div className="display text-lg">{p.name}</div>HP {Math.round(p.hp)} · Lapar {Math.round(p.hunger)} · Haus {Math.round(p.thirst)} · Oksigen maks {game.maxOxygen()} dtk</div>
      </div>
      <div className="card">
        <div className="display">Perlengkapan</div>
        {["mask", "oxygen", "fins", "divegear"].map((id) => <div key={id} className={p.inv[id] ? "" : "opacity-50"}>{p.inv[id] ? "✓" : "✗"} {itemName(id)} — {ITEMS[id].desc}</div>)}
      </div>
      <div className="card">
        <div className="display">Statistik</div>
        Sampah {game.world.stats.collected ?? 0} · Dibangun {game.world.stats.built ?? 0} · Ikan {game.world.stats.fish ?? 0} · Panen {game.world.stats.harvests ?? 0} · Waktu {Math.floor(game.world.time / 60)} menit
      </div>
    </div>
  );
}

export function Settings({ game }: { game: Game }) {
  const s = game.settings;
  const [binding, setBinding] = useState<string | null>(null);
  const slider = (label: string, value: number, min: number, max: number, set: (v: number) => void) => (
    <label className="flex items-center gap-2"><span className="w-40">{label}</span><input type="range" min={min} max={max} step={0.05} value={value} onChange={(e) => { set(Number(e.target.value)); game.saveSettings(); }} className="flex-1" /></label>
  );
  return (
    <div className="space-y-2 text-sm">
      {slider("Sensitivitas kamera", s.sens, 0.2, 3, (v) => (s.sens = v))}
      {slider("Volume efek", s.volume, 0, 1, (v) => (s.volume = v))}
      {slider("Volume musik", s.music, 0, 1, (v) => (s.music = v))}
      <label className="flex items-center gap-2"><input type="checkbox" checked={s.shadows} onChange={(e) => { s.shadows = e.target.checked; game.saveSettings(); }} /> Bayangan (berlaku setelah muat ulang)</label>
      <h3 className="sub">Tombol keyboard (klik lalu tekan tombol baru)</h3>
      <div className="grid grid-cols-2 gap-1">
        {Object.entries(KEY_LABELS).map(([k, label]) => (
          <button key={k} className={`btn flex justify-between !text-xs ${binding === k ? "go" : ""}`} onClick={() => setBinding(k)} onKeyDown={(e) => {
            if (binding !== k) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.code !== "Escape") s.keys[k] = e.code;
            setBinding(null);
            game.saveSettings();
          }}>
            <span>{label}</span><b>{binding === k ? "…" : s.keys[k].replace("Key", "")}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

function Pause({ game }: { game: Game }) {
  const v = game.voice;
  return (
    <div className="space-y-2">
      <button className="btn go w-full" onClick={() => game.open(null)}>Lanjutkan</button>
      <button className="btn w-full" onClick={() => game.open("settings")}>Pengaturan</button>
      {game.mode !== "client" && <button className="btn w-full" onClick={() => void game.save()}>Simpan sekarang {game.saveState && `· ${game.saveState}`}</button>}
      <button className="btn w-full" onClick={() => game.open("map")}>Peta</button>
      <button className="btn w-full" onClick={() => game.open("journal")}>Jurnal</button>
      {game.net && v && (
        <div className="card space-y-1 text-sm">
          <div className="display">Room {game.net.room?.code} · Suara</div>
          <button className="btn" onClick={() => void (v.enabled ? Promise.resolve(v.toggleOpen()) : v.enable()).then(() => game.notify())}>
            {!v.enabled ? "Izinkan mikrofon" : v.open ? "Mikrofon: TERBUKA" : "Mikrofon: tekan V untuk bicara"}
          </button>
          {v.error && <p className="text-amber-300">{v.error}</p>}
          <label className="flex items-center gap-2">Volume <input type="range" min={0} max={1} step={0.05} defaultValue={v.volume} onChange={(e) => (v.volume = Number(e.target.value))} /></label>
          {game.net.room?.members.filter((m) => m.id !== game.me).map((m) => (
            <button key={m.id} className="btn mr-1" onClick={() => { if (!v.muted.delete(m.id)) v.muted.add(m.id); game.notify(); }}>{v.muted.has(m.id) ? "🔇" : "🔊"} {m.name}</button>
          ))}
        </div>
      )}
      <button className="btn w-full !bg-[#8e3527]" onClick={() => game.leave()}>{game.net ? "Keluar room" : "Simpan & ke menu utama"}</button>
    </div>
  );
}

function Puzzle({ game }: { game: Game }) {
  const found = findPoi(String(game.panelArg));
  const [answer, setAnswer] = useState<number[]>([]);
  if (!found?.poi.puzzle) return null;
  const pz = found.poi.puzzle;
  return (
    <div className="space-y-2">
      <p>{pz.prompt}</p>
      <div className="grid grid-cols-2 gap-2">
        {pz.symbols.map((s, i) => (
          <button key={s} className="btn !py-4" disabled={answer.includes(i)} onClick={() => {
            const next = [...answer, i];
            if (next.length < pz.answer.length) return setAnswer(next);
            game.act({ a: "poi", id: found.poi.id, answer: next });
            setAnswer([]);
            if (next.join() === pz.answer.join()) game.open(null);
          }}>{s} {answer.includes(i) && `(${answer.indexOf(i) + 1})`}</button>
        ))}
      </div>
      <button className="btn" onClick={() => setAnswer([])}>Ulang</button>
    </div>
  );
}

function TextEntry({ label, max, numeric, submit }: { label: string; max: number; numeric?: boolean; submit: (v: string) => void }) {
  const [v, setV] = useState("");
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(v); setV(""); }}>
      <input autoFocus value={v} maxLength={max} inputMode={numeric ? "numeric" : "text"} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()} placeholder={label} className="field flex-1" />
      <button className="btn go">OK</button>
    </form>
  );
}

export default function Panels({ game }: { game: Game }) {
  const panel = game.panel;
  if (!panel || !game.player) return null;
  const close = () => game.open(null);
  const w = game.world;
  const titles: Record<string, string> = { inventory: "Tas & Crafting", build: "Menu Bangun", research: "Meja Riset", storage: "Peti Penyimpanan", map: "Peta Kepulauan", journal: "Jurnal", character: "Karakter", pause: "Jeda", settings: "Pengaturan", helm: "Kemudi", radio: "Penerima Radio", cook: "Memasak", puzzle: "Teka-teki", sign: "Papan Nama", chat: "Obrolan" };
  return (
    <Window title={titles[panel]} onClose={close} wide={["inventory", "build", "research", "storage", "map"].includes(panel)}>
      {panel === "inventory" && <Inventory game={game} />}
      {panel === "build" && <Build game={game} />}
      {panel === "research" && <Research game={game} />}
      {panel === "storage" && <Storage game={game} />}
      {panel === "map" && <MapPanel game={game} />}
      {panel === "journal" && <Journal game={game} />}
      {panel === "character" && <Character game={game} />}
      {panel === "pause" && <Pause game={game} />}
      {panel === "settings" && <Settings game={game} />}
      {panel === "puzzle" && <Puzzle game={game} />}
      {panel === "helm" && (
        <div className="space-y-2 text-center">
          <p>Arah: {Math.round((((w.heading * 180) / Math.PI) % 360 + 360) % 360)}°{target(w) && ` · Tujuan ${Math.round(Math.hypot(target(w)!.x - w.rx, target(w)!.z - w.rz))} m`}</p>
          <div className="flex justify-center gap-2">
            <button className="btn !px-6" onClick={() => game.act({ a: "helm", cmd: "left" })}>⟲ Kiri</button>
            <button className="btn go" onClick={() => game.act({ a: "helm", cmd: "aim" })}>Arahkan ke tujuan</button>
            <button className="btn !px-6" onClick={() => game.act({ a: "helm", cmd: "right" })}>Kanan ⟳</button>
          </div>
          <p className="text-xs opacity-70">Bentangkan layar atau nyalakan mesin untuk melaju. Jangkar menahan rakit.</p>
        </div>
      )}
      {panel === "radio" && (
        <div className="space-y-2">
          <p className="text-sm">Masukkan kode koordinat (butuh Antena terpasang).</p>
          {w.codes.length > 0 && <p className="card text-sm">Kode tercatat: {w.codes.join(", ")} {w.unlocked < 8 && w.codes.includes(CODES[w.unlocked + 1]) && <b>— terbaru belum dimasukkan</b>}</p>}
          <TextEntry label="Kode 4 angka" max={4} numeric submit={(code) => { game.act({ a: "code", code }); close(); }} />
        </div>
      )}
      {panel === "cook" && (
        <div className="space-y-2">
          {DISHES.map((d) => {
            const locked = d.needsRecipe && !w.recipes.includes(d.id);
            return (
              <button key={d.id} disabled={locked} className="card flex w-full items-center gap-2 text-left disabled:opacity-40" onClick={() => { game.act({ a: "interact", sid: Number(game.panelArg), cmd: `dish:${d.id}` }); close(); }}>
                <ItemIcon id={d.out} size={36} />
                <div><div className="display">{locked ? "??? (temukan resepnya)" : itemName(d.out)}</div>{!locked && <Cost cost={d.cost} inv={game.player!.inv} />}</div>
              </button>
            );
          })}
          {w.structs[Number(game.panelArg)]?.type === "kitchen" && <button className="btn" onClick={() => { game.act({ a: "interact", sid: Number(game.panelArg) }); close(); }}>Panggang ikan/daging</button>}
        </div>
      )}
      {panel === "sign" && <TextEntry label="Tulisan papan" max={28} submit={(v) => { game.act({ a: "interact", sid: Number(game.panelArg), cmd: `text:${v}` }); close(); }} />}
      {panel === "chat" && (
        <div className="space-y-2">
          <div className="card max-h-48 overflow-y-auto text-sm">{w.chat.length ? w.chat.map((c) => <div key={c.n}><b>{c.from}:</b> {c.text}</div>) : "Belum ada pesan."}</div>
          <TextEntry label="Ketik pesan…" max={160} submit={(text) => { game.act({ a: "chat", text }); close(); }} />
        </div>
      )}
    </Window>
  );
}
