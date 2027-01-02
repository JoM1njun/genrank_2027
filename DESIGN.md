# DESIGN.md — 하나만 보고 나오기 디자인 시스템 및 레이아웃 기준

> **적용 범위**: `하나만 보고 나오기` (GENRANK.COM 공모전 2027)의 모든 신규 화면·컴포넌트 작성 및 UI 수정 시 본 문서를 우선 기준으로 준수한다.
> **기준 출처**:
> - Apple Human Interface Guidelines — Layout (`https://developer.apple.com/design/human-interface-guidelines/layout`)
> - Apple Human Interface Guidelines — Dark Mode & Color (`https://developer.apple.com/design/human-interface-guidelines/dark-mode`, `https://developer.apple.com/design/human-interface-guidelines/color`)
> - 프로젝트 2차본 기준 기획서 (`docs/spec-one-artifact.md`)
> - Anti-Slop 및 전시실 미니멀리즘 규칙 (`agent.md` 4절·6.3절)

---

## 1. Apple HIG (Layout · Dark Mode · Color) 핵심 원칙

### 1.1 Visual Hierarchy (시각적 계층)

1. **자연스러운 읽기 순서 (상단 → 하단, Leading → Trailing)**
   - 핵심 요소(단계 라벨·테마 토글 → 핵심 헤드라인 → 한 줄 서브카피 → 유물 실루엣/콘텐츠 → 힌트 → 단일 Primary CTA → 보조 행동 → 하단 출처 슬롯)를 시선 흐름대로 상단에서 중심으로 배치한다.
   - 한 화면의 핵심 행동(Primary CTA)은 1개로 절제한다(`찾았어요`, `다음 사람에게 건네기` 등).
   - **① 오늘의 한 점 한 줄 서브카피 슬롯**: 핵심 헤드라인 직하단에 설명문 벽 대신 **한 줄 서브카피(서비스 목적·활용 안내)**를 보조 텍스트(`--ink-secondary`, `word-break: keep-all`) 1줄로 배치한다.
   - **③ 열리는 이야기 이후 다음 행동 CTA 배치**: 공식 유물 정보와 한 줄 기록 영역 아래에 **기록/공유** Primary CTA(`다음 사람에게 건네기` 등) 1개를 우선 배치하고, 이어지는 보조 탐색 CTA(`같은 전시실의 다른 한 점`, `주간 빈틈 리포트`)를 `1px` 헤어라인(`--border-hairline`) 또는 Secondary/링크 톤으로 분리 배치한다.
2. **정렬·여백(Negative Space)·그룹핑**
   - 카드 중첩(card-in-card) 대신 여백, 좌우 정렬, 1px 헤어라인 구분선(`--border-hairline`)으로 정보 블록을 명확히 구분한다.
   - **상세·리포트 출처 링크 배치 (`/artifact/[id]`, 주간 빈틈 화면)**: 개별 수치마다 링크를 나열하지 않고, 데이터 검증·상세 블록에 `1px` 헤어라인(`--border-hairline`)으로 구분해 **측정 주(`측정 주 YYYY-MM-DD`)**와 **GenRank.com 상세 링크(카테고리·질문·브랜드)**를 보조 텍스트 톤(`--ink-secondary` / `--ink-muted`, 호버 시 `--accent-primary`)으로 정리해 배치한다.
3. **Progressive Disclosure (점진적 공개)**
   - ① 오늘의 한 점에는 탐색에 꼭 필요한 정보(한 줄 서브카피, 실루엣, 전시실 위치·개방 상태, 행동 버튼)만 노출한다.
   - 힌트는 요청 시 `시대 → 위치` 순서로 단계 공개하며, 유물명·공식 설명·원문 링크는 뒤집은 뒤(③ 열리는 이야기)에만 연다.
   - **홈 화면 비노출(리포트/스토리 이관) 원칙**: 홈(`/`) 본문에는 데이터 교차 분석 근거 카드와 로컬 컬렉션·갱신 예고 카드를 길게 늘어놓지 않으며, 분석 근거·선정 예시는 주별 빈틈 리포트(`/gap/[museum]/[week]`, `/gaps/[week]`)로, 로컬 컬렉션·다음 측정 주 예고는 `③ 열리는 이야기` 화면으로 이관한다.
