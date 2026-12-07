import { fireEvent, render, screen } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import Settings from "./Settings.svelte";
import { SETTINGS_SECTIONS } from "../lib/settings/view-model";

afterEach(clearMocks);

const APP_INFO = () => ({ name: "app-llama", version: "0.1.0" });
const NAV_NAME = "Apartados de Ajustes";
const LABELS = ["llama.cpp", "Hugging Face", "Almacenamiento", "Acerca de"];

function mockCommands(appInfo: () => unknown): void {
  mockIPC((cmd) => {
    switch (cmd) {
      case "app_info":
        return appInfo();
      case "runtime_hardware":
        return {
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
      case "hf_token_status":
        return { present: false, user: null, invalid: false };
      default:
        return "NotInstalled";
    }
  });
}

function navButtons(): HTMLElement[] {
  const nav = screen.getByRole("navigation", { name: NAV_NAME });
  return Array.from(nav.querySelectorAll("button"));
}

function sections(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(".settings-panel > section.settings-section"));
}

describe("Settings", () => {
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
    expect(await screen.findByText("Sin token")).toBeInTheDocument();
  });

  it("ajustes_sin_style", async () => {
    mockCommands(APP_INFO);
    const { container } = render(Settings);

    for (const label of LABELS) {
      await fireEvent.click(screen.getByRole("button", { name: label }));
      expect(container.querySelectorAll("[style]").length).toBe(0);
    }
  });
});
