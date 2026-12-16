import {expect,it} from 'vitest';
import {MemoryRouter} from 'react-router-dom';
import {renderToStaticMarkup} from 'react-dom/server';
import {OverseasAdvanceReport} from '../components/OverseasAdvanceReport';
import type {BoxOfficeMovie} from '../services/boxOfficeService';
import king from '../server/box-office/king-snapshot.json';

it('renders the overseas headline and market selector without invented US show dates',()=>{
 const html=renderToStaticMarkup(<MemoryRouter><OverseasAdvanceReport movie={king as unknown as BoxOfficeMovie}/></MemoryRouter>);
 expect(html).toContain('63,597');
 expect(html).toContain('$918k');
 expect(html).toContain('UAE');
 expect(html).toContain('North America');
 expect(html).not.toContain('Show dates');
 expect(html).not.toContain('Invalid Date');
});
