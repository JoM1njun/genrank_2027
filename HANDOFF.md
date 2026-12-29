# HANDOFF.md — 하나만 보고 나오기 작업 인계서

> **프로젝트**: GENRANK.COM 공모전 2027 개발 부문 출품작 — **하나만 보고 나오기**
> **기술 스택**: Next.js (App Router) + TypeScript + 서버 스냅샷/캐시(로컬 JSON 또는 Supabase)
> **원격 저장소**: `https://github.com/JoM1njun/genrank_2027.git` (`origin`, 기본 브랜치 `main`)

---

## 1. 절대 정책 (모든 세션 시작 시 필독)

1. **NO AUTO COMMIT / NO AUTO PUSH**
   - 에이전트는 절대 `git commit` 또는 `git push`를 실행하지 않는다.
   - 원격 반영은 사용자가 직접 검토 후 수동으로 진행한다.
   - `.githooks/pre-commit` 및 `.githooks/pre-push`가 `core.hooksPath = .githooks`로 활성화되어 자동 커밋·푸시 및 민감 정보 유출을 차단한다.
2. **기준 문서 및 충돌 우선순위**
   - 전체 PDF 대신 **`docs/spec-one-artifact.md`**를 1차 기준 문서로 참조한다.
   - 우선순위: **2차본 기획서(`docs/spec-one-artifact.md`) > 서버 스냅샷/캐시 > API 키 서버 격리 > 출처 표기 규칙(`src/lib/attribution.ts`) > 구버전 메모/기본값**
3. **API 키 서버 격리**
   - 모든 API 키는 `.env.local`에만 존재하며, 서버 전용 코드(`src/app/api/**`, `src/lib/server/**`, `scripts/**`)에서만 `src/lib/server/env.ts`를 통해 읽는다.
   - 클라이언트 컴포넌트, `NEXT_PUBLIC_*`, 문서(`agent.md`, `HANDOFF.md`, `README.md`), 커밋 메시지에 평문 키를 절대 남기지 않는다.
4. **모바일 3단계 IA & 비주얼 규칙**
   - 3단계 정보 구조: **① 오늘의 한 점 → ② 엎어 두기 → ③ 열리는 이야기** (+ 박물관 밖 1분 체험, 이번 주 빈틈)
   - 무드: **차분한 전시실 다크/미니멀 무드**, **`Noto Sans KR`**, 여백 중심 레이아웃, 과한 그라데이션·그림자·이모지 배제
   - 허용 npm UI 패키지: **`motion`**, **`radix-ui`** 프리미티브만 허용 (`prefers-reduced-motion` 준수, **설치는 단계 3에서 진행**)
   - 출처 표기: 모든 숫자 옆 측정 주·원문 링크, 모든 화면 하단 **`출처 GenRank.com`** 고정 슬롯(`src/lib/attribution.ts`)

---

## 2. 현재 완료 상태 (단계 0~4: 최종 제출 대비 마감 완료)

