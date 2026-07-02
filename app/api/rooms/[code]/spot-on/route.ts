import { spotOn } from "@/lib/server/engine";
import { withRoomAction } from "@/lib/server/api";

// POST /api/rooms/[code]/spot-on — exact call (only when enabled in settings).
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  return withRoomAction(req, code, (room, tokenHash) => {
    spotOn(room, tokenHash, typeof body?.version === "number" ? body.version : undefined);
  });
}
