import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getSupabaseServerClient } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/require-admin-session";
import { buildGameLogoPath } from "@/lib/storage";
import { checkLogo } from "@/lib/logo-rules";

const BUCKET = "game-logos";

function fail(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status });
}

/** "웹사이트 게임 페이지" 이미지 칸의 로고 저장. 새 파일을 올리고 게임에 연결한 뒤 옛 파일을 지운다. */
export async function POST(request: Request, { params }: { params: { gameId: string } }) {
  if (!(await requireAdminSession())) return fail("unauthorized", 401);

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("invalid_input", 400);
  const problem = checkLogo(file);
  if (problem) return fail(problem, 400);

  const supabase = getSupabaseServerClient();
  const { data: game, error: gameError } = await supabase
    .from("games")
    .select("id, logo_path")
    .eq("id", params.gameId)
    .maybeSingle();
  if (gameError) return fail("save_failed", 500);
  if (!game) return fail("not_found", 404);

  const path = buildGameLogoPath(params.gameId, file.name, randomUUID());
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type });
  if (uploadError) {
    console.error("[api/games/logo] upload failed", { path, message: uploadError.message });
    return fail("upload_failed", 500);
  }

  const { data: saved, error: saveError } = await supabase
    .from("games")
    .update({ logo_path: path })
    .eq("id", params.gameId)
    .select("id")
    .maybeSingle();
  if (saveError || !saved) {
    await supabase.storage.from(BUCKET).remove([path]);
    return fail("save_failed", 500);
  }

  // 교체된 옛 파일 정리는 실패해도 괜찮다.
  if (game.logo_path) {
    await supabase.storage.from(BUCKET).remove([game.logo_path]);
  }

  return NextResponse.json({ success: true, logoPath: path });
}
