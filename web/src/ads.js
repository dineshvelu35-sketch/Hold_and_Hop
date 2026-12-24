// Hold & Hop - ad rules. In the Android app the native side (window.HHNative)
// shows real AdMob ads. In a plain browser there is a clearly marked
// placeholder so the flow can still be tested.
//
// Rules (never annoy):
//  - no banner, ever
//  - rewarded ad only when the player chooses "keep going"
//  - full screen ad only every 3rd game over, and only when they leave the
//    game-over screen, never at app open or mid-run

// Native calls answer later through a window hook: __hhAdDone(true|false).
function nativeAd(call, hook) {
  return new Promise((resolve) => {
    const done = (ok) => { if (window[hook] !== done) return; window[hook] = null; resolve(!!ok); };
    window[hook] = done;
    try {
      const r = call();
      if (r && typeof r.then === 'function') r.then(done, () => done(false)); // wrappers that return a promise work too
    } catch (e) { done(false); }
  });
}

export const Ads = {
  overs: 0,

  // false when the app has no ad loaded right now (no internet, no fill)
  canContinue() {
    const n = window.HHNative;
    return !(n && n.rewardedReady) || !!n.rewardedReady();
  },

  rewarded() {
    const n = window.HHNative;
    if (n && n.showRewarded) return nativeAd(() => n.showRewarded(), '__hhAdDone');
    return this._placeholder('Rewarded ad', 'A short video ad plays here. Finish it and you keep going from the same spot.', true);
  },

  // a game over is a calm moment: let the app fetch the next ads now, not while someone is mid-hop
  gameOver() {
    this.overs++;
    const n = window.HHNative;
    if (n && n.adsPrime) n.adsPrime();
  },

  async maybeInterstitial() {
    if (this.overs === 0 || this.overs % 3 !== 0 || this._shownAt === this.overs) return;
    this._shownAt = this.overs;
    const n = window.HHNative;
    if (n && n.showInterstitial) { await nativeAd(() => n.showInterstitial(), '__hhInterDone'); return; }
    await this._placeholder('Ad', 'A full screen ad shows here, once every 3 games.', false);
  },

  _placeholder(title, text, reward) {
    return new Promise((resolve) => {
      const el = document.getElementById('ad');
      el.querySelector('.ad-title').textContent = title + ' (placeholder)';
      el.querySelector('.ad-text').textContent = text;
      const btn = el.querySelector('button');
      let left = 3;
      btn.disabled = true;
      btn.textContent = 'Close in ' + left;
      el.hidden = false;
      const iv = setInterval(() => {
        left--;
        if (left > 0) { btn.textContent = 'Close in ' + left; return; }
        clearInterval(iv);
        btn.disabled = false;
        btn.textContent = reward ? 'Done, keep going' : 'Close';
      }, 1000);
      btn.onclick = () => { el.hidden = true; resolve(true); };
    });
  },
};
