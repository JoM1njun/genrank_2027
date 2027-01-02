# 하나만 보고 나오기

> AI가 말하지 않은 한 점만 보세요. 휴대폰은 엎어 두고.

**열린 전시실의 AI 미언급 유물을 그림자로 찾아, 휴대폰을 엎고 바라봅니다.**

GENRANK.COM 공모전 2027 개발 부문 출품작 — 설치와 로그인 없이 박물관 로비에서 바로 열어 쓰는 모바일 전시 관람 웹앱입니다.

- **실제 배포 URL (Production)**: https://genrank2027.vercel.app/
- **주별 빈틈·교차 분석 리포트**: https://genrank2027.vercel.app/gap/nmk/latest
- **전체 박물관 주별 리포트**: https://genrank2027.vercel.app/gaps/latest
- **유물별 고유 상세 예시**: https://genrank2027.vercel.app/artifact/nmk-celadon-01

---

## 1. 서비스 요약

박물관에 왔지만 모든 전시실을 다 볼 자신이 없을 때, AI에게 추천을 물으면 대부분 같은 대표 유물(반가사유상, 경천사지 십층석탑 등)만 반복 추천하고 현재 닫힌 전시실 안내도 놓치는 경우가 많습니다.

**하나만 보고 나오기**는 **GenRank.com AI 답변에 나오지 않은 유물 중 지금 열려 있는 전시실(`청자실`, `분청사기·백자실`)의 한 점**을 골라 그림자(실루엣)만으로 건넵니다. 관람객은 그림자를 보고 유물을 찾아가 휴대폰을 엎어 둔 채 조용히 바라보고, 충분히 본 뒤 휴대폰을 뒤집어 누적 감상 시간과 박물관 공식 소장품 설명을 확인합니다.

| 구분 | 기존 관람 방식 | 하나만 보고 나오기 |
| --- | --- | --- |
| 관람 목표 | 유명한 유물을 되도록 많이 보기 | 오늘의 한 점에 집중하기 |
| AI 데이터의 쓰임 | 대표 박물관·대표 유물 반복 추천 | GenRank AI 언급 유물을 제외하고 열린 전시실 미언급 후보·교차 비교 근거 산출 |
| 휴대폰의 역할 | 설명 읽기, 사진 촬영 | 엎어 두면 알림·진동 없이 조용히 감상 시간 기록(`#08090b` 다크 고정) |
| 설명을 보는 때 | 유물을 보기 전에 읽음 | 다 보고 휴대폰을 뒤집은 뒤에 공식 소장품 정보 공개 → 다음 행동 CTA 연결 |

### 3단계 모바일 관람 흐름 및 주요 기능

1. **① 오늘의 한 점 (`/`)**: 캡슐형 가로 스크롤 전시실 필터(`열린 전시실 전체`, `청자실`, `분청사기·백자실`), 1줄 가치 제안 서브카피, 미세 radial 명도 분리 실루엣 스테이지, 단계별 힌트(`시대 → 위치`), `'전시실에 없어요'` 즉시 교체, 박물관 밖 **1분 체험**(PC `Space` 키 폴백). 뒤집기 전까지 유물명·공식 설명·원본 사진은 절대 노출하지 않습니다.
2. **② 엎어 두기**: `DeviceOrientationEvent`로 2초 연속 엎음을 판정하며, 라이트 모드에서도 `#08090b` 저휘도 다크 화면을 고정 유지합니다. 진동·소리를 사용하지 않으며 화면 꺼짐 복귀 시 타임스탬프 차이를 누적해 **`약`** 표기를 붙입니다.
3. **③ 열리는 이야기**: 누적 감상 시간, 박물관 공식 소장품 정보·원문 링크, 기기 로컬 한 줄 기록(`localStorage`), 다음 행동 CTA(**Primary**: 같은 전시실의 다른 한 점 찾기 / **Secondary**: 이번 주 AI 빈틈 리포트 보기 / **보조**: 내 기록 보기 · 공유하기)를 제공합니다.
4. **교차 비교 인사이트 & 안정성 UI (`/artifact/[id]`, `/gap/[museum]/[week]`, `/gaps/[week]`)**:
   - 단순 비율 대신 **열린 전시실 내 미언급 유물 수 vs 전체 확인 수**, **AI 언급 유물 중 휴관·교체 비율**, **대표 구역 언급 집중 vs 열린 후보 분포** 등 교차 비교 문장과 근거 수치를 제공합니다(`src/lib/server/comparative-insights.ts`).
   - 재사용 가능한 상태 컴포넌트(`src/components/DataStateNotice.tsx`)와 라우트별 `loading.tsx`로 **스켈레톤 로딩**, **빈 결과(`다른 전시실 보기`)**, **오류·지연(`다시 불러오기` + 마지막 정상 스냅샷 시각)** 상태를 일관되게 안내합니다.

