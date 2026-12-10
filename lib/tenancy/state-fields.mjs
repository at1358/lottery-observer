// Only explicitly registered fields leave /api/state. New service fields stay
// private until their owning menu is reviewed here.
export const STATE_FIELDS=Object.freeze({
 overview:['global','stats','trend','overviewDisplay','sourceCatalog'],
 materials:['rows','count','page','pageSize','stats','sourceCatalog'],sources:['sources'],directory:['folders','sourceCatalog'],
 ranking:['ranking','rankingSummary'],custom:['customMaterials'],reference:['rules'],
 draws:['draws','drawSource','drawSync','historySource','historySync','drawSchedule','drawScheduleState'],
 logs:['jobs'],trash:['trash'],settings:['collectionSchedule','scheduler','scheduleInfo'],forecast:['forecastAutomation'],
});
for(const fields of Object.values(STATE_FIELDS))Object.freeze(fields);
export function stateFields(value,can){
 const allowed=new Set(['runtime']);for(const [menu,fields] of Object.entries(STATE_FIELDS))if(can(menu+'.view'))for(const field of fields)allowed.add(field);
 return Object.fromEntries([...allowed].map(field=>[field,value[field]??null]));
}
