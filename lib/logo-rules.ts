/** 게임 로고 규칙. 게임 추가 폼, 웹사이트 게임 페이지의 로고 교체, 로고 API가 같이 쓴다. */
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** 게임 레일의 next/image가 그릴 수 있는 형식만 받는다(SVG·HEIC는 안 그려진다). */
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export type LogoProblem = "not_image" | "too_large";

export function checkLogo(file: { type: string; size: number }): LogoProblem | null {
  if (!LOGO_TYPES.includes(file.type)) return "not_image";
  if (file.size > MAX_LOGO_BYTES) return "too_large";
  return null;
}

export const LOGO_PROBLEM_TEXT: Record<LogoProblem, string> = {
  not_image: "PNG, JPG, WEBP, GIF 이미지만 등록할 수 있습니다.",
  too_large: "로고 이미지는 2MB 이하만 등록할 수 있습니다.",
};
