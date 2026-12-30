'use strict';

// 增强按钮普通组件（构建期由客户端运行时内联）。
// 依赖通过工厂显式注入；所有文案、ARIA、类名、状态优先级与行为不变。
function createEnhanceButton(deps) {
  const d = deps && typeof deps === 'object' ? deps : {};
  const rpcMethods = d.rpcMethods && typeof d.rpcMethods === 'object' ? d.rpcMethods : {};
  const React = d.React;
  const makeT = d.makeT;
  const dshEnhId = d.dshEnhId;
  const subscribe = d.subscribe;
  const storeFor = d.storeFor;
  const notify = d.notify;
  const releaseStoreIfIdle = d.releaseStoreIfIdle;
  const clearMemoryChain = d.clearMemoryChain;  // F05-1：记忆链清空（同时清带外副本）
  const setLastDraft = d.setLastDraft;
  const subscribeConfig = d.subscribeConfig;
  const setActiveSession = d.setActiveSession;
  const getActiveSession = d.getActiveSession;
  const safeSetDraft = d.safeSetDraft;
  const clearResultStore = d.clearResultStore;
  const clearSeen = d.clearSeen;
  const guardPasses = d.guardPasses;
  const saveConfig = d.saveConfig;
  const configState = d.configState;
  const enhance = d.enhance;
  const cancelEnhance = d.cancelEnhance;
  const undo = d.undo;
  const modeShortLabel = d.modeShortLabel;
  const timerSvc = d.timerSvc;
  const host = d.host;

  // 迁移可测性：保持旧 chunk 的顶层返回值形态，供现有行为测试按真实源码求值。
  function createEnhanceButtonFromLegacy(sourceDeps) {
    return createEnhanceButton(sourceDeps);
  }

function EnhanceButton(props) {
  const t = makeT(props);
  const useSessionHook = typeof props.useSession === 'function' ? props.useSession : null;
  const useInputHook = typeof props.useInput === 'function' ? props.useInput : null;
  const sessionSnap = useSessionHook ? useSessionHook((s) => s) : null;
  const inputSnap = useInputHook ? useInputHook((s) => s) : null;
  const sessionId = (sessionSnap && sessionSnap.sessionId) || (props.session && props.session.sessionId) || props.sessionId;
  const input = inputSnap || props.input || {};
  const draft = typeof input.draft === 'string' ? input.draft : '';
  const inputActions = props.inputActions;

  const inputActionsRef = React.useRef(inputActions);
  inputActionsRef.current = inputActions;
  const [, setVersion] = React.useState(0);
  const draftRef = React.useState({ current: draft })[0];
  draftRef.current = draft;

  React.useEffect(() => { setLastDraft(draft); }, [draft]);
  React.useEffect(() => subscribe(sessionId, () => setVersion((v) => v + 1)), [sessionId]);

  const [, setCfg] = React.useState(0);
  React.useEffect(() => subscribeConfig(() => setCfg((v) => v + 1)), []);
  React.useEffect(() => {
    setActiveSession(sessionId);
    return () => { if (getActiveSession() === sessionId) setActiveSession(null); };
  }, [sessionId]);

  React.useEffect(() => {
    const s = storeFor(sessionId);
    if (!s || s.phase !== 'result') return;
    if (draft === s.enhanced) { s.applied = true; return; }
    // 切走会话或刷新页面时结果还没写进输入框，回来后补写一次；
    // 已经写入过又变回原文，说明是用户自己改回去的，按消费处理，不再换回。
    if (s.applied !== true && s.backup !== '' && draft === s.backup) {
      safeSetDraft(inputActionsRef.current, s.enhanced);
      s.delivered = true;
      notify(sessionId);
      return;
    }
    // 用户从没见过这份结果：不能让下一轮以它为基础续写
    if (s.memoryRoundPushed && !s.delivered) {
      s.memoryRounds.pop();
      s.memoryRoundPushed = false;
      s.optimized = false;
    }
    s.phase = 'idle';
    s.enhanced = '';
    s.error = null;
    clearResultStore(sessionId);
    notify(sessionId);
  }, [draft, sessionId]);

  const sendSeenRef = React.useRef(false);
  React.useEffect(() => {
    const ph = input && typeof input.phase === 'string' ? input.phase : '';
    if (ph === 'submitting' || ph === 'adjudicating') {
      sendSeenRef.current = true;
    } else if (typeof draft === 'string' && draft.trim() !== '') {
      sendSeenRef.current = false;
    }
    if (typeof draft !== 'string' || draft.trim() !== '') return;
    const s = storeFor(sessionId);
    if (s.optimized === true) {
      s.optimized = false;
      notify(sessionId);
    }
    if (sendSeenRef.current === true) {
      sendSeenRef.current = false;
      // ⚠ F05-1（2026-11-17 · 本轮体检）：**清空必须走 clearMemoryChain**，
      //   否则只清 store 里的数组、带外 memoryCarry 副本仍在 ⇒ 卸载再挂载后记忆链复活。
      if (s.memoryRounds.length > 0 || typeof clearMemoryChain === 'function') {
        if (typeof clearMemoryChain === 'function') clearMemoryChain(sessionId);
        else s.memoryRounds = [];
        notify(sessionId);
      }
      clearSeen(sessionId);
    }
  }, [draft, input && input.phase, sessionId]);

  React.useEffect(() => () => {
    releaseStoreIfIdle(sessionId);
  }, [sessionId]);

  const s = sessionId !== undefined ? storeFor(sessionId) : null;
  const phase = s ? s.phase : 'idle';
  const [prog, setProg] = React.useState(null);
  React.useEffect(() => {
    if (sessionId === undefined) return undefined;
    const st = storeFor(sessionId);
    if (st.phase !== 'enhancing') { setProg(null); return undefined; }
    let disposed = false;
    const seq = st.seq;
    setProg(null);
    if (!timerSvc || typeof timerSvc.interval !== 'function') return undefined;
    const disposer = timerSvc.interval(() => {
      host.call(rpcMethods.ENHANCE_PROGRESS, { sessionId, seq }).then((r) => {
        if (disposed || !r || r.ok !== true) return;
        setProg({
          stage: typeof r.stage === 'string' ? r.stage : '',
          detailKey: typeof r.detailKey === 'string' ? r.detailKey : '',
          detailArgs: r.detailArgs && typeof r.detailArgs === 'object' ? r.detailArgs : null,
          step: typeof r.step === 'number' ? r.step : 0,
          total: typeof r.total === 'number' ? r.total : 0,
          elapsedMs: typeof r.elapsedMs === 'number' ? r.elapsedMs : 0,
          degraded: Array.isArray(r.degraded) ? r.degraded.slice(0, 12) : [],
        });
      }).catch(() => { /* 轮询失败静默降级为默认文案 */ });
    }, 500);
    return () => { disposed = true; disposer(); };
  }, [phase, sessionId, s ? s.seq : 0]);

  // ⚠⚠ PE-17 修复（2026-11-17 · 全功能审查 · 终裁 low，但零成本消除陷阱）：
  //   **条件 return 必须晚于全部 hooks**。原实现 `if (!inputActions || sessionId === undefined)
  //   return null;` 写在 4 个 hooks（useState/useRef/两个 useEffect）之前 —— 同一实例若在
  //   生命周期内出现「先无 sessionId、后补上」，React 会抛
  //   `Rendered more hooks than during the previous render`（16 → 20）。
  //   可达性：官方槽位 `conversation.input.right` 声明为 `scope: "session"` 且宿主在
  //     `renderSlot` 前有 `input === void 0 || sessionId === void 0 ? null :` 守卫
  //     （dsh-client-ui-conversation/lib/client.js:22110 / :22982-22985），renderer 对严格
  //     session 槽 fail-closed 抛 SlotAssemblyError ⇒ **现行宿主不可达**（故定 low，非 high）。
  //   但保留陷阱没有收益：hooks 与依赖它们的派生值一并上移，语义逐字不变。
  // ⚠ hooks 全部就位之后才允许早退（PE-17）。
  if (!inputActions || sessionId === undefined) return null;

  let onClick;
  let disabled = false;
  let title;
  let cls = 'dsh-enh-btn';

  if (phase === 'enhancing') {
    let progText = t('enhancing');
    const st = prog;
    if (st) {
      if (st.stage) {
        if (st.stage === 'llm' && st.step > 0) {
          progText = (st.step > 1 ? t('enhancingModel') : t('enhancing')).replace('{n}', String(st.step));
        } else {
          const key = 'stage' + st.stage.charAt(0).toUpperCase() + st.stage.slice(1);
          const localized = t(key);
          if (localized !== key) progText = localized;
        }
      }
      if (st.detailKey && st.stage !== 'llm') {
        const dkey = 'stageDetail' + st.detailKey.charAt(0).toUpperCase() + st.detailKey.slice(1);
        let tmpl = t(dkey);
        if (tmpl !== dkey) {
          const a = st.detailArgs || {};
          const cur = a.current != null ? a.current : st.step;
          const tot = a.total != null ? a.total : st.total;
          tmpl = tmpl
            .replace('{current}', String(cur != null ? cur : ''))
            .replace('{total}', String(tot != null ? tot : ''))
            .replace('{query}', String(a.query != null ? a.query : ''));
          progText = tmpl;
        }
      }
      if (st.degraded && st.degraded.length > 0) progText = '⚠ ' + progText;
    }
    onClick = () => cancelEnhance(sessionId);
    title = t('titleBusy');
    cls += ' dsh-enh-btn-busy dsh-enh-btn-text';
    return React.createElement('button', {
      type: 'button',
      className: cls,
      onClick,
      title,
      tabIndex: -1,
      'aria-label': t('enhanceButton'),
    },
      React.createElement('span', { className: 'dsh-enh-spin', 'aria-hidden': true }),
      React.createElement('span', { className: 'dsh-enh-status', 'aria-hidden': true },
        React.createElement('span', { className: 'dsh-enh-progress' }, progText),
        React.createElement('span', { className: 'dsh-enh-cancel' }, t('cancel')),
      ),
    );
  }
  if (phase === 'result') {
    onClick = () => undo(sessionId, inputActions);
    if (s && s.truncated === true) title = t('titleTruncated');
    else if (s && s.degraded && s.degraded.length > 0) title = t('degradedPrefix') + t('degradedHint');
    else title = t('titleResult');
    cls += ' dsh-enh-btn-result dsh-enh-btn-text';
  } else {
    const ok = guardPasses(draft, input);
    const empty = draft.trim() === '';
    if (empty) {
      disabled = false;
      onClick = () => { saveConfig({ memory: !configState.value.memory }); };
      title = configState.value.memory ? t('titleMemoryOn') : t('titleMemoryOff');
    } else {
      disabled = !ok;
      onClick = () => {
        if (!guardPasses(draft, input)) return;
        enhance(sessionId, draft, inputActions, draftRef);
      };
      const isContinue = !!s && s.optimized === true;
      title = ok ? (isContinue ? t('titleContinue') : t('titleIdle'))
        : draft.startsWith('/') ? t('titleCommand')
        : t('titleBusyInput');
    }
    cls += ' dsh-enh-btn-text';
  }

  return React.createElement('button', {
    type: 'button',
    className: cls,
    onClick,
    disabled,
    title,
    tabIndex: -1,
    'aria-label': t('enhanceButton'),
  },
    phase === 'result' ? t('result')
      : (s && s.optimized === true)
        ? React.createElement('span', { className: 'dsh-enh-mode' }, t('btnContinue'))
        : React.createElement(React.Fragment, null,
            React.createElement('span', {
              className: 'dsh-enh-icon' + (configState.value.memory === true ? '' : ' dsh-enh-icon-dim'),
              'aria-hidden': true,
            }, '✨'),
            React.createElement('span', { className: 'dsh-enh-mode' }, modeShortLabel(t, configState.value.mode)),
          ),
  );
}

  return EnhanceButton;
}

module.exports = { createEnhanceButton };
