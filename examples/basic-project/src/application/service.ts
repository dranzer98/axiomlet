import { createUser, type User } from "../domain/user.js";

export function registerUser(id: string, name: string): User {
  return createUser(id, name);
}
