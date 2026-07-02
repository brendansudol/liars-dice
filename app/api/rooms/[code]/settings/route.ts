import { updateSettings } from "@/lib/server/engine";
import { withRoomAction } from "@/lib/server/api";

// PATCH /api/rooms/[code]/settings — host-only, lobby-only.
export async function PATCH(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  return withRoomAction(req, code, (room, tokenHash) => {
    updateSettings(room, tokenHash, body ?? {});
  });
}
