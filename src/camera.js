// Opening the camera, and saying plainly what is wrong when it won't open.
//
// The order matters. Safari doesn't show its "allow the camera" question while a
// page is in full screen (WebKit bugs 244250 and 274820): the request then waits
// for an answer nobody was asked for. So full screen always comes after the camera.

const named = (name, message) => Object.assign(new Error(message), { name });
const after = (ms, value) => new Promise((resolve, reject) => { setTimeout(() => (value instanceof Error ? reject(value) : resolve(value)), ms); });

export const isApple = (nav = navigator) => /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);

// onWaiting: called once if the browser's question hasn't been answered for a while.
export async function openCamera(video, { facingMode, camWidth }, { onWaiting, patience = 6000, pictureWait = 10000 } = {}) {
  if (!window.isSecureContext) throw named('NotSecure', 'The camera needs a secure (https) address.');
  if (!navigator.mediaDevices?.getUserMedia) throw named('NoCameraHere', 'This browser has no camera access.');
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  const slow = setTimeout(() => onWaiting?.(), patience);
  let stream;
  try {
    // A sharper picture costs the pose model nothing (it shrinks it anyway) and gives
    // the hand model twice the pixels per hand. See docs/PROOFS.md.
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode, width: { ideal: camWidth }, height: { ideal: camWidth * 0.75 }, frameRate: { ideal: 30 } },
    }).catch((err) => {
      if (['NotAllowedError', 'NotFoundError', 'SecurityError'].includes(err?.name)) throw err;
      return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode } }); // any picture will do
    });
  } finally { clearTimeout(slow); }
  video.srcObject = stream;
  try {
    await Promise.race([video.play(), after(pictureWait, named('NoPicture', 'The camera opened but sent no picture.'))]);
  } catch (err) {
    closeCamera(video);
    throw err;
  }
}

export function closeCamera(video) { // don't leave the camera light on
  video.srcObject?.getTracks?.().forEach((t) => t.stop());
  video.srcObject = null;
}

// After a call, a lock or Control Center, a phone can end or pause the picture.
export async function reviveCamera(video, cfg) {
  const track = video.srcObject?.getVideoTracks?.()[0];
  if (!track) return;
  if (track.readyState === 'ended') await openCamera(video, cfg);
  else if (video.paused) await video.play();
}

// One or two sentences for the title screen. The short code at the end is for bug reports.
export function explain(err, { apple = false } = {}) {
  const allow = apple
    ? 'In Safari, tap the button beside the page address, find the settings for this website, set Camera to Allow and reload.'
    : 'Allow it for this page in your browser settings and reload.';
  const text = {
    NotAllowedError: `The camera is blocked for this page. ${allow}`,
    SecurityError: `The camera is blocked for this page. ${allow}`,
    NotSecure: 'The camera only works on a secure (https) address.',
    NoCameraHere: apple ? "This app can't open the camera. Open this page in Safari instead." : "This browser can't open the camera. Try Safari or Chrome.",
    NotFoundError: 'No camera found. You can play without one.',
    NotReadableError: 'Another app is using the camera. Close it and tap Start again.',
    NoPicture: 'The camera opened but sent no picture. Close other camera apps and tap Start again.',
  }[err?.name];
  if (text) return `${text} (${err.name})`;
  if (/fetch|import|load|network|script/i.test(String(err?.message))) return "The camera works, but the part that sees you didn't load. Check the internet connection and tap Start again.";
  return `Couldn't start: ${err?.message ?? err}`;
}
