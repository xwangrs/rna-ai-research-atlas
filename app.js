import {bendCurve, boundsOf, curveDragInfluence, layerLink, mapConnector, zoomAt} from './geometry.js';

const $ = id => document.getElementById(id);
const viewport = $('viewport');
const world = $('world');
const portrait = matchMedia('(max-width: 959px)');
const svgNS = 'http://www.w3.org/2000/svg';
const cards = new Map();
const curves = new Map();
const studyDialog = $('study-dialog');
const links = [];
let graph, atlas, active, page;
let ordered = [], children, incoming, shared;
const base = new Map();
const history = [];
const pointers = new Map();
let offsets = new Map();
let view = {x: 0, y: 0, scale: 1};
let drag = null;
let suppressStudyClick = false;
let fitted = true;
let currentMode = '';
let layoutFrame = 0;

function applyView(next) {
  view = next;
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  $('zoom-value').textContent = Math.round(view.scale * 100) + '%';
}

function fit() {
  if (!base.size) return;
  const boxes = Array.from(cards.keys(), box);
  for (const {path} of links) boxes.push(path.getBBox());
  if(frame) boxes.push(frame);
  const bounds = boundsOf(boxes);
  const padding = sizeClass()==='phone' ? 10 : 18;
  const width = viewport.clientWidth, height = viewport.clientHeight;
  const scale = Math.min(1.22, (width - 2 * padding) / bounds.width, (height - 2 * padding) / bounds.height);
  if (scale <= 0) return;
  applyView({
    x: width / 2 - (bounds.x + bounds.width / 2) * scale,
    y: height / 2 - (bounds.y + bounds.height / 2) * scale,
    scale
  });
  fitted = true;
}

function zoom(factor, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  fitted = false;
  applyView(zoomAt(view, factor, x, y));
}

function offset(id) {
  return offsets.get(id) || {x: 0, y: 0};
}

function box(id) {
  const card = cards.get(id), origin = base.get(id), delta = offset(id);
  return {x: origin.x + delta.x, y: origin.y + delta.y, width: card.offsetWidth, height: card.offsetHeight};
}

function placeCard(id) {
  const {x, y} = box(id);
  cards.get(id).style.transform = `translate(${x}px, ${y}px)`;
}

function svgElement(tag,attributes) {
  const el=document.createElementNS(svgNS,tag);
  for (const [name,value] of Object.entries(attributes)) el.setAttribute(name,value);
  return el;
}

// Each view has its own marker IDs so the five diagrams can share a PDF.
function arrow(tone) {
  const id='arrow-'+active+'-'+tone;
  if (!$(id)) {
    const marker=svgElement('marker',{
      id, class:tone, viewBox:'0 0 10 10', refX:9, refY:5,
      markerUnits:'userSpaceOnUse', markerWidth:10, markerHeight:10, orient:'auto'
    });
    marker.append(svgElement('path',{d:'M0 0.6L9 5L0 9.4L2.2 5Z',fill:'var(--line)'}));
    $('tips').append(marker);
  }
  return 'url(#'+id+')';
}

function drawPort({x,y,from,vertical},join) {
  const stem=svgElement('line',vertical
    ? {x1:x,x2:x,y1:join?y:from,y2:join?from:y}
    : {x1:join?x:from,x2:join?from:x,y1:y,y2:y});
  if (join) stem.setAttribute('marker-end',arrow('base'));
  $('ports').append(stem,svgElement('circle',{cx:x,cy:y,r:3.4}));
}

function placeCaption(link,route,boxes,bend) {
  const {label,path,widths}=link;
  let width=link.width;
  const {x,y,vertical}=route;
  const dual=language==='dual';
  label.removeAttribute('visibility');
  label.classList.remove('compact');
  if (vertical) {
    // Either side of a vertical arrow is clear, even in a short gap.
    const bounds=path.getBBox();
    const left=route.shoulders?x:bounds.x, right=route.shoulders?x:bounds.x+bounds.width;
    const gap=route.clearance;
    label.classList.toggle('compact',gap<23);
    label.setAttribute('x',right+width/2+10);
    label.setAttribute('y',y+4);
    if (dual) {
      const [zh,en]=label.children;
      zh.setAttribute('x',left-widths[0]/2-12);
      en.setAttribute('x',right+widths[1]/2+12);
      en.setAttribute('dy',0);
    }
    return;
  }
  if (route.clearance<width+5) {
    label.classList.add('compact');
    width=dual?Math.max(...Array.from(label.children,e=>e.getComputedTextLength())):label.getComputedTextLength();
  }
  const setPosition=(cx,cy,stack)=>{
    label.setAttribute('x',cx);
    label.setAttribute('y',cy+(dual?(stack?-5:-6):(stack?4:-7)));
    if (dual) {
      const [zh,en]=label.children;
      zh.setAttribute('x',cx);
      en.setAttribute('x',cx);
      en.setAttribute('dy',stack?20:22);
    }
  };
  if (!offsets.size) return setPosition(x,y,false);
  const candidates=[];
  if (bend && !route.shoulders && bend.y) {
    // A formerly straight line was bent. Keep both captions on its outside.
    const mid=path.getPointAtLength(path.getTotalLength()/2);
    const direction=Math.sign(bend.y);
    candidates.push([x,mid.y+direction*26,true],[x,y-direction*26,true]);
  }
  candidates.push([x,y,false],[x,y-26,true],[x,y+26,true]);
  // Look for a free spot along the connection if a card has moved closer.
  const length=path.getTotalLength();
  const middle=path.getPointAtLength(length/2);
  candidates.push([middle.x,middle.y-26,true],[middle.x,middle.y+26,true]);
  const h=dual?19:11;
  for(const [cx,cy,stack] of candidates) {
    const left=cx-width/2-2, right=cx+width/2+2;
    if (boxes.some(b=>left<b.x+b.width && right>b.x && cy-h<b.y+b.height && cy+h>b.y)) continue;
    setPosition(cx,cy,stack);
    return;
  }
  // If the user closes the gap entirely the relation is still in the link title.
  label.setAttribute('visibility','hidden');
}

