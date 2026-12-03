
// ⚠️ 개수(unitCount)로 1..N 호기를 "합성"하는 옛 함수. 실제 호기 번호는 연속이 아닐 수 있어서
// (예: 국방부본부는 32대인데 호기가 1~6,17~34,36,38~40,45~48 / 뉴베리청담은 1대인데 3호기)
// 호기 선택·표시에는 쓰면 안 된다. 반드시 siteUnitList(site, units)를 쓸 것.
// units 테이블이 비어 있는 현장의 최후 fallback으로만 siteUnitList 내부에서 사용된다.
export function siteUnits(site) {
  const n = site.unitCount || 1;
  return Array.from({ length: n }, (_, i) => `${i + 1}호기`);
}

// 계약종료(is_active: false) 현장을 뺀 목록 — 실무 화면(자체점검·검사관리·현장 선택 등)은
// 전부 이걸 거쳐야 한다. is_active가 null인 예전 데이터는 활성으로 취급(=== false만 제외).
// 현장정보(SiteTab) 같은 이력·참고용 화면은 예외적으로 원본 sites를 그대로 쓴다.
export function activeSites(sites) {
  return sites.filter((s) => s.isActive !== false);
}

// 설치장소 표시용 — 옛 데이터에 설치장소 칸으로 호기 라벨("1-2")이 잘못 들어간 건이 많아
// 그런 값은 장소로 취급하지 않는다 (실제 장소 예: "합참본부-1", "별관-3", "101-1").
export function realInstallPlace(unit) {
  const p = unit?.installPlace;
  if (!p || /^1-\d+$/.test(p)) return null;
  return p;
}


// 전화번호 입력용 — 숫자만 남기고 자동 하이픈 (02 유선 / 휴대폰·지방 유선 모두)
export function formatPhone(v) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.startsWith("02")) {
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}-${d.slice(2)}`;
    if (d.length <= 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
    return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6, 10)}`;
  }
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length <= 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

// 자동 포맷(하이픈 등 삽입) 입력칸 공용 onChange — 포맷하면 문자열 길이가 바뀌어 리액트가
// 입력칸 값을 다시 쓸 때마다 커서가 맨 뒤로 튀는 문제가 있다(중간에서 수정 불가). 커서 기준
// 앞쪽 숫자 개수를 세어 포맷된 문자열에서 같은 위치를 다시 찾고, DOM에 값·커서를 먼저 직접
// 반영한 뒤 리액트 state를 갱신한다 — 같은 값이면 리액트가 DOM value를 다시 안 써서 커서가
// 유지된다. formatPhone처럼 원래 숫자의 순서·개수는 그대로 두고 장식 문자만 끼워넣는
// 포맷터에서만 정확하다.
export function handleFormattedInputChange(e, format, setValue) {
  const input = e.target;
  const raw = input.value;
  const cursor = input.selectionStart ?? raw.length;
  const digitsBeforeCursor = raw.slice(0, cursor).replace(/\D/g, "").length;
  const formatted = format(raw);
  let seen = 0;
  let newCursor = formatted.length;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) seen++;
    if (seen === digitsBeforeCursor) { newCursor = i + 1; break; }
  }
  if (digitsBeforeCursor === 0) newCursor = 0;
  input.value = formatted;
  input.setSelectionRange(newCursor, newCursor);
  setValue(formatted);
}

// 전화번호 입력칸 전용 — 모든 전화번호 입력칸이 이 함수 하나를 같이 쓴다.
export function handlePhoneInputChange(e, setValue) {
  handleFormattedInputChange(e, formatPhone, setValue);
}

// "지금" 기준 오늘 날짜(KST) — TODAY_STR은 페이지를 연 시점에 한 번만 계산돼서, 탭을 켜둔 채
// 자정을 넘기면 어제 날짜로 남는다(계약종료가 "예정"으로 저장되던 실사고, 2026-11-02 00:15).
// 날짜로 "오늘인지" 판단하는 곳은 이 함수를 쓴다.
export function todayKst() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
}

export function addDays(dateStr, days) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}


// 고장 1건이 지금 어느 단계인지: 대기(미확인) → 출동중 → 도착(결과입력 대기) → 완료
export function failureStage(f) {
  if (f.status === "완료") return "done";
  if (f.arrivalTime) return "arrived";
  if (f.dispatchedAt) return "dispatched";
  return "pending";
}

// 고장 1건의 진행 상태 라벨 — FailureMiniCard(모바일)와 같은 기준.
export function jobLabel(f) {
  const stage = failureStage(f);
  if (stage === "arrived") return "작업중";
  if (stage === "dispatched") return "출동중";
  if (f.assignee) return "응답대기";
  if (f.escalation === "운행정지") return "운행정지";
  if (f.escalation === "지원요청") return "지원미배정";
  return "미배정";
}

// 기사가 지금 "진행중"(출동중·처리중) 상태의 고장을 맡고 있는지 — 재배정 확인 팝업에 경고 문구로 쓴다.
// (응답대기처럼 아직 출동 전인 배정은 "바쁘다"고 보지 않는다 — 관리자가 판단할 여지를 남긴다.)
export function busyStatusOf(failures, name) {
  const act = failures.filter((f) => f.assignee === name && f.status === "진행중");
  if (!act.length) return null;
  return act.some((f) => !f.arrivalTime) ? "출동중" : "처리중";
}

