// app/api/generate-replacement-certificate-pdf/route.js
// 교체확인서 PDF를 만들어 그대로 돌려주면서(첫 열람도 곧장 보이게), 동시에 Storage에도
// 올려 URL을 X-Certificate-Url 헤더로 함께 준다. 호출부(BillingsAdmin)가 이 URL을
// billings.certificate_pdf_url에 저장해두면, 다음부터는 이 API를 다시 부르지 않고 그
// 파일을 바로 열어서 몇 초씩 걸리던 재생성(특히 한글 폰트 임베딩)을 건너뛸 수 있다.
import { buildReplacementCertificatePdfBytes } from "@/lib/replacementCertificatePdf";
import { supabase } from "@/lib/supabaseClient";
import { certFingerprint } from "@/lib/certificateFingerprint";

import { authGuard } from "@/lib/verifyToken";

// 사진이 여러 장 붙은 문서는 기본 제한(짧다) 안에 못 끝내고 504가 난다 — 발송 라우트와 같은 60초.
export const maxDuration = 60;

export async function POST(request) {
  const denied = authGuard(request, { adminOnly: true }); if (denied) return denied;
  const cert = await request.json().catch(() => null);
  if (!cert) {
    return Response.json({ ok: false, reason: "요청 본문이 올바르지 않습니다" }, { status: 200 });
  }

  let bytes;
  try {
    bytes = await buildReplacementCertificatePdfBytes(cert);
  } catch (err) {
    return Response.json({ ok: false, reason: `PDF 생성 실패: ${err.message}` }, { status: 200 });
  }

  let certUrl = null;
  if (cert.billingId) {
    // 경로의 v5 = 렌더러 버전 표시. 뷰어는 v5가 아닌 옛 URL을 캐시로 안 쓰고 다시 그린다
    // (부품명 옆 호기 표시가 없던 시절 PDF가 그대로 남아 있어서다).
    // 파일명 앞의 지문 = 이 PDF를 만든 입력값. 뷰어가 지금 내용의 지문과 비교해 안 맞으면
    // 저장본을 안 쓰고 다시 만든다(lib/certificateFingerprint.js 참고).
    const path = `certificates/${cert.billingId}/v6/${certFingerprint(cert)}-${Date.now()}.pdf`;
    const { error: uploadError } = await supabase.storage
      .from("photos")
      .upload(path, Buffer.from(bytes), { contentType: "application/pdf", upsert: true });
    if (!uploadError) {
      certUrl = supabase.storage.from("photos").getPublicUrl(path).data.publicUrl;
    }
  }

  return new Response(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      ...(certUrl ? { "X-Certificate-Url": certUrl } : {}),
    },
  });
}
