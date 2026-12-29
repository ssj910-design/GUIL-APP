"use client";
import { useState, useCallback, useRef } from "react";

const PAGE = 30;

// 긴 목록을 30개씩 그린다 — 반환한 moreRef를 붙인 요소가 화면에 보이면 30개를 더 연다.
// resetKey(검색어 등)가 바뀌면 다시 처음 30개부터.
export function useMoreOnScroll(resetKey) {
  const [limit, setLimit] = useState(PAGE);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setLimit(PAGE);
  }
  const observer = useRef(null);
  // limit이 바뀔 때마다 다시 관찰한다 — 30개를 더 그려도 끝이 계속 보이면 이어서 더 연다.
  const moreRef = useCallback((el) => {
    observer.current?.disconnect();
    if (!el) return;
    observer.current = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.current.disconnect();
      setLimit(limit + PAGE);
    });
    observer.current.observe(el);
  }, [limit]);
  return [limit, moreRef];
}
