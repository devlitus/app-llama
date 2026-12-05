import { describe, expect, it, vi } from "vitest";
import { createDeltaBatcher } from "./batcher";
import type { ChatEvent } from "./types";

function setup() {
  const frames: Array<() => void> = [];
  const schedule = vi.fn((callback: () => void) => {
    frames.push(callback);
  });
  const flush = vi.fn<(events: ChatEvent[]) => void>();
  const batcher = createDeltaBatcher(schedule, flush);
  const runFrame = () => frames.shift()?.();
  return { batcher, schedule, flush, runFrame };
}

const delta = (content: string): ChatEvent => ({ type: "Delta", content });
const reasoning = (content: string): ChatEvent => ({ type: "Reasoning", content });
const done: ChatEvent = { type: "Done", finish_reason: null, timings: null };

describe("createDeltaBatcher", () => {
  it("agrupador_fusiona_deltas_de_un_frame", () => {
    const { batcher, flush, runFrame } = setup();
    batcher.push(delta("a"));
    batcher.push(delta("b"));
    batcher.push(delta("c"));
    expect(flush).not.toHaveBeenCalled();
    runFrame();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(flush).toHaveBeenCalledWith([delta("abc")]);
  });

  it("agrupador_respeta_orden_razonamiento_contenido", () => {
    const { batcher, flush, runFrame } = setup();
    batcher.push(reasoning("r"));
    batcher.push(delta("a"));
    batcher.push(reasoning("s"));
    runFrame();
    expect(flush).toHaveBeenCalledWith([reasoning("r"), delta("a"), reasoning("s")]);
  });

  it("agrupador_vacia_pendientes_antes_del_terminal", () => {
    const { batcher, flush } = setup();
    batcher.push(delta("a"));
    batcher.push(done);
    expect(flush).toHaveBeenCalledTimes(1);
    expect(flush).toHaveBeenCalledWith([delta("a"), done]);
  });

  it("agrupador_programa_una_vez_por_frame", () => {
    const { batcher, schedule } = setup();
    for (let i = 0; i < 5; i += 1) {
      batcher.push(delta("x"));
    }
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it("agrupador_no_vacia_dos_veces_tras_un_terminal", () => {
    const { batcher, flush, runFrame } = setup();
    batcher.push(delta("a"));
    batcher.push(done);
    runFrame();
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("agrupador_programa_un_nuevo_frame_tras_vaciar", () => {
    const { batcher, schedule, runFrame } = setup();
    batcher.push(delta("a"));
    runFrame();
    batcher.push(delta("b"));
    expect(schedule).toHaveBeenCalledTimes(2);
  });

  it("agrupador_entrega_un_terminal_sin_pendientes", () => {
    const { batcher, flush } = setup();
    batcher.push(done);
    expect(flush).toHaveBeenCalledWith([done]);
  });
});
