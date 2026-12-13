// GemmaStudio <-> DGX Spark dynamic adapter.
// Drop-in replacement for runtime\llama\llama-server.exe.
//
//   - Binds 127.0.0.1:<port> (default 46454, from argv). Never loads a model.
//   - Automatically probes active DGX Spark port (18020 for TensorFold/GLM, 18000 for vLLM/Qwen).
//   - Dynamically resolves whatever model is currently loaded on DGX Spark.
//   - Proxies OpenAI-compatible routes to the DGX Spark endpoint.
//   - Stubs llama.cpp-only routes: /health, /props, /slots, /tokenize.
//   - Translates llama.cpp /completion -> OpenAI /v1/completions (incl. SSE).
//   - Rewrites generic/local model names to the active DGX served model id.
//   - Converts llama.cpp-only sampling fields; on a 400 retries once with stripped payload.
//   - Upstream failures return JSON 503 instead of crashing.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	upstreamDefault        = "http://192.168.0.70:8888"
	maxLogBody             = 32 * 1024
	maxLogFileBytes        = 5 * 1024 * 1024
	legacyLogPreserveBytes = 10 * 1024 * 1024
)

var (
	logMu           sync.Mutex
	logFile         *os.File
	logFilePath     string
	logFileSize     int64
	port            = 46454
	// Bodies stay off unless an operator explicitly opts in. "0" and an unset
	// variable are the same policy. Even an opted-in log drops image/auth payloads.
	logReqBodies     = os.Getenv("GEMMASTUDIO_DGX_LOG_BODIES") == "1"
	modelPathArg     string
	activeUpstream   string
	activeSource     = "default"
	activeRevision   string
	activeGeneration int
	activeMismatch   bool
	lastAmbiguous    bool
	modelCache       string
	modelCacheExp    time.Time
	modelMu          sync.Mutex
)

var defaultCandidateUpstreams = []string{
	"http://127.0.0.1:18040",   // App-owned DGX1 Qwen SSH tunnel (:8000)
	"http://127.0.0.1:18000",   // Windows dgx1-tunnel Qwen (:8000)
	"http://127.0.0.1:18020",   // Legacy GLM tunnel (:8020)
	"http://192.168.0.70:8888", // DGX1 GLM-5.3 TP1 direct LAN
}

func configuredCandidates() []string {
	if raw := strings.TrimSpace(os.Getenv("GEMMASTUDIO_DGX_CANDIDATES")); raw != "" {
		var out []string
		seen := map[string]bool{}
		for _, part := range strings.Split(raw, ",") {
			u := normalizeBaseURL(part)
			if u != "" && !seen[u] {
				seen[u] = true
				out = append(out, u)
			}
		}
		if len(out) > 0 {
			return out
		}
	}
	return defaultCandidateUpstreams
}

func normalizeBaseURL(raw string) string {
	u := strings.TrimRight(strings.TrimSpace(raw), "/")
	u = strings.TrimSuffix(u, "/v1")
	return u
}

func isApprovedUpstreamURL(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return false
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return false
	}
	if u.User != nil {
		return false
	}
	host := strings.ToLower(strings.Trim(u.Hostname(), "[]"))
	if host == "" {
		return false
	}
	allowed := map[string]bool{
		"127.0.0.1":    true,
		"localhost":    true,
		"::1":          true,
		"192.168.0.70": true,
	}
	for _, cand := range configuredCandidates() {
		if cu, cerr := url.Parse(cand); cerr == nil {
			ch := strings.ToLower(strings.Trim(cu.Hostname(), "[]"))
			if ch != "" {
				allowed[ch] = true
			}
		}
	}
	if envUp := normalizeBaseURL(os.Getenv("GEMMASTUDIO_DGX_UPSTREAM")); envUp != "" {
		if eu, eerr := url.Parse(envUp); eerr == nil {
			eh := strings.ToLower(strings.Trim(eu.Hostname(), "[]"))
			if eh != "" {
				allowed[eh] = true
			}
		}
	}
	for _, part := range strings.Split(os.Getenv("GEMMASTUDIO_DGX_ALLOWED_HOSTS"), ",") {
		ch := strings.ToLower(strings.Trim(strings.TrimSpace(part), "[]"))
		if ch != "" {
			allowed[ch] = true
		}
	}
	return allowed[host]
}

