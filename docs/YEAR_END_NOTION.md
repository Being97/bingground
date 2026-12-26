# 가족 연말 결산 · Notion 연결 가이드

페이지 주소는 `/year-end`이며 기본 입장 비밀번호는 `67813`입니다.

## 1. 환경 변수 입력

프로젝트 루트에 `.env.local` 파일을 만들고 `.env.example` 내용을 복사한 뒤 아래 값을 입력합니다.

- `NOTION_API_KEY`: Notion Integration의 **Internal Integration Secret**
- `NOTION_DATA_SOURCE_ID`: 연결할 데이터베이스의 **Data source ID**
- `YEAR_END_PASSWORD`: 입장 비밀번호 (기본값 `67813`)
- `YEAR_END_AUTH_SECRET`: 쿠키 서명에 사용할 충분히 긴 임의 문자열

Notion 데이터베이스의 `···` → `Connections`에서 생성한 Integration을 반드시 연결해야 합니다.

## 2. 권장 데이터베이스 속성

| 속성명 | Notion 유형 | 설명 |
|---|---|---|
| 이름 | Title | 추억 제목, 통계 이름, 설정 키 |
| 유형 | Select | `설정`, `통계`, `추억`, `한마디` 중 하나 |
| 날짜 | Date | 추억이 있었던 날짜 |
| 설명 | Text | 추억 설명, 소개, 가족 한마디 |
| 사진 | Files & media | 추억 사진 또는 대표 사진 |
| 구성원 | Text 또는 Select | 사진 속 가족, 한마디 작성자 |
| 값 | Text 또는 Number | 통계 숫자 또는 설정 값 |
| 단위 | Text | 번, 장, 일 등 통계 단위 |
| 이모지 | Text | 사진이 없을 때 표시할 이모지 |
| 강조 | Checkbox | 대표 추억 카드 강조 여부 |
| 순서 | Number | 화면 표시 순서 |

영문 속성명(`Name`, `Type`, `Date`, `Description`, `Photo`, `Person`, `Value`, `Unit`, `Emoji`, `Featured`, `Order`)도 사용할 수 있습니다.

## 3. 설정 행

`유형`이 `설정`인 행을 아래처럼 추가합니다. 설정 값은 `값`에 입력하고, 대표 사진은 `사진` 속성에 올릴 수 있습니다.

| 이름 | 유형 | 값 |
|---|---|---|
| 연도 | 설정 | 2026 |
| 가족 이름 | 설정 | 빙그라운드 가족 |
| 한 해 제목 | 설정 | 함께여서 더 반짝였던 한 해 |
| 소개 | 설정 | 페이지 상단에 표시할 소개 문장 |
| 대표 사진 | 설정 | 사진 속성 사용 또는 값에 이미지 URL 입력 |

환경 변수가 없을 때는 레이아웃을 확인할 수 있도록 미리보기 데이터가 표시됩니다. Notion 데이터는 5분 동안 캐시됩니다.
