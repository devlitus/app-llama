import { describe, expect, it, vi } from "vitest";
import type { RunningServerInfo, ServerState } from "../server/types";
import { RunningModel } from "./running-model.svelte";

const READY: ServerState = { Ready: { port: 8080 } };
const STARTING: ServerState = { Starting: { port: 8080 } };
const INFO: RunningServerInfo = { model_file: "a.gguf", ready: true, ctx_size: 8192, temperature: 0.8 };
const INFO_B: RunningServerInfo = { ...INFO, model_file: "b.gguf" };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("RunningModel", () => {
  it("running_model_pide_info_en_listo", async () => {
    const fetch = vi.fn(() => Promise.resolve<RunningServerInfo | null>(INFO));
    const model = new RunningModel(fetch);

    model.sync(READY);
    await flush();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(model.info).toEqual(INFO);
  });

  it("running_model_pide_info_en_carga", () => {
    const fetch = vi.fn(() => Promise.resolve<RunningServerInfo | null>(INFO));
    const model = new RunningModel(fetch);

    model.sync(STARTING);

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each<[string, ServerState]>([
    ["Stopped", "Stopped"],
    ["Stopping", "Stopping"],
    ["Error", { Error: { kind: "Exited", message: "x", suggested_port: null } }],
  ])("running_model_vacia_al_parar %s", async (_name, state) => {
    const fetch = vi.fn(() => Promise.resolve<RunningServerInfo | null>(INFO));
    const model = new RunningModel(fetch);
    model.sync(READY);
    await flush();

    model.sync(state);

    expect(model.info).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("running_model_respuesta_tardia_no_pisa", async () => {
    const pending = deferred<RunningServerInfo | null>();
    const model = new RunningModel(() => pending.promise);
    model.sync(READY);

    model.sync("Stopped");
    pending.resolve(INFO);
    await flush();

    expect(model.info).toBeNull();
  });

  it("running_model_ultima_consulta_gana", async () => {
    const first = deferred<RunningServerInfo | null>();
    const second = deferred<RunningServerInfo | null>();
    const answers = [first.promise, second.promise];
    const model = new RunningModel(() => answers.shift() ?? Promise.resolve(null));
    model.sync(STARTING);
    model.sync(READY);

    second.resolve(INFO_B);
    await flush();
    first.resolve(INFO);
    await flush();

    expect(model.info).toEqual(INFO_B);
  });

  it("running_model_rechazo_deja_null", async () => {
    const model = new RunningModel(() => Promise.reject(new Error("fallo")));

    model.sync(READY);
    await flush();

    expect(model.info).toBeNull();
  });

  it("running_model_rechazo_tras_info_vuelve_a_null", async () => {
    const answers = [Promise.resolve<RunningServerInfo | null>(INFO), Promise.reject(new Error("fallo"))];
    const model = new RunningModel(() => answers.shift() ?? Promise.resolve(null));

    model.sync(STARTING);
    await flush();
    expect(model.info).toEqual(INFO);

    model.sync(READY);
    await flush();
    expect(model.info).toBeNull();
  });
});
