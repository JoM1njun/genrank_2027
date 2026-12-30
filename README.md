# 하나만 보고 나오기

> AI가 말하지 않은 한 점만 보세요. 휴대폰은 엎어 두고.

GENRANK.COM 공모전 2027 개발 부문 출품작 — 설치와 로그인 없이 박물관 로비에서 바로 열어 쓰는 모바일 전시 관람 웹앱입니다.

- **실제 배포 URL (Production)**: https://genrank2027.vercel.app/
- **주별 빈틈·교차 분석 리포트**: https://genrank2027.vercel.app/gap/nmk/latest
- **유물별 고유 상세 예시**: https://genrank2027.vercel.app/artifact/nmk-celadon-01

---

## 실제 모바일 화면 캡처 (390×844 · 라이트/다크 실측)

실제 프로덕션 서버(`next start`)를 모바일 뷰포트(`390×844`, DPR 2)에서 렌더링해 캡처한 최신 UI 화면입니다. `375×667`(iPhone SE), `390×844`(표준 모바일), `768×1024`(태블릿) × 라이트/다크 모드 총 **18개 조합**에서 가로 스크롤 없음(`overflow-x: false`), `Noto Sans KR` 로드, 모든 인터랙티브 버튼/링크 `44×44px` 이상, 버튼 겹침 **0건**을 확인했습니다.

| ① 오늘의 한 점 (다크) | ① 오늘의 한 점 (라이트) |
| :---: | :---: |
| ![오늘의 한 점 다크](docs/screenshots/01-one-artifact.png) | ![오늘의 한 점 라이트](docs/screenshots/05-one-artifact-light.png) |
| **② 엎어 두기 (저휘도 다크 고정)** | **③ 열리는 이야기** |
| ![엎어 두기](docs/screenshots/02-face-down.png) | ![열리는 이야기](docs/screenshots/03-reveal-story.png) |
| **주별 빈틈·교차 분석 (`/gap/nmk/latest`)** | **유물별 고유 상세 (`/artifact/nmk-celadon-01`)** |
| ![주별 빈틈](docs/screenshots/04-weekly-gap.png) | ![유물별 고유 상세](docs/screenshots/06-artifact-detail.png) |

---

## 프로젝트 소개

박물관에 왔지만 모든 전시실을 다 볼 자신이 없을 때, AI에게 추천을 물으면 대부분 같은 대표 유물(반가사유상, 경천사지 십층석탑 등)만 알려 주고 현재 닫힌 전시실 안내도 놓치는 경우가 많습니다.

**하나만 보고 나오기**는 설치·로그인 없이 브라우저에서 바로 열리며, **GenRank AI 답변에 나오지 않은 유물 중 지금 열려 있는 전시실의 한 점**을 골라 그림자(윤곽)만으로 건넵니다. 관람객은 그림자를 보고 유물을 찾아가 휴대폰을 엎어 둔 채 조용히 바라보고, 충분히 본 뒤 휴대폰을 뒤집어 누적 감상 시간과 박물관 공식 소장품 설명을 확인합니다.

| 구분 | 기존 관람 방식 | 하나만 보고 나오기 |
| --- | --- | --- |
| 관람 목표 | 유명한 유물을 되도록 많이 보기 | 오늘의 한 점에 집중하기 |
| AI 추천의 쓰임 | 대표 박물관과 대표 유물 추천 | AI가 언급한 유물을 제외하고 남은 후보에서 선택 |
| 휴대폰의 역할 | 설명 읽기, 사진 촬영 | 엎어 두면 조용히 감상 시간이 흐름 |
| 설명을 보는 때 | 유물을 보기 전에 읽음 | 다 보고 휴대폰을 뒤집은 뒤에 열림 |

---

## 주요 기능

