import { createSession, type Session } from "../domain/session.js";

export function openSession(id: string, userId: string): Session {
  return createSession(id, userId);
}
