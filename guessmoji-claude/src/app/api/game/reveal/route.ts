import { NextResponse, type NextRequest } from "next/server";
import { revealAnswer } from "@/server/progress";
import { requireUser } from "@/server/requireUser";

const noStore = { "Cache-Control": "no-store" };

/**
 * Reveal a puzzle's answer to the logged-in player. Unless they already solved it, the
 * puzzle stops earning points until they refresh its category. The user comes from the
 * session only, so players can only reveal answers on their own account.
 */
export async function POST(request: NextRequest) {
  const auth = requireUser(request);
  if (auth instanceof NextResponse) return auth;

  // Gives up points: insist on JSON, which a cross-site HTML form cannot send.
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ message: "Invalid request." }, { status: 415, headers: noStore });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid request." }, { status: 400, headers: noStore });
  }

  const outcome = revealAnswer(auth.id, body);
  if (outcome.status === "unknown_puzzle") {
    return NextResponse.json({ message: "That puzzle doesn't exist." }, { status: 404, headers: noStore });
  }
  return NextResponse.json(
    { answer: outcome.answer, solved: outcome.solved, score: outcome.score },
    { headers: noStore },
  );
}
