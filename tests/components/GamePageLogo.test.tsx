// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GamePageEditor from "@/components/site/GamePageEditor";
import { emptyGamePage } from "@/lib/game-pages";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh, replace: vi.fn() }) }));

function setup(result: { success: boolean; error?: string }) {
  const fetchMock = vi.fn().mockResolvedValue({ json: () => Promise.resolve(result) });
  global.fetch = fetchMock as never;
  render(<GamePageEditor page={emptyGamePage("g1", "게임")} order={[]} loungeId={null} logoPath={null} siteUrl={null} />);
  return fetchMock;
}

const png = () => new File(["x"], "logo.png", { type: "image/png" });

describe("GamePageEditor logo", () => {
  beforeEach(() => refresh.mockReset());

  it("uploads the picked logo right away and refreshes", async () => {
    const fetchMock = setup({ success: true });
    await userEvent.upload(screen.getByLabelText("로고 이미지 파일"), png());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/games/g1/logo", expect.objectContaining({ method: "POST" }));
    expect((fetchMock.mock.calls[0][1].body as FormData).get("file")).toBeInstanceOf(File);
  });

  it("refuses an unsupported file without a request", async () => {
    const fetchMock = setup({ success: true });
    await userEvent.setup({ applyAccept: false }).upload(screen.getByLabelText("로고 이미지 파일"), new File(["x"], "a.svg", { type: "image/svg+xml" }));
    expect(screen.getByText(/이미지만 등록/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows an error when saving fails", async () => {
    setup({ success: false, error: "save_failed" });
    await userEvent.upload(screen.getByLabelText("로고 이미지 파일"), png());
    expect(await screen.findByText(/로고를 올리지 못했습니다/)).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});
