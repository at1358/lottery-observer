// Exhaustive legacy API surface. Dynamic markers are resolved only from stored
// tenant-owned objects; request workspace never overrides a stored workspace.
export const GET_POLICY=Object.freeze({
  state:'@state','ranking/zodiacs':'ranking.view',wecom:'wecom.view','source-alerts':'alerts.view',combinations:'@combination.view',
  'custom-materials':'custom.view','cost-ledger':'cost.view',simulations:'simulation.view',
  'simulations/candidates':'simulation.view','source-definition':'reference.view',history:'materials.view',
  users:'platform', 'number-reference':'reference.view',backup:'platform',snapshot:'materials.view',
});
export const POST_POLICY=Object.freeze({
  'auth/login':'public','auth/bootstrap':'public','auth/logout':'public',
  'users/create':'platform','users/update':'platform','account/password':'self',
  'number-reference/preview':'reference.run','number-reference/save':'@reference.save',
  'sources/delete':'sources.delete','ranking/selection':'ranking.edit','ranking/zodiacs/save':'ranking.edit','ranking/zodiacs/delete':'ranking.edit','probability-forecasts/refresh':'forecast.run',
  'sources/schedule':'sources.edit','sources/crawl':'sources.run','records/delete':'materials.delete',
  'folders/save':'@folder.save','folders/move':'directory.edit','folders/reorder':'directory.edit','folders/delete':'directory.delete',
  'trash/restore':'trash.restore','trash/purge':'trash.purge',preview:'sources.run',source:'@source.save',recheck:'materials.run',
  'wecom/save':'wecom.edit','wecom/test':'wecom.run','wecom/send':'wecom.run',
  'source-alerts/preview':'alerts.view','source-alerts/save':'@alert.save','source-alerts/delete':'alerts.delete','source-alerts/restore':'alerts.restore','source-alerts/send':'alerts.run',
  'combinations/delete':'@combination.delete','combinations/save':'@combination.save','combinations/preview':'@combination.run',
  'combinations/recalculate':'@combination.run','combinations/calculate':'@combination.run','combinations/push-config':'@combination.edit','combinations/send':'@combination.run',
  'custom-materials/save':'@custom.save','custom-materials/recheck':'custom.run',
  'cost-ledger/settings':'@cost.save','cost-ledger/entry':'@cost.entry','cost-ledger/void':'@cost.void','cost-ledger/recalculate':'cost.run',
  'simulations/delete':'simulation.delete','simulations/save':'@simulation.save','simulations/recalculate':'simulation.run','simulations/selection':'simulation.edit',
  'source-toggle':'sources.edit',crawl:'sources.run',draw:'@draw.save','draw-sync':'draws.run','history-sync':'draws.run',
  tick:'service',service:'service',revise:'materials.edit',settings:'@setting',
});
export const OPERATION_POLICY=Object.freeze({
  configureDrawSource:'draws.edit',readStatus:'@state',sourceAlerts:'alerts.view',configureSourceAlert:'@alert.save',
  configureDrawSchedule:'draws.edit',configureSource:'sources.edit',combinationHistory:'@combination.view',customMaterials:'custom.view',
  configureCustomMaterial:'@custom.save',configureCustomMaterialSchedule:'custom.edit',runCustomMaterialUpdate:'custom.run',runProbabilityForecasts:'forecast.run',
  simulations:'simulation.view',refreshSimulation:'simulation.run',recalculateCombination:'@combination.run',configureCombination:'@combination.save',
  configureSimulation:'@simulation.save',runSimulations:'simulation.run',syncDraws:'draws.run',syncHistory:'draws.run',recheck:'materials.run',
  crawlSource:'sources.run',runCombinations:'combinations.run',runDrawUpdate:'draws.run',previewSource:'sources.run',
});
export const SETTINGS_POLICY=Object.freeze({
  collectionSchedule:'settings.edit',drawSchedule:'draws.edit',customMaterialSchedule:'custom.edit',rules:'reference.edit',
  drawSource:'draws.edit',historySource:'draws.edit',overviewDisplay:'overview.edit',
});
import {BACKUP_ROUTES} from './backup-routes.mjs';
export const VIEW_MENU=Object.freeze({backups:'platform',overview:'overview',archive:'materials',sources:'sources',directory:'directory',draws:'draws',reference:'reference',
  'self-materials':'custom',combinations:'combinations',quick:'quick','quick-combinations':'quick',records:'materials',simulation:'simulation',simulations:'simulation','cost-ledger':'cost',
  wecom:'wecom','source-alerts':'alerts',ranking:'ranking','ranking-zodiacs':'ranking',logs:'logs',forecast:'forecast',settings:'settings',trash:'trash',users:'platform',tenants:'platform',audit:'platform','role-templates':'platform','all-tenants':'platform',account:'self'});
export const PLATFORM_POLICY=Object.freeze({
  ...Object.fromEntries(BACKUP_ROUTES.map(route=>[route,true])),
  'GET platform/tenants':true,'GET platform/users':true,'GET platform/permissions':true,'GET platform/audit':true,'GET platform/summary':true,'GET platform/records':true,
  'POST platform/tenants/create':true,'POST platform/tenants/update':true,'POST platform/users/delete':true,'POST platform/users/reset-password':true,
  'POST platform/templates/save':true,'POST platform/switch':true,'POST platform/confirm-write':true,
});