| 기능 | 구현 내용 |
| --- | --- |
| **오늘의 한 점 추첨 및 교차 분석 근거** | 4중 필터(**열린 전시실 ∧ 14일 이내 현장 확인 ∧ GenRank `excluded_entities` 미포함 ∧ 사용자 기감상 ID 제외**)를 통과한 1점을 실루엣으로 제시합니다. 뒤집기 전까지 유물명·설명·원본 사진은 숨기며, **AI 언급 유물 중 열린 전시실 비율 · AI 미언급 열린 후보 수 · 휴실 전시실 안내 누락률 · 현재 조건 후보 수**를 스냅샷/API에서 동적 계산해 표시합니다. |
| **단계별 힌트 및 `'없어요'` 교체** | 막히면 힌트를 한 단계씩(`시대 → 위치`) 공개합니다. 전시 교체 등으로 현장에 없으면 `'없어요'`를 눌러 서버 `needs_check` 큐에 기록하고 즉시 다른 1점을 새로 받습니다. |
| **엎어 두기 센서 타이머** | `DeviceOrientationEvent`의 `beta`/`gamma` 각도로 **2초 연속 엎음**을 판정하고 `faceDownStartedAt`을 로컬에 저장합니다. iOS Safari는 시작 제스처에서 권한을 요청하며, 진동·알림음은 사용하지 않습니다. `visibilitychange`/`pagehide` 복귀 시 화면 꺼짐 구간을 누적 계산해 **`약`** 표기를 붙입니다. |
| **1분 체험·분석 예시 프리뷰 및 안정성 UI** | 박물관 밖이나 데스크톱 환경에서도 `지금 여기서 1분 해 보기`(Radix UI Dialog)의 **스페이스바(`Space`)·버튼 폴백** 및 **심사·데모용 분석 완료 예시 바로 보기**를 제공합니다. 느린 응답(1.2초)·타임아웃(8초)·API 오류 시 비차단 상태 배너와 재시도·1분 체험 폴백을 제공합니다. |
| **내가 본 한 점 컬렉션 및 다음 측정 주 예고** | 뒤집은 뒤 남긴 한 줄 기록과 이번 주/누적 감상 진행률을 기기 로컬(`localStorage`)에 모으며, 다음 월요일 GenRank 갱신 날짜와 D-day를 표시합니다. 유물 이름이 숨겨진 그림자 초대 링크(`/?invite=<id>`)와 유물별 고유 상세 페이지(`/artifact/[id]`)를 함께 제공합니다. |
| **주별 빈틈·전시실 편중도 리포트** | `/gap/[museum]/[week]` 고유 URL에서 매주 **AI가 부른 유물 vs 현재 닫힌 전시실 안내 여부**, **전시실별 AI 언급 편중도**, **실제 선정 완료 예시 1건 프리뷰 토글**을 첫 HTML 본문 SSR로 제공합니다. |

---

## 사용 방법

### 관람객 (현장)

1. 박물관 로비에서 웹앱(`/`)을 열고, 열려 있는 전시실(`청자실`, `분청사기·백자실`)에서 건네받은 그림자를 확인합니다.
2. 전시실에서 그림자와 닮은 유물을 찾습니다. 막히면 `힌트 보기`(시대 → 위치)를 열고, 전시 교체로 보이지 않으면 `전시실에 없어요`를 눌러 다른 유물로 바꿉니다.
3. 유물을 찾으면 `찾았어요`를 누른 뒤 휴대폰을 손에 엎어 들거나 의자에 엎어 두고(진열장·난간 거치 금지) 원하는 만큼 바라봅니다.
4. 충분히 봤다 싶을 때 휴대폰을 뒤집어 바라본 시간과 박물관 공식 설명을 읽고, 한 줄 기록을 남기거나 친구에게 그림자 링크를 건넵니다.

### 심사위원 · 박물관 밖 (1분 체험 및 즉시 예시 확인)

1. 웹앱(`/`)을 열고 `지금 여기서 1분 해 보기`를 누릅니다.
2. 모바일에서는 휴대폰을 엎고, PC에서는 **스페이스바(`Space`)** 또는 `엎어 두기 시작 (Space)` 버튼을 누르거나, 바로 아래 **`심사·데모용 분석 완료 예시 바로 보기`**로 4중 교차 검증 완료 결과를 즉시 확인합니다.
3. 몇 초 이상 기다린 뒤 뒤집기(`뒤집고 이야기 열기`)를 눌러 ③ 열리는 이야기 화면의 감상 시간, 공식 소장품 정보, 한 줄 기록, 초대 링크를 확인합니다.
4. 상단 `이번 주 빈틈`(`/gap/nmk/latest`)과 유물별 고유 상세(`/artifact/nmk-celadon-01`)에서 교차 분석 수치, 전시실 편중도, 선정 예시 토글, SSR 메타데이터를 확인합니다.

