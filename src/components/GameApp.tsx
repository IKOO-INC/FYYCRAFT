"use client";
import { useEffect, useReducer, useRef, useState } from "react";
import { Game } from "@/game/controller";
import Hud from "./Hud";
import Menu from "./Menu";
import Panels, { Window } from "./Panels";
import Touch from "./Touch";

export default function GameApp() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [failed, setFailed] = useState(false);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    let g: Game;
    try {
      g = new Game(canvas.current!);
    } catch (e) {
      console.error(e);
      queueMicrotask(() => setFailed(true));
      return;
    }
    const off = g.subscribe(redraw);
    queueMicrotask(() => setGame(g));
    (window as unknown as { fyy: Game }).fyy = g; // handy for debugging
    return () => {
      off();
      g.dispose();
    };
  }, []);

  const story = game?.stories[0];
  return (
    <main className="fixed inset-0 overflow-hidden bg-[#0b3a58] text-white">
      <canvas ref={canvas} className="block h-full w-full touch-none" />
      {failed && <div className="absolute inset-0 grid place-items-center p-6 text-center">Browser ini tidak mendukung WebGL 2. Coba Chrome atau Edge terbaru.</div>}
      {!game && !failed && <div className="absolute inset-0 grid place-items-center">Memuat FYYRAFT…</div>}
      {game && game.phase !== "game" && <Menu game={game} />}
      {game && game.phase === "game" && (
        <>
          {game.touch && <Touch game={game} />}
          <Hud game={game} />
          <Panels game={game} />
          {story && !game.panel && (
            <Window title={story.title} onClose={() => game.closeStory()}>
              <p className="whitespace-pre-line leading-relaxed">{story.text}</p>
              <button className="btn go mt-3" onClick={() => game.closeStory()}>Lanjut {!game.touch && "(E)"}</button>
            </Window>
          )}
          {game.ending && (
            <Window title="TAMAT — Nusa Harapan" onClose={() => { game.ending = null; redraw(); }}>
              <p className="leading-relaxed">{game.ending}</p>
              <button className="btn go mt-3" onClick={() => { game.ending = null; redraw(); }}>Lanjutkan bertahan hidup</button>
            </Window>
          )}
        </>
      )}
    </main>
  );
}
