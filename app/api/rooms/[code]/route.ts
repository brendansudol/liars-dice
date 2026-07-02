import { NextResponse } from "next/server";
import { applyLazyRules } from "@/lib/server/engine";
import { errorResponse, syncFor } from "@/lib/server/api";
import { getRoom, notifyRoom } from "@/lib/server/store";
import { hashToken, tokenFromRequest } from "@/lib/server/token";

// GET /api/rooms/[code] — full sync: public state + my dice. Called on load,
// focus, and after any 409.
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const room = getRoom(code);
  if (!room) return errorResponse("ROOM_NOT_FOUND");

  if (applyLazyRules(room)) notifyRoom(room.code);

  const token = tokenFromRequest(req);
  return NextResponse.json(syncFor(room, token ? hashToken(token) : null));
}
