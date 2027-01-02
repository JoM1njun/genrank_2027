# agent.md — 하나만 보고 나오기 (GENRANK.COM 공모전 2027) 작업 규칙

이 문서는 Antigravity 및 모든 협업 에이전트가 본 저장소(`genrank_2027`)에서 작업할 때 반드시 지켜야 하는 기준 규칙이다.

---

## 0. NO AUTO COMMIT / NO AUTO PUSH (절대 금지)

- **NO AUTO COMMIT / NO AUTO PUSH**: 에이전트는 작업 중 `git commit` 및 `git push`를 **절대 자동으로 실행하지 않는다.**
- 원격 저장소(`origin`: `https://github.com/JoM1njun/genrank_2027.git`) 반영은 사용자가 변경사항을 직접 검토한 뒤 수동으로만 수행한다.
- 로컬 차단 훅(`.githooks/pre-commit`, `.githooks/pre-push`)이 `core.hooksPath = .githooks`로 활성화되어 있다.
  - 일반 `git commit` / `git push` 실행 시 자동 차단된다.
  - 사용자가 직접 수동 반영할 때만 아래 환경 변수로 허용한다:
    - PowerShell 커밋: `$env:ALLOW_MANUAL_COMMIT='1'; git commit -m "메시지"; Remove-Item Env:ALLOW_MANUAL_COMMIT`
    - PowerShell 푸시: `$env:ALLOW_MANUAL_PUSH='1'; git push origin main; Remove-Item Env:ALLOW_MANUAL_PUSH`
    - Git Bash 커밋/푸시: `ALLOW_MANUAL_COMMIT=1 git commit -m "메시지"` / `ALLOW_MANUAL_PUSH=1 git push origin main`
  - 수동 커밋 시에도 `pre-commit` 훅은 민감 파일(`.env.local`, `*.local.json`, `*.local.md`)과 평문 키 패턴(`grk_*`, `NEXT_PUBLIC_*KEY`)을 자동 차단한다.

---

## 1. 기준 문서 및 충돌 해결 우선순위

- **1차 참조 문서**: 이후 모든 단계에서는 원본 PDF 전체를 반복 참조하는 대신 **`docs/spec-one-artifact.md`**(2차본 기획서 요약본)를 우선 참조한다.
- **UI/레이아웃 1차 참조 문서**: **신규 화면·컴포넌트 작성 및 UI 수정 시 루트의 `DESIGN.md`를 우선 준수한다.**
- **충돌 해결 우선순위** (상위가 항상 하위를 덮어쓴다):
  1. **2차본 기획서 (`docs/spec-one-artifact.md`)**
  2. **디자인 시스템 및 Apple HIG 레이아웃 기준 (`DESIGN.md`)**
  3. **서버 스냅샷/캐시 구조** (클라이언트 외부 API 직접 호출 금지, 서버 수집 및 월요일 주간 갱신)
  4. **API 키 서버 격리 원칙**
  5. **출처 표기 규칙 (`src/lib/attribution.ts`)**
  6. *(최하위)* 1차본/구버전 메모(무작위 뽑기, 5분 뒤 진동 등) 및 일반 생성 기본값

---

## 2. 보안 원칙 (절대 준수)

- 모든 API 키(`GENRANK_API_KEY`, `EMUSEUM_API_KEY`, `MMCA_COLLECTION_KEY`, `PUBLIC_MUSEUM_INFO_KEY`, `MMCA_EXHIBITION_KEY`)는 **오직 `.env.local`에만 보관**한다.
- API 키는 **서버 전용 코드(`src/app/api/**`, `src/lib/server/**`, `scripts/**`)에서만** 읽는다.
- 아래 위치에는 **평문 키를 절대 남기지 않는다**:
  - 클라이언트 컴포넌트(`"use client"`)
  - `NEXT_PUBLIC_*` 환경 변수
  - `agent.md`, `HANDOFF.md`, `README.md`, `docs/*`, `.env.example`
  - Git 커밋 메시지, 로그 출력, API JSON 응답
- GenRank API는 대표 1인의 키로 **서버 수집 작업에서만** 호출하며, 일요일 한도 축소(일 100건)를 고려해 **월요일에 주간 스냅샷을 갱신**한다.

---

## 3. 정보 구조 및 콘텐츠 원칙