| 항목 | 상태 | 파일 / 설정 |
| --- | --- | --- |
| Git 초기화 및 `origin` 연결 | 완료 | `main` 브랜치, `origin` = `https://github.com/JoM1njun/genrank_2027.git` |
| 로컬 커밋/푸시 차단 훅 | 완료 | `.githooks/pre-commit`, `.githooks/pre-push` (`core.hooksPath=.githooks`) |
| 2차본 기획서 기준 요약 | 완료 | `docs/spec-one-artifact.md` |
| 환경 변수 및 무시 목록 | 완료 | `.env.local`(실제 키, gitignored), `.env.example`(마스킹), `.gitignore` |
| 공통 출처 상수/유틸 | 완료 | `src/lib/attribution.ts` |
| 서버 전용 설정/스냅샷/규칙 모듈 | 완료 | `src/lib/server/env.ts`, `snapshot.ts`, `gallery-closures.ts`, `field-verification.ts`, `entity-normalizer.ts`, `snapshot-store.ts` |
| 휴실 필터 & 14일 확인표 초기 시드 | 완료 | `data/seed/gallery-closures.json`, `data/seed/field-verification.seed.json` (청자실 11 + 분청사기·백자실 11 = 22점) |
| 공용 배치 유틸(쿼터·ETag·XML) | 완료 | `scripts/lib/env-loader.ts`, `quota.ts`, `http-cache.ts`, `xml-parser.ts` |
| GenRank 배치 수집 스크립트 | 완료 | `scripts/sync-genrank.ts` (50개 배치, ETag/304, `X-GenRank-Stale`, 301/410/retired, 정규화 누적) |
| 박물관·미술관 다중 어댑터 배치 | 완료 | `scripts/sync-museums.ts` (e뮤지엄, MMCA 소장품/전시, 전국박물관정보표준데이터) |
| 실루엣 PNG/SVG 생성 배치 | 완료 | `scripts/build-silhouettes.ts` → `public/silhouettes/*.png`, `*.svg` + `silhouettes-manifest.json` |
| Next.js Route Handlers (4종) | 완료 | `GET /api/draw` (`?invite=` 포함), `GET /api/artifacts/[id]/reveal`, `POST /api/artifacts/[id]/missing`, `GET /api/gaps/[week]` |
| 항목별 고유 URL·OG·SEO·SSR | 완료 | `/gap/[museum]/[week]`, `/gaps/[week]`, 동적 `opengraph-image.tsx` 3종, `sitemap.ts`, `robots.ts` |
| UI 패키지 (`motion`, `radix-ui`) | 완료 | `motion`, `@radix-ui/react-dialog` + `MotionConfig reducedMotion="user"` |
| 기울기 센서·타이머 훅 | 완료 | `src/hooks/useFaceDownTimer.ts` (iOS `requestPermission`, 2초 연속 엎음, `visibilitychange`/`pagehide` `"약"` 복원, PC `Space`/버튼 폴백) |
| 모바일 3대 화면 + 1분 체험 모달 | 완료 | `StepOneArtifact.tsx`, `StepFaceDown.tsx`, `StepRevealStory.tsx`, `OneMinuteTrialDialog.tsx`, `OneArtifactExperience.tsx` |
| `unslop`·`impeccable` 모바일 마감 | 완료 | iOS/Android safe-area 여백, 최소 44px+ 터치 타깃, 16px 입력(iOS 줌 방지), `word-break: keep-all`, WCAG AA 이상 다크 대비(`#949087`+) |
| 실제 모바일 화면 캡처 & README | 완료 | `docs/screenshots/01~04.png`, `README.md` (캡처, API 경로, AI 도구 사용 범위) |
| 작업 규칙 및 대체 검수표 | 완료 | `agent.md`, `HANDOFF.md` |

---

## 3. 다음 단계 안내 (실데이터 반영 및 최종 제출 준비)

- **실 API 온라인 동기화 (네트워크 허용 로컬 터미널에서 1회 실행)**
  - `npm run sync:genrank` (월요일 주간 갱신 권장, 분 10/일 100/월 1,000 쿼터 자동 보호)
  - `npm run sync:museums` (e뮤지엄 일 1,000 쿼터 보호, 공식 소장품 설명·자유이용 사진 반영)
  - `npm run build:silhouettes` (실물 자유이용 사진 기반 배경 제거·이진화 실루엣 PNG/SVG 재생성)
- **현장 검증 및 최종 출품 확인 (기획서 6절·9절)**
  - 국립중앙박물관 `청자실`, `분청사기·백자실` 방문 후 `data/seed/field-verification.seed.json`의 `verified_at`, `status`, `needs_check` 갱신
  - iOS Safari / Android Chrome 실기기에서 5분 엎어 두기(화면 꺼짐 복귀 포함) 오차 5초 이내 확인
  - `agent.md` 6.3절 대체 UI/UX 검수 체크리스트 최종 확인 후 사용자 수동 커밋·푸시 및 배포 진행

---

## 4. 사용자 수동 Git 반영 가이드

변경 내역을 확인한 뒤 사용자가 직접 커밋·푸시할 때만 아래 명령을 사용한다:

```powershell
# 상태 및 민감 파일 제외 확인 (.env.local이 절대 목록에 뜨지 않아야 함)
git status

# 수동 스테이징 및 커밋
git add .
$env:ALLOW_MANUAL_COMMIT='1'
git commit -m "chore: initialize one-artifact Next.js scaffold and project rules"
Remove-Item Env:ALLOW_MANUAL_COMMIT

# 수동 푸시
$env:ALLOW_MANUAL_PUSH='1'
git push -u origin main
Remove-Item Env:ALLOW_MANUAL_PUSH
```
