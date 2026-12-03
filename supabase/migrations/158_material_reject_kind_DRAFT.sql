-- 자재 지급 후 반려의 구분 (2026-12-03)
-- 지금은 지급 후 반려가 "자재가 잘못 나왔다 = 재지급 필요" 하나뿐이라, 고객 변심으로
-- 교체가 취소돼 기사가 자재를 반납하는 건까지 관리자 화면 "재지급 필요" 큐에 쌓이고
-- 내려가지도 않는다. reject_kind로 둘을 나눈다.
--   null        = 오지급 (재지급 필요) — 기존 데이터·기존 동작 그대로
--   return      = 고객 변심 반납 (반납 확인 대기)
--   return_done = 관리자가 반납 확인 완료 (큐에서 내려감)
alter table material_requests add column if not exists reject_kind text;

comment on column material_requests.reject_kind is
  '지급 후 반려 구분: null=오지급(재지급), return=고객변심 반납, return_done=반납확인 완료';
