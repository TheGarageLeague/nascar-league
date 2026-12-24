// League rules, shared by the web page and the results job (job/run.mjs). No page code here.
// "who" is decided by the host from the signed-in account: {admin: true}, {pid: "<account id>"} or null.
const League = (() => {
  const DRIVERS = ['Kyle Larson','Christopher Bell','Denny Hamlin','Ryan Blaney','Tyler Reddick','Chase Briscoe','Joey Logano','William Byron','Ty Gibbs','Austin Cindric','Bubba Wallace','Chase Elliott','Daniel Suárez','Carson Hocevar','Ryan Preece','Chris Buescher','Shane van Gisbergen','Ross Chastain','Michael McDowell','Todd Gilliland','Josh Berry','Erik Jones','Alex Bowman','Connor Zilisch','Corey Heim','Jesse Love'];
  const RACES = [['2027-02-21','Daytona 500'],['2027-02-28','Atlanta (EchoPark)'],['2027-03-07','COTA'],['2027-03-14','Phoenix'],['2027-03-21','Las Vegas'],['2027-04-04','Darlington'],['2027-04-11','Bristol'],['2027-04-18','Martinsville'],['2027-04-25','Talladega'],['2027-05-02','Texas'],['2027-05-09','Kansas'],['2027-05-16','Dover'],['2027-05-30','Charlotte'],['2027-06-06','Nashville'],['2027-06-13','Pocono'],['2027-06-20','Michigan'],['2027-06-27','Chicagoland'],['2027-07-04','Iowa'],['2027-07-11','Sonoma'],['2027-07-18','Atlanta (EchoPark)'],['2027-07-25','Indianapolis'],['2027-08-01','San Diego (Coronado)'],['2027-08-14','Bristol (night)'],['2027-08-22','Gateway (WWT)'],['2027-08-28','Daytona'],['2027-09-05','Darlington']].map(([date, track]) => ({date, track}));
  // Pacific time: daylight saving runs March 14 to November 7, 2027.
  const pacific = s => Date.parse(s + (s.slice(0,10) > '2027-03-14' && s.slice(0,10) < '2027-11-07' ? '-07:00' : '-08:00'));
  const lockAt = r => pacific(RACES[r].date + 'T00:00:00') - 60000; // 11:59 PM the night before
  const locked = (r, now) => now >= lockAt(r);
  const empty = () => ({next: 1, players: {}, results: {}, log: []});
  const fail = m => { throw {league: m}; };
  const name = r => `Race ${r + 1}, ${RACES[r].track}`;
  const clean = (v, what) => { const t = String(v ?? '').trim().replace(/\s+/g, ' '); if (!t) fail(`Enter a ${what}.`); if (t.length > 20) fail(`Keep the ${what} to 20 characters.`); return t; };
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const taken = (s, nick, id) => Object.entries(s.players).some(([k, p]) => k !== id && same(p.nick, nick));

  function log(s, now, text, patch, by) { s.log.unshift({id: s.next++, at: now, text, patch, by}); s.log.length = Math.min(s.log.length, 1000); }
  // Give every missing pick in a locked race a random driver the player hasn't placed anywhere.
  function settle(s, now, rand) {
    RACES.forEach((_, r) => { if (!locked(r, now)) return;
      for (const p of Object.values(s.players)) { if (p.picks[r] != null) continue;
        const used = new Set(Object.values(p.picks)), free = DRIVERS.map((_, i) => i).filter(i => !used.has(i));
        p.picks[r] = free[Math.floor(rand() * free.length)]; p.auto[r] = true;
        log(s, now, `${p.nick} had no pick for ${name(r)} and was given ${DRIVERS[p.picks[r]]} at random`, null, 'the site');
      } });
  }
  function noRepeats(p) { const seen = {}; for (const [r, d] of Object.entries(p.picks)) { if (seen[d] != null) fail(`${DRIVERS[d]} is in two races for ${p.nick} (${name(+seen[d])} and ${name(+r)}). Each driver can be used once.`); seen[d] = r; } }

  const admin = who => { if (!who?.admin) fail('Only the admin can do that.'); };
  const by = (s, who) => who?.admin ? 'the admin' : s.players[who?.pid]?.nick;
  const player = (s, id) => Object.hasOwn(s.players, id) ? s.players[id] : fail('That player is no longer in the league.');
  // Every pick in a scored race needs a finish, or that player's total would be too low.
  function covered(s) { for (const [r, res] of Object.entries(s.results)) for (const p of Object.values(s.players)) if (p.picks[r] != null && !(p.picks[r] in res.fin)) fail(`The results for ${name(+r)} have no finish for ${DRIVERS[p.picks[r]]}. Add it on Weekly results first.`); }

  const actions = {
    load() {},
    join(s, b, now, who, rand) {
      if (locked(0, now) && !who?.admin) fail('Entries closed the night before the first race.');
      const nick = clean(b.nick, 'nickname'), first = clean(b.first, 'first name');
      if (taken(s, nick)) fail(`The nickname ${nick} is taken. Choose another.`);
      const id = b.id ?? 'p' + s.next++; if (Object.hasOwn(s.players, id)) fail('You have already joined.'); s.players[id] = {nick, first, picks: {}, auto: {}};
      log(s, now, `${nick} joined`, [{t: 'player', id, before: null}], who?.admin ? 'the admin' : nick); settle(s, now, rand); covered(s); return id;
    },
    save(s, b, now, who) {
      if (!who?.admin && who?.pid !== b.pid) fail('You can only change your own picks.');
      const p = player(s, b.pid), patch = [], words = [];
      for (const [k, v] of Object.entries(b.picks)) { const r = +k;
        if (!RACES[r]) fail('Unknown race.');
        if (v !== null && !(Number.isInteger(v) && DRIVERS[v])) fail('Unknown driver.');
        if (locked(r, now) && !who.admin) fail(`${name(r)} is locked, so nothing was saved. Check your other picks and save again.`);
        if (locked(r, now) && v === null) fail(`${name(r)} is locked, so it needs a driver.`);
        const before = p.picks[r] ?? null; if (before === v) continue;
        if (v === null) delete p.picks[r]; else p.picks[r] = v; delete p.auto[r];
        patch.push({t: 'pick', id: b.pid, r, before, after: v}); words.push(`race ${r + 1} ${v === null ? 'cleared' : DRIVERS[v]}`);
      }
      noRepeats(p); covered(s); if (patch.length) log(s, now, `${p.nick}'s picks changed: ${words.join(', ')}`, patch, by(s, who));
    },
    rename(s, b, now, who) {
      admin(who); const p = player(s, b.pid), before = {nick: p.nick, first: p.first}, after = {nick: clean(b.nick, 'nickname'), first: clean(b.first, 'first name')};
      if (taken(s, after.nick, b.pid)) fail(`The nickname ${after.nick} is taken. Choose another.`);
      if (before.nick === after.nick && before.first === after.first) return;
      Object.assign(p, after); log(s, now, `${before.nick} (${before.first}) is now ${after.nick} (${after.first})`, [{t: 'name', id: b.pid, before, after}], 'the admin');
    },
    remove(s, b, now, who) { admin(who); const p = player(s, b.pid); delete s.players[b.pid]; log(s, now, `${p.nick} was removed`, [{t: 'player', id: b.pid, before: p}], 'the admin'); },
    results(s, b, now, who) {
      admin(who);
      const r = b.race, cars = b.cars; if (!RACES[r]) fail('Unknown race.');
      if (!locked(r, now)) fail('Results open once picks for this race are locked.');
      if (!Number.isInteger(cars) || cars < 20 || cars > 45) fail('Cars in the race should be between 20 and 45.');
      const fin = {}, seen = {};
      for (const [k, v] of Object.entries(b.fin)) { if (!DRIVERS[k]) fail('Unknown driver.');
        if (v !== 'DNS') { if (!Number.isInteger(v) || v < 1 || v > cars) fail(`${DRIVERS[k]}'s finish should be a whole number from 1 to ${cars}.`);
          if (seen[v]) fail(`${seen[v]} and ${DRIVERS[k]} are both listed as finishing ${v}.`); seen[v] = DRIVERS[k]; }
        fin[k] = v; }
      const missing = [...new Set(Object.values(s.players).map(p => p.picks[r]))].filter(d => !(d in fin));
      if (missing.length) fail(`Still needed: ${missing.map(d => DRIVERS[d]).join(', ')}.`);
      const before = s.results[r] ?? null, after = {cars, fin}; s.results[r] = after;
      log(s, now, `Results ${before ? 'changed' : 'entered'} for ${name(r)}`, [{t: 'result', r, before, after}], 'the admin');
    },
    undo(s, b, now, who) {
      admin(who);
      const e = s.log.find(x => x.id === b.id); if (!e || !e.patch || e.undone) fail('That change can\'t be undone.');
      const stale = () => fail('Something newer has changed since. Undo the newer change first.'), back = [];
      for (const c of e.patch) {
        if (c.t === 'player') { 
          const cur = s.players[c.id] ?? null; if (!cur === !c.before) stale();
          if (c.before) { if (taken(s, c.before.nick, c.id)) fail('That nickname has since been taken.'); s.players[c.id] = c.before; } else delete s.players[c.id];
          back.push({t: 'player', id: c.id, before: cur}); }
        if (c.t === 'pick') { 
          const p = s.players[c.id]; if (!p || (p.picks[c.r] ?? null) !== c.after) stale();
          if (c.before === null) delete p.picks[c.r]; else p.picks[c.r] = c.before;
          back.push({...c, before: c.after, after: c.before}); }
        if (c.t === 'name') { const p = s.players[c.id]; if (!p || p.nick !== c.after.nick || p.first !== c.after.first) stale();
          if (taken(s, c.before.nick, c.id)) fail('That nickname has since been taken.'); Object.assign(p, c.before); back.push({...c, before: c.after, after: c.before}); }
        if (c.t === 'result') { if (JSON.stringify(s.results[c.r] ?? null) !== JSON.stringify(c.after)) stale();
          if (c.before) s.results[c.r] = c.before; else delete s.results[c.r];
          back.push({...c, before: c.after, after: c.before}); }
      }
      Object.values(s.players).forEach(noRepeats); covered(s); e.undone = true; log(s, now, `Undid: ${e.text}`, back, 'the admin');
    }
  };
  function handle(state, action, body, now, who = null, rand = Math.random) {
    const base = JSON.parse(JSON.stringify(state || empty())); settle(base, now, rand);
    const s = JSON.parse(JSON.stringify(base));
    try { if (!Object.hasOwn(actions, action)) fail('Unknown action.'); return {state: s, value: actions[action](s, body, now, who, rand)}; }
    catch (e) { if (!e.league) throw e; return {state: base, error: e.league}; }
  }
  function score(s, p, r) { const res = s.results[r], d = p.picks[r]; if (!res || d == null || !(d in res.fin)) return null;
    const dns = res.fin[d] === 'DNS', pos = dns ? res.cars + 1 : res.fin[d]; return {pos, dns, pts: pos === 1 ? -9 : pos}; }
  function table(s, upto = 25) { // standings counting races up to and including this one
    const rows = Object.entries(s.players).map(([id, p]) => { let total = 0, sum = 0, n = 0, wins = 0; const places = [];
      for (const r of Object.keys(s.results)) { if (+r > upto) continue; const x = score(s, p, r); if (x) { total += x.pts; sum += x.pos; n++; places.push(x.pos); if (x.pos === 1) wins++; } }
      return {id, total, avg: n ? sum / n : null, wins, places: places.sort((a, b) => a - b)}; });
    // Best finishes first, so the first difference shows who has more 2nds, then 3rds, and so on.
    const countback = (a, b) => { const i = a.places.findIndex((v, k) => v !== b.places[k]); return i < 0 ? 0 : a.places[i] - b.places[i]; };
    const cmp = (a, b) => a.total - b.total || b.wins - a.wins || (a.avg ?? 0) - (b.avg ?? 0) || countback(a, b); rows.sort(cmp); // lowest points, most wins, best average finish, most 2nds, 3rds...
    rows.forEach((x, i) => x.rank = i && !cmp(rows[i - 1], x) ? rows[i - 1].rank : i + 1); return rows;
  }
  function standings(s) { const done = Object.keys(s.results).map(Number), rows = table(s);
    if (done.length > 1) { const old = table(s, Math.max(...done) - 1); rows.forEach(x => x.change = old.find(o => o.id === x.id).rank - x.rank); } return rows; }
  return {DRIVERS, RACES, pacific, lockAt, locked, empty, handle, score, standings, table};
})();
