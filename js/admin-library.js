import { sb, toast, fail, state, saveCourseGuide } from './admin-common.js';
import { escapeHtml } from './logic.js';

const KINDS = [['now', '이번 시간 멘트'], ['next', '다음 시간 예고'], ['prep', '준비물']];
const lib = { courseId: null, open: new Set() };
const bound = new WeakSet();

export async function renderLibraryTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const [crs, cls, blk] = await Promise.all([
    sb.from('courses').select('*').order('name'),
    sb.from('classes').select('id, course_id, total_steps'),
    sb.from('notice_blocks').select('*').order('sort_order').order('id')
  ]);
  const err = crs.error || cls.error || blk.error;
  if (err) { fail(err, '공지 저장소를 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  const courses = crs.data;
  if (!courses.some(c => c.id === lib.courseId)) lib.courseId = courses[0]?.id ?? null;
  let snippets = [];
  let guides = [];
  if (lib.courseId) {
    const [sn, gd] = await Promise.all([
      sb.from('course_snippets').select('*').eq('course_id', lib.courseId).order('step').order('created_at'),
      sb.from('course_guides').select('*')
    ]);
    if (sn.error || gd.error) { fail(sn.error || gd.error, '멘트를 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
    snippets = sn.data;
    state.guides = gd.data;
    guides = gd.data.filter(g => g.course_id === lib.courseId);
  }
  const linked = cls.data.filter(c => c.course_id === lib.courseId).map(c => c.total_steps);
  const maxStep = Math.max(9, ...linked, ...snippets.map(s => s.step), ...guides.map(g => g.step));
  const current = courses.find(c => c.id === lib.courseId);

  panel.innerHTML = `
    <div class="toolbar"><h2>공지 저장소</h2></div>
    <div class="card">
      <div class="grid2">
        <div class="field"><label for="lib-course">과정(책)</label>
          <select id="lib-course">${courses.map(c => `<option value="${c.id}" ${c.id === lib.courseId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('') || '<option value="">과정이 없어요</option>'}</select>
        </div>
        <div class="field"><label for="lib-new-course">새 과정 이름</label><input id="lib-new-course" maxlength="80" placeholder="예: 도서관 수와 독서량" /></div>
      </div>
      <div class="actions"><button class="btn-ghost" type="button" data-lib="course-add">새 과정 추가</button></div>
      ${current ? `
      <div class="field"><label for="lib-course-name">이 과정 이름 바꾸기</label><input id="lib-course-name" maxlength="80" value="${escapeHtml(current.name)}" /></div>
      <div class="actions">
        <button class="btn-ghost" type="button" data-lib="course-rename">이름 저장</button>
        <button class="btn-danger" type="button" data-lib="course-delete">이 과정 삭제</button>
      </div>` : ''}
    </div>

    ${current ? `<div class="toolbar"><h2>${escapeHtml(current.name)} · 차시별 안내와 멘트</h2></div>
    <p class="hint">"홈페이지 차시 안내"는 이 과정을 쓰는 반 모두의 학부모님께 보여요. 미리 다 써 두어도 반 진도가 그 차시에 닿아야 보여요.</p>
    ${Array.from({ length: maxStep }, (_, i) => stepBoxHtml(i + 1, snippets.filter(s => s.step === i + 1), guides.find(g => g.step === i + 1))).join('')}` : ''}

    <div class="toolbar"><h2>수업료 공지 문구</h2></div>
    <p class="hint">[공지 만들기]의 수업료 공지 칸에서 고르는 문구예요. 금액·계좌가 바뀌면 여기서 고쳐요. 여러 개 저장해 두고 반마다 고를 수 있어요.</p>
    <div class="list">${blk.data.filter(b => b.is_fee).map(blockHtml).join('')}</div>
    ${newBlockHtml(true)}

    <div class="toolbar"><h2>그 밖의 안내문</h2></div>
    <p class="hint">공지 끝에 넣거나 뺄 문구예요(보강·방학 안내 등).</p>
    <div class="list">${blk.data.filter(b => !b.is_fee).map(blockHtml).join('')}</div>
    ${newBlockHtml(false)}`;

  if (!bound.has(panel)) {
    bound.add(panel);
    panel.addEventListener('change', e => {
      if (e.target.id === 'lib-course') { lib.courseId = Number(e.target.value); lib.open.clear(); renderLibraryTab(panel); }
    });
    panel.addEventListener('toggle', e => {
      const d = e.target.closest('details[data-step]');
      if (!d) return;
      const s = Number(d.dataset.step);
      if (d.open) lib.open.add(s); else lib.open.delete(s);
    }, true);
    panel.addEventListener('click', e => onLibClick(e, panel));
  }
}

function stepBoxHtml(step, items, guide) {
  return `
  <details class="step-box" data-step="${step}" ${lib.open.has(step) ? 'open' : ''}>
    <summary>${step}차시 <span class="meta">· 홈페이지 안내 ${guide ? '있음' : '없음'} · 멘트 ${items.length}개</span></summary>
    <div class="kind-title">홈페이지 차시 안내</div>
    <div class="snip">
      <div class="field" style="margin-top:0"><textarea id="guide-${step}" aria-label="${step}차시 홈페이지 안내" placeholder="이번 차시에 배운 내용을 학부모님께 알리는 글">${escapeHtml(guide?.body ?? '')}</textarea></div>
      <div class="actions" style="margin-top:8px"><button class="btn" type="button" data-lib="guide-save" data-step="${step}">안내 저장</button></div>
    </div>
    ${KINDS.map(([kind, label]) => `
      <div class="kind-title">${label}</div>
      ${items.filter(s => s.kind === kind).map(s => `
        <div class="snip" data-snip="${s.id}">
          <div class="field" style="margin-top:0"><textarea aria-label="${label}">${escapeHtml(s.body)}</textarea></div>
          <div class="actions" style="margin-top:8px">
            <button class="btn-ghost" type="button" data-lib="snip-save">고친 내용 저장</button>
            <button class="btn-danger" type="button" data-lib="snip-del">삭제</button>
          </div>
        </div>`).join('')}
      <div class="snip">
        <div class="field" style="margin-top:0"><textarea id="new-${step}-${kind}" placeholder="새 ${label}" aria-label="새 ${label}"></textarea></div>
        <div class="actions" style="margin-top:8px"><button class="btn" type="button" data-lib="snip-add" data-step="${step}" data-kind="${kind}">추가</button></div>
      </div>`).join('')}
  </details>`;
}

function newBlockHtml(fee) {
  const k = fee ? 'fee' : 'etc';
  return `
    <div class="card" style="margin-top:14px">
      <h3 style="font-weight:800">${fee ? '새 수업료 공지 문구' : '새 안내문'}</h3>
      <div class="field"><label for="blk-new-title-${k}">제목</label><input id="blk-new-title-${k}" maxlength="40" placeholder="${fee ? '예: 수업료 안내' : '예: 보강 안내'}" /></div>
      <div class="field"><label for="blk-new-body-${k}">문구</label><textarea id="blk-new-body-${k}" maxlength="1000" placeholder="${fee ? '▪️수업료 안내: …' : '▪️보강 안내: …'}"></textarea></div>
      <div class="actions"><button class="btn" type="button" data-lib="block-add" data-fee="${fee ? '1' : '0'}">${fee ? '수업료 문구 추가' : '안내문 추가'}</button></div>
    </div>`;
}

function blockHtml(b) {
  return `
  <div class="card" data-block="${b.id}">
    <div class="grid2">
      <div class="field" style="margin-top:0"><label>제목</label><input name="title" maxlength="40" value="${escapeHtml(b.title)}" /></div>
      <div class="field" style="margin-top:0"><label>순서 (작을수록 위)</label><input name="sort_order" inputmode="numeric" value="${b.sort_order}" /></div>
    </div>
    <div class="field"><label>문구</label><textarea name="body" maxlength="1000">${escapeHtml(b.body)}</textarea></div>
    <label class="check"><input type="checkbox" name="is_fee" ${b.is_fee ? 'checked' : ''} /> 수업료 공지 문구로 쓰기</label>
    <div class="actions">
      <button class="btn-ghost" type="button" data-lib="block-save">저장</button>
      <button class="btn-danger" type="button" data-lib="block-del">삭제</button>
    </div>
  </div>`;
}

async function onLibClick(e, panel) {
  const btn = e.target.closest('[data-lib]');
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  try {
    await runLibAction(btn, panel);
  } finally {
    btn.disabled = false;
  }
}

async function runLibAction(btn, panel) {
  const act = btn.dataset.lib;
  const rerender = () => renderLibraryTab(panel);

  if (act === 'course-add') {
    const name = document.getElementById('lib-new-course').value.trim();
    if (!name) { toast('새 과정 이름을 써 주세요'); return; }
    const { data, error } = await sb.from('courses').insert({ name }).select().single();
    if (error) { fail(error); return; }
    lib.courseId = data.id; lib.open.clear();
    toast('과정을 추가했어요. [반 관리]에서 이 과정을 쓰는 반을 골라 주세요.');
    rerender();
  } else if (act === 'course-rename') {
    const name = document.getElementById('lib-course-name').value.trim();
    if (!name) { toast('과정 이름을 써 주세요'); return; }
    const { error } = await sb.from('courses').update({ name }).eq('id', lib.courseId);
    if (error) { fail(error); return; }
    toast('이름을 바꿨어요'); rerender();
  } else if (act === 'course-delete') {
    if (!confirm('이 과정을 삭제할까요? 저장된 멘트도 모두 지워지고 되돌릴 수 없어요. (반과 보낸 공지는 남아요)')) return;
    const { error } = await sb.from('courses').delete().eq('id', lib.courseId);
    if (error) { fail(error, '삭제하지 못했어요.'); return; }
    lib.courseId = null; toast('삭제했어요'); rerender();
  } else if (act === 'guide-save') {
    const step = Number(btn.dataset.step);
    const text = document.getElementById(`guide-${step}`).value;
    if (!(await saveCourseGuide(lib.courseId, step, text))) return;
    lib.open.add(step);
    toast(text.trim() ? `${step}차시 안내를 저장했어요` : `${step}차시 안내를 지웠어요`);
    rerender();
  } else if (act === 'snip-add') {
    const { step, kind } = btn.dataset;
    const body = document.getElementById(`new-${step}-${kind}`).value.trim();
    if (!body) { toast('멘트를 써 주세요'); return; }
    const { error } = await sb.from('course_snippets').insert({ course_id: lib.courseId, step: Number(step), kind, body });
    if (error) { fail(error); return; }
    lib.open.add(Number(step)); toast('멘트를 저장했어요'); rerender();
  } else if (act === 'snip-save') {
    const box = btn.closest('[data-snip]');
    const body = box.querySelector('textarea').value.trim();
    if (!body) { toast('빈 멘트는 저장할 수 없어요. 지우려면 [삭제]를 눌러 주세요.'); return; }
    const { error } = await sb.from('course_snippets').update({ body }).eq('id', Number(box.dataset.snip));
    if (error) { fail(error); return; }
    toast('저장했어요');
  } else if (act === 'snip-del') {
    if (!confirm('이 멘트를 삭제할까요?')) return;
    const box = btn.closest('[data-snip]');
    const { error } = await sb.from('course_snippets').delete().eq('id', Number(box.dataset.snip));
    if (error) { fail(error, '삭제하지 못했어요.'); return; }
    toast('삭제했어요'); rerender();
  } else if (act === 'block-add') {
    const isFee = btn.dataset.fee === '1';
    const k = isFee ? 'fee' : 'etc';
    const title = document.getElementById(`blk-new-title-${k}`).value.trim();
    const body = document.getElementById(`blk-new-body-${k}`).value.trim();
    if (!title || !body) { toast('제목과 문구를 모두 써 주세요'); return; }
    const { error } = await sb.from('notice_blocks').insert({ title, body, is_fee: isFee, sort_order: 100 });
    if (error) { fail(error); return; }
    toast('안내문을 추가했어요'); rerender();
  } else if (act === 'block-save') {
    const card = btn.closest('[data-block]');
    const title = card.querySelector('[name=title]').value.trim();
    const body = card.querySelector('[name=body]').value.trim();
    const sortStr = card.querySelector('[name=sort_order]').value.trim();
    if (!title || !body) { toast('제목과 문구를 모두 써 주세요'); return; }
    if (!/^-?\d+$/.test(sortStr)) { toast('순서는 숫자로 써 주세요'); return; }
    const { error } = await sb.from('notice_blocks').update({
      title, body, sort_order: Number(sortStr), is_fee: card.querySelector('[name=is_fee]').checked
    }).eq('id', Number(card.dataset.block));
    if (error) { fail(error); return; }
    toast('저장했어요');
  } else if (act === 'block-del') {
    if (!confirm('이 안내문을 삭제할까요?')) return;
    const { error } = await sb.from('notice_blocks').delete().eq('id', Number(btn.closest('[data-block]').dataset.block));
    if (error) { fail(error, '삭제하지 못했어요.'); return; }
    toast('삭제했어요'); rerender();
  }
}
