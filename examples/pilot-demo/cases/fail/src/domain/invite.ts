export interface Invite {
  email: string;
}

export function createInvite(email: string): Invite {
  return { email };
}
