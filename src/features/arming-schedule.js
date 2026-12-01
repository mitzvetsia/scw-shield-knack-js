/*** ARMING SCHEDULE — read the site's configured hours off the page ***
 *
 *   SCW.readArmingSchedule(opts) → { ok, rows, windows, missingDays, … }
 *   SCW.armingScheduleHtml(opts) → HTML for the modal panel
 *
 * The Remote Guarding Service page renders the site's arming schedule as an
 * ordinary Knack table (view_555: Day of the week / Arm Time / Disarm Time /
 * Arming Notes). This reads it straight out of that table's DOM — no API
 * key, no request, nothing shipped in this bundle that shouldn't be.
 *
 * ⚠️ WHY THIS DOES NOT AUTO-VERIFY
 * ================================
 * It would be easy to compare this table against the Monitoring hours typed
 * into the Covered Location Form and print "matches" or "does not match".
 * Don't. The PO states hours as prose ("Weeknights 7pm-7am (12 hours);
 * weekends 24 hours; Eastern Time"); the table states them as per-day arm
 * and disarm times that run across midnight and chain into the next day. Any
 * equality check between the two is a guess, and a WRONG "matches" is worse
 * than no check at all: it tells whoever is sending that a contract has been
 * verified when nobody looked.
 *
 * So this shows the schedule as configured, beside the field, and lets the
 * person sending compare. The one thing it does assert is a fact it can read
 * directly: which days of the week have NO row at all. That is a gap on the
 * page's own terms, independent of what any PO says.
 *
 * Rows are read as rendered, so a paginated table is reported as partial
 * rather than treated as complete.
 ********************************************************************/
