// A narrator, using the voice built into the phone (speechSynthesis). Players
// stand too far away to read instructions, so anything they must know is said
// aloud as well as shown. Whatever is said is also on the wall as a caption.

export function createVoice(settings, onSpeaking = () => {}) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  let last = { text: '', at: -Infinity };
  let caption = { text: '', until: 0 };
  let picked = null;

  function choose() {
    const all = synth?.getVoices?.() ?? [];
    const lang = (navigator.language || 'en-US').slice(0, 2);
    const en = all.filter((v) => v.lang.startsWith('en'));
    // Game text is English, so prefer an English voice that lives on the device.
    picked = en.find((v) => v.localService && /Samantha|Ava|Allison|Google US|Aria|Jenny/.test(v.name))
      ?? en.find((v) => v.localService && v.lang === `${lang}-US`) ?? en.find((v) => v.localService) ?? en[0] ?? null;
  }
  synth?.addEventListener?.('voiceschanged', choose);

  return {
    get caption() { return performance.now() / 1000 < caption.until ? caption.text : ''; },
    // iOS lets speech start on its own only after one utterance from a tap.
    unlock() {
      if (!synth) return;
      choose();
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      synth.speak(u);
    },
    // gap: don't repeat the same line within this many seconds.
    say(text, { gap = 4, show = true, rate = 1.05 } = {}) {
      const now = performance.now() / 1000;
      if (last.text === text && now - last.at < gap) return;
      last = { text, at: now };
      if (show) caption = { text, until: now + Math.max(1.8, text.length * 0.075) };
      if (!synth || !settings.voice) return;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (picked) u.voice = picked;
      u.rate = rate;
      u.volume = Math.min(1, 0.3 + settings.sfx * 0.7);
      u.onstart = () => onSpeaking(true);
      u.onend = u.onerror = () => onSpeaking(false);
      synth.speak(u);
    },
    clear() { caption = { text: '', until: 0 }; },
    stop() { synth?.cancel(); },
  };
}
