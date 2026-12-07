import assert from "node:assert/strict"
import { buildCupFixtures, buildCupGroupTable, createCupConfig, distributeCupGroups, drawCupSeeds, getCupSeeds } from "../lib/cup.ts"

const teams = Array.from({ length: 9 }, (_, index) => ({ id: index + 1, name: `Club ${index + 1}`, championship_id: 1 }))
const base = { ...createCupConfig(teams), startDate: "2026-11-17" }
for (let count = 2; count <= 9; count++) {
  const config = { ...base, teamIds: teams.slice(0, count).map((team) => team.id) }
  const fixtures = buildCupFixtures(config, teams)
  const first = fixtures.filter((fixture) => fixture.stage === 1).flatMap((fixture) => [fixture.home_source, fixture.away_source]).filter((source) => source.kind === "team")
  assert.equal(first.length, count)
  assert.equal(new Set(first.map((source) => source.teamId)).size, count)
  assert.equal(fixtures.length, 2 ** Math.ceil(Math.log2(count)) - 1)
  for (const fixture of fixtures) for (const source of [fixture.home_source, fixture.away_source]) if (source.kind === "winner") assert.ok(fixtures.find((previous) => previous.id === source.fixtureId && previous.stage < fixture.stage))
}
for (const count of [3, 4, 5, 6]) for (const legs of [1, 2]) {
  const ids = teams.slice(0, count).map((team) => team.id)
  const config = { ...base, teamIds: ids, mode: "groups", groups: distributeCupGroups(ids, 1), groupLegs: legs }
  const fixtures = buildCupFixtures(config, teams)
  assert.equal(fixtures.length, count * (count - 1) / 2 * legs)
  const pairs = fixtures.map((fixture) => [fixture.home_source.teamId, fixture.away_source.teamId].sort((a, b) => a - b).join("-"))
  for (const pair of new Set(pairs)) assert.equal(pairs.filter((item) => item === pair).length, legs)
  for (const round of new Set(fixtures.map((fixture) => fixture.round))) {
    const playing = fixtures.filter((fixture) => fixture.round === round).flatMap((fixture) => [fixture.home_source.teamId, fixture.away_source.teamId])
    assert.equal(new Set(playing).size, playing.length, "A team plays once per group round, including odd groups")
  }
}
const grouped = { ...base, teamIds: [1, 2, 3, 4], mode: "groups_knockout", groups: distributeCupGroups([1, 2, 3, 4], 2), qualifiers: 2, thirdPlace: true }
const drawConfig = { ...base, teamIds: [1, 2, 3, 4, 5], seeds: [{ kind: "team", teamId: 1 }, { kind: "team", teamId: 2 }] }
const drawnSeeds = drawCupSeeds(drawConfig, () => 0)
assert.deepEqual(drawnSeeds.map((source) => source.teamId), [2, 3, 4, 5, 1])
assert.deepEqual(drawConfig.seeds.map((source) => source.teamId), [1, 2])
const drawnKnockout = { ...drawConfig, seeds: drawnSeeds }
const drawnFixtures = buildCupFixtures(drawnKnockout, teams)
const drawnFirstRound = drawnFixtures.filter(({ stage }) => stage === 1).flatMap(({ home_source, away_source }) => [home_source, away_source])
assert.equal(drawnFirstRound.filter(({ kind }) => kind === "bye").length, 3)
assert.deepEqual(drawnFirstRound.filter(({ kind }) => kind === "team").map(({ teamId }) => teamId).sort(), [1, 2, 3, 4, 5])
assert.deepEqual(buildCupFixtures(JSON.parse(JSON.stringify(drawnKnockout)), teams), drawnFixtures)
const drawnGroupSeeds = drawCupSeeds(grouped, () => 0)
assert.deepEqual(drawnGroupSeeds, [...getCupSeeds(grouped).slice(1), getCupSeeds(grouped)[0]])
assert.deepEqual(buildCupFixtures({ ...grouped, seeds: drawnGroupSeeds }, teams).filter(({ stage }) => stage === 0), buildCupFixtures(grouped, teams).filter(({ stage }) => stage === 0))

