import { drizzle } from "drizzle-orm/postgres-js";
import { env, requireEnv } from "../env.ts";
import { crearCliente } from "./conexion.ts";
import * as schema from "./schema.ts";

requireEnv(["DATABASE_URL"]);

// Next empaqueta este módulo más de una vez (páginas y rutas de API por separado) y cada copia abría
// su propio pool. En globalThis hay uno solo por proceso: se respeta el máximo de conexiones y
// /api/health revisa el mismo pool que usan las páginas.
const compartido = globalThis as typeof globalThis & {
  __captiveDb?: ReturnType<typeof crearCliente>;
};
compartido.__captiveDb ??= crearCliente(env.DATABASE_URL as string);

export const db = drizzle(compartido.__captiveDb, { schema });