(function () {
  'use strict';

  window.SCW = window.SCW || {};

  var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday',
              'Saturday', 'Sunday'];

  // Longest spelling first, so "mon" never matches inside "monday".
  var DAY_WORDS = [
    ['mondays', 0], ['monday', 0], ['mon', 0],
    ['tuesdays', 1], ['tuesday', 1], ['tues', 1], ['tue', 1],
    ['wednesdays', 2], ['wednesday', 2], ['weds', 2], ['wed', 2],
    ['thursdays', 3], ['thursday', 3], ['thurs', 3], ['thur', 3], ['thu', 3],
    ['fridays', 4], ['friday', 4], ['fri', 4],
    ['saturdays', 5], ['saturday', 5], ['sat', 5],
    ['sundays', 6], ['sunday', 6], ['sun', 6]
  ];
  var DAY_RE = new RegExp('\\b(' + DAY_WORDS.map(function (d) { return d[0]; }).join('|') + ')\\b', 'g');
  var DAY_IX = {};
  DAY_WORDS.forEach(function (d) { DAY_IX[d[0]] = d[1]; });

  // Anything between two day names that makes them a RANGE rather than a
  // list. "Monday-Friday" is all five; "Saturday and Sunday" is two.
  var RANGE_RE = /^[\s]*(-|–|—|to|thru|through|till|until)[\s]*$/i;

  /**
   * Which days of the week a schedule row's day label covers.
   * Handles single days, lists ("Saturday and Sunday"), ranges in any
   * spelling ("Monday-Friday", "Mon - Fri", "Monday through Friday",
   * and wrapping ranges like "Friday-Monday"), and the words daily,
   * weekday and weekend. "Holiday" covers no weekday.
   *
   * @return {number[]} indexes into DAYS, ascending, no repeats
   */
  function daysCovered(label) {
    var t = String(label == null ? '' : label).toLowerCase()
      .replace(/[–—]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
    if (!t) return [];

    if (/\b(daily|every ?day|all days|7 days|seven days)\b/.test(t)) {
      return [0, 1, 2, 3, 4, 5, 6];
    }

    // Expand the collective words into day names, then parse normally.
    t = t.replace(/\bweek ?days?\b/g, 'monday-friday')
         .replace(/\bweek ?ends?\b/g, 'saturday and sunday');

    var hits = [], m;
    DAY_RE.lastIndex = 0;
    while ((m = DAY_RE.exec(t)) !== null) {
      hits.push({ ix: DAY_IX[m[1]], start: m.index, end: m.index + m[1].length });
    }
    if (!hits.length) return [];

    var out = {};
    for (var i = 0; i < hits.length; i++) {
      out[hits[i].ix] = true;
      if (i + 1 < hits.length) {
        var between = t.slice(hits[i].end, hits[i + 1].start);
        if (RANGE_RE.test(between)) {
          // Walk forward from a to b, wrapping at the end of the week.
          var a = hits[i].ix, b = hits[i + 1].ix, guard = 0;
          while (a !== b && guard++ < 7) { a = (a + 1) % 7; out[a] = true; }
        }
      }
    }

    return Object.keys(out).map(Number).sort(function (x, y) { return x - y; });
  }

  var DEFAULTS = {
    viewId:  'view_555',
    fDay:    'field_268',
    fArm:    'field_269',
    fDisarm: 'field_270',
    fNotes:  'field_318'
  };

  // Knack prints an empty cell as &nbsp;, which trims to  , not ''.
  function cellText(tr, key) {
    var td = tr.querySelector('td.' + key);
    if (!td) return '';
    return String(td.textContent || '')
      .replace(/ /g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function readArmingSchedule(opts) {
    var o = {}, k;
    for (k in DEFAULTS) if (DEFAULTS.hasOwnProperty(k)) o[k] = DEFAULTS[k];
    if (opts) for (k in opts) if (opts.hasOwnProperty(k) && opts[k]) o[k] = opts[k];

    var view = document.getElementById(o.viewId);
    if (!view) return { ok: false, reason: 'no-view', rows: [] };

    var tbody = view.querySelector('table tbody');
    if (!tbody) return { ok: false, reason: 'no-table', rows: [] };

    var rows = [].slice.call(tbody.querySelectorAll('tr')).map(function (tr) {
      return {
        day:    cellText(tr, o.fDay),
        arm:    cellText(tr, o.fArm),
        disarm: cellText(tr, o.fDisarm),
        notes:  cellText(tr, o.fNotes)
      };
    }).filter(function (r) { return r.day; });

    if (!rows.length) return { ok: false, reason: 'empty', rows: [] };

    // "Showing 1-11 of 11" — if the view is paginated, say so rather than
    // letting a partial page read as the whole schedule.
    var shown = rows.length, total = rows.length, truncated = false;
    var sum = view.querySelector('.kn-entries-summary');
    if (sum) {
      var m = String(sum.textContent || '').match(/of\s+([\d,]+)/i);
      if (m) {
        total = parseInt(m[1].replace(/,/g, ''), 10) || rows.length;
        truncated = total > shown;
      }
    }

    // A row whose arm and disarm times are the same covers the whole day.
    rows.forEach(function (r) {
      r.allDay = !!(r.arm && r.disarm && r.arm === r.disarm);
    });

    // Which weekdays have no row at all, taking ranges and lists at their
    // word: "Monday-Friday" is five days, not two.
    var covered = {};
    rows.forEach(function (r) {
      daysCovered(r.day).forEach(function (ix) { covered[DAYS[ix]] = true; });
    });
    var missingDays = DAYS.filter(function (d) { return !covered[d]; });

    // Collapse repeated rows (eight identical Holiday rows) for display.
    var windows = [], seen = {};
    rows.forEach(function (r) {
      var sig = r.day + '|' + r.arm + '|' + r.disarm;
      if (seen[sig] !== undefined) {
        windows[seen[sig]].count++;
        if (r.notes) windows[seen[sig]].notes.push(r.notes);
        return;
      }
      seen[sig] = windows.length;
      windows.push({
        day: r.day, arm: r.arm, disarm: r.disarm, allDay: r.allDay,
        count: 1, notes: r.notes ? [r.notes] : []
      });
    });

    return {
      ok: true, rows: rows, windows: windows, missingDays: missingDays,
      shown: shown, total: total, truncated: truncated
    };
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;',
               '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function armingScheduleHtml(opts) {
    var r = readArmingSchedule(opts);
    if (!r.ok) {
      if (r.reason === 'no-view' || r.reason === 'no-table') return '';
      return '<div class="scw-esig-arm scw-esig-arm--none">' +
               'No arming schedule is set on this page.' +
             '</div>';
    }

    var lines = r.windows.map(function (w) {
      var when = w.allDay ? '24 hours'
               : (w.arm && w.disarm) ? (w.arm + ' – ' + w.disarm)
               : (w.arm || w.disarm || '—');
      var label = esc(w.day) + (w.count > 1 ? ' ×' + w.count : '');
      var note  = w.notes.length
        ? ' <span class="scw-esig-arm__note">' + esc(w.notes.join(', ')) + '</span>'
        : '';
      return '<li><span class="scw-esig-arm__day">' + label + '</span>' +
             '<span class="scw-esig-arm__when">' + esc(when) + '</span>' + note + '</li>';
    }).join('');

    var warn = '';
    if (r.missingDays.length) {
      warn = '<div class="scw-esig-arm__warn">No row for ' +
             esc(r.missingDays.join(', ')) +
             '. Those days are not covered by the schedule on this page.</div>';
    }
    if (r.truncated) {
      warn += '<div class="scw-esig-arm__warn">Showing ' + r.shown + ' of ' +
              r.total + ' rows — open the Arming Schedule table to see the rest.</div>';
    }

    return '<div class="scw-esig-arm">' +
             '<div class="scw-esig-arm__head">Arming schedule on this page</div>' +
             '<ul class="scw-esig-arm__list">' + lines + '</ul>' + warn +
             '<div class="scw-esig-arm__foot">Compare this with the PO. It is ' +
               'shown for checking only and is not copied into the form.</div>' +
           '</div>';
  }

  SCW.readArmingSchedule = readArmingSchedule;
  SCW.armingScheduleHtml = armingScheduleHtml;
  SCW.daysCovered = daysCovered;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { readArmingSchedule: readArmingSchedule,
                       armingScheduleHtml: armingScheduleHtml,
                       daysCovered: daysCovered };
  }
})();
