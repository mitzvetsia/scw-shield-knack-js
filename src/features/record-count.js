/*** RECORD COUNT — how many records a table view on this page holds ***
 *
 *   SCW.countRecords(viewId) → { ok, total, shown, exact, … }
 *
 * Knack prints "Showing 1-11 of 11" above a table view. That trailing
 * number is the TRUE record count even when the table is paginated, so for
 * counting (unlike reading the rows themselves) pagination is not a problem
 * — which is why this reads the summary first and the rows only as a
 * fallback.
 *
 * When only the rows are available the count is a floor, not a total, and
 * `exact` is false so the caller can say so instead of asserting a number
 * that may be one page of several.
 *
 * Used for the monitored-camera count on the Covered Location Form. Unlike
 * the monitoring hours, this comparison IS safe to assert: both sides are
 * integers, so "11 records, 16 on the form" is a fact, not an
 * interpretation. See arming-schedule.js for the case where it isn't.
 ********************************************************************/
(function () {
  'use strict';

  window.SCW = window.SCW || {};

  function countRecords(viewId) {
    var view = viewId && document.getElementById(viewId);
    if (!view) return { ok: false, reason: 'no-view', total: 0, shown: 0, exact: false };

    var shown = 0;
    var tbody = view.querySelector('table tbody');
    if (tbody) {
      // Knack renders "No records found" as a single cell spanning the
      // table; a real record row carries an id.
      shown = [].slice.call(tbody.querySelectorAll('tr')).filter(function (tr) {
        return tr.id;
      }).length;
    }

    var sum = view.querySelector('.kn-entries-summary');
    if (sum) {
      var m = String(sum.textContent || '').match(/of\s+([\d,]+)/i);
      if (m) {
        var total = parseInt(m[1].replace(/,/g, ''), 10);
        if (!isNaN(total)) {
          return { ok: true, total: total, shown: shown, exact: true,
                   paginated: total > shown && shown > 0 };
        }
      }
    }

    if (!tbody) return { ok: false, reason: 'no-table', total: 0, shown: 0, exact: false };
    // No summary: all we can say is how many rows are on this page.
    return { ok: true, total: shown, shown: shown, exact: false, paginated: false };
  }

  SCW.countRecords = countRecords;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { countRecords: countRecords };
  }
})();
