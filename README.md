# 하나만 보고 나오기

> AI가 말하지 않은 한 점만 보세요. 휴대폰은 엎어 두고.

GENRANK.COM 공모전 2027 개발 부문 출품작 — 설치와 로그인 없이 박물관 로비에서 바로 열어 쓰는 모바일 전시 관람 웹앱입니다.

- **배포 상태**: 로컬 프로덕션 검증(`next start`) 완료, 외부 배포 URL 미확정(배포 후 기입)

---

## 실제 모바일 화면 캡처 (390×844)

실제 프로덕션 서버(`next start`)를 모바일 뷰포트(`390×844`, DPR 2)에서 렌더링해 캡처한 화면입니다.

| ① 오늘의 한 점 | ② 엎어 두기 |
| :---: | :---: |
| ![오늘의 한 점](docs/screenshots/01-one-artifact.png) | ![엎어 두기](docs/screenshots/02-face-down.png) |
| **③ 열리는 이야기** | **주별 빈틈 (`/gap/[museum]/[week]`)** |
| ![열리는 이야기](docs/screenshots/03-reveal-story.png) | ![주별 빈틈](docs/screenshots/04-weekly-gap.png) |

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
| **오늘의 한 점 추첨** | 4중 필터(**열린 전시실 ∧ 14일 이내 현장 확인 ∧ GenRank `excluded_entities` 미포함 ∧ 사용자 기감상 ID 제외**)를 통과한 1점을 실루엣으로 제시합니다. 뒤집기 전까지 유물명·설명·원본 사진은 숨깁니다. 후보 부족·휴실 시 단계적 완화 옵션을 안내합니다. |
| **단계별 힌트 및 `'없어요'` 교체** | 막히면 힌트를 한 단계씩(`시대 → 위치`) 공개합니다. 전시 교체 등으로 현장에 없으면 `'없어요'`를 눌러 서버 `needs_check` 큐에 기록하고 즉시 다른 1점을 새로 받습니다. |
| **엎어 두기 센서 타이머** | `DeviceOrientationEvent`의 `beta`/`gamma` 각도로 **2초 연속 엎음**을 판정하고 `faceDownStartedAt`을 로컬에 저장합니다. iOS Safari는 시작 제스처에서 권한을 요청하며, 진동·알림음은 사용하지 않습니다. `visibilitychange`/`pagehide` 복귀 시 화면 꺼짐 구간을 누적 계산해 **`약`** 표기를 붙입니다. |
| **1분 체험 (PC·심사 폴백)** | 박물관 밖이나 데스크톱 환경에서도 `지금 여기서 1분 해 보기` 모달(Radix UI Dialog)과 **스페이스바(`Space`)·버튼 폴백**으로 엎어 두기부터 이야기 열기까지 바로 체험할 수 있습니다. |
| **한 줄 기록 및 초대 링크** | 뒤집은 뒤 가장 오래 본 곳을 한 줄로 남겨 기기 로컬(`localStorage`)에 모읍니다. `다음 사람에게 건네기`로 유물 이름이 숨겨진 그림자 초대 링크(`/?invite=<id>`)를 복사합니다. |
| **주별 빈틈 리포트** | `/gap/[museum]/[week]` 고유 URL에서 매주 **AI가 부른 유물 vs 현재 닫힌 전시실 안내 여부**를 첫 HTML 본문 SSR로 제공합니다. |

---

## 사용 방법

### 관람객 (현장)

1. 박물관 로비에서 웹앱(`/`)을 열고, 열려 있는 전시실(`청자실`, `분청사기·백자실`)에서 건네받은 그림자를 확인합니다.
2. 전시실에서 그림자와 닮은 유물을 찾습니다. 막히면 `힌트 보기`(시대 → 위치)를 열고, 전시 교체로 보이지 않으면 `전시실에 없어요`를 눌러 다른 유물로 바꿉니다.
3. 유물을 찾으면 `찾았어요`를 누른 뒤 휴대폰을 손에 엎어 들거나 의자에 엎어 두고(진열장·난간 거치 금지) 원하는 만큼 바라봅니다.
4. 충분히 봤다 싶을 때 휴대폰을 뒤집어 바라본 시간과 박물관 공식 설명을 읽고, 한 줄 기록을 남기거나 친구에게 그림자 링크를 건넵니다.