// 기사 이름 -> 현재 진행 중인 고장 1건(완료 제외, 먼저 나온 것 우선) 매핑.
// 기사위치지도 호버, 배정 기사 선택란 등에서 "현장명 · 상태"를 보여줄 때 공용으로 쓴다.
export function engineerJobsByName(failures) {
  const map = new Map();
  for (const f of failures) {
    if (f.status === "완료" || !f.assignee || map.has(f.assignee)) continue;
    map.set(f.assignee, { siteName: f.siteName, label: jobLabel(f) });
  }
  return map;
}


// errorCode는 "고장구분 (고장상세내역)" 형태로 저장돼 있어, 화면 표시용으로 다시 나눠줍니다.
export function parseErrorCode(errorCode) {
  const m = /^(.+?)(?:\s\((.+)\))?$/.exec(errorCode ?? "");
  return { faultType: m?.[1] ?? errorCode ?? "", faultDetail: m?.[2] ?? "" };
}

// 반차 신청 시 note 맨 앞에 "오전"/"오후"를 적어둔다(WorkCalendarSheet.jsx의 submitLeave 참고)
// — 별도 컬럼 없이 이 규칙으로 오전/오후를 구분한다.
export function periodOf(note) {
  const m = (note ?? "").match(/^(오전|오후)/);
  return m ? m[1] : null;
}

// 연차차감제 정산 기록(LeavesAdmin이 정산일 25일자로 넣는 행)은 잔여에서만 빠지고 실제로는 근무하는
// 날이다 — 달력·배정 경고·출퇴근 알림에서는 휴가로 치지 않는다(.filter(isDayOff)).
export const DEDUCTION_NOTE = "연차미사용 자동차감";
export const isDayOff = (leave) => !leave.note?.startsWith(DEDUCTION_NOTE);

// 휴가 종류 표시 라벨 — 반차는 오전/오후를 괄호로 붙여 "반차(오전)"처럼 보여준다.
export function leaveLabel(kind, note) {
  if (kind !== "반차") return kind;
  const period = periodOf(note);
  return period ? `반차(${period})` : "반차";
}

// ---------- v2 호기(units) 헬퍼 ----------

// 호기 라벨을 순번으로: '1-2' → 2, '3호기' → 3, 숫자만 입력한 '3' → 3, 그 외 → null
// (견적 품목편집처럼 "호기" 접미사 없이 숫자만 받는 자유입력란이 있어 순수 숫자도 인정한다)
export function labelToSeq(label) {
  if (typeof label !== "string") return null;
  let m = /^1-(\d+)$/.exec(label);
  if (m) return Number(m[1]);
  m = /^(\d+)(?:호기)?$/.exec(label);
  if (m) return Number(m[1]);
  return null;
}

// 호기 라벨 표시 정규화 — 레거시 "1-N"이든 신규 "N호기"든 항상 "N호기"로 통일해서 보여준다.
// 배열(한 요청이 여러 호기를 함께 다룰 때)을 주면 각각 정규화해 ", "로 이어붙인다.
export function formatUnitLabel(label) {
  if (Array.isArray(label)) return label.map((l) => formatUnitLabel(l)).filter(Boolean).join(", ");
  const seq = labelToSeq(label);
  return seq ? `${seq}호기` : label;
}

// 이 견적이 특정 호기를 다루는지 판정 — elevatorNos(여러 호기를 한 요청으로 합친 것) >
// unitId(v2 실호기) > elevatorNo(단일 텍스트) > 품목별 호기(quoteItems[].unitNo) 순으로 본다.
// 관리자가 기사 요청 없이 새로 쓴 견적은 앞의 셋이 다 없어 품목 호기가 유일한 단서고, 품목
// 하나에 "1, 2"처럼 콤마로 여러 호기를 같이 적어둔 경우도 각각 인정한다.
// 견적 할일 제목·알림에 쓰는 "호기" 라벨 — 항상 formatUnitLabel로 정규화한다("1" → "1호기").
// 관리자가 기사 요청 없이 새로 작성한 견적은 elevatorNo/unitId가 없어, 품목마다 적어둔
// 호기(quoteItems[].unitNo)를 모아 쓴다.
export function quoteUnitLabel(units, q, unitId) {
  if (q.elevatorNos?.length) return formatUnitLabel(q.elevatorNos);
  const u = (units ?? []).find((x) => x.id === (unitId ?? q.unitId));
  if (u) return formatUnitLabel(u.unitNo);
  const fromRequest = formatUnitLabel(q.elevatorNo);
  if (fromRequest) return fromRequest;
  const uniqueUnits = [...new Set((q.quoteItems ?? []).map((it) => it.unitNo?.trim()).filter(Boolean))];
  return formatUnitLabel(uniqueUnits);
}

export function quoteCoversUnit(q, unitLabel, realUnitId) {
  if (q.elevatorNos?.length) return q.elevatorNos.includes(unitLabel);
  if (realUnitId && q.unitId) return q.unitId === realUnitId;
  if (q.elevatorNo) return q.elevatorNo === unitLabel;
  return (q.quoteItems ?? []).some((it) =>
    (it.unitNo ?? "").split(",").map((s) => formatUnitLabel(s.trim())).includes(unitLabel)
  );
}

