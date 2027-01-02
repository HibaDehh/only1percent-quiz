// Renders one quiz into a vertical 1080x1920 MP4 with free tools only:
// Chromium (overlays + fallback backgrounds), Piper (voice), ffmpeg (assembly).
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const puppeteer = require('puppeteer-core');

const W = 1080, H = 1920, FPS = 30;
const CHROME = process.env.CHROME_PATH || '/usr/bin/chromium';
const PIPER_VOICE = process.env.PIPER_VOICE || '/voices/en_US-lessac-medium.onnx';
const TTS = process.env.TTS || 'piper'; // 'kokoro' (natural), 'piper' (fallback) or 'mock' (beep, for local tests)
const IMAGES = process.env.IMAGES || 'pollinations'; // 'pollinations' or 'none'
const L = ['A', 'B', 'C'];

const run = (cmd, args, opts = {}) => new Promise((res, rej) =>
  execFile(cmd, args, { maxBuffer: 1 << 26, ...opts }, (err, stdout, stderr) =>
    err ? rej(new Error(cmd + ' failed: ' + (stderr || err.message).slice(-1500))) : res(stdout)));

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const CSS = `*{box-sizing:border-box;margin:0;padding:0}html,body{background:transparent}
body{width:${W}px;height:${H}px;font-family:Montserrat,'DejaVu Sans',Arial,sans-serif;position:relative;overflow:hidden}
.abs{position:absolute}
.shade{inset:0;background:linear-gradient(180deg,rgba(0,0,0,.6) 0%,rgba(0,0,0,0) 30%,rgba(0,0,0,0) 48%,rgba(0,0,0,.78) 100%)}
.pill{top:80px;left:50%;transform:translateX(-50%);background:#FFD60A;color:#111;font-weight:900;font-size:40px;letter-spacing:2px;padding:14px 36px;border-radius:999px;white-space:nowrap;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.dots{top:170px;left:0;right:0;display:flex;justify-content:center;gap:18px}
.dot{width:26px;height:26px;border-radius:50%;background:rgba(255,255,255,.4)}
.dot.on{background:#FFD60A;transform:scale(1.25)}.dot.done{background:#fff}
.q{top:240px;left:60px;right:60px;background:#fff;color:#111;border-radius:44px;padding:46px 50px;font-weight:800;font-size:64px;line-height:1.15;text-align:center;box-shadow:0 16px 40px rgba(0,0,0,.4)}
.opts{top:1120px;left:60px;right:60px}
.opt{height:172px;margin-bottom:28px;background:rgba(255,255,255,.96);border-radius:40px;display:flex;align-items:center;padding:0 40px;font-weight:800;font-size:58px;color:#111;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.b{width:104px;height:104px;border-radius:50%;background:#111;color:#FFD60A;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:54px;margin-right:36px;flex:none}
.opt.ok{background:#22C55E;color:#fff;transform:scale(1.04)}.opt.ok .b{background:#fff;color:#16A34A}.opt.no{opacity:.4}
.count{top:700px;left:50%;transform:translateX(-50%);width:320px;height:320px;border-radius:50%;background:#FFD60A;border:14px solid #fff;color:#111;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:200px;box-shadow:0 16px 50px rgba(0,0,0,.5)}
.fact{top:720px;left:80px;right:80px;background:rgba(17,17,17,.9);border:6px solid #22C55E;color:#fff;border-radius:36px;padding:34px 40px;font-weight:700;font-size:48px;line-height:1.25;text-align:center}
.fact span{display:block;color:#22C55E;font-weight:900;font-size:40px;letter-spacing:3px;margin-bottom:12px}
.big{left:70px;right:70px;border-radius:48px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.5)}`;