### 심사위원 · 박물관 밖 (1분 체험)

1. 웹앱(`/`)을 열고 `지금 여기서 1분 해 보기`를 누릅니다.
2. 모바일에서는 휴대폰을 엎고, PC에서는 **스페이스바(`Space`)** 또는 `엎어 두기 시작 (Space)` 버튼을 누릅니다.
3. 몇 초 이상 기다린 뒤 휴대폰을 뒤집거나 스페이스바(`뒤집고 이야기 열기`)를 다시 누릅니다.
4. ③ 열리는 이야기 화면에서 감상 시간, 박물관 공식 메타데이터·원문 링크, 한 줄 저장, 초대 링크 복사를 확인하고, 상단 `이번 주 빈틈` 링크(`/gap/nmk/[week]`)에서 SSR 빈틈 리포트를 확인합니다.

---

## 라우트 및 API 구조

사용자 요청 시 실시간 외부 API는 호출하지 않으며, 모든 페이지와 Route Handler는 서버 배치로 생성된 스냅샷(`data/snapshots/*.json`), 14일 현장 확인표(`data/seed/field-verification.seed.json`), 휴실 필터(`data/seed/gallery-closures.json`)에서만 읽습니다.

### SSR 페이지 및 메타데이터 라우트

| 경로 | 역할 | 비고 |
| --- | --- | --- |
| `/` | 모바일 3단계 메인 웹앱 (`① 오늘의 한 점 → ② 엎어 두기 → ③ 열리는 이야기`) | `?invite=<id>`, `?room=<전시실>` 지원, 첫 HTML SSR |
| `/gap/[museum]/[week]` | 박물관별·주별 고유 URL 빈틈 리포트 (예: `/gap/nmk/2026-12-27`, `/gap/nmk/latest`) | 페이지별 `title`/`description`/canonical, 첫 HTML SSR |
| `/gaps/[week]` | 주별 전체 박물관 빈틈 통합 리포트 | `/gap/[museum]/[week]` 연결, 첫 HTML SSR |
| `/opengraph-image`, `/gap/[museum]/[week]/opengraph-image`, `/gaps/[week]/opengraph-image` | 페이지별 동적 Open Graph PNG 이미지 (`1200×630`) | `next/og` `ImageResponse` |
| `/sitemap.xml`, `/robots.txt` | 주별 빈틈 고유 URL 검색 인덱싱 지원 | `/api/` 크롤링 제외 |

### 서버 API (Next.js Route Handlers)

| 메서드 및 경로 | 역할 | 주요 동작 및 응답 |
| --- | --- | --- |
| `GET /api/draw` | 조건별 유물 1점 추첨 | 열린 전시실 ∧ 14일 현장 확인 ∧ AI 제외 목록 미포함 ∧ 기감상 제외. `artifact_id`, `silhouette_url`, `room_label`, `hints`, `week_start`, `source_question_url` 반환(이름·설명·원본 사진 비공개). 후보 부족·휴실 시 단계적 완화 안내 반환 |
| `GET /api/artifacts/[id]/reveal` | 뒤집기 완료 시 소장품 공개 | `title`, `era`, `dimensions`, `material`, `description`, `official_page_url`, 자유이용 확인 `image_url`, 출처 메타 반환 |
| `POST /api/artifacts/[id]/missing` | `'없어요'` 신고 및 즉시 교체 | `data/snapshots/needs-check-queue.local.json`에 `needs_check: true` 기록 후 즉시 대체 1점 추첨 반환 |
| `GET /api/gaps/[week]` | 주별 빈틈 JSON 조회 | `YYYY-MM-DD` 또는 `latest` 지원. AI 언급 유물, 닫힌 전시실 안내 여부, 자동 계산된 `measured_week_count`, 출처 메타 반환 |
| `GET /api/health` | 서버 상태 확인 | 민감 정보 없이 서비스 상태만 반환 |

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

