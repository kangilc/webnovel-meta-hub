# webnovel-meta-hub

웹소설의 실제 메타데이터를 **네이버 시리즈 · 카카오페이지 · 리디북스**에서 직접 조회·교차 검증해, **검색 기록 저장 · 1~17번 고정 서식 복사 · Calibre 메타데이터 내보내기**까지 한 번에 처리하는 도구입니다.

배포 주소: `https://kangilc.github.io/webnovel-meta-hub/`

---

## 1. 이 프로젝트를 왜 만들었나?

이 도구는 아래 4가지 실제 불편함과 사고를 해결하기 위해 만들었습니다.

1. **AI 검색 요약의 가짜 ID(환각) 방지**
   - 검색 요약을 거쳐 정보를 받으면 실제로는 존재하지 않는 상품번호(예: HTTP 400이 뜨는 가짜 번호)나 엉뚱한 작품 정보가 섞여 들어오기 쉽습니다.
   - 이 도구는 **서버(또는 내 PC)가 실제 플랫폼 페이지/API를 직접 HTTP로 호출해 파싱한 값만** 출력합니다. 확인되지 않은 항목은 억지로 추측하지 않고 **빈값**으로 남깁니다.

2. **GitHub Pages 단독 호스팅의 한계(CORS) 우회**
   - GitHub Pages는 HTML/CSS/JS 정적 파일만 서빙합니다. 브라우저 JavaScript가 `series.naver.com`, `page.kakao.com`, `ridibooks.com`을 직접 호출하면 보안 정책(**CORS**) 때문에 차단됩니다.
   - 외부 호스팅(Vercel, Cloudflare 등)을 따로 가입·유지하지 않고 **GitHub 하나만으로** 굴리기 위해, **GitHub Actions**가 Node.js로 대신 조회해 `docs/data/`에 커밋하고 **GitHub Pages**가 화면을 보여주는 구조를 채택했습니다.
   - 내 PC에서는 `local-server.mjs`를 띄워 Actions 대기 시간 없이 **1~2초 만에 즉시 조회**할 수도 있습니다.

3. **검색 기록 영구 저장 및 중복 방지**
   - 조회한 작품은 `docs/data/history.json`, `docs/data/items/<key>.json`, `docs/data/covers/<key>.<ext>`에 저장돼 PC·모바일 어디서 열어도 같은 기록을 볼 수 있습니다.
   - 이전에 저장한 작품 ID나 제목과 겹치면 자동으로 **중복 경고**를 띄웁니다.

4. **반복 서식 정리 + Calibre 메타데이터 작업 자동화**
   - 매번 1~17번 서식(`#`/`---` 없이, URL 코드 블록 고정, 콤마 태그)을 손으로 다듬는 수고를 없앴습니다.
   - **Calibre**에 바로 넣을 수 있는 표준 `metadata.opf`, `cover.jpg`, `calibre_import.csv`를 원클릭으로 뽑아냅니다. (사용자 정의 컬럼 미사용, 없는 항목은 빈값)

---

## 2. 동작 구조 (왜 이렇게 나뉘어 있나?)

같은 웹 화면(`docs/`)과 같은 파서(`scripts/fetch-meta.mjs`)를 쓰지만, **어디서 실행하느냐에 따라 두 가지 모드**로 자동 전환됩니다.

```text
[모드 A: GitHub Pages + GitHub Actions]  (어디서나 웹 접속)
  브라우저(GitHub Pages)
    → [조회 · 저장] 클릭 (PAT 토큰 사용)
    → GitHub Actions (fetch.yml) 실행
    → Node.js가 scripts/fetch-meta.mjs로 네이버·카카오·리디 직접 조회
    → docs/data/에 JSON + 표지 커밋·푸시
    → GitHub Pages(pages.yml) 자동 재배포 (약 30~50초)

[모드 B: 내 PC 로컬 즉시 조회 서버]  (빠른 조회용)
  터미널에서 node scripts/local-server.mjs 실행
    → http://localhost:8787 접속 (자동으로 '로컬 즉시 조회 모드' 전환)
    → 브라우저가 내 PC 서버(/api/fetch, /api/search)를 호출
    → 1~2초 만에 즉시 조회·저장·OPF/표지 다운로드
    → 원할 때 git add / commit / push 하면 GitHub Pages에도 반영
```

