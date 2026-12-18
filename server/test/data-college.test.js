// College leagues on the sports card (#67): ESPN's college football and men's college basketball, the poll ranks, the
// crests under /i/teamlogos/ncaa/, and the teams that come a page at a time. The fixtures are trimmed answers of the
// live API (site.api.espn.com/apis/site/v2/sports/football/college-football, December 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDataHub, crestPath, dataForItem, parseEvents, parseTeams, SPORTS_LEAGUES, sportsLeague, TEAMS_PAGE, teamsRequest, scoreboardRequest, resultsRequest } from '../core/dataCore.js';
import { fakeDataCall } from '../core/dataFake.js';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'espn');
const fixture = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');

test('college football and basketball are in the list, under their ESPN slugs', () => {
  const cf = sportsLeague('college-football');
  assert.deepEqual({ ...cf, teamPages: undefined }, { id: 'college-football', sport: 'football', name: 'College Football', short: 'NCAAF', teamPages: undefined });
  assert.equal(sportsLeague('mens-college-basketball')?.short, 'NCAAB');
  assert.equal(sportsLeague('mens-college-basketball')?.sport, 'basketball');
  assert.equal(SPORTS_LEAGUES.filter((l) => l.id === 'college-football').length, 1);
  assert.equal(scoreboardRequest(cf).path, '/apis/site/v2/sports/football/college-football/scoreboard');
  assert.equal(resultsRequest(cf, '333').path, '/apis/site/v2/sports/football/college-football/teams/333/schedule');
});

test('teamsRequest: the college leagues ask a page at a time, the others as before', () => {
  assert.equal(teamsRequest(sportsLeague('nfl')).path, '/apis/site/v2/sports/football/nfl/teams');
  assert.equal(teamsRequest(sportsLeague('esp.1')).path, '/apis/site/v2/sports/soccer/esp.1/teams');
  assert.equal(teamsRequest(sportsLeague('college-football')).path, `/apis/site/v2/sports/football/college-football/teams?limit=${TEAMS_PAGE}&page=1`);
  assert.equal(teamsRequest(sportsLeague('college-football'), 3).path, `/apis/site/v2/sports/football/college-football/teams?limit=${TEAMS_PAGE}&page=3`);
});

test('a college scoreboard: ranks, short names, abbreviations, scores and ncaa crests', () => {
  const ev = parseEvents(fixture('college-football-scoreboard.json'), 'football');
  assert.equal(ev.length, 4);
  const uga = ev.find((e) => e.home.ab === 'UGA');
  assert.equal(uga.st, 'post');
  assert.equal(uga.clk, 'Final');
  assert.deepEqual([uga.home.n, uga.home.sc, uga.home.rk, uga.home.w], ['Georgia', '48', 1, true]);
  assert.deepEqual([uga.away.n, uga.away.sc, uga.away.rk], ['Missouri', '21', 22]);
  assert.match(uga.home.logo, /^\/combiner\/i\?img=%2Fi%2Fteamlogos%2Fncaa%2F500%2F61\.png&w=96&h=96$/);
  const ucla = ev.find((e) => e.home.ab === 'UCLA');
  assert.equal(ucla.home.rk, 4);
  assert.equal(ucla.away.rk, 0, 'ESPN writes 99 for a team outside the top 25');
  // a playoff game with one side still to be decided: no id, no crest, the game still there
  const tbd = ev.find((e) => e.away.n === 'TBD' || e.home.n === 'TBD');
  assert.ok(tbd);
  const t = tbd.home.n === 'TBD' ? tbd.home : tbd.away;
  assert.equal(t.id, '');
  assert.equal(t.logo, null);
  assert.equal(tbd.st, 'pre');
});

test('a college team schedule (score objects, the postseason game)', () => {
  const ev = parseEvents(fixture('college-football-schedule-333.json'), 'football');
  assert.ok(ev.length >= 1);
  const g = ev[ev.length - 1];
  const ala = g.home.id === '333' ? g.home : g.away;
  assert.equal(ala.ab, 'ALA');
  assert.equal(ala.n, 'Alabama');
  assert.equal(ala.rk, 13);
  assert.ok(ala.logo?.includes('ncaa'));
});

test('crestPath accepts the college crests (and their dark versions), nothing else changes', () => {
  assert.ok(crestPath('https://a.espncdn.com/i/teamlogos/ncaa/500/333.png'));
  assert.ok(crestPath('https://a.espncdn.com/i/teamlogos/ncaa/500-dark/333.png'));
  assert.equal(crestPath('https://a.espncdn.com/i/teamlogos/ncaa/500/../333.png'), null);
});

