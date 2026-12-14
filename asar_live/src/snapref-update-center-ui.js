'use strict';

// Lightweight SnapRef Update Center UI inside Creator Hub.
(function (root) {
  let currentTab = 'status';
  let latestStatus = null;
  let workflowsPayload = null;
  let presetsPayload = null;
  let busyAction = '';
  const expandedChangelog = { anima: false, moss: false };

  function $(id) { return document.getElementById(id); }
  function toast(msg) { if (typeof root.showToast === 'function') root.showToast(msg); }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function kvRow(label, value, badgeClass = '') {
    const line = el('div', 'sr-uc-row');
    line.append(el('span', 'sr-uc-key', label));
    const valEl = el('strong', `sr-uc-val${badgeClass ? ` ${badgeClass}` : ''}`, value == null || value === '' ? '—' : String(value));
    line.append(valEl);
    return line;
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      return d.toLocaleString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch {
      return String(iso);
    }
  }

  function updateHeaderBadge(status) {
    const dot = $('creatorSnapRefSyncBadge');
    const btn = $('creatorSnapRefSyncButton');
    const animaHas = Boolean(status?.anima?.updateAvailable);
    const mossHas = Boolean(status?.moss?.updateAvailable);
    const hasUpdate = animaHas || mossHas;
    if (dot) dot.hidden = !hasUpdate;
    if (btn) {
      btn.classList.toggle('has-update', hasUpdate);
      btn.title = hasUpdate
        ? 'SnapRef 공식 업데이트가 감지되었습니다. 클릭하여 확인하세요.'
        : 'Anima / MOSS SnapRef 업데이트·공식 워크플로우·프리셋 관리';
    }
  }

  async function refreshData(forceCheck = false) {
    if (!root.gemma?.snapRefSync) return;
    try {
      if (forceCheck) {
        busyAction = 'check';
        renderBody();
        const res = await root.gemma.snapRefSync.check();
        latestStatus = res?.status || await root.gemma.snapRefSync.status();
        if (res?.checkStatus && res.checkStatus !== 'ok') {
          toast(`업데이트 확인 실패 (${res.checkStatus}): ${res.error || '네트워크 오류'}`);
        } else {
          toast('SnapRef 공식 저장소 최신 상태를 확인했습니다.');
        }
      } else {
        latestStatus = await root.gemma.snapRefSync.status();
      }
      workflowsPayload = await root.gemma.snapRefSync.workflows();
      presetsPayload = await root.gemma.snapRefSync.presets();
      updateHeaderBadge(latestStatus);
    } catch (err) {
      toast(`상태 조회 오류: ${err?.message || err}`);
    } finally {
      busyAction = '';
      renderBody();
    }
  }

  function integrityBadge(vm) {
    const st = vm?.installIntegrityStatus || 'missing';
    if (st === 'exact') return { text: `${vm.installedNodeShortRevision || '일치'} · 공식 일치`, cls: 'is-ok' };
    if (st === 'partial-patch') return { text: `${vm.installedNodeShortRevision || '부분 패치'} · 부분 적용`, cls: 'is-warn' };
    if (st === 'local-modified') return { text: '로컬 수정됨', cls: 'is-warn' };
    return { text: '미설치', cls: 'is-err' };
  }

  function classificationBadge(cls) {
    if (!cls) return { text: '변경 없음', cls: 'is-muted' };
    const map = {
      DOCS: { text: 'DOCS (문서 · 교체 불필요)', cls: 'is-muted' },
      MINOR: { text: 'MINOR (Fast Track 대상)', cls: 'is-ok' },
      FEATURE: { text: 'FEATURE (신규 기능 · 검토 필요)', cls: 'is-warn' },
      MAJOR: { text: 'MAJOR (주요 변경 · 별도 승인 필요)', cls: 'is-err' }
    };
    return map[cls.type] || { text: cls.type, cls: 'is-warn' };
  }

  function renderComponentCard(compKey, comp) {
    const card = el('section', 'sr-uc-card');
    const vm = comp?.versionMatrix || {};
    const head = el('div', 'sr-uc-card-head');
    const titleWrap = el('div');
    titleWrap.append(
      el('h4', '', comp?.label || compKey),
      el('small', '', `${vm.officialModelVersion || '—'} · ${vm.stability || '—'} · ${vm.precision || '—'}`)
    );
    const updPill = el(
      'span',
      `sr-uc-pill ${comp?.updateAvailable ? 'is-warn' : 'is-ok'}`,
      comp?.updateAvailable ? `업데이트 가능 (${comp.changedCommitCount || 1}커밋)` : '설치 리비전 최신/동일'
    );
    head.append(titleWrap, updPill);
    card.append(head);

    const grid = el('div', 'sr-uc-grid');
    const integ = integrityBadge(vm);
    const cls = classificationBadge(comp?.classification);
    grid.append(
      kvRow('공식 모델 버전', `${vm.officialModelVersion || '—'} (${vm.stability || '—'} · ${vm.precision || '—'})`),
      kvRow('설치된 가중치', vm.weightFilename ? `${vm.weightFilename} (${String(vm.weightSha256 || '').slice(0, 12)})` : '미설치'),
      kvRow('설치된 노드 리비전', integ.text, integ.cls),
      kvRow('공식 최신 관련 리비전', comp?.latestUpstreamShortRevision ? `${comp.latestUpstreamShortRevision} (${fmtDate(comp.latestUpstreamDate)})` : '미조회'),
      kvRow('노드 트리 해시', vm.installedNodeTreeHash ? vm.installedNodeTreeHash.slice(0, 16) : '—'),
      kvRow('GemmaStudio 통합 / 워크플로우', `${vm.localPatchRevision || '—'} · ${String(vm.officialWorkflowRevision || '').slice(0, 8)}`),
      kvRow('ComfyUI 호환 버전', `${vm.comfyUiVersion || '미연결'} · ${vm.comfyUiCompatible ? '호환' : '업데이트 필요'}`, vm.comfyUiCompatible ? 'is-ok' : 'is-err'),
      kvRow('변경 유형 및 위험도', comp?.updateAvailable ? cls.text : (comp?.upstreamReason === 'component_files_unchanged' ? '컴포넌트 파일 동일 (권장 안 함)' : '변경 없음'), cls.cls),
      kvRow('최근 검증 결과', vm.lastVerificationResult
        ? `${vm.lastVerificationResult.ok ? 'PASS' : 'FAIL'}${vm.lastVerificationResult.rolledBack ? ' (복구됨)' : ''} · ${String(vm.lastVerifiedRevision || '').slice(0, 8)} · ${fmtDate(vm.lastVerifiedAt)}`
        : '기록 없음')
    );
    if (comp?.weightUpdateAvailable) grid.append(kvRow('가중치 변경', '공식 HuggingFace 가중치 해시 변경 감지', 'is-warn'));
    if (comp?.workflowUpdateAvailable) grid.append(kvRow('워크플로우 변경', '공식 워크플로우 트리 변경 감지', 'is-warn'));
    card.append(grid);

    const linksRow = el('div', 'sr-uc-actions');
    const btnCheck = el('button', '', busyAction === 'check' ? '확인 중…' : '업데이트 확인');
    btnCheck.type = 'button';
    btnCheck.disabled = Boolean(busyAction);
    btnCheck.addEventListener('click', () => refreshData(true));

    const btnChanges = el('button', '', expandedChangelog[compKey] ? '변경 내역 닫기' : '변경 내역 보기');
    btnChanges.type = 'button';
    btnChanges.addEventListener('click', () => {
      expandedChangelog[compKey] = !expandedChangelog[compKey];
      renderBody();
    });

    const btnGithub = el('button', '', '공식 GitHub 열기');
    btnGithub.type = 'button';
    btnGithub.addEventListener('click', () => root.gemma.snapRefSync.openUrl(comp.githubUrl));

    const btnModel = el('button', '', '공식 모델 페이지 열기');
    btnModel.type = 'button';
    btnModel.addEventListener('click', () => root.gemma.snapRefSync.openUrl(comp.modelPageUrl));

    const btnWfs = el('button', '', '공식 워크플로우 보기');
    btnWfs.type = 'button';
    btnWfs.addEventListener('click', () => {
      currentTab = 'workflows';
      renderBody();
    });

    linksRow.append(btnCheck, btnChanges, btnGithub, btnModel, btnWfs);
    card.append(linksRow);

    if (expandedChangelog[compKey]) {
      const logBox = el('div', 'sr-uc-changelog');
      const commits = Array.isArray(comp?.commits) ? comp.commits : [];
      if (!commits.length) {
        logBox.append(el('small', '', '표시할 커밋 이력이 없습니다. [업데이트 확인]을 눌러 주세요.'));
      } else {
        for (const c of commits) {
          logBox.append(el('div', 'sr-uc-commit', `${c.short} · ${fmtDate(c.date)} · ${c.message}`));
        }
      }
      if (comp?.classification?.reason) {
        logBox.append(el('small', 'sr-uc-note', `분류 사유: ${comp.classification.reason}`));
      }
      card.append(logBox);
    }

    const opsRow = el('div', 'sr-uc-ops');
    const mutationBusy = Boolean(latestStatus?.mutationInProgress);
    const canPrepare = Boolean(comp?.latestUpstreamRevision) && !busyAction && !mutationBusy;
    const btnPrepare = el('button', '', busyAction === `prepare:${compKey}` ? '준비 및 검증 중…' : '업데이트 준비 및 검증');
    btnPrepare.type = 'button';
    btnPrepare.disabled = !canPrepare;
    btnPrepare.addEventListener('click', async () => {
      busyAction = `prepare:${compKey}`;
      renderBody();
      try {
        const res = await root.gemma.snapRefSync.prepare({ component: compKey, targetRevision: comp.latestUpstreamRevision });
        latestStatus = res?.status || await root.gemma.snapRefSync.status();
        toast(res?.ok ? `${comp.label} 후보 검증 완료 (${res.prepared?.classification?.type || ''})` : `후보 검증 실패: ${res?.error || '오류'}`);
      } catch (err) {
        toast(`준비 실패: ${err?.message || err}`);
      } finally {
        busyAction = '';
        updateHeaderBadge(latestStatus);
        renderBody();
      }
    });

    const preparedOk = Boolean(comp?.prepared?.fastTrackReady);
    const btnApply = el('button', 'is-primary', busyAction === `apply:${compKey}` ? '적용 및 확인 중…' : '검증 완료 패치 적용');
    btnApply.type = 'button';
    btnApply.disabled = !preparedOk || Boolean(busyAction) || mutationBusy;
    btnApply.addEventListener('click', async () => {
      busyAction = `apply:${compKey}`;
      renderBody();
      try {
        const hints = typeof root.getCreatorSnapRefRuntimeHints === 'function' ? root.getCreatorSnapRefRuntimeHints() : null;
        const adapterName = compKey === 'anima'
          ? (hints?.animaAdapter || root.creatorLastFeatureStatus?.snapRefV3Adapter || latestStatus?.anima?.versionMatrix?.weightFilename || '')
          : '';
        const res = await root.gemma.snapRefSync.apply({ component: compKey, confirmApply: true, adapterName });
        latestStatus = res?.status || await root.gemma.snapRefSync.status();
        if (res?.ok) {
          toast(res.deferredObjectInfoCheck
            ? `${comp.label} 패치 적용 완료 (ComfyUI 중지 상태로 /object_info 검증은 다음 실행 시 수행)`
            : `${comp.label} 패치 적용 및 /object_info 검증 완료`);
        } else {
          toast(`적용 실패${res?.rolledBack ? ' (이전 안정 버전으로 자동 복구됨)' : ''}: ${res?.error || '오류'}`);
        }
      } catch (err) {
        toast(`적용 실패: ${err?.message || err}`);
      } finally {
        busyAction = '';
        updateHeaderBadge(latestStatus);
        renderBody();
      }
    });

    const backups = Array.isArray(comp?.backups) ? comp.backups : [];
    const backupSelect = el('select', 'sr-uc-backup-select');
    backupSelect.setAttribute('aria-label', `${comp?.label || compKey} 복구 백업 선택`);
    if (!backups.length) {
      const opt = el('option', '', '복구 백업 없음');
      opt.value = '';
      backupSelect.append(opt);
    } else {
      for (const b of backups) {
        const opt = el('option', '', `${b.shortRevision || 'backup'} · ${fmtDate(b.createdAt)}`);
        opt.value = b.id;
        backupSelect.append(opt);
      }
    }

    const btnRollback = el('button', '', busyAction === `rollback:${compKey}` ? '복구 중…' : '이전 안정 버전 복구');
    btnRollback.type = 'button';
    btnRollback.disabled = !backups.length || Boolean(busyAction);
    btnRollback.addEventListener('click', async () => {
      const backupId = backupSelect.value || backups[0]?.id || '';
      if (!backupId) return;
      busyAction = `rollback:${compKey}`;
      renderBody();
      try {
        const res = await root.gemma.snapRefSync.rollback({ component: compKey, backupId });
        latestStatus = res?.status || await root.gemma.snapRefSync.status();
        toast(res?.ok
          ? (res.deferredObjectInfoCheck
            ? `${comp.label} 복구 완료 (${res.restoredRevision?.slice(0, 8) || ''} · ComfyUI 다음 실행 시 /object_info 확인)`
            : `${comp.label} 복구 완료 (${res.restoredRevision?.slice(0, 8) || ''})`)
          : `복구 실패: ${res?.error || '오류'}`);
      } catch (err) {
        toast(`복구 실패: ${err?.message || err}`);
      } finally {
        busyAction = '';
        updateHeaderBadge(latestStatus);
        renderBody();
      }
    });

    opsRow.append(btnPrepare, btnApply, backupSelect, btnRollback);
    card.append(opsRow);

    if (comp?.prepared) {
      const v = comp.prepared.verification || {};
      const stageLabel = s => (s === 'passed' ? '통과' : (s === 'skipped' ? '건너뜀' : (s === 'failed' ? '실패' : '미검증')));
      card.append(el('small', 'sr-uc-note', `준비된 후보: ${String(comp.prepared.targetRevision).slice(0, 8)} · 등급 ${comp.prepared.classification?.type || '—'} · 변경 파일 ${comp.prepared.changedFiles?.length || 0}개 · Fast Track ${comp.prepared.fastTrackReady ? '가능' : '차단'}`));
      card.append(el('small', 'sr-uc-note', `검증 단계 — 구문: ${stageLabel(v.syntax?.status)} · 노드 호환: ${stageLabel(v.nodeCompatibility?.status)} · 공식 테스트: ${stageLabel(v.officialTests?.status)} · 격리 실생성: ${stageLabel(v.isolatedGeneration?.status)}`));
    }
    return card;
  }

  function renderStatusTab(container) {
    const topBar = el('div', 'sr-uc-toolbar');
    const lastCheck = latestStatus?.lastCheck;
    const statusText = !lastCheck
      ? '아직 공식 저장소를 확인하지 않았습니다.'
      : lastCheck.checkStatus === 'ok'
        ? `마지막 확인: ${fmtDate(lastCheck.checkedAt)} · 공식 HEAD ${String(lastCheck.repoHeadRevision || '').slice(0, 8)}`
        : `조회 실패 (${lastCheck.checkStatus}): ${lastCheck.error || '네트워크 또는 API 오류'} · 기존 로컬 상태만 표시 중`;
    const banner = el('div', `sr-uc-banner${lastCheck && lastCheck.checkStatus !== 'ok' ? ' is-error' : ''}`, statusText);

    const intervalLabel = el('label', 'sr-uc-interval');
    intervalLabel.append(el('span', '', '자동 확인 주기 (읽기 전용)'));
    const select = el('select');
    for (const [val, text] of [['6', '6시간마다 (기본)'], ['12', '12시간마다'], ['24', '24시간마다'], ['0', '수동 확인만']]) {
      const opt = el('option', '', text);
      opt.value = val;
      select.append(opt);
    }
    root.gemma?.getSettings?.().then(s => {
      if (s && s.snapRefCheckIntervalHours != null) select.value = String(s.snapRefCheckIntervalHours);
    }).catch(() => {});
    select.addEventListener('change', async () => {
      const hours = Number(select.value);
      await root.gemma?.saveSettings?.({ snapRefAutoCheckEnabled: hours > 0, snapRefCheckIntervalHours: hours });
      toast(hours > 0 ? `SnapRef 자동 확인 주기를 ${hours}시간으로 저장했습니다 (적용은 수동 승인).` : 'SnapRef 자동 확인을 수동 모드로 전환했습니다.');
    });
    intervalLabel.append(select);

    const checkAllBtn = el('button', 'is-primary', busyAction === 'check' ? '확인 중…' : '지금 전체 확인');
    checkAllBtn.type = 'button';
    checkAllBtn.disabled = Boolean(busyAction);
    checkAllBtn.addEventListener('click', () => refreshData(true));

    topBar.append(banner, intervalLabel, checkAllBtn);
    container.append(topBar);

    const cards = el('div', 'sr-uc-cards');
    cards.append(
      renderComponentCard('anima', latestStatus?.anima),
      renderComponentCard('moss', latestStatus?.moss)
    );
    container.append(cards);
  }

  function applyWorkflowPatchToForm(workflowId) {
    if (!root.SnapRefWorkflows?.mapWorkflowToFormPatch) return;
    const listedWf = (workflowsPayload?.workflows || []).find(item => item.id === workflowId);
    if (listedWf && (listedWf.effectiveSupportStatus === 'UNVERIFIED' || !listedWf.presetPatch)) {
      toast(`미검증(UNVERIFIED) 또는 변경된 공식 워크플로우(${listedWf.filename})는 호환성 검증 완료 전까지 설정을 불러올 수 없습니다.`);
      return;
    }
    const patch = root.SnapRefWorkflows.mapWorkflowToFormPatch(workflowId, {
      installedMossModels: latestStatus?.moss?.installedCheckpoints || []
    });
    if (!patch.ok) {
      toast(patch.error || '워크플로우 설정을 불러오지 못했습니다.');
      return;
    }
    if (patch.component === 'anima') {
      const f = patch.fields;
      const setVal = (id, v) => { const n = $(id); if (n) n.value = String(v); };
      const modeEl = $('creatorAnimaMode');
      if (modeEl) modeEl.value = 'text';
      const legacyEl = $('creatorAnimaSnapRefLegacy');
      if (legacyEl) legacyEl.checked = false;
      const useChk = $('creatorAnimaUseSnapRef');
      if (useChk) useChk.checked = true;
      setVal('creatorAnimaSampler', f.sampler);
      setVal('creatorAnimaScheduler', f.scheduler);
      setVal('creatorAnimaSteps', f.steps);
      setVal('creatorAnimaCfg', f.cfg);
      setVal('creatorAnimaSnapRefMode', f.snapRefMode);
      setVal('creatorAnimaSnapRefFidelity', f.snapRefFidelity);
      const fidRange = $('creatorAnimaSnapRefFidelityRange');
      if (fidRange) fidRange.value = String(f.snapRefFidelity);
      const duoChk = $('creatorAnimaSnapRefTwoCharacters');
      if (duoChk) duoChk.checked = Boolean(f.snapRefTwoCharacters && f.snapRefMode !== 'style');
      if (typeof root.applyCreatorOfficialSnapRefPresetState === 'function') {
        root.applyCreatorOfficialSnapRefPresetState({
          component: 'anima',
          officialPresetUsed: true,
          workflowId: patch.workflowId
        });
      } else if (root.state) {
        root.state.creatorSnapRefOfficialPresetUsed = true;
        root.state.creatorSnapRefWorkflowId = patch.workflowId;
      }
      if (typeof root.setCreatorTab === 'function') root.setCreatorTab('anima');
      if (typeof root.renderCreatorFeatureTests === 'function') root.renderCreatorFeatureTests();
      if (typeof root.saveCreatorForm === 'function') root.saveCreatorForm();
      toast(patch.notice);
      return;
    }
    const f = patch.fields;
    const setVal = (id, v) => { const n = $(id); if (n) n.value = String(v); };
    const mossModeEl = $('creatorMossMode');
    if (mossModeEl) mossModeEl.value = 'text';
    const useMoss = $('creatorMossUseSnapRef');
    if (useMoss) useMoss.checked = true;
    setVal('creatorMossSampler', f.sampler);
    setVal('creatorMossScheduler', f.scheduler);
    setVal('creatorMossSteps', f.steps);
    setVal('creatorMossCfg', f.cfg);
    setVal('creatorMossSize', f.size);
    const slg = $('creatorMossSlg');
    if (slg) slg.checked = Boolean(f.slg);
    setVal('creatorMossSnapRefStrength', f.snapRefStrength);
    setVal('creatorMossSnapRefFidelity', f.snapRefFidelity);
    setVal('creatorMossSnapRefBackground', f.snapRefBackground);
    if (typeof root.applyCreatorOfficialSnapRefPresetState === 'function') {
      root.applyCreatorOfficialSnapRefPresetState({
        component: 'moss',
        officialPresetUsed: patch.checkpointAvailable,
        workflowId: patch.workflowId
      });
    } else if (root.state) {
      root.state.creatorSnapRefOfficialPresetUsed = patch.checkpointAvailable;
      root.state.creatorSnapRefWorkflowId = patch.workflowId;
    }
    if (typeof root.setCreatorTab === 'function') root.setCreatorTab('moss');
    if (typeof root.renderCreatorMossFeatureTests === 'function') root.renderCreatorMossFeatureTests();
    if (typeof root.saveCreatorForm === 'function') root.saveCreatorForm();
    toast(patch.notice);
  }

  function renderWorkflowsTab(container) {
    const list = workflowsPayload?.workflows || root.SnapRefWorkflows?.listWorkflows?.({}) || [];
    container.append(el('p', 'sr-uc-note', `공식 JSON은 참조 데이터로만 사용되며 외부 노드·스크립트를 자동 설치하지 않습니다. (마지막 검증: ${workflowsPayload?.lastVerifiedDate || '2026-12-14'})`));
    const wrap = el('div', 'sr-uc-wf-list');
    for (const wf of list) {
      const row = el('div', 'sr-uc-wf-item');
      const head = el('div', 'sr-uc-wf-head');
      const status = wf.effectiveSupportStatus || wf.supportStatus || 'UNVERIFIED';
      const statusCls = status === 'FULL' ? 'is-ok' : (status === 'PARTIAL' ? 'is-warn' : 'is-err');
      const changeTag = wf.changeState === 'new' ? ' · 신규' : (wf.changeState === 'modified' ? ' · 변경됨' : '');
      head.append(
        el('strong', '', `${wf.component.toUpperCase()} · ${wf.filename}${changeTag}`),
        el('span', `sr-uc-pill ${statusCls}`, status)
      );
      row.append(head);
      row.append(el('div', 'sr-uc-wf-desc', `${wf.category} — ${wf.description}`));
      row.append(el('small', 'sr-uc-note', `${wf.modelVersion} · 노드 ${wf.nodeClass} -> GemmaStudio ${wf.gemmaNodeClass} · 검증 ${wf.lastVerifiedDate}`));
      row.append(el('small', 'sr-uc-note', wf.effectiveSupportReason || wf.parityNote));
      const btns = el('div', 'sr-uc-actions');
      const openBtn = el('button', '', '공식 소스 링크');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => root.gemma.snapRefSync.openUrl(wf.sourceUrl));
      const applyBtn = el('button', 'is-primary', status === 'UNVERIFIED' ? '호환성 검증 대기' : '권장 설정 불러오기');
      applyBtn.type = 'button';
      applyBtn.disabled = status === 'UNVERIFIED' || !wf.presetPatch;
      applyBtn.addEventListener('click', () => applyWorkflowPatchToForm(wf.id));
      btns.append(openBtn, applyBtn);
      row.append(btns);
      wrap.append(row);
    }
    container.append(wrap);
  }

  function renderPresetsTab(container) {
    const presets = presetsPayload?.presets || root.SnapRefWorkflows?.OFFICIAL_REFERENCE_PRESETS || {};
    const avail = presetsPayload?.availability || {};
    const cards = el('div', 'sr-uc-cards');

    // Anima Official Preset
    const a = presets.animaOfficial;
    if (a) {
      const card = el('section', 'sr-uc-card');
      card.append(
        el('h4', '', a.title),
        kvRow('공식 체크포인트', `${a.checkpointLabel} (${a.checkpoint})`),
        kvRow('샘플링 기본값', `${a.steps}스텝 · CFG ${a.cfg} · ${a.sampler} · ${a.scheduler}`),
        kvRow('SnapRef 강도 / 유지도', `Strength ${a.strength} (고급 로그 ${a.strengthAdvancedLog}) · Fidelity ${a.fidelity}`),
        el('p', 'sr-uc-note', a.turboNotice)
      );
      const guideList = el('ul', 'sr-uc-guides');
      for (const text of Object.values(a.modeGuides || {})) {
        guideList.append(el('li', '', text));
      }
      card.append(guideList);
      const btn = el('button', 'is-primary', 'Anima 공식 레퍼런스 불러오기');
      btn.type = 'button';
      btn.addEventListener('click', () => applyWorkflowPatchToForm('snapref_v3_simple'));
      card.append(btn);
      cards.append(card);
    }

    // MOSS Official Preset
    const m = presets.mossOfficial;
    if (m) {
      const mAvail = avail.mossOfficial || { available: false, message: m.fallbackNotice };
      const card = el('section', 'sr-uc-card');
      card.append(
        el('h4', '', m.title),
        kvRow('공식 체크포인트', `${m.checkpointLabel} (${m.checkpoint})`, mAvail.available ? 'is-ok' : 'is-warn'),
        kvRow('설치 상태', mAvail.available ? '설치됨 (공식 BF16 사용 가능)' : `미설치 (${mAvail.fallbackCheckpoint || 'INT8'} 대체 구분)`, mAvail.available ? 'is-ok' : 'is-warn'),
        kvRow('샘플링 기본값', `${m.steps}스텝 · CFG ${m.cfg} · ${m.sampler} · ${m.scheduler} · ${m.size} · SLG ${m.slg}`),
        kvRow('SnapRef 강도 / 유지도', `Strength ${m.strength} · Fidelity ${m.fidelity} · 배경 ${m.background}`),
        el('p', 'sr-uc-note', mAvail.message || m.fallbackNotice)
      );
      const btn = el('button', 'is-primary', mAvail.available ? 'MOSS 공식 Base BF16 불러오기' : 'MOSS 공식 샘플링 설정 불러오기 (기존 모델 유지)');
      btn.type = 'button';
      btn.addEventListener('click', () => applyWorkflowPatchToForm('snapref_moss_advanced'));
      card.append(btn);
      cards.append(card);
    }

    container.append(cards);
  }

  function renderBody() {
    const modal = $('snapRefUpdateCenterModal');
    const body = $('snapRefUpdateCenterBody');
    if (!modal || !body) return;
    modal.querySelectorAll('[data-sruc-tab]').forEach(btn => {
      const active = btn.dataset.srucTab === currentTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    body.textContent = '';
    if (currentTab === 'workflows') renderWorkflowsTab(body);
    else if (currentTab === 'presets') renderPresetsTab(body);
    else renderStatusTab(body);
  }

  function open(tab = 'status') {
    const modal = $('snapRefUpdateCenterModal');
    if (!modal) return;
    currentTab = tab;
    if (!modal.open) modal.showModal();
    renderBody();
    refreshData(false);
  }

  function close() {
    const modal = $('snapRefUpdateCenterModal');
    if (modal?.open) modal.close();
  }

  function bind() {
    $('creatorSnapRefSyncButton')?.addEventListener('click', () => open('status'));
    $('creatorAnimaOpenUpdateCenter')?.addEventListener('click', () => open('status'));
    $('creatorMossOpenUpdateCenter')?.addEventListener('click', () => open('status'));
    $('snapRefUpdateCenterClose')?.addEventListener('click', close);
    const modal = $('snapRefUpdateCenterModal');
    if (modal) {
      modal.querySelectorAll('[data-sruc-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          currentTab = btn.dataset.srucTab || 'status';
          renderBody();
        });
      });
      modal.addEventListener('click', event => {
        if (event.target === modal) close();
      });
    }
    if (root.gemma?.onSnapRefSyncStatus) {
      root.gemma.onSnapRefSyncStatus(status => {
        latestStatus = status;
        updateHeaderBadge(status);
        if (modal?.open) renderBody();
      });
    }
    if (root.gemma?.snapRefSync?.status) {
      root.gemma.snapRefSync.status().then(status => {
        latestStatus = status;
        updateHeaderBadge(status);
      }).catch(() => {});
    }
  }

  const api = { open, close, refreshData, applyWorkflowPatchToForm };
  root.SnapRefUpdateCenter = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true });
    else bind();
  }
})(typeof window !== 'undefined' ? window : globalThis);
