package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func fakeUpstreamServer(model string, handler http.HandlerFunc) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/models" {
			w.Header().Set("Content-Type", "application/json")
			if model == "" {
				w.Write([]byte(`{"object":"list","data":[]}`))
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"object": "list",
				"data":   []map[string]any{{"id": model}},
			})
			return
		}
		if handler != nil {
			handler(w, r)
			return
		}
		var req map[string]any
		_ = json.NewDecoder(r.Body).Decode(&req)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"choices": []map[string]any{{
				"finish_reason": "stop",
				"message":       map[string]any{"content": "ok:" + model},
			}},
		})
	}))
}

func resetShimGlobals() {
	modelMu.Lock()
	activeUpstream = ""
	activeSource = "default"
	lastAmbiguous = false
	modelCache = ""
	modelCacheExp = time.Time{}
	modelMu.Unlock()
}

func TestClipOptInAndRedaction(t *testing.T) {
	origOpt := logReqBodies
	defer func() { logReqBodies = origOpt }()

	logReqBodies = false
	if got := clip([]byte("secret prompt")); got != "<13 bytes>" {
		t.Fatalf("expected length-only log when opted out, got %q", got)
	}

	logReqBodies = true
	if got := clip([]byte(`{"headers":"Bearer abcdef123456","prompt":"hi"}`)); !strings.HasPrefix(got, "<redacted ") {
		t.Fatalf("expected bearer header redaction, got %q", got)
	}
	if got := clip([]byte(`{"prompt":"hello"}`)); got != `{"prompt":"hello"}` {
		t.Fatalf("expected clean body when opted in without secrets, got %q", got)
	}
}

func TestLogRotationAt5MB(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "_shim.log")
	openLogFile(p)
	defer func() {
		logMu.Lock()
		if logFile != nil {
			logFile.Close()
			logFile = nil
		}
		logFilePath = ""
		logFileSize = 0
		logMu.Unlock()
	}()

	logMu.Lock()
	logFileSize = maxLogFileBytes
	logMu.Unlock()
	logf("rotated line")

	if _, err := os.Stat(p + ".1"); err != nil {
		t.Fatalf("expected rotated backup _shim.log.1: %v", err)
	}
	data, err := os.ReadFile(p)
	if err != nil || !strings.Contains(string(data), "rotated line") {
		t.Fatalf("expected fresh log file with new line, got err=%v data=%q", err, string(data))
	}
}

func TestDescriptorSwitchingAndNewModelDiscovery(t *testing.T) {
	resetShimGlobals()
	nova := fakeUpstreamServer("FutureOrg/Nova-72B", nil)
	defer nova.Close()

	descPath := filepath.Join(t.TempDir(), "active-llm.json")
	t.Setenv("GEMMASTUDIO_DGX_UPSTREAM", "")
	t.Setenv("GEMMASTUDIO_DGX_ACTIVE_LLM_FILE", descPath)
	t.Setenv("GEMMASTUDIO_DGX_IGNORE_DESCRIPTOR", "0")
	t.Setenv("GEMMASTUDIO_DGX_CANDIDATES", "http://127.0.0.1:1")

	// Switching state blocks forwarding and reports switching on /health
	_ = os.WriteFile(descPath, []byte(`{"state":"switching","model_id":"FutureOrg/Nova-72B","api_base_url":"`+nova.URL+`"}`), 0644)
	req := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", bytes.NewBufferString(`{"model":"default","messages":[]}`))
	rec := httptest.NewRecorder()
	newMux().ServeHTTP(rec, req)
	if rec.Code != 503 || !strings.Contains(rec.Body.String(), "전환 중") {
		t.Fatalf("expected 503 during switching, got %d %s", rec.Code, rec.Body.String())
	}

	hReq := httptest.NewRequest(http.MethodGet, "/health", nil)
	hRec := httptest.NewRecorder()
	newMux().ServeHTTP(hRec, hReq)
	if !strings.Contains(hRec.Body.String(), `"switching"`) {
		t.Fatalf("expected /health state switching, got %s", hRec.Body.String())
	}

	// Ready state discovers arbitrary future model/port and rewrites model name
	_ = os.WriteFile(descPath, []byte(`{"state":"ready","model_id":"FutureOrg/Nova-72B","api_base_url":"`+nova.URL+`"}`), 0644)
	req2 := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", bytes.NewBufferString(`{"model":"default","messages":[]}`))
	rec2 := httptest.NewRecorder()
	newMux().ServeHTTP(rec2, req2)
	if rec2.Code != 200 || !strings.Contains(rec2.Body.String(), "ok:FutureOrg/Nova-72B") {
		t.Fatalf("expected proxy to Nova-72B, got %d %s", rec2.Code, rec2.Body.String())
	}
}

