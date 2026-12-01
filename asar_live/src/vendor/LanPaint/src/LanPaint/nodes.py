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
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
"""
Anima IP-Adapter ComfyUI nodes (SigLIP2 version, self-contained).

Architecture:
  - SigLIP2 vision encoder (frozen) → [B, 1024, 768] tokens
  - Per-block ip_k_proj(768, inner_dim) / ip_v_proj(768, inner_dim) injected via transformer_options
  - Shared projection: shared MLP + per-block adaln_ip (detected automatically)

AnimaIPAdapterLoader — loads SigLIP2 encoder + IP-Adapter K/V weights.
AnimaIPAdapterApply  — encodes ref image → injects IP tokens via transformer_options.

External pip deps: torch, transformers, safetensors, Pillow, numpy, torchvision
"""

import copy
import comfy.lora
import comfy.model_management
import math
import re
import inspect
import os
import folder_paths
import comfy.ops
import torch
import torch.nn as nn
import torch.nn.functional as F
import numpy as np
from PIL import Image as PILImage

# ═══════════════════════════════════════════════════════════════════════════════
# SigLIP2 constants
# ═══════════════════════════════════════════════════════════════════════════════

SIGLIP_HIDDEN_SIZE = 768
SIGLIP_NUM_TOKENS = 1024
SIGLIP_IMAGE_SIZE = 512


# ═══════════════════════════════════════════════════════════════════════════════
# Shared projection helpers (for ip_shared_projection = true training)
# ═══════════════════════════════════════════════════════════════════════════════

def _make_linear(in_features, out_features, bias=True, device=None, dtype=None):
    """Linear layer that casts stored weights to the runtime activation dtype."""
    layer = comfy.ops.manual_cast.Linear(
        in_features, out_features, bias=bias, device=device, dtype=dtype)
    factory_kwargs = {"device": device, "dtype": dtype}
    if layer.weight is None:
        layer.weight = nn.Parameter(
            torch.empty((out_features, in_features), **factory_kwargs),
            requires_grad=False,
        )
    if bias and layer.bias is None:
        layer.bias = nn.Parameter(
            torch.empty(out_features, **factory_kwargs),
            requires_grad=False,
        )
    nn.init.kaiming_uniform_(layer.weight, a=math.sqrt(5))
    if layer.bias is not None:
        bound = 1 / math.sqrt(in_features) if in_features > 0 else 0
        nn.init.uniform_(layer.bias, -bound, bound)
    return layer


def _make_shared_proj(dim, inner_dim, device, dtype):
    """Shared projection module: Linear → GELU → Linear."""
    class _Proj(nn.Module):
        def __init__(self):
            super().__init__()
            self.expand = _make_linear(dim, inner_dim)
            self.act = nn.GELU()
            self.project = _make_linear(inner_dim, inner_dim)
        def forward(self, x):
            x = self.expand(x)
            x = self.act(x)
            x = self.project(x)
            return x
    return _Proj().to(device=device, dtype=dtype)


def _make_shared_proj_ref(shared_module):
    """Callable reference to shared module, auto-moves to input device."""
    class _Ref:
        def __call__(self, x):
            shared_module.to(x.device)
            return shared_module(x)
    return _Ref()


class _LoRALinear(nn.Module):
    """Minimal LoRA wrapper for inference."""
    def __init__(self, base: nn.Linear, lora_A: torch.Tensor, lora_B: torch.Tensor, scale: float):
        super().__init__()
        self.base = base
        self.lora_A = nn.Parameter(lora_A.to(device=base.weight.device, dtype=base.weight.dtype))
        self.lora_B = nn.Parameter(lora_B.to(device=base.weight.device, dtype=base.weight.dtype))
        self.scale = scale

    def forward(self, x):
        lora_A = self.lora_A.to(device=x.device, dtype=x.dtype)
        lora_B = self.lora_B.to(device=x.device, dtype=x.dtype)
        return self.base(x) + (x @ lora_A.T @ lora_B.T) * self.scale


# ═══════════════════════════════════════════════════════════════════════════════
# SigLIP Token Compressor (learned query-based compression)
# Mirrors models/siglip_compressor.py for standalone ComfyUI use.
# ═══════════════════════════════════════════════════════════════════════════════

class _SigLIPCompressorLayer(nn.Module):
    def __init__(self, dim, num_heads=8):
        super().__init__()
        self.norm_q = nn.LayerNorm(dim)
        self.norm_kv = nn.LayerNorm(dim)
        self.num_heads = num_heads
        self.head_dim = dim // num_heads
        self.q_proj = nn.Linear(dim, dim, bias=False)
        self.k_proj = nn.Linear(dim, dim, bias=False)
        self.v_proj = nn.Linear(dim, dim, bias=False)
        self.out_proj = nn.Linear(dim, dim, bias=False)
        self.norm_self = nn.LayerNorm(dim)
        self.self_qkv = nn.Linear(dim, 3 * dim, bias=False)
        self.self_out = nn.Linear(dim, dim, bias=False)
        self.norm_ffn = nn.LayerNorm(dim)
        self.ffn = nn.Sequential(
            nn.Linear(dim, dim * 4),
            nn.GELU(),
            nn.Linear(dim * 4, dim),
        )

    def forward(self, q, kv):
        q_norm = self.norm_q(q)
        kv_norm = self.norm_kv(kv)
        Q = self._heads(self.q_proj(q_norm))
        K = self._heads(self.k_proj(kv_norm))
        V = self._heads(self.v_proj(kv_norm))
        out = F.scaled_dot_product_attention(Q, K, V)
        q = q + self.out_proj(self._unheads(out))
        qn = self.norm_self(q)
        qkv = self.self_qkv(qn).chunk(3, dim=-1)
        Q2, K2, V2 = [self._heads(t) for t in qkv]
        s_out = F.scaled_dot_product_attention(Q2, K2, V2)
        q = q + self.self_out(self._unheads(s_out))
        q = q + self.ffn(self.norm_ffn(q))
        return q

    def _heads(self, x):
        B, S, D = x.shape
        return x.view(B, S, self.num_heads, self.head_dim).transpose(1, 2)

    def _unheads(self, x):
        B, H, S, D = x.shape
        return x.transpose(1, 2).reshape(B, S, H * D)