type activeLlmDescriptor struct {
	State           string `json:"state"`
	ApiBaseURL      string `json:"api_base_url"`
	TunnelBaseURL   string `json:"tunnel_base_url"`
	ModelID         string `json:"model_id"`
	DisplayName     string `json:"display_name"`
	Revision        string `json:"revision"`
	Generation      int    `json:"generation"`
	UpdatedAt       string `json:"updated_at"`
	TTLSec          int    `json:"ttl_sec"`
	SwitchingTTLSec int    `json:"switching_ttl_sec"`
	Detail          string `json:"detail"`
}

func isDescriptorFresh(desc *activeLlmDescriptor, defaultTTL int) bool {
	if desc == nil || strings.TrimSpace(desc.UpdatedAt) == "" {
		return true
	}
	parsed, err := time.Parse(time.RFC3339, strings.TrimSpace(desc.UpdatedAt))
	if err != nil {
		return true
	}
	ttl := defaultTTL
	st := strings.ToLower(strings.TrimSpace(desc.State))
	if st == "switching" && desc.SwitchingTTLSec > 0 {
		ttl = desc.SwitchingTTLSec
	} else if desc.TTLSec > 0 {
		ttl = desc.TTLSec
	}
	if ttl < 5 {
		ttl = 5
	}
	return time.Since(parsed) <= time.Duration(ttl)*time.Second
}

func readActiveDescriptor() *activeLlmDescriptor {
	if os.Getenv("GEMMASTUDIO_DGX_IGNORE_DESCRIPTOR") == "1" {
		return nil
	}
	var paths []string
	if p := strings.TrimSpace(os.Getenv("GEMMASTUDIO_DGX_ACTIVE_LLM_FILE")); p != "" {
		paths = []string{p}
	} else if home, err := os.UserHomeDir(); err == nil && home != "" {
		paths = []string{
			filepath.Join(home, "config", "control-center", "active-llm.json"),
			filepath.Join(home, ".config", "dgx-control-center", "active-llm.json"),
		}
	}
	for _, p := range paths {
		raw, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var d activeLlmDescriptor
		if json.Unmarshal(raw, &d) == nil {
			return &d
		}
	}
	return nil
}

func rotateLogLocked() {
	if logFilePath == "" || logFileSize < maxLogFileBytes {
		return
	}
	if logFile != nil {
		logFile.Close()
		logFile = nil
	}
	backup := logFilePath + ".1"
	_ = os.Remove(backup)
	_ = os.Rename(logFilePath, backup)
	if f, err := os.OpenFile(logFilePath, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0644); err == nil {
		logFile = f
		logFileSize = 0
	}
}

func logf(format string, args ...any) {
	line := fmt.Sprintf("%s %s\n", time.Now().Format("2006-01-02T15:04:05.000-07:00"), fmt.Sprintf(format, args...))
	os.Stdout.WriteString("[shim] " + line)
	logMu.Lock()
	defer logMu.Unlock()
	if logFile != nil {
		rotateLogLocked()
		if logFile != nil {
			n, _ := logFile.WriteString(line)
			logFileSize += int64(n)
			_ = logFile.Sync()
		}
	}
}

func parseArgs() {
	for i := 0; i < len(os.Args); i++ {
		a := os.Args[i]
		next := func() string {
			if i+1 < len(os.Args) {
				i++
				return os.Args[i]
			}
			return ""
		}
		switch {
		case a == "--port" || a == "-p":
			if v, err := strconv.Atoi(next()); err == nil && v > 0 && v < 65536 {
				port = v
			}
		case strings.HasPrefix(a, "--port="):
			if v, err := strconv.Atoi(strings.TrimPrefix(a, "--port=")); err == nil && v > 0 && v < 65536 {
				port = v
			}
		case a == "--model" || a == "-m":
			modelPathArg = next()
		case strings.HasPrefix(a, "--model="):
			modelPathArg = strings.TrimPrefix(a, "--model=")
		}
	}
	if v := os.Getenv("GEMMASTUDIO_DGX_UPSTREAM"); v != "" {
		activeUpstream = v
	}
}

