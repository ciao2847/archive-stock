import { createApp } from "./app";
import { Pool } from "pg";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const db = new Pool({
    connectionString,
    max: 8,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  });
  db.on("error", () => console.error("PostgreSQL connection lost"));
  const app = await createApp(db, process.env.INTERNAL_API_KEY ?? "");
  await app.listen(8080, process.env.LISTEN_HOST ?? "127.0.0.1");
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, async () => {
      await app.close();
      await db.end();
    });
}
void main();
