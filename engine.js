/* DPS Ranipur – timetable & substitution engine (no DOM; testable in Node) */
(function (g) {
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const P = [1, 2, 3, 4, 5, 6, 7, 8];
  const GR = { I: 0, II: 1, III: 2, IV: 3, V: 4, VI: 5, VII: 6, VIII: 7, IX: 8, X: 9, XI: 10, XII: 11 };
  const isFree = v => v == null || /^[\s.]*$/.test(String(v));
  const clean = v => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

  // Annotations remain in raw; normalized class labels are used for matching.
  function parseClasses(raw) {
    const s = clean(String(raw).replace(/\([^)]*\)/g, ' ').replace(/\*/g, '').replace(/^[\s.]+/, ''));
    const m = s.match(/^(XII|XI|IX|VIII|VII|VI|IV|X|V|III|II|I)(.*)$/);
    if (!m) return { cls: [], bad: true };
    const secs = [];
    const toks = m[2].split(/[\/\s,&+]+/).filter(Boolean);
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (/^[A-N]$/.test(t)) secs.push(t);
      else if (i === 0 && /^[A-N]{2,}$/.test(t) && [...t].every((c, j) => !j || c > t[j - 1])) secs.push(...t);
      else if (i === 0 && /^[A-N]{2}$/.test(t)) secs.push(t);
      else break;
    }
    return { cls: secs.map(x => m[1] + ' ' + x), bad: !secs.length };
  }

  // rows = sheet_to_json(ws,{header:1,defval:null,raw:false})
  function parseSheet(rows) {
    const warnings = [], teachers = [], seen = new Set();
    const hi = rows.findIndex(r => r && clean(r[3]).toLowerCase() === 'monday');
    if (hi < 0) return { teachers, warnings: ['Header row with "Monday" in column D not found.'], fatal: true };
    const header = rows[hi] || [], periods = rows[hi + 1] || [];
    for (let di = 0; di < DAYS.length; di++) {
      if (clean(header[3 + di * 8]).toLowerCase() !== DAYS[di].toLowerCase()) {
        return { teachers, warnings: [`Expected ${DAYS[di]} in column ${3 + di * 8 + 1}.`], fatal: true };
      }
      for (let pi = 0; pi < P.length; pi++) {
        if (Number(periods[3 + di * 8 + pi]) !== pi + 1) {
          return { teachers, warnings: [`Expected period ${pi + 1} under ${DAYS[di]}.`], fatal: true };
        }
      }
    }
    let subject = '';
    for (let i = hi + 2; i < rows.length; i++) {
      const r = rows[i] || [], rowNo = i + 1;
      const a = clean(r[0]);
      if (a && a !== '.') subject = a;
      if (isFree(r[2])) {
        const hasAssignments = DAYS.some((d, di) => P.some((p) => !isFree(r[3 + di * 8 + p - 1])));
        if (hasAssignments) warnings.push(`Row ${rowNo}: timetable allocations have no teacher initials; row skipped.`);
        continue;
      }
      const id = clean(r[2]).replace(/\s+\)/g, ')');
      if (seen.has(id)) { warnings.push(`Row ${rowNo}: duplicate teacher "${id}" skipped.`); continue; }
      seen.add(id);
      if (subject.length < 2) warnings.push(`Row ${rowNo}: teacher ${id} has suspicious subject "${subject}".`);
      const tt = {};
      DAYS.forEach((d, di) => {
        tt[d] = {};
        P.forEach(p => {
          const v = r[3 + di * 8 + p - 1];
          if (isFree(v)) { tt[d][p] = null; return; }
          const raw = clean(v), pc = parseClasses(raw);
          if (pc.bad) warnings.push(`Row ${rowNo}: ${id} ${d} P${p} "${raw}" – class not recognised; needs review.`);
          tt[d][p] = { raw, cls: pc.cls };
        });
      });
      if (!DAYS.some(d => P.some(p => tt[d][p] !== null))) {
        warnings.push(`Row ${rowNo}: teacher ${id} has no scheduled periods.`);
      }
      teachers.push({ id, subject, row: rowNo, classTeacherOf: isFree(r[1]) ? null : clean(r[1]), tt });
    }
    return teachers.length ? { teachers, warnings } : { teachers, warnings: [...warnings, 'No teacher rows found in the timetable.'], fatal: true };
  }

  const teacherList = teachers => teachers.map(t => t.id);
  const subjectList = teachers => [...new Set(teachers.map(t => t.subject).filter(Boolean))].sort();
  const classTeacherList = teachers => teachers.filter(t => t.classTeacherOf).map(t => ({ teacherInitials: t.id, classTeacherOf: t.classTeacherOf }));
  const timetableEntryCount = teachers => teachers.reduce((n, t) =>
    n + DAYS.reduce((m, d) => m + P.filter(p => t.tt[d][p] != null).length, 0), 0);
  const sortClasses = set => [...set].sort((a, b) => {
    const [ga, sa] = a.split(' '), [gb, sb] = b.split(' ');
    return GR[ga] - GR[gb] || sa.localeCompare(sb);
  });
  function schoolClasses(teachers) {
    const set = new Set(classes(teachers));
    teachers.forEach(t => {
      if (t.classTeacherOf) parseClasses(t.classTeacherOf).cls.forEach(c => set.add(c));
    });
    return sortClasses(set);
  }
  const lookup = (teacher, day, period) => teacher && teacher.tt[day] ? teacher.tt[day][period] ?? null : null;
  function validateData(teachers) {
    const errors = [], warnings = [], seen = new Set();
    if (!Array.isArray(teachers) || !teachers.length) return { errors: ['No teacher records were imported.'], warnings };
    teachers.forEach(t => {
      if (!t || typeof t.id !== 'string' || !t.id.trim()) { errors.push('A teacher row has no initials.'); return; }
      if (seen.has(t.id)) errors.push(`Duplicate teacher initials "${t.id}".`);
      seen.add(t.id);
      if (typeof t.subject !== 'string' || !t.subject.trim()) errors.push(`Teacher ${t.id} has no subject heading.`);
      if (!t.tt || typeof t.tt !== 'object') { errors.push(`Teacher ${t.id} has no timetable.`); return; }
      DAYS.forEach(d => {
        if (!t.tt[d] || typeof t.tt[d] !== 'object') { errors.push(`Teacher ${t.id} has no ${d} timetable.`); return; }
        P.forEach(p => {
          if (!Object.prototype.hasOwnProperty.call(t.tt[d], p)) {
            errors.push(`Teacher ${t.id} ${d} is missing period ${p}.`);
            return;
          }
          const cell = t.tt[d][p];
          if (cell !== null && (typeof cell !== 'object' || typeof cell.raw !== 'string' || !Array.isArray(cell.cls))) {
            errors.push(`Teacher ${t.id} ${d} P${p} has an invalid timetable cell.`);
          } else if (cell && !cell.cls.length) {
            warnings.push(`${t.id} ${d} P${p} "${cell.raw}" could not be normalized to a class.`);
          }
        });
      });
    });
    return { errors, warnings };
  }

  function classes(teachers) {
    const set = new Set();
    teachers.forEach(t => DAYS.forEach(d => P.forEach(p => t.tt[d][p] && t.tt[d][p].cls.forEach(c => set.add(c)))));
    return sortClasses(set);
  }

  // ctx = {teachers, day, absent:[ids], assign:{ "ABS|period": {sub} }, cfg:{maxDaily,maxConsec}}
  const byId = (ctx, id) => ctx.teachers.find(t => t.id === id);
  const origCell = (ctx, t, p) => (ctx.day ? t.tt[ctx.day][p] : null);

  function occupied(ctx, t, excludeKey) {
    const s = new Set();
    P.forEach(p => origCell(ctx, t, p) && s.add(p));
    for (const k in ctx.assign) if (k !== excludeKey && ctx.assign[k].sub === t.id) s.add(+k.split('|')[1]);
    return s;
  }
  function run(set, p) { // length of consecutive block containing p
    let l = p, r = p;
    while (set.has(l - 1)) l--;
    while (set.has(r + 1)) r++;
    return r - l + 1;
  }
  function check(ctx, t, key) {
    const p = +key.split('|')[1], why = [];
    const occ = occupied(ctx, t, key);
    if (ctx.absent.includes(t.id)) why.push('Marked absent');
    if (key.startsWith(t.id + '|')) why.push('Is the absent teacher for this slot');
    if (origCell(ctx, t, p)) why.push('Already teaching in this period');
    else if (occ.has(p)) why.push('Already assigned as substitute in this period');
    if (occ.size + 1 > ctx.cfg.maxDaily) why.push(`Daily limit reached (${occ.size}/${ctx.cfg.maxDaily})`);
    const withP = new Set(occ).add(p), rl = run(withP, p);
    if (rl > ctx.cfg.maxConsec) why.push(`Would create ${rl} consecutive periods (max ${ctx.cfg.maxConsec})`);
    return { ok: !why.length, why, load: occ.size, free: P.filter(x => !occ.has(x)), run: rl };
  }
  function candidates(ctx, key, pref) {
    const abs = byId(ctx, key.split('|')[0]);
    const all = ctx.teachers.filter(t => t !== abs).map(t => ({ t, r: check(ctx, t, key) }));
    const same = x => (pref && x.t.subject === abs.subject ? 0 : 1);
    const ok = all.filter(x => x.r.ok).sort((a, b) => same(a) - same(b) || a.r.load - b.r.load || a.t.id.localeCompare(b.t.id));
    return { ok, no: all.filter(x => !x.r.ok), sameSubject: same };
  }
  function assignmentValid(ctx, key) {
    const assignment = ctx.assign[key], substitute = assignment && byId(ctx, assignment.sub);
    return !!substitute && check(ctx, substitute, key).ok;
  }
  function slots(ctx) {
    const out = [];
    if (!ctx.day) return out;
    ctx.absent.forEach(id => {
      const t = byId(ctx, id);
      if (!t) return;
      P.forEach(p => {
        const c = t.tt[ctx.day][p];
        if (!c) return;
        const key = id + '|' + p, assignment = ctx.assign[key];
        const valid = assignment && assignmentValid(ctx, key);
        const status = valid ? (ctx.st && ctx.st[key] === 'Changed' ? 'Changed' : 'Assigned')
          : assignment || ctx.st && ctx.st[key] === 'Unassigned' ? 'Unassigned' : 'Pending';
        out.push({
          key, date: ctx.date || null, weekday: ctx.day, absentTeacher: id,
          subject: t.subject, class: c.raw, classes: c.cls, period: p,
          originalTeacher: id, allocationStatus: status,
          substitute: valid ? assignment.sub : null,
          invalidSubstitute: assignment && !valid ? assignment.sub : null, abs: t, p, cell: c
        });
      });
    });
    return out;
  }
  // entries for a class cell; substitutions overlay only on the selected weekday
  function entries(ctx, cls, d, p) {
    const out = [];
    ctx.teachers.forEach(t => {
      const c = t.tt[d][p];
      if (!c || !c.cls.includes(cls)) return;
      if (d === ctx.day && ctx.absent.includes(t.id)) {
        const key = t.id + '|' + p, a = ctx.assign[key];
        out.push(a && assignmentValid(ctx, key) ? {
          type: 'sub', t, subject: t.subject, originalTeacher: t.id, substitute: a.sub,
          activeTeacher: a.sub, status: 'Substituted',
          text: `${t.subject} – Original: ${t.id} – Substitute: ${a.sub} – Substituted`
        } : {
          type: 'pend', t, subject: t.subject, originalTeacher: t.id, substitute: null,
          activeTeacher: null, invalidSubstitute: a ? a.sub : null, status: 'Pending / Not Assigned',
          text: `${t.subject} – Original: ${t.id} – Substitute: Not assigned – Pending`
        });
      } else out.push({
        type: 'reg', t, subject: t.subject, originalTeacher: t.id, substitute: null,
        activeTeacher: t.id, status: 'Regular', text: `${t.subject} – Original: ${t.id} – Regular`
      });
    });
    return out;
  }
  g.Engine = { DAYS, P, isFree, parseClasses, parseSheet, teacherList, subjectList, classTeacherList, timetableEntryCount, lookup, validateData, classes, schoolClasses, byId, occupied, check, candidates, assignmentValid, slots, entries, run };
  if (typeof module !== 'undefined') module.exports = g.Engine;
})(typeof window !== 'undefined' ? window : globalThis);
