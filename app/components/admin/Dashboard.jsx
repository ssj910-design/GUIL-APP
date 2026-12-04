"use client";

// 관리자 대시보드 — 오늘 처리해야 할 일이 한눈에 보이는 화면.
// 호기·담당자 표기는 v2 FK(unitId/assigneeId)를 우선 쓰고, 옛 라벨은 fallback.
import { useState, useMemo, useEffect, useContext } from "react";
import WeekStrip from "@/app/components/admin/WeekStrip";
import { AlertOctagon, Plus, MapPin } from "lucide-react";
import { TODAY_STR, FAILURE_CANCEL_REASONS } from "@/lib/constants";
import { addDays, unitsToInspections, stripCityPrefix, groupBySite, recentFailuresBySite, entrapmentSitesRecent, formatUnitLabel, realInstallPlace, shortDate, parseErrorCode, engineerJobsByName } from "@/lib/utils";
import { supabase } from "@/lib/supabaseClient";
import { notify } from "@/lib/push";
import { Badge } from "@/app/components/ui";
import { InspectionFailDetailSheet } from "@/app/components/InspectionFailDetailSheet";
import { Modal, StatusBadge, inputCls, PhotoGrid, ReassignModal, AdminAuthContext } from "@/app/components/admin/adminShared";
import { RegisterFailureModal } from "@/app/components/admin/FailuresAdmin";
import { EngineerLocationMap } from "@/app/components/admin/EngineerLocationMap";
import { LOCATION_TRACKING } from "@/lib/features";

function unitLabel(units, sites, unitId, fallbackSiteName, fallbackLabel) {
  const u = units.find((x) => x.id === unitId);
  if (!u) return { site: fallbackSiteName ?? "-", unit: formatUnitLabel(fallbackLabel) ?? "-", siteObj: sites.find((x) => x.name === fallbackSiteName), place: null };
  const s = sites.find((x) => x.id === u.siteId);
  return { site: s?.name ?? fallbackSiteName ?? "-", unit: u.unitNo, siteObj: s, place: realInstallPlace(u) };
}

// 호기 표기 뒤에 설치장소를 괄호로 덧붙인다 — "N호기(설치장소)". 장소 없으면 호기만.
function unitWithPlace(loc) {
  return `${loc.unit}${loc.place ? `(${loc.place})` : ""}`;
}

