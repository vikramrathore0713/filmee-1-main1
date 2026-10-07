import { execFileSync } from 'node:child_process';

const endpoint = 'https://us-central1-filmee-1-61498837-5c8e4.cloudfunctions.net/deleteOwnAccount';

// No credentials or UID: a deployed callable must reject this request before
// touching account data. curl preserves the environment's proxy and CA trust.
try {
    const response = execFileSync('curl', [
        '--silent', '--show-error', '--connect-timeout', '10', '--max-time', '30',
        '--header', 'Content-Type: application/json', '--data', '{"data":{}}',
        '--write-out', '\n%{http_code}', endpoint,
    ], { encoding: 'utf8', timeout: 35_000 });
    const separator = response.lastIndexOf('\n');
    const status = Number(response.slice(separator + 1));
    const body = response.slice(0, separator);
    if (status === 404) {
        throw new Error('deleteOwnAccount is not deployed. Sign in to the Firebase owner account and run npm run deploy:account-deletion.');
    }
    if (status !== 401) {
        throw new Error(`deleteOwnAccount returned HTTP ${status}; expected an unauthenticated rejection (401). Check Firebase deployment and logs.`);
    }
    let payload;
    try { payload = JSON.parse(body); }
    catch { throw new Error('The endpoint did not return a Firebase callable response. Check Firebase deployment and logs.'); }
    if (payload.error?.status !== 'UNAUTHENTICATED') {
        throw new Error('The endpoint did not reject the missing Firebase identity as expected. Check Firebase deployment and logs.');
    }
    console.log('PASS: deleteOwnAccount is reachable and rejects anonymous deletion.');
    console.log('Next: verify password failure and successful deletion with a disposable account you own.');
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
