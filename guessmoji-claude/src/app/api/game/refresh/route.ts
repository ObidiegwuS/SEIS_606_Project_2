import { NextResponse, type NextRequest } from "next/server";
import { isCategory } from "@/lib/game/categories";
import { resetCategory } from "@/server/progress";
import { requireUser } from "@/server/requireUser";

const noStore = { "Cache-Control": "no-store" };

/**
 * Refresh one category for the logged-in player: clears that category's
 * points and progress at every difficulty and reshuffles its puzzles.
 * The user comes from the session only, so players can only reset their own data.
 */
export async function POST(request: NextRequest) {
  const auth = requireUser(request);
  if (auth instanceof NextResponse) return auth;

  // Destructive action: insist on JSON, which a cross-site HTML form cannot send.
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ message: "Invalid request." }, { status: 415, headers: noStore });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid request." }, { status: 400, headers: noStore });
  }
  const category = (body as { category?: unknown } | null)?.category;
  if (typeof category !== "string" || !isCategory(category)) {
    return NextResponse.json({ message: "That category doesn't exist." }, { status: 400, headers: noStore });
  }

  const { score } = resetCategory(auth.id, category);
  return NextResponse.json({ category, score }, { headers: noStore });
}
