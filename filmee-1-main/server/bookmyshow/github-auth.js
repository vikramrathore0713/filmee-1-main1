import {createPublicKey,verify} from 'node:crypto';
const ISSUER='https://token.actions.githubusercontent.com';
export const AUDIENCE='filmee-bookmyshow';
const REPOSITORY='vikramrathore0713/filmee-1-main1';
const REFS=['refs/heads/preview/automatic-refresh-nov3','refs/heads/main','refs/heads/preview/bookmyshow-interests','refs/heads/preview/bookmyshow-refresh-fix'];
let cachedKeys;let expires=0;
export function validClaims(claims,now=Math.floor(Date.now()/1000)){
    const ref=claims.ref;
    return claims.iss===ISSUER && claims.aud===AUDIENCE && claims.repository===REPOSITORY
        && REFS.includes(ref)
        && claims.workflow_ref===`${REPOSITORY}/.github/workflows/bookmyshow-refresh.yml@${ref}`
        && ['schedule','workflow_dispatch','push'].includes(claims.event_name)
        && typeof claims.exp==='number' && claims.exp>now && claims.exp<=now+900
        && typeof claims.iat==='number' && claims.iat<=now+30 && claims.iat>=now-900
        && typeof claims.nbf==='number' && claims.nbf<=now+30;
}
export function validTrackerClaims(claims,now=Math.floor(Date.now()/1000)){
    const ref=claims.ref;
    return claims.iss===ISSUER && claims.aud==='filmee-bms-tracker' && claims.repository===REPOSITORY
        && (['refs/heads/main','refs/heads/preview/bms-tracker','refs/heads/preview/bms-tracker-accuracy'].includes(ref)
            && claims.workflow_ref===`${REPOSITORY}/.github/workflows/bms-tracker-refresh.yml@${ref}`
            || ['refs/heads/main','refs/heads/preview/automatic-refresh-nov3'].includes(ref) && claims.workflow_ref===`${REPOSITORY}/.github/workflows/bookmyshow-refresh.yml@${ref}`)
        && ['schedule','workflow_dispatch','push'].includes(claims.event_name)
        && typeof claims.exp==='number' && claims.exp>now && claims.exp<=now+900
        && typeof claims.iat==='number' && claims.iat<=now+30 && claims.iat>=now-900
        && typeof claims.nbf==='number' && claims.nbf<=now+30;
}
export async function verifyGitHubToken(token,fetcher=fetch,acceptClaims=validClaims){
    try{
        if(token.length>16000)return false;
        const parts=token.split('.');if(parts.length!==3)return false;
        const header=JSON.parse(Buffer.from(parts[0],'base64url'));const claims=JSON.parse(Buffer.from(parts[1],'base64url'));
        if(header.alg!=='RS256' || typeof header.kid!=='string' || !acceptClaims(claims))return false;
        if(!cachedKeys || expires<Date.now()){
            const response=await fetcher(`${ISSUER}/.well-known/jwks`,{signal:AbortSignal.timeout(8000)});
            if(!response.ok)return false;cachedKeys=(await response.json()).keys;expires=Date.now()+3600000;
        }
        const jwk=cachedKeys.find(key=>key.kid===header.kid && key.kty==='RSA');if(!jwk)return false;
        return verify('RSA-SHA256',Buffer.from(`${parts[0]}.${parts[1]}`),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url')) ? claims : false;
    }catch{return false;}
}
