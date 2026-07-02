import { rematch } from "@/lib/server/engine";
import { withRoomAction } from "@/lib/server/api";

// POST /api/rooms/[code]/rematch — from `finished`: fresh game, spectators dealt in.
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  return withRoomAction(req, code, (room, tokenHash) => {
    rematch(room, tokenHash);
  });
}
