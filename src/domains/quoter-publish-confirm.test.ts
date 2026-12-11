/**
 * Publish is irreversible: an explicit decline or cancel from the user must
 * stop the call. Only a client without elicitation support (or an elicitation
 * error) falls through to the original proceed-without-asking behavior.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ScalePadClient } from "@wyre-technology/node-scalepad";
import { handler } from "./quoter.js";
import { getClient } from "../utils/client.js";
import { getServerRef } from "../utils/server-ref.js";

vi.mock("../utils/client.js", () => ({ getClient: vi.fn() }));
vi.mock("../utils/server-ref.js", () => ({ getServerRef: vi.fn() }));

let urls: string[];

function withElicitation(elicitInput: (req: unknown) => Promise<unknown>) {
  vi.mocked(getServerRef).mockReturnValue({ elicitInput } as never);
}

beforeEach(() => {
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ id: "q-1", draft: false }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    })
  );
  vi.mocked(getClient).mockResolvedValue(
    new ScalePadClient({ apiKey: "test-key", maxRetries: 0 })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("scalepad_quoter_quotes_publish confirmation", () => {
  it.each(["decline", "cancel"])("does not publish when the user answers %s", async (action) => {
    withElicitation(async () => ({ action }));

    const result = await handler.handleCall("scalepad_quoter_quotes_publish", { quote_id: "q-1" });

    expect(result.content[0].text).toMatch(/^Cancelled/);
    expect(urls).toEqual([]);
  });

  it("does not publish when the user accepts with confirm=false", async () => {
    withElicitation(async () => ({ action: "accept", content: { confirm: false } }));

    await handler.handleCall("scalepad_quoter_quotes_publish", { quote_id: "q-1" });

    expect(urls).toEqual([]);
  });

  it("publishes when the user confirms, and the prompt names the quote", async () => {
    const elicitInput = vi.fn(async (_req: unknown) => ({ action: "accept", content: { confirm: true } }));
    withElicitation(elicitInput);

    await handler.handleCall("scalepad_quoter_quotes_publish", { quote_id: "q-1" });

    expect(urls).toEqual(["https://api.scalepad.com/quoter/v1/quotes/q-1/publish"]);
    expect((elicitInput.mock.calls[0][0] as { message: string }).message).toContain("quote q-1");
  });

  it("keeps the original behavior for clients that cannot elicit", async () => {
    vi.mocked(getServerRef).mockReturnValue(null);

    await handler.handleCall("scalepad_quoter_quotes_publish", { quote_id: "q-1" });

    expect(urls).toEqual(["https://api.scalepad.com/quoter/v1/quotes/q-1/publish"]);
  });
});