const page = body => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${body}</body></html>`;
const BRAND = () => `<div class='abs shade'></div><div class='abs pill'>${esc(process.env.BRAND || 'ONLY 1% GET THIS')}</div>`;
const dots = n => "<div class='abs dots'>" + [0, 1, 2, 3, 4].map(i => `<div class='dot ${i < n ? 'done' : i === n ? 'on' : ''}'></div>`).join('') + '</div>';
const qLayer = (q, n, total, state) => BRAND() + (total === 5 ? dots(n) : '') +
  `<div class='abs q'>${esc(q.question)}</div><div class='abs opts'>` +
  q.options.map((o, i) => `<div class='opt ${state === 'reveal' ? (i === q.answer_index ? 'ok' : 'no') : ''}'><div class='b'>${L[i]}</div>${esc(o)}</div>`).join('') + '</div>' +
  (state === 'reveal' ? `<div class='abs fact'><span>CORRECT ANSWER</span>${esc(q.reveal)}</div>` : '');
const countLayer = t => `<div class='abs count'>${t}</div>`;
const introLayer = quiz => BRAND() +
  `<div class='abs big' style='top:640px;background:#FFD60A;color:#111;padding:60px 50px;transform:rotate(-2deg);font-weight:900;font-size:104px;line-height:1.05'>${esc(quiz.hook)}</div>` +
  `<div class='abs' style='top:1120px;left:0;right:0;text-align:center;color:#fff;font-weight:800;font-size:52px;text-shadow:0 4px 18px rgba(0,0,0,.8)'>${quiz.questions.length} questions &middot; 3 seconds each</div>`;
const outroLayer = () => BRAND() +
  `<div class='abs big' style='top:620px;background:#fff;color:#111;padding:56px 50px'><div style='font-weight:900;font-size:92px;line-height:1.05'>How many did you get?</div><div style='margin-top:30px;font-weight:800;font-size:54px;color:#16A34A'>Comment your score!</div></div>` +
  `<div class='abs' style='top:1240px;left:50%;transform:translateX(-50%);background:#FFD60A;color:#111;font-weight:900;font-size:48px;padding:22px 44px;border-radius:999px;white-space:nowrap'>Follow for a new quiz daily</div>`;

// Colourful fallback background (used when AI image download fails)
const PALETTES = [['#7c3aed', '#db2777'], ['#0ea5e9', '#22c55e'], ['#f97316', '#e11d48'], ['#4f46e5', '#06b6d4'], ['#16a34a', '#facc15'], ['#9333ea', '#3b82f6']];
const fallbackBg = i => { const [a, b] = PALETTES[i % PALETTES.length];
  return page(`<div class='abs' style='inset:0;background:linear-gradient(160deg,${a},${b})'></div>` +
    [...Array(14)].map((_, k) => `<div class='abs' style='left:${(k * 137) % 1000}px;top:${(k * 263) % 1850}px;width:${120 + (k * 53) % 220}px;height:${120 + (k * 53) % 220}px;border-radius:50%;background:rgba(255,255,255,${0.06 + (k % 4) * 0.03})'></div>`).join('')); };

// Real photo from Pexels (free API, commercial use allowed). Used when PEXELS_API_KEY is set.
const STOP = new Set(['a', 'an', 'the', 'with', 'of', 'on', 'in', 'at', 'by', 'and', 'over', 'into', 'its', 'cartoon', 'cute', 'friendly', 'colorful', 'bright', 'glowing']);
async function fetchPexels(prompt, seed, file) {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return false;
  const words = prompt.split(',')[0].toLowerCase().replace(/[^a-z0-9 -]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));
  for (const query of [words.slice(0, 4).join(' '), words.slice(0, 2).join(' ')]) {
    try {
      const r = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=10`, { headers: { Authorization: key } });
      if (!r.ok) throw new Error('pexels ' + r.status);
      const photos = (await r.json()).photos || [];
      if (!photos.length) continue;
      const p = photos[seed % photos.length];
      const img = await fetch(`${p.src.original}?auto=compress&cs=tinysrgb&fit=crop&w=${W}&h=${H}`);
      if (!img.ok) throw new Error('pexels image ' + img.status);
      fs.writeFileSync(file, Buffer.from(await img.arrayBuffer()));
      console.log(`photo for "${query}": pexels #${p.id}`);
      return true;
    } catch (e) { console.warn('pexels failed:', e.message); }
  }
  return false;
}

// Real photo from Pixabay (free API, commercial use allowed). Used when PIXABAY_API_KEY is set.
async function fetchPixabay(prompt, seed, file) {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return false;
  const words = prompt.split(',')[0].toLowerCase().replace(/[^a-z0-9 -]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));
  for (const query of [words.slice(0, 4).join(' '), words.slice(0, 2).join(' ')]) {
    try {
      const r = await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&image_type=photo&orientation=vertical&safesearch=true&per_page=10`);
      if (!r.ok) throw new Error('pixabay ' + r.status);
      const hits = (await r.json()).hits || [];
      if (!hits.length) continue;
      const h = hits[seed % hits.length];
      const img = await fetch(h.largeImageURL);
      if (!img.ok) throw new Error('pixabay image ' + img.status);
      fs.writeFileSync(file, Buffer.from(await img.arrayBuffer()));
      console.log(`photo for "${query}": pixabay #${h.id}`);
      return true;
    } catch (e) { console.warn('pixabay failed:', e.message); }
  }
  return false;
}

