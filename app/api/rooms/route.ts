import { NextResponse } from "next/server";
import { joinRoom } from "@/lib/server/engine";
import { errorResponse, syncFor } from "@/lib/server/api";
import { createNewRoom, notifyRoom } from "@/lib/server/store";
import { hashToken, tokenFromRequest } from "@/lib/server/token";

// POST /api/rooms — create a room; the creator's token is bound as host.
export async function POST(req: Request) {
  const token = tokenFromRequest(req);
  if (!token) return errorResponse("NOT_IN_ROOM");
  const body = await req.json().catch(() => ({}));
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return errorResponse("NAME_REQUIRED");

  const room = createNewRoom();
  const tokenHash = hashToken(token);
  joinRoom(room, tokenHash, name, crypto.randomUUID());
  notifyRoom(room.code);
  return NextResponse.json(syncFor(room, tokenHash));
}
