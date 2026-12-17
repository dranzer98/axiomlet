import { registerUser } from "../../src/application/service.js";

export function testRegisterUser(): void {
  const user = registerUser("1", "Ada");
  if (user.id !== "1") {
    throw new Error("expected id 1");
  }
}
