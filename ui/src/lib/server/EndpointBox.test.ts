import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import EndpointBox from "./EndpointBox.svelte";

afterEach(cleanup);

const URL = "http://127.0.0.1:9000/v1";

function stubClipboard(writeText: () => Promise<void>): void {
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
}

describe("EndpointBox", () => {
  it("copiar_fallido_avisa_y_no_confirma", async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error("denegado")));
    render(EndpointBox, { url: URL });

    await fireEvent.click(screen.getByRole("button", { name: "Copiar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo copiar");
    expect(screen.queryByText("Copiado")).not.toBeInTheDocument();
  });

  it("copiar_tras_un_fallo_confirma_y_quita_el_aviso", async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error("denegado")).mockResolvedValue(undefined);
    stubClipboard(writeText);
    render(EndpointBox, { url: URL });
    await fireEvent.click(screen.getByRole("button", { name: "Copiar" }));
    await screen.findByRole("alert");

    await fireEvent.click(screen.getByRole("button", { name: "Copiar" }));

    expect(await screen.findByText("Copiado")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("endpoint_compacto", () => {
    render(EndpointBox, { url: URL });

    const input = screen.getByLabelText("Endpoint");
    expect(input).toHaveClass("endpoint-url");
    expect(input).toHaveAttribute("readonly");
    expect(input).toHaveValue(URL);
    expect(screen.getByRole("button", { name: "Copiar" })).toHaveClass("button-secondary");
    expect(screen.getByRole("region", { name: "Dirección del servidor" })).toHaveClass("endpoint-box");
  });

  it("endpoint_sin_style", async () => {
    stubClipboard(vi.fn().mockResolvedValue(undefined));
    const { container } = render(EndpointBox, { url: URL });

    await fireEvent.click(screen.getByRole("button", { name: "Copiar" }));
    await screen.findByText("Copiado");

    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