function updateLinks() {
  $('ports').replaceChildren();
  const ports=new Set();
  const boxes=new Map(ordered.map(id=>[id,box(id)]));
  const allBoxes=Array.from(boxes.values());
  const verticalStory=active==='lennart' && ['panel','phone'].includes(sizeClass());
  const center=id=>{
    const b=boxes.get(id);
    return verticalStory?b.y+b.height/2:b.x+b.width/2;
  };
  const byPosition=(a,b)=>center(a)-center(b);
  const side=(a,b)=>a.y+a.height<b.y?2:b.y+b.height<a.y?-2:a.x+a.width<b.x?1:b.x+b.width<a.x?-1:0;
  // Group connections by the sides they face, not by insertion order.
  // A timeline step can have a vertical successor as well as side notes.
  for (const link of links) {
    const {edge,path,hit,tip}=link;
    const from=edge.from_id, to=edge.to_id;
    const a=boxes.get(from), b=boxes.get(to), direction=side(a,b);
    const targets=children.get(from).filter(id=>side(a,boxes.get(id))===direction).sort(byPosition);
    const sources=incoming.get(to).filter(id=>side(boxes.get(id),b)===direction).sort(byPosition);
    const fork=targets.length>1, join=sources.length>1;
    const verticalLink=Math.abs(direction)===2;
    // Align every branch with the closest row. A card that moves away
    // lengthens its own branch without sending a line across the other labels.
    const group=join?sources:targets;
    let portX,span;
    if(verticalLink && (fork||join)){
      const hub=join?b:a;
      const middle=hub.x+hub.width/2;
      const members=group.map(id=>boxes.get(id));
      span=Math.min(...members.map(c=>join ? b.y-c.y-c.height : c.y-a.y-a.height));
      const opposite=members.find(c=>Math.abs(c.x+c.width/2-middle)<Math.min(48,c.width*.23));
      if (from==='change' && targets.includes('inverse')){
        const right=boxes.get('inverse');
        portX=Math.max(a.x+a.width*.20,Math.min(a.x+a.width*.80,right.x+right.width/2));
      } else if(opposite)portX=(middle+opposite.x+opposite.width/2)/2;
    }
    const route=(verticalLink?layerLink:mapConnector)(a,b,{
      portX,span,align:active==='lennart',
      fork, join, count:join?sources.length:targets.length,
      ordinal:join?sources.indexOf(from):targets.indexOf(to),
      labelWidth:link.groupWidth
    });
    const port=route.junction ? (join?'end':'start') : '';
    const bend=offsets.get(hit.dataset.curve);
    const pins=route.shoulders?'both':port;
    // Keep neighboring arms of a four-way split in their original order.
    const adjustment=verticalLink && bend && route.shoulders && group.length>3
      ? {x:Math.max(-4,Math.min(4,bend.x)),y:Math.max(-3,Math.min(3,bend.y))} : bend;
    const d=adjustment ? bendCurve(route.path,adjustment,pins) : route.path;
    path.setAttribute('d',d);
    hit.setAttribute('d',d);
    hit.dataset.port=pins;
    if (port==='end') path.removeAttribute('marker-end');
    else path.setAttribute('marker-end',tip);
    if (route.junction) {
      const key=port+':'+(join?to:from)+':'+direction;
      if (!ports.has(key)) drawPort(route.junction,join);
      ports.add(key);
    }
    placeCaption(link,route,allBoxes,bend);
  }
}

function storageKey() { return 'rna-ai:1:' + (language==='zh'?'':language+':') + currentMode; }

function readOffsets() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey()) || '{}');
    return new Map(Object.entries(stored).filter(([id, p]) =>
      (cards.has(id) || curves.has(id)) && Number.isFinite(p?.x) && Number.isFinite(p?.y)));
  } catch { return new Map(); }
}

function persist() {
  try {
    if (offsets.size) localStorage.setItem(storageKey(), JSON.stringify(Object.fromEntries(offsets)));
    else localStorage.removeItem(storageKey());
  } catch { /* Private or read-only file contexts can still use the current layout. */ }
  $('undo-move').disabled = history.length === 0;
}

function move(id, delta) {
  if (delta.x === 0 && delta.y === 0) offsets.delete(id);
  else offsets.set(id, delta);
  if (cards.has(id)) placeCard(id);
  updateLinks();
}

function finishMove() {
  if (drag) {
    const {id, before} = drag;
    drag.element.classList.remove('dragging');
    const after = offset(id);
    if (after.x !== before.x || after.y !== before.y) {
      history.push({id, before});
      persist();
    }
  }
  drag = null;
}

function resetLayout() {
  finishMove();
  if (offsets.size) history.push({layout: new Map(offsets)});
  offsets.clear();
  persist();
  for (const id of cards.keys()) placeCard(id);
  updateLinks();
  fit();
}

function undoMove() {
  finishMove();
  const last = history.pop();
  if (!last) return;
  if (last.layout) {
    offsets = last.layout;
    for (const id of cards.keys()) placeCard(id);
    updateLinks();
    if (fitted) fit();
  } else {
    move(last.id, last.before);
  }
  persist();
}

const stages = {
  main: [
    ['研究目标','Goal',['root']],
    ['核心问题','Questions',['what','why','change']],
    ['研究路径','Approaches',['perturb','inverse']],
    ['具体任务','Tasks',['variant','window','context','knot','ribozyme']]
  ],
  iron: [
    ['研究目标','Goal',['root']],
    ['调控系统','System',['ferritin']],
    ['条件与变异','Conditions',['low','high','mut']],
    ['实验结果','Observed effects',['less','more','uncoupled']],
    ['待检验问题','Proposed test',['challenge']]
  ],
  probe: [
    ['研究目标','Goal',['root']],
    ['测量对象','Measurement',['focus']],
    ['验证问题','Test questions',['repeat','score','cause']],
    ['对照与证据','Controls',['noise','basecheck','shapeNote']],
    ['功能证据','Link to function',['bridge']]
  ],
  recent: [
    ['研究目标','Goal',['root']],
    ['研究起点','Starting points',['f-struct','f-junction','f-gill','f-knot']],
    ['相关证据','Evidence',['f-loop','f-merge','f-thurm','f-agent']],
    ['进一步检验','Further tests',['f-viz','f-nucleo','f-pause','f-rfd']],
    ['Lennart 的问题','Open questions',['f-read','f-state','f-impact','f-screen']]
  ]
};
let guides=[];
let frame=null;
function sizeClass() {
  if (viewport.clientWidth<585) return 'phone';
  if (viewport.clientHeight<430) return 'strip';
  return viewport.clientWidth<1050?'panel':'full';
}
function addGuide(zh,en,x,y,number) {
  const caption=textElement('div','stage-name',bilingual(zh,en));
  const guide=document.createElement('div');
  guide.className='stage-marker';
  guide.append(textElement('span','stage-index',String(number).padStart(2,'0')),caption);
  // Match card placement. A large absolute top can put a marker on the next
  // print page before Chrome applies the world scale.
  guide.style.transform=`translate(${x}px, calc(${y}px - 50%))`;
  world.append(guide);
  guides.push(guide);
}
function wideStory() {
  const strip=sizeClass()==='strip';
  const W=strip?1530:1690, left=150, gap=96, spacing=23;
  const steps=page.rows.map(row=>row[0]);
  const refs=page.rows.map(row=>row[1]);
  const rows=[
    ['研究目标','Goal',['root']],
    ['研究问题','Questions',['l-start','l-alt','l-test']],
    ['阶段汇报','Observations',steps],
    ['文献对照','Related studies',refs]
  ];
  const unit=(W+spacing)/5;
  for (const [i,[zh,en,ids]] of rows.entries()) {
    for(const [j,id] of ids.entries()) {
      const el=cards.get(id);
      el.classList.toggle('ribbon',i===0||id==='l-start');
      const stepWidth=(W-4*gap)/5;
      const w=i===0?W:i===2?stepWidth:id==='l-start'?3*unit-spacing:unit-spacing;
      const x=i===0||id==='l-start'?left:i===2?left+j*(stepWidth+gap):left+(i===1?j+2:j)*unit;
      el.style.minHeight='';
      el.style.width=w+'px';
      el.dataset.level=i;
      base.set(id,{x,y:0});
    }
  }
  const heights=rows.map(([,,ids])=>Math.max(...ids.map(id=>cards.get(id).offsetHeight)));
  const gaps=strip?[32,38,36]:[45,52,52];
  const extra=Math.min(48,freeHeight(W+left,heights,gaps)/gaps.length);
  let y=0;
  for(const [i,[zh,en,ids]] of rows.entries()){
    const h=heights[i];
    for(const id of ids) {
      base.get(id).y=y;
      cards.get(id).style.minHeight=h+'px';
    }
    addGuide(zh,en,0,y+h/2,i+1);
    y+=h+(i<gaps.length?gaps[i]+extra:0);
  }
  frame={x:0,y:0,width:W+left,height:y};
}

