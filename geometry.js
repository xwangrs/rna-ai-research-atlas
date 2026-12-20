// Geometry is expressed in world coordinates; view.x/y are screen translations.
export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

function boxOf(box = {}) {
  const x = finite(box.x), y = finite(box.y);
  const width = finite(box.width), height = finite(box.height);
  return {
    x: Math.min(x, x + width), y: Math.min(y, y + height),
    width: Math.abs(width), height: Math.abs(height),
  };
}

export function boundsOf(boxes) {
  if (!boxes.length) return { x: 0, y: 0, width: 0, height: 0 };
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const input of boxes) {
    const b = boxOf(input);
    left = Math.min(left, b.x); top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.width);
    bottom = Math.max(bottom, b.y + b.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function fitView(bounds, width, height, padding = 70) {
  const b = boxOf(bounds);
  width = Math.max(0, finite(width)); height = Math.max(0, finite(height));
  padding = Math.max(0, finite(padding));
  const sx = b.width ? Math.max(0, width - 2 * padding) / b.width : Infinity;
  const sy = b.height ? Math.max(0, height - 2 * padding) / b.height : Infinity;
  const scale = clamp(Math.min(sx, sy), 0.16, 2);
  // At the minimum scale, extremely large graphs may exceed the viewport.
  return {
    x: width / 2 - (b.x + b.width / 2) * scale,
    y: height / 2 - (b.y + b.height / 2) * scale,
    scale,
  };
}

export function zoomAt(view, factor, px, py) {
  const oldScale = view.scale > 0 && Number.isFinite(view.scale) ? view.scale : 1;
  const scale = clamp(oldScale * finite(factor, 1), 0.16, 2.5);
  const x = finite(view.x), y = finite(view.y);
  return {
    x: px - (px - x) * scale / oldScale,
    y: py - (py - y) * scale / oldScale,
    scale,
  };
}

const point = (x, y) => `${x},${y}`;
const cubic = (x1, y1, x2, y2, x, y) =>
  ` C ${point(x1, y1)} ${point(x2, y2)} ${point(x, y)}`;

// All graph routes are an absolute move followed by one or more cubic segments.
function cubicPoints(path) {
  const values = path.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
  const points = [];
  for (let i = 0; i < values.length; i += 2) {
    points.push({x: Number(values[i]), y: Number(values[i + 1])});
  }
  return points;
}

// Splitting a single cubic at its midpoint leaves room for a movable middle
// while the first and last handles stay perpendicular to the card borders.
function bendPoints(path,port) {
  const pts = cubicPoints(path);
  const left = port==='start'||port==='both' ? 3 : 0;
  const right = port==='end'||port==='both' ? 3 : 0;
  if (pts.length - left - right === 4) {
    const half = (a,b) => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
    const [a,b,c,d] = pts.slice(left,left+4);
    const p=half(a,b), q=half(b,c), r=half(c,d);
    const l=half(p,q), u=half(q,r);
    pts.splice(left+1,2,p,l,half(l,u),u,r);
  }
  for (let i=0; i<pts.length; i++) {
    pts[i].weight = i>left+1 && i<pts.length-right-2 ? 1 : 0;
  }
  return pts;
}

export function bendCurve(path, delta, port='') {
  if (delta.x === 0 && delta.y === 0) return path;
  const points = bendPoints(path,port);
  const first=points[0], last=points[points.length-1];
  const movable=points.filter(p=>p.weight);
  let {x,y}=delta;
  // Limit travel along the line to keep a bend out of its own endpoint cards.
  // For curved branches, leave the common stem and the label's flat run intact.
  if(port==='both' && points.length===16) {
    // The horizontal run of a layered branch can slide between its two
    // turns. Leave room for the arrow and the caption on the final leg.
    const a=points[3], b=points[12];
    const available=Math.abs(b.y-a.y);
    const bend=Math.min(7,available*.25);
    y=clamp(y,-bend,bend);
    const width=Math.min(18,Math.abs(a.x-b.x)*.09);
    x=clamp(x,-width,width);
  } else if (port==='both' || Math.abs(first.y-last.y)<.5) {
    const a=port==='both'?points[3]:first, b=port==='both'?points[points.length-4]:last;
    const left=Math.min(a.x,b.x), right=Math.max(a.x,b.x);
    x=clamp(x,left-Math.min(...movable.map(p=>p.x)),right-Math.max(...movable.map(p=>p.x)));
  } else if (Math.abs(first.x-last.x)<.5) {
    const top=Math.min(first.y,last.y), bottom=Math.max(first.y,last.y);
    y=clamp(y,top-Math.min(...movable.map(p=>p.y)),bottom-Math.max(...movable.map(p=>p.y)));
  }
  for (const p of movable) {p.x+=x; p.y+=y;}
  let result = `M ${point(points[0].x, points[0].y)}`;
  for (let i = 1; i < points.length; i += 3) {
    const [first, second, end] = points.slice(i, i + 3);
    result += cubic(first.x, first.y, second.x, second.y, end.x, end.y);
  }
  return result;
}

export function curveDragInfluence(path, pointer, port='') {
  const points = bendPoints(path,port);
  const samples = 48;
  let nearestDistance = Infinity;
  let influence = 1;
  for (let i = 0; i < points.length - 1; i += 3) {
    const [a, b, c, d] = points.slice(i, i + 4);
    let previous = a;
    for (let step = 1; step <= samples; step++) {
      const t = step / samples, u = 1 - t;
      const w0 = u ** 3, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t ** 3;
      const x = w0 * a.x + w1 * b.x + w2 * c.x + w3 * d.x;
      const y = w0 * a.y + w1 * b.y + w2 * c.y + w3 * d.y;
      const dx = x - previous.x, dy = y - previous.y;
      const lengthSquared = dx * dx + dy * dy;
      const progress = lengthSquared ? clamp(((pointer.x - previous.x) * dx
        + (pointer.y - previous.y) * dy) / lengthSquared, 0, 1) : 0;
      const distance = (previous.x + progress * dx - pointer.x) ** 2
        + (previous.y + progress * dy - pointer.y) ** 2;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        const at = (step - 1 + progress) / samples;
        const rest=1-at;
        influence = rest**3*a.weight + 3*at*rest*rest*b.weight
          + 3*at*at*rest*c.weight + at**3*d.weight;
      }
      previous = {x, y};
    }
  }
  return Math.max(0.4, influence);
}