- **설치·로그인 없이** 모바일 브라우저에서 즉시 열리는 웹앱으로 구현한다.
- **모바일 3단계 정보 구조**:
  1. **① 오늘의 한 점**: AI가 말하지 않은 열린 전시실 유물 1점의 실루엣(그림자) 제시, 위치/개방 상태, 힌트(`시대 → 위치`), `찾았어요`, `지금 여기서 1분 해 보기`, `"없어요"` 교체 버튼
     - *한 줄 서브카피 허용 예외*: 설명문 벽(장문 카드·안내 문단)은 배제하되, 첫 방문자가 서비스 목적과 관람 흐름을 즉시 이해할 수 있는 **한 줄 서브카피(서비스 목적·활용 안내)**는 허용한다(단, 유물명·공식 설명 스포일러 금지).
  2. **② 엎어 두기**: 기울기 센서 기반 엎음 판정(2초 유지), 진동/소리 알림 없음, 진열장·난간 거치 금지 예절 안내(손에 엎어 들거나 의자에 두기), 화면 꺼짐 시 타임스탬프 복원 + `"약"` 표기
  3. **③ 열리는 이야기**: 바라본 시간 공개, 박물관 공식 유물 정보(이름·시대·크기·재질·공식 설명·원본 페이지 링크), 한 줄 기록(기기 로컬 저장), `다음 사람에게 건네기`(그림자 초대 링크)
- **보조 화면/기능**: 박물관 밖 **1분 체험**(PC는 `Space` 키로 엎기), 박물관별 **이번 주 빈틈** 주별 페이지.
- **초기 대상 전시실**: 휴실 중인 전시실을 제외하고 **열려 있는 `청자실`과 `분청사기·백자실`**만 첫 버전에 포함한다.
- **콘텐츠 진실성**: 유물 이름과 설명은 **AI로 생성하지 않고 박물관이 공식 공개한 내용만** 사용한다. 사진은 **자유 이용 확인분만** 사용하고 출처를 명시한다.

---

## 4. 비주얼·타이포그래피·패키지 정책

> 세부 레이아웃 원칙(Apple HIG), 컬러·간격·터치 타깃 토큰 및 라이브러리 역할 매핑은 **`DESIGN.md`**를 최우선 기준으로 따른다.

- **무드**: 차분한 전시실 다크/미니멀 무드 (`#0E0F12` 계열 깊은 무채색 배경, 따뜻한 오프화이트 텍스트, 얇은 헤어라인 경계, WCAG AA 이상 대비 `--ink-muted: #949087`, `--ink-secondary: #B0ACA3`).
- **서체**: **`Noto Sans KR`** (`next/font/google` 로드, 숫자 `tabular-nums`, 입력창 `16px` 이상, `word-break: keep-all`).
- **레이아웃**: 여백 중심의 적응형 모바일 레이아웃 (`max-width: 440px` 기준), Safe Area 준수, 최소 `44×44px` 터치 타깃, 한 화면 한 행동.
- **금지 시각 요소**:
  - 과한 그라데이션(특히 보라/네온/글래스모피즘 배경) 배제
  - 두껍거나 과장된 드롭 섀도우·글로우 배제
  - UI 장식용 **이모지(Emoji) 전면 배제**
  - 카드 중첩(card-in-card), 불필요한 뱃지/태그 나열 배제
- **npm UI 패키지 허용 목록**:
  - **`motion`**, **`radix-ui`** 프리미티브만 허용한다(`magicui`, `cmdk`, `dropzone` 등 불필요 패키지 금지).
  - 모든 애니메이션은 **`prefers-reduced-motion`을 반드시 준수**하며 과한 바운스를 금지한다.

---

## 5. 공통 출처 표기 규칙 (`src/lib/attribution.ts`)

- 모든 화면 하단 고정 슬롯에 **`측정 주 YYYY-MM-DD · 출처 GenRank.com`**을 `createFooterAttributionSlot()`으로 표기한다.
- 모든 수치마다 링크를 일괄 중복 부착하지 않고, 데이터 검증·상세 영역(`/artifact/[id]`, 주별 빈틈 리포트 `/gap/[museum]/[week]`, `/gaps/[week]`)에 `createMetricAttribution()`·`buildGenRankReferenceLinks()`로 **측정 주**와 **카테고리·질문·브랜드별 원본 GenRank.com 링크**(404 방어 및 안전 폴백 포함)를 묶어 배치한다.
- 누적 측정 주 수는 `calculateMeasuredWeekCount()`로 자동 계산하며 하드코딩하지 않는다.

---

## 6. UI/UX 스킬 설치 확인 결과 및 대체 검수 체크리스트

### 6.1 스킬 설치 가능 여부 확인 결과 (2026-12-29 기준)

