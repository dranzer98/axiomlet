import { openSession } from "../../src/application/session-service.js";

export function testOpenSession(): void {
  const session = openSession("s1", "u1");
  if (session.id !== "s1") {
    throw new Error("expected id s1");
  }
}
