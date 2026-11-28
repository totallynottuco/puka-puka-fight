self.PUKA_TABLE_ROOT = "https://puka-puka-practice.smallsorbet2.chatgpt.site/tables/v1/";
/* Exact distance lookup using the same placement ranking as the native tables. */
importScripts('game.js','opening-book.js');
const blocks=new Map(), geometries=new Map();
const choose=(n,k)=>k===0?1:k===1?n:n*(n-1)/2;
function geometry(cells) {
  if (geometries.has(cells)) return geometries.get(cells);
  const leaders=new Map(), offsets=[];
  for(let a=0;a<(cells===16?8:cells);a++) for(let b=0;b<cells;b++){
    const apart=Math.max(Math.abs(a%4-b%4),Math.abs((a>>2)-(b>>2)))>1;
    if(a%4!==3 && b%4!==0 && apart) leaders.set(a*16+b,leaders.size);
  }
  let total=0;
  for(let whales=0;whales<=2;whales++) for(let dolphins=0;dolphins<=2;dolphins++) for(let turtles=0;turtles<=2;turtles++){
    let available=cells-2, count=leaders.size;
    offsets.push(total);
    for(const n of [whales,dolphins,turtles]) {count*=choose(available,n); available-=n;}
    total+=count*(2**turtles);
  }
  const result={leaders,offsets};
  geometries.set(cells,result);
  return result;
}
function rank(state) {
  const cells=state.board.length, {leaders,offsets}=geometry(cells);
  const board=state.turn===1 ? state.board : state.board.slice().reverse().map(p=>-p);
  const flip=cells===16 && board.indexOf(1)>=8 ? 12 : 0;
  const a=board.indexOf(1)^flip, b=board.indexOf(-1)^flip;
  let code=leaders.get(a*16+b), group=0, owner=0, promoted=0, count=0;
  if(code===undefined)throw Error('Position outside the ordinary table');
  let available=Array.from({length:cells},(_,i)=>i).filter(i=>i!==a && i!==b);
  for(let kind=2;kind<=4;kind++){
    const pair=[];
    board.forEach((p,i)=>{if(Math.min(Math.abs(p),4)===kind)pair.push([i^flip,p]);});
    state.hand.forEach((hand,side)=>hand.forEach(p=>{
      if(p===kind)pair.push([16,p*state.turn*(side===0?1:-1)]);
    }));
    pair.sort((x,y)=>x[0]-y[0] || x[1]-y[1]);
    if(pair.length!==2)throw Error('Invalid piece count');
    const squares=pair.map(x=>x[0]).filter(i=>i!==16);
    count=squares.length;
    const ordinal=squares.reduce((n,s,j)=>n+choose(available.indexOf(s),j+1),0);
    code=code*choose(available.length,count)+ordinal;
    group=group*3+count;
    pair.forEach(([,p],j)=>{
      if(p>0)owner|=1<<(2*(kind-2)+j);
      if(Math.abs(p)===5)promoted|=1<<j;
    });
    available=available.filter(i=>!squares.includes(i));
  }
  return [offsets[group]+code*(2**count)+promoted,owner];
}
async function loadBlock(height,index) {
  const url=(self.PUKA_TABLE_ROOT || 'tables/v1/')+height+'/'+index;
  if(!blocks.has(url)){
    const pending=(async()=>{
      const response=await fetch(url);
      if(!response.ok)throw Error('Table block unavailable');
      const stream=response.body.pipeThrough(new DecompressionStream('deflate'));
      return new DataView(await new Response(stream).arrayBuffer());
    })();
    blocks.set(url,pending);
    // Bound the decompressed working set. Other blocks remain in the HTTP cache.
    if(blocks.size>64)blocks.delete(blocks.keys().next().value);
    pending.catch(()=>{if(blocks.get(url)===pending)blocks.delete(url);});
  }
  return blocks.get(url);
}
const invert=v=>v<0?1-v:v>0?-1-v:0;
function better(a,b){return Math.sign(a)!==Math.sign(b)?a>b:a<b;}
function best(values){return values.length?values.reduce((a,b)=>better(b,a)?b:a):0;}
async function value(state){
  const {board,turn}=state, enemy=board.indexOf(-turn), own=board.indexOf(turn);
  const moves=Game.moves(state);
  if(moves.some(m=>m.to===enemy))return 1;
  if(own%4===(turn===1?3:0) || enemy%4===(turn===1?0:3)){
    return best(await Promise.all(moves.map(m=>freshMove(state,m))));
  }
  const [row,lane]=rank(state);
  const raw=await loadBlock(board.length/4,Math.floor(row/4096));
  const offset=(row%4096)*64+lane;
  const distance=board.length===12?raw.getUint8(offset):raw.getUint16(2*offset,true);
  return distance%2?distance:-distance;
}
async function freshMove(state,move){
  const child=Game.play(state,move);
  return child.result?child.result.winner*state.turn:invert(await value(child));
}
// A third visit draws. As in the desktop proof, a winning line must avoid
// twice-seen positions and can always be chosen without a cycle.
async function corrected(state,blocked,distances){
  if(blocked.has(Game.key(state)))return 0;
  const start=await value(state);
  if(!start || !blocked.size)return start;
  const winner=Math.sign(start)*state.turn;
  const hazards=new Map(distances.filter(d=>d.winner===winner).map(d=>[d.key,d.length]));
  if(!hazards.size)return start;
  const path=new Map();
  async function prove(s,d,limit){
    const key=Game.key(s), length=Math.abs(d);
    if(hazards.has(key)||path.has(key)||Math.sign(d)*s.turn!==winner)return -1;
    if(limit<length)return 0;
    if([...hazards.values(),...path.values()].every(n=>n>=length))return 1;
    const attacker=s.turn===winner, choices=[];
    for(const move of Game.moves(s)){
      const child=Game.play(s,move);
      if(child.result){
        const verdict=child.result.winner===winner?1:-1;
        if(verdict===(attacker?1:-1))return verdict;
      }else{
        const childD=await value(child), childKey=Game.key(child);
        if(Math.sign(childD)*child.turn!==winner||hazards.has(childKey)||path.has(childKey)||childKey===key){
          if(!attacker)return -1;
        }else choices.push([child,childD]);
      }
    }
    choices.sort((a,b)=>(attacker?1:-1)*(Math.abs(a[1])-Math.abs(b[1])));
    path.set(key,length);
    let undecided=false;
    try{
      for(const [child,v] of choices){
        const verdict=await prove(child,v,limit-1);
        if(verdict===(attacker?1:-1))return verdict;
        if(!verdict)undecided=true;
      }
    }finally{path.delete(key);}
    return undecided?0:(attacker?-1:1);
  }
  for(let limit=Math.abs(start);;limit+=2){
    const verdict=await prove(state,start,limit);
    if(verdict===1)return Math.sign(start)*limit;
    if(verdict===-1)return 0;
  }
}
function notation(s,m) {
  const square=i=>'abcd'[i>>2]+(4-i%4);
  const p=m.drop||Math.abs(s.board[m.from]);
  if(m.drop)return '-LEGCR'[p]+'*'+square(m.to);
  return '-LEGCR'[p]+square(m.from)+(s.board[m.to]?'x':'-')+square(m.to)+
    (p===4 && m.to%4===(s.turn===1?3:0)?'+':'');
}
const report=v=>({result:v>0?'win':v<0?'loss':'draw',dtm:Math.abs(v)});
async function analyze(position,repeated){
  const opening=!repeated.length && openingBook[Game.key(position)];
  if(opening)return {value:report(best(Object.values(opening))),moves:Object.entries(opening).map(([move,v])=>({move,...report(v)}))};
  const blocked=new Set(repeated.map(Game.key));
  const distances=await Promise.all(repeated.map(async s=>{
    const v=await value(s);
    return {key:Game.key(s),winner:Math.sign(v)*s.turn,length:Math.abs(v)};
  }));
  const moves=Game.moves(position);
  const scores=await Promise.all(moves.map(async m=>{
    const child=Game.play(position,m);
    return child.result ? child.result.winner*position.turn : invert(await corrected(child,blocked,distances));
  }));
  return {value:report(best(scores)),moves:moves.map((m,i)=>({move:notation(position,m),...report(scores[i])}))};
}
self.onmessage=async({data})=>{
  try{self.postMessage(await analyze(data.position,data.repeated));}
  catch(error){self.postMessage({error:error.message});}
};
