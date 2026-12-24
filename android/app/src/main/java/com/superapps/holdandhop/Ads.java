package com.superapps.holdandhop;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;

/**
 * AdMob, used in two places only (the rules live in web/src/ads.js):
 * a rewarded ad when the player chooses "keep going", and a full screen ad
 * after every 3rd game over. No banners. Every call here runs on the main thread.
 */
final class Ads {
    private final Activity activity;
    private final WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile RewardedAd rewarded;
    private InterstitialAd interstitial;
    private boolean ready;
    private boolean loadingRewarded;
    private boolean loadingInterstitial;

    Ads(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        // Ads start a few seconds after launch and off the main thread, so the first hops stay smooth.
        main.postDelayed(() -> new Thread(() -> {
            try {
                MobileAds.initialize(activity, status -> main.post(() -> {
                    ready = true;
                    loadRewarded();
                }));
            } catch (Throwable t) {
                // the game works without ads
            }
        }, "ads-init").start(), 3500L);
    }

    /** Called at every game over, a calm moment: fetch whatever is missing. */
    void prime() {
        loadRewarded();
        loadInterstitial();
    }

    boolean rewardedReady() {
        return rewarded != null;
    }

    private void loadRewarded() {
        if (!ready || loadingRewarded || rewarded != null) return;
        loadingRewarded = true;
        RewardedAd.load(activity, BuildConfig.REWARDED_UNIT, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override
            public void onAdLoaded(RewardedAd ad) {
                loadingRewarded = false;
                rewarded = ad;
            }

            @Override
            public void onAdFailedToLoad(LoadAdError error) {
                loadingRewarded = false;
                main.postDelayed(Ads.this::loadRewarded, 60_000L);
            }
        });
    }

    private void loadInterstitial() {
        if (!ready || loadingInterstitial || interstitial != null) return;
        loadingInterstitial = true;
        InterstitialAd.load(activity, BuildConfig.INTERSTITIAL_UNIT, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override
            public void onAdLoaded(InterstitialAd ad) {
                loadingInterstitial = false;
                interstitial = ad;
            }

            @Override
            public void onAdFailedToLoad(LoadAdError error) {
                loadingInterstitial = false;
                main.postDelayed(Ads.this::loadInterstitial, 60_000L);
            }
        });
    }

    void showRewarded() {
        final RewardedAd ad = rewarded;
        if (ad == null) {
            answer("__hhAdDone", false);
            loadRewarded();
            return;
        }
        rewarded = null;
        final boolean[] earned = {false};
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdDismissedFullScreenContent() {
                answer("__hhAdDone", earned[0]);
                loadRewarded();
            }

            @Override
            public void onAdFailedToShowFullScreenContent(AdError error) {
                answer("__hhAdDone", false);
                loadRewarded();
            }
        });
        try {
            ad.show(activity, reward -> earned[0] = true);
        } catch (Throwable t) {
            answer("__hhAdDone", false);
        }
    }

    void showInterstitial() {
        final InterstitialAd ad = interstitial;
        if (ad == null) {
            answer("__hhInterDone", false);
            loadInterstitial();
            return;
        }
        interstitial = null;
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdDismissedFullScreenContent() {
                answer("__hhInterDone", true);
                loadInterstitial();
            }

            @Override
            public void onAdFailedToShowFullScreenContent(AdError error) {
                answer("__hhInterDone", false);
                loadInterstitial();
            }
        });
        try {
            ad.show(activity);
        } catch (Throwable t) {
            answer("__hhInterDone", false);
        }
    }

    private void answer(String hook, boolean ok) {
        try {
            web.evaluateJavascript("window." + hook + "&&window." + hook + "(" + ok + ")", null);
        } catch (Throwable t) {
            // the page is gone
        }
    }
}
