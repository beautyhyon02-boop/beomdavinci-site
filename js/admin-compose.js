import { sb, toast, fail, saveCourseGuide } from './admin-common.js';
import { loadSchedule, scheduleFor } from './admin-schedule.js';
import { escapeHtml, koreanDate, nextNoticeNo, feeAutoChecked, todayKST, composeNotice, fitSize, MAX_PHOTOS_PER_UPLOAD, isBlankNote, effectiveNote } from './logic.js';

const KINDS = [['now', '이번 시간'], ['next', '다음 시간'], ['prep', '준비물']];
const cmp = { classId: null, step: null, dateText: null, draft: null, ctx: null, uploading: false, noticeNo: null, feeBlockId: null };
const bound = new WeakSet();
const NO_FEE_NOTE = " 이 반 4번 수업료가 비어 있어 '금액 미정'으로 만들었어요. [반 관리]에서 넣어 주세요.";

// 다른 탭에서 들어올 때 부른다: 반만 두고 공지 번호·차시·날짜·고치던 글은 새로 잡는다
export function resetComposeOnEnter() {
  cmp.noticeNo = null; cmp.step = null; cmp.dateText = null; cmp.draft = null;
}

export async function renderComposeTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const cls = await sb.from('classes').select('*').order('sort_order').order('id');
  if (cls.error) { panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; fail(cls.error, '반 목록을 불러오지 못했어요.'); return; }
  const classes = cls.data;
  if (!classes.length) { panel.innerHTML = '<p class="empty">먼저 [반 관리]에서 반을 추가해 주세요.</p>'; return; }
  if (!classes.some(c => c.id === cmp.classId)) { cmp.classId = classes[0].id; cmp.step = null; cmp.draft = null; cmp.noticeNo = null; cmp.feeBlockId = null; cmp.dateText = null; }
  const c = classes.find(x => x.id === cmp.classId);
  if (cmp.step === null || cmp.step > c.total_steps) cmp.step = Math.max(1, c.current_step || 1);
  if (cmp.noticeNo === null) cmp.noticeNo = nextNoticeNo(c.notice_no);

  const [sn, gd, blk, sent, ph, fr, sdRes] = await Promise.all([
    c.course_id
      ? sb.from('course_snippets').select('*').eq('course_id', c.course_id).eq('step', cmp.step).order('created_at')
      : Promise.resolve({ data: [], error: null }),
    c.course_id
      ? sb.from('course_guides').select('*').eq('course_id', c.course_id).eq('step', cmp.step)
      : Promise.resolve({ data: [], error: null }),
    sb.from('notice_blocks').select('*').order('sort_order').order('id'),
    sb.from('sent_notices').select('*').eq('class_id', c.id).order('created_at', { ascending: false }).limit(20),
    sb.from('lesson_photos').select('*').eq('class_id', c.id).eq('step', cmp.step).order('sort_order').order('id'),
    sb.from('fee_rounds').select('id, sent_notice_id, seq').eq('class_id', c.id),
    loadSchedule().then(data => ({ data }), error => ({ error }))
  ]);
  const err = sn.error || gd.error || blk.error || sent.error || ph.error;
  if (err) { panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; fail(err, '불러오지 못했어요.'); return; }
  if (fr.error) console.error(fr.error);
  if (sdRes.error) console.error(sdRes.error);
  const rounds = fr.error ? [] : fr.data;
  // 날짜 칸 기본값: 수업 일정의 그 차시 날짜 (일정을 못 불러오면 오늘)
  if (!cmp.dateText) {
    const l = c.start_date && sdRes.data ? scheduleFor(c, sdRes.data).lessons.find(x => x.step === cmp.step) : null;
    cmp.dateText = l ? koreanDate(new Date(l.date + 'T12:00:00')) : koreanDate(new Date());
  }
  const snippets = sn.data;
  // 이번 시간 칸 기본값: 저장된 멘트가 없으면 홈페이지 차시 안내(이 반만의 안내 → 과정 안내)
  const guideText = effectiveNote(c.lesson_notes?.[String(cmp.step)], gd.data[0]?.body);
  const hasGuide = !!gd.data[0];
  const blocks = blk.data;
  const draft = cmp.draft;
  const feeBlocks = blocks.filter(b => b.is_fee);
  const otherBlocks = blocks.filter(b => !b.is_fee);
  if (!feeBlocks.some(b => b.id === cmp.feeBlockId)) cmp.feeBlockId = feeBlocks.some(b => b.id === c.fee_block_id) ? c.fee_block_id : (feeBlocks[0]?.id ?? null);
  const feeOn = draft ? draft.fee : feeAutoChecked(cmp.noticeNo);

  let photoUrls = [];
  if (ph.data.length) {
    const { data: signed, error: e2 } = await sb.storage.from('lesson-photos').createSignedUrls(ph.data.map(p => p.path), 3600);
    if (e2) fail(e2, '사진 미리보기를 불러오지 못했어요.');
    photoUrls = ph.data.map((p, i) => ({ ...p, url: signed?.[i]?.signedUrl || '' }));
  }

  const kindHtml = (kind, label) => {
    const list = snippets.filter(s => s.kind === kind);
    const text = draft ? draft[kind] : (list[0]?.body ?? (kind === 'now' ? guideText : ''));
    return `
      <div class="box">
        <h4>${label}</h4>
        ${list.map((s, i) => `
          <label class="opt"><input type="radio" name="pick-${kind}" value="${s.id}" ${!draft && i === 0 ? 'checked' : ''} /><span>${escapeHtml(s.body)}</span></label>`).join('')}
        ${list.length ? '' : `<p class="hint">${!c.course_id ? '이 반에 과정이 정해지지 않았어요. [반 관리]에서 과정을 골라 주세요.' : kind === 'now' && guideText ? '저장된 멘트가 없어 홈페이지 차시 안내를 넣어 두었어요.' : '이 차시에 저장된 멘트가 없어요. 아래에 쓰고 [새 멘트로 저장]하면 다음부터 골라 쓸 수 있어요.'}</p>`}
        <div class="field"><label for="txt-${kind}">${label} (고쳐 쓸 수 있어요)</label><textarea id="txt-${kind}" data-kind="${kind}">${escapeHtml(text)}</textarea></div>
        <div class="actions"><button class="btn-ghost" type="button" data-cmp="save-snippet" data-kind="${kind}" ${c.course_id ? '' : 'disabled'}>새 멘트로 저장</button></div>
      </div>`;
  };

  const checkedBlock = b => draft ? draft.blocks.includes(b.id) : false;

  panel.innerHTML = `
    <div class="toolbar"><h2>공지 만들기</h2></div>
    <div class="card">
      <div class="grid2">
        <div class="field"><label for="cmp-class">반</label>
          <select id="cmp-class">${classes.map(x => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${escapeHtml(x.day)} ${escapeHtml(x.time)} · ${escapeHtml(x.title)}</option>`).join('')}</select></div>
        <div class="field"><label for="cmp-step">책 진도 차시 (홈페이지 안내)</label>
          <select id="cmp-step">${Array.from({ length: c.total_steps }, (_, i) => `<option value="${i + 1}" ${i + 1 === cmp.step ? 'selected' : ''}>${i + 1}차시${i + 1 === c.current_step ? ' (현재)' : ''}</option>`).join('')}</select></div>
      </div>
      <div class="grid2">
        <div class="field"><label for="cmp-no">공지 번호</label>
          <select id="cmp-no">${[1, 2, 3, 4].map(n => `<option value="${n}" ${n === cmp.noticeNo ? 'selected' : ''}>#${n}${n === nextNoticeNo(c.notice_no) ? ' (다음 번호)' : ''}</option>`).join('')}</select></div>
        <div class="field"><label for="cmp-date">날짜</label><input id="cmp-date" value="${escapeHtml(cmp.dateText)}" /></div>
      </div>
    </div>

    ${KINDS.map(([k, l]) => kindHtml(k, l)).join('')}

    <div class="box">
      <h4>수업료 공지</h4>
      ${feeBlocks.length ? `
      <label class="check" style="margin-top:0"><input type="checkbox" id="cmp-fee" ${feeOn ? 'checked' : ''} /> 이번 공지에 수업료 안내 넣기${feeAutoChecked(cmp.noticeNo) ? ' (#4라 자동 체크)' : ''}</label>
      ${feeBlocks.length > 1 ? `<div class="field"><label for="cmp-fee-block">어떤 문구</label><select id="cmp-fee-block">${feeBlocks.map(b => `<option value="${b.id}" ${b.id === cmp.feeBlockId ? 'selected' : ''}>${escapeHtml(b.title)}</option>`).join('')}</select></div>` : ''}
      <p class="hint">${escapeHtml(feeBlocks.find(b => b.id === cmp.feeBlockId)?.body ?? '')}</p>
      <p class="hint">넣어서 기록하면 이 반 학생들에게 ${cmp.noticeNo === 4 ? '다음 4번' : '이번 회차'} 수업료 칸이 "미납"으로 생겨요(이미 있으면 새로 생기지 않아요).</p>
      ${c.fee_amount === null || c.fee_amount === undefined ? `<p class="hint">${NO_FEE_NOTE.trim()}</p>` : ''}`
      : '<p class="hint">[공지 저장소]의 "수업료 공지 문구"에 문구를 저장하면 여기서 넣을 수 있어요.</p>'}
    </div>

    <div class="box">
      <h4>그 밖의 안내문 (넣기/빼기)</h4>
      ${otherBlocks.map(b => `<label class="opt"><input type="checkbox" data-block="${b.id}" ${checkedBlock(b) ? 'checked' : ''} /><span><strong>${escapeHtml(b.title)}</strong><br>${escapeHtml(b.body)}</span></label>`).join('') || '<p class="hint">[공지 저장소]에서 안내문을 추가할 수 있어요.</p>'}
    </div>

    <div class="box">
      <h4>${cmp.step}차시 수업 사진 ${photoUrls.length}장 (그 반 학부모만 코드로 볼 수 있어요)</h4>
      <input type="file" id="cmp-photos" accept="image/*" multiple hidden />
      <div class="actions" style="margin-top:0"><button class="btn" type="button" data-cmp="pick-photos">사진 올리기 (한 번에 ${MAX_PHOTOS_PER_UPLOAD}장까지)</button></div>
      <p class="hint" id="cmp-photo-status"></p>
      <div class="thumbs">${photoUrls.map(p => `<div class="thumb" data-photo="${p.id}" data-path="${escapeHtml(p.path)}">${p.url ? `<img src="${escapeHtml(p.url)}" alt="${cmp.step}차시 사진" />` : '<p class="hint">미리보기 없음</p>'}<button type="button" data-cmp="del-photo">삭제</button></div>`).join('')}</div>
    </div>

    <div class="box">
      <h4>완성된 공지 미리보기</h4>
      <div class="preview" id="cmp-preview"></div>
      <div class="actions"><button class="btn" type="button" data-cmp="copy">복사하고 기록</button></div>
      <p class="hint">복사한 뒤 단톡방에 붙여 넣으세요. ${isBlankNote(c.lesson_notes?.[String(cmp.step)]) ? `홈페이지 ${cmp.step}차시 안내는 [공지 저장소]의 과정 안내가 보여요.${c.course_id && !hasGuide ? ' 아직 과정 안내가 없어서, 기록하면 "이번 시간" 글이 과정 안내로 저장돼요.' : ''}` : `이 반은 홈페이지 ${cmp.step}차시에 이 반만의 안내가 보여요. [반 관리]에서 고칠 수 있어요.`}</p>
    </div>

    <div class="toolbar"><h2>이 반이 보낸 공지 (최근 20개)</h2></div>
    <div class="list">${sent.data.map(s => `
      <details class="step-box"><summary>#${s.notice_no ?? '-'} · 책 ${s.step}차시${s.with_fee ? ' · 수업료' : ''} · ${new Date(s.created_at).toLocaleString('ko-KR')}</summary><div class="preview" style="margin-top:8px">${escapeHtml(s.body)}</div>${rounds.find(r => r.sent_notice_id === s.id) ? `<div class="actions"><button class="btn-danger" type="button" data-cmp="cancel-round" data-round="${rounds.find(r => r.sent_notice_id === s.id).id}">수업료 회차 취소</button></div>` : ''}</details>`).join('') || '<p class="empty">아직 보낸 공지가 없어요.</p>'}</div>`;

  cmp.ctx = { c, snippets, blocks, sent: sent.data };
  updatePreview();

  if (!bound.has(panel)) {
    bound.add(panel);
    panel.addEventListener('input', () => updatePreview());
    panel.addEventListener('change', e => onComposeChange(e, panel));
    panel.addEventListener('click', e => onComposeClick(e, panel));
  }
}

function readDraft() {
  const get = k => document.getElementById(`txt-${k}`)?.value ?? '';
  return {
    now: get('now'), next: get('next'), prep: get('prep'),
    blocks: Array.from(document.querySelectorAll('[data-block]:checked')).map(el => Number(el.dataset.block)),
    fee: !!document.getElementById('cmp-fee')?.checked,
    feeBlockId: Number(document.getElementById('cmp-fee-block')?.value) || cmp.feeBlockId,
    noticeNo: Number(document.getElementById('cmp-no')?.value) || cmp.noticeNo
  };
}

function captureDraftIfCurrent(classId, step) {
  if (document.getElementById('txt-now') && cmp.classId === classId && cmp.step === step) cmp.draft = readDraft();
}

function stillCurrent(panel, classId, step) {
  return panel.isConnected && cmp.classId === classId && cmp.step === step;
}

function currentText(d = readDraft()) {
  const ctx = cmp.ctx;
  return composeNotice({
    dateText: document.getElementById('cmp-date').value.trim(),
    step: d.noticeNo, now: d.now, next: d.next, prep: d.prep,
    blocks: [
      ...ctx.blocks.filter(b => !b.is_fee && d.blocks.includes(b.id)).map(b => b.body),
      ...(d.fee ? ctx.blocks.filter(b => b.id === d.feeBlockId).map(b => b.body) : [])
    ]
  });
}

function updatePreview() {
  const el = document.getElementById('cmp-preview');
  if (el) el.textContent = currentText();
}

function onComposeChange(e, panel) {
  const t = e.target;
  const ctx = cmp.ctx;
  if (t.id === 'cmp-class') { cmp.classId = Number(t.value); cmp.step = null; cmp.draft = null; cmp.noticeNo = null; cmp.feeBlockId = null; cmp.dateText = null; renderComposeTab(panel); return; }
  if (t.id === 'cmp-step') { cmp.step = Number(t.value); cmp.draft = null; cmp.dateText = null; renderComposeTab(panel); return; }
  if (t.id === 'cmp-no') { cmp.noticeNo = Number(t.value); cmp.draft = readDraft(); cmp.draft.fee = feeAutoChecked(cmp.noticeNo); renderComposeTab(panel); return; }
  if (t.id === 'cmp-fee-block') { cmp.feeBlockId = Number(t.value); cmp.draft = readDraft(); renderComposeTab(panel); return; }
  if (t.id === 'cmp-date') { cmp.dateText = t.value.trim(); return; }
  if (t.id === 'cmp-photos') { const files = Array.from(t.files || []); t.value = ''; uploadPhotos(files, panel); return; }
  const m = t.name?.match(/^pick-(now|next|prep)$/);
  if (m) {
    const s = ctx.snippets.find(x => x.id === Number(t.value));
    if (s) document.getElementById(`txt-${m[1]}`).value = s.body;
  }
  updatePreview();
}

async function onComposeClick(e, panel) {
  const btn = e.target.closest('[data-cmp]');
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  try {
    await runComposeAction(btn, panel);
  } finally {
    btn.disabled = false;
  }
}

async function runComposeAction(btn, panel) {
  const act = btn.dataset.cmp;
  const { c } = cmp.ctx;
  if (act === 'save-snippet') {
    const kind = btn.dataset.kind;
    const body = document.getElementById(`txt-${kind}`).value.trim();
    if (!body) { toast('저장할 멘트를 써 주세요'); return; }
    const step = cmp.step;
    const { error } = await sb.from('course_snippets').insert({ course_id: c.course_id, step, kind, body });
    if (error) { fail(error); return; }
    captureDraftIfCurrent(c.id, step);
    toast('새 멘트로 저장했어요');
    if (stillCurrent(panel, c.id, step)) renderComposeTab(panel);
  } else if (act === 'copy') {
    const step = cmp.step;
    const d = readDraft();
    const text = currentText(d);
    try { await navigator.clipboard.writeText(text); } catch { window.prompt('아래 공지를 복사해 주세요.', text); }
    const nowText = d.now.trim();
    const todayStr = todayKST();
    const sentToday = cmp.ctx.sent.some(x => todayKST(new Date(x.created_at)) === todayStr);
    const resend = sentToday && d.noticeNo === c.notice_no && confirm('오늘 이 반에 이미 기록한 공지가 있어요.\n다시 보낸 같은 공지인가요?\n\n[확인] 다시 보낸 공지 (공지 번호를 넘기지 않아요)\n[취소] 새 공지로 기록');
    if (!resend && d.noticeNo === c.notice_no
      && !confirm(`지난 공지와 같은 #${d.noticeNo}이에요. 새 공지로 기록하면 공지 번호가 다시 셈해져요. 그래도 기록할까요?`)) {
      toast('복사만 하고 기록하지 않았어요');
      return;
    }
    const { data: rec, error: e1 } = await sb.rpc('record_notice', {
      p_class_id: c.id, p_book_step: step, p_notice_no: d.noticeNo, p_body: text, p_with_fee: d.fee, p_resend: resend
    });
    if (e1) { fail(e1, '복사는 됐지만 기록하지 못했어요. 다시 눌러 주세요.'); return; }
    if (d.fee && d.feeBlockId && d.feeBlockId !== c.fee_block_id) {
      const { error: e2 } = await sb.from('classes').update({ fee_block_id: d.feeBlockId }).eq('id', c.id);
      if (e2) console.error(e2);
    }
    cmp.noticeNo = null; cmp.dateText = null;
    const noFee = d.fee && (c.fee_amount === null || c.fee_amount === undefined) ? NO_FEE_NOTE : '';
    const doneMsg = (rec?.charges ? `복사하고 기록했어요. 수업료 칸 ${rec.charges}개를 만들었어요.` : '복사하고 기록했어요. 단톡방에 붙여 넣으세요.') + noFee;
    // 과정 안내가 아직 없을 때만 "이번 시간" 글을 과정 안내로 저장한다 (이미 있으면 그대로 둔다)
    if (c.course_id && !isBlankNote(nowText)) {
      const { data: had, error: e0 } = await sb.from('course_guides').select('step').eq('course_id', c.course_id).eq('step', step);
      if (e0 || (!had.length && !(await saveCourseGuide(c.course_id, step, nowText)))) {
        if (e0) console.error(e0);
        toast(`${doneMsg} 다만 과정 안내는 저장하지 못했어요. [공지 저장소]에서 써 주세요.`);
        if (stillCurrent(panel, c.id, step)) { cmp.draft = null; renderComposeTab(panel); }
        return;
      }
    }
    toast(doneMsg);
    if (stillCurrent(panel, c.id, step)) {
      cmp.draft = null;
      renderComposeTab(panel);
    }
  } else if (act === 'cancel-round') {
    if (!confirm('이 회차의 수업료 칸을 모두 지울까요? (입금된 칸이 있으면 지울 수 없어요)')) return;
    const { error } = await sb.rpc('cancel_fee_round', { p_round_id: Number(btn.dataset.round) });
    if (error) {
      if (String(error.message || '').includes('paid')) { console.error(error); toast('입금 처리된 학생이 있어 취소할 수 없어요. [원생 명단]에서 먼저 입금을 취소해 주세요.'); }
      else fail(error, '회차를 취소하지 못했어요.');
      return;
    }
    toast('수업료 회차를 취소했어요');
    if (panel.isConnected) renderComposeTab(panel);
  } else if (act === 'pick-photos') {
    document.getElementById('cmp-photos').click();
  } else if (act === 'del-photo') {
    if (!confirm('이 사진을 삭제할까요?')) return;
    const box = btn.closest('[data-photo]');
    const step = cmp.step;
    const { data: removed, error: e1 } = await sb.storage.from('lesson-photos').remove([box.dataset.path]);
    if (e1 || (removed?.length ?? 0) !== 1) { fail(e1 || new Error('storage remove returned nothing'), '사진을 지우지 못했어요.'); return; }
    const { error: e2 } = await sb.from('lesson_photos').delete().eq('id', Number(box.dataset.photo));
    if (e2) { fail(e2, '사진 기록을 지우지 못했어요.'); return; }
    captureDraftIfCurrent(c.id, step);
    toast('사진을 삭제했어요');
    if (stillCurrent(panel, c.id, step)) renderComposeTab(panel);
  }
}