function compactStory(mode) {
  const tiny=mode==='phone';
  const W=tiny?554:950, gap=tiny?53:131;
  const w=(W-gap)/2;
  const rows=page.rows.map(pair=>pair.slice());
  rows[3].push('l-alt');
  rows[4].push('l-test');
  for(const id of ordered) {
    const wide=id==='root'||id==='l-start';
    const el=cards.get(id);
    el.classList.toggle('ribbon',wide);
    el.style.minHeight='';
    el.style.width=(wide?W:w)+'px';
  }
  const h=id=>cards.get(id).offsetHeight;
  let y=0;
  for(const id of ['root','l-start']) {
    base.set(id,{x:0,y});
    y+=h(id)+(tiny?26:47);
  }
  for(const [i,[id,...others]] of rows.entries()){
    const space=tiny?11:16;
    const side=others.reduce((n,x)=>n+h(x),0)+space*(others.length-1);
    const rowHeight=Math.max(side,h(id));
    base.set(id,{x:0,y});
    cards.get(id).style.minHeight=rowHeight+'px';
    let right=y+(rowHeight-side)/2;
    for(const other of others){
      base.set(other,{x:w+gap,y:right});
      right+=h(other)+space;
    }
    y+=rowHeight+(i===4?0:tiny?24:46);
  }
  frame={x:0,y:0,width:W,height:y};
}

function freeHeight(width,heights,gaps) {
  const padding=sizeClass()==='phone'?10:18;
  const scale=Math.min(1.22,(viewport.clientWidth-2*padding)/width);
  const fitHeight=(viewport.clientHeight-2*padding)/scale;
  return Math.max(0,fitHeight*.94-[...heights,...gaps].reduce((sum,h)=>sum+h,0));
}
function layoutLayers(mode) {
  const small=mode==='phone', panel=mode==='panel', strip=mode==='strip';
  const wide=active==='recent' ? (viewport.dataset.compact==='true'?1480:1660) : 1450;
  const W=small?554:panel?960:strip?1220:wide;
  const gutter=small ? 0 : panel ? (viewport.clientWidth>=810 ? 142:0) : 151;
  const gap=small?10:panel||strip?17:23;
  const rows=stages[active];
  const left=gutter;
  const partitions=[];
  for (const [i,[zh,en,ids]] of rows.entries()) {
    const n=ids.length, solo=n===1, pair=n===2;
    const band=solo && i>0 ? W*(small ? .96 : .86) : W;
    const w=(band-gap*(n-1))/n;
    const start=left+(W-band)/2;
    const unit=(W+gap)/5;
    for(const [j,id] of ids.entries()) {
      const el=cards.get(id);
      el.classList.toggle('ribbon',solo);
      el.dataset.level=i;
      const width=pair?(j===0?unit*3-gap:unit*2-gap):w;
      const x=pair?start+(j===0?0:unit*3):start+j*(w+gap);
      el.style.width=width+'px';
      el.style.minHeight='';
      base.set(id,{x,y:0});
    }
    partitions.push({ids,zh,en,n});
  }
  const measure=()=>partitions.map(row=>Math.max(...row.ids.map(id=>cards.get(id).offsetHeight)));
  let y=0;
  const gaps=partitions.slice(1).map((row,i)=>{
    const split=partitions[i].n!==row.n;
    if (strip) return split?54:33;
    return small ? (split?65:40) : split ? 74:43;
  });
  // Keep the longer captions on tablets whenever they fit at the natural
  // column width. Measure the actual translation, including any line wraps.
  const expand=panel && ['main','iron','probe'].includes(active);
  viewport.classList.toggle('tall',expand);
  let heights=measure();
  if (expand) {
    const fullHeight=[...heights,...gaps].reduce((s,h)=>s+h,0);
    const scale=(viewport.clientWidth-36)/(W+gutter);
    if(fullHeight*scale>viewport.clientHeight-36){
      viewport.classList.remove('tall');
      heights=measure();
    }
  }
  const free=freeHeight(W+gutter,heights,gaps);
  for(let i=0;i<gaps.length;i++)gaps[i]+=Math.min(43,free/gaps.length);
  for(const [i,row] of partitions.entries()) {
    const height=heights[i];
    for(const id of row.ids){
      cards.get(id).style.minHeight=height+'px';
      base.get(id).y=y;
    }
    if(gutter)addGuide(row.zh,row.en,0,y+height/2,i+1);
    y+=height+(gaps[i]||0);
  }
  frame={x:0,y:0,width:W+gutter,height:y};
}

function layout() {
  layoutFrame=0;
  const mode=sizeClass();
  const key=active+'-flat-'+mode;
  if(currentMode!==key) {
    finishMove();
    currentMode=key;
    offsets=readOffsets();
    history.length=0;
    $('undo-move').disabled=true;
    fitted=true;
  }
  for(const guide of guides)guide.remove();
  guides=[];
  frame=null;
  viewport.dataset.size=mode;
  viewport.classList.remove('tall');
  const compact=mode==='full' && (viewport.clientHeight<706 || viewport.clientWidth<1220);
  viewport.dataset.compact=String(compact);
  put($('fit-view'),bilingual('回到全图','Fit view'));
  const labelWidths=new Map();
  for(const link of links) {
    const {from_id,to_id}=link.edge;
    link.group=shared.has(to_id)?'in:'+to_id:'out:'+from_id;
    link.label.classList.remove('compact');
    link.widths=Array.from(link.label.children,part=>part.getComputedTextLength());
    link.width=link.widths.length?Math.max(...link.widths):link.label.getComputedTextLength();
    labelWidths.set(link.group,Math.max(link.width,labelWidths.get(link.group)||0));
  }
  for(const link of links)link.groupWidth=labelWidths.get(link.group);
  if (active!=='lennart')layoutLayers(mode);
  else if (mode==='full'||mode==='strip')wideStory();
  else compactStory(mode);
  for(const id of ordered)placeCard(id);
  updateLinks();
  if(fitted)fit();
}

function requestLayout() {
  if (!layoutFrame) layoutFrame = requestAnimationFrame(layout);
}

// Both languages share one graph, all experimental values and every source URL.
let english;
let refreshSheet = null;
const languageKey = 'rna-ai:language';
const options = ['zh','dual','en'];
function preferredLanguage() {
  const link = new URL(location.href).searchParams.get('lang');
  if (options.includes(link)) return link;
  try {
    const saved = localStorage.getItem(languageKey);
    if (options.includes(saved)) return saved;
  } catch { /* Language switching is available without storage. */ }
  return 'dual';
}
let language = preferredLanguage();
function bilingual(zh,en) {
  if (language==='zh' || zh===en) return zh;
  if (language==='en') return en;
  return {zh,en};
}
function compact(zh,en,joiner=' / ') {
  const value=bilingual(zh,en);
  return typeof value==='string' ? value : zh+joiner+en;
}
function put(el,value) {
  el.replaceChildren();
  const paired=typeof value==='object' && value!==null;
  el.classList.toggle('parallel',paired);
  if (paired) {
    for(const code of ['zh','en']) {
      const part=document.createElement('span');
      part.className='copy-'+code;
      part.lang=code==='zh'?'zh-CN':'en';
      part.textContent=value[code];
      el.append(part);
    }
  } else {
    el.textContent=value ?? '';
  }
  return el;
}
function textElement(tag, className, text) {
  const el=document.createElement(tag);
  el.className=className;
  return put(el,text);
}
function action(text,handler,cls='jump'){
  const btn=textElement('button',cls,text);
  btn.type='button';
  btn.addEventListener('click',handler);
  return btn;
}

