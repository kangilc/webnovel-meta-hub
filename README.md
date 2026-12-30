# webnovel-meta-hub

웹소설의 실제 메타데이터를 **네이버 시리즈 · 카카오페이지 · 리디북스**에서 직접 조회·교차 검증하고, **검색 기록 저장 · 1~17번 고정 서식 복사 · Calibre 메타데이터 내보내기**까지 한 번에 처리하는 도구다.

배포 주소: `https://kangilc.github.io/webnovel-meta-hub/`

---

## 1. 목적 및 배경

이 도구는 아래 4가지 문제를 해결하기 위해 만들었다.

1. **AI 검색 요약의 가짜 ID(환각) 방지**
   - 검색 요약을 거치면 실제로는 존재하지 않는 상품번호(예: HTTP 400 응답 번호)나 다른 작품 정보가 섞이기 쉽다.
   - 서버 또는 로컬 PC가 실제 플랫폼 페이지·API를 직접 HTTP 호출해 파싱한 값만 출력한다. 확인되지 않은 항목은 추측하지 않고 **빈값**으로 둔다.

2. **GitHub Pages 단독 호스팅의 CORS 제약 해결**
   - GitHub Pages는 정적 파일(HTML/CSS/JS)만 서빙하므로, 브라우저 JS에서 `series.naver.com`, `page.kakao.com`, `ridibooks.com`을 직접 호출하면 **CORS** 정책에 차단된다.
   - 별도 외부 호스팅(Vercel, Cloudflare 등) 없이 **GitHub 단독**으로 운영하기 위해, **GitHub Actions**가 Node.js로 대신 조회해 `docs/data/`에 커밋하고 **GitHub Pages**가 화면을 제공하는 구조를 택했다.
   - 로컬 PC에서는 `local-server.mjs`를 실행해 Actions 대기 없이 **1~2초 내 즉시 조회**도 가능하다.

3. **검색 기록 영구 저장 및 중복 방지**
   - 조회 결과를 `docs/data/history.json`, `docs/data/items/<key>.json`, `docs/data/covers/<key>.<ext>`에 저장해 PC·모바일에서 동일한 기록을 본다.
   - 기존 기록의 작품 ID나 제목과 겹치면 **중복 경고**를 자동으로 표시한다.

4. **반복 서식 정리 및 Calibre 연동 자동화**
   - 1~17번 고정 서식(`#`/`---` 미사용, URL 코드 블록 고정, 콤마 태그)을 수작업 없이 복사한다.
   - **Calibre**용 표준 `metadata.opf`, `cover.jpg`, `calibre_import.csv`를 즉시 생성한다. (사용자 정의 컬럼 미사용, 없는 항목은 빈값)

---

## 2. 동작 구조

동일한 웹 화면(`docs/`)과 파서(`scripts/fetch-meta.mjs`)를 사용하되, 실행 환경에 따라 두 가지 모드로 자동 전환된다.

```text
[모드 A: GitHub Pages + GitHub Actions]  (외부·모바일 접속)
  브라우저(GitHub Pages)
    → [조회 · 저장] 클릭 (PAT 토큰 사용)
    → GitHub Actions (fetch.yml) 실행
    → Node.js가 scripts/fetch-meta.mjs로 네이버·카카오·리디 직접 조회
    → docs/data/에 JSON + 표지 커밋·푸시
    → GitHub Pages(pages.yml) 자동 재배포 (약 30~50초)

[모드 B: 로컬 즉시 조회 서버]  (내 PC 빠른 조회)
  터미널에서 node scripts/local-server.mjs 실행
    → http://localhost:8787 접속 ('로컬 즉시 조회 모드' 자동 전환)
    → 브라우저가 로컬 서버(/api/fetch, /api/search) 호출
    → 1~2초 내 조회·저장·OPF/표지 다운로드
    → 필요 시 git add / commit / push로 GitHub Pages 반영
```

---

## 3. 기술 스택 및 구현 기반

외부 빌드 도구나 유료 서버 없이 유지보수를 단순화하기 위해 **무의존성(npm 패키지 0개)**으로 구성했다.

### 백엔드 / 수집 스크립트 (`scripts/`)
- **Node.js 18+ (Actions: Node 22)** — `package.json`, `node_modules` 없이 내장 API만 사용한다.
  - `fetch` + `AbortController`: 외부 플랫폼 HTTP 요청 및 타임아웃(15초) 제어
  - `node:http`: `local-server.mjs` 정적 파일 서빙 및 `/api/*` 로컬 프록시 서버
  - `node:fs`, `node:path`: JSON 기록 및 표지 이미지 파일 입출력
  - `node:crypto`: 플랫폼 ID 부재 시 SHA-1 기반 고유 키 생성
