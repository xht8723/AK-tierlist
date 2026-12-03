import assert from 'node:assert/strict';

// Periods use Unix seconds. A child without its own period inherits context through parentId.
const values = Object.values;
const historicalChapters = [
  ...Array(5).fill(['2019-04-30T10:00', '201904391']),
  ['2019-07-09T16:00', '2019074439'], ['2019-12-24T16:00', '2019124194'],
  ['2020-05-01T16:00', '2020042016.html'], ['2020-11-01T16:00', '2020107970.html'],
  ['2021-09-17T16:00', '2021099183'],
];
const chapterOpeningOverrides = {
  main_16: ['2025-10-09T12:00', '1474'],
  main_17: ['2026-05-01T12:00', '3046'],
};
const knownNonArchiveFolders = new Set(['a001']); // Original Grani encounter scripts are indexed here.

export const categories = {
  main: ['主线', 'Main chapters'], side: ['支线', 'Side stories'], vignette: ['故事集', 'Vignettes'],
  operator: ['干员密录', 'Operator Records'], module: ['模组故事', 'Module stories'],
  integrated: ['集成战略', 'Integrated Strategies'], reclamation: ['生息演算', 'Reclamation Algorithm'],
  archive: ['活动档案', 'Event archives'],
  special: ['特别活动', 'Special events'],
};
export const defaults = ['main', 'side', 'vignette'];

export function validateCatalog(records) {
  const byId = new Map();
  for (const record of records) {
    const { id, category, title, periods } = record;
    assert.ok(Object.hasOwn(categories, category) && id.startsWith(category + ':') && title.zh.trim(), id);
    assert.ok(!byId.has(id), 'Duplicate story: ' + id);
    for (const { start, end } of periods) {
      assert.ok(start === null || Number.isFinite(start), id);
      assert.ok(end === null || Number.isFinite(end), id);
      if (start !== null && end !== null) assert.ok(start <= end, id);
    }
    byId.set(id, record);
  }
  for (const { id, parentId, category } of records) {
    if (!parentId) continue;
    const parent = byId.get(parentId);
    assert.ok(parent?.category === category && !parent.parentId, 'Invalid collection for ' + id);
  }
  return byId;
}

function period(kind, start, end, source) {
  return { kind, start: start > 0 ? start : null, end: end > 0 ? end : null, source };
}
function playable(activity, kind = 'original') {
  if (activity.id === 'act56side') return period(kind, Date.parse('2026-12-02T12:00+08:00')/1000,
    activity.endTime, 'https://ak.hypergryph.com/news/4913.html');
  return period(kind, activity.startTime, activity.endTime, 'activity_table/basicInfo/' + activity.id);
}
function chapterPeriod(cn, row) {
  const historical = chapterOpeningOverrides[row.id] ?? historicalChapters[Number(row.id.replace('main_', ''))];
  if (historical) {
    const [date, notice] = historical;
    return period('permanent', Date.parse(date + '+08:00') / 1000, null, 'https://ak.hypergryph.com/news/' + notice);
  }
  const zone = cn.zone.mainlineAdditionInfo[row.id];
  if (zone?.zoneOpenTime > 0) return period('permanent', zone.zoneOpenTime, null, 'zone_table/mainlineAdditionInfo/' + row.id);
  const launch = values(cn.activity.basicInfo).find(a => a.type === 'TYPE_MAINSS' && a.name === row.name);
  return launch ? period('permanent', launch.startTime, null, 'activity_table/basicInfo/' + launch.id) : null;
}

