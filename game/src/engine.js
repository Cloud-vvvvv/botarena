// BotArena engine — sealed-bid delivery duels between autonomous bots.
//
// The whole discipline in one file, pure and deterministic: no DOM, no
// clock, no Math.random. The same seed and the same two bots always produce
// a byte-identical duel log, in the browser and under Node alike, which is
// what makes every duel replayable from its seed alone.
//
// Rules (the arena's contract):
//   - A duel is exactly 30 delivery orders, played twice: leg 1 with bot A
//     in seat 0, leg 2 with the seats swapped. Seat 0 holds tie priority.
//   - Each order needs 1-5 capacity units and pays at most 8-28 points
//     (its price ceiling). Each bot starts every leg with 24 capacity.
//   - On every order both bots see the order size, the price ceiling and
//     their own remaining capacity, then submit one hidden integer bid or
//     pass. A bid is valid only above the bot's cost (3 points per capacity
//     unit), at or below the ceiling, and only with enough capacity left.
//   - The lowest valid bid wins; equal bids go to seat priority. The winner
//     spends the capacity and earns bid minus cost. Higher total over both
//     legs wins the duel; equal totals are a draw.
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BotArena = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ORDERS_PER_LEG = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;
  var SIZE_MIN = 1, SIZE_MAX = 5;
  var CEILING_MIN = 8, CEILING_MAX = 28;

  // ---- deterministic randomness -------------------------------------------
  // xmur3-style string hash feeding a mulberry32 stream. Small, fast, and
  // identical in every JS engine because it only uses 32-bit integer ops.
  function hashSeed(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }
  function rngFrom(seedString) {
    var a = hashSeed(String(seedString));
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // cyrb53 over the canonical log text: the duel's fingerprint.
  function logHash(text) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    return n.toString(16).padStart(12, '0').slice(-12);
  }

  // ---- order sequence ------------------------------------------------------
  // One sequence per seed, shared by both legs: the swap is the only change,
  // so seat priority is the only thing the second leg can prove.
  function generateOrders(seed) {
    var rnd = rngFrom('botarena:orders:' + seed);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_LEG; i++) {
      orders.push({
        index: i,
        size: SIZE_MIN + Math.floor(rnd() * (SIZE_MAX - SIZE_MIN + 1)),
        ceiling: CEILING_MIN + Math.floor(rnd() * (CEILING_MAX - CEILING_MIN + 1)),
      });
    }
    return orders;
  }

  function costOf(order) { return COST_PER_UNIT * order.size; }

  // Why a submitted bid does not count, or null when it is valid.
  // Passing is always legal and is represented by null, never by a number.
  function bidProblem(bid, order, capacity) {
    if (bid === null || bid === undefined) return null; // a pass
    if (typeof bid !== 'number' || !Number.isInteger(bid)) return 'not an integer bid';
    if (capacity < order.size) return 'not enough capacity';
    if (bid <= costOf(order)) return 'at or below cost ' + costOf(order);
    if (bid > order.ceiling) return 'above ceiling ' + order.ceiling;
    return null;
  }
  function isValidBid(bid, order, capacity) {
    return bid !== null && bid !== undefined && bidProblem(bid, order, capacity) === null;
  }

  // ---- the bots ------------------------------------------------------------
  // A bot is { id, name, tagline, blurb, color, bid(state) }.
  // state = { seed, leg, seat, orderIndex, ordersTotal, ordersLeft,
  //           size, ceiling, cost, capacity, score }
  // Everything a bot may see, nothing it may not: no opponent capacity, no
  // opponent bid, no future orders. Return an integer bid or null to pass.
  // Bots must be deterministic in (seed, state); Zufall-fix derives its
  // stream from exactly those, so its "randomness" replays perfectly.

  function clampBid(bid, s) {
    if (bid === null) return null;
    bid = Math.round(bid);
    if (bid <= s.cost) bid = s.cost + 1;
    if (bid > s.ceiling) bid = s.ceiling;
    return bid <= s.cost ? null : bid; // ceiling at/below cost: dead order
  }
  function canBid(s) { return s.capacity >= s.size && s.ceiling > s.cost; }

  var BOTS = [
    {
      id: 'sprint', name: 'Sprint', color: '#ffb02e',
      tagline: 'Volume over margin',
      blurb: 'The cheapest bidder in the arena: about 30% of the headroom on nearly everything it can carry, skipping only capacity-hungry thin orders. Wins the most orders, earns the least on each — until its 24 capacity runs dry.',
      bid: function (s) {
        if (!canBid(s)) return null;
        var headroom = s.ceiling - s.cost;
        if (s.size >= 4 && headroom < 8 && s.ordersLeft > 8) return null;
        // Still the cheapest bidder in the arena — just not suicidal about it.
        return clampBid(s.cost + Math.max(2, Math.round(headroom * 0.3)), s);
      },
    },
    {
      id: 'marge', name: 'Marge', color: '#ff5d73',
      tagline: 'Margin or nothing',
      blurb: 'Ignores thin orders entirely. Only moves when the ceiling leaves at least 7 points of headroom, then asks a high price and dares you to undercut something worth having. Spends leftover capacity late rather than waste it.',
      bid: function (s) {
        if (!canBid(s)) return null;
        var headroom = s.ceiling - s.cost;
        if (headroom >= 7) return clampBid(Math.max(s.cost + 5, s.ceiling - 6), s);
        if (s.ordersLeft <= 8 && headroom >= 4) return clampBid(s.cost + 4, s);
        return null;
      },
    },
    {
      id: 'taktik', name: 'Taktik', color: '#38d6c4',
      tagline: 'Reads the clock and the tank',
      blurb: 'Prices scarcity: when capacity is plentiful against the orders left it bids low to convert it; when capacity is scarce it charges for it. In the endgame it dumps whatever is left at cost+1 rather than carry it home.',
      bid: function (s) { return taktikBid(TAKTIK_V1, s); },
    },
    {
      id: 'zufall', name: 'Zufall-fix', color: '#b78bff',
      tagline: 'Seeded chaos, perfectly replayable',
      blurb: 'Passes about a third of orders and bids anywhere in the legal range on the rest, from a pseudo-random stream derived from the duel seed. Unpredictable to face, identical on every replay.',
      bid: function (s) {
        if (!canBid(s)) return null;
        var rnd = rngFrom('botarena:zufall:' + s.seed + ':' + s.leg + ':' + s.orderIndex);
        if (rnd() < (s.size >= 4 ? 0.45 : 0.25)) return null;
        var span = s.ceiling - s.cost; // legal bids: cost+1 .. ceiling
        return clampBid(s.cost + Math.max(1, Math.round(span * (0.3 + rnd() * 0.6))), s);
      },
    },
    {
      id: 'falke', name: 'Falke', color: '#6ea8ff',
      tagline: 'The sniper',
      blurb: 'Waits. Only strikes small orders (size 1-2) with fat ceilings — 8+ points of headroom — where one capacity unit buys the most margin, and keeps its powder dry until the late orders force its hand.',
      bid: function (s) {
        if (!canBid(s)) return null;
        var headroom = s.ceiling - s.cost;
        var late = s.ordersLeft <= 7;
        if (!late && !(s.size <= 2 && headroom >= 8)) return null;
        if (late && headroom < 3 && s.ordersLeft > 2) return null;
        return clampBid(s.cost + Math.max(3, Math.round(headroom * 0.32)), s);
      },
    },
    {
      id: 'endspurt', name: 'Endspurt', color: '#9be15d',
      tagline: 'The closer',
      blurb: 'Nearly silent for over half the leg, taking only gifts. From order 18 it spends its untouched 24 capacity at a real margin, buying the endgame while early spenders watch with empty tanks.',
      bid: function (s) {
        if (!canBid(s)) return null;
        var headroom = s.ceiling - s.cost;
        if (s.orderIndex < 17) {
          // Gifts only: tiny order, huge ceiling, still bid low to secure it.
          return (s.size === 1 && headroom >= 12) ? clampBid(s.cost + 3, s) : null;
        }
        return clampBid(s.cost + Math.max(2, Math.round(headroom * 0.55)), s);
      },
    },
  ];

  // Taktik as a parameterised family: the Versions screen pits two tunings
  // of this exact function against the same opponents on the same seeds.
  var TAKTIK_V1 = { baseMargin: 3, scarcityWeight: 0.7, endgameStart: 25, reserve: 3 };
  var TAKTIK_V2 = { baseMargin: 4, scarcityWeight: 1.0, endgameStart: 27, reserve: 6 };
  function taktikBid(p, s) {
    if (!canBid(s)) return null;
    var headroom = s.ceiling - s.cost;
    // Endgame: leftover capacity is worthless after order 30, so convert it.
    if (s.orderIndex >= p.endgameStart) return clampBid(s.cost + 1, s);
    // Scarcity: capacity per remaining order. ~2.4 units/order is the
    // break-even burn rate (24 capacity over the first 10 orders); below
    // the reserve line, demand a bigger slice of the headroom.
    var perOrder = s.capacity / Math.max(1, s.ordersLeft);
    var scarcity = Math.max(0, 1.6 - perOrder) / 1.6; // 0 plentiful .. 1 dry
    var margin = p.baseMargin + Math.round(headroom * p.scarcityWeight * scarcity);
    if (s.capacity <= p.reserve && headroom < 6) return null; // guard the tank
    return clampBid(s.cost + margin, s);
  }
  function makeTaktik(version, params) {
    return {
      id: 'taktik-' + version, name: 'Taktik ' + version, color: '#38d6c4',
      tagline: 'Parameterised tuning ' + version,
      blurb: 'Taktik family, tuning ' + version + ': baseMargin ' + params.baseMargin +
        ', scarcityWeight ' + params.scarcityWeight + ', endgameStart ' + params.endgameStart +
        ', reserve ' + params.reserve + '.',
      params: Object.assign({}, params),
      bid: function (s) { return taktikBid(params, s); },
    };
  }

  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }

  // ---- running a duel ------------------------------------------------------
  function visibleState(seed, leg, seat, order, capacity, score) {
    return {
      seed: seed, leg: leg, seat: seat,
      orderIndex: order.index, ordersTotal: ORDERS_PER_LEG,
      ordersLeft: ORDERS_PER_LEG - order.index,
      size: order.size, ceiling: order.ceiling, cost: costOf(order),
      capacity: capacity, score: score,
    };
  }

  // One leg: seatBots[0] holds tie priority. Returns per-order records with
  // everything a replay needs to explain itself.
  function runLeg(seed, leg, seatBots, orders) {
    var capacity = [START_CAPACITY, START_CAPACITY];
    var score = [0, 0];
    var records = [];
    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      var bids = [null, null], problems = [null, null];
      for (var seat = 0; seat < 2; seat++) {
        var raw;
        try {
          raw = seatBots[seat].bid(visibleState(seed, leg, seat, order, capacity[seat], score[seat]));
        } catch (err) {
          raw = undefined; problems[seat] = 'bot threw: ' + (err && err.message ? err.message : err);
        }
        if (problems[seat] === null) problems[seat] = bidProblem(raw, order, capacity[seat]);
        bids[seat] = (raw === undefined ? null : raw);
      }
      var valid = [isValidBid(bids[0], order, capacity[0]), isValidBid(bids[1], order, capacity[1])];
      var winnerSeat = null, reason;
      if (valid[0] && valid[1]) {
        if (bids[0] < bids[1]) { winnerSeat = 0; reason = 'lower bid'; }
        else if (bids[1] < bids[0]) { winnerSeat = 1; reason = 'lower bid'; }
        else { winnerSeat = 0; reason = 'equal bids — seat priority'; }
      } else if (valid[0] || valid[1]) {
        winnerSeat = valid[0] ? 0 : 1; reason = 'only valid bid';
      } else {
        reason = order.ceiling <= costOf(order)
          ? 'ceiling at or below cost — no valid bid exists'
          : 'both passed or bid invalid';
      }
      var earned = 0;
      if (winnerSeat !== null) {
        earned = bids[winnerSeat] - costOf(order);
        capacity[winnerSeat] -= order.size;
        score[winnerSeat] += earned;
      }
      records.push({
        leg: leg, index: order.index, size: order.size, ceiling: order.ceiling,
        cost: costOf(order), bids: bids.slice(), problems: problems.slice(),
        valid: valid.slice(), winnerSeat: winnerSeat, reason: reason,
        earned: earned, capacityAfter: capacity.slice(), scoreAfter: score.slice(),
      });
    }
    return { records: records, score: score, capacityLeft: capacity };
  }

  // A duel: same orders twice, seats swapped. botA/botB are bot objects;
  // totals are reported from botA's and botB's point of view.
  function runDuel(botA, botB, seed) {
    seed = String(seed);
    var orders = generateOrders(seed);
    var leg1 = runLeg(seed, 1, [botA, botB], orders); // A in seat 0
    var leg2 = runLeg(seed, 2, [botB, botA], orders); // B in seat 0
    var totalA = leg1.score[0] + leg2.score[1];
    var totalB = leg1.score[1] + leg2.score[0];
    var log = {
      app: 'botarena', version: 1, seed: seed,
      botA: botA.id, botB: botB.id,
      orders: orders.map(function (o) { return { size: o.size, ceiling: o.ceiling }; }),
      legs: [leg1.records, leg2.records],
      legScores: [
        { seat0: leg1.score[0], seat1: leg1.score[1] },
        { seat0: leg2.score[0], seat1: leg2.score[1] },
      ],
      totalA: totalA, totalB: totalB,
      winner: totalA > totalB ? 'A' : (totalB > totalA ? 'B' : 'draw'),
    };
    log.hash = logHash(canonical(log));
    return log;
  }

  // Canonical text of everything that defines the duel outcome. The hash is
  // taken over this, so any tampering with an exported log breaks it.
  function canonical(log) {
    var parts = ['botarena/1', log.seed, log.botA, log.botB];
    log.orders.forEach(function (o) { parts.push(o.size + '/' + o.ceiling); });
    log.legs.forEach(function (records, li) {
      records.forEach(function (r) {
        parts.push('L' + (li + 1) + '#' + r.index + ':' +
          (r.bids[0] === null ? '-' : r.bids[0]) + ',' +
          (r.bids[1] === null ? '-' : r.bids[1]) + '>' +
          (r.winnerSeat === null ? '-' : r.winnerSeat) + '+' + r.earned);
      });
    });
    parts.push(log.totalA + ':' + log.totalB);
    return parts.join('|');
  }

  // Export / import: the full log as JSON, verified on the way back in.
  function exportLog(log) { return JSON.stringify(log, null, 2); }
  function importLog(text) {
    var log = JSON.parse(text); // throws on malformed JSON: caller reports it
    if (!log || log.app !== 'botarena' || log.version !== 1) throw new Error('not a BotArena duel log (app/version)');
    if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_LEG) throw new Error('log must carry exactly 30 orders');
    if (!Array.isArray(log.legs) || log.legs.length !== 2 ||
        log.legs.some(function (l) { return !Array.isArray(l) || l.length !== ORDERS_PER_LEG; }))
      throw new Error('log must carry two legs of 30 order records');
    var recomputed = logHash(canonical(log));
    if (log.hash !== recomputed) throw new Error('hash mismatch: log says ' + log.hash + ', recomputed ' + recomputed);
    return log;
  }

  // What bid would have won this order for the given seat? The what-if a
  // replay shows: highest winning bid, or null when winning was impossible
  // (no capacity, or ceiling at/below cost).
  function winningThreshold(record, seat) {
    var capBefore = record.capacityAfter[seat] +
      (record.winnerSeat === seat ? record.size : 0);
    if (capBefore < record.size || record.ceiling <= record.cost) return null;
    var opp = 1 - seat;
    if (!record.valid[opp]) return record.ceiling; // any valid bid wins
    // Beat the opponent, or match them when holding seat priority. When the
    // opponent already bid cost+1 without priority against them, no legal
    // bid wins: cost itself is not a valid bid.
    var thr = seat === 0 ? record.bids[opp] : record.bids[opp] - 1;
    return thr > record.cost ? thr : null;
  }

  // ---- league --------------------------------------------------------------
  // Round-robin: every pair duels on every seed (each duel already plays
  // both seat orders). League points 3/1/0, plus the averages a judge can
  // sanity-check against the raw duel list, which is returned too.
  function roundRobin(bots, seeds) {
    var table = {};
    bots.forEach(function (b) {
      table[b.id] = { id: b.id, name: b.name, color: b.color, played: 0, won: 0, drawn: 0, lost: 0,
        points: 0, scoreFor: 0, scoreAgainst: 0, ordersWon: 0, capacitySpent: 0 };
    });
    var duels = [];
    for (var i = 0; i < bots.length; i++) for (var j = i + 1; j < bots.length; j++) {
      seeds.forEach(function (seed) {
        var log = runDuel(bots[i], bots[j], seed);
        duels.push(log);
        var A = table[bots[i].id], B = table[bots[j].id];
        A.played++; B.played++;
        A.scoreFor += log.totalA; A.scoreAgainst += log.totalB;
        B.scoreFor += log.totalB; B.scoreAgainst += log.totalA;
        if (log.winner === 'A') { A.won++; B.lost++; A.points += 3; }
        else if (log.winner === 'B') { B.won++; A.lost++; B.points += 3; }
        else { A.drawn++; B.drawn++; A.points += 1; B.points += 1; }
        log.legs.forEach(function (records, li) {
          records.forEach(function (r) {
            if (r.winnerSeat === null) return;
            var winnerBot = (li === 0) === (r.winnerSeat === 0) ? A : B;
            winnerBot.ordersWon++; winnerBot.capacitySpent += r.size;
          });
        });
      });
    }
    var rows = Object.keys(table).map(function (k) { return table[k]; });
    rows.forEach(function (r) {
      r.avgScore = r.played ? r.scoreFor / r.played : 0;
      r.avgDiff = r.played ? (r.scoreFor - r.scoreAgainst) / r.played : 0;
    });
    rows.sort(function (x, y) {
      return y.points - x.points || y.avgDiff - x.avgDiff || y.scoreFor - x.scoreFor;
    });
    return { rows: rows, duels: duels };
  }

  // ---- version comparison --------------------------------------------------
  // Two tunings of one family vs the same opponents on the same seeds.
  // Returns per-opponent totals for X and Y plus every order whose outcome
  // (winner, from the tuning's point of view) changed between the tunings.
  function compareVersions(botX, botY, opponents, seeds) {
    var perOpponent = [], changed = [];
    opponents.forEach(function (opp) {
      var row = { opponent: opp.id, opponentName: opp.name, xFor: 0, xAgainst: 0, yFor: 0, yAgainst: 0, xWins: 0, yWins: 0, duels: seeds.length };
      seeds.forEach(function (seed) {
        var lx = runDuel(botX, opp, seed);
        var ly = runDuel(botY, opp, seed);
        row.xFor += lx.totalA; row.xAgainst += lx.totalB;
        row.yFor += ly.totalA; row.yAgainst += ly.totalB;
        if (lx.winner === 'A') row.xWins++;
        if (ly.winner === 'A') row.yWins++;
        for (var li = 0; li < 2; li++) for (var oi = 0; oi < ORDERS_PER_LEG; oi++) {
          var rx = lx.legs[li][oi], ry = ly.legs[li][oi];
          // Outcome from the tuning's perspective: in leg 1 the tuning sits
          // in seat 0, in leg 2 in seat 1.
          var seat = li === 0 ? 0 : 1;
          var outX = rx.winnerSeat === null ? 'none' : (rx.winnerSeat === seat ? 'tuning' : 'opponent');
          var outY = ry.winnerSeat === null ? 'none' : (ry.winnerSeat === seat ? 'tuning' : 'opponent');
          if (outX !== outY || rx.bids[seat] !== ry.bids[seat]) {
            changed.push({ opponent: opp.id, seed: seed, leg: li + 1, index: oi,
              size: rx.size, ceiling: rx.ceiling,
              xBid: rx.bids[seat], yBid: ry.bids[seat],
              xOutcome: outX, yOutcome: outY,
              xEarned: outX === 'tuning' ? rx.earned : 0,
              yEarned: outY === 'tuning' ? ry.earned : 0 });
          }
        }
      });
      perOpponent.push(row);
    });
    return { perOpponent: perOpponent, changed: changed };
  }

  return {
    ORDERS_PER_LEG: ORDERS_PER_LEG, START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT, SIZE_MIN: SIZE_MIN, SIZE_MAX: SIZE_MAX,
    CEILING_MIN: CEILING_MIN, CEILING_MAX: CEILING_MAX,
    BOTS: BOTS, botById: botById,
    TAKTIK_V1: TAKTIK_V1, TAKTIK_V2: TAKTIK_V2, makeTaktik: makeTaktik,
    generateOrders: generateOrders, costOf: costOf,
    bidProblem: bidProblem, isValidBid: isValidBid,
    runDuel: runDuel, canonical: canonical, logHash: logHash,
    exportLog: exportLog, importLog: importLog,
    winningThreshold: winningThreshold,
    roundRobin: roundRobin, compareVersions: compareVersions,
    rngFrom: rngFrom, hashSeed: hashSeed,
  };
});