---

## 3. 기술 스택 및 구현 기반

외부 빌드 도구나 유료 서버 없이 **오래 유지보수하기 쉽도록 최소 의존성(npm 패키지 0개)**으로 구성했습니다.

### 백엔드 / 수집 스크립트 (`scripts/`)
- **Node.js 18+ (Actions: Node 22)** — 별도 `package.json`·`node_modules` 없이 내장 API만으로 동작합니다.
  - `fetch` + `AbortController`: 외부 플랫폼 HTTP 요청 및 타임아웃(15초) 제어
  - `node:http`: `local-server.mjs` 정적 파일 서빙 + `/api/*` 로컬 프록시 서버
  - `node:fs`, `node:path`: JSON 기록 및 표지 이미지 파일 읽기·쓰기
  - `node:crypto`: 플랫폼 ID가 없을 때 사용하는 SHA-1 기반 고유 키 생성
- **`.mjs` 확장자 (ES Modules JavaScript)**: 설정 파일(`package.json`의 `"type": "module"`) 없이도 파일명만으로 최신 모듈 문법(`import` / `export`, 최상위 `await`)을 쓰기 위해 사용했습니다. (`.js`는 기본/설정 의존, `.cjs`는 구형 `require` 전용)

### 프론트엔드 (`docs/`)
- **Vanilla HTML5 / CSS3 / JavaScript (ES Modules)**: React·Next.js 등 프레임워크와 빌드 단계(Webpack/Vite)를 두지 않아, 파일 수정 후 `git push`만으로 즉시 배포됩니다.
- **Web API**:
  - `localStorage`: GitHub 토큰, 편집/보강 내용, 복원된 로컬 기록 저장
  - `Clipboard API`: 1~17번 고정 서식 및 `calibredb` 명령어 원클릭 복사
  - `Blob` / `URL.createObjectURL`: `metadata.opf`, `calibre_import.csv`, 백업 JSON, 저장된 표지 다운로드
  - `File.text()`: JSON 백업 복원

### 인프라 / CI·CD / 저장소
- **GitHub Pages** (`actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4`): `./docs` 폴더를 정적 웹으로 무료 호스팅 및 자동 배포
- **GitHub Actions** (`workflow_dispatch`, `actions/checkout@v4`, `actions/setup-node@v4`): 서버리스 백엔드 대신 원격에서 파서를 실행하는 러너 역할
- **GitHub REST API (`v2022-11-28`)**: 웹 UI에서 Fine-grained PAT로 `fetch.yml` 실행 요청(`dispatches`) 및 실행 상태 폴링(`runs`)
- **파일 기반 DB**: 별도 DB(SQLite/Postgres 등) 없이 `docs/data/history.json`, `docs/data/items/<key>.json`, `docs/data/covers/`를 Git 커밋으로 버전 관리하고 PC·모바일 간 동기화

### 데이터 파싱 · 검증 기법
- **네이버 시리즈**: 검색/상세 HTML 정규식 파싱 + HTML 엔티티 디코딩 + `volumeList.series` JSON API(ASC/DESC 1페이지 조회로 1화·최신화 날짜, 무료 화수 확보)
- **카카오페이지**: `bff-page.kakao.com` 공개 게이트웨이 JSON API(`v2/search/series`, `v1/content/overview`, `v1/content/about`) 호출 시 `Origin`/`Referer` 헤더 지정 + `page-images.kakaoentcdn.com` 표지 CDN 조회
- **리디북스**: `search-api.ridibooks.com` JSON API + 상세 HTML 메타 태그(`og:title`, `og:image`, `pubdate`) 병행 파싱 (숫자 `b_id` 직접 검색이 안 되는 API 특성을 고려해 상세 HTML의 `og:title` 확보 후 재검색)
- **교차 검증 · 중복 감지**: 공백/특수문자 제거 정규화 비교로 제목·작가 일치 여부 확인 및 `history.json` 내 동일 ID/제목 탐지
- **표지 확장자 판별**: HTTP `Content-Type` 헤더와 파일 매직 바이트(JPEG/PNG/WEBP 시그니처) 동시 검사

