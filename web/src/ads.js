// Hold & Hop - ad rules. Inside the Android/iOS wrapper, the native side
// exposes window.HHNative with AdMob calls. In a plain browser we show a
// clearly marked placeholder so the flow can be tested.
//
// Rules (never annoy):
//  - no banner while playing
//  - rewarded ad only when the player chooses "keep going"
//  - interstitial only every 3rd game over, and only when they leave the
//    game-over screen, never at app open or mid-run

export const Ads = {
  overs: 0,

  async rewarded() {
    const n = window.HHNative;
    if (n && n.showRewarded) {
      try { return !!(await n.showRewarded()); } catch (e) { return false; }
    }
    return this._placeholder('Rewarded ad', 'A short video ad plays here. Finish it and you keep going from the same spot.', true);
  },

  gameOver() { this.overs++; },

  async maybeInterstitial() {
    if (this.overs === 0 || this.overs % 3 !== 0 || this._shownAt === this.overs) return;
    this._shownAt = this.overs;
    const n = window.HHNative;
    if (n && n.showInterstitial) { try { await n.showInterstitial(); } catch (e) {} return; }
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