- **`.mjs` 확장자 (ES Modules JavaScript)**: `package.json`의 `"type": "module"` 설정 없이도 파일명만으로 `import` / `export`와 최상위 `await`를 쓰기 위해 사용했다. (`.js`는 기본/설정 의존, `.cjs`는 구형 `require` 전용)

### 프론트엔드 (`docs/`)
- **Vanilla HTML5 / CSS3 / JavaScript (ES Modules)**: 프레임워크(React, Next.js 등)와 빌드 단계(Webpack, Vite)가 없어 수정 후 `git push`만으로 즉시 배포된다.
- **Web API**:
  - `localStorage`: GitHub 토큰, 편집/보강 내용, 복원된 로컬 기록 저장
  - `Clipboard API`: 1~17번 고정 서식 및 `calibredb` 명령어 원클릭 복사
  - `Blob` / `URL.createObjectURL`: `metadata.opf`, `calibre_import.csv`, 백업 JSON, 저장된 표지 다운로드
  - `File.text()`: JSON 백업 복원

### 인프라 / CI·CD / 저장소
- **GitHub Pages** (`actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4`): `./docs` 폴더 정적 웹 무료 호스팅 및 자동 배포
- **GitHub Actions** (`workflow_dispatch`, `actions/checkout@v4`, `actions/setup-node@v4`): 서버리스 백엔드 대신 원격에서 파서를 실행하는 러너
- **GitHub REST API (`v2022-11-28`)**: 웹 UI에서 Fine-grained PAT로 `fetch.yml` 실행 요청(`dispatches`) 및 상태 폴링(`runs`)
- **파일 기반 DB**: 별도 DB 없이 `docs/data/history.json`, `docs/data/items/<key>.json`, `docs/data/covers/`를 Git 커밋으로 버전 관리 및 기기 간 동기화

### 데이터 파싱 · 검증 기법
- **네이버 시리즈**: 검색/상세 HTML 정규식 파싱 + HTML 엔티티 디코딩 + `volumeList.series` JSON API(ASC/DESC 1페이지로 1화·최신화 날짜, 무료 화수 확보)
- **카카오페이지**: `bff-page.kakao.com` 공개 게이트웨이 JSON API(`v2/search/series`, `v1/content/overview`, `v1/content/about`) 호출 시 `Origin`/`Referer` 헤더 지정 + `page-images.kakaoentcdn.com` 표지 CDN 조회
- **리디북스**: `search-api.ridibooks.com` JSON API + 상세 HTML 메타 태그(`og:title`, `og:image`, `pubdate`) 병행 파싱 (숫자 `b_id` 직접 검색 미지원 대응: 상세 HTML의 `og:title` 확보 후 재검색)
- **교차 검증 · 중복 감지**: 공백·특수문자 제거 정규화 비교로 제목·작가 일치 확인 및 `history.json` 내 동일 ID/제목 탐지
- **표지 확장자 판별**: HTTP `Content-Type` 헤더와 파일 매직 바이트(JPEG/PNG/WEBP 시그니처) 동시 검사

### 출력 / Calibre 표준 포맷
- **OPF 2.0 XML (`application/oebps-package+xml`)**: Dublin Core(`dc:title`, `dc:creator`, `dc:publisher`, `dc:date`, `dc:language`, `dc:description`, `dc:subject`, `dc:identifier`) + `calibre:rating`(0~10 정수) 표준 태그만 생성 (`calibre:user_metadata` 미사용, XML 특수문자 이스케이프 적용)
- **CSV (UTF-8 BOM `\uFEFF` + RFC 4180 이스케이프)**: Excel/Calibre 한글 및 콤마·줄바꿈 깨짐 방지
- **Calibre CLI (`calibredb set_metadata`)**: 생성된 `.opf`와 표지 이미지를 라이브러리 책 ID에 직접 반영

---

## 4. 지원 플랫폼 및 교차 검증 규칙

