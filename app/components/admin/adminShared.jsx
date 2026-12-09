"use client";

// 관리자 콘솔 공용 헬퍼 — 표기(호기·담당자)는 v2 FK 우선, 옛 라벨 fallback.
import { useState, useRef, createContext } from "react";
import { createPortal } from "react-dom";
import { X, ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight, Pencil, Paperclip, Camera as CameraIcon, Image as ImageIcon, Download, Trash2, Search } from "lucide-react";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { downloadPhoto, downloadPhotosAsZip, extOf, isVideoUrl } from "@/lib/photos";
import { shortDate, parseShortDate, autoFormatShortDate, formatUnitLabel, sortEngineersByDistance, busyStatusOf, handleFormattedInputChange } from "@/lib/utils";
import { confirmAsync } from "@/app/components/ConfirmHost";
import { PhotoLightboxPane, Sheet, VideoThumb } from "@/app/components/ui";
import { usePhotoLightboxGestures } from "@/app/hooks/usePhotoLightboxGestures";

export const inputCls = "border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white w-full focus:outline-none focus:ring-2 focus:ring-blue-500";

// 콘솔 로그인 관리자 정보 — tier: 'super'(최고관리자) | 'manager'(중간관리자).
// 로그인 꺼진(배포본·dev) 상태에선 tier='super'로 줘서 기존 동작을 유지한다.
// 최고관리자 전용 기능은 useContext(AdminAuthContext).tier === 'super' 로 잠근다.
export const AdminAuthContext = createContext({ tier: "super", name: "", signOut: () => {} });

// 기록의 위치 표기: unitId → "현장 · N호기", 없으면 옛 텍스트
export function locOf(data, unitId, fallbackSiteName, fallbackLabel) {
  const u = data.units.find((x) => x.id === unitId);
  if (!u) return [fallbackSiteName, fallbackLabel].filter(Boolean).join(" · ") || "-";
  const s = data.sites.find((x) => x.id === u.siteId);
  return `${s?.name ?? fallbackSiteName ?? "-"} · ${u.unitNo}`;
}

// 검색어와 일치하는 부분을 강조 표시 — 현장정보 검색 결과에서 실제로 어디가 일치했는지
// 텍스트 안에 바로 보여주는 용도(siteMatchReasons가 "어떤 필드가" 맞았는지 알려준다면, 이건
// "그 필드의 어느 글자가" 맞았는지 보여준다). query가 비어 있으면 원문(또는 "-") 그대로.
export function Highlight({ text, query }) {
  const t = text == null ? "" : String(text);
  const q = (query ?? "").trim();
  if (!t) return "-";
  if (!q) return t;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = t.split(new RegExp(`(${escaped})`, "gi"));
  if (parts.length === 1) return t;
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase()
      ? <mark key={i} className="bg-blue-200 text-blue-900 rounded px-0.5">{part}</mark>
      : part
  );
}

// 현장명만: unitId → 현장명, 없으면 옛 텍스트
export function siteOf(data, unitId, fallbackSiteName) {
  const u = data.units.find((x) => x.id === unitId);
  if (!u) return fallbackSiteName ?? "-";
  return data.sites.find((x) => x.id === u.siteId)?.name ?? fallbackSiteName ?? "-";
}

// 호기만: unitId → 호기명, 없으면 옛 텍스트(N호기로 정규화)
export function unitOf(data, unitId, fallbackLabel) {
  const u = data.units.find((x) => x.id === unitId);
  if (u) return u.unitNo;
  return fallbackLabel ? formatUnitLabel(fallbackLabel) : "-";
}

// 현장 주소: unitId로 site를 찾고, 없으면 옛 현장명 텍스트로 매칭
export function addressOf(data, unitId, fallbackSiteName) {
  const u = data.units.find((x) => x.id === unitId);
  const s = u ? data.sites.find((x) => x.id === u.siteId) : data.sites.find((x) => x.name === fallbackSiteName);
  return s?.address || "-";
}

// 담당자 표기: profileId → 이름, 없으면 옛 이름 텍스트
export function personOf(data, profileId, fallbackName) {
  return data.profiles.find((p) => p.id === profileId)?.name ?? fallbackName ?? "-";
}

// 지급완료 처리 시 만들어지는 연결 할 일(todos)의 담당자 — 자재신청·견적요청 둘 다
// 요청 자체엔 담당기사 컬럼이 없고 todos.assignee(_id)에만 있어서(견적은 담당 기사
// 여러 명 가능) 여기서 조인해 이름을 뽑는다. MaterialsAdmin.jsx·QuotesAdmin.jsx 공용.
export function assigneeNames(data, key, requestId) {
  const linked = (data.todos ?? []).filter((t) => t[key] === requestId && t.source !== "waste_return");
  if (!linked.length) return null;
  return linked.map((t) => personOf(data, t.assigneeId, t.assignee)).join(", ");
}

// 자재/견적 완료 후 실제 "교체완료" 여부 — 정상 완료 경로인 기사 비용청구가 들어오면
// 연결된 할 일(todos)의 done이 true가 된다(TodosAdmin.jsx 참고). 담당자가 여러 명인
// 견적은 전원이 청구를 마쳐야 교체완료로 본다. MaterialsAdmin.jsx·QuotesAdmin.jsx 공용.
export function billingCompleteFor(todos, key, requestId) {
  const linked = todos.filter((t) => t[key] === requestId && t.source !== "waste_return");
  return linked.length > 0 && linked.every((t) => t.done);
}

