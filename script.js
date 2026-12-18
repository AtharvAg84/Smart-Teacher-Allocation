/* DPS Ranipur – UI, state & persistence. Rules live in engine.js */
const E = window.Engine, KEY = 'dpsr_v1', $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const defState = () => ({ v: 1, data: null, cfg: { maxDaily: 5, maxConsec: 2, pref: true }, date: today(), days: {} });
const UI = { view: 'dash', q: '', sf: '', rep: false, fa: '', fc: '', fp: '', fs: '', open: {}, tab: 'IX', timetableView: 'weekly', pending: null };
let savedStateWarning = '', defaultLoadError = '';
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validCell = cell => cell === null || (isObject(cell) && typeof cell.raw === 'string' && Array.isArray(cell.cls) && cell.cls.every(c => typeof c === 'string'));
const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number), date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};
function validState(j) {
  if (!isObject(j) || j.v !== 1 || !isObject(j.cfg) ||
      !Number.isInteger(j.cfg.maxDaily) || j.cfg.maxDaily < 1 || j.cfg.maxDaily > 8 ||
      !Number.isInteger(j.cfg.maxConsec) || j.cfg.maxConsec < 1 || j.cfg.maxConsec > 8 ||
      typeof j.cfg.pref !== 'boolean' || !validDate(j.date) || !isObject(j.days)) return false;
  if (j.data !== null) {
    if (!isObject(j.data) || !Array.isArray(j.data.teachers) || !j.data.teachers.length ||
        !Array.isArray(j.data.warnings) || !j.data.warnings.every(w => typeof w === 'string') ||
        (j.data.title !== null && typeof j.data.title !== 'string')) return false;
    const ids = new Set();
    for (const t of j.data.teachers) {
      if (!isObject(t) || typeof t.id !== 'string' || !t.id.trim() || ids.has(t.id) ||
          typeof t.subject !== 'string' || !t.subject.trim() ||
          (t.classTeacherOf !== null && typeof t.classTeacherOf !== 'string') || !isObject(t.tt)) return false;
      ids.add(t.id);
      if (!E.DAYS.every(d => isObject(t.tt[d]) && E.P.every(p => Object.prototype.hasOwnProperty.call(t.tt[d], p) && validCell(t.tt[d][p])))) return false;
    }
    for (const d of Object.values(j.days)) {
      const validFinal = value => typeof value === 'boolean' || (isObject(value) &&
        ['complete', 'override', 'reopened', 'modified'].includes(value.status) && Array.isArray(value.history) &&
        value.history.every(h => isObject(h) && typeof h.action === 'string' && typeof h.at === 'string'));
      if (!isObject(d) || !Array.isArray(d.absent) || !d.absent.every(id => ids.has(id)) ||
          !isObject(d.assign) || !Object.values(d.assign).every(a => isObject(a) && typeof a.sub === 'string' && ids.has(a.sub)) ||
          !isObject(d.st) || !Object.values(d.st).every(value => typeof value === 'string') ||
          !Array.isArray(d.hist) || !d.hist.every(h => isObject(h) && typeof h.key === 'string' && isObject(h.prev) &&
            (h.prev.sub === null || typeof h.prev.sub === 'string') && typeof h.kind === 'string' && typeof h.ts === 'string') ||
          !isObject(d.final) ||
          !Object.values(d.final).every(validFinal)) return false;
    }
  } else if (Object.keys(j.days).length) return false;
  return true;
}
function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return defState();
    const j = JSON.parse(raw);
    if (validState(j)) return j;
    savedStateWarning = 'Saved browser data was invalid or incompatible and has been ignored.';
  } catch (e) {
    savedStateWarning = `Saved browser data could not be read and has been ignored: ${e.message}`;
  }
  return defState();
}
let S = loadState();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; }
  catch (e) { toast('Could not save to browser storage.', 'e'); return false; }
}
function toast(m, t = '') { const d = document.createElement('div'); d.className = t; d.textContent = m; $('#toast').append(d); setTimeout(() => d.remove(), 3500); }

const dayForDate = date => {
  const [y, m, d] = date.split('-').map(Number), w = new Date(y, m - 1, d).getDay();
  return w >= 1 && w <= 5 ? E.DAYS[w - 1] : null;
};
const dayName = () => dayForDate(S.date);
const D = () => S.days[S.date] || (S.days[S.date] = { absent: [], assign: {}, st: {}, hist: [], final: {} });
const ctx = () => ({ teachers: S.data ? S.data.teachers : [], date: S.date, day: dayName(), absent: D().absent, assign: D().assign, st: D().st, cfg: S.cfg });
const slotList = () => E.slots(ctx());
function invalidAllocations() {
  if (!S.data) return [];
  return Object.entries(S.days).flatMap(([date, records]) => {
    const dateCtx = {
      teachers: S.data.teachers, date, day: dayForDate(date), absent: records.absent,
      assign: records.assign, st: records.st, cfg: S.cfg
    };
    return E.slots(dateCtx).filter(slot => slot.invalidSubstitute).map(slot => {
      const substitute = E.byId(dateCtx, slot.invalidSubstitute);
      const reasons = substitute ? E.check(dateCtx, substitute, slot.key).why : ['Teacher is missing from the imported timetable'];
      return { ...slot, reasons: reasons.length ? reasons : ['Assignment is no longer eligible'] };
    });
  });
}

