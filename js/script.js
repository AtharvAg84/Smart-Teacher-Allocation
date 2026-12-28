/* DPS Ranipur – UI, state & persistence. Rules live in engine.js */
const E = window.Engine, KEY = 'dpsr_v1', SIDEBAR_KEY = 'dpsr_sidebar_collapsed', $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const defState = () => ({ v: 1, data: null, cfg: { maxDaily: 5, maxConsec: 2, pref: true }, date: today(), days: {} });
const UI = { view: 'dash', q: '', sf: '', fa: '', fc: '', fp: '', fs: '', allocOpen: '', tab: 'IX', timetableView: 'weekly', pending: null, reportPending: [] };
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
function loadSidebarPreference() {
  try { return localStorage.getItem(SIDEBAR_KEY) === 'true'; }
  catch (error) { setTimeout(() => toast(`Could not read sidebar preference: ${error.message}`, 'e'), 0); return false; }
}
let sidebarCollapsed = loadSidebarPreference(), mobileSidebarOpen = false;
function applySidebar() {
  const mobile = window.matchMedia('(max-width: 800px)').matches, side = $('#side'), menu = $('#menu');
  document.body.classList.toggle('sidebar-collapsed', !mobile && sidebarCollapsed);
  side.classList.toggle('open', mobile && mobileSidebarOpen);
  const expanded = mobile ? mobileSidebarOpen : !sidebarCollapsed;
  menu.setAttribute('aria-expanded', String(expanded));
  menu.setAttribute('aria-label', expanded ? 'Close navigation' : 'Open navigation');
}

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
  nav: ds => {
    if (ds.v === 'report') {
      const pending = reportPendingSlots();
      UI.reportPending = pending;
      if (pending.length) { UI.view = 'report'; mobileSidebarOpen = false; render(); return; }
    }
    UI.view = ds.v; mobileSidebarOpen = false; render();
  },
  menu: () => {
    if (window.matchMedia('(max-width: 800px)').matches) mobileSidebarOpen = !mobileSidebarOpen;
    else {
      sidebarCollapsed = !sidebarCollapsed;
      try { localStorage.setItem(SIDEBAR_KEY, String(sidebarCollapsed)); }
      catch (error) { toast(`Could not save sidebar preference: ${error.message}`, 'e'); }
    }
    applySidebar();
  },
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
    save(); render();
  },
  all: () => {
    const newlyAbsent = filtered().filter(t => !D().absent.includes(t.id)).map(t => t.id);
    const affected = Object.keys(D().assign).filter(k => newlyAbsent.includes(D().assign[k].sub));
    if (affected.length && !confirm(`${affected.length} substitute assignment(s) use teachers being marked absent. Remove those assignments and continue?`)) return;
    newlyAbsent.forEach(id => D().absent.push(id));
    affected.forEach(k => setAssign(k, null, 'remove'));
    markSlotFinalizations(slotList().filter(s => newlyAbsent.includes(s.absentTeacher)), 'absence marked', affected);
    save(); render();
  },
  clear: () => {
    if (!D().absent.length || confirm('Clear all absences and assignments for this date?')) {
      const d = D(), affectedSlots = slotList(), assignedKeys = Object.keys(d.assign);
      assignedKeys.forEach(k => setAssign(k, null, 'remove'));
      markSlotFinalizations(affectedSlots, 'absences cleared', assignedKeys);
      d.absent = []; d.st = {}; save(); render();
    }
  },
  proceed: () => {
    if (!D().absent.length) return toast('Select at least one absent teacher.', 'e');
    UI.view = 'alloc'; UI.allocOpen = ''; mobileSidebarOpen = false; render();
  },
  reportAlloc: () => { UI.view = 'alloc'; mobileSidebarOpen = false; render(); },
  reportPdf: downloadReportPdf,
  reportImage: downloadReportImage,
  reportExcel: downloadReportExcel,
  copyWhatsapp: copyWhatsappMessage,
  assign: ds => {
    const current = ctx(), t = E.byId(current, ds.s);
    if (!t) return toast('The selected substitute is not in the imported timetable.', 'e');
    if (!E.slots(current).some(s => s.key === ds.k)) return toast('This affected slot is no longer active. Refresh the allocation list.', 'e');
    const r = E.check(current, t, ds.k);
    if (!r.ok) { toast('Not eligible: ' + r.why.join('; '), 'e'); return render(); }
    if (!setAssign(ds.k, ds.s, 'assign')) return render();
    UI.allocOpen = ''; toast(`${ds.s} assigned to ${ds.k.replace('|', ' period ')}.`, 'g'); render();
  },
  remove: ds => { if (setAssign(ds.k, null, 'remove')) { UI.allocOpen = ''; render(); } },
  allocToggle: ds => { UI.allocOpen = UI.allocOpen === ds.k ? '' : ds.k; render(); },
  allocClose: () => { UI.allocOpen = ''; render(); },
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
document.addEventListener('click', e => {
  const popover = e.target.closest('.period-popover');
  const toggle = e.target.closest('[data-a="allocToggle"]');
  if (UI.allocOpen && !popover && !(toggle && toggle.dataset.k === UI.allocOpen)) {
    UI.allocOpen = '';
    const openPopover = document.querySelector('.period-popover');
    const openCell = document.querySelector('.period-cell.period-open');
    if (openPopover) openPopover.remove();
    if (openCell) openCell.classList.remove('period-open');
  }
  const el = e.target.closest('[data-a]');
  if (el && A[el.dataset.a] && el.tagName !== 'INPUT') A[el.dataset.a](el.dataset, el);
});
document.addEventListener('change', e => { const el = e.target; if (el.tagName === 'INPUT' && el.dataset.a === 'tog') A.tog(el.dataset, el); });
window.addEventListener('resize', applySidebar);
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
  UI.allocOpen = ''; render();
});

