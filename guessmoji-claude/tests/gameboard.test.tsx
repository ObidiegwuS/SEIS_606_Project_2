import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameBoard, type BoardPuzzle } from "@/components/GameBoard";

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const puzzles: BoardPuzzle[] = [
  { id: "movie-001", emojis: "🦁👑", hint: "A lion prince.", solved: false },
  { id: "movie-002", emojis: "🚢🧊💔", hint: "An ocean liner.", solved: false },
];

function mockFetch(status: number, body: unknown) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
}

const level = { categoryName: "Movies", levelName: "Easy", levelsHref: "/play/movies" };

beforeEach(() => {
  router.refresh.mockReset();
  vi.restoreAllMocks();
});

describe("GameBoard", () => {
  it("shows the emoji clue, a labelled answer box, and a hidden hint", async () => {
    render(<GameBoard {...level} puzzles={puzzles} />);
    expect(screen.getByTestId("emoji-clue")).toHaveTextContent("🦁👑");
    expect(screen.getByText("Puzzle 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("A lion prince.")).not.toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /show hint/i }));
    expect(screen.getByText("A lion prince.")).toBeVisible();
  });

  it("rejects a blank answer without calling the server", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<GameBoard {...level} puzzles={puzzles} />);
    await userEvent.type(screen.getByLabelText("Your answer"), "   ");
    await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));
    expect(screen.getByText("Enter an answer before submitting.")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows an incorrect message", async () => {
    mockFetch(200, { result: "incorrect", pointsAwarded: 0, score: 0 });
    render(<GameBoard {...level} puzzles={puzzles} />);
    await userEvent.type(screen.getByLabelText("Your answer"), "Bambi");
    await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Not quite — try again. No points awarded.");
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("marks a correct answer solved, shows points, and refreshes the score", async () => {
    const fetchSpy = mockFetch(200, { result: "correct", pointsAwarded: 10, answer: "The Lion King", score: 10 });
    render(<GameBoard {...level} puzzles={puzzles} />);
    await userEvent.type(screen.getByLabelText("Your answer"), "lion king");
    await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));

    expect(JSON.parse(fetchSpy.mock.calls[0][1]!.body as string)).toEqual({ puzzleId: "movie-001", answer: "lion king" });
    expect(await screen.findByRole("status")).toHaveTextContent("Correct! +10 points. The answer is The Lion King.");
    expect(screen.getByText("✓ Solved")).toBeInTheDocument();
    expect(screen.queryByLabelText("Your answer")).not.toBeInTheDocument();
    expect(screen.getByText("1 of 2 solved · +10 pts this round")).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();
  });

  it("navigates between puzzles and starts at the first unsolved one", async () => {
    render(
      <GameBoard
        {...level}
        puzzles={[{ ...puzzles[0], solved: true, answer: "The Lion King" }, puzzles[1]]}
      />,
    );
    expect(screen.getByText("Puzzle 2 of 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "← Previous" }));
    expect(screen.getByText("Puzzle 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("The Lion King")).toBeInTheDocument();
  });

  it("labels the board with the category and difficulty", () => {
    render(<GameBoard {...level} puzzles={puzzles} />);
    expect(screen.getByRole("region", { name: "Movies – Easy puzzles" })).toBeInTheDocument();
  });

  it("shows the final score after the last puzzle, with replay and navigation options", async () => {
    mockFetch(200, { result: "correct", pointsAwarded: 10, answer: "The Lion King", score: 10 });
    render(<GameBoard {...level} puzzles={puzzles} />);
    await userEvent.type(screen.getByLabelText("Your answer"), "lion king");
    await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));
    await userEvent.click(await screen.findByRole("button", { name: "Next puzzle →" }));

    // Last puzzle: skipping it finishes the level.
    await userEvent.click(screen.getByRole("button", { name: "See results →" }));
    expect(screen.getByRole("heading", { name: "Level finished" })).toHaveFocus();
    expect(screen.getByText("Movies · Easy")).toBeInTheDocument();
    expect(screen.getByTestId("final-score")).toHaveTextContent("1 / 2correct");
    expect(screen.getByText("+10 points earned this round")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose difficulty" })).toHaveAttribute("href", "/play/movies");
    expect(screen.getByRole("link", { name: "Back to categories" })).toHaveAttribute("href", "/home");
  });

  it("opens a fully solved level on its results screen", () => {
    render(<GameBoard {...level} puzzles={puzzles.map((p) => ({ ...p, solved: true, answer: "x" }))} />);
    expect(screen.getByRole("heading", { name: "🎉 Level complete!" })).toBeInTheDocument();
    expect(screen.getByTestId("final-score")).toHaveTextContent("2 / 2");
    expect(screen.queryByLabelText("Your answer")).not.toBeInTheDocument();
  });

  it("replays a level with every clue hidden again and no repeat points", async () => {
    render(<GameBoard {...level} puzzles={puzzles.map((p) => ({ ...p, solved: true, answer: "The Lion King" }))} />);
    await userEvent.click(screen.getByRole("button", { name: "Replay level" }));

    expect(screen.getByText("Puzzle 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("0 of 2 solved · +0 pts this round")).toBeInTheDocument();
    expect(screen.queryByText("The Lion King")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Your answer")).toHaveFocus();

    mockFetch(200, { result: "already_solved", pointsAwarded: 0, answer: "The Lion King", score: 20 });
    await userEvent.type(screen.getByLabelText("Your answer"), "lion king");
    await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));
    expect(await screen.findByRole("status")).toHaveTextContent("you already solved this one, so no extra points");
    await userEvent.click(screen.getByRole("button", { name: "Next puzzle →" }));
    await userEvent.click(screen.getByRole("button", { name: "See results →" }));

    expect(screen.getByTestId("final-score")).toHaveTextContent("1 / 2");
    expect(screen.getByText("+0 points earned this round")).toBeInTheDocument();
    expect(screen.getByText("Points are only awarded the first time you solve each puzzle.")).toBeInTheDocument();
  });

  it("asks the user to log in again if the session ended", async () => {
    mockFetch(401, { error: "unauthenticated" });
    render(<GameBoard {...level} puzzles={puzzles} />);
    await userEvent.type(screen.getByLabelText("Your answer"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your session has ended.");
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  });
});