| 플랫폼 | 조회 방식 | 비로그인 조회 가능 범위 |
| --- | --- | --- |
| **네이버 시리즈** (`series.naver.com`) | 검색 HTML + 상세 HTML + `volumeList.series` JSON | 제목, 작가, 출판사, 장르, 평점, 열람/다운로드수, 댓글수, 이용 등급, 연재상태, 총 화수, 무료 화수, 1화·최신화 날짜, 줄거리 원문, 표지 원본 URL |
| **카카오페이지** (`page.kakao.com`) | `bff-page.kakao.com` 공개 게이트웨이 API | 일반·15세 작품: 제목, 작가, 출판사, 장르, 평점, 평가수, 조회수, 댓글수, 이용 등급, 완결 여부, 총 화수, 무료 화수, 연재 시작·최종일, 키워드 태그, 줄거리, 표지 URL |
| **리디북스** (`ridibooks.com`) | `search-api.ridibooks.com` + 상세 HTML | 제목, 작가, 출판사, 장르, 평점, 평가수, 리뷰수, 권/화수, 완결 여부, 이용 등급, 출판일, 태그, 줄거리, 표지 URL |

- **문피아(`munpia.com`) 제외 사유**: 상세 페이지가 빈 SPA 껍데기만 반환해 단순 HTTP 요청으로 본문 메타데이터를 읽을 수 없다. 추측 파싱과 헤드리스 브라우저 의존을 피하기 위해 제외했다.
- **카카오페이지 로그인 제한 처리**: 19세 성인인증 등 인증이 필요한 응답(`401/403` 또는 인증 요구)은 우회·추측하지 않고 **`로그인/성인인증 필요` 배지 + 빈값**으로 처리한다. 보안상 플랫폼 쿠키는 저장소나 브라우저에 저장하지 않는다.
- **3개 플랫폼 자동 교차 검증**: 어느 플랫폼 URL 하나만 입력해도 확보한 `제목 + 작가`로 나머지 2곳을 자동 검색해 일치하는 평점·평가·태그·링크·식별자를 병합한다. 불일치 의심 시 **`불일치 주의`** 배지를 띄운다.
- **수동 보강 항목**: 상세 줄거리 보강, **14. 주요 등장 인물 관계**, **15. 주요 비평**은 플랫폼 API에 정리되지 않으므로 웹 화면의 **`편집 · 보강`** 탭에서 직접 입력한다.

---

## 5. 구동 방법

### 방법 A. GitHub Pages 웹 화면에서 조회 (PC·모바일 공통)

#### 1) 최초 1회 저장소 설정
1. **Settings → Pages → Build and deployment → Source**를 **`GitHub Actions`**로 지정한다. (미설정 시 `Deploy GitHub Pages`의 `Setup Pages` 단계 실패)
2. **Settings → Actions → General → Workflow permissions**를 **`Read and write permissions`**로 변경 후 **Save**한다. (Actions가 `docs/data/`에 커밋하기 위한 쓰기 권한)

#### 2) 토큰(PAT) 발급 및 입력
- 웹 화면의 **`[조회 · 저장]`** 버튼은 GitHub API를 통해 Actions를 실행하므로 본인 확인용 **Personal Access Token**이 필요하다.
- 토큰은 브라우저 `localStorage`에만 저장되며 저장소나 외부 서버로 전송되지 않는다.

발급 순서:
1. `https://github.com/settings/personal-access-tokens/new` 접속
2. **Token name**: 자유 입력 (예: `webnovel-meta-hub`)
3. **Expiration**: 만료 기간 선택
4. **Repository access**: **Only select repositories** → **`webnovel-meta-hub`** 선택
5. **Permissions → Repository permissions**:
   - **Actions**: `Read and write`
   - **Contents**: `Read-only`
6. **Generate token** 클릭 후 발급된 `github_pat_...` 값 복사 (창을 닫으면 재조회 불가)
7. `https://kangilc.github.io/webnovel-meta-hub/` 우측 상단 **`GitHub 연동 설정`**에 입력 후 저장:
   - 저장소: `kangilc/webnovel-meta-hub`
   - 브랜치: `main`
   - GitHub Token: 복사한 토큰 값

#### 3) 사용 및 호출 한도
- 작품명 또는 플랫폼 URL 입력 후 **`조회 · 저장`**을 누르면 약 30~50초 뒤 `docs/data/`에 저장되고 Pages에 반영된다.
- **Public 저장소 기준 GitHub Actions 실행 시간은 무료·무제한**이다. GitHub API 호출 한도는 토큰 인증 기준 **시간당 5,000회**(1회 조회당 약 10~15회 소모)다.
- 단시간 연속 조회 시 네이버·카카오·리디 측에서 일시 차단될 수 있다.

