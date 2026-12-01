/**
 * Tests SCW.countRecords against the real view_536 markup ("Camera
 * Monitoring Information") from a live Remote Guarding Service page,
 * captured 2026-12-01 — 11 camera records, summary "Showing 1-11 of 11".
 *
 * The case that matters most is pagination: Knack's summary carries the
 * TRUE total even when only one page of rows is in the DOM, so a 40-camera
 * site must count 40, not 25. Billing is per camera, so a count that is
 * quietly one page short puts the wrong number in a signed contract.
 *
 * Run: node tests/record-count/test-count.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '..', 'node_modules', 'jsdom'));

const SRC = fs.readFileSync(
  path.resolve(__dirname, '..', '..', 'src', 'features', 'record-count.js'), 'utf8');

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (e) { failures++; console.error('  ✗ ' + name + '\n      ' + e.message); }
}

// A camera row as Knack renders it — the record id on the <tr> is what
// distinguishes a real row from a "no records" filler row.
function camRow(i, name) {
  return `<tr id="6968034${i}f2927f8e29cb8c0${i}">
    <td class="field_249 cell-edit" data-field-key="field_249"><span>${name}</span></td>
    <td class="field_250 cell-edit" data-field-key="field_250"><span>Warrior 8.0 v3</span></td>
    <td class="field_252 cell-edit" data-field-key="field_252"><span>172.16.0.1${i}</span></td>
  </tr>`;
}

function page(rows, summary) {
  return `<!doctype html><html><body><div class="kn-scene" id="kn-scene_189">
    <div class="kn-table kn-view view_536" id="view_536">
      <div class="view-header"><h2 class="kn-title">Camera Monitoring Information</h2></div>
      <div class="kn-records-nav">${summary}</div>
      <table class="kn-table kn-table-table"><thead><tr>
        <th class="field_249"><span>Camera Name</span></th>
      </tr></thead><tbody>${rows.join('')}</tbody></table>
    </div>
  </div></body></html>`;
}

const summaryOf = (shown, total) =>
  `<div class="kn-entries-summary">
     <span class="light">Showing</span> 1-${shown}
     <span class="light">of</span> ${total}
   </div>`;

const ELEVEN = Array.from({ length: 11 }, (_, i) => camRow(i, 'D' + i + ' (Camera)'));

function load(html) {
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  dom.window.eval(SRC);
  return dom.window.SCW;
}

console.log('record-count — view_536 on a live site');

check('counts the real camera table', () => {
  const c = load(page(ELEVEN, summaryOf(11, 11))).countRecords('view_536');
  assert.strictEqual(c.ok, true);
  assert.strictEqual(c.total, 11);
  assert.strictEqual(c.exact, true);
  assert.strictEqual(c.paginated, false);
});

check('a paginated table counts the TOTAL, not the rows in the DOM', () => {
  // 25 rows rendered, 40 records. Counting rows would under-bill by 15.
  const rows = Array.from({ length: 25 }, (_, i) => camRow(i, 'D' + i));
  const c = load(page(rows, summaryOf(25, 40))).countRecords('view_536');
  assert.strictEqual(c.total, 40, 'the summary is authoritative, not the row count');
  assert.strictEqual(c.shown, 25);
  assert.strictEqual(c.exact, true);
  assert.strictEqual(c.paginated, true);
});

check('a four-digit total with a comma parses', () => {
  const c = load(page(ELEVEN, summaryOf(25, '1,204'))).countRecords('view_536');
  assert.strictEqual(c.total, 1204);
  assert.strictEqual(c.exact, true);
});

check('no summary falls back to rows and says the count is not exact', () => {
  const c = load(page(ELEVEN, '')).countRecords('view_536');
  assert.strictEqual(c.ok, true);
  assert.strictEqual(c.total, 11);
  assert.strictEqual(c.exact, false,
    'without the summary this is a floor, and the caller must not assert it');
});

check('filler rows with no record id are not counted', () => {
  const filler = '<tr><td colspan="3"><span>No records found</span></td></tr>';
  const c = load(page([filler], '')).countRecords('view_536');
  assert.strictEqual(c.total, 0);
});

check('an absent view is reported, not thrown on', () => {
  const SCW = load('<!doctype html><html><body></body></html>');
  const c = SCW.countRecords('view_536');
  assert.strictEqual(c.ok, false);
  assert.strictEqual(c.reason, 'no-view');
  assert.strictEqual(SCW.countRecords('').ok, false);
  assert.strictEqual(SCW.countRecords(undefined).ok, false);
});

check('an empty table reads as zero records, exactly', () => {
  const c = load(page([], summaryOf(0, 0))).countRecords('view_536');
  assert.strictEqual(c.ok, true);
  assert.strictEqual(c.total, 0);
  assert.strictEqual(c.exact, true);
});

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
