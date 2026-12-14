import { errorMessage, isErrorPayload } from "../errors";
import type { HistoryApi } from "./api";
import type { TurnOutcome, TurnStarted } from "./types";

export type SessionKey = number;

export interface TurnPersisterDeps {
  api: Pick<HistoryApi, "startTurn" | "finishTurn" | "discardTurn">;
  /** Se llama una sola vez por sesión que falla. */
  onFailure: (message: string) => void;
  onTurnStarted: (requestId: number, started: TurnStarted) => void;
}

interface Session {
  conversationId: number | null;
  failed: boolean;
}

interface Turn {
  session: Session;
  /** `null` cuando el turno no llegó a guardarse. */
  assistantMessageId: Promise<number | null>;
}

function errorCode(error: unknown): string | null {
  return isErrorPayload(error) ? error.code : null;
}

/** Serializa las escrituras del historial para que un turno siempre se guarde en orden. */
export class TurnPersister {
  private readonly api: TurnPersisterDeps["api"];
  private readonly onFailure: (message: string) => void;
  private readonly onTurnStarted: (
    requestId: number,
    started: TurnStarted,
  ) => void;
  private readonly sessions = new Map<SessionKey, Session>();
  private readonly turns = new Map<string, Turn>();
  private nextSessionKey: SessionKey = 0;
  private tail: Promise<unknown> = Promise.resolve();

  constructor({ api, onFailure, onTurnStarted }: TurnPersisterDeps) {
    this.api = api;
    this.onFailure = onFailure;
    this.onTurnStarted = onTurnStarted;
  }

  newSession(existingId: number | null): SessionKey {
    const key = this.nextSessionKey++;
    this.sessions.set(key, { conversationId: existingId, failed: false });
    return key;
  }

  registerLoadedTurn(
    sessionKey: SessionKey,
    assistantMsgId: string,
    assistantMessageId: number,
  ): void {
    const session = this.sessionOf(sessionKey);
    this.turns.set(assistantMsgId, {
      session,
      assistantMessageId: Promise.resolve(assistantMessageId),
    });
  }

  beginTurn(
    sessionKey: SessionKey,
    requestId: number,
    assistantMsgId: string,
    userText: string,
  ): void {
    const session = this.sessionOf(sessionKey);
    const assistantMessageId = this.enqueue(() =>
      this.start(session, requestId, userText),
    );
    this.turns.set(assistantMsgId, { session, assistantMessageId });
  }

  finishTurn(assistantMsgId: string, outcome: TurnOutcome): void {
    this.writeTurn(assistantMsgId, (id) => this.api.finishTurn(id, outcome));
  }

  /** El turno sigue registrado tras `finishTurn`: reintentar descarta un turno ya terminado. */
  discardTurn(assistantMsgId: string): void {
    this.writeTurn(assistantMsgId, (id) => this.api.discardTurn(id));
    this.turns.delete(assistantMsgId);
  }

  /** Se resuelve cuando todas las tareas encoladas hasta ahora han terminado. */
  idle(): Promise<void> {
    return this.tail.then(() => undefined);
  }

  private sessionOf(key: SessionKey): Session {
    const session = this.sessions.get(key);
    if (!session) throw new Error(`Sesión de historial desconocida: ${key}`);
    return session;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.tail.then(task);
    this.tail = run;
    return run;
  }

  private async start(
    session: Session,
    requestId: number,
    userText: string,
  ): Promise<number | null> {
    if (session.failed) return null;
    try {
      const started = await this.api.startTurn(
        session.conversationId,
        userText,
      );
      session.conversationId = started.conversation.id;
      this.onTurnStarted(requestId, started);
      return started.assistant_message_id;
    } catch (error) {
      this.fail(session, error);
      return null;
    }
  }

  private writeTurn(
    assistantMsgId: string,
    write: (assistantMessageId: number) => Promise<void>,
  ): void {
    const turn = this.turns.get(assistantMsgId);
    if (!turn) return;
    void this.enqueue(async () => {
      const id = await turn.assistantMessageId;
      if (id === null || turn.session.failed) return;
      try {
        await write(id);
      } catch (error) {
        if (errorCode(error) !== "HistoryNotFound")
          this.fail(turn.session, error);
      }
    });
  }

  private fail(session: Session, error: unknown): void {
    if (session.failed) return;
    session.failed = true;
    if (errorCode(error) !== "HistoryUnavailable")
      this.onFailure(errorMessage(error));
  }
}
