import * as THREE from "three";
import { rng } from "../terrain";

function canvas(size: number, draw: (g: CanvasRenderingContext2D, r: () => number, s: number) => void, seed = 3) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, rng(seed), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

const speckle = (g: CanvasRenderingContext2D, r: () => number, s: number, n: number, alpha: number) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha * 0.7})`;
    g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2);
  }
};

export const woodTexture = (base: string, seed = 3) =>
  canvas(256, (g, r, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    // grain
    for (let i = 0; i < 90; i++) {
      const y = r() * s;
      g.strokeStyle = r() < 0.65 ? `rgba(48,28,10,${0.1 + r() * 0.25})` : `rgba(255,226,170,${0.08 + r() * 0.14})`;
      g.lineWidth = 0.6 + r() * 2.2;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(s * 0.3, y + (r() - 0.5) * 16, s * 0.6, y + (r() - 0.5) * 16, s, y + (r() - 0.5) * 8);
      g.stroke();
    }
    // knots and cracks
    for (let i = 0; i < 4; i++) {
      g.fillStyle = "rgba(45,24,8,0.45)";
      g.beginPath();
      g.ellipse(r() * s, r() * s, 6 + r() * 7, 3 + r() * 3, 0, 0, 7);
      g.fill();
      g.strokeStyle = "rgba(20,10,2,0.55)";
      g.lineWidth = 1.5;
      let x = r() * s, y = r() * s;
      g.beginPath();
      g.moveTo(x, y);
      for (let j = 0; j < 4; j++) g.lineTo((x += 8 + r() * 14), (y += (r() - 0.5) * 7));
      g.stroke();
    }
    speckle(g, r, s, 900, 0.14);
    // nails near the ends
    for (const x of [14, s - 14]) for (const y of [34, s - 40]) {
      g.fillStyle = "#3b3a3a";
      g.beginPath();
      g.arc(x, y, 5, 0, 7);
      g.fill();
      g.fillStyle = "#a9a7a2";
      g.beginPath();
      g.arc(x - 1.5, y - 1.5, 2, 0, 7);
      g.fill();
    }
  }, seed);

export const noiseTexture = (base: string, n = 3000, alpha = 0.18, seed = 5) =>
  canvas(256, (g, r, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)";
      g.beginPath();
      g.arc(r() * s, r() * s, 6 + r() * 26, 0, 7);
      g.fill();
    }
    speckle(g, r, s, n, alpha);
  }, seed);

export const rugTexture = () =>
  canvas(256, (g, r, s) => {
    g.fillStyle = "#b9544a";
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 6)
      for (let x = (y / 6) % 2 ? 0 : 5; x < s; x += 10) {
        g.fillStyle = r() < 0.5 ? "rgba(255,190,160,0.22)" : "rgba(70,10,10,0.25)";
        g.fillRect(x, y, 5, 4);
      }
    g.strokeStyle = "#e7a08a";
    g.lineWidth = 6;
    g.strokeRect(16, 16, s - 32, s - 32);
    g.strokeStyle = "#7a2b30";
    for (let x = 30; x < s - 30; x += 24) {
      g.beginPath();
      g.moveTo(x, 28);
      g.lineTo(x + 12, 44);
      g.lineTo(x + 24, 28);
      g.moveTo(x, s - 28);
      g.lineTo(x + 12, s - 44);
      g.lineTo(x + 24, s - 28);
      g.stroke();
    }
  });

export const signTexture = (text: string) =>
  canvas(256, (g) => {
    g.fillStyle = "#e7e2d2";
    g.fillRect(0, 60, 256, 136);
    g.strokeStyle = "#7b5a38";
    g.lineWidth = 10;
    g.strokeRect(5, 65, 246, 126);
    g.fillStyle = "#3b2a1a";
    g.font = "bold 34px Impact, sans-serif";
    g.textAlign = "center";
    const words = text.toUpperCase().split(" ");
    const lines: string[] = [""];
    for (const w of words) {
      if ((lines[lines.length - 1] + " " + w).length > 12 && lines[lines.length - 1]) lines.push(w);
      else lines[lines.length - 1] = `${lines[lines.length - 1]} ${w}`.trim();
    }
    lines.slice(0, 3).forEach((l, i) => g.fillText(l, 128, 130 + (i - (Math.min(lines.length, 3) - 1) / 2) * 38, 230));
  });

export const labelSprite = (text: string, color = "#fff4d6") => {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 96;
  const g = c.getContext("2d")!;
  g.font = "bold 40px sans-serif";
  g.textAlign = "center";
  g.lineWidth = 8;
  g.strokeStyle = "rgba(50,28,10,0.9)";
  g.strokeText(text, 256, 60, 500);
  g.fillStyle = color;
  g.fillText(text, 256, 60, 500);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(2.6, 0.5, 1);
  s.renderOrder = 10;
  return s;
};
