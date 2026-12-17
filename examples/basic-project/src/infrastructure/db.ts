import type { User } from "../domain/user.js";

const users = new Map<string, User>();

export function connect(): { save(user: User): void } {
  return {
    save(user: User): void {
      users.set(user.id, user);
    },
  };
}
