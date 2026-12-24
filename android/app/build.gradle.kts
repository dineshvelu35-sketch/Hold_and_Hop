import java.util.Properties

plugins {
    id("com.android.application")
}

// Optional release signing: put keystore.properties next to this project (never commit it).
val keyProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

// Google's public test ids. Debug builds always use these.
val testAppId = "ca-app-pub-3940256099942544~3347511713"
val testRewarded = "ca-app-pub-3940256099942544/5224354917"
val testInterstitial = "ca-app-pub-3940256099942544/1033173712"
fun prop(name: String, fallback: String): String = (project.findProperty(name) as String?)?.takeIf { it.isNotBlank() } ?: fallback

android {
    namespace = "com.superapps.holdandhop"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.superapps.holdandhop"
        minSdk = 24
        targetSdk = 36
        versionCode = 4
        versionName = "1.3.0"
        buildConfigField("String", "SHARE_LINK", "\"${(project.findProperty("shareLink") as String?) ?: ""}\"")
    }

    signingConfigs {
        // A fixed test key kept in the repo, so every test APK installs over the last one.
        getByName("debug") {
            storeFile = rootProject.file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
        if (keyProps.getProperty("storeFile") != null) {
            create("release") {
                storeFile = rootProject.file(keyProps.getProperty("storeFile"))
                storePassword = keyProps.getProperty("storePassword")
                keyAlias = keyProps.getProperty("keyAlias")
                keyPassword = keyProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        getByName("debug") {
            // installs next to the Play Store app once that exists
            applicationIdSuffix = ".debug"
            manifestPlaceholders["admobAppId"] = testAppId
            buildConfigField("String", "REWARDED_UNIT", "\"$testRewarded\"")
            buildConfigField("String", "INTERSTITIAL_UNIT", "\"$testInterstitial\"")
        }
        getByName("release") {
            isMinifyEnabled = false
            manifestPlaceholders["admobAppId"] = prop("admobAppId", testAppId)
            buildConfigField("String", "REWARDED_UNIT", "\"${prop("admobRewardedUnit", testRewarded)}\"")
            buildConfigField("String", "INTERSTITIAL_UNIT", "\"${prop("admobInterstitialUnit", testInterstitial)}\"")
            signingConfigs.findByName("release")?.let { signingConfig = it }
        }
    }

    buildFeatures {
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }
}

dependencies {
    implementation("com.google.android.gms:play-services-ads:24.4.0")
}