async function fetchImage(prompt, seed, file) {
  if (IMAGES === 'none') return false;
  if (await fetchPixabay(prompt, seed, file)) return true;
  if (await fetchPexels(prompt, seed, file)) return true;
  if (process.env.PIXABAY_API_KEY || process.env.PEXELS_API_KEY || IMAGES !== 'pollinations-legacy') return false; // Pollinations now asks for payment
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${W}&height=${H}&nologo=true&seed=${seed}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 90000);
      const r = await fetch(url, { signal: ctrl.signal }); clearTimeout(t);
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) throw new Error('bad response ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 20000) throw new Error('image too small');
      fs.writeFileSync(file, buf); return true;
    } catch (e) { console.warn('image attempt failed:', e.message); }
  }
  return false;
}

async function tts(text, file) {
  if (TTS === 'mock') { // local test: a short tone instead of speech
    const dur = Math.max(1.5, text.split(/\s+/).length * 0.33);
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `sine=frequency=330:duration=${dur}`, '-ar', '22050', '-ac', '1', file]);
  } else {
    const txt = file.replace(/\.wav$/, '.txt');
    fs.writeFileSync(txt, text);
    let done = false;
    if (TTS === 'kokoro') {
      try { await run('python3', [path.join(__dirname, 'tools', 'tts.py'), txt, file]); done = true; }
      catch (e) { console.warn('kokoro failed, using piper:', String(e.message || e).slice(0, 200)); }
    }
    if (!done) await run('python3', ['-m', 'piper', '-m', PIPER_VOICE, '--length-scale', '0.9', '-i', txt, '-f', file]);
  }
  return duration(file);
}
async function duration(file) {
  const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]);
  return parseFloat(out);
}

