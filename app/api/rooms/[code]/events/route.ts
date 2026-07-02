import { applyLazyRules, findPlayerByToken, toPublic } from "@/lib/server/engine";
import { getRoom, notifyRoom, subscribeRoom } from "@/lib/server/store";
import { hashToken } from "@/lib/server/token";

export const dynamic = "force-dynamic";

// GET /api/rooms/[code]/events?token=... — Server-Sent Events stream of public
// room snapshots. Fills the role of Supabase Realtime in the production
// architecture. The open connection doubles as presence: while a player's
// stream is alive they show as connected. Note: EventSource cannot set
// headers, so the device token rides in the query string here (and only here).
//
// Own dice are never pushed on this stream — clients fetch them via the
// authenticated GET sync.
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const room = getRoom(code);
  if (!room) return new Response("room not found", { status: 404 });

  const token = new URL(req.url).searchParams.get("token");
  const player = token ? findPlayerByToken(room, hashToken(token)) : null;

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = () => {
        const current = getRoom(code);
        if (!current) return;
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(toPublic(current))}\n\n`),
        );
      };

      const unsubscribe = subscribeRoom(code, send);

      if (player) {
        player.connected = true;
        player.disconnectedAt = null;
        room.version += 1;
        notifyRoom(room.code);
      } else {
        send(); // initial snapshot for spectating/unjoined viewers
      }

      // Heartbeat keeps proxies from closing the stream and gives the server
      // a tick to enforce lazy rules (turn timer) even when nobody is acting.
      const heartbeat = setInterval(() => {
        try {
          const current = getRoom(code);
          if (current && applyLazyRules(current)) notifyRoom(current.code);
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          cleanup();
        }
      }, 10_000);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        if (player) {
          const current = getRoom(code);
          const p = current?.players.find((pl) => pl.id === player.id);
          if (p) {
            p.connected = false;
            p.disconnectedAt = Date.now();
            current!.version += 1;
            notifyRoom(code);
          }
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
    },
    cancel() {
      cleanup();
    },
  });

  req.signal.addEventListener("abort", () => cleanup());

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
