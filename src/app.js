// The running game. Every render frame:
//   pipeline.poll -> new tracking sample? -> PlayerTracks (filter, predict)
//   -> framing (zoom to fit) -> ShadowField (warp, distance) -> hands
//   -> flow / home / game / demo -> renderer + sound
// Tracking samples arrive at camera rate from a worker; everything the player
// sees is predicted to render time.
//
// The app starts without a camera: the wall plays demos behind the title screen,
// and `connect()` plugs the players in once the camera and models are ready.

import { IDENTITY, applyH, coverFit, homographyFromCorners, invertH } from './mapping.js';
import { PlayerTracks } from './tracks.js';
import { ShadowField } from './field.js';
import { checkFraming, composeFraming, createFraming, frameGoal, measureBody, stepFraming, viewOf } from './framing.js';
import { Phase, createFlow, exitToHome, selectGame, stepFlow } from './game/flow.js';
import { createDemo, meOf } from './game/ghost.js';
import { nextStar, starsFor } from './game/stars.js';
import { ACT_SECONDS, SHOW_STARS, createShow, currentAct, finishAct, showStars, today } from './game/show.js';
import { patternText } from './game/patterns.js';
import { GAMES, availableGames, gameById } from './games/index.js';
import { createHome, stepHome } from './home.js';
import { COSTUMES, anchorsOf, anchorsOfFigure, changeCostume, costumeById, totalStars, unlocked } from './game/costumes.js';
import { solveFigure } from './tracker/figure.js';
import { HandStates, palmsFromPose } from './handstate.js';

const EXIT_HOLD = 1.6;
const DEMO_SECONDS = 6.5;     // countdown with a demo, for games not played much yet
const REEL_SECONDS = 9;       // per game when the wall shows itself off
const CHOICE_HOLD = 0.9;
const DRESS_HOLD = 0.6;       // s with a hand on your head to change costume