// One "block" = one background image + timed overlays + one audio track.
async function renderBlock(browser, dir, idx, bgFile, layers, audioParts, total) {
  const pg = await browser.newPage();
  await pg.setViewport({ width: W, height: H });
  const pngs = [];
  for (let i = 0; i < layers.length; i++) {
    await pg.setContent(page(layers[i].html), { waitUntil: 'load' });
    await pg.evaluate(() => document.fonts.ready);
    const f = path.join(dir, `b${idx}_l${i}.png`);
    await pg.screenshot({ path: f, omitBackground: true });
    pngs.push(f);
  }
  await pg.close();
  // audio: place each part at its start time
  const aIn = [], aF = [];
  audioParts.forEach((p, i) => { aIn.push('-i', p.file); aF.push(`[${i}:a]aresample=44100,adelay=${Math.round(p.start * 1000)}:all=1[a${i}]`); });
  const audioFile = path.join(dir, `b${idx}.wav`);
  const mix = aF.join(';') + ';' + audioParts.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${audioParts.length}:normalize=0,apad,atrim=0:${total.toFixed(2)}[out]`;
  await run('ffmpeg', ['-y', ...aIn, '-filter_complex', mix, '-map', '[out]', '-ac', '2', audioFile]);
  // video: slowly zooming background + overlays enabled in their time windows (with quick fade-in)
  const inputs = ['-loop', '1', '-framerate', String(FPS), '-t', total.toFixed(2), '-i', bgFile];
  pngs.forEach(f => inputs.push('-loop', '1', '-framerate', String(FPS), '-t', total.toFixed(2), '-i', f));
  inputs.push('-i', audioFile);
  let fc = `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},scale=1210:2150,` +
    `crop=${W}:${H}:x='(in_w-out_w)/2+sin(t/3)*30':y='(in_h-out_h)/2+t*4',setsar=1[v0]`;
  let last = 'v0';
  layers.forEach((l, i) => {
    const end = l.end ?? total;
    fc += `;[${i + 1}:v]format=rgba,fade=in:st=${l.start}:d=0.2:alpha=1[o${i}]`;
    fc += `;[${last}][o${i}]overlay=0:0:enable='between(t,${l.start},${end})'[v${i + 1}]`;
    last = `v${i + 1}`;
  });
  const out = path.join(dir, `block${String(idx).padStart(2, '0')}.mp4`);
  await run('ffmpeg', ['-y', ...inputs, '-filter_complex', fc, '-map', `[${last}]`, '-map', `${pngs.length + 1}:a`,
    '-t', total.toFixed(2), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', out]);
  return out;
}

async function renderQuiz(quiz, outFile, workDir) {
  fs.mkdirSync(workDir, { recursive: true });
  const STYLE = ', bright colorful 3D cartoon style, playful, high detail, vibrant lighting, no text, no letters';
  const browser = await puppeteer.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
  try {
    // backgrounds (downloaded in parallel)
    // cover (intro) = a photo of the quiz's own topic, so every video looks different on the profile grid
    const quizSeed = [...quiz.hook].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    const cover = quiz.cover_prompt || quiz.questions[0].image_prompt;
    const prompts = [cover, ...quiz.questions.map(q => q.image_prompt), quiz.questions[quiz.questions.length - 1].image_prompt];
    const seeds = [quizSeed + 3, ...quiz.questions.map((_, i) => 1001 + i), quizSeed + 7];
    const bgFiles = await Promise.all(prompts.map(async (p, i) => {
      const f = path.join(workDir, `bg${i}.jpg`);
      if (await fetchImage(p + STYLE, seeds[i], f)) return f;
      const pg = await browser.newPage(); await pg.setViewport({ width: W, height: H });
      await pg.setContent(fallbackBg(i)); const pf = path.join(workDir, `bg${i}.png`);
      await pg.screenshot({ path: pf }); await pg.close(); return pf;
    }));
    // sound effects
    const tick = path.join(workDir, 'tick.wav'), ding = path.join(workDir, 'ding.wav');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*1100*t)*exp(-30*t)':d=0.25", tick]);
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', "aevalsrc='0.4*(sin(2*PI*880*t)+sin(2*PI*1320*t))*exp(-6*t)':d=0.8", ding]);

    const blocks = [];
    const n = quiz.questions.length;
    // intro
    const vIntro = path.join(workDir, 'v_intro.wav');
    const dIntro = await tts(`${quiz.hook}. ${n} questions, three seconds each. Go!`, vIntro);
    blocks.push(await renderBlock(browser, workDir, 0, bgFiles[0], [{ html: introLayer(quiz), start: 0 }], [{ file: vIntro, start: 0.2 }], dIntro + 0.8));
    // questions
    for (let i = 0; i < n; i++) {
      const q = quiz.questions[i];
      const vQ = path.join(workDir, `v_q${i}.wav`), vR = path.join(workDir, `v_r${i}.wav`);
      const dQ = await tts(`Question ${i + 1}. ${q.question}`, vQ);
      const dR = await tts(q.reveal, vR);
      const tCount = dQ + 0.5, tReveal = tCount + 3, total = tReveal + dR + 1.0;
      const layers = [
        { html: qLayer(q, i, n, 'ask'), start: 0, end: tReveal },
        { html: countLayer('3'), start: tCount, end: tCount + 1 },
        { html: countLayer('2'), start: tCount + 1, end: tCount + 2 },
        { html: countLayer('1'), start: tCount + 2, end: tCount + 3 },
        { html: qLayer(q, i, n, 'reveal'), start: tReveal }
      ];
      const audio = [{ file: vQ, start: 0.2 }, { file: tick, start: tCount }, { file: tick, start: tCount + 1 }, { file: tick, start: tCount + 2 },
        { file: ding, start: tReveal }, { file: vR, start: tReveal + 0.3 }];
      blocks.push(await renderBlock(browser, workDir, i + 1, bgFiles[i + 1], layers, audio, total));
    }
    // outro
    const vOut = path.join(workDir, 'v_outro.wav');
    const dOut = await tts('How many did you get? Comment your score, and follow for a new quiz every day!', vOut);
    blocks.push(await renderBlock(browser, workDir, n + 1, bgFiles[n + 1], [{ html: outroLayer(), start: 0 }], [{ file: vOut, start: 0.2 }], dOut + 1.2));

    const list = path.join(workDir, 'list.txt');
    fs.writeFileSync(list, blocks.map(b => `file '${b}'`).join('\n'));
    await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', outFile]);
    return duration(outFile);
  } finally {
    await browser.close();
  }
}

module.exports = { renderQuiz };
