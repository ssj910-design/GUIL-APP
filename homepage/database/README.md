# 홈페이지 문의 관리자 연결

완성된 화면: `/admin/` · 기능 검토용 가상 데이터: `/admin/?demo=1`

기존 앱과 별도로 `homepage_inquiries`, `homepage_admin_sessions`, `homepage_rate_limits`만 사용합니다. 기존 앱 테이블·Supabase Auth·RLS 정책은 변경하지 않습니다. 현재 원격 DB 설정은 실행하지 않았습니다.

## 연결 순서

1. **기존 구일 Supabase** 프로젝트의 SQL Editor에서 이 폴더의 `setup.sql` 전체를 실행합니다. 다른 프로젝트에 실행하지 마세요. 마지막 확인 결과에 3개 테이블과 `rowsecurity=true`가 나와야 합니다.
2. 저장소에서 `node homepage/scripts/create-admin-config.mjs`를 실행합니다. 홈페이지 폴더에서 실행할 때는 `node scripts/create-admin-config.mjs`입니다. 파일 권한 600인 `homepage/.env.admin-setup.local`이 생성됩니다. 기존 파일은 덮어쓰지 않습니다.
3. 생성된 파일을 **컴퓨터에서만** 열어 관리자 아이디와 주석에 적힌 로그인 비밀번호를 비밀번호 관리자에 저장합니다. 이 파일과 키는 채팅·GitHub에 올리지 않습니다.
4. 친구분 Vercel의 **guil-app-homepage → Settings → Environment Variables → Production**에 아래 6개를 등록합니다. 기존 GUIL-APP 프로젝트 설정은 바꾸지 않습니다.

| 변수 | 값 |
|---|---|
| `HOMEPAGE_SUPABASE_URL` | 기존 구일 Supabase Project URL |
| `HOMEPAGE_SUPABASE_SERVICE_ROLE_KEY` | 같은 프로젝트의 서버용 secret key 또는 legacy service_role key. anon/publishable key 사용 금지 |
| `HOMEPAGE_ADMIN_USER` | 생성 파일의 값 |
| `HOMEPAGE_ADMIN_PASSWORD_HASH` | 생성 파일의 전체 `scrypt$...` 값 |
| `HOMEPAGE_ADMIN_SECRET` | 생성 파일의 값 |
| `CONTACT_FORM_SECRET` | 생성 파일의 값 |

5. 홈페이지를 **Redeploy**합니다. 환경변수 이름에 `NEXT_PUBLIC_`나 `VITE_`를 붙이지 않습니다. `.env.admin-setup.local`은 배포하지 않습니다. `HOMEPAGE_LOCAL_DEV`는 Production에 등록하지 않습니다.
6. `/admin/`에서 로그인 → 홈페이지 상담신청으로 명확한 테스트 문의 1건 제출 → 관리자에서 검색·상태·메모 저장 → 로그아웃 후 문의 접근 불가까지 확인합니다. 이 실제 DB 검증은 연결 후에만 할 수 있습니다.

## 메일과 실패 처리

- Supabase 저장이 성공한 문의만 접수 완료로 표시합니다. 메일이 실패해도 저장된 문의는 관리자에서 볼 수 있습니다.
- 메일 알림도 받으려면 홈페이지 프로젝트에 `NAVER_SMTP_USER`, `NAVER_SMTP_APP_PASSWORD`를 별도로 등록합니다. 수신 주소는 `guil2020@naver.com`으로 고정되어 있습니다. 비밀번호는 채팅에 보내지 않습니다.
- 저장소 변수가 전혀 없으면 기존 메일 접수가 유지됩니다. 저장소 변수 중 일부만 등록된 상태에서는 잘못된 접수 완료를 막기 위해 접수를 중단합니다. 6개 변수를 한 번에 등록하고 재배포하세요.
- 기존 메일로 접수된 문의는 자동 이관되지 않습니다. 연결 이후의 문의부터 관리자에 쌓입니다.

## 보안·운영

로그인 비밀번호는 scrypt 해시로 보관합니다. 세션은 8시간, HttpOnly·Secure·SameSite=Strict 쿠키이며 로그아웃하면 DB 세션도 삭제합니다. 변경 요청은 CSRF 검사와 수정 시각 비교를 거칩니다. 로그인·문의 제출 제한은 DB에서 공유합니다. 조회는 관리자 서버 API만 허용하며, anon/authenticated에는 테이블 권한을 주지 않습니다. `/admin/`은 검색 제외입니다. 현재 관리자 1계정 방식이며 앱 계정과 연동하지 않습니다.

메일 실패·미설정 상태는 문의 상세에서 확인합니다. 내부 메모와 처리 상태는 고객에게 보내지 않습니다. 서비스 역할 키는 기존 앱 DB에도 높은 권한을 가지므로 홈페이지 서버 환경변수에만 보관해야 합니다.

상담 종료 후 1년 이내 파기 정책에 따라 담당자가 매월 보관 건을 검토하고 삭제해야 합니다. **자동 파기 작업은 아직 등록되어 있지 않습니다.** `retention-review.sql`은 검토용 조회만 수행합니다. 법정 보존 사유가 있는 건은 별도 검토하고, DB와 알림 메일을 함께 정리합니다. 미처리 건도 장기 방치하지 말고 종료 상태를 정리하세요.

Supabase 프로젝트의 실제 리전과 처리 위탁·국외 이전 안내 사항은 운영 담당자가 확인해야 합니다. 웹사이트에는 문의 데이터·실제 고객 사진을 공개하지 않습니다.

비밀번호 변경은 새 해시를 만들어 Vercel에 반영한 후 재배포합니다. 해시 또는 `HOMEPAGE_ADMIN_SECRET`이 바뀌면 이전 세션은 사용할 수 없습니다. `CONTACT_FORM_SECRET` 변경은 기존 폼 토큰 및 중복 제출 키에 영향을 줍니다.

## 검증 범위

로컬 API 테스트는 외부 DB/메일을 모킹합니다. 권한 없는 조회 차단, 잘못된 비밀번호·CSRF·요청 출처, 중복 접수, 저장 실패, 동시 수정 충돌을 확인합니다. 운영 DB·SMTP·Vercel 설정은 실제 계정 연결 후 별도로 검증해야 합니다.