// A rounded detour stays outside both boxes when they are separated along
// the chosen axis. No route can avoid both interiors if one contains the other.
function feedbackPath(a, b, horizontal) {
  if (horizontal) {
    const sx = a.x + a.width / 2, tx = b.x + b.width / 2;
    const sy = a.y, ty = b.y, direction = tx >= sx ? 1 : -1;
    const lift = Math.max(55, Math.min(150, Math.abs(tx - sx) * 0.18));
    const y = Math.min(sy, ty) - lift;
    const r = Math.min(22, Math.abs(tx - sx) / 4, lift / 2);
    const path = `M ${point(sx, sy)}`
      + cubic(sx, sy, sx, y + r, sx, y + r)
      + cubic(sx, y, sx, y, sx + direction * r, y)
      + cubic(sx + direction * r, y, tx - direction * r, y, tx - direction * r, y)
      + cubic(tx, y, tx, y, tx, y + r)
      + cubic(tx, y + r, tx, ty, tx, ty);
    return { path, x: (sx + tx) / 2, y };
  }
  const sx = a.x + a.width, tx = b.x + b.width;
  const sy = a.y + a.height / 2, ty = b.y + b.height / 2;
  const direction = ty >= sy ? 1 : -1;
  const lift = Math.max(55, Math.min(150, Math.abs(ty - sy) * 0.18));
  const x = Math.max(sx, tx) + lift;
  const r = Math.min(22, Math.abs(ty - sy) / 4, lift / 2);
  const path = `M ${point(sx, sy)}`
    + cubic(sx, sy, x - r, sy, x - r, sy)
    + cubic(x, sy, x, sy, x, sy + direction * r)
    + cubic(x, sy + direction * r, x, ty - direction * r, x, ty - direction * r)
    + cubic(x, ty, x, ty, x - r, ty)
    + cubic(x - r, ty, tx, ty, tx, ty);
  return { path, x, y: (sy + ty) / 2 };
}