---

### 방법 B. 토큰 없이 GitHub Actions 수동 실행

1. 저장소 **Actions** 탭 → 왼쪽 **`Fetch Webnovel Metadata`** 선택
2. 우측 **`Run workflow`** 클릭
3. `query`에 작품명 또는 URL 입력 (필요 시 `naver_url`, `ridi_url`, `kakao_url` 병행 입력) 후 실행
4. 완료 후 `https://kangilc.github.io/webnovel-meta-hub/` 새로고침

---

### 방법 C. 로컬 즉시 조회 서버 실행 (1~2초)

Node.js 18 이상 환경에서 별도 설치 없이 바로 실행된다.

```powershell
node "F:\[Project]\Git\webnovel-meta-hub\scripts\local-server.mjs"
```

1. 터미널에 아래 문구가 뜨면 정상 실행 상태다. (요청 대기 중인 상주 프로세스이므로 종료되지 않는다.)
   ```text
   webnovel-meta-hub local server: http://localhost:8787
   ```
2. 브라우저는 자동 실행되지 않으므로 **`http://localhost:8787`**로 직접 접속한다. 좌측 상단에 **`로컬 즉시 조회 모드`**가 표시된다.
3. **`후보 검색`**과 **`조회 · 저장`**이 1~2초 내 동작하며, `편집 · 보강` 수정 저장 시 로컬 JSON에도 즉시 반영된다.
4. 종료는 터미널에서 **`Ctrl + C`**. `calibredb`나 `git push`는 새 터미널 창에서 실행한다.

로컬 기록을 GitHub Pages에 반영할 때:
```powershell
git -C "F:\[Project]\Git\webnovel-meta-hub" add docs/data/
git -C "F:\[Project]\Git\webnovel-meta-hub" commit -m "chore(data): update history"
git -C "F:\[Project]\Git\webnovel-meta-hub" push
```

---

### 방법 D. 터미널 CLI 단발 실행

```powershell
# URL 조회 + 저장 + 표지 다운로드
node "F:\[Project]\Git\webnovel-meta-hub\scripts\fetch-meta.mjs" --query "https://series.naver.com/novel/detail.series?productNo=14290981" --save --download-cover

# 카카오페이지 URL 조회 (네이버·리디 자동 교차 검증 포함)
node "F:\[Project]\Git\webnovel-meta-hub\scripts\fetch-meta.mjs" --query "https://page.kakao.com/content/48787313" --save --download-cover

# 플랫폼 ID/URL 직접 고정 조회
node "F:\[Project]\Git\webnovel-meta-hub\scripts\fetch-meta.mjs" --query "작품명" --naver-url "14290981" --ridi-url "777034313" --kakao-url "48787313" --save --download-cover

# 후보 목록만 검색 (미저장)
node "F:\[Project]\Git\webnovel-meta-hub\scripts\fetch-meta.mjs" --query "작품명" --search-only
```

---

## 6. Calibre 연동 가이드

**Calibre 사용자 정의 컬럼(`#custom`)은 사용하지 않으며**, 없는 항목은 **빈값**으로 출력한다.

### 단건 적용
1. 웹 화면에서 **`Calibre OPF`** 클릭 → `<작품명>.opf` 다운로드
2. **`표지 다운로드`** 클릭 → `<작품명>_cover.jpg` 다운로드
3. **`calibredb 명령어`** 복사 후 PowerShell에서 `<책ID>`를 실제 번호로 치환해 실행:
   ```powershell
   calibredb set_metadata <책ID> "다운로드경로\<작품명>.opf"
   calibredb set_metadata <책ID> -f cover:"다운로드경로\<작품명>_cover.jpg"
   ```
   - Windows 기본 경로: `C:\Program Files\Calibre2\calibredb.exe` (PATH 등록 시 `calibredb`로 즉시 실행)
   - Calibre GUI 실행 중에는 라이브러리 잠금 오류가 날 수 있다. GUI를 닫거나 `--with-library "<라이브러리경로>"` 옵션을 지정한다.

### 일괄 적용
1. 상단 **`전체 Calibre CSV`** 클릭 → `calibre_import.csv` 다운로드 (UTF-8 BOM)
2. Calibre **`Import list`** 플러그인으로 CSV 로드 및 컬럼(`title`, `authors`, `publisher`, `pubdate`, `rating`, `tags`, `identifiers`, `comments`, `cover`) 매칭 후 반영

