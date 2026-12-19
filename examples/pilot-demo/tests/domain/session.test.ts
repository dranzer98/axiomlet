import { createSession } from "../../src/domain/session.js";

export function testCreateSession(): void {
  const session = createSession("s1", "u1");
  if (session.userId !== "u1") {
    throw new Error("expected userId u1");
  }
}