### 실제 모바일 화면 캡처 및 DESIGN.md 기준

[DESIGN.md](DESIGN.md)의 Apple HIG(Layout · Dark Mode · Color) 및 접근성 기준에 따라 선형 SVG 아이콘(`src/components/MuseumIcons.tsx`), 단일 표면 카드(`--bg-surface` + `1px` 헤어라인, 카드 중첩 배제), WCAG AA(`>= 4.5:1`) 라이트/다크 명암비, `44×44px` 이상 터치 타깃, `prefers-reduced-motion` 준수를 적용했습니다.

| ① 오늘의 한 점 (다크) | ① 오늘의 한 점 (라이트) |
| :---: | :---: |
| ![오늘의 한 점 다크](docs/screenshots/01-one-artifact.png) | ![오늘의 한 점 라이트](docs/screenshots/05-one-artifact-light.png) |
| **② 엎어 두기 (저휘도 다크 고정)** | **③ 열리는 이야기** |
| ![엎어 두기](docs/screenshots/02-face-down.png) | ![열리는 이야기](docs/screenshots/03-reveal-story.png) |
| **주별 빈틈·교차 분석 (`/gap/nmk/latest`)** | **유물별 고유 상세 (`/artifact/nmk-celadon-01`)** |
| ![주별 빈틈](docs/screenshots/04-weekly-gap.png) | ![유물별 고유 상세](docs/screenshots/06-artifact-detail.png) |

---

## 2. 로컬 실행 방법 및 서버 환경변수

Node.js **22 이상** 환경을 권장합니다.

### 로컬 실행 절차

```powershell
# 1. 의존성 설치
npm install

# 2. 서버 전용 환경변수 템플릿 복사 (.env.local은 gitignored, 실제 키는 로컬에만 입력)
Copy-Item .env.example .env.local

# 3. 개발 서버 실행 (http://localhost:3000)
npm run dev
```

프로덕션 검증 및 실행:

```powershell
# 타입 검사 및 프로덕션 빌드 (내장 타입·린트 유효성 검사 포함)
npm run typecheck
npm run build

# 프로덕션 서버 실행 (기본 http://localhost:3000)
npm run start
```

> 참고: `package.json`에는 최소 의존성 정책에 따라 별도 ESLint 패키지가 포함되어 있지 않으므로 `npm run lint` 실행 시 Next.js ESLint 초기 설정 프롬프트가 표시됩니다. 기본 정적 검사는 `npm run typecheck`와 `npm run build`로 수행합니다.

> `.env.local`에 외부 API 키를 입력하지 않은 상태에서도 저장소에 포함된 주간 스냅샷(`data/snapshots/*.json`)으로 자동 폴백되어 전체 화면과 API를 로컬에서 바로 검증할 수 있습니다.

### 서버 전용 환경변수명 목록 (비밀값 미기재)

모든 API 키는 오직 서버 환경(`.env.local`, Vercel Server Environment Variables, GitHub Actions Secrets)에만 보관하며 클라이언트 번들이나 `NEXT_PUBLIC_*` 변수에는 절대 노출하지 않습니다.