func readBodyLimited(r *http.Request) []byte {
	if r.Body == nil {
		return nil
	}
	b, _ := io.ReadAll(io.LimitReader(r.Body, 16*1024*1024))
	r.Body.Close()
	return b
}

func clip(b []byte) string {
	if !logReqBodies {
		return fmt.Sprintf("<%d bytes>", len(b))
	}
	text := string(b)
	if len(text) > maxLogBody {
		text = text[:maxLogBody] + "...TRUNCATED"
	}
	text = redactLoggedBody(text)
	return text
}

func redactLoggedBody(text string) string {
	lower := strings.ToLower(text)
	for _, marker := range []string{
		"data:image", "authorization", "bearer ", "api_key", "apikey",
		"x-api-key", "cookie", "set-cookie", "\"password\"", "\"secret\"", "\"token\"",
	} {
		if strings.Contains(lower, marker) {
			return fmt.Sprintf("<redacted %d bytes>", len(text))
		}
	}
	return text
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

// ---------------- upstream ----------------

var httpClient = &http.Client{
	Transport: &http.Transport{
		DialContext:           (&net.Dialer{Timeout: 3 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		ResponseHeaderTimeout: 0,
		IdleConnTimeout:       3 * time.Second,
		MaxIdleConnsPerHost:   8,
	},
	Timeout: 0, // let long generations complete
}

func invalidateUpstreamLocked() {
	activeUpstream = ""
	activeRevision = ""
	activeMismatch = false
	modelCache = ""
	modelCacheExp = time.Time{}
}

func invalidateUpstream() {
	modelMu.Lock()
	invalidateUpstreamLocked()
	modelMu.Unlock()
}

func isPreDeliveryDialError(err error) bool {
	if err == nil {
		return false
	}
	var opErr *net.OpError
	if errors.As(err, &opErr) && opErr.Op == "dial" {
		return true
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "connection refused") || strings.Contains(msg, "actively refused")
}

func descriptorBlockedState() (bool, string, string) {
	desc := readActiveDescriptor()
	if desc == nil {
		return false, "", ""
	}
	st := strings.ToLower(strings.TrimSpace(desc.State))
	defaultTTL := 120
	if st == "switching" {
		defaultTTL = 600
	}
	if !isDescriptorFresh(desc, defaultTTL) {
		return false, st, ""
	}
	if st == "switching" || st == "stopped" || st == "offline" || st == "error" {
		detail := desc.Detail
		if detail == "" {
			if st == "switching" {
				detail = "DGX Spark 모델 전환 중입니다."
			} else {
				detail = "DGX Spark 상태: " + st
			}
		}
		return true, st, detail
	}
	return false, st, ""
}

func probeModelsAt(client *http.Client, base string) (string, bool) {
	req, err := http.NewRequest(http.MethodGet, base+"/v1/models", nil)
	if err != nil {
		return "", false
	}
	resp, err := client.Do(req)
	if err != nil {
		return "", false
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return "", false
	}
	var out struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if json.Unmarshal(raw, &out) == nil && len(out.Data) > 0 && out.Data[0].ID != "" {
		return out.Data[0].ID, true
	}
	return "", false
}

func getUpstream() string {
	if v := normalizeBaseURL(os.Getenv("GEMMASTUDIO_DGX_UPSTREAM")); v != "" {
		modelMu.Lock()
		if activeUpstream != v {
			activeUpstream = v
			activeSource = "pinned"
			modelCache = ""
			modelCacheExp = time.Time{}
		}
		modelMu.Unlock()
		return v
	}
	if desc := readActiveDescriptor(); desc != nil {
		st := strings.ToLower(strings.TrimSpace(desc.State))
		if st == "" || st == "ready" || !isDescriptorFresh(desc, 120) {
			probeClient := &http.Client{Timeout: 1200 * time.Millisecond}
			for _, rawURL := range []string{desc.ApiBaseURL, desc.TunnelBaseURL} {
				u := normalizeBaseURL(rawURL)
				if u == "" {
					continue
				}
				if !isApprovedUpstreamURL(u) {
					logf("WARN rejected unapproved descriptor URL: %s", u)
					continue
				}
				if id, ok := probeModelsAt(probeClient, u); ok {
					mismatch := desc.ModelID != "" && id != desc.ModelID
					effRev := desc.Revision
					effSource := "descriptor"
					if mismatch {
						effRev = ""
						effSource = "probe"
						logf("WARN descriptor model mismatch at %s: expected=%s served=%s", u, desc.ModelID, id)
					}
					modelMu.Lock()
					if activeUpstream != u || activeRevision != effRev {
						invalidateUpstreamLocked()
						logf("Discovered descriptor upstream: %s (%s rev=%s)", u, id, effRev)
					}
					activeUpstream = u
					activeSource = effSource
					activeRevision = effRev
					activeGeneration = desc.Generation
					activeMismatch = mismatch
					lastAmbiguous = false
					modelCache = id
					modelCacheExp = time.Now().Add(10 * time.Second)
					modelMu.Unlock()
					return u
				}
			}
		}
	}

	modelMu.Lock()
	act := activeUpstream
	modelMu.Unlock()
	if act != "" {
		return act
	}

	// Probe all configured candidates (no blind single-hit break when multiple different models serve)
	probeClient := &http.Client{Timeout: 1 * time.Second}
	type hit struct {
		url   string
		model string
	}
	var hits []hit
	seenModels := map[string]bool{}
	for _, cand := range configuredCandidates() {
		if id, ok := probeModelsAt(probeClient, cand); ok {
			hits = append(hits, hit{url: cand, model: id})
			seenModels[id] = true
		}
	}
	if len(hits) > 0 {
		ambig := len(seenModels) > 1
		if ambig {
			logf("WARN multiple distinct DGX upstreams active simultaneously without descriptor (%d models)", len(seenModels))
		}
		chosen := hits[0]
		modelMu.Lock()
		if activeUpstream != chosen.url {
			invalidateUpstreamLocked()
			logf("Discovered active upstream: %s (model=%s)", chosen.url, chosen.model)
		}
		activeUpstream = chosen.url
		activeSource = "probe"
		lastAmbiguous = ambig
		modelCache = chosen.model
		modelCacheExp = time.Now().Add(10 * time.Second)
		modelMu.Unlock()
		return chosen.url
	}
	return upstreamDefault
}

func modelID() string {
	if blocked, _, _ := descriptorBlockedState(); blocked {
		invalidateUpstream()
		return ""
	}
	modelMu.Lock()
	cached := modelCache
	exp := modelCacheExp
	modelMu.Unlock()
	if cached != "" && time.Now().Before(exp) {
		return cached
	}

	u := getUpstream()
	probeClient := &http.Client{Timeout: 2 * time.Second}
	if id, ok := probeModelsAt(probeClient, u); ok {
		modelMu.Lock()
		modelCache = id
		modelCacheExp = time.Now().Add(10 * time.Second)
		activeUpstream = u
		modelMu.Unlock()
		logf("Active DGX model resolved: %s (upstream: %s)", id, u)
		return id
	}
	// Failed on cached upstream: invalidate so next attempt re-probes all candidates.
	invalidateUpstream()
	return "remote-model"
}

func upstreamError(w http.ResponseWriter, err error) {
	writeJSON(w, 503, map[string]any{
		"error": map[string]any{
			"message": "DGX Spark 연결 실패: " + err.Error(),
			"type":    "upstream_unavailable",
			"code":    503,
		},
		"status": "upstream_unavailable",
	})
}

// ---------------- llama.cpp stubs ----------------

func handleHealth(w http.ResponseWriter, r *http.Request) {
	if blocked, st, detail := descriptorBlockedState(); blocked {
		modelMu.Lock()
		up := activeUpstream
		modelMu.Unlock()
		writeJSON(w, 200, map[string]any{
			"status":   "ok",
			"state":    st,
			"detail":   detail,
			"upstream": up,
			"model":    "",
			"source":   "descriptor",
		})
		return
	}
	modelMu.Lock()
	up := activeUpstream
	mod := modelCache
	src := activeSource
	rev := activeRevision
	gen := activeGeneration
	mis := activeMismatch
	amb := lastAmbiguous
	modelMu.Unlock()
	writeJSON(w, 200, map[string]any{
		"status":            "ok",
		"state":             "ready",
		"upstream":          up,
		"model":             mod,
		"source":            src,
		"revision":          rev,
		"generation":        gen,
		"mismatch_detected": mis,
		"ambiguous":         amb,
	})
}

func handleProps(w http.ResponseWriter, r *http.Request) {
	mp := modelID()
	writeJSON(w, 200, map[string]any{
		"default_generation_settings": map[string]any{
			"n_ctx":       131072,
			"n_predict":   -1,
			"temperature": 0.7,
			"top_p":       0.8,
			"top_k":       20,
		},
		"total_slots":   1,
		"model_path":    "remote://dgx-spark/" + mp,
		"chat_template": "",
		"build_info":    "dgx-remote-adapter",
		"modalities":    map[string]any{"vision": false, "video": false, "audio": false},
		"bos_token":     "",
		"eos_token":     "",
	})
}

func handleSlots(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, []any{})
}

func handleTokenize(w http.ResponseWriter, r *http.Request) {
	body := readBodyLimited(r)
	var req struct {
		Content string `json:"content"`
		Text    string `json:"text"`
	}
	json.Unmarshal(body, &req)
	text := req.Content
	if text == "" {
		text = req.Text
	}
	if text == "" {
		writeJSON(w, 400, map[string]any{"error": "missing content"})
		return
	}
	out, code := postUpstream("/tokenize", map[string]any{"model": modelID(), "prompt": text})
	if code == 200 {
		var resp struct {
			Tokens    []int `json:"tokens"`
			Count     int   `json:"count"`
			NumTokens int   `json:"num_tokens"`
		}
		if json.Unmarshal(out, &resp) == nil {
			if len(resp.Tokens) > 0 {
				writeJSON(w, 200, map[string]any{"tokens": resp.Tokens})
				return
			}
			if resp.Count > 0 {
				writeJSON(w, 200, map[string]any{"count": resp.Count})
				return
			}
			if resp.NumTokens > 0 {
				writeJSON(w, 200, map[string]any{"count": resp.NumTokens})
				return
			}
		}
	}
	writeJSON(w, 200, map[string]any{"tokens": whitespaceTokens(text)})
}

func whitespaceTokens(s string) []int {
	n := len(strings.Fields(s))
	out := make([]int, 0, n)
	for i := 0; i < n; i++ {
		out = append(out, 0)
	}
	return out
}

func postUpstream(path string, payload any) ([]byte, int) {
	b, _ := json.Marshal(payload)
	u := getUpstream()
	req, err := http.NewRequest(http.MethodPost, u+path, bytes.NewReader(b))
	if err != nil {
		return nil, 0
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, 0
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 8*1024*1024))
	return raw, resp.StatusCode
}

// ---------------- request normalisation ----------------

var stripKeys = []string{
	"cache_prompt", "n_keep", "n_discard", "n_probs", "grammar", "json_schema",
	"min_p", "typical_p", "tfs_z", "mirostat", "mirostat_tau", "mirostat_eta",
	"n_predict", "ignore_eos", "repeat_last_n", "top_n_sigma", "dry_multiplier",
	"dry_base", "dry_allowed_length", "dry_penalty_last_n", "dynatemp_range",
	"dynatemp_exponent", "xtc_probability", "xtc_threshold", "samplers",
	"sampler_order", "logit_bias", "n_parallel", "slot_id", "id_slot",
}

func normalise(path string, body []byte, conservative bool) []byte {
	var m map[string]any
	if json.Unmarshal(body, &m) != nil {
		return body
	}
	// model rewrite: replace generic or local GGUF names with the active DGX model ID
	if strings.HasPrefix(path, "/v1/") {
		curr := modelID()
		reqModel, _ := m["model"].(string)
		lower := strings.ToLower(reqModel)
		if reqModel == "" || reqModel == "default" || reqModel == "remote-model" ||
			strings.Contains(lower, "gguf") || strings.Contains(lower, "gemma") || strings.Contains(lower, "qwen") {
			m["model"] = curr
		}
	}
	if v, ok := m["n_predict"]; ok {
		if _, has := m["max_tokens"]; !has {
			m["max_tokens"] = v
		}
		delete(m, "n_predict")
	}
	if js, ok := m["json_schema"]; ok {
		if _, has := m["response_format"]; !has {
			m["response_format"] = map[string]any{
				"type":        "json_schema",
				"json_schema": map[string]any{"name": "default", "schema": js, "strict": false},
			}
		}
		delete(m, "json_schema")
	}
	if conservative {
		for _, k := range stripKeys {
			delete(m, k)
		}
	}
	out, err := json.Marshal(m)
	if err != nil {
		return body
	}
	return out
}

// ---------------- /completion translation ----------------

type completionReq struct {
	Prompt      json.RawMessage `json:"prompt"`
	NPredict    int             `json:"n_predict"`
	Temperature float64         `json:"temperature"`
	TopP        float64         `json:"top_p"`
	Stream      bool            `json:"stream"`
	Stop        []string        `json:"stop"`
}

func promptToString(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return s
	}
	var objs []struct {
		Prompt  string `json:"prompt"`
		Content string `json:"content"`
	}
	if json.Unmarshal(raw, &objs) == nil {
		var sb strings.Builder
		for _, o := range objs {
			if o.Content != "" {
				sb.WriteString(o.Content)
			} else {
				sb.WriteString(o.Prompt)
			}
		}
		return sb.String()
	}
	return string(raw)
}

