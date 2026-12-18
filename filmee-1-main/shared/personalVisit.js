// The previous visit is frozen. Only latest advances during this visit.
export const inactivityMs = 30 * 60_000;
export const syncMs = 5 * 60_000;
export const retentionMs = 90 * 86400_000;

export function validVisit(v, now) {
  if (!v || !Number.isSafeInteger(v.seen) || v.seen > now || now-v.seen > retentionMs ||
      !Number.isSafeInteger(v.started) || v.started > v.seen) return false;
  const valid = s => s && typeof s.slot === 'string' && typeof s.scope === 'string' &&
    typeof s.proof === 'string' && Number.isFinite(s.at) && s.at > 0 && s.at <= now+300000 &&
    Array.isArray(s.values) && s.values.length === 3 && s.values.some(n=>n!=null) &&
    s.values.every(n=>n===null || (Number.isFinite(n) && n>=0));
  return valid(v.latest) && (!v.previous || (valid(v.previous) &&
    v.previous.scope===v.latest.scope && v.previous.slot===v.latest.slot &&
    v.previous.at<=v.latest.at && Number.isSafeInteger(v.lastVisit) && v.lastVisit<=v.started));
}

export function visit(old, current, now, threshold=inactivityMs) {
  const prior = validVisit(old,now) && old.latest.slot===current.slot ? old : null;
  if (prior && prior.latest.at > current.at) return null;
  if (!prior || prior.latest.scope!==current.scope) {
    return {started:now,seen:now,latest:current,previous:null,lastVisit:null,restarted:!!prior};
  }
  if (now-prior.seen >= threshold) {
    return {started:now,seen:now,latest:current,previous:prior.latest,lastVisit:prior.seen,restarted:false};
  }
  return {...prior,seen:now,latest:current};
}

export function changes(v) {
  if (!v?.previous || v.previous.scope!==v.latest.scope || v.previous.slot!==v.latest.slot) return [];
  const values=v.latest.values.map((n,i)=>{
    const before=v.previous.values[i];
    return n==null || before==null ? null : Number((n-before).toFixed(8));
  });
  const base=v.previous.values[0];
  return [...values,base>0 && values[0]!=null ? 100*values[0]/base : null];
}
