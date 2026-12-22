import net from "node:net";
import postgres from "postgres";

// Segundos sin uso tras los que una conexión sana se cierra (se abre otra al necesitarla).
const REPOSO_S = 10;
// Silencio máximo en una conexión. Es mayor que REPOSO_S a propósito: a este límite solo llega una
// conexión que está esperando respuesta. Las consultas del sitio tardan milisegundos.
export const SILENCIO_MAXIMO_MS = 20_000;

type OpcionesConSocket = postgres.Options<Record<string, never>> & {
  socket: (opciones: { host: string[]; port: number[] }) => net.Socket;
};

/**
 * Cliente de postgres.js para el pooler Supavisor en modo transacción (puerto 6543), que descarta
 * solo las conexiones trabadas.
 *
 * postgres.js no tiene límite por consulta: si el pooler pierde una respuesta sin cerrar la conexión,
 * la consulta espera para siempre y esa conexión no vuelve al pool. Aquí el socket se destruye tras
 * `silencioMs` sin tráfico: postgres.js rechaza lo pendiente y abre una conexión nueva.
 *
 * Si algún día la cadena de conexión usa TLS, postgres.js envuelve este socket: hay que comprobar que
 * el límite siga funcionando.
 */
export function crearCliente(url: string, silencioMs = SILENCIO_MAXIMO_MS) {
  // `socket` existe en postgres.js pero no en sus tipos. No usar `max_pipeline` para limitar las
  // consultas por conexión: con valores bajos rompe `db.transaction` (UNSAFE_TRANSACTION).
  const opciones: OpcionesConSocket = {
    // El modo transacción no soporta sentencias preparadas (§10 Gotcha #8).
    prepare: false,
    // Acotado para no agotar el pooler compartido (§10 Gotcha #16).
    max: 5,
    connect_timeout: 10,
    idle_timeout: REPOSO_S,
    socket: ({ host, port }) => {
      const socket = net.connect(port[0] ?? 5432, host[0] ?? "localhost");
      return socket.setTimeout(silencioMs, () => {
        console.error(`[db] Conexión trabada: ${silencioMs} ms sin respuesta, se descarta`);
        socket.destroy();
      });
    },
  };
  return postgres(url, opciones);
}