| 환경변수명 | 필수 여부 | 용도 (서버 전용 코드에서만 참조) |
| --- | --- | --- |
| `GENRANK_BASE_URL` | 선택 (기본값: `https://www.genrank.com/api/v2`) | GenRank API v2 베이스 URL |
| `GENRANK_API_KEY` | 라이브 연동 시 필수 | GenRank API v2 인증 키 (`src/lib/server/genrank-client.ts`, `scripts/sync-genrank.ts`) |
| `EMUSEUM_BASE_URL` | 배치 동기화 시 선택 | 국립중앙박물관 e뮤지엄 소장품 API 베이스 URL |
| `EMUSEUM_API_KEY` | 배치 동기화 시 필수 | e뮤지엄 공공 API 인증 키 (`scripts/sync-museums.ts`) |
| `MMCA_COLLECTION_URL` / `MMCA_COLLECTION_KEY` | 선택 (확장 어댑터) | 국립현대미술관 소장작품 오픈 API(KCISA) |
| `MMCA_EXHIBITION_URL` / `MMCA_EXHIBITION_KEY` | 선택 (확장 어댑터) | 국립현대미술관 전시정보 오픈 API(KCISA) |
| `PUBLIC_MUSEUM_INFO_URL` / `PUBLIC_MUSEUM_INFO_KEY` | 선택 (확장 어댑터) | 전국박물관미술관정보표준데이터 API |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | 선택 | 외부 서버 스냅샷/캐시 저장소 확장 시 사용 |
| `NEXT_PUBLIC_SITE_URL` | 선택 (비비밀 공개 URL) | Canonical / Open Graph / JSON-LD 절대 URL 기준 (`https://genrank2027.vercel.app`) |

---

## 3. 호출하는 GenRank.com API 경로 및 세부 출처 링크

### 3.1 서버에서 호출하는 GenRank.com API v2 경로

- 직접 호출 클라이언트: [src/lib/server/genrank-client.ts](src/lib/server/genrank-client.ts) (`https://www.genrank.com/api/v2`)
- 하이브리드 캐시·폴백 오케스트레이터: [src/lib/server/genrank-live.ts](src/lib/server/genrank-live.ts)
- 주간 배치 수집 스크립트: [scripts/sync-genrank.ts](scripts/sync-genrank.ts)

| 메서드 및 GenRank API 경로 | 호출 목적 | 처리 및 방어 규칙 |
| --- | --- | --- |
| `GET https://www.genrank.com/api/v2/categories` | 박물관·문화·여행 관련 카테고리 및 측정 주 메타 조회 | `revalidate: 3600` + 주간 키 1시간 서버 캐시, `If-None-Match`(ETag) `304` 재사용, 쿼터 가드(`scripts/lib/quota.ts`) |
| `GET https://www.genrank.com/api/v2/categories/{key}/questions` | 대상 카테고리 내 활성 질문 목록 및 원본 질문 URL 수집 | `301`(`redirected_to`) 추적, `410`/`retired` 자동 제외, `2.8s` 타임아웃 시 5분 네거티브 캐시 후 스냅샷 폴백 |
| `POST https://www.genrank.com/api/v2/questions/results` | 질문 ID 배치(라이브 최대 20건 · 배치 최대 50건)의 AI 답변 언급 엔티티 집계 | `X-GenRank-Stale` 헤더 기록, 별칭 정규화(`src/lib/server/entity-normalizer.ts`)로 제외 목록·교차 비교 인사이트 생성 |

### 3.2 GenRank.com 공개 자료 경로 연결 및 404 폴백 규칙

- 중앙 링크 검증 헬퍼: [src/lib/genrankLinks.ts](src/lib/genrankLinks.ts) / 서버 404 HEAD 검증 캐시: [src/lib/server/genrank-links.ts](src/lib/server/genrank-links.ts)
- **배치 위치 제한**: 화면 전체에 링크를 흩뿌리지 않고, **(1) 첫 화면(`/`) 하단 푸터의 `카테고리 순위` 링크**와 **(2) `/artifact/[id]`, `/gap/[museum]/[week]`, `/gaps/[week]` 상세·검증 영역 하단의 `1px` 헤어라인 출처 블록(`src/components/GenRankSourceLinks.tsx`)**에만 배치합니다. 모든 데이터 옆에는 **측정 주(`YYYY-MM-DD`)**와 **`출처 GenRank.com`** 표기를 유지합니다.
- **404 안전 폴백 경로**:
  - 첫 화면 푸터 카테고리 링크: `https://www.genrank.com/categories` → 불가 시 `/ko-kr` → `/index` → `/newsroom`
  - 상세·리포트 영역: 검증된 개별 카테고리·질문·브랜드 URL만 직접 연결하고, 미검증·만료·`/api/*`·404 경로는 차단해 상위 카테고리(`https://www.genrank.com/categories`), 한국어 지수(`https://www.genrank.com/ko-kr`), AI 가시성 지수(`https://www.genrank.com/index`), 뉴스룸(`https://www.genrank.com/newsroom`)으로 안전 폴백합니다.

