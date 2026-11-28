/* Stage catalog and picker. Entries that share a board share practice progress. */
const stageUI=(()=>{
  const get=id=>document.getElementById(id);
  const glyph=['','👑','🐳','🐬','🐢','🌟'];
  const pieceNames=['','Leader','Whale','Dolphin','Turtle','Gold turtle'];
  const groups={standard:[],normal:[],challenge:[],original:[]};
  const byId=new Map();
  const wins=new Set();
  const pattern=new Map();
  let group='standard', matchedEntry='', shownKey='', active;
  const progressFile='puka-stage-wins-v1';

  function add(item){
    byId.set(item.id,item);
    groups[item.group].push(item);
  }
  add({id:'standard',group:'standard',title:'Standard Opening',layout:Game.start(),entries:[]});
  for(let n=1;n<=Game.stageCount;n++){
    add({id:String(n),group:'normal',title:'Stage '+n,layout:Game.stageStart(n,1),entries:[String(n)]});
  }
  challengeLayouts.forEach((layout,i)=>{
    const aliases=[...new Set(layout.entries.map(code=>code.split('-')[0]))];
    add({id:'challenge-'+i,group:'challenge',title:'Challenge '+aliases[0],layout,aliases,entries:layout.entries});
  });
  originalChallenges.forEach(layout=>{
    add({id:'original-'+layout.slug,group:'original',title:layout.title,layout,entries:[]});
    get('stage').add(new Option(layout.title,'original-'+layout.slug));
  });
  const mix=get('mixChallenges');
  try{mix.checked=localStorage.getItem('puka-mixed-challenges')==='yes';}catch{}
  mix.onchange=()=>{
    try{localStorage.setItem('puka-mixed-challenges',mix.checked?'yes':'no');}catch{}
    drawCards();
  };
  function node(tag,text,cls){
    const n=document.createElement(tag);
    if(text)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  }
  function preview(board){
    const grid=node('span','','preview');
    grid.setAttribute('aria-hidden','true');
    for(const p of board)grid.append(node('i',glyph[Math.abs(p)],p>0?'mine':p<0?'theirs':''));
    return grid;
  }
  const size=item=>'4 × '+item.layout.board.length/4;
  const seat=()=>get('seat').value;
  const won=item=>wins.has(item.id+'/'+seat());
  const title=item=>item.group==='challenge' && matchedEntry && (item.entries.includes(matchedEntry)||item.aliases.includes(matchedEntry))?
    'Challenge '+matchedEntry:item.title;
  function handText(hand){
    if(!hand.length)return 'empty';
    return [...new Set(hand)].map(p=>pieceNames[p]+(hand.filter(v=>v===p).length>1?' ×2':'')).join(', ');
  }
  function setActive(id,startingPosition){
    active=byId.get(id)||{id:'custom',group:'custom',title:'Custom position',entries:[],layout:startingPosition};
    const key=[id,seat(),matchedEntry,won(active),startingPosition.board.join(','),...startingPosition.hand.map(h=>h.join(','))].join('|');
    if(key===shownKey)return;
    shownKey=key;
    get('importNotice').textContent='';
    const list=groups[active.group]||[],index=list.indexOf(active);
    const name=title(active);
    get('collectionName').textContent={normal:'Normal Tower',challenge:'Challenge',original:'Custom Challenges',standard:'Online match layout',custom:'Board editor'}[active.group];
    get('stageName').textContent=name;
    get('stageMeta').textContent=[size(active),active.group==='normal'?'Stage '+(index+1)+' of '+list.length:
      active.group==='challenge'?'Layout '+(index+1)+' of '+list.length:
      active.group==='original'?active.layout.difficulty:active.group==='standard'?'Default starting board for online matches':'',won(active)?'✓ Won from this seat':''].filter(Boolean).join(' · ');
    get('prevStage').disabled=index<=0;
    get('nextStage').disabled=list.length>1 && index===list.length-1;
    const layout=id==='custom' && seat()==='-1'?
      {board:startingPosition.board.slice().reverse().map(v=>-v),hand:startingPosition.hand.slice().reverse()}:active.layout;
    const identity=node('div','','identity');
    const caption=node('div','','detailText');
    caption.append(node('span','Blue reserve: '+handText(layout.hand[0]),'reserveText'),
      node('span','Orange reserve: '+handText(layout.hand[1]),'reserveText'));
    identity.append(preview(layout.board),caption);
    get('layoutDetail').replaceChildren(identity);
    get('aliases').hidden=active.group!=='challenge';
    get('variantList').textContent=active.entries.join(' · ');
    get('aliases').querySelector('summary').textContent='Game variant IDs ('+active.entries.length+')';
  }
  function select(id,entry=''){
    matchedEntry=entry;
    if(get('picker').open)get('picker').close();
    if(get('stage').value===id){render();return;}
    get('stage').value=id;
    get('stage').dispatchEvent(new Event('change'));
  }
  function step(delta){
    if(active.group==='standard' || active.group==='custom'){if(delta>0)select('1');return;}
    const list=groups[active.group],target=list[list.indexOf(active)+delta];
    if(target)select(target.id);
  }
  function matching(item,raw){
    if(!raw)return true;
    const term=raw.toLowerCase().replace(/^(challenge|stage)\s*/,'').trim();
    return item.title.toLowerCase().includes(raw) || item.entries.some(entry=>entry===term ||
      entry.split('-')[0].padStart(2,'0')===term.padStart(2,'0') || (term.includes('-') && entry.startsWith(term)));
  }
  const squareName=i=>String.fromCharCode(65+i%4)+(1+(i>>2));
  const describePiece=p=>p===0?'Empty':(p>0?'Blue ':'Orange ')+pieceNames[Math.abs(p)];
  for(let i=0;i<16;i++)get('matchSquare').add(new Option(squareName(i),i));
  for(const p of [1,2,3,4,-1,-2,-3,-4,0])get('matchPiece').add(new Option(describePiece(p),p));
  get('addMatch').onclick=()=>{
    pattern.set(Number(get('matchSquare').value),Number(get('matchPiece').value));
    drawCards();
  };
  function clearFilters(){
    pattern.clear();
    get('pieceMatch').open=false;
    get('findStage').value='';
    get('sizeFilter').value='0';
  }
  function drawCards(){
    const term=get('findStage').value.toLowerCase().trim();
    const filter=Number(get('sizeFilter').value);
    const challenge=group==='challenge'||group==='original';
    get('sizeFilter').hidden=!challenge;
    for(const button of document.querySelectorAll('[data-group]'))button.setAttribute('aria-pressed',button.dataset.group===group);
    const standard=group==='standard';
    get('stageFilters').hidden=standard;
    get('pieceMatch').hidden=standard;
    get('matches').replaceChildren();
    for(const [square,piece] of pattern){
      const text=squareName(square)+' · '+describePiece(piece);
      const chip=node('button',text+' ×');
      chip.setAttribute('aria-label','Remove '+text);
      chip.onclick=()=>{pattern.delete(square);drawCards();};
      get('matches').append(chip);
    }
    const all=groups[group];
    const matches=item=>matching(item,term) && [...pattern].every(([square,piece])=>item.layout.board[square]===piece) && (!challenge||!filter||item.layout.board.length===filter);
    const show=all.filter(matches);
    get('progressText').textContent=standard?'':show.length+' of '+all.length+
      ' layouts · '+all.filter(won).length+' won moving '+(seat()==='1'?'first':'second');
    const grid=get('stageCards');grid.replaceChildren();grid.classList.toggle('standard-collection',standard);
    const random=get('randomChallenge');
    random.hidden=!challenge;
    get('mixLabel').hidden=!challenge;
    const candidates=challenge && mix.checked?[...groups.challenge,...groups.original].filter(matches):show;
    random.disabled=!candidates.length;
    random.onclick=()=>{
      const pool=candidates.length>1?candidates.filter(item=>item.id!==active.id):candidates;
      if(!pool.length)return;
      const item=pool[Math.floor(Math.random()*pool.length)];
      if(item.id===active.id){get('picker').close();loadOpening();}
      else select(item.id);
    };
    for(const item of show){
      const card=node('button','','card'),head=node('span','','cardHead');
      const query=term.replace(/^(challenge|stage)\s*/,'').trim();
      const exact=item.group==='challenge' && query ? item.entries.find(id=>id===query) ||
        item.entries.find(id=>id.split('-')[0]===query.padStart(2,'0')):'';
      const displayId=exact && !query.includes('-')?exact.split('-')[0]:exact;
      head.append(node('strong',displayId?'Challenge '+displayId:item.title));
      if(won(item))head.append(node('span','✓ Won','cleared'));
      card.append(head,preview(item.layout.board));
      card.setAttribute('aria-label',(displayId?'Challenge '+displayId:item.title)+', '+size(item)+', Blue reserve '+handText(item.layout.hand[0])+', Orange reserve '+handText(item.layout.hand[1]));
      const aliases=item.aliases?.length>1?' · IDs '+item.aliases.join(', '):'';
      card.append(node('small',standard?'The default 4 × 3 board for online matches.':[size(item)+aliases,item.layout.difficulty].filter(Boolean).join(' · ')));
      if(item.id===active.id)card.setAttribute('aria-current','true');
      card.onclick=()=>select(item.id,displayId||'');
      grid.append(card);
    }
    if(!show.length)grid.append(node('p','No matching layout. Remove a filter or try another ID.'));
  }
  function readWins(){
    try{
      for(const key of JSON.parse(localStorage.getItem(progressFile)||'[]'))wins.add(key);
      shownKey='';render();
      if(get('picker').open)drawCards();
    }catch{/* Progress is optional when browser storage is disabled. */}
  }
  function recordWin(id){
    const item=byId.get(id);
    if(!item || item.group==='standard'||won(item))return;
    wins.add(id+'/'+seat());
    try{
      const prior=JSON.parse(localStorage.getItem(progressFile)||'[]');
      localStorage.setItem(progressFile,JSON.stringify([...new Set([...prior,...wins])]));
    }catch{get('progressNotice').textContent='This win is recorded for this session only.';}
  }
  get('prevStage').onclick=()=>step(-1);get('nextStage').onclick=()=>step(1);
  get('browse').onclick=()=>{
    group=active.group==='custom'?'standard':active.group;
    clearFilters();drawCards();
    get('picker').showModal();
    get('stageCards').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
  };
  for(const tab of document.querySelectorAll('[data-group]'))tab.onclick=()=>{
    group=tab.dataset.group;clearFilters();drawCards();
  };
  get('findStage').oninput=drawCards;get('sizeFilter').onchange=drawCards;
  get('guidesBtn').onclick=()=>{
    get('challengeGuide').open=active.group==='challenge';get('openings').open=active.group!=='challenge';
    get('guides').showModal();
  };
  get('rulesBtn').onclick=()=>get('rules').showModal();
  for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>get(b.dataset.close).close();
  function loadScan(item){
    matchedEntry='';
    if(get('picker').open)get('picker').close();
    get('stage').value=item.id;
    loadOpening();
    get('importNotice').textContent='Loaded '+item.title+' from screenshot.';
  }
  function scanChoice(item,onSelect){
    const card=node('button','','scanChoice'),caption=node('span');
    const label=item.group==='normal'?'Normal Tower · '+item.title:item.title;
    caption.append(node('strong',label),node('small','Blue reserve: '+handText(item.layout.hand[0])+' · Orange reserve: '+handText(item.layout.hand[1])));
    if(item.group==='challenge'){
      const other=item.entries.length-1;
      caption.append(node('small','Game ID '+item.entries[0]+(other?' · '+other+' more sharing this layout':'')));
    }
    card.append(preview(item.layout.board),caption);
    card.onclick=onSelect;
    return card;
  }
  return {setActive,recordWin,readWins,scanItems:[...byId.values()].filter(item=>item.group!=='original'),scanChoice,loadScan};
})();