// 현장의 호기 목록. units 테이블에 실데이터가 있으면 그걸 쓰고(마이그레이션 후),
// 없으면 기존 방식(unit_count로 합성)으로 fallback (마이그레이션 전).
// legacyLabel은 옛 기록(elevator_no 텍스트)과 매칭할 때 쓴다.
export function siteUnitList(site, units) {
  const real = (units ?? [])
    .filter((u) => u.siteId === site.id && u.isActive !== false)
    .sort((a, b) => a.seq - b.seq)
    .map((u) => ({ ...u, legacyLabel: `1-${u.seq}` }));
  if (real.length) return real;
  return siteUnits(site).map((label, i) => ({
    id: null,
    siteId: site.id,
    seq: i + 1,
    unitNo: label,
    legacyLabel: label,
    model: site.elevatorModel,
    installDate: null,
    govNo: (site.govElevatorNos ?? [])[i] ?? null,
    isActive: true,
  }));
}

// 호기 하나의 계약구분 뱃지 라벨 — 기본값 POG(일반계약)은 뱃지 없음(null)
export function unitBadgeLabel(unit) {
  if (unit?.contractType === "FM(종합계약)") return "FM";
  if (unit?.contractType === "2회점검") return "2회점검";
  return null;
}

// 현장의 호기 목록 중 있는 계약구분 뱃지들(중복 없이, FM·2회점검 순) — 관리자웹 현장리스트·앱 현장카드 공용
export function unitContractBadges(units) {
  const set = new Set((units ?? []).map(unitBadgeLabel).filter(Boolean));
  return ["FM", "2회점검"].filter((b) => set.has(b));
}

// 검색어와 값 비교 — 글자 그대로 비교하고, 숫자 3개 이상을 적었으면 숫자만 뽑아서도 비교한다.
// "01025021234"처럼 하이픈을 빼고 쳐도 "010-2502-1234"가 잡히게 하기 위함(반대 방향도 된다).
function fieldMatches(v, q, qDigits) {
  if (!v) return false;
  const s = String(v).toLowerCase();
  if (s.includes(q)) return true;
  return qDigits.length >= 3 && s.replace(/\D/g, "").includes(qDigits);
}

// 현장 검색 — 현장정보(이름·주소·연락처 등)뿐 아니라 현장담당자정보·승강기정보까지 포함해서 매칭.
export function siteMatchesQuery(site, query, { units, siteManagers } = {}) {
  const q = (query ?? "").trim().toLowerCase();
  if (!q) return true;
  const qDigits = q.replace(/\D/g, "");
  const siteFields = [site.name, site.address, site.phone, site.fax, site.email, site.emergencyPhone, site.notes, site.officeNotes, site.siteCode];
  const managerFields = (siteManagers ?? [])
    .filter((m) => m.siteId === site.id)
    .flatMap((m) => [m.name, m.phone, m.email, m.fax, m.role]);
  // 비상통화장치는 호기마다 다를 수 있다(units.emergency_phone) — 현장 대표번호와 같이 본다.
  const unitFields = siteUnitList(site, units).flatMap((u) => [u.unitNo, u.model, u.manufacturer, u.govNo, u.kind, u.form, u.emergencyPhone]);
  return [...siteFields, ...managerFields, ...unitFields].some((v) => fieldMatches(v, q, qDigits));
}

// siteMatchesQuery와 같은 필드를 검사하되, 어떤 항목 때문에 매칭됐는지 라벨로 돌려준다 —
// 관리자웹 검색 결과에 "왜 이 현장이 나왔는지" 보여주는 용도(필드 목록은 반드시 siteMatchesQuery와
// 같이 맞춰서 관리할 것).
const SITE_SEARCH_FIELD_LABELS = [
  ["name", "현장명"], ["address", "주소"], ["phone", "대표 전화번호"], ["fax", "팩스"],
  ["email", "이메일"], ["emergencyPhone", "비상통화장치"], ["notes", "비고(현장직)"],
  ["officeNotes", "비고(사무직)"], ["siteCode", "현장코드"],
];

export function siteMatchReasons(site, query, { units, siteManagers } = {}) {
  const q = (query ?? "").trim().toLowerCase();
  if (!q) return [];
  const qDigits = q.replace(/\D/g, "");
  const reasons = [];
  for (const [key, label] of SITE_SEARCH_FIELD_LABELS) {
    if (fieldMatches(site[key], q, qDigits)) reasons.push(label);
  }
  const managers = (siteManagers ?? []).filter((m) => m.siteId === site.id);
  if (managers.some((m) => [m.name, m.phone, m.email, m.fax, m.role].some((v) => fieldMatches(v, q, qDigits)))) {
    reasons.push("담당자 정보");
  }
  if (siteUnitList(site, units).some((u) => [u.unitNo, u.model, u.manufacturer, u.govNo, u.kind, u.form, u.emergencyPhone].some((v) => fieldMatches(v, q, qDigits)))) {
    reasons.push("호기 정보");
  }
  return reasons;
}

// 이름 → 프로필 id ('관리자' 기록은 '관리자(신석주)' 프로필로 병합 — supabase/MIGRATION.md 결정)
export function profileIdByName(profiles, name) {
  if (!name) return null;
  // "관리자"는 ?as=admin으로 이름 없이 들어온 경우 — 신석주 프로필로 귀속 (예전 이름 "관리자(신석주)"에서 개명됨)
  const target = name === "관리자" ? "신석주" : name;
  return (profiles ?? []).find((p) => p.name === target)?.id ?? null;
}

// 현장 + 호기 라벨 → units.id (마이그레이션 전에는 null)
export function unitIdFor(units, siteId, label) {
  const seq = labelToSeq(label);
  if (!seq) return null;
  return (units ?? []).find((u) => u.siteId === siteId && u.seq === seq)?.id ?? null;
}