export function buildCatalog(cn, en, now) {
  const records = new Map();
  const warnings = [];
  const activities = cn.activity.basicInfo;
  const reruns = values(activities).filter(run => run.isReplicate && run.hasStage && run.startTime <= now);
  const storySets = new Map(values(cn.stage.storylineStorySets).map(s => [s.relevantActivityId || s.mainlineData?.zoneId, s]));
  function add(category, key, zh, english, periods = [], parent = null) {
    const id = category + ':' + key;
    if (records.has(id) || !zh?.trim()) throw new Error('Duplicate or untitled record: ' + id);
    if (periods[0]?.start > now || (parent && !records.has(parent))) return null;
    records.set(id, { id, key, category, parentId: parent, title: { zh, en: english?.trim() || null }, periods });
    return id;
  }
  const coveredRecords = new Set();
  for (const row of values(cn.story_review)) {
    const category = { MAINLINE: 'main', ACTIVITY: 'side', MINI_ACTIVITY: 'vignette' }[row.entryType];
    if (!category) continue;
    const activity = activities[row.id];
    const dates = [];
    if (category === 'main') {
      const opening = chapterPeriod(cn, row);
      if (opening) dates.push(opening);
      else if (row.startShowTime > now) continue;
    } else {
      const original = activity ? playable(activity) : period('original', row.startTime, null, 'story_review_table/' + row.id);
      dates.push(original);
      const reopenId = storySets.get(row.id)?.ssData?.reopenActivityId;
      const matching = reruns.filter(run => run.id === reopenId || run.name.replace(/·复刻$/, '') === row.name ||
        (run.startTime === row.remakeStartTime && run.name.startsWith(row.name)));
      dates.push(...matching.sort((a, b) => a.startTime - b.startTime).map(run => playable(run, 'rerun')));
    }
    const id = add(category, row.id, row.name, en?.story_review[row.id]?.name, dates);
    if (id && row.storyEntryPicId) records.get(id).artworkKey = row.storyEntryPicId;
    if (id && storySets.get(row.id)?.kvImageId) records.get(id).keyVisualId = storySets.get(row.id).kvImageId;
    coveredRecords.add(row.id);
  }
  for (const [key, set] of storySets) {
    if (key && !coveredRecords.has(key) && !cn.story_review[key]) {
      // Some chapter continuations are keyed by activity zone rather than review row.
      if (set.storySetType !== 'MAINLINE') warnings.push('Unmapped storyline set: ' + key);
    }
  }

  const enModules = en?.uniequip.equipDict;
  const modules = Map.groupBy(values(cn.uniequip.equipDict).filter(x => x.type === 'ADVANCED' && x.uniEquipDesc), x => x.charId);
  for (const [key, handbook] of Object.entries(cn.handbook_info.handbookDict)) {
    const name = cn.character[key]?.name || handbook.infoName;
    const english = en?.character[key]?.name;
    const sets = handbook.handbookAvgList ?? [];
    for (const set of sets) coveredRecords.add(set.storySetId);
    const families = [
      ['operator', sets.map(s => ({
        key: s.storySetId, zh: s.storySetName, en: en?.story_review[s.storySetId]?.name, start: s.storyGetTime,
        source: 'handbook_info_table/handbookDict/' + key,
      }))],
      ['module', (modules.get(key) ?? []).map(m => ({
        key: m.uniEquipId, zh: m.uniEquipName, en: enModules?.[m.uniEquipId]?.uniEquipName, start: m.uniEquipGetTime,
        source: 'uniequip_table/equipDict/' + m.uniEquipId,
      }))],
    ];
    for (const [category, stories] of families) {
      const released = stories.filter(s => s.start <= now);
      if (!released.length) continue;
      const first = released.filter(s => s.start > 0).sort((a,b) => a.start - b.start)[0];
      const parent = add(category, key, name, english, first ? [period('permanent', first.start, null, first.source)] : []);
      for (const s of released) add(category, s.key, s.zh, s.en, [period('permanent', s.start, null, s.source)], parent);
    }
  }
  for (const row of values(cn.story_review)) {
    if (!coveredRecords.has(row.id)) warnings.push('Unclassified archive entry: ' + row.id + ' (' + row.entryType + ')');
  }

  function addChildren(category, key, parent, kind, rows, translations, nameField) {
    if (!parent) return;
    for (const [childKey, child] of Object.entries(rows ?? {})) {
      add(category, [key, kind, childKey].join('/'), child[nameField], translations?.[childKey]?.[nameField], [], parent);
    }
  }
  const meta = cn.story_review_meta.actArchiveResData;
  const enMeta = en?.story_review_meta.actArchiveResData;
  function archiveChildren(category, key, parent, fields) {
    const components = cn.story_review_meta.actArchiveData.components[key];
    for (const [group, field, name, nested = field] of fields) {
      const members = components?.[group];
      const ids = Object.keys((nested ? members?.[nested] : members) ?? {});
      const rows = Object.fromEntries(ids.map(id => [id, meta[field][id]]));
      addChildren(category, key, parent, field, rows, enMeta?.[field], name);
    }
  }
  for (const row of values(cn.roguelike_topic.topics)) {
    const key = row.id;
    const parent = add('integrated', key, row.name, en?.roguelike_topic.topics[key]?.name,
      [period('permanent', row.startTime, null, 'roguelike_topic_table/topics/' + key)]);
    if (!parent) continue;
    const detail = cn.roguelike_topic.details[key];
    const eng = en?.roguelike_topic.details[key];
    addChildren('integrated', key, parent, 'ending', detail.endings, eng?.endings, 'name');
    archiveChildren('integrated', key, parent, [['avg','avgs','desc']]);
    for (const squad of values(detail.monthSquad ?? {})) {
      if (!squad.teamName || squad.startTime > now) continue;
      add('integrated', key + '/squad/' + squad.id, squad.teamName, eng?.monthSquad?.[squad.id]?.teamName,
        squad.startTime > 0 ? [period('release', squad.startTime, null, 'roguelike_topic_table/details/' + key + '/monthSquad/' + squad.id)] : [], parent);
    }
  }
  const oldRogue = activities.act12d6;
  const oldParent = add('integrated', oldRogue.id, oldRogue.name, en?.activity.basicInfo[oldRogue.id]?.name, [playable(oldRogue)]);
  addChildren('integrated', oldRogue.id, oldParent, 'ending', cn.roguelike.endings, en?.roguelike.endings, 'name');

  for (const row of values(cn.sandbox_perm.basicInfo)) {
    const key = row.topicId;
    const parent = add('reclamation', key, row.topicName, en?.sandbox_perm.basicInfo[key]?.topicName,
      [period('permanent', row.topicStartTime, null, 'sandbox_perm_table/basicInfo/' + key)]);
    const detail = cn.sandbox_perm.detail[row.topicTemplate][key];
    const eng = en?.sandbox_perm.detail[row.topicTemplate]?.[key];
    addChildren('reclamation', key, parent, 'quest', detail.archiveQuestData, eng?.archiveQuestData, 'name');
  }
  for (const [key, mode] of Object.entries(cn.sandbox.sandboxActTables)) {
    const act = activities[key];
    const parent = add('reclamation', key, act.name, en?.activity.basicInfo[key]?.name, [playable(act)]);
    const encounters = Object.fromEntries(values(mode.eventDatas).map(e => [e.eventSceneId, mode.eventSceneDatas[e.eventSceneId]]));
    addChildren('reclamation', key, parent, 'encounter', encounters, en?.sandbox.sandboxActTables[key]?.eventSceneDatas, 'title');
  }
  for (const key of Object.keys(cn.story_review_meta.actArchiveData.components)) {
    const base = records.get('side:' + key);
    if (!base) continue;
    const parent = add('archive', key, base.title.zh, base.title.en, base.periods);
    archiveChildren('archive', key, parent, [
      ['avg','avgs','desc'], ['story','stories','desc'], ['news','news','desc'],
      ['landmark','landmarks','landmarkName',null], ['challengeBook','challengeBooks','storyName','stories'],
    ]);
    const logs = cn.story_review_meta.actArchiveData.components[key].log;
    addChildren('archive', key, parent, 'log', logs, en?.story_review_meta.actArchiveData.components[key]?.log, 'chapterName');
  }
  // The April Fools series and several special modes have published scenarios
  // in the script index but no row in the story-review archive.
  const specialActivities = new Set();
  for (const script of values(cn.story)) {
    const match = /^activities\/([^/]+)\/level_[^/]+$/i.exec(script.id);
    if (match && !script.disabled && !/tutorial|guide/i.test(script.id)) specialActivities.add(match[1]);
  }
  const april = [];
  for (const key of specialActivities) {
    const act = activities[key];
    if (!act) {
      if (!knownNonArchiveFolders.has(key)) warnings.push('Unmapped scenario folder: ' + key);
      continue;
    }
    if (act.isReplicate || cn.story_review[key] || act.startTime > now) continue;
    if (act.type === 'APRIL_FOOL' || act.name.includes('愚人节')) { april.push(act); continue; }
    const group = 'special:' + act.type;
    const parent = records.has(group) ? group : add('special', act.type, act.name, en?.activity.basicInfo[key]?.name);
    add('special', key, act.name, en?.activity.basicInfo[key]?.name, [playable(act)], parent);
  }
  if (april.length) {
    const parent = add('special','april-fools','愚人节','April Fools');
    for (const act of april) {
      const year = new Date(act.startTime * 1000).getUTCFullYear();
      const english = en?.activity.basicInfo[act.id]?.name;
      add('special', act.id, year + ' · ' + act.name, english && year + ' · ' + english, [playable(act)], parent);
    }
  }
  return { records: [...records.values()], warnings };
}