class SigLIPCompressor(nn.Module):
    def __init__(self, dim=768, num_queries=64, num_layers=2):
        super().__init__()
        self.num_queries = num_queries
        self.queries = nn.Parameter(torch.randn(num_queries, dim) * 0.02)
        self.layers = nn.ModuleList([
            _SigLIPCompressorLayer(dim) for _ in range(num_layers)
        ])
        self.final_norm = nn.LayerNorm(dim)

    def forward(self, x):
        B = x.shape[0]
        q = self.queries.unsqueeze(0).expand(B, -1, -1)
        for layer in self.layers:
            q = layer(q, x)
        return self.final_norm(q)


class IPSelfAttn(nn.Module):
    """1-layer self-attention with SDPA (Flash Attention) for O(N) memory."""
    def __init__(self, dim=768, num_heads=8):
        super().__init__()
        self.num_heads = num_heads
        self.head_dim = dim // num_heads
        self.norm1 = nn.LayerNorm(dim)
        self.qkv = nn.Linear(dim, 3 * dim, bias=False)
        self.out_proj = nn.Linear(dim, dim, bias=False)
        self.norm2 = nn.LayerNorm(dim)
        hidden = dim * 4
        self.ffn = nn.Sequential(
            nn.Linear(dim, hidden),
            nn.GELU(),
            nn.Linear(hidden, dim),
        )

    def forward(self, x):
        B, N, D = x.shape
        xn = self.norm1(x)
        qkv = self.qkv(xn)
        q, k, v = qkv.chunk(3, dim=-1)
        q = q.view(B, N, self.num_heads, self.head_dim).transpose(1, 2)
        k = k.view(B, N, self.num_heads, self.head_dim).transpose(1, 2)
        v = v.view(B, N, self.num_heads, self.head_dim).transpose(1, 2)
        attn_out = F.scaled_dot_product_attention(q, k, v)
        attn_out = attn_out.transpose(1, 2).reshape(B, N, D)
        x = x + self.out_proj(attn_out)
        x = x + self.ffn(self.norm2(x))
        return x


# ═══════════════════════════════════════════════════════════════════════════════
# ComfyUI Nodes
# ═══════════════════════════════════════════════════════════════════════════════

