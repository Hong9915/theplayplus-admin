"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import StatusMessage from "@/components/ui/StatusMessage";
import { shrinkImage } from "@/lib/shrink-image";
import { getGameLogoPublicUrl } from "@/lib/storage";
import { LOGO_PROBLEM_TEXT, LOGO_TYPES, MAX_LOGO_BYTES, checkLogo, type LogoProblem } from "@/lib/logo-rules";
import {
  MAX_IMAGE_BYTES,
  MAX_SCREENSHOTS,
  RELEASE_STATUSES,
  RELEASE_STATUS_LABELS,
  getGameSiteImageUrl,
  type GamePage,
  type GamePageInput,
  type GamePageOrderItem,
  type ImageKind,
} from "@/lib/game-pages";

const INPUT =
  "w-full bg-panel border border-line rounded-[10px] px-3 py-2 text-[14px] text-ink placeholder:text-muted/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:border-accent transition-colors";
const INPUT_INVALID = "!border-heat-hot";
const BTN_GHOST =
  "inline-flex items-center justify-center h-[38px] px-3.5 rounded-[10px] text-[13.5px] font-semibold text-ink-2 ring-1 ring-inset ring-line bg-panel hover:bg-well hover:text-ink active:bg-line-soft disabled:opacity-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 cursor-pointer";
const LINK = "text-accent-ink font-medium underline-offset-2 hover:underline";

