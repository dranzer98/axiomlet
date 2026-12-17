import { createUser } from "@app/domain/user.js";
import { connect } from "@app/infra/db.js";
import type { User } from "@exact";

export function run(): void {
  createUser("1");
  connect();
  void null as unknown as User;
}