/* ---- allocation actions ---- */
function slotMetadata(key) {
  const [absentTeacher, periodText] = key.split('|'), period = Number(periodText);
  const teacher = E.byId(ctx(), absentTeacher), cell = teacher && dayName() ? E.lookup(teacher, dayName(), period) : null;
  return {
    key, date: S.date, weekday: dayName(), absentTeacher, originalTeacher: absentTeacher,
    subject: teacher ? teacher.subject : '', class: cell ? cell.raw : '',
    classes: cell ? cell.cls : [], period
  };
}
function finalRecord(cls) {
  const value = D().final[cls];
  if (value === true) return { status: 'complete', history: [] };
  return isObject(value) ? value : null;
}
function classAffectedSlots(cls) { return slotList().filter(s => s.classes.includes(cls)); }
function classPendingSlots(cls) { return classAffectedSlots(cls).filter(s => !['Assigned', 'Changed'].includes(s.allocationStatus)); }
function classFinalStatus(cls, pendingCount) {
  const record = finalRecord(cls);
  if (!record) return '';
  if (record.status === 'reopened') return 'Reopened / Editing';
  if (record.status === 'modified') return pendingCount ? `Modified · ${pendingCount} pending` : 'Modified · finalize again';
  return pendingCount ? 'Finalized with pending allocations' : 'Finalized';
}
function isClassFinalized(cls) { return classFinalStatus(cls, classPendingSlots(cls).length) === 'Finalized'; }
function markFinalizationModified(key, action, previousSub, nextSub) {
  const meta = slotMetadata(key), at = new Date().toISOString();
  meta.classes.forEach(cls => {
    const record = finalRecord(cls);
    if (!record) return;
    const history = (record.history || []).slice();
    history.push({
      action, date: S.date, at, absentTeacher: meta.absentTeacher,
      class: meta.class, period: meta.period, previousSub: previousSub || null, nextSub: nextSub || null
    });
    D().final[cls] = { ...record, status: record.status === 'reopened' ? 'reopened' : 'modified', history };
  });
}
function markSlotFinalizations(slots, action, skipKeys) {
  const skipped = new Set(skipKeys || []);
  slots.forEach(s => { if (!skipped.has(s.key)) markFinalizationModified(s.key, action, null, null); });
}
function setAssign(key, sub, kind) {
  const d = D(), snapshot = JSON.stringify(d), prev = { sub: d.assign[key] ? d.assign[key].sub : null, st: d.st[key] || null };
  if (sub) { d.assign[key] = { sub }; d.st[key] = prev.sub ? 'Changed' : 'Assigned'; }
  else { delete d.assign[key]; d.st[key] = 'Unassigned'; }
  const meta = slotMetadata(key), at = new Date();
  d.hist.push({
    id: `${at.getTime()}-${d.hist.length}`, ...meta, prev, next: sub, previousSub: prev.sub,
    nextSub: sub || null, kind, action: !sub ? 'remove' : prev.sub ? 'change' : 'assign',
    ts: at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }), at: at.toISOString()
  });
  markFinalizationModified(key, !sub ? 'allocation removed' : prev.sub ? 'allocation changed' : 'allocation assigned', prev.sub, sub);
  if (!save()) { S.days[S.date] = JSON.parse(snapshot); return false; }
  return true;
}
function undo() {
  const d = D(), h = [...d.hist].reverse().find(x => x.kind !== 'undo' && !x.undone);
  if (!h) return toast('Nothing to undo.');
  if (!slotList().some(s => s.key === h.key)) return toast('Undo rejected: this affected slot is no longer active on the selected date.', 'e');
  const snapshot = JSON.stringify(d);
  const current = { sub: d.assign[h.key] ? d.assign[h.key].sub : null, st: d.st[h.key] || null };
  if (h.prev.sub) {
    const candidate = E.byId(ctx(), h.prev.sub), eligibility = candidate && E.check(ctx(), candidate, h.key);
    if (!eligibility || !eligibility.ok) {
      return toast(`Undo rejected: ${h.prev.sub} is no longer eligible${eligibility && eligibility.why.length ? ' (' + eligibility.why.join('; ') + ')' : ''}.`, 'e');
    }
    d.assign[h.key] = { sub: h.prev.sub };
  } else delete d.assign[h.key];
  if (h.prev.st) d.st[h.key] = h.prev.st; else delete d.st[h.key];
  const at = new Date(), meta = slotMetadata(h.key);
  h.undone = true;
  h.undoneAt = at.toISOString();
  d.hist.push({
    id: `${at.getTime()}-${d.hist.length}`, ...meta, prev: current, next: h.prev.sub,
    previousSub: current.sub, nextSub: h.prev.sub, kind: 'undo', action: 'undo',
    undoOf: h.id || null, ts: at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }), at: at.toISOString()
  });
  markFinalizationModified(h.key, 'allocation undone', current.sub, h.prev.sub);
  if (!save()) { S.days[S.date] = JSON.parse(snapshot); render(); return; }
  render(); toast('Last change undone.');
}
const A = {
  nav: ds => { UI.view = ds.v; $('#side').classList.remove('open'); render(); },
  menu: () => $('#side').classList.toggle('open'),
  pick: () => $('#fi').click(),
  tog: (ds, el) => {
    const a = D().absent, i = a.indexOf(ds.k);
    if (el.checked && i < 0) {
      const affected = Object.keys(D().assign).filter(k => D().assign[k].sub === ds.k);
      if (affected.length && !confirm(`${ds.k} is assigned as a substitute in ${affected.length} slot(s). Marking them absent removes those assignments. Continue?`)) {
        el.checked = false; return;
      }
      a.push(ds.k);
      affected.forEach(k => setAssign(k, null, 'remove'));
      markSlotFinalizations(slotList().filter(s => s.absentTeacher === ds.k), 'absence marked', affected);
    } else if (!el.checked && i >= 0) {
      const ownSlots = slotList().filter(s => s.absentTeacher === ds.k);
      const ownAssignments = Object.keys(D().assign).filter(k => k.startsWith(ds.k + '|'));
      if (ownAssignments.length && !confirm(`${ds.k} has substitutes assigned. Un-marking absence removes those assignments. Continue?`)) { el.checked = true; return; }
      a.splice(i, 1); ownAssignments.forEach(k => setAssign(k, null, 'remove'));
      markSlotFinalizations(ownSlots, 'absence removed', ownAssignments);
    }
    save(); UI.rep = false; render();
  },
  all: () => {
    const newlyAbsent = filtered().filter(t => !D().absent.includes(t.id)).map(t => t.id);
    const affected = Object.keys(D().assign).filter(k => newlyAbsent.includes(D().assign[k].sub));
    if (affected.length && !confirm(`${affected.length} substitute assignment(s) use teachers being marked absent. Remove those assignments and continue?`)) return;
    newlyAbsent.forEach(id => D().absent.push(id));
    affected.forEach(k => setAssign(k, null, 'remove'));
    markSlotFinalizations(slotList().filter(s => newlyAbsent.includes(s.absentTeacher)), 'absence marked', affected);
    save(); UI.rep = false; render();
  },
  clear: () => {
    if (!D().absent.length || confirm('Clear all absences and assignments for this date?')) {
      const d = D(), affectedSlots = slotList(), assignedKeys = Object.keys(d.assign);
      assignedKeys.forEach(k => setAssign(k, null, 'remove'));
      markSlotFinalizations(affectedSlots, 'absences cleared', assignedKeys);
      d.absent = []; d.st = {}; save(); UI.rep = false; render();
    }
  },
  report: () => { if (!D().absent.length) return toast('Select at least one absent teacher.', 'e'); UI.rep = true; render(); },
  goalloc: () => { UI.view = 'alloc'; render(); },
  assign: ds => {
    const current = ctx(), t = E.byId(current, ds.s);
    if (!t) return toast('The selected substitute is not in the imported timetable.', 'e');
    if (!E.slots(current).some(s => s.key === ds.k)) return toast('This affected slot is no longer active. Refresh the allocation list.', 'e');
    const r = E.check(current, t, ds.k);
    if (!r.ok) { toast('Not eligible: ' + r.why.join('; '), 'e'); return render(); }
    if (!setAssign(ds.k, ds.s, 'assign')) return render();
    UI.open['slot:' + ds.k] = false; toast(`${ds.s} assigned to ${ds.k.replace('|', ' period ')}.`, 'g'); render();
  },
  remove: ds => { if (confirm('Remove this substitute assignment?')) { if (setAssign(ds.k, null, 'remove')) UI.open['slot:' + ds.k] = true; render(); } },
  toggleSlot: ds => { const key = 'slot:' + ds.k; UI.open[key] = !UI.open[key]; render(); },
  showSlot: ds => {
    UI.view = 'alloc'; UI.fa = ''; UI.fc = ''; UI.fp = ''; UI.fs = '';
    UI.open['teacher:' + ds.t] = true; UI.open['slot:' + ds.k] = true; render();
  },
  undo,
  tab: ds => { UI.tab = ds.g; render(); },
  viewMode: ds => { UI.timetableView = ds.m; render(); },
  fin: ds => {
    if (!E.classes(S.data.teachers).includes(ds.c)) return toast(`Class ${ds.c} has no timetable allocations in the source workbook.`, 'e');
    const pend = classPendingSlots(ds.c);
    if (pend.length) {
      const summary = pend.map(s => `${s.weekday} P${s.period} · ${s.class} · ${s.absentTeacher}`).join('\n');
      if (!confirm(`Class ${ds.c} has ${pend.length} pending or invalid affected slot(s) on ${S.date}:\n${summary}\n\nOverride and finalize with pending allocations?`)) return;
    }
    const at = new Date(), previous = finalRecord(ds.c), history = (previous && previous.history || []).slice();
    history.push({
      action: pend.length ? 'override-finalize' : 'finalize', date: S.date,
      at: at.toISOString(), pending: pend.length, pendingSlots: pend.map(s => ({ period: s.period, class: s.class, absentTeacher: s.absentTeacher }))
    });
    const snapshot = JSON.stringify(D());
    D().final[ds.c] = { status: pend.length ? 'override' : 'complete', finalizedAt: at.toISOString(), pendingAtFinalization: pend.length, history };
    if (!save()) S.days[S.date] = JSON.parse(snapshot);
    render();
  },
  reopen: ds => {
    const previous = finalRecord(ds.c);
    if (!previous) return toast('This class has no finalization record.', 'e');
    const snapshot = JSON.stringify(D());
    const at = new Date(), history = (previous.history || []).slice();
    history.push({ action: 'reopen', date: S.date, at: at.toISOString(), pending: classPendingSlots(ds.c).length });
    D().final[ds.c] = { ...previous, status: 'reopened', reopenedAt: at.toISOString(), history };
    if (!save()) S.days[S.date] = JSON.parse(snapshot);
    render();
  },
  export: exportXlsx,
  resetDay: () => {
    if (!confirm('Reset absences and allocations for the selected date?')) return;
    const previous = S.days[S.date];
    delete S.days[S.date];
    if (!save()) { if (previous !== undefined) S.days[S.date] = previous; render(); return; }
    render(); toast('Day reset.');
  },
  clearAll: () => {
    if (!confirm('Clear ALL saved data (timetable, settings, allocations) from this browser?')) return;
    try { localStorage.removeItem(KEY); }
    catch (error) { toast(`Could not clear browser storage: ${error.message}`, 'e'); return; }
    S = defState(); savedStateWarning = ''; defaultLoadError = ''; render(); toast('All saved data cleared.');
  },
  confirmImport: () => {
    const previous = S;
    S = { ...S, data: UI.pending, days: {} };
    if (!save()) { S = previous; return; }
    $('#dlg').close(); UI.pending = null; render(); toast(`Timetable imported: ${S.data.teachers.length} teachers.`, 'g');
  },
  closeDlg: () => $('#dlg').close()
};
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (el && A[el.dataset.a] && el.tagName !== 'INPUT') A[el.dataset.a](el.dataset, el); });
document.addEventListener('change', e => { const el = e.target; if (el.tagName === 'INPUT' && el.dataset.a === 'tog') A.tog(el.dataset, el); });
document.addEventListener('toggle', e => {
  const k = e.target.dataset && e.target.dataset.k;
  if (k && UI.open[k] !== e.target.open) {
    UI.open[k] = e.target.open;
    if (k.startsWith('teacher:')) render();
  }
}, true);

