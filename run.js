// Daily job: pick today's quiz -> render MP4 -> publish it as a GitHub release asset -> post to TikTok via Zernio.
// Env: ZERNIO_API_KEY, ZERNIO_ACCOUNT_ID, GITHUB_REPOSITORY, GH_TOKEN (set by the workflow)
//      DRY_RUN=true  -> render + upload, but don't post to TikTok
//      QUIZ_INDEX=n  -> force a quiz (0-29) instead of the daily rotation
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { renderQuiz } = require('./render');

const QUIZZES = require('./quizzes.json');
const START = Date.UTC(2026, 11, 26); // Dec 26 2026 = first day of the rotation
const START_INDEX = 15;               // two posts a day: Dec 26 evening = quiz 16 (0-based), then +1 per post
const MIDDAY_HOUR_UTC = 15;           // runs before 15:00 UTC are the midday post, later ones the evening post
const RELEASE_TAG = 'videos';
const KEEP_VIDEOS = 14;

const CAPTION = q => `${q.hook} \u{1F9E0} How many did you get? Comment your score \u{1F447} ` +
  `#quiz #trivia #fyp #generalknowledge #brainteaser #only1percent #${q.category.toLowerCase().replace(/[^a-z]/g, '')}`;

const gh = args => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function todaysIndex() {
  if (process.env.QUIZ_INDEX) return Number(process.env.QUIZ_INDEX) % QUIZZES.length;
  const days = Math.floor((Date.now() - START) / 86400000);
  const slot = new Date().getUTCHours() < MIDDAY_HOUR_UTC ? 0 : 1;
  const n = START_INDEX + days * 2 + slot;
  return ((n % QUIZZES.length) + QUIZZES.length) % QUIZZES.length;
}

function publish(file, name) {
  const repo = process.env.GITHUB_REPOSITORY;
  try { gh(['release', 'view', RELEASE_TAG, '-R', repo]); }
  catch { gh(['release', 'create', RELEASE_TAG, '-R', repo, '--title', 'Quiz videos', '--notes', 'Daily quiz videos (auto-generated).']); }
  gh(['release', 'upload', RELEASE_TAG, file, '-R', repo, '--clobber']);
  // keep the release tidy: delete the oldest videos beyond KEEP_VIDEOS
  try {
    const assets = JSON.parse(gh(['release', 'view', RELEASE_TAG, '-R', repo, '--json', 'assets'])).assets
      .filter(a => a.name.endsWith('.mp4')).sort((a, b) => a.name.localeCompare(b.name));
    for (const a of assets.slice(0, Math.max(0, assets.length - KEEP_VIDEOS)))
      gh(['release', 'delete-asset', RELEASE_TAG, a.name, '-R', repo, '-y']);
  } catch (e) { console.warn('cleanup skipped:', e.message); }
  return `https://github.com/${repo}/releases/download/${RELEASE_TAG}/${name}`;
}

async function postToTikTok(videoUrl, caption) {
  const r = await fetch('https://zernio.com/api/v1/posts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.ZERNIO_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content: caption,
      mediaItems: [{ type: 'video', url: videoUrl }],
      platforms: [{ platform: 'tiktok', accountId: process.env.ZERNIO_ACCOUNT_ID }],
      tiktokSettings: { privacy_level: 'PUBLIC_TO_EVERYONE', allow_comment: true, allow_duet: true, allow_stitch: true,
        content_preview_confirmed: true, express_consent_given: true },
      publishNow: true
    })
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Zernio ${r.status}: ${text.slice(0, 500)}`);
  return text;
}

(async () => {
  const idx = todaysIndex();
  const quiz = QUIZZES[idx];
  const date = new Date().toISOString().slice(0, 13).replace('T', '-'); // e.g. 2026-12-27-12
  const name = `quiz-${date}-${String(idx + 1).padStart(2, '0')}.mp4`;
  const out = path.resolve('out', name);
  fs.mkdirSync('out', { recursive: true });
  console.log(`Quiz #${idx + 1}: ${quiz.hook}`);

  const dur = await renderQuiz(quiz, out, path.resolve('work'));
  console.log(`Rendered ${name} (${dur.toFixed(1)} s)`);

  if (process.env.LOCAL_ONLY === 'true') return;
  const url = publish(out, name);
  console.log('Video URL:', url);

  if (process.env.DRY_RUN === 'true') { console.log('DRY_RUN: not posting to TikTok'); return; }
  const res = await postToTikTok(url, CAPTION(quiz));
  console.log('Posted to TikTok via Zernio:', res.slice(0, 300));
})().catch(e => { console.error(e); process.exit(1); });
