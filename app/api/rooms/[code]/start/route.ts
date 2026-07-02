import { startGame } from "@/lib/server/engine";
import { withRoomAction } from "@/lib/server/api";

// POST /api/rooms/[code]/start — host locks seats and deals round 1.
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  return withRoomAction(req, code, (room, tokenHash) => {
    startGame(room, tokenHash);
  });
}