// 발송 이력(sendLog) 중 가장 최근 발송일만 날짜로 — 목록 표에 쓰는 짧은 표기.
export function lastSentDate(q) {
  const log = q.sendLog ?? [];
  if (!log.length) return "-";
  const latest = log.reduce((a, b) => (new Date(a.sentAt) > new Date(b.sentAt) ? a : b));
  return shortDate(latest.sentAt.slice(0, 10));
}

// 발송 이력을 화면이 쓰기 좋은 데이터로 — 같은 시각(=한 번의 발송 동작)끼리 묶는다.
// 상태 판정은 발송 현황 패널과 같은 기준이다: 10분 넘게 결과가 없으면 정상이 아니다.
export function sentGroups(q) {
  const log = q?.sendLog ?? q?.send_log ?? [];
  const groups = new Map();
  for (const e of log) {
    if (!groups.has(e.sentAt)) groups.set(e.sentAt, []);
    groups.get(e.sentAt).push(e);
  }
  return Array.from(groups.entries())
    .sort((a, b) => new Date(b[0]) - new Date(a[0]))
    .map(([sentAt, entries]) => ({
      date: shortDate(sentAt.slice(0, 10)),
      entries: entries.map((e) => {
        const stale = (e.channel === "kakao" || e.channel === "sms")
          && e.status !== "delivered" && e.status !== "failed"
          && Date.now() - new Date(e.sentAt).getTime() >= 600000;
        // 알림톡이 거부되면 솔라피가 같은 내용을 문자로 대체발송한다 — 그 결과를 따로 보여준다.
        const fb = e.fallback;
        return {
          ...e,
          tone: e.status === "delivered" ? "green" : e.status === "failed" || stale ? "red" : "amber",
          label: e.status === "delivered" ? "발송 완료"
            : e.status === "failed" ? `발송 거부${e.statusMessage ? ` · ${e.statusMessage}` : ""}`
            : stale ? "결과 없음" : "확인 중",
          fallbackTone: !fb ? null : fb.status === "delivered" ? "green" : fb.status === "failed" ? "red" : "amber",
          fallbackLabel: !fb ? null
            : fb.status === "delivered" ? "문자 대체발송 완료"
            : fb.status === "failed" ? `문자 대체발송 실패${fb.statusMessage ? ` · ${fb.statusMessage}` : ""}`
            : "문자 대체발송 확인 중",
        };
      }),
    }));
}

// 발송 이력(sendLog) 전체를 같은 시각(=같은 발송 동작)끼리 묶어 한 줄씩 —
// "26.07.28 이메일(a@b.com), 알림톡(010-0000-0000)" 형식. 여러 번 발송했으면 여러 줄.
export function sentHistory(q) {
  const log = q.sendLog ?? [];
  if (!log.length) return [];
  const groups = new Map();
  for (const entry of log) {
    if (!groups.has(entry.sentAt)) groups.set(entry.sentAt, []);
    groups.get(entry.sentAt).push(entry);
  }
  return Array.from(groups.entries())
    .sort((a, b) => new Date(b[0]) - new Date(a[0]))
    .map(([sentAt, entries]) => {
      // 알림톡은 "보냈다"와 "도착했다"가 다르다 — 웹훅(app/api/solapi-webhook)이 채워준
      // status를 함께 보여줘야 미가입·차단으로 못 받은 건을 알아챌 수 있다.
      const parts = entries.map((e) => {
        const name = e.channel === "email" ? "이메일" : e.channel === "sms" ? "문자" : "알림톡";
        // 기호(✓·✗)를 섞으면 작게 보일 때 뭘 뜻하는지 알기 어렵다 — 말로 쓴다.
        // 배지로 보여줄 수 있는 자리(상세)는 SentHistory 컴포넌트를 쓰고, 여기는 한 줄 요약용이다.
        const mark = (e.channel !== "kakao" && e.channel !== "sms") || !e.status ? ""
          : e.status === "delivered" ? " · 발송완료"
          : e.status === "failed" ? ` · 발송거부(${e.statusMessage ?? "사유미상"})`
          : " · 확인중";
        // 알림톡 거부 시 문자로 대체발송된 결과까지 한 줄에 같이 보여준다.
        const fbMark = !e.fallback ? ""
          : e.fallback.status === "delivered" ? " → 문자발송완료"
          : e.fallback.status === "failed" ? ` → 문자발송실패(${e.fallback.statusMessage ?? "사유미상"})`
          : " → 문자확인중";
        return `${name}(${e.target})${mark}${fbMark}`;
      });
      return `${shortDate(sentAt.slice(0, 10))} ${parts.join(", ")}`;
    });
}

const TONES = {
  red: "bg-red-50 text-red-600",
  amber: "bg-amber-50 text-amber-700",
  green: "bg-emerald-50 text-emerald-700",
  blue: "bg-blue-50 text-blue-700",
  indigo: "bg-indigo-50 text-indigo-700",
  purple: "bg-purple-50 text-purple-700",
  cyan: "bg-cyan-50 text-cyan-700",
  slate: "bg-slate-100 text-slate-500",
};