---

## 라우트 및 API 구조

### SSR 페이지 및 검색 색인 라우트

| 경로 | 역할 | 비고 |
| --- | --- | --- |
| `/` | 모바일 3단계 메인 웹앱 (`① 오늘의 한 점 → ② 엎어 두기 → ③ 열리는 이야기`) | `?invite=<id>`, `?room=<전시실>` 지원, 첫 HTML SSR(서비스 요약·열린 전시실·교차 분석·출처 포함, 유물 스포일러 차단) |
| `/artifact/[id]` | 유물별 고유 상세·공유 SSR 페이지 (22종 전체, 예: `/artifact/nmk-celadon-01`) | 유물별 `title`/`description`/canonical/`VisualArtwork` JSON-LD, AI 미언급 사유·공식 소장품 정보·인접 유물 링크 SSR |
| `/gap/[museum]/[week]` | 박물관별·주별 고유 URL 빈틈·교차 분석 리포트 (예: `/gap/nmk/2026-12-27`, `/gap/nmk/latest`) | 페이지별 `title`/`description`/canonical, 전시실 편중도·선정 예시 토글 첫 HTML SSR |
| `/gaps/[week]` | 주별 전체 박물관 빈틈 통합 리포트 | `/gap/[museum]/[week]` 연결, 첫 HTML SSR |
| `/opengraph-image`, `/artifact/[id]/opengraph-image`, `/gap/[museum]/[week]/opengraph-image`, `/gaps/[week]/opengraph-image` | 페이지별 동적 Open Graph PNG 이미지 (`1200×630`) | `next/og` `ImageResponse` |
| `/sitemap.xml`, `/robots.txt` | `/`, `/gap/*`, `/gaps/*`, `/artifact/*`(22건) 검색 색인 지원 | `Allow: /`, `/api/`만 크롤링 제외, `noindex` 없음 |

### 서버 API (Next.js Route Handlers)

| 메서드 및 경로 | 역할 | 주요 동작 및 응답 |
| --- | --- | --- |
| `GET /api/draw` | 조건별 유물 1점 추첨 | 열린 전시실 ∧ 14일 현장 확인 ∧ AI 제외 목록 미포함 ∧ 기감상 제외. `artifact_id`, `silhouette_url`, `room_label`, `hints`, `week_start`, `source_question_url`, `evidence`(하이브리드 `genrank_meta` + `cross_analysis` 교차 수치) 반환(이름·설명·원본 사진 비공개) |
| `GET /api/artifacts/[id]/reveal` | 뒤집기 완료 시 소장품 공개 | `title`, `era`, `dimensions`, `material`, `description`, `official_page_url`, 자유이용 확인 `image_url`, 출처 메타 반환 |
| `POST /api/artifacts/[id]/missing` | `'없어요'` 신고 및 즉시 교체 | `needs-check-queue.local.json`(Vercel 런타임은 `/tmp`)에 `needs_check: true` 기록 후 즉시 대체 1점 추첨 반환 |
| `GET /api/gaps/[week]` | 주별 빈틈·교차 분석 JSON 조회 | `YYYY-MM-DD` 또는 `latest` 지원. AI 언급 유물, 닫힌 전시실 안내 여부, `genrank_meta`, `cross_analysis`, `featured_analysis_sample`, 자동 계산된 `measured_week_count` 반환 |
| `GET /api/health` | 서버 상태 확인 | 민감 정보 없이 서비스 상태만 반환 |

---

## GenRank.com API 연동, 데이터 스냅샷 구조 및 주간 자동 갱신

무료 쿼터(GenRank 분 10 / 일 100 / 월 1,000, e뮤지엄 일 1,000)를 보호하면서도 최신 측정 주 데이터를 반영하기 위해 **하이브리드 서버 캐시 + 주간 자동 갱신 파이프라인** 구조로 운영합니다.

### 1. 호출하는 GenRank.com API v2 경로 (서버 전용 · 키 미기재)

