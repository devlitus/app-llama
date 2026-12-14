import { describe, expect, it } from "vitest";
import { formatConversationDate } from "./format";

describe("formatConversationDate", () => {
  it("fecha_de_conversacion_en_utc", () => {
    expect(formatConversationDate(Date.UTC(2026, 11, 14, 9, 5), "UTC")).toBe("14/12/2026 09:05");
  });

  it("fecha_de_conversacion_medianoche", () => {
    expect(formatConversationDate(Date.UTC(2027, 0, 1, 0, 0), "UTC")).toBe("01/01/2027 00:00");
  });

  it("fecha_de_conversacion_respeta_zona", () => {
    expect(formatConversationDate(Date.UTC(2026, 11, 14, 23, 30), "Europe/Madrid")).toBe(
      "15/12/2026 00:30",
    );
  });
});