| 스킬명 | Antigravity 마켓플레이스 / 로컬 설치 상태 | 비고 |
| --- | --- | --- |
| `ui-ux-pro-max-skill` | 미등록 / 미설치 | 외부 GitHub 커뮤니티 스킬 (`nextlevelbuilder/ui-ux-pro-max-skill`) |
| `taste-skill` | 미등록 / 미설치 | 외부 GitHub 커뮤니티 스킬 (`Leonxlnx/taste-skill`) |
| `unslop` | 미등록 / 미설치 | 외부 GitHub 커뮤니티 스킬 (`heydamir/unslop`) |
| `impeccable` | 미등록 / 미설치 | 외부 GitHub 커뮤니티 스킬 (`pbakaus/impeccable`) |

현재 실행 환경(Antigravity 마켓플레이스 미등록 및 샌드박스 네트워크 제한)에서는 4개 스킬의 자동 설치가 불가하므로, 필요 시 사용자가 로컬 터미널에서 수동 설치하거나 아래 **대체 검수 체크리스트**를 모든 UI 변경 시 필수로 적용한다.

### 6.2 수동 설치 안내 (사용자 로컬 터미널용)

네트워크가 허용된 로컬 터미널에서 아래 명령으로 개별 설치 후, 생성된 `SKILL.md`를 프로젝트의 `.agents/skills/` 또는 Antigravity 스킬 경로에 연결한다:

```bash
# 1) ui-ux-pro-max-skill
npx skills add nextlevelbuilder/ui-ux-pro-max-skill

# 2) taste-skill (design-taste-frontend)
npx skills add https://github.com/Leonxlnx/taste-skill --skill "design-taste-frontend"

# 3) unslop
npx skills add heydamir/unslop

# 4) impeccable
npx impeccable install
```

### 6.3 대체 UI/UX 검수 체크리스트 (Anti-Slop & 전시실 미니멀리즘)

UI 화면을 구현하거나 수정할 때마다 아래 항목을 빠짐없이 자체 검수한다.

1. **AI 슬롭(Slop) 제거 검수**
   - [ ] 보라색/파란색 네온 그라데이션, 배경 블롭(blob), 글래스모피즘 블러 카드가 없는가?
   - [ ] 네온/과한 `box-shadow`·발광(glow) 효과, 불필요한 이모지가 화면·버튼·안내 문구에 전혀 없는가? *(허용 표현: 실루엣 스테이지의 배경 명도 분리용 미세 radial 그라데이션과 `1px` 헤어라인)*
   - [ ] 카드 안에 카드가 중첩되거나 상태 칩(badge/pill)이 과도하게 나열되지 않았는가?
   - [ ] 장식용 아이콘·배너 대신 실루엣, 여백, 타이포그래피 위계로 시선을 이끄는가?
2. **전시실 다크/미니멀 톤 & 가독성 검수**
   - [ ] 어두운 전시실에서 눈부시지 않은 저채도 다크 배경(`#0E0F12` 계열)과 충분한 명도 대비(본문 WCAG AA 이상)를 유지하는가?
   - [ ] 모든 한글 텍스트가 `Noto Sans KR`로 렌더링되며, 행간(`1.5~1.7`)과 자간이 안정적인가?
   - [ ] 한 화면에 핵심 행동(Primary CTA)이 1개(필요 시 보조 1개)로 절제되어 있는가?
3. **모바일 3단계 & 관람 예절 검수**
   - [ ] ① 오늘의 한 점에서는 뒤집기 전까지 유물 이름·설명이 절대 노출되지 않는가?
   - [ ] ② 엎어 두기에서는 진동·소리 없이 조용히 동작하며, "손에 엎어 들거나 의자에 두기" 안내가 보이는가?
   - [ ] ③ 열리는 이야기에서는 바라본 시간(화면 꺼짐 시 `"약"` 표기) + 박물관 공식 정보 + 원문 링크 + 한 줄 기록 + 건네기가 자연스럽게 이어지는가?
   - [ ] 360px~440px 모바일 뷰포트에서 가로 스크롤 없이 엄지손가락 도달 영역(최소 터치 타깃 44px)을 만족하는가?
4. **모션 및 접근성 검수**
   - [ ] `motion` 또는 CSS 전환을 사용할 때 `prefers-reduced-motion: reduce`에서 즉각 정지/축소되는가?
   - [ ] `radix-ui` 프리미티브 사용 시 키보드 포커스, `aria-label`, 시맨틱 랜드마크(`main`, `footer`)가 유지되는가?
   - [ ] 1분 체험 모드에서 PC 사용자용 `Space` 키 엎기/뒤집기가 정상 동작하는가?
5. **출처 표기 검수**
   - [ ] 화면 하단 고정 슬롯에 `측정 주 YYYY-MM-DD · 출처 GenRank.com`이 누락 없이 표시되는가?
   - [ ] 데이터 검증·상세 영역(`/artifact/[id]`, 주별 빈틈 리포트)에 측정 주와 카테고리·질문·브랜드별 원본 GenRank.com 링크가 배치되었는가?
