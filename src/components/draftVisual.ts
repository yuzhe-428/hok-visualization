import { shortHeroName } from '../domain/analytics.ts';

// 03 uses stable relation colors irrespective of the actual BP camp.
export const draftColors={threat:'#f49b8b',synergy:'#82baff',counter:'#edc57e'};
export const draftInks={threat:'#f8a99b',synergy:'#a5d2ff',counter:'#f1cb91'};
export const shortName=(name:string)=>shortHeroName(name).join('·').replace(/^元流之子·/,'元流·');
