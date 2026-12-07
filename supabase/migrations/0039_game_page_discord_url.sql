-- 웹사이트 게임 상세의 디스코드 링크. 네이버 라운지 버튼 옆에 디스코드 아이콘 버튼으로 나온다.
-- 관리자 "웹사이트 게임 페이지"는 game_pages 열을 이름으로 읽으므로 관리자 배포 전에 실행한다.
-- (theplayplus-web 저장소 0014와 같은 내용. 같은 Supabase에 한 번만 실행한다.) Safe to re-run.
alter table game_pages add column if not exists discord_url text;
