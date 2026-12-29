"use client";

// 게시판 — 관리자 콘솔용 데스크톱 화면.
// 모바일 앱 RoomTab과 데이터(feed_posts)를 공유하지만 화면은 완전히 새로 짠다:
// 하단시트/채팅형 UI 대신 가운데 정렬된 카드 목록 + 작성창 상단 고정 + 상세는
// 중앙 모달(adminShared의 Modal)로 — PC 게시판에 맞는 레이아웃.
// 작성자는 실제 로그인한 관리자 이름(AdminAuthContext)을 쓴다 — "관리자"로 뭉뚱그리지 않는다.
import { useContext, useEffect, useState, useMemo, useDeferredValue } from "react";
import { Image as ImageIcon, Pin, ThumbsUp, MessageCircle, Trash2, X, Send, Search, MoreVertical, ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { notify } from "@/lib/push";
import { uploadPhoto, downloadPhoto, downloadPhotosAsZip, extOf, isVideoUrl } from "@/lib/photos";
import { Modal, inputCls, AdminAuthContext, useBackdropClose } from "@/app/components/admin/adminShared";
import { confirmAsync } from "@/app/components/ConfirmHost";
import { profileIdByName } from "@/lib/utils";
import { PhotoLightboxPane, FileAttachmentCard, VideoThumb } from "@/app/components/ui";
import { usePhotoLightboxGestures } from "@/app/hooks/usePhotoLightboxGestures";
import { useMoreOnScroll } from "@/app/hooks/useMoreOnScroll";

// 작성자 이름 첫 글자로 아바타 원을 만든다 — 네이버밴드처럼 글마다 시각적 기준점을 준다.
function Avatar({ name, small }) {
  return (
    <span
      className={`${small ? "w-7 h-7 text-xs" : "w-9 h-9 text-sm"} rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0`}
    >
      {(name || "?")[0]}
    </span>
  );
}

const isImageAttachment = (url) => /\.(jpe?g|png|gif|webp|heic|heif|bmp|svg)(\?|$)/i.test(url);

function timeOf(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function PhotoGrid({ urls, onOpen, compact }) {
  if (!urls?.length) return null;
  // compact: 목록 카드용 — 모바일 앱과 동일하게 썸네일 1장 + 매수 배지만 보여줘서
  // 사진 여러 장인 글도 카드 세로 길이가 늘어나지 않게 한다.
  if (compact) {
    if (!isVideoUrl(urls[0]) && !isImageAttachment(urls[0])) {
      return (
        <div className="relative shrink-0">
          <FileAttachmentCard url={urls[0]} className="w-16 h-16" />
          {urls.length > 1 && (
            <span className="absolute bottom-0.5 right-0.5 bg-black/60 text-white text-[10px] font-bold rounded px-1">{urls.length}</span>
          )}
        </div>
      );
    }
    return (
      <button onClick={(e) => { e.stopPropagation(); onOpen(urls, 0); }} className="relative shrink-0">
        {isVideoUrl(urls[0])
          ? <VideoThumb url={urls[0]} className="w-16 h-16 rounded-lg border border-slate-200" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img loading="lazy" decoding="async" src={urls[0]} alt="" className="w-16 h-16 rounded-lg object-cover border border-slate-200" />}
        {urls.length > 1 && (
          <span className="absolute bottom-0.5 right-0.5 bg-black/60 text-white text-[10px] font-bold rounded px-1">{urls.length}</span>
        )}
      </button>
    );
  }
  return (
    <div className="mt-2 grid grid-cols-4 gap-1.5 max-w-md">
      {urls.map((url, i) =>
        isVideoUrl(url) ? (
          <VideoThumb key={i} url={url} onClick={() => onOpen(urls, i)} className="w-full aspect-square rounded-lg border border-slate-200 cursor-pointer" />
        ) : isImageAttachment(url) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async"
            key={i}
            src={url}
            alt=""
            onClick={() => onOpen(urls, i)}
            className="w-full aspect-square object-cover rounded-lg border border-slate-200 cursor-pointer"
          />
        ) : (
          <FileAttachmentCard key={i} url={url} className="w-full aspect-square" />
        )
      )}
    </div>
  );
}

// 게시글 사진 확대보기 — 여러 장이면 좌우 스와이프/화살표로 넘기고, 더블탭·핀치·휠로 확대.
function PhotoViewerOverlay({ urls, index, onIndexChange, onClose }) {
  const { containerRef, idx, showPrev, showNext, trackStyle, zoom, pan, isGesturing, handlers } =
    usePhotoLightboxGestures(urls.length, index, onIndexChange);

  async function downloadOne() {
    try {
      await downloadPhoto(urls[index], `사진_${index + 1}.${extOf(urls[index])}`);
    } catch (err) {
      alert("다운로드에 실패했습니다: " + (err.message ?? "알 수 없는 오류"));
    }
  }
  async function downloadAll() {
    try {
      await downloadPhotosAsZip(urls, "사진.zip", "사진");
    } catch (err) {
      alert("전체 다운로드에 실패했습니다: " + (err.message ?? "알 수 없는 오류"));
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 flex flex-col overflow-y-auto overscroll-contain" {...useBackdropClose(onClose)}>
      <div className="flex items-center justify-between px-4 py-3 text-white shrink-0" onClick={(e) => e.stopPropagation()}>
        <span className="text-sm font-semibold">{urls.length > 1 ? `${index + 1} / ${urls.length}` : ""}</span>
        <div className="flex items-center gap-2">
          <button onClick={downloadOne} className="text-xs font-bold bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg">
            이 사진 다운로드
          </button>
          {urls.length > 1 && (
            <button onClick={downloadAll} className="text-xs font-bold bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg">
              전체 다운로드
            </button>
          )}
          <button onClick={onClose} className="p-1.5 text-white/80 hover:text-white"><X size={22} /></button>
        </div>
      </div>
      <div ref={containerRef} className="flex-1 relative min-h-0 touch-none overflow-hidden p-6" onClick={(e) => e.stopPropagation()} {...handlers}>
        {urls.length > 1 && (
          <button onClick={() => onIndexChange(Math.max(0, index - 1))} className="absolute left-2 z-20 top-1/2 -translate-y-1/2 text-white bg-black/40 hover:bg-black/60 rounded-full p-2">
            <ChevronLeft size={24} />
          </button>
        )}
        <div className="flex h-full" style={trackStyle}>
          {showPrev && <PhotoLightboxPane key={idx - 1} url={urls[idx - 1]} />}
          <PhotoLightboxPane key={idx} url={urls[idx]} active zoom={zoom} pan={pan} isGesturing={isGesturing} />
          {showNext && <PhotoLightboxPane key={idx + 1} url={urls[idx + 1]} />}
        </div>
        {urls.length > 1 && (
          <button onClick={() => onIndexChange(Math.min(urls.length - 1, index + 1))} className="absolute right-2 z-20 top-1/2 -translate-y-1/2 text-white bg-black/40 hover:bg-black/60 rounded-full p-2">
            <ChevronRight size={24} />
          </button>
        )}
      </div>
    </div>
  );
}

function ComposeBox({ onSubmit, placeholder, compact, members = [] }) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState([]);
  const [notice, setNotice] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState("");
  const [uploading, setUploading] = useState(false);

  async function handleFiles(e) {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!files.length) return;
    setUploading(true);
    try {
      const urls = await Promise.all(files.map((f) => uploadPhoto(f, "room")));
      setPhotos((p) => [...p, ...urls]);
    } catch (err) {
      alert("사진 업로드에 실패했습니다: " + (err.message ?? "알 수 없는 오류"));
    }
    setUploading(false);
  }

  function submit() {
    if (!text.trim() && photos.length === 0) return;
    if (notice && !noticeTitle.trim()) return;
    onSubmit(text.trim(), { photoUrls: photos, isNotice: notice, title: notice ? noticeTitle.trim() : null });
    setText("");
    setPhotos([]);
    setNotice(false);
    setNoticeTitle("");
  }

  // @멘션 자동완성 — 입력 끝이 "@..."면 후보를 띄우고, 고르면 "@이름 "으로 채운다 (모바일 게시판과 동일).
  const tagMatch = /@([가-힣a-zA-Z0-9()]*)$/.exec(text);
  const tagCands = tagMatch ? ["모두", ...members].filter((n) => n.toLowerCase().includes(tagMatch[1].toLowerCase())).slice(0, 8) : [];
  const pickTag = (n) => setText(text.replace(/@[가-힣a-zA-Z0-9()]*$/, "@" + n + " "));

  return (
    <div className={compact ? "" : "bg-white rounded-2xl border border-slate-200 p-4"}>
      <textarea
        className={`${inputCls} resize-none`}
        rows={compact ? 2 : 8}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {tagCands.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {tagCands.map((n) => (
            <button key={n} type="button" onClick={() => pickTag(n)} className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100">
              @{n}
            </button>
          ))}
        </div>
      )}
      {photos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {photos.map((url, i) => (
            <div key={i} className="relative">
              {isVideoUrl(url)
                ? <VideoThumb url={url} className="w-16 h-16 rounded-lg border border-slate-200" />
                : isImageAttachment(url)
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img loading="lazy" decoding="async" src={url} alt="" className="w-16 h-16 object-cover rounded-lg border border-slate-200" />
                  : <FileAttachmentCard url={url} className="w-16 h-16" />}
              <button
                onClick={() => setPhotos((p) => p.filter((_, idx) => idx !== i))}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-800 text-white flex items-center justify-center"
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
      {!compact && notice && (
        <input
          className={`${inputCls} mt-2.5`}
          placeholder="공지 제목을 입력하세요 (필수)"
          value={noticeTitle}
          onChange={(e) => setNoticeTitle(e.target.value)}
        />
      )}
      <div className="flex items-center justify-between mt-2.5">
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 cursor-pointer">
            <ImageIcon size={16} />
            사진·영상·파일
            <input type="file" multiple className="hidden" onChange={handleFiles} disabled={uploading} />
          </label>
          {!compact && (
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <input type="checkbox" checked={notice} onChange={(e) => setNotice(e.target.checked)} />
              공지로 등록
            </label>
          )}
        </div>
        <button
          onClick={submit}
          disabled={uploading || (!text.trim() && photos.length === 0) || (notice && !noticeTitle.trim())}
          className="flex items-center gap-1.5 text-xs font-bold text-white bg-blue-700 disabled:bg-slate-300 px-4 py-2 rounded-lg"
        >
          <Send size={13} /> {uploading ? "업로드 중..." : "등록"}
        </button>
      </div>
    </div>
  );
}

// 글 수정 폼 — 목록 카드·상세 모달 둘 다에서 공용으로 쓴다. 기존 첨부 미리보기(삭제 가능) +
// 추가 업로드까지 ComposeBox와 동일하게 다룬다.
function EditPostForm({ editText, setEditText, editTitle, setEditTitle, showTitle, editPhotos, setEditPhotos, editUploading, onPickFiles, saveEdit, onCancel }) {
  return (
    <div>
      {showTitle && (
        <input
          className={`${inputCls} font-bold mb-2`}
          placeholder="공지 제목을 입력하세요 (필수)"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
        />
      )}
      <textarea
        className={`${inputCls} resize-none`}
        rows={3}
        value={editText}
        onChange={(e) => setEditText(e.target.value)}
        autoFocus
      />
      {editPhotos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {editPhotos.map((url, i) => (
            <div key={i} className="relative">
              {isVideoUrl(url)
                ? <VideoThumb url={url} className="w-16 h-16 rounded-lg border border-slate-200" />
                : isImageAttachment(url)
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img loading="lazy" decoding="async" src={url} alt="" className="w-16 h-16 object-cover rounded-lg border border-slate-200" />
                  : <FileAttachmentCard url={url} className="w-16 h-16" />}
              <button
                onClick={() => setEditPhotos((p) => p.filter((_, idx) => idx !== i))}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-800 text-white flex items-center justify-center"
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between mt-1.5">
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 cursor-pointer">
          <ImageIcon size={16} />
          사진·영상·파일
          <input type="file" multiple className="hidden" onChange={onPickFiles} disabled={editUploading} />
        </label>
        <div className="flex gap-2">
          <button onClick={saveEdit} disabled={editUploading} className="text-xs font-bold text-white bg-blue-700 disabled:bg-slate-300 rounded-lg px-3.5 py-1.5">저장</button>
          <button onClick={onCancel} className="text-xs font-bold text-slate-400 px-2.5 py-1.5">취소</button>
        </div>
      </div>
    </div>
  );
}

// 게시글 카드 — 게시판 목록·공지사항 전체보기 화면 공용(둘 다 같은 스타일로 보이게).
function PostCard({ p, comments, liked, likes, menuOpen, onToggleMenu, onOpenDetail, onStartEdit, onNoticeClick, onDelete, editingId, editText, setEditText, editTitle, setEditTitle, saveEdit, setEditingId, onToggleLike, onOpenPhoto, editPhotos, setEditPhotos, editUploading, onPickEditFiles }) {
  return (
    <div
      onClick={onOpenDetail}
      className={`bg-white rounded-2xl border p-4 cursor-pointer ${p.isNotice ? "border-amber-300 bg-amber-50/40" : "border-slate-200"}`}
    >
      <div className="flex items-start gap-3">
        <Avatar name={p.author} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-bold text-slate-800 text-sm truncate">{p.author}</span>
              {p.isNotice && (
                <span className="flex items-center gap-0.5 text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full shrink-0">
                  <Pin size={10} /> 공지
                </span>
              )}
              <span className="text-[11px] text-slate-400 shrink-0">{timeOf(p.createdAt)}</span>
            </div>
            <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
              <button onClick={onToggleMenu} className="p-1 text-slate-300 hover:text-slate-500" aria-label="더보기">
                <MoreVertical size={16} />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-7 z-10 bg-white rounded-xl border border-slate-200 shadow-lg py-1 w-36">
                  <button onClick={onStartEdit} className="w-full text-left px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                    수정하기
                  </button>
                  <button onClick={onNoticeClick} className="w-full text-left px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                    {p.isNotice ? "공지 해제" : "공지로 등록"}
                  </button>
                  <button onClick={onDelete} className="w-full text-left px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50">
                    삭제하기
                  </button>
                </div>
              )}
            </div>
          </div>
          {editingId === p.id ? (
            <div className="mt-1.5" onClick={(e) => e.stopPropagation()}>
              <EditPostForm
                editText={editText} setEditText={setEditText}
                editTitle={editTitle} setEditTitle={setEditTitle} showTitle={p.isNotice}
                editPhotos={editPhotos} setEditPhotos={setEditPhotos}
                editUploading={editUploading} onPickFiles={onPickEditFiles}
                saveEdit={saveEdit} onCancel={() => setEditingId(null)}
              />
            </div>
          ) : (
            <div className="mt-1.5">
              {p.title && <p className="text-sm font-extrabold text-slate-800 mb-1">{p.title}</p>}
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{p.text}</p>
            </div>
          )}
          {editingId !== p.id && p.photoUrls?.length > 0 && (
            <div className="mt-2">
              <PhotoGrid urls={p.photoUrls} onOpen={onOpenPhoto} compact />
            </div>
          )}
          <div className="flex items-center gap-4 mt-3 pt-2.5 border-t border-slate-50" onClick={(e) => e.stopPropagation()}>
            <button onClick={onToggleLike} className={`flex items-center gap-1.5 text-xs font-bold ${liked ? "text-blue-600" : "text-slate-500"}`}>
              <ThumbsUp size={15} fill={liked ? "currentColor" : "none"} /> {likes.length > 0 ? likes.length : "좋아요"}
            </button>
            <button onClick={onOpenDetail} className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <MessageCircle size={15} /> {comments.length > 0 ? `댓글 ${comments.length}` : "댓글"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RoomAdmin({ data, setData, focusId, onFocusHandled }) {
  const { name: ADMIN_NAME, id: adminId } = useContext(AdminAuthContext);
  const [search, setSearch] = useState("");
  const [detailId, setDetailId] = useState(null);
  // 푸시 알림(/?openPost=…)으로 들어오면 그 글의 상세를 바로 연다.
  useEffect(() => {
    if (!focusId) return;
    setDetailId(focusId);
    onFocusHandled?.();
  }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [photoViewer, setPhotoViewer] = useState(null); // { urls, index }
  const [menuFor, setMenuFor] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editPhotos, setEditPhotos] = useState([]);
  const [editUploading, setEditUploading] = useState(false);
  const [composing, setComposing] = useState(false); // 글쓰기 모달
  const [showNoticeFeed, setShowNoticeFeed] = useState(false); // 공지사항 전체보기 화면

  const feed = data.feed ?? [];
  // title 컬럼은 마이그레이션 134 실행 전엔 존재하지 않는다 — 있을 때만 써서 그 전엔 글쓰기 자체가 깨지지 않게 한다.
  const titleReady = feed.some((p) => p.title !== undefined);
  // 댓글은 글별로 한 번만 묶는다 — 글마다 전체 목록을 훑으면 글이 쌓일수록 검색이 느려진다.
  const commentsByPost = useMemo(() => {
    const byPost = new Map();
    for (const p of feed) {
      if (!p.replyToId) continue;
      if (!byPost.has(p.replyToId)) byPost.set(p.replyToId, []);
      byPost.get(p.replyToId).push(p);
    }
    for (const list of byPost.values()) list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    return byPost;
  }, [feed]);
  const commentsOf = (id) => commentsByPost.get(id) ?? [];

  // 공지는 일반 목록에서 빼서(기사어플과 동일) 상단 핀 박스·공지사항 전체보기에서만 보여준다.
  const allNotices = feed
    .filter((p) => p.isNotice && !p.replyToId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const pinnedNotices = allNotices.slice(0, 3);

  // 공지는 위에서 따로 뽑는다. 검색은 과거 글 전체가 대상이고, 화면에는 30개씩만 그린다.
  const q = useDeferredValue(search).trim().toLowerCase();
  const roots = useMemo(() => feed
    .filter((p) => !p.replyToId && !p.isNotice)
    .filter((p) => {
      if (!q) return true;
      if ((p.text ?? "").toLowerCase().includes(q) || (p.author ?? "").toLowerCase().includes(q)) return true;
      return (commentsByPost.get(p.id) ?? []).some((c) => (c.text ?? "").toLowerCase().includes(q) || (c.author ?? "").toLowerCase().includes(q));
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)), [feed, commentsByPost, q]);
  const [limit, moreRef] = useMoreOnScroll(q);

  async function sendPost(text, extra = {}) {
    const newPost = {
      id: "p" + Date.now() + Math.random().toString(36).slice(2, 6),
      author: ADMIN_NAME,
      time: new Date().toTimeString().slice(0, 5),
      createdAt: new Date().toISOString(),
      text,
      photoUrls: extra.photoUrls ?? [],
      replyToId: extra.replyToId ?? null,
      reactions: {},
      isNotice: extra.isNotice ?? false,
      title: extra.title ?? null,
    };
    await supabase.from("feed_posts").insert({
      id: newPost.id,
      author: newPost.author,
      body: newPost.text,
      photo_urls: newPost.photoUrls.length ? newPost.photoUrls : null,
      reply_to_id: newPost.replyToId,
      author_id: adminId,
      is_notice: newPost.isNotice,
      ...(titleReady ? { title: newPost.title } : {}),
    });
    setData((prev) => ({ ...prev, feed: [...(prev.feed ?? []), newPost] }));
    // 게시판 알림 — 앱과 동일하게 @멘션 대상·공지 전원에게 (콘솔에서 쓴 글도 기사 폰에 뜨게).
    const myId = adminId;
    const tags = [...text.matchAll(/@([가-힣a-zA-Z0-9()]+)/g)].map((m) => m[1]);
    const mentionIds = tags.includes("모두")
      ? (data.profiles ?? []).filter((p) => p.is_active !== false && p.id !== myId).map((p) => p.id)
      : (data.profiles ?? []).filter((p) => tags.includes(p.name) && p.id !== myId).map((p) => p.id);
    if (mentionIds.length) notify("room_mention", { profileIds: mentionIds, title: `${ADMIN_NAME}님이 회원님을 언급했어요`, body: text.slice(0, 60), url: `/?openPost=${newPost.id}` });
    if (newPost.isNotice) {
      notify("room_notice", { title: "새 공지가 등록됐어요", body: newPost.title || text.slice(0, 60), url: `/?openPost=${newPost.id}` });
    } else if (!newPost.replyToId) {
      // 새 글(댓글 제외) 전체 알림 — 앱(ElevatorFieldApp.jsx handleSendFeedPost)에만 있고 콘솔엔
      // 빠져있던 것을 추가. 이 글로 이미 멘션 알림을 받은 사람은 중복으로 안 보낸다.
      const mentionSet = new Set(mentionIds);
      const newPostIds = (data.profiles ?? []).filter((p) => p.is_active !== false && p.id !== myId && !mentionSet.has(p.id)).map((p) => p.id);
      if (newPostIds.length) notify("room_new_post", { profileIds: newPostIds, title: `${ADMIN_NAME}님이 새 글을 올렸어요`, body: text.slice(0, 60), url: `/?openPost=${newPost.id}` });
    }
    // 댓글이면 원글 작성자에게 알림 (본인 글에 본인이 단 댓글은 제외).
    if (newPost.replyToId) {
      const parentPost = feed.find((p) => p.id === newPost.replyToId);
      const authorId = parentPost?.authorId ?? profileIdByName(data.profiles, parentPost?.author);
      if (authorId && authorId !== myId) notify("room_comment", {
        profileIds: [authorId],
        title: `${ADMIN_NAME}님이 내 글에 댓글을 남겼어요`,
        body: text.slice(0, 60),
        url: `/?openPost=${newPost.replyToId}`,
      });
    }
  }

  async function toggleLike(postId) {
    const post = feed.find((p) => p.id === postId);
    if (!post) return;
    const cur = post.reactions?.["👍"] ?? [];
    const next = cur.includes(ADMIN_NAME) ? cur.filter((n) => n !== ADMIN_NAME) : [...cur, ADMIN_NAME];
    const reactions = { ...(post.reactions ?? {}), "👍": next };
    setData((prev) => ({ ...prev, feed: prev.feed.map((p) => (p.id === postId ? { ...p, reactions } : p)) }));
    await supabase.from("feed_posts").update({ reactions }).eq("id", postId);
  }

  async function deletePost(postId) {
    if (!(await confirmAsync("이 글을 삭제할까요? 댓글도 함께 삭제됩니다."))) return;
    setData((prev) => ({ ...prev, feed: prev.feed.filter((p) => p.id !== postId && p.replyToId !== postId) }));
    await supabase.from("feed_posts").delete().eq("reply_to_id", postId);
    await supabase.from("feed_posts").delete().eq("id", postId);
    if (detailId === postId) setDetailId(null);
  }

  function startEdit(p) {
    setEditingId(p.id);
    setEditText(p.text ?? "");
    setEditTitle(p.title ?? "");
    setEditPhotos(p.photoUrls ?? []);
    setMenuFor(null);
  }
  async function saveEdit() {
    const text = editText.trim();
    if (!text && editPhotos.length === 0) return;
    const id = editingId;
    const photoUrls = editPhotos;
    const title = editTitle.trim() || null;
    setEditingId(null);
    setData((prev) => ({ ...prev, feed: prev.feed.map((p) => (p.id === id ? { ...p, text, photoUrls, ...(titleReady ? { title } : {}) } : p)) }));
    await supabase.from("feed_posts").update({ body: text, photo_urls: photoUrls.length ? photoUrls : null, ...(titleReady ? { title } : {}) }).eq("id", id);
  }
  async function pickEditFiles(e) {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!files.length) return;
    setEditUploading(true);
    try {
      const urls = await Promise.all(files.map((f) => uploadPhoto(f, "room")));
      setEditPhotos((p) => [...p, ...urls]);
    } catch (err) {
      alert("사진 업로드에 실패했습니다: " + (err.message ?? "알 수 없는 오류"));
    }
    setEditUploading(false);
  }

  // 등록(isNotice: true)일 때만 title을 받는다 — 호출부(카드 목록·상세 모달)에서 prompt로 미리 받아 넘긴다.
  async function setNotice(postId, isNotice, title) {
    setData((prev) => ({ ...prev, feed: prev.feed.map((p) => (p.id === postId ? { ...p, isNotice, ...(isNotice ? { title: title ?? p.title } : {}) } : p)) }));
    await supabase.from("feed_posts").update({ is_notice: isNotice, ...(isNotice && titleReady ? { title } : {}) }).eq("id", postId);
    if (isNotice) {
      notify("room_notice", { title: "새 공지가 등록됐어요", body: title || "", url: `/?openPost=${postId}` });
    }
  }
  // "공지로 등록" 클릭 — 켤 때만 제목을 prompt로 받는다(끌 때는 바로 해제).
  function handleNoticeClick(p) {
    if (p.isNotice) { setNotice(p.id, false); return; }
    const t = prompt("공지 제목을 입력하세요");
    if (t === null) return;
    if (!t.trim()) { alert("제목을 입력해주세요"); return; }
    setNotice(p.id, true, t.trim());
  }

  const detailPost = detailId ? feed.find((p) => p.id === detailId) : null;

  // PostCard 하나에 필요한 공통 props — 목록·공지사항 전체보기 둘 다에서 재사용.
  function cardProps(p) {
    const comments = commentsOf(p.id);
    const likes = p.reactions?.["👍"] ?? [];
    return {
      p, comments, likes,
      liked: likes.includes(ADMIN_NAME),
      menuOpen: menuFor === p.id,
      onToggleMenu: () => setMenuFor(menuFor === p.id ? null : p.id),
      onOpenDetail: () => setDetailId(p.id),
      onStartEdit: () => startEdit(p),
      onNoticeClick: () => { handleNoticeClick(p); setMenuFor(null); },
      onDelete: () => { setMenuFor(null); deletePost(p.id); },
      editingId, editText, setEditText, editTitle, setEditTitle, saveEdit, setEditingId,
      editPhotos, setEditPhotos, editUploading, onPickEditFiles: pickEditFiles,
      onToggleLike: () => toggleLike(p.id),
      onOpenPhoto: (urls, index) => setPhotoViewer({ urls, index }),
    };
  }

  return (
    <div className="max-w-[100rem] mx-auto space-y-4">
      {showNoticeFeed ? (
        <div className="flex items-center gap-2">
          <button onClick={() => setShowNoticeFeed(false)} className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100" aria-label="뒤로">
            <ChevronLeft size={20} />
          </button>
          <h1 className="text-xl font-bold text-slate-800">공지사항</h1>
          <span className="text-sm text-slate-400">전체 {allNotices.length}건</span>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-slate-800">게시판</h1>
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="글 검색"
                className={`${inputCls} pl-9`}
              />
            </div>
            <button onClick={() => setComposing(true)} className="flex items-center gap-1.5 text-sm font-bold text-white bg-blue-700 rounded-xl px-4 py-2.5 whitespace-nowrap">
              <Pencil size={15} /> 글쓰기
            </button>
          </div>
        </div>
      )}

      {showNoticeFeed ? (
        <div className="space-y-3">
          {allNotices.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-16">등록된 공지가 없습니다</p>
          ) : (
            allNotices.map((p) => <PostCard key={p.id} {...cardProps(p)} />)
          )}
        </div>
      ) : (
        <>
          {pinnedNotices.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-amber-100 flex items-center justify-between">
                <p className="text-xs font-extrabold text-amber-700">📌 공지</p>
                <button onClick={() => setShowNoticeFeed(true)} className="text-xs font-bold text-amber-700 underline underline-offset-2">전체보기</button>
              </div>
              {pinnedNotices.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => setDetailId(p.id)}
                  className={`w-full text-left px-4 py-2.5 flex items-center gap-2 hover:bg-amber-100 ${i < pinnedNotices.length - 1 ? "border-b border-amber-100" : ""}`}
                >
                  <span className="text-[10px] font-bold text-white bg-amber-600 rounded px-1.5 py-0.5 shrink-0">공지</span>
                  <span className="text-sm font-bold text-slate-800 truncate">{p.title || p.text}</span>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-3">
            {roots.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-16">등록된 글이 없습니다</p>
            ) : (
              roots.slice(0, limit).map((p) => <PostCard key={p.id} {...cardProps(p)} />)
            )}
            {roots.length > limit && <div ref={moreRef} className="py-4 text-center text-xs text-slate-400">이전 글 불러오는 중…</div>}
          </div>
        </>
      )}

      {composing && (
        <Modal title="글쓰기" onClose={() => setComposing(false)} wide>
          <ComposeBox
            onSubmit={(text, extra) => { sendPost(text, extra); setComposing(false); }}
            placeholder="팀에 공지하거나 이야기를 나눠보세요 (@로 멘션)"
            members={(data.profiles ?? []).filter((p) => p.is_active !== false).map((p) => p.name).filter((n) => n && n !== ADMIN_NAME)}
          />
        </Modal>
      )}

      {detailPost && (
        <Modal title={`${detailPost.author}님의 글`} onClose={() => setDetailId(null)} wide>
          <div className="pb-3 mb-3 border-b border-slate-100">
            <div className="flex items-start gap-3">
              <Avatar name={detailPost.author} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-slate-800 text-sm">{detailPost.author}</p>
                  <div className="relative shrink-0">
                    <button onClick={() => setMenuFor(menuFor === detailPost.id ? null : detailPost.id)} className="p-1 text-slate-300 hover:text-slate-500" aria-label="더보기">
                      <MoreVertical size={16} />
                    </button>
                    {menuFor === detailPost.id && (
                      <div className="absolute right-0 top-7 z-10 bg-white rounded-xl border border-slate-200 shadow-lg py-1 w-36">
                        <button onClick={() => startEdit(detailPost)} className="w-full text-left px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                          수정하기
                        </button>
                        <button onClick={() => { handleNoticeClick(detailPost); setMenuFor(null); }} className="w-full text-left px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                          {detailPost.isNotice ? "공지 해제" : "공지로 등록"}
                        </button>
                        <button onClick={() => { setMenuFor(null); deletePost(detailPost.id); }} className="w-full text-left px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50">
                          삭제하기
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mb-1">{timeOf(detailPost.createdAt)}</p>
                {editingId === detailPost.id ? (
                  <EditPostForm
                    editText={editText} setEditText={setEditText}
                    editTitle={editTitle} setEditTitle={setEditTitle} showTitle={detailPost.isNotice}
                    editPhotos={editPhotos} setEditPhotos={setEditPhotos}
                    editUploading={editUploading} onPickFiles={pickEditFiles}
                    saveEdit={saveEdit} onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <>
                    {detailPost.title && <p className="text-sm font-extrabold text-slate-800 mb-1">{detailPost.title}</p>}
                    <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">{detailPost.text}</p>
                    <PhotoGrid urls={detailPost.photoUrls} onOpen={(urls, index) => setPhotoViewer({ urls, index })} />
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="divide-y divide-slate-100 mb-4">
            {commentsOf(detailPost.id).map((c) => (
              <div key={c.id} className="flex items-start gap-2.5 py-2.5">
                <Avatar name={c.author} small />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-700">{c.author} <span className="font-normal text-slate-400">{timeOf(c.createdAt)}</span></p>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap mt-0.5">{c.text}</p>
                  <PhotoGrid urls={c.photoUrls} onOpen={(urls, index) => setPhotoViewer({ urls, index })} />
                </div>
                <button onClick={() => deletePost(c.id)} className="text-slate-300 hover:text-red-500 shrink-0" aria-label="댓글 삭제">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            {commentsOf(detailPost.id).length === 0 && <p className="text-xs text-slate-400 text-center py-4">댓글이 없습니다</p>}
          </div>
          <ComposeBox compact placeholder="댓글 달기 (@로 멘션)" onSubmit={(text, extra) => sendPost(text, { ...extra, replyToId: detailPost.id })} members={(data.profiles ?? []).filter((p) => p.is_active !== false).map((p) => p.name).filter((n) => n && n !== ADMIN_NAME)} />
        </Modal>
      )}

      {photoViewer && (
        <PhotoViewerOverlay
          urls={photoViewer.urls}
          index={photoViewer.index}
          onIndexChange={(i) => setPhotoViewer((v) => ({ ...v, index: i }))}
          onClose={() => setPhotoViewer(null)}
        />
      )}
    </div>
  );
}
