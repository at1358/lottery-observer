// Quoting alone does not prevent spreadsheet formula execution.
export function escapeCsvCell(value){
 const text=String(value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):value);
 return '"'+(/^[=+\-@\t\r]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
}
export function csvDocument(rows){return '\ufeff'+rows.map(row=>row.map(escapeCsvCell).join(',')).join('\r\n');}
export function materialsCsv(rows,labels){return csvDocument([['年份','期数','来源','类型','采集原文','特码','核验','统计口径'],...rows.map(r=>[r.year,r.issue,r.name,r.kind,r.raw,r.draw?.number,labels[r.verdict.status],r.backtest?'历史回测':'开奖前留档'])]);}
