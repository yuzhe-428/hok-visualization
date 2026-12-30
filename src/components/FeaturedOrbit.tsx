import {useState} from 'react';
import type { CoreAnchor } from './DraftCoreWheel.tsx';
import type {RelationData} from '../domain/model.ts';
import {featuredLinks,type Member,type Side} from '../domain/featured-links.ts';
import {shortName} from './draftVisual.ts';
import '../styles/featured-orbit.css';

type Props={anchors:CoreAnchor[];cx:number;cy:number;radius:number;data:RelationData;drag:boolean};
const ink={ally:'#8bc1ff',enemy:'#ff9f8c',counter:'#f0c782'};

export function LinkLegend() {
  return <span className="fo-legend">
    <span><svg width="26" height="12" aria-hidden="true">
      <path d="M2 3H24" stroke={ink.ally} strokeWidth="3" strokeLinecap="round"/>
      <path d="M2 9H24" stroke={ink.enemy} strokeWidth="3" strokeLinecap="round"/>
    </svg>搭配</span>
    <span><svg width="27" height="12" aria-hidden="true">
      <path d="M2 6H20" stroke={ink.counter} strokeWidth="3" strokeLinecap="round"/>
      <path d="M27 6L17 1L19 6L17 11Z" fill={ink.counter}/>
    </svg>克制</span>
  </span>;
}

type Point={x:number;y:number};

// 在现有头像之间试几条弧线，优先绕开头像、名字和圆心。
function curve(a:CoreAnchor,b:CoreAnchor,cross:boolean,props:Props,prior:Point[]) {
  const {cx,cy,radius:r,anchors}=props;
  const free=!anchors.some(v=>v.zone==='ban');
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  const nx=-dy/len,ny=dx/len;
  const inward=Math.sign((cx-mid.x)*nx+(cy-mid.y)*ny)||1;
  const step=Math.min(r,len);
  const blocked=anchors.map(v=>{
    const name=v.hero?shortName(v.hero.name):v.lane??'';
    const font=Math.min(free?14:12.8,Math.max(8.5,r*(free ? .068 : .062)));
    return {v,half:Math.min(4,name.length)*font/2+4,ty:v.y+v.radius+font*.6+2};
  });
  const at=(c:Point,t:number)=>({
    x:(1-t)**2*a.x+2*t*(1-t)*c.x+t*t*b.x,
    y:(1-t)**2*a.y+2*t*(1-t)*c.y+t*t*b.y
  });
  let best=Infinity, c=mid;
  for(const f of [.23,.39,.56,.75,.95,.08,-.19,-.36,-.52,-.73,-.95,1.15]) {
    const q={x:mid.x+nx*f*step*inward,y:mid.y+ny*f*step*inward};
    let cost=Math.abs(f-(cross ? .23 : .43))*6+(f<0&&!cross?5:0);
    if(cross && q.y-b.y>Math.abs(q.x-b.x)*.84) cost+=240;
    let overlap=0;
    for(let j=1;j<24&&cost<best;j++){
      const {x,y}=at(q,j/24);
      const d=(x-cx)**2+(y-cy)**2;
      if(d<(r*.136)**2 || d>(r*.946)**2)cost+=30;
      if(!cross&&(x-cx)*(a.x-cx)<0)cost+=12;
      if(cross && prior.some(v=>(v.x-x)**2+(v.y-y)**2<(r*.069)**2)) {
        overlap++;cost+=overlap>3?32:3;
      }
      const lx=Math.abs(x-cx);
      if(Math.abs(lx-.35*r)<.142*r && Math.abs(y-cy-(free?0:r*.146))<r*.128)cost+=7;
      if(!free&&lx<r*.17&&Math.abs(y-cy+r*.35)<r*.12)cost+=12;
      for(const {v,half,ty} of blocked){
        if(v!==a&&v!==b&&(x-v.x)**2+(y-v.y)**2<(v.radius+6)**2)cost+=25;
        if(v.zone!=='ban'&&Math.abs(x-v.x)<half&&Math.abs(y-ty)<r*.057)cost+=v===b&&cross?14:5;
      }
    }
    if(cost<best){best=cost;c=q;}
  }
  if(cross) for(let j=2;j<=30;j++) prior.push(at(c,j/32));
  let t=1;
  if(cross){
    let lo=0,hi=1;
    for(let i=0;i<12;i++){
      const m=(lo+hi)/2,p=at(c,m);
      if(Math.hypot(p.x-b.x,p.y-b.y)>b.radius+7*r/216)lo=m;else hi=m;
    }
    t=lo;
  }
  const end=at(c,t),ctrl={x:a.x+t*(c.x-a.x),y:a.y+t*(c.y-a.y)};
  const angle=Math.atan2(end.y-ctrl.y,end.x-ctrl.x)*180/Math.PI;
  return {d:'M'+a.x+' '+a.y+' Q'+ctrl.x+' '+ctrl.y+' '+end.x+' '+end.y,
    arrow:'translate('+end.x+' '+end.y+') rotate('+angle+') scale('+(r/216)+')'};
}

export function WheelLinks(props:Props) {
  const {anchors,data,drag,radius}=props;
  const [highlight,setHighlight]=useState('');
  const team=(side:Side):Member[]=>anchors.flatMap(v=>v.zone===side&&v.hero?[{hero:v.hero,slot:v.slot,side}]:[]);
  const links=featuredLinks({ally:team('ally'),enemy:team('enemy')},data);
  const locate=(p:Member)=>anchors.find(v=>v.zone===p.side&&v.slot===p.slot)!;
  const hot=drag?'':links.find(p=>p.key===highlight)?.key;
  const prior:Point[]=[];
  const byLowPoint=(p:typeof links[number])=>locate(p.from).y+locate(p.to).y;
  links.sort((a,b)=>a.kind==='counter'&&b.kind==='counter'?byLowPoint(b)-byLowPoint(a):0);
  return <g className="fo-links" pointerEvents={drag?'none':'auto'}>
    {links.map(p=>{
      const cross=p.kind==='counter',color=ink[p.kind];
      const {d,arrow}=curve(locate(p.from),locate(p.to),cross,props,prior);
      const width=(2.7+Math.min(1,p.strength/.05)*4.3)*radius/216;
      const label=p.from.hero.name+(cross?' 克制 ':' 搭配 ')+p.to.hero.name;
      return <g key={p.key} className="fo-edge" data-edge={p.key} data-kind={p.kind}
          role="img" aria-label={label} opacity={hot && hot!==p.key ? .22 : 1}
          onPointerEnter={()=>setHighlight(p.key)} onPointerLeave={()=>setHighlight('')}>
        <path d={d} stroke="transparent" strokeWidth="13" fill="none"/>
        <g pointerEvents="none">
          <path d={d} fill="none" stroke="#0b1523" strokeWidth={width+3}/>
          <path d={d} fill="none" stroke={color} strokeWidth={width+(p.key===hot?1.2:0)}/>
          {cross&&<path d="M5 0 L-15 -8 L-12 0 L-15 8 Z" transform={arrow} fill={color}/>}
        </g>
      </g>;
    })}
  </g>;
}