4. **Controls vs Content 분리 (Elevated Material)**
   - 배경(`--bg-base`)과 유물 콘텐츠는 화면 끝까지 확장한다.
   - 하단 고정 출처 바(`.footer-attribution`)와 헤더 테마 토글 버튼(`.theme-toggle-btn`)은 반투명 블러 머티리얼(`--control-bg`, `backdrop-filter: blur(16px) saturate(140%)`)과 1px 헤어라인으로 콘텐츠 위에 시각적으로 띄운다.
   - Dialog/모달은 2단계 상승 표면(`--bg-elevated`)과 딤 블러 오버레이(`--dialog-backdrop`)로 분리하되, 화려한 장식용 글래스모피즘·네온 글로우는 금지한다.

### 1.2 Adaptability & Size Classes (적응형 레이아웃)

1. **공간 기반(Size Class) 레이아웃 전환**
   - **Compact 폭 (`< 768px`, 소형~대형 모바일 `375px~520px`)**: 단일 컬럼 세로 스택, 전체 폭 CTA, `20px`(`< 390px`) / `24px`(`>= 390px`) 수평 여백.
   - **Regular 폭 (`>= 768px`, iPad / iPad mini / 데스크톱)**: 컨테이너 최대 폭을 **`820px`**로 확장하고 과도한 세로 낭비와 늘어진 버튼을 막기 위해 2단 그리드로 재배치한다(`② 엎어 두기`는 중앙 집중 `520px` 유지).
     - **① 오늘의 한 점 (`.discover-grid`)**: 좌측에 유물 실루엣·위치 스테이지(`min-height: 360px`, `224×224px`), 우측에 전시실 탭·제목·제한 폭(`max-width: 340px`) 액션·힌트·교체 배치.
     - **③ 열리는 이야기 (`.reveal-grid`)**: 좌측에 감상 시간·공식 소장품 정보·원문 링크, 우측에 한 줄 기록·공유/다음 액션·로컬 기록 배치.
     - **주별 빈틈 (`.gap-columns`)**: 좌측 `AI 답변에 나온 유물`, 우측 `현재 닫힌 전시실` 2컬럼 대비 배치.
2. **소형 높이 (Compact Height: `max-height: 740px`, iPhone SE `375×667` 등) 스케일 규칙**
   - `100dvh` 기반 유연한 플렉스 컬럼 + `clamp()` 유동 스케일을 기본 적용한다:
     - 헤드라인: `clamp(21px, 3.2dvh, 26px)`
     - 실루엣 크기: 기본 `clamp(124px, 21dvh, 192px)`, `max-height: 740px` 구간 `clamp(112px, 19dvh, 144px)`
     - 상·하 여백 및 섹션 간격: `clamp(12px, 2.2dvh, 22px)`
   - 세로가 짧은 기기에서도 `'찾았어요'`, `'지금 여기서 1분 해 보기'`, `'힌트 보기'`, `'전시실에 없어요'`가 하단 출처 바에 끼거나 겹치지 않도록 밀도를 축소하되, 모든 터치 타깃은 최소 **`44×44px`**을 유지한다.
3. **4방향 Safe Area 및 하단 안전 오프셋 기준**
   - `src/app/layout.tsx`에 `viewportFit: "cover"`를 유지하고, `.floating-header`, `.shell-body`, `.footer-attribution`에 `env(safe-area-inset-top/bottom/left/right)`를 일괄 적용한다.
   - **하단 출처 바 여유 패딩**: `.footer-attribution`은 `padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px))`로 모바일 제스처 인디케이터와 겹치지 않게 확보한다.
   - **좌하단 플로팅/배지 안전 오프셋**: 좌하단 플로팅 컨트롤(`.floating-corner-control`)이 필요할 때는 `--floating-bottom-offset: calc(env(safe-area-inset-bottom, 0px) + 72px)`로 하단 출처 라인 위로 충분히 띄운다. Next.js 개발 모드 인디케이터 배지는 `next.config.ts`에서 `devIndicators: false`로 비활성화해 개발·모바일 점검 중 출처 바를 가리지 않도록 한다.
