let solverThread, activeLookup;
function cancelSolver() {
  if (!activeLookup) return;
  solverThread.terminate();
  solverThread = null;
  activeLookup.reject(new Error('Position changed'));
  activeLookup = null;
}
function solverAdvice(position, history) {
  const seen = new Set(), repeated = new Map();
  for (const state of history) {
    const key = Game.key(state);
    if (seen.has(key)) repeated.set(key,state);
    seen.add(key);
  }
  if (!solverThread) {
    const thread = new Worker('solver.js');
    solverThread = thread;
    thread.onmessage = ({data}) => {
      if (thread !== solverThread || !activeLookup) return;
      const lookup = activeLookup;
      activeLookup = null;
      if (data.error) lookup.reject(new Error(data.error));
      else lookup.resolve(data);
    };
    thread.onerror = () => { if (thread === solverThread) cancelSolver(); };
  }
  return new Promise((resolve,reject) => {
    activeLookup = {resolve,reject};
    solverThread.postMessage({position, repeated:[...repeated.values()]});
  });
}
