export function circuitResultModel(data) {
  const sub = data.submission ?? data;
  const {passedCount:passed, totalCount:total, unit = '组'} = sub;
  const complete = total > 0 && passed === total && sub.completed !== false;
  const reward = data.coinReward;
  return {
    score: total > 0 ? Math.round(passed / total * 100) : 0,
    groups: `${passed} / ${total} ${unit}`,
    compact: Number.isInteger(sub.componentCount) && sub.componentCount === sub.minimalComponentCount,
    status: complete ? '推演告成' : '推演未竟',
    reward: !complete ? '全部通过可获铜钱奖励' : reward?.amount
      ? `${reward.awarded ? '获得' : '已领取'} ${reward.amount} 铜钱` : '全部通过',
    comment: complete ? '诸路皆通，器成于思。' : '循迹再试，细察每一处通断。',
    failure: !complete && sub.firstFailure,
    complete,
  };
}

export function showCircuitResult({data, title, onReturn, returnLabel = '返回房间',
  signal, onDismiss, doc = document}) {
  if (signal?.aborted) return;
  const model = circuitResultModel(data);
  const dialog = doc.createElement('dialog');
  dialog.className = 'circuit-settlement';
  dialog.setAttribute('aria-label', title + ' · ' + model.status);
  dialog.dataset.outcome = model.complete ? 'complete' : 'partial';
  function add(parent, tag, name, text) {
    const element = doc.createElement(tag);
    element.className = 'settlement-' + name;
    if (text != null) element.textContent = text;
    parent.append(element);
    return element;
  }
  const sheet = add(dialog, 'section', 'sheet');
  const info = add(sheet, 'div', 'info');
  add(info, 'p', 'title', title);
  add(info, 'h2', 'status', model.status);
  const score = add(info, 'div', 'score', model.score);
  add(score, 'span', 'percent', '%');
  const groups = add(info, 'p', 'groups', '通过 ' + model.groups);
  if (model.compact) add(groups, 'span', 'seal', '精简');
  add(info, 'p', 'reward', model.reward);
  if (model.failure) {
    const f = model.failure;
    add(info, 'p', 'failure', `首个未通过 · 第 ${f.groupNumber ?? f.stepNumber} ${f.kind === 'step' ? '步' : '组'}`);
    const describe = values => Object.entries(values || {}).map(([k,v]) => k + '=' + v).join('，');
    add(info, 'p', 'detail', `输入 ${describe(f.inputs)} · 期望 ${describe(f.expectedOutputs)} · 实际 ${describe(f.actualOutputs) || '无法稳定'}`);
  }
  add(sheet, 'p', 'comment', model.comment);
  add(sheet, 'p', 'hint', `点击任意处${returnLabel}`);
  function dismiss() {
    if (!dialog.open) return;
    signal?.removeEventListener('abort', dismiss);
    onDismiss?.();
    dialog.close();
    dialog.remove();
  }
  const stay = add(sheet, 'button', 'return', '留在本关');
  stay.type = 'button';
  stay.addEventListener('click', event => {
    event.stopPropagation();
    dismiss();
  });
  dialog.addEventListener('click', () => {
    if (!dialog.open) return;
    dismiss();
    onReturn?.();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
    }
  });
  doc.body.append(dialog);
  dialog.showModal();
  signal?.addEventListener('abort', dismiss, {once:true});
  return dialog;
}
