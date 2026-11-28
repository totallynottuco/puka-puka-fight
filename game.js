const Game = (() => {
  const width = 4;
  const start = () => ({
    board: [2,0,0,-3, 1,4,-4,-1, 3,0,0,-2],
    hand: [[],[]], turn: 1
  });
  // Normal Tower openings in stage order. See stage-sources.md for the coordinate mapping.
  const stages = [
    {"board":[0,0,3,0,0,1,0,-1,0,3,-4,0],"hand":[[],[2,2,4]]}, // 1
    {"board":[0,-2,-3,-1,0,0,-4,-4,0,1,0,0],"hand":[[],[2,3]]}, // 2
    {"board":[0,0,0,-4,0,1,3,0,0,0,0,-1],"hand":[[4],[2,2,3]]}, // 3
    {"board":[0,1,0,-1,0,0,0,0,0,2,4,0],"hand":[[],[2,3,3,4]]}, // 4
    {"board":[0,0,0,0,0,0,-2,-3,1,0,-1,-4],"hand":[[2,4],[3]]}, // 5
    {"board":[0,1,-2,-3,2,0,0,0,0,0,-1,-4],"hand":[[3,4],[]]}, // 6
    {"board":[1,2,0,0,4,0,0,-3,3,0,-1,0],"hand":[[2,4],[]]}, // 7
    {"board":[0,2,-2,-1,4,0,0,-3,3,1,0,0],"hand":[[4],[]]}, // 8
    {"board":[1,0,-1,0,0,0,-4,0,0,0,-3,-2],"hand":[[2,3,4],[]]}, // 9
    {"board":[0,0,4,-2,3,0,0,-4,1,2,-1,-3],"hand":[[],[]]}, // 10
    {"board":[4,0,-3,0,3,1,-2,0,2,0,-4,-1],"hand":[[],[]]}, // 11
    {"board":[0,3,-4,0,1,0,0,-3,2,4,-2,-1],"hand":[[],[]]}, // 12
    {"board":[2,4,-2,-1,0,0,3,0,1,0,-4,-3],"hand":[[],[]]}, // 13
    {"board":[3,2,0,-1,1,4,-3,0,0,0,-4,-2],"hand":[[],[]]}, // 14
    {"board":[1,2,4,0,0,0,-4,-2,3,0,-3,-1],"hand":[[],[]]}, // 15
    {"board":[0,1,0,0,0,4,-4,0,0,0,-1,0],"hand":[[2,3],[2,3]]}, // 16
    {"board":[1,0,0,-1,0,3,-2,0,0,-3,2,0],"hand":[[4],[4]]}, // 17
    {"board":[0,3,1,0,2,4,-4,-3,0,-2,-1,0],"hand":[[],[]]}, // 18
    {"board":[0,0,0,0,4,-4,3,2,1,-3,2,-1],"hand":[[],[]]}, // 19
    {"board":[-2,-1,0,0,0,-3,0,3,0,1,2,0],"hand":[[4,4],[]]}, // 20
    {"board":[0,0,-1,0,1,0,0,0,0,0,-3,0],"hand":[[2,2,3],[4,4]]}, // 21
    {"board":[1,0,3,2,0,0,0,0,-3,0,-2,-1],"hand":[[],[4,4]]}, // 22
    {"board":[4,0,0,-2,1,0,-1,-3,4,0,0,-3],"hand":[[2],[]]}, // 23
    {"board":[3,0,0,-1,1,4,-3,-4,2,0,0,-2],"hand":[[],[]]}, // 24
    {"board":[3,0,0,-2,1,2,-1,-3,4,0,0,-4],"hand":[[],[]]}, // 25
    {"board":[0,2,-2,-1,1,0,0,0,0,4,-4,-3],"hand":[[3],[]]}, // 26
    {"board":[3,0,0,-1,0,0,-2,-4,1,4,0,-3],"hand":[[2],[]]}, // 27
    {"board":[2,0,0,0,1,0,0,-1,3,0,0,0],"hand":[[3,4],[2,4]]}, // 28
    {"board":[1,-2,-3,-1,0,-3,-2,-4,0,0,-4,0],"hand":[[],[]]}, // 29
    {"board":[0,0,0,0,1,0,0,-1,0,0,0,0],"hand":[[2,2,4,4],[3,3]]}, // 30
  ];
  function stageStart(number, playerSide) {
    return positionForSeat(stages[number-1],playerSide);
  }
  function positionForSeat(layout,playerSide){
    // The source identifies the player by ownership, independently of turn order.
    const board=playerSide===1 ? layout.board.slice() : layout.board.slice().reverse().map(p=>-p);
    const hands=playerSide===1 ? layout.hand : layout.hand.slice().reverse();
    return {board,hand:hands.map(h=>h.slice()),turn:1};
  }
  const pocket = side => side === 1 ? 0 : 1;
  const far = side => side === 1 ? 3 : 0;
  function reaches(from,to,piece) {
    const x = (to%width-from%width)*Math.sign(piece);
    const y = Math.abs((to>>2)-(from>>2));
    if ((!x && !y) || Math.abs(x)>1 || y>1) return false;
    switch (Math.abs(piece)) {
      case 1: return true;
      case 2: return !!x && !!y;
      case 3: return !x || !y;
      case 4: return x===1 && !y;
      case 5: return !(x===-1 && y);
    }
  }
  function moves(s) {
    if (s.result) return [];
    const out=[];
    for(let to=0;to<s.board.length;to++) {
      if(s.board[to]*s.turn>0) continue;
      s.board.forEach((p,from)=>{
        if(p*s.turn>0 && reaches(from,to,p)) out.push({from,to});
      });
      if(!s.board[to]) for(const drop of new Set(s.hand[pocket(s.turn)])) out.push({drop,to});
    }
    return out;
  }
  function play(s,m) {
    const board=s.board.slice(), hand=s.hand.map(h=>h.slice());
    const side=s.turn, reserve=hand[pocket(side)], victim=Math.abs(board[m.to]);
    let p=m.drop, result;
    if(p) reserve.splice(reserve.indexOf(p),1);
    else {
      p=Math.abs(board[m.from]);
      board[m.from]=0;
      if(p===4 && m.to%4===far(side)) p=5;
      if(victim===1) result={winner:side, reason:'Leader capture'};
      else if(victim) reserve.push(victim===5?4:victim);
    }
    board[m.to]=side*p;
    return {board,hand,turn:-side,result:result || tryResult(board,side)};
  }
  function tryResult(board,side) {
    for(const team of [side,-side]) {
      const leader=board.indexOf(team);
      if(leader>=0 && leader%4===far(team) &&
        !board.some((v,i)=>v*team<0 && reaches(i,leader,v))) return {winner:team,reason:'Safe Try'};
    }
  }
  const key=s=>JSON.stringify([s.board,s.turn,...s.hand.map(h=>h.slice().sort())]);
  return {start,stageStart,positionForSeat,stageCount:stages.length,moves,play,key,pocket,tryResult};
})();
if(typeof module!=='undefined')module.exports=Game;

