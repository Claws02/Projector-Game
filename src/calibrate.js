// Projector setup: show the camera picture and have someone tap the four corners
// of the projected image in it. Saved on the device; done once per setup.

import { applyH, coverFit, invertH } from './mapping.js';

export function runCalibration({ canvas, video, key }) {
  const ctx = canvas.getContext('2d');
  const labels = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  const corners = [];
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = canvas.clientWidth * dpr;
  canvas.height = canvas.clientHeight * dpr;
  const fit = coverFit(video.videoWidth, video.videoHeight, canvas.width, canvas.height, false);
  const toCam = invertH(fit);

  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    corners.push(applyH(toCam, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height));
    if (corners.length < 4) return;
    try { localStorage.setItem(key, JSON.stringify(corners)); } catch { /* private mode: lasts until reload */ }
    const url = new URL(location.href);
    url.searchParams.delete('calibrate');
    location.replace(url);
  });

  (function draw() {
    const W = canvas.width;
    const H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(video, fit[2] * W, fit[5] * H, fit[0] * W, fit[4] * H);
    ctx.fillStyle = '#ffd08a';
    for (const [u, v] of corners) {
      const [s, t] = applyH(fit, u, v);
      ctx.beginPath();
      ctx.arc(s * W, t * H, 10 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    if (corners.length < 4) {
      ctx.font = `700 ${Math.round(H * 0.045)}px Outfit, system-ui`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(0, 0, W, H * 0.09);
      ctx.fillStyle = '#fff';
      ctx.fillText(`Tap the projected image's ${labels[corners.length]} corner`, W / 2, H * 0.06);
      requestAnimationFrame(draw);
    }
  })();
}