class AnimaIPAdapterLoader:
    """Loads SigLIP2 encoder and IP-Adapter K/V weights."""

    CATEGORY = "Anima/IP-Adapter"

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "ip_adapter_name": (folder_paths.get_filename_list("ipadapter"), ),
                "auto_download": ("BOOLEAN", {"default": False,
                    "tooltip": "Auto-download SigLIP2 encoder to models/siglip2/"}),
            },
        }

    RETURN_TYPES = ("ANIMA_IP_ADAPTER",)
    RETURN_NAMES = ("ip_adapter",)
    FUNCTION = "load"

    def load(self, ip_adapter_name, auto_download):
        import safetensors
        import safetensors.torch
        from transformers import SiglipVisionModel

        from . import SIGLIP2_DIR

        # ── Load SigLIP2 encoder ──
        siglip_id = "google/siglip2-base-patch16-512"
        # Downloads are managed and verified by Creator Hub, never by inference.
        siglip_encoder = SiglipVisionModel.from_pretrained(SIGLIP2_DIR, local_files_only=True)
        siglip_encoder.requires_grad_(False)
        siglip_encoder.eval()

        # ── Load IP-Adapter K/V weights + metadata ──
        ip_adapter_path = folder_paths.get_full_path_or_raise("ipadapter", ip_adapter_name)
        ip_sd = {}
        metadata = {}
        with safetensors.safe_open(ip_adapter_path, framework="pt") as f:
            metadata = f.metadata() or {}
            for k in f.keys():
                ip_sd[k] = f.get_tensor(k)
        ip_norm_keys = metadata.get("ip_norm_keys", "False").lower() == "true"
        ip_inject_before_mlp = metadata.get("ip_inject_before_mlp", "False").lower() == "true"
        print(f"[AnimaIPAdapter] Loaded {len(ip_sd)} IP-Adapter keys from {ip_adapter_path}"
              f"{' (ip_norm_keys)' if ip_norm_keys else ''}"
              f"{' (ip_inject_before_mlp)' if ip_inject_before_mlp else ''}")

        # Detect architecture
        use_shared = any(k.startswith("shared_ip_k_proj") for k in ip_sd.keys())

        # Parse per-block indices
        block_indices = set()
        for k in ip_sd.keys():
            m = re.match(r"blocks\.(\d+)\.(ip_k_proj|ip_v_proj|adaln_ip)", k)
            if m:
                block_indices.add(int(m.group(1)))
        num_blocks = max(block_indices) + 1 if block_indices else 28
        print(f"[AnimaIPAdapter] {num_blocks} blocks detected"
              f"{' (shared projection)' if use_shared else ''}")

        # Infer ip_embed_dim and inner_dim
        if use_shared:
            k0 = ip_sd.get("shared_ip_k_proj.expand.weight")
            if k0 is None:
                k0 = ip_sd.get("shared_ip_k_proj.0.weight")
            inner_dim, ip_embed_dim = k0.shape if k0 is not None else (SIGLIP_HIDDEN_SIZE, SIGLIP_HIDDEN_SIZE)
        else:
            sample_weight = None
            for probe in [f"blocks.{i}.ip_k_proj.weight" for i in range(num_blocks)]:
                if probe in ip_sd:
                    sample_weight = ip_sd[probe]
                    break
            if sample_weight is not None:
                inner_dim, ip_embed_dim = sample_weight.shape
            else:
                ip_embed_dim = SIGLIP_HIDDEN_SIZE
                inner_dim = ip_embed_dim
        print(f"[AnimaIPAdapter] ip_embed_dim={ip_embed_dim}, inner_dim={inner_dim}")

        # Parse LoRA weights (lora.* prefix from peft_state_dict)
        lora_weights = {}
        lora_rank = 0
        for k, v in ip_sd.items():
            if k.startswith("lora."):
                inner = k[len("lora."):]
                m = re.match(
                    r"base_model\.model\.blocks\.(\d+)\.cross_attn\.(\w+)\.lora_([AB])(?:\.default)?\.weight",
                    inner)
                if m:
                    bi = int(m.group(1))
                    ln = m.group(2)
                    ab = m.group(3)
                    lora_weights.setdefault(bi, {}).setdefault(ln, {})[ab] = v
                    if ab == "A":
                        lora_rank = max(lora_rank, v.shape[0])
        # If lora.* keys exist but none matched, print first 3 for debugging
        _lora_keys = [k for k in ip_sd if k.startswith("lora.")]
        if _lora_keys and not lora_weights:
            print(f"[AnimaIPAdapter] {len(_lora_keys)} lora keys unmatched, examples:")
            for k in _lora_keys[:3]:
                inner = k[len("lora."):]
                print(f"  {inner[:100]}")

        if lora_weights:
            print(f"[AnimaIPAdapter] Found LoRA: rank={lora_rank}, "
                  f"blocks={sorted(lora_weights.keys())}")

        # Parse IP self-attn weights (ip_self_attn.* prefix)
        self_attn_sd = {}
        for k, v in ip_sd.items():
            if k.startswith("ip_self_attn."):
                self_attn_sd[k[len("ip_self_attn."):]] = v
        ip_self_attn = None
        if self_attn_sd:
            module = IPSelfAttn(dim=ip_embed_dim)
            module.load_state_dict(self_attn_sd, strict=False)
            ip_self_attn = module
            print(f"[AnimaIPAdapter] Found IP-SelfAttn: {len(self_attn_sd)} keys")

        # Parse siglip_norm weights (LayerNorm for intermediate-layer feature normalization)
        siglip_norm_sd = {}
        for k, v in ip_sd.items():
            if k.startswith("siglip_norm."):
                siglip_norm_sd[k[len("siglip_norm."):]] = v
        siglip_norm = None
        if siglip_norm_sd:
            siglip_norm = nn.LayerNorm(ip_embed_dim, elementwise_affine=True)
            siglip_norm.load_state_dict(siglip_norm_sd)
            print(f"[AnimaIPAdapter] Found SigLIP LayerNorm (siglip_norm): {len(siglip_norm_sd)} keys")

        # Parse SigLIP compressor weights (learned query-based token compression)
        compressor_sd = {}
        for k, v in ip_sd.items():
            if k.startswith("siglip_compressor."):
                compressor_sd[k[len("siglip_compressor."):]] = v
        siglip_compressor = None
        if compressor_sd:
            # Detect num_queries from the learned queries parameter shape
            queries_shape = compressor_sd.get("queries")
            if queries_shape is not None:
                num_queries = queries_shape.shape[0]
            else:
                num_queries = 64  # fallback
            # Detect num_layers by counting layer indices in keys
            num_comp_layers = max(
                (int(k.split(".")[1]) + 1 for k in compressor_sd
                 if k.startswith("layers.")),
                default=2,
            )
            siglip_compressor = SigLIPCompressor(
                dim=ip_embed_dim, num_queries=num_queries,
                num_layers=num_comp_layers,
            )
            siglip_compressor.load_state_dict(compressor_sd, strict=False)
            print(f"[AnimaIPAdapter] Found SigLIPCompressor: "
                  f"{num_queries} tokens, {len(compressor_sd)} keys")

        # Extract learned null tokens (for CFG: represents "no IP signal")
        null_tokens = ip_sd.pop("null_tokens", None)
        if null_tokens is not None:
            print(f"[AnimaIPAdapter] Found learned null_tokens: shape={list(null_tokens.shape)}")

        return ({
            "ip_weights": ip_sd,
            "siglip_encoder": siglip_encoder,
            "num_blocks": num_blocks,
            "ip_embed_dim": ip_embed_dim,
            "inner_dim": inner_dim,
            "use_shared_projection": use_shared,
            "lora_weights": lora_weights,
            "lora_rank": lora_rank,
            "ip_self_attn": ip_self_attn,
            "siglip_norm": siglip_norm,
            "siglip_compressor": siglip_compressor,
            "ip_norm_keys": ip_norm_keys,
            "ip_inject_before_mlp": ip_inject_before_mlp,
            "null_tokens": null_tokens,
        },)


