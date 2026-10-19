import {sourceTransport} from '../collection/provider.js';
export const providerFetcher=(db,fetcher,clock=()=>new Date())=>sourceTransport(db,fetcher,{clock:()=>+clock()});
