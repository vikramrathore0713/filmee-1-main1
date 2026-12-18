import React,{lazy,Suspense} from 'react';
import type {BoxOfficeMovie} from '../services/boxOfficeService';

export type Props={
  movie:BoxOfficeMovie;kind:'advance'|'overseas'|'collections';market?:string;
  language?:string;period?:string;excluded?:boolean;values:(number|null|undefined)[];
  alternate?: (number|null|undefined)[];countLabel?:string;
};

const Report=lazy(()=>import('./PersonalReport'));

class PersonalBoundary extends React.Component<React.PropsWithChildren> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?null:this.props.children;}
}

export function PersonalTracker(props:Props){
  if(import.meta.env.VITE_PERSONAL_TRACKER==='off'||!Array.isArray(props.movie.personalReports))return null;
  return <PersonalBoundary>
    <Suspense fallback={<div className="bo-card visit-placeholder" aria-hidden="true"/>}>
      <Report {...props}/>
    </Suspense>
  </PersonalBoundary>;
}