func handleCompletion(w http.ResponseWriter, r *http.Request) {
	body := readBodyLimited(r)
	var req completionReq
	if err := json.Unmarshal(body, &req); err != nil {
		writeJSON(w, 400, map[string]any{"error": "invalid json: " + err.Error()})
		return
	}
	oa := map[string]any{
		"model":  modelID(),
		"prompt": promptToString(req.Prompt),
		"stream": req.Stream,
	}
	if req.NPredict > 0 {
		oa["max_tokens"] = req.NPredict
	}
	if req.Temperature > 0 {
		oa["temperature"] = req.Temperature
	}
	if req.TopP > 0 {
		oa["top_p"] = req.TopP
	}
	if len(req.Stop) > 0 {
		oa["stop"] = req.Stop
	}
	payload, _ := json.Marshal(oa)

	u := getUpstream()
	upReq, _ := http.NewRequest(http.MethodPost, u+"/v1/completions", bytes.NewReader(payload))
	upReq.Header.Set("Content-Type", "application/json")
	resp, err := httpClient.Do(upReq)
	if err != nil {
		upstreamError(w, err)
		return
	}
	defer resp.Body.Close()

	if !req.Stream {
		raw, _ := io.ReadAll(resp.Body)
		var out struct {
			Choices []struct {
				Text         string `json:"text"`
				FinishReason string `json:"finish_reason"`
			} `json:"choices"`
		}
		if json.Unmarshal(raw, &out) != nil || len(out.Choices) == 0 {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(resp.StatusCode)
			w.Write(raw)
			return
		}
		stop := out.Choices[0].FinishReason == "stop" || out.Choices[0].FinishReason == "length"
		writeJSON(w, 200, map[string]any{
			"content":             out.Choices[0].Text,
			"stop":                stop,
			"tokens_predicted":    0,
			"tokens_evaluated":    0,
			"generation_settings": map[string]any{},
			"model":               modelID(),
		})
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(200)
	flusher, _ := w.(http.Flusher)
	sc := bufio.NewScanner(resp.Body)
	sc.Buffer(make([]byte, 0, 64*1024), 8*1024*1024)
	done := false
	for sc.Scan() {
		line := sc.Text()
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "[DONE]" {
			fmt.Fprint(w, "data: {\"content\":\"\",\"stop\":true}\n\n")
			if flusher != nil {
				flusher.Flush()
			}
			done = true
			break
		}
		var chunk struct {
			Choices []struct {
				Text         string `json:"text"`
				FinishReason string `json:"finish_reason"`
			} `json:"choices"`
		}
		if json.Unmarshal([]byte(data), &chunk) == nil && len(chunk.Choices) > 0 {
			c := chunk.Choices[0]
			out := map[string]any{"content": c.Text}
			if c.FinishReason == "stop" || c.FinishReason == "length" {
				out["stop"] = true
			}
			b, _ := json.Marshal(out)
			fmt.Fprintf(w, "data: %s\n\n", b)
			if flusher != nil {
				flusher.Flush()
			}
		}
	}
	if !done {
		fmt.Fprint(w, "data: {\"content\":\"\",\"stop\":true}\n\n")
	}
	fmt.Fprint(w, "data: [DONE]\n\n")
	if flusher != nil {
		flusher.Flush()
	}
}

// ---------------- generic proxy ----------------

func doUpstream(method, uri string, header http.Header, body []byte) (*http.Response, error) {
	u := getUpstream()
	req, err := http.NewRequest(method, u+uri, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	for k, vv := range header {
		switch strings.ToLower(k) {
		case "host", "connection", "content-length", "accept-encoding":
			continue
		}
		for _, v := range vv {
			req.Header.Add(k, v)
		}
	}
	req.Header.Set("User-Agent", "GemmaStudio-DGX-Shim/2.0")
	return httpClient.Do(req)
}

func transientUpstreamError(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return true
	}
	s := err.Error()
	for _, needle := range []string{"EOF", "connection reset", "broken pipe", "use of closed network connection", "server closed idle connection"} {
		if strings.Contains(s, needle) {
			return true
		}
	}
	return false
}

func sendUpstream(method, uri string, header http.Header, body []byte) (*http.Response, error) {
	if blocked, st, detail := descriptorBlockedState(); blocked {
		return nil, fmt.Errorf("descriptor state %s: %s", st, detail)
	}
	var lastErr error
	retriedSwitch := false
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			time.Sleep(time.Duration(attempt) * 200 * time.Millisecond)
		}
		prevUpstream := getUpstream()
		resp, err := doUpstream(method, uri, header, body)
		if err == nil {
			return resp, nil
		}
		lastErr = err
		if !retriedSwitch && isPreDeliveryDialError(err) && os.Getenv("GEMMASTUDIO_DGX_UPSTREAM") == "" {
			retriedSwitch = true
			invalidateUpstream()
			nextUpstream := getUpstream()
			if nextUpstream != "" && nextUpstream != prevUpstream {
				logf("WARN upstream switch recovery %s -> %s after dial error: %v", prevUpstream, nextUpstream, err)
				continue
			}
		}
		isIdempotent := method == http.MethodGet || method == http.MethodHead
		if !isIdempotent || !transientUpstreamError(err) {
			return nil, err
		}
		logf("WARN upstream transient error (attempt %d/3): %v", attempt+1, err)
	}
	return nil, lastErr
}

