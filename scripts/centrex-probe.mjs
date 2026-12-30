// LG U+ 고급형 센트릭스 확인용 스크립트 — 읽기 전용.
//
// 하는 일은 조회 두 가지뿐이다: 착신전환 상태(getforwardtype), 수신 통화이력(getinboundcall).
// 전화 설정을 바꾸는 API는 부르지 않는다.
//
// 실행: node scripts/centrex-probe.mjs
// 번호와 비밀번호는 실행할 때 입력받고 어디에도 저장하지 않는다. 출력하는 전화번호는
// 뒤 4자리만 남기므로 결과를 그대로 공유해도 된다.
import crypto from "node:crypto";

const BASE = "https://centrex.uplus.co.kr/RestApi/";
const READ_ONLY_APIS = ["getforwardtype", "getinboundcall"];
const NO_DATA = ["4002", "4004"];

const STATUS_KO = {
  ANSWERED: "통화 성공", "NO ANSWER": "무응답", CANCEL: "상대가 먼저 끊음", BUSY: "통화 중", FAILED: "연결 실패",
};
const FORWARD_KO = { 0: "무조건", 1: "안 받을 때", 2: "통화 중일 때", 3: "동시에 울림", 4: "통화 중이거나 안 받을 때" };
const HINT = {
  1003: "번호를 확인하세요. 대표번호 계정의 070 번호여야 합니다.",
  1004: "비밀번호가 틀렸습니다. 반복해서 틀리지 않도록 웹사이트에서 로그인되는지 먼저 확인하세요.",
  1005: "이 번호에 API 부가서비스가 적용돼 있는지 LG U+에 확인하세요.",
  1007: "초기 비밀번호로는 API를 쓸 수 없습니다. centrex.uplus.co.kr에서 바꾼 뒤 다시 실행하세요.",
  1008: "비밀번호 사용기간(3개월)이 지났습니다. centrex.uplus.co.kr에서 바꾼 뒤 다시 실행하세요.",
};

// 7자리 이상 이어진 숫자는 전화번호로 보고 뒤 4자리만 남긴다.
const mask = (v) => String(v ?? "").replace(/\d{7,}/g, (d) => `****${d.slice(-4)}`);

// 한 줄 입력. hidden이면 글자를 화면에 표시하지 않는다.
let piped = null;
async function ask(label, hidden = false) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) {
    if (!piped) {
      let all = "";
      for await (const chunk of stdin) all += chunk;
      piped = all.split(/\r?\n/);
    }
    return piped.shift() ?? "";
  }
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve) => {
    let value = "";
    const finish = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    function onData(text) {
      for (const ch of text) {
        if (ch === "\u0003") { finish(); process.exit(130); } // Ctrl+C
        if (ch === "\r" || ch === "\n") { finish(); resolve(value); return; }
        if (ch === "\u007f" || ch === "\b") {
          if (value && !hidden) stdout.write("\b \b");
          value = value.slice(0, -1);
        } else if (ch >= " ") {
          value += ch;
          if (!hidden) stdout.write(ch);
        }
      }
    }
    stdin.on("data", onData);
  });
}

async function call(api, id, pass, extra = {}) {
  if (!READ_ONLY_APIS.includes(api)) throw new Error(`허용하지 않은 API: ${api}`);
  // 규격서 예시는 비밀번호를 URL에 붙이지만, 기록에 남지 않게 본문으로만 보낸다.
  const res = await fetch(BASE + api, {
    method: "POST",
    body: new URLSearchParams({ id, pass, ...extra }),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`JSON이 아닌 응답 (HTTP ${res.status})`); }
  const code = String(json.SVC_RT ?? "");
  if (code !== "0000" && !NO_DATA.includes(code)) {
    const hint = HINT[code] ? `\n→ ${HINT[code]}` : "";
    throw new Error(`오류 ${code || "코드 없음"}: ${mask(json.SVC_MSG)}${hint}`);
  }
  return json;
}

async function main() {
  console.log("센트릭스 확인 (읽기 전용 — 전화 설정을 바꾸지 않습니다)\n");
  const id = (await ask("대표번호 계정의 070 번호: ")).replace(/\D/g, "");
  const password = await ask("비밀번호 (입력해도 화면에 보이지 않습니다): ", true);
  if (!id || !password) throw new Error("번호와 비밀번호를 모두 입력해야 합니다.");
  const pass = crypto.createHash("sha512").update(password).digest("hex");

  // 첫 조회가 실패하면 여기서 끝난다 — 틀린 비밀번호를 두 번 보내지 않는다.
  const fwd = (await call("getforwardtype", id, pass)).DATAS ?? {};
  console.log("\n[착신전환]");
  if (fwd.FORWARD_USE === "F") {
    console.log(`켜짐 → ${mask(fwd.FORWARD_DATA)} (${FORWARD_KO[fwd.FORWARD_TYPE] ?? `유형 ${fwd.FORWARD_TYPE}`})`);
  } else if (fwd.FORWARD_USE === "V") console.log("음성사서함으로 연결됨");
  else if (!fwd.FORWARD_USE || fwd.FORWARD_USE === "N") console.log("꺼짐");
  else console.log(`알 수 없는 상태: ${mask(fwd.FORWARD_USE)}`);

  await new Promise((r) => setTimeout(r, 2000)); // 연속 호출은 차단될 수 있다 (규격서 1.6)

  const calls = (await call("getinboundcall", id, pass, { page: "1", num_per_page: "20" })).DATAS ?? [];
  console.log(`\n[최근 수신 통화 ${calls.length}건]`);
  if (!calls.length) console.log("이력이 없습니다. 시험 전화를 했다면 대표번호 계정이 맞는지 확인하세요.");
  for (const c of calls) {
    const status = String(c.STATUS ?? "");
    console.log(
      `${c.TIME} | 발신 ${mask(c.SRC) || "번호 없음"} | ${status} (${STATUS_KO[status] ?? "알 수 없음"}) | ` +
      `${c.DURATION}초 | 연결 ${mask(c.APPDATA) || "-"}`
    );
  }
  // 현장 전화번호와 대조하려면 번호 전체가 와야 한다 (관리자 웹은 가운데를 가려서 보여준다).
  const srcs = calls.map((c) => String(c.SRC ?? "")).filter(Boolean);
  if (srcs.length) {
    const hidden = srcs.filter((v) => /[*xX]/.test(v)).length;
    console.log(`\n발신번호 전체 제공: ${hidden ? `아니오 (${srcs.length}건 중 ${hidden}건이 가려져 옴)` : "예"}`);
  }
  console.log("\n이 결과를 그대로 복사해 보내셔도 됩니다. 전화번호는 뒤 4자리만 표시했습니다.");
}

main().catch((e) => {
  console.error(`\n실패: ${e.message}${e.cause?.code ? ` (${e.cause.code})` : ""}`);
  process.exitCode = 1;
});
