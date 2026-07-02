import { challenge } from "@/lib/server/engine";
import { withRoomAction } from "@/lib/server/api";

// POST /api/rooms/[code]/challenge — call "Liar!" on the current bid.
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  return withRoomAction(req, code, (room, tokenHash) => {
    challenge(room, tokenHash, typeof body?.version === "number" ? body.version : undefined);
  });
}