function Kpi({ label, value, tone = "text-slate-900" }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-2xl font-extrabold mt-1 ${tone}`}>{value}</p>
    </div>
  );
}

// 고장상세내역 — 대시보드 집중관리현장 -> 고장내역 -> 이 고장 클릭 시. (FailuresAdmin에서도 재사용)
// 청구내역(BillingsAdmin.jsx의 BillingDetailModal)과 동일한 구성 — 짧은 항목은
// 라벨/값 2열 그리드, 긴 텍스트(증상·처리내용 등)는 전체너비 블록, 사진은 PhotoGrid.
export function FailureDetailContent({ f, units, sites, profiles = [] }) {
  const loc = unitLabel(units, sites, f.unitId, f.siteName, f.elevatorNo);
  const { faultType, faultDetail } = parseErrorCode(f.errorCode);
  const reporter = profiles.find((p) => p.id === f.createdBy)?.name ?? "-";
  const gridRows = [
    { label: "현장 · 호기", value: `${loc.site} · ${unitWithPlace(loc)}` },
    { label: "현장 주소", value: loc.siteObj?.address ?? "-" },
    { label: "접수일시", value: f.reportedAt },
    { label: "접수자", value: reporter },
    { label: "담당 기사", value: loc.siteObj?.assignedEngineers?.length ? loc.siteObj.assignedEngineers.join(", ") : "미배정" },
    { label: "배정 기사", value: f.assignee || "미배정" },
    { label: "출동 / 도착시간", value: `${f.dispatchedAt || "-"}${f.dispatchedAt && f.etaMinutes ? ` (${f.etaMinutes}분 후 도착예정)` : ""} / ${f.arrivalTime || "-"}` },
    { label: "처리완료시간", value: f.completeTime || "-" },
    { label: "고장분류", value: faultType || "-" },
    { label: "신고내용", value: faultDetail || "-" },
  ];
  const textRows = [];
  if (f.faultSymptom) textRows.push({ label: "증상", value: f.faultSymptom });
  if (f.faultCause) textRows.push({ label: "원인", value: f.faultCause });
  if (f.faultErrorCode) textRows.push({ label: "에러코드", value: f.faultErrorCode });
  if (f.processContent) textRows.push({ label: "처리내용", value: f.processContent });
  if (f.processNote) textRows.push({ label: "비고", value: f.processNote });
  if (f.notFault) textRows.push({ label: "구분", value: "고장 아님" });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 text-sm">
        {gridRows.map((r) => (
          <div key={r.label}>
            <p className="text-xs font-bold text-slate-400 mb-1">{r.label}</p>
            <p className="font-semibold text-slate-800">{r.value}</p>
          </div>
        ))}
      </div>

      {textRows.map((r) => (
        <div key={r.label}>
          <p className="text-xs font-bold text-slate-500 mb-1">{r.label}</p>
          <p className="text-sm text-slate-700 whitespace-pre-wrap">{r.value}</p>
        </div>
      ))}

      <div>
        <p className="text-xs font-bold text-slate-500 mb-2">사진 ({f.photoUrls?.length ?? 0}장)</p>
        <PhotoGrid urls={f.photoUrls ?? []} />
      </div>
    </div>
  );
}

// 고장 접수 취소 — 고장상세 모달 하단(대시보드·고장관리 공용, FailureDetailContent와 짝).
// 미처리·진행중 건만, 사유 필수. 컬럼(마이그레이션 140)이 없으면 failure.cancelledAt이 undefined라
// 스스로 숨는다. 조건부 update라 그 사이 완료됐으면 0행으로 실패한다.
export function FailureCancelPanel({ failure, setData, onDone, onClose }) {
  const { name: adminName, id: adminId } = useContext(AdminAuthContext);
  const [open, setOpen] = useState(!!onClose); // onClose가 있으면 목록에서 바로 연 것 — 사유 선택부터 보여준다
  const [reason, setReason] = useState("");
  const [etc, setEtc] = useState("");
  const [saving, setSaving] = useState(false);
  if (failure.cancelledAt === undefined || (failure.status !== "미처리" && failure.status !== "진행중")) return null;
  const finalReason = reason === "기타" ? (etc.trim() ? `기타: ${etc.trim()}` : "") : reason;

  async function cancel() {
    setSaving(true);
    const { data: ok, error } = await supabase.from("failures")
      .update({ status: "취소", cancelled_at: new Date().toISOString(), cancelled_by: adminName ?? "관리자", cancelled_by_id: adminId ?? null, cancel_reason: finalReason })
      .eq("id", failure.id).in("status", ["미처리", "진행중"])
      .select();
    setSaving(false);
    if (error) { alert("취소 실패: " + error.message); return; }
    if (!ok?.length) { alert("이미 완료됐거나 취소된 건입니다. 새로고침 후 확인해주세요."); return; }
    setData((prev) => ({ ...prev, failures: prev.failures.filter((x) => x.id !== failure.id) }));
    const body = `${failure.siteName ?? ""}${failure.elevatorNo ? ` · ${failure.elevatorNo}` : ""} — ${finalReason} (${adminName ?? "관리자"})`;
    // 배정돼 있던 기사가 가장 급하다(출동 중 헛걸음). 관리자 전원에게도 알린다.
    if (failure.assigneeId) notify("failure_cancelled", { profileIds: [failure.assigneeId], title: "고장 접수가 취소됐습니다", body, url: "/" });
    notify("failure_cancelled", { title: "고장 접수가 취소됐습니다", body, url: "/" });
    onDone?.();
  }

  if (!open) {
    return (
      <div className="flex justify-end mt-4">
        <button onClick={() => setOpen(true)} className="text-sm font-bold text-red-600 border border-red-200 rounded-xl px-4 py-2 hover:bg-red-50">접수 취소</button>
      </div>
    );
  }
  return (
    <div className="mt-4 border border-red-200 bg-red-50/40 rounded-xl p-3">
      <p className="text-xs font-bold text-slate-600 mb-2">취소 사유 — 취소한 건은 목록·통계에서 빠지고 고장관리의 취소 탭에서만 보입니다</p>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {FAILURE_CANCEL_REASONS.map((r) => (
          <button key={r} onClick={() => setReason(r)} className={`text-xs font-bold px-3 py-1.5 rounded-lg ${reason === r ? "bg-red-600 text-white" : "bg-white border border-slate-200 text-slate-600"}`}>{r}</button>
        ))}
      </div>
      {reason === "기타" && <input className={`${inputCls} mb-2`} placeholder="취소 사유를 입력해주세요" value={etc} onChange={(e) => setEtc(e.target.value)} />}
      <div className="flex justify-end gap-2">
        <button onClick={onClose ?? (() => setOpen(false))} className="text-sm font-bold text-slate-500 border border-slate-200 rounded-xl px-4 py-2">닫기</button>
        <button disabled={!finalReason || saving} onClick={cancel} className="text-sm font-bold text-white bg-red-600 disabled:bg-slate-300 rounded-xl px-4 py-2">
          {saving ? "취소하는 중…" : "접수 취소"}
        </button>
      </div>
    </div>
  );
}

export default function Dashboard({ data, setData, onOpenWorkCalendar, onOpenLeaves, onOpenTodos, onOpenMaterials, onOpenQuotes, onOpenBillings, onOpenFailures, onOpenSelfChecks }) {
  const { sites, units, failures, inspections, materialRequests, quoteRequests, todos, billings, selfChecks, selfCheckItems, profiles } = data;
  const siteById = new Map(sites.map((s) => [s.id, s]));
  // 계약중지(isActive:false) 현장의 호기는 관리 대수에서 제외 — 호기 자체 isActive는 계약과 별개로 그대로 남아있다.
  const deadSiteIds = new Set(sites.filter((s) => s.isActive === false).map((s) => s.id));
  // 배정 대상 = 기사 + 자재담당관리자(admin_tier "material") — 관리자가 자재담당자에게도 배정할 수 있어야 한다.
  const engineers = profiles.filter((p) => (p.role === "engineer" || p.admin_tier === "material") && p.is_active !== false); // 제외된 기사는 배정 목록에서 뺀다
  const engineerJobs = useMemo(() => engineerJobsByName(failures), [failures]);
  const [reassignTarget, setReassignTarget] = useState(null);
  const [historySite, setHistorySite] = useState(null);
  const [failureDetail, setFailureDetail] = useState(null);
  const [failTarget, setFailTarget] = useState(null);
  const [registering, setRegistering] = useState(false);
  const [staffMapOpen, setStaffMapOpen] = useState(false);

  // 고장관리(FailuresAdmin.jsx)의 접수 로직과 동일 — 여기서도 같은 위치에 고장접수 버튼을 두므로 그대로 둔다.
  async function createFailure(form) {
    const site = sites.find((s) => s.id === form.siteId);
    if (!site) return;
    const stamp = Date.now();
    const assigneeProfile = profiles.find((p) => p.name === form.assignee);
    const detailOf = (id) => (form.unitIds.length > 1 ? (form.details[id] ?? "").trim() : form.detail.trim());
    const reportedAt = TODAY_STR.slice(5).replace("-", "/") + " " + new Date().toTimeString().slice(0, 5);
    const rows = form.unitIds.map((unitId, i) => {
      const u = units.find((x) => x.id === unitId);
      const detail = detailOf(unitId);
      return {
        id: "f" + (stamp + i),
        siteId: site.id, siteName: site.name, elevatorNo: u?.unitNo ?? null, unitId,
        errorCode: form.faultType + (detail ? ` (${detail})` : ""),
        status: "미처리", reportedAt,
        assignee: form.assignee || null, assigneeId: assigneeProfile?.id ?? null,
        notFault: form.notFault, reporterPhone: form.reporterPhone.trim(),
        reportNote: form.reportNote?.trim() || null,
      };
    });
    // 접수와 동시에 담당기사를 바로 고르면(재배정과 달리) assigned_at을 안 남겨서, "출동 미응답
    // 3분" 재촉(check-failures 크론)이 이 값으로 대상을 조회하다 보니 기사·관리자 누구에게도
    // 재촉이 안 나갔다 — 배정된 상태로 접수하는 경우도 지금 시각을 배정 시각으로 같이 남긴다.
    const { error } = await supabase.from("failures").insert(rows.map((f) => ({
      id: f.id, site_id: f.siteId, site_name: f.siteName, elevator_no: f.elevatorNo, unit_id: f.unitId,
      report_note: f.reportNote,
      error_code: f.errorCode, status: f.status, reported_at: f.reportedAt,
      assignee: f.assignee, assignee_id: f.assigneeId, not_fault: f.notFault, reporter_phone: f.reporterPhone,
      assigned_at: f.assigneeId ? new Date().toISOString() : null,
    })));
    if (error) { alert("접수 실패: " + error.message); return; }
    setData((prev) => ({
      ...prev,
      failures: [...rows.map((f) => ({ ...f, createdAt: new Date().toISOString(), cancelledAt: null })), ...prev.failures],
    }));
    // 콘솔 접수도 앱 접수와 동일하게 알림 — 관리자엔 접수, 배정했으면 그 기사, 미배정이면 기사 전원(선착순).
    const where = `${site.name}${rows.length > 1 ? ` 외 ${rows.length}건` : (rows[0]?.elevatorNo ? ` · ${rows[0].elevatorNo}` : "")}`;
    const firstFailureUrl = `/?openFailure=${rows[0]?.id}`;
    notify("failure_reported", { title: "고장 접수", body: `${where} — ${form.faultType}`, url: firstFailureUrl });
    if (assigneeProfile?.id) notify("failure_assigned", { profileIds: [assigneeProfile.id], title: "고장이 배정되었습니다", body: `${where} — ${form.faultType}`, url: firstFailureUrl });
    else notify("failure_unassigned", { title: "미배정 고장 — 먼저 잡는 사람이 담당", body: `${where} — ${form.faultType}`, url: firstFailureUrl });
  }

  async function assign(f, name) {
    const p = profiles.find((x) => x.name === name);
    // 배정 시각 기록(출동 미응답 5분 크론 기준) + 미응답 알림 타이머 리셋.
    await supabase.from("failures")
      .update({ assignee: name || null, assignee_id: p?.id ?? null, assigned_at: name ? new Date().toISOString() : null, no_response_nag_at: null })
      .eq("id", f.id);
    setData((prev) => ({
      ...prev,
      failures: prev.failures.map((x) => (x.id === f.id ? { ...x, assignee: name || null, assigneeId: p?.id ?? null } : x)),
    }));
    // 콘솔 배정도 앱과 동일하게 알림 — 지정 기사에겐 배정, 미배정 복귀면 기사 전원.
    const where = `${f.siteName ?? ""}${f.elevatorNo ? ` · ${f.elevatorNo}` : ""}`;
    if (p?.id) notify("failure_assigned", { profileIds: [p.id], title: "고장이 배정되었습니다", body: where, url: `/?openFailure=${f.id}` });
    else notify("failure_unassigned", { title: "미배정 고장 — 먼저 잡는 사람이 담당", body: where, url: `/?openFailure=${f.id}` });
  }

  const openFailures = failures.filter((f) => f.status === "미처리");
  const activeFailures = failures.filter((f) => f.status === "진행중");
  // 실시간 고장 현황: 완료되지 않은 건만 — 접수순(최신 우선)으로, 배정/도착 상태를 바로 볼 수 있게.
  const liveFailures = failures
    .filter((f) => f.status !== "완료")
    .sort((a, b) => new Date(b.createdAt ?? 0) - new Date(a.createdAt ?? 0));
  // 최근 고장처리 현황(1주일): 처리완료된 건 중 최근 7일간 접수된 것만 — 미완료 건은 실시간 고장 현황에서 이미 보임.
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const recentWeekFailures = failures
    .filter((f) => f.status === "완료" && f.createdAt && new Date(f.createdAt) >= weekAgo)
    .sort((a, b) => new Date(b.createdAt ?? 0) - new Date(a.createdAt ?? 0));
  const pendingMaterials = materialRequests.filter((m) => m.status === "승인대기");
  const activeQuotes = quoteRequests.filter((q) => !["자재지급완료", "취소", "반려"].includes(q.status));
  const openTodos = todos.filter((t) => !t.done);
  // 지급됐지만 미청구: 자재·견적 지급일로부터 30일이 지났는데 아직도 안 끝났으면(청구 처리 전).
  // 할일의 마감일(dueDate)은 담당자가 작업 일정에 맞춰 자유롭게 고쳐 쓰는 값이라(예: 급한 건
  // 며칠로 당겨 잡기) 지급일 기준 30일 경과와 무관하다 — dueDate가 아니라 실제 지급일
  // (material_requests/quote_requests.supplied_date)로 직접 계산해야 한다.
  const materialRequestById = new Map(materialRequests.map((m) => [m.id, m]));
  const quoteRequestById = new Map(quoteRequests.map((q) => [q.id, q]));
  const overdueUnbilled = todos.filter((t) => {
    if (t.done || (t.source !== "material" && t.source !== "quote")) return false;
    const suppliedDate = t.source === "material"
      ? materialRequestById.get(t.materialRequestId)?.suppliedDate
      : quoteRequestById.get(t.quoteRequestId)?.suppliedDate;
    return suppliedDate && suppliedDate < addDays(TODAY_STR, -30);
  });

  // 오늘 처리할 것 — 관리자 승인대기 큐 8종을 한 곳에 모은다. 새 데이터가 아니라
  // 각 화면(LeavesAdmin/TodosAdmin/MaterialsAdmin/FailuresAdmin/SelfChecksAdmin)이
  // 이미 쓰는 것과 같은 조건으로만 센다.
  const [pendingLeaves, setPendingLeaves] = useState([]);
  useEffect(() => {
    supabase.from("leaves").select("id").eq("status", "신청").then(({ data: rows }) => setPendingLeaves(rows ?? []));
  }, []);
  const reassignTodos = todos.filter((t) => t.reassignRequested && !t.done);
  const quotesForApproval = quoteRequests.filter((q) => q.status === "작성");
  // billings엔 승인 상태 필드가 없어, 관리자 메모(notes)가 아직 없는 건을 "확인 전"으로 본다.
  const unconfirmedBillings = billings.filter((b) => !b.notes);
  const unassignedFailures = failures.filter((f) => f.status === "미처리" && !f.assignee);
  const flaggedSelfCheckItems = selfCheckItems.filter((it) => !todos.some((t) => t.selfCheckItemId === it.id));

  const todayQueue = [
    { key: "leaves", label: "연차승인", count: pendingLeaves.length, onClick: onOpenLeaves },
    { key: "reassign", label: "재배정요청", count: reassignTodos.length, onClick: () => onOpenTodos?.("reassign") },
    { key: "materials", label: "자재승인·지급", count: pendingMaterials.length, onClick: () => onOpenMaterials?.() },
    { key: "quotes", label: "견적승인", count: quotesForApproval.length, onClick: () => onOpenQuotes?.() },
    { key: "billings", label: "청구확인", count: unconfirmedBillings.length, onClick: onOpenBillings },
    { key: "unassigned", label: "미배정 고장", count: unassignedFailures.length, onClick: () => onOpenFailures?.("미처리") },
    { key: "selfcheck", label: "자체점검 B·C 할일배정", count: flaggedSelfCheckItems.length, onClick: () => onOpenSelfChecks?.("flags") },
    { key: "overdueUnbilled", label: "지급 후 30일 초과 미청구", count: overdueUnbilled.length, onClick: () => onOpenTodos?.("open") },
  ];

  const ym = TODAY_STR.slice(0, 7);
  // 출석부는 생성 시점(매월 1일)에 활성 호기 전체로 만들어져서, 그 뒤 현장이 계약중지돼도
  // 이미 만들어진 줄은 그대로 남는다 — SelfChecksAdmin.jsx와 동일하게 지금 계약중지인
  // 현장의 줄은 분모·분자 모두에서 제외한다.
  const unitSiteId = new Map(units.map((u) => [u.id, u.siteId]));
  const monthChecks = selfChecks.filter((c) => c.ym === ym && !deadSiteIds.has(unitSiteId.get(c.unitId)));
  const doneChecks = monthChecks.filter((c) => c.status === "완료");

  // 검사유효기간은 units의 DB 캐시를 쓴다 (전 호기 실시간 API 호출 금지 — 트래픽 한도).
  const liveInspections = unitsToInspections(units, sites);
  const liveSiteIds = new Set(liveInspections.map((i) => i.siteId));
  const combinedInspections = [...liveInspections, ...inspections.filter((i) => !liveSiteIds.has(i.siteId))];

  // 금일검사현장: 국가승강기정보센터 API 연동 현장은 제외하고, 관리자가 수기입력한 검사일자(inspections.due_date) 기준으로만 판단한다.
  // 다 같은 날짜라 날짜순 정렬은 의미가 없다 — 방문 예정 시각순(시간 미지정 건은 뒤로),
  // InspectionsAdmin.jsx의 검사도래현장 정렬과 동일 기준.
  const todayInspections = groupBySite(
    inspections
      .filter((i) => i.dueDate === TODAY_STR)
      .sort((a, b) => {
        if (a.dueTime && b.dueTime) return a.dueTime.localeCompare(b.dueTime);
        return a.dueTime ? -1 : b.dueTime ? 1 : 0;
      })
  );

  // 조건부/불합격 카드의 "검사일정"은 관리자가 InspectionsAdmin에서 수기입력한 방문 예정 일시(inspections.due_date/due_time)다
  // — 보완기한(API 검사 유효기간)과는 별개 정보로 함께 보여준다.
  const manualByUnitId = new Map(inspections.filter((i) => i.unitId).map((i) => [i.unitId, i]));
  const manualBySiteId = new Map(inspections.filter((i) => !i.unitId).map((i) => [i.siteId, i]));

  // 보완기한이 61일 이상 남은 건 아직 급하지 않으니 목록에서 뺀다(60일은 노출) — 기한 미정은 계속 노출.
  const flaggedInspections = groupBySite(
    combinedInspections
      .filter((i) => i.result === "conditional" || i.result === "fail")
      .filter((i) => !i.dueDate || Math.ceil((new Date(i.dueDate) - new Date(TODAY_STR)) / 86400000) <= 60)
      .map((i) => {
        const manual = manualByUnitId.get(i.unitId) ?? manualBySiteId.get(i.siteId) ?? null;
        return { ...i, scheduleDate: manual?.dueDate ?? null, scheduleTime: manual?.dueTime ?? null };
      })
      .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
  );

  // 지원요청/운행정지가 걸린 현장 — 카드 배지 표시에만 쓴다 (집중관리현장 편입 기준에서는 빠졌다 — 아래 criticalSites 참고).
  const openEscalations = failures.filter((f) => f.escalation && f.status !== "완료");
  const supportSiteIds = new Set(openEscalations.filter((f) => f.escalation === "지원요청").map((f) => f.siteId));
  const stoppedSiteIds = new Set(openEscalations.filter((f) => f.escalation === "운행정지").map((f) => f.siteId));
  // 최근 14일 고장 목록은 실시간 계산 — 처리완료 여부와 무관하게 누적되어야 하므로
  // 현장에 수동 저장된 failures30d 대신 실제 failures 레코드에서 직접 센다.
  const recentFailuresBySiteId = recentFailuresBySite(failures);
  // 갇힘사고는 재발 횟수와 무관하게 최근 10일 내 1건만 있어도 집중관리 대상 — 10일이 지나면 자동으로 빠진다.
  const entrapmentSiteIds = entrapmentSitesRecent(failures);
  // 집중관리현장: 3회 이상 고장 또는 갇힘사고 걸린 현장 (모바일 홈탭과 동일 기준).
  const criticalSites = sites.filter((s) =>
    (recentFailuresBySiteId.get(s.id)?.length ?? 0) >= 3 || entrapmentSiteIds.has(s.id)
  );

  const engineerName = (id, fallback) => profiles.find((p) => p.id === id)?.name ?? fallback ?? "미배정";

  // 집중관리현장 배지는 호기별로 임계치를 넘긴 것만 골라 보여주는데(recentFailuresBySite가
  // 이미 호기 단위로 걸러둠), 상세내역은 현장 전체 고장을 그냥 다 보여주면 호기 구분 없이
  // 섞여 나온다 — 배지 계산에 쓴 바로 그 배열(recent+trapped)을 그대로 써서 호기를 맞춘다.
  const historyFailures = historySite
    ? [...(recentFailuresBySiteId.get(historySite.id) ?? []), ...(entrapmentSiteIds.get(historySite.id) ?? [])]
        .filter((f, i, arr) => arr.findIndex((x) => x.id === f.id) === i)
        .sort((a, b) => new Date(b.reportedAt) - new Date(a.reportedAt))
    : [];
  // 제목에도 호기를 밝혀서(뱃지가 이미 호기 단위였다는 게 화면에서 바로 보이게) "현장 · 고장내역"만
  // 보고 전체 현장 이력인 줄 오해하지 않게 한다.
  const historyUnitText = [...new Set(historyFailures.map((f) => formatUnitLabel(f.elevatorNo)).filter(Boolean))].join(", ");

  return (
    <div className="max-w-[100rem] mx-auto">
      <div className="flex items-center justify-between mb-1">
        <h1 className="text-xl font-extrabold">대시보드</h1>
        <div className="flex items-center gap-2">
          {LOCATION_TRACKING && <button onClick={() => setStaffMapOpen(true)} className="flex items-center gap-1.5 text-sm font-bold text-blue-700 border border-blue-200 bg-white rounded-xl px-4 py-2.5 whitespace-nowrap">
            <MapPin size={15} /> 지도
          </button>}
          <button onClick={() => setRegistering(true)} className="flex items-center gap-1.5 text-sm font-bold text-white bg-blue-700 rounded-xl px-4 py-2.5 whitespace-nowrap">
            <Plus size={15} /> 고장접수
          </button>
        </div>
      </div>
      <p className="text-xs text-slate-500 mb-6">
        현장 {sites.length} · 호기 {units.filter((u) => u.isActive !== false && !deadSiteIds.has(u.siteId)).length}대 · 기사 {profiles.filter((p) => (p.role === "engineer" || p.admin_tier === "material") && p.is_active !== false).length}명 · 기준일 {TODAY_STR}
      </p>

      {/* 계약 만료 임박 알림 — 종료일 30일 내(만료 포함) */}
      {(() => {
        const expiring = sites.filter((s) => s.isActive !== false && s.contractEnd && s.contractEnd <= addDays(TODAY_STR, 30));
        return expiring.length > 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-6">
            <p className="text-sm font-bold text-amber-700">
              ⚠️ 계약 만료 임박·만료 현장 {expiring.length}곳 — 현장정보에서 재계약을 진행하세요
              <span className="font-semibold text-amber-600"> ({expiring.slice(0, 3).map((s) => s.name).join(", ")}{expiring.length > 3 ? ` 외 ${expiring.length - 3}곳` : ""})</span>
            </p>
          </div>
        ) : null;
      })()}

      {/* 오늘 처리할 것 — 여러 화면에 흩어진 승인대기 큐를 한 곳에서 확인하고 클릭 시 해당 화면으로 바로 이동 */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden mb-6">
        <h2 className="px-5 py-3 text-sm font-bold border-b border-slate-100">오늘 처리할 것</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 divide-x divide-y md:divide-y-0 divide-slate-100">
          {todayQueue.map((q) => (
            <button
              key={q.key}
              onClick={q.onClick}
              disabled={!q.onClick}
              className="flex flex-col items-start gap-0.5 px-4 py-3 text-left hover:bg-slate-50 disabled:hover:bg-transparent"
            >
              <span className="text-xs text-slate-500">{q.label}</span>
              <span className={`text-lg font-extrabold ${q.count ? "text-red-600" : "text-slate-900"}`}>{q.count}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-8">
        <Kpi label="미처리 고장" value={openFailures.length} tone={openFailures.length ? "text-red-600" : "text-slate-900"} />
        <Kpi label="출동/진행 중" value={activeFailures.length} tone="text-amber-600" />
        <Kpi label="자재 지급대기" value={pendingMaterials.length} tone={pendingMaterials.length ? "text-blue-700" : "text-slate-900"} />
        <Kpi label="견적 진행 중" value={activeQuotes.length} />
        <Kpi label="미완료 할일" value={openTodos.length} />
        <Kpi
          label={`자체점검 (${ym})`}
          value={monthChecks.length ? `${doneChecks.length}/${monthChecks.length}` : "미생성"}
          tone={monthChecks.length && doneChecks.length < monthChecks.length ? "text-amber-600" : "text-slate-900"}
        />
        <Kpi label="30일 초과 미청구" value={overdueUnbilled.length} tone={overdueUnbilled.length ? "text-red-600" : "text-slate-900"} />
      </div>

      <WeekStrip data={data} onOpenCalendar={onOpenWorkCalendar} />

      {/* 집중 관리현장 */}
      <section className="bg-red-50 border border-red-200 rounded-xl p-5 mb-6">
        <h2 className="text-sm font-extrabold text-red-700 mb-3">집중관리현장(갇힘·고장다발)</h2>
        {criticalSites.length === 0 ? (
          <p className="text-xs text-red-500">현재 집중 관리 대상 현장이 없습니다.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {criticalSites.map((s) => {
              const stopped = stoppedSiteIds.has(s.id);
              const support = supportSiteIds.has(s.id);
              const trapped = entrapmentSiteIds.get(s.id) ?? [];
              const trappedCount = trapped.length;
              const recent = recentFailuresBySiteId.get(s.id) ?? [];
              const count14d = recent.length;
              // 갇힘사고 1건만으로 편입된 현장은 recent(3회 이상 고장 그룹)엔 안 잡히므로
              // 갇힘사고 목록도 같이 합쳐야 그 호기가 라벨에 나온다.
              const units = [...new Set([...recent, ...trapped].map((f) => formatUnitLabel(f.elevatorNo)).filter(Boolean))];
              const unitText = units.length ? units.join(", ") : formatUnitLabel(s.elevatorNo);
              return (
                <button
                  key={s.id}
                  onClick={() => setHistorySite(s)}
                  className={`flex items-center justify-between bg-white rounded-lg px-3.5 py-2.5 text-left ${stopped ? "border-2 border-red-400" : "border border-red-100"}`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 text-sm truncate">{s.name}{unitText ? ` · ${unitText}` : ""}</p>
                    <p className="text-[11px] text-slate-400 truncate">{s.address}</p>
                  </div>
                  <span className="flex gap-1 shrink-0 ml-2">
                    {trappedCount > 0 && <span className="text-xs font-extrabold text-white bg-red-600 px-2 py-1 rounded-full">갇힘 {trappedCount}회</span>}
                    {support && <span className="text-xs font-extrabold text-amber-600 bg-amber-100 px-2 py-1 rounded-full">지원요청</span>}
                    {stopped && <span className="text-xs font-extrabold text-red-600 bg-red-100 px-2 py-1 rounded-full">운행정지</span>}
                    {count14d > 0 && <span className="text-xs font-extrabold text-red-600 bg-red-100 px-2 py-1 rounded-full">고장 {count14d}회</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 실시간 고장 현황 — 최근 고장처리 현황이 빠지면서 전체 너비로 확장 */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <h2 className="px-5 py-3 text-sm font-bold border-b border-slate-100">실시간 고장 현황 · 미처리 {liveFailures.length}건</h2>
        {liveFailures.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-10">현재 처리 중인 고장이 없습니다</p>
        ) : (
          <div className="overflow-x-auto"><table className="w-full min-w-[54rem] text-sm">
            <thead>
              <tr className="text-xs text-slate-400 border-b border-slate-100">
                <th className="text-left pl-5 pr-2 py-2 font-semibold">접수</th>
                <th className="text-left px-1 py-2 font-semibold">현장 · 호기</th>
                <th className="text-left px-2 py-2 font-semibold w-[30%]">증상</th>
                <th className="text-left px-2 py-2 font-semibold">담당 기사</th>
                <th className="text-left px-2 py-2 font-semibold">배정 기사</th>
                <th className="text-left px-2 py-2 font-semibold">출동</th>
                <th className="text-left px-2 py-2 font-semibold">도착</th>
                <th className="text-right px-5 py-2 font-semibold">상태</th>
              </tr>
            </thead>
            <tbody>
              {liveFailures.map((f) => {
                const loc = unitLabel(units, sites, f.unitId, f.siteName, f.elevatorNo);
                const stateCls = f.status === "진행중" ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-600";
                return (
                  <tr key={f.id} className="border-b border-slate-50 cursor-pointer hover:bg-slate-50" onClick={() => setFailureDetail(f)}>
                    <td className="pl-5 pr-2 py-2.5 text-slate-500 whitespace-nowrap">{f.reportedAt}</td>
                    <td className="px-1 py-2.5 font-semibold whitespace-nowrap">{loc.site} · {unitWithPlace(loc)}</td>
                    <td className="px-2 py-2.5 text-slate-600">{f.errorCode}</td>
                    <td className="px-2 py-2.5 whitespace-nowrap">{loc.siteObj?.assignedEngineers?.length ? loc.siteObj.assignedEngineers.join(", ") : "미배정"}</td>
                    <td className="px-2 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <span className="text-slate-700 font-semibold mr-2">{engineerName(f.assigneeId, f.assignee)}</span>
                      <button
                        onClick={() => setReassignTarget({ failure: f, siteObj: loc.siteObj })}
                        className="text-xs font-bold text-blue-700 border border-blue-200 rounded-lg px-2 py-1 hover:bg-blue-50"
                      >
                        재배정
                      </button>
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap text-slate-500">{f.dispatchedAt || "-"}{f.dispatchedAt && f.etaMinutes ? ` (${f.etaMinutes}분후)` : ""}</td>
                    <td className="px-2 py-2.5 whitespace-nowrap text-slate-500">{f.arrivalTime || "-"}</td>
                    <td className="px-5 py-2.5 text-right">
                      <span className={`text-xs font-bold px-2 py-1 rounded-full ${stateCls}`}>
                        {f.escalation ? `${f.status}·${f.escalation}` : f.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </section>

      {/* 최근 고장처리 현황(1주일) — 금일검사현장 위로 이동 */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden mt-6">
        <h2 className="px-5 py-3 text-sm font-bold border-b border-slate-100">최근 고장처리 현황 (1주일)</h2>
        {recentWeekFailures.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-10">최근 1주일간 접수된 고장이 없습니다</p>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2">
            {recentWeekFailures.map((f) => {
              const loc = unitLabel(units, sites, f.unitId, f.siteName, f.elevatorNo);
              const stateCls =
                f.status === "완료" ? "bg-emerald-50 text-emerald-700" :
                f.status === "진행중" ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-600";
              return (
                <li
                  key={f.id}
                  onClick={() => setFailureDetail(f)}
                  className="flex items-center justify-between px-5 py-2.5 border-b border-slate-50 text-sm gap-2 cursor-pointer hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{loc.site} · {loc.unit}</p>
                    <p className="text-[11px] text-slate-400 truncate">{f.reportedAt} · {f.errorCode}</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      담당 {loc.siteObj?.assignedEngineers?.length ? loc.siteObj.assignedEngineers.join(", ") : "미배정"} · 배정 {engineerName(f.assigneeId, f.assignee)}
                    </p>
                  </div>
                  <span className={`text-xs font-bold px-2 py-1 rounded-full shrink-0 ${stateCls}`}>
                    {f.escalation ? `${f.status}·${f.escalation}` : f.status}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 금일검사현장 — 조건부/불합격 현장 위로 이동 */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden mt-6">
        <h2 className="px-5 py-3 text-sm font-bold border-b border-slate-100">금일검사현장</h2>
        {todayInspections.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-10">오늘 예정된 검사가 없습니다</p>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2">
            {todayInspections.map((i) => (
              <li key={i.id} className="flex items-center justify-between px-5 py-2.5 border-b border-slate-50 text-sm gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{i.siteName} · {i.elevatorNo}</p>
                  <p className="text-[11px] text-slate-400 truncate">{stripCityPrefix(siteById.get(i.siteId)?.address)}</p>
                </div>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs text-slate-400">{i.type}</span>
                  <span className="text-xs font-bold text-blue-700 whitespace-nowrap">{i.dueTime || shortDate(i.dueDate)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 조건부/불합격 현장 */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden mt-6">
        <h2 className="px-5 py-3 text-sm font-bold border-b border-slate-100 flex items-center gap-1.5">
          <AlertOctagon size={14} className="text-red-600" /> 조건부/불합격 현장 · 보완조치 필요
        </h2>
        {flaggedInspections.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-10">조건부·불합격 현장이 없습니다</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-4">
            {flaggedInspections.map((i) => {
              const isLive = i.id?.startsWith("unit-");
              return (
                <div
                  key={i.id}
                  onClick={isLive ? () => setFailTarget(i) : undefined}
                  className={`bg-red-50 border border-red-100 rounded-lg px-3 py-2 space-y-0.5 ${isLive ? "cursor-pointer hover:bg-red-100" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-800 truncate min-w-0">{i.siteName} · {i.elevatorNo}</p>
                    <div className="shrink-0 flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">{i.type}</span>
                      <Badge result={i.result} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-400 truncate min-w-0">{stripCityPrefix(siteById.get(i.siteId)?.address)}</p>
                    <span className="shrink-0 text-xs font-bold text-blue-700">보완기한 {i.dueDate ? shortDate(i.dueDate) : "미정"}</span>
                  </div>
                  {(i.notes || i.scheduleTime) && (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {i.notes && <p className="text-[11px] text-red-600">{i.notes}</p>}
                      </div>
                      {i.scheduleTime && (
                        <span className="shrink-0 ml-2 text-[11px] text-blue-600 font-semibold text-right">검사일정 {i.scheduleTime}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 집중관리현장 -> 고장내역 */}
      {historySite && (
        <Modal title={`${historySite.name}${historyUnitText ? ` · ${historyUnitText}` : ""} · 고장내역`} onClose={() => setHistorySite(null)} wide>
          {historyFailures.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-10">고장 이력이 없습니다</p>
          ) : (
            <div className="space-y-2">
              {historyFailures.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFailureDetail(f)}
                  className="w-full text-left border border-slate-200 rounded-xl p-3 hover:bg-slate-50"
                >
                  <div className="flex items-center justify-between mb-1">
                    <p className="font-bold text-slate-800 text-sm">{f.errorCode}{f.elevatorNo ? ` · ${formatUnitLabel(f.elevatorNo)}` : ""}</p>
                    <StatusBadge tone={f.status === "완료" ? "green" : f.status === "진행중" ? "amber" : "red"}>
                      {f.escalation ? `${f.status}·${f.escalation}` : f.status}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-slate-500">{f.reportedAt} 접수 · {f.assignee ?? "미배정"}</p>
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}

      {/* 고장상세내역 */}
      {failureDetail && (
        <Modal title="고장상세내역" onClose={() => setFailureDetail(null)}>
          <FailureDetailContent f={failureDetail} units={units} sites={sites} profiles={profiles} />
          <FailureCancelPanel failure={failureDetail} setData={setData} onDone={() => setFailureDetail(null)} />
        </Modal>
      )}

      {failTarget && <InspectionFailDetailSheet inspection={failTarget} onClose={() => setFailTarget(null)} Container={Modal} />}

      {registering && <RegisterFailureModal data={data} onClose={() => setRegistering(false)} onCreate={createFailure} />}

      {reassignTarget && (
        <ReassignModal
          failure={reassignTarget.failure}
          siteObj={reassignTarget.siteObj}
          engineers={engineers}
          engineerJobs={engineerJobs}
          failures={failures}
          onAssign={assign}
          onClose={() => setReassignTarget(null)}
        />
      )}

      {LOCATION_TRACKING && staffMapOpen && (
        <Modal title="지도" onClose={() => setStaffMapOpen(false)} wide="2xl">
          <EngineerLocationMap engineers={engineers} engineerJobs={engineerJobs} heightClass="h-[78vh]" alwaysShowLabels />
        </Modal>
      )}
    </div>
  );
}
