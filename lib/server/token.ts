// Device-token handling. The client keeps a random UUID in localStorage and
// sends it as `Authorization: Bearer <token>`; the server only ever stores and
// compares the SHA-256 hash.

import { createHash } from "node:crypto";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function tokenFromRequest(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length >= 16 && token.length <= 128 ? token : null;
}