4. **Dynamic Type (글자 크기 변화) 대응**
   - 고정 높이 대신 `min-height`, 한글 `word-break: keep-all; overflow-wrap: break-word;`, 수평 행의 `flex-wrap: wrap` 전환을 허용한다.
5. **배경 및 이미지 비율 보존**
   - 유물 실루엣·썸네일은 `object-fit: contain`으로 형태를 온전히 보존한다. 라이트 모드에서는 `--silhouette-filter`로 밝은 스톤 SVG 실루엣을 깊은 먹색으로 반전해 높은 명도 대비를 확보한다.

---

## 2. 라이트/다크 테마 동작 및 예외 규칙

### 2.1 테마 초기화 및 FOUC 방지

- **기본값**: 시스템 설정(`prefers-color-scheme`)을 자동으로 따른다.
- **사용자 영속화**: 헤더 토글 전환 시 `localStorage` 키 `one-artifact:theme:v1` (`"light" | "dark"`)에 저장해 재방문에도 유지한다.
- **FOUC 및 Hydration Mismatch 방지**: `src/app/layout.tsx`의 `<head>` 내 인라인 초기화 스크립트가 첫 페인트 전에 `document.documentElement.setAttribute("data-theme", ...)`와 `colorScheme`을 동기 설정하며, `<html suppressHydrationWarning>` 및 `ThemeToggle`의 마운트 후 아이콘 렌더링으로 React hydration 불일치를 방지한다.

### 2.2 예외 규칙 — '② 엎어 두기' 다크 고정

- **전시실 관람 예절 예외**: 사용자가 라이트 모드를 선택한 상태라도 **'② 엎어 두기' 화면 진입 시에는 반드시 저휘도 다크 톤(`#08090b`, `.shell-facedown` + `data-theme="dark"` + `body:has(.shell-facedown)`)을 강제 유지**한다.
- ② 엎어 두기 화면에는 헤더 테마 토글을 노출하지 않으며, 진동(`navigator.vibrate`)과 알림음을 절대 사용하지 않는다. 뒤집어 ③ 열리는 이야기로 전환되면 사용자가 선택한 원래 테마(라이트 또는 다크)로 즉시 복귀한다.

---

## 3. Apple HIG 기반 시맨틱 컬러 토큰 (`src/app/globals.css`)

하드코딩 색상을 배제하고 모든 UI 색상은 아래 시맨틱 CSS 커스텀 프로퍼티로만 참조한다.

### 3.1 라이트 / 다크 시맨틱 컬러 비교표