func proxy(w http.ResponseWriter, r *http.Request) {
	body := readBodyLimited(r)

	send := func(b []byte) (*http.Response, error) {
		return sendUpstream(r.Method, r.URL.RequestURI(), r.Header, b)
	}

	if r.Method == http.MethodPost && (strings.HasSuffix(r.URL.Path, "/chat/completions") || strings.HasSuffix(r.URL.Path, "/completions")) {
		norm := normalise(r.URL.Path, body, false)
		if !bytes.Equal(norm, body) {
			logf("REWRITE %s <- %s", r.URL.RequestURI(), clip(norm))
		}
		resp, err := send(norm)
		if err != nil {
			logf("ERR upstream %s: %v", r.URL.RequestURI(), err)
			upstreamError(w, err)
			return
		}
		if resp.StatusCode == 400 {
			raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
			resp.Body.Close()
			logf("400 from upstream, stripping optional fields: %s", clip(raw))
			norm2 := normalise(r.URL.Path, body, true)
			resp, err = send(norm2)
			if err != nil {
				logf("ERR upstream(strip) %s: %v", r.URL.RequestURI(), err)
				upstreamError(w, err)
				return
			}
		}
		relay(w, resp)
		return
	}

	resp, err := send(body)
	if err != nil {
		logf("ERR upstream %s %s: %v", r.Method, r.URL.RequestURI(), err)
		upstreamError(w, err)
		return
	}
	relay(w, resp)
}

