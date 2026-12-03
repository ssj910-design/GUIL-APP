"use client";

// 콘솔 당직·숙직 근무표 — 모바일 홈탭과 같은 달력을 그대로 쓴다.
// DutyRoster는 AuthContext(role·selfId·engineers)를 보므로 여기서 관리자용 값을 넣어준다.
// 근무표 생성(근무제 선택) 위젯은 모바일앱과 공유하는 DutyGenerateWidget이다.
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabaseClient";
import { AuthContext } from "@/app/components/context";
import { confirmAsync } from "@/app/components/ConfirmHost";
import { DutyRoster } from "@/app/components/DutyRoster";
import { DutyGenerateWidget } from "@/app/components/DutyGenerateWidget";
import { mapDutySchedule, mapDutySwap } from "@/lib/mappers";
import { TODAY_STR } from "@/lib/constants";
import { isDayOff } from "@/lib/utils";

export default function DutyAdmin({ data, setData }) {
  // 배정 대상 = 기사 + 자재담당관리자(admin_tier "material") — 자재담당자도 기사와 동일하게 근무표에 들어간다.
  const engineers = data.profiles.filter((p) => (p.role === "engineer" || p.admin_tier === "material") && p.is_active !== false);
  const [schedules, setSchedules] = useState([]);
  const [swaps, setSwaps] = useState([]);

  useEffect(() => {
    // 지난달치까지 함께 불러온다 — 자동배정이 직전 순번을 이어받는지 눈으로 확인할 수 있게
    const from = TODAY_STR.slice(0, 8) + "01";
    Promise.all([
      supabase.from("duty_schedules").select("*").gte("duty_date", from).order("duty_date"),
      supabase.from("duty_swaps").select("*"),
    ]).then(([s, w]) => {
      setSchedules((s.data ?? []).map(mapDutySchedule));
      setSwaps((w.data ?? []).map(mapDutySwap));
    });
  }, []);

  async function setPerson(iso, kind, profileId) {
    // 이미 승인된 연차가 있는 날짜로 배정하려는 건지 확인 — 막지는 않고 관리자가 알고 결정하게 경고만 한다.
    if (profileId) {
      const { data: hits } = await supabase.from("leaves").select("kind,note")
        .eq("profile_id", profileId).eq("status", "승인")
        .lte("start_date", iso).gte("end_date", iso);
      const leaveHit = (hits ?? []).filter(isDayOff);
      if (leaveHit.length) {
        const engName = data.profiles.find((p) => p.id === profileId)?.name ?? "이 사람";
        if (!(await confirmAsync(`${engName}님은 ${iso}에 ${leaveHit[0].kind}가 있어요.\n그래도 배정할까요?`))) return;
      }
    }
    const { data: rows } = await supabase.from("duty_schedules")
      .upsert({ duty_date: iso, kind, profile_id: profileId }, { onConflict: "duty_date,kind" }).select();
    const row = rows?.[0];
    if (row) setSchedules((p) => [...p.filter((x) => x.id !== row.id), mapDutySchedule(row)]
      .sort((a, b) => a.dutyDate.localeCompare(b.dutyDate)));
  }

  return (
    <AuthContext.Provider value={{ name: "관리자", role: "admin", selfId: null, engineers, engineerNames: engineers.map((e) => e.name), profiles: data.profiles }}>
      <div className="max-w-3xl">
        <DutyRoster
          embedded
          schedules={schedules}
          swaps={swaps}
          onSetPerson={setPerson}
          onRequestSwap={() => {}}
          onRespondSwap={() => {}}
          belowCalendar={
            <DutyGenerateWidget
              schedules={schedules}
              onSchedulesChange={setSchedules}
              onEngineersChange={(updater) => setData((prev) => ({ ...prev, profiles: updater(prev.profiles) }))}
            />
          }
        />
      </div>
    </AuthContext.Provider>
  );
}