/* ---- import ---- */
function showImportError(message) {
  $('#dlg').innerHTML = `<h3>Import failed</h3><div class="warn">${esc(message)}</div><p>The current timetable has not been changed.</p><button class="btn alt" data-a="closeDlg">Close</button>`;
  if (!$('#dlg').open) $('#dlg').showModal();
}

async function importBuffer(buf, fromFile) {
  $('#ld').hidden = false;
  $('#ld p').textContent = 'Reading workbook…';
  await new Promise(r => setTimeout(r, 30));
  try {
    const wb = XLSX.read(buf, { type: 'array' });
    const sheetName = wb.SheetNames.includes('Table 1') ? 'Table 1' : wb.SheetNames[0];
    if (!sheetName || !wb.Sheets[sheetName]) throw new Error('No worksheet was found in the selected workbook.');
    $('#ld p').textContent = `Parsing worksheet "${sheetName}"…`;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null, raw: false });
    const r = E.parseSheet(rows);
    if (r.fatal || !r.teachers.length) throw new Error(r.warnings[0] || 'No teachers found.');
    r.classes = E.schoolClasses(r.teachers);
    const validation = E.validateData(r.teachers);
    if (validation.errors.length) throw new Error(`Workbook validation failed: ${validation.errors.join(' ')}`);
    r.warnings = [...new Set(r.warnings)];
    const data = { teachers: r.teachers, warnings: r.warnings, title: rows[0] && rows[0][0] || '' };
    if (!fromFile) { S.data = data; save(); return; }
    UI.pending = data;
    const subjectCount = E.subjectList(r.teachers).length;
    const entryCount = E.timetableEntryCount(r.teachers);
    const dayPreview = (t, d) => {
      const count = E.P.filter(p => E.lookup(t, d, p)).length;
      return `<details class="day-preview"><summary>${count}/8 scheduled</summary><ol>${E.P.map(p => {
        const c = E.lookup(t, d, p);
        return `<li>Period ${p}: ${c ? esc(c.raw) : '<span class="m">Free</span>'}</li>`;
      }).join('')}</ol></details>`;
    };
    $('#dlg').innerHTML = `<h3>Import preview</h3><p><b>${esc(UI.pending.title)}</b><br>${r.teachers.length} teachers · ${subjectCount} subjects · ${r.classes.length} classes · ${entryCount} timetable entries</p>
    <div class="tw import-preview"><table><thead><tr><th>Teacher Initials</th><th>Subject</th><th>Class Teacher Of</th>${E.DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>${r.teachers.map(t => `<tr><td>${esc(t.id)}</td><td>${esc(t.subject)}</td><td>${esc(t.classTeacherOf || '')}</td>${E.DAYS.map(d => `<td>${dayPreview(t, d)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <h4>Validation warnings (${r.warnings.length})</h4><div class="import-warnings">${r.warnings.map(w => '<div>' + esc(w) + '</div>').join('') || 'None'}</div>
    <p class="warn">Replacing the timetable clears all saved absences and allocations.</p>
    <div class="row"><button class="btn ok" data-a="confirmImport">Confirm import</button><button class="btn alt" data-a="closeDlg">Cancel</button></div>`;
    $('#dlg').showModal();
  } catch (err) { showImportError(err.message); }
  finally { $('#ld').hidden = true; }
}
$('#fi').addEventListener('change', e => {
  const f = e.target.files[0];
  if (f) f.arrayBuffer().then(b => importBuffer(b, true)).catch(err => showImportError(`Could not read the selected workbook: ${err.message}`));
  e.target.value = '';
});
$('#date').addEventListener('change', e => {
  if (!e.target.value) return;
  const previous = S.date;
  S.date = e.target.value;
  if (!save()) S.date = previous;
  UI.rep = false; UI.open = {}; render();
});

