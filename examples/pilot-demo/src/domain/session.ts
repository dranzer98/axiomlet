export interface Session {
  id: string;
  userId: string;
}

export function createSession(id: string, userId: string): Session {
  return { id, userId };
}