/* ---- views ---- */
const NAV = [['dash', 'Dashboard'], ['abs', 'Teacher Absence Management'], ['alloc', 'Substitute Allocation'], ['report', 'Finalized Report'], ['fin', 'Finalized Timetables'], ['set', 'Settings']];
const filtered = () => S.data.teachers.filter(t =>
  (!UI.q || t.id.toLowerCase().includes(UI.q.toLowerCase()) || t.subject.toLowerCase().includes(UI.q.toLowerCase())) &&
  (!UI.sf || t.subject === UI.sf));
const slotSt = s => s.allocationStatus;
const reportPendingSlots = () => slotList().filter(s => !['Assigned', 'Changed'].includes(s.allocationStatus));
function classTeacherNames(slot) {
  if (!slot.classes || !slot.classes.length) return '';
  const names = [];
  slot.classes.forEach(cls => {
    S.data.teachers.forEach(t => {
      if (t.classTeacherOf) {
        const ctClasses = E.parseClasses(t.classTeacherOf).cls;
        if (ctClasses.includes(cls) && !names.includes(t.id)) names.push(t.id);
      }
    });
  });
  return names.join(' / ');
}
function reportDutyRows() {
  const assigned = slotList().filter(s => ['Assigned', 'Changed'].includes(s.allocationStatus) && s.substitute);
  const byTeacher = new Map();
  assigned.forEach(slot => {
    if (!byTeacher.has(slot.substitute)) byTeacher.set(slot.substitute, []);
    byTeacher.get(slot.substitute).push(slot);
  });
  return [...byTeacher.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, slots]) => ({ name, slots }));
}
function periodSheetLabel(period) {
  return { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII' }[period] || '';
}
function formatReportDate() {
  const [y, m, d] = S.date.split('-');
  return `${d}-${m}-${y}`;
}
function whatsappReportMessage(rows) {
  const lines = [
    'DELHI PUBLIC SCHOOL RANIPUR',
    'ARRANGEMENT SHEET',
    `DAY: ${(dayName() || '').toUpperCase()}`,
    `DATE: ${formatReportDate()}`
  ];
  lines.push('', 'TEACHER ON E-BOT / DUTY');
  rows.forEach(row => {
    const periods = row.slots.map(slot => `P${slot.period}: ${slot.cell.raw}${classTeacherNames(slot) ? ' (CT: ' + classTeacherNames(slot) + ')' : ''}`).join(', ');
    lines.push(`- ${row.name}: ${periods}`);
  });
  if (!rows.length) lines.push('- No substitute duties allocated.');
  return lines.join('\n');
}
function render() {
  $('#date').value = S.date;
  const dn = dayName();
  $('#wd').className = 'badge' + (dn ? '' : ' bad'); $('#wd').textContent = dn || 'Non-working day';
  $('#nav').innerHTML = NAV.map(([v, l]) => `<button class="${UI.view === v ? 'on' : ''}" data-a="nav" data-v="${v}">${l}</button>`).join('');
  const v = $('#view');
  v.dataset.view = UI.view;
  applySidebar();
  const savedNotice = savedStateWarning ? `<div class="warn">${esc(savedStateWarning)}</div>` : '';
  if (!S.data) { v.innerHTML = `${savedNotice}<div class="card"><h2>No timetable loaded</h2>${defaultLoadError ? `<p class="warn">${esc(defaultLoadError)}</p>` : ''}<p>Import the school timetable Excel file (Table 1 layout) to begin.</p><button class="btn" data-a="pick">Import timetable</button></div>`; return; }
  const wk = dn ? '' : '<div class="warn">The selected date is a weekend. No timetable is loaded for it; choose Monday–Friday.</div>';
  v.innerHTML = savedNotice + wk + ({ dash: vDash, abs: vAbs, alloc: vAlloc, report: vReport, fin: vFin, set: vSet }[UI.view])();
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
  const subjects = E.subjectList(S.data.teachers);
  const list = filtered();
  const groups = new Map();
  list.forEach(t => {
    if (!groups.has(t.subject)) groups.set(t.subject, []);
    groups.get(t.subject).push(t);
  });
  const teacherChip = t => `<label class="chip ${D().absent.includes(t.id) ? 'on' : ''}"><input type="checkbox" data-a="tog" data-k="${esc(t.id)}" ${D().absent.includes(t.id) ? 'checked' : ''}><span><b>${esc(t.id)}</b>${t.classTeacherOf ? ` <small>CT ${esc(t.classTeacherOf)}</small>` : ''}</span></label>`;
  const groupedTeachers = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([subject, teachers]) => {
    const sortedTeachers = teachers.slice().sort((a, b) => a.id.localeCompare(b.id));
    return `<section class="teacher-group"><h3 class="teacher-group-heading">${esc(subject)}<span>${sortedTeachers.length} teacher${sortedTeachers.length === 1 ? '' : 's'}</span></h3>
      <div class="teacher-group-teachers chips">${sortedTeachers.map(teacherChip).join('')}</div></section>`;
  }).join('');
  let h = `<h2>Mark Teachers Absent</h2><div class="card"><div class="row"><input id="q" placeholder="Search teachers or subjects" value="${esc(UI.q)}">
  <select id="sf"><option value="">All subjects</option>${subjects.map(s => `<option ${s === UI.sf ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
  <button class="btn alt" data-a="all">Select all (shown)</button><button class="btn alt" data-a="clear">Clear all</button><b>${D().absent.length} absent</b></div>
  <div class="teacher-groups">${groupedTeachers || '<p class="empty-allocation">No teachers match this search or subject.</p>'}</div>
  <p><button class="btn" data-a="proceed" ${D().absent.length ? '' : 'disabled'}>PROCEED TO SUBSTITUTION</button></p></div>`;
  return h;
}

function vReport() {
  const pending = reportPendingSlots();
  if (pending.length) {
    return `<h2>FINALIZED REPORT</h2>
      <p>Selected date: <b>${esc(S.date)}</b> · <b>${esc(dayName() || 'Non-working day')}</b></p>
      <div class="card report-warning">
        <h3>Some substitute allocations are still pending.</h3>
        <p>Please complete the following allocations before generating the Finalized Report.</p>
        <div class="tw"><table><thead><tr><th>Absent Teacher</th><th>Subject</th><th>Class</th><th>Period</th></tr></thead>
          <tbody>${pending.map(s => `<tr><td>${esc(s.absentTeacher)}</td><td>${esc(s.subject)}</td><td>${esc(s.cell.raw)}</td><td>P${s.period}</td></tr>`).join('')}</tbody>
        </table></div>
        <button class="btn" data-a="reportAlloc">GO TO SUBSTITUTION ALLOCATION</button>
      </div>`;
  }

  const rows = reportDutyRows();
  const periodHeaders = ['I NR.', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'II HR'];
  const rowCount = Math.max(12, rows.length);
  const dutyRows = Array.from({ length: rowCount }, (_, i) => {
    const row = rows[i];
    const cells = periodHeaders.map((label, groupIndex) => {
      if (groupIndex === 0 || groupIndex === 9) return '<td class="report-half"></td><td class="report-half"></td>';
      const period = groupIndex;
      const slot = row ? row.slots.find(s => s.period === period) : null;
      return `<td class="report-half report-class">${slot ? esc(slot.cell.raw) : ''}</td><td class="report-half report-teacher">${slot ? esc(classTeacherNames(slot)) : ''}</td>`;
    }).join('');
    return `<tr><td class="report-sno">${i < rows.length ? i + 1 : ''}</td><td class="report-duty-name">${row ? esc(row.name) : ''}</td>${cells}</tr>`;
  }).join('');
  const bottomRows = [
    'CANTEEN DUTY',
    'CCTV DUTY',
    'MASTER ON DUTY',
    'CLASSES:',
    'MASTER ON DUTY',
    'CLASSES:',
    'TEACHER ON MOD DUTY',
    'ROUND DUTY NO & IDDT'
  ].map((label, i) => `<tr class="${i === 0 ? 'report-canteen' : ''}"><td colspan="2" class="report-bottom-label">${label}</td>${'<td colspan="2"></td>'.repeat(10)}</tr>`).join('');
  const whatsapp = whatsappReportMessage(rows);

  return `<h2>FINALIZED REPORT</h2>
    <p>Selected date: <b>${esc(S.date)}</b> · <b>${esc(dayName() || 'Non-working day')}</b></p>
    <div class="report-actions card">
      <button class="btn" data-a="reportPdf">Download PDF</button>
      <button class="btn alt" data-a="reportImage">Download Image</button>
      <button class="btn alt" data-a="reportExcel">Download Excel</button>
    </div>
    <div class="report-preview-wrap">
      <div id="reportSheet" class="report-sheet">
        <div class="report-school">DELHI PUBLIC SCHOOL RANIPUR</div>
        <div class="report-title">ARRANGEMENT SHEET</div>
        <div class="report-meta"><span>DAY: <b>${esc((dayName() || '').toUpperCase())}</b></span><span>DATE: <b>${esc(formatReportDate())}</b></span></div>
        <table class="report-table" aria-label="Finalized arrangement sheet">
          <thead>
            <tr><th rowspan="2" class="report-sno">S.NO.</th><th rowspan="2" class="report-duty-name">TEACHER ON<br>E-BOT / DUTY</th>${periodHeaders.map(h => `<th colspan="2">${esc(h)}<br><small>PERIOD</small></th>`).join('')}</tr>
            <tr>${periodHeaders.map(() => '<th>CLASS</th><th>TEACHER</th>').join('')}</tr>
          </thead>
          <tbody>${dutyRows}${bottomRows}</tbody>
        </table>
        <div class="report-note">NOTE: IT IS A MUST FOR STUDENTS TO SHOW THEIR DUTY PASS TO MASTER ON DUTY WHILE GOING OUT FOR WATER ETC.<br>DURING TEACHING PERIOD NO STUDENT IS ALLOWED TO COME OUT OF THE CLASS WITHOUT PRIOR PERMISSION OF THE<br>SUBJECT TEACHER IN ANY REGULAR PERIOD OR ARRANGEMENT PERIOD.</div>
        <div class="report-footer"><b>I/C TIME TABLE</b><span></span></div>
      </div>
    </div>
    <div class="card whatsapp-card">
      <h3>WHATSAPP MESSAGE</h3>
      <textarea id="whatsappMessage" readonly>${esc(whatsapp)}</textarea>
      <button class="btn ok" data-a="copyWhatsapp">COPY WHATSAPP MESSAGE</button>
    </div>`;
}

document.addEventListener('input', e => { if (e.target.id === 'q') { UI.q = e.target.value; const p = e.target.selectionStart; render(); const q = $('#q'); q.focus(); q.setSelectionRange(p, p); } });
document.addEventListener('change', e => { if (e.target.id === 'sf') { UI.sf = e.target.value; render(); } else if (e.target.dataset.f) { UI[e.target.dataset.f] = e.target.value; render(); } else if (e.target.dataset.cfg) cfgChange(e.target); });

function vAlloc() {
  const c = ctx(), all = slotList();
  const assigned = all.filter(s => ['Assigned', 'Changed'].includes(slotSt(s)));
  const matches = s => (!UI.fc || s.cell.cls.includes(UI.fc)) && (!UI.fp || s.p == UI.fp) &&
    (!UI.fs || (UI.fs === 'Pending' ? ['Pending', 'Unassigned'].includes(slotSt(s))
      : UI.fs === 'Completed' ? ['Assigned', 'Changed'].includes(slotSt(s)) : slotSt(s) === UI.fs));
  const sel = (f, opts, lbl) => `<select data-f="${f}"><option value="">${lbl}</option>${opts.map(o => `<option ${String(o) === UI[f] ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  const slotsByKey = new Map(all.map(s => [s.key, s]));
  const teacherIds = UI.fa ? [UI.fa] : D().absent;
  const matchedCount = all.filter(s => (!UI.fa || s.absentTeacher === UI.fa) && matches(s)).length;
  let h = `<h2>Substitute Allocation</h2>
    <p class="allocation-date">Selected date: <b>${esc(S.date)}</b> · <b>${esc(c.day || 'Non-working day')}</b></p>
    <div class="allocation-summary">
      <div class="stat"><b>${D().absent.length}</b><span>Absent teachers</span></div>
      <div class="stat"><b>${all.length}</b><span>Affected periods</span></div>
      <div class="stat"><b>${assigned.length}</b><span>Allocated periods</span></div>
      <div class="stat"><b>${all.length - assigned.length}</b><span>Pending periods</span></div>
    </div>
    <div class="card allocation-filter-card"><div class="row allocation-filters">
      ${sel('fa', D().absent, 'All absent teachers')}${sel('fc', E.classes(c.teachers), 'All classes')}${sel('fp', E.P, 'All periods')}
      ${sel('fs', ['Pending', 'Completed', 'Assigned', 'Changed', 'Unassigned'], 'All statuses')}
      <button class="btn alt" data-a="undo">↶ Undo last</button>
    </div><small class="m">Showing ${matchedCount} of ${all.length} affected period(s). Filters focus the timetable; all eight periods remain visible.</small></div>`;
  if (!teacherIds.length) {
    h += '<div class="card empty-allocation">No absent teachers selected. Mark teachers absent to load their timetables here.</div>';
  } else {
    h += '<div class="allocation-teacher-list">';
    h += teacherIds.map(id => {
      const teacher = E.byId(c, id);
      if (!teacher) return '';
      const teacherSlots = all.filter(s => s.absentTeacher === id);
      const complete = teacherSlots.filter(s => ['Assigned', 'Changed'].includes(s.allocationStatus)).length;
      const index = D().absent.indexOf(id) + 1;
      const cells = E.P.map(p => {
        const original = c.day ? E.lookup(teacher, c.day, p) : null;
        if (!c.day) return `<td class="period-cell period-no-school"><span>No school</span></td>`;
        if (!original) {
          const dim = (UI.fp && Number(UI.fp) !== p) || UI.fs ? ' filter-dim' : '';
          return `<td class="period-cell period-free${dim}"><span class="period-free-label">FREE</span></td>`;
        }
        const key = `${id}|${p}`, slot = slotsByKey.get(key);
        if (!slot) return `<td class="period-cell period-needs-review"><b>${esc(original.raw)}</b><small>Allocation needs review</small></td>`;
        const filteredOut = !matches(slot), dim = filteredOut ? ' filter-dim' : '';
        const active = ['Assigned', 'Changed'].includes(slot.allocationStatus) && slot.substitute;
        const isOpen = UI.allocOpen === key;
        if (active) {
          return `<td class="period-cell period-allocated${dim}${isOpen ? ' period-open' : ''}" data-allocation-cell="${esc(key)}">
            <b class="period-class">${esc(original.raw)}</b><strong class="period-substitute">${esc(slot.substitute)}</strong>
            <span class="period-status">ALLOCATED</span>
            <div class="period-actions"><button class="btn alt sm" data-a="allocToggle" data-k="${esc(key)}">CHANGE</button>
              <button class="btn red sm" data-a="remove" data-k="${esc(key)}">REMOVE</button></div>
            ${isOpen ? renderAllocationPopover(slot, c) : ''}
          </td>`;
        }
        return `<td class="period-cell period-needs${dim}${isOpen ? ' period-open' : ''}" data-allocation-cell="${esc(key)}">
          <b class="period-class">${esc(original.raw)}</b><span class="period-status">${slot.invalidSubstitute ? `Saved ${esc(slot.invalidSubstitute)} · needs review` : 'SUBSTITUTE NEEDED'}</span>
          <button class="btn period-allocate" data-a="allocToggle" data-k="${esc(key)}" aria-label="Allocate substitute for ${esc(id)} period ${p}, class ${esc(original.raw)}">${slot.invalidSubstitute ? 'REASSIGN' : 'ALLOCATE'}</button>
          ${slot.invalidSubstitute ? `<button class="btn red sm" data-a="remove" data-k="${esc(key)}">REMOVE INVALID</button>` : ''}
          ${isOpen ? renderAllocationPopover(slot, c) : ''}
        </td>`;
      }).join('');
      return `<section class="card allocation-teacher-card">
        <div class="allocation-teacher-heading">
          <div><p class="allocation-kicker">ABSENT TEACHER ${index}</p><h3>${esc(id)}</h3><span class="allocation-subject">${esc(teacher.subject)}</span></div>
          <span class="badge ${complete === teacherSlots.length && teacherSlots.length ? 'ok' : 'pen'}">${complete} / ${teacherSlots.length} allocated</span>
        </div>
        <div class="allocation-timetable-scroll" role="region" aria-label="${esc(id)} ${esc(c.day || 'weekend')} timetable" tabindex="0">
          <table class="allocation-timetable"><thead><tr><th>Teacher</th>${E.P.map(p => `<th>P${p}</th>`).join('')}</tr></thead>
            <tbody><tr><th class="allocation-teacher-cell"><b>${esc(id)}</b><small>${esc(teacher.subject)}</small></th>${cells}</tr></tbody>
          </table>
        </div>
        ${c.day && !teacherSlots.length ? '<small class="m allocation-note">No occupied periods on this day.</small>' : ''}
        ${!c.day ? '<small class="m allocation-note">No weekday timetable is available for the selected date.</small>' : ''}
      </section>`;
    }).join('');
    h += '</div>';
  }
  const hist = D().hist.slice(-15).reverse();
  h += `<div class="card allocation-history"><b>Assignment history</b> <small class="m">(latest 15)</small>${hist.map(x => {
    const meta = x.class ? x : slotMetadata(x.key);
    const absentTeacher = x.absentTeacher || x.key.split('|')[0], period = x.period || x.key.split('|')[1];
    const before = x.previousSub !== undefined ? x.previousSub : x.prev.sub, after = x.nextSub !== undefined ? x.nextSub : x.next;
    return `<div>${esc(x.ts)} · ${esc(x.date || S.date)} · ${esc(absentTeacher)} · ${esc(meta.class || 'class needs review')} · P${esc(period)}: ${esc(before || '—')} → ${esc(after || '—')} (${esc(x.action || x.kind)})${x.undone ? ' · undone' : ''}</div>`;
  }).join('') || '<div class="m">None yet.</div>'}</div>`;
  return h;
}

function renderAllocationPopover(s, c) {
  const cd = E.candidates(c, s.key, S.cfg.pref), assignment = D().assign[s.key];
  const options = cd.ok.map(x => {
    const current = assignment && assignment.sub === x.t.id;
    const occupied = x.r.load + (current ? 1 : 0);
    const subjectTag = cd.sameSubject(x) === 0 ? '<span class="badge info">Same subject</span>' : '';
    return `<button class="substitute-option${current ? ' is-current' : ''}" data-a="assign" data-k="${esc(s.key)}" data-s="${esc(x.t.id)}" ${current ? 'disabled aria-current="true"' : ''}>
      <span class="substitute-option-main"><b>${esc(x.t.id)}</b><span>${esc(x.t.subject)}</span>${subjectTag}</span>
      <span class="substitute-option-meta">${occupied} occupied now · ${x.r.load + 1} after assignment</span>
      <span class="badge ${current ? 'ok' : 'info'}">${current ? 'Current' : 'Eligible'}</span>
    </button>`;
  }).join('');
  return `<div class="period-popover" role="dialog" aria-label="Eligible substitutes for ${esc(s.absentTeacher)} period ${s.period}">
    <div class="period-popover-heading"><div><b>Choose a substitute</b><small>${esc(s.absentTeacher)} · ${esc(s.class)} · P${s.period}</small></div>
      <button class="popover-close" data-a="allocClose" aria-label="Close recommendations">×</button></div>
    ${s.classes.length ? '' : '<div class="warn">This class label needs review before finalization.</div>'}
    ${assignment && slotSt(s).indexOf('Unassigned') === 0 ? `<div class="allocation-invalid-note">Saved substitute ${esc(assignment.sub)} is no longer eligible. Choose a valid replacement or remove it.</div>` : ''}
    <div class="substitute-options">${options || '<div class="no-substitutes">No eligible teacher available for this period.</div>'}</div>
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

async function renderReportCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1640; canvas.height = 2160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111111'; ctx.textAlign = 'center';

  const scale = 2;
  ctx.font = `bold ${18 * scale}px Arial`;
  ctx.fillText('DELHI PUBLIC SCHOOL RANIPUR', 820, 42 * scale);
  ctx.font = `bold ${15 * scale}px Arial`;
  ctx.fillText('ARRANGEMENT SHEET', 820, 62 * scale);
  ctx.font = `bold ${11 * scale}px Arial`;
  ctx.textAlign = 'left';
  ctx.fillText(`DAY: ${(dayName() || '').toUpperCase()}`, 70, 88 * scale);
  ctx.textAlign = 'right';
  ctx.fillText(`DATE: ${formatReportDate()}`, 1570, 88 * scale);

  const left = 60, top = 105 * scale;
  const tableWidth = 1520;
  const snoWidth = 76, dutyWidth = 224;
  const periodWidth = (tableWidth - snoWidth - dutyWidth) / 10;
  const halfWidth = periodWidth / 2;
  const headerHeight = 50 * scale, dutyHeight = 32 * scale;
  const periodHeaders = ['I NR.', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'II HR'];
  const rows = reportDutyRows(), rowCount = Math.max(12, rows.length);

  ctx.textAlign = 'center'; ctx.strokeStyle = '#111111'; ctx.lineWidth = scale;
  ctx.font = `bold ${8 * scale}px Arial`;
  ctx.beginPath();
  ctx.rect(left, top, tableWidth, 0);
  ctx.stroke();

  let x = left;
  ctx.strokeRect(x, top, snoWidth, headerHeight); ctx.fillText('S.NO.', x + snoWidth / 2, top + 30 * scale);
  x += snoWidth;
  ctx.strokeRect(x, top, dutyWidth, headerHeight); ctx.fillText('TEACHER ON', x + dutyWidth / 2, top + 22 * scale); ctx.fillText('E-BOT / DUTY', x + dutyWidth / 2, top + 40 * scale);
  x += dutyWidth;
  periodHeaders.forEach(label => {
    ctx.strokeRect(x, top, periodWidth, headerHeight);
    ctx.fillText(label, x + periodWidth / 2, top + 22 * scale);
    ctx.font = `bold ${7 * scale}px Arial`; ctx.fillText('PERIOD', x + periodWidth / 2, top + 38 * scale); ctx.font = `bold ${8 * scale}px Arial`;
    x += periodWidth;
  });

  x = left;
  const subTop = top + headerHeight;
  ctx.font = `bold ${7 * scale}px Arial`;
  ctx.strokeRect(x, subTop, snoWidth, 32 * scale); x += snoWidth;
  ctx.strokeRect(x, subTop, dutyWidth, 32 * scale); x += dutyWidth;
  periodHeaders.forEach(() => {
    ctx.strokeRect(x, subTop, halfWidth, 32 * scale); ctx.fillText('CLASS', x + halfWidth / 2, subTop + 21 * scale); x += halfWidth;
    ctx.strokeRect(x, subTop, halfWidth, 32 * scale); ctx.fillText('TEACHER', x + halfWidth / 2, subTop + 21 * scale); x += halfWidth;
  });

  ctx.font = `bold ${8 * scale}px Arial`;
  for (let i = 0; i < rowCount; i++) {
    const y = subTop + 32 * scale + i * dutyHeight;
    x = left;
    ctx.textAlign = 'center';
    ctx.strokeRect(x, y, snoWidth, dutyHeight);
    ctx.fillText(rows[i] ? String(i + 1) : '', x + snoWidth / 2, y + 21 * scale); x += snoWidth;
    ctx.textAlign = 'left';
    ctx.strokeRect(x, y, dutyWidth, dutyHeight);
    if (rows[i]) ctx.fillText(rows[i].name, x + 8 * scale, y + 21 * scale);
    x += dutyWidth;
    ctx.textAlign = 'center';
    periodHeaders.forEach((label, groupIndex) => {
      ctx.strokeRect(x, y, halfWidth, dutyHeight); x += halfWidth;
      ctx.strokeRect(x, y, halfWidth, dutyHeight);
      if (rows[i] && groupIndex > 0 && groupIndex < 9) {
        const slot = rows[i].slots.find(s => s.period === groupIndex);
        if (slot) {
          ctx.font = `bold ${7 * scale}px Arial`;
          ctx.fillText(slot.cell.raw, x - halfWidth + halfWidth / 2, y + 20 * scale);
          ctx.fillText(classTeacherNames(slot), x + halfWidth / 2, y + 20 * scale);
          ctx.font = `bold ${8 * scale}px Arial`;
        }
      }
      x += halfWidth;
    });
  }

  const bottomLabels = ['CANTEEN DUTY', 'CCTV DUTY', 'MASTER ON DUTY', 'CLASSES:', 'MASTER ON DUTY', 'CLASSES:', 'TEACHER ON MOD DUTY', 'ROUND DUTY NO & IDDT'];
  const bottomStart = subTop + 32 * scale + rowCount * dutyHeight;
  ctx.font = `bold ${7 * scale}px Arial`;
  bottomLabels.forEach((label, i) => {
    const y = bottomStart + i * 26 * scale;
    x = left;
    ctx.strokeRect(x, y, snoWidth + dutyWidth, 26 * scale);
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 8 * scale, y + 18 * scale);
    x += snoWidth + dutyWidth;
    ctx.textAlign = 'center';
    for (let p = 0; p < 10; p++) { ctx.strokeRect(x, y, periodWidth, 26 * scale); x += periodWidth; }
  });

  const noteY = bottomStart + 8 * 26 * scale + 18 * scale;
  ctx.textAlign = 'left'; ctx.font = `bold ${7 * scale}px Arial`;
  ctx.fillText('NOTE: IT IS A MUST FOR STUDENTS TO SHOW THEIR DUTY PASS TO MASTER ON DUTY WHILE GOING OUT FOR WATER ETC.', 60, noteY);
  ctx.fillText('DURING TEACHING PERIOD NO STUDENT IS ALLOWED TO COME OUT OF THE CLASS WITHOUT PRIOR PERMISSION OF THE', 60, noteY + 12 * scale);
  ctx.fillText('SUBJECT TEACHER IN ANY REGULAR PERIOD OR ARRANGEMENT PERIOD.', 60, noteY + 24 * scale);
  ctx.font = `bold ${9 * scale}px Arial`;
  ctx.fillText('I/C TIME TABLE', 60, noteY + 52 * scale);
  ctx.beginPath(); ctx.moveTo(280, noteY + 48 * scale); ctx.lineTo(1570, noteY + 48 * scale); ctx.stroke();

  return canvas;
}

async function downloadReportPdf() {
  try {
    if (typeof window.jspdf === 'undefined') throw new Error('The PDF library did not load. Check your internet connection.');
    const canvas = await renderReportCanvas();
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    const pageWidth = pdf.internal.pageSize.getWidth(), pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 7;
    const ratio = Math.min((pageWidth - margin * 2) / canvas.width, (pageHeight - margin * 2) / canvas.height);
    const width = canvas.width * ratio, height = canvas.height * ratio;
    pdf.addImage(canvas.toDataURL('image/png', 1), 'PNG', (pageWidth - width) / 2, (pageHeight - height) / 2, width, height);
    pdf.save(`DPS_Ranipur_Finalized_Report_${S.date}.pdf`);
    toast('PDF downloaded.', 'g');
  } catch (error) { toast(`PDF download failed: ${error.message}`, 'e'); }
}

async function downloadReportImage() {
  try {
    const canvas = await renderReportCanvas();
    const url = canvas.toDataURL('image/png', 1), link = document.createElement('a');
    link.href = url; link.download = `DPS_Ranipur_Finalized_Report_${S.date}.png`;
    document.body.append(link); link.click(); link.remove();
    toast('Image downloaded.', 'g');
  } catch (error) { toast(`Image download failed: ${error.message}`, 'e'); }
}

function downloadReportExcel() {
  try {
    if (typeof XLSX === 'undefined') throw new Error('Excel export is unavailable.');
    const rows = reportDutyRows();
    const periodHeaders = ['I NR.', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'II HR'];
    const header = ['S.NO.', 'TEACHER ON E-BOT / DUTY'];
    periodHeaders.forEach(label => header.push(label + ' PERIOD - CLASS', label + ' PERIOD - TEACHER'));
    const aoa = [
      ['DELHI PUBLIC SCHOOL RANIPUR'],
      ['ARRANGEMENT SHEET'],
      [`DAY: ${(dayName() || '').toUpperCase()}`, `DATE: ${formatReportDate()}`],
      [],
      header
    ];
    const rowCount = Math.max(12, rows.length);
    for (let i = 0; i < rowCount; i++) {
      const row = rows[i], data = [i < rows.length ? i + 1 : '', row ? row.name : ''];
      periodHeaders.forEach((label, groupIndex) => {
        if (groupIndex === 0 || groupIndex === 9) { data.push('', ''); return; }
        const slot = row ? row.slots.find(s => s.period === groupIndex) : null;
        data.push(slot ? slot.cell.raw : '', slot ? classTeacherNames(slot) : '');
      });
      aoa.push(data);
    }
    ['CANTEEN DUTY', 'CCTV DUTY', 'MASTER ON DUTY', 'CLASSES:', 'MASTER ON DUTY', 'CLASSES:', 'TEACHER ON MOD DUTY', 'ROUND DUTY NO & IDDT']
      .forEach(label => aoa.push([label]));
    aoa.push([]);
    aoa.push(['NOTE: IT IS A MUST FOR STUDENTS TO SHOW THEIR DUTY PASS TO MASTER ON DUTY WHILE GOING OUT FOR WATER ETC.']);
    aoa.push(['DURING TEACHING PERIOD NO STUDENT IS ALLOWED TO COME OUT OF THE CLASS WITHOUT PRIOR PERMISSION OF THE SUBJECT TEACHER IN ANY REGULAR PERIOD OR ARRANGEMENT PERIOD.']);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 8 }, { wch: 24 }, ...periodHeaders.flatMap(() => [{ wch: 12 }, { wch: 16 }])];
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 21 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 21 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 21 } }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Finalized Report');
    XLSX.writeFile(wb, `DPS_Ranipur_Finalized_Report_${S.date}.xlsx`);
    toast('Excel downloaded.', 'g');
  } catch (error) { toast(`Excel download failed: ${error.message}`, 'e'); }
}

async function copyWhatsappMessage() {
  const textarea = document.querySelector('#whatsappMessage');
  if (!textarea) return;
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(textarea.value);
    else {
      textarea.select();
      if (!document.execCommand('copy')) throw new Error('Clipboard access was rejected');
      textarea.setSelectionRange(0, 0);
    }
    toast('WhatsApp message copied.', 'g');
  } catch (error) {
    textarea.select();
    toast('Message selected. Press Ctrl+C to copy.', 'e');
  }
}

/* ---- boot ---- */
(async function () {
  if (!S.data) {
    try {
      const r = await fetch('data/Time_Table_SW.xlsx');
      if (!r.ok) throw new Error(`Bundled workbook request failed (${r.status}).`);
      await importBuffer(await r.arrayBuffer(), false);
    } catch (e) {
      defaultLoadError = `The bundled timetable could not be loaded automatically (${e.message}). Open this site through HTTP(S), or import the workbook manually.`;
    }
  }
  render();
})();