### 3.3 앱 내부 SSR 라우트 및 Route Handler API

| 경로 | 역할 | 응답·렌더링 핵심 메타 |
| --- | --- | --- |
| `/` | 모바일 3단계 메인 웹앱 (`?invite=`, `?room=`) | 첫 화면 1줄 가치 제안, 경량 SSR 개요 + `WebApplication` JSON-LD (스포일러 0건) |
| `/artifact/[id]` | 유물별 고유 상세 SSR 페이지 (22종 전체) | 공식 소장품 정보, 전시실·AI 교차 비교 인사이트, `data_meta`, `GenRankSourceLinks`, `VisualArtwork` JSON-LD |
| `/gap/[museum]/[week]` · `/gaps/[week]` | 박물관별·전체 주간 빈틈 SSR 리포트 (`latest` 지원) | 3열 KPI, 교차 비교 인사이트, 전시실별 편중도 막대, Segmented Control 탭, 선정 예시 토글, `GenRankSourceLinks` |
| `GET /api/draw` | 조건별 유물 1점 추첨 (4중 필터 + 기감상 제외) | `artifact_id`, `silhouette_url`, `hints`, `data_meta`(조회 시각·측정 주·캐시/폴백 출처), `sync_meta` |
| `GET /api/artifacts/[id]/reveal` | 뒤집기 완료 시 박물관 공식 소장품 정보 공개 | 공식 메타·원문 링크·자유이용 확인 이미지·`data_meta` |
| `POST /api/artifacts/[id]/missing` | `'없어요'` 현장 신고 기록 및 즉시 대체 추첨 | `needs_check` 큐 기록(Vercel 런타임은 `/tmp`) + 대체 1점 + `data_meta` |
| `GET /api/gaps/[week]` | 주별 빈틈·교차 비교 인사이트 JSON 조회 | `cross_analysis`, `comparative_insights`, `data_meta`, `sync_meta` |
| `GET /api/health` | 서버 연동 상태 및 캐시 모드 점검 | 키·스포일러 제외 `api_domain`, `api_endpoints`, `data_meta`, `sync_meta` |

---

## 4. 1시간 캐시 · 월요일 갱신 · 스냅샷 폴백 아키텍처

무료 API 쿼터(GenRank 분 10 / 일 100 / 월 1,000, 일요일 한도 축소 대비 · e뮤지엄 일 1,000)를 보호하면서도 장애·지연 없이 안정적으로 동작하도록 3계층 서버 파이프라인으로 구성했습니다.

```text
[클라이언트 / SSR 요청]
   │
   ▼
[1계층: 서버 1시간 메모리 캐시]  src/lib/server/genrank-live.ts (probeGenRankLiveCached)
   ├─ 주간 키(KST 일요일 기준) + TTL 3600초(revalidate: 3600) 적중 시 즉시 반환 (cache_source: "live-api-cache")
   ├─ 캐시 미스 시 GenRank API v2(/categories -> /questions -> /results, 2.8초 타임아웃) 호출 (cache_source: "live-api-fresh")
   └─ 키 미설정·4xx/5xx·타임아웃 시 5분 네거티브 캐시 기록 후 예외 없이 2계층 폴백
   │
   ▼
[2계층: 주간 스냅샷 & 현장 규칙 교차]  src/lib/server/snapshot-store.ts
   ├─ data/snapshots/excluded_entities.json + genrank-weekly-gaps.json + nmk-artifacts.json
   ├─ data/seed/gallery-closures.json (휴실 전시실 제외) + field-verification.seed.json (14일 현장 확인)
   ├─ needs-check-queue.local.json (로컬 파일 / Vercel 읽기 전용 런타임에서는 /tmp/needs-check-queue.local.json 자동 폴백)
   └─ 모든 결과에 data_meta(queried_at, measured_week, cache_source, fallback_used, last_synced_at, next_refresh_date) 부착
   │
   ▼
[3계층: 월요일 주간 정기 갱신]  .github/workflows/weekly-sync.yml & scripts/sync-*.ts
   └─ 매주 월요일 09:10 KST (UTC 00:10) 배치 수집 → 스냅샷 갱신 → typecheck · build 검증
```

