import { readLocalStorage, writeLocalStorage } from '../utils/browserStorage';

const LOCATION_CACHE_KEY = 'user_region_preference';
const BOLLYWOOD_COUNTRIES = ['IN', 'BD', 'PK', 'NP']; // India, Bangladesh, Pakistan, Nepal

export type RegionPreference = 'hollywood' | 'bollywood';

interface LocationData {
    country_code: string;
    // Add other fields if needed from ipapi
}

export const detectUserRegion = async (): Promise<RegionPreference> => {
    // 1. Check local storage first
    const cached = readLocalStorage(LOCATION_CACHE_KEY);
    if (cached === 'hollywood' || cached === 'bollywood') {
        return cached;
    }

    try {
        // 2. Fetch from API
        const response = await fetch('https://ipapi.co/json/');
        if (!response.ok) {
            throw new Error('Network response was not ok');
        }
        const data: LocationData = await response.json();
        const countryCode = data.country_code;

        // 3. Determine region
        const region: RegionPreference = BOLLYWOOD_COUNTRIES.includes(countryCode)
            ? 'bollywood'
            : 'hollywood';

        // 4. Cache result
        writeLocalStorage(LOCATION_CACHE_KEY, region);
        return region;
    } catch (error) {
        console.error('Failed to detect location:', error);
        // Default to hollywood on error
        return 'hollywood';
    }
};
