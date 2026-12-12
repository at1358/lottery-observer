import {emptyConfigDefault} from './defaults.mjs';
export const FIXED_SETTINGS = Object.freeze([
  'collectionSchedule', 'scheduler', 'drawSource', 'drawSync', 'drawSocket',
  'expectedDrawPeriods', 'drawSchedule', 'drawScheduleState', 'historySource',
  'historySync', 'rules', 'lastVerification', 'overviewDisplay', 'rankingSummarySelection', 'rankingZodiacPlans',
  'wecomPush', 'wecomPushState', 'wecomDrawRefresh', 'wecomTestLease',
  'customMaterialSchedule', 'customMaterialScheduleState', 'customMaterialScheduleLease',
  'costLedger', 'costLedgerResult', 'probabilityForecastCurrent',
  'probabilityForecastRuntime', 'probabilityForecastLease', 'probabilityForecastSchedule',
  'tenantTickLease','tenantTickState',
]);
export const SETTING_PREFIXES = Object.freeze([
  'tenantTickLease:', 'tenantTickState:',
  'sourceNavigation:', 'sourceReference:', 'sourceReferenceArchive:', 'numberReference:',
  'purgedPeriod:', 'customMaterialPlan:', 'customMaterialRows:', 'customMaterialArchive:',
  'combinationPlan:', 'combinationRuntime:', 'combinationResult:', 'combinationAttempt:',
  'combinationDelivery:', 'combinationFailureDelivery:', 'combinationLease:',
  'simulationPlan:', 'simulationRows:', 'simulationRuntime:', 'simulationArchive:', 'simulationLease:',
  'sourceAlertRule:', 'sourceAlertRuntime:', 'sourceAlertDelivery:', 'wecomDelivery:',
  'costLedgerHistory:', 'costLedgerConfigHistory:', 'probabilityForecastHistory:', 'trashPurgeTransaction:',
]);
const fixed = new Set(FIXED_SETTINGS);
export function registeredSetting(key) {
  return typeof key === 'string' && key.length <= 1024 && (fixed.has(key) || SETTING_PREFIXES.some(prefix => key.startsWith(prefix) && key.length > prefix.length));
}

// Missing keys in a new tenant never enable a legacy public feed or cron.
export function emptyTenantSetting(key) {
  if(key==='drawSource')return {enabled:false};
  return emptyConfigDefault(key);
}