### 출력 / Calibre 표준 포맷
- **OPF 2.0 XML (`application/oebps-package+xml`)**: Dublin Core(`dc:title`, `dc:creator`, `dc:publisher`, `dc:date`, `dc:language`, `dc:description`, `dc:subject`, `dc:identifier`) + `calibre:rating`(0~10 정수) 표준 태그만 생성 (`calibre:user_metadata` 미사용, XML 특수문자 이스케이프 적용)
- **CSV (UTF-8 BOM `\uFEFF` + RFC 4180 이스케이프)**: Excel/Calibre 한글 깨짐 및 콤마/줄바꿈 깨짐 방지
- **Calibre CLI (`calibredb set_metadata`)**: 생성된 `.opf`와 표지 이미지를 라이브러리 책 ID에 직접 반영

---

## 4. 지원 플랫폼 및 교차 검증 규칙

| 플랫폼 | 조회 방식 | 비로그인 조회 가능 범위 |
| --- | --- | --- |
| **네이버 시리즈** (`series.naver.com`) | 검색 HTML + 상세 HTML + `volumeList.series` JSON | 제목, 작가, 출판사, 장르, 평점, 열람/다운로드수, 댓글수, 이용 등급, 연재상태, 총 화수, 무료 화수, 1화·최신화 정확한 날짜, 줄거리 원문, 표지 원본 URL |
| **카카오페이지** (`page.kakao.com`) | `bff-page.kakao.com` 공개 게이트웨이 API | 일반·15세 작품: 제목, 작가, 출판사, 장르, 평점, 평가수, 조회수, 댓글수, 이용 등급, 완결 여부, 총 화수, 무료 화수, 연재 시작·최종일, 키워드 태그, 줄거리, 표지 URL |
| **리디북스** (`ridibooks.com`) | `search-api.ridibooks.com` + 상세 HTML | 제목, 작가, 출판사, 장르, 평점, 평가수, 리뷰수, 권/화수, 완결 여부, 이용 등급, 출판일, 태그, 줄거리, 표지 URL |

- **문피아(`munpia.com`) 제외 이유**: 상세 페이지가 빈 SPA 껍데기만 반환해 단순 HTTP 요청으로는 본문 메타데이터를 읽을 수 없고, 억지 추측이나 무거운 헤드리스 브라우저 의존을 피하기 위해 제외했습니다.
- **카카오페이지 로그인 제한 처리**: 19세 성인인증 등 로그인이 필요한 응답(`401/403` 또는 인증 요구)이 오면 우회하거나 추측하지 않고 **`로그인/성인인증 필요` 배지 + 빈값**으로 안전하게 표시합니다. (보안상 GitHub 저장소나 브라우저에 플랫폼 쿠키를 저장하지 않습니다.)
- **3개 플랫폼 자동 교차 검증**: 어느 플랫폼 URL 하나만 넣어도, 확보한 `제목 + 작가`로 나머지 2곳을 자동 검색해 일치하는 작품의 평점·평가·태그·링크·식별자를 합칩니다. 불일치가 의심되면 **`불일치 주의`** 배지로 경고합니다.
- **자동 파싱 한계**: 상세 줄거리 보강, **14. 주요 등장 인물 관계**, **15. 주요 비평**은 플랫폼 API에 정리돼 있지 않으므로 웹 화면의 **`편집 · 보강`** 탭에서 직접 작성·수정합니다.

---

## 5. 구동 방법

### 방법 A. GitHub Pages 웹 화면에서 조회하기 (PC·모바일 공통)

#### 1) 최초 1회 GitHub 저장소 설정
1. 저장소 **Settings → Pages → Build and deployment → Source**를 **`GitHub Actions`**로 설정합니다.
   - *(이게 꺼져 있으면 `Deploy GitHub Pages`의 `Setup Pages` 단계가 실패합니다.)*
2. 저장소 **Settings → Actions → General → Workflow permissions**를 **`Read and write permissions`**로 체크하고 **Save**합니다.
   - *(Actions가 조회 결과 `docs/data/`를 저장소에 다시 커밋하려면 쓰기 권한이 필요합니다.)*

