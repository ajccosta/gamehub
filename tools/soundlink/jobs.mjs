// Spreads work over a few workers. A script calls runJobs(import.meta.url, jobs) and, when `inWorker`, serve(job => result).
import { isMainThread, parentPort, Worker } from "node:worker_threads";
export const inWorker = !isMainThread;
export const serve = work => parentPort.on("message", job => parentPort.postMessage(work(job)));
export async function runJobs(url, jobs, most = 7) {
  const done = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(most, jobs.length) }, () => new Promise((yes, no) => {
    const worker = new Worker(new URL(url), { argv: process.argv.slice(2) });
    let mine;
    const give = () => { mine = next++; if (mine < jobs.length) worker.postMessage(jobs[mine]); else worker.terminate().then(yes); };
    worker.on("message", result => { done[mine] = result; give(); }).on("error", no);
    give();
  })));
  return done;
}
export const isMain = url => isMainThread && process.argv[1] && new URL(url).pathname === encodeURI(process.argv[1]);
export const arg = (name, otherwise) => { const i = process.argv.indexOf("--" + name); return i < 0 ? otherwise : process.argv[i + 1]; };
