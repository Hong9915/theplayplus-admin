// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GameForm from "@/components/games/GameForm";

describe("GameForm", () => {
  const createdGame = {
    id: "game-1",
    name: "여신키우기",
    status: "active" as const,
    logoPath: null,
    ownerName: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };

  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () => Promise.resolve({ success: true, game: createdGame }),
    }) as never;
  });

  it("requires a game name before submitting", async () => {
    render(<GameForm onCreated={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "게임 추가" }));
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("submits the form data and calls onCreated on success", async () => {
    const onCreated = vi.fn();
    render(<GameForm onCreated={onCreated} />);

    await userEvent.type(screen.getByLabelText("게임명"), "여신키우기");
    await userEvent.click(screen.getByRole("button", { name: "게임 추가" }));

    expect(global.fetch).toHaveBeenCalledWith("/api/games", expect.objectContaining({ method: "POST" }));
    expect(await screen.findByText("게임이 추가되었습니다.")).toBeInTheDocument();
    expect(onCreated).toHaveBeenCalledWith(createdGame);
  });

  it("sends the subtitle and explains where it shows", async () => {
    render(<GameForm onCreated={vi.fn()} />);
    expect(screen.getByLabelText(/부제/)).toHaveAccessibleDescription("고객센터 게임 선택 타일에서 이름 아래 작게 나옵니다. 비우면 이름의 콜론(:) 뒤를 부제로 씁니다.");

    await userEvent.type(screen.getByLabelText("게임명"), "여신키우기");
    await userEvent.type(screen.getByLabelText(/부제/), "방치형 판타지 수집 RPG");
    await userEvent.click(screen.getByRole("button", { name: "게임 추가" }));

    const body = vi.mocked(global.fetch).mock.calls[0][1]!.body as FormData;
    expect(body.get("subtitle")).toBe("방치형 판타지 수집 RPG");
  });

  it("keeps the created game and warns when only the logo upload failed", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () => Promise.resolve({ success: true, game: createdGame, warning: "logo_upload_failed" }),
    }) as never;
    const onCreated = vi.fn();
    render(<GameForm onCreated={onCreated} />);

    await userEvent.type(screen.getByLabelText("게임명"), "여신키우기");
    await userEvent.click(screen.getByRole("button", { name: "게임 추가" }));

    expect(
      await screen.findByText("게임은 추가되었지만 로고 업로드에 실패했습니다. '웹사이트 게임 페이지'의 이미지에서 다시 등록해주세요.")
    ).toBeInTheDocument();
    // The game really exists, so the caller still has to refresh its list.
    expect(onCreated).toHaveBeenCalledWith(createdGame, "logo_upload_failed");
  });

  it("keeps the created game and warns when the default templates could not be seeded", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () => Promise.resolve({ success: true, game: createdGame, warning: "template_seed_failed" }),
    }) as never;
    const onCreated = vi.fn();
    render(<GameForm onCreated={onCreated} />);

    await userEvent.type(screen.getByLabelText("게임명"), "여신키우기");
    await userEvent.click(screen.getByRole("button", { name: "게임 추가" }));

    expect(
      await screen.findByText("게임은 추가되었지만 기본 답변 템플릿 생성에 실패했습니다. 답변 템플릿 화면에서 직접 추가해주세요.")
    ).toBeInTheDocument();
    expect(onCreated).toHaveBeenCalledWith(createdGame, "template_seed_failed");
  });

  it("shows the picked logo filename and lets it be removed again", async () => {
    render(<GameForm onCreated={vi.fn()} />);

    const input = screen.getByLabelText("로고 이미지 파일") as HTMLInputElement;
    const file = new File(["fake image bytes"], "여신로고.png", { type: "image/png" });
    await userEvent.upload(input, file);

    expect(await screen.findByText("여신로고.png")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "로고 제거" }));

    expect(screen.queryByText("여신로고.png")).not.toBeInTheDocument();
    expect(input.files?.length ?? 0).toBe(0);
  });

  it("rejects a non-image file instead of sending it", async () => {
    render(<GameForm onCreated={vi.fn()} />);

    const input = screen.getByLabelText("로고 이미지 파일") as HTMLInputElement;
    // `accept="image/*"` already filters the picker; applyAccept:false simulates
    // the ways a user can still get a non-image in (drag & drop, "all files").
    await userEvent.upload(input, new File(["not an image"], "notes.txt", { type: "text/plain" }), {
      applyAccept: false,
    });

    expect(await screen.findByText("PNG, JPG, WEBP, GIF 이미지만 등록할 수 있습니다.")).toBeInTheDocument();
    expect(screen.queryByText("notes.txt")).not.toBeInTheDocument();
  });

  it("sends the lounge url and warns when the lounge could not be connected", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () => Promise.resolve({ success: true, game: createdGame, warning: "lounge_unreachable" }),
    }) as never;
    const onCreated = vi.fn();
    render(<GameForm onCreated={onCreated} />);

    await userEvent.type(screen.getByLabelText("게임명"), "여신키우기");
    await userEvent.type(screen.getByLabelText(/네이버 라운지 주소/), "https://game.naver.com/lounge/Abc/home");
    await userEvent.click(screen.getByRole("button", { name: "게임 추가" }));

    const body = vi.mocked(global.fetch).mock.calls[0][1]?.body as FormData;
    expect(body.get("loungeUrl")).toBe("https://game.naver.com/lounge/Abc/home");
    expect(await screen.findByText(/네이버 라운지를 연결하지 못했습니다/)).toBeInTheDocument();
    expect(onCreated).toHaveBeenCalledWith(createdGame, "lounge_unreachable");
  });

  it("shows a failure message and re-enables the button when the request throws", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network error")) as never;
    render(<GameForm onCreated={vi.fn()} />);

    await userEvent.type(screen.getByLabelText("게임명"), "여신키우기");
    const button = screen.getByRole("button", { name: "게임 추가" });
    await userEvent.click(button);

    expect(await screen.findByText("게임 추가에 실패했습니다. 다시 시도해주세요.")).toBeInTheDocument();
    expect(button).not.toBeDisabled();
  });
});