function setupPicker(host) {
  host.setAttribute('aria-label','显示语言 / Display language');
  for(const [id,label,title] of [['zh','中文','只看中文'],['dual','双语','中英对照 / Both languages'],['en','EN','English only']]) {
    const btn=action(label,()=>switchLanguage(id),'language-option');
    btn.dataset.lang=id;
    btn.lang=id==='en'?'en':'zh-CN';
    btn.title=title;
    btn.setAttribute('aria-label',title);
    if(id==='dual'){
      btn.replaceChildren(textElement('span','both-zh','双语'),textElement('span','both-label','Both'));
    }
    host.append(btn);
  }
}
function setChrome() {
  const html=document.documentElement;
  html.dataset.language=language;
  html.lang=language==='en'?'en':'zh-CN';
  const zh='RNA 与 AI 研究图谱', en='RNA & AI Research Atlas';
  document.title=compact(zh,en,' · ');
  put(document.querySelector('.brand strong'),bilingual(zh,en));
  put($('source-caption'),bilingual('文献索引','Papers'));
  put($('undo-move'),bilingual('撤销调整','Undo'));
  put($('reset-layout'),bilingual('重置布局','Reset'));
  put($('close-study'),bilingual('关闭','Close'));
  for(const [selector,z,e] of [
    ['#home-link',zh+'，回到全图',en+', return to overview'],
    ['#modes','图谱阅读路线','Atlas navigation'],
    ['#research-path','研究主线，从全图到初步发现和验证方案','Research path from overview to observations and proposed test'],
    ['#research-context','拓展阅读，文献和独立案例','Further reading and independent example'],
    ['.workspace',zh,en],
    ['#sources','文献索引','Paper index'],
    ['#viewport','拖动节点或连线调整位置，拖动空白处平移，滚轮或双指缩放。','Drag nodes and links to adjust them. Drag the canvas to pan. Scroll or pinch to zoom.'],
    ['#connections','节点之间的研究关系','Relationships between research questions'],
    ['.controls','视图控制','View controls'],
    ['#zoom-value','当前缩放比例','Current zoom'],
    ['#zoom-out','缩小','Zoom out'],
    ['#zoom-in','放大','Zoom in'],
    ['#undo-move','撤销上次节点或连线调整','Undo the last layout change'],
    ['#reset-layout','恢复初始位置和连线','Restore the original layout'],
  ]){
    const el=document.querySelector(selector);
    el.setAttribute('aria-label',compact(z,e));
    if(el.hasAttribute('title') || selector==='#sources')el.title=compact(z,e);
  }
  for(const btn of document.querySelectorAll('.language-option')) btn.setAttribute('aria-pressed',String(btn.dataset.lang===language));
  for(const btn of $('modes').querySelectorAll('.mode')) {
    const section=graph.views.find(s=>s.id===btn.dataset.id);
    const en=english.views[section.id];
    const title=compact(section.nav,en.nav);
    btn.setAttribute('aria-label',title);
    btn.title=title+' · '+compact(section.tag,en.tag);
    btn.replaceChildren(textElement('span','mode-name',bilingual(section.nav,en.nav)),
      textElement('span','mode-short',bilingual(section.shortNav,en.shortNav)));
  }
}
function switchLanguage(id) {
  if(id===language || !options.includes(id))return;
  const dialog=studyDialog.open;
  const previous=studyDialog.scrollTop;
  const expanded=!!studyDialog.querySelector('details[open]');
  const current=active;
  language=id;
  try {
    localStorage.setItem(languageKey,id);
  } catch { /* Persistent storage is optional. */ }
  try {
    const url=new URL(location.href);
    if(url.searchParams.has('lang')){
      url.searchParams.set('lang',id);
      window.history.replaceState(null,'',url.href);
    }
  } catch { /* The in-page choice also works with read-only file URLs. */ }
  setChrome();
  selectView(current);
  if(dialog && refreshSheet) {
    refreshSheet();
    if (expanded) studyDialog.querySelector('details')?.setAttribute('open','');
    studyDialog.scrollTop=previous;
    $('sheet-language').querySelector('[data-lang='+id+']').focus({preventScroll:true});
  }
}
function citation(zh,en) {
  if(language!=='dual')return bilingual(zh,en);
  // Share one bibliographic line when only the date or “et al.” differs.
  return en.replace('Preprint','预印本 / Preprint').replace('preprint','预印本 / preprint')
           .replace(' (issue)',' (卷期 / issue)').replace(' online',' 在线 / online');
}
function sourceLink(id) {
  const p=graph.papers[id];
  const link=textElement('a','source-link',citation(p.source,english.papers[id].source)+' ↗');
  link.href=p.url;
  link.target='_blank';
  link.rel='noopener noreferrer';
  return link;
}
function openSheet(label,title,refresh) {
  refreshSheet=refresh;
  put($('study-title'),title);
  put($('study-name'),label);
  const host=$('detail');
  host.replaceChildren();
  if(!studyDialog.open) studyDialog.showModal();
  studyDialog.scrollTop=0;
  $('close-study').focus({preventScroll:true});
  return host;
}
function paperDetails(host,id) {
  const p=graph.papers[id],en=english.papers[id];
  const item=textElement('section','evidence','');
  item.append(textElement('h3','',bilingual(p.label,en.label)),sourceLink(id));
  const original=textElement('p','original-title',p.title);
  original.lang='en';
  item.append(original);
  const dl=document.createElement('dl');
  for(const [key,zh,eng] of [['how','研究思路','Approach'],['result','实验结果','Findings'],['limit','证据边界','Limitations'],['tie','与 Lennart 的联系','Connection to Lennart’s work']]){
    if(p[key])dl.append(textElement('dt',key==='tie'?'relation-heading':'',compact(zh,eng)),textElement('dd','',bilingual(p[key],en[key])));
  }
  item.append(dl);
  host.append(item);
}

