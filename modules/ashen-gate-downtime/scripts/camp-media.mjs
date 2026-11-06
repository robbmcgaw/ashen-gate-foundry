/**
 * The campsite background: one picture or one video (webm, mp4, m4v, ogv), plus an optional poster picture. Pure: no DOM, no Foundry globals.
 * `camp.image` may be an image or a video; `camp.poster` is always an image. Paths are plain file paths: no markup characters.
 */
export const IMAGE_EXTENSIONS = Object.freeze(['webp', 'png', 'jpg', 'jpeg', 'gif', 'avif', 'svg']);
export const VIDEO_EXTENSIONS = Object.freeze(['webm', 'mp4', 'm4v', 'ogv']);
export const MAX_PATH = 300;
/** Above this a video is called large in GM Setup. A warning only: a large file is never refused. */
export const LARGE_VIDEO_BYTES = 50 * 1024 * 1024;

const BAD = /[<>"\u0000-\u001f]/;
export const extensionOf = path => { const m = /\.([A-Za-z0-9]+)$/.exec(String(path ?? '').split(/[?#]/)[0]); return m ? m[1].toLowerCase() : ''; };
export const isVideoPath = path => VIDEO_EXTENSIONS.includes(extensionOf(path));
export const isImagePath = path => IMAGE_EXTENSIONS.includes(extensionOf(path));
/** True when the text is safe to keep as a path at all (reading never throws; this only decides what is kept). */
export const cleanPath = v => typeof v === 'string' && v.length <= MAX_PATH && !BAD.test(v);

/** Problems with the chosen picture/video and poster, as plain sentences. Empty = fine. An empty path means "none". */
export function mediaProblems(image, poster) {
  const e = [];
  if (typeof image !== 'string' || image.length > MAX_PATH) e.push(`Campsite picture: the file path is longer than ${MAX_PATH} characters. Choose a file from the Assets Library.`);
  else if (BAD.test(image)) e.push('Campsite picture: the file path has characters that are not allowed (< > "). Choose a file from the Assets Library.');
  else if (image && !isImagePath(image) && !isVideoPath(image)) e.push('Campsite picture: choose an image (webp, png, jpg, gif, avif, svg) or a video (webm, mp4, m4v or ogv).');
  if (typeof poster !== 'string' || poster.length > MAX_PATH) e.push(`Poster picture: the file path is longer than ${MAX_PATH} characters. Choose a file from the Assets Library.`);
  else if (BAD.test(poster)) e.push('Poster picture: the file path has characters that are not allowed (< > "). Choose a file from the Assets Library.');
  else if (poster && !isImagePath(poster)) e.push('Poster picture: choose an image (webp, png, jpg, gif, avif, svg), not a video.');
  return e;
}

/** The GM Setup note about a chosen video. bytes is the file size when it could be read, otherwise null. null result = not a video. */
export function videoNote({image, bytes}) {
  if (!isVideoPath(image)) return null;
  const mb = Number.isFinite(bytes) ? Math.round(bytes / (1024 * 1024)) : null;
  if (mb !== null && bytes > LARGE_VIDEO_BYTES) return {tone: 'warn', text: `This video is about ${mb} MB. A big video loads slowly for every player who opens the camp. A short compressed loop (a few MB to tens of MB) works much better. It will still be used as chosen.`};
  if (mb !== null) return {tone: 'info', text: `This video is about ${mb} MB. A short compressed loop, a few MB to tens of MB, loads fastest for every player.`};
  return {tone: 'info', text: 'The size of this video could not be read. Big videos load slowly for every player; a short compressed loop (a few MB to tens of MB) is recommended. A large file is never blocked.'};
}

/**
 * What the camp shows behind the panel. failed: {media, poster} (a file that could not be loaded). reducedMotion: the viewer asked for less movement.
 * Returns {kind: 'none' | 'image' | 'video', src, poster, still, note}.
 *   a video plays muted and looped; with reduced motion it is not played: the poster shows, or (no poster) the video's first frame (still: true).
 */
export function mediaPlan({image, poster = '', reducedMotion = false, failed = {}} = {}) {
  const none = note => ({kind: 'none', src: '', poster: '', still: false, note});
  if (!image || !cleanPath(image)) return none(image ? 'The campsite picture could not be loaded, so the places are listed.' : 'The GM has not chosen a campsite picture yet, so the places are listed.');
  const posterOk = Boolean(poster) && cleanPath(poster) && isImagePath(poster) && !failed.poster;
  if (!isVideoPath(image)) return failed.media ? none('The campsite picture could not be loaded, so the places are listed.') : {kind: 'image', src: image, poster: '', still: false, note: ''};
  if (failed.media) return posterOk ? {kind: 'image', src: poster, poster: '', still: true, note: 'The campsite video could not be played, so its poster picture is shown.'} : none('The campsite video could not be loaded, so the places are listed.');
  if (reducedMotion && posterOk) return {kind: 'image', src: poster, poster: '', still: true, note: ''};
  return {kind: 'video', src: image, poster: posterOk ? poster : '', still: reducedMotion, note: ''};
}
