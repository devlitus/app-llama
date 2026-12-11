import { fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import { afterEach, describe, expect, it, vi } from "vitest";
import RuntimeSettings from "./RuntimeSettings.svelte";
import type { ActiveRuntime, HardwareInfo, RuntimeStatus, UpdateInfo } from "./types";
import { backendOptions } from "./view-model";

afterEach(clearMocks);

const HARDWARE: HardwareInfo = {
  os: "Windows",
  arch: "X86_64",
  avx2: true,
  avx512: false,
  gpus: [{ name: "NVIDIA GeForce RTX 4070", vram_mib: 12282 }],
  driver_cuda: { major: 13, minor: 5 },
  vulkan_available: true,
  metal: false,
  ram_bytes: 34359738368,
};

const EXTERNAL: RuntimeStatus = {
  Ready: {
    source: "External",
    backend: null,
    server_path: "D:\\bin\\llama-server.exe",
    version: { build: 12000, commit: "def" },
  },
};

const CUDA_13 = { Cuda: { major: 13, minor: 5 } } as const;

function managed(build: number, backend: ActiveRuntime["backend"]): RuntimeStatus {
  return {
    Ready: {
      source: { Managed: { tag: `b${build}` } },
      backend,
      server_path: "C:\\llama\\llama-server.exe",
      version: { build, commit: "abc" },
    },
  };
}

function updateInfo(overrides: Partial<UpdateInfo>): UpdateInfo {
  return {
    installed: 12780,
    latest: 12780,
    latest_tag: "b12780",
    available_backends: [],
    update_available: false,
    ...overrides,
  };
}

function expectRadioNames(names: string[]): void {
  const radios = screen.getAllByRole("radio");
  expect(radios).toHaveLength(names.length);
  radios.forEach((radio, index) => expect(radio).toHaveAccessibleName(names[index]));
}

function expectRadioDescriptions(descriptions: string[]): void {
  const radios = screen.getAllByRole("radio");
  expect(radios).toHaveLength(descriptions.length);
  radios.forEach((radio, index) => expect(radio).toHaveAccessibleDescription(descriptions[index]));
}

function expectEnabled(name: string): Promise<void> {
  return waitFor(() => expect(screen.getByRole("button", { name })).toBeEnabled());
}

describe("RuntimeSettings", () => {
  it("runtime_settings_muestra_estado", async () => {
    mockIPC((cmd) => (cmd === "runtime_hardware" ? HARDWARE : "NotInstalled"));

    render(RuntimeSettings);

    expect(await screen.findByText("No instalado")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Instalar" })).toBeEnabled();
    expect(await screen.findByText(/NVIDIA GeForce RTX 4070 \(12 GB\)/)).toBeInTheDocument();
  });

  it("runtime_settings_error_backend", async () => {
    mockIPC((cmd) => {
      if (cmd === "runtime_hardware") return HARDWARE;
      throw { code: "Io", message: "No se pudo leer el estado del runtime" };
    });

    render(RuntimeSettings);

    expect(await screen.findByText("No se pudo leer el estado del runtime")).toBeInTheDocument();
  });

  it("runtime_settings_busca_actualizaciones", async () => {
    const info: UpdateInfo = {
      installed: null,
      latest: 12780,
      latest_tag: "b12780",
      available_backends: ["Vulkan"],
      update_available: true,
    };
    mockIPC((cmd) => {
      if (cmd === "runtime_hardware") return HARDWARE;
      if (cmd === "runtime_check_update") return info;
      return {
        Ready: {
          source: "External",
          backend: null,
          server_path: "D:\\bin\\llama-server.exe",
          version: { build: 12000, commit: "def" },
        },
      };
    });

    render(RuntimeSettings);
    await fireEvent.click(await screen.findByRole("button", { name: "Buscar actualizaciones" }));

    await expectEnabled("Actualizar a b12780");
  });

  it("runtime_settings_instalar_y_cancelar", async () => {
    const calls: string[] = [];
    let rejectInstall: (reason: unknown) => void = () => {};
    mockIPC(
      (cmd) => {
        calls.push(cmd);
        if (cmd === "runtime_hardware") return HARDWARE;
        if (cmd === "runtime_install") {
          return new Promise((_resolve, reject) => (rejectInstall = reject));
        }
        return "NotInstalled";
      },
      { shouldMockEvents: true },
    );
    const progress = (done: number) => ({
      phase: { kind: "fetching", artifact: "main" },
      done,
      total: 100,
    });

    const { container } = render(RuntimeSettings);
    await fireEvent.click(await screen.findByRole("button", { name: "Instalar" }));
    await waitFor(() => expect(calls).toContain("runtime_install"));
    await emit("runtime://progress", progress(42));

    const progressBox = await waitFor(() => {
      const box = container.querySelector<HTMLElement>(".settings-progress");
      expect(box).not.toBeNull();
      return box as HTMLElement;
    });
    const inProgress = within(progressBox);
    expect(await inProgress.findByText("Descargando llama.cpp… 42 %")).toBeInTheDocument();
    expect(progressBox.querySelector("progress")).toHaveAttribute("value", "42");
    expect(inProgress.getByRole("button", { name: "Cancelar" })).toHaveClass("button-secondary");
    await fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(calls).toContain("runtime_cancel_install");

    rejectInstall({ code: "Cancelled", message: "Instalación cancelada" });

    expect(await screen.findByText("Instalación cancelada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument();
    await expectEnabled("Instalar");
    await emit("runtime://progress", progress(77));
    expect(screen.queryByText(/77 %/)).not.toBeInTheDocument();
  });

  it("runtime_settings_busy_bloquea_acciones", async () => {
    let answerCheck: (info: UpdateInfo) => void = () => {};
    mockIPC((cmd) => {
      if (cmd === "runtime_hardware") return HARDWARE;
      if (cmd === "runtime_check_update") return new Promise((resolve) => (answerCheck = resolve));
      return {
        Ready: {
          source: "External",
          backend: null,
          server_path: "D:\\bin\\llama-server.exe",
          version: { build: 12000, commit: "def" },
        },
      };
    });

    render(RuntimeSettings);
    await fireEvent.click(await screen.findByRole("button", { name: "Buscar actualizaciones" }));

    expect(screen.getByRole("button", { name: "Usar binario existente…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Buscar actualizaciones" })).toBeDisabled();
    expect(screen.getByRole("group", { name: "Backend" })).toBeDisabled();
    answerCheck({
      installed: null,
      latest: 12780,
      latest_tag: "b12780",
      available_backends: ["Vulkan"],
      update_available: true,
    });
    await expectEnabled("Actualizar a b12780");
    await expectEnabled("Usar binario existente…");
    expect(screen.getByRole("group", { name: "Backend" })).toBeEnabled();
  });

  it("runtime_aviso_backends", async () => {
    const hint = 'Pulsa "Buscar actualizaciones" para ver los backends disponibles.';
    const calls: string[] = [];
    mockIPC((cmd) => {
      calls.push(cmd);
      if (cmd === "runtime_hardware") return HARDWARE;
      if (cmd === "runtime_check_update") {
        return {
          installed: null,
          latest: 12000,
          latest_tag: "b12000",
          available_backends: [{ Cuda: { major: 13, minor: 5 } }, "Vulkan", { Cpu: { isa: "Avx2" } }],
          update_available: false,
        } satisfies UpdateInfo;
      }
      return {
        Ready: {
          source: "External",
          backend: null,
          server_path: "D:\\bin\\llama-server.exe",
          version: { build: 12000, commit: "def" },
        },
      };
    });

    render(RuntimeSettings);
    expect(await screen.findByText(hint)).toBeInTheDocument();
    expectRadioNames(["Automático"]);
    expect(screen.getByRole("group", { name: "Backend" })).toHaveAccessibleDescription(hint);
    expect(calls).not.toContain("runtime_check_update");

    await fireEvent.click(await screen.findByRole("button", { name: "Buscar actualizaciones" }));

    await waitFor(() => expect(screen.queryByText(hint)).not.toBeInTheDocument());
    expectRadioNames(["Automático", "CUDA 13.5", "Vulkan", "CPU"]);
    expect(calls.filter((cmd) => cmd === "runtime_check_update")).toHaveLength(1);
  });

  it("runtime_avisa_del_estado", async () => {
    mockIPC((cmd) => (cmd === "runtime_hardware" ? HARDWARE : "NotInstalled"));
    const onStatusChange = vi.fn();

    render(RuntimeSettings, { onStatusChange });

    await screen.findByRole("button", { name: "Instalar" });
    expect(onStatusChange.mock.calls).toEqual([["NotInstalled"]]);
  });

  it("runtime_avisa_tras_usar_externo", async () => {
    let statusCalls = 0;
    mockIPC((cmd) => {
      if (cmd === "runtime_hardware") return HARDWARE;
      if (cmd === "plugin:dialog|open") return "D:\\bin\\llama-server.exe";
      if (cmd === "runtime_use_external") return undefined;
      statusCalls += 1;
      return statusCalls === 1 ? "NotInstalled" : EXTERNAL;
    });
    const onStatusChange = vi.fn();

    render(RuntimeSettings, { onStatusChange });
    await screen.findByRole("button", { name: "Instalar" });
    await fireEvent.click(screen.getByRole("button", { name: "Usar binario existente…" }));

    await waitFor(() => expect(onStatusChange.mock.calls).toEqual([["NotInstalled"], [EXTERNAL]]));
  });

  it("runtime_tarjeta_de_estado", async () => {
    mockIPC((cmd) => (cmd === "runtime_hardware" ? HARDWARE : managed(12780, CUDA_13)));

    const { container } = render(RuntimeSettings);

    const button = await screen.findByRole("button", { name: "Buscar actualizaciones" });
    const title = container.querySelector(".settings-card .settings-card-title");
    expect(title?.textContent?.trim()).toBe("Instalado · b12780");
    expect(title?.querySelector(".settings-dot-success")).not.toBeNull();
    expect(container.querySelector(".settings-card-detail")?.textContent).toBe("CUDA 13.5 · gestionado");
    expect(button.closest(".settings-card")).not.toBeNull();
    expect(button).toHaveClass("button-primary");
  });

  it("runtime_tarjeta_no_instalado", async () => {
    mockIPC((cmd) => (cmd === "runtime_hardware" ? HARDWARE : "NotInstalled"));

    const { container } = render(RuntimeSettings);

    const button = await screen.findByRole("button", { name: "Instalar" });
    const title = container.querySelector(".settings-card-title");
    expect(title?.textContent?.trim()).toBe("No instalado");
    expect(title?.querySelector(".settings-dot-warning")).not.toBeNull();
    expect(container.querySelector(".settings-card-detail")?.textContent).toBe(
      "Instala llama.cpp para poder ejecutar modelos.",
    );
    expect(button).toHaveClass("button-primary");
  });

  it("runtime_al_dia_secundario", async () => {
    mockIPC((cmd) => {
      if (cmd === "runtime_hardware") return HARDWARE;
      if (cmd === "runtime_check_update") return updateInfo({ available_backends: [{ Cpu: { isa: "Avx2" } }] });
      return managed(12780, { Cpu: { isa: "Avx2" } });
    });

    render(RuntimeSettings);
    await fireEvent.click(await screen.findByRole("button", { name: "Buscar actualizaciones" }));

    const button = await screen.findByRole("button", { name: "Al día" });
    expect(button).toBeDisabled();
    expect(button).toHaveClass("button-secondary");
    expect(button).not.toHaveClass("button-primary");
  });

  it("runtime_chips_de_hardware", async () => {
    mockIPC((cmd) => (cmd === "runtime_hardware" ? HARDWARE : "NotInstalled"));

    render(RuntimeSettings);

    const list = await screen.findByRole("list", { name: "Hardware detectado" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "AVX2",
      "NVIDIA GeForce RTX 4070 (12 GB)",
      "CUDA 13.5",
      "Vulkan",
    ]);
    for (const item of items) expect(item).toHaveClass("settings-chip");
  });

  it("runtime_chips_con_gpus_repetidas", async () => {
    const gpu = { name: "NVIDIA GeForce RTX 3090", vram_mib: 24576 };
    const twoGpus: HardwareInfo = { ...HARDWARE, gpus: [gpu, gpu] };
    mockIPC((cmd) => (cmd === "runtime_hardware" ? twoGpus : "NotInstalled"));

    render(RuntimeSettings);

    const list = await screen.findByRole("list", { name: "Hardware detectado" });
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "AVX2",
      "NVIDIA GeForce RTX 3090 (24 GB)",
      "NVIDIA GeForce RTX 3090 (24 GB)",
      "CUDA 13.5",
      "Vulkan",
    ]);
  });

  it("runtime_backends_en_tarjetas", async () => {
    const info = updateInfo({ available_backends: [CUDA_13, "Vulkan", { Cpu: { isa: "Avx2" } }] });
    mockIPC((cmd) => {
      if (cmd === "runtime_hardware") return HARDWARE;
      if (cmd === "runtime_check_update") return info;
      return EXTERNAL;
    });

    render(RuntimeSettings);
    await fireEvent.click(await screen.findByRole("button", { name: "Buscar actualizaciones" }));

    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(4));
    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("name"))).toEqual(Array(4).fill("runtime-backend"));
    expectRadioNames(["Automático", "CUDA 13.5", "Vulkan", "CPU"]);
    expectRadioDescriptions(backendOptions(info).map((option) => option.hint));
    expect(screen.getByRole("radio", { name: "Automático" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Vulkan" })).not.toBeChecked();
  });

  it("runtime_elegir_backend_cambia_la_accion", async () => {
    mockIPC((cmd) => {
      if (cmd === "runtime_hardware") return HARDWARE;
      if (cmd === "runtime_check_update") {
        return updateInfo({ installed: 12000, available_backends: [CUDA_13, "Vulkan", { Cpu: { isa: "Avx2" } }] });
      }
      return managed(12000, CUDA_13);
    });

    render(RuntimeSettings);
    await fireEvent.click(await screen.findByRole("button", { name: "Buscar actualizaciones" }));
    await fireEvent.click(await screen.findByRole("radio", { name: "Vulkan" }));

    expect(await screen.findByRole("button", { name: "Instalar Vulkan" })).toBeEnabled();
  });

  it("runtime_pie_binario_externo", async () => {
    mockIPC((cmd) => (cmd === "runtime_hardware" ? HARDWARE : "NotInstalled"));

    const { container } = render(RuntimeSettings);

    const button = await screen.findByRole("button", { name: "Usar binario existente…" });
    const footer = container.querySelector(".settings-external");
    expect(footer?.querySelector("p")?.textContent).toBe(
      "¿Ya tienes un llama-server compilado? Úsalo en lugar del gestionado.",
    );
    expect(footer?.contains(button)).toBe(true);
    expect(button).toHaveClass("button-secondary");
  });

  it("runtime_error_con_clase", async () => {
    mockIPC((cmd) => {
      if (cmd === "runtime_hardware") return HARDWARE;
      throw { code: "Io", message: "No se pudo leer el estado del runtime" };
    });

    render(RuntimeSettings);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("error-text");
    expect(alert.textContent).toBe("No se pudo leer el estado del runtime");
  });

  it("runtime_sin_style", async () => {
    mockIPC(
      (cmd) => {
        if (cmd === "runtime_hardware") return HARDWARE;
        if (cmd === "runtime_check_update") return updateInfo({ available_backends: ["Vulkan"] });
        if (cmd === "runtime_install") return new Promise(() => {});
        return managed(12000, CUDA_13);
      },
      { shouldMockEvents: true },
    );

    const { container } = render(RuntimeSettings);
    await fireEvent.click(await screen.findByRole("button", { name: "Buscar actualizaciones" }));
    await fireEvent.click(await screen.findByRole("radio", { name: "Vulkan" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Instalar Vulkan" }));
    await emit("runtime://progress", { phase: { kind: "fetching", artifact: "main" }, done: 42, total: 100 });
    await screen.findByText("Descargando llama.cpp… 42 %");

    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
