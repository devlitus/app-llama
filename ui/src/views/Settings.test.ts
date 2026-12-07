import { fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import { afterEach, describe, expect, it } from "vitest";
import Settings from "./Settings.svelte";
import { SETTINGS_SECTIONS } from "../lib/settings/view-model";
import type { RuntimeStatus } from "../lib/runtime/types";
import type { TokenStatus } from "../lib/hf/types";

afterEach(clearMocks);

const APP_INFO = () => ({ name: "app-llama", version: "0.1.0" });
const NAV_NAME = "Apartados de Ajustes";
const LABELS = ["llama.cpp", "Hugging Face", "Almacenamiento", "Acerca de"];

const HARDWARE = {
  os: "Windows",
  arch: "X86_64",
  avx2: true,
  avx512: false,
  gpus: [],
  driver_cuda: null,
  vulkan_available: false,
  metal: false,
  ram_bytes: null,
};
const NO_TOKEN: TokenStatus = { present: false, user: null, invalid: false };
const TOKEN = `hf_${"a1B2".repeat(9).slice(0, 34)}`;
const READY: RuntimeStatus = {
  Ready: {
    source: { Managed: { tag: "b12780" } },
    backend: { Cuda: { major: 13, minor: 5 } },
    server_path: "C:\\llama\\llama-server.exe",
    version: { build: 12780, commit: "abc" },
  },
};

interface Overrides {
  runtime?: () => unknown;
  token?: TokenStatus;
  handlers?: Record<string, (args: unknown) => unknown>;
}

function mockCommands(appInfo: () => unknown, overrides: Overrides = {}): Record<string, number> {
  const counts: Record<string, number> = {};
  mockIPC(
    (cmd, args) => {
      counts[cmd] = (counts[cmd] ?? 0) + 1;
      const handler = overrides.handlers?.[cmd];
      if (handler) return handler(args);
      switch (cmd) {
        case "app_info":
          return appInfo();
        case "runtime_hardware":
          return HARDWARE;
        case "library_models_dir":
          return { path: "C:\\m", is_default: true };
        case "hf_token_status":
          return overrides.token ?? NO_TOKEN;
        default:
          return overrides.runtime ? overrides.runtime() : "NotInstalled";
      }
    },
    { shouldMockEvents: true },
  );
  return counts;
}

function navButtons(): HTMLElement[] {
  const nav = screen.getByRole("navigation", { name: NAV_NAME });
  return Array.from(nav.querySelectorAll("button"));
}

function sections(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(".settings-panel > section.settings-section"));
}