export function edgeGeometry(a, b, { feedback = false, self = false } = {}) {
  a = boxOf(a); b = boxOf(b);
  if (self) {
    const right = a.x + a.width, top = a.y;
    const sy = top + Math.min(22, a.height * 0.3);
    const ex = right - Math.min(25, a.width * 0.25);
    const outside = right + 42, above = top - 42;
    return {
      path: `M ${point(right, sy)}`
        + cubic(outside, sy, outside, above, outside, above)
        + cubic(outside, above, ex, above, ex, above)
        + cubic(ex, above, ex, top, ex, top),
      x: right + 24, y: above,
    };
  }
  const acx = a.x + a.width / 2, acy = a.y + a.height / 2;
  const bcx = b.x + b.width / 2, bcy = b.y + b.height / 2;
  const dx = bcx - acx, dy = bcy - acy;
  const separatedX = a.x + a.width <= b.x || b.x + b.width <= a.x;
  const separatedY = a.y + a.height <= b.y || b.y + b.height <= a.y;
  const horizontal = separatedX && (!separatedY || Math.abs(dx) >= Math.abs(dy))
    || (!separatedX && !separatedY && Math.abs(dx) >= Math.abs(dy));
  if (feedback) return feedbackPath(a, b, horizontal);

  let sx, sy, tx, ty, c1x, c1y, c2x, c2y;
  if (horizontal) {
    const sign = dx >= 0 ? 1 : -1;
    sx = sign > 0 ? a.x + a.width : a.x; sy = acy;
    tx = sign > 0 ? b.x : b.x + b.width; ty = bcy;
    const distance = Math.max(0, (tx - sx) * sign) / 2;
    c1x = sx + sign * distance; c1y = sy;
    c2x = tx - sign * distance; c2y = ty;
  } else {
    const sign = dy >= 0 ? 1 : -1;
    sx = acx; sy = sign > 0 ? a.y + a.height : a.y;
    tx = bcx; ty = sign > 0 ? b.y : b.y + b.height;
    const distance = Math.max(0, (ty - sy) * sign) / 2;
    c1x = sx; c1y = sy + sign * distance;
    c2x = tx; c2y = ty - sign * distance;
  }
  return {
    path: `M ${point(sx, sy)}` + cubic(c1x, c1y, c2x, c2y, tx, ty),
    x: (sx + 3 * c1x + 3 * c2x + tx) / 8,
    y: (sy + 3 * c1y + 3 * c2y + ty) / 8,
  };
}

// All connectors end perpendicular to the card. Keep a short horizontal run
// for the two translations, so no curve has to pass through a label.
const middleY = b => b.y + b.height / 2;
const middleX = b => b.x + b.width / 2;
const startAt = (x,y) => 'M ' + point(x,y);
const straight = (x,y,u,v) => cubic(x+(u-x)/3,y+(v-y)/3,x+2*(u-x)/3,y+2*(v-y)/3,u,v);

function horizontalLink(a,b,{fork,join,ordinal,count,labelWidth}) {
  const dir = middleX(b)>middleX(a) ? 1 : -1;
  const start = dir>0 ? a.x+a.width : a.x;
  const target = dir>0 ? b.x : b.x+b.width;
  const gap = Math.abs(target-start);
  const end = target-dir*Math.min(4,gap/5);
  const sy = middleY(a), ty = middleY(b);
  if (!fork && !join && Math.abs(sy-ty)<Math.min(a.height,b.height)*.4) {
    const y=(sy+ty)/2;
    return {path:startAt(start,y)+straight(start,y,end,y),x:(start+target)/2,y,clearance:gap};
  }
  // A join is the same shape as a fork, traversed in reverse.
  const from = join ? end : start, to = join ? start : end;
  const y = join ? ty : sy, v = join ? sy : ty;
  const s = join ? -dir : dir, width = Math.abs(to-from);
  const span = clamp(width-Math.max(labelWidth+18,78),width*.24,width*.62);
  const corner = from+s*span;
  const hub = from+s*Math.min(join ? 20 : 14,span*.36);
  const level = Math.abs(v-y)<=(fork||join ? .5 : 8);
  const x = level && !(fork||join) ? (start+target)/2 : (corner+to)/2;
  const junction = fork||join ? {x:hub,y,from} : null;
  if (level) {
    const line=junction
      ? straight(start,v,hub,v)+straight(hub,v,end,v)
      : straight(start,v,end,v);
    return {path:startAt(start,v)+line,x,y:v,junction};
  }

  // Split tall bends in two so both shoulders stay round, even several rows apart.
  const rise = v-y, dx = corner-hub;
  const inner = count===4 && (ordinal===1||ordinal===2);
  const outer = count===4 && !inner;
  const mx = hub + dx * (outer ? .35 : inner ? .64 : .48), my = y + rise/2;
  const tx = dx * .085, tyScale = rise * .29;
  const a1 = hub + (mx-hub)*.66;
  const b1 = y + (fork||join ? rise*(outer ? .10 : inner ? .008 : .038) : 0);
  const a2 = corner + (mx-corner)*.70;
  const path = join
    ? startAt(to,v)+straight(to,v,corner,v)+cubic(a2,v,mx+tx,my+tyScale,mx,my)
      +cubic(mx-tx,my-tyScale,a1,b1,hub,y)+straight(hub,y,from,y)
    : startAt(from,y)+straight(from,y,hub,y)+cubic(a1,b1,mx-tx,my-tyScale,mx,my)
      +cubic(mx+tx,my+tyScale,a2,v,corner,v)+straight(corner,v,to,v);
  return {path,x,y:v,junction,shoulders:true};
}