/* ---- views ---- */
const NAV = [['dash', 'Dashboard'], ['abs', 'Teacher Absence Management'], ['alloc', 'Substitute Allocation'], ['fin', 'Finalized Timetables'], ['set', 'Settings']];
const filtered = () => S.data.teachers.filter(t => (!UI.q || t.id.toLowerCase().includes(UI.q.toLowerCase())) && (!UI.sf || t.subject === UI.sf));
const slotSt = s => s.allocationStatus;
const stBadge = st => `<span class="badge ${st === 'Assigned' || st === 'Changed' ? 'ok' : 'pen'}">${st}</span>`;

function render() {
  $('#date').value = S.date;
  const dn = dayName();
  $('#wd').className = 'badge' + (dn ? '' : ' bad'); $('#wd').textContent = dn || 'Non-working day';
  $('#nav').innerHTML = NAV.map(([v, l]) => `<button class="${UI.view === v ? 'on' : ''}" data-a="nav" data-v="${v}">${l}</button>`).join('');
  const v = $('#view');
  const savedNotice = savedStateWarning ? `<div class="warn">${esc(savedStateWarning)}</div>` : '';
  if (!S.data) { v.innerHTML = `${savedNotice}<div class="card"><h2>No timetable loaded</h2>${defaultLoadError ? `<p class="warn">${esc(defaultLoadError)}</p>` : ''}<p>Import the school timetable Excel file (Table 1 layout) to begin.</p><button class="btn" data-a="pick">Import timetable</button></div>`; return; }
  const wk = dn ? '' : '<div class="warn">The selected date is a weekend. No timetable is loaded for it; choose Monday–Friday.</div>';
  v.innerHTML = savedNotice + wk + ({ dash: vDash, abs: vAbs, alloc: vAlloc, fin: vFin, set: vSet }[UI.view])();
}

function vDash() {
  const sl = slotList(), assigned = sl.filter(s => ['Assigned', 'Changed'].includes(s.allocationStatus));
  const as = assigned.length, subs = new Set(assigned.map(s => s.substitute)).size;
  const finalizedClasses = E.classes(S.data.teachers)
    .filter(cls => ['IX', 'X', 'XI', 'XII'].includes(cls.split(' ')[0]) && isClassFinalized(cls)).length;
  const st = [
    ['Total teachers', E.teacherList(S.data.teachers).length],
    ['Total subjects', E.subjectList(S.data.teachers).length],
    ['Total classes', E.schoolClasses(S.data.teachers).length],
    ['Total timetable entries', E.timetableEntryCount(S.data.teachers)],
    ['Teachers absent', D().absent.length],
    ['Periods affected', sl.length],
    ['Periods assigned', as],
    ['Periods pending', sl.length - as],
    ['Finalized classes', finalizedClasses],
    ['Substitute teachers used', subs]
  ];
  return `<h2>Dashboard</h2><p>${esc(S.data.title || '')} · <b>${esc(S.date)}</b> ${dayName() || ''}</p><div class="grid">${st.map(([l, n]) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
  <div class="card" style="margin-top:14px"><b>Workflow:</b> 1) pick date → 2) Mark Absences → 3) Substitute Allocation → 4) Finalized Timetables → 5) Export.<br><small class="m">Data is stored in this browser only (localStorage) and does not sync between computers.</small></div>`;
}