test('parseTeams reads a real college page', () => {
  const n = {};
  const teams = parseTeams(fixture('college-football-teams-page.json'), n);
  assert.equal(n.raw, 6);
  assert.equal(teams.length, 6);
  for (const t of teams) assert.match(t.id, /^\d+$/);
  assert.deepEqual(teams.map((t) => t.name), [...teams.map((t) => t.name)].sort((a, b) => a.localeCompare(b)));
});

/** ESPN's paged /teams: `total` teams, TEAMS_PAGE a page, ids from 1, the order not by name (as ESPN gives them). */
function pagedEspn(total, calls) {
  return async (req) => {
    calls.push(req.path);
    const u = new URL(`https://${req.host}${req.path}`);
    const page = Number(u.searchParams.get('page') || 1);
    const limit = Number(u.searchParams.get('limit') || 50);
    const ids = Array.from({ length: total }, (_, i) => i + 1).slice((page - 1) * limit, page * limit);
    return { status: 200, text: JSON.stringify({ sports: [{ leagues: [{ teams: ids.map((i) => ({ team: { id: String(i), displayName: `Team ${String(total - i).padStart(4, '0')}`, abbreviation: `T${i}` } })) }] }] }) };
  };
}

test('hub.teams: every page of a college league, one sorted list, one call per page, kept for the day', async () => {
  const calls = [];
  const hub = createDataHub({ call: pagedEspn(2 * TEAMS_PAGE + 63, calls), now: () => Date.parse('2026-12-18T10:00:00Z'), sleep: async () => {}, stocksKey: () => '' });
  const teams = await hub.teams('college-football');
  assert.equal(teams.length, 2 * TEAMS_PAGE + 63);
  assert.equal(new Set(teams.map((t) => t.id)).size, teams.length);
  assert.deepEqual(teams.map((t) => t.name), [...teams.map((t) => t.name)].sort((a, b) => a.localeCompare(b)));
  assert.deepEqual(calls, [1, 2, 3].map((p) => `/apis/site/v2/sports/football/college-football/teams?limit=${TEAMS_PAGE}&page=${p}`));
  await hub.teams('college-football');
  assert.equal(calls.length, 3, 'cached');
  // a full last page asks one more, which comes empty; never more pages than the league allows
  const c2 = [];
  const h2 = createDataHub({ call: pagedEspn(2 * TEAMS_PAGE, c2), now: () => 0, sleep: async () => {}, stocksKey: () => '' });
  assert.equal((await h2.teams('mens-college-basketball')).length, 2 * TEAMS_PAGE);
  assert.equal(c2.length, 3);
  const c3 = [];
  const h3 = createDataHub({ call: pagedEspn(5000, c3), now: () => 0, sleep: async () => {}, stocksKey: () => '' });
  assert.equal((await h3.teams('college-football')).length, sportsLeague('college-football').teamPages * TEAMS_PAGE);
  assert.equal(c3.length, sportsLeague('college-football').teamPages);
  // the NFL: one call, no paging
  const c4 = [];
  const h4 = createDataHub({ call: pagedEspn(32, c4), now: () => 0, sleep: async () => {}, stocksKey: () => '' });
  assert.equal((await h4.teams('nfl')).length, 32);
  assert.deepEqual(c4, ['/apis/site/v2/sports/football/nfl/teams']);
});

test('a sports card following college football: the games with their ranks, NCAAF as the league', async () => {
  const now = Date.parse('2026-11-07T20:00:00Z');
  const hub = createDataHub({ call: fakeDataCall({ now: () => now }), now: () => now, sleep: async () => {}, stocksKey: () => '' });
  const d = await dataForItem(hub, { kind: 'sports', props: { follow: [{ type: 'league', league: 'college-football', name: '' }], max: 4 } });
  assert.equal(d.groups.length, 1);
  assert.equal(d.groups[0].lg, 'NCAAF');
  assert.equal(d.groups[0].label, 'College Football');
  const live = d.groups[0].games.find((g) => g.st === 'in');
  assert.ok(live);
  assert.equal(live.home.ab, 'ALA');
  assert.equal(live.home.rk, 13);
  assert.equal(live.away.rk, 1);
  assert.match(live.home.cr, /^[0-9a-f]{16}$/);
  const mich = d.groups[0].games.flatMap((g) => [g.home, g.away]).find((s) => s.ab === 'MICH');
  assert.ok(mich && !('rk' in mich), 'an unranked team has no rank');
  // a followed college team: its schedule, through the same paths
  const t = await dataForItem(hub, { kind: 'sports', props: { follow: [{ type: 'team', league: 'college-football', team: '333', name: '' }], max: 4 } });
  assert.equal(t.groups[0].label, 'Alabama');
  assert.ok(t.groups[0].games.length >= 1);
});
