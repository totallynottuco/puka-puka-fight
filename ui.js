const el=id=>document.getElementById(id);
const hints=el('hints'), hintsKey='puka-hints-enabled-v1';
try{hints.checked=localStorage.getItem(hintsKey)!=='off';}catch{/* Use the default if storage is unavailable. */}
const icons=['','👑','🐳','🐬','🐢','🌟'];
const names=['','Leader','Whale','Dolphin','Turtle','Gold turtle'];
const team=side=>side===Number(el('seat').value)?'Blue':'Orange';
let startingPosition=Game.start(), customSetup=false;
let history=[startingPosition], selected=null;
const current=()=>history[history.length-1];
function advance(move) {
  const next=Game.play(current(),move);
  if(!next.result && history.filter(s=>Game.key(s)===Game.key(next)).length>=2)
    next.result={reason:'Draw by repetition'};
  history.push(next);
  if(next.result?.winner===Number(el('seat').value) && (practice() || assisting())){
    stageUI.recordWin(stageSelect.value);
  }
  selected=null;
}
const practice=()=>el('mode').value==='cpu';
const cpuTurn=s=>practice() && s.turn!==Number(el('seat').value);
let lastReply='';
function act(move) {
  if(cpuTurn(current())) return;
  lastReply='';
  advance(move);
  render();
}
function analysisPosition(s) {
  const symbol = piece => {
    const code = '-LEGCR'[Math.abs(piece)];
    return piece < 0 ? code.toLowerCase() : code;
  };
  const ranks = [3,2,1,0].map(x =>
    Array.from({length:s.board.length/4},(_,y)=>symbol(s.board[4*y+x])).join(''));
  const hand = s.hand.flatMap((pieces, i) =>
    pieces.map(p => symbol(i === 0 ? p : -p))).join('');
  return [s.turn === 1 ? 'S' : 'G', ...ranks, hand || '-'].join('/');
}
const assisting=()=>el('mode').value==='assist';
const rotated=()=>el('seat').value==='-1';
const displayIndex=(i,size=current().board.length)=>rotated()?size-1-i:i;
function coordinate(i,size) {
  const n=displayIndex(i,size);
  return String.fromCharCode(65+n%4)+(1+(n>>2));
}
function solverSquare(square) {
  return (square.charCodeAt(0)-97)*4+4-Number(square[1]);
}
function matchEntry(entry,moves) {
  const squares=entry.move.match(/[abcd][1-4]/g)||[];
  const to=solverSquare(squares.at(-1));
  return moves.find(m=>m.to===to && (squares.length===2 ?
    m.from===solverSquare(squares[0]) : m.drop==='-LEGCR'.indexOf(entry.move[0].toUpperCase())));
}
let advisedState, requestId=0, suggestion=null;
async function updateAdvice(s,moves) {
  const cpu=cpuTurn(s);
  el('coach').hidden=!!s.result || (!hints.checked && !cpu);

  if(s===advisedState) return;
  advisedState=s;
  const id=++requestId;
  suggestion=null;
  el('record').hidden=true;
  el('retry').hidden=true;
  const note=el('advice');
  const evaluation=el('evaluation');
  evaluation.textContent='';
  cancelSolver();
  if(s.result || !moves.length || (!hints.checked && !cpu)){note.textContent='';return;}
  const enteringOpponent=assisting() && !customSetup && s.turn!==Number(el('seat').value);
  note.textContent=cpu?'CPU is thinking…':enteringOpponent?'Enter your opponent’s move on the board.':'Looking up the best move…';
  try {
    const data=await solverAdvice(s,history);
    if(id!==requestId) return;
    if(!['win','draw','loss'].includes(data.value?.result) || !data.moves?.length) {
      note.textContent='The tablebase has no solved move for this position.';
      return;
    }
    if(hints.checked)evaluation.textContent=mateVerdict(data.value.result,data.value.dtm,team(s.turn));
    if(enteringOpponent) return;
    const options=data.moves.map(entry=>{
      const move=matchEntry(entry,moves);
      if(!move || !['win','loss','draw'].includes(entry.result)) throw Error();
      const next=Game.play(s,move);
      const repeats=!next.result && history.filter(h=>Game.key(h)===Game.key(next)).length>=2;
      return {move,result:repeats?'draw':entry.result,dtm:entry.dtm};
    });
    const rank={win:2,draw:1,loss:0};
    options.sort((a,b)=>rank[b.result]-rank[a.result] ||
      (a.result==='loss'?b.dtm-a.dtm:a.dtm-b.dtm));
    const best=options[0];
    // Among equal longest defenses, the opening Dolphin leaves only one winning reply.
    const m=(history.length===1?options.find(o=>o.move.from===8 && o.result===best.result && o.dtm===best.dtm):null)?.move || best.move;
    const action=m.drop?'Drop '+names[m.drop]+' from reserve':
      'Move '+names[Math.abs(s.board[m.from])]+' from '+coordinate(m.from);
    if(cpu){
      lastReply='CPU · '+action+' to '+coordinate(m.to)+'.';
      advance(m);
      render();
      return;
    }
    suggestion=m;
    note.textContent=(practice() && lastReply?lastReply+' ':'')+team(s.turn)+' · '+action+' to '+coordinate(m.to)+'.';
    el('record').hidden=false;
    render();
  } catch {
    if(id!==requestId) return;
    evaluation.textContent='';
    note.textContent='Couldn’t load the solver data. Check your connection and retry.';
    el('retry').hidden=false;
  }
}
el('record').onclick=()=>{if(hints.checked && suggestion) act(suggestion);};
hints.onchange=()=>{
  try{localStorage.setItem(hintsKey,hints.checked?'on':'off');}catch{/* Keep the setting for this session. */}
  advisedState=null;
  render();
};
el('retry').onclick=()=>{advisedState=null;render();};
const stageSelect=el('stage');
for(let stage=1;stage<=Game.stageCount;stage++){
  el('towerStages').append(new Option('Stage '+stage,stage));
}
const challengePrefix='challenge-';
for(const [index,layout] of challengeLayouts.entries()){
  const id=layout.entries[0].split('-')[0];
  const group=layout.board.length===16?'largeChallenges':'smallChallenges';
  el(group).append(new Option('Challenge '+id+' · 4 × '+layout.board.length/4,challengePrefix+index));
}
function openingMove(notation,secondSeat){
  const squares=notation.match(/[abc][1-4]/g).map(square=>{
    const i=solverSquare(square), n=secondSeat ? 11-i : i;
    return String.fromCharCode(65+n%4)+(1+(n>>2));
  });
  const name=names['-LEGCR'.indexOf(notation[0].toUpperCase())];
  return squares.length===1 ? 'Drop '+name+' on '+squares[0] :
    name+' '+squares[0]+' → '+squares[1];
}
function mateVerdict(result,plies,perspective='Blue'){
  if(result==='draw') return 'Draw';
  const winner=result==='win' ? perspective : (perspective==='Blue'?'Orange':'Blue');
  return winner+' mate in '+Math.ceil(plies/2);
}
function verdict(value,played=0){
  return mateVerdict(value.result,value.turns-played);
}
for(const [index,line] of normalOpenings.entries()){
  const row=el('openingRows').insertRow();
  const load=document.createElement('button');
  load.textContent=index+1;
  load.setAttribute('aria-label','Load stage '+(index+1));
  load.onclick=()=>{stageSelect.value=index+1;el('guides').close();loadOpening();el('board').scrollIntoView({block:'center'});};
  row.insertCell().append(load);
  for(const [side,opening] of Object.entries(line)){
    const second=side==='second', cell=row.insertCell();
    const result=document.createElement('strong');
    result.textContent=verdict(opening);
    result.dataset.result=opening.result;
    cell.append(result);
    if(!second){
      const move=document.createElement('span');
      move.textContent=openingMove(opening.move,false);
      cell.append(move);
      continue;
    }
    const label=document.createElement('label');
    label.append('Orange opens ');
    const chooser=document.createElement('select');
    chooser.setAttribute('aria-label','Opponent opening for stage '+(index+1));
    for(const branch of secondSeatReplies[index]){
      const best=branch.opponent===opening.opponent;
      chooser.add(new Option(openingMove(branch.opponent,true)+(best?' ★':''),branch.opponent,false,best));
    }
    label.append(chooser);
    const response=document.createElement('span');
    function showReply(){
      const branch=secondSeatReplies[index][chooser.selectedIndex];
      response.textContent=branch.move ?
        'Blue · '+openingMove(branch.move,true)+' · '+verdict(branch,1) :
        'Orange wins before your turn.';
    }
    chooser.onchange=showReply;
    showReply();
    cell.append(label,response);
  }
}
for(const [index,layout] of challengeLayouts.entries()){
  const row=el('challengeRows').insertRow();
  const ids=[...new Set(layout.entries.map(entry=>entry.split('-')[0]))];
  const button=document.createElement('button');
  button.textContent=ids.join(', ');
  button.setAttribute('aria-label','Load Challenge '+ids.join(', '));
  button.onclick=()=>{
    stageSelect.value=challengePrefix+index;
    el('guides').close();
    loadOpening();
    el('board').scrollIntoView({block:'center'});
  };
  row.insertCell().append(button);
  row.insertCell().textContent='4 × '+layout.board.length/4;
  for(const line of challengeResults[index]){
    const strong=document.createElement('strong');
    strong.dataset.result=line.result;
    strong.textContent=verdict(line);
    row.insertCell().append(strong);
  }
}
function loadOpening(){
  const value=stageSelect.value;
  const seat=Number(el('seat').value);
  if(value.startsWith('original-')){
    const layout=originalChallenges.find(item=>'original-'+item.slug===value);
    startingPosition=Game.positionForSeat(layout,seat);
  } else if(value.startsWith(challengePrefix)){
    const layout=challengeLayouts[Number(value.slice(challengePrefix.length))];
    startingPosition=Game.positionForSeat(layout,seat);
  } else {
    startingPosition=Number(value) ? Game.stageStart(Number(value),seat) : Game.start();
  }
  customSetup=false;
  reset();
}
stageSelect.onchange=loadOpening;
el('seat').onchange=()=>{
  if(Number(stageSelect.value) || stageSelect.value.startsWith(challengePrefix) || stageSelect.value.startsWith('original-')) return loadOpening();
  lastReply='';advisedState=null;selected=null;render();
};
function render() {
  const s=current(), moves=Game.moves(s);
  stageUI.setActive(stageSelect.value,startingPosition);
  const large=s.board.length===16;
  const opening=normalOpenings[Number(stageSelect.value)-1];
  const info=el('boardInfo');
  const original=originalChallenges.find(item=>'original-'+item.slug===stageSelect.value);
  info.hidden=!hints.checked || (!original && !opening && !stageSelect.value.startsWith(challengePrefix));
  if(info.hidden)info.textContent='';
  else if(original){
    info.textContent='Opening · Blue mate in '+original.mates[rotated()?1:0];
  } else if(opening){
    const line=rotated()?opening.second:opening.first;
    info.textContent='Opening · '+verdict(line)+' · '+
      (rotated()?'After Orange plays '+openingMove(line.opponent,true)+': ':'')+
      (line.move?openingMove(line.move,rotated()):'Game ends before your turn.');
  } else if(!info.hidden){
    const index=Number(stageSelect.value.slice(challengePrefix.length));
    info.textContent='Opening · '+verdict(challengeResults[index][rotated()?1:0]);
  }
  updateAdvice(s,moves);
  if(!large) el('analysis').href='https://dobutsu.brianhliou.com/?pos='+encodeURIComponent(analysisPosition(s));
  el('analysis').hidden=!hints.checked || large || !!s.result;
  el('status').textContent=s.result?(s.result.winner?team(s.result.winner)+' wins · ':'')+s.result.reason:
    moves.length?team(s.turn)+' to move':'No available moves';
  el('turn').textContent='Turn '+history.length;
  el('undo').disabled=history.length===1 || (practice() && !history.slice(0,-1).some(h=>!cpuTurn(h)));
  el('board').replaceChildren();
  s.board.forEach((_,index)=>{ const i=displayIndex(index), piece=s.board[i];
    const p=Math.abs(piece),button=document.createElement('button');
    const move=selected && moves.find(m=>m.to===i && (selected.drop?m.drop===selected.drop:m.from===selected.from));
    button.className=['cell',piece?team(piece>0?1:-1).toLowerCase():'',move?'target':'',selected?.from===i?'selected':''].join(' ');
    button.setAttribute('aria-label',coordinate(i)+' '+(piece?team(Math.sign(piece))+' '+names[p]:'empty')+(move?' available':''));
    button.innerHTML=p?'<span class="icon">'+icons[p]+'</span>'+names[p]:move?'●':'';
    button.innerHTML+='<small class="coord">'+coordinate(i)+'</small>';
    if(suggestion && (i===suggestion.from || i===suggestion.to)){
      const source=i===suggestion.from;
      button.dataset.hint=source?'From':'To';
      button.setAttribute('aria-label',button.getAttribute('aria-label')+
        (source?', suggested starting square':', suggested destination'));
    }
    button.disabled=cpuTurn(s);
    button.onclick=()=>{
      if(move) return act(move);
      selected=!s.result && piece*s.turn>0 && selected?.from!==i?{from:i}:null;
      render();
    };
    el('board').append(button);
  });
  const activeHand=s.hand[Game.pocket(s.turn)];
  el('dropHelp').textContent=!s.result && !cpuTurn(s) && activeHand.length ?
    (selected?.drop ? 'Choose an empty platform for the '+names[selected.drop]+'.' :
    'To drop a piece, select it from the '+team(s.turn)+' reserve, then select an empty platform.') : '';
  for(const side of [1,-1]) {
    const tray=el(team(side).toLowerCase()), hand=s.hand[Game.pocket(side)];
    tray.innerHTML='<strong>'+team(side)+' reserve</strong>';
    if(!hand.length) tray.append('Empty');
    for(const drop of new Set(hand)) {
      const b=document.createElement('button');
      b.textContent=icons[drop]+' '+names[drop]+' ×'+hand.filter(p=>p===drop).length;
      b.disabled=cpuTurn(s) || !!s.result || side!==s.turn;
      if(!b.disabled && selected?.drop===drop)b.className='selected';
      if(!b.disabled && suggestion?.drop===drop){
        b.dataset.hint='From';
        b.setAttribute('aria-label',b.textContent+', suggested reserve piece');
      }
      b.onclick=()=>{selected=selected?.drop===drop?null:{drop};render();};
      tray.append(b);
    }
  }
}
function reset(){advisedState=null;lastReply='';history=[startingPosition];selected=null;render();}
function selectField(parent,label,choices,value) {
  const wrapper=document.createElement('label');
  wrapper.append(label);
  const input=document.createElement('select');
  input.setAttribute('aria-label',label);
  for(const [key,text] of choices) input.add(new Option(text,key));
  input.value=value;
  wrapper.append(input);
  parent.append(wrapper);
  return input;
}
const boardFields=[], reserveFields=[];
function fillEditor(s) {
  el('setupBoard').replaceChildren();
  el('setupHands').replaceChildren();
  const choices=[[0,'Empty']];
  for(const side of [1,-1]) for(let p=1;p<=5;p++) choices.push([side*p,team(side)+' '+names[p]]);
  boardFields.length=s.board.length;
  for(let index=0;index<s.board.length;index++){
    const i=displayIndex(index,s.board.length);
    boardFields[i]=selectField(el('setupBoard'),coordinate(i,s.board.length),choices,s.board[i]);
  }
  for(const side of [1,-1]){
    const group=document.createElement('fieldset'), title=document.createElement('legend');
    title.textContent=team(side)+' reserve';
    group.append(title);
    el('setupHands').append(group);
    const hand=s.hand[Game.pocket(side)];
    reserveFields[Game.pocket(side)]=[2,3,4].map(p=>
      selectField(group,names[p],[[0,'0'],[1,'1'],[2,'2']],hand.filter(v=>v===p).length));
  }
  for(const option of el('setupTurn').options) option.textContent=team(Number(option.value));
  el('setupTurn').value=s.turn;
  el('error').textContent='';
}
el('editor').addEventListener('close',()=>{if(!el('editor').open)render();});
el('edit').onclick=()=>{++requestId;advisedState=null;fillEditor(current());el('editor').showModal();};
el('standardSetup').onclick=()=>fillEditor(Game.start());
el('cancelSetup').onclick=()=>el('editor').close();
el('applySetup').onclick=()=>{
  const board=boardFields.map(input=>Number(input.value));
  const hand=reserveFields.map(fields=>fields.flatMap((input,i)=>Array(Number(input.value)).fill(i+2)));
  const errors=[];
  for(const side of [1,-1]){
    if(board.filter(p=>p===side).length!==1) errors.push('Place one '+team(side)+' Leader.');
  }
  const pieces=[...board,...hand.flat()].map(p=>Math.min(Math.abs(p),4));
  for(const p of [2,3,4]){
    const count=pieces.filter(v=>v===p).length;
    if(count!==2) errors.push(names[p]+' count is '+count+'; place two total across the board and reserves.');
  }
  if(errors.length){el('error').textContent=errors.join(' ');return;}
  const turn=Number(el('setupTurn').value);
  startingPosition={board,hand,turn,result:Game.tryResult(board,-turn)};
  customSetup=true;
  stageSelect.value='custom';

  if(!practice()) el('mode').value='assist';
  el('editor').close();
  reset();
};
el('reset').onclick=reset;
el('mode').onchange=()=>{advisedState=null;lastReply='';selected=null;render();};
el('undo').onclick=()=>{
  history.pop();
  if(cpuTurn(current()) && history.length>1) history.pop();
  advisedState=null;lastReply='';
  selected=null;render();
};
render();
stageUI.readWins();
