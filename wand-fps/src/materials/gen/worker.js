// Texture-generation worker. Pure CPU; results are deterministic (rngFor keys
// only), so scheduling order across workers never changes the pixels.
import { generate } from './index.js';
import { detail, macro3d } from './misc.js';

export function runJob(job) {
  if (job.kind === 'set') {
    const r = generate(job.name, job.q);
    const transfer = [r.alb.buffer, r.nrm.buffer];
    for (const m of r.mips || []) transfer.push(m.alb.buffer, m.nrm.buffer);
    return { r, transfer };
  }
  if (job.kind === 'detail') {
    const r = detail(job.q, job.name);
    return { r, transfer: [r.nrm.buffer] };
  }
  const r = macro3d(job.q);
  return { r, transfer: [r.data.buffer] };
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  self.onmessage = (e) => {
    const job = e.data;
    if (job.kind === 'ping') { self.postMessage({ id: -1, ok: true }); return; }      // ("I am running")
    try {
      const { r, transfer } = runJob(job);
      self.postMessage({ id: job.id, ok: true, r }, transfer);
    } catch (err) {
      self.postMessage({ id: job.id, ok: false, error: String((err && err.stack) || err) });
    }
  };
}
