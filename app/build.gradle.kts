plugins {
    id("com.android.application")
}

val hasAnyFirebaseConfig = file("src/production/google-services.json").isFile
if (hasAnyFirebaseConfig) {
    pluginManager.apply("com.google.gms.google-services")
    pluginManager.apply("com.google.firebase.crashlytics")
}

fun gradleStringProperty(name: String): String =
    (findProperty(name) as? String).orEmpty().replace("\\", "\\\\").replace("\"", "\\\"")

val productionLevelPlayAppKey = gradleStringProperty("productionLevelPlayAppKey")
val productionRewardedAdUnitId = gradleStringProperty("productionRewardedAdUnitId")
val releaseKeystorePath = System.getenv("ANDROID_SIGNING_STORE_FILE").orEmpty()
val releaseKeystorePassword = System.getenv("ANDROID_SIGNING_STORE_PASSWORD").orEmpty()
val releaseKeyAlias = System.getenv("ANDROID_SIGNING_KEY_ALIAS").orEmpty()
val releaseKeyPassword = System.getenv("ANDROID_SIGNING_KEY_PASSWORD").orEmpty()

android {
    namespace = "com.zeekoltd.breakthethrones"
    compileSdk {
        version = release(37) {
            minorApiLevel = 0
        }
    }

    signingConfigs {
        create("production") {
            if (releaseKeystorePath.isNotBlank()) storeFile = file(releaseKeystorePath)
            storePassword = releaseKeystorePassword
            keyAlias = releaseKeyAlias
            keyPassword = releaseKeyPassword
        }
    }

    defaultConfig {
        applicationId = "com.zeekoltd.breakthethrones"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "1.0.0"
    }

    flavorDimensions += "backend"
    productFlavors {
        create("production") {
            dimension = "backend"
            buildConfigField("boolean", "FIREBASE_ENABLED", "true")
            buildConfigField("String", "LEVELPLAY_APP_KEY", "\"$productionLevelPlayAppKey\"")
            buildConfigField("String", "REWARDED_AD_UNIT_ID", "\"$productionRewardedAdUnitId\"")
        }
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = true
            isShrinkResources = true
            if (releaseKeystorePath.isNotBlank()) signingConfig = signingConfigs.getByName("production")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    buildFeatures {
        viewBinding = true
        buildConfig = true
    }

    packaging {
        jniLibs { useLegacyPackaging = false }
    }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")

    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("com.google.android.material:material:1.13.0")
    implementation("androidx.constraintlayout:constraintlayout:2.2.1")
    implementation("androidx.browser:browser:1.9.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")

    implementation("com.google.android.play:app-update:2.1.0")
    implementation("com.google.android.play:app-update-ktx:2.1.0")

    // Stable Credential Manager and Google ID token flow for Firebase Auth.
    implementation("androidx.credentials:credentials:1.6.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")

    implementation(platform("com.google.firebase:firebase-bom:35.2.0"))
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-firestore")
    implementation("com.google.firebase:firebase-analytics")
    implementation("com.google.firebase:firebase-crashlytics")
    implementation("com.google.firebase:firebase-appcheck-playintegrity")
    implementation("com.google.firebase:firebase-config")

    implementation("com.unity3d.ads-mediation:mediation-sdk:9.8.0")
    implementation("com.unity3d.ads-mediation:unityads-adapter:5.17.0")
    implementation("com.unity3d.ads-mediation:pangle-adapter:5.29.0")

    testImplementation("junit:junit:4.13.2")
}

val verifyProductionFirebaseConfig by tasks.registering {
    doLast {
        if (!file("src/production/google-services.json").isFile) {
            throw GradleException("Production build requires the real Firebase config at app/src/production/google-services.json for com.zeekoltd.breakthethrones")
        }
    }
}

val verifyProductionReleaseConfig by tasks.registering {
    doLast {
        val missing = buildList {
            if (!file("src/production/google-services.json").isFile) add("app/src/production/google-services.json")
            if (productionLevelPlayAppKey.isBlank()) add("-PproductionLevelPlayAppKey")
            if (productionRewardedAdUnitId.isBlank()) add("-PproductionRewardedAdUnitId")
            if (releaseKeystorePath.isBlank() || !file(releaseKeystorePath).isFile) add("ANDROID_SIGNING_STORE_FILE")
            if (releaseKeystorePassword.isBlank()) add("ANDROID_SIGNING_STORE_PASSWORD")
            if (releaseKeyAlias.isBlank()) add("ANDROID_SIGNING_KEY_ALIAS")
            if (releaseKeyPassword.isBlank()) add("ANDROID_SIGNING_KEY_PASSWORD")
        }
        if (missing.isNotEmpty()) throw GradleException("Production release is blocked. Missing: ${missing.joinToString()}")
    }
}

tasks.configureEach {
    if (name.contains("Production") && name != "verifyProductionFirebaseConfig") {
        dependsOn(verifyProductionFirebaseConfig)
    }
    if (name.contains("ProductionRelease") && name != "verifyProductionReleaseConfig") {
        dependsOn(verifyProductionReleaseConfig)
    }
}

// The official Pangle AAR also brings optional TikTok App Events / IAP code.
// This game build only uses the ads adapter, so omit that unused optional module.
configurations.configureEach {
    exclude(group = "com.pangle.global", module = "tiktok-business-android-sdk-comp")
}
