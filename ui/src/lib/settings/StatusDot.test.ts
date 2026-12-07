import { render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import StatusDot from "./StatusDot.svelte";
import type { StatusTone } from "./view-model";

const TONES: StatusTone[] = ["success", "warning", "danger", "neutral"];

describe("StatusDot", () => {
  it.each(TONES)("punto_con_su_tono: %s", (tone) => {
    const { container } = render(StatusDot, { tone });

    const dots = container.querySelectorAll("span");
    expect(dots).toHaveLength(1);
    expect(dots[0].className).toBe(`settings-dot settings-dot-${tone}`);
    expect(dots[0].getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