### 기본 필드 매핑표

| Calibre 필드 | 매핑 값 | 비고 |
| --- | --- | --- |
| `title` | 제목 | |
| `authors` | 작가 | |
| `publisher` | 출판사 | 없으면 빈값 |
| `pubdate` | 출판일 (`YYYY-MM-DD`) | 리디 출판일 → 네이버/카카오 1화 등록일 순 |
| `language` | `ko` | 고정 |
| `rating` | 평점 **0~10 정수** | Calibre 규격(반 별=1점). 예: 네이버 8.8 → `9`, 리디 3.6/5 → `7`. 없으면 생략 |
| `tags` | 태그/키워드 | 콤마 분리, `#` 제거 |
| `identifiers` | `naver:<id>`, `ridi:<id>`, `kakao:<id>` | 플랫폼별 ID 중복 관리용 |
| `comments` | 줄거리 + 연재화수·기간·이용등급·원본평점·평가·인물관계·비평·원본 URL (HTML) | 값이 있는 항목만 포함 |

---

## 7. 출력 서식 규칙 (1~17번 고정)

**`1~17번 서식 복사`** 버튼은 아래 규칙을 강제한다.

- `#`, `##`, `###` 제목 기호와 `---` 구분선 미사용
- 번호 초기화 방지를 위해 **`**1. 제목.**`** ~ **`**17. 태그 또는 키워드.**`** 형식으로 번호까지 굵게 표기
- **7번(연재처 링크)**과 **16번(표지 정보)**의 모든 URL은 잘림 방지를 위해 코드 블록(`` ```text ``) 내부에 전체 경로 그대로 출력
- **17번(태그 또는 키워드)**은 `#` 없이 콤마(`,`)로 구분
- `없는 항목은 빈값으로 출력` 체크박스로 빈값 / `미확인` 전환 가능

---

## 8. 폴더 구조

```text
webnovel-meta-hub/
├── .github/workflows/
│   ├── fetch.yml          # GitHub Actions: 메타데이터 조회 및 docs/data 커밋
│   └── pages.yml          # GitHub Pages: ./docs 자동 배포
├── docs/                  # GitHub Pages 배포 루트 (웹 화면 + 저장 데이터)
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   └── data/
│       ├── history.json   # 전체 검색 기록 요약 목록
│       ├── items/         # 작품별 전체 JSON (교차검증 정보·원문 포함)
│       └── covers/        # 저장된 표지 이미지
├── scripts/
│   ├── fetch-meta.mjs     # 핵심 파서 (네이버·카카오·리디, CLI 겸용)
│   └── local-server.mjs   # 로컬 즉시 조회 서버 (localhost:8787)
└── README.md
```

---

## 9. 수정 및 재배포

파서나 UI 수정 후 아래 명령으로 GitHub Pages와 Actions에 자동 반영한다.

```powershell
git -C "F:\[Project]\Git\webnovel-meta-hub" add .
git -C "F:\[Project]\Git\webnovel-meta-hub" commit -m "fix: update parser"
git -C "F:\[Project]\Git\webnovel-meta-hub" push
```

---

## 10. 문제 해결 / 참고

- **`Deploy GitHub Pages`의 `Setup Pages` 실패**: **Settings → Pages → Source**가 `GitHub Actions`인지 확인 후 **Re-run all jobs** 실행.
- **Actions 로그의 `Node.js 20 is deprecated` 경고**: 오류가 아닌 안내다. GitHub이 자동으로 Node 24에서 실행해 배포된다.
- **로컬 서버 실행 후 멈춘 것처럼 보임**: `http://localhost:8787` 출력 시 정상 대기 상태다. 브라우저로 접속하고 종료 시 `Ctrl + C` 입력.
- **노란색 `중복 기록 감지` 박스**: 동일 플랫폼 ID나 제목이 `history.json`에 이미 존재한다는 정상 알림이다. 재조회 시에도 표시된다.
- **`인물 관계 / 비평` 편집본 저장 위치**: GitHub Pages 모드는 브라우저 `localStorage`(기기 변경 시 **`기록 백업 JSON`** / **`기록 복원`** 사용), 로컬 서버 모드는 `docs/data/items/*.json`과 `history.json`에도 저장된다.
- **저장소 용량**: 표지 1장당 약 0.5~1MB. 1,000권 기준 약 500MB~1GB 수준이다.
