import { useEffect, useState } from "react";

type ModelFile = { name: string; path?: string; bytes: number | null; missing?: boolean };
type VisionStatus = {
  ok?: boolean;
  state?: string;
  mode?: string;
  idle_seconds?: number;
  detail?: string;
  woke?: boolean;
  process_running?: boolean;
  port_open?: boolean;
  gpu_bytes?: number;
  host_rss_bytes?: number;
  gpu_measured?: boolean;
  model_files?: ModelFile[];
  studios?: { gemma?: string; imagination?: string };
  error?: string;
  confirmed?: boolean;
};

function bytesOf(value: number | null | undefined): string {
  if (value == null) return "없음";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
}

export function StyleDnaVisionCard() {
  const [status, setStatus] = useState<VisionStatus | null>(null);
  const [idle, setIdle] = useState("180");
  const [deletePath, setDeletePath] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState("상태 조회는 Vision 모델을 불러오지 않습니다.");

  async function refresh() {
    try {
      const res = await fetch("/api/style-dna-vision");
      const body = await res.json() as VisionStatus;
      setStatus(body);
      if (typeof body.idle_seconds === "number") setIdle(String(body.idle_seconds));
    } catch {
      setMessage("상태 조회에 실패했습니다. 모델은 시작하지 않았습니다.");
    }
  }

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 10000);
    return () => window.clearInterval(timer);
  }, []);

  async function send(path: string, payload: object) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json() as VisionStatus;
    setStatus((prev) => ({ ...(prev || {}), ...body }));
    setMessage(body.detail || body.error || body.state || "요청을 보냈습니다.");
    if (body.confirmed === false) {
      setMessage("중지 요청만 전달했습니다. GPU가 비었는지는 프로세스 상태를 다시 확인해야 합니다.");
    }
  }

  const files = status?.model_files || [];
  return (
    <section className="sp-models" aria-label="Style DNA Vision">
      <h3>Style DNA Vision</h3>
      <p className="sp-models__hint">
        이 카드는 Control Center가 떠 있는 DGX1의 Vision 서비스입니다. 10초마다 가벼운 상태만 읽으며 모델을 깨우지 않습니다.
      </p>
      <p>
        상태 {status?.state || "조회 중"} · 정책 {status?.mode || "알 수 없음"} · 프로세스 {status?.process_running ? "실행" : "중지"} · 포트 {status?.port_open ? "열림" : "닫힘"}
      </p>
      <p className="sp-models__hint">
        GPU {status?.gpu_measured ? bytesOf(status.gpu_bytes) : "미측정"} · 호스트 RAM {bytesOf(status?.host_rss_bytes)} · {message}
      </p>
      <p className="sp-models__hint">
        GemmaStudio {status?.studios?.gemma || "not_probed"} · Imagination Studio {status?.studios?.imagination || "not_probed"}
      </p>
      <ul>
        {files.length === 0 ? <li>모델 파일 정보는 관리 서비스가 떠 있을 때만 표시됩니다.</li> : null}
        {files.map((file) => (
          <li key={file.name}>{file.name} · {file.missing ? "없음" : bytesOf(file.bytes)} · {file.path}</li>
        ))}
      </ul>
      <div>
        <button type="button" className="btn btn--sm" onClick={() => void send("/api/style-dna-vision/mode", { mode: "auto" })}>자동 대기</button>
        <button type="button" className="btn btn--sm" onClick={() => void send("/api/style-dna-vision/mode", { mode: "off" })}>OFF</button>
        <button type="button" className="btn btn--sm" onClick={() => void send("/api/style-dna-vision/restart", {})}>재시작</button>
        <button type="button" className="btn btn--sm" onClick={() => void send("/api/style-dna-vision/cancel", {})}>분석 취소</button>
      </div>
      <label className="sp-models__pref">
        <span>유휴 언로드 초</span>
        <input value={idle} onChange={(event) => setIdle(event.target.value)} inputMode="numeric" />
        <button type="button" className="btn btn--sm" onClick={() => void send("/api/style-dna-vision/idle", { idle_seconds: Number(idle) })}>저장</button>
      </label>
      <label className="sp-models__pref">
        <span>모델 삭제 경로</span>
        <input value={deletePath} onChange={(event) => setDeletePath(event.target.value)} />
        <input type="checkbox" checked={confirmDelete} onChange={(event) => setConfirmDelete(event.target.checked)} />
        <span>삭제를 확인합니다</span>
        <button
          type="button"
          className="btn btn--sm"
          onClick={() => void send("/api/style-dna-vision/delete-model", { path: deletePath, confirm: confirmDelete })}
        >
          삭제 요청
        </button>
      </label>
      <p className="sp-models__hint">삭제 요청은 확인, 공유 파일, 실행 중 서비스를 검사합니다. 이 후보는 검사를 통과해도 파일을 지우지 않습니다.</p>
    </section>
  );
}