function stackLink(a,b) {
  const dir = middleY(b)>middleY(a) ? 1 : -1;
  const start=dir===1 ? a.y+a.height : a.y;
  const dest=dir===1 ? b.y : b.y+b.height;
  const end=dest-dir*Math.min(4,Math.abs(dest-start)/5);
  const x=middleX(a), u=middleX(b), mid=(start+end)/2;
  return {path:startAt(x,start)+cubic(x,mid,u,mid,u,end),x:(x+u)/2,y:(start+dest)/2,vertical:true,clearance:Math.abs(dest-start)};
}

export function mapConnector(a,b,options) {
  if (a.x+a.width < b.x || b.x+b.width < a.x) return horizontalLink(a,b,options);
  if (a.y+a.height < b.y || b.y+b.height < a.y) return stackLink(a,b);
  return edgeGeometry(a,b);
}

// A broad layer can split down into several sibling cards or join their results.
// All arms meet at a single port and approach the next row vertically.
export function layerLink(a,b,{fork,join,count,ordinal,portX,span,align}) {
  if (!fork && !join && (align || Math.abs(middleX(a)-middleX(b))<44)) {
    const left=Math.max(a.x,b.x), right=Math.min(a.x+a.width,b.x+b.width);
    if(right-left>30){
      const u=(left+right)/2, dir=middleY(b)>middleY(a)?1:-1;
      const start=dir>0?a.y+a.height:a.y, target=dir>0?b.y:b.y+b.height;
      const mid=(start+target-dir*4)/2;
      return {path:startAt(u,start)+cubic(u,mid,u,mid,u,target-dir*4),
        x:u,y:(start+target)/2,vertical:true,clearance:Math.abs(target-start)};
    }
  }
  if (a.y+a.height>=b.y) {
    if (b.y+b.height<a.y) return stackLink(a,b);
    return edgeGeometry(a,b);
  }
  const start=a.y+a.height, end=b.y-Math.min(4,(b.y-start)*.15);
  const ax=join ? middleX(a) : (portX??middleX(a));
  const bx=join ? (portX??middleX(b)) : middleX(b);
  const gap=end-start;
  const from=join?end:start, to=join?start:end, sign=join?-1:1;
  const x=join?bx:ax, u=join?ax:bx;
  const room=Math.min(gap,Math.max(1,(span??(b.y-start))-4));
  const cy=(start+end)/2;
  const junction=(fork||join)?{x,y:from+sign*Math.min(join?14:8,room*.21),from,vertical:true}:null;
  if(!junction && Math.abs(ax-bx)<6) {
    const path=startAt(ax,start)+cubic(ax,cy,bx,cy,bx,end);
    return {path,x:(ax+bx)/2,y:cy,vertical:true,clearance:b.y-start};
  }
  const pivot=junction?.y??from+sign*6;
  const guide=to-sign*Math.min(join?15:12,gap*.26);
  if (Math.abs(x-u)<.5 || (portX!=null && Math.abs(x-u)<Math.min(25,(join?a:b).width*.18))) {
    return {path:startAt(x,start)+straight(x,start,x,pivot)+straight(x,pivot,x,end),
      x,y:guide,vertical:true,junction};
  }
  const outer=count===4&&(ordinal===0||ordinal===3);
  const dy=sign*(room-Math.abs(pivot-from))*(outer ? .23 : .37);
  const ledge=pivot+dy;
  const delta=u-x, s=Math.sign(delta);
  const r=Math.min(Math.abs(delta)*.36,Math.abs(to-ledge)*.54,32);
  const rootR=Math.min(40,Math.abs(delta)*.36);
  const points=[
    [x,from],
    [x,from+(pivot-from)/3],[x,pivot-(pivot-from)/3],[x,pivot],
    [x+s*rootR*.55,pivot+dy*.05],[x+s*rootR*.46,ledge],[x+s*rootR,ledge],
    [x+s*rootR+(delta-s*(rootR+r))/3,ledge],[u-s*r-(delta-s*(rootR+r))/3,ledge],[u-s*r,ledge],
    [u-s*r*.28,ledge],[u,ledge+sign*r*.32],[u,ledge+sign*r],
    [u,ledge+sign*r+(to-ledge-sign*r)/3],[u,to-(to-ledge-sign*r)/3],[u,to]
  ];
  if (join) points.reverse();
  let path=startAt(...points[0]);
  for(let i=1;i<points.length;i+=3)path+=cubic(...points[i],...points[i+1],...points[i+2]);
  return {path,x:u,y:guide,junction,vertical:true,shoulders:true};
}
