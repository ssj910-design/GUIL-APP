// 솔라피 발송 결과 수신 — 알림톡/문자가 고객 폰에 실제로 도착했는지 알려주는 창구.
//
// 발송 API가 주는 건 "접수했다"까지라, 카톡 미가입·차단·번호오류로 못 받은 건은 앱에선
// 성공처럼 보인다. 그래서 솔라피가 결과를 확정하면(SINGLE-REPORT 이벤트) 여기로 알려주고,
// 그 messageId로 발송 이력(send_log)을 찾아 상태를 채운다. 견적(quote_requests)·청구서
// (billings) 둘 다 같은 send_log 모양을 쓰므로 두 테이블을 순서대로 찾아본다.
//
// 등록: 콘솔(또는 API)에서 이벤트 SINGLE-REPORT, URL을 아래로.
//   https://guil-app-pi.vercel.app/api/solapi-webhook?token=<SOLAPI_WEBHOOK_TOKEN>
// 인증은 URL의 token 하나로 한다 — 솔라피 서명 방식에 의존하지 않아 단순하고, 토큰을
// 모르면 아무나 상태를 조작할 수 없다.
import { after } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const db = () => supabaseAdmin;
const LOG_TABLES = ["quote_requests", "billings"];

// 솔라피 상태코드 → 사람이 읽는 상태. 4000이 성공, 나머지는 실패 사유가 따라온다.
function statusOf(report) {
  const code = String(report.statusCode ?? "");
  if (code === "4000") return "delivered";
  return code ? "failed" : "pending";
}

export async function POST(request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!process.env.SOLAPI_WEBHOOK_TOKEN || token !== process.env.SOLAPI_WEBHOOK_TOKEN) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  // 배열 / { data: [...] } / 단건(테스트 이벤트) 세 모양으로 올 수 있다 — 콘솔에 찍힌 실제
  // 요청 본문은 { data: [리포트 6건] } 이었다.
  const reports = Array.isArray(body)
    ? body
    : Array.isArray(body?.data)
      ? body.data
      : [body].filter(Boolean);
  // 솔라피 타임아웃은 5초인데, 리포트가 한 번에 여러 건 오면 건당 DB 왕복이 그 안에 안 끝난다.
  // (실제로 6건짜리 호출이 "응답 시간 초과"로 실패했다.) 접수만 즉시 알리고 갱신은 응답 뒤에 한다.
  if (reports.length) after(() => applyReports(reports));
  return Response.json({ ok: true, accepted: reports.length });
}

// send_log 갱신 본체 — 응답을 보낸 뒤에 돈다.
async function applyReports(reports) {
  const supabase = db();

  for (const r of reports) {
    const messageId = r?.messageId;
    if (!messageId) continue;
    const groupId = r?.groupId ?? null;
    let matched = false;

    // send_log(jsonb 배열) 안에 이 messageId가 든 행을 테이블 순서대로 찾는다.
    for (const table of LOG_TABLES) {
      const { data: rows } = await supabase
        .from(table)
        .select("id,send_log")
        .contains("send_log", [{ messageId }]);
      const row = rows?.[0];
      if (!row) continue; // 이 테이블엔 없음 — 다음 테이블 확인
      matched = true;

      const nextLog = (row.send_log ?? []).map((e) =>
        e.messageId === messageId
          ? {
              ...e,
              status: statusOf(r),
              statusCode: r.statusCode ?? null,
              // 실패 사유(카톡 미가입 등)를 그대로 남긴다 — 화면에서 보여줘야 대응이 된다.
              statusMessage: r.reason ?? r.statusMessage ?? null,
              reportedAt: r.dateReceived ?? new Date().toISOString(),
            }
          : e
      );
      await supabase.from(table).update({ send_log: nextLog }).eq("id", row.id);
      break;
    }

    // 알림톡이 거부되면 솔라피가 문자로 대체발송하는데, 그 건은 messageId가 달라 위에서 못 찾는다.
    // 같은 groupId를 공유하므로 그 알림톡 이력에 "문자 대체발송 결과"로 붙인다.
    if (matched || !groupId) continue;
    for (const table of LOG_TABLES) {
      const { data: rows } = await supabase
        .from(table)
        .select("id,send_log")
        .contains("send_log", [{ groupId }]);
      const row = rows?.[0];
      if (!row) continue;

      const nextLog = (row.send_log ?? []).map((e) =>
        e.groupId === groupId
          ? {
              ...e,
              fallback: {
                status: statusOf(r),
                statusCode: r.statusCode ?? null,
                statusMessage: r.reason ?? r.statusMessage ?? null,
                type: r.type ?? null,
                to: r.to ?? null,
              },
              reportedAt: r.dateReceived ?? new Date().toISOString(),
            }
          : e
      );
      await supabase.from(table).update({ send_log: nextLog }).eq("id", row.id);
      break;
    }
  }
}

// 솔라피가 등록 시 URL 유효성을 확인할 수 있어 GET도 열어둔다(상태만 응답, 데이터 없음).
export async function GET() {
  return Response.json({ ok: true, service: "solapi-webhook" });
}