/** 왼쪽 목차와 섹션 id. 긴 폼에서 "어디쯤인지, 어디로 갈 수 있는지"를 알려 준다. */
const SECTIONS = [
  { id: "publish", label: "공개 설정" },
  { id: "onestore", label: "원스토어에서 불러오기" },
  { id: "basics", label: "기본 정보" },
  { id: "links", label: "다운로드와 링크" },
  { id: "images", label: "이미지" },
  { id: "notice", label: "공지사항" },
  { id: "i18n", label: "중국어·영어" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const FIELD_ERRORS: Record<string, string> = {
  slug: "영문 소문자, 숫자, 하이픈(-)만 쓸 수 있습니다. 공개하려면 꼭 입력해야 합니다.",
  titleKo: "공개하려면 한국어 제목을 입력해야 합니다.",
  youtubeUrl: "유튜브 영상 주소를 입력하세요. 예: https://youtu.be/Ky1PVk-TXu8",
};
const URL_ERROR = "https:// 로 시작하는 주소를 입력하세요.";

type Draft = GamePageInput;

function toDraft(page: GamePage): Draft {
  // 목록 순서는 PageOrder 가 따로 저장한다.
  const { gameId: _gameId, kvPath: _kv, cardPath: _card, screenshotPaths: _shots, updatedAt: _updated, sortOrder: _sort, ...rest } = page;
  return rest;
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-[14px]">
      <span className="text-[13px] font-semibold text-ink-2">{label}</span>
      {children}
      {error ? <span className="text-[12.5px] font-medium text-heat-hot">{error}</span> : hint ? <span className="text-[12.5px] text-muted">{hint}</span> : null}
    </label>
  );
}

function Section({ id, title, description, children }: { id: SectionId; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 bg-panel rounded-2xl shadow-paper p-6 flex flex-col gap-5" aria-labelledby={`${id}-title`}>
      <div>
        <h2 id={`${id}-title`} className="text-[16px] font-bold tracking-[-.02em]">
          {title}
        </h2>
        {description && <p className="text-[13px] text-muted mt-1">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export default function GamePageEditor({
  page,
  order,
  loungeId,
  logoPath,
  siteUrl,
}: {
  page: GamePage;
  /** 게임 로고(games.logo_path). 게임 페이지가 아니라 게임에 저장된다. */
  logoPath: string | null;
  /** 웹사이트 게임 목록 순서(이 게임 포함). */
  order: GamePageOrderItem[];
  /** 문의함에서 연결한 네이버 라운지 ID. 웹사이트 공지사항과 라운지 버튼이 여기서 나온다. */
  loungeId: string | null;
  siteUrl: string | null;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => toDraft(page));
  const [invalid, setInvalid] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  // 서버가 저장 후 새 값을 내려주면(이미지 업로드 뒤 refresh 등) 글 입력은 건드리지 않는다.
  const savedRef = useRef(toDraft(page));
  const dirty = JSON.stringify(draft) !== JSON.stringify(savedRef.current);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setInvalid((current) => current.filter((field) => field !== key));
  }

  function text(key: keyof Draft) {
    return {
      value: draft[key] as string,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, event.target.value as never),
      className: `${INPUT} ${invalid.includes(key) ? INPUT_INVALID : ""}`,
      "aria-invalid": invalid.includes(key) || undefined,
    };
  }

  function errorFor(key: keyof Draft): string | undefined {
    if (!invalid.includes(key)) return undefined;
    return FIELD_ERRORS[key] ?? URL_ERROR;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);

    let json: { success: boolean; error?: string; fields?: string[]; page?: GamePage };
    try {
      const response = await fetch(`/api/games/${page.gameId}/page`, {
        method: "PUT",
        body: JSON.stringify(draft),
      });
      json = await response.json();
    } catch {
      setSaving(false);
      setMessage({ tone: "error", text: "저장하지 못했습니다. 다시 시도해주세요." });
      return;
    }
    setSaving(false);

    if (!json.success || !json.page) {
      if (json.error === "invalid_input" && json.fields) {
        setInvalid(json.fields);
        setMessage({ tone: "error", text: "표시된 칸을 고친 뒤 다시 저장하세요." });
      } else if (json.error === "slug_taken") {
        setInvalid(["slug"]);
        setMessage({ tone: "error", text: "다른 게임이 이미 쓰는 주소입니다. 주소를 바꿔주세요." });
      } else {
        setMessage({ tone: "error", text: "저장하지 못했습니다. 다시 시도해주세요." });
      }
      return;
    }

    savedRef.current = toDraft(json.page);
    setDraft(savedRef.current);
    setMessage({
      tone: "success",
      text: json.page.published ? "저장했습니다. 웹사이트에 바로 반영됩니다." : "저장했습니다. 공개는 꺼져 있습니다.",
    });
    router.refresh();
  }

  const liveUrl = siteUrl && page.published && page.slug ? `${siteUrl.replace(/\/$/, "")}/games/${page.slug}` : null;

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-[176px_minmax(0,760px)] justify-center gap-8 px-6 pt-6">
      <nav className="sticky top-6 self-start flex flex-col gap-0.5" aria-label="섹션">
        {SECTIONS.map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="h-8 px-2.5 flex items-center rounded-lg text-[13.5px] font-medium text-ink-2 hover:bg-line-soft hover:text-ink active:bg-line transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            {section.label}
          </a>
        ))}
      </nav>

      <div className="flex flex-col gap-5 min-w-0">
        <Section id="publish" title="공개 설정" description="공개를 켜면 웹사이트 게임 목록과 상세 페이지에 나옵니다.">
          <label className="flex items-center justify-between gap-4 rounded-xl bg-well px-4 py-3.5 cursor-pointer">
            <span className="flex flex-col">
              <span className="font-semibold text-[14px]">웹사이트에 공개</span>
              <span className="text-[12.5px] text-muted">
                {draft.published ? "저장하면 웹사이트에 보입니다." : "꺼져 있으면 웹사이트에서 이 게임이 숨겨집니다."}
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={draft.published}
              onChange={(event) => set("published", event.target.checked)}
              className="switch"
            />
          </label>
          {liveUrl && (
            <a href={liveUrl} target="_blank" rel="noopener noreferrer" className={`text-[13.5px] w-fit ${LINK}`}>
              웹사이트에서 보기 ↗
            </a>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="페이지 주소" hint="예: goddess-idle → /games/goddess-idle" error={errorFor("slug")}>
              <input {...text("slug")} placeholder="goddess-idle" autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="출시 상태" hint="서비스 중이면 다운로드 버튼, 아니면 출시 예정 카드로 보입니다.">
              <select
                value={draft.releaseStatus}
                onChange={(event) => set("releaseStatus", event.target.value as Draft["releaseStatus"])}
                className={`${INPUT} appearance-none pr-8 select-chevron`}
              >
                {RELEASE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {RELEASE_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <PageOrder gameId={page.gameId} items={order} />
        </Section>

        <OneStoreImport
          gameId={page.gameId}
          url={draft.onestoreUrl}
          onUrlChange={(value) => set("onestoreUrl", value)}
          sync={draft.onestoreSync}
          onSyncChange={(value) => set("onestoreSync", value)}
          urlInvalid={invalid.includes("onestoreUrl")}
          onImported={(fields) => {
            // 원스토어 출시일은 새 버전을 올리면 바뀔 수 있어, 이미 적어 둔 출시일은 덮지 않는다.
            setDraft((current) => ({ ...current, ...fields, ...(current.releaseDate.trim() !== "" ? { releaseDate: current.releaseDate } : {}) }));
            setInvalid([]);
          }}
        />

        <Section id="basics" title="기본 정보">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="게임 제목" error={errorFor("titleKo")}>
              <input {...text("titleKo")} placeholder="여신키우기: 방치형 RPG" />
            </Field>
            <Field label="장르">
              <input {...text("genreKo")} placeholder="방치형 RPG" />
            </Field>
            <Field label="이용등급">
              <input {...text("ageRating")} placeholder="15세 이용가" />
            </Field>
            <Field label="개발사">
              <input {...text("developer")} placeholder="RunXuGame" />
            </Field>
            <Field label="출시일" hint="글자 그대로 나옵니다. 정해지지 않았으면 '2026년 4분기 출시 예정'처럼 적어도 됩니다.">
              <input {...text("releaseDate")} placeholder="2026.08.20" />
            </Field>
            <Field label="사전예약 기간" hint="'사전예약 중'인 게임에만 나옵니다.">
              <input {...text("preregPeriod")} placeholder="2026.09.30 ~ 2026.10.30" />
            </Field>
          </div>
          <Field label="한 줄 소개" hint="게임 목록 카드와 상세 페이지 제목 아래에 나옵니다.">
            <input {...text("taglineKo")} placeholder="손을 떼도, 여신은 계속 강해진다." />
          </Field>
          <Field label="게임 소개" hint="스토어 상품 설명을 그대로 붙여 넣으세요. 줄바꿈이 그대로 보이고, ◆로 시작하는 줄은 소제목이 됩니다.">
            <textarea {...text("descriptionKo")} rows={14} className={`${text("descriptionKo").className} leading-[1.7]`} />
          </Field>
        </Section>

        <Section id="links" title="다운로드와 링크" description="비워 둔 링크는 웹사이트에서 버튼이 숨겨집니다.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="원스토어" error={errorFor("onestoreUrl")}>
              <input {...text("onestoreUrl")} type="url" placeholder="https://onesto.re/0001007974" />
            </Field>
            <Field label="구글 플레이" error={errorFor("googlePlayUrl")}>
              <input {...text("googlePlayUrl")} type="url" placeholder="https://play.google.com/store/apps/details?id=…" />
            </Field>
            <Field label="앱스토어" error={errorFor("appStoreUrl")}>
              <input {...text("appStoreUrl")} type="url" placeholder="https://apps.apple.com/…" />
            </Field>
            <Field label="앱인토스" hint="토스 공유 링크(https)를 넣으세요. intoss:// 주소는 토스 앱 밖에서 열리지 않습니다." error={errorFor("tossUrl")}>
              <input {...text("tossUrl")} type="url" placeholder="https://…" />
            </Field>
            <Field label="유튜브 트레일러 주소" error={errorFor("youtubeUrl")}>
              <input {...text("youtubeUrl")} type="url" placeholder="https://youtu.be/Ky1PVk-TXu8" spellCheck={false} />
            </Field>
            <Field label="확률 정보 페이지" hint="운영정책 탭의 '확률 정보 보기' 버튼이 이 주소로 갑니다." error={errorFor("probabilityUrl")}>
              <input {...text("probabilityUrl")} type="url" placeholder="https://…" />
            </Field>
            <Field label="운영정책" hint="웹사이트 게임 상세 맨 아래 '운영정책' 링크가 이 주소로 갑니다. 네이버 라운지 운영정책 글 주소를 넣으세요." error={errorFor("policyUrl")}>
              <input {...text("policyUrl")} type="url" placeholder="https://game.naver.com/lounge/…/board/detail/…" />
            </Field>
            <Field label="디스코드" hint="웹사이트 게임 상세의 네이버 라운지 버튼 옆에 디스코드 버튼이 이 주소로 나옵니다." error={errorFor("discordUrl")}>
              <input {...text("discordUrl")} type="url" placeholder="https://discord.gg/…" />
            </Field>
          </div>
        </Section>

        <ImageSection page={page} logoPath={logoPath} />

        <Section id="notice" title="공지사항" description="웹사이트 공지사항 탭은 네이버 라운지의 '공지사항' 게시판 글을 그대로 보여줍니다.">
          {loungeId ? (
            <p className="text-[14px]">
              연결된 라운지:{" "}
              <a
                href={`https://game.naver.com/lounge/${loungeId}/home`}
                target="_blank"
                rel="noopener noreferrer"
                className={LINK}
              >
                {loungeId} ↗
              </a>
              <span className="block text-[12.5px] text-muted mt-1">
                라운지에 공지를 올리면 10분 안에 웹사이트에도 나옵니다. 상세 페이지의 &lsquo;네이버 라운지 바로가기&rsquo; 버튼도 이 라운지로 연결됩니다.
              </span>
            </p>
          ) : (
            <p className="text-[14px] text-muted">
              연결된 네이버 라운지가 없어 웹사이트 공지사항 탭이 비어 있습니다. 문의함의 &lsquo;게임 설정 → 네이버 라운지 연결&rsquo;에서 연결하세요.
            </p>
          )}
        </Section>

        <details id="i18n" className="scroll-mt-6 bg-panel rounded-2xl shadow-paper p-6 group">
          <summary className="flex items-center gap-2 cursor-pointer list-none text-[16px] font-bold tracking-[-.02em] [&::-webkit-details-marker]:hidden">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted transition-transform group-open:rotate-90" aria-hidden="true">
              <path d="m9 6 6 6-6 6" />
            </svg>
            중국어·영어 <span className="text-[13px] font-medium text-muted">선택</span>
          </summary>
          <p className="text-[13px] text-muted mt-1 ml-6">비워 두면 중국어·영어 페이지에도 한국어가 나옵니다.</p>
          <div className="grid gap-4 sm:grid-cols-2 mt-4">
            <Field label="제목 (중국어)"><input {...text("titleZh")} /></Field>
            <Field label="제목 (영어)"><input {...text("titleEn")} /></Field>
            <Field label="장르 (중국어)"><input {...text("genreZh")} /></Field>
            <Field label="장르 (영어)"><input {...text("genreEn")} /></Field>
            <Field label="한 줄 소개 (중국어)"><input {...text("taglineZh")} /></Field>
            <Field label="한 줄 소개 (영어)"><input {...text("taglineEn")} /></Field>
          </div>
          <div className="grid gap-4 mt-4">
            <Field label="게임 소개 (중국어)"><textarea {...text("descriptionZh")} rows={6} /></Field>
            <Field label="게임 소개 (영어)"><textarea {...text("descriptionEn")} rows={6} /></Field>
          </div>
        </details>

        {/* 떠 있는 반투명 막대. 내용이 아래로 지나가도 저장 버튼은 늘 같은 자리에 있다. */}
        <div className="sticky bottom-0 z-10 -mx-3 mt-1 mb-0 px-4 py-3 rounded-t-2xl bg-panel/80 backdrop-blur-xl shadow-[0_-8px_24px_-16px_rgba(24,32,46,.35)] ring-1 ring-line-soft flex items-center gap-4">
          <button
            type="submit"
            disabled={saving}
            className="h-[38px] px-5 rounded-[10px] bg-accent text-[14px] font-semibold text-white hover:brightness-105 active:brightness-95 disabled:opacity-60 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            {saving ? "저장 중…" : "저장"}
          </button>
          {dirty && !saving && (
            <span className="flex items-center gap-1.5 text-[13px] text-ink-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent" aria-hidden="true" />
              저장하지 않은 변경이 있습니다.
            </span>
          )}
          <StatusMessage tone={message?.tone ?? "muted"} className="text-[13.5px] font-medium">
            {message?.text}
          </StatusMessage>
        </div>
      </div>
    </form>
  );
}

const IMAGE_SLOTS: Array<{ kind: Exclude<ImageKind, "screenshot">; label: string; hint: string; ratio: string; span: string }> = [
  { kind: "kv", label: "키 비주얼", hint: "상세 페이지 맨 위. 가로 4:1, 1280×320 이상 권장.", ratio: "aspect-[4/1]", span: "sm:col-span-2" },
  { kind: "card", label: "목록 카드", hint: "게임 목록에 나오는 이미지. 16:9 권장.", ratio: "aspect-video", span: "" },
];

const UPLOAD_ERRORS: Record<string, string> = {
  not_image: "이미지 파일만 올릴 수 있습니다.",
  too_large: "4MB 아래로 줄이지 못했습니다. 더 작은 이미지를 올려주세요.",
  too_many: `스크린샷은 ${MAX_SCREENSHOTS}장까지 올릴 수 있습니다.`,
};

/**
 * 웹사이트 게임 목록 순서. 다른 게임 번호를 몰라도 되게 전체 순서를 보여주고, 위·아래로 옮기면 바로 저장한다.
 * 배너·대표 게임·전체 게임이 모두 이 순서를 따른다.
 */
function PageOrder({ gameId, items: initial }: { gameId: string; items: GamePageOrderItem[] }) {
  const [items, setItems] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function move(index: number, step: -1 | 1) {
    const target = index + step;
    if (target < 0 || target >= items.length) return;
    const previous = items;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/games/page-order", {
        method: "PUT",
        body: JSON.stringify({ gameIds: next.map((item) => item.gameId) }),
      });
      const json: { success: boolean } = await response.json();
      if (!json.success) throw new Error("save_failed");
    } catch {
      setItems(previous);
      setError("순서를 저장하지 못했습니다. 다시 시도해주세요.");
    }
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold text-ink-2">목록 순서</span>
      <ol className="rounded-xl ring-1 ring-line-soft divide-y divide-line-soft overflow-hidden">
        {items.map((item, index) => {
          const current = item.gameId === gameId;
          return (
            <li key={item.gameId} className={`flex items-center gap-3 pl-3 pr-1.5 h-11 text-[14px] ${current ? "bg-accent/10" : ""}`}>
              <span className="w-5 text-right text-muted tabular-nums">{index + 1}</span>
              <span className={`flex-1 min-w-0 truncate ${current ? "font-semibold text-ink" : "text-ink-2"}`}>{item.title || "(제목 없음)"}</span>
              {!item.published && <span className="text-[12px] text-muted shrink-0">비공개</span>}
              <span className="flex shrink-0">
                {([-1, 1] as const).map((step) => {
                  const disabled = saving || index + step < 0 || index + step >= items.length;
                  return (
                    <button
                      key={step}
                      type="button"
                      onClick={() => move(index, step)}
                      disabled={disabled}
                      aria-label={`${item.title} ${step < 0 ? "위로" : "아래로"}`}
                      className="w-8 h-8 rounded-lg text-muted hover:text-ink hover:bg-well disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                    >
                      {step < 0 ? "↑" : "↓"}
                    </button>
                  );
                })}
              </span>
            </li>
          );
        })}
      </ol>
      {error ? (
        <span className="text-[12.5px] font-medium text-heat-hot">{error}</span>
      ) : (
        <span className="text-[12.5px] text-muted">위에 있을수록 웹사이트에서 먼저 나옵니다. 옮기면 바로 저장됩니다.</span>
      )}
    </div>
  );
}

