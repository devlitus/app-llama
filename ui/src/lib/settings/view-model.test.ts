import { describe, expect, it } from "vitest";
import type { TokenStatus } from "../hf/types";
import type { ActiveRuntime, Backend, RuntimeStatus } from "../runtime/types";
import {
  INITIAL_SETTINGS_SECTION,
  SETTINGS_SECTIONS,
  runtimeDot,
  tokenDot,
  type StatusDot,
} from "./view-model";

const CUDA_13: Backend = { Cuda: { major: 13, minor: 5 } };

const MANAGED: RuntimeStatus = {
  Ready: {
    source: { Managed: { tag: "b12780" } },
    backend: CUDA_13,
    server_path: "C:\\llama\\llama-server.exe",
    version: { build: 12780, commit: "abc" },
  } satisfies ActiveRuntime,
};

const EXTERNAL: RuntimeStatus = {
  Ready: {
    source: "External",
    backend: null,
    server_path: "D:\\bin\\llama-server.exe",
    version: { build: 12000, commit: "def" },
  },
};

describe("apartados de Ajustes", () => {
  it("apartados_de_ajustes_en_orden", () => {
    expect(SETTINGS_SECTIONS.map((section) => section.id)).toEqual([
      "runtime",
      "huggingface",
      "storage",
      "about",
    ]);
    expect(SETTINGS_SECTIONS.map((section) => section.label)).toEqual([
      "llama.cpp",
      "Hugging Face",
      "Almacenamiento",
      "Acerca de",
    ]);
  });

  it("apartados_con_descripcion", () => {
    expect(SETTINGS_SECTIONS.map((section) => section.description)).toEqual([
      "Motor que ejecuta los modelos en tu equipo.",
      "Token de acceso para descargar modelos restringidos.",
      "Carpeta donde se guardan los modelos descargados.",
      "Versión e información de la aplicación.",
    ]);
  });

  it("apartado_inicial_llama_cpp", () => {
    expect(INITIAL_SETTINGS_SECTION).toBe("runtime");
  });
});

describe("puntos de estado", () => {
  it.each<[string, RuntimeStatus | null, StatusDot]>([
    ["sin datos", null, { tone: "neutral", label: "Sin datos" }],
    ["no instalado", "NotInstalled", { tone: "warning", label: "No instalado" }],
    [
      "roto",
      { Broken: { path: "C:\\x" } },
      { tone: "danger", label: "Binario no encontrado" },
    ],
    ["gestionado", MANAGED, { tone: "success", label: "Instalado" }],
    ["externo", EXTERNAL, { tone: "success", label: "Instalado" }],
  ])("punto_runtime_por_estado: %s", (_name, status, expected) => {
    expect(runtimeDot(status)).toEqual(expected);
  });

  it.each<[string, TokenStatus | null, StatusDot]>([
    ["sin datos", null, { tone: "neutral", label: "Sin datos" }],
    [
      "ausente",
      { present: false, user: null, invalid: false },
      { tone: "neutral", label: "Sin token" },
    ],
    [
      "inválido",
      { present: true, user: null, invalid: true },
      { tone: "danger", label: "Token no válido" },
    ],
    [
      "conectado",
      { present: true, user: "ana", invalid: false },
      { tone: "success", label: "Conectado" },
    ],
    [
      "sin verificar",
      { present: true, user: null, invalid: false },
      { tone: "warning", label: "Sin verificar" },
    ],
  ])("punto_token_por_estado: %s", (_name, status, expected) => {
    expect(tokenDot(status)).toEqual(expected);
  });

  it("punto_token_ausente_manda_sobre_invalido", () => {
    expect(tokenDot({ present: false, user: null, invalid: true })).toEqual({
      tone: "neutral",
      label: "Sin token",
    });
  });
});