| 시맨틱 토큰 | Light Mode (`[data-theme="light"]`) | Dark Mode (`[data-theme="dark"]`) | 용도 및 계층 |
| --- | --- | --- | --- |
| `--bg-base` (`--bg-gallery`) | `#f5f4f0` (웜 오프화이트, 순백 `#FFF` 배제) | `#0e0f12` (저휘도 전시실 다크) | Base 캔버스 (Layer 0) |
| `--bg-surface` | `#ebe9e3` (웜 그레이) | `#16181e` (1단계 상승 표면) | 활성 탭·입력창·썸네일·인라인 안내 (Layer 1) |
| `--bg-elevated` | `#fbfaf7` (미세 상승 표면) | `#1e2129` (2단계 상승 표면) | Dialog / 모달 / 시트 (Layer 2) |
| `--bg-surface-hover` | `#e2dfd7` | `#232731` | 호버 상태 표면 |
| `--bg-facedown` | `#08090b` (다크 고정) | `#08090b` (다크 고정) | ② 엎어 두기 예외 초저휘도 배경 |
| `--control-bg` | `rgba(245, 244, 240, 0.84)` | `rgba(14, 15, 18, 0.84)` | 하단 출처·토글 반투명 머티리얼 (`blur(16px)`) |
| `--dialog-backdrop` | `rgba(18, 20, 24, 0.48)` | `rgba(8, 9, 11, 0.84)` | 모달 백드롭 딤 |
| `--ink-primary` | `#18191c` (~16.1:1 AAA) | `#edeae3` (~16.0:1 AAA) | 헤드라인, 본문 |
| `--ink-secondary` | `#4c4a45` (~8.1:1 AAA) | `#b0aca3` (~8.4:1 AAA) | 부제, 단계 라벨, 보조 설명 |
| `--ink-muted` | `#636059` (~5.7:1 AA+) | `#949087` (~5.9:1 base / 5.2:1 surface AA+) | 하단 출처, 관람 예절, 메타 정보 |
| `--border-hairline` | `rgba(24, 25, 28, 0.12)` | `rgba(237, 234, 227, 0.11)` | 1px 헤어라인 구분선 |
| `--border-strong` | `rgba(24, 25, 28, 0.28)` | `rgba(237, 234, 227, 0.24)` | Secondary CTA, 입력창, 모달 외곽선 |
| `--accent-primary` (`--accent-celadon`) | `#2b5b4f` (~7.0:1 AAA) | `#7db5a3` (~8.2:1 AAA) | 주조색(고려청자 비색): Primary CTA, 활성 탭, 핵심 수치, 열림 점(dot), 포커스 링 |
| `--accent-primary-hover` | `#22493f` (~9.0:1 AAA) | `#90c4b3` (~9.5:1 AAA) | Primary CTA·강조 링크 호버 |
| `--accent-primary-ink` | `#f5f4f0` (~7.0:1 AAA) | `#0c1210` (~8.1:1 AAA) | Primary Accent 채움 버튼 위 고대비 텍스트 |
| `--accent-primary-soft` / `-border` | `rgba(43, 91, 79, 0.10)` / `0.36` | `rgba(125, 181, 163, 0.14)` / `0.40` | 활성 전시실 칩·열림 배지 배경/테두리 |
| `--accent-status` | `#8a3e1d` (~6.9:1 AA+ / 5.4:1 soft pill) | `#de9269` (~7.7:1 AAA / 5.7:1 soft pill) | 상태색(웜 테라코타, 최소 사용): 닫힌 전시실·누락률 수치·AI 편중 막대 |
| `--accent-status-soft` / `-border` | `rgba(138, 62, 29, 0.10)` / `0.34` | `rgba(222, 146, 105, 0.14)` / `0.38` | 휴실·주의 배지 배경/테두리 |
| `--bar-neutral` | `rgba(24, 25, 28, 0.34)` | `rgba(237, 234, 227, 0.34)` | 차트 내 중립 비교 막대 |
| `--cta-primary-bg` / `--cta-primary-ink` | `var(--accent-primary)` / `var(--accent-primary-ink)` | `var(--accent-primary)` / `var(--accent-primary-ink)` | 단일 Primary CTA (② 엎어 두기 화면은 저휘도 예외 유지) |
| `--silhouette-filter` | `brightness(0.2) contrast(1.08)` | `none` | 실루엣 SVG 대비 최적화 |

> **최소 대비 및 절제 규칙**:
> - 라이트·다크 모드 모두 본문·보조 텍스트와 포인트 컬러 텍스트는 WCAG AA(`>= 4.5:1`) 이상을 유지한다.
> - **80% 중립 배경 원칙**: 전체 화면 면적의 80% 이상은 기존 중립 배경(`--bg-base`, `--bg-surface`)을 유지하고, 포인트 컬러는 단일 핵심 액션(CTA)·활성 탭·핵심 KPI 수치·상태 점(dot)·포커스 링에만 절제해 사용한다.

### 3.2 상태 안내(오류·지연·빈 결과) 토큰 적용 규칙

