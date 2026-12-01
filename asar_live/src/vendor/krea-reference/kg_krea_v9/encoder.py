{
  "name": "gemma-studio",
  "version": "0.2.0",
  "description": "Portable local writing and research assistant powered by Gemma 4",
  "main": "src/main.js",
  "author": "Local",
  "license": "MIT"
}const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.json', '.jsonc', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.html', '.htm', '.css', '.scss', '.less', '.xml', '.yaml', '.yml', '.toml', '.ini', '.cfg',
  '.py', '.ps1', '.bat', '.cmd', '.sh', '.cs', '.java', '.kt', '.go', '.rs', '.cpp', '.c', '.h',
  '.hpp', '.sql', '.csv', '.tsv', '.log', '.env', '.gitignore', '.editorconfig'
]);
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff']);
const PREVIEW_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.svg', '.avif']);
const IGNORED_DIRECTORIES = new Set(['.git', 'node_modules', 'dist', 'build', 'out', '.next', '__pycache__']);

function clip(value, limit = 24000) {
  const text = String(value ?? '');
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}\n… (${text.length - limit}자 생략)`;
}

function resolveInside(root, requested = '.') {
  const base = path.resolve(root);
  const target = path.resolve(base, String(requested || '.'));
  if (target !== base && !target.startsWith(`${base}${path.sep}`)) throw new Error('작업 폴더 밖의 경로에는 접근할 수 없습니다.');
  const realBase = fs.realpathSync.native(base);
  let probe = target;
  while (!fs.existsSync(probe) && path.dirname(probe) !== probe) probe = path.dirname(probe);
  const realProbe = fs.realpathSync.native(probe);
  if (realProbe !== realBase && !realProbe.startsWith(`${realBase}${path.sep}`)) throw new Error('작업 폴더 밖을 가리키는 링크에는 접근할 수 없습니다.');
  return target;
}

function relativeDisplay(root, target) {
  return path.relative(root, target) || '.';
}

function listFiles(root, requested = '.', limit = 300) {
  const start = resolveInside(root, requested);
  if (!fs.existsSync(start)) throw new Error('경로를 찾을 수 없습니다.');
  const output = [];
  const walk = current => {
    if (output.length >= limit) return;
    const stat = fs.statSync(current);
    if (stat.isFile()) {
      output.push(`${relativeDisplay(root, current)} (${stat.size.toLocaleString()} bytes)`);
      return;
    }
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (IGNORED_DIRECTORIES.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) output.push(`${relativeDisplay(root, full)} (${fs.statSync(full).size.toLocaleString()} bytes)`);
      if (output.length >= limit) break;
    }
  };
  walk(start);
  return output.join('\n') || '(파일 없음)';
}

function readWholeTextFile(root, requested) {
  const target = resolveInside(root, requested);
  const stat = fs.statSync(target);
  if (!stat.isFile()) throw new Error('파일 경로가 아닙니다.');
  if (stat.size > 2 * 1024 * 1024) throw new Error('2MB보다 큰 파일은 일부 검색 후 필요한 범위만 확인하세요.');
  const bytes = fs.readFileSync(target);
  if (bytes.includes(0)) throw new Error('바이너리 파일은 텍스트로 읽을 수 없습니다.');
  return bytes.toString('utf8');
}

function readTextFile(root, requested) {
  return clip(readWholeTextFile(root, requested), 50000);
}

function searchText(root, query, requested = '.') {
  if (!String(query || '').trim()) throw new Error('검색어가 비어 있습니다.');
  const start = resolveInside(root, requested);
  const needle = String(query).toLocaleLowerCase();
  const matches = [];
  const walk = current => {
    if (matches.length >= 200) return;
    const stat = fs.statSync(current);
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        if (entry.isDirectory() && IGNORED_DIRECTORIES.has(entry.name)) continue;
        walk(path.join(current, entry.name));
        if (matches.length >= 200) break;
      }
      return;
    }
    if (!stat.isFile() || stat.size > 1024 * 1024) return;
    const bytes = fs.readFileSync(current);
    if (bytes.includes(0)) return;
    bytes.toString('utf8').split(/\r?\n/).forEach((line, index) => {
      if (matches.length < 200 && line.toLocaleLowerCase().includes(needle)) {
        matches.push(`${relativeDisplay(root, current)}:${index + 1}: ${line.trim().slice(0, 500)}`);
      }
    });
  };
  walk(start);
  return matches.join('\n') || '(일치 항목 없음)';
}

function runProcess(executable, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { windowsHide: true, ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
      else child.kill('SIGTERM');
    }, options.timeoutMs || 60000);
    child.stdout.on('data', chunk => { stdout = clip(stdout + chunk, 50000); });
    child.stderr.on('data', chunk => { stderr = clip(stderr + chunk, 30000); });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

function parseAction(raw) {
  const clean = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
  const match = clean.match(/\{[\s\S]*\}/);
  if (!match) return { type: 'final', message: clean || '작업을 마쳤습니다.' };
  try { return JSON.parse(match[0]); } catch { return { type: 'final', message: clean }; }
}

function createAgentRuntime({ modelCompletion, confirmAction, emit, ocrScript }) {
  const active = new Map();

  async function inspectAttachment(filePath) {
    const target = path.resolve(String(filePath || ''));
    const stat = fs.statSync(target);
    if (!stat.isFile()) throw new Error('첨부파일을 찾을 수 없습니다.');
    const extension = path.extname(target).toLowerCase();
    const base = {
      name: path.basename(target),
      path: target,
      size: stat.size,
      extension: extension.slice(1),
      previewUrl: PREVIEW_IMAGE_EXTENSIONS.has(extension) ? pathToFileURL(target).href : '',
      kind: 'file',
      content: ''
    };
    if (TEXT_EXTENSIONS.has(extension) || (!extension && stat.size <= 2 * 1024 * 1024)) {
      if (stat.size > 2 * 1024 * 1024) return { ...base, note: '파일이 2MB보다 커서 이름과 크기만 첨부했습니다.' };
      const bytes = fs.readFileSync(target);
      if (!bytes.includes(0)) return { ...base, kind: 'text', content: clip(bytes.toString('utf8'), 40000) };
    }
    if (IMAGE_EXTENSIONS.has(extension)) {
      try {
        const result = await runProcess('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ocrScript, '-ImagePath', target], { timeoutMs: 30000 });
        return { ...base, kind: 'image', content: clip(result.stdout.trim(), 12000), note: result.stdout.trim() ? 'Windows OCR로 화면의 글자를 추출했습니다.' : '이미지에서 읽을 수 있는 글자를 찾지 못했습니다.' };
      } catch (error) {
        return { ...base, kind: 'image', note: `이미지 OCR 실패: ${error.message}` };
      }
    }
    return { ...base, note: '현재는 텍스트·코드 파일과 이미지 OCR을 분석할 수 있습니다.' };
  }

  async function inspectAttachments(paths = []) {
    const output = [];
    for (const filePath of paths.slice(0, 8)) {
      try { output.push(await inspectAttachment(filePath)); }
      catch (error) { output.push({ name: path.basename(String(filePath)), path: String(filePath), kind: 'error', content: '', note: error.message }); }
    }
    return output;
  }

  async function executeTool(workspace, action, signal) {
    if (signal.aborted) throw new DOMException('Canceled', 'AbortError');
    const args = action.args || {};
    switch (action.tool) {
      case 'list_files': return listFiles(workspace, args.path || '.');
      case 'read_file': return readTextFile(workspace, args.path);
      case 'search_text': return searchText(workspace, args.query, args.path || '.');
      case 'replace_text': {
        const target = resolveInside(workspace, args.path);
        const previous = readWholeTextFile(workspace, args.path);
        const oldText = String(args.old_text ?? '');
        const newText = String(args.new_text ?? '');
        if (!oldText) throw new Error('바꿀 원문(old_text)이 비어 있습니다.');
        const count = previous.split(oldText).length - 1;
        if (count !== 1) throw new Error(`old_text가 파일에서 ${count}번 발견되었습니다. 정확히 한 번 일치해야 합니다.`);
        const approved = await confirmAction({ kind: 'write', title: '파일 변경 승인', detail: `${relativeDisplay(workspace, target)}\n\n${clip(oldText, 1200)}\n\n→\n\n${clip(newText, 1200)}` });
        if (!approved) return '사용자가 파일 변경을 거부했습니다.';
        fs.writeFileSync(target, previous.replace(oldText, newText), 'utf8');
        return `${relativeDisplay(workspace, target)} 파일을 변경했습니다.`;
      }
      case 'write_file': {
        const target = resolveInside(workspace, args.path);
        const existed = fs.existsSync(target);
        const approved = await confirmAction({ kind: 'write', title: existed ? '파일 덮어쓰기 승인' : '파일 만들기 승인', detail: `${relativeDisplay(workspace, target)}\n\n${clip(args.content, 1800)}` });
        if (!approved) return '사용자가 파일 쓰기를 거부했습니다.';
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, String(args.content ?? ''), 'utf8');
        return `${relativeDisplay(workspace, target)} 파일을 ${existed ? '덮어썼습니다' : '만들었습니다'}.`;
      }
      case 'run_command': {
        const command = String(args.command || '').trim();
        if (!command) throw new Error('명령이 비어 있습니다.');
        if (/(^|[\s;&|])(format|diskpart|shutdown|restart-computer|stop-computer)([\s;&|]|$)/i.test(command)) throw new Error('디스크 포맷·시스템 종료 명령은 실행할 수 없습니다.');
        const approved = await confirmAction({ kind: 'command', title: '명령 실행 승인', detail: `${workspace}> ${command}` });
        if (!approved) return '사용자가 명령 실행을 거부했습니다.';
        const result = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: workspace, timeoutMs: Math.max(1000, Math.min(120000, Number(args.timeout_ms) || 60000)) });
        return clip([`종료 코드: ${result.code}${result.timedOut ? ' (시간 초과)' : ''}`, result.stdout && `표준 출력:\n${result.stdout}`, result.stderr && `오류 출력:\n${result.stderr}`].filter(Boolean).join('\n\n'), 30000);
      }
      default: throw new Error(`지원하지 않는 도구입니다: ${action.tool}`);
    }
  }

  async function start(sender, payload = {}) {
    const requestId = String(payload.requestId || Date.now());
    const controller = new AbortController();
    active.set(requestId, controller);
    const workspace = path.resolve(String(payload.workspace || ''));
    try {
      if (!workspace || !fs.existsSync(workspace) || !fs.statSync(workspace).isDirectory()) throw new Error('먼저 작업 폴더를 선택해 주세요.');
      const attachments = await inspectAttachments((payload.attachments || []).map(item => item.path || item));
      emit(sender, 'agent:attachments', { requestId, attachments: attachments.map(({ content, ...item }) => item) });
      const attachmentContext = attachments.map(item => [
        `첨부: ${item.name} (${item.kind}, ${item.size?.toLocaleString?.() || 0} bytes)`,
        item.note || '', item.content ? `내용:\n${item.content}` : ''
      ].filter(Boolean).join('\n')).join('\n\n');
      const system = `당신은 Windows 로컬 작업 에이전트입니다. 작업 폴더 안을 조사하고 사용자의 요청을 실제로 완수하세요.\n` +
        `반드시 매 응답을 JSON 객체 하나로만 출력하세요. 설명용 Markdown이나 코드 펜스를 붙이지 마세요.\n` +
        `도구 호출: {"type":"tool","tool":"list_files|read_file|search_text|replace_text|write_file|run_command","args":{...},"summary":"사용자에게 보여줄 짧은 한국어 진행 설명"}\n` +
        `완료: {"type":"final","message":"수행 결과, 변경 파일, 검증 결과를 간결한 한국어로 보고"}\n` +
        `도구 인자: list_files {path}, read_file {path}, search_text {query,path}, replace_text {path,old_text,new_text}, write_file {path,content}, run_command {command,timeout_ms}.\n` +
        `경로는 작업 폴더 기준 상대 경로만 사용하세요. 먼저 조사하고, 작은 수정은 replace_text를 사용하며, 변경 후 관련 테스트를 실행하세요. 사용자 승인 거부를 존중하세요. 도구를 실제 호출하지 않고 했다고 주장하지 마세요.`;
      const recentMessages = (payload.messages || []).slice(-12).map(item => ({ role: item.role, content: clip(item.content, 16000) }));
      if (recentMessages.at(-1)?.role === 'user' && recentMessages.at(-1).content.trim() === String(payload.query || '').trim()) recentMessages.pop();
      const messages = [
        { role: 'system', content: system },
        ...recentMessages,
        { role: 'user', content: `작업 폴더: ${workspace}\n요청: ${String(payload.query || '').trim()}${attachmentContext ? `\n\n첨부파일 분석:\n${attachmentContext}` : ''}` }
      ];
      for (let step = 0; step < 16; step += 1) {
        if (controller.signal.aborted) throw new DOMException('Canceled', 'AbortError');
        emit(sender, 'agent:phase', { requestId, text: step ? `작업 결과를 확인하는 중 · ${step}/16` : '작업 폴더와 첨부파일을 분석하는 중' });
        const raw = await modelCompletion(messages, controller.signal, { maxTokens: 1400, temperature: 0.15 });
        const action = parseAction(raw);
        if (action.type === 'final') {
          emit(sender, 'agent:done', { requestId, message: String(action.message || '작업을 마쳤습니다.') });
          return;
        }
        if (action.type !== 'tool') throw new Error('모델이 올바른 작업 명령을 만들지 못했습니다. 다시 요청해 주세요.');
        const summary = String(action.summary || `${action.tool} 실행 중`);
        emit(sender, 'agent:tool', { requestId, status: 'running', tool: action.tool, summary, args: action.args || {} });
        let result;
        try {
          result = await executeTool(workspace, action, controller.signal);
          emit(sender, 'agent:tool', { requestId, status: 'complete', tool: action.tool, summary, result: clip(result, 1800) });
        } catch (error) {
          result = `도구 오류: ${error.message}`;
          emit(sender, 'agent:tool', { requestId, status: 'error', tool: action.tool, summary, result });
        }
        messages.push({ role: 'assistant', content: JSON.stringify(action) });
        messages.push({ role: 'user', content: `TOOL_RESULT\n${clip(result, 30000)}` });
      }
      throw new Error('최대 작업 단계에 도달했습니다. 요청을 더 작은 단위로 나눠 주세요.');
    } catch (error) {
      if (error.name === 'AbortError') emit(sender, 'agent:done', { requestId, message: '작업을 중지했습니다.', stopped: true });
      else emit(sender, 'agent:error', { requestId, error: error.message || String(error) });
    } finally {
      active.delete(requestId);
    }
  }

  return {
    start,
    stop(requestId) { active.get(String(requestId))?.abort(); },
    inspectAttachments
  };
}

module.exports = { createAgentRuntime };
"""
Anima IP-Adapter ComfyUI Custom Node (SigLIP2).
"""

import os
import folder_paths

# Register model folders
models_dir = folder_paths.models_dir
folder_paths.folder_names_and_paths.setdefault("ipadapter", (
    [os.path.join(models_dir, "ipadapter")],
    {".safetensors"},
))
SIGLIP2_DIR = os.path.join(models_dir, "siglip2", "siglip2-base-patch16-512")

from .nodes import NODE_CLASS_MAPPINGS, NODE_DISPLAY_NAME_MAPPINGS

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS"]
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link 