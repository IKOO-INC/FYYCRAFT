import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  // Keep the starter on the flat config export that actually runs under the pinned ESLint/Next toolchain.
  ...nextCoreWebVitals,
  {
    // scripts/* adalah skrip Node (playtest/reach, dijalankan tsx) — bukan
    // komponen React. Helper lokal bernama `use` di playtest.ts bukan React
    // Hook `use`, jadi rule React Hooks tidak berlaku di sini.
    files: ["scripts/**/*.{ts,tsx}"],
    rules: {
      "react-hooks/rules-of-hooks": "off",
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
    },
  },
  {
    // Komponen game menerima satu objek `Game` (controller.ts) yang memang
    // mutable & imperatif di luar React: event handler mengubah field
    // input/sementara (mis. game.touchUp, game.cine, game.waypoint) lalu
    // controller memberi tahu React lewat subscribe()/notify() di GameApp.
    // Itu pola yang disengaja untuk game loop, bukan mutasi props React —
    // karena itu rule immutability React Compiler dimatikan hanya di sini.
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "react-hooks/immutability": "off",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