- **기존 표면·상태색 토큰 일관성**: 오류·지연·빈 결과 안내를 위해 별도의 원색 경고 박스나 카드 중첩을 추가하지 않고, 기존 1단계 상승 표면(`--bg-surface`)과 `1px` 헤어라인(`--border-hairline`) 또는 `--accent-status-soft` / `--accent-status-border` 범위 안에서만 표현한다.
- **지연·빈 결과 안내**: `--bg-surface` 배경과 `--ink-secondary` / `--ink-muted` 텍스트로 **마지막 정상 스냅샷 시각**을 명시하고, **전시실 전환** 및 **재시도** 액션을 `--border-strong` 기반 Secondary/링크 버튼으로 제공한다.
- **오류·부분 장애 안내**: 주의 표시가 필요한 요소에만 최소 범위로 `--accent-status` 텍스트·점(dot)과 `--accent-status-soft` / `--accent-status-border`를 사용해 80% 중립 배경 원칙을 지키며, **재시도**, **마지막 정상 스냅샷 시각**, **열린 전시실 전환** 복구 경로를 함께 노출한다.

---

## 4. SVG 아이콘 사용 규칙 (`dark_mode.svg`, `light_mode.svg`)

- **파일 위치**: `public/icons/dark_mode.svg`, `public/icons/light_mode.svg`에 원본 단색 SVG를 보관하고, 실제 헤더 토글(`src/components/ThemeToggle.tsx`)에서는 동일한 `24×24` 경로를 `fill="currentColor"` 인라인 React SVG(`20×20` 렌더)로 사용해 테마 전환 시 즉시 색상이 상속되도록 한다.
- **표시 및 전환 규칙 (다음 행동 유도 방식)**:
  - **라이트 모드일 때**: 달 아이콘(`dark_mode`)을 표시하고 `aria-label="다크 모드로 전환"` 제공.
  - **다크 모드일 때**: 해 아이콘(`light_mode`)을 표시하고 `aria-label="라이트 모드로 전환"` 제공.
- **터치 타깃 및 스타일**: 버튼 크기는 최소 **`44×44px`**, 원형 헤어라인 경계와 반투명 머티리얼 배경(`--control-bg`)을 적용하며, 장식용 이모지·다색 아이콘은 사용하지 않는다.

---

## 5. 타이포그래피, 간격, 터치 타깃 및 Anti-Slop 규칙

- **서체**: `Noto Sans KR` (`400`, `500`, `600`, `700`), 숫자 정렬 `.num-tabular` (`tabular-nums`), 입력창 최소 `font-size: 16px` (iOS Safari 자동 확대 방지), `word-break: keep-all`.
- **간격**: 4/8px 스케일(`8 / 12 / 16 / 20 / 24 / 28 / 32px`).
- **터치 타깃**: 모든 인터랙티브 요소 최소 `44×44px` (Primary `52px`, Secondary/입력 `48px`, 탭/링크/토글 `44px`), `overflow-x: hidden`.
- **금지 요소 (`unslop` / `impeccable`)**: 과한 그라데이션·네온 그림자·이모지 남발·카드 중첩·불필요한 뱃지 금지.

---

## 6. 채택 UI 라이브러리 매핑

| 라이브러리 / 레이어 | 담당 역할 | 사용 기준 및 제약 |
| --- | --- | --- |
| **`motion`** (`motion/react`) | 3단계 상태 전환(오늘의 한 점 → 엎어 두기 → 열리는 이야기), 점진적 공개 페이드, 누적 시간 전환 | `<MotionConfig reducedMotion="user">` 필수, `0.2~0.32s` `easeOut`, **과한 바운스 금지**. |
| **`radix-ui` 프리미티브** (`@radix-ui/react-dialog` 등) | 1분 체험 모달, 힌트 단계 Dialog, `'없어요'` 교체 확인 모달, 공유 시트 | WAI-ARIA, 포커스 트랩, 키보드(`Escape`, PC `Space` 체험) 접근성 보장. |
| **CSS Custom Properties (`src/app/globals.css`) / Tailwind(확장 시)** | 4/8px 간격, 4방향 Safe Area, Light/Dark 시맨틱 컬러, 반응형 브레이크포인트 | 모든 색상은 본 문서 3절의 시맨틱 토큰만 사용. |
| **미사용(금지)** | — | `magicui` 등 화려한 마케팅 이펙트, 불필요한 `cmdk`, `dropzone`. |
