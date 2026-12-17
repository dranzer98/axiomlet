import { createUser } from "../../src/domain/user.js";

export function testCreateUser(): void {
  const user = createUser("1", "Ada");
  if (user.name !== "Ada") {
    throw new Error("expected name Ada");
  }
}
