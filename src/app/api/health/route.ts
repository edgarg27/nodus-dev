import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { crearVigilante } from "@/server/salud/vigilante";

// Revisión después de cada despliegue y HEALTHCHECK de Docker: 200 si la app y la base contestan,
// 503 si la base no. Antes no tocaba la base y decía "bien" con todas las páginas colgadas.
export const dynamic = "force-dynamic";

const baseResponde = crearVigilante({
  consultar: () => db.execute(sql`select 1`),
  reiniciar: () => {
    if (process.env.NODE_ENV !== "production") return;
    console.error("[salud] Demasiado tiempo sin base: se reinicia el proceso");
    process.exit(1);
  },
});

export async function GET() {
  const ok = await baseResponde();
  return NextResponse.json({ ok }, { status: ok ? 200 : 503 });
}
