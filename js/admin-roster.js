import { sb, state, toast, fail } from './admin-common.js';
import { escapeHtml, formatPhone, maskPhone, maskReceipt, validateStudent, firstCharge, chargeSeq, todayKST, addDays } from './logic.js';

const ros = { classId: 'all', q: '', unpaid: false, left: false, openId: null, adding: false, prefill: null, data: null };
const bound = new WeakSet();
const won = n => (n === null || n === undefined ? '금액 미정' : n === 0 ? '면제' : `${Number(n).toLocaleString('ko-KR')}원`);
// 만든 날(한국 시간)을 M/D 로
const md = ts => { const d = todayKST(new Date(ts)); return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`; };
const classLabel = c => (c ? `${c.day} ${c.time} · ${c.title}` : '반 없음');
const field = (k, label, v, attrs = '') =>
  `<div class="field"><label for="ros-${k}">${label}</label><input id="ros-${k}" name="${k}" value="${escapeHtml(v ?? '')}" ${attrs} /><div class="error" data-err="${k}" hidden></div></div>`;

// 다른 탭에서 들어올 때: 상담 내용은 한 번만 쓰고, 없으면 목록부터 보여 준다
export async function renderRosterTab(panel) {
  ros.adding = false; ros.openId = null; ros.prefill = null;
  if (state.rosterPrefill) { ros.prefill = state.rosterPrefill; state.rosterPrefill = null; ros.adding = true; }
  return loadRoster(panel);
}

async function loadRoster(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const [st, cl, ch, rd] = await Promise.all([
    sb.from('students').select('*').order('name'),
    sb.from('classes').select('id, day, time, title, fee_amount, notice_no, cycle_no, sort_order').order('sort_order').order('id'),
    sb.from('fee_charges').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }),
    sb.from('fee_rounds').select('id, class_id, seq, created_at')
  ]);
  const err = st.error || cl.error || ch.error || rd.error;
  if (err) { fail(err, '원생 명단을 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  ros.data = { students: st.data, classes: cl.data, charges: ch.data, rounds: rd.data };
  panel.innerHTML = ros.adding ? addHtml() : ros.openId ? detailHtml() : listHtml();
  ros.prefill = null;
  if (ros.adding) fillFirstCharge();
  if (!bound.has(panel)) {
    bound.add(panel);
    panel.addEventListener('click', e => onClick(e, panel));
    panel.addEventListener('change', e => onChange(e, panel));
    panel.addEventListener('submit', e => onSubmit(e, panel));
    panel.addEventListener('input', e => {
      if (e.target.id !== 'ros-q') return;
      ros.q = e.target.value;
      document.getElementById('ros-list').innerHTML = rowsHtml();
    });
  }
}

const isUnpaid = c => !c.paid_on && c.amount !== 0;
function hasUnpaid(sid) { return ros.data.charges.some(c => c.student_id === sid && isUnpaid(c)); }

function filtered() {
  const q = ros.q.trim();
  return ros.data.students.filter(s => (ros.left ? s.status === 'left' : s.status === 'active')
    && (ros.classId === 'all' || String(s.class_id) === String(ros.classId))
    && (!q || s.name.includes(q))
    && (!ros.unpaid || hasUnpaid(s.id)));
}

function listHtml() {
  const { classes, students } = ros.data;
  const unpaid = students.filter(s => s.status === 'active' && hasUnpaid(s.id)).length;
  return `
    <div class="toolbar"><h2>원생 명단 · 미납 ${unpaid}명</h2><button class="btn" type="button" data-ros="add">+ 학생 추가</button></div>
    <div class="card">
      <div class="grid2">
        <div class="field" style="margin-top:0"><label for="ros-class">반</label><select id="ros-class"><option value="all">전체</option>${classes.map(c => `<option value="${c.id}" ${String(ros.classId) === String(c.id) ? 'selected' : ''}>${escapeHtml(classLabel(c))}</option>`).join('')}</select></div>
        <div class="field" style="margin-top:0"><label for="ros-q">이름 검색</label><input id="ros-q" value="${escapeHtml(ros.q)}" autocomplete="off" /></div>
      </div>
      <label class="check"><input type="checkbox" id="ros-unpaid" ${ros.unpaid ? 'checked' : ''} /> 미납만 보기</label>
      <label class="check"><input type="checkbox" id="ros-left" ${ros.left ? 'checked' : ''} /> 퇴원생 보기</label>
    </div>
    <div class="list" id="ros-list" style="margin-top:14px">${rowsHtml()}</div>`;
}

function rowsHtml() {
  const list = filtered();
  if (ros.classId !== 'all' && !ros.left) return feeTableHtml(list);
  if (!list.length) return '<p class="empty">해당하는 학생이 없어요.</p>';
  const yearAgo = addDays(todayKST(), -365);
  return list.map(s => {
    const cls = ros.data.classes.find(c => c.id === s.class_id);
    const mine = ros.data.charges.filter(c => c.student_id === s.id);
    const ch = mine.find(isUnpaid) || mine[0];
    return `
      <div class="card ros-row" data-student="${s.id}">
        <button class="ros-name" type="button" data-ros="open">${escapeHtml(s.name)}</button>
        <div class="line">${escapeHtml(`${s.school} ${s.grade}`.trim() || '-')} · ${escapeHtml(classLabel(cls))}</div>
        <div class="line">어머니 ${escapeHtml(maskPhone(s.mother_phone) || '-')}</div>
        ${ch ? `<label class="check"><input type="checkbox" data-paid="${ch.id}" ${ch.paid_on ? 'checked' : ''} />
          ${ch.amount === null || ch.amount === undefined ? '<strong class="unpaid">금액 미정</strong>' : won(ch.amount)}${ch.lessons < 4 ? ` (${ch.lessons}번 치)` : ''}${ch.paid_on ? ` · 입금 ${ch.paid_on.slice(5).replace('-', '/')}` : ch.amount === 0 ? '' : ' · <span class="unpaid">미납</span>'}</label>
          ${ch.amount === null || ch.amount === undefined ? '<button class="btn-ghost" type="button" data-ros="open">금액 적기</button>' : ''}`
          : '<div class="line">수업료 기록 없음</div>'}
        ${s.status === 'left' && s.left_on && s.left_on <= yearAgo ? '<p class="error">퇴원한 지 1년이 지났어요. 삭제를 검토해 주세요.</p>' : ''}
      </div>`;
  }).join('');
}

// 반을 고르면: 학생 이름 | 이번 회차 금액 | 납입 체크 — 이번 회차 = 그 반 회차 줄·수업료 칸 중 가장 큰 회차(seq)
function currentSeq(classId) {
  const seqs = [...ros.data.rounds.filter(r => String(r.class_id) === String(classId)).map(r => r.seq),
    ...ros.data.charges.filter(c => String(c.class_id) === String(classId) && c.seq !== null && c.seq !== undefined).map(c => c.seq)];
  return seqs.length ? Math.max(...seqs) : null;
}
function feeTableHtml(list) {
  const cls = ros.data.classes.find(c => String(c.id) === String(ros.classId));
  if (!cls) return '<p class="empty">반을 다시 골라 주세요.</p>';
  const seq = currentSeq(cls.id);
  const latest = seq !== null;
  const curCharges = ros.data.charges.filter(c => c.class_id === cls.id && c.seq === seq);
  const since = curCharges.length ? curCharges.map(c => c.created_at).sort()[0] : null;
  const rows = list.map(s => {
    const mine = ros.data.charges.filter(c => c.student_id === s.id);
    const cur = latest ? mine.find(c => c.class_id === cls.id && c.seq === seq) : null;
    const older = mine.filter(c => c !== cur && isUnpaid(c)).length;
    const state = !cur ? '' : cur.paid_on ? `납입 ${Number(cur.paid_on.slice(5, 7))}/${Number(cur.paid_on.slice(8, 10))}` : '<span class="unpaid">미납</span>';
    return `<div class="fee-row" data-student="${s.id}">
      <button class="ros-name" type="button" data-ros="open">${escapeHtml(s.name)}</button>
      <span class="amt">${cur ? won(cur.amount) : ''}</span>
      ${!cur ? '<span class="hint" style="margin:0">칸 없음</span>' : cur.amount === 0 ? '<span></span>' : `<label class="check"><input type="checkbox" data-paid="${cur.id}" ${cur.paid_on ? 'checked' : ''} /> ${state}</label>`}
      ${older ? `<div class="older unpaid">지난 수업료 미납 ${older}건 (이름을 누르면 보여요)</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="card">
    <div class="line" style="font-size:16px;font-weight:800">${latest ? `이번 수업료${since ? ` · ${md(since)}부터` : ''}` : '아직 이 반 수업료 칸이 없어요.'}</div>
    ${rows || '<p class="empty">해당하는 학생이 없어요.</p>'}
    <div class="actions"><button class="btn-ghost" type="button" data-ros="round-start">${latest ? '다음 회차 수업료 칸 만들기' : '수업료 칸 만들기'}</button></div>
    <p class="hint">체크하면 오늘 날짜로 입금, 체크를 끄면 미납으로 돌아가요. 이름을 누르면 학생 정보와 지난 기록이 나와요.</p>
  </div>`;
}

function studentFields(s, isNew = false) {
  return `
    <div class="grid2">
      ${field('name', '학생 이름', s.name, 'maxlength="30" autocomplete="off"')}
      ${field('school', '학교', s.school, 'maxlength="40" autocomplete="off"')}
      ${field('grade', '학년', s.grade, 'maxlength="20" autocomplete="off"')}
      ${field('mother_phone', '어머니 연락처', s.mother_phone ? formatPhone(s.mother_phone) : '', 'type="tel" inputmode="tel" maxlength="13" autocomplete="off"')}
      ${field('cash_receipt_no', '현금영수증 번호 (숫자만)', s.cash_receipt_no, 'inputmode="numeric" maxlength="20" autocomplete="off"')}
      <div class="field"><label for="ros-class_id">반</label><select id="ros-class_id" name="class_id"><option value="">(반 없음)</option>${ros.data.classes.map(c => `<option value="${c.id}" ${c.id === s.class_id ? 'selected' : ''}>${escapeHtml(classLabel(c))}</option>`).join('')}</select></div>
      ${field('fee_override', '이 학생만의 4번 수업료 (비우면 반 금액, 0이면 면제)', s.fee_override ?? '', 'inputmode="numeric"')}
      ${field('joined_on', '입학일', isNew ? (s.joined_on || todayKST()) : (s.joined_on || ''), 'type="date"')}
    </div>
    <div class="field"><label for="ros-memo">메모</label><textarea id="ros-memo" name="memo" maxlength="500">${escapeHtml(s.memo || '')}</textarea></div>`;
}

function addHtml() {
  const p = ros.prefill || {};
  return `
    <div class="toolbar"><h2>학생 추가</h2><button class="btn-ghost" type="button" data-ros="back">목록으로</button></div>
    <form class="card" data-ros-form="new">
      ${p.name ? '<p class="hint">상담 신청에서 가져온 내용이에요. 확인하고 반을 골라 주세요.</p>' : ''}
      ${studentFields({ name: p.name, school: p.school, grade: p.grade, mother_phone: p.mother_phone }, true)}
      <div class="box">
        <h4>첫 수업료</h4>
        <label class="check" style="margin-top:0"><input type="checkbox" id="ros-nofirst" /> 첫 수업료 없음 (이미 다니던 학생)</label>
        <div class="grid2">
          ${field('first_lessons', '횟수 (1~4)', '', 'inputmode="numeric" maxlength="1"')}
          ${field('first_amount', '금액 (원, 비우면 미정)', '', 'inputmode="numeric"')}
        </div>
        <p class="hint" id="ros-first-hint">반을 고르면 남은 횟수로 채워져요.</p>
      </div>
      <div class="actions"><button class="btn" type="submit">학생 저장</button></div>
    </form>`;
}

// 반을 고르면 첫 수업료를 채운다 (logic.js firstCharge)
function fillFirstCharge() {
  const form = document.querySelector('[data-ros-form="new"]');
  if (!form) return;
  const cls = ros.data.classes.find(c => String(c.id) === form.elements.class_id.value);
  const hint = document.getElementById('ros-first-hint');
  if (!cls) { form.elements.first_lessons.value = ''; form.elements.first_amount.value = ''; form.dataset.joinRound = ''; form.dataset.seq = ''; hint.textContent = '반을 고르면 남은 횟수로 채워져요.'; return; }
  const override = form.elements.fee_override.value.trim();
  const fee = override !== '' && /^\d+$/.test(override) ? Number(override) : cls.fee_amount;
  const round = ros.data.rounds.find(r => r.class_id === cls.id && r.seq === cls.cycle_no + 1);
  const fc = firstCharge({ noticeNo: cls.notice_no, fee, roundReady: !!round });
  form.elements.first_lessons.value = fc.lessons;
  form.elements.first_amount.value = fc.amount ?? '';
  form.dataset.joinRound = fc.joinRound ? String(round.id) : '';
  form.dataset.seq = String(fc.joinRound ? round.seq : chargeSeq({ noticeNo: cls.notice_no, cycleNo: cls.cycle_no }));
  hint.textContent = fc.joinRound
    ? '이 반은 다음 4번 수업료 안내가 이미 나갔어요. 같은 회차에 4번 치로 넣어요.'
    : !cls.notice_no
      ? '이 반은 아직 공지가 없어 4번 치로 계산했어요. 고칠 수 있어요.'
      : `이 반의 마지막 공지가 #${cls.notice_no}이라 남은 ${fc.lessons}번 치로 계산했어요. 고칠 수 있어요.`;
}

function detailHtml() {
  const s = ros.data.students.find(x => x.id === ros.openId);
  if (!s) { ros.openId = null; return listHtml(); }
  const charges = ros.data.charges.filter(c => c.student_id === s.id);
  return `
    <div class="toolbar"><h2>${escapeHtml(s.name)}${s.status === 'left' ? ' (퇴원)' : ''}</h2><button class="btn-ghost" type="button" data-ros="back">목록으로</button></div>
    <form class="card" data-ros-form="edit">
      ${studentFields(s)}
      ${s.cash_receipt_no ? `<p class="hint">현금영수증 번호: ${escapeHtml(s.cash_receipt_no)} (목록에서는 ${escapeHtml(maskReceipt(s.cash_receipt_no))})</p>` : ''}
      <div class="actions">
        <button class="btn" type="submit">고친 내용 저장</button>
        ${s.status === 'active'
          ? '<button class="btn-ghost" type="button" data-ros="leave">퇴원</button>'
          : '<button class="btn-ghost" type="button" data-ros="return">재원으로 되돌리기</button><button class="btn-danger" type="button" data-ros="purge">완전히 삭제</button>'}
      </div>
    </form>
    <div class="toolbar"><h2>수업료 기록</h2></div>
    ${addChargeHtml(s)}
    <div class="list">${charges.map(ch => {
      const cls = ros.data.classes.find(c => c.id === ch.class_id);
      return `<div class="card" data-charge="${ch.id}">
        <div class="line"><strong>${ch.round_id ? `${md(ch.created_at)} 수업료` : '첫 수업료'}</strong> · ${ch.lessons}번 치 · ${escapeHtml(classLabel(cls))}</div>
        <div class="grid2">
          <div class="field"><label>금액 (원)</label><input name="amount" inputmode="numeric" value="${ch.amount ?? ''}" /></div>
          <div class="field"><label>입금일 (비우면 미납)</label><input name="paid_on" type="date" value="${ch.paid_on ?? ''}" /></div>
        </div>
        <div class="actions"><button class="btn-ghost" type="button" data-ros="charge-save">저장</button></div>
      </div>`;
    }).join('') || '<p class="empty">아직 수업료 기록이 없어요.</p>'}</div>`;
}

function addChargeHtml(s) {
  const cls = ros.data.classes.find(c => c.id === s.class_id);
  if (!cls) return '<p class="hint">반을 정하면 수업료 기록을 추가할 수 있어요.</p>';
  const amount = s.fee_override ?? cls.fee_amount ?? '';
  return `<div class="card" data-newcharge>
    <h4>수업료 기록 추가</h4>
    <div class="grid2">
      <div class="field"><label for="ros-nc-lessons">횟수 (1~4)</label><input id="ros-nc-lessons" name="lessons" inputmode="numeric" maxlength="1" value="4" /><div class="error" data-err="lessons" hidden></div></div>
      <div class="field"><label for="ros-nc-amount">금액 (원, 비우면 미정)</label><input id="ros-nc-amount" name="amount" inputmode="numeric" value="${escapeHtml(amount)}" /><div class="error" data-err="amount" hidden></div></div>
    </div>
    <div class="actions"><button class="btn-ghost" type="button" data-ros="charge-add">수업료 기록 추가</button></div>
  </div>`;
}

function showErrors(form, errors) {
  form.querySelectorAll('[data-err]').forEach(el => { el.hidden = !errors[el.dataset.err]; el.textContent = errors[el.dataset.err] || ''; });
}

async function onChange(e, panel) {
  const t = e.target;
  if (t.id === 'ros-class') { ros.classId = t.value; document.getElementById('ros-list').innerHTML = rowsHtml(); return; }
  if (t.id === 'ros-unpaid' || t.id === 'ros-left') { ros[t.id === 'ros-unpaid' ? 'unpaid' : 'left'] = t.checked; document.getElementById('ros-list').innerHTML = rowsHtml(); return; }
  if ((t.name === 'class_id' || t.name === 'fee_override') && t.form?.dataset.rosForm === 'new') { fillFirstCharge(); return; }
  if (t.dataset.paid) {
    const id = Number(t.dataset.paid);
    if (!t.checked && !confirm('입금 처리를 취소할까요?')) { t.checked = true; return; }
    const paid_on = t.checked ? todayKST() : null;
    t.disabled = true;
    const { error } = await sb.from('fee_charges').update({ paid_on }).eq('id', id);
    t.disabled = false;
    if (error) { t.checked = !t.checked; fail(error); return; }
    const ch = ros.data.charges.find(c => c.id === id);
    ch.paid_on = paid_on;
    toast(paid_on ? '입금으로 표시했어요' : '입금 표시를 취소했어요');
    document.getElementById('ros-list').innerHTML = rowsHtml();
    panel.querySelector('.toolbar h2').textContent = `원생 명단 · 미납 ${ros.data.students.filter(s => s.status === 'active' && hasUnpaid(s.id)).length}명`;
  }
}

async function onClick(e, panel) {
  const btn = e.target.closest('[data-ros]');
  if (!btn || btn.disabled) return;
  const act = btn.dataset.ros;
  const rerender = () => loadRoster(panel);
  if (act === 'add') { ros.adding = true; ros.openId = null; rerender(); return; }
  if (act === 'back') { ros.adding = false; ros.openId = null; state.rosterPrefill = null; rerender(); return; }
  if (act === 'open') { ros.openId = Number(btn.closest('[data-student]').dataset.student); rerender(); return; }
  btn.disabled = true;
  try {
    if (act === 'leave' || act === 'return') {
      const patch = act === 'leave' ? { status: 'left', left_on: todayKST() } : { status: 'active', left_on: null };
      if (act === 'leave' && !confirm('퇴원으로 표시할까요? 명단과 인원에서 빠지고, 남은 미납 기록은 그대로 보여요.')) return;
      const { error } = await sb.from('students').update(patch).eq('id', ros.openId);
      if (error) { fail(error); return; }
      toast(act === 'leave' ? '퇴원으로 표시했어요' : '재원으로 되돌렸어요'); rerender();
    } else if (act === 'purge') {
      if (!confirm('이 학생의 정보와 수업료 기록을 모두 지울까요? 되돌릴 수 없어요.')) return;
      const { error } = await sb.from('students').delete().eq('id', ros.openId);
      if (error) { fail(error, '삭제하지 못했어요.'); return; }
      ros.openId = null; toast('완전히 삭제했어요'); rerender();
    } else if (act === 'round-start') {
      const cls = ros.data.classes.find(c => String(c.id) === String(ros.classId));
      if (!cls) return;
      const n = ros.data.students.filter(s => s.class_id === cls.id && s.status === 'active').length;
      if (!n) { toast('이 반에 재원생이 없어요. 먼저 학생을 추가해 주세요.'); return; }
      const latest = currentSeq(cls.id) !== null;
      if (!confirm(`${classLabel(cls)}
${latest ? '다음' : '이번'} 회차 수업료 칸을 재원생 ${n}명에게 만들까요?
모두 '미납'으로 시작하고, 입금하면 체크하시면 돼요.`)) return;
      const { data, error } = await sb.rpc('start_fee_round', { p_class_id: cls.id });
      if (error) { fail(error, /nothing to bill/.test(error.message || '') ? '새로 만들 수업료 칸이 없어요. 모두 이미 다음 회차 칸이 있어요.' : '수업료 칸을 만들지 못했어요.'); return; }
      toast(`${data?.charges ?? n}명에게 수업료 칸을 만들었어요`); rerender();
    } else if (act === 'charge-add') {
      const box = btn.closest('[data-newcharge]');
      const s = ros.data.students.find(x => x.id === ros.openId);
      const lessonsStr = box.querySelector('[name=lessons]').value.trim();
      const amountStr = box.querySelector('[name=amount]').value.trim();
      const errs = {};
      if (!/^[1-4]$/.test(lessonsStr)) errs.lessons = '1~4 중 하나로 써 주세요.';
      if (amountStr !== '' && !/^\d+$/.test(amountStr)) errs.amount = '숫자로 써 주세요. 모르면 비워 두세요.';
      showErrors(box, errs);
      if (Object.keys(errs).length || !s?.class_id) return;
      const cls = ros.data.classes.find(c => c.id === s.class_id);
      const seq = cls ? chargeSeq({ noticeNo: cls.notice_no, cycleNo: cls.cycle_no }) : null;
      const { error } = await sb.from('fee_charges').insert({ student_id: s.id, class_id: s.class_id, round_id: null, seq, lessons: Number(lessonsStr), amount: amountStr === '' ? null : Number(amountStr) });
      if (error) { fail(error, '수업료 기록을 추가하지 못했어요.'); return; }
      toast('수업료 기록을 추가했어요'); rerender();
    } else if (act === 'charge-save') {
      const box = btn.closest('[data-charge]');
      const amountStr = box.querySelector('[name=amount]').value.trim();
      const paid = box.querySelector('[name=paid_on]').value;
      if (amountStr !== '' && !/^\d+$/.test(amountStr)) { toast('금액은 숫자로 써 주세요'); return; }
      const { error } = await sb.from('fee_charges').update({ amount: amountStr === '' ? null : Number(amountStr), paid_on: paid || null }).eq('id', Number(box.dataset.charge));
      if (error) { fail(error); return; }
      toast('저장했어요'); rerender();
    }
  } finally { btn.disabled = false; }
}

async function onSubmit(e, panel) {
  const form = e.target.closest('[data-ros-form]');
  if (!form) return;
  e.preventDefault();
  const els = form.elements;
  const input = Object.fromEntries(['name', 'school', 'grade', 'mother_phone', 'cash_receipt_no', 'class_id', 'fee_override', 'joined_on', 'memo'].map(k => [k, els[k].value]));
  const { value, errors } = validateStudent(input);
  const isNew = form.dataset.rosForm === 'new';
  const noFirst = isNew && document.getElementById('ros-nofirst').checked;
  const lessonsStr = isNew ? els.first_lessons.value.trim() : '';
  const amountStr = isNew ? els.first_amount.value.trim() : '';
  if (isNew && !noFirst && value.class_id) {
    if (!/^[1-4]$/.test(lessonsStr)) errors.first_lessons = '1~4 중 하나로 써 주세요.';
    if (amountStr !== '' && !/^\d+$/.test(amountStr)) errors.first_amount = '숫자로 써 주세요. 모르면 비워 두세요.';
  }
  showErrors(form, errors);
  if (Object.keys(errors).length) return;
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    if (form.dataset.rosForm === 'edit') {
      const { error } = await sb.from('students').update(value).eq('id', ros.openId);
      if (error) { fail(error); return; }
      toast('저장했어요'); loadRoster(panel); return;
    }
    const { data: st, error } = await sb.from('students').insert(value).select().single();
    if (error) { fail(error, '학생을 저장하지 못했어요.'); return; }
    if (!noFirst && value.class_id) {
      const { error: e2 } = await sb.from('fee_charges').insert({
        student_id: st.id, class_id: value.class_id, round_id: form.dataset.joinRound ? Number(form.dataset.joinRound) : null,
        seq: form.dataset.seq === '' || form.dataset.seq === undefined ? null : Number(form.dataset.seq),
        lessons: Number(lessonsStr), amount: amountStr === '' ? null : Number(amountStr)
      });
      if (e2) {
        state.rosterPrefill = null;
        ros.adding = false; ros.openId = st.id;
        await loadRoster(panel);
        fail(e2, '학생은 저장했지만 첫 수업료를 만들지 못했어요. 아래 [수업료 기록 추가]로 다시 넣어 주세요.');
        return;
      }
    }
    state.rosterPrefill = null;
    ros.adding = false;
    toast('학생을 추가했어요');
    loadRoster(panel);
  } finally { submit.disabled = false; }
}