export async function shrink(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const { w, h } = fitSize(bitmap.width, bitmap.height, 1600);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob 실패'))), 'image/jpeg', 0.82));
}

async function uploadPhotos(files, panel) {
  if (!files.length) return;
  if (cmp.uploading) { toast('사진을 올리는 중이에요. 끝난 뒤 다시 골라 주세요.'); return; }
  const status = document.getElementById('cmp-photo-status');
  if (files.length > MAX_PHOTOS_PER_UPLOAD) {
    toast(`한 번에 ${MAX_PHOTOS_PER_UPLOAD}장까지 올릴 수 있어요. 나눠서 올려 주세요.`);
    return;
  }
  const { c } = cmp.ctx;
  const step = cmp.step;
  const locks = ['cmp-class', 'cmp-step'].map(id => document.getElementById(id)).filter(Boolean);
  locks.forEach(el => { el.disabled = true; });
  cmp.uploading = true;
  let done = 0;
  const skipped = [];
  try {
    for (const file of files) {
      status.textContent = `${done + 1}/${files.length}장 올리는 중…`;
      try {
        const blob = await shrink(file);
        const path = `${c.id}/${step}/${crypto.randomUUID()}.jpg`;
        const { error: e1 } = await sb.storage.from('lesson-photos').upload(path, blob, { contentType: 'image/jpeg' });
        if (e1) { console.error(e1); skipped.push(file.name); continue; }
        const { error: e2 } = await sb.from('lesson_photos').insert({ class_id: c.id, step, path, sort_order: Date.now() % 2147483647 });
        if (e2) {
          console.error(e2);
          await sb.storage.from('lesson-photos').remove([path]);
          skipped.push(file.name);
          continue;
        }
        done += 1;
      } catch (e) {
        console.error(e);
        skipped.push(file.name);
      }
    }
  } finally {
    cmp.uploading = false;
    locks.forEach(el => { if (el.isConnected) el.disabled = false; });
  }
  captureDraftIfCurrent(c.id, step);
  toast(skipped.length ? `${done}장 올렸어요. ${skipped.length}장은 올리지 못했어요(형식 확인).` : `${done}장 올렸어요`);
  if (stillCurrent(panel, c.id, step)) renderComposeTab(panel);
}
