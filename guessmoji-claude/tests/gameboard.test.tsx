import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameBoard, type BoardPuzzle } from "@/components/GameBoard";

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const puzzles: BoardPuzzle[] = [
  { id: "movie-001", emojis: "🦁👑", hint: "A lion prince.", solved: false, revealed: false },
  { id: "movie-002", emojis: "🚢🧊💔", hint: "An ocean liner.", solved: false, revealed: false },
];

function mockFetch(status: number, body: unknown) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function answerWrong() {
  await userEvent.type(screen.getByLabelText("Your answer"), "Bambi");
  await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));
  await screen.findByRole("alert");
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

  describe("Reveal answer", () => {
    it("is not offered until the player has answered incorrectly", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ result: "incorrect", pointsAwarded: 0, score: 0 }));
      render(<GameBoard {...level} puzzles={puzzles} />);
      expect(screen.queryByRole("button", { name: /reveal answer/i })).not.toBeInTheDocument();
      await answerWrong();
      expect(screen.getByRole("button", { name: "👁 Reveal answer" })).toBeInTheDocument();
    });

    it("asks for confirmation, and 'Keep trying' changes nothing", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ result: "incorrect", pointsAwarded: 0, score: 0 }));
      render(<GameBoard {...level} puzzles={puzzles} />);
      await answerWrong();
      await userEvent.click(screen.getByRole("button", { name: "👁 Reveal answer" }));

      expect(
        screen.getByText(/won.t be able to earn points for this puzzle unless you refresh the Movies category/),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Reveal answer" })).toHaveFocus();
      await userEvent.click(screen.getByRole("button", { name: "Keep trying" }));

      expect(fetchSpy).toHaveBeenCalledTimes(1); // only the wrong answer
      await waitFor(() => expect(screen.getByLabelText("Your answer")).toHaveFocus());
      expect(screen.getByRole("button", { name: "👁 Reveal answer" })).toBeInTheDocument();
    });

    it("reveals the answer after confirming, with no points and a note about refreshing", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(json({ result: "incorrect", pointsAwarded: 0, score: 0 }))
        .mockResolvedValueOnce(json({ answer: "The Lion King", solved: false, score: 0 }));
      render(<GameBoard {...level} puzzles={puzzles} />);
      await answerWrong();
      await userEvent.click(screen.getByRole("button", { name: "👁 Reveal answer" }));
      await userEvent.click(screen.getByRole("button", { name: "Reveal answer" }));

      expect(fetchSpy.mock.calls[1][0]).toBe("/api/game/reveal");
      expect(JSON.parse(fetchSpy.mock.calls[1][1]!.body as string)).toEqual({ puzzleId: "movie-001" });
      const revealed = await screen.findByTestId("revealed-answer");
      expect(revealed).toHaveTextContent("👁 Revealed The answer is The Lion King.");
      expect(revealed).toHaveTextContent("No points for this puzzle. Refresh Movies on the categories screen");
      expect(screen.queryByLabelText("Your answer")).not.toBeInTheDocument();
      expect(screen.getByText("0 of 2 solved · +0 pts this round")).toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole("button", { name: "Next puzzle →" })).toHaveFocus());
    });

    it("shows revealed puzzles on the results screen and opens a fully played level there", () => {
      render(
        <GameBoard
          {...level}
          puzzles={[
            { ...puzzles[0], solved: true, answer: "The Lion King" },
            { ...puzzles[1], revealed: true, answer: "Titanic" },
          ]}
        />,
      );
      expect(screen.getByRole("heading", { name: "Level finished" })).toBeInTheDocument();
      expect(screen.getByTestId("final-score")).toHaveTextContent("1 / 2");
      expect(screen.getByTestId("revealed-count")).toHaveTextContent(
        "1 answer was revealed and earned no points. Refresh Movies on the categories screen to play it for points again.",
      );
    });

    it("starts on the first puzzle that is neither solved nor revealed", () => {
      render(<GameBoard {...level} puzzles={[{ ...puzzles[0], revealed: true, answer: "The Lion King" }, puzzles[1]]} />);
      expect(screen.getByText("Puzzle 2 of 2")).toBeInTheDocument();
    });

    it("on a replay, a correct answer to a revealed puzzle still earns nothing", async () => {
      render(<GameBoard {...level} puzzles={puzzles.map((p) => ({ ...p, revealed: true, answer: "x" }))} />);
      await userEvent.click(screen.getByRole("button", { name: "Replay level" }));
      expect(screen.queryByTestId("revealed-answer")).not.toBeInTheDocument();

      mockFetch(200, { result: "revealed", pointsAwarded: 0, answer: "The Lion King", score: 0 });
      await userEvent.type(screen.getByLabelText("Your answer"), "lion king");
      await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));

      expect(await screen.findByRole("status")).toHaveTextContent(
        "Correct, but you revealed this answer earlier, so no points.",
      );
      expect(screen.getByText("0 of 2 solved · +0 pts this round")).toBeInTheDocument();
      expect(router.refresh).not.toHaveBeenCalled();
    });

    it("shows an error and keeps the puzzle playable if the reveal fails", async () => {
      vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(json({ result: "incorrect", pointsAwarded: 0, score: 0 }))
        .mockResolvedValueOnce(json({ message: "Something went wrong. Please try again." }, 500));
      render(<GameBoard {...level} puzzles={puzzles} />);
      await answerWrong();
      await userEvent.click(screen.getByRole("button", { name: "👁 Reveal answer" }));
      await userEvent.click(screen.getByRole("button", { name: "Reveal answer" }));

      expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
      expect(screen.getByLabelText("Your answer")).toBeInTheDocument();
      expect(screen.queryByTestId("revealed-answer")).not.toBeInTheDocument();
    });
  });

  describe("Review answers", () => {
    it("lists every puzzle with the player's answers, and hides answers to unsolved puzzles", async () => {
      vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(json({ result: "incorrect", pointsAwarded: 0, score: 0 }))
        .mockResolvedValueOnce(json({ result: "correct", pointsAwarded: 10, answer: "The Lion King", score: 10 }))
        .mockResolvedValueOnce(json({ result: "incorrect", pointsAwarded: 0, score: 10 }));
      const three = [...puzzles, { id: "movie-003", emojis: "🕷️🧑", hint: "A web-slinger.", solved: false, revealed: false }];
      render(<GameBoard {...level} puzzles={three} />);
      await answerWrong();
      await userEvent.clear(screen.getByLabelText("Your answer"));
      await userEvent.type(screen.getByLabelText("Your answer"), "lion king");
      await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));
      await userEvent.click(await screen.findByRole("button", { name: "Next puzzle →" }));
      await userEvent.type(screen.getByLabelText("Your answer"), "Bambi");
      await userEvent.click(screen.getByRole("button", { name: "Submit Answer" }));
      await screen.findByRole("alert");
      await userEvent.click(screen.getByRole("button", { name: "Skip →" }));
      await userEvent.click(screen.getByRole("button", { name: "See results →" }));

      await userEvent.click(screen.getByRole("button", { name: "Review answers" }));
      await waitFor(() => expect(screen.getByRole("heading", { name: "Review your answers" })).toHaveFocus());
      expect(screen.getByText("Movies · Easy · 1 / 3 correct")).toBeInTheDocument();

      const [first, second, third] = screen.getAllByTestId("review-item");
      expect(first).toHaveTextContent("Puzzle 1✓ Solved");
      expect(first).toHaveTextContent("Your answer: lion king ✓ correct");
      expect(first).toHaveTextContent("Correct answer: The Lion King");
      expect(second).toHaveTextContent("Not solved");
      expect(second).toHaveTextContent("Your answer: Bambi ✗ incorrect");
      expect(second).toHaveTextContent("The answer stays hidden until you solve or reveal it.");
      expect(second).not.toHaveTextContent("Correct answer");
      expect(third).toHaveTextContent("Skipped");
      expect(third).not.toHaveTextContent("Your answer");

      await userEvent.click(screen.getByRole("button", { name: "← Back to results" }));
      expect(screen.getByTestId("final-score")).toHaveTextContent("1 / 3");
    });

    it("shows revealed answers and saved answers when a finished level is reopened", async () => {
      render(
        <GameBoard
          {...level}
          puzzles={[
            { ...puzzles[0], solved: true, answer: "The Lion King" },
            { ...puzzles[1], revealed: true, answer: "Titanic" },
          ]}
        />,
      );
      await userEvent.click(screen.getByRole("button", { name: "Review answers" }));
      const [first, second] = screen.getAllByTestId("review-item");
      expect(first).toHaveTextContent("Correct answer: The Lion King");
      expect(first).not.toHaveTextContent("Your answer"); // typed answers aren't kept between visits
      expect(second).toHaveTextContent("👁 Revealed");
      expect(second).toHaveTextContent("Correct answer: Titanic");
    });

    it("can jump back into the game at an unsolved puzzle", async () => {
      render(<GameBoard {...level} puzzles={[{ ...puzzles[0], solved: true, answer: "The Lion King" }, puzzles[1]]} />);
      await userEvent.click(screen.getByRole("button", { name: "See results →" }));
      await userEvent.click(screen.getByRole("button", { name: "Review answers" }));
      await userEvent.click(screen.getByRole("button", { name: "Try puzzle 2" }));

      expect(screen.getByText("Puzzle 2 of 2")).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText("Your answer")).toHaveFocus());
    });

    it("starts a replay with an empty review", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ result: "incorrect", pointsAwarded: 0, score: 0 }));
      render(<GameBoard {...level} puzzles={puzzles} />);
      await answerWrong();
      await userEvent.click(screen.getByRole("button", { name: "Skip →" }));
      await userEvent.click(screen.getByRole("button", { name: "See results →" }));
      await userEvent.click(screen.getByRole("button", { name: "Replay level" }));
      await userEvent.click(screen.getByRole("button", { name: "Skip →" }));
      await userEvent.click(screen.getByRole("button", { name: "See results →" }));
      await userEvent.click(screen.getByRole("button", { name: "Review answers" }));
      expect(screen.queryByText(/Your answer:/)).not.toBeInTheDocument();
      expect(screen.getAllByText("Skipped")).toHaveLength(2);
    });
  });
});
