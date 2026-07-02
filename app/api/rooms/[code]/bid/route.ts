import { placeBid } from "@/lib/server/engine";
import { withRoomAction } from "@/lib/server/api";

// POST /api/rooms/[code]/bid — body: { quantity, face, version? }
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  return withRoomAction(req, code, (room, tokenHash) => {
    placeBid(
      room,
      tokenHash,
      Number(body?.quantity),
      Number(body?.face),
      typeof body?.version === "number" ? body.version : undefined,
    );
  });
}
