# Claude 작업 안내

이 저장소에서 작업하기 전에 `PROJECT_BRIEF.md`를 먼저 읽고, 그 안의 "0. AI 지시사항"과 결정 사항을 따른다.
결정이 바뀌거나 새로 생기면 `PROJECT_BRIEF.md`의 해당 항목과 "10. 결정 기록"을 갱신한다.

Next.js 16은 학습 데이터와 API가 다를 수 있으므로 `AGENTS.md`의 안내대로 `node_modules/next/dist/docs/`의 문서를 확인하고 작성한다.
API 키는 `.env.local`과 Vercel 환경변수에만 두고, 코드·테스트 fixture·커밋에 넣지 않는다.