#### 2) 토큰(PAT) 발급 및 입력 (왜 필요한가?)
- 웹 화면의 **`[조회 · 저장]`** 버튼은 내부적으로 GitHub API를 호출해 **GitHub Actions를 대신 실행**합니다.
- 남이 내 저장소 Actions를 함부로 돌리지 못하게 하려면 본인 확인용 **Personal Access Token**이 필요합니다.
- 토큰은 이 브라우저의 `localStorage`에만 저장되며 GitHub 저장소나 외부 서버로 올라가지 않습니다.

발급 순서:
1. `https://github.com/settings/personal-access-tokens/new` 접속
2. **Token name**: 자유 입력 (예: `webnovel-meta-hub`)
3. **Expiration**: 원하는 만료 기간 선택
4. **Repository access**: **Only select repositories** → **`webnovel-meta-hub`**만 선택
5. **Permissions → Repository permissions**:
   - **Actions**: `Read and write`
   - **Contents**: `Read-only`
6. **Generate token** 클릭 → 발급된 `github_pat_...` 값 복사 (창을 닫으면 다시 안 보입니다.)
7. `https://kangilc.github.io/webnovel-meta-hub/` 우측 상단 **`GitHub 연동 설정`** 클릭:
   - 저장소: `kangilc/webnovel-meta-hub`
   - 브랜치: `main`
   - GitHub Token: 방금 복사한 값 붙여넣기 → **저장**

#### 3) 사용 및 횟수 제한
- 검색창에 작품명이나 플랫폼 URL(네이버/카카오/리디)을 입력하고 **`조회 · 저장`**을 누르면 약 30~50초 뒤 결과가 `docs/data/`에 저장되고 Pages에 반영됩니다.
- **Public 저장소 기준 GitHub Actions 실행 시간은 무료·무제한**입니다. GitHub API 호출 한도는 토큰 인증 기준 **시간당 5,000회**(1회 조회당 약 10~15회 사용)입니다.
- 단, 짧은 시간에 수십 권을 연속으로 조회하면 네이버·카카오·리디 쪽에서 일시 차단할 수 있으므로 가끔 한 권씩 조회하는 용도로 권장합니다.

---

### 방법 B. 토큰 없이 GitHub Actions 탭에서 직접 실행

토큰을 발급하기 싫다면 웹에서는 결과 열람·복사·OPF 다운로드만 쓰고, 새 작품 조회는 GitHub에서 직접 실행할 수 있습니다.

1. GitHub 저장소 **Actions** 탭 → 왼쪽 **`Fetch Webnovel Metadata`** 클릭
2. 우측 **`Run workflow`** 클릭
3. `query`에 작품명 또는 URL 입력 (필요 시 `naver_url`, `ridi_url`, `kakao_url` 추가 입력) → **`Run workflow`** 실행
4. 완료 후 `https://kangilc.github.io/webnovel-meta-hub/` 새로고침

---

### 방법 C. 내 PC에서 로컬 서버 실행 (1~2초 즉시 조회)

GitHub Actions 대기(30~50초) 없이 바로 조회하고 싶을 때 사용합니다. **Node.js 18 이상**만 있으면 별도 npm 패키지 설치가 필요 없습니다.

```powershell
node "F:\[Project]\Git\webnovel-meta-hub\scripts\local-server.mjs"
```

1. 터미널에 아래 문구가 뜨면 **이미 서버가 정상 실행된 상태**입니다. (끝나지 않고 멈춘 것처럼 보이는 건 HTTP 요청을 기다리는 정상 동작입니다.)
   ```text
   webnovel-meta-hub local server: http://localhost:8787
   ```
2. 브라우저는 자동으로 열리지 않으므로 직접 **`http://localhost:8787`**에 접속합니다. 좌측 상단이 초록색 **`로컬 즉시 조회 모드`**로 표시됩니다.
3. 이 모드에서는 **`후보 검색`** 버튼과 **`조회 · 저장`**이 1~2초 만에 바로 동작하고, `편집 · 보강` 탭에서 **`수정 저장`** 시 로컬 JSON 파일에도 바로 반영됩니다.
4. 서버를 쓰는 동안 터미널 창은 닫지 말고 최소화해 두세요. 다 쓰면 터미널에서 **`Ctrl + C`**로 종료합니다.
5. `calibredb`나 `git push`를 실행할 때는 **새 터미널 창**을 열어 실행하세요.