// 견적에 대표 호기(unitId)가 없을 때(관리자가 호기 선택 없이 발행한 견적 등) 실제 호기를
// 추정한다: 1) 견적 자체의 unitId, 2) 견적 자체의 elevatorNo로 매칭, 3) 그래도 없으면
// 품목에 붙은 호기 라벨(quoteItems[].unitNo)이 전부 같은 값일 때만 그걸로 매칭한다(품목마다
// 다르면 어느 걸 대표로 삼을지 알 수 없어 포기하고 null). 이걸 안 하면 이 견적에서 나온
// 할일·청구가 전부 호기 미지정으로 등록돼, 현장정보의 호기별 부품교체내역에서 구분이 안
// 되고 그 현장 모든 호기에 다 나타난다(실제 있었던 버그).
export function inferQuoteUnitId(units, siteId, quote) {
  if (!quote) return null;
  if (quote.unitId) return quote.unitId;
  const bySelf = unitIdFor(units, siteId, quote.elevatorNo);
  if (bySelf) return bySelf;
  const seqs = [...new Set((quote.quoteItems ?? []).map((it) => labelToSeq(it.unitNo)).filter(Boolean))];
  if (seqs.length !== 1) return null;
  return (units ?? []).find((u) => u.siteId === siteId && u.seq === seqs[0])?.id ?? null;
}


const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];

// "2026-07-31" → "7. 31. (금)"
export function formatShortDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00`);
  return `${d.getMonth() + 1}. ${d.getDate()}. (${WEEKDAYS_KO[d.getDay()]})`;
}

// "2026-07-31" → "2026. 7. 31. (금)"
export function formatFullDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00`);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. (${WEEKDAYS_KO[d.getDay()]})`;
}

// 견적 합계(VAT별도, 천단위 절사) — 품목 소계 + 운반비 + 안전관리비 + 이윤 - 할인.
// QuoteItemsModal(발행 화면)의 grandTotal과 같은 계산식 — 발행 후 알림톡/재발송에서도
// 같은 값을 써야 해서 공용 함수로 뺐다.
export function quoteGrandTotal(items, transportCost, safetyCost, profit, discountAmount) {
  const itemsSubtotal = (items ?? []).reduce((s, it) => s + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);
  const subtotal = itemsSubtotal + Number(transportCost || 0) + Number(safetyCost || 0) + Number(profit || 0) - Number(discountAmount || 0);
  return Math.floor(subtotal / 1000) * 1000;
}

// 관공서는 부가세포함으로 견적을 받아야 해서, 체크했으면 합계(VAT별도)에 10% 얹는다.
// PDF(lib/quotePdf.js)와 알림톡 문구(lib/alimtalk.js)가 같은 값을 쓰도록 공용 함수로 뺐다.
export function quoteDisplayTotal(grandTotal, vatIncluded) {
  return vatIncluded ? grandTotal + Math.round(grandTotal * 0.1) : grandTotal;
}

// "메인보드 2개" → { name: "메인보드", qty: "2개" } — 매칭 안 되면 name에 원문 전체를 그대로 담는다.
export function parsePartQty(str) {
  if (!str) return { name: "", qty: "" };
  const m = /^(.+?)\s+(\d+)\s*개$/.exec(str.trim());
  return m ? { name: m[1], qty: `${m[2]}개` } : { name: str.trim(), qty: "" };
}

// "2026-07-20" → "26-07-20(월)"
export function formatYyMmDd(dateStr) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00`);
  const yy = String(d.getFullYear()).slice(2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}(${WEEKDAYS_KO[d.getDay()]})`;
}

// 관리자웹페이지 전용 날짜 표기/입력 — "2026-05-20" → "26.05.20". 달력 팝업 대신 이 형식을
// 키보드로 직접 입력하게 하는 용도(admin/adminShared.jsx의 DateTextInput·EditableDate 참고).
export function shortDate(d) {
  return d ? d.slice(2).replace(/-/g, ".") : "-";
}

// "26.06.08" → "2026-06-08" (형식이 안 맞으면 null)
export function parseShortDate(text) {
  const m = text.trim().match(/^(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!m) return null;
  const [, yy, mm, dd] = m;
  return `20${yy}-${mm}-${dd}`;
}

// 숫자만 입력해도(예: 260101) 자동으로 "26.01.01" 형태로 점을 채워 넣어준다.
export function autoFormatShortDate(raw) {
  const digits = raw.replace(/\D/g, "").slice(0, 6);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`;
}

