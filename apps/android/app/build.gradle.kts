plugins {
    id("com.android.application")
}

// The release build is signed when these are set (.github/workflows/android.yml, from the secrets of its environment).
val keystore: String? = System.getenv("MARCO_ANDROID_KEYSTORE")

android {
    namespace = "app.marcohome.screen"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "app.marcohome.screen"
        // Android 5: the first with a WebView that updates on its own (ScreenActivity.MIN_CHROME says from which one)
        minSdk = 21
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        if (keystore != null) create("release") {
            storeFile = file(keystore)
            storePassword = System.getenv("MARCO_ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("MARCO_ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("MARCO_ANDROID_KEY_PASSWORD")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        // a sideloaded app for one page: no store rules, and the launcher icon and banner are ours
        disable += setOf("GoogleAppIndexingWarning", "OldTargetApi", "GradleDependency", "AndroidGradlePluginVersion")
        warningsAsErrors = false
    }
}

dependencies {
    // nothing in the app itself: Android's own WebView and HTTP client are enough
    testImplementation("junit:junit:4.13.2")
    // (the org.json of Android is only a stub on this side)
    testImplementation("org.json:json:20240303")
}
