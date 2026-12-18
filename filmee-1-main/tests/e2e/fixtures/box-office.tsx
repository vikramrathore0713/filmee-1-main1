import {AuthProvider} from '../../../components/AuthProvider';
import React,{useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route} from 'react-router-dom';
import {NetworkProvider} from '../../../components/NetworkProvider';
import {ThemeProvider} from '../../../components/ThemeContext';
import {Layout} from '../../../components/Layout';
import {BoxOfficeButton} from '../../../components/BoxOfficeButton';
import BoxOffice from '../../../pages/BoxOffice';
import MovieDetails from '../../../pages/MovieDetails';
import '../../../src/index.css';
window.history.replaceState(null,'',new URLSearchParams(window.location.search).get('start') || '/home');
function Feed(){useEffect(()=>{(window as any).__homeMounts=((window as any).__homeMounts || 0)+1;},[]);return <div><header className="home-feed-header sticky top-0 z-10 flex items-center bg-background p-3"><span className="mr-auto">FILMEE</span><BoxOfficeButton/></header>{Array.from({length:20},(_,i)=><article className="h-56 border-b border-border p-6" key={i}>Existing home post {i}</article>)}</div>;}
createRoot(document.getElementById('root')!).render(<NetworkProvider><ThemeProvider><BrowserRouter><AuthProvider><Routes><Route element={<Layout/>}><Route path="/home" element={<Feed/>}/><Route path="/box-office" element={<BoxOffice/>}/><Route path="/box-office/:sourceId" element={<BoxOffice/>}/><Route path="/movie/:id" element={<MovieDetails/>}/></Route></Routes></AuthProvider></BrowserRouter></ThemeProvider></NetworkProvider>);
