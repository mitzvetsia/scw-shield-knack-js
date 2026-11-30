/**
 * Tests SCW.parseHakimoPO against two Hakimo reseller POs:
 *
 *   standard-sku.txt       a table SKU, 16 cameras, 12/7
 *   custom-schedule.txt    an off-table schedule, 4 cameras, split hours,
 *                          and a bracketed internal note on the address
 *
 * ⚠️ THE FIXTURES ARE SYNTHETIC, ON PURPOSE.
 * ==========================================
 * The parser was developed against two REAL POs. Those documents carry the
 * end users' names and site addresses and, on their face, what SCW pays
 * Hakimo per camera. This repository is public — it has to be, for jsDelivr
 * to serve the bundle — so the real text is not in it. These fixtures
 * reproduce the real documents' LAYOUT line for line, including DocuSign's
 * zero-width spaces and mid-sentence wraps, with invented parties and
 * invented money. Every structural quirk the parser has to cope with is
 * preserved:
 *
 *   · the cost in parentheses immediately after the camera count
 *   · an off-table schedule sitting where a SKU name normally sits
 *   · a bracketed internal note inside the site address
 *   · hours that run to the signature block with no terminator
 *
 * If the parser is changed, re-run it against the real PDFs by hand before
 * trusting these. Do not commit real PO text here.
 *
 * The fixtures are pdftotext -layout output, which is what pdf.js gives the
 * browser. To check a real one, extract it OUTSIDE the repo:
 *   pdftotext -layout <po>.pdf /tmp/po.txt
 *
 * The most important assertions here are the NEGATIVE ones: the parser must
 * never return cost per camera, monthly cost, or the onboarding fee. Those
 * numbers reaching a client contract is the failure this whole design is
 * shaped around.
 *
 * Run: node tests/po-parse/test-parse.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

global.window = global;
const { parseHakimoPO } = require(path.resolve(__dirname, '..', '..', 'src', 'features', 'po-parse.js'));

const read = (n) => fs.readFileSync(path.join(__dirname, n), 'utf8');

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (e) { failures++; console.error('  ✗ ' + name + '\n      ' + e.message); }
}

console.log('po-parse — Hakimo purchase orders');

check('a table SKU parses every field', () => {
  const r = parseHakimoPO(read('standard-sku.txt'));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.poNumber, 'SCW-2026-0199');
  assert.deepStrictEqual(r.fields, {
    client_name:      'Northgate Partners',
    site_address:     '100 Example Pkwy, 6th floor suite 600, Springfield, IL 62701',
    camera_count:     '16',
    service:          'Remote Guarding, High Traffic / Multifamily (SCAN), 12/7',
    monitoring_hours: '7am-7pm daily, 12 hours (12/7), Eastern Time. Can be changed at any time',
    target_go_live:   'December 18, 2026',
    initial_term:     '1 year'
  });
});

check('an off-table schedule survives intact', () => {
  const r = parseHakimoPO(read('custom-schedule.txt'));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.poNumber, 'SCW-2026-0200');
  assert.strictEqual(r.fields.client_name, 'Harbor Point Center');
  assert.strictEqual(r.fields.camera_count, '4');
  assert.strictEqual(
    r.fields.service,
    'Remote Guarding, custom schedule (weeknights 7pm-7am plus 24-hour weekends)',
    'this is why Service is free text and not a dropdown'
  );
  assert.strictEqual(
    r.fields.monitoring_hours,
    'Weeknights 7pm-7am (12 hours); weekends 24 hours; Eastern Time'
  );
});

check('the bracketed ship-to note is stripped but reported', () => {
  const r = parseHakimoPO(read('custom-schedule.txt'));
  assert.strictEqual(r.fields.site_address, '450 Example Road, Columbia, SC 29223',
    'the internal note must not reach the contract');
  assert.ok(r.notes.some((n) => /ship-to/i.test(n)),
    'but the open question must be surfaced to whoever is sending');
});

check('NEVER returns cost per camera or the onboarding fee', () => {
  ['standard-sku.txt', 'custom-schedule.txt'].forEach((f) => {
    const r = parseHakimoPO(read(f));
    const blob = JSON.stringify(r.fields);
    assert.ok(!/\$/.test(blob), 'no money at all in fields: ' + blob);
    ['monitoring_fee_per_camera', 'monthly_total', 'onboarding_fee',
     'cost_per_camera', 'cost_monthly'].forEach((k) => {
      assert.ok(!(k in r.fields), k + ' must never be parsed from a PO');
    });
  });
  // The figures, named, so a future "helpful" addition fails loudly.
  const a = JSON.stringify(parseHakimoPO(read('standard-sku.txt')));
  ['$11', '$176', '$999', '2,112'].forEach((n) => {
    assert.ok(a.indexOf(n) === -1, 'cost ' + n + ' leaked into the result');
  });
  const b = JSON.stringify(parseHakimoPO(read('custom-schedule.txt')));
  ['$13', '$52', '$444', '624'].forEach((n) => {
    assert.ok(b.indexOf(n) === -1, 'cost ' + n + ' leaked into the result');
  });
});

check('a document that is not a PO fills nothing', () => {
  const r = parseHakimoPO('RESELLER AGREEMENT\nTHIS RESELLER AGREEMENT is made between...');
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.fields, {});
  assert.ok(r.notes.length);
});

check('empty input is handled, not thrown on', () => {
  ['', null, undefined].forEach((v) => {
    const r = parseHakimoPO(v);
    assert.strictEqual(r.ok, false);
  });
});

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