class AnimaIPAdapterApply:
    """Encodes ref image through SigLIP2, injects IP tokens via transformer_options.
    Creates ip_k_proj / ip_v_proj on each block at apply time if not present.

    ip_cfg_scale: 1.0 = IP CFG disabled (IP cancels in CFG diff).
      > 1.0 = IP CFG enabled (same as old ip_cfg=True).
      Use the "strength" parameter to control IP contribution magnitude.
    """

    CATEGORY = "Anima/IP-Adapter"

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "model": ("MODEL",),
                "ip_adapter": ("ANIMA_IP_ADAPTER",),
                "ref_image": ("IMAGE",),
                "strength": ("FLOAT", {"default": 1.0, "min": 0.0,
                                       "max": 2.0, "step": 0.05}),
                "ref_image_size": ("INT", {"default": 512, "min": 224, "max": 2048, "step": 16,
                                           "tooltip": "Must be multiple of 16 (patch_size)"}),
                "siglip_layer": ("INT", {"default": -1, "min": -1, "max": 24,
                                         "tooltip": "SigLIP2 hidden_states index. -1=last (default). Must match training config."}),
                "ip_cfg_scale": ("FLOAT", {"default": 4.0, "min": 1.0, "max": 10.0, "step": 0.05,
                                           "tooltip": "IP-Adapter CFG scale. 1.0 = disabled. > 1.0 = enabled."}),
                "ip_cfg_separate": ("BOOLEAN", {"default": False,
                                                "tooltip": "OFF: IP CFG binds to text CFG (old behavior, 1-pass). ON: independent IP CFG scale (2-pass, extra compute)."}),
                "gray_null": ("BOOLEAN", {"default": False,
                                          "tooltip": "ON: encode gray image as null token. OFF: use checkpoint null_tokens or zeros."}),
                "use_lora": ("BOOLEAN", {"default": True,
                                         "tooltip": "ON: apply LoRA weights to cross-attention layers. OFF: skip LoRA."}),
            }
        }

    RETURN_TYPES = ("MODEL",)
    RETURN_NAMES = ("model",)
    FUNCTION = "apply"

    @torch.inference_mode()
    def apply(self, model, ip_adapter, ref_image, strength, ref_image_size=512, siglip_layer=-1, ip_cfg_scale=4.0, ip_cfg_separate=False, gray_null=False, use_lora=True):
        if strength == 0:
            return (model,)
        patched_model = model.clone()
        # Share base weights, but isolate every module we modify. Comfy restores
        # object patches on unpatch, so disabling reference restores plain T2I.
        def shell(module):
            result = copy.copy(module)
            result._modules = module._modules.copy()
            result._parameters = module._parameters.copy()
            result._buffers = module._buffers.copy()
            result._forward_pre_hooks = module._forward_pre_hooks.copy()
            return result
        dit = shell(model.get_model_object("diffusion_model"))
        dit.blocks = nn.ModuleList([shell(block) for block in dit.blocks])
        for block in dit.blocks:
            block.cross_attn = shell(block.cross_attn)
        patched_model.add_object_patch("diffusion_model", dit)
        siglip_encoder = ip_adapter["siglip_encoder"]
        ip_weights = ip_adapter["ip_weights"]
        num_blocks = ip_adapter["num_blocks"]
        ip_embed_dim = ip_adapter["ip_embed_dim"]
        inner_dim = ip_adapter["inner_dim"]
        device = comfy.model_management.get_torch_device()

        model_dtype = next(dit.parameters()).dtype
        use_shared = ip_adapter.get("use_shared_projection", False)
        ip_norm_keys = ip_adapter.get("ip_norm_keys", False)
        ip_inject_before_mlp = ip_adapter.get("ip_inject_before_mlp", False)

        # ── Shared projection path ──
        if use_shared:
            if not hasattr(dit, 'shared_ip_k_proj'):
                dit.shared_ip_k_proj = _make_shared_proj(ip_embed_dim, inner_dim, device, model_dtype)
                dit.shared_ip_v_proj = _make_shared_proj(ip_embed_dim, inner_dim, device, model_dtype)

            for proj_name in ["shared_ip_k_proj", "shared_ip_v_proj"]:
                mlp = getattr(dit, proj_name)
                for pname, p in mlp.named_parameters():
                    key = f"{proj_name}.{pname}"
                    if key in ip_weights:
                        p.data.copy_(ip_weights[key].to(dtype=p.dtype, device=p.device))

            # Independent IP Q projection (shared across blocks)
            has_shared_q = any(k.startswith("shared_ip_q_proj") for k in ip_weights.keys())
            if has_shared_q and not hasattr(dit, 'shared_ip_q_proj'):
                x_dim = next(dit.parameters()).shape[0] if len(list(dit.parameters())) > 0 else inner_dim
                # Infer x_dim from adaln_ip.1.weight shape: [inner_dim, x_dim]
                try:
                    x_dim = ip_weights["blocks.0.adaln_ip.1.weight"].shape[1]
                except (KeyError, IndexError):
                    x_dim = inner_dim
                dit.shared_ip_q_proj = _make_linear(x_dim, inner_dim, bias=False).to(
                    device=device, dtype=model_dtype)
            if has_shared_q:
                mlp = dit.shared_ip_q_proj
                for pname, p in mlp.named_parameters():
                    key = f"shared_ip_q_proj.{pname}"
                    if key in ip_weights:
                        p.data.copy_(ip_weights[key].to(dtype=p.dtype, device=p.device))

            for i, block in enumerate(dit.blocks):
                if i >= num_blocks:
                    break
                block_device = next(block.parameters()).device
                if not hasattr(block, 'ip_k_proj'):
                    block.ip_k_proj = _make_shared_proj_ref(dit.shared_ip_k_proj)
                    block.ip_v_proj = _make_shared_proj_ref(dit.shared_ip_v_proj)
                    block.adaln_ip = nn.Sequential(
                        nn.SiLU(),
                        _make_linear(inner_dim, inner_dim, bias=True,
                                     dtype=model_dtype, device=block_device),
                    )
                    nn.init.zeros_(block.adaln_ip[1].weight)
                    nn.init.constant_(block.adaln_ip[1].bias, 0.1)
                    block.use_ip_adapter = True
                    # V2 architecture flags
                    if not hasattr(block, 'ip_norm_keys'):
                        block.ip_norm_keys = ip_norm_keys
                        block.ip_inject_before_mlp = ip_inject_before_mlp
                # IP K normalization (InstantCharacter-style)
                if ip_norm_keys and not hasattr(block, 'ip_k_norm'):
                    h_d = block.cross_attn.head_dim
                    block.ip_k_norm = nn.LayerNorm(h_d, elementwise_affine=False, eps=1e-6).to(
                        device=block_device, dtype=model_dtype)
                # Independent IP Q
                if has_shared_q and not hasattr(block, 'ip_q_proj'):
                    block.ip_q_proj = _make_shared_proj_ref(dit.shared_ip_q_proj)
                    h_d = block.cross_attn.head_dim
                    block.ip_q_norm = nn.LayerNorm(h_d, elementwise_affine=False, eps=1e-6).to(
                        device=block_device, dtype=model_dtype)
                bp = dict(block.named_parameters())
                for pname in ["adaln_ip.1.weight", "adaln_ip.1.bias"]:
                    key = f"blocks.{i}.{pname}"
                    if key in ip_weights and pname in bp:
                        bp[pname].data.copy_(ip_weights[key].to(
                            dtype=bp[pname].dtype, device=bp[pname].device))
        else:
            # ── Per-block path (original, untouched) ──
            for i, block in enumerate(dit.blocks):
                if i >= num_blocks:
                    break
                block_device = next(block.parameters()).device
                if not hasattr(block, 'ip_k_proj'):
                    block.ip_k_proj = _make_linear(ip_embed_dim, inner_dim, bias=True,
                                                   dtype=model_dtype, device=block_device)
                    block.ip_v_proj = _make_linear(ip_embed_dim, inner_dim, bias=True,
                                                   dtype=model_dtype, device=block_device)
                    nn.init.normal_(block.ip_k_proj.weight, std=1.0 / math.sqrt(ip_embed_dim))
                    nn.init.zeros_(block.ip_k_proj.bias)
                    nn.init.normal_(block.ip_v_proj.weight, std=1.0 / math.sqrt(ip_embed_dim))
                    nn.init.zeros_(block.ip_v_proj.bias)
                    block.adaln_ip = nn.Sequential(
                        nn.SiLU(),
                        _make_linear(inner_dim, inner_dim, bias=True,
                                     dtype=model_dtype, device=block_device),
                    )
                    nn.init.zeros_(block.adaln_ip[1].weight)
                    nn.init.constant_(block.adaln_ip[1].bias, 0.1)
                    block.use_ip_adapter = True
                    # V2 architecture flags
                    if not hasattr(block, 'ip_norm_keys'):
                        block.ip_norm_keys = ip_norm_keys
                        block.ip_inject_before_mlp = ip_inject_before_mlp
                # IP K normalization (InstantCharacter-style)
                if ip_norm_keys and not hasattr(block, 'ip_k_norm'):
                    h_d = block.cross_attn.head_dim
                    block.ip_k_norm = nn.LayerNorm(h_d, elementwise_affine=False, eps=1e-6).to(
                        device=block_device, dtype=model_dtype)
                block_params = dict(block.named_parameters())
                for pname in ["ip_k_proj.weight", "ip_k_proj.bias",
                              "ip_v_proj.weight", "ip_v_proj.bias",
                              "adaln_ip.1.weight", "adaln_ip.1.bias"]:
                    key = f"blocks.{i}.{pname}"
                    if key in ip_weights and pname in block_params:
                        block_params[pname].data.copy_(ip_weights[key].to(
                            dtype=block_params[pname].dtype,
                            device=block_params[pname].device,
                        ))

        # Use reversible Comfy patches so adapter LoRA composes with user LoRAs.
        if use_lora:
            tensors, key_map = {}, {}
            for bi, layers in ip_adapter.get("lora_weights", {}).items():
                for name, weights in layers.items():
                    if "A" not in weights or "B" not in weights:
                        continue
                    key = f"diffusion_model.blocks.{bi}.cross_attn.{name}"
                    tensors[key + ".lora_down.weight"] = weights["A"]
                    tensors[key + ".lora_up.weight"] = weights["B"]
                    key_map[key] = key + ".weight"
            if tensors:
                patched_model.add_patches(comfy.lora.load_lora(tensors, key_map), 1.0)

        # ── Monkey-patch block forward for IP cross-attention ──
        # Each DiT block's forward is replaced so that after the original
        # forward, IP cross-attention is applied using the IP tokens from
        # transformer_options["anima_ip_tokens"].  This avoids modifying
        # ComfyUI's predict2.py core file.
        #
        # Uses persistent flags on blocks (_ip_fwd_patched, _ip_hook_installed)
        # to prevent double-patching when apply() is called multiple times
        # (model.clone() shares block objects).
        _patched_count = 0
        for _i, _blk in enumerate(dit.blocks):
            if _i >= num_blocks:
                break
            if not getattr(_blk, 'use_ip_adapter', False):
                continue

            # Hook: capture cross_attn flat query input (once per block)
            if not getattr(_blk, '_ip_hook_installed', False):
                def _make_capture(_ref):
                    def _hook(_mod, _args):
                        _ref._x_cross_flat = _args[0].detach()
                    return _hook
                _blk.cross_attn.register_forward_pre_hook(_make_capture(_blk))
                _blk._ip_hook_installed = True

            # Replace forward (once per block)
            if getattr(_blk, '_ip_fwd_patched', False):
                continue  # already patched

            _orig_fwd = _blk.forward
            if 'ip_hidden_states' in inspect.signature(_orig_fwd).parameters:
                continue  # predict2.py already handles IP, skip monkey-patch

            def _make_fwd(_blk_ref, _orig):
                def _patched_forward(x_B_T_H_W_D, emb_B_T_D, crossattn_emb,
                                     rope_emb_L_1_1_D=None,
                                     adaln_lora_B_T_3D=None,
                                     extra_per_block_pos_emb=None,
                                     transformer_options=None,
                                     **__kwargs):
                    result = _orig(
                        x_B_T_H_W_D, emb_B_T_D, crossattn_emb,
                        rope_emb_L_1_1_D=rope_emb_L_1_1_D,
                        adaln_lora_B_T_3D=adaln_lora_B_T_3D,
                        extra_per_block_pos_emb=extra_per_block_pos_emb,
                        transformer_options=transformer_options,
                        **__kwargs,
                    )
                    if not getattr(_blk_ref, 'use_ip_adapter', False):
                        return result
                    if transformer_options is None:
                        return result
                    ip_tok = transformer_options.get("anima_ip_tokens", None)
                    if ip_tok is None:
                        return result
                    if not hasattr(_blk_ref, '_x_cross_flat'):
                        return result

                    x_q = _blk_ref._x_cross_flat
                    ip_tok = ip_tok.to(device=x_q.device, dtype=x_q.dtype)
                    B = x_B_T_H_W_D.shape[0]
                    T, H, W = x_B_T_H_W_D.shape[1], x_B_T_H_W_D.shape[2], x_B_T_H_W_D.shape[3]
                    n_h = _blk_ref.cross_attn.n_heads
                    h_d = _blk_ref.cross_attn.head_dim

                    gate_ip = _blk_ref.adaln_ip(emb_B_T_D)

                    # adapter_scale: 0 if all-null → clean CFG bypass
                    scale_mask = (ip_tok.abs().sum(dim=[1, 2]) > 1e-6).to(
                        dtype=result.dtype).reshape(B, 1, 1)

                    ip_q = _blk_ref.cross_attn.q_proj(x_q).reshape(B, -1, n_h, h_d).permute(0, 2, 1, 3)
                    ip_q = _blk_ref.cross_attn.q_norm(ip_q)
                    ip_k = _blk_ref.ip_k_proj(ip_tok).reshape(B, -1, n_h, h_d).permute(0, 2, 1, 3)
                    ip_v = _blk_ref.ip_v_proj(ip_tok).reshape(B, -1, n_h, h_d).permute(0, 2, 1, 3)
                    ip_kn = getattr(_blk_ref, 'ip_k_norm', None)
                    if ip_kn is not None:
                        ip_k = ip_kn(ip_k)

                    ip_attn = F.scaled_dot_product_attention(ip_q, ip_k, ip_v)
                    ip_out = ip_attn.permute(0, 2, 1, 3).reshape(B, T * H * W, n_h * h_d)

                    gate = gate_ip * scale_mask
                    result = result + gate.reshape(B, T, 1, 1, -1) * ip_out.reshape(B, T, H, W, -1)
                    return result
                return _patched_forward

            _blk.forward = _make_fwd(_blk, _orig_fwd)
            _blk._ip_fwd_patched = True
            _patched_count += 1

        if _patched_count:
            print(f"[AnimaIPAdapter] Patched {_patched_count} block forwards for IP cross-attention")

        # ── Encode reference image with SigLIP2 ──
        from torchvision import transforms as T

        norm = T.Normalize(mean=[0.5, 0.5, 0.5], std=[0.5, 0.5, 0.5])

        def resize_pad_tensor(pil_img, target=512):
            w, h = pil_img.size
            ratio = target / max(w, h)
            new_w = max(1, round(w * ratio))
            new_h = max(1, round(h * ratio))
            img = pil_img.resize((new_w, new_h), PILImage.BILINEAR)
            square = PILImage.new("RGB", (target, target), (0, 0, 0))
            px = (target - new_w) // 2
            py = (target - new_h) // 2
            square.paste(img, (px, py))
            return norm(T.ToTensor()(square))

        pil_images = []
        for b in range(ref_image.shape[0]):
            arr = (ref_image[b].cpu().numpy() * 255).astype(np.uint8)
            pil_images.append(PILImage.fromarray(arr, mode="RGB"))

        tensors = []
        for img in pil_images:
            tensors.append(resize_pad_tensor(img, ref_image_size))
        img_tensor = torch.stack(tensors).to(device=device, dtype=torch.float32)

        siglip_norm = ip_adapter.get("siglip_norm", None)
        siglip_encoder.to(device)
        with torch.no_grad():
            if siglip_layer == -1:
                ip_tokens = siglip_encoder(
                    img_tensor, interpolate_pos_encoding=True,
                ).last_hidden_state
            else:
                outputs = siglip_encoder(
                    img_tensor, interpolate_pos_encoding=True,
                    output_hidden_states=True,
                )
                ip_tokens = outputs.hidden_states[siglip_layer]
                if siglip_norm is not None:
                    siglip_norm.to(device)
                    ip_tokens = siglip_norm(ip_tokens)
            ip_tokens = ip_tokens * strength
        siglip_encoder.to("cpu")

        # SigLIPCompressor: learned query-based compression (must match training config)
        siglip_compressor = ip_adapter.get("siglip_compressor", None)
        if siglip_compressor is not None:
            siglip_compressor.to(device)
            ip_tokens = siglip_compressor(ip_tokens)

        # IP self-attention: token-to-token context exchange
        ip_self_attn = ip_adapter.get("ip_self_attn", None)
        if ip_self_attn is not None:
            ip_self_attn.to(device)
            ip_tokens = ip_self_attn(ip_tokens)

        print(f"[AnimaIPAdapter] ip_tokens shape={list(ip_tokens.shape)}, "
              f"norm={ip_tokens.norm().item():.4f}, strength={strength}")

        # Null tokens: gray-image encoding or checkpoint/zeros
        ip_tokens_stored = ip_tokens.detach().to(dtype=model_dtype)
        null_tokens_stored = ip_adapter.get("null_tokens", None)
        if gray_null:
            # Encode a gray image → natural "no signal" embedding in SigLIP2 space
            gray_img = PILImage.new("RGB", (ref_image_size, ref_image_size),
                                    color=(128, 128, 128))
            gray_tensor = resize_pad_tensor(gray_img, ref_image_size).unsqueeze(0).to(
                device=device, dtype=torch.float32)
            siglip_encoder.to(device)
            with torch.no_grad():
                if siglip_layer == -1:
                    null_tokens_stored = siglip_encoder(
                        gray_tensor, interpolate_pos_encoding=True,
                    ).last_hidden_state
                else:
                    outputs = siglip_encoder(
                        gray_tensor, interpolate_pos_encoding=True,
                        output_hidden_states=True,
                    )
                    null_tokens_stored = outputs.hidden_states[siglip_layer]
                    if siglip_norm is not None:
                        siglip_norm.to(device)
                        null_tokens_stored = siglip_norm(null_tokens_stored)
            siglip_encoder.to("cpu")
            if siglip_compressor is not None:
                siglip_compressor.to(device)
                null_tokens_stored = siglip_compressor(null_tokens_stored)
            if ip_self_attn is not None:
                ip_self_attn.to(device)
                null_tokens_stored = ip_self_attn(null_tokens_stored)
            null_tokens_stored = null_tokens_stored.detach().to(dtype=model_dtype)
        elif null_tokens_stored is not None:
            null_tokens_stored = null_tokens_stored.to(dtype=model_dtype, device=device)
            if null_tokens_stored.shape != ip_tokens_stored.shape:
                null_tokens_stored = null_tokens_stored.expand_as(ip_tokens_stored)
        else:
            null_tokens_stored = torch.zeros_like(ip_tokens_stored)
        print(f"[AnimaIPAdapter] null_tokens norm={null_tokens_stored.norm().item():.4f}" +
              (" (gray)" if gray_null else " (checkpoint)" if ip_adapter.get("null_tokens") is not None else " (zeros)"))

        class IPAdapterHandler:
            """IP token injection with optional independent IP CFG scaling.

            ip_cfg_separate = False: bind to text CFG (old behavior, 1-pass).
              ip_cfg_scale > 1.0 → cond=real, uncond=null → IP scaled by text CFG.
              ip_cfg_scale = 1.0 → all same → IP cancels → disabled.

            ip_cfg_separate = True: independent IP CFG (2-pass).
              Runs model twice (with/without IP), blends via post_cfg_function:
                uncond + text_cfg*(cond_wo_ip-uncond) + ip_eff*(cond_w_ip-cond_wo_ip)
              ip_eff = ip_cfg_scale - 1.0
            """

            def __init__(self, ip_tokens, null_tokens, ip_cfg_scale, ip_cfg_separate, ip_dtype):
                self.ip_tokens = ip_tokens
                self.null_tokens = null_tokens
                self.ip_cfg_scale = ip_cfg_scale
                self.ip_cfg_separate = ip_cfg_separate
                self.ip_dtype = ip_dtype
                self._printed = False
                self._cond_wo_ip = None      # prediction without IP (for post_cfg)
                # When bound to text CFG, always enabled (old behavior).
                # When independent, enabled only if ip_cfg_scale > 1.0.
                self._enabled = (not ip_cfg_separate) or (ip_cfg_scale > 1.0)

            def __call__(self, apply_model_fn, args_dict):
                """Model unet function wrapper."""
                model_input = args_dict["input"]
                timestep = args_dict["timestep"]
                c = dict(args_dict["c"])
                cond_or_uncond = args_dict.get("cond_or_uncond", None)

                all_uncond = (cond_or_uncond is not None
                              and all(u == 1 for u in cond_or_uncond))

                if not all_uncond:
                    ip_B = model_input.shape[0]
                    target_device = model_input.device

                    ip_tok = self.ip_tokens.to(dtype=self.ip_dtype,
                                                device=target_device)
                    ip_tok_batch = ip_tok.expand(ip_B, -1, -1).clone()

                    if self._enabled and cond_or_uncond is not None:
                        # cond → real, uncond → null (common to both modes)
                        null_tok = self.null_tokens.to(dtype=self.ip_dtype, device=target_device)
                        for idx, is_uncond in enumerate(cond_or_uncond):
                            if idx < ip_B and is_uncond:
                                ip_tok_batch[idx] = null_tok

                        c["transformer_options"] = dict(c.get("transformer_options", {}))
                        c["transformer_options"]["anima_ip_tokens"] = ip_tok_batch

                        if self.ip_cfg_separate:
                            # ── 2-pass: independent IP CFG ──
                            out = apply_model_fn(model_input, timestep, **c)

                            # Second call: ALL null → cond_wo_ip
                            null_batch = null_tok.expand(ip_B, -1, -1)
                            c_null = dict(c)
                            to_null = dict(c["transformer_options"])
                            to_null["anima_ip_tokens"] = null_batch
                            c_null["transformer_options"] = to_null
                            out_null = apply_model_fn(model_input, timestep, **c_null)

                            batch_chunks = len(cond_or_uncond)
                            chunks_wo = out_null.chunk(batch_chunks)
                            for idx, is_uncond in enumerate(cond_or_uncond):
                                if not is_uncond and idx < len(chunks_wo):
                                    self._cond_wo_ip = chunks_wo[idx]
                                    break

                            if not self._printed:
                                print(f"[AnimaIPAdapter] Independent IP CFG (2-pass), "
                                      f"batch={ip_B}, ip_cfg_scale={self.ip_cfg_scale}")
                                self._printed = True
                            return out
                        else:
                            # ── 1-pass: bind to text CFG (old behavior) ──
                            if not self._printed:
                                print(f"[AnimaIPAdapter] IP CFG bound to text CFG (1-pass), "
                                      f"batch={ip_B}, ip_cfg_scale={self.ip_cfg_scale}")
                                self._printed = True
                            return apply_model_fn(model_input, timestep, **c)

                    else:
                        # Disabled (ip_cfg_scale == 1.0): all same → IP cancels
                        if not self._printed:
                            print(f"[AnimaIPAdapter] IP CFG disabled (batch={ip_B})")
                            self._printed = True

                    c["transformer_options"] = dict(c.get("transformer_options", {}))
                    c["transformer_options"]["anima_ip_tokens"] = ip_tok_batch

                return apply_model_fn(model_input, timestep, **c)

            def post_cfg(self, args):
                """Post-CFG correction for independent IP CFG (only when ip_cfg_separate)."""
                if not self.ip_cfg_separate or not self._enabled or self._cond_wo_ip is None:
                    return args["denoised"]

                cond_w_ip = args["cond_denoised"]
                uncond = args["uncond_denoised"]
                cond_scale = args["cond_scale"]
                cond_wo_ip = self._cond_wo_ip.to(dtype=cond_w_ip.dtype,
                                                  device=cond_w_ip.device)

                ip_eff = self.ip_cfg_scale - 1.0
                # Standard: uncond + text_cfg * (cond_w_ip - uncond)
                # Desired:  uncond + text_cfg * (cond_wo_ip - uncond)
                #                 + ip_eff * (cond_w_ip - cond_wo_ip)
                # Correction = (ip_eff - text_cfg) * (cond_w_ip - cond_wo_ip)
                correction = (ip_eff - cond_scale) * (cond_w_ip - cond_wo_ip)
                return args["denoised"] + correction

            def to(self, *args, **kwargs):
                return self

        handler = IPAdapterHandler(ip_tokens_stored, null_tokens_stored, ip_cfg_scale, ip_cfg_separate, model_dtype)
        patched_model.set_model_unet_function_wrapper(handler)
        patched_model.set_model_sam