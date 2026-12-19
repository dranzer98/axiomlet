import type { Session } from "../domain/session.js";

const sessions = new Map<string, Session>();

export function saveSession(session: Session): void {
  sessions.set(session.id, session);
}
