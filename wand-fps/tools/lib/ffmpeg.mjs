// ffmpeg helpers shared by strip.mjs and record.mjs.
import { spawn } from 'node:child_process';

export function ffmpeg(args, { stdin = null } = {}) {
  return new Promise((ok, no) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: [stdin ? 'pipe' : 'ignore', 'inherit', 'pipe'] });
    let err = ''; p.stderr.on('data', (d) => { err += d; });
    p.on('error', no);
    p.on('exit', (c) => (c ? no(new Error(`ffmpeg exit ${c}: ${err.slice(-600)}`)) : ok()));
    if (stdin) { p.stdin.on('error', () => {}); stdin(p.stdin).then(() => p.stdin.end(), (e) => { p.kill(); no(e); }); }
  });
}

/** H.264 that every browser, Windows player and chat preview opens; BT.709 so colours match the page. */
export const h264 = ({ crf = 17, preset = 'medium', jpeg = false } = {}) => [
  '-vf', `pad=ceil(iw/2)*2:ceil(ih/2)*2,scale=${jpeg ? 'in_color_matrix=bt601:in_range=pc:' : ''}out_color_matrix=bt709:out_range=tv,format=yuv420p`,
  '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart',
];