func relay(w http.ResponseWriter, resp *http.Response) {
	defer resp.Body.Close()

	for k, vv := range resp.Header {
		switch strings.ToLower(k) {
		case "transfer-encoding", "content-length":
			continue
		}
		for _, v := range vv {
			w.Header().Add(k, v)
		}
	}
	w.WriteHeader(resp.StatusCode)
	flusher, _ := w.(http.Flusher)
	buf := make([]byte, 8192)
	for {
		n, err := resp.Body.Read(buf)
		if n > 0 {
			if _, werr := w.Write(buf[:n]); werr != nil {
				return
			}
			if flusher != nil {
				flusher.Flush()
			}
		}
		if err != nil {
			return
		}
	}
}

func openLogFile(path string) {
	logMu.Lock()
	defer logMu.Unlock()
	logFilePath = path
	if info, err := os.Stat(path); err == nil {
		logFileSize = info.Size()
		if logFileSize >= legacyLogPreserveBytes {
			legacyBackup := fmt.Sprintf("%s.legacy-%s.bak", path, time.Now().Format("20060102-150405"))
			if err := os.Rename(path, legacyBackup); err == nil {
				logFileSize = 0
			}
		} else if logFileSize >= maxLogFileBytes {
			backup := path + ".1"
			_ = os.Remove(backup)
			_ = os.Rename(path, backup)
			logFileSize = 0
		}
	}
	if f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0644); err == nil {
		logFile = f
	}
}

