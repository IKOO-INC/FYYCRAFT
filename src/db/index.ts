import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

// DATABASE_URL bersifat opsional saat build/runtime: game solo tetap bisa
// menyimpan ke localStorage bila database kosong/tidak terjangkau.
// Jangan throw di sini — route /api/save & /api/health sudah menangkap
// error query dan membalas 503, sedangkan client otomatis fallback.
// Bila throw saat import, `next build` gagal di "Collecting page data".
if (!databaseUrl) {
  console.warn(
    "[db] DATABASE_URL kosong — endpoint save/health akan membalas 503, game tetap menyimpan ke localStorage browser."
  );
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool(
    databaseUrl
      ? { connectionString: databaseUrl }
      : // Tanpa connection string, pg memakai default PG* / localhost;
        // koneksi gagal saat query (bukan saat import) dan tertangkap route.
        {}
  );

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = drizzle(pool);