로컬에서 조회해 쌓인 기록을 GitHub Pages에도 올리고 싶을 때:
```powershell
git -C "F:\[Project]\Git\webnovel-meta-hub" add docs/data/
git -C "F:\[Project]\Git\webnovel-meta-hub" commit -m "chore(data): update history"
git -C "F:\[Project]\Git\webnovel-meta-hub" push
```

---

### 방법 D. 터미널 CLI 단발 실행

웹 화면 없이 명령어 한 줄로 조회·저장·JSON 출력할 수 있습니다.

```powershell
# URL로 조회 + 저장 + 표지 다운로드
node "F:\[Project]\Git\webnovel-meta-hub\scripts\fetch-meta.mjs" --query "https://series.naver.com/novel/detail.series?productNo=14290981" --save --download-cover

# 카카오페이지 URL 조회 (네이버·리디 자동 교차 검증 포함)
node "F:\[Project]\Git\webnovel-meta-hub\scripts\fetch-meta.mjs" --query "https://page.kakao.com/content/48787313" --save --download-cover

# 플랫폼 ID/URL을 직접 고정해 조회
node "F:\[Project]\Git\webnovel-meta-hub\scripts\fetch-meta.mjs" --query "작품명" --naver-url "14290981" --ridi-url "777034313" --kakao-url "48787313" --save --download-cover

# 후보 목록만 검색 (저장 안 함)
node "F:\[Project]\Git\webnovel-meta-hub\scripts\fetch-meta.mjs" --query "작품명" --search-only
```

---

## 6. Calibre 연동 가이드

이 프로젝트는 **Calibre 사용자 정의 컬럼(`#custom`)을 사용하지 않으며**, 값이 없는 항목은 **빈값**으로 내보냅니다.

### 한 권씩 적용하기
1. 웹 화면에서 **`Calibre OPF`** 클릭 → `<작품명>.opf` 다운로드
2. **`표지 다운로드`** 클릭 → `<작품명>_cover.jpg` 다운로드
3. **`calibredb 명령어`** 클릭 후 PowerShell에서 `<책ID>`를 실제 번호로 바꿔 실행:
   ```powershell
   calibredb set_metadata <책ID> "다운로드경로\<작품명>.opf"
   calibredb set_metadata <책ID> -f cover:"다운로드경로\<작품명>_cover.jpg"
   ```
   - Windows 기본 경로: `C:\Program Files\Calibre2\calibredb.exe` (PATH에 등록돼 있으면 `calibredb`만으로 실행)
   - Calibre GUI가 실행 중이면 라이브러리 잠금 오류가 날 수 있습니다. Calibre를 닫고 실행하거나 `--with-library "<라이브러리경로>"` 옵션을 붙이세요.

### 여러 권 일괄 적용하기
1. 상단 **`전체 Calibre CSV`** 클릭 → `calibre_import.csv` 다운로드 (UTF-8 BOM)
2. Calibre의 **`Import list`** 플러그인으로 CSV를 불러와 컬럼(`title`, `authors`, `publisher`, `pubdate`, `rating`, `tags`, `identifiers`, `comments`, `cover`)을 매칭해 반영합니다.

### 기본 필드 매핑표

| Calibre 필드 | 들어가는 값 | 비고 |
| --- | --- | --- |
| `title` | 제목 | |
| `authors` | 작가 | |
| `publisher` | 출판사 | 없으면 빈값 |
| `pubdate` | 출판일 (`YYYY-MM-DD`) | 리디 출판일 → 네이버/카카오 1화 등록일 순 |
| `language` | `ko` | 고정 |
| `rating` | 평점 **0~10 정수** | Calibre 규격(반 별=1점). 예: 네이버 8.8 → `9`, 리디 3.6/5 → `7`. 없으면 생략 |
| `tags` | 태그/키워드 | 콤마 분리, `#` 제거 |
| `identifiers` | `naver:<id>`, `ridi:<id>`, `kakao:<id>` | 플랫폼별 ID 중복 관리용 |
| `comments` | 줄거리 + 연재화수·기간·이용등급·원본평점·평가·인물관계·비평·원본 URL (HTML) | 있는 항목만 포함 |

