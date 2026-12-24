// League job, run by GitHub Actions (.github/workflows/league-job.yml).
// 1. After each 11:59 PM Pacific deadline, it gives every missing pick a random driver.
// 2. Early on Monday (or when run by hand), it reads NASCAR's results feed and enters results for finished races.
// It uses the same rules engine as the site (league-core.js), and writes with the service account key,
// which goes in the repository's FIREBASE_SERVICE_ACCOUNT secret. Never put that key in a file.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {initializeApp, cert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';

const League = vm.runInNewContext(readFileSync(new URL('../league-core.js', import.meta.url), 'utf8') + '\nLeague;', {});
const {DRIVERS, RACES} = League;
const FEED = 'https://cf.nascar.com/cacher';
const now = Date.now();

if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw new Error('The FIREBASE_SERVICE_ACCOUNT secret is missing. See SETUP.md, step 6.');
initializeApp({credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});
const db = getFirestore();

// Monday from 4 AM Pacific, or any time the job is started by hand.
const pacificNow = new Date(now).toLocaleString('en-US', {timeZone: 'America/Los_Angeles', weekday: 'short', hour: 'numeric', hour12: false});
const [weekday, hour] = pacificNow.split(', ');
const resultsTime = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' || (weekday === 'Mon' && +hour >= 4);
console.log(`Now: ${pacificNow} Pacific. Results check: ${resultsTime ? 'yes' : 'not until Monday 4 AM'}.`);

const read = async name => Object.fromEntries((await db.collection(name).get()).docs.map(d => [d.id, d.data()]));
const state = {next: now * 100, players: await read('players'), results: await read('results'), log: []};
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// Saves every player and result the step changed, plus its new Changes entries, in one batch.
async function save(before, after, label) {
  const batch = db.batch(); let n = 0;
  for (const [col, key] of [['players', 'players'], ['results', 'results']])
    for (const id of new Set([...Object.keys(before[key]), ...Object.keys(after[key])]))
      if (!same(before[key][id], after[key][id])) { const ref = db.collection(col).doc(String(id)); after[key][id] ? batch.set(ref, after[key][id]) : batch.delete(ref); n++; }
  for (const e of after.log) { batch.set(db.collection('log').doc(String(e.id)), {...e, by: 'the site', uid: 'league-job'}); console.log(`${label}: ${e.text}`); n++; }
  if (n) await batch.commit();
  return n;
}

// Step 1: random drivers for missed deadlines.
let s = state;
{ const out = League.handle(s, 'load', {}, now, {admin: true});
  const n = await save(s, out.state, 'Random pick'); s = {...out.state, log: []};
  console.log(n ? `Saved ${n} random-pick changes.` : 'No random picks were due.'); }

// Step 2: results.
const norm = v => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(i\)/g, '').replace(/\b(jr|sr|ii|iii)\b/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const getJSON = async url => { const r = await fetch(url, {headers: {'user-agent': 'AnchorNW-NASCAR-League/1.0'}}); if (!r.ok) throw new Error(`${url} answered ${r.status}`); return r.json(); };
if (resultsTime) {
  const due = RACES.map((_, r) => r).filter(r => League.locked(r, now) && !s.results[r] && now > League.pacific(RACES[r].date + 'T23:59:00') + 3 * 3600e3);
  if (!due.length) console.log('No races are waiting for results.');
  let list = null;
  for (const r of due) {
    const race = RACES[r];
    try {
      list ??= (await getJSON(`${FEED}/${race.date.slice(0, 4)}/race_list_basic.json`)).series_1 || [];
      // The points race (race_type_id 1) scheduled on the league's race day, or up to 2 days later after a rain delay.
      const day = Date.parse(race.date + 'T12:00:00Z');
      const match = list.filter(x => x.race_type_id === 1 && Math.abs(Date.parse(x.race_date.slice(0, 10) + 'T12:00:00Z') - day - 864e5) <= 864e5 + 1)
        .sort((a, b) => Math.abs(Date.parse(a.race_date) - day) - Math.abs(Date.parse(b.race_date) - day))[0];
      if (!match) { console.log(`Race ${r + 1}, ${race.track}: not in NASCAR's schedule feed yet.`); continue; }
      if (!match.winner_driver_id) { console.log(`Race ${r + 1}, ${race.track}: ${match.race_name} has no winner yet. Will try again.`); continue; }
      const feed = await getJSON(`${FEED}/${race.date.slice(0, 4)}/1/${match.race_id}/weekend-feed.json`);
      const rows = (feed.weekend_race?.[0]?.results || []).filter(x => x.finishing_position > 0);
      if (rows.length < 20) { console.log(`Race ${r + 1}, ${race.track}: only ${rows.length} finishers in the feed. Will try again.`); continue; }
      const byName = new Map(rows.map(x => [norm(x.driver_fullname), x.finishing_position]));
      const fin = {}, missing = [];
      DRIVERS.forEach((d, i) => { const pos = byName.get(norm(d)); if (pos) fin[i] = pos; else { fin[i] = 'DNS'; missing.push(d); } });
      const out = League.handle(s, 'results', {race: r, cars: rows.length, fin}, now, {admin: true});
      if (out.error) { console.log(`Race ${r + 1}, ${race.track}: not saved. ${out.error}`); continue; }
      await save(s, out.state, 'Results'); s = {...out.state, log: []};
      console.log(`Race ${r + 1}, ${race.track}: saved ${rows.length} cars from ${match.race_name}.` + (missing.length ? ` Not in the race, so marked as did not start: ${missing.join(', ')}. If any of them did race, fix it on Weekly results.` : ''));
    } catch (e) { console.log(`Race ${r + 1}, ${race.track}: couldn't read NASCAR's feed (${e.message}). Will try again.`); }
  }
}
