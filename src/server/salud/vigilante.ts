// Revisión de la base para /api/health. El HEALTHCHECK de Docker la llama cada 30 s.

const LIMITE_REVISION_MS = 4_000;
// Docker no reinicia un contenedor "unhealthy": si la base lleva este tiempo sin contestar, el
// proceso se cierra y `restart: unless-stopped` lo levanta con conexiones nuevas.
const MAXIMO_SIN_BASE_MS = 3 * 60_000;

type Opciones = {
  consultar: () => Promise<unknown>;
  reiniciar: () => void;
  ahora?: () => number;
  limiteMs?: number;
  maximoSinBaseMs?: number;
};

export function crearVigilante({
  consultar,
  reiniciar,
  ahora = Date.now,
  limiteMs = LIMITE_REVISION_MS,
  maximoSinBaseMs = MAXIMO_SIN_BASE_MS,
}: Opciones) {
  let fallaDesde: number | null = null;
  let enCurso: Promise<boolean> | null = null;

  async function revisar(): Promise<boolean> {
    let limite: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        consultar(),
        new Promise((_, rechazar) => {
          limite = setTimeout(() => rechazar(new Error("La base no respondió a tiempo")), limiteMs);
        }),
      ]);
      fallaDesde = null;
      return true;
    } catch (error) {
      console.error("[salud] La base no responde:", error instanceof Error ? error.message : error);
      fallaDesde ??= ahora();
      if (ahora() - fallaDesde >= maximoSinBaseMs) reiniciar();
      return false;
    } finally {
      clearTimeout(limite);
    }
  }

  // El endpoint es público: las peticiones simultáneas comparten una sola consulta.
  return function baseResponde(): Promise<boolean> {
    enCurso ??= revisar().finally(() => {
      enCurso = null;
    });
    return enCurso;
  };
}
