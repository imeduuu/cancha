// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWakingServer, type FetchLike } from "../../infrastructure/api/server-wake";
import { serverWakeCopy } from "../copy";
import { ServerWakeNotice } from "./server-wake-notice";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ServerWakeNotice", () => {
  it("anuncia en una región aria-live que el servidor despierta y lo retira al responder", async () => {
    vi.useFakeTimers();
    const { container } = render(<ServerWakeNotice />);
    const region = container.querySelector(".server-wake-region");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toBeEmptyDOMElement();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const send = vi.fn<FetchLike>()
      .mockResolvedValueOnce(new Response("<html></html>", { status: 503, headers: { "Content-Type": "text/html" } }))
      .mockResolvedValueOnce(new Response("ok"));
    let pending: Promise<Response> = Promise.resolve(new Response());
    await act(async () => {
      pending = fetchWakingServer(send, "/graphql", {}, { mode: "idempotent" });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(region).toHaveTextContent(serverWakeCopy.waking);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
      await pending;
    });
    expect(region).toBeEmptyDOMElement();
  });
});
