# 모두의 교안 편집기 (modu_lesson_editor)

HTML로 만든 교안을 **코드 없이** 브라우저에서 바로 고치고, `.html` 파일로 받거나 **GitHub 저장소에 바로 커밋**하는 편집기입니다.
창순기획 HTML 교안 형식(사이드바 메뉴 · MODULE 배너 · STAGE 카드 · 페이저)에 맞춰 섹션 번호를 자동으로 정리합니다.

ⓒ 2026. 창순기획 Co. All rights reserved.

---

## 1. 기능

| 구분 | 기능 |
|---|---|
| 열기 | 내 기기 파일, GitHub 저장소(파일 목록), 웹 주소(GitHub Pages 등), HTML 붙여넣기, 새 교안, 사용법 예제 |
| 글 고치기 | 글자를 누르면 바로 편집(휴대폰: 한 번 눌러 고르고 한 번 더) · 굵게/기울임/밑줄/취소선/글자색/형광펜/글자 크기/링크/서식 지우기 |
| 블록 | 문단·제목·목록·인용·알림 상자·표·카드 2칸·접기 상자·구분선·이미지·유튜브·링크 버튼·HTML 코드 추가, 위/아래 이동·복제·삭제·형식 바꾸기·정렬 |
| 표 | 행·열 추가/삭제 |
| 섹션(구조 탭) | 섹션 이동·복제·삭제 시 **사이드바 메뉴, STAGE 카드, 섹션 id(s1…), MODULE 번호, 진행률 "1 / N 단계", 본문 #s링크**를 함께 정리 |
| 속성 탭 | 링크·이미지(대체 글·너비·교체)·유튜브 주소, 글자색/배경색/크기, style 직접 쓰기, 모든 속성 편집 |
| 색상 탭 | CSS 색 변수(`--accent: #2f8a5b` 등)를 라이트·다크 묶음별로 한 번에 변경 |
| 찾기 탭 | 찾기 · 하나씩/모두 바꾸기(태그·스크립트 안 글자는 제외) |
| 문서 탭 | 제목·설명·언어, 파일 크기·이미지 현황, 전체 소스 편집, 원본으로 되돌리기, 원본 파일 받기 |
| 미리보기 | 교안 스크립트가 실제로 실행되는 화면(PC·태블릿·휴대폰 너비) |
| 저장 | 파일 받기(Ctrl+S), GitHub 커밋(충돌 감지 → 덮어쓰기 확인), 이 기기 자동 임시저장 + 최근 작업 |
| 기타 | 되돌리기/다시 하기(최대 80단계), 이미지 끌어다 놓기·붙여넣기(자동 압축), 라이트/다크, 휴대폰 하단 시트 |

## 2. 저장 구조 — DB를 쓰지 않는 이유

교안은 **HTML 파일 하나**가 곧 데이터이고, 이미 GitHub(Pages)에 올려 쓰는 흐름이므로 별도 DB(GAS·Firebase)를 두지 않았습니다.

| 저장 위치 | 내용 | 비고 |
|---|---|---|
| GitHub 저장소 | 교안 `.html` 원본 | 커밋 = 버전 기록. Pages 교안이 바로 바뀜 |
| 내 기기 파일 | 받은 `.html` | 서버 불필요 |
| 브라우저 IndexedDB `modu-lesson-editor` | `drafts`(고치는 중인 교안), `originals`(처음 연 원본) | 이 브라우저에만 저장, 최근 30개 유지 |
| localStorage | `mle-theme`(앱 테마), `mle-view`(보기 설정), `mle-gh-cfg`(최근 저장소 이름) | 토큰은 '기억하기'를 고른 경우에만 |
| sessionStorage | `mle-gh-token`(GitHub 토큰, 기본) | 탭을 닫으면 지워짐 |

> 여러 교사가 같은 교안을 함께 고치거나, 승인·이력 관리가 필요해지면 그때 Firebase(실시간 공동 편집) 또는 GAS(시트 기록)를 붙이는 것이 맞습니다.

## 3. 파일 구조