| API 경로 | 호출 위치 | 캐시 및 방어 처리 |
| --- | --- | --- |
| `GET /api/v2/categories` | `src/lib/server/genrank-live.ts`, `scripts/sync-genrank.ts` | 서버 1시간(`revalidate: 3600`) + 주간 키 캐시, `If-None-Match`(ETag) `304` 재사용, 영속 쿼터 원장(`scripts/lib/quota.ts`) |
| `GET /api/v2/categories/{key}/questions` | `src/lib/server/genrank-live.ts`, `scripts/sync-genrank.ts` | `301`(`redirected_to`) 추적, `410`/`retired` 스킵, 타임아웃(2.8초) 시 스냅샷 즉시 폴백 |
| `POST /api/v2/questions/results` | `src/lib/server/genrank-live.ts`, `scripts/sync-genrank.ts` | 최대 50개 일괄 조회, `X-GenRank-Stale` 기록, 별칭 정규화(`src/lib/server/entity-normalizer.ts`) |

### 2. 데이터 스냅샷 및 시드 구조

| 파일 경로 | 역할 | 비고 |
| --- | --- | --- |
| `data/snapshots/excluded_entities.json` | GenRank AI 언급 누적 제외 목록(정규화 키·별칭·언급 횟수·측정 주) | 주간 갱신, `next.config.ts` `outputFileTracingIncludes`로 Vercel 서버리스 번들 포함 |
| `data/snapshots/genrank-weekly-gaps.json` | 주별 AI 언급 유물 vs 닫힌 전시실 안내 여부 요약 스냅샷 | `/gap/[museum]/[week]`, `/gaps/[week]`, 교차 분석 기준 데이터 |
| `data/snapshots/nmk-artifacts.json` | 국립중앙박물관 1차 열린 전시실(`청자실`·`분청사기·백자실`) 소장품 메타 | 공식 공개 메타데이터·원문 링크·자유이용 확인 플래그 포함 |
| `data/seed/gallery-closures.json` | 국립중앙박물관 상설전시실 휴실 필터(불교조각·금속공예·불교회화·목칠공예·서화 일부) | 기본 자동 제외 규칙 |
| `data/seed/field-verification.seed.json` | 14일 현장 전시 확인표(`verified_at`, `status`, `needs_check`) | 14일 초과 또는 `needs_check` 항목 자동 제외 |

### 3. 주간 자동 갱신 일정 및 수동 실행 방법

- **자동 실행 (GitHub Actions)**: [.github/workflows/weekly-sync.yml](.github/workflows/weekly-sync.yml)
  - **정기 일정**: 매주 월요일 **09:10 KST** (`cron: "10 0 * * 1"` UTC)에 자동 실행되어 GenRank 새 측정 주 스냅샷, 박물관 소장품, 자유이용 실루엣을 갱신하고 `npm run typecheck` 검증 후 스냅샷 아티팩트를 보관합니다.
  - **수동 실행 (`workflow_dispatch`)**: GitHub 저장소 `Actions` → `Weekly GenRank & Museum Snapshot Sync` → `Run workflow`에서 `dry_run`, `seed_fallback`, `museum_adapter` 옵션을 선택해 즉시 실행할 수 있습니다.
  - **필요 GitHub Secrets** (값은 저장소 Settings → Secrets에만 등록, 코드 미기재): `GENRANK_BASE_URL`, `GENRANK_API_KEY`, `EMUSEUM_BASE_URL`, `EMUSEUM_API_KEY`, `MMCA_COLLECTION_URL`, `MMCA_COLLECTION_KEY`, `PUBLIC_MUSEUM_INFO_URL`, `PUBLIC_MUSEUM_INFO_KEY`, `MMCA_EXHIBITION_URL`, `MMCA_EXHIBITION_KEY`
- **로컬 수동 실행 (CLI)**:

```powershell
# 1. GenRank 주간 배치 수집 (excluded_entities.json + genrank-weekly-gaps.json 갱신)
npm run sync:genrank

# 2. 박물관 소장품·전시·기관 정보 배치 수집 (nmk-artifacts.json 갱신)
npm run sync:museums

# 3. 자유이용 확인 이미지 기반 실루엣 PNG/SVG 재생성 (public/silhouettes/)
npm run build:silhouettes

# 4. 타입 검사 및 프로덕션 빌드 검증
npm run typecheck
npm run build
```

