# webnovel-meta-hub

웹소설 메타데이터 조회·교차검증·검색 기록 저장·Calibre 내보내기를 **GitHub(Pages + Actions)**만으로 운영하는 도구입니다.

## 주요 기능

1. **실제 페이지 직접 파싱 (환각 ID 차단)**
   - **네이버 시리즈 (`series.naver.com`)**: 검색, 상세 HTML, `volumeList.series` JSON 직접 조회 (`productNo`, 제목, 작가, 출판사, 장르, 평점, 열람수, 댓글 수, 이용 등급, 연재상태, 총 화수, 무료 화수, 1화·최신화 정확한 날짜, 줄거리 원문, 표지 원본 URL)
   - **리디북스 (`ridibooks.com`)**: `search-api.ridibooks.com` + 상세 페이지 조회 (`b_id`, 제목, 작가, 출판사, 장르, 평점, 평가수, 리뷰수, 권/화수, 완결 여부, 이용 등급, 출판일, 태그, 줄거리, 표지 URL)
   - **카카오페이지 (`page.kakao.com`)**: `bff-page.kakao.com` 공개 게이트웨이 조회 (`seriesId`, 제목, 작가, 출판사, 장르, 평점, 평가수, 조회수, 댓글 수, 이용 등급, 완결 여부, 총 화수, 무료 화수, 연재 시작·최종일, 키워드 태그, 줄거리, 표지 URL). 비로그인 조회 제한(로그인/성인인증 필요) 응답 시 추측하지 않고 `로그인/성인인증 필요` 배지 및 빈값으로 처리.
   - 교차 검증(제목·작가·출판사 일치 여부) 및 이전 검색 기록과의 ID 중복 자동 경고
   - 확인되지 않는 값은 **빈값(`""`)**으로 처리

2. **1~17번 고정 서식 원클릭 복사**
   - `**1. 제목.**` ~ `**17. 태그 또는 키워드.**` 형식 고정 (`#`/`---` 미사용)
   - 7번(연재처 링크), 16번(표지 URL) 전체 URL 코드 블록 고정
   - 17번 콤마 구분 태그

3. **Calibre 연동 (사용자 정의 컬럼 미사용)**
   - `metadata.opf` 다운로드: 표준 Dublin Core(`dc:title`, `dc:creator`, `dc:publisher`, `dc:date`, `dc:language`, `dc:description`, `dc:subject`, `dc:identifier`) + `calibre:rating` (0~10 정수)만 사용. 없는 항목은 빈값으로 기록.
   - `cover.jpg` 다운로드 (`docs/data/covers/` 저장본 또는 로컬 프록시)
   - `calibre_import.csv` 일괄 내보내기 (UTF-8 BOM, 기본 컬럼만 사용)
   - `calibredb set_metadata <책ID> "<파일명>.opf"` 명령어 복사

4. **검색 기록 저장 및 동기화**
   - GitHub Actions 실행 시 `docs/data/history.json` 및 `docs/data/items/<key>.json`에 자동 커밋 (PC·모바일 자동 동기화)
   - 웹에서 수정한 내용(인물 관계, 비평 등)은 브라우저 `localStorage` 저장 + JSON 백업/복원 지원

## 배포 방법 (GitHub 단독)

1. GitHub에 `webnovel-meta-hub` 저장소 생성 후 이 폴더 내용 푸시:
   ```bash
   git init
   git add .
   git commit -m "feat: initial webnovel-meta-hub"
   git branch -M main
   git remote add origin https://github.com/<본인ID>/webnovel-meta-hub.git
   git push -u origin main
   ```
2. GitHub 저장소 **Settings → Pages → Build and deployment → Source: `GitHub Actions`** 선택.
3. 저장소 **Settings → Actions → General → Workflow permissions: `Read and write permissions`** 선택.
4. `https://<본인ID>.github.io/webnovel-meta-hub/` 접속.
5. 웹 화면 우측 상단 **GitHub 연동 설정**에 `owner/repo`와 Fine-grained Personal Access Token(`Actions: Read and write`, `Contents: Read`)을 입력하면 웹에서 바로 조회를 실행할 수 있습니다. (토큰 없이도 GitHub **Actions → Fetch Webnovel Metadata → Run workflow**로 실행 가능)

## 로컬 즉시 조회 실행 (1~2초)

Node.js 18+ 만 있으면 별도 패키지 설치 없이 바로 실행됩니다.

```bash
node scripts/local-server.mjs
```

브라우저에서 `http://localhost:8787`을 열면 자동으로 **로컬 즉시 조회 모드**로 전환됩니다.

## CLI 직접 실행 예시

```bash
node scripts/fetch-meta.mjs --query "https://page.kakao.com/content/48787313" --save --download-cover
```
