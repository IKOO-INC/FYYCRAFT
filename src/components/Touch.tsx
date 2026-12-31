"use client";
import { useRef, useState, type PointerEvent as PE } from "react";
import type { Game } from "@/game/controller";

export default function Touch({ game }: { game: Game }) {
  const look = useRef<{ id: number; x: number; y: number } | null>(null);
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const hold = (down: () => void, up: () => void) => ({
    onPointerDown: (e: PE) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); game.audio.start(); down(); },
    onPointerUp: up,
    onPointerCancel: up,
  });
  const tap = (fn: () => void) => ({ onClick: () => { game.audio.start(); fn(); } });
  const moveStick = (e: PE) => {
    const s = stick.current;
    if (!s || s.id !== e.pointerId) return;
    let x = (e.clientX - s.x) / 45, y = (e.clientY - s.y) / 45;
    const n = Math.hypot(x, y);
    if (n > 1) { x /= n; y /= n; }
    game.joystick = { x, y };
    game.touchRun = n > 1.5;
    setKnob({ x, y });
  };
  const endStick = () => {
    stick.current = null;
    game.joystick = { x: 0, y: 0 };
    game.touchRun = false;
    setKnob({ x: 0, y: 0 });
  };

  if (game.panel || game.cine > 0) return null;
  return (
    <div className="touch absolute inset-0 select-none">
      <div
        className="absolute inset-0"
        onPointerDown={(e) => { game.audio.start(); look.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          const l = look.current;
          if (!l || l.id !== e.pointerId) return;
          game.look((e.clientX - l.x) * 2, (e.clientY - l.y) * 2);
          l.x = e.clientX;
          l.y = e.clientY;
        }}
        onPointerUp={() => (look.current = null)}
        onPointerCancel={() => (look.current = null)}
      />
      <div
        className="joy"
        onPointerDown={(e) => { game.audio.start(); const r = e.currentTarget.getBoundingClientRect(); stick.current = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2 }; e.currentTarget.setPointerCapture(e.pointerId); moveStick(e); }}
        onPointerMove={moveStick}
        onPointerUp={endStick}
        onPointerCancel={endStick}
      >
        <span style={{ transform: `translate(${knob.x * 36}px, ${knob.y * 36}px)` }} />
      </div>

      <div className="actions">
        <button className="tbtn" {...hold(() => (game.touchUp = -1), () => (game.touchUp = 0))}>▼</button>
        <button className="tbtn" {...tap(() => game.interact())}>AKSI</button>
        <button className="tbtn" {...hold(() => (game.touchUp = 1), () => (game.touchUp = 0))}>▲</button>
        <button className="tbtn" {...tap(() => game.rotate())}>PUTAR</button>
        <button className="tbtn big" {...hold(() => game.pressPrimary(), () => game.releasePrimary())}>PAKAI</button>
      </div>

      <div className="tmenu">
        <button {...tap(() => game.open("inventory"))}>TAS</button>
        <button {...tap(() => { if (game.ensureHammer()) game.open("build"); })}>BANGUN</button>
        <button {...tap(() => game.equipTool("hook"))}>HOOK</button>
        <button {...tap(() => game.cycleLevel())}>TINGKAT</button>
        <button {...tap(() => game.open("map"))}>PETA</button>
        <button {...tap(() => game.open("journal"))}>JURNAL</button>
        {game.net && <button {...tap(() => game.open("chat"))}>CHAT</button>}
        {game.net && <button {...hold(() => game.talk(true), () => game.talk(false))}>🎙</button>}
        <button {...tap(() => game.open("pause"))}>☰</button>
      </div>
    </div>
  );
}
