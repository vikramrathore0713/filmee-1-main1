// Observation clocks are metadata, not changes to the verified figures.
const comparable=row=>JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key])=>!['importedAt','checkedAt','recordedAt','fetchedAt'].includes(key)).sort(([a],[b])=>a.localeCompare(b))));
export function changedRecords(current=[],previous=[]){
 const key=row=>String(row.id||row.eventId);
 const before=new Map(previous.map(row=>[key(row),comparable(row)]));
 return current.filter(row=>before.get(key(row))!==comparable(row)).length;
}
export const snapshotRecords=value=>value?.records||value?.listings||value?.overseasAdvance?.regions||[];