```
modu_lesson_editor/
├─ index.html                # 화면(처음 화면 + 편집 화면), 아이콘
├─ css/editor.css            # 초록·베이지 라이트/다크 디자인, 휴대폰 하단 시트
├─ js/
│  ├─ util.js                # 공통 도구(안전한 요소 생성, 모달, 알림, 검증, 이미지 압축)
│  ├─ store.js               # IndexedDB 임시저장·원본 보관
│  ├─ engine.js              # 핵심: 교안 스크립트 잠금 ↔ 복원, 내보내기, 미리보기, 색 변수
│  ├─ history.js             # 되돌리기/다시 하기
│  ├─ canvas.js              # 편집 화면(iframe) 선택·글 편집·블록·표·찾기
│  ├─ structure.js           # 섹션 이동·복제·삭제 + 번호 자동 정리
│  ├─ github.js              # GitHub REST API(목록·열기·저장·충돌)
│  ├─ dialogs.js             # 대화상자(블록·이미지·유튜브·링크·소스·GitHub)
│  ├─ panels.js              # 오른쪽 패널(구조·속성·색상·찾기·문서)
│  └─ app.js                 # 화면 흐름, 버튼 연결, 자동 저장
└─ samples/sample-lesson.html  # 창순기획 형식 연습용 예제
```

## 4. 배포 방법 (GitHub Pages)

1. GitHub에서 새 저장소 만들기 (예: `modu_lesson_editor`, Public).
2. 이 폴더의 파일을 **폴더 구조 그대로** 업로드 → Commit.
3. 저장소 **Settings → Pages → Build and deployment**
   - Source: **Deploy from a branch**
   - Branch: **main**, 폴더: **/(root)** → Save
4. 1~2분 뒤 `https://아이디.github.io/modu_lesson_editor/` 로 접속.

> 파일을 더블클릭(file://)으로 열어도 편집·파일 받기는 되지만, 예제 열기·웹 주소 열기는 브라우저 보안 때문에 막힐 수 있습니다. Pages 주소로 쓰세요.

## 5. GitHub 저장용 토큰 만들기 (Fine-grained 권장)

1. GitHub → 오른쪽 위 프로필 → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
2. Expiration: 학기 단위 등 적당한 기한
3. Repository access: **Only select repositories** → 교안이 있는 저장소만 선택
4. Permissions → Repository permissions → **Contents: Read and write**
5. 만든 토큰(`github_pat_…`)을 편집기의 [GitHub 저장] 창 → [토큰] 칸에 붙여넣기

- 기본은 **이 탭에만** 보관되고, 탭을 닫으면 지워집니다. 개인 기기에서만 '이 기기에 기억하기'를 켜세요.
- 공개 저장소는 토큰 없이도 **열기**는 됩니다(시간당 요청 수 제한). **저장**에는 토큰이 필요합니다.

## 6. 보안 설계

- **교안 스크립트는 편집 화면에서 실행되지 않습니다.** `<script>`는 실행 불가 type으로, `onclick` 등은 `data-ce-attr-*`로 잠그고, 편집 화면 문서에 `script-src 'none'` CSP를 한 번 더 겁니다. 저장할 때 원래대로 되돌립니다.
- 다른 출처 iframe(유튜브 등)은 편집 화면에서 sandbox로 격리, 저장 파일에는 원래 속성만 남깁니다.
- 미리보기는 **다른 출처 sandbox**(allow-same-origin 없음)에서 실행되어 편집기의 저장소·토큰에 접근할 수 없습니다.
- 링크·이미지 주소의 `javascript:`·`data:`(이미지 제외) 차단, style의 `expression()`·`javascript:` 차단.
- 편집기 화면의 글자는 모두 `textContent`로 넣습니다(innerHTML 미사용).
- 토큰은 `api.github.com` 요청에만 쓰이며, 저장 대상·브랜치·경로 형식을 검사한 뒤 보냅니다.
- 저장 충돌(다른 곳에서 먼저 수정): 확인을 받은 뒤에만 덮어쓰며, 이전 내용은 GitHub 커밋 기록에 남습니다.

## 7. 알아 둘 점(제한 사항)

- 내 기기 파일로 연 교안의 **상대 경로 이미지·CSS**(같은 폴더의 `img/a.png` 등)는 편집 화면에 보이지 않을 수 있습니다. 저장 결과에는 영향이 없습니다. GitHub로 열면 같은 저장소의 이미지는 보입니다(공개 저장소 기준).
- 저장 파일은 항상 **UTF-8**로 씁니다(EUC-KR 문서는 문자 집합 표기를 UTF-8로 바꿉니다).
- 저장 시 HTML은 브라우저 표준 형식으로 다시 쓰여 **들여쓰기·속성 따옴표 모양**이 조금 달라질 수 있습니다(내용·동작은 같음).
- `<html lang>`·테마 같은 문서 맨 바깥 속성 변경은 되돌리기 기록에 포함되지 않습니다.
- 편집 화면에서는 숨은 섹션이 모두 펼쳐져 보입니다([구조] 탭에서 끌 수 있음). 실제 동작은 [미리보기]에서 확인하세요.
- 유튜브 영상은 미리보기 환경에 따라 재생이 제한될 수 있습니다(배포된 교안에서는 정상).
