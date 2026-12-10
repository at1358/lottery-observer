import {DEFAULT_HISTORY,DEFAULT_DRAW_SCHEDULE,DEFAULT_SCHEDULE,DEFAULT_CUSTOM_MATERIAL_SCHEDULE,DEFAULT_PUSH,DEFAULT_OVERVIEW_DISPLAY,DEFAULT_PROBABILITY_FORECAST_SCHEDULE} from '../legacy-defaults.mjs';
export const IMPLICIT_DEFAULTS=Object.freeze([
  {key:'collectionSchedule',defaultValue:DEFAULT_SCHEDULE,source:'DEFAULT_SCHEDULE'},
  {key:'drawSchedule',defaultValue:DEFAULT_DRAW_SCHEDULE,source:'DEFAULT_DRAW_SCHEDULE'},
  {key:'historySource',defaultValue:DEFAULT_HISTORY,source:'DEFAULT_HISTORY'},
  {key:'customMaterialSchedule',defaultValue:DEFAULT_CUSTOM_MATERIAL_SCHEDULE,source:'DEFAULT_CUSTOM_MATERIAL_SCHEDULE'},
  {key:'probabilityForecastSchedule',defaultValue:DEFAULT_PROBABILITY_FORECAST_SCHEDULE,source:'DEFAULT_PROBABILITY_FORECAST_SCHEDULE (legacy unconditional noon task)'},
  {key:'wecomPush',defaultValue:DEFAULT_PUSH,source:'DEFAULT_PUSH'},
  {key:'overviewDisplay',defaultValue:DEFAULT_OVERVIEW_DISPLAY,source:'DEFAULT_OVERVIEW_DISPLAY'},
]);
export const GUARDED_TASKS=Object.freeze([
  {task:'combination/quick',requires:'existing combinationPlan:* with calculation.enabled or push.enabled',materialize:false},
  {task:'simulation',requires:'existing simulationPlan:* with schedule.enabled',materialize:false},
  {task:'sourceAlert',requires:'existing enabled sourceAlertRule:* and tenant webhook',materialize:false},
  {task:'costLedger',requires:'existing costLedger document; missing document skips without writes',materialize:false},
  {task:'simulation repair',requires:'existing simulationPlan:* and changed combination',materialize:false},
]);
export function missingImplicitDefaults(presentKeys){
  const present=new Set(presentKeys);
  return IMPLICIT_DEFAULTS.filter(row=>!present.has(row.key)).map(row=>({...structuredClone(row),enabled:typeof row.defaultValue.enabled==='boolean'?row.defaultValue.enabled:null}));
}
export function emptyConfigDefault(key){
  const row=IMPLICIT_DEFAULTS.find(row=>row.key===key);if(!row)return null;
  if(key==='historySource')return {enabled:false}; // No inherited public URL.
  const value=structuredClone(row.defaultValue);
  if(typeof value.enabled==='boolean')value.enabled=false;
  return value;
}
