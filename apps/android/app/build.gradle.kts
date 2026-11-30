// PipReader for Android (29 Nov 2026): the same PipReader as the website, built into the app (assets/web, made by
// build-web.sh from the repository's own `npm run build`), so it works offline and files never leave the phone.
plugins {
    id("com.android.application")
}

android {
    namespace = "tech.ghostchat.pipreader"
    compileSdk = 37

    defaultConfig {
        applicationId = "tech.ghostchat.pipreader"
        minSdk = 29 // Android 10: saving to Downloads needs no storage permission
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // A store release needs its own private signing key; until then the Mac's debug key installs it.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures { buildConfig = true }
}

dependencies {
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.activity:activity:1.13.0")
    implementation("androidx.webkit:webkit:1.18.0")
    testImplementation("junit:junit:4.13.2")
}
