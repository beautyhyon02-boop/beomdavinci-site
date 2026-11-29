import { state } from './admin-common.js';
import { previewClasses } from './logic.js';

// [반 관리]에서 저장하지 않고 고치던 값 모으기: { [반 id]: {칸 이름: 값} }
function readDrafts() {
  const drafts = {};
  document.querySelectorAll('.class-card[data-id]').forEach(card => {
    const els = card.querySelector('[data-form]').elements;
    const d = {};
    for (const name of ['day', 'time', 'type', 'title', 'subtitle', 'curriculum', 'capacity', 'enrolled', 'sort_order']) d[name] = els[name].value;
    d.is_visible = els.is_visible.checked;
    drafts[card.dataset.id] = d;
  });
  return drafts;
}

let overlay = null;

function closePreview() {
  if (!overlay) return;
  overlay.remove();
  overlay = null;
  document.body.style.overflow = '';
  if (history.state?.preview) history.replaceState(null, '');
  document.getElementById('previewBtn')?.focus();
}

export function openPreview() {
  if (overlay) return;
  // 반 카드가 화면에 있을 때만 고치던 값을 쓰고, 다른 탭에서는 저장된 홈페이지를 그대로 보여 준다
  const hasForms = !!document.querySelector('.class-card[data-id]');
  const list = hasForms ? previewClasses(state.classes, readDrafts()) : null;
  const dirty = hasForms && JSON.stringify(list) !== JSON.stringify(previewClasses(state.classes, {}));

  overlay = document.createElement('div');
  overlay.className = 'pv';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', '홈페이지 미리보기');
  overlay.innerHTML = `
    <div class="pv-bar">
      <button class="btn" type="button" data-pv="close">← 관리자 화면으로</button>
      <div class="pv-tools">
        <button class="tab active" type="button" data-pv="phone" aria-pressed="true">휴대폰</button>
        <button class="tab" type="button" data-pv="pc" aria-pressed="false">PC</button>
        <a class="btn-ghost" href="/" target="_blank" rel="noopener">실제 홈페이지 열기</a>
      </div>
    </div>
    <p class="pv-note">${dirty
      ? '<strong>아직 저장하지 않은 내용이 들어 있어요.</strong> 돌아가서 [반 정보 저장]을 눌러야 실제 홈페이지에 나와요.'
      : '지금 실제 홈페이지에 나오는 내용이에요.'}</p>
    <div class="pv-stage phone"><iframe title="홈페이지 미리보기" src="/?preview=1"></iframe></div>`;
  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';
  history.pushState({ preview: true }, ''); // 휴대폰 [뒤로]가 관리자 화면을 떠나지 않고 미리보기만 닫게

  const frame = overlay.querySelector('iframe');
  const onMessage = e => {
    if (!frame.isConnected) { window.removeEventListener('message', onMessage); return; }
    if (e.origin !== location.origin || e.source !== frame.contentWindow || e.data !== 'preview-ready') return;
    frame.contentWindow.postMessage({ type: 'preview-classes', classes: list }, location.origin);
  };
  window.addEventListener('message', onMessage);

  overlay.addEventListener('click', e => {
    const btn = e.target.closest('[data-pv]');
    if (!btn) return;
    if (btn.dataset.pv === 'close') { closePreview(); return; }
    overlay.querySelector('.pv-stage').className = `pv-stage ${btn.dataset.pv}`;
    overlay.querySelectorAll('.tab').forEach(b => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-pressed', String(b === btn));
    });
  });
  overlay.querySelector('[data-pv=close]').focus();
}

window.addEventListener('popstate', closePreview);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closePreview(); });
