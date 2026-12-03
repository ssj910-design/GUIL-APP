"use client";
import { useState, useEffect, useContext } from "react";
import { BRAND } from "@/lib/company";
import { SitesContext } from "@/app/components/context";
import { createPortal } from "react-dom";
import { Home, X, Camera, Check, Image as ImageIcon, ArrowLeft, ChevronLeft, ChevronRight, ChevronDown, Download, FileText, Loader2, Play, AlertTriangle } from "lucide-react";
import { TODAY_STR } from "@/lib/constants";
import { Capacitor } from "@capacitor/core";
import { downloadPhoto, downloadPhotosAsZip, extOf, isVideoUrl, videoPosterUrl } from "@/lib/photos";
import { usePhotoLightboxGestures } from "@/app/hooks/usePhotoLightboxGestures";
import { useBackHandler } from "@/app/hooks/useBackHandler";


/* ------------------------------------------------------------------ */
/* 첨부파일 카드 (게시판 — 기사앱·관리자웹 공용)                            */
/* ------------------------------------------------------------------ */

// Storage 업로드 경로가 "폴더/타임스탬프-원본파일명"이라 타임스탬프 접두어만 떼면 사용자가
// 올린 원래 파일명이 그대로 나온다.
export function attachmentFileName(url) {
  try {
    return decodeURIComponent(url.split("/").pop().split("?")[0]).replace(/^\d+-/, "");
  } catch {
    return "첨부파일";
  }
}

