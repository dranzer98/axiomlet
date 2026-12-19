import { createInvite } from "../../src/domain/invite.js";

export function testCreateInvite(): void {
  const invite = createInvite("ada@example.test");
  if (invite.email !== "ada@example.test") {
    throw new Error("expected invite email");
  }
}
