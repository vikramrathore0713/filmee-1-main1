import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AdvanceBookingReport } from '../components/AdvanceBookingReport';
import seed from '../server/box-office/upcoming-snapshot.json';
import type { BoxOfficeMovie } from '../services/boxOfficeService';
import { advanceBookingSummary,BOX_OFFICE_LANGUAGES } from '../services/boxOfficeService';
import { movieWithLiveHeadline } from './helpers/advanceHeadline';
import {readFileSync} from 'node:fs';
import {parseUpcomingMovie} from '../server/box-office/upcoming-source.js';
import {parseAdvanceReport,overallReportUrl} from '../server/box-office/advance-report.js';

const movie = seed.movies[0] as unknown as BoxOfficeMovie;
const view = (film = movie, language = 'Tamil') => render(<MemoryRouter><AdvanceBookingReport movie={film} initialLanguage={language}/></MemoryRouter>);

describe('advance report presentation without data changes', () => {
    it.each(BOX_OFFICE_LANGUAGES)('uses published whole-film counts for a verified %s-only release',language=>{
        const film=movieWithLiveHeadline();film.source.availableLanguages=[language];
        film.advanceHeadline!.languageTotals=[{...film.advanceHeadline!.languageTotals[0],language:language.toLowerCase(),label:language,gross:film.advanceHeadline!.summary.gross}];
        expect(advanceBookingSummary(film,language)).toMatchObject({tickets:film.advanceHeadline!.summary.tickets.value,shows:film.advanceHeadline!.summary.shows});
        expect(advanceBookingSummary(film,'Unsupported')).toMatchObject({amount:undefined,tickets:undefined,shows:undefined});
    });
    it('shows verified live city coverage when cinema counts are not published', () => {
        const fixture=(name:string)=>readFileSync(`${process.cwd()}/tests/fixtures/box-office/sacnilk-nayyi-${name}-captured.html`,'utf8');
        const url='https://www.sacnilk.com/livetracker/Nayyi_Navelli_2026_Advance-Booking-Live',at='2026-10-14T13:00:00Z';
        const film=parseUpcomingMovie(fixture('live'),url,at);
        film.advanceReport=parseAdvanceReport(fixture('overall'),overallReportUrl(url),at,film.source);
        view(film as BoxOfficeMovie,'Hindi');
        const hero=screen.getByRole('region',{name:'Advance booking summary'});
        expect(hero).toHaveTextContent('₹1.0331 cr');expect(hero).toHaveTextContent('40,452');expect(hero).toHaveTextContent('1,937');
        expect(within(hero).getByText('Cities (all)')).toBeVisible();
        expect(within(hero).getByText('72')).toBeVisible();
        expect(hero).not.toHaveTextContent(/Cinemas|Unavailable|—/);
    });
    it.each(['all','Tamil'])('uses the live city count for %s without borrowing older report coverage',language=>{
        const film=movieWithLiveHeadline();view(film,language);
        const hero=screen.getByRole('region',{name:'Advance booking summary'});
        expect(within(hero).getByText(language==='all'?'Cities':'Cities (all)')).toBeVisible();
        expect(within(hero).getByText('278')).toBeVisible();expect(hero).not.toHaveTextContent(/Cinemas|219|650/);
        if(language!=='all')expect(hero.querySelector('.bo-headline-metrics')!.children).toHaveLength(1);
    });
    it.each([null,undefined,-1,1.5,NaN,Infinity])('omits unavailable or invalid coverage (%s) even when an older report has it',value=>{
        const film=movieWithLiveHeadline();film.advanceHeadline!.summary.cities=value as number|null;
        view(film,'all');const hero=screen.getByRole('region',{name:'Advance booking summary'});
        expect(hero).not.toHaveTextContent(/Cinemas|Cities|Unavailable|—/);
        expect(hero.querySelector('.bo-headline-metrics')!.children).toHaveLength(2);
    });
    it('retains confirmed zero city coverage rather than treating zero as missing',()=>{
        const film=movieWithLiveHeadline();film.advanceHeadline!.summary.cities=0;view(film,'all');
        const hero=screen.getByRole('region',{name:'Advance booking summary'});
        expect(within(hero).getByText('Cities')).toBeVisible();expect(within(hero).getByText('0')).toBeVisible();
    });
    it('uses available report cities and removes missing coverage from the information section',async()=>{
        const film=structuredClone(movie);film.advanceReport!.summary.cinemas=null;view(film,'all');
        const hero=screen.getByRole('region',{name:'Advance booking summary'});
        expect(within(hero).getByText('Cities')).toBeVisible();expect(within(hero).getByText('219')).toBeVisible();
        await userEvent.setup().click(screen.getByText('About these figures'));
        expect(screen.getByText(/All-language coverage: 219 cities/)).toBeVisible();
        expect(screen.queryByText(/Unavailable cinemas/)).not.toBeInTheDocument();
    });
    it('retains published cinema coverage when both counts are available',()=>{
        view(movie,'all');const hero=screen.getByRole('region',{name:'Advance booking summary'});
        expect(within(hero).getByText('Cinemas')).toBeVisible();expect(within(hero).getByText('650')).toBeVisible();
        expect(within(hero).queryByText('Cities')).not.toBeInTheDocument();
    });
    it('omits an empty metrics row and unavailable report coverage',async()=>{
        const film=movieWithLiveHeadline();film.advanceHeadline!.summary.cities=null;
        film.advanceReport!.summary.cinemas=null;film.advanceReport!.summary.cities=null;
        view(film,'Tamil');const hero=screen.getByRole('region',{name:'Advance booking summary'});
        expect(hero.querySelector('.bo-headline-metrics')).toBeNull();
        await userEvent.setup().click(screen.getByText('About these figures'));
        expect(screen.queryByText(/All-language coverage:/)).not.toBeInTheDocument();
    });
    it('shows the newer verified live total with IST time and independently dated older breakdowns', () => {
        const film=movieWithLiveHeadline();view(film,'all');
        const hero=screen.getByRole('region',{name:'Advance booking summary'});
        expect(hero).toHaveTextContent('₹22.0533 cr');expect(hero).toHaveTextContent('11,74,917');expect(hero).toHaveTextContent(/6:00\s*pm IST/i);
        expect(screen.getByText(/Live total updated ahead of the detailed report/)).toBeVisible();
        expect(advanceBookingSummary(film,'Tamil')).toMatchObject({amount:20.9140088,tickets:undefined,shows:undefined});
        expect(film.advanceReport!.summary.gross.value).toBe(9.53);
    });
    it('keeps show-date and blocked-seat selections independent of the current live headline', async () => {
        const user=userEvent.setup();view(movieWithLiveHeadline(),'Tamil');
        const hero=screen.getByRole('region',{name:'Advance booking summary'});expect(hero).toHaveTextContent('₹20.914 cr');
        await user.click(screen.getByRole('button',{name:'Filters',exact:true}));await user.click(screen.getByRole('checkbox',{name:'Exclude seats blocked by cinemas'}));
        expect(hero).not.toHaveTextContent('₹20.914 cr');expect(hero).toHaveTextContent('Unavailable');
        await user.click(screen.getByRole('button',{name:'Done',exact:true}));await user.selectOptions(await screen.findByRole('combobox',{name:'Advance report period'}),'2026-10-15');
        expect(hero).not.toHaveTextContent('₹20.914 cr');expect(screen.queryByText(/Live total updated ahead/)).not.toBeInTheDocument();
    });
    it('places identity, exact language totals and headline metrics before the controls', () => {
        view();
        const hero = screen.getByRole('region', { name: 'Advance booking summary' });
        expect(hero).toHaveTextContent('Jailer 2');
        expect(hero).toHaveTextContent('₹9.25 cr');
        expect(hero).toHaveTextContent('4,98,429');
        expect(hero).toHaveTextContent('Cinemas (all)');
        expect(within(hero).getByText('4.98L')).toBeVisible();
        expect(hero.compareDocumentPosition(screen.getByRole('combobox', { name: 'Advance report language' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    });

    it('changes only the selected published observations when blocked seats and show dates change', async () => {
        const user = userEvent.setup(); view(movie, 'all');
        const hero = screen.getByRole('region', { name: 'Advance booking summary' });
        expect(hero).toHaveTextContent('₹9.53 cr');
        await user.click(screen.getByRole('button', { name: 'Filters', exact: true }));
        await user.click(screen.getByRole('checkbox', { name: 'Exclude seats blocked by cinemas' }));
        expect(hero).toHaveTextContent('₹8.19 cr');
        expect(hero).toHaveTextContent('4,45,000');
        await user.click(screen.getByRole('button', { name: 'Done', exact: true }));
        await user.selectOptions(await screen.findByRole('combobox', { name: 'Advance report period' }), '2026-10-15');
        expect(hero).toHaveTextContent('₹6.39 cr');
        expect(hero).toHaveTextContent('3,40,000');
        expect(hero).toHaveTextContent('646');
    });

    it('retains every format and its detailed ticket-price values on demand', async () => {
        const user = userEvent.setup(); const { container } = view(movie, 'all');
        const formats = container.querySelector('[data-report-section="format"]')!;
        expect(formats.querySelectorAll('li')).toHaveLength(5);
        const format = Array.from(formats.querySelectorAll('li')).find(item => item.textContent?.includes('Tamil EPIQ'))!;
        expect(within(format).getByText('Average ticket price')).not.toBeVisible();
        await user.click(within(format).getByText('Tamil EPIQ'));
        expect(within(format).getByText('Average ticket price')).toBeVisible();
        expect(format).toHaveTextContent('₹265');
    });

    it('keeps city searches, every row and grouped Others totals without assigning a group a city rank', async () => {
        const user = userEvent.setup(); const { container } = view(movie, 'all');
        const cities = container.querySelector('[data-report-section="city"]') as HTMLElement;
        await user.click(within(cities).getByRole('button', { name: 'View all cities' }));
        expect(cities.querySelectorAll('li')).toHaveLength(11);
        const group = Array.from(cities.querySelectorAll('li')).find(item => item.textContent?.includes('Others (209 cities)'))!;
        expect(within(group).getByLabelText('Grouped cities')).toHaveTextContent('—');
        await user.type(within(cities).getByRole('searchbox'), 'Bengaluru');
        expect(cities.querySelectorAll('li')).toHaveLength(1);
        expect(cities).toHaveTextContent('₹78.78 lakh');
    });

    it('retains coverage, occupancy, sold-out totals and explanatory scope in the information section', async () => {
        const user = userEvent.setup(); view(movie, 'all');
        await user.click(screen.getByText('About these figures'));
        expect(screen.getByText(/650 cinemas · 219 cities/)).toBeVisible();
        expect(screen.getByText('Overall occupancy')).toBeVisible();
        expect(screen.getByText('Sold-out shows · all languages')).toBeVisible();
        expect(screen.getByText(/must not be added together/)).toBeVisible();
    });

    it('drives each occupancy bar from that city’s percentage independently of its gross', () => {
        const base = movie.advanceReport!.cities!.find(row => row.language === 'all')!;
        const film = { ...movie, advanceReport: { ...movie.advanceReport!, cities: [
            { ...base, label: 'City A', gross: { value: 9, withoutBlocked: 8 }, occupancy: { value: 10, withoutBlocked: 5 } },
            { ...base, label: 'City B', gross: { value: 1, withoutBlocked: .9 }, occupancy: { value: 90, withoutBlocked: 80 } },
        ] } };
        view(film, 'all');
        expect(screen.getByRole('progressbar', { name: 'City A occupancy' })).toHaveAttribute('value', '10');
        expect(screen.getByRole('progressbar', { name: 'City B occupancy' })).toHaveAttribute('value', '90');
    });
});