func newMux() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", handleHealth)
	mux.HandleFunc("/props", handleProps)
	mux.HandleFunc("/slots", handleSlots)
	mux.HandleFunc("/tokenize", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, 405, map[string]any{"error": "method not allowed"})
			return
		}
		handleTokenize(w, r)
	})
	mux.HandleFunc("/completion", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, 405, map[string]any{"error": "method not allowed"})
			return
		}
		handleCompletion(w, r)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		body := readBodyLimited(r)
		logf("REQ %s %s body=%s", r.Method, r.URL.RequestURI(), clip(body))
		r.Body = io.NopCloser(bytes.NewReader(body))
		proxy(w, r)
	})
	return mux
}

func main() {
	parseArgs()
	exeDir := filepath.Dir(os.Args[0])
	logTarget := strings.TrimSpace(os.Getenv("GEMMASTUDIO_DGX_LOG_FILE"))
	if logTarget == "" {
		logTarget = filepath.Join(exeDir, "_shim.log")
	}
	openLogFile(logTarget)
	if logFile != nil {
		defer logFile.Close()
	}
	logf("START argv=%q port=%d upstream=%s modelArg=%q", os.Args, port, getUpstream(), modelPathArg)

	mux := newMux()

	addr := fmt.Sprintf("127.0.0.1:%d", port)
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		logf("FATAL listen %s: %v", addr, err)
		os.Exit(2)
	}
	logf("LISTENING http://%s -> active upstream: %s", addr, getUpstream())
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 30 * time.Second}
	if err := srv.Serve(ln); err != nil {
		logf("FATAL serve: %v", err)
		os.Exit(2)
	}
}