개발 및 배치 보조 명령:

```powershell
npm run dev                 # 개발 서버 실행
npm run typecheck           # TypeScript 정적 타입 검사
npm run sync:seed-pipeline  # 오프라인 시드 파이프라인 (외부 API 쿼터 소모 0건)
npm run sync:genrank        # GenRank 주간 배치 수집 (월요일 갱신 권장)
npm run sync:museums        # e뮤지엄·MMCA·전국박물관정보 배치 수집
npm run build:silhouettes   # 자유이용 확인 이미지 기반 실루엣 PNG/SVG 생성
```

> 본 저장소는 로컬 Git 훅(`.githooks/pre-commit`, `.githooks/pre-push`)으로 자동 커밋·푸시 및 민감 파일 스테이징을 차단합니다. 원격 반영은 사용자가 직접 검토 후 수동으로 진행합니다.

---

## 보안 및 AI 도구 사용 범위

### 보안 원칙 및 검증

- **서버 전용 키 격리**: 모든 외부 API 키(`GENRANK_API_KEY`, `EMUSEUM_API_KEY`, `MMCA_COLLECTION_KEY`, `PUBLIC_MUSEUM_INFO_KEY`, `MMCA_EXHIBITION_KEY`)는 `.env.local`(gitignored)에만 보관하며 서버 전용 코드(`scripts/`, `src/lib/server/env.ts`)에서만 읽습니다.
- **노출 0건 검증**: 저장소 추적 파일과 프로덕션 클라이언트 번들(`.next/static/`) 전체를 검사해 평문 API 키 및 `NEXT_PUBLIC_*` 키 노출 **0건**을 확인했습니다.
- **무료 쿼터 보호**: 배치 스크립트 전용 영속 쿼터 원장(`scripts/lib/quota.ts`)으로 GenRank(분 10 / 일 100 / 월 1,000)와 e뮤지엄(일 1,000) 한도를 보호하며, `If-None-Match`(ETag) `304`, `X-GenRank-Stale`, `301`(`redirected_to`), `410`/`retired` 응답을 방어합니다.

### AI 도구 사용 범위

- **사용한 범위**: TypeScript/Next.js 코드 작성 보조, 배치 수집·실루엣 변환 스크립트 리팩토링, 모바일 반응형 레이아웃·다크 명도 대비·접근성(`prefers-reduced-motion`, 44px 터치 타깃) 점검에 AI 코딩 보조 도구(Antigravity)를 사용했습니다.
- **사용하지 않은 범위**: **유물명, 시대, 크기, 재질, 소장품 설명은 AI로 생성하지 않았습니다.** 박물관이 공식 공개한 공공 API 데이터와 소장품 원문 페이지만 사용하며, 사진 가공은 자유이용(공공누리 제1유형 등)이 확인된 이미지에만 적용합니다. GenRank AI 답변은 추천 문구 생성이 아니라 제외 목록 산출과 닫힌 전시실 안내 빈틈 측정의 근거 데이터로만 사용합니다.

---

## 출처

- **AI 박물관 답변 측정 데이터**: [GenRank.com](https://www.genrank.com) — 모든 수치 옆에 측정 주(`YYYY-MM-DD`)와 검증된 원본 질문 페이지 링크를 표기하며, 누적 측정 주 수는 자동 계산합니다. 외부 원본 질문 상세 경로가 변동·만료되었거나 시드 폴백 상태일 때는 404 링크 노출을 방지하기 위해 측정 주와 **`출처 GenRank.com`** 안전 폴백으로 표시합니다(`src/lib/attribution.ts`).
- **박물관 소장품 및 전시·기관 정보**: 국립중앙박물관 e뮤지엄 소장품 공공 API 및 공식 소장품 페이지, 국립중앙박물관 상설전시실 휴실 안내 및 14일 현장 확인표, 국립현대미술관 소장작품·전시정보 오픈 API(KCISA), 전국박물관미술관정보표준데이터(공공데이터포털).
