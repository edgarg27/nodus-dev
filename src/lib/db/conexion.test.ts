import net from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { crearCliente } from "./conexion";

// Base falsa: acepta la conexión y dice "lista", y responde o no a cada consulta según `contesta`.
const LISTA = Buffer.from([0x5a, 0, 0, 0, 5, 0x49]);
const AUTENTICADA = Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0]);
const COMPLETA = Buffer.concat([
  Buffer.from([0x43, 0, 0, 0, 13]),
  Buffer.from("SELECT 0\0"),
  LISTA,
]);

const cerrar: (() => unknown)[] = [];

async function baseFalsa(contesta: (conexion: number) => boolean) {
  let conexiones = 0;
  const sockets = new Set<net.Socket>();
  const servidor = net.createServer((socket) => {
    const numero = ++conexiones;
    let iniciada = false;
    sockets.add(socket);
    socket.on("error", () => {});
    socket.on("data", () => {
      if (!iniciada) {
        iniciada = true;
        socket.write(Buffer.concat([AUTENTICADA, LISTA]));
      } else if (contesta(numero)) {
        socket.write(COMPLETA);
      }
    });
  });
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
  cerrar.push(() => {
    for (const socket of sockets) socket.destroy();
    servidor.close();
  });
  const { port } = servidor.address() as net.AddressInfo;
  return {
    url: `postgres://u:p@127.0.0.1:${port}/db?fetch_types=false`,
    conexiones: () => conexiones,
  };
}

afterEach(async () => {
  for (const fin of cerrar.splice(0).reverse()) await fin();
  vi.restoreAllMocks();
});

describe("crearCliente", () => {
  it("descarta la conexión que no contesta y la siguiente consulta funciona", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const base = await baseFalsa((conexion) => conexion > 1);
    const sql = crearCliente(base.url, 100);
    cerrar.push(() => sql.end({ timeout: 0 }));

    await expect(sql`select 1`).rejects.toMatchObject({ code: "CONNECTION_CLOSED" });
    await expect(sql`select 1`).resolves.toHaveLength(0);
    expect(base.conexiones()).toBe(2);
  });

  it("no deja colgada una consulta encolada detrás de otra que sí contestó", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let respuestas = 0;
    const base = await baseFalsa(() => ++respuestas === 1);
    const sql = crearCliente(base.url, 100);
    cerrar.push(() => sql.end({ timeout: 0 }));

    await sql`select 1`;
    const resultados = await Promise.allSettled(Array.from({ length: 12 }, () => sql`select 1`));
    expect(resultados.every((resultado) => resultado.status === "rejected")).toBe(true);
  });

  it("falla sin colgarse cuando no hay servidor", async () => {
    const sql = crearCliente("postgres://u:p@127.0.0.1:1/db", 100);
    cerrar.push(() => sql.end({ timeout: 0 }));
    await expect(sql`select 1`).rejects.toMatchObject({ code: "ECONNREFUSED" });
  });
});
