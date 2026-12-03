import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CategoryRefresh, REFRESH_CONFIRM_MESSAGE } from "@/components/CategoryRefresh";

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function mockFetch(status: number, body: unknown) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
}

const dialog = () => screen.getByRole("dialog", { hidden: true }) as HTMLDialogElement;

beforeEach(() => router.refresh.mockReset());

describe("CategoryRefresh", () => {
  it("shows a labelled circular-arrow button that opens the confirmation", async () => {
    render(<CategoryRefresh category="movies" categoryName="Movies" />);
    const button = screen.getByRole("button", { name: "Refresh Movies" });
    expect(button).toHaveAttribute("title", "Refresh Movies");
    expect(button.querySelector("svg")).toBeInTheDocument();
    expect(dialog().open).toBe(false);

    await userEvent.click(button);
    expect(dialog().open).toBe(true);
    expect(screen.getByText(REFRESH_CONFIRM_MESSAGE)).toBeInTheDocument();
    expect(REFRESH_CONFIRM_MESSAGE).toBe(
      "Are you sure you want to refresh this category? All questions, points, and progress for this category will be reset.",
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
  });

  it("Cancel closes the dialog without calling the server", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<CategoryRefresh category="movies" categoryName="Movies" />);
    await userEvent.click(screen.getByRole("button", { name: "Refresh Movies" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(dialog().open).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Refresh Movies" })).toHaveFocus();
  });

  it("Refresh sends only this category, then reloads the page data", async () => {
    const fetchSpy = mockFetch(200, { category: "countries", score: 30 });
    render(<CategoryRefresh category="countries" categoryName="Countries" />);
    await userEvent.click(screen.getByRole("button", { name: "Refresh Countries" }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe("/api/game/refresh");
    expect(JSON.parse(fetchSpy.mock.calls[0][1]!.body as string)).toEqual({ category: "countries" });
    await waitFor(() => expect(dialog().open).toBe(false));
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Countries has been refreshed.");
  });

  it("sends only one request even if Refresh is clicked repeatedly", async () => {
    let resolve!: (r: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise((r) => (resolve = r)));
    render(<CategoryRefresh category="movies" categoryName="Movies" />);
    await userEvent.click(screen.getByRole("button", { name: "Refresh Movies" }));
    const confirm = screen.getByRole("button", { name: "Refresh" });
    confirm.click();
    confirm.click();
    confirm.click();
    await waitFor(() => expect(screen.getByRole("button", { name: "Refreshing…" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolve(new Response(JSON.stringify({ score: 0 }), { status: 200 }));
    await waitFor(() => expect(dialog().open).toBe(false));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("keeps the dialog open and shows the error if the refresh fails", async () => {
    mockFetch(401, { error: "unauthenticated" });
    render(<CategoryRefresh category="movies" categoryName="Movies" />);
    await userEvent.click(screen.getByRole("button", { name: "Refresh Movies" }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your session has ended.");
    expect(dialog().open).toBe(true);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
