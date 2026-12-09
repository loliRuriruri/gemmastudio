import { useEffect, useState } from "react";

type VisionStatus = {
  ok?: boolean;
  active_model?: string | null;
  vision_supported?: boolean | null;
  analysis_allowed?: boolean;
  busy?: boolean;
  analyzer?: string;
  detail?: string;
  woke?: boolean;
  mid_analysis_preempt?: string;
  studios?: { gemma?: string; imagination?: string };
  error?: string;
  canceled?: boolean;
  server_stopped?: boolean;
};

function visionLabel(status: VisionStatus | null): string {
  if (!status) return "조회 중";
  if (status.vision_supported === true) return "지원";
  if (status.vision_supported === false) return "미지원";
  return "확인 불가";
}

export function StyleDnaVisionCard() {
  const [status, setStatus] = useState<VisionStatus | null>(null);
  const [message, setMessage] = useState("상태 조회는 모델을 불러오거나 종료하지 않습니다.");

  async function refresh() {
    try {
      const res = await fetch("/api/style-dna-vision");
      const body = await res.json() as VisionStatus;
      setStatus(body);
      if (body.detail === "vision_unsupported") {
        setMessage("현재 활성 모델은 Vision을 지원하지 않습니다. 새 참조 이미지 분석만 비활성화됩니다. 저장된 프리셋, 수동 JSON, 이미지 생성, Retake는 사용할 수 있습니다.");
      }
    } catch {
      setMessage("상태 조회에 실패했습니다. 공유 LLM은 종료하지 않았습니다.");
    }
  }

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 10000);
    return () => window.clearInterval(timer);
  }, []);

  async function cancelAnalysis() {
    const res = await fetch("/api/style-dna-vision/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const body = await res.json() as VisionStatus;
    setStatus((prev) => ({ ...(prev || {}), ...body }));
    if (res.status === 401) {
      setMessage("대시보드 토큰이 없어 제어 요청을 거부했습니다. 공유 LLM은 그대로입니다.");
      return;
    }
    if (body.server_stopped) {
      setMessage("취소 응답이 서버 종료를 표시했습니다. 이 상태는 허용되지 않습니다.");
      return;
    }
    setMessage(body.canceled
      ? "진행 중인 Style DNA 분석 요청만 취소했습니다. 공유 LLM은 종료하지 않았습니다."
      : (body.detail || body.error || "취소할 분석 요청이 없습니다. 공유 LLM은 종료하지 않았습니다."));
    void refresh();
  }

  return (
    <section className="sp-models" aria-label="Style DNA Vision">
      <h3>Style DNA Vision</h3>
      <p className="sp-models__hint">
        이미 실행 중인 DGX1 공통 LLM의 Vision 상태만 읽습니다. 이 카드는 모델을 시작, 종료, 언로드, 삭제하지 않습니다.
      </p>
      <p>
        활성 LLM {status?.active_model || "확인 불가"} · Vision {visionLabel(status)} · 신규 참조 분석 {status?.analysis_allowed ? "허용" : "불가"}
      </p>
      <p>
        분석기 {status?.analyzer === "up" ? "응답" : "중지"} · 진행 {status?.busy ? "busy" : "대기"} · 분석 중 선점 {status?.mid_analysis_preempt || "unsupported"}
      </p>
      <p className="sp-models__hint">
        GemmaStudio {status?.studios?.gemma || "not_probed"} · Imagination Studio {status?.studios?.imagination || "not_probed"}
      </p>
      <p className="sp-models__hint">{message}</p>
      <div>
        <button type="button" className="btn btn--sm" onClick={() => void refresh()}>상태 새로고침</button>
        <button type="button" className="btn btn--sm" onClick={() => void cancelAnalysis()}>이 분석 취소</button>
      </div>
    </section>
  );
}