function comparison(node) {
  const c=graph.comparisons[node.chart],en=english.comparisons[node.chart];
  const chart=textElement('figure','comparison','');
  chart.append(textElement('figcaption','',bilingual(c.title,en.title)),textElement('div','metric',bilingual(c.metric,en.metric)));
  for(const [i,group] of c.series.entries()){
    chart.append(textElement('h4','',bilingual(group.name,en.series[i])));
    for(const [key,value] of group.items) {
      const line=textElement('div','data-line','');
      const bar=textElement('span','bar','');
      if(value==null)bar.classList.add('missing');
      else {
        const fill=textElement('i',key==='混合改变'?'mixed':'','');
        fill.style.width=value*100+'%';
        bar.append(fill);
      }
      const number=textElement('strong','',value==null?(language==='zh'?'缺项':'—'):value.toFixed(2));
      if(value==null)number.setAttribute('aria-label',compact('未报告','Not reported'));
      line.append(textElement('span','',bilingual(key,en.labels[key])),bar,number);
      chart.append(line);
    }
  }
  const foot=language==='dual'?c.foot.replace('缺项表示','破折号表示'):c.foot;
  chart.append(textElement('p','chart-note',bilingual(foot,en.foot)));
  return chart;
}
function fragmentExample(matched=false){
  const frame=textElement('figure','fragment','');
  const heading=matched?bilingual('两次都失去原伙伴，共用一个参照','Both fragments lose the partner and share a reference'):bilingual('同一个 A，片段覆盖范围不同','The same A in different fragments');
  frame.append(textElement('figcaption','',heading));
  const segments=matched ? [['原始 RNA','Parent RNA',0,100],['参照片段','Reference',22,88],['片段一','Fragment 1',0,54],['片段二','Fragment 2',9,63]]
                         : [['原始 RNA','Parent RNA',0,100],['片段一','Fragment 1',8,89],['片段二','Fragment 2',20,65]];
  for(const [name,en,left,right] of segments){
    const row=textElement('div','fragment-row','');
    const track=textElement('div','fragment-track','');
    const line=textElement('span','fragment-piece','');
    line.style.left=left+'%';line.style.width=(right-left)+'%';
    track.append(line);
    track.append(textElement('b','a-site','A'));
    const u=textElement('b','u-site','U');
    if(right<75)u.classList.add('outside');
    track.append(u);
    row.append(textElement('strong','',bilingual(name,en)),track);
    frame.append(row);
  }
  const note=matched
    ?bilingual('以 U 为原配对伙伴的示意图。两段都包含同一个 A，都不含 U。分别用两段的读数减去参照片段的读数，再比较哪一次变化更大。图中只画出一对，实际比较还匹配了茎里缺失的其他配对。','Here U represents the original partner. Both fragments keep A and lose U. Subtract the reference reading from each fragment’s reading and compare the two changes. The illustration shows one pair. The analysis also matched the other missing pairs in the stem.')
    :bilingual('概念示意，非实验序列。两段都覆盖 A，只有片段一保留原来的 U。保留了 U 也不保证两者在新片段中仍然配对。','This schematic shows two fragments that cover the same A. Only the first retains the original U. Keeping U does not guarantee that it still pairs with A.');
  frame.append(textElement('p','chart-note',note));
  return frame;
}
function showStudy(node) {
  const en=english.nodes[node.id];
  const field=key=>bilingual(node[key],en[key]);
  const byline=node.k||node.hint||'研究问题', enline=en.k||en.hint||'Research question';
  const label=['front','compare'].includes(node.kind) ? citation(byline,enline) : compact(byline,language==='dual'?enline.replace(/^\d\d · /,'').replace(/^Lennart · /,''):enline);
  const host=openSheet(label,field('title'),()=>showStudy(node));
  const thisView=graph.edges.find(e=>e.to_id===node.id)?.view;
  host.append(textElement('p','prompt',field('body')),textElement('p','reason',field('lead')));
  if(node.kind==='step'||node.id==='l-alt'||node.id==='window'){
    host.prepend(textElement('div','report-note',bilingual('Lennart 的阶段性汇报 · 未独立复算','Lennart’s preliminary results · No independent verification yet')));
  }
  if(thisView==='probe' || node.id==='l-test') {
    host.prepend(textElement('div','report-note plan-note',bilingual('下一步验证 · 研究方案，结果待检验','Proposed test · Results pending')));
  } else if(thisView==='iron'){
    const proposal=node.id==='challenge';
    host.prepend(textElement('div','report-note case-note',proposal
      ?bilingual('铁蛋白案例 · 待检验的模型问题','Ferritin case · Proposed model test')
      :bilingual('独立案例 · 已发表的铁蛋白研究','Independent case · Published ferritin research')));
  }
  if(node.earlier){
    const block=textElement('details','earlier','');
    const [heading,...paragraphs]=node.earlier;
    block.append(textElement('summary','',bilingual(heading,en.earlier[0])));
    for(const [i,para] of paragraphs.entries())block.append(textElement('p','',bilingual(para,en.earlier[i+1])));
    host.append(block);
  }
  if(node.chart)host.append(comparison(node));
  if(node.id==='l-match'||node.id==='focus')host.append(fragmentExample(node.id==='l-match'));
  if(node.insight){
    const block=textElement('aside','insight','');
    block.append(textElement('strong','',compact(node.insight[0],en.insight[0])),textElement('p','',bilingual(node.insight[1],en.insight[1])));
    host.append(block);
  }
  const jumps=textElement('div','jumps','');
  if(node.id==='root'){
    // The menu in the detail pane mirrors the two groups at the top of the atlas.
    jumps.classList.add('reading-guide');
    for(const [group,zh,en] of [['path','研究主线','Research path'],['context','拓展阅读','Further reading']]) {
      const row=document.createElement('div');
      row.className='route-row';
      row.append(textElement('strong','',bilingual(zh,en)));
      for(const v of graph.views.filter(v=>v.group===group && v.id!==active)){
        const label=bilingual(v.nav+' ›',english.views[v.id].nav+' ›');
        row.append(action(label,()=>reveal(v.id)));
      }
      jumps.append(row);
    }
  }
  if(node.id==='l-test')jumps.append(action(bilingual('下一步 · 查看反应性预测方案 ›','Next · See the reactivity test plan ›'),()=>reveal('probe'),'jump emphasis'));
  if(thisView && thisView!==active)jumps.append(action(bilingual('在图中查看此节点 ›','Locate on map ›'),()=>reveal(thisView,node.id),'jump emphasis'));
  if(node.id==='window')jumps.append(action(bilingual('查看 Lennart 的初步发现 ›','Explore Lennart’s preliminary findings ›'),()=>reveal('lennart'),'jump emphasis'));
  if(node.id!=='root')for(const id of node.related){
    const target=atlas.get(id);
    const targetView=graph.edges.find(e=>e.to_id===id).view;
    const other=targetView!==active;
    const heading=graph.views.find(v=>v.id===targetView).nav;
    const landing=['l-start','focus','ferritin','f-struct'].includes(id);
    const prefix=other && targetView==='lennart'?'Lennart · ':'';
    const text=other && landing ? bilingual(heading+' ›',english.views[targetView].nav+' ›') :
      bilingual(prefix+target.title+' ›',prefix+english.nodes[id].title+' ›');
    if(node.id==='window'&&targetView==='lennart')continue;
    jumps.append(action(text,()=>{
      if(other)reveal(targetView,landing?null:id);
      else showStudy(target);
    }));
  }
  if(jumps.children.length)host.append(jumps);
  if(node.refs.length && (node.kind==='step'||node.id==='l-alt'||node.id==='l-start'||node.id==='window')){
    host.append(textElement('h3','reported-explanation',compact('相关文献 · 独立研究','Related independent studies')));
  }
  for(const id of node.refs)paperDetails(host,id);
}
function paperSheet(id,last){
  const p=graph.papers[id];
  const area=openSheet(compact('文献索引','Paper index'),p.preprint?bilingual('预印本','Preprint'):bilingual('期刊论文','Journal article'),()=>paperSheet(id,last));
  area.append(action(bilingual('‹ 返回文献索引','‹ Back to papers'),()=>sources(last)));
  paperDetails(area,id);
  const topics=graph.nodes.filter(n=>n.refs.includes(id) || n.index_refs?.includes(id));
  const links=textElement('div','jumps','');
  for(const node of topics)links.append(action(bilingual(node.title+' ›',english.nodes[node.id].title+' ›'),()=>showStudy(node)));
  area.append(links);
}
function sources(saved={}) {
  const entries=Object.entries(graph.papers).sort(([,a],[,b])=>b.date.localeCompare(a.date));
  const search=document.createElement('input');
  let chosen=saved.filter||'all';
  const snapshot=()=>({filter:chosen,q:search.value,scroll:studyDialog.scrollTop});
  const heading=compact('文献索引','Paper index')+' · '+graph.updated.replaceAll('-','.');
  const host=openSheet(heading,bilingual('近期研究与基础文献','Recent and foundational studies'),()=>sources(snapshot()));
  search.type='search';
  search.placeholder=language==='dual'?'搜索作者、模型或问题 / Search in either language':compact('搜论文、作者、模型或研究问题','Search papers, authors, models or questions');
  search.setAttribute('aria-label',compact('搜索文献','Search papers'));
  search.value=saved.q||'';
  const filters=textElement('div','filters','');
  const summary=textElement('small','paper-count','');
  summary.setAttribute('aria-live','polite');
  const list=textElement('div','source-list','');
  const isNew=p=>p.date.startsWith('2026');
  const story=graph.views.find(v=>v.id==='lennart');
  const linked=new Set(story.order.filter(id=>id!=='root').flatMap(id=>atlas.get(id).refs.map(key=>graph.papers[key])));
  const criteria={all:[compact('全部','All'),()=>true],year:['2026',isNew],published:[language==='dual'?'2026 期刊 / Journals':compact('2026 期刊','2026 journals'),p=>isNew(p)&&!p.preprint],pre:[compact('预印本','Preprints'),p=>p.preprint],linked:[language==='dual'?'Lennart':compact('Lennart 专题','Lennart’s work'),p=>linked.has(p)]};
  const normalize=t=>t.normalize('NFKC').toLowerCase().replace(/[’′]/g,"'").replace(/[‐‑–—]/g,'-');
  function render(){
    for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.tab===chosen));
    const words=normalize(search.value).trim().split(/\s+/).filter(Boolean);
    list.replaceChildren();
    for (const [id,p] of entries){
      if(!criteria[chosen][1](p))continue;
      const en=english.papers[id];
      const terms=normalize([...Object.values(p),...Object.values(en)].join(' '));
      if(!words.every(w=>terms.includes(w)))continue;
      const section=textElement('section','index-row','');
      section.append(action(bilingual(p.label,en.label),()=>paperSheet(id,snapshot()),'paper-select'),sourceLink(id));
      list.append(section);
    }
    const count=list.children.length;
    put(summary,bilingual('显示 '+count+' / '+entries.length+' 篇，按上线或收录日期排列。','Showing '+count+' of '+entries.length+' studies, ordered by release or indexing date.'));
    if(!count)list.append(textElement('p','reason',bilingual('没有匹配项，可切换到全部或缩短搜索词。','No matches. Try All or a shorter search.')));
  }
  for(const [key,[name,test]] of Object.entries(criteria)){
    const btn=action(name+' '+entries.filter(([,p])=>test(p)).length,()=>{chosen=key;render()},'filter');
    btn.dataset.tab=key;
    filters.append(btn);
  }
  host.append(search,filters,summary,list);
  search.addEventListener('input',render);
  render();
  if(saved.scroll)studyDialog.scrollTop=saved.scroll;
}

