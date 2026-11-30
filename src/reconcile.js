/*
 * Ghost Receipt – src/reconcile.js
 * Pure reconciliation logic. Zero runtime dependencies.
 * Works as a classic browser <script> (file://) and as a CommonJS module.
 *
 * SAMPLE DATA NOTICE: All order IDs, event IDs, item names, and monetary
 * amounts handled by this module are fictional. No real transactions are
 * represented.
 *
 * Algorithm (turn-4 – see design.md §1.2):
 *
 *  Step 0 – Guard input / build itemMap.
 *            Both `order` and `events` must be explicitly present in the input
 *            object (not undefined). `order` must be a plain object with a
 *            non-empty-string `id` and an array `items`. `events` must be an
 *            array. Any deviation returns a zero-eligibility Needs evidence
 *            result with a non-empty `errors` array.
 *
 *  Step 0b– Pre-validate each event. Field requirements:
 *            - `id`, `itemId`, `packageId`: non-empty strings (string type, no
 *              whitespace-only values). Non-string types (numbers, booleans,
 *              objects) are rejected.
 *            - `timestamp`: non-empty string that is a syntactically valid ISO
 *              8601 date/time (passes new Date() parse, not NaN). Whitespace-
 *              only strings, non-string types, and unparseable strings are
 *              rejected.
 *            - `amountCents`: safe positive integer (> 0, integer, safe).
 *            Pre-invalid rows stay in the pool so Step 1 can detect cross-valid/
 *            invalid conflicts within the same event ID.
 *
 *  Step 1 – Group ALL arrivals by event ID.
 *
 *  Step 2 – Classify each group: conflict → entire group Needs evidence;
 *            exact replay → first keeps status, rest become Duplicate.
 *
 *  Step 3 – Per-item cap using BigInt arithmetic for precision. Candidates
 *            (status null) sorted by id (lexicographic) for deterministic
 *            remainder allocation. Overflow within a per-item sum holds that
 *            item's candidates conservatively.
 *
 *  Step 4 – Aggregate using BigInt accumulators. Any intermediate sum that
 *            would exceed Number.MAX_SAFE_INTEGER causes aggregateOverflow.
 *            On overflow: status = Needs evidence, all aggregate fields = 0,
 *            and every row's eligibleCents is zeroed so no Verified row
 *            advertises spendable amounts from an unreliable total.
 *            capReductionCents is separately accumulated with BigInt and also
 *            zeroed on overflow.
 *
 *  Step 5 – Build sorted output rows. Every row carries eligibleCents.
 *            Rows sorted: timestamp ASC, id ASC.
 *
 *  Invariants:
 *    1. reconcile() never mutates its input.
 *    2. reconcile() is deterministic: identical inputs → identical outputs.
 *    3. Output rows sorted: timestamp ASC, id ASC.
 *    4. grossCents = sum(all valid-integer event amountCents regardless of status).
 *    5. totalCents + duplicateCents + heldCents + capReductionCents = grossCents.
 */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(); // CommonJS / Node
  } else {
    root.GhostReceipt = factory(); // browser global
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {

  // ── BigInt constants ──────────────────────────────────────────────────────
  // BigInt is available in all environments that support ES2020+ and all
  // Node.js ≥ 10. We use it only internally; all JSON-output values are
  // converted back to Number before returning.

  var BIG_MAX = BigInt(Number.MAX_SAFE_INTEGER); // 9007199254740991n

  // ── Monetary helpers ───────────────────────────────────────────────────────

  /**
   * Validate that a monetary value is a safe positive integer (cents).
   */
  function isValidCents(v) {
    return (
      typeof v === 'number' &&
      Number.isFinite(v) &&
      v > 0 &&
      v === Math.trunc(v) &&
      Number.isSafeInteger(v)
    );
  }

  /**
   * Convert a BigInt accumulator to a safe Number output value.
   * Returns { value: number, overflow: boolean }.
   * overflow is true when the BigInt exceeds MAX_SAFE_INTEGER.
   */
  function bigToSafe(big) {
    if (big > BIG_MAX) {
      return { value: Number.MAX_SAFE_INTEGER, overflow: true };
    }
    return { value: Number(big), overflow: false };
  }

  // ── String field validation ───────────────────────────────────────────────

  /**
   * Returns true when v is a non-empty string with at least one non-whitespace
   * character. Rejects numbers, booleans, objects, null, undefined, '', '   '.
   */
  function isNonEmptyString(v) {
    return typeof v === 'string' && v.trim().length > 0;
  }

  /**
   * Returns true when v is a non-empty string that represents a syntactically
   * valid ISO 8601 date/time WITH an explicit timezone (Z or ±HH:MM), and
   * where the date components are calendar-valid (no Feb 30, no hour 24, etc.).
   *
   * Rejected formats include:
   *   - date-only: '2026-10-31'
   *   - no timezone: '2026-10-31T10:00:00'
   *   - locale formats: '10/31/2026'
   *   - impossible dates: '2026-02-30T10:00:00Z'
   *   - out-of-range components: '2026-10-31T24:01:00Z'
   *   - invalid offsets: '2026-10-31T10:00:00+25:00'
   */
  // Strict ISO 8601 datetime pattern: YYYY-MM-DDTHH:MM:SS[.sss](Z|±HH:MM)
  var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-](\d{2}):(\d{2}))$/;

  function isValidTimestamp(v) {
    if (!isNonEmptyString(v)) return false;
    var m = ISO_RE.exec(v);
    if (!m) return false;

    var year  = Number(m[1]);
    var month = Number(m[2]);
    var day   = Number(m[3]);
    var hour  = Number(m[4]);
    var min   = Number(m[5]);
    var sec   = Number(m[6]);

    // Validate offset range when not Z.
    if (m[8] !== 'Z') {
      var oh = Number(m[9]);
      var om = Number(m[10]);
      if (oh > 23 || om > 59) return false;
    }

    // Cross-check date calendar validity: reconstruct from UTC components and
    // confirm the year/month/day round-trip. This catches Feb 30, etc.
    var check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year  ||
      check.getUTCMonth() + 1 !== month ||
      check.getUTCDate()       !== day
    ) return false;

    // Cross-check time components (hour 0-23, min 0-59, sec 0-59).
    if (hour > 23 || min > 59 || sec > 59) return false;

    return true;
  }

  // ── Payload comparison ─────────────────────────────────────────────────────

  /**
   * Compare the four business-payload fields between two event objects.
   * Uses === so type coercion is not silently applied.
   */
  function payloadsEqual(a, b) {
    return (
      a.itemId      === b.itemId      &&
      a.amountCents === b.amountCents &&
      a.packageId   === b.packageId   &&
      a.timestamp   === b.timestamp
    );
  }

  // ── Zero-eligibility result (used for malformed top-level input) ──────────

  function zeroResult(errors) {
    return {
      status:            'Needs evidence',
      totalCents:        0,
      grossCents:        0,
      duplicateCents:    0,
      heldCents:         0,
      capReductionCents: 0,
      rows:              [],
      errors:            errors || ['Malformed or missing input']
    };
  }

  // ── Main reconcile function ────────────────────────────────────────────────

  /**
   * reconcile({ order, events }) → result
   *
   * Never mutates input. Deterministic output.
   * Rows sorted: timestamp ASC, id ASC.
   * Every row carries eligibleCents.
   */
  function reconcile(input) {

    // ── Guard: validate top-level shape ────────────────────────────────────
    if (input === null || input === undefined || typeof input !== 'object') {
      return zeroResult(['Input must be a non-null object']);
    }

    // Both `order` and `events` must be explicitly present (not undefined).
    if (!('order' in input)) {
      return zeroResult(['Missing required field: order']);
    }
    if (!('events' in input)) {
      return zeroResult(['Missing required field: events']);
    }

    var order     = input.order;
    var eventsRaw = input.events;

    // `order` must be a non-null plain object.
    if (order === null || order === undefined || typeof order !== 'object' || Array.isArray(order)) {
      return zeroResult(['order must be a non-null, non-array object']);
    }

    // `order.id` must be a non-empty non-whitespace string.
    if (!isNonEmptyString(order.id)) {
      return zeroResult(['order.id must be a non-empty string']);
    }

    // `order.items` must be an array.
    if (!Array.isArray(order.items)) {
      return zeroResult(['order.items must be an array']);
    }

    // `events` must be an array.
    if (!Array.isArray(eventsRaw)) {
      return zeroResult(['events must be an array']);
    }

    var items  = order.items;
    var events = eventsRaw;

    // ── Build itemMap using null-prototype object to prevent pollution ─────
    var itemMap     = Object.create(null); // id → item
    var badItemIds  = Object.create(null); // id → true when paidCents invalid
    var seenItemIds = Object.create(null); // id → true; detect duplicates

    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!item || !isNonEmptyString(item.id)) continue;
      var iid = item.id; // already a non-empty string
      if (iid in seenItemIds) {
        // Duplicate item IDs: mark ambiguous – all events for this item held.
        badItemIds[iid] = true;
        continue;
      }
      seenItemIds[iid] = true;
      itemMap[iid] = item;
      if (!isValidCents(item.paidCents)) {
        badItemIds[iid] = true;
      }
    }

    // ── Step 0b: pre-validate each event ──────────────────────────────────
    // status=null means passed pre-validation, awaiting group classification.
    // status='Needs evidence' means pre-validation failed.

    var preTagged = [];

    for (var e = 0; e < events.length; e++) {
      var ev = events[e];

      // Handle null/undefined/non-object event entries
      if (ev === null || ev === undefined || typeof ev !== 'object') {
        preTagged.push({
          ev: {
            id: undefined, itemId: undefined, amountCents: undefined,
            packageId: undefined, timestamp: undefined
          },
          status:     'Needs evidence',
          reason:     'Event entry is not an object',
          preInvalid: true
        });
        continue;
      }

      // `id` must be a non-empty non-whitespace string.
      if (!isNonEmptyString(ev.id)) {
        preTagged.push({
          ev:         ev,
          status:     'Needs evidence',
          reason:     'Event id must be a non-empty string',
          preInvalid: true
        });
        continue;
      }

      // `itemId` must be a non-empty non-whitespace string.
      if (!isNonEmptyString(ev.itemId)) {
        preTagged.push({
          ev:         ev,
          status:     'Needs evidence',
          reason:     'Event itemId must be a non-empty string',
          preInvalid: true
        });
        continue;
      }

      // `packageId` must be a non-empty non-whitespace string.
      if (!isNonEmptyString(ev.packageId)) {
        preTagged.push({
          ev:         ev,
          status:     'Needs evidence',
          reason:     'Event packageId must be a non-empty string',
          preInvalid: true
        });
        continue;
      }

      // `timestamp` must be a non-empty string that is a valid ISO date.
      if (!isValidTimestamp(ev.timestamp)) {
        preTagged.push({
          ev:         ev,
          status:     'Needs evidence',
          reason:     'Event timestamp must be a non-empty valid ISO 8601 date string',
          preInvalid: true
        });
        continue;
      }

      // `amountCents` must be a safe positive integer.
      if (!isValidCents(ev.amountCents)) {
        preTagged.push({
          ev:         ev,
          status:     'Needs evidence',
          reason:     'Invalid amountCents: must be a positive safe integer',
          preInvalid: true
        });
        continue;
      }

      var itemIdStr = ev.itemId; // already a non-empty string

      // Unknown item reference.
      if (!(itemIdStr in itemMap)) {
        preTagged.push({
          ev:         ev,
          status:     'Needs evidence',
          reason:     'Unknown itemId: ' + ev.itemId,
          preInvalid: true
        });
        continue;
      }

      // Item with malformed or ambiguous paidCents.
      if (itemIdStr in badItemIds) {
        preTagged.push({
          ev:         ev,
          status:     'Needs evidence',
          reason:     'Item paidCents is invalid or ambiguous for itemId: ' + ev.itemId,
          preInvalid: true
        });
        continue;
      }

      // Package mismatch.
      var orderItem = itemMap[itemIdStr];
      if (ev.packageId !== orderItem.packageId) {
        preTagged.push({
          ev:         ev,
          status:     'Needs evidence',
          reason:     'Package mismatch: event packageId "' + ev.packageId +
                      '" does not match order packageId "' + orderItem.packageId + '"',
          preInvalid: true
        });
        continue;
      }

      // Passed all pre-validation checks.
      preTagged.push({ ev: ev, status: null, reason: null, preInvalid: false });
    }

    // ── Step 1: group ALL arrivals by event ID ─────────────────────────────
    var grouped    = Object.create(null);
    var groupOrder = [];

    for (var t = 0; t < preTagged.length; t++) {
      var tagged = preTagged[t];
      // Only group entries with a usable string id (non-empty strings passed pre-validation).
      // Pre-invalid entries with no usable id remain as ungrouped singletons.
      if (!isNonEmptyString(tagged.ev.id)) continue;
      var eid = tagged.ev.id;
      if (!(eid in grouped)) {
        grouped[eid] = [];
        groupOrder.push(eid);
      }
      grouped[eid].push(t);
    }

    // ── Step 2: classify each group ──────────────────────────────────────
    for (var g = 0; g < groupOrder.length; g++) {
      var id      = groupOrder[g];
      var indices = grouped[id];

      if (indices.length === 1) {
        // Singleton: pre-invalid keeps its status; valid stays null → Verified later.
        continue;
      }

      var first   = preTagged[indices[0]].ev;
      var allSame = true;
      for (var k = 1; k < indices.length; k++) {
        if (!payloadsEqual(first, preTagged[indices[k]].ev)) {
          allSame = false;
          break;
        }
      }

      if (allSame) {
        // All arrivals are identical. Keep first; mark rest Duplicate.
        for (var d = 1; d < indices.length; d++) {
          preTagged[indices[d]].status = 'Duplicate';
          preTagged[indices[d]].reason = 'Exact retransmission of event ' + id;
        }
      } else {
        // Conflict: mark every arrival in the group Needs evidence.
        for (var c = 0; c < indices.length; c++) {
          preTagged[indices[c]].status = 'Needs evidence';
          preTagged[indices[c]].reason = 'Conflicting payloads for event ID ' + id;
        }
      }
    }

    // ── Step 3: per-item cap (BigInt arithmetic) ──────────────────────────
    // Candidates are rows with status null (passed all checks, no conflict).
    // Sort by id (lexicographic) for deterministic remainder allocation.

    var itemCandidates = Object.create(null); // itemId → [indices]

    for (var p = 0; p < preTagged.length; p++) {
      if (preTagged[p].status !== null) continue;
      var cItemId = preTagged[p].ev.itemId;
      if (!(cItemId in itemCandidates)) itemCandidates[cItemId] = [];
      itemCandidates[cItemId].push(p);
    }

    // BigInt accumulator for capReductionCents across all items.
    var bigCapReduction = BigInt(0);
    var capOverflow     = false;

    for (var capItemId in itemCandidates) {
      var candidateIndices = itemCandidates[capItemId];

      // Sort by event id (lexicographic).
      candidateIndices.sort(function (a, b) {
        var ia = preTagged[a].ev.id;
        var ib = preTagged[b].ev.id;
        if (ia < ib) return -1;
        if (ia > ib) return  1;
        return 0;
      });

      var paidCents = itemMap[capItemId].paidCents;
      var bigPaid   = BigInt(paidCents);

      // Sum eligible amounts using BigInt to detect overflow.
      var bigSum = BigInt(0);
      var perItemOverflow = false;
      for (var ci = 0; ci < candidateIndices.length; ci++) {
        var amt = preTagged[candidateIndices[ci]].ev.amountCents;
        bigSum += BigInt(amt);
        // Check if the intermediate BigInt sum has grown excessively.
        // We allow it to grow naturally (BigInt is unbounded) and check
        // at the end whether it exceeds safe bounds for the final output.
        // A truly unbounded sum could only arise from astronomically many
        // events (each at MAX_SAFE_INTEGER) — BigInt handles this correctly.
      }

      if (bigSum <= bigPaid) {
        // No cap needed; mark all as Verified with full eligibility.
        for (var ci5 = 0; ci5 < candidateIndices.length; ci5++) {
          var idx5 = candidateIndices[ci5];
          preTagged[idx5].status      = 'Verified';
          preTagged[idx5].eligibleAmt = preTagged[idx5].ev.amountCents;
          preTagged[idx5].reason      = null;
        }
        continue;
      }

      // Cap applies. Compute per-event shares using BigInt floor division.
      // share[i] = floor(amountCents[i] * paidCents / sum)
      var bigRemaining = bigPaid;
      var shares       = [];
      for (var ci2 = 0; ci2 < candidateIndices.length; ci2++) {
        var bigAmt  = BigInt(preTagged[candidateIndices[ci2]].ev.amountCents);
        var bigFloor = (bigAmt * bigPaid) / bigSum; // BigInt integer division (floor for positive)
        shares.push(bigFloor);
        bigRemaining -= bigFloor;
      }

      // Distribute leftover cents to candidates in id-sorted order.
      for (var ci3 = 0; ci3 < candidateIndices.length && bigRemaining > BigInt(0); ci3++) {
        shares[ci3] += BigInt(1);
        bigRemaining -= BigInt(1);
      }

      // Accumulate capReductionCents for this item.
      var bigItemReduction = bigSum - bigPaid;
      bigCapReduction += bigItemReduction;
      // Check whether capReduction has overflowed safe integer range.
      if (bigCapReduction > BIG_MAX) {
        capOverflow = true;
      }

      for (var ci4 = 0; ci4 < candidateIndices.length; ci4++) {
        var idx        = candidateIndices[ci4];
        var origAmt    = preTagged[idx].ev.amountCents;
        var bigCapped  = shares[ci4];
        // Convert back to safe integer. Each share is ≤ paidCents ≤ MAX_SAFE_INTEGER.
        var capped     = Number(bigCapped);
        preTagged[idx].status      = 'Verified';
        preTagged[idx].eligibleAmt = capped;
        preTagged[idx].reason      = capped < origAmt
          ? 'Capped to ' + capped + ' cents (item cap ' + paidCents + ' cents)'
          : null;
      }
    }

    // Mark any remaining null-status as Verified with full eligibility.
    for (var r = 0; r < preTagged.length; r++) {
      if (preTagged[r].status === null) {
        preTagged[r].status      = 'Verified';
        preTagged[r].eligibleAmt = preTagged[r].ev.amountCents;
        preTagged[r].reason      = null;
      }
    }

    // ── Step 4: aggregate (BigInt accumulators) ───────────────────────────
    var bigGross = BigInt(0);
    var bigDup   = BigInt(0);
    var bigHeld  = BigInt(0);
    var bigTotal = BigInt(0);
    var anyNeedsEvidence = false;

    for (var a = 0; a < preTagged.length; a++) {
      var row    = preTagged[a];
      var rowAmt = isValidCents(row.ev.amountCents) ? BigInt(row.ev.amountCents) : BigInt(0);

      bigGross += rowAmt;

      if (row.status === 'Duplicate') {
        bigDup += rowAmt;
      } else if (row.status === 'Needs evidence') {
        bigHeld += rowAmt;
        anyNeedsEvidence = true;
      } else {
        // Verified
        var eligAmt = (typeof row.eligibleAmt === 'number') ? BigInt(row.eligibleAmt) : BigInt(0);
        bigTotal += eligAmt;
      }
    }

    // Convert BigInt aggregates to safe Numbers. Detect overflow in any bucket.
    var grossResult = bigToSafe(bigGross);
    var dupResult   = bigToSafe(bigDup);
    var heldResult  = bigToSafe(bigHeld);
    var totalResult = bigToSafe(bigTotal);

    var aggregateOverflow = grossResult.overflow || dupResult.overflow ||
                            heldResult.overflow  || totalResult.overflow ||
                            capOverflow;

    if (aggregateOverflow) {
      anyNeedsEvidence = true;
    }

    // Build diagnostic errors list.
    var errors = [];
    if (aggregateOverflow) {
      errors.push('Aggregate sum exceeds Number.MAX_SAFE_INTEGER; eligible total held conservatively');
    }

    // Convert capReductionCents (safe unless capOverflow).
    var capReductionOut;
    if (capOverflow || aggregateOverflow) {
      capReductionOut = 0;
    } else {
      var capResult   = bigToSafe(bigCapReduction);
      capReductionOut = capResult.overflow ? 0 : capResult.value;
      if (capResult.overflow) {
        aggregateOverflow = true;
        anyNeedsEvidence  = true;
        errors.push('capReductionCents exceeds Number.MAX_SAFE_INTEGER; held conservatively');
      }
    }

    // ── Step 5: build sorted rows ─────────────────────────────────────────
    var rows = [];
    for (var b = 0; b < preTagged.length; b++) {
      var src = preTagged[b];
      // On aggregate overflow, zero out eligibleCents so no Verified row
      // advertises a spendable amount derived from an unreliable total.
      var eligibleCents = 0;
      if (src.status === 'Verified' && !aggregateOverflow) {
        eligibleCents = (typeof src.eligibleAmt === 'number') ? src.eligibleAmt : 0;
      }
      var rowObj = {
        id:            src.ev.id,
        itemId:        src.ev.itemId,
        amountCents:   src.ev.amountCents,
        packageId:     src.ev.packageId,
        timestamp:     src.ev.timestamp,
        status:        src.status,
        eligibleCents: eligibleCents,
        reason:        src.reason
      };
      rows.push(rowObj);
    }

    // Sort: UTC instant ASC (from timestamp), then id ASC, then business-payload
    // fields for stability when rows share the same instant and id.
    //
    // Date.parse / getTime() loses sub-millisecond precision: '10:00:00.0001Z'
    // and '10:00:00.0000Z' both parse to the same millisecond value.  To preserve
    // full sub-second ordering without a fixed digit cutoff we use:
    //
    //   Step 1 — Compare integer UTC whole-seconds (derived from Date.parse epoch-ms
    //            floor-divided by 1000; correct for negative pre-epoch values too).
    //   Step 2 — When whole-seconds tie, compare fractional-second strings padded
    //            with trailing zeros to the same length.  Padding right means
    //            '.1', '.10', '.100' all become the same value while '.1' < '.11'
    //            and any length of ultra-high-precision fraction compares correctly.
    //
    // For invalid / absent timestamps the key is null (sorts to end).

    // Convert a valid ISO timestamp string to a { sec: BigInt, frac: string } key.
    // Returns null for invalid/absent timestamps (caller sorts those to end).
    function timestampKey(ts) {
      if (!ts || typeof ts !== 'string') return null;
      var m = ISO_RE.exec(ts);
      if (!m) return null;

      // Obtain UTC epoch-ms (accurate to ms; offset folded in by Date.parse).
      var epochMs = Date.parse(ts);
      if (isNaN(epochMs)) return null;

      // Convert to BigInt and floor-divide by 1000 to get whole UTC seconds.
      // BigInt division truncates toward zero; for negative values we subtract 999
      // to get floor (e.g. -1ms → floor(-1/1000) = -1 sec, not 0).
      var bigEpochMs = BigInt(epochMs);
      var bigWholeSec;
      if (bigEpochMs >= BigInt(0)) {
        bigWholeSec = bigEpochMs / BigInt(1000);
      } else {
        bigWholeSec = (bigEpochMs - BigInt(999)) / BigInt(1000);
      }

      // Extract raw fractional-seconds string (digits after '.'), or '' if none.
      var frac = m[7] ? m[7].slice(1) : ''; // strip leading '.'

      return { sec: bigWholeSec, frac: frac };
    }

    // Compare two fractional-second strings with arbitrary precision.
    // Pads both right with '0' to equal length, then compares lexicographically.
    // This correctly handles: '' == '0' == '00', '.1' == '.10', '.1' < '.11', etc.
    function compareFrac(a, b) {
      // Normalize trailing zeros: strip them so '' == '0' == '00'.
      // But we must NOT strip non-trailing zeros: '.10' should == '.1' not '.10'
      // We pad both to the same length to avoid cross-length lexicographic errors:
      //   '.9' vs '.10' — if compared as strings '9' > '10' (wrong); padding gives
      //   '90' vs '10' (still wrong for digit sort). We need digit-level comparison.
      // Correct approach: pad shorter string with trailing zeros to match longer.
      var len = Math.max(a.length, b.length);
      if (len === 0) return 0;
      // Pad both to `len` with trailing zeros.
      var pa = a, pb = b;
      while (pa.length < len) pa += '0';
      while (pb.length < len) pb += '0';
      // Now both strings have the same length; lexicographic == numeric comparison.
      if (pa < pb) return -1;
      if (pa > pb) return  1;
      return 0;
    }

    rows.sort(function (x, y) {
      // 1. UTC instant (full sub-second precision via sec + frac string)
      var xk = (x.timestamp && typeof x.timestamp === 'string') ? timestampKey(x.timestamp) : null;
      var yk = (y.timestamp && typeof y.timestamp === 'string') ? timestampKey(y.timestamp) : null;
      // null (invalid/absent) sorts to end.
      if (xk === null && yk === null) { /* fall through to id */ }
      else if (xk === null) return 1;
      else if (yk === null) return -1;
      else {
        // 1a. Whole seconds
        if (xk.sec < yk.sec) return -1;
        if (xk.sec > yk.sec) return  1;
        // 1b. Fractional seconds (string comparison with trailing-zero padding)
        var fracCmp = compareFrac(xk.frac, yk.frac);
        if (fracCmp !== 0) return fracCmp;
      }
      // 2. id
      var xi = (x.id == null) ? '' : String(x.id);
      var yi = (y.id == null) ? '' : String(y.id);
      if (xi < yi) return -1;
      if (xi > yi) return  1;
      // 3. status (Duplicate < Needs evidence < Verified lexicographically → D,N,V)
      var xs = x.status || '';
      var ys = y.status || '';
      if (xs < ys) return -1;
      if (xs > ys) return  1;
      // 4. packageId
      var xp = (x.packageId == null) ? '' : String(x.packageId);
      var yp = (y.packageId == null) ? '' : String(y.packageId);
      if (xp < yp) return -1;
      if (xp > yp) return  1;
      // 5. amountCents (numeric)
      var xa = (typeof x.amountCents === 'number' && isFinite(x.amountCents)) ? x.amountCents : 0;
      var ya = (typeof y.amountCents === 'number' && isFinite(y.amountCents)) ? y.amountCents : 0;
      if (xa < ya) return -1;
      if (xa > ya) return  1;
      // 6. itemId
      var xii = (x.itemId == null) ? '' : String(x.itemId);
      var yii = (y.itemId == null) ? '' : String(y.itemId);
      if (xii < yii) return -1;
      if (xii > yii) return  1;
      // 7. raw timestamp text (final deterministic tie-break for equal UTC instants
      //    whose textual representation differs, e.g. 'T10:00:00.1Z' vs
      //    'T12:00:00.100+02:00').  Lexicographic ASC on the raw string.
      var xt = (x.timestamp == null) ? '' : String(x.timestamp);
      var yt = (y.timestamp == null) ? '' : String(y.timestamp);
      if (xt < yt) return -1;
      if (xt > yt) return  1;
      return 0;
    });

    var result = {
      status:            anyNeedsEvidence ? 'Needs evidence' : 'Verified',
      totalCents:        aggregateOverflow ? 0 : totalResult.value,
      grossCents:        aggregateOverflow ? 0 : grossResult.value,
      duplicateCents:    aggregateOverflow ? 0 : dupResult.value,
      heldCents:         aggregateOverflow ? 0 : heldResult.value,
      capReductionCents: capReductionOut,
      rows:              rows
    };

    if (errors.length > 0) {
      result.errors = errors;
    }

    return result;
  }

  return { reconcile: reconcile };

}));
