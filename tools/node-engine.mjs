// Runs the bundled Stockfish under Node and exposes the same worker-like
// interface the browser uses, so js/engine.js can be tested outside a browser.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('../vendor/stockfish/stockfish-19-lite-single.js', import.meta.url));

export function nodeWorker() {
  const child = spawn(process.execPath, [path], { stdio: ['pipe', 'pipe', 'ignore'] });
  const worker = {
    onmessage: null,
    postMessage: (line) => child.stdin.write(line + '\n'),
    terminate: () => child.kill(),
  };
  createInterface({ input: child.stdout }).on('line', (data) => worker.onmessage?.({ data }));
  return worker;
}