export function StatusBadge({ tone = "slate", children }) {
  return <span className={`text-xs font-bold px-2 py-1 rounded-full whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}

// 발송 이력 — 날짜별로 한 줄, 채널마다 배지.
// 예전엔 "알림톡(010-…) ✓수신" 처럼 글자에 기호를 섞어 썼는데, 한 줄에 다 밀어넣으니
// 성공·실패가 눈에 안 들어왔다. 상태는 색으로, 수단·번호는 글자로 나눈다.
export function SentHistory({ log }) {
  const groups = sentGroups(log);
  if (!groups.length) return <p className="font-semibold text-slate-800">-</p>;
  return (
    <div className="space-y-1.5">
      {groups.map((g, i) => (
        <div key={i} className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-slate-400 tabular-nums">{g.date}</span>
          {g.entries.map((e, j) => (
            <span key={j} className="inline-flex items-center gap-1">
              <span className="text-xs font-semibold text-slate-700">
                {e.channel === "email" ? "이메일" : e.channel === "sms" ? "문자" : "알림톡"}
                <span className="ml-1 font-normal text-slate-400">{e.target}</span>
              </span>
              {(e.channel === "kakao" || e.channel === "sms") && (
                <StatusBadge tone={e.tone}>{e.label}</StatusBadge>
              )}
              {e.fallbackLabel && <StatusBadge tone={e.fallbackTone}>{e.fallbackLabel}</StatusBadge>}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

// rawBody: 호출부가 <tbody>를 직접 넣는다 — 한 건이 여러 행으로 나뉠 때 그 묶음을 tbody로
// 감싸면 CSS만으로 묶음 전체에 마우스오버 강조를 줄 수 있다(표 전체 재렌더 없이).
export function AdminTable({ head, children, minWidth = "48rem", rawBody = false }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead>
          <tr className="text-xs text-slate-400 border-b border-slate-100">
            {head.map((h, i) => (
              <th key={i} className={`px-3 py-2.5 font-semibold whitespace-nowrap ${i === 0 ? "pl-5 text-left" : "text-left"}`}>{h}</th>
            ))}
          </tr>
        </thead>
        {rawBody ? children : <tbody>{children}</tbody>}
      </table>
    </div>
  );
}

export function FilterPills({ options, value, onChange }) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)}
          className={`text-xs font-bold rounded-full px-3 py-1.5 border ${
            value === o.value ? "bg-blue-700 text-white border-blue-700" : "bg-white text-slate-500 border-slate-200"
          }`}>
          {o.label}{o.count != null ? ` ${o.count}` : ""}
        </button>
      ))}
    </div>
  );
}

// 현장 선택 자동완성 — 드롭다운 대신 이름·주소로 검색해서 고르는 입력창. 고장접수(FailuresAdmin)
// 현장 선택에서 처음 만들었고, 할일배정 등 현장 select를 쓰는 다른 폼에서도 재사용한다.
export function SiteAutocomplete({ sites, value, onChange }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = sites.find((s) => s.id === value);
  const q = query.trim().toLowerCase();
  const filtered = sites.filter((s) => (s.name ?? "").toLowerCase().includes(q) || (s.address ?? "").toLowerCase().includes(q));

  return (
    <div className="relative">
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          className={`${inputCls} pl-8`}
          placeholder="현장명·주소 검색"
          value={open ? query : selected?.name ?? ""}
          onFocus={() => { setOpen(true); setQuery(""); }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {open && (
        <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
          {filtered.map((s) => (
            <button
              key={s.id}
              type="button"
              onMouseDown={() => { onChange(s.id); setOpen(false); }}
              className="w-full text-left px-3 py-2.5 text-sm hover:bg-slate-50 border-b border-slate-50 last:border-0"
            >
              <span className="font-semibold text-slate-700">{s.name}</span>
              <span className="text-slate-400 text-xs ml-1.5">{s.address}</span>
            </button>
          ))}
          {filtered.length === 0 && <p className="text-xs text-slate-400 text-center py-3">검색 결과가 없습니다</p>}
        </div>
      )}
    </div>
  );
}

// 모달 바깥 배경을 "클릭"해야만 닫히게 한다 — mousedown과 mouseup의 대상이 다르면 브라우저는
// click 이벤트를 둘의 공통 조상(=배경 div)에서 바로 쏘는데, 입력창 안 글자를 드래그 선택하다가
// 배경 위에서 손을 떼는 것도 여기 해당돼서 안쪽 div의 stopPropagation을 건너뛰고 모달이 닫혔다.
// mousedown이 배경 자신에서 시작했을 때만 닫히게 해서 이 경우를 걸러낸다.
export function useBackdropClose(onClose) {
  const downOnSelf = useRef(false);
  return {
    onMouseDown: (e) => { downOnSelf.current = e.target === e.currentTarget; },
    onClick: (e) => { if (downOnSelf.current && e.target === e.currentTarget) onClose(); },
  };
}

// PC용 중앙 모달 (관리자 콘솔 최초의 상세보기 팝업 패턴 — 모바일 Sheet와 별개).
export function Modal({ title, onClose, children, wide }) {
  const widthCls = wide === "2xl" ? "max-w-[88rem]" : wide === "xl" ? "max-w-5xl" : wide === "md" ? "max-w-[44rem]" : wide ? "max-w-3xl" : "max-w-lg";
  // overscroll-contain — 안쪽 스크롤이 끝(위/아래)에 닿아도 그 다음 휠 동작이 뒤 배경으로
  // 안 넘어가게 막는다(스크롤 체이닝 차단). overflow-y-auto가 없으면 이 속성이 의미가 없어
  // 바깥 배경(패딩 부분)에도 같이 넣어준다.
  return (
    <div className="fixed inset-0 lg:left-56 z-40 flex items-center justify-center bg-black/40 p-6 overflow-y-auto overscroll-contain" {...useBackdropClose(onClose)}>
      <div
        className={`bg-white rounded-2xl shadow-2xl max-h-[85vh] flex flex-col w-full ${widthCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <h2 className="font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

// 계약서·지급대장 등 첨부파일 뷰어 — 클릭해서 새 탭을 열 필요 없이 바로 보여주고,
// 여러 장이면 좌우로 넘기고, 다운로드·삭제·추가까지 한 곳에서 한다 (현장정보 계약서와 인사관리 첨부 공통 사용).
export function FileCarousel({ urls, accept = "image/*,.pdf", uploadLabel = "파일 첨부 (사진/PDF)", height = "h-[60vh]", onUpload, onSave, onUploadOne, chooser = true, layout = "carousel" }) {
  const fileInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [idx, setIdx] = useState(0);
  const [viewerIndex, setViewerIndex] = useState(null);
  const current = urls[Math.min(idx, urls.length - 1)];
  const isPdf = (current ?? "").toLowerCase().includes(".pdf");
  // 사진만 받는 곳(부품현황 등)에서만 카메라/사진첩 선택 시트 + 크게보기를 켠다 — PDF도 받는
  // 곳(계약서 등)은 카메라 촬영이 의미 없고, PDF가 섞여 있으면 크게보기 인덱스가 어긋난다.
  const photoOnly = accept === "image/*";

  async function uploadFiles(fileList) {
    const files = [...(fileList ?? [])];
    if (files.length === 0) return;
    setUploading(true);
    let currentUrls = urls;
    for (const file of files) {
      try {
        const url = await onUpload(file);
        currentUrls = [...currentUrls, url];
        setIdx(currentUrls.length - 1);
        // onUploadOne이 있으면(부품현황처럼 사진 1장=DB 1행) 그걸로 한 장씩 즉시 저장한다.
        // 카메라 촬영은 앱이 백그라운드로 밀려 중간에 실행이 끊기기 쉬운데(특히 모바일),
        // 예전처럼 배치가 다 끝난 뒤 onSave를 한 번만 부르면 이미 스토리지엔 올라간
        // 사진이 DB엔 기록 안 된 채로 통째로 유실됐다. onUploadOne은 diff 없이 그 한
        // 장만 바로 저장하니 "이전 urls 대비 새 항목" 비교(onSave)가 겪던 낡은 urls
        // 기준 중복 기록 문제도 없다.
        if (onUploadOne) await onUploadOne(url);
      } catch (err) {
        alert("업로드 실패: " + (err.message ?? "알 수 없는 오류"));
      }
    }
    if (!onUploadOne && currentUrls.length !== urls.length) await onSave(currentUrls);
    setUploading(false);
  }

  function handleFile(e) {
    // input.value를 지우면 브라우저가 input.files를 새 빈 FileList로 바꾸므로,
    // 반드시 먼저 배열로 복사해 둔 다음에 지워야 한다(순서 반대로 하면 일부
    // 환경에서 파일이 안 잡힌 채로 넘어간다 — MultiPhotoUpload와 동일한 순서로 맞춤).
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    uploadFiles(files);
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragOver(false);
    uploadFiles(e.dataTransfer.files);
  }

  const dragProps = {
    onDragOver: (e) => { e.preventDefault(); setDragOver(true); },
    onDragLeave: () => setDragOver(false),
    onDrop: handleDrop,
  };

  async function removeCurrent() {
    if (!(await confirmAsync("이 파일을 삭제할까요?"))) return;
    const next = urls.filter((_, i) => i !== idx);
    await onSave(next);
    setIdx((i) => Math.max(0, Math.min(i, next.length - 1)));
  }

  // grid 모드 전용 — 라이트박스에서 삭제를 확정했을 때 호출된다. 확인 대화상자는
  // PhotoLightbox의 onDelete 핸들러가 이미 띄우고 난 뒤라 여기서는 바로 지운다.
  async function deleteAt(i) {
    const next = urls.filter((_, idx2) => idx2 !== i);
    await onSave(next);
    if (next.length === 0) setViewerIndex(null);
    else setViewerIndex((v) => Math.min(v, next.length - 1));
  }

  function openPicker() {
    if (photoOnly && chooser) setChoosing(true);
    else if (photoOnly) galleryInputRef.current?.click();
    else fileInputRef.current?.click();
  }

  // 일반 <input capture> 방식은 카메라 앱을 여는 동안 우리 앱이 백그라운드로 밀려나는데,
  // 안드로이드가 메모리 부족 시 그 사이 프로세스를 죽여버려 돌아왔을 때 앱이 꺼진 것처럼
  // 보이는 문제가 있었다(실제 보고됨) — Capacitor Camera 플러그인은 이 경우를 견디도록
  // 설계돼 있어 그걸로 대체한다. 웹(비앱 브라우저)에서도 같은 API가 파일 입력으로
  // 자동 대체돼 그대로 동작한다.
  async function takePhoto() {
    try {
      const photo = await Camera.getPhoto({ quality: 90, resultType: CameraResultType.Uri, source: CameraSource.Camera });
      const res = await fetch(photo.webPath);
      const blob = await res.blob();
      const ext = photo.format || "jpeg";
      const file = new File([blob], `camera-${Date.now()}.${ext}`, { type: blob.type || `image/${ext}` });
      await uploadFiles([file]);
    } catch {
      // 촬영 취소도 여기로 들어온다 — 조용히 무시(기존 <input capture> 취소 시와 동일한 동작).
    }
  }

  const pickerInputs = photoOnly ? (
    <input ref={galleryInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFile} />
  ) : (
    <input ref={fileInputRef} type="file" accept={accept} className="hidden" onChange={handleFile} />
  );

  const chooserSheet = chooser && choosing && (
    <Sheet title="사진 추가" onClose={() => setChoosing(false)}>
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => { setChoosing(false); takePhoto(); }}
          className="w-full flex items-center gap-2.5 text-sm font-bold text-slate-800 bg-slate-100 rounded-xl px-4 py-3.5 active:bg-slate-200"
        >
          <CameraIcon size={18} /> 카메라로 촬영
        </button>
        <button
          type="button"
          onClick={() => { setChoosing(false); galleryInputRef.current?.click(); }}
          className="w-full flex items-center gap-2.5 text-sm font-bold text-slate-800 bg-slate-100 rounded-xl px-4 py-3.5 active:bg-slate-200"
        >
          <ImageIcon size={18} /> 사진첩에서 선택
        </button>
      </div>
    </Sheet>
  );

  if (layout === "grid") {
    return (
      <div className="space-y-2">
        {pickerInputs}
        <div
          {...dragProps}
          className={`relative grid gap-2 rounded-xl ${dragOver ? "ring-2 ring-blue-300 bg-blue-50/40" : ""}`}
          style={{ gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))" }}
        >
          {dragOver && (
            <div className="absolute inset-0 z-20 rounded-xl bg-blue-50/90 flex items-center justify-center text-xs font-bold text-blue-600 pointer-events-none">
              여기에 놓기
            </div>
          )}
          {urls.map((url, i) => (
            <button
              key={`${url}-${i}`}
              type="button"
              onClick={() => setViewerIndex(i)}
              className="aspect-square rounded-xl overflow-hidden border border-slate-200"
            >
              <img src={url} loading="lazy" decoding="async" alt="사진" className="w-full h-full object-cover" />
            </button>
          ))}
          <button
            type="button"
            onClick={openPicker}
            disabled={uploading}
            className="aspect-square rounded-xl border-2 border-dashed border-slate-300 text-slate-400 flex flex-col items-center justify-center gap-1 disabled:opacity-50 hover:border-blue-400 hover:text-blue-500 hover:bg-blue-50"
          >
            <Paperclip size={16} />
            <span className="text-[10px] font-semibold">{uploading ? "업로드 중..." : "추가"}</span>
          </button>
        </div>
        {chooserSheet}
        {viewerIndex != null && (
          <PhotoLightbox
            urls={urls}
            index={viewerIndex}
            onIndexChange={setViewerIndex}
            onClose={() => setViewerIndex(null)}
            onDelete={() => deleteAt(viewerIndex)}
          />
        )}
      </div>
    );
  }

  if (urls.length === 0) {
    return (
      <>
        {pickerInputs}
        <button
          type="button"
          onClick={openPicker}
          disabled={uploading}
          {...dragProps}
          className={`w-full border-2 border-dashed rounded-xl py-8 flex flex-col items-center gap-1.5 disabled:opacity-50 ${dragOver ? "border-blue-400 bg-blue-50 text-blue-500" : "border-slate-300 text-slate-500"}`}
        >
          <Paperclip size={22} />
          <span className="text-xs font-semibold">{uploading ? "업로드 중..." : dragOver ? "여기에 놓기" : `${uploadLabel} (끌어다 놓기 가능)`}</span>
        </button>
        {chooserSheet}
      </>
    );
  }

  return (
    <div className="space-y-3">
      <div
        {...dragProps}
        className={`relative bg-slate-50 border rounded-xl overflow-hidden ${height} flex items-center justify-center ${dragOver ? "border-blue-400 ring-2 ring-blue-200" : "border-slate-200"}`}
      >
        {dragOver && (
          <div className="absolute inset-0 z-20 bg-blue-50/90 flex items-center justify-center text-sm font-bold text-blue-600">
            여기에 놓기
          </div>
        )}
        {urls.length > 1 && (
          <span className="absolute top-2 right-2 z-10 text-[11px] font-bold text-white bg-black/50 rounded-full px-2 py-0.5">{idx + 1}/{urls.length}</span>
        )}
        {isPdf ? (
          <iframe src={current} className="w-full h-full" title="첨부파일" />
        ) : (
          <img
            src={current}
            alt="첨부파일"
            className={`max-w-full max-h-full object-contain ${photoOnly ? "cursor-pointer" : ""}`}
            onClick={photoOnly ? () => setViewerIndex(idx) : undefined}
          />
        )}
        {urls.length > 1 && (
          <>
            <button
              onClick={() => setIdx((i) => (i - 1 + urls.length) % urls.length)}
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-lg font-bold text-slate-600 bg-white/90 border border-slate-200 rounded-full shadow"
            >
              ‹
            </button>
            <button
              onClick={() => setIdx((i) => (i + 1) % urls.length)}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-lg font-bold text-slate-600 bg-white/90 border border-slate-200 rounded-full shadow"
            >
              ›
            </button>
          </>
        )}
      </div>
      <div className="flex items-center justify-between">
        <button onClick={removeCurrent} className="text-xs font-bold text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-1.5">
          삭제
        </button>
        {pickerInputs}
        <button
          type="button"
          onClick={openPicker}
          disabled={uploading}
          className="flex items-center gap-1 text-xs font-bold text-blue-700 border border-blue-200 rounded-lg px-3 py-1.5 disabled:opacity-50"
        >
          <Paperclip size={13} /> {uploading ? "업로드 중..." : "추가"}
        </button>
      </div>
      {chooserSheet}
      {photoOnly && viewerIndex != null && (
        <PhotoLightbox urls={urls} index={viewerIndex} onIndexChange={setViewerIndex} onClose={() => setViewerIndex(null)} />
      )}
    </div>
  );
}

// 재배정 팝업 — 배정 기사 select를 누르면 바로 바뀌던 것 대신, 버튼을 눌러야 여는 확인 단계.
// 모바일 AssignEngineerSheet와 같은 기준(바쁜 기사 경고, 미배정 알림 문구)으로 확인 팝업을 띄운다.
// 대시보드 실시간 고장 현황·고장관리 표 양쪽에서 공유.
export function ReassignModal({ failure, siteObj, engineers, engineerJobs, failures, onAssign, onClose }) {
  const rows = sortEngineersByDistance(engineers, siteObj);
  async function pick(name) {
    const st = name ? busyStatusOf(failures, name) : null;
    const msg = !name
      ? "미배정 하시겠습니까?\n모든 직원에게 알림이 갑니다."
      : st
        ? `${name}님은 지금 ${st}입니다.\n그래도 이 건을 배정할까요?`
        : `${name}으로 배정하시겠습니까?`;
    if (!(await confirmAsync(msg))) return;
    onAssign(failure, name);
    onClose();
  }
  return (
    <Modal title={`재배정 — ${failure.siteName}${failure.elevatorNo ? ` · ${formatUnitLabel(failure.elevatorNo)}` : ""}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => pick(null)} className="py-3 rounded-xl text-sm font-bold border text-red-500 border-red-200 bg-white hover:bg-red-50">
          미배정으로
        </button>
        {rows.map(({ engineer: p, km }) => {
          const job = engineerJobs.get(p.name);
          return (
            <button
              key={p.id}
              onClick={() => pick(p.name)}
              className="py-3 rounded-xl text-sm font-bold border text-slate-700 border-slate-200 bg-white hover:bg-blue-50"
            >
              {p.name}{km != null ? ` (${km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`})` : ""}
              {job && <span className="block text-[10px] font-normal text-slate-400 mt-0.5">{job.siteName} · {job.label}</span>}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

// 정렬 가능한 표 헤더 셀. sort = { key, dir } / setSort(next)
export function SortableTh({ label, sortKey, sort, setSort, className = "" }) {
  const active = sort?.key === sortKey;
  return (
    <th
      className={`px-3 py-2.5 font-semibold text-left cursor-pointer select-none ${className}`}
      onClick={() => setSort({ key: sortKey, dir: active && sort.dir === "asc" ? "desc" : "asc" })}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        {active ? (sort.dir === "asc" ? <ChevronUp size={12} /> : <ChevronDown size={12} />) : <ChevronsUpDown size={12} className="text-slate-300" />}
      </span>
    </th>
  );
}

// 정렬 유틸 — sort={key,dir}, getVal(row, key) => 비교값
export function sortRows(rows, sort, getVal) {
  if (!sort) return rows;
  const sorted = [...rows].sort((a, b) => {
    const va = getVal(a, sort.key);
    const vb = getVal(b, sort.key);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (va < vb) return -1;
    if (va > vb) return 1;
    return 0;
  });
  return sort.dir === "desc" ? sorted.reverse() : sorted;
}


// 날짜 입력 — 모바일은 년/월/일 셀렉트(네이티브 휠 피커로 뜬다), PC는 직접 타이핑.
// input[type=date]의 달력 팝업이 모바일에서 쓰기 불편하다는 피드백으로 나눠 놓았다.
// 캘린더 팝업 대신 "26.01.01" 형식을 키보드로 직접 입력 — 숫자만 쳐도 점은 자동으로 채워진다.
// 입력 중엔 로컬 상태로만 갖고 있다가 포커스를 벗어날 때 파싱해서 커밋한다(매 키입력마다
// 커밋하면 커서가 튄다). 저장된 값이 바뀌면 부모가 key={value}로 감싸 리마운트시켜야 반영된다.
export function DateTextInput({ value, onChange, placeholder = "26.01.01", className = "", autoFocus = false }) {
  const [text, setText] = useState(shortDate(value) === "-" ? "" : shortDate(value));

  function commit() {
    if (text.trim() === "") { onChange(""); return; }
    const parsed = parseShortDate(text);
    if (!parsed) {
      alert("날짜 형식이 올바르지 않습니다 (예: 26.01.01)");
      setText(shortDate(value) === "-" ? "" : shortDate(value));
      return;
    }
    onChange(parsed);
  }

  return (
    <input
      autoFocus={autoFocus}
      className={`${inputCls} ${className}`}
      placeholder={placeholder}
      value={text}
      onChange={(e) => setText(autoFormatShortDate(e.target.value))}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
    />
  );
}

// 값이 있는 칸은 평소엔 읽기 전용 텍스트("26.01.01")로 보여주고, 연필 아이콘을 눌러야
// 입력창이 뜬다 — 목록·상세보기에 입력창이 항상 떠 있으면 실수로 건드리기 쉬워서다.
export function EditableDate({ value, onCommit, emptyText = "-", className = "" }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <DateTextInput
        key={value ?? "unset"}
        value={value}
        autoFocus
        className={`min-w-24 ${className}`}
        onChange={(v) => { onCommit(v); setEditing(false); }}
      />
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`text-slate-600 ${className}`}>{value ? shortDate(value) : emptyText}</span>
      <button type="button" onClick={() => setEditing(true)} className="text-slate-300 hover:text-slate-500 shrink-0" aria-label="날짜 수정">
        <Pencil size={12} />
      </button>
    </span>
  );
}

// 드롭다운 선택 칸 — 아직 안 골랐으면 드롭다운 그대로 두고, 고르고 나면 읽기전용 글자 +
// 연필로 바뀐다(청구방식처럼 한 번 정하면 잘 안 바뀌는 값을 실수로 건드리는 걸 막는다).
export function EditableSelect({ value, options, onCommit, placeholder = "선택", className = "" }) {
  const [editing, setEditing] = useState(false);
  if (!value || editing) {
    return (
      <select
        autoFocus={editing}
        className={`${inputCls} min-w-24 ${className}`}
        value={value ?? ""}
        onChange={(e) => { onCommit(e.target.value); setEditing(false); }}
        onBlur={() => setEditing(false)}
      >
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`font-semibold text-slate-700 ${className}`}>{value}</span>
      <button type="button" onClick={() => setEditing(true)} className="text-slate-300 hover:text-slate-500 shrink-0" aria-label="수정">
        <Pencil size={12} />
      </button>
    </span>
  );
}

// 일반 텍스트용 연필-수정 칸 (휴대폰·아이디(민원24) 등) — EditableDate와 동일한 방식.
export function EditableText({ value, onCommit, placeholder = "", format, emptyText = "-", className = "", inputType = "text" }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value ?? "");
  if (editing) {
    return (
      <input
        autoFocus
        type={inputType}
        className={`${inputCls} min-w-24 ${className}`}
        placeholder={placeholder}
        value={text}
        onChange={(e) => (format ? handleFormattedInputChange(e, format, setText) : setText(e.target.value))}
        onBlur={() => { onCommit(text); setEditing(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
      />
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`text-slate-600 ${className}`}>{value || emptyText}</span>
      <button type="button" onClick={() => { setText(value ?? ""); setEditing(true); }} className="text-slate-300 hover:text-slate-500 shrink-0" aria-label="수정">
        <Pencil size={12} />
      </button>
    </span>
  );
}

// 사진 그리드 — 상세보기 모달 전체 공용. 클릭하면 크게보기(좌우 이동, 낱장/전체 다운로드)가 뜬다.
export function PhotoGrid({ urls = [], cols = 4, emptyText = "등록된 사진이 없습니다" }) {
  const [viewerIndex, setViewerIndex] = useState(null);
  if (!urls.length) return <p className="text-xs text-slate-400">{emptyText}</p>;
  return (
    <>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {urls.map((url, i) => (isVideoUrl(url)
          // 영상은 목록에서 파일을 받지 않고 첫 프레임 썸네일만 — 누르면 라이트박스에서 재생.
          ? <VideoThumb key={i} url={url} className="w-full aspect-square rounded-lg border border-slate-200 cursor-pointer" onClick={() => setViewerIndex(i)} />
          : <img
            key={i}
            src={url}
            loading="lazy" decoding="async"
            alt=""
            className="w-full aspect-square rounded-lg object-cover border border-slate-200 cursor-pointer hover:opacity-80 transition"
            onClick={() => setViewerIndex(i)}
          />
        ))}
      </div>
      {viewerIndex != null && (
        <PhotoLightbox urls={urls} index={viewerIndex} onIndexChange={setViewerIndex} onClose={() => setViewerIndex(null)} />
      )}
    </>
  );
}

// 크게보기 — 좌우 화살표·스와이프로 이동, 더블탭·핀치·휠로 확대(확대 중엔 드래그로 이동), 지금
// 보는 사진 한 장 또는 전체(zip) 다운로드.
function PhotoLightbox({ urls, index, onIndexChange, onClose, onDelete }) {
  const url = urls[index];
  const { containerRef, idx, showPrev, showNext, trackStyle, zoom, pan, isGesturing, handlers } =
    usePhotoLightboxGestures(urls.length, index, onIndexChange);
  const prev = () => onIndexChange((index - 1 + urls.length) % urls.length);
  const next = () => onIndexChange((index + 1) % urls.length);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  // 다운로드는 앱에서 안드로이드 다운로드 매니저로 넘기고 나면 끝 — 눌러도 화면이 그대로라
  // "됐나?" 싶은 게 당연하다. 카톡처럼 하단에 진행 토스트를 잠깐 띄운다.
  const [toast, setToast] = useState(null);

  async function downloadOne() {
    setDownloadMenuOpen(false);
    setToast("다운로드중...");
    try {
      // 앱에서는 다운로드 매니저로 넘기기만 하고 바로 끝나서, 최소 시간은 토스트가
      // 눈에 보이게 깔아준다(0초만에 "저장했습니다"로 바뀌면 눌린 건지 알기 어렵다).
      await Promise.all([downloadPhoto(url, `사진_${index + 1}.${extOf(url)}`), new Promise((r) => setTimeout(r, 400))]);
      setToast("저장했습니다.");
      setTimeout(() => setToast(null), 1500);
    } catch (err) {
      setToast(null);
      alert("다운로드에 실패했습니다: " + (err.message ?? "알 수 없는 오류"));
    }
  }

  async function downloadAll() {
    setDownloadMenuOpen(false);
    setToast("다운로드중...");
    try {
      await Promise.all([downloadPhotosAsZip(urls, "사진.zip", "사진"), new Promise((r) => setTimeout(r, 400))]);
      setToast("저장했습니다.");
      setTimeout(() => setToast(null), 1500);
    } catch (err) {
      setToast(null);
      alert("전체 다운로드에 실패했습니다: " + (err.message ?? "알 수 없는 오류"));
    }
  }

  async function handleDelete() {
    if (!(await confirmAsync("이 파일을 삭제할까요?"))) return;
    await onDelete();
  }

  // 사이드바(z-50)에 화살표가 가려지지 않도록 body에 바로 붙인다 — 이 div는 관리자 콘솔
  // 레이아웃(사이드바·본문) 트리 밖에서 렌더링되어 항상 전체 뷰포트 기준으로 뜬다.
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/85 flex flex-col overflow-y-auto overscroll-contain" {...useBackdropClose(onClose)}>
      <div className="flex items-center justify-between px-4 py-3 text-white shrink-0" onClick={(e) => e.stopPropagation()}>
        <span className="text-sm font-semibold">{index + 1} / {urls.length}</span>
        <div className="flex items-center gap-2">
          <button onClick={() => setDownloadMenuOpen(true)} className="p-1.5 text-white/80 hover:text-white" aria-label="다운로드">
            <Download size={20} />
          </button>
          {onDelete && (
            <button onClick={handleDelete} className="p-1.5 text-white/80 hover:text-red-400" aria-label="삭제">
              <Trash2 size={20} />
            </button>
          )}
          <button onClick={onClose} className="p-1.5 text-white/80 hover:text-white"><X size={20} /></button>
        </div>
      </div>
      <div
        ref={containerRef}
        className="flex-1 relative min-h-0 touch-none overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        {...handlers}
      >
        {urls.length > 1 && (
          <button onClick={prev} className="absolute left-2 md:left-6 z-20 top-1/2 -translate-y-1/2 text-white bg-black/40 hover:bg-black/60 rounded-full p-2">
            <ChevronLeft size={24} />
          </button>
        )}
        <div className="flex h-full" style={trackStyle}>
          {showPrev && <PhotoLightboxPane key={idx - 1} url={urls[idx - 1]} />}
          <PhotoLightboxPane key={idx} url={urls[idx]} active zoom={zoom} pan={pan} isGesturing={isGesturing} />
          {showNext && <PhotoLightboxPane key={idx + 1} url={urls[idx + 1]} />}
        </div>
        {urls.length > 1 && (
          <button onClick={next} className="absolute right-2 md:right-6 z-20 top-1/2 -translate-y-1/2 text-white bg-black/40 hover:bg-black/60 rounded-full p-2">
            <ChevronRight size={24} />
          </button>
        )}
      </div>

      {downloadMenuOpen && (
        <div className="fixed inset-0 z-[80] flex flex-col justify-end bg-black/40" onClick={() => setDownloadMenuOpen(false)}>
          <div className="bg-white rounded-t-2xl p-3 space-y-1.5" onClick={(e) => e.stopPropagation()}>
            {urls.length > 1 && (
              <button onClick={downloadAll} className="w-full text-center text-sm font-bold text-slate-800 py-3.5 rounded-xl active:bg-slate-100">
                {urls.length}장 모두 저장
              </button>
            )}
            <button onClick={downloadOne} className="w-full text-center text-sm font-bold text-slate-800 py-3.5 rounded-xl active:bg-slate-100">
              이 사진만 저장
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-[80] bg-slate-800/90 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg">
          {toast}
        </div>
      )}
    </div>,
    document.body
  );
}
