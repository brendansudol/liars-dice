import { kickPlayer } from "@/lib/server/engine";
import { withRoomAction } from "@/lib/server/api";

// POST /api/rooms/[code]/kick — host removes a player. Body: { playerId }
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  return withRoomAction(req, code, (room, tokenHash) => {
    kickPlayer(room, tokenHash, String(body?.playerId ?? ""));
  });
}
