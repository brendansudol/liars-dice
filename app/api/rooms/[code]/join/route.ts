import { joinRoom } from "@/lib/server/engine";
import { withRoomAction } from "@/lib/server/api";

// POST /api/rooms/[code]/join — join, or rejoin an existing seat by token.
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const name = typeof body?.name === "string" ? body.name : "";
  return withRoomAction(req, code, (room, tokenHash) => {
    joinRoom(room, tokenHash, name, crypto.randomUUID());
  });
}