// "2026-07-18" → "7월 18일"
export function formatMonthDay(dateStr) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00`);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

// "서울특별시 영등포구 여의대방로 21길 7" → "영등포구 여의대방로 21길 7" (앞 시/도 단어 제거)
export function stripCityPrefix(address) {
  if (!address) return "";
  const parts = address.trim().split(/\s+/);
  if (parts.length > 1 && /(시|도)$/.test(parts[0])) {
    return parts.slice(1).join(" ");
  }
  return address;
}

// 국가승강기정보센터 API의 "20260716" 형식 날짜를 "2026-07-16"으로.
export function govDateToDashed(yyyymmdd) {
  if (!yyyymmdd || yyyymmdd.length !== 8) return null;
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

// 검사예정일(수기입력) 항목에 연결된 호기를 찾는다.
// unit_id가 채워져 있으면 그걸 쓰고, 없으면(옛 데이터 등) 같은 현장에서 호기 라벨이
// 일치하는 걸 찾고, 그마저 안 되면(단일 호기 현장) 그 현장의 첫 호기로 대체한다.
export function findUnitForInspection(inspection, units) {
  if (inspection.unitId) {
    return (units ?? []).find((u) => u.id === inspection.unitId) ?? null;
  }
  const siteUnits = (units ?? []).filter((u) => u.siteId === inspection.siteId && u.isActive !== false);
  return siteUnits.find((u) => u.unitNo === inspection.elevatorNo) ?? siteUnits[0] ?? null;
}

// 정렬된 검사 목록에서 같은 현장(siteId)의 호기들이 연달아 보이도록 재배열한다.
// 전체 순서는 유지한다 — 그룹의 위치는 그 현장의 가장 먼저 나온(가장 급한) 항목이 정한다.
export function groupBySite(list) {
  const groups = new Map();
  const order = [];
  for (const item of list) {
    if (!groups.has(item.siteId)) {
      groups.set(item.siteId, []);
      order.push(item.siteId);
    }
    groups.get(item.siteId).push(item);
  }
  return order.flatMap((siteId) => groups.get(siteId));
}

// units의 검사유효기간 캐시(DB)로 검사 목록을 만든다 — 대량 화면용.
// 실시간 공단 API는 호기 상세(단건)에서만 호출한다 (876대 전수 호출 방지).
export function unitsToInspections(units, sites) {
  return (units ?? [])
    // 조건부합격·불합격은 최종 승인 전이라 유효기간(inspectionEnd)이 아직 안 잡혀있는 경우가 있다
    // (대흥빌딩 확인됨) — inspectionEnd가 없어도 판정결과가 있으면 포함한다.
    .filter((u) => (u.inspectionEnd || u.inspectionResult) && u.isActive !== false)
    .map((u) => {
      const s = (sites ?? []).find((x) => x.id === u.siteId);
      return {
        id: `unit-${u.id}`,
        unitId: u.id,
        siteId: u.siteId,
        siteName: s?.name ?? "-",
        elevatorNo: u.unitNo,
        dueDate: u.inspectionEnd,
        startDate: u.inspectionStart,
        result: u.inspectionResult === "합격" ? "pass"
          : u.inspectionResult === "조건부합격" ? "conditional"
          : u.inspectionResult === "불합격" ? "fail" : null,
        org: "한국승강기안전공단",
        type: "정기검사",
        notes: "",
        govElevatorNo: u.govNo,
        // 조건부·불합격 부적합상세 — sync-inspection-cache 크론이 매일 미리 캐싱해둔 값(있으면).
        // 없으면(undefined) 화면에서 실시간 조회로 폴백한다.
        failItems: u.failItems,
        failReason: u.failReason,
      };
    });
}


// 두 좌표 사이 직선거리(km) — 하버사인. 실제 주행거리는 아니지만
// "누가 더 가까운가"를 정렬하는 데는 충분하고, 티맵 경로 API를 배정할 때마다
// 기사 수만큼 부르는 것보다 훨씬 싸다.
export function distanceKm(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// 배정 후보 기사를 현장과의 직선거리 기준 가까운 순으로 정렬 (기사의 '마지막 확인 위치'
// profiles.last_lat/last_lng 사용 — 출근 시 GPS, 이후 현장 도착·처리완료 때 그 현장 좌표로 갱신).
// 위치 모르는 기사는 뒤로 보낸다. profiles는 snake_case 원본 그대로 쓰는 테이블이라 last_lat 그대로 읽는다.
export function sortEngineersByDistance(engineers, site) {
  const siteCoord = site?.lat != null ? { lat: site.lat, lng: site.lng } : null;
  return engineers
    .map((e) => ({
      engineer: e,
      km: distanceKm(e.last_lat != null ? { lat: e.last_lat, lng: e.last_lng } : null, siteCoord),
    }))
    .sort((a, b) => {
      if (a.km == null && b.km == null) return 0;
      if (a.km == null) return 1;
      if (b.km == null) return -1;
      return a.km - b.km;
    });
}


// 최근 14일간 현장별 고장 목록 — 집중관리현장 판단·표시(건수·해당 호기)용. 처리완료 여부와
// 무관하게 전부 포함한다 (기사가 처리완료해도 14일 내 누적 3회면 계속 집중관리 대상이어야 함).
// 기준은 호기 단위다 — 한 현장에 호기가 여러 대면 그걸 합산해 3회를 채우는 게 아니라,
// 그중 한 호기가 단독으로 임계치 이상이어야 한다. 그래서 호기별로 먼저 묶고, 임계치를
// 넘긴 호기의 기록만 현장 목록에 담는다(그 호기가 몇 대든 합쳐서 담김 — 표시용).
// 청구 무상처리 사유 — notes에 "[무상처리] <사유>"로 남는다. 관리자가 무상 토글을 반복하면
// 새 사유가 줄바꿈으로 계속 누적되므로(toggleFree가 append 방식), 가장 마지막(최신) 것만 쓴다.
export function freeReasonOf(notes) {
  if (!notes) return null;
  const matches = [...notes.matchAll(/\[무상처리\]\s*(.+)/g)];
  return matches.length ? matches[matches.length - 1][1].trim() : null;
}

// 청구 무상처리 사유 표시 라벨 — FM/하자/서비스처럼 정해진 사유든 자유입력 사유든 "~무상"으로
// 붙이고, 견적서 참조만 그대로 둔다(무상이 아니라 견적서에 별도로 금액이 있다는 뜻이라).
export function freeReasonLabel(reason) {
  if (!reason) return "무상";
  return reason === "견적서 참조" ? reason : `${reason}무상`;
}

// "견적서 참조" 청구 = 금액이 별도 견적서에 있어 관리자가 나중에 입력해야 하는 건(무상 아님).
// 새 저장분은 notes에 [견적서참조]로 남는다. 예전엔 무상 사유로 저장돼 is_free가 켜져 있던
// 건들도 같은 상태이므로 함께 잡아준다 — 관리자가 금액을 넣거나(cost>0) 무상 처리하면
// (is_free — toggleFree가 [무상처리] 사유를 덧붙일 뿐 기존 [견적서참조] 태그는 안 지우므로
// notes만 보면 계속 걸림) 벗어난다.
export function isCostPending(b) {
  if (Number(b?.cost) > 0 || b?.isFree) return false;
  return /\[견적서참조\]/.test(b?.notes ?? "") || freeReasonOf(b?.notes) === "견적서 참조";
}

// 실제로 입금된 금액 합계. 분할납부(receivedPayments)가 있으면 그 안의 amount를 다 더하고,
// 없고 receivedDate(옛 방식 — 날짜만 있고 금액은 안 남기던 단일 입금일)만 있으면 전액
// 받은 것으로 본다. 옛 청구 중 실제로는 일부만 받았는데 날짜만 채워둔 건도 있을 수 있지만,
// 애초에 금액을 안 남겼던 데이터라 소급으로 구분할 방법이 없다.
// 실제로 받아야 할 금액 — billings.cost는 VAT 별도라(교체확인서도 "VAT별도" 표기) 세금계산서가
// 나가는 건은 부가세 10%가 붙는다. "무자료"만 계산서를 안 끊어 부가세가 없다. 청구방식을 아직
// 안 고른 건은 과세가 기본이라 VAT 포함으로 본다. 원 단위는 반올림.
export function billingDueAmount(b) {
  const cost = Number(b?.cost) || 0;
  return b?.billingMethod === "무자료" ? cost : Math.round(cost * 1.1);
}

// 품목 금액 정규화 — 금액을 비워두면 null 또는 ""로 저장된 행이 섞여 있다. 둘 다 "미입력"으로
// 보고 null을 돌려준다(Number(null)·Number("")가 0이라, 그냥 숫자로 바꾸면 "₩0"으로 찍힌다).
export function normalizeAmount(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function receivedTotalOf(b) {
  if (b?.receivedPayments?.length) {
    return b.receivedPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }
  // 분할 입력을 안 쓴 건은 입금일만 있으면 다 받은 것으로 본다(옛 데이터 포함).
  return b?.receivedDate ? billingDueAmount(b) : 0;
}

// 입금 상태 — 받아야 할 금액(billingDueAmount, VAT 포함)과 receivedTotalOf를 비교해
// 완납/부분입금/미납으로 가른다. 반올림·이체수수료로 몇 원 모자란 건 완납으로 본다(±10원).
// 무상 처리됐거나(isFree) 아직 금액 자체가 없는 건(isCostPending)은 입금 여부를 따질
// 대상이 아니라 null. 나중에 목록에 "완납/부분입금/미납" 필터를 추가할 때 이 값 하나로
// 바로 거를 수 있게 만든 함수 — 필터 UI 자체는 아직 없다.
export function receivedStatusOf(b) {
  if (b?.isFree || isCostPending(b)) return null;
  const due = billingDueAmount(b);
  const received = receivedTotalOf(b);
  if (received <= 0) return "미납";
  return received >= due - 10 ? "완납" : "부분입금";
}

// 목록 필터용 3단계 — 완납/미수/연체. receivedStatusOf의 완납/부분입금/미납을
// "미수·연체"로 다시 나눈다: 기준일(마지막 입금일, 없으면 청구일)로부터 3개월 넘게
// 지났으면 연체, 그 전이면 미수. 기준일 자체가 없으면(청구일도 아직 안 채운 건)
// 연체 판정을 할 수 없어 미수로 본다.
export function billingPaymentBucket(b) {
  const status = receivedStatusOf(b);
  if (!status) return null; // 무상 또는 금액 미정 — 이 분류 대상이 아님
  if (status === "완납") return "완납";
  const lastPaymentDate = b?.receivedPayments?.length
    ? b.receivedPayments.reduce((max, p) => (p.date && (!max || p.date > max) ? p.date : max), null)
    : (b?.receivedDate ?? null);
  const baseDate = lastPaymentDate || b?.billingDate || null;
  if (!baseDate) return "미수";
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - 3);
  return new Date(baseDate) < cutoff ? "연체" : "미수";
}

export function recentFailuresBySite(failures, days = 14, threshold = 3) {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const perUnit = new Map(); // `${siteId}|${호기라벨}` -> failure[]
  for (const f of failures) {
    if (!f.createdAt || new Date(f.createdAt).getTime() < cutoff) continue;
    // elevator_no가 "1호기"/"1-1"처럼 제각각이라 화면 라벨로 정규화해 같은 호기로 묶는다
    const key = `${f.siteId}|${formatUnitLabel(f.elevatorNo) ?? ""}`;
    const arr = perUnit.get(key);
    if (arr) arr.push(f);
    else perUnit.set(key, [f]);
  }
  const bySite = new Map();
  for (const [key, arr] of perUnit) {
    if (arr.length < threshold) continue;
    const siteId = key.slice(0, key.indexOf("|"));
    const existing = bySite.get(siteId);
    if (existing) existing.push(...arr);
    else bySite.set(siteId, [...arr]);
  }
  return bySite;
}

// 최근 10일 내 갇힘사고가 발생한 현장 — 재발 횟수와 무관하게 1건만 있어도 집중관리 대상이다
// (사람이 갇혔던 현장은 계속 주시해야 한다). 10일이 지나면 이 함수가 매번 새로 계산되므로
// 자동으로 대상에서 빠진다(recentFailuresBySite와 동일한 굴러가는 창 방식).
export function entrapmentSitesRecent(failures, days = 10) {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const bySite = new Map();
  for (const f of failures) {
    if (!f.createdAt || new Date(f.createdAt).getTime() < cutoff) continue;
    if (parseErrorCode(f.errorCode).faultType !== "갇힘사고") continue;
    const arr = bySite.get(f.siteId);
    if (arr) arr.push(f);
    else bySite.set(f.siteId, [f]);
  }
  return bySite;
}

// 같은 호기(siteId|elevatorNo)의 과거 고장 이력 — 자기 자신 제외, 최신순.
// 카드 재발 배지(횟수·최근날짜)와 상세시트 이력 목록에서 공용으로 쓴다.
// days=null이면 기간 제한 없이 전체 이력. (일수를 주면 그 기간 내로 제한)
export function unitHistory(failures, self, days = null) {
  if (!self) return [];
  const cutoff = days == null ? -Infinity : Date.now() - days * 24 * 60 * 60 * 1000;
  // elevator_no가 "1호기"/"1-1"처럼 제각각이라 화면 라벨로 정규화해 같은 호기로 묶는다
  const unitKey = (f) => `${f.siteId}|${formatUnitLabel(f.elevatorNo) ?? ""}`;
  const selfKey = unitKey(self);
  return failures
    .filter((f) =>
      f.id !== self.id &&
      unitKey(f) === selfKey &&
      f.createdAt && new Date(f.createdAt).getTime() >= cutoff)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

// 매뉴얼·엑셀에서 복사해 붙여넣은 에러코드에는 반각 자판으로는 못 치는 전각 문자(０-９,
// Ａ-Ｚ, 　 등)가 섞여 들어오는 경우가 있다 — 기사가 반각 숫자로 "300"을 검색해도
// 전각 "３００"으로 저장된 코드는 문자열이 달라 안 걸린다. 비교 전 전부 반각으로 통일한다.
function toHalfWidth(s) {
  return String(s ?? "")
    .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, " ");
}

// 기종(model)은 관리자가 자유 입력하는 텍스트라 같은 기종인데도 공백 개수·줄바꿈 없는
// 공백(엑셀 붙여넣기 시 흔히 섞여 들어오는 U+00A0)·전각/반각 차이로 문자열이 미묘하게
// 달라지는 경우가 실제로 있었다(예: "ACD 3-4") — 기종 비교는 항상 이걸 거쳐서 한다.
function normalizeModel(s) {
  return toHalfWidth(s).replace(/\s+/g, " ").trim();
}

// 에러코드 검색창에 입력한 텍스트와 코드집의 code를 비교할 때도 전각/반각 차이를 무시한다.
export function normalizeCode(s) {
  return toHalfWidth(s).trim();
}

// 이 기종(model)의 이 에러코드(code)가 error_codes에 등록돼 있으면 그 항목을 반환.
export function findErrorCode(errorCodes, model, code) {
  return errorCodes.find((e) => normalizeModel(e.model) === normalizeModel(model) && e.code === code) ?? null;
}

// 같은 기종·같은 에러코드로 과거에 처리된 고장 이력 — 최신순.
// "같은 기종"은 호기에 등록된 실제 기종(units.model)이 아니라, 처리등록 당시 기사가 에러코드를
// 고를 때 실제로 선택한 기종(failures.fault_model)을 우선 기준으로 삼는다 — 코드집에 그 호기의
// 실제 기종이 없어 비슷한 다른 기종으로 입력하는 경우가 있어서다(2026-08-26: 호기는 STVF-2인데
// 코드집엔 STVF-2가 없어 STVF5로 입력한 사례로 확인). fault_model이 없는(마이그레이션 131 이전)
// 옛 기록은 기존처럼 units.model로 대체한다.
// fault_error_code는 코드를 여러 개 입력하면 "F57, F25"처럼 쉼표로 합쳐 저장된다(FailureTab.jsx의
// codeRows.join(", ")) — 전체 문자열을 통으로 비교(===)하면 코드를 2개 이상 입력한 건은 어느
// 코드로 찾아도 안 걸린다(2026-08-26 실측: 대성빌딩 F57 건이 "F57, F25"로 저장돼 있었음).
// 쉼표로 쪼개 그 안에 code가 있는지로 봐야 한다.
export function errorCodeHistory(failures, units, model, code) {
  const nModel = normalizeModel(model);
  const unitModelById = new Map(units.map((u) => [u.id, u.model]));
  return failures
    .filter((f) =>
      f.createdAt &&
      normalizeModel(f.faultModel || unitModelById.get(f.unitId)) === nModel &&
      (f.faultErrorCode ?? "").split(",").map((c) => c.trim()).includes(code)
    )
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

// 기종 목록을 만들 때(에러코드 검색 드롭다운·관리자웹 기종 필터) 공백 차이로 같은 기종이
// 두 개로 갈라져 보이지 않도록 정규화된 값 기준으로 중복을 제거한다.
export function distinctModels(errorCodes) {
  const seen = new Map();
  for (const e of errorCodes) {
    const key = normalizeModel(e.model);
    if (key && !seen.has(key)) seen.set(key, e.model);
  }
  return [...seen.values()].sort();
}

// 에러코드 의미·조치사항에 "1. ... 2. ... 3. ..." 처럼 번호가 줄바꿈 없이 붙어 등록된 경우가
// 많아 가독성이 떨어진다 — DB 원문은 그대로 두고(수기입력 편집칸엔 원문 그대로 보여야 하므로),
// 화면에 보여줄 때만 번호 앞에 줄바꿈을 넣는다. 소수점 숫자(예: "1.0m/s")를 목록으로 오인하지
// 않도록 마침표 뒤에 숫자가 오면 후보에서 제외하고, 1부터 연속으로 증가하는 번호 2개 이상일
// 때만 목록으로 판단한다.
export function formatListText(s) {
  if (!s) return s;
  const marker = /(\d{1,2})\.(?!\d)\s*(?=\S)/g;
  const matches = [...s.matchAll(marker)];
  if (matches.length < 2) return s;
  const nums = matches.map((m) => Number(m[1]));
  const isSequential = nums[0] === 1 && nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  if (!isSequential) return s;
  let result = "";
  let last = 0;
  matches.forEach((m, i) => {
    const seg = s.slice(last, m.index);
    // 엑셀 셀에 이미 줄바꿈이 들어있던 경우 그 위에 또 줄바꿈을 얹으면 빈 줄이 생긴다 — 이미
    // 줄이 끝나 있으면(개행으로 끝나면) 새로 넣지 않는다.
    const alreadyBroken = /\r?\n\s*$/.test(seg);
    result += (i > 0 && !alreadyBroken ? seg.replace(/[ \t]+$/, "") + "\n" : seg) + m[0];
    last = m.index + m[0].length;
  });
  return result + s.slice(last);
}

export { normalizeModel };

// 한글 첫 글자의 초성 — 현장 목록(761개) 자음 인덱스에 쓴다.
// 쌍자음은 기본 자음으로 묶는다(ㄲ→ㄱ). 인덱스 칸이 19개면 폰에서 너무 촘촘하고,
// 사람도 "까치아파트"를 ㄱ에서 찾지 ㄲ에서 찾지 않는다.
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const CHO_MERGE = { "ㄲ": "ㄱ", "ㄸ": "ㄷ", "ㅃ": "ㅂ", "ㅆ": "ㅅ", "ㅉ": "ㅈ" };

/** 이름의 초성 한 글자. 한글이 아니면(숫자·영문·기호) "#" */
export function initialOf(name) {
  const c = (name ?? "").trim()[0];
  if (!c) return "#";
  const code = c.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const cho = CHO[Math.floor((code - 0xac00) / 588)];
    return CHO_MERGE[cho] ?? cho;
  }
  return "#";
}

/** 인덱스 바에 세울 순서 — 한글 먼저, 숫자·영문(#)은 맨 뒤 */
export const INITIALS = ["ㄱ", "ㄴ", "ㄷ", "ㄹ", "ㅁ", "ㅂ", "ㅅ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ", "#"];

// 견적 자동생성 할일 내용 미리보기 — 인건비/운반비/안전관리비및기타/이윤/할인은 빼고 자재비
// 품목만(품명 수량단위) 보여준다. 지급완료 폼의 "내용" 입력칸 기본값으로 써서, 할일에 뭐가
// 자동으로 들어가는지 그 자리에서 바로 보고 고칠 수 있게 한다.
// 견적 품목 중 실제 교체한 자재만 — 인건비는 뺀다(운반비·안전관리비·이윤·할인은 애초에
// quoteItems가 아니라 별도 컬럼이라 여기 안 섞인다). 청구의 품목별 증빙사진·교체확인서
// 품목표는 이 목록만 쓴다. category가 없던 시절 견적은 자재비로 본다.
export function quoteMaterialItems(items) {
  return (items ?? []).filter((it) => it.name?.trim() && (it.category ?? "자재비") === "자재비");
}

// 청구용 품목 줄 — billingGroup(예: "인버터 수리")이 같은 자재 줄은 한 줄로 합친다(금액 합산, 수량 없음).
// 견적서에는 내부부품이 줄별로 그대로 나가지만, 기사 증빙사진·청구서·교체확인서는 이 묶음 단위로 본다.
export function quoteBillingLines(items) {
  const out = [];
  const at = new Map();
  for (const it of quoteMaterialItems(items)) {
    const amount = Math.round(Number(it.qty || 0) * Number(it.unitPrice || 0));
    const g = it.billingGroup?.trim();
    if (!g) { out.push({ name: it.name, qty: it.qty || null, amount, unit: it.unit }); continue; }
    if (at.has(g)) out[at.get(g)].amount += amount;
    else { at.set(g, out.length); out.push({ name: g, qty: null, amount, grouped: true }); }
  }
  return out;
}

export function quotePartsSummary(items) {
  const rows = quoteBillingLines(items);
  if (!rows.length) return "";
  return "교체품목\n" + rows.map((it) => (it.grouped ? it.name : `${it.name.trim()} ${it.qty || 1}${(it.unit || "EA").toLowerCase()}`)).join("\n");
}