> 오프라인·무료 쿼터 보호 검증이 필요할 때는 `npm run sync:seed-pipeline`으로 외부 API 호출 0건 상태에서 전체 파이프라인을 재현할 수 있습니다.

---

## 로컬 실행

Node.js 22 이상 환경을 권장합니다.

```powershell
# 1. 의존성 설치
npm install

# 2. 환경 변수 파일 준비 (.env.example을 복사한 뒤 .env.local에 실제 키 입력)
Copy-Item .env.example .env.local

# 3. 프로덕션 빌드
npm run build

# 4. 프로덕션 서버 실행 (기본 http://localhost:3000)
npm run start
```

> 본 저장소는 로컬 Git 훅(`.githooks/pre-commit`, `.githooks/pre-push`)으로 자동 커밋·푸시 및 민감 파일 스테이징을 차단합니다. 원격 반영은 사용자가 직접 검토 후 수동으로 진행합니다.

---

## 보안 및 AI 도구 사용 범위

### 보안 원칙 및 검증

- **서버 전용 키 격리**: 모든 외부 API 키(`GENRANK_API_KEY`, `EMUSEUM_API_KEY`, `MMCA_COLLECTION_KEY`, `PUBLIC_MUSEUM_INFO_KEY`, `MMCA_EXHIBITION_KEY`)는 `.env.local`(gitignored), GitHub Actions Secrets(`${{ secrets.* }}`), Vercel 서버 전용 환경 변수에만 보관하며 서버 전용 코드(`scripts/`, `src/lib/server/`)에서만 읽습니다.
- **노출 0건 검증**: 저장소 추적 파일, 스테이징 diff, 프로덕션 클라이언트 번들(`.next/static/`) 전체를 검사해 평문 API 키 및 `NEXT_PUBLIC_*` 키 노출 **0건**을 확인했습니다.
- **외부 404 링크 방어**: `src/lib/attribution.ts`의 `resolveSafeSourceQuestionUrl()`로 검증된 외부 상세 질문 경로가 있을 때만 `원본 질문 보기` 외부 링크를 연결하고, 경로 변동·만료 또는 시드 폴백 상태에서는 404 링크 대신 측정 주(`YYYY-MM-DD`), 갱신 일정(`매주 월요일 스냅샷 갱신`), **`출처 GenRank.com`** 안전 폴백을 표시합니다.

### AI 도구 사용 범위

- **사용한 범위**: TypeScript/Next.js 코드 작성 보조, 배치 수집·실루엣 변환 스크립트 리팩토링, 모바일 반응형 레이아웃·라이트/다크 명도 대비·접근성(`prefers-reduced-motion`, 44px 터치 타깃) 점검에 AI 코딩 보조 도구(Antigravity)를 사용했습니다.
- **사용하지 않은 범위**: **유물명, 시대, 크기, 재질, 소장품 설명은 AI로 생성하지 않았습니다.** 박물관이 공식 공개한 공공 API 데이터와 소장품 원문 페이지만 사용하며, 사진 가공은 자유이용(공공누리 제1유형 등)이 확인된 이미지에만 적용합니다. GenRank AI 답변은 추천 문구 생성이 아니라 제외 목록 산출, 전시실 편중도 교차 분석, 닫힌 전시실 안내 빈틈 측정의 근거 데이터로만 사용합니다.

---

## 출처 고정 원칙

- **AI 박물관 답변 측정 데이터**: [GenRank.com](https://www.genrank.com) — 모든 화면 하단에 **`출처 GenRank.com`**과 측정 주(`YYYY-MM-DD`)를 고정 표기하고, 데이터 근거 배지·리포트 수치 옆에 측정 주·갱신 일정·검증된 원본 질문 링크(또는 404 방지 안전 폴백)를 병기하며 누적 측정 주 수는 자동 계산합니다(`src/lib/attribution.ts`).
- **박물관 소장품 및 전시·기관 정보**: 국립중앙박물관 e뮤지엄 소장품 공공 API 및 공식 소장품 페이지, 국립중앙박물관 상설전시실 휴실 안내 및 14일 현장 확인표, 국립현대미술관 소장작품·전시정보 오픈 API(KCISA), 전국박물관미술관정보표준데이터(공공데이터포털).
