/**
 * Tests SCW.readArmingSchedule against the real view_555 markup from a live
 * Remote Guarding Service page (captured 2026-12-01).
 *
 * That site's schedule is the reason this exists: it has rows for Monday,
 * Friday, "Saturday and Sunday" and eight Holidays, and NO row for Tuesday,
 * Wednesday or Thursday. A Covered Location Form saying "weeknights 7pm-7am"
 * would not match it, and nothing on the page says so until you count the
 * rows by hand.
 *
 * Run: node tests/arming-schedule/test-read.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '..', 'node_modules', 'jsdom'));

const SRC = fs.readFileSync(
  path.resolve(__dirname, '..', '..', 'src', 'features', 'arming-schedule.js'), 'utf8');

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (e) { failures++; console.error('  ✗ ' + name + '\n      ' + e.message); }
}

// One row of the Arming Schedule table, exactly as Knack renders it —
// including the &nbsp; Knack puts in an empty cell.
function row(day, arm, disarm, notes) {
  const cell = (k, v) =>
    `<td class="${k} cell-edit" data-field-key="${k}"><span>\n${v || '&nbsp;'}\n  </span></td>`;
  return '<tr>' + cell('field_268', day) + cell('field_269', arm) +
         cell('field_270', disarm) + cell('field_318', notes) + '</tr>';
}

function page(rows, shown, total) {
  return `<!doctype html><html><body>
    <div class="kn-scene" id="kn-scene_189">
      <div class="kn-table kn-view view_555" id="view_555">
        <div class="view-header"><h2 class="kn-title">Arming Schedule</h2></div>
        <div class="kn-records-nav">
          <div class="kn-entries-summary">
            <span class="light">Showing</span> 1-${shown}
            <span class="light">of</span> ${total}
          </div>
        </div>
        <table class="kn-table kn-table-table"><thead><tr>
          <th class="field_268"><span>Day of the week</span></th>
          <th class="field_269"><span>Arm Time </span></th>
          <th class="field_270"><span>Disarm Time</span></th>
          <th class="field_318"><span>Arming Notes</span></th>
        </tr></thead><tbody>${rows.join('')}</tbody></table>
      </div>
    </div>
  </body></html>`;
}

// The live site, verbatim.
const LIVE = [
  row('Friday', '7:00pm', '12:00am', ''),
  row('Holiday', '12:00am', '12:00am', 'Jan 1st'),
  row('Holiday', '12:00am', '12:00am', 'April 3rd'),
  row('Holiday', '12:00am', '12:00am', 'May 25th'),
  row('Holiday', '12:00am', '12:00am', 'Sept 7th'),
  row('Holiday', '12:00am', '12:00am', 'July 4th'),
  row('Holiday', '12:00am', '12:00am', 'Nov 26th'),
  row('Holiday', '12:00am', '12:00am', 'Nov 27th'),
  row('Holiday', '12:00am', '12:00am', 'Dec 25th'),
  row('Monday', '12:00am', '7:00am', ''),
  row('Saturday and Sunday', '12:00am', '12:00am', '')
];

function load(html) {
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  dom.window.eval(SRC);
  return dom.window.SCW;
}

console.log('arming-schedule — day labels');

// Substring matching got this wrong: "Monday-Friday" contains the words
// "Monday" and "Friday" and nothing else, so it read as two days and the
// panel claimed Tuesday, Wednesday and Thursday were uncovered.
check('a day RANGE covers every day in it', () => {
  const SCW = load(page([], 0, 0));
  const d = (s) => SCW.daysCovered(s).join(',');
  assert.strictEqual(d('Monday-Friday'), '0,1,2,3,4', 'the bug from the screenshot');
  assert.strictEqual(d('Monday - Friday'), '0,1,2,3,4');
  assert.strictEqual(d('Mon-Fri'), '0,1,2,3,4');
  assert.strictEqual(d('Monday through Friday'), '0,1,2,3,4');
  assert.strictEqual(d('Monday to Friday'), '0,1,2,3,4');
  assert.strictEqual(d('Mon – Fri'), '0,1,2,3,4', 'en dash');
  assert.strictEqual(d('Tuesday-Thursday'), '1,2,3');
});

check('a range that wraps past Sunday still expands', () => {
  const SCW = load(page([], 0, 0));
  assert.strictEqual(SCW.daysCovered('Friday-Monday').join(','), '0,4,5,6',
    'Fri, Sat, Sun, Mon');
});

check('a LIST is not a range', () => {
  const SCW = load(page([], 0, 0));
  assert.strictEqual(SCW.daysCovered('Saturday and Sunday').join(','), '5,6');
  assert.strictEqual(SCW.daysCovered('Monday, Wednesday, Friday').join(','), '0,2,4');
  assert.strictEqual(SCW.daysCovered('Sat & Sun').join(','), '5,6');
});

check('collective words expand', () => {
  const SCW = load(page([], 0, 0));
  const d = (s) => SCW.daysCovered(s).join(',');
  assert.strictEqual(d('Daily'), '0,1,2,3,4,5,6');
  assert.strictEqual(d('Every day'), '0,1,2,3,4,5,6');
  assert.strictEqual(d('7 days'), '0,1,2,3,4,5,6');
  assert.strictEqual(d('Weekdays'), '0,1,2,3,4');
  assert.strictEqual(d('Weekends'), '5,6');
  assert.strictEqual(d('Weekday'), '0,1,2,3,4');
});

check('a label with no day in it covers nothing', () => {
  const SCW = load(page([], 0, 0));
  assert.strictEqual(SCW.daysCovered('Holiday').join(','), '');
  assert.strictEqual(SCW.daysCovered('').join(','), '');
  assert.strictEqual(SCW.daysCovered(null).join(','), '');
  assert.strictEqual(SCW.daysCovered('Christmas Eve').join(','), '');
});

check('a short name does not match inside a long one', () => {
  const SCW = load(page([], 0, 0));
  // "mon" inside "monday" must not add a second, bogus hit.
  assert.strictEqual(SCW.daysCovered('Monday').join(','), '0');
  assert.strictEqual(SCW.daysCovered('Sunday').join(','), '6');
  assert.strictEqual(SCW.daysCovered('Saturday').join(','), '5');
});

check('Monday-Friday plus the weekend leaves nothing uncovered', () => {
  const r = load(page([
    row('Monday-Friday', '9:00am', '5:00pm', ''),
    row('Saturday and Sunday', '12:00am', '12:00am', '')
  ], 2, 2)).readArmingSchedule();
  assert.strictEqual(r.missingDays.join(','), '',
    'a full week must raise no warning');
  const html = load(page([
    row('Monday-Friday', '9:00am', '5:00pm', ''),
    row('Saturday and Sunday', '12:00am', '12:00am', '')
  ], 2, 2)).armingScheduleHtml();
  assert.ok(!/No row for/.test(html), 'and must not print the warning at all');
});

check('Monday-Friday alone leaves only the weekend uncovered', () => {
  const r = load(page([row('Monday-Friday', '9:00am', '5:00pm', '')], 1, 1))
    .readArmingSchedule();
  assert.strictEqual(r.missingDays.join(','), 'Saturday,Sunday');
});

console.log('\narming-schedule — view_555 on a live site');

check('reads every row off the real markup', () => {
  const r = load(page(LIVE, 11, 11)).readArmingSchedule();
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.rows.length, 11);
  assert.strictEqual(r.truncated, false);
  const fri = r.rows.find((x) => x.day === 'Friday');
  assert.strictEqual(fri.arm, '7:00pm');
  assert.strictEqual(fri.disarm, '12:00am');
  assert.strictEqual(fri.notes, '', 'an &nbsp; cell must read as empty, not as \\u00a0');
});

check('flags the weekdays with no row at all', () => {
  const r = load(page(LIVE, 11, 11)).readArmingSchedule();
  // .join, not deepStrictEqual: the array is built inside the jsdom realm,
  // so its prototype is that window's Array and a strict compare fails on
  // prototypes even when the contents are identical.
  assert.strictEqual(r.missingDays.join(','), 'Tuesday,Wednesday,Thursday',
    'this is the whole point: three weeknights are uncovered');
});

check('"Saturday and Sunday" covers both days', () => {
  const r = load(page(LIVE, 11, 11)).readArmingSchedule();
  assert.ok(r.missingDays.indexOf('Saturday') === -1);
  assert.ok(r.missingDays.indexOf('Sunday') === -1);
});

check('equal arm and disarm times read as 24 hours', () => {
  const r = load(page(LIVE, 11, 11)).readArmingSchedule();
  assert.strictEqual(r.rows.find((x) => x.day === 'Saturday and Sunday').allDay, true);
  assert.strictEqual(r.rows.find((x) => x.day === 'Monday').allDay, false);
});

check('the eight identical Holiday rows collapse to one line', () => {
  const r = load(page(LIVE, 11, 11)).readArmingSchedule();
  const hol = r.windows.filter((w) => w.day === 'Holiday');
  assert.strictEqual(hol.length, 1);
  assert.strictEqual(hol[0].count, 8);
  assert.strictEqual(hol[0].notes.length, 8);
  assert.strictEqual(r.windows.length, 4, 'Friday, Holiday x8, Monday, Sat+Sun');
});

check('a paginated table is reported as partial, not as the whole schedule', () => {
  const r = load(page(LIVE, 11, 40)).readArmingSchedule();
  assert.strictEqual(r.truncated, true);
  assert.strictEqual(r.total, 40);
  assert.strictEqual(r.shown, 11);
});

check('the panel names the uncovered days and says it does not auto-fill', () => {
  const html = load(page(LIVE, 11, 11)).armingScheduleHtml();
  assert.ok(/Tuesday, Wednesday, Thursday/.test(html));
  assert.ok(/not covered/.test(html));
  assert.ok(/not copied into the form/i.test(html),
    'the panel must say it is for checking only');
  assert.ok(/24 hours/.test(html));
  assert.ok(/×8/.test(html), 'the eight holidays show as a count');
});

check('the panel never claims the schedule matches anything', () => {
  const html = load(page(LIVE, 11, 11)).armingScheduleHtml();
  assert.ok(!/\bmatch(es|ed)\b/i.test(html),
    'a wrong "matches" is worse than no check — see the header of arming-schedule.js');
  assert.ok(!/verified|confirmed/i.test(html));
});

check('no view on the page renders nothing and does not throw', () => {
  const SCW = load('<!doctype html><html><body><div id="kn-scene_187"></div></body></html>');
  assert.strictEqual(SCW.armingScheduleHtml(), '');
  assert.strictEqual(SCW.readArmingSchedule().ok, false);
});

check('an empty schedule table says so', () => {
  const SCW = load(page([], 0, 0));
  const r = SCW.readArmingSchedule();
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'empty');
  assert.ok(/No arming schedule is set/.test(SCW.armingScheduleHtml()));
});

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