function vAbs() {
  const subjects = [...new Set(S.data.teachers.map(t => t.subject))];
  const list = filtered();
  let h = `<h2>Mark Teachers Absent</h2><div class="card"><div class="row"><input id="q" placeholder="Search initials" value="${esc(UI.q)}">
  <select id="sf"><option value="">All subjects</option>${subjects.map(s => `<option ${s === UI.sf ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
  <button class="btn alt" data-a="all">Select all (shown)</button><button class="btn alt" data-a="clear">Clear all</button><b>${D().absent.length} absent</b></div>
  <div class="chips">${list.map(t => `<label class="chip ${D().absent.includes(t.id) ? 'on' : ''}"><input type="checkbox" data-a="tog" data-k="${esc(t.id)}" ${D().absent.includes(t.id) ? 'checked' : ''}><span><b>${esc(t.id)}</b> <small>${esc(t.subject)}${t.classTeacherOf ? ' · CT ' + esc(t.classTeacherOf) : ''}</small></span></label>`).join('')}</div>
  <p><button class="btn" data-a="report">GENERATE ABSENCE REPORT</button></p></div>`;
  if (UI.rep && dayName()) {
    h += D().absent.map(id => {
      const t = E.byId(ctx(), id);
      return `<div class="card"><b>Absent Teacher: ${esc(id)}</b> · ${esc(t.subject)} · ${dayName()}<div class="tw"><table><tr><th>Period</th><th>Class</th><th>Status</th></tr>${E.P.map(p => { const c = t.tt[dayName()][p]; return `<tr><td>${p}</td><td>${c ? esc(c.raw) : 'Free'}</td><td>${c ? '<span class="badge pen">Substitute required</span>' : '<small class="m">No substitute required</small>'}</td></tr>`; }).join('')}</table></div></div>`;
    }).join('') + `<button class="btn" data-a="goalloc">Continue to Substitute Allocation →</button>`;
  }
  return h;
}
document.addEventListener('input', e => { if (e.target.id === 'q') { UI.q = e.target.value; const p = e.target.selectionStart; render(); const q = $('#q'); q.focus(); q.setSelectionRange(p, p); } });
document.addEventListener('change', e => { if (e.target.id === 'sf') { UI.sf = e.target.value; render(); } else if (e.target.dataset.f) { UI[e.target.dataset.f] = e.target.value; render(); } else if (e.target.dataset.cfg) cfgChange(e.target); });

function vAlloc() {
  const c = ctx(), all = slotList();
  const matches = s => (!UI.fc || s.cell.cls.includes(UI.fc)) && (!UI.fp || s.p == UI.fp) &&
    (!UI.fs || (UI.fs === 'Pending' ? ['Pending', 'Unassigned'].includes(slotSt(s))
      : UI.fs === 'Completed' ? ['Assigned', 'Changed'].includes(slotSt(s)) : slotSt(s) === UI.fs));
  const visible = all.filter(s => (!UI.fa || s.absentTeacher === UI.fa) && matches(s));
  const sel = (f, opts, lbl) => `<select data-f="${f}"><option value="">${lbl}</option>${opts.map(o => `<option ${String(o) === UI[f] ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  let h = `<h2>Substitute Allocation</h2><div class="card"><div class="row">${sel('fa', D().absent, 'All absent teachers')}${sel('fc', E.classes(c.teachers), 'All classes')}${sel('fp', E.P, 'All periods')}${sel('fs', ['Pending', 'Completed', 'Assigned', 'Changed', 'Unassigned'], 'All statuses')}
  <button class="btn alt" data-a="undo">↶ Undo last</button></div><small class="m">${all.filter(s => !['Assigned', 'Changed'].includes(s.allocationStatus)).length} pending of ${all.length} slots. Recommendations are recalculated from current assignments.</small></div>`;
  if (all.length) {
    h += `<div class="card"><b>Affected-slot overview</b> <small class="m">${visible.length} of ${all.length} slot(s) match the filters</small>
      <div class="tw allocation-overview"><table><thead><tr><th>Absent Teacher</th><th>Subject</th><th>Day</th><th>Period</th><th>Class</th><th>Assigned Substitute</th><th>Allocation Status</th><th>Action</th></tr></thead><tbody>
      ${visible.map(s => `<tr><td>${esc(s.absentTeacher)}</td><td>${esc(s.subject)}</td><td>${esc(s.weekday)}</td><td>${s.period}</td><td>${esc(s.class)}</td>
        <td>${esc(s.substitute || (s.invalidSubstitute ? `Invalid: ${s.invalidSubstitute}` : '—'))}</td><td>${stBadge(slotSt(s))}</td>
        <td><button class="btn alt sm" data-a="showSlot" data-k="${esc(s.key)}" data-t="${esc(s.absentTeacher)}">${D().assign[s.key] ? 'View assignment' : 'Allocate'}</button></td></tr>`).join('') || '<tr><td colspan="8">No affected slots match these filters.</td></tr>'}
      </tbody></table></div></div>`;
  }
  if (!all.length) h += '<div class="card">No affected periods. Mark absent teachers first.</div>';
  else {
    const groups = (UI.fa ? [UI.fa] : D().absent).map(id => {
      const teacher = E.byId(c, id), teacherSlots = all.filter(s => s.absentTeacher === id);
      const visibleSlots = teacherSlots.filter(matches);
      return { id, teacher, teacherSlots, visibleSlots };
    }).filter(g => g.teacher && (!UI.fc && !UI.fp && !UI.fs || g.visibleSlots.length));
    if (!groups.length) h += '<div class="card">No affected slots match these filters.</div>';
    h += `<div class="teacher-groups">${groups.map(g => {
      const complete = g.teacherSlots.filter(s => ['Assigned', 'Changed'].includes(s.allocationStatus)).length;
      const pending = g.teacherSlots.length - complete;
      const status = !g.teacherSlots.length ? 'No affected periods' : !pending ? 'Fully Allocated' : complete ? 'Partially Allocated' : 'Pending';
      const groupKey = 'teacher:' + g.id, expanded = UI.open[groupKey] === true;
      const rows = expanded ? g.visibleSlots.map(s => {
        const cd = E.candidates(c, s.key, S.cfg.pref), assignment = D().assign[s.key], slotKey = 'slot:' + s.key;
        const slotExpanded = UI.open[slotKey] === true;
        const availability = cd.ok.length ? 'Eligible Candidates Available' : 'No Eligible Candidate';
        const rowStatus = assignment ? slotSt(s) : (slotSt(s) === 'Unassigned' ? 'Unassigned' : 'Pending');
        const availabilityBadge = `<span class="badge ${cd.ok.length ? 'info' : 'pen'}">${availability}</span>`;
        return `<tr><td>P${s.period}</td><td>${esc(s.class)}${s.classes.length ? '' : '<div class="m">Class label needs review</div>'}</td>
          <td>${stBadge(rowStatus)}${assignment ? `<div class="m">Substitute: ${esc(assignment.sub)}</div>` : availabilityBadge}</td>
          <td>${cd.ok.length}</td><td><button class="btn alt sm" data-a="toggleSlot" data-k="${esc(s.key)}">${slotExpanded ? 'Hide' : assignment ? 'View Assignment' : 'View Substitutes'}</button></td></tr>
          ${slotExpanded ? `<tr class="recommendation-row"><td colspan="5">${renderSlotRecommendations(s, c, cd)}</td></tr>` : ''}`;
      }).join('') : '';
      return `<details class="teacher-group" data-k="${esc(groupKey)}" ${expanded ? 'open' : ''}><summary>
        <span><b>Absent Teacher: ${esc(g.id)}</b><small>${esc(g.teacher.subject)} · ${g.teacherSlots.length} affected period${g.teacherSlots.length === 1 ? '' : 's'}</small></span>
        <span class="teacher-counts"><b>${complete} completed</b><b>${pending} pending</b></span>
        <span class="badge ${status === 'Fully Allocated' ? 'ok' : status === 'Partially Allocated' ? 'info' : 'pen'}">${status}</span>
      </summary>${expanded ? `<div class="teacher-group-body"><p><b>${esc(g.id)} – Affected Timetable</b> · ${esc(S.date)} · ${esc(c.day || 'Non-working day')}</p>
        ${g.visibleSlots.length ? `<div class="tw"><table class="allocation-table"><thead><tr><th>Period</th><th>Class</th><th>Status</th><th>Suggested Teachers</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div>`
          : '<p class="m">No affected periods match these filters.</p>'}
      </div>` : ''}</details>`;
    }).join('')}</div>`;
  }
  const hist = D().hist.slice(-15).reverse();
  h += `<div class="card"><b>Assignment history</b> <small class="m">(latest 15)</small>${hist.map(x => {
    const meta = x.class ? x : slotMetadata(x.key);
    const absentTeacher = x.absentTeacher || x.key.split('|')[0], period = x.period || x.key.split('|')[1];
    const before = x.previousSub !== undefined ? x.previousSub : x.prev.sub, after = x.nextSub !== undefined ? x.nextSub : x.next;
    return `<div>${esc(x.ts)} · ${esc(x.date || S.date)} · ${esc(absentTeacher)} · ${esc(meta.class || 'class needs review')} · P${esc(period)}: ${esc(before || '—')} → ${esc(after || '—')} (${esc(x.action || x.kind)})${x.undone ? ' · undone' : ''}</div>`;
  }).join('') || '<div class="m">None yet.</div>'}</div>`;
  return h;
}

function renderSlotRecommendations(s, c, cd) {
  const assignment = D().assign[s.key];
  return `<div class="slot-recommendations"><p><b>${esc(s.absentTeacher)} · ${esc(s.subject)}</b> · ${esc(s.date)} · ${esc(s.weekday)} P${s.period} · ${esc(s.class)}</p>
    ${s.classes.length ? '' : '<div class="warn">The workbook class label could not be normalized. Verify it before finalizing.</div>'}
    ${assignment ? `<p class="current-assignment"><span class="badge ${['Assigned', 'Changed'].includes(s.allocationStatus) ? 'ok' : 'pen'}">${['Assigned', 'Changed'].includes(s.allocationStatus) ? 'Assigned' : 'Invalid / pending'}: ${esc(assignment.sub)}</span> <button class="btn red sm" data-a="remove" data-k="${esc(s.key)}">Remove assignment</button></p>` : ''}
    <b>Eligible teachers (${cd.ok.length})</b>
    <div class="tw"><table><thead><tr><th>Teacher</th><th>Subject</th><th>Existing periods</th><th>Remaining capacity</th><th>Free periods</th><th>Consecutive periods</th><th></th></tr></thead><tbody>
      ${cd.ok.map(x => {
        const current = assignment && assignment.sub === x.t.id, load = x.r.load + (current ? 1 : 0);
        return `<tr><td><b>${esc(x.t.id)}</b>${cd.sameSubject(x) === 0 ? ' <span class="badge">same subject</span>' : ''}</td><td>${esc(x.t.subject)}</td><td>${load}</td><td>${Math.max(0, S.cfg.maxDaily - load)}</td><td>${x.r.free.join(', ') || '—'}</td><td>${x.r.run}/${S.cfg.maxConsec} after assignment</td><td>${current ? '<span class="badge ok">Current</span>' : `<button class="btn sm" data-a="assign" data-k="${esc(s.key)}" data-s="${esc(x.t.id)}">ASSIGN THIS TEACHER</button>`}</td></tr>`;
      }).join('') || '<tr><td colspan="7">No eligible teacher. Review the limits or class label.</td></tr>'}
    </tbody></table></div>
    <details class="rejected-candidates"><summary>Not eligible (${cd.no.length})</summary><div class="tw"><table><thead><tr><th>Teacher</th><th>Reason</th></tr></thead><tbody>${cd.no.map(x => `<tr><td>${esc(x.t.id)}</td><td>${esc(x.r.why.join('; '))}</td></tr>`).join('')}</tbody></table></div></details>
  </div>`;
}

function cellHtml(c, cls, d, p) {
  const en = E.entries(c, cls, d, p);
  if (!en.length) return '<td class="fr">—</td>';
  const k = en.some(x => x.type === 'pend') ? 'pend' : en.some(x => x.type === 'sub') ? 'sub' : 'reg';
  return `<td class="${k}">${en.map(timetableEntryHtml).join('')}</td>`;
}
function timetableEntryHtml(entry) {
  const badge = entry.type === 'sub' ? 'ok' : entry.type === 'pend' ? 'pen' : '';
  return `<div class="timetable-entry"><b>${esc(entry.subject)}</b>
    <span>Original teacher: <span class="${entry.type === 'reg' ? '' : 'absent-teacher'}">${esc(entry.originalTeacher)}</span></span>
    <span>Substitute: ${esc(entry.substitute || '—')}</span>
    <span class="badge ${badge}">${esc(entry.status)}</span></div>`;
}
function dailyTimetable(c, cls) {
  if (!c.day) return '<div class="warn">Select a Monday–Friday date to view its daily timetable.</div>';
  const rows = E.P.map(p => {
    const entries = E.entries(c, cls, c.day, p);
    if (!entries.length) return `<tr><th>${p}</th><td>—</td><td>—</td><td>—</td><td><span class="m">Free</span></td></tr>`;
    return entries.map((entry, i) => `<tr>${i ? '' : `<th rowspan="${entries.length}">${p}</th>`}
      <td class="${entry.type}">${esc(entry.subject)}</td><td class="${entry.type} ${entry.type === 'reg' ? '' : 'absent-teacher'}">${esc(entry.originalTeacher)}</td>
      <td class="${entry.type}">${esc(entry.substitute || '—')}</td><td class="${entry.type}"><span class="badge ${entry.type === 'sub' ? 'ok' : entry.type === 'pend' ? 'pen' : ''}">${esc(entry.status)}</span></td></tr>`).join('');
  }).join('');
  return `<div class="tw"><table class="daily-timetable"><thead><tr><th>Period</th><th>Subject</th><th>Original Teacher</th><th>Assigned Substitute</th><th>Allocation Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function vFin() {
  const c = ctx(), classes = E.schoolClasses(c.teachers), grades = ['IX', 'X', 'XI', 'XII'];
  if (!grades.includes(UI.tab)) UI.tab = 'IX';
  const visibleClasses = classes.filter(x => x.split(' ')[0] === UI.tab);
  let h = `<h2>Finalized Class Timetables</h2><div class="card"><div class="row"><div class="tabs" style="margin:0">${grades.map(g => `<button class="${g === UI.tab ? 'on' : ''}" data-a="tab" data-g="${g}">Class ${g}</button>`).join('')}</div>
    <div class="tabs view-switch" style="margin:0"><button class="${UI.timetableView === 'daily' ? 'on' : ''}" data-a="viewMode" data-m="daily">Daily view</button><button class="${UI.timetableView === 'weekly' ? 'on' : ''}" data-a="viewMode" data-m="weekly">Weekly view</button></div>
    <button class="btn ok" data-a="export">EXPORT FINALIZED TIMETABLES TO EXCEL</button></div>
  <div class="legend"><span class="badge">Regular</span><span class="badge ok">Substituted</span><span class="badge pen">Pending</span>
  <span class="badge bad">Absent original teacher</span> Selected date: <b>${esc(S.date)} · ${esc(c.day || 'Non-working day')}</b>. Weekly view applies substitutions to the selected weekday only.</div></div>`;
  h += visibleClasses.map(cls => {
    const pend = classPendingSlots(cls).length;
    const record = finalRecord(cls), status = classFinalStatus(cls, pend), hasSchedule = E.classes(c.teachers).includes(cls);
    const statusClass = status === 'Finalized' ? 'ok' : status.indexOf('pending') >= 0 ? 'pen' : status ? 'info' : '';
    const history = record && record.history || [];
    const timetable = !hasSchedule
      ? '<div class="warn">This class appears in class-teacher data, but the workbook has no regular timetable allocations for it.</div>'
      : UI.timetableView === 'daily'
        ? dailyTimetable(c, cls)
        : `<div class="tw"><table class="weekly-timetable"><thead><tr><th>Period</th>${E.DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>${E.P.map(p => `<tr><th>${p}</th>${E.DAYS.map(d => cellHtml(c, cls, d, p)).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<div class="card"><div class="row"><b style="font-size:16px">${esc(cls)}</b>
      ${status ? `<span class="badge ${statusClass}">${esc(status)}</span>` : ''}
      ${pend ? `<span class="badge pen">${pend} pending slot(s)</span>` : ''}
      ${hasSchedule && status !== 'Finalized' ? `<button class="btn sm" data-a="fin" data-c="${esc(cls)}">${record ? 'Finalize again' : 'Finalize class'}</button>` : ''}
      ${hasSchedule && record && record.status !== 'reopened' ? `<button class="btn alt sm" data-a="reopen" data-c="${esc(cls)}">Reopen / Edit</button>` : ''}
    </div>
    ${UI.timetableView === 'daily' ? `<p><b>${esc(S.date)} · ${esc(c.day || 'Non-working day')}</b></p>` : ''}
    ${timetable}
    ${history.length ? `<details class="final-history"><summary>Finalization and modification history (${history.length})</summary><ol>${history.slice().reverse().map(x => `<li>${esc(x.at)} · ${esc(x.date || S.date)} · ${esc(x.action)}${x.pending ? ` · ${x.pending} pending` : ''}${x.absentTeacher ? ` · ${esc(x.absentTeacher)} ${esc(x.class || '')} P${esc(x.period)}` : ''}</li>`).join('')}</ol></details>` : ''}
    </div>`;
  }).join('') || `<div class="card">No Class ${esc(UI.tab)} classes were found in the imported workbook.</div>`;
  return h;
}

function cfgChange(el) {
  const previous = { ...S.cfg };
  if (el.dataset.cfg === 'pref') S.cfg.pref = el.checked;
  else if (/^[1-8]$/.test(el.value)) S.cfg[el.dataset.cfg] = Number(el.value);
  else { toast('Enter a whole number from 1 to 8.', 'e'); return render(); }
  if (!save()) { S.cfg = previous; render(); return; }
  render();
  toast('Setting applied; suggestions recalculated.', 'g');
}
function vSet() {
  const w = S.data.warnings || [];
  const conflicts = invalidAllocations();
  return `<h2>Settings &amp; Excel</h2><div class="card"><div class="row"><label>Max daily periods <input type="number" min="1" max="8" data-cfg="maxDaily" value="${S.cfg.maxDaily}" style="width:70px"></label>
  <label>Max consecutive periods <input type="number" min="1" max="8" data-cfg="maxConsec" value="${S.cfg.maxConsec}" style="width:70px"></label>
  <label><input type="checkbox" data-cfg="pref" ${S.cfg.pref ? 'checked' : ''}> Rank same-subject teachers first</label></div>
  <small class="m">Defaults: 5 daily, 2 consecutive. Changes apply immediately to suggestions. Existing assignments are checked against the new limits and are never silently removed.</small></div>
  ${conflicts.length ? `<div class="warn"><b>${conflicts.length} saved allocation(s) conflict with the current rules.</b> They remain recorded but count as pending and cannot be treated as active cover. Resolve them on Substitute Allocation.${conflicts.map(s => `<div>${esc(s.date)} · ${esc(s.absentTeacher)} · ${esc(s.class)} P${s.period} · ${esc(s.invalidSubstitute)}: ${esc(s.reasons.join('; '))}</div>`).join('')}</div>` : ''}
  <div class="card"><div class="row"><button class="btn" data-a="pick">Import / replace timetable</button><button class="btn" data-a="export">Export finalized timetables</button><button class="btn red" data-a="resetDay">Reset ${esc(S.date)} allocations</button><button class="btn red" data-a="clearAll">Clear all saved data</button></div>
  <small class="m">All data stays in this browser (localStorage); it does not sync between computers. Excel export includes the selected date's timetable and allocation summary as a daily backup.</small></div>
  <div class="card"><b>Import validation (${w.length})</b><div style="max-height:180px;overflow:auto">${w.map(x => `<div>${esc(x)}</div>`).join('') || 'No issues.'}</div></div>
  <div class="card"><b>Imported teachers (${S.data.teachers.length})</b><div class="tw" style="max-height:320px;overflow:auto"><table><tr><th>Initials</th><th>Subject</th><th>Class teacher of</th><th>Periods/day Mon–Fri</th></tr>${S.data.teachers.map(t => `<tr><td>${esc(t.id)}</td><td>${esc(t.subject)}</td><td>${esc(t.classTeacherOf || '')}</td><td>${E.DAYS.map(d => E.P.filter(p => t.tt[d][p]).length).join(' · ')}</td></tr>`).join('')}</table></div></div>`;
}

function exportEntryText(entry) {
  const marker = entry.type === 'sub' ? '🟩 SUBSTITUTED' : entry.type === 'pend' ? '🟧 PENDING / NOT ASSIGNED' : 'REGULAR';
  return `${marker} · ${entry.subject} · Original: ${entry.originalTeacher} · Substitute: ${entry.substitute || '—'}`;
}

/* ---- Excel export (same engine output as on-screen) ---- */
function exportXlsx() {
  if (!S.data) return toast('No timetable loaded.', 'e');
  if (typeof XLSX === 'undefined') return toast('Excel export is unavailable because the SheetJS library did not load.', 'e');
  try {
    const c = ctx(), cl = E.classes(c.teachers), wb = XLSX.utils.book_new();
    ['IX', 'X', 'XI', 'XII'].forEach(g => {
      const cs = cl.filter(x => x.split(' ')[0] === g);
      const rows = [
        [`DPS Ranipur – Finalized Timetable – Class ${g}`],
        [`Selected date: ${S.date} · Weekday: ${c.day || 'non-working day'} · Substitutions apply to this weekday only`],
        ['Legend: 🟩 substituted · 🟧 pending/not assigned · REGULAR · FREE'], []
      ];
      cs.forEach(cls => {
        const pending = classPendingSlots(cls).length;
        rows.push([`Class ${cls}`], [`Finalization: ${classFinalStatus(cls, pending) || 'Not finalized'}`], ['Period', ...E.DAYS]);
        E.P.forEach(p => rows.push([p, ...E.DAYS.map(d => {
          const entries = E.entries(c, cls, d, p);
          return entries.length ? entries.map(exportEntryText).join(' | ') : 'FREE';
        })]));
        rows.push([]);
      });
      if (!cs.length) rows.push([`No Class ${g} timetable allocations exist in the imported workbook.`]);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = [{ wch: 9 }, ...E.DAYS.map(() => ({ wch: 48 }))];
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: E.DAYS.length } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: E.DAYS.length } },
        { s: { r: 2, c: 0 }, e: { r: 2, c: E.DAYS.length } }];
      XLSX.utils.book_append_sheet(wb, ws, 'Class ' + g);
    });
    const sum = [['Date', 'Day', 'Absent Teacher', 'Subject', 'Class', 'Period', 'Assigned Substitute', 'Allocation Status']];
    slotList().forEach(s => sum.push([
      S.date, c.day || 'Non-working day', s.absentTeacher, s.subject, s.cell.raw, s.period,
      s.substitute || (s.invalidSubstitute ? `Invalid: ${s.invalidSubstitute}` : '—'), slotSt(s)
    ]));
    const ws2 = XLSX.utils.aoa_to_sheet(sum);
    ws2['!cols'] = [14, 16, 18, 20, 24, 9, 22, 22].map(w => ({ wch: w }));
    ws2['!autofilter'] = { ref: `A1:H${sum.length}` };
    XLSX.utils.book_append_sheet(wb, ws2, 'Substitution Summary');
    XLSX.writeFile(wb, `DPS_Ranipur_Finalized_Timetables_${S.date}.xlsx`);
    toast('Excel exported.', 'g');
  } catch (error) {
    toast(`Excel export failed: ${error.message}`, 'e');
  }
}

/* ---- boot ---- */
(async function () {
  if (!S.data) {
    try {
      const r = await fetch('Time_Table_SW.xlsx');
      if (!r.ok) throw new Error(`Bundled workbook request failed (${r.status}).`);
      await importBuffer(await r.arrayBuffer(), false);
    } catch (e) {
      defaultLoadError = `The bundled timetable could not be loaded automatically (${e.message}). Open this site through HTTP(S), or import the workbook manually.`;
    }
  }
  render();
})();
