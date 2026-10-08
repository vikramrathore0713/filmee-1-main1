export function publicBoxOfficeId(id){return id==='sacnilk-drishyam-conclusion-2026' ? 'movie-14121' : String(id).replace(/^sacnilk-/,'movie-');}
export function boxOfficeSourceId(id){return id==='movie-14121' ? 'sacnilk-drishyam-conclusion-2026' : String(id).replace(/^movie-/,'sacnilk-');}
export function boxOfficePath(id){return `/box-office/${encodeURIComponent(publicBoxOfficeId(id))}`;}