### 주간 배치 수집 및 수동 재현 명령

```powershell
# 1. GenRank 주간 배치 수집 (excluded_entities.json + genrank-weekly-gaps.json 갱신)
npm run sync:genrank

# 2. 박물관 소장품·전시·기관 정보 배치 수집 (nmk-artifacts.json 갱신)
npm run sync:museums

# 3. 자유이용 확인 이미지 기반 실루엣 PNG/SVG 재생성 (public/silhouettes/)
npm run build:silhouettes

# (오프라인·쿼터 0건 재현용) 시드 기반 전체 파이프라인 검증
npm run sync:seed-pipeline
```

- **GitHub Actions 정기 실행**: [.github/workflows/weekly-sync.yml](.github/workflows/weekly-sync.yml) (`cron: "10 0 * * 1"` UTC = 매주 월요일 09:10 KST, 수동 `workflow_dispatch` 지원).

---

## 5. 보안 · AI 도구 사용 범위 · 출처 고정 원칙

### 보안 원칙 및 로컬 Git 훅

- **서버 전용 키 격리**: 모든 외부 API 키는 `.env.local`(gitignored), Vercel 서버 환경 변수, GitHub Actions Secrets(`${{ secrets.* }}`)에만 보관하며 `src/lib/server/**` 및 `scripts/**`에서만 읽습니다.
- **수동 커밋/푸시 보호**: 로컬 Git 훅(`.githooks/pre-commit`, `.githooks/pre-push`)이 자동 커밋·푸시 및 민감 파일(`.env.local`, `*.local.json`)·평문 키 패턴 스테이징을 자동 차단합니다.

### AI 도구 사용 범위

- **사용한 범위**: TypeScript/Next.js 코드 작성 보조, 배치 수집·실루엣 변환 스크립트 리팩토링, 모바일 반응형 레이아웃·WCAG AA 명도 대비·접근성 점검에 AI 코딩 보조 도구(Antigravity)를 사용했습니다.
- **사용하지 않은 범위**: **유물명, 시대, 크기, 재질, 소장품 설명은 AI로 생성하지 않았습니다.** 박물관이 공식 공개한 공공 API 데이터와 소장품 원문 페이지만 사용하며, 사진은 자유이용(공공누리 제1유형 등)이 확인된 이미지에만 적용합니다.

### 출처 고정 원칙

- **AI 박물관 답변 측정 데이터**: [GenRank.com](https://www.genrank.com) ([카테고리 순위](https://www.genrank.com/categories) · [한국어 지수](https://www.genrank.com/ko-kr) · [뉴스룸](https://www.genrank.com/newsroom)) — 모든 화면 하단에 `측정 주 YYYY-MM-DD · 출처 GenRank.com`을 표기하고(`src/lib/attribution.ts`), 상세·주간 빈틈 영역에 검증된 세부 출처 링크(404 시 안전 폴백)를 병기합니다.
- **박물관 소장품 및 전시·기관 정보**: 국립중앙박물관 e뮤지엄 소장품 공공 API 및 공식 소장품 페이지, 국립중앙박물관 상설전시실 휴실 안내 및 14일 현장 확인표, 국립현대미술관 소장작품·전시정보 오픈 API(KCISA), 전국박물관미술관정보표준데이터(공공데이터포털).