export function createApp({ cfg, renderer, audio, save, video, corners }) {
  const settings = save.settings;
  const rng = cfg.seed ? seeded(cfg.seed) : Math.random;
  const flow = createFlow();
  const handStates = new HandStates();
  const field = new ShadowField({ warp: cfg.warp });
  const framing = createFraming();
  const stats = { fps: 60, camFps: 0, inferMs: 0, handMs: 0, renderMs: 0, fieldMs: 0, leadMs: 0 };

  let pipeline = null;
  let frameSize = null;
  let handModel = cfg.hands;
  let tracks = new PlayerTracks({ max: cfg.maxPlayers, blend: !cfg.warp, extraLead: cfg.lead });
  let home = createHome(availableGames(handModel), { handModel });
  let cover = IDENTITY;
  let H = IDENTITY;
  let invH = IDENTITY;
  let slots = [];
  let players = 0;
  let game = null;
  let gameState = null;
  let roundPlayers = 1;
  let demo = null;
  let reel = null;        // { games, at } while "show me" runs, or with nobody here
  let show = null;
  let result = null;      // { ...game.result, stars, isBest, ... }
  let choices = null;
  let exit = 0;
  let exitArmed = true;
  let wake = 0;
  let paused = false;
  let time = 0;
  let lastSampleAt = 0;
  let lastCount = 0;
  let coach = { text: '', bad: 0, good: 0 };
  let odd = false;
  let saidHello = -Infinity;
  const dressing = [0, 0].map(() => ({ hold: 0, armed: true }));
  let anchors = [null, null];
  const lastNeck = [null, null];
  const walk = [0, 0];

  const mirror = cfg.mirror && cfg.source === 'camera';
  function remap() {
    renderer.resize();
    field.resize(renderer.aspect);
    home.layoutAspect = null;
    if (demo) startDemo(demo.game);
    refit();
  }
  function refit() {
    const f = frameSize?.();
    if (cfg.mode === 'projector') cover = corners ? homographyFromCorners(corners) : IDENTITY;
    else cover = f?.width ? coverFit(f.width, f.height, renderer.aspect, 1, mirror) : IDENTITY;
  }

  const blurbOf = (g, n = roundPlayers) => {
    if (g.id === 'smash' && !handModel) return g.batTip;
    if (g.id === 'volley' && n < 2) return g.soloTip;
    return g.duoTip && n >= 2 ? `${g.blurb} ${g.duoTip}` : g.blurb;
  };
  function startDemo(g) {
    demo = createDemo(g, { aspect: renderer.aspect, handModel, rng });
    demo.blurb = blurbOf(g, 1);
    demo.hint = patternText(g.pattern, handModel).toLowerCase();
    // With nobody here, the demo shows off the wardrobe too.
    demo.wear = flow.phase === Phase.ATTRACT ? COSTUMES[Math.floor(rng() * COSTUMES.length)] : null;
  }

  // ---- starting and ending rounds ---------------------------------------------

  function startGame(id, { act = false } = {}) {
    const g = gameById(id);
    if (!g) return false;
    const teach = (save.data.plays[id] ?? 0) < 2 && !cfg.game;
    const seconds = cfg.roundSeconds || (act && !g.finale ? ACT_SECONDS : g.duration);
    if (!selectGame(flow, id, seconds, teach ? DEMO_SECONDS : 3.2)) return false;
    game = g;
    roundPlayers = Math.max(1, players);
    gameState = g.create({ aspect: renderer.aspect, rng, players: roundPlayers, handModel });
    choices = null;
    result = null;
    reel = null;
    demo = null;
    if (teach) startDemo(g);
    lastCount = 0;
    audio.scene(g.scene);
    audio.intensity(0.3);
    audio.say(`${g.title}. ${blurbOf(g)}`, { gap: 1, show: false });
    return true;
  }

  function goHome() {
    game = null;
    gameState = null;
    demo = null;
    choices = null;
    reel = null;
    show = null;
    audio.scene('home');
    audio.intensity(0.25);
  }

  function startShow() {
    show = createShow(today(), availableGames(handModel));
    audio.say("Tonight's show! Five games, and then the Gloom.", { gap: 1 });
    startGame(currentAct(show), { act: true });
  }

  function endRound() {
    const r = game.result(gameState, roundPlayers);
    const stars = starsFor(game, r.value, roundPlayers, flow.duration);
    const had = totalStars(save.data.stars);
    const rec = save.record(game.id, roundPlayers, r.value, stars);
    result = { ...r, stars, isBest: rec.isBest, before: rec.before, toNext: nextStar(game, r.value, roundPlayers, flow.duration) };
    const won = unlocked(totalStars(save.data.stars)).filter((c) => c.stars > had).at(-1);
    if (won) { // wear it at once: that is how you find out
      result.costume = won.name;
      save.data.wear = roundPlayers >= 2 ? [won.id, won.id] : [won.id, save.data.wear[1]];
      save.write();
    }
    audio.play({ type: 'roundEnd' });
    audio.intensity(0.3);
    let more = false;
    if (show) {
      more = finishAct(show, stars);
      if (!more) save.recordShow(show.date, showStars(show));
    }
    const { aspect } = renderer;
    const r0 = Math.min(0.07, aspect * 0.15);
    const x = Math.max(r0 * 1.5, aspect * 0.2);
    choices = [
      { id: 'again', label: 'Again', color: '#8affc8', x, y: 0.535, r: r0, progress: 0 },
      { id: show && more ? 'next' : 'home', label: show && more ? 'Next' : 'Home', color: '#ffd08a', x: aspect - x, y: 0.535, r: r0, progress: 0 },
    ];
    if (show) choices = more ? [choices[1]] : [choices[1]];
    const said = [r.headline];
    if (game.stars && stars) said.push(`${stars} star${stars > 1 ? 's' : ''}!`);
    if (won) said.push(`New costume: ${won.name}!`);
    if (show && !more) said.push(`${showStars(show)} of ${SHOW_STARS} stars tonight.`);
    audio.say(said.join(' '), { gap: 0, show: false });
  }

  function choose(id) {
    if (id === 'again') startGame(game.id);
    else if (id === 'next' && show) startGame(currentAct(show), { act: true });
    else if (exitToHome(flow)) goHome();
  }

  function onFlowEvent(ev) {
    if (ev === 'wake') {
      audio.play({ type: 'wake' });
      goHome();
      if (cfg.game) startGame(cfg.game);
      else if (cfg.show) startShow();
      else if (time - saidHello > 60) {
        saidHello = time;
        audio.say("Raise both hands for tonight's show, or reach for a light.", { show: false });
      }
    } else if (ev === 'home') { // results are over
      if (show && currentAct(show)) startGame(currentAct(show), { act: true });
      else if (cfg.game) { const id = cfg.game; goHome(); startGame(id); } else goHome();
    } else if (ev === 'sleep') {
      audio.play({ type: 'sleep' });
      goHome();
      audio.intensity(0.1);
    } else if (ev === 'tick') audio.play({ type: 'tick' });
    else if (ev === 'roundStart') {
      if (players > roundPlayers) { // someone joined during the countdown
        roundPlayers = players;
        gameState = game.create({ aspect: renderer.aspect, rng, players: roundPlayers, handModel });
      }
      audio.play({ type: 'count', n: 0 });
      demo = null;
      renderer.clearEffects();
    } else if (ev === 'roundEnd') endRound();
  }

  function onEvent(ev) {
    if (!app.blind) renderer.emit(ev);
    audio.play(ev);
    if (ev.say) audio.say(ev.say, { gap: 0, show: !ev.shown });
    if (ev.type === 'select') startGame(ev.id);
    else if (ev.type === 'show') startShow();
    else if (ev.type === 'guide') reel = { games: availableGames(handModel), at: 0, left: 0, taught: true };
    else if (ev.type === 'hover') {
      const p = home.portals.find((q) => q.id === ev.id);
      audio.say(`${p.title}. ${p.hint}.`, { gap: 2, show: false });
    }
  }

  // Both hands of one player held above their head.
  function handsAreUp(hands, toWorld, speed = 0.6) {
    return slots.some((slot) => {
      const head = slot.det?.landmarks?.[0];
      const mine = hands.filter((h) => h.player === slot.id);
      return head && mine.length === 2 && mine.every((h) => h.y < toWorld(head.x, head.y).y - 0.03 && Math.hypot(h.vx, h.vy) < speed);
    });
  }

  // Dressing up: at home, a hand resting on your own head changes what you wear.
  function stepWardrobe(dt, hands) {
    const total = totalStars(save.data.stars);
    if (!unlocked(total).length) return;
    dressing.forEach((d, k) => {
      const a = anchors[k];
      const mine = a ? hands.filter((h) => h.player === k) : [];
      const [tx, ty] = a ? a.h(0, 0.05) : [0, 0];
      const on = mine.filter((h) => Math.hypot(h.x - tx, h.y - ty) < 0.105 * a.B && Math.hypot(h.vx, h.vy) < 0.5).length > 0;
      if (!on) { d.hold = Math.max(0, d.hold - dt * 2); if (d.hold === 0) d.armed = true; return; }
      if (!d.armed) return;
      d.hold += dt;
      if (d.hold < DRESS_HOLD) return;
      d.armed = false;
      d.hold = 0.01;
      const id = changeCostume(save.data.wear[k], total);
      save.data.wear[k] = id;
      save.write();
      onEvent({ type: 'dress', x: tx, y: ty, player: k, text: id ? costumeById(id).name : 'Just you' });
    });
  }

  // "Step back" and friends, only after a second of trouble so it never nags.
  function stepCoach(dt) {
    if (cfg.mode === 'projector' || !players) { coach = { text: '', bad: 0, good: 0 }; return; }
    const states = slots.filter((s) => s.active).map((s) => checkFraming(s.det.landmarks));
    const issue = states.find((s) => s !== 'ok');
    coach.bad = issue ? coach.bad + dt : 0;
    coach.good = issue ? 0 : coach.good + dt;
    if (coach.bad > 1.2) {
      const text = issue === 'back' ? 'Take a step back' : issue === 'down' ? 'Tilt the phone up a little' : 'Step into view';
      if (text !== coach.text) audio.say(text, { show: false, gap: 8 });
      coach.text = text;
    } else if (coach.good > 0.4) coach.text = '';
  }

  // ---- one frame ------------------------------------------------------------------

  function step(now, dt) {
    time = now;
    odd = !odd;
    if (flow.phase === Phase.ATTRACT && !players && odd && !cfg.film) { // idle wall: half the frames, half the power
      step.owed = (step.owed ?? 0) + dt;
    } else {
      dt += step.owed ?? 0;
      step.owed = 0;
    }
    const idleSkip = step.owed > 0;

    // Tracking sample (camera rate)?
    let handObs = [];
    if (pipeline) {
      drivePlayers(now);
      const sample = pipeline.poll(now);
      if (sample) {
        tracks.ingest(sample);
        if (sample.handObs) handObs = sample.handObs;
        stats.inferMs += (sample.inferMs - stats.inferMs) * 0.1;
        if (sample.handObs) stats.handMs += (sample.handMs - stats.handMs) * 0.2;
        if (lastSampleAt) stats.camFps += (1 / Math.max(1e-3, sample.time - lastSampleAt) - stats.camFps) * 0.1;
        lastSampleAt = sample.time;
      }
      if (lastSampleAt) stats.leadMs += ((now - lastSampleAt) * 1000 - stats.leadMs) * 0.05;
    }
    if (idleSkip) return;

    // Smoothed, predicted players at render time, mapped to the wall.
    const { aspect } = renderer;
    const raw = tracks.update(now, dt);
    if (cfg.framing && cfg.mode !== 'projector') {
      const bodies = raw.filter((s) => s.active).map((s) => measureBody(s.det.landmarks, cover, aspect)).filter(Boolean);
      const locked = flow.phase === Phase.PLAYING || (flow.phase === Phase.COUNTDOWN && flow.phaseTime > flow.countdown - 0.8);
      stepFraming(framing, frameGoal(bodies, aspect, viewOf(cover, aspect), game?.bodyScale), dt, locked);
      H = composeFraming(cover, framing, aspect);
    } else H = cover;
    invH = invertH(H);
    const toWorld = (u, v) => {
      const [s, t] = applyH(H, u, v);
      return { x: s * aspect, y: t };
    };
    slots = raw.map((sl) => (sl.active ? { ...sl, ...toWorld(sl.u, sl.v) } : sl));
    players = slots.filter((sl) => sl.active).length;
    const hands = handStates.update(
      palmsFromPose(slots).map((p) => ({ ...p, ...toWorld(p.u, p.v) })),
      handObs.map((o) => ({ ...o, ...toWorld(o.u, o.v) })),
      now, dt);
    const bodies = slots.filter((sl) => sl.active).map((sl) => ({ player: sl.id, x: sl.x, y: sl.y }));

    // Extra shadows: echoes, shapes to fill, the demo player.
    let extra = null;
    let stand = null;
    const inRound = game && (flow.phase === Phase.PLAYING || (flow.phase === Phase.COUNTDOWN && !demo));
    // While the wall shows how it's done, the players' own shadows step aside.
    const watching = Boolean(demo) && (flow.phase !== Phase.COUNTDOWN || flow.countdown - flow.phaseTime > 3);
    if (demo && !watching) demo = null;
    if (demo) ({ stand, extra } = demo.maps());
    else if (inRound) extra = game.shadowMap?.(gameState, field) ?? null;
    const t0 = performance.now();
    field.update({ slots: watching ? [] : slots, H, invH, dt, extra, stand });
    anchors = [0, 1].map((k) => (watching || !slots[k]?.active ? null : anchorsOf(slots[k], H, aspect, now)));
    anchors.forEach((a, k) => {
      if (!a) return;
      const x = a.neck.x; // how fast they walk, for tails and capes
      const v = lastNeck[k] !== null && dt > 0 ? (x - lastNeck[k]) / dt : 0;
      walk[k] += (Math.max(-1, Math.min(1, v)) - walk[k]) * Math.min(1, dt * 6);
      lastNeck[k] = x;
      a.vx = walk[k];
      a.small = Boolean(inRound); // folded wings while playing: they mustn't hide the game
      const c = costumeById(save.data.wear[k]);
      if (c) field.dress(k, c.make(a));
    });
    if (watching && demo.wear) field.dress(0, demo.wear.make(anchorsOfFigure(solveFigure(demo.ghost.person.body), now, demo.ghost.person.vx)));
    stats.fieldMs += (performance.now() - t0 - stats.fieldMs) * 0.05;

    const up = handsAreUp(hands, toWorld);
    const input = { dt, time: now, aspect, field, occ: (x, y) => field.occ(x, y), hands, bodies, players, rng, handsUp: up, handModel, song: cfg.film ? null : audio.position };
    stepCoach(dt);

    stepFlow(flow, { dt, present: players > 0 }).forEach(onFlowEvent);
    if (flow.phase === Phase.COUNTDOWN) {
      const n = Math.ceil(flow.countdown - flow.phaseTime);
      if (n !== lastCount && n > 0 && n <= 3) audio.play({ type: 'count', n });
      lastCount = n;
    }

    const active = flow.phase === Phase.HOME;
    if (active && reel?.taught) stepReel(dt, up);
    else if (active || flow.phase === Phase.ATTRACT) {
      if (active) {
        reel = null;
        demo = null;
        stepHome(home, input, { active }).forEach(onEvent);
        if (flow.phase === Phase.HOME && !up) stepWardrobe(dt, hands);
      } else {
        reel ??= { games: availableGames(handModel), at: Math.floor(rng() * 3), left: 0 };
        stepReel(dt, false);
      }
    } else if (flow.phase === Phase.PLAYING && !flow.held) {
      const events = game.step(gameState, input);
      events.forEach(onEvent);
      if (game.finished?.(gameState)) flow.timeLeft = Math.min(flow.timeLeft, 1e-3); // won: no need to wait for the clock
      const level = gameState.director?.level ?? Math.min(0.7, 0.25 + 0.5 * (1 - flow.timeLeft / flow.duration));
      audio.intensity(0.3 + 0.45 * level + 0.25 * renderer.energy + (flow.timeLeft < 10 ? 0.12 : 0));
    } else if (flow.phase === Phase.RESULTS && choices && flow.phaseTime > 1.4) {
      for (const c of choices) {
        const on = hands.some((h) => Math.hypot(h.x - c.x, h.y - c.y) < c.r * 1.25);
        c.progress = Math.max(0, Math.min(1, c.progress + (on ? dt / CHOICE_HOLD : -dt * 2)));
        if (c.progress >= 1) { audio.play({ type: 'select' }); choose(c.id); break; }
      }
    }
    if (demo && flow.phase !== Phase.PLAYING) demo.step(Math.min(dt, 1 / 30)).forEach((ev) => { if (!app.blind) renderer.emit(ev); });

    // Leaving a game: both hands up and still.
    if (flow.phase === Phase.PLAYING || flow.phase === Phase.COUNTDOWN) {
      const still = up && handsAreUp(hands, toWorld, 0.2); // painting or batting up high isn't leaving
      if (!up) exitArmed = true;
      // Silhouette and Echo ask for raised hands, so there it's the menu, or stepping out.
      exit = still && exitArmed && !game?.signature && flow.phaseTime > 1 ? exit + dt : Math.max(0, exit - dt * 3);
      if (exit >= EXIT_HOLD && exitToHome(flow)) {
        exit = 0;
        exitArmed = false;
        home.armed = false; // the same raised hands must not start the show
        audio.play({ type: 'exit' });
        goHome();
      }
      input.exit = exit / EXIT_HOLD;
    } else exit = 0;

    wake += ((flow.phase === Phase.ATTRACT ? 0.62 : 1) - wake) * Math.min(1, dt * 2.5);
    draw(dt, input, hands);
  }

  function stepReel(dt, up) {
    reel.left -= dt;
    if (up) { reel = null; demo = null; home.armed = false; return; }
    if (reel.left > 0 && demo) return;
    if (reel.taught && reel.at >= reel.games.length) { reel = null; demo = null; return; }
    const g = reel.games[reel.at % reel.games.length];
    reel.at += 1;
    reel.left = REEL_SECONDS;
    startDemo(g);
    renderer.clearEffects();
    if (reel.taught) audio.say(`${g.title}. ${demo.blurb}`, { gap: 0, show: false });
  }

  function draw(dt, input, hands) {
    if (app.blind) return; // tests skip the picture to get somewhere quickly
    const t0 = performance.now();
    const shown = demo && (flow.phase === Phase.ATTRACT || reel) ? demo.game : flow.phase === Phase.HOME ? null : game;
    const lit = (demo && !game ? demo.game : game)?.mapStyle === 'light' && field.live[2];
    renderer.draw({
      time, wake, slots, field, hands: demo ? [] : hands, flow, home, game, gameState, players: Math.max(players, flow.phase === Phase.PLAYING ? roundPlayers : 0), demo, reel: reel?.taught, ready: Boolean(pipeline),
      scene: shown?.scene ?? 'home', extraLight: lit, extraDark: Boolean((demo && !game ? demo.game : game)?.extraColor), extraColor: lit ? shapeColor(demo && !game ? demo.state : gameState) : (demo && !game ? demo.game : game)?.extraColor ?? '#cfc4ff',
      drawShadows: cfg.drawShadows || Boolean(demo),
      blurb: game ? blurbOf(game) : '', act: show && game ? game.finale ? 'The finale' : `Act ${Math.min(show.at + 1, show.acts.length)} of ${show.acts.length}` : '',
      result, canStar: Boolean(game?.stars) && result?.value !== null, starsWon: result?.stars ?? 0, isBest: result?.isBest, bestBefore: result?.before ?? 0,
      toNext: result?.toNext, choices: flow.phase === Phase.RESULTS ? choices : null,
      showTotal: show && flow.phase === Phase.RESULTS ? `Tonight: ${showStars(show)} star${showStars(show) === 1 ? '' : 's'}` : '', costume: result?.costume,
      info: { stars: save.data.stars, total: totalStars(save.data.stars), canDress: unlocked(totalStars(save.data.stars)).length > 0, showStars: SHOW_STARS, dressing: dressing.map((d, k) => (d.armed && d.hold > 0.05 && anchors[k] ? { at: anchors[k].h(0, 0.05), k: d.hold / DRESS_HOLD } : null)), coach: coach.text, show: { tonight: save.data.show.date === today(), stars: save.data.show.stars } },
      coach: coach.text, caption: audio.voice.caption, exitProgress: input.exit ?? 0,
      calm: settings.calm, beat: audio.beat, level: audio.ready ? 1 : 0,
      debug: cfg.debug, stats, trackerName: pipeline?.name ?? 'no camera', handTrackerName: pipeline?.handName, zoom: framing.k,
    }, dt);
    stats.renderMs += (performance.now() - t0 - stats.renderMs) * 0.05;
  }

  // Simulated players and the pointer need to know the wall to aim at it.
  function drivePlayers(now) {
    const { sim } = pipeline;
    if (!sim) return;
    const cam = sim.frame.width / sim.frame.height;
    const { aspect } = renderer;
    const toCam = (x, y) => { const [u, v] = applyH(invH, x / aspect, y); return { x: u * cam, y: v }; };
    if (pipeline.drive) {
      pipeline.toCam = toCam;
      pipeline.drive();
      return;
    }
    if (!cfg.bot) return;
    const scale = H[4]; // camera heights -> wall heights
    const toWall = (p) => { const [s, t] = applyH(H, p.x / cam, p.y); return { x: s * aspect, y: t }; };
    sim.people.forEach((p, k) => {
      const b = p.body;
      const body = { x: toWall({ x: b.x, y: 0 }).x, size: b.size * scale, floor: toWall({ x: 0, y: b.floor }).y, left: toWall(b.left), right: toWall(b.right) };
      const me = meOf(body, k, aspect, now);
      const goals = botGoals(me, k);
      const out = { signs: goals.signs, crouch: goals.crouch, lean: goals.lean, stance: goals.stance };
      if (goals.x !== undefined) out.x = toCam(goals.x, 0).x;
      if (goals.left) out.left = toCam(goals.left.x, goals.left.y);
      if (goals.right) out.right = toCam(goals.right.x, goals.right.y);
      sim.goals[k] = out;
    });
  }
  function botGoals(me, k) {
    if (flow.phase === Phase.PLAYING && game?.bot && !flow.held) {
      const g = game.bot(gameState, me) ?? {};
      // Two players share the wall: each keeps to their half unless the game says otherwise.
      if (players >= 2 && g.x !== undefined && !['volley', 'silhouette'].includes(game.id)) {
        const half = me.aspect / 2;
        g.x = k === 0 ? Math.min(g.x, half - 0.05) : Math.max(g.x, half + 0.05);
      }
      return g;
    }
    return { x: me.aspect * (sim2() ? (k === 0 ? 0.3 : 0.7) : 0.5) };
  }
  const sim2 = () => (pipeline?.sim?.people.length ?? 1) > 1;

  const app = {
    blind: false,
    flow, stats, field, framing,
    step, remap,
    connect(p, size) {
      pipeline = p;
      frameSize = size;
      handModel = Boolean(p.handName);
      home = createHome(availableGames(handModel), { handModel });
      demo = null;
      reel = null;
      refit();
      video?.addEventListener('resize', refit); // phones swap width and height when rotated
    },
    get pipeline() { return pipeline; },
    get sim() { return pipeline.sim; },
    get players() { return players; },
    get game() { return game; },
    get gameState() { return gameState; },
    get demo() { return demo; },
    get show() { return show; },
    get result() { return result; },
    get hands() { return [...handStates.states.values()]; },
    get slots() { return slots; },
    get time() { return time; },
    startGame, startShow,
    get paused() { return paused; },
    set paused(v) { paused = v; },
    restart() { if (game && flow.phase !== Phase.HOME) { const id = game.id; exitToHome(flow); startGame(id, { act: Boolean(show) }); } },
    quit() { if (exitToHome(flow)) goHome(); },
    games: GAMES,
  };
  return app;
}

const shapeColor = (s) => {
  const f = s?.targets?.reduce((m, t) => Math.min(m, t.fit), 1) ?? 0;
  return f > 0.85 ? '#a8ffd8' : f > 0.5 ? '#ffe9b0' : '#ffd0b8';
};

export function seeded(seed) {
  let s = (Math.floor(seed) % 2147483646) + 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
