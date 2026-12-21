"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Dialog from "@/components/ui/Dialog";
import StatusMessage from "@/components/ui/StatusMessage";
import SettingsIcon from "@/components/ui/SettingsIcon";
import { getGameLogoPublicUrl } from "@/lib/storage";
import { LOGO_PROBLEM_TEXT, LOGO_TYPES, checkLogo, type LogoProblem } from "@/lib/logo-rules";

/** 게임 설정 서랍의 "로고" 행. 게임 레일과 고객센터 게임 선택 타일에 나오는 정사각 이미지를 등록·교체한다. */
export default function GameLogoDialog({ gameId, logoPath }: { gameId: string; logoPath: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currentUrl = getGameLogoPublicUrl(logoPath);
  const shownUrl = preview ?? currentUrl;

  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== "function") {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function close() {
    setOpen(false);
    setFile(null);
    setError(null);
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null;
    // 같은 파일을 다시 골라도 change가 오게 비운다.
    event.target.value = "";
    if (!picked) return;
    const problem = checkLogo(picked);
    setFile(problem ? null : picked);
    setError(problem ? LOGO_PROBLEM_TEXT[problem] : null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setSaving(true);
    setError(null);
    const formData = new FormData();
    formData.set("file", file);
    let json: { success: boolean; error?: string };
    try {
      const response = await fetch(`/api/games/${gameId}/logo`, { method: "POST", body: formData });
      json = await response.json();
    } catch {
      json = { success: false };
    }
    setSaving(false);
    if (!json.success) {
      setError(LOGO_PROBLEM_TEXT[json.error as LogoProblem] ?? "저장에 실패했습니다. 다시 시도해주세요.");
      return;
    }
    close();
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="로고"
        className="flex items-center gap-3.5 p-2.5 rounded-xl text-left hover:bg-well active:bg-line-soft transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      >
        <SettingsIcon>
          <path d="M4 4h16v16H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01" />
        </SettingsIcon>
        <span className="flex flex-col min-w-0">
          <span className="font-semibold text-ink">로고</span>
          <span className="text-[13px] text-muted">{logoPath ? "등록됨 · 눌러서 교체" : "없음 · 눌러서 등록"}</span>
        </span>
      </button>
      {open && (
        <Dialog labelledBy="game-logo-title" onClose={close} dismissDisabled={saving} className="max-w-md">
          <h2 id="game-logo-title" className="text-lg font-bold mb-4">
            로고
          </h2>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex items-center gap-4">
              <span className="w-24 h-24 shrink-0 rounded-2xl overflow-hidden bg-well border border-line flex items-center justify-center text-xs text-muted">
                {shownUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={shownUrl} alt={preview ? "새 로고 미리보기" : "현재 로고"} width={96} height={96} className="w-24 h-24 object-cover" />
                ) : (
                  "로고 없음"
                )}
              </span>
              <label className="flex flex-col gap-1.5 min-w-0">
                <span className="text-sm">이미지 선택</span>
                <input
                  type="file"
                  accept={LOGO_TYPES.join(",")}
                  onChange={handlePick}
                  disabled={saving}
                  data-autofocus
                  aria-describedby="game-logo-help"
                  className="text-sm text-transparent w-full file:mr-3 file:rounded file:border file:border-solid file:border-line file:bg-panel file:px-3 file:py-1.5 file:text-sm file:text-ink hover:file:bg-well"
                />
                {file && <span className="text-xs text-ink-2 truncate">{file.name}</span>}
              </label>
            </div>
            <p id="game-logo-help" className="text-xs text-muted">
              정사각 이미지, 2MB 이하(PNG · JPG · WEBP · GIF). 저장하면 고객센터 게임 선택 타일에도 바로 반영됩니다.
            </p>
            <StatusMessage tone="error" className="text-sm">
              {error}
            </StatusMessage>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} disabled={saving} className="rounded px-3 py-2 text-sm text-muted hover:bg-ground transition-colors">
                취소
              </button>
              <button type="submit" disabled={saving || !file} className="bg-accent text-white rounded px-4 py-2 text-sm hover:bg-accent/90 disabled:opacity-50 transition-colors">
                {saving ? "저장 중…" : "저장"}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
