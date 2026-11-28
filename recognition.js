/* Read the four platform fronts in each row, then sample the team trim and hats
   in units of that row's tile spacing. Shared by screenshot import and live play. */
const BoardVision = (() => {
  const LIP=1, FLOOR=2, BLUE=4, ORANGE=8, PALE=16, HIDDEN=32;
  const RED=1, GOLD=2, WHALE=4, PINK=8, GREEN=16;

  function palette({width,height,data}) {
    const tiles=new Uint8Array(width*height), hats=new Uint8Array(tiles.length);
    for(let i=0;i<tiles.length;i++){
      const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
      const v=Math.max(r,g,b), d=v-Math.min(r,g,b), s=v?255*d/v:0;
      let h=!d?0:v===r?(g-b)/d:v===g?2+(b-r)/d:4+(r-g)/d;
      h=(h*30+180)%180;
      const pale=s<57 && v>178;
      const blue=h>=96 && h<=105 && s>165 && v>185;
      const orange=h>=6 && h<=19 && s>165 && v>180;
      const litFloor=h>=90 && h<=105 && s>=28 && v>210;
      // The painted trim is brighter and more saturated than the sea. The
      // broader floor mask is only used for finding horizontal edges.
      const bluePaint=blue && r<24 && s>198 && v>221 && g>124 && g<169;
      const orangePaint=orange && s>190 && v>216 && g>92 && g<134;
      tiles[i]=(h>=107 && h<=120 && s>150 && v>168?LIP:0) |
        (pale||blue||orange||litFloor?FLOOR:0) | (bluePaint?BLUE:0) | (orangePaint?ORANGE:0) | (pale?PALE:0);
      hats[i]=((h<8||h>166) && s>120 && v>85?RED:0) |
        (h>10 && h<38 && s>82 && v>128?GOLD:0) |
        (h>106 && h<130 && s>85 && v>85?WHALE:0) |
        (h>143 && h<173 && s>65 && v>135?PINK:0) |
        (h>39 && h<81 && s>75 && v>80?GREEN:0);
    }
    return {tiles,hats};
  }

  function rowEdges(tiles,w,h){
    const peaks=[], gap=Math.max(2,Math.round(w*.006)), run=Math.max(5,Math.round(w*.009));
    for(let y=gap;y<h;y++){
      const bands=[];let start=0, length=0, total=0;
      for(let x=0;x<=w;x++){
        if(x<w && (tiles[y*w+x]&LIP) && (tiles[(y-gap)*w+x]&FLOOR)){
          if(!length)start=x;
          length++;
        }else{
          if(length>=run){bands.push([start,x]);total+=length;}
          length=0;
        }
      }
      if(total>w*.07 && bands.length>=3 && bands.at(-1)[1]-bands[0][0]>w*.30)
        peaks.push({y,bands,total});
    }
    const selected=[];
    for(const p of peaks.sort((a,b)=>b.total-a.total)){
      if(selected.every(other=>Math.abs(p.y-other.y)>gap*2))selected.push(p);
      if(selected.length===24)break;
    }
    return selected;
  }

  function fitRow({y,bands,total},w,anchor){
    const line=new Uint8Array(w), sums=new Uint16Array(w+1);
    for(const [l,r] of bands)line.fill(1,l,r);
    for(let x=0;x<w;x++)sums[x+1]=sums[x]+line[x];
    const sum=(l,r)=>sums[Math.min(w,Math.max(0,Math.round(r)))]-sums[Math.min(w,Math.max(0,Math.round(l)))];
    let best=null;
    // Reward visible tile fronts and penalize hits in the water gaps.
    for(let pitch=Math.round(w*.075);pitch<w*.27;pitch+=2){
      // The four columns share a vanishing point. A character can cover most
      // of one lip and make a much narrower, displaced grid fit this row alone.
      const dy=anchor ? y-anchor.y : 0;
      const expected=anchor ? anchor.pitch+.16*dy : pitch;
      if(anchor && Math.abs(pitch-expected)>.05*anchor.pitch+.09*Math.abs(dy))continue;
      const radius=.38*pitch;
      for(let x0=Math.round(radius);x0+3*pitch+radius<=w+2;x0+=3){
        const offset=Math.abs(x0+1.5*pitch-(anchor ? anchor.x0+1.5*anchor.pitch : w/2));
        if(anchor && offset>.055*pitch)continue;
        let inside=0,cells=0,balance=0;
        for(let c=0;c<4;c++){
          const x=x0+c*pitch,n=sum(x-radius,x+radius);
          inside+=n;if(n>.075*pitch)cells++;
          balance+=Math.min(n,.24*pitch);
        }
        if(cells<3 || inside<total*.68)continue;
        const centerWeight=anchor ? 2 : .32;
        const utility=inside-1.8*(total-inside)+.7*balance-.20*pitch-centerWeight*offset-.8*Math.abs(expected-pitch);
        if(!best||utility>best.utility)best={x0,y,pitch,utility,quality:inside/(4*pitch)};
      }
    }
    return best;
  }

  function findRows(tiles,w,h){
    const edges=rowEdges(tiles,w,h);
    const anchor=edges.map(row=>fitRow(row,w)).filter(Boolean).sort((a,b)=>b.utility-a.utility)[0];
    if(!anchor)return [];
    const rows=edges.map(row=>fitRow(row,w,anchor)).filter(r=>r && r.quality>.13).sort((a,b)=>a.y-b.y);
    let best=null;
    function extend(chain,start,score){
      if(chain.length>=3 && (!best||score>best.score))best={chain,score};
      if(chain.length===4)return;
      const last=chain.at(-1);
      for(let i=start;i<rows.length;i++){
        const r=rows[i];
        let penalty=0;
        if(last){
          const gap=r.y-last.y, dy=gap/r.pitch, scale=r.pitch/last.pitch;
          const drift=Math.abs((r.x0+1.5*r.pitch)-(last.x0+1.5*last.pitch))/r.pitch;
          // Perspective compresses the back rows. Use the narrower row's
          // tile spacing for the minimum gap between the two platform fronts.
          if(gap<.35*Math.min(last.pitch,r.pitch) || dy>.82 || scale<.90 || scale>1.34 || drift>.23)continue;
          penalty=.6*Math.abs(dy-.56)+.7*drift;
          if(chain.length>=2){
            const previous=chain.at(-2), ratio=(r.y-last.y)/(last.y-previous.y);
            if(ratio<.86 || ratio>1.5)continue;
            penalty+=.4*Math.abs(ratio-1.16);
          }
        }
        extend([...chain,r],i+1,score+.7+r.quality-penalty);
      }
    }
    extend([],0,0);
    return best?.chain || [];
  }

  // A hat has a solid-colored dome surrounded by a contrasting silhouette.
  // Crowns have a red velvet center and a gold rim. Mirroring the sample
  // points handles pieces facing either direction.
  const shapes=[
    {type:1,core:RED, points:[[-.29,-.10],[.12,-.18],[.26,0],[-.18,.12]],rim:[[0,.35],[-.24,.29],[.28,.25],[0,-.29]]},
    ...[[2,WHALE],[3,PINK],[4,GREEN],[5,GOLD]].map(([type,core])=>({type,core,
      points:[[-.24,-.06],[-.12,-.23],[.04,-.23],[.21,-.13],[.26,.01],[.1,.13],[-.06,.15],[-.22,.08]]}))
  ];
  const outside=[[-.4,-.3],[.38,-.28],[0,-.48],[.42,.28],[-.36,.32],[.12,.45]];
  function readHat(hats,w,h,x,y,pitch,includeGold){
    const sample=(xx,yy)=>xx<0||yy<0||xx>=w||yy>=h?0:hats[Math.floor(yy)*w+Math.floor(xx)];
    const scores=[0,0,0,0,0,0];
    let crown=null,gold=null;
    for(const shape of shapes){
      if(shape.type===5 && !includeGold)continue;
      for(const scale of [.31,.39,.47]){
        const size=pitch*scale;
        for(let dy=-1.09;dy<=-.64;dy+=.05)for(let dx=-.24;dx<=.24;dx+=.06){
          const cx=x+dx*pitch,cy=y+dy*pitch;
          for(const dir of [-1,1]){
            const hits=(points,mask)=>points.reduce((n,[a,b])=>n+Number(!!(sample(cx+dir*a*size,cy+b*size)&mask)),0)/points.length;
            const core=hits(shape.points,shape.core);
            if(core<.75)continue;
            const rim=shape.rim?hits(shape.rim,GOLD):1;
            if(rim<.5)continue;
            const boundary=1-hits(outside,shape.core);
            // Prefer hats near the expected head height. We also tolerate hats
            // bobbing and characters of different heights.
            const score=.59*core+.26*boundary+.15*rim-.12*Math.abs(dy+.87)-.07*Math.abs(dx);
            if(score>scores[shape.type]){
              scores[shape.type]=score;
              if(shape.type===1)crown={cx,cy,size};
              if(shape.type===5)gold={cx,cy};
            }
          }
        }
      }
    }
    const order=[1,2,3,4,5].sort((a,b)=>scores[b]-scores[a]);
    if(order[0]===5 && scores[1]>.80){
      // The rim can fit a Gold Turtle. Blonde hair directly below a crown
      // can score even higher. Let team paint and legal moves resolve it.
      const belowCrown=Math.abs(gold.cx-crown.cx)<=crown.size/2 &&
        gold.cy>crown.cy && gold.cy-crown.cy<=crown.size;
      if(belowCrown || scores[5]-scores[1]<.10)return null;
    }
    return scores[order[0]]>.86 && scores[order[0]]-scores[order[1]]>.032 ? order[0] : null;
  }

  function readCell({tiles,hats},w,h,row,c,includeGold,front,backRow){
    const {y,pitch}=row,x=row.x0+c*pitch;
    let blue=0,orange=0,pale=0,total=0;
    // Use the full platform face. Some tiles expose only a corner of paint
    // behind the character standing on the next row.
    // On a foreshortened board, the row behind can put its team trim inside
    // this tile's usual sample area. Its front edge separates the two faces.
    const top=Math.max(backRow ? backRow.y+1 : 0,Math.floor(y-.43*pitch));
    for(let j=top;j<y-.021*pitch;j++){
      // The outer tiles lean toward the center farther back on their top face.
      const middle=x+(c-1.5)*.17*(j-y);
      for(let i=Math.max(0,Math.floor(middle-.44*pitch));i<Math.min(w,middle+.44*pitch);i++){
        if(j>.742*h && j<.803*h && (i<.17*w || i>.83*w))continue; // player nameplates
        const p=tiles[j*w+i];
        if(p&HIDDEN)continue;
        if(p&BLUE)blue++;if(p&ORANGE)orange++;if(p&PALE)pale++;
        total++;
      }
    }
    if(total<.11*pitch*pitch)return {owner:null,empty:false,piece:null};
    blue/=total;orange/=total;pale/=total;
    const owner=blue>.018 && blue>orange*3.5?1:orange>.018 && orange>blue*3.5?-1:null;
    const empty=!owner && Math.max(blue,orange)<.014 && pale>.28;
    // A piece one row nearer the camera can cover all of the team's paint.
    // If a hat contradicts the partly visible floor, leave this tile unknown.
    // Neighboring characters can overlap the hat sample as well.
    if(empty && pale<.45 && front?.owner){
      const coveredHat=readHat(hats,w,h,x,y,pitch,includeGold);
      if(coveredHat)return {owner:null,empty:false,piece:null,coveredHat};
    }
    return {owner,empty,piece:empty?null:readHat(hats,w,h,x,y,pitch,includeGold)};
  }
  function inspect(image,includeGold=false,overlays=[]){
    const {width:w,height:h}=image, colors=palette(image);
    for(const [x0,y0,x1,y1] of overlays){
      for(let y=Math.max(0,y0);y<Math.min(h,y1);y++){
        const left=y*w+Math.max(0,x0),right=y*w+Math.min(w,x1);
        colors.tiles.fill(HIDDEN,left,right);
        colors.hats.fill(0,left,right);
      }
    }
    const rows=findRows(colors.tiles,w,h);
    const cells=new Array(rows.length*4);
    for(let r=rows.length-1;r>=0;r--){
      for(let c=0;c<4;c++){
        const i=4*r+c;
        cells[i]=readCell(colors,w,h,rows[r],c,includeGold,cells[i+4],rows[r-1]);
      }
    }
    return {rows,cells};
  }
  const read=image=>inspect(image).cells;
  function match(cells,items){
    const useful=cells.filter(c=>c.owner||c.piece||c.empty).length;
    const pieces=cells.filter(c=>c.piece).length;
    if(useful<cells.length*.6 || pieces<2)return [];
    const ranked=items.filter(i=>i.layout.board.length===cells.length).map(item=>{
      let errors=0, exact=0;
      cells.forEach(({empty,owner,piece},i)=>{
        const p=item.layout.board[i];
        if((empty && p!==0) || (owner && owner!==Math.sign(p)) || (piece && piece!==Math.abs(p)))errors++;
        else if((owner && piece)||empty)exact++;
      });
      return {item,errors,exact};
    }).sort((a,b)=>a.errors-b.errors);
    if(!ranked.length || ranked[0].errors>1)return [];
    const best=ranked[0].errors, closest=ranked.filter(r=>r.errors===best);
    const clear=best===0 && closest.length===1 && (ranked[1]?.errors??Infinity)>=2 &&
      useful>=cells.length-2 && closest[0].exact>=cells.length*.5;
    // If one unread square could change our answer, show the runner-up too.
    return ranked.filter(r=>r.errors<=best+(clear||closest.length>1?0:1)).map(r=>({item:r.item,clear}));
  }
  return {read,inspect,match};
})();
if(typeof module!=='undefined')module.exports=BoardVision;
