import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/games/[gameId]/logo/route";
import * as supabaseModule from "@/lib/supabase";
import * as requireAdminSessionModule from "@/lib/require-admin-session";

vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/require-admin-session", () => ({ requireAdminSession: vi.fn() }));

type Result = { data?: unknown; error: { message: string } | null };

function mockClient({
  game = { data: { id: "game-1", logo_path: "game-1/old.png" }, error: null },
  saved = { data: { id: "game-1" }, error: null },
  uploaded = { error: null },
}: { game?: Result; saved?: Result; uploaded?: Result } = {}) {
  const upload = vi.fn().mockResolvedValue(uploaded);
  const remove = vi.fn().mockResolvedValue({ error: null });
  const update = vi.fn(() => ({ eq: () => ({ select: () => ({ maybeSingle: async () => saved }) }) }));
  const select = vi.fn(() => ({ eq: () => ({ maybeSingle: async () => game }) }));
  vi.mocked(supabaseModule.getSupabaseServerClient).mockReturnValue({
    from: () => ({ select, update }),
    storage: { from: () => ({ upload, remove }) },
  } as never);
  return { upload, remove, update };
}

function request(file?: File) {
  const formData = new FormData();
  if (file) formData.set("file", file);
  return new Request("http://localhost/api/games/game-1/logo", { method: "POST", body: formData });
}

const png = () => new File(["x"], "로고.png", { type: "image/png" });
const params = { params: { gameId: "game-1" } };

describe("POST /api/games/[gameId]/logo", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(requireAdminSessionModule.requireAdminSession).mockReset().mockResolvedValue(true);
  });

  it("returns 401 without a session", async () => {
    vi.mocked(requireAdminSessionModule.requireAdminSession).mockResolvedValue(false);
    expect((await POST(request(png()), params)).status).toBe(401);
  });

  it("uploads the new logo, links it and removes the old file", async () => {
    const { upload, update, remove } = mockClient();
    const json = await (await POST(request(png()), params)).json();
    expect(json.success).toBe(true);
    expect(json.logoPath).toMatch(/^game-1\/[\w-]+-logo\.png$/);
    expect(upload.mock.calls[0][0]).toBe(json.logoPath);
    expect(update).toHaveBeenCalledWith({ logo_path: json.logoPath });
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(["game-1/old.png"]);
  });

  it("registers a first logo without removing anything", async () => {
    const { remove } = mockClient({ game: { data: { id: "game-1", logo_path: null }, error: null } });
    expect((await POST(request(png()), params)).status).toBe(200);
    expect(remove).not.toHaveBeenCalled();
  });

  it("rejects a missing, unsupported or too large file", async () => {
    const { upload } = mockClient();
    const cases: [File | undefined, string][] = [
      [undefined, "invalid_input"],
      [new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }), "not_image"],
      [new File([new Uint8Array(2 * 1024 * 1024 + 1)], "a.png", { type: "image/png" }), "too_large"],
    ];
    for (const [file, error] of cases) {
      const response = await POST(request(file), params);
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe(error);
    }
    expect(upload).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown game", async () => {
    const { upload } = mockClient({ game: { data: null, error: null } });
    expect((await POST(request(png()), params)).status).toBe(404);
    expect(upload).not.toHaveBeenCalled();
  });

  it("keeps the old logo when the upload or the save fails", async () => {
    const failedUpload = mockClient({ uploaded: { error: { message: "boom" } } });
    expect((await POST(request(png()), params)).status).toBe(500);
    expect(failedUpload.update).not.toHaveBeenCalled();
    expect(failedUpload.remove).not.toHaveBeenCalled();

    const failedSave = mockClient({ saved: { data: null, error: { message: "boom" } } });
    expect((await POST(request(png()), params)).status).toBe(500);
    expect(failedSave.remove).toHaveBeenCalledTimes(1);
    expect(failedSave.remove).toHaveBeenCalledWith([failedSave.upload.mock.calls[0][0]]);
  });
});
