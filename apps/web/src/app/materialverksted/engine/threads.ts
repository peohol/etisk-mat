"use client";

import { JOBS, type JobInput, type JobName, type JobOutput, type JobReply } from "./worker";

/* Fordeler arbeidet på et par tråder. Kan ikke nettleseren bruke tråder, gjøres det på siden i stedet. */

interface Thread {
  worker: Worker;
  waiting: Map<number, { resolve: (output: unknown) => void; reject: (error: Error) => void }>;
}
const MAX_THREADS = 3;
let threads: Thread[] | null = null;
let next = 0;

function start(): Thread {
  const worker = new Worker(new URL("./worker.ts", import.meta.url));
  const thread: Thread = { worker, waiting: new Map() };
  worker.onmessage = ({ data }: MessageEvent<JobReply>) => {
    const job = thread.waiting.get(data.id);
    thread.waiting.delete(data.id);
    if ("failed" in data) job?.reject(new Error("Arbeidet feilet i tråden."));
    else job?.resolve(data.output);
  };
  worker.onerror = () => {
    threads = (threads ?? []).filter((other) => other !== thread);
    for (const job of thread.waiting.values()) job.reject(new Error("Tråden stoppet."));
  };
  return thread;
}

function ready(): Thread[] {
  if (threads) return threads;
  try {
    const count = Math.min(MAX_THREADS, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
    threads = Array.from({ length: count }, start);
  } catch {
    threads = [];
  }
  return threads;
}

export async function run<Name extends JobName>(
  name: Name,
  input: JobInput<Name>,
): Promise<JobOutput<Name>> {
  const onPage = () => (JOBS[name] as (input: JobInput<Name>) => Promise<JobOutput<Name>>)(input);
  const [thread] = [...ready()].sort((a, b) => a.waiting.size - b.waiting.size);
  if (!thread) return onPage();
  next += 1;
  const id = next;
  return new Promise<JobOutput<Name>>((resolve, reject) => {
    thread.waiting.set(id, { resolve: resolve as (output: unknown) => void, reject });
    thread.worker.postMessage({ id, name, input });
  }).catch(onPage);
}