function reveal(viewId,id) {
  if(studyDialog.open) studyDialog.close();
  selectView(viewId);
  if(!id||!cards.has(id))return;
  const el=cards.get(id);
  el.classList.add('located');
  el.querySelector('button').focus({preventScroll:true});
  setTimeout(()=>el.classList.remove('located'),4200);
  showStudy(atlas.get(id));
}

// Compact titles name the same node. Its full title, summary and evidence are in showStudy.
const compactTitles={
  'l-pair':['模型用到配对了吗？','Does pairing matter?'],
  'l-interpret':['读出与实际利用','Reading vs. using'],
  'l-end':['茎末端为何不同？','Why do stem ends differ?'],
  'l-near':['近邻结构的影响','Local structure'],
  'l-signal':['远处序列有影响吗？','Do distant bases matter?'],
  'l-map':['验证远距离依赖','Testing long-range effects'],
  'l-match':['同一位点，哪段变化更大？','Which change is larger?'],
  'l-pad':['填充也影响预测','Padding effects'],
  'l-alt':['假说 · 更换配对伙伴','Hypothesis · Re-pairing'],
  'l-types':['改变方式有影响吗？','Does the change type matter?'],
  'l-rescue':['用独立证据检验配对','Testing base pairs'],
  'l-test':['预测 · 规律能推广到新 RNA 吗？','Prediction · Will it generalize?'],
  'f-struct':['学习配对关系','Base pairing'],
  'f-junction':['配对相同，读数不同','Same pair, new reading'],
  'f-gill':['远端调节表达','Distant effects'],
  'f-knot':['配对成功了吗？','Did pairs form?'],
  'f-loop':['结构何时出现？','When do folds form?'],
  'f-merge':['从平均读数推断多种构象','Multiple folds'],
  'f-thurm':['从折叠到结合','Folding to binding'],
  'f-agent':['催化活性验证','Catalytic test'],
  'f-viz':['改变读出方法','Decoding'],
  'f-nucleo':['用读数约束三维折叠','Probing 3D folds'],
  'f-pause':['折叠过程与识别','Folding history'],
  'f-rfd':['验证新折叠','Testing folds'],
  'f-read':['模型用到配对了吗？','Does it use pairing?'],
  'f-state':['失去配对后呢？','Pair loss'],
  'f-impact':['哪些变化影响功能？','Which shifts matter?'],
  'f-screen':['能推广吗？','Does it generalize?']
};
// The shared root carries the same goal on every page. Its right side explains
// how the current view relates to that goal, including in prints and deep links.
function viewSummary() {
  const en=english.views[active];
  const line=(key,cls)=>textElement('span',cls,bilingual(page[key],en[key]));
  const summary=document.createElement('div');
  summary.className='node-body view-summary';
  if(active==='main'){
    const targets=document.createElement('span');
    targets.className='view-targets';
    for(const [id,zh,en] of [
      ['probe','反应性预测 · 化学探针读数','Reactivity · Probe readings'],
      ['iron','铁蛋白案例 · 蛋白质产量','Ferritin · Protein output']
    ]){
      const target=textElement('a','view-target',bilingual(zh,en));
      target.href='#'+id;
      target.dataset.topic=id;
      target.addEventListener('click',event=>{
        if(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;
        event.preventDefault();
        reveal(id);
        $('modes').querySelector('[data-id='+id+']').focus({preventScroll:true});
      });
      targets.append(target);
    }
    summary.append(line('summary','view-intro'),line('brief','view-brief'),targets);
  } else {
    summary.append(line('tag','view-tag'),line('summary','view-intro'),line('brief','view-brief'));
  }
  return summary;
}

function renderNode(node){
  const en=english.nodes[node.id];
  const card=textElement('article','graph-node '+node.kind+' '+node.tone,'');
  card.id='node-'+node.id;
  card.dataset.node=node.id;
  if(node.k){
    let key=bilingual(node.k,en.k);
    if(['front','compare'].includes(node.kind))key=citation(node.k,en.k);
    else if(language==='dual'){
      const suffix=en.k.replace(/^\d{2} · /,'').replace(/^Lennart · /,'');
      if(['root','branch'].includes(node.kind))key=bilingual(node.k,suffix);
      else if(node.kind==='takeaway')key='Lennart · '+node.k.split(' · ').at(-1)+' / '+suffix;
      else if(node.kind==='aim')key=bilingual('Lennart · 用 AI 发现 RNA 规律','Finding RNA patterns with AI');
      else if(node.kind==='goal')key='下一项预测 / Proposed test';
      else if(node.kind==='aside')key='子集分析 · 假说 / Subset analysis';
      else key=node.k+' / '+suffix;
    }
    if(active==='lennart' && node.kind==='step'){
      const num=node.k.slice(0,2), zh=node.k.split(' · ').at(-1), name=en.k.split(' · ').at(-1);
      key=num+'　'+compact(zh,name);
    }
    if(node.id==='l-alt')key=compact('04 的假说','Hypothesis for 04');
    if(node.id==='l-test')key=compact('05 的预测','Prediction for 05');
    if(active==='main'&&node.kind==='branch')key=bilingual(node.k.replace(/^\d+\s+/,'') ,en.k.replace(/^\d+ · /,''));
    card.append(textElement('p','node-k',key));
  }
  const title=textElement('h2','node-title',bilingual(node.title,en.title));
  const breaks = {
    root:['理解并调控','RNA 的功能'],focus:['同一个 A，','为什么反应性会变？'],
    ferritin:['缺铁时，为什么','少合成铁蛋白？'],
    challenge:['模型能预见','调控失效吗？']
  };
  if(language!=='en' && (language==='zh'||node.id!=='root') && (breaks[node.id]?.join('')===node.title || breaks[node.id]?.join(' ')===node.title)) {
    const zhPart=language==='dual' ? title.querySelector('.copy-zh') : title;
    zhPart.replaceChildren(...breaks[node.id].map(part=>textElement('span','phrase',part)));
  }
  card.append(title);
  if(compactTitles[node.id])card.append(textElement('span','mobile-title',bilingual(...compactTitles[node.id])));
  if(node.kind==='study'){
    const compactTasks={
      variant:['碱基变异','Variants','Pythia'],
      window:['序列背景','Sequence context','Lennart'],
      context:['跨环境','Contexts','Wang et al.'],
      knot:['目标折叠','Target fold','RFDpoly'],
      ribozyme:['催化功能','Catalysis','RhoAgent']
    };
    const [zh,eng,paper]=compactTasks[node.id];
    card.append(textElement('span','task-short',bilingual(zh,eng)));
    card.append(textElement('span','task-byline',paper));
  }
  if(node.kind==='front'||node.kind==='compare'){
    const shortKey=en.k.split(' · ')[0].replace(/ et al\.$/,'');
    card.append(textElement('span','paper-key',shortKey));
  }
  if(node.kind==='takeaway')card.append(textElement('span','paper-key','Lennart'));
  if(node.kind==='step')card.append(textElement('span','step-order',node.k.slice(0,2)));
  const onStory=active==='lennart';
  if(node.kind==='root')card.append(viewSummary());
  else if(node.kind!=='study'){
    const body=language==='dual' && node.brief ? bilingual(node.brief,en.brief) : bilingual(node.body,en.body);
    card.append(textElement('p','node-body',body));
  }
  if(node.kind==='takeaway')card.append(textElement('div','lens-link',compact('查看研究联系','Explore link')+' ›'));
  const button=action('',event=>{
    if(event.detail===0 || !suppressStudyClick)showStudy(node);
  },'study-trigger');
  button.setAttribute('aria-label',compact(node.title+'，'+(node.kind==='study'?node.hint+'，查看实验':'查看详情'),en.title+', '+(node.kind==='study'?en.hint+', view study':'view details')));
  button.setAttribute('aria-haspopup','dialog');
  if(node.kind==='study'||(node.kind==='root'&&!onStory&&active!=='recent')) {
    const hint=node.id==='window'?bilingual('Lennart 的切入点',language==='dual'?'Starting point':'Lennart starts here'):language==='dual' && node.id==='variant' ? bilingual('Pythia · 2026','预印本 / Preprint') : node.kind==='study' && node.id!=='window'?citation(node.hint,en.hint):bilingual(node.hint,en.hint);
    button.append(textElement('span','study-citation',hint));
  }
  if(!(node.kind==='root' && (onStory||active==='recent')))button.append(textElement('span','chevron','›'));
  card.append(button);
  world.append(card);
  cards.set(node.id,card);
}
async function loadGraph() {
  const embedded=$('atlas-data');
  if(embedded)return [JSON.parse(embedded.textContent),JSON.parse($('atlas-en').textContent)];
  const [graphFile,locale]=await Promise.all(['./data.json','./en.json'].map(async file=>{
    const response=await fetch(file);
    if(!response.ok)throw new Error('Failed to load '+file);
    return response.json();
  }));
  return [graphFile.focus_graph,locale];
}

let observer;
function selectView(viewId) {
  finishMove();
  observer.disconnect();
  active=viewId;
  page=graph.views.find(s=>s.id===viewId);
  const note=bilingual(page.note,english.views[page.id].note);
  put(document.querySelector('.gesture-hint'),note);
  if(location.hash!=='#'+viewId && (viewId!=='main'||location.hash)){
    try{window.history.replaceState(null,'','#'+viewId);}catch{}
  }
  viewport.dataset.view=viewId;
  for(const el of $('modes').querySelectorAll('.mode')) el.setAttribute('aria-pressed',String(el.dataset.id===viewId));
  document.title=compact(page.nav,english.views[viewId].nav)+' · '+compact('RNA 与 AI 研究图谱','RNA & AI Research Atlas');
  for(const c of cards.values()) c.remove();
  for(const group of [cards,base,curves,pointers]) group.clear();
  links.length=0;
  $('edge-hits').replaceChildren();
  $('links').replaceChildren();
  $('tips').replaceChildren();
  const edges=graph.edges.filter(e=>e.view===active);
  children=new Map(graph.nodes.map(n=>[n.id,[]]));
  incoming=new Map(graph.nodes.map(n=>[n.id,[]]));
  for(const edge of edges){
    children.get(edge.from_id).push(edge.to_id);
    incoming.get(edge.to_id).push(edge.from_id);
  }
  shared=new Set([...incoming.keys()].filter(id=>incoming.get(id).length>1));
  ordered=[];
  function visit(id) {
    ordered.push(id);
    children.get(id).filter(c=>!shared.has(c)).forEach(visit);
  }
  visit('root');
  for(const id of shared) visit(id);
  if(page.order) ordered=page.order.slice();
  for(const id of ordered) renderNode(atlas.get(id));
  for(const edge of edges) {
    const path = document.createElementNS(svgNS, 'path');
    const curveId = 'curve:' + edge.id;
    path.dataset.curve = curveId;
    path.dataset.edge = edge.id;
    path.dataset.from = edge.from_id;
    path.dataset.to = edge.to_id;
    const title = document.createElementNS(svgNS, 'title');
    const en=english.edges[edge.relation];
    title.textContent=compact([atlas.get(edge.from_id).title,edge.relation,atlas.get(edge.to_id).title].join(' · '),[english.nodes[edge.from_id].title,en,english.nodes[edge.to_id].title].join(' · '));
    path.setAttribute('aria-label', title.textContent);
    path.append(title);
    $('links').append(path);
    const hit = document.createElementNS(svgNS, 'path');
    hit.classList.add('edge-hit');
    hit.dataset.edge = edge.id;
    hit.dataset.curve = curveId;
    hit.setAttribute('tabindex', '0');
    hit.setAttribute('aria-label', title.textContent+' · '+compact('可拖动调整弧度','Drag to bend this link'));
    hit.setAttribute('aria-keyshortcuts', 'Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown');
    $('edge-hits').append(hit);
    curves.set(curveId, hit);
    const label=document.createElementNS(svgNS,'text');
    label.setAttribute('text-anchor','middle');
    if(language==='dual'){
      for(const [code,text] of [['zh-CN',edge.relation],['en',en]]){
        const line=document.createElementNS(svgNS,'tspan');
        line.textContent=text;
        line.setAttribute('lang',code);
        line.setAttribute('x','0');
        if(code==='en')line.setAttribute('dy','22');
        label.append(line);
      }
    }else label.textContent=bilingual(edge.relation,en);
    $('links').append(label);
    const tone=atlas.get(shared.has(edge.to_id)?edge.from_id:edge.to_id).tone;
    path.classList.add(tone);
    label.classList.add(tone);
    if(atlas.get(edge.to_id).kind==='study')label.classList.add('leaf-relation');
    links.push({edge,path,hit,label,tip:arrow(tone)});
  }
  currentMode='';
  layout();
  observer.observe(viewport);
  $('status').hidden=true;
  viewport.scrollLeft=viewport.scrollTop=0;
}

async function init(){
  [graph,english]=await loadGraph();
  atlas=new Map(graph.nodes.map(n=>[n.id,n]));
  observer=new ResizeObserver(requestLayout);
  for(const section of graph.views){
    const btn=action(section.label,()=>selectView(section.id),'mode');
    btn.dataset.id=section.id;
    $('research-'+section.group).append(btn);
  }
  setupPicker($('language'));
  setupPicker($('sheet-language'));
  setChrome();
  const hashView=()=>graph.views.find(s=>s.id===location.hash.slice(1))?.id||'main';
  selectView(hashView());
  window.addEventListener('hashchange',()=>reveal(hashView()));
  document.fonts.ready.then(requestLayout);
}

$('sources').addEventListener('click',()=>sources());
$('fit-view').addEventListener('click', fit);
$('home-link').addEventListener('click', () => selectView('main'));
$('undo-move').addEventListener('click', undoMove);
$('reset-layout').addEventListener('click', resetLayout);
$('zoom-in').addEventListener('click', () => zoom(1.2));
$('zoom-out').addEventListener('click', () => zoom(1 / 1.2));
$('close-study').addEventListener('click', () => studyDialog.close());
studyDialog.addEventListener('click', event => {
  if (event.target === studyDialog) studyDialog.close();
});

function point(event) {
  const bounds = viewport.getBoundingClientRect();
  return {x: event.clientX - bounds.left, y: event.clientY - bounds.top};
}

viewport.addEventListener('wheel', event => {
  event.preventDefault();
  const cursor = point(event);
  const factor = Math.exp(-Math.max(-200, Math.min(200, event.deltaY)) * 0.002);
  zoom(factor, cursor.x, cursor.y);
}, {passive: false});

viewport.addEventListener('pointerdown', event => {
  if (event.button !== 0 || pointers.size >= 2 || event.target.closest('.view-target')) return;
  const start = point(event);
  const card = event.target.closest('[data-node]');
  const curveId = event.target.closest('[data-curve]')?.dataset.curve;
  const studyButton = card?.querySelector('.study-trigger');
  // Keep a study tap on its button until the browser dispatches its native click.
  (studyButton || viewport).setPointerCapture(event.pointerId);
  suppressStudyClick = pointers.size > 0;
  pointers.set(event.pointerId, start);
  if (pointers.size === 1 && (card || curveId) && !(portrait.matches && event.pointerType==='touch')) {
    const id = card ? card.dataset.node : curveId;
    const element = card || curves.get(curveId);
    const influence = card ? 1 : curveDragInfluence(element.getAttribute('d'), {
      x: (start.x - view.x) / view.scale, y: (start.y - view.y) / view.scale
    }, element.dataset.port);
    drag = {id, element, influence, before: offset(id), start, moved: false};
    (studyButton || element).focus({preventScroll: true});
  } else {
    finishMove();
    viewport.classList.add('panning');
  }
});

viewport.addEventListener('pointermove', event => {
  const previous = pointers.get(event.pointerId);
  if (!previous) return;
  const next = point(event);
  pointers.delete(event.pointerId);
  const other = pointers.values().next().value;
  pointers.set(event.pointerId, next);
  if (drag) {
    const dx = next.x - drag.start.x, dy = next.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    suppressStudyClick = true;
    fitted = false;
    drag.element.classList.add('dragging');
    const scale = view.scale * drag.influence;
    move(drag.id, {x: drag.before.x + dx / scale, y: drag.before.y + dy / scale});
  } else if (other) {
    suppressStudyClick = true;
    const previousDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
    if (previousDistance < 1) return;
    const distance = Math.hypot(next.x - other.x, next.y - other.y);
    const scaled = zoomAt(view, distance / previousDistance, (other.x + previous.x) / 2, (other.y + previous.y) / 2);
    fitted = false;
    applyView({...scaled, x: scaled.x + (next.x - previous.x) / 2, y: scaled.y + (next.y - previous.y) / 2});
  } else {
    if(Math.hypot(next.x-previous.x,next.y-previous.y)>1) suppressStudyClick=true;
    fitted = false;
    applyView({...view, x: view.x + next.x - previous.x, y: view.y + next.y - previous.y});
  }
});

function endPointer(event) {
  if (!pointers.delete(event.pointerId)) return;
  finishMove();
  viewport.classList.toggle('panning', pointers.size > 0);
}
viewport.addEventListener('pointerup', endPointer);
viewport.addEventListener('pointercancel', endPointer);
viewport.addEventListener('lostpointercapture', endPointer);

viewport.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.target.closest('.view-target')) return;
  const step = {ArrowLeft: [-25, 0], ArrowRight: [25, 0], ArrowUp: [0, -25], ArrowDown: [0, 25]}[event.key];
  const id = event.target.closest('[data-node]')?.dataset.node || event.target.closest('[data-curve]')?.dataset.curve;
  if (step && event.altKey && id) {
    const before = offset(id);
    history.push({id, before});
    move(id, {x: before.x + step[0], y: before.y + step[1]});
    fitted = false;
    persist();
  } else if (step && !event.altKey) {
    fitted = false;
    applyView({...view, x: view.x - step[0], y: view.y - step[1]});
  } else if (event.key === '+' || event.key === '=') zoom(1.2);
  else if (event.key === '-') zoom(1 / 1.2);
  else if (event.key === 'Home' || event.key === '0') fit();
  else return;
  event.preventDefault();
});

init().catch(error => { console.error(error); $('status').textContent = '无法读取图谱数据，请检查离线文件。 / Unable to load the atlas. Check the offline file.'; });