---

## 7. 출력 서식 규칙 (1~17번 고정)

웹 화면의 **`1~17번 서식 복사`** 버튼은 아래 규칙을 강제합니다.

- `#`, `##`, `###` 제목 기호와 `---` 구분선을 사용하지 않습니다.
- 번호 초기화 방지를 위해 **`**1. 제목.**`** ~ **`**17. 태그 또는 키워드.**`** 형식으로 번호까지 굵게 출력합니다.
- **7번(연재처 링크)**과 **16번(표지 정보)**의 모든 URL은 잘림 방지를 위해 코드 블록(`` ```text ``) 안에 전체 URL을 그대로 넣습니다.
- **17번(태그 또는 키워드)**은 `#` 없이 콤마(`,`)로 구분합니다.
- `없는 항목은 빈값으로 출력` 체크박스로 빈값 vs `미확인` 표기를 선택할 수 있습니다.

---

## 8. 폴더 구조

```text
webnovel-meta-hub/
├── .github/workflows/
│   ├── fetch.yml          # GitHub Actions: 메타데이터 조회 및 docs/data 커밋
│   └── pages.yml          # GitHub Pages: ./docs 자동 배포
├── docs/                  # GitHub Pages 배포 루트 (웹 화면 + 저장된 기록)
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   └── data/
│       ├── history.json   # 전체 검색 기록 요약 목록
│       ├── items/         # 작품별 전체 JSON (교차검증 정보·원문 포함)
│       └── covers/        # 내려받은 표지 이미지
├── scripts/
│   ├── fetch-meta.mjs     # 핵심 파서 (네이버·카카오·리디, CLI 겸용)
│   └── local-server.mjs   # 내 PC 로컬 즉시 조회 서버 (localhost:8787)
└── README.md
```

---

## 9. 코드 수정 및 재배포

플랫폼 HTML/API 구조가 바뀌거나 UI를 고친 뒤 아래 3줄만 실행하면 GitHub Pages와 GitHub Actions에 모두 자동 반영됩니다.

```powershell
git -C "F:\[Project]\Git\webnovel-meta-hub" add .
git -C "F:\[Project]\Git\webnovel-meta-hub" commit -m "fix: update parser"
git -C "F:\[Project]\Git\webnovel-meta-hub" push
```

---

## 10. 자주 겪는 상황 / 문제 해결

- **`Deploy GitHub Pages`의 `Setup Pages` 단계 실패**
  → 저장소 **Settings → Pages → Source**가 `GitHub Actions`로 설정돼 있는지 확인하고 **Re-run all jobs** 실행.
- **Actions 로그에 `Node.js 20 is deprecated` 노란 경고 표시**
  → 오류가 아닌 단순 안내입니다. GitHub이 자동으로 Node 24에서 실행하므로 배포는 정상 완료됩니다.
- **로컬 서버 실행 후 터미널이 멈춘 것처럼 보임**
  → `http://localhost:8787` 문구가 떴다면 정상 대기 중입니다. 브라우저로 직접 접속하고, 끌 때만 `Ctrl + C`를 누르세요.
- **노란색 `중복 기록 감지` 박스 표시**
  → 이미 같은 플랫폼 ID나 제목이 `history.json`에 있다는 정상 알림입니다. 같은 작품을 재조회할 때도 표시됩니다.
- **웹에서 수정한 `인물 관계 / 비평`은 어디에 저장되나?**
  → GitHub Pages 모드에서는 브라우저 `localStorage`에 저장됩니다(기기 변경 전 상단 **`기록 백업 JSON`** / **`기록 복원`** 활용). 로컬 서버 모드에서는 `docs/data/items/*.json`과 `history.json`에도 바로 저장됩니다.
- **저장소 용량 참고**
  → 표지 이미지 1장당 약 0.5~1MB 수준입니다. 1,000권을 저장해도 약 500MB~1GB 정도로 개인 용도에는 넉넉합니다.