const manual = { ...base, teamIds: [1, 2, 3, 4], drawMode: "manual", seedOrder: "bracket", seeds: [3, 1, 4, 2].map((teamId) => ({ kind: "team", teamId })) }
const firstRoundPairs = (config) => buildCupFixtures(config, teams).filter(({ stage }) => stage === 1).map(({ home_source, away_source }) => [home_source, away_source])
assert.deepEqual(firstRoundPairs(manual).map((pair) => pair.map(({ teamId }) => teamId)), [[3, 1], [4, 2]])
assert.deepEqual(firstRoundPairs(JSON.parse(JSON.stringify(manual))), firstRoundPairs(manual))
const { seedOrder, ...legacyManual } = manual
assert.deepEqual(firstRoundPairs(legacyManual).map((pair) => pair.map(({ teamId }) => teamId)), [[3, 2], [1, 4]])
const manualWithByes = { ...manual, teamIds: [1, 2, 3], seeds: [manual.seeds[0], { kind: "bye" }, manual.seeds[1], manual.seeds[3]] }
assert.deepEqual(firstRoundPairs(manualWithByes), [[manual.seeds[0], { kind: "bye" }], [manual.seeds[1], manual.seeds[3]]])
assert.deepEqual(firstRoundPairs({ ...grouped, drawMode: "manual", seedOrder, seeds: drawnGroupSeeds }), [drawnGroupSeeds.slice(0, 2), drawnGroupSeeds.slice(2)])

const fixtures = buildCupFixtures(grouped, teams)
assert.equal(getCupSeeds(grouped).length, 4)
assert.equal(fixtures.filter((fixture) => fixture.id === "third-place").length, 1)
assert.deepEqual(fixtures.find((fixture) => fixture.id === "ko-1-1").away_source, { kind: "group", groupId: "g2", rank: 2 })
const first = fixtures.find((fixture) => fixture.group_id === "g1")
const rows = buildCupGroupTable(grouped, grouped.groups[0], fixtures, [{ cup_fixture_id: first.id, is_finished: true, home_team: "Club 1", away_team: "Club 3", is_technical_defeat: true, technical_winner: "Club 3" }], teams)
assert.equal(rows[0].teamId, 3)
assert.equal(rows[0].pts, 3)
assert.equal(rows[0].gf, 3)
assert.throws(() => buildCupFixtures({ ...base, teamIds: [1, 1] }, teams), /різних/)
assert.throws(() => buildCupFixtures({ ...grouped, groups: [{ ...grouped.groups[0], teamIds: [1, 2] }, { ...grouped.groups[1], teamIds: [2, 3] }] }, teams), /рівно/)
assert.throws(() => buildCupFixtures({ ...base, seeds: [{ kind: "team", teamId: 1 }, { kind: "team", teamId: 1 }] }, teams), /повторюватись/)
console.log("Cup seeding, byes, round robin, custom groups and standings checks passed")

const perStage = { ...base, teamIds: teams.slice(0,8).map((team) => team.id), stageLegs: { 1: 2, 2: 1, 3: 2, "third-place": 2 }, thirdPlace: true }
const perStageFixtures = buildCupFixtures(perStage, teams)
assert.ok(perStageFixtures.filter((fixture) => fixture.stage === 1).every((fixture) => fixture.legs === 2 && fixture.round === 1))
assert.ok(perStageFixtures.filter((fixture) => fixture.stage === 2).every((fixture) => fixture.legs === 1 && fixture.round === 3))
assert.equal(perStageFixtures.find((fixture) => fixture.id === "ko-3-1").legs,2)
assert.equal(perStageFixtures.find((fixture) => fixture.id === "ko-3-1").round,4)
assert.equal(perStageFixtures.find((fixture) => fixture.id === "third-place").legs,2)
const groupedStages = buildCupFixtures({ ...grouped, stageLegs: {1:2,2:1} },teams)
assert.ok(groupedStages.filter((fixture) => fixture.stage === 0).every((fixture) => fixture.legs === 1))
assert.ok(groupedStages.filter((fixture) => fixture.stage === 1).every((fixture) => fixture.legs === 2))
assert.equal(groupedStages.find((fixture) => fixture.id === "ko-2-1").legs,1)
const legacyConfig = {...perStage}; delete legacyConfig.stageLegs
assert.ok(buildCupFixtures(legacyConfig,teams).filter((fixture) => fixture.id.startsWith("ko-")).every((fixture) => fixture.legs === 1))
assert.throws(()=>buildCupFixtures({...base,stageLegs:{1:3}},teams),/один або два/)
console.log("Independent stage legs, mixed schedules, third place and older configurations passed")