/** 게임 로고(games.logo_path). 게임 페이지 행이 아니라 게임에 저장하므로 다른 이미지와 API가 다르다. */
function LogoSlot({ gameId, logoPath }: { gameId: string; logoPath: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = getGameLogoPublicUrl(logoPath);

  async function upload(picked: File) {
    setError(null);
    if (checkLogo(picked) === "not_image") return setError(LOGO_PROBLEM_TEXT.not_image);
    setBusy(true);
    try {
      const file = picked.size > MAX_LOGO_BYTES ? await shrinkImage(picked, MAX_LOGO_BYTES) : picked;
      if (!file) {
        setError(LOGO_PROBLEM_TEXT.too_large);
      } else {
        const formData = new FormData();
        formData.set("file", file);
        const response = await fetch(`/api/games/${gameId}/logo`, { method: "POST", body: formData });
        const json: { success: boolean; error?: string } = await response.json();
        if (json.success) router.refresh();
        else setError(LOGO_PROBLEM_TEXT[json.error as LogoProblem] ?? "로고를 올리지 못했습니다. 다시 시도해주세요.");
      }
    } catch {
      setError("로고를 올리지 못했습니다. 다시 시도해주세요.");
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-2 min-w-0">
      <span className="text-[13px] font-semibold text-ink-2">로고</span>
      <div className="aspect-video w-full rounded-xl ring-1 ring-line-soft bg-well overflow-hidden flex items-center justify-center">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="로고 미리보기" className="h-full aspect-square object-cover" />
        ) : (
          <span className="text-[12.5px] text-muted">이미지 없음</span>
        )}
      </div>
      <span className="text-[12.5px] text-muted">고객센터 게임 선택과 관리자 왼쪽 게임 목록에 나오는 이미지. 정사각형 권장.</span>
      <div className="flex gap-2">
        <label className={`${BTN_GHOST} ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {busy ? "올리는 중…" : logoPath ? "바꾸기" : "올리기"}
          <input
            type="file"
            accept={LOGO_TYPES.join(",")}
            aria-label="로고 이미지 파일"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
        </label>
      </div>
      <StatusMessage className="text-[12.5px] font-medium">{error}</StatusMessage>
    </div>
  );
}

function ImageSection({ page, logoPath }: { page: GamePage; logoPath: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  // 오류는 누른 버튼 바로 아래에 띄운다(kv·card·screenshot, 지우기는 그 이미지의 kind).
  const [error, setErrorState] = useState<{ kind: ImageKind; text: string } | null>(null);
  const errorFor = (kind: ImageKind) => (error?.kind === kind ? error.text : null);

  async function upload(kind: ImageKind, picked: File) {
    const setError = (text: string) => setErrorState({ kind, text });
    if (!picked.type.startsWith("image/")) return setError(UPLOAD_ERRORS.not_image);
    setBusy(kind);
    setErrorState(null);
    // 4MB가 넘으면 서버로 보내기 전에 브라우저에서 JPG로 줄인다.
    const file = picked.size > MAX_IMAGE_BYTES ? await shrinkImage(picked, MAX_IMAGE_BYTES) : picked;
    if (!file) {
      setBusy(null);
      return setError(UPLOAD_ERRORS.too_large);
    }
    const formData = new FormData();
    formData.set("kind", kind);
    formData.set("file", file);
    try {
      const response = await fetch(`/api/games/${page.gameId}/page/images`, { method: "POST", body: formData });
      const json: { success: boolean; error?: string } = await response.json();
      if (!json.success) setError(UPLOAD_ERRORS[json.error ?? ""] ?? "이미지를 올리지 못했습니다. 다시 시도해주세요.");
      else router.refresh();
    } catch {
      setError("이미지를 올리지 못했습니다. 다시 시도해주세요.");
    }
    setBusy(null);
  }

  async function remove(kind: ImageKind, path: string) {
    const setError = (text: string) => setErrorState({ kind, text });
    setBusy(path);
    setErrorState(null);
    try {
      const response = await fetch(`/api/games/${page.gameId}/page/images`, {
        method: "DELETE",
        body: JSON.stringify({ kind, path }),
      });
      const json: { success: boolean } = await response.json();
      if (!json.success) setError("이미지를 지우지 못했습니다. 다시 시도해주세요.");
      else router.refresh();
    } catch {
      setError("이미지를 지우지 못했습니다. 다시 시도해주세요.");
    }
    setBusy(null);
  }

  function picker(kind: ImageKind, label: string) {
    return (
      <label className={`${BTN_GHOST} ${busy ? "pointer-events-none opacity-60" : ""}`}>
        {busy === kind ? "올리는 중…" : label}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(kind, file);
          }}
        />
      </label>
    );
  }

  return (
    <Section id="images" title="이미지" description="올리면 바로 저장됩니다. 4MB(로고는 2MB)가 넘는 이미지는 올릴 때 자동으로 줄입니다.">
      <div className="grid gap-5 sm:grid-cols-2">
        {IMAGE_SLOTS.map((slot) => {
          const path = slot.kind === "kv" ? page.kvPath : page.cardPath;
          const url = getGameSiteImageUrl(path);
          return (
            <div key={slot.kind} className={`flex flex-col gap-2 min-w-0 ${slot.span}`}>
              <span className="text-[13px] font-semibold text-ink-2">{slot.label}</span>
              <div className={`${slot.ratio} w-full rounded-xl ring-1 ring-line-soft bg-well overflow-hidden flex items-center justify-center`}>
                {url && !url.startsWith("/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt={`${slot.label} 미리보기`} className="w-full h-full object-cover" />
                ) : url ? (
                  <span className="text-[12.5px] text-muted px-3 text-center">웹사이트 기본 이미지 사용 중<br />{url}</span>
                ) : (
                  <span className="text-[12.5px] text-muted">이미지 없음</span>
                )}
              </div>
              <span className="text-[12.5px] text-muted">{slot.hint}</span>
              <div className="flex gap-2">
                {picker(slot.kind, path ? "바꾸기" : "올리기")}
                {path && (
                  <button
                    type="button"
                    onClick={() => remove(slot.kind, path)}
                    disabled={busy !== null}
                    className="h-[38px] px-3 rounded-[10px] text-[13.5px] font-medium text-muted hover:text-heat-hot hover:bg-well disabled:opacity-60 transition-colors"
                  >
                    {busy === path ? "지우는 중…" : "지우기"}
                  </button>
                )}
              </div>
              <StatusMessage className="text-[12.5px] font-medium">{errorFor(slot.kind)}</StatusMessage>
            </div>
          );
        })}
        <LogoSlot gameId={page.gameId} logoPath={logoPath} />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-ink-2">
            스크린샷 <span className="text-muted font-normal tabular-nums">{page.screenshotPaths.length}/{MAX_SCREENSHOTS}</span>
          </span>
          {page.screenshotPaths.length < MAX_SCREENSHOTS && picker("screenshot", "추가")}
        </div>
        <StatusMessage className="text-[12.5px] font-medium">{errorFor("screenshot")}</StatusMessage>
        {page.screenshotPaths.length === 0 ? (
          <p className="text-[12.5px] text-muted">스크린샷이 없으면 웹사이트에서 스크린샷 칸이 숨겨집니다.</p>
        ) : (
          // 스크린샷은 가로·세로가 섞여 있어 높이만 맞추고 원래 비율대로 보여준다.
          <ul className="flex flex-wrap gap-3">
            {page.screenshotPaths.map((path, index) => {
              const url = getGameSiteImageUrl(path);
              return (
                <li key={path} className="relative group h-40 rounded-xl ring-1 ring-line-soft bg-well overflow-hidden">
                  {url && !url.startsWith("/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={url} alt={`스크린샷 ${index + 1}`} className="h-full w-auto max-w-[18rem] object-contain" />
                  ) : (
                    <span className="flex h-full w-24 items-center text-[11px] text-muted px-2 text-center break-all">{path}</span>
                  )}
                  <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 text-[11px] font-medium text-white tabular-nums">
                    {index + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => remove("screenshot", path)}
                    disabled={busy !== null}
                    aria-label={`스크린샷 ${index + 1} 지우기`}
                    className="absolute right-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white hover:bg-heat-hot focus-visible:bg-heat-hot disabled:opacity-60 transition-colors"
                  >
                    {busy === path ? "지우는 중…" : "지우기"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Section>
  );
}

type ImportedFields = Partial<
  Pick<Draft, "onestoreUrl" | "titleKo" | "genreKo" | "ageRating" | "taglineKo" | "descriptionKo" | "youtubeUrl" | "releaseDate" | "preregPeriod">
>;

const IMPORT_ERRORS: Record<string, string> = {
  invalid_url: "원스토어 상품·사전예약 주소가 아닙니다. 예: https://onesto.re/0001007974",
  not_found: "원스토어에서 이 상품을 찾지 못했습니다. 주소를 확인하세요.",
  fetch_failed: "원스토어 페이지를 읽지 못했습니다. 잠시 뒤 다시 시도하세요.",
};

/** 원스토어 주소로 제목·장르·이용등급·한 줄 소개·게임 소개를 채우고, 고르면 스크린샷·대표 이미지도 가져온다. */
function OneStoreImport({
  gameId,
  url,
  onUrlChange,
  sync,
  onSyncChange,
  urlInvalid,
  onImported,
}: {
  gameId: string;
  url: string;
  onUrlChange: (value: string) => void;
  sync: boolean;
  onSyncChange: (value: boolean) => void;
  urlInvalid: boolean;
  onImported: (fields: ImportedFields) => void;
}) {
  const router = useRouter();
  const [withImages, setWithImages] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "warning" | "error"; text: string } | null>(null);

  async function handleImport() {
    if (url.trim() === "") {
      setMessage({ tone: "error", text: IMPORT_ERRORS.invalid_url });
      return;
    }
    setLoading(true);
    setMessage(null);

    let json: {
      success: boolean;
      error?: string;
      warning?: string;
      product?: {
        url: string;
        title: string;
        genre: string | null;
        ageRating: string | null;
        tagline: string | null;
        description: string | null;
        youtubeUrl: string | null;
        releaseDate: string | null;
        preregPeriod: string | null;
      };
      imported?: { card: boolean; screenshots: number };
    };
    try {
      const response = await fetch(`/api/games/${gameId}/page/onestore`, {
        method: "POST",
        body: JSON.stringify({ url, images: withImages }),
      });
      json = await response.json();
    } catch {
      json = { success: false, error: "fetch_failed" };
    }
    setLoading(false);

    if (!json.success || !json.product) {
      setMessage({ tone: "error", text: IMPORT_ERRORS[json.error ?? ""] ?? IMPORT_ERRORS.fetch_failed });
      return;
    }

    const { product, imported } = json;
    const fields: ImportedFields = { onestoreUrl: product.url, titleKo: product.title };
    if (product.genre) fields.genreKo = product.genre;
    if (product.ageRating) fields.ageRating = product.ageRating;
    if (product.tagline) fields.taglineKo = product.tagline;
    if (product.description) fields.descriptionKo = product.description;
    if (product.youtubeUrl) fields.youtubeUrl = product.youtubeUrl;
    if (product.releaseDate) fields.releaseDate = product.releaseDate;
    if (product.preregPeriod) fields.preregPeriod = product.preregPeriod;
    onImported(fields);

    const parts = ["글을 채웠습니다. 확인한 뒤 아래 저장을 누르세요."];
    if (imported && (imported.card || imported.screenshots > 0)) {
      parts.push(`이미지는 바로 저장했습니다(${[imported.card ? "목록 카드" : null, imported.screenshots ? `스크린샷 ${imported.screenshots}장` : null].filter(Boolean).join(", ")}).`);
      router.refresh();
    }
    if (json.warning) parts.push("일부 이미지는 가져오지 못했습니다.");
    setMessage({ tone: json.warning ? "warning" : "success", text: parts.join(" ") });
  }

  return (
    <Section id="onestore" title="원스토어에서 불러오기" description="원스토어 상품 페이지나 사전예약 페이지의 제목, 장르, 이용등급, 한 줄 소개, 게임 소개, 유튜브 트레일러를 그대로 가져와 아래 칸을 채웁니다. 사전예약 페이지에서는 출시 예정일과 사전예약 기간도 가져오고, 장르는 없습니다.">
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          type="url"
          value={url}
          onChange={(event) => onUrlChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void handleImport();
            }
          }}
          placeholder="https://onesto.re/0001007974"
          aria-label="원스토어 상품 주소"
          aria-invalid={urlInvalid || undefined}
          className={`${INPUT} ${urlInvalid ? INPUT_INVALID : ""}`}
        />
        <button
          type="button"
          onClick={handleImport}
          disabled={loading}
          className="shrink-0 h-[38px] px-4 rounded-[10px] bg-ink text-[13.5px] font-semibold text-white hover:bg-ink/90 active:bg-ink/80 disabled:opacity-60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          {loading ? "불러오는 중…" : "불러오기"}
        </button>
      </div>
      <label className="flex items-center gap-2 text-[14px] cursor-pointer w-fit">
        <input type="checkbox" checked={withImages} onChange={(event) => setWithImages(event.target.checked)} className="w-4 h-4 accent-accent" />
        스크린샷과 대표 이미지도 가져오기
        <span className="text-[12.5px] text-muted">(지금 올려 둔 스크린샷·목록 카드를 바꿉니다)</span>
      </label>
      <StatusMessage tone={message?.tone ?? "muted"} className="text-sm">
        {message?.text}
      </StatusMessage>
      <label className="flex items-center justify-between gap-4 rounded-xl bg-well px-4 py-3.5 cursor-pointer">
        <span className="flex flex-col">
          <span className="font-semibold text-[14px]">원스토어 내용 자동 반영</span>
          <span className="text-[12.5px] text-muted">
            {sync
              ? "웹사이트가 원스토어를 직접 읽어 제목, 장르, 이용등급, 게임 소개, 스크린샷을 보여줍니다. 원스토어에서 바꾸면 1시간 안에 반영되고, 원스토어를 못 읽을 때는 아래 저장된 내용을 보여줍니다."
              : "꺼져 있으면 아래 저장된 내용만 보여줍니다. 원스토어가 바뀌면 다시 불러온 뒤 저장해야 합니다."}
          </span>
          {urlInvalid && <span className="text-[12.5px] font-medium text-heat-hot mt-1">자동 반영하려면 원스토어 주소를 입력하세요.</span>}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={sync}
          onChange={(event) => onSyncChange(event.target.checked)}
          className="switch"
        />
      </label>
    </Section>
  );
}
