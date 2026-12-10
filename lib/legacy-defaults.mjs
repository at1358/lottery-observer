// One dependency-free source for pre-tenancy defaults. Migration and legacy
// services must agree; importing the offline precheck must not load Cheerio.
export const DEFAULT_HISTORY={url:'https://2026kj.zkclhb.com:2026/am.html',year:2026,enabled:true};
export const DEFAULT_DRAW_SCHEDULE={mode:'daily',time:'21:38',interval:1440,enabled:true,timezone:'Asia/Shanghai'};
export const DEFAULT_SCHEDULE={mode:'interval',time:'16:30',interval:60,enabled:true,timezone:'Asia/Shanghai'};
export const DEFAULT_CUSTOM_MATERIAL_SCHEDULE={mode:'daily',time:'21:45',interval:60,enabled:true,timezone:'Asia/Shanghai'};
export const DEFAULT_PUSH={enabled:false,time:'21:40'};
export const DEFAULT_OVERVIEW_DISPLAY={range:20,chart:'area',showLoss:true};
// Previously forecastSchedule was unconditionally due at noon.
export const DEFAULT_PROBABILITY_FORECAST_SCHEDULE={mode:'daily',time:'12:00',enabled:true,timezone:'Asia/Shanghai'};
