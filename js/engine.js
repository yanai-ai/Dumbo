// Promise-based wrapper around the Stockfish worker (UCI protocol).

const browserWorker = () => new Worker(new URL('../vendor/stockfish/stockfish-19-lite-single.js', import.meta.url));

export class Engine {
  /** @param makeWorker lets the Node tools supply their own process. */
  constructor(makeWorker = browserWorker) {
    this.worker = makeWorker();
    this.queue = Promise.resolve();
    this.options = {};
    this.running = null;
    this.ready = new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : '';
        if (line === 'uciok') resolve();
        else this.read(line);
      };
      this.worker.onerror = (e) => {
        const err = new Error(e.message || 'The engine could not start.');
        reject(err);
        this.dead = true;
        this.worker.terminate();
        this.running?.reject(err);
        this.running = null;
      };
    });
    this.ready.catch(() => {});
    this.send('uci');
  }
  send(line) { this.worker.postMessage(line); }

  setOption(name, value) {
    if (this.options[name] === value) return;
    this.options[name] = value;
    this.send(`setoption name ${name} value ${value}`);
  }

  /**
   * Searches a position. Resolves to { best, lines } where each line is
   * { depth, cp | mate, pv: [uci…] } scored for the side to move.
   */
  analyze(fen, { depth, movetime, nodes, multipv = 1, elo = null, onInfo } = {}) {
    const ticket = { cancelled: false };
    const run = this.queue.then(async () => {
      await this.ready;
      if (ticket.cancelled) return { best: null, lines: [], cancelled: true };
      this.setOption('MultiPV', multipv);
      this.setOption('UCI_LimitStrength', elo != null);
      if (elo != null) this.setOption('UCI_Elo', elo);
      return new Promise((resolve, reject) => {
        this.running = { resolve, reject, onInfo, lines: [], ticket };
        this.send(`position fen ${fen}`);
        const limits = [depth && `depth ${depth}`, movetime && `movetime ${movetime}`, nodes && `nodes ${nodes}`].filter(Boolean);
        this.send('go ' + (limits.join(' ') || 'infinite'));
      });
    });
    this.pending = ticket;
    this.queue = run.catch(() => {});
    return run;
  }

  /** Ends the current search early; its promise still resolves. */
  stop() {
    if (this.pending) this.pending.cancelled = true;
    if (this.running) this.send('stop');
  }

  read(line) {
    const r = this.running;
    if (!r) return;
    if (line.startsWith('info ') && line.includes(' pv ') && !/(upper|lower)bound/.test(line)) {
      const num = (k) => { const m = line.match(new RegExp(` ${k} (-?\\d+)`)); return m ? +m[1] : undefined; };
      const i = (num('multipv') || 1) - 1;
      r.lines[i] = { depth: num('depth'), cp: num('score cp'), mate: num('score mate'), pv: line.split(' pv ')[1].trim().split(' ') };
      r.onInfo?.(r.lines.filter(Boolean));
    } else if (line.startsWith('bestmove')) {
      this.running = null;
      const best = line.split(' ')[1];
      r.resolve({ best: best && best !== '(none)' ? best : null, lines: r.lines.filter(Boolean), cancelled: r.ticket.cancelled });
    }
  }
  quit() { this.worker.terminate(); }
}

let shared = {};
/** Two engines at most: one for the opponent, one for analysis and hints. */
const get = (name) => (!shared[name] || shared[name].dead ? (shared[name] = new Engine()) : shared[name]);
export const botEngine = () => get('bot');
export const analysisEngine = () => get('analysis');

/** Score from White's side, given the FEN the line was searched from. */
export function whiteScore(line, fen) {
  if (!line) return { cp: 0 };
  const s = fen.split(' ')[1] === 'w' ? 1 : -1;
  return line.mate != null ? { mate: line.mate * s } : { cp: line.cp * s };
}
