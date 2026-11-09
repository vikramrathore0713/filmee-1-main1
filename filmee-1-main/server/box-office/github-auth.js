import {createPublicKey,verify} from 'node:crypto';
const ISSUER='https://token.actions.githubusercontent.com';
export const AUDIENCE='filmee-box-office';
const REPOSITORY='vikramrathore0713/filmee-1-main1';
let cachedKeys=null;let expires=0;
export function validClaims(claims, now=Math.floor(Date.now()/1000)) {
 const ref=claims.ref;
 const preview='refs/heads/preview/box-office-resilience';
 return claims.iss===ISSUER && claims.aud===AUDIENCE && claims.repository===REPOSITORY
   && ['refs/heads/preview/ramayana-audience-data-nov9','refs/heads/preview/box-office-readable-tracking-nov9','refs/heads/preview/ramayana-consistent-totals-nov6','refs/heads/preview/ramayana-dual-source-day2-nov6','refs/heads/preview/ramayana-live-source-nov5','refs/heads/preview/automatic-refresh-nov3','refs/heads/main','refs/heads/preview/box-office-spark','refs/heads/preview/box-office-detail-design','refs/heads/preview/box-office-catalog-design','refs/heads/preview/jailer-advance-refresh','refs/heads/preview/box-office-identity','refs/heads/preview/backend-reliability','refs/heads/preview/actions-data-optimization',preview].includes(ref)
   && [`${REPOSITORY}/.github/workflows/box-office-refresh.yml@${ref}`,`${REPOSITORY}/.github/workflows/overseas-refresh.yml@${ref}`].includes(claims.workflow_ref)
   && (['schedule','workflow_dispatch'].includes(claims.event_name) || claims.event_name==='push' && ['refs/heads/main','refs/heads/preview/box-office-detail-design','refs/heads/preview/box-office-catalog-design','refs/heads/preview/jailer-advance-refresh','refs/heads/preview/box-office-identity','refs/heads/preview/backend-reliability','refs/heads/preview/actions-data-optimization',preview].includes(ref))
   && typeof claims.exp==='number' && claims.exp>now && claims.exp<=now+900
   && typeof claims.iat==='number' && claims.iat<=now+30 && claims.iat>=now-900
   && typeof claims.nbf==='number' && claims.nbf<=now+30;
}
export async function verifyGitHubToken(token,fetcher=fetch) {
 try {
  if(token.length>16000) return false;
  const parts=token.split('.');if(parts.length!==3) return false;
  const header=JSON.parse(Buffer.from(parts[0],'base64url'));const claims=JSON.parse(Buffer.from(parts[1],'base64url'));
  if(header.alg!=='RS256' || typeof header.kid!=='string' || !validClaims(claims)) return false;
  if(!cachedKeys || expires<Date.now()) {
   const r=await fetcher(`${ISSUER}/.well-known/jwks`,{signal:AbortSignal.timeout(8000)});if(!r.ok) return false;
   cachedKeys=(await r.json()).keys;expires=Date.now()+3600000;
  }
  const jwk=cachedKeys.find(k=>k.kid===header.kid && k.kty==='RSA');if(!jwk) return false;
  return verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url')) ? claims : false;
 }catch{return false;}
}
