import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import TokenSettings from "./TokenSettings.svelte";
import type { TokenStatus } from "./types";

afterEach(clearMocks);

const TOKEN = `hf_${"a1B2".repeat(9).slice(0, 34)}`;
const NO_TOKEN: TokenStatus = { present: false, user: null, invalid: false };

interface Calls {
  [cmd: string]: unknown[];
}

function mockHf(status: TokenStatus, handlers: Record<string, (args: unknown) => unknown> = {}): Calls {
  const calls: Calls = {};
  mockIPC((cmd, args) => {
    (calls[cmd] ??= []).push(args);
    if (cmd === "hf_token_status") return status;
    const handler = handlers[cmd];
    if (handler) return handler(args);
    return undefined;
  });
  return calls;
}

const CONNECTED: TokenStatus = { present: true, user: "ana", invalid: false };

function tokenField(label = "Token de acceso"): HTMLInputElement {
  return screen.getByLabelText(label) as HTMLInputElement;
}

async function typeAndSave(value: string): Promise<void> {
  await fireEvent.input(tokenField(), { target: { value } });
  await fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
}

describe("TokenSettings", () => {
  it("token_settings_save_valid", async () => {
    const calls = mockHf(NO_TOKEN, { hf_token_save: () => ({ name: "ana", role: "read" }) });
    render(TokenSettings);
    await screen.findByText("Sin token");

    await typeAndSave(TOKEN);

    expect(await screen.findByText("Conectado como ana")).toBeInTheDocument();
    expect(calls["hf_token_save"]).toEqual([{ token: TOKEN }]);
    expect(tokenField("Sustituir token").value).toBe("");
    expect(tokenField("Sustituir token").type).toBe("password");
  });

  it("token_con_bom_y_nel_se_envia_recortado", async () => {
    const calls = mockHf(NO_TOKEN, { hf_token_save: () => ({ name: "ana", role: "read" }) });
    render(TokenSettings);
    await screen.findByText("Sin token");

    await typeAndSave("﻿" + TOKEN + "\u0085");

    expect(await screen.findByText("Conectado como ana")).toBeInTheDocument();
    expect(calls["hf_token_save"]).toEqual([{ token: TOKEN }]);
  });

  it("token_settings_invalid_format_no_call", async () => {
    const calls = mockHf(NO_TOKEN);
    render(TokenSettings);
    await screen.findByText("Sin token");

    await typeAndSave("abc");

    expect(
      await screen.findByText("El token debe empezar por hf_ y tener al menos 30 caracteres alfanuméricos más"),
    ).toBeInTheDocument();
    expect(calls["hf_token_save"]).toBeUndefined();
  });

  it("token_settings_unauthorized", async () => {
    mockHf(NO_TOKEN, {
      hf_token_save: () => {
        throw { code: "Unauthorized", message: "Acceso denegado: revisa tu token" };
      },
    });
    render(TokenSettings);
    await screen.findByText("Sin token");

    await typeAndSave(TOKEN);

    expect(await screen.findByRole("alert")).toHaveTextContent("Token no válido");
    expect(screen.getByText("Sin token")).toBeInTheDocument();
  });

  it("token_settings_other_error", async () => {
    mockHf(NO_TOKEN, {
      hf_token_save: () => {
        throw { code: "Secret", message: "No se pudo acceder al llavero del sistema" };
      },
    });
    render(TokenSettings);
    await screen.findByText("Sin token");

    await typeAndSave(TOKEN);

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo acceder al llavero del sistema");
  });

  it("token_settings_delete", async () => {
    const calls = mockHf({ present: true, user: "ana", invalid: false });
    render(TokenSettings);
    await screen.findByText("Conectado como ana");

    await fireEvent.click(screen.getByRole("button", { name: "Borrar token" }));

    expect(await screen.findByText("Sin token")).toBeInTheDocument();
    expect(calls["hf_token_delete"]).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Borrar token" })).not.toBeInTheDocument();
    expect(tokenField().id).toBe("hf-token");
  });

  it("token_settings_revoked", async () => {
    mockHf({ present: true, user: null, invalid: true });
    render(TokenSettings);

    expect(await screen.findByText("Token no válido")).toBeInTheDocument();
  });

  it("token_settings_unverified", async () => {
    mockHf({ present: true, user: null, invalid: false });
    render(TokenSettings);

    expect(await screen.findByText("Token guardado (sin verificar)")).toBeInTheDocument();
  });

  it("token_settings_buttons_disabled_while_saving", async () => {
    let release: (value: unknown) => void = () => {};
    const pending = new Promise((resolve) => (release = resolve));
    mockHf(CONNECTED, { hf_token_save: () => pending });
    render(TokenSettings);
    await screen.findByText("Conectado como ana");

    await fireEvent.input(tokenField("Sustituir token"), { target: { value: TOKEN } });
    await fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Borrar token" })).toBeDisabled();
    release({ name: "ana", role: "read" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Borrar token" })).toBeEnabled());
  });

  it("token_not_persisted_in_local_storage", async () => {
    mockHf(NO_TOKEN, { hf_token_save: () => ({ name: "ana", role: "read" }) });
    render(TokenSettings);
    await screen.findByText("Sin token");
    const before = localStorage.length;

    await typeAndSave(TOKEN);
    await screen.findByText("Conectado como ana");

    expect(localStorage.length).toBe(before);
  });

  it("token_avisa_del_estado_al_cargar", async () => {
    mockHf(NO_TOKEN);
    const onStatusChange = vi.fn();

    render(TokenSettings, { onStatusChange });

    await waitFor(() => expect(onStatusChange).toHaveBeenCalled());
    expect(onStatusChange.mock.calls).toEqual([[NO_TOKEN]]);
  });

  it("token_comprobando_mientras_carga", async () => {
    mockIPC((cmd) => (cmd === "hf_token_status" ? new Promise(() => {}) : undefined));
    const { container } = render(TokenSettings);

    const title = container.querySelector(".settings-card .settings-card-title");
    expect(title?.textContent).toBe("Comprobando…");
    expect(title?.querySelector("span.settings-dot-neutral")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Borrar token" })).toBeNull();
    expect(tokenField().id).toBe("hf-token");
  });

  it("token_fallo_al_cargar", async () => {
    mockIPC((cmd) => {
      if (cmd === "hf_token_status") throw { code: "Secret", message: "Llavero bloqueado" };
      return undefined;
    });
    render(TokenSettings);

    expect(await screen.findByText("No se pudo comprobar el token")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Llavero bloqueado");
    expect(screen.queryByRole("button", { name: "Borrar token" })).toBeNull();
    expect(tokenField().id).toBe("hf-token");
  });

  it("token_respuesta_inicial_tardia_no_pisa", async () => {
    let release: (value: unknown) => void = () => {};
    const pending = new Promise((resolve) => (release = resolve));
    mockIPC((cmd) => {
      if (cmd === "hf_token_status") return pending;
      if (cmd === "hf_token_save") return { name: "ana", role: "read" };
      return undefined;
    });
    const onStatusChange = vi.fn();
    render(TokenSettings, { onStatusChange });

    await typeAndSave(TOKEN);
    await screen.findByText("Conectado como ana");
    release(NO_TOKEN);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByText("Conectado como ana")).toBeInTheDocument();
    expect(onStatusChange.mock.calls).toEqual([[CONNECTED]]);
  });

  it("token_fallo_inicial_tardio_no_pisa", async () => {
    let fail: (failure: unknown) => void = () => {};
    const pending = new Promise((_, reject) => (fail = reject));
    mockIPC((cmd) => {
      if (cmd === "hf_token_status") return pending;
      if (cmd === "hf_token_save") return { name: "ana", role: "read" };
      return undefined;
    });
    render(TokenSettings);

    await typeAndSave(TOKEN);
    await screen.findByText("Conectado como ana");
    fail({ code: "Network", message: "Sin conexión" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByText("Conectado como ana")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("token_fallo_inicial_durante_guardado_no_deja_alerta", async () => {
    let fail: (failure: unknown) => void = () => {};
    const initial = new Promise((_, reject) => (fail = reject));
    let release: (value: unknown) => void = () => {};
    const saving = new Promise((resolve) => (release = resolve));
    mockIPC((cmd) => {
      if (cmd === "hf_token_status") return initial;
      if (cmd === "hf_token_save") return saving;
      return undefined;
    });
    render(TokenSettings);

    await typeAndSave(TOKEN);
    fail({ code: "Network", message: "Sin conexión" });
    await screen.findByRole("alert");
    release({ name: "ana", role: "read" });

    expect(await screen.findByText("Conectado como ana")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  async function expectAlertToSurviveInitialStatus(value: string, message: string): Promise<void> {
    let release: (value: unknown) => void = () => {};
    const initial = new Promise((resolve) => (release = resolve));
    mockIPC((cmd) => {
      if (cmd === "hf_token_status") return initial;
      if (cmd === "hf_token_save") throw { code: "Unauthorized", message: "Acceso denegado: revisa tu token" };
      return undefined;
    });
    render(TokenSettings);

    await typeAndSave(value);
    await screen.findByRole("alert");
    release(NO_TOKEN);
    await screen.findByText("Sin token");

    expect(screen.getByRole("alert")).toHaveTextContent(message);
  }

  it("token_guardado_rechazado_conserva_alerta_al_llegar_estado_inicial", async () => {
    await expectAlertToSurviveInitialStatus(TOKEN, "Token no válido");
  });

  it("token_aviso_de_formato_sobrevive_al_estado_inicial", async () => {
    await expectAlertToSurviveInitialStatus(
      "abc",
      "El token debe empezar por hf_ y tener al menos 30 caracteres alfanuméricos más",
    );
  });

  it.each([
    ["token_guardado_rechazado_conserva_alerta_si_falla_la_carga", TOKEN, "Token no válido"],
    [
      "token_aviso_de_formato_sobrevive_si_falla_la_carga",
      "abc",
      "El token debe empezar por hf_ y tener al menos 30 caracteres alfanuméricos más",
    ],
  ])("%s", async (_name, value, message) => {
    let fail: (failure: unknown) => void = () => {};
    const initial = new Promise((_, reject) => (fail = reject));
    mockIPC((cmd) => {
      if (cmd === "hf_token_status") return initial;
      if (cmd === "hf_token_save") throw { code: "Unauthorized", message: "Acceso denegado: revisa tu token" };
      return undefined;
    });
    render(TokenSettings);

    await typeAndSave(value);
    await screen.findByRole("alert");
    fail({ code: "Network", message: "Sin conexión" });

    expect(await screen.findByText("No se pudo comprobar el token")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });

  it("token_se_reactiva_tras_guardado_fallido", async () => {
    mockHf(CONNECTED, {
      hf_token_save: () => {
        throw { code: "Secret", message: "No se pudo acceder al llavero del sistema" };
      },
    });
    render(TokenSettings);
    await screen.findByText("Conectado como ana");
    await fireEvent.input(tokenField("Sustituir token"), { target: { value: TOKEN } });
    await fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await screen.findByRole("alert");

    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Borrar token" })).toBeEnabled();
  });

  it("token_se_reactiva_tras_borrado_fallido", async () => {
    mockHf(CONNECTED, {
      hf_token_delete: () => {
        throw { code: "Secret", message: "No se pudo acceder al llavero del sistema" };
      },
    });
    render(TokenSettings);
    await screen.findByText("Conectado como ana");
    await fireEvent.click(screen.getByRole("button", { name: "Borrar token" }));
    await screen.findByRole("alert");

    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Borrar token" })).toBeEnabled();
  });

  it("token_intro_guarda", async () => {
    const calls = mockHf(NO_TOKEN, { hf_token_save: () => ({ name: "ana", role: "read" }) });
    const { container } = render(TokenSettings);
    await screen.findByText("Sin token");

    await fireEvent.input(tokenField(), { target: { value: TOKEN } });
    await fireEvent.submit(container.querySelector("form.settings-token-row") as HTMLFormElement);

    expect(await screen.findByText("Conectado como ana")).toBeInTheDocument();
    expect(calls["hf_token_save"]).toEqual([{ token: TOKEN }]);
    expect(screen.getByRole("button", { name: "Guardar" })).toHaveAttribute("type", "submit");
  });

  it("token_avisa_al_guardar_y_borrar", async () => {
    mockHf(NO_TOKEN, { hf_token_save: () => ({ name: "ana", role: "read" }), hf_token_delete: () => undefined });
    const onStatusChange = vi.fn();
    render(TokenSettings, { onStatusChange });
    await screen.findByText("Sin token");

    await typeAndSave(TOKEN);
    await fireEvent.click(await screen.findByRole("button", { name: "Borrar token" }));

    await waitFor(() => expect(screen.getByText("Sin token")).toBeInTheDocument());
    expect(onStatusChange.mock.calls).toEqual([
      [NO_TOKEN],
      [{ present: true, user: "ana", invalid: false }],
      [NO_TOKEN],
    ]);
  });

  it("token_tarjeta_conectado", async () => {
    mockHf(CONNECTED);
    const { container } = render(TokenSettings);
    await screen.findByText("Conectado como ana");

    const title = container.querySelector(".settings-card .settings-card-title");
    expect(title?.textContent).toBe("Conectado como ana");
    expect(title?.querySelector("span.settings-dot-success")).not.toBeNull();
    const button = screen.getByRole("button", { name: "Borrar token" });
    expect(button.className).toBe("button-secondary settings-danger-button");
    expect(button.closest(".settings-card")).not.toBeNull();
  });

  it("token_sin_guardar_sin_borrar", async () => {
    mockHf(NO_TOKEN);
    const { container } = render(TokenSettings);
    await screen.findByText("Sin token");

    const title = container.querySelector(".settings-card .settings-card-title");
    expect(title?.textContent).toBe("Sin token");
    expect(title?.querySelector("span.settings-dot-neutral")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Borrar token" })).toBeNull();
    expect(tokenField().tagName).toBe("INPUT");
    expect(tokenField().type).toBe("password");
  });

  it("token_campo_sustituir", async () => {
    mockHf(CONNECTED);
    render(TokenSettings);
    await screen.findByText("Conectado como ana");

    expect(tokenField("Sustituir token").id).toBe("hf-token");
    expect(screen.queryByLabelText("Token de acceso")).toBeNull();
  });

  it("token_nota_de_ayuda", async () => {
    mockHf(NO_TOKEN);
    const { container } = render(TokenSettings);
    await screen.findByText("Sin token");

    expect(container.querySelector("p.settings-help")?.textContent).toBe(
      "Los tokens de Hugging Face empiezan por hf_. Se guardan en el llavero del sistema, no en la app.",
    );
  });

  it("token_error_con_clase", async () => {
    mockHf(NO_TOKEN, {
      hf_token_save: () => {
        throw { code: "Unauthorized", message: "Acceso denegado: revisa tu token" };
      },
    });
    render(TokenSettings);
    await screen.findByText("Sin token");

    await typeAndSave(TOKEN);

    const alert = await screen.findByRole("alert");
    expect(alert.className).toBe("error-text");
    expect(alert.textContent).toBe("Token no válido");
  });

  it("token_sin_style", async () => {
    mockHf(CONNECTED, {
      hf_token_save: () => {
        throw { code: "Secret", message: "No se pudo acceder al llavero del sistema" };
      },
    });
    const { container } = render(TokenSettings);
    await screen.findByText("Conectado como ana");
    await fireEvent.input(tokenField("Sustituir token"), { target: { value: TOKEN } });
    await fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await screen.findByRole("alert");

    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