describe("Settings", () => {
  it("ajustes_almacenamiento_con_selector", async () => {
    mockCommands(APP_INFO);

    render(Settings);
    await fireEvent.click(screen.getByRole("button", { name: "Almacenamiento" }));

    const storage = screen.getByRole("region", { name: "Almacenamiento" });
    const picker = within(storage).getByRole("region", { name: "Directorio de modelos" });
    expect(await within(picker).findByText("C:\\m")).toHaveClass("models-dir-path");
  });

  it("ajustes_dos_columnas", async () => {
    mockCommands(APP_INFO);

    const { container } = render(Settings);

    const root = container.querySelector(".settings");
    const children = Array.from(root?.children ?? []);
    expect(children.map((child) => child.tagName + "." + child.className)).toEqual([
      "DIV.settings-sidebar",
      "DIV.settings-panel",
    ]);
    const sidebar = children[0];
    expect(sidebar.querySelector("h1")?.textContent).toBe("Ajustes");
    expect(sidebar.querySelector("nav")).toBe(screen.getByRole("navigation", { name: NAV_NAME }));
    expect(root?.parentElement?.tagName).toBe("DIV");
  });

  it("ajustes_subnavegacion_en_orden", () => {
    mockCommands(APP_INFO);

    render(Settings);

    const buttons = navButtons();
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(LABELS);
    expect(buttons.map((button) => button.getAttribute("type"))).toEqual(["button", "button", "button", "button"]);
  });

  it("ajustes_apartado_inicial", () => {
    mockCommands(APP_INFO);

    render(Settings);

    expect(navButtons().map((button) => button.getAttribute("aria-current"))).toEqual([
      "page",
      null,
      null,
      null,
    ]);
    expect(screen.getByRole("region", { name: "llama.cpp" }).tagName).toBe("SECTION");
    expect(screen.queryByRole("region", { name: "Hugging Face" })).toBeNull();
  });

  it.each(SETTINGS_SECTIONS.map((section, index) => ({ ...section, index })))(
    "ajustes_cambia_de_apartado: $label",
    async ({ label, description, index }) => {
      mockCommands(APP_INFO);
      const { container } = render(Settings);

      await fireEvent.click(screen.getByRole("button", { name: label }));

      const buttons = navButtons();
      expect(buttons.map((button) => button.getAttribute("aria-current"))).toEqual(
        buttons.map((_, i) => (i === index ? "page" : null)),
      );
      const all = sections(container);
      expect(all.map((section) => section.hidden)).toEqual(all.map((_, i) => i !== index));
      const visible = all[index];
      expect(visible.querySelector("h2")?.textContent).toBe(label);
      expect(visible.querySelector("p.settings-section-description")?.textContent).toBe(description);
    },
  );

  it("ajustes_paneles_montados", () => {
    mockCommands(APP_INFO);

    const { container } = render(Settings);

    expect(container.querySelectorAll(".settings-panel > section.settings-section").length).toBe(4);
  });

  it("ajustes_muestra_version", async () => {
    mockCommands(APP_INFO);
    const { container } = render(Settings);

    await fireEvent.click(screen.getByRole("button", { name: "Acerca de" }));

    expect(await screen.findByText("Versión 0.1.0")).toBeInTheDocument();
    expect(container.querySelector("p.settings-about-title")?.textContent).toBe("app-llama · Versión 0.1.0");
    expect(
      screen.getByText("Descarga modelos GGUF de Hugging Face y los ejecuta en tu equipo con llama.cpp."),
    ).toBeInTheDocument();
  });

  it("ajustes_version_no_disponible", async () => {
    mockCommands(() => {
      throw new Error("ipc");
    });
    render(Settings);

    await fireEvent.click(screen.getByRole("button", { name: "Acerca de" }));

    expect(await screen.findByText("Versión no disponible")).toBeInTheDocument();
  });

  it("ajustes_incluye_seccion_llama_cpp", async () => {
    mockCommands(APP_INFO);

    render(Settings);

    expect(await screen.findByRole("heading", { level: 2, name: "llama.cpp" })).toBeInTheDocument();
  });

  it("ajustes_incluye_seccion_hugging_face", async () => {
    mockCommands(APP_INFO);
    render(Settings);

    await fireEvent.click(screen.getByRole("button", { name: "Hugging Face" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Hugging Face" })).toBeInTheDocument();
    const panel = screen.getByRole("region", { name: "Hugging Face" });
    expect(await within(panel).findByText("Sin token")).toBeInTheDocument();
  });

  it("ajustes_sin_style", async () => {
    mockCommands(APP_INFO);
    const { container } = render(Settings);

    for (const label of LABELS) {
      await fireEvent.click(screen.getByRole("button", { name: label }));
      expect(container.querySelectorAll("[style]").length).toBe(0);
    }
  });

  it.each([
    { status: "NotInstalled" as RuntimeStatus, tone: "warning", label: "No instalado" },
    { status: { Broken: { path: "C:\\x" } } as RuntimeStatus, tone: "danger", label: "Binario no encontrado" },
    { status: READY, tone: "success", label: "Instalado" },
  ])("ajustes_punto_de_runtime: $label", async ({ status, tone, label }) => {
    mockCommands(APP_INFO, { runtime: () => status });
    render(Settings);

    const button = screen.getByRole("button", { name: "llama.cpp" });

    await waitFor(() => expect(button.querySelector(`.settings-dot-${tone}`)).not.toBeNull());
    expect(button).toHaveAccessibleDescription(label);
    expect(button.querySelector(".settings-dot")?.getAttribute("aria-hidden")).toBe("true");
  });

  it.each([
    { token: NO_TOKEN, tone: "neutral", label: "Sin token" },
    { token: { present: true, user: null, invalid: true }, tone: "danger", label: "Token no válido" },
    { token: { present: true, user: "ana", invalid: false }, tone: "success", label: "Conectado" },
    { token: { present: true, user: null, invalid: false }, tone: "warning", label: "Sin verificar" },
  ])("ajustes_punto_de_token: $label", async ({ token, tone, label }) => {
    mockCommands(APP_INFO, { token });
    render(Settings);

    const button = screen.getByRole("button", { name: "Hugging Face" });

    await waitFor(() => expect(button).toHaveAccessibleDescription(label));
    expect(button.querySelector(`.settings-dot-${tone}`)).not.toBeNull();
  });

  it("ajustes_punto_sin_datos_si_falla", async () => {
    mockCommands(APP_INFO, {
      handlers: {
        runtime_status: () => {
          throw { code: "Io", message: "No se pudo leer el estado del runtime" };
        },
      },
    });
    render(Settings);

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo leer el estado del runtime");
    const button = screen.getByRole("button", { name: "llama.cpp" });
    expect(button.querySelector(".settings-dot-neutral")).not.toBeNull();
    expect(button).toHaveAccessibleDescription("Sin datos");
  });

  it("ajustes_sin_punto_en_otros_apartados", () => {
    mockCommands(APP_INFO);
    render(Settings);

    for (const name of ["Almacenamiento", "Acerca de"]) {
      const button = screen.getByRole("button", { name });
      expect(button.querySelector(".settings-dot")).toBeNull();
      expect(button.hasAttribute("aria-describedby")).toBe(false);
    }
  });

  it("ajustes_punto_sigue_al_token", async () => {
    mockCommands(APP_INFO, { handlers: { hf_token_save: () => ({ name: "ana", role: "read" }) } });
    render(Settings);
    const button = screen.getByRole("button", { name: "Hugging Face" });
    await waitFor(() => expect(button).toHaveAccessibleDescription("Sin token"));
    await fireEvent.click(button);

    await fireEvent.input(screen.getByLabelText("Token de acceso"), { target: { value: TOKEN } });
    await fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(button.querySelector(".settings-dot-success")).not.toBeNull());
    expect(button).toHaveAccessibleDescription("Conectado");
  });

  it("ajustes_conserva_la_instalacion_al_cambiar", async () => {
    const counts = mockCommands(APP_INFO, {
      handlers: { runtime_install: () => new Promise(() => {}) },
    });
    render(Settings);

    await fireEvent.click(await screen.findByRole("button", { name: "Instalar" }));
    await waitFor(() => expect(counts["runtime_install"]).toBe(1));
    await emit("runtime://progress", { phase: { kind: "fetching", artifact: "main" }, done: 42, total: 100 });
    expect(await screen.findByText("Descargando llama.cpp… 42 %")).toBeInTheDocument();

    await fireEvent.click(screen.getByRole("button", { name: "Acerca de" }));
    await fireEvent.click(screen.getByRole("button", { name: "llama.cpp" }));

    expect(screen.getByText("Descargando llama.cpp… 42 %")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    expect(counts["runtime_hardware"]).toBe(1);
    expect(counts["runtime_status"]).toBe(1);
  });
});