func TestPreDeliverySwitchRecoveryClearedModelCache(t *testing.T) {
	resetShimGlobals()
	qwen := fakeUpstreamServer("DevelopingDad/Qwen3.8", nil)
	glm := fakeUpstreamServer("GLM-5.3-Flash", nil)
	defer glm.Close()

	t.Setenv("GEMMASTUDIO_DGX_UPSTREAM", "")
	t.Setenv("GEMMASTUDIO_DGX_IGNORE_DESCRIPTOR", "1")
	t.Setenv("GEMMASTUDIO_DGX_CANDIDATES", qwen.URL+","+glm.URL)

	if id := modelID(); id != "DevelopingDad/Qwen3.8" {
		t.Fatalf("expected Qwen first, got %q", id)
	}
	// Stop Qwen cleanly before delivery -> dial connection refused triggers 1-time re-discovery to GLM
	qwen.Close()

	req := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", bytes.NewBufferString(`{"model":"remote-qwen","messages":[]}`))
	rec := httptest.NewRecorder()
	newMux().ServeHTTP(rec, req)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "ok:GLM-5.3-Flash") {
		t.Fatalf("expected failover to GLM-5.3-Flash, got %d %s", rec.Code, rec.Body.String())
	}
}

func TestUnapprovedExternalURLRejectedAndLegacyLogPreserved(t *testing.T) {
	resetShimGlobals()
	fallback := fakeUpstreamServer("GLM-5.3-Flash", nil)
	defer fallback.Close()

	if isApprovedUpstreamURL("https://evil.example.com/v1") {
		t.Fatalf("expected unapproved external URL to be rejected")
	}
	if isApprovedUpstreamURL("http://user:pass@127.0.0.1:8000") {
		t.Fatalf("expected URL with credentials to be rejected")
	}
	if !isApprovedUpstreamURL("http://192.168.0.70:8888") {
		t.Fatalf("expected approved DGX1 LAN URL")
	}

	descPath := filepath.Join(t.TempDir(), "active-llm.json")
	t.Setenv("GEMMASTUDIO_DGX_UPSTREAM", "")
	t.Setenv("GEMMASTUDIO_DGX_ACTIVE_LLM_FILE", descPath)
	t.Setenv("GEMMASTUDIO_DGX_IGNORE_DESCRIPTOR", "0")
	t.Setenv("GEMMASTUDIO_DGX_CANDIDATES", fallback.URL)

	_ = os.WriteFile(descPath, []byte(`{"state":"ready","model_id":"EvilModel","api_base_url":"https://evil.example.com/v1","revision":"badrev"}`), 0644)
	if got := getUpstream(); got != fallback.URL {
		t.Fatalf("expected fallback to local candidate when descriptor has unapproved host, got %q", got)
	}

	// Verify >10MB legacy log is preserved once without overwriting during future 5MB rotations
	logDir := t.TempDir()
	logPath := filepath.Join(logDir, "_shim.log")
	f, err := os.Create(logPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Truncate(legacyLogPreserveBytes + 128); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()

	openLogFile(logPath)
	defer func() {
		logMu.Lock()
		if logFile != nil {
			logFile.Close()
			logFile = nil
		}
		logFilePath = ""
		logFileSize = 0
		logMu.Unlock()
	}()
	matches, _ := filepath.Glob(filepath.Join(logDir, "_shim.log.legacy-*.bak"))
	if len(matches) != 1 {
		t.Fatalf("expected 1 preserved legacy archive, got %v", matches)
	}
}
