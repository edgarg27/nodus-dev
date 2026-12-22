import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearVigilante } from "./vigilante";

describe("crearVigilante", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("responde bien cuando la base contesta", async () => {
    const reiniciar = vi.fn();
    const revisar = crearVigilante({ consultar: async () => 1, reiniciar });
    expect(await revisar()).toBe(true);
    expect(reiniciar).not.toHaveBeenCalled();
  });

  it("falla si la consulta se queda colgada", async () => {
    const revisar = crearVigilante({
      consultar: () => new Promise(() => {}),
      reiniciar: vi.fn(),
      limiteMs: 20,
    });
    expect(await revisar()).toBe(false);
  });

  it("reinicia solo tras fallar sin interrupción el tiempo máximo", async () => {
    let reloj = 0;
    let falla = true;
    const reiniciar = vi.fn();
    const revisar = crearVigilante({
      consultar: async () => {
        if (falla) throw new Error("sin base");
      },
      reiniciar,
      ahora: () => reloj,
      maximoSinBaseMs: 100,
    });

    await revisar();
    reloj = 90;
    falla = false;
    await revisar(); // se recuperó: la cuenta vuelve a empezar
    falla = true;
    await revisar();
    reloj = 180;
    await revisar();
    expect(reiniciar).not.toHaveBeenCalled();
    reloj = 190;
    await revisar();
    expect(reiniciar).toHaveBeenCalledOnce();
  });

  it("comparte una sola consulta entre peticiones simultáneas", async () => {
    const consultar = vi.fn(async () => 1);
    const revisar = crearVigilante({ consultar, reiniciar: vi.fn() });
    await Promise.all([revisar(), revisar(), revisar()]);
    expect(consultar).toHaveBeenCalledOnce();
  });
});