// 사진·영상이 아닌 첨부(문서 등)는 미리보기 없이 아이콘+"파일명.확장자" 카드로 보여주고,
// 누르면 (PDF 등 브라우저가 새 탭에 미리보기로 열어버리는 형식도) 바로 다운로드된다.
// 누른 뒤 아무 표시가 없어 받아지는지 알 수 없다는 지적이 있어(실제로 웹은 몇 초 걸리고,
// 앱은 안드로이드 알림으로만 알려준다) 진행·완료 상태를 카드에 직접 보여준다.
export function FileAttachmentCard({ url, className }) {
  const name = attachmentFileName(url);
  const [state, setState] = useState(null); // null | loading | done
  const native = Capacitor.isNativePlatform();

  async function handleClick(e) {
    e.stopPropagation();
    if (state === "loading") return;
    setState("loading");
    try {
      await downloadPhoto(url, name);
      setState("done");
      setTimeout(() => setState(null), 2500);
    } catch (err) {
      setState(null);
      alert("다운로드에 실패했습니다: " + (err.message ?? "알 수 없는 오류"));
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`${className} rounded-lg bg-slate-100 border border-slate-200 flex flex-col items-center justify-center gap-0.5 px-1 text-center`}
    >
      {state === "loading" ? <Loader2 size={16} className="text-blue-500 shrink-0 animate-spin" />
        : state === "done" ? <Check size={16} className="text-emerald-600 shrink-0" />
        : <FileText size={16} className="text-slate-400 shrink-0" />}
      <span className={`text-[8px] leading-tight break-all line-clamp-2 ${state === "done" ? "text-emerald-600 font-bold" : "text-slate-500"}`}>
        {state === "loading" ? "받는 중…" : state === "done" ? (native ? "다운로드함" : "저장함") : name}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Small shared bits                                                   */
/* ------------------------------------------------------------------ */

/**
 * 네이버지도/티맵 길안내 버튼 — 현장 좌표(sites.lat/lng, 지오코딩으로 캐시)로 경로안내를 띄운다.
 * 좌표가 없으면 아무것도 그리지 않는다(주소만으로는 앱이 엉뚱한 곳을 잡는 경우가 있어서).
 * 아이콘은 public/icons/tmap.png·navermap.png (실제 앱 아이콘).
 * 반드시 window.open(새 창/앱 전환)으로만 열고 현재 탭은 절대 이동시키지 않는다 —
 * 예전엔 window.location.href로 스킴을 직접 호출해서, 지도 앱에 갔다 뒤로가기로
 * 돌아오면 브라우저 히스토리가 꼬여 화면이 먹통이 되는 문제가 있었다.
 */
export function MapLinkButtons({ site, className = "", size = 30 }) {
  if (!site || site.lat == null || site.lng == null) return null;
  const name = encodeURIComponent(site.name ?? "현장");
  // 네이버지도 앱 스킴 — appname은 네이버가 요구하는 호출 앱 식별자(임의 문자열).
  const openNaver = (e) => {
    e.stopPropagation();
    window.open(`nmap://route/car?dlat=${site.lat}&dlng=${site.lng}&dname=${name}&appname=guil-app-pi.vercel.app`, "_blank");
  };
  const openTmap = (e) => {
    e.stopPropagation();
    window.open(`tmap://route?goalname=${name}&goalx=${site.lng}&goaly=${site.lat}`, "_blank");
  };
  const boxStyle = { width: size, height: size };
  return (
    <span className={`shrink-0 flex items-center gap-1 ${className}`}>
      <button type="button" onClick={openTmap} aria-label="티맵으로 길찾기" style={boxStyle} className="active:opacity-70">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/tmap.png" alt="" className="w-full h-full rounded-[7px]" />
      </button>
      <button type="button" onClick={openNaver} aria-label="네이버지도로 길찾기" style={boxStyle} className="active:opacity-70">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/navermap.png" alt="" className="w-full h-full object-contain" />
      </button>
    </span>
  );
}

// 앱 최초 진입 시 로딩 화면 — 텍스트만 뜨던 자리에 회사 로고를 보여준다.
// layout.js의 정적 스플래시(#app-splash, JS 뜨기 전 흰 화면 방지용)와 배경색·로고를 맞춰서,
// 그 정적 화면이 사라진 뒤 이 컴포넌트로 넘어와도 깜빡임 없이 이어지게 한다.
export function BrandSplash({ label }) {
  return (
    <div className="h-dvh w-screen bg-blue-950 flex flex-col items-center justify-center gap-4">
      <img src="/icon-512.png" alt={BRAND.short} className="w-20 h-20 rounded-2xl shadow-lg" />
      {label && <p className="text-xs font-bold text-blue-200">{label}</p>}
    </div>
  );
}

export function ScreenHeader({ title, right }) {
  return (
    <div className="px-5 pt-3 pb-2.5 bg-blue-950 text-white shrink-0">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold tracking-tight">{title}</h1>
        {right}
      </div>
    </div>
  );
}


export function Badge({ result }) {
  const map = {
    pass: { label: "합격", cls: "bg-emerald-100 text-emerald-700 border-emerald-300" },
    conditional: { label: "조건부합격", cls: "bg-amber-100 text-amber-700 border-amber-300" },
    // 조건부합격 뒤 보완을 마쳐 합격한 회차 — 조건부합격과 같은 계열이되 한 톤 연하게.
    after_conditional: { label: "조건후합격", cls: "bg-amber-50 text-amber-600 border-amber-200" },
    fail: { label: "불합격", cls: "bg-red-100 text-red-700 border-red-300" },
  };
  const v = map[result];
  if (!v) return null;
  return (
    <span className={`text-xs font-bold px-2 py-1 rounded-full border ${v.cls}`}>
      {v.label}
    </span>
  );
}


// size="xs" — 할일 카드처럼 기한 날짜 글자와 나란히 붙어 같은 크기여야 하는 자리용
// (기본 size="sm"은 검사도래현장 등 기존 자리 그대로).
export function DDay({ dueDate, size = "sm" }) {
  const sizeCls = size === "xs" ? "text-[11px] px-1.5 py-0.5" : "text-xs px-2 py-1";
  if (!dueDate) return <span className={`${sizeCls} font-extrabold rounded-md bg-slate-100 text-slate-400`}>기한 미정</span>;
  const today = new Date(TODAY_STR);
  const due = new Date(dueDate);
  const diff = Math.ceil((due - today) / 86400000);
  let cls = "bg-slate-100 text-slate-600";
  let text = `D-${diff}`;
  if (diff < 0) { cls = "bg-red-600 text-white"; text = `D+${Math.abs(diff)}`; }
  else if (diff <= 7) { cls = "bg-red-100 text-red-700"; }
  else if (diff <= 14) { cls = "bg-amber-100 text-amber-700"; }
  else { cls = "bg-blue-100 text-blue-700"; }
  if (diff === 0) text = "D-DAY";
  return <span className={`${sizeCls} font-extrabold rounded-md ${cls}`}>{text}</span>;
}


export function PhotoUpload({ label, onClick }) {
  return (
    <button type="button" onClick={onClick} className="w-full border-2 border-dashed border-slate-300 rounded-xl py-6 flex flex-col items-center gap-1.5 text-slate-500 active:bg-slate-50">
      <Camera size={22} />
      <span className="text-xs font-semibold">{label}</span>
      <span className="text-[10px] text-slate-400">표준 화질 · 글씨가 선명하게 보이도록 촬영</span>
    </button>
  );
}


export function PhotoThumb({ caption }) {
  return (
    <div className="w-full rounded-xl border border-slate-200 bg-slate-100 py-4 flex flex-col items-center gap-1">
      <ImageIcon size={20} className="text-slate-400" />
      {caption && <span className="text-[10px] text-slate-400 font-semibold">{caption}</span>}
    </div>
  );
}


// 영상 썸네일 — 목록에서는 영상 파일을 받지 않고 첫 프레임 이미지(업로드 때 같이 저장한
// .poster.jpg, 수십 KB)만 보여준다. 예전엔 목록마다 <video preload="metadata">라서 목록을 여는
// 모든 사람의 앱이 영상 파일을 받았고, 게시판에 영상이 올라와 있던 9/7~9/10에 Storage 전송량이
// 두 배로 뛰었다. 누르면 부모의 onClick(보통 라이트박스)이 실제 영상을 연다. 포스터가 없는
// 옛 영상(9/9 이전 업로드)은 ▶ 표시만 있는 어두운 칸으로 보인다.
export function VideoThumb({ url, className = "", onClick }) {
  const [noPoster, setNoPoster] = useState(false);
  return (
    <div className={`relative overflow-hidden bg-slate-700 flex items-center justify-center ${className}`} onClick={onClick}>
      {!noPoster && (
        // eslint-disable-next-line @next/next/no-img-element
        // 지연 로딩(lazy)은 쓰지 않는다 — 이 배치(absolute+overflow-hidden)에선 화면에 보여도 로드가
        // 시작되지 않는 경우가 실측으로 확인됐다. 포스터는 수십 KB라 바로 받아도 부담이 없다.
        <img src={videoPosterUrl(url)} alt="" decoding="async" onError={() => setNoPoster(true)} className="absolute inset-0 w-full h-full object-cover" />
      )}
      <span className="relative w-6 h-6 rounded-full bg-black/55 flex items-center justify-center">
        <Play size={12} className="text-white fill-white ml-0.5" />
      </span>
    </div>
  );
}

/* 사진 여러 장을 터치하면 전체화면으로 볼 수 있는 그리드 — 2장 이상이면 좌우 넘김, 더블탭/휠로 확대 */
export function PhotoGrid({ urls = [], cols = 3, className = "" }) {
  const [viewerIndex, setViewerIndex] = useState(null);
  if (!urls.length) return null;
  return (
    <>
      <div className={`grid gap-2 ${className}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {urls.map((url, i) => (isVideoUrl(url)
          ? <VideoThumb key={i} url={url} className="w-full aspect-square rounded-xl border border-slate-200" onClick={() => setViewerIndex(i)} />
          // eslint-disable-next-line @next/next/no-img-element
          : <img
            key={i}
            src={url}
            loading="lazy" decoding="async"
            alt=""
            className="w-full aspect-square rounded-xl object-cover border border-slate-200 active:opacity-80"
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

// 사진 한 장 — 라이트박스 트랙 안 슬롯 하나. active일 때만 확대·이동 스타일을 받는다.
// PC 관리자 콘솔(adminShared.jsx)의 라이트박스도 이 조각을 그대로 재사용한다.
export function PhotoLightboxPane({ url, active, zoom, pan, isGesturing }) {
  if (isVideoUrl(url)) {
    return (
      <div className="w-full h-full shrink-0 flex items-center justify-center px-4">
        <video src={url} poster={videoPosterUrl(url)} controls playsInline preload={active ? "metadata" : "none"} className="max-w-full max-h-full object-contain" />
      </div>
    );
  }
  return (
    <div className="w-full h-full shrink-0 flex items-center justify-center px-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        draggable={false}
        className={`max-w-full max-h-full object-contain select-none ${active && zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
        style={active ? { transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transition: isGesturing() ? "none" : "transform 0.15s ease-out" } : undefined}
      />
    </div>
  );
}

export function PhotoLightbox({ urls, index, onIndexChange, onClose }) {
  const { containerRef, idx, showPrev, showNext, trackStyle, zoom, pan, isGesturing, handlers } =
    usePhotoLightboxGestures(urls.length, index, onIndexChange);
  const prev = () => onIndexChange((index - 1 + urls.length) % urls.length);
  const next = () => onIndexChange((index + 1) % urls.length);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  // 다운로드는 앱에서 안드로이드 다운로드 매니저로 넘기고 나면 끝 — 눌러도 화면이 그대로라
  // "됐나?" 싶은 게 당연하다. 카톡처럼 하단에 진행 토스트를 잠깐 띄운다.
  const [toast, setToast] = useState(null);
  // 안드로이드 뒤로가기 — 다운로드 메뉴가 떠 있으면 그것부터, 아니면 라이트박스 자체를 닫는다.
  useBackHandler(downloadMenuOpen, () => setDownloadMenuOpen(false));
  useBackHandler(!downloadMenuOpen, onClose);

  async function downloadOne() {
    setDownloadMenuOpen(false);
    setToast("다운로드중...");
    try {
      await Promise.all([downloadPhoto(urls[index], `사진_${index + 1}.${extOf(urls[index])}`), new Promise((r) => setTimeout(r, 400))]);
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

  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/85 flex flex-col" onClick={onClose}>
      <div className="flex items-center justify-between px-4 py-3 text-white shrink-0" onClick={(e) => e.stopPropagation()}>
        <span className="text-sm font-semibold">{index + 1} / {urls.length}</span>
        <div className="flex items-center gap-2">
          <button onClick={() => setDownloadMenuOpen(true)} className="p-1.5 text-white/80 hover:text-white" aria-label="다운로드">
            <Download size={20} />
          </button>
          <button onClick={onClose} className="p-1.5 text-white/80 hover:text-white"><X size={22} /></button>
        </div>
      </div>
      <div
        ref={containerRef}
        className="flex-1 relative min-h-0 touch-none overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        {...handlers}
      >
        {urls.length > 1 && (
          <button onClick={prev} className="absolute left-2 z-20 top-1/2 -translate-y-1/2 text-white bg-black/40 hover:bg-black/60 rounded-full p-2">
            <ChevronLeft size={24} />
          </button>
        )}
        <div className="flex h-full" style={trackStyle}>
          {showPrev && <PhotoLightboxPane key={idx - 1} url={urls[idx - 1]} />}
          <PhotoLightboxPane key={idx} url={urls[idx]} active zoom={zoom} pan={pan} isGesturing={isGesturing} />
          {showNext && <PhotoLightboxPane key={idx + 1} url={urls[idx + 1]} />}
        </div>
        {urls.length > 1 && (
          <button onClick={next} className="absolute right-2 z-20 top-1/2 -translate-y-1/2 text-white bg-black/40 hover:bg-black/60 rounded-full p-2">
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


/* 엘맨PRO 스타일 타임라인 항목 (아이콘-라벨-값, 세로 연결선) */
export function TimelineRow({ icon: Icon, label, value, valueColor = "text-slate-700", highlight, last, onClick, multiline }) {
  const Wrapper = onClick ? "button" : "div";
  return (
    <div className={`flex px-5 ${highlight ? "bg-red-600" : ""}`}>
      <div className="flex flex-col items-center mr-3 pt-3">
        <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${highlight ? "bg-white" : "bg-slate-100"}`}>
          <Icon size={13} className={highlight ? "text-red-600" : "text-slate-400"} />
        </div>
        {!last && <div className={`w-px flex-1 mt-1 ${highlight ? "bg-red-400" : "bg-slate-200"}`} />}
      </div>
      {multiline ? (
        <Wrapper
          onClick={onClick}
          className={`flex-1 py-3 text-left ${last ? "" : "border-b border-slate-100"} ${onClick ? "active:bg-slate-50" : ""}`}
        >
          <span className={`text-sm ${highlight ? "text-white font-bold" : "text-slate-500"}`}>{label}</span>
          <p className={`text-sm font-bold mt-1 text-left whitespace-pre-wrap ${highlight ? "text-white" : valueColor}`}>{value}</p>
        </Wrapper>
      ) : (
        <Wrapper
          onClick={onClick}
          className={`flex-1 flex items-center justify-between py-3 text-left ${last ? "" : "border-b border-slate-100"} ${onClick ? "active:bg-slate-50" : ""}`}
        >
          <span className={`text-sm ${highlight ? "text-white font-bold" : "text-slate-500"}`}>{label}</span>
          <span className={`text-sm font-bold text-right ${highlight ? "text-white" : valueColor}`}>{value}</span>
        </Wrapper>
      )}
    </div>
  );
}


/* 엘맨PRO 스타일 편집 가능한 타임라인 입력 행 */
export function TimelineInput({ icon: Icon, label, children, last, required }) {
  return (
    <div className="flex px-5">
      <div className="flex flex-col items-center mr-3 pt-3">
        <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
          <Icon size={13} className="text-slate-400" />
        </div>
        {!last && <div className="w-px flex-1 bg-slate-200 mt-1" />}
      </div>
      <div className={`flex-1 flex items-center justify-between py-2.5 gap-3 ${last ? "" : "border-b border-slate-100"}`}>
        <span className="text-sm text-slate-500 shrink-0">
          {label}
          {required && <span className="text-red-500">*</span>}
        </span>
        <div className="flex-1 flex justify-end min-w-0">{children}</div>
      </div>
    </div>
  );
}


export const tlInputCls = "text-right text-sm font-bold text-blue-600 bg-transparent outline-none w-full placeholder-slate-300";


/* 엘맨PRO 스타일 필터 바 (현장/담당자/부서 + 기간) */
export function FilterBar({ pills = [], startDate, endDate }) {
  return (
    <div className="bg-slate-100 px-5 py-3 shrink-0">
      <div className="flex gap-2 overflow-x-auto mb-2">
        {pills.map((p, idx) => (
          <span
            key={idx}
            className={`shrink-0 flex items-center rounded-full border text-xs font-bold overflow-hidden ${p.active ? "border-blue-600" : "border-slate-300"}`}
          >
            <span className={`px-3 py-1.5 ${p.active ? "text-blue-600 bg-white" : "text-slate-400 bg-slate-200"}`}>{p.label}</span>
            <span className={`px-3 py-1.5 ${p.active ? "bg-blue-600 text-white" : "bg-slate-300 text-slate-500"}`}>{p.value}</span>
          </span>
        ))}
      </div>
      {(startDate || endDate) && (
        <div className="flex gap-2 overflow-x-auto">
          {startDate && (
            <span className="shrink-0 flex items-center rounded-full border border-blue-600 text-xs font-bold overflow-hidden">
              <span className="px-3 py-1.5 text-blue-600 bg-white">시작일</span>
              <span className="px-3 py-1.5 bg-blue-600 text-white">{startDate}</span>
            </span>
          )}
          {endDate && (
            <span className="shrink-0 flex items-center rounded-full border border-blue-600 text-xs font-bold overflow-hidden">
              <span className="px-3 py-1.5 text-blue-600 bg-white">종료일</span>
              <span className="px-3 py-1.5 bg-blue-600 text-white">{endDate}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}



/* 엘맨PRO 스타일 이력 카드 (고장/검사 이력 공용) */
export function HistoryCard({ barColor, title, badge, rows, tags, date, timeCols, noPadding }) {
  return (
    <div className={`flex ${noPadding ? "" : "px-5 pb-5"}`}>
      <div className="w-1 rounded-full mr-3 shrink-0" style={{ background: barColor }} />
      <div className="flex-1 pt-0.5">
        <div className="flex items-center gap-1.5 mb-2">
          <p className="font-bold text-slate-800 text-[15px]">{title}</p>
          {badge != null && (
            <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{badge}</span>
          )}
        </div>
        <div className="space-y-1 mb-2">
          {rows.map((r, idx) => (
            <div key={idx} className="flex items-center gap-1.5 text-sm">
              <span className="text-slate-400">{r.label} -</span>
              <span className="text-blue-600 font-semibold">{r.value}</span>
            </div>
          ))}
        </div>
        {(date || tags) && (
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            {date && <span className="text-sm text-slate-700 font-bold">{date}</span>}
            {tags?.map((t, idx) => (
              <span key={idx} className="text-[11px] border border-blue-300 text-blue-600 rounded-full px-2 py-0.5 font-semibold">{t}</span>
            ))}
          </div>
        )}
        {timeCols && (
          <div className="rounded-lg overflow-hidden border border-slate-100">
            <div className="bg-blue-500 grid grid-cols-3">
              {timeCols.map((c, idx) => (
                <span key={idx} className="text-[10.5px] text-white font-bold text-center py-1.5">{c.label}</span>
              ))}
            </div>
            <div className="bg-white grid grid-cols-3">
              {timeCols.map((c, idx) => (
                <span key={idx} className={`text-[13px] font-extrabold text-center py-2 ${c.color}`}>{c.value}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


export function PrimaryButton({ children, onClick, disabled, tone = "blue", className = "" }) {
  const toneCls = tone === "red" ? "bg-red-600 active:bg-red-700" : "bg-blue-700 active:bg-blue-800";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`w-full ${toneCls} disabled:bg-slate-300 text-white font-bold py-3.5 rounded-xl text-sm ${className}`}
    >
      {children}
    </button>
  );
}


export function Sheet({ title, onClose, children, bg = "bg-slate-50", full = false, flush = false }) {
  // body Portal로 렌더 — 탭 콘텐츠(PullToRefresh)의 transform이 fixed를 가두는 걸 피해,
  // 플로팅 버튼(게시판 퀵) 등 다른 요소가 시트 위로 겹치지 않게 한다.
  // full=true면 하단 시트가 아니라 화면 전체를 덮는 모달로 렌더한다 (입력 항목이 많은 화면용).
  // flush=true면 본문 패딩·자체 스크롤을 없애고 남은 높이를 그대로 자식에게 넘긴다 —
  // 채팅처럼 "하단 고정 입력창 + 위쪽만 스크롤"을 자식이 직접 관리하는 화면용.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useBackHandler(true, onClose); // 안드로이드 뒤로가기 — 열려있는 동안 이 시트를 닫는다
  // overscroll-contain — 안쪽 스크롤이 끝(위/아래)에 닿아도 그 다음 휠·터치스크롤이 뒤 배경으로
  // 안 넘어가게 막는다(스크롤 체이닝 차단). overflow-y-auto가 없으면 의미가 없어 배경(패딩
  // 부분)에도 같이 넣어준다 — 관리자웹 모달에서 같은 방식으로 이미 검증된 수정.
  // 터치 이벤트도 막아야 한다 — Sheet는 createPortal로 실제 DOM은 <body> 바로 밑에 붙지만,
  // React는 포털이어도 실제 DOM이 아니라 컴포넌트 트리 기준으로 이벤트를 버블링시켜서, 시트
  // 안에서 아래로 스크롤한 터치가 그대로 이 시트를 연 탭을 감싼 PullToRefresh까지 올라가
  // 당겨서 새로고침으로 오인된다(지도 모달에서 먼저 발견해 개별로 막았던 것과 같은 문제 —
  // 여기 공용 컴포넌트에 한 번만 막아두면 Sheet를 쓰는 모든 모달에 다 적용된다).
  const content = (
    <div
      className="fixed inset-0 z-30 flex flex-col bg-black/40 overflow-y-auto overscroll-contain"
      onClick={onClose}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {!full && <div className="mt-auto" />}
      <div
        className={`${bg} ${full ? "h-full" : "rounded-t-3xl max-h-[88%]"} flex flex-col shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-white shrink-0 ${full ? "" : "rounded-t-3xl"}`}>
          <h2 className="font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} className="p-1 text-slate-400 active:text-slate-700">
            <X size={20} />
          </button>
        </div>
        <div className={flush ? "flex-1 min-h-0 flex flex-col" : "overflow-y-auto overscroll-contain px-5 py-5"}>{children}</div>
      </div>
    </div>
  );
  return mounted ? createPortal(content, document.body) : null;
}


export function Field({ label, right, children }) {
  return (
    <div className="mb-4">
      <div className="flex items-center gap-2 mb-1.5">
        <label className="block text-xs font-bold text-slate-500">{label}</label>
        {right}
      </div>
      {children}
    </div>
  );
}


// 연락처 텍스트를 탭하면 바로 전화 연결 — 부모가 클릭 가능한 카드/행인 경우가 많아 이벤트 버블링을 막는다.
// 색은 항상 파란색으로 고정(탭 가능하다는 걸 한눈에 알 수 있게) — 부모의 검정 글씨색을 물려받지
// 않도록 클래스에 명시한다. children을 넘기면(포맷된 표기 등) 그걸 보여주고, 없으면 phone 원본 그대로.
export function PhoneLink({ phone, className = "", children }) {
  if (!phone) return null;
  return (
    <a href={`tel:${phone}`} onClick={(e) => e.stopPropagation()} className={`text-blue-600 ${className}`}>
      {children ?? phone}
    </a>
  );
}

export const inputCls = "w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500";

// 좁은 폭 안에서 여러 개를 고르는 드롭다운 — 필드를 탭하면 체크박스 목록이 펼쳐지고,
// 바깥을 탭하면 닫힌다(SiteSearchSelect의 열림/닫힘 방식과 동일). 닫힌 상태에선 고른
// 항목을 콤마로 이어붙여 보여준다.
export function CheckboxDropdown({ value = [], options = [], onChange, placeholder = "선택" }) {
  const [open, setOpen] = useState(false);
  function toggle(opt) {
    onChange(value.includes(opt) ? value.filter((v) => v !== opt) : [...value, opt]);
  }
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`${inputCls} flex items-center justify-between gap-1 text-left`}
      >
        <span className={`truncate ${value.length ? "text-slate-800" : "text-slate-400"}`}>
          {value.length ? value.join(", ") : placeholder}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
            {options.map((opt) => (
              <label
                key={opt}
                className="flex items-center gap-2 px-3 py-2.5 text-sm hover:bg-slate-50 border-b border-slate-50 last:border-0 cursor-pointer"
              >
                <input type="checkbox" checked={value.includes(opt)} onChange={() => toggle(opt)} />
                <span className="font-semibold text-slate-700">{opt}</span>
              </label>
            ))}
            {options.length === 0 && <p className="text-xs text-slate-400 text-center py-3">선택 가능한 항목이 없습니다</p>}
          </div>
        </>
      )}
    </div>
  );
}


/* ------------------------------------------------------------------ */
/* HOME                                                                 */
/* ------------------------------------------------------------------ */

export function DrillHeader({ title, onBack, onHome }) {
  useBackHandler(true, onBack); // 안드로이드 뒤로가기 — 이 드릴다운 화면에서 한 단계 뒤로
  return (
    <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-slate-100 shrink-0">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="text-slate-800 active:text-slate-400">
          <ArrowLeft size={22} strokeWidth={2.5} />
        </button>
        <h2 className="text-lg font-extrabold text-slate-900">{title}</h2>
      </div>
      <button onClick={onHome} className="text-slate-800 active:text-slate-400">
        <Home size={20} strokeWidth={2.5} />
      </button>
    </div>
  );
}

// 메뉴 줄을 눌러 아래로 펼쳐지는 아코디언 (관리자앱 자재출하관리 등에서 쓰던 것을
// 공용으로 옮김 — SiteTab.jsx의 부품현황에서도 재사용). icon을 안 넘기면 아이콘 없이.
export function AccordionRow({ icon: Icon, label, badge, open, onToggle, children }) {
  return (
    <div>
      <button onClick={onToggle} className="w-full flex items-center justify-between px-4 py-3.5 active:bg-slate-50">
        <div className="flex items-center gap-3">
          {Icon && (
            <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
              <Icon size={15} className="text-slate-600" />
            </div>
          )}
          <span className="text-sm font-bold text-slate-800">{label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {!!badge && <span className="text-[11px] font-bold text-white bg-blue-700 px-2 py-0.5 rounded-full">{badge}</span>}
          <ChevronDown size={16} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
        </div>
      </button>
      {open && <div className="px-3 pb-4 pt-1 bg-slate-50/60 border-t border-slate-100">{children}</div>}
    </div>
  );
}

export function SmsToast({ message }) {
  if (!message) return null;
  return (
    <div className="absolute left-1/2 bottom-24 -translate-x-1/2 z-40 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-1.5 whitespace-nowrap">
      <Check size={13} className="text-emerald-400" /> {message}
    </div>
  );
}

// 서브탭 버튼 바 바로 아래, 활성 탭 위치를 손가락 드래그를 따라 부드럽게 옮겨다니는 파란 밑줄.
// 탭 버튼들이 flex-1로 같은 폭이라는 전제로 useSwipeSubtab의 barStyle(left/width %)을 그대로 쓴다.
// 버튼 바 wrapper에 className="relative"가 있어야 이 절대위치 바가 그 안에서 자리를 잡는다.
export function SwipeIndicatorBar({ swipe }) {
  return <div className="absolute left-0 bottom-0 h-0.5 bg-blue-700 pointer-events-none" style={swipe.barStyle} />;
}

// 서브탭 화면 좌우 스와이프 트랙 — useSwipeSubtab이 계산한 위치를 그대로 받아 현재 탭과,
// 드래그 중일 때만 옆 탭(이전/다음) 한 장을 나란히 렌더링해 스크롤하듯 옆 화면이 보이게 한다.
// renderTab(tabKey)는 그 탭의 패널 JSX를 반환해야 하고, paneClassName은 각 패널이 원래 갖고 있던
// 스크롤·여백 클래스(overflow-y-auto, padding 등)를 그대로 옮겨 붙이는 용도다.
export function SwipeSubtabTrack({ swipe, tabs, renderTab, paneClassName = "", trackClassName = "" }) {
  const { containerRef, index, showPrev, showNext, trackStyle, onTouchStart, onTouchMove, onTouchEnd } = swipe;
  return (
    <div
      ref={containerRef}
      className={`overflow-hidden ${trackClassName}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      <div className="flex h-full" style={trackStyle}>
        {showPrev && (
          <div key={tabs[index - 1]} className={`w-full shrink-0 h-full ${paneClassName}`}>
            {renderTab(tabs[index - 1])}
          </div>
        )}
        <div key={tabs[index]} className={`w-full shrink-0 h-full ${paneClassName}`}>
          {renderTab(tabs[index])}
        </div>
        {showNext && (
          <div key={tabs[index + 1]} className={`w-full shrink-0 h-full ${paneClassName}`}>
            {renderTab(tabs[index + 1])}
          </div>
        )}
      </div>
    </div>
  );
}

// 장기미수 현장 안내 — 관리자가 수기로 체크한 현장에만 뜬다. 출동을 막지 않고 참고만 시킨다.
export function OverdueBanner({ site, className = "mb-3" }) {
  if (!site?.longOverdue) return null;
  return (
    <div className={`flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5 ${className}`}>
      <AlertTriangle size={16} className="text-red-600 shrink-0 mt-0.5" />
      <div className="min-w-0">
        <p className="text-sm font-bold text-red-700">장기미수 현장</p>
        {site.longOverdueNote && <p className="text-xs text-red-700 mt-0.5 whitespace-pre-wrap">{site.longOverdueNote}</p>}
      </div>
    </div>
  );
}

// 장기미수 뱃지 — 고장 카드처럼 site 객체 없이 siteId만 있는 곳용
export function OverdueChip({ siteId }) {
  const sites = useContext(SitesContext);
  if (!sites.find((s) => s.id === siteId)?.longOverdue) return null;
  return <span className="shrink-0 text-[10px] font-bold text-red-600 bg-yellow-100 px-2 py-0.5 rounded-full">장기미수</span>;
}

// 자재 지급 후 반려·반납 시트 — 자재신청 탭과 할일 상세가 같이 쓴다(탭끼리 직접 import하지
// 않는다는 규칙 때문에 공용 부품으로 둔다). 구분을 먼저 고르게 하는 이유: 관리자 쪽 처리가
// 재지급(오지급)과 반납 확인(고객 변심)으로 갈려서, 사유 텍스트만으론 큐를 나눌 수 없다.
export function MaterialRejectSheet({ siteName, part, suppliedDate, onClose, onSubmit }) {
  const [kind, setKind] = useState("wrong");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const isReturn = kind === "return";
  async function submit() {
    if (!reason.trim() || saving) return;
    setSaving(true);
    await onSubmit(reason.trim(), isReturn ? "return" : null);
    setSaving(false);
    onClose();
  }
  return (
    <Sheet title="자재 반려·반납" onClose={onClose}>
      <div className="bg-slate-100 rounded-xl p-3 mb-4">
        <p className="text-sm font-bold text-slate-800">{siteName} · {part}</p>
        {suppliedDate && <p className="text-[11px] text-slate-400 mt-0.5">{suppliedDate} 지급</p>}
      </div>
      <Field label="어떤 경우인가요?">
        <div className="grid grid-cols-2 gap-2">
          {[
            { key: "wrong", label: "자재가 잘못 나옴", sub: "다시 받아야 함" },
            { key: "return", label: "고객 변심·교체 취소", sub: "자재 반납" },
          ].map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => setKind(o.key)}
              className={`rounded-xl border px-3 py-2.5 text-left ${kind === o.key ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white"}`}
            >
              <p className={`text-xs font-bold ${kind === o.key ? "text-blue-700" : "text-slate-700"}`}>{o.label}</p>
              <p className="text-[10px] text-slate-400 mt-0.5">{o.sub}</p>
            </button>
          ))}
        </div>
      </Field>
      <Field label={isReturn ? "반납 사유" : "반려 사유"}>
        <textarea
          className={inputCls}
          rows={3}
          placeholder={isReturn ? "예: 고객이 교체를 취소했어요 (자재는 반납합니다)" : "예: 인버터 규격이 달라요 / 수량이 부족해요 등"}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      <p className="text-[11px] text-slate-400 mb-4">
        {isReturn
          ? "제출하면 이 건에 연결된 할 일이 취소되고, 자재 담당자에게 반납 확인 요청이 전달됩니다. 자재는 창고로 반납해주세요."
          : "반려하면 이 건에 연결된 할 일이 취소되고, 자재 담당자에게 재지급 요청이 전달됩니다."}
      </p>
      <PrimaryButton disabled={!reason.trim() || saving} onClick={submit} tone="red">
        {saving ? "처리 중..." : isReturn ? "반납 제출" : "반려 제출"}
      </PrimaryButton>
    </Sheet>
  );
}
