// Runtime configuration from the URL query string, so one build serves every setup:
//
//   (default)            phone: front camera, mirrored, draws player shadows on screen
//   ?mode=projector      rear/USB camera beside the projector lens; real shadows, none drawn
//   ?source=sim          simulated players, no camera (desktop dev)
//   ?source=pointer      play with a mouse or finger instead of a camera
//   ?bot=1               simulated players really play (with ?source=sim)
//   ?players=1           number of simulated players
//   ?calibrate=1         tap the 4 corners of the projected image (projector mode)
//   ?hands=0             turn off hand tracking (fists grab and throw orbs)
//   ?model=lite|full     pose model (default: full, auto-switching to lite if too slow)
//   ?worker=0            run tracking on the main thread instead of a worker
//   ?camwidth=640            camera picture width to ask for (default 1280)
//   ?delegate=cpu        run the vision models on the CPU (WASM) instead of the GPU
//   ?gpu=0               simple 2D wall instead of the GPU one
//   ?quality=0..3        fix the detail level (0 best) instead of adapting
//   ?warp=0              don't carry the shadow forward to make up for camera delay
//   ?lead=20             extra camera delay to make up for, in ms (tune per device)
//   ?framing=0           don't zoom the picture to fit the players
//   ?simlag=70           delay of the simulated camera, in ms
//   ?debug=1             fps, inference time, landmarks
//   ?autostart=1         skip the tap-to-start screen (kiosk with autoplay allowed)
//   ?show=1              start tonight's show as soon as someone steps in
//   ?round=20            override every game's round length (testing)
//   ?game=<id>           skip the home screen and loop one game (orbs, keepup, echo, pour,
//                        silhouette, storm, volley, smash, paint, simon)
//   ?mirror=0|1  ?shadows=0|1  ?cam=user|environment   override mode defaults

export function parseConfig(search) {
  const p = new URLSearchParams(search);
  const flag = (key, fallback) => (p.has(key) ? p.get(key) !== '0' : fallback);
  const num = (key, fallback) => {
    const n = Number(p.get(key));
    return p.has(key) && Number.isFinite(n) && n > 0 ? n : fallback;
  };
  const mode = p.get('mode') === 'projector' ? 'projector' : 'phone';
  const phone = mode === 'phone';
  return {
    mode,
    source: ['sim', 'pointer'].includes(p.get('source')) ? p.get('source') : 'camera',
    bot: flag('bot', false),
    simLag: Math.min(300, Math.max(0, Number(p.get('simlag') ?? 70) || 0)) / 1000,
    simPlayers: Math.min(2, num('players', 2)),
    mirror: flag('mirror', phone),
    drawShadows: flag('shadows', phone),
    facingMode: p.get('cam') === 'environment' || p.get('cam') === 'user' ? p.get('cam') : phone ? 'user' : 'environment',
    camWidth: Math.min(1920, Math.max(320, num('camwidth', 1280))),
    calibrate: flag('calibrate', false),
    hands: flag('hands', true),
    model: ['lite', 'full'].includes(p.get('model')) ? p.get('model') : 'auto',
    worker: flag('worker', true) ? 'auto' : 'off',
    delegate: p.get('delegate') === 'cpu' ? 'cpu' : 'auto',
    gpu: flag('gpu', true),
    debug: flag('debug', false),
    autostart: flag('autostart', false),
    game: p.get('game') || null,
    show: flag('show', false),
    framing: flag('framing', phone),
    warp: flag('warp', true),
    lead: Math.min(200, Math.max(0, Number(p.get('lead')) || 0)) / 1000,
    quality: p.has('quality') ? Math.min(3, Math.max(0, Number(p.get('quality')) || 0)) : null,
    seed: num('seed', 0),
    film: flag('film', false),
    roundSeconds: num('round', 0),
    maxPlayers: 2,
  };
}
