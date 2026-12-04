// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { parseSender, sendVerificationEmail } = await import("@/server/mailer");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("parseSender", () => {
  it("splits a display name from the address", () => {
    expect(parseSender("GuessMoji <game@example.com>")).toEqual({ name: "GuessMoji", email: "game@example.com" });
    expect(parseSender('"GuessMoji" <game@example.com>')).toEqual({ name: "GuessMoji", email: "game@example.com" });
  });
  it("accepts a bare address", () => {
    expect(parseSender(" game@example.com ")).toEqual({ email: "game@example.com" });
  });
});

describe("Brevo HTTPS sending (used where SMTP ports are blocked)", () => {
  it("posts the message to Brevo's API with the key in the api-key header", async () => {
    vi.stubEnv("BREVO_API_KEY", "test-key");
    vi.stubEnv("MAIL_FROM", "GuessMoji <game@example.com>");
    const fetchMock = vi.fn(async () => new Response('{"messageId":"1"}', { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    await sendVerificationEmail("player@example.com", "https://guessmoji.test/verify?token=abc");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((init.headers as Record<string, string>)["api-key"]).toBe("test-key");
    const body = JSON.parse(init.body as string);
    expect(body.sender).toEqual({ name: "GuessMoji", email: "game@example.com" });
    expect(body.to).toEqual([{ email: "player@example.com" }]);
    expect(body.subject).toBe("Verify your GuessMoji email");
    expect(body.htmlContent).toContain("https://guessmoji.test/verify?token=abc");
    expect(body.textContent).toContain("https://guessmoji.test/verify?token=abc");
  });

  it("throws when Brevo rejects the message, so the caller can report the failure", async () => {
    vi.stubEnv("BREVO_API_KEY", "test-key");
    vi.stubEnv("MAIL_FROM", "game@example.com");
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"code":"unauthorized"}', { status: 401 })));
    await expect(sendVerificationEmail("player@example.com", "https://x.test/v")).rejects.toThrow(/401/);
  });

  it("refuses to send without a sender address", async () => {
    vi.stubEnv("BREVO_API_KEY", "test-key");
    vi.stubEnv("MAIL_FROM", "");
    vi.stubEnv("SMTP_FROM", "");
    vi.stubGlobal("fetch", vi.fn());
    await expect(sendVerificationEmail("player@example.com", "https://x.test/v")).rejects.toThrow(/MAIL_FROM/);
  });
});
