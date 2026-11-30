/**
 * Guards the one failure mode that is silent end to end: a placeholder key
 * that exists in the modal but not in the eSignatures template (or vice
 * versa) renders as an EMPTY CELL on a signed contract. Nothing errors —
 * not the browser, not Make, not eSignatures.
 *
 * This pins the modal's key list against the template's, as a literal
 * expectation. When a field is added or renamed, update BOTH lists here
 * and in the template, and re-check the Make scenario's
 * placeholder_fields mapping (21.05 for the MSA, 21.06 for the CLF).
 *
 * Run: node tests/esig-contracts/test-keys.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(
  path.resolve(__dirname, '..', '..', 'src', 'features', 'esig-contracts.js'), 'utf8');

// The keys each eSignatures template actually declares, as the service
// reported them (list_templates → placeholder_keys), 2026-11-30.
const TEMPLATE_KEYS = {
  msa: ['client_name', 'client_address', 'client_notice_address'],
  clf: ['client_name', 'site_address', 'camera_count', 'service', 'monitoring_hours',
        'target_go_live', 'onboarding_fee', 'monitoring_fee_per_camera', 'monthly_total',
        'initial_term', 'billing_interval', 'replacement_cap']
};

function modalKeys(level) {
  const start = src.indexOf(level + ': {');
  assert.ok(start > -1, 'level ' + level + ' should exist');
  const end = src.indexOf('\n    }', start);
  const body = src.slice(start, end);
  return (body.match(/\{ key: '([a-z_]+)'/g) || []).map((m) => m.split("'")[1]);
}

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (e) { failures++; console.error('  ✗ ' + name + '\n      ' + e.message); }
}

console.log('esig-contracts — modal keys match the eSignatures templates');

Object.keys(TEMPLATE_KEYS).forEach((level) => {
  check(level + ': every modal field has a placeholder in the template', () => {
    const extra = modalKeys(level).filter((k) => TEMPLATE_KEYS[level].indexOf(k) === -1);
    assert.deepStrictEqual(extra, [],
      'these would be collected from staff and then silently dropped');
  });
  check(level + ': every template placeholder is collected by the modal', () => {
    const missing = TEMPLATE_KEYS[level].filter((k) => modalKeys(level).indexOf(k) === -1);
    assert.deepStrictEqual(missing, [],
      'these would render as empty cells on a signed contract');
  });
});

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
