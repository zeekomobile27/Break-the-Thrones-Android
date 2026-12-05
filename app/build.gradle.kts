plugins {
    id("com.android.application")
}

val hasAnyFirebaseConfig = file("src/production/google-services.json").isFile || file("src/cloudTest/google-services.json").isFile
if (hasAnyFirebaseConfig) {
    pluginManager.apply("com.google.gms.google-services")
    pluginManager.apply("com.google.firebase.crashlytics")
}

fun gradleStringProperty(name: String): String =
    (findProperty(name) as? String).orEmpty().replace("\\", "\\\\").replace("\"", "\\\"")

val demoLevelPlayAppKey = gradleStringProperty("demoLevelPlayAppKey")
val demoRewardedAdUnitId = gradleStringProperty("demoRewardedAdUnitId")
val productionLevelPlayAppKey = gradleStringProperty("productionLevelPlayAppKey")
val productionRewardedAdUnitId = gradleStringProperty("productionRewardedAdUnitId")
val enableLevelPlayTestSuite = (findProperty("levelPlayTestSuite") as? String)?.toBoolean() == true
val enableDemoRewardSimulation = (findProperty("demoRewardedSimulation") as? String)?.toBoolean() == true
val releaseKeystorePath = System.getenv("ANDROID_SIGNING_STORE_FILE").orEmpty()
val releaseKeystorePassword = System.getenv("ANDROID_SIGNING_STORE_PASSWORD").orEmpty()
val releaseKeyAlias = System.getenv("ANDROID_SIGNING_KEY_ALIAS").orEmpty()
val releaseKeyPassword = System.getenv("ANDROID_SIGNING_KEY_PASSWORD").orEmpty()
val cloudTestKeystorePath = System.getenv("CLOUD_TEST_SIGNING_STORE_FILE").orEmpty()
val cloudTestKeystorePassword = System.getenv("CLOUD_TEST_SIGNING_STORE_PASSWORD").orEmpty()
val cloudTestKeyAlias = System.getenv("CLOUD_TEST_SIGNING_KEY_ALIAS").orEmpty()
val cloudTestKeyPassword = System.getenv("CLOUD_TEST_SIGNING_KEY_PASSWORD").orEmpty()

android {
    namespace = "com.zeekoltd.breakthethrones"
    compileSdk = 37

    signingConfigs {
        create("production") {
            if (releaseKeystorePath.isNotBlank()) storeFile = file(releaseKeystorePath)
            storePassword = releaseKeystorePassword
            keyAlias = releaseKeyAlias
            keyPassword = releaseKeyPassword
        }
        create("cloudTest") {
            if (cloudTestKeystorePath.isNotBlank()) storeFile = file(cloudTestKeystorePath)
            storePassword = cloudTestKeystorePassword
            keyAlias = cloudTestKeyAlias
            keyPassword = cloudTestKeyPassword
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
        create("demo") {
            dimension = "backend"
            applicationIdSuffix = ".demo"
            buildConfigField("boolean", "FIREBASE_ENABLED", "false")
            buildConfigField("boolean", "APP_CHECK_DEBUG_PROVIDER", "false")
            buildConfigField("String", "LEVELPLAY_APP_KEY", "\"$demoLevelPlayAppKey\"")
            buildConfigField("String", "REWARDED_AD_UNIT_ID", "\"$demoRewardedAdUnitId\"")
            buildConfigField("boolean", "LEVELPLAY_TEST_SUITE_ENABLED", enableLevelPlayTestSuite.toString())
            buildConfigField("boolean", "DEMO_REWARDED_SIMULATION_ENABLED", enableDemoRewardSimulation.toString())
        }
        create("cloudTest") {
            dimension = "backend"
            applicationIdSuffix = ".cloudtest"
            if (cloudTestKeystorePath.isNotBlank()) signingConfig = signingConfigs.getByName("cloudTest")
            buildConfigField("boolean", "FIREBASE_ENABLED", "true")
            buildConfigField("boolean", "APP_CHECK_DEBUG_PROVIDER", "true")
            buildConfigField("String", "LEVELPLAY_APP_KEY", "\"\"")
            buildConfigField("String", "REWARDED_AD_UNIT_ID", "\"\"")
            buildConfigField("boolean", "LEVELPLAY_TEST_SUITE_ENABLED", "false")
            buildConfigField("boolean", "DEMO_REWARDED_SIMULATION_ENABLED", "false")
        }
        create("production") {
            dimension = "backend"
            buildConfigField("boolean", "FIREBASE_ENABLED", "true")
            buildConfigField("boolean", "APP_CHECK_DEBUG_PROVIDER", "false")
            buildConfigField("String", "LEVELPLAY_APP_KEY", "\"$productionLevelPlayAppKey\"")
            buildConfigField("String", "REWARDED_AD_UNIT_ID", "\"$productionRewardedAdUnitId\"")
            // Keep the integration test suite impossible to enable in production.
            buildConfigField("boolean", "LEVELPLAY_TEST_SUITE_ENABLED", "false")
            buildConfigField("boolean", "DEMO_REWARDED_SIMULATION_ENABLED", "false")
        }
    }

    buildTypes {
        create("integration") {
            // Same production package and production Firebase/LevelPlay credentials,
            // but deliberately not a store artifact. This build exposes only the
            // official LevelPlay Integration Test Suite and Firebase App Check debug
            // provider for device testing before Play distribution.
            initWith(getByName("debug"))
            isDebuggable = true
            buildConfigField("boolean", "FIREBASE_ENABLED", "true")
            buildConfigField("boolean", "APP_CHECK_DEBUG_PROVIDER", "true")
            buildConfigField("boolean", "LEVELPLAY_TEST_SUITE_ENABLED", "true")
            buildConfigField("boolean", "DEMO_REWARDED_SIMULATION_ENABLED", "false")
            if (releaseKeystorePath.isNotBlank()) signingConfig = signingConfigs.getByName("production")
        }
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
    add("cloudTestImplementation", "com.google.firebase:firebase-appcheck-debug")
    add("productionIntegrationImplementation", "com.google.firebase:firebase-appcheck-debug")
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

val verifyProductionIntegrationConfig by tasks.registering {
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
        if (missing.isNotEmpty()) throw GradleException("Production integration build is blocked. Missing: ${missing.joinToString()}")
    }
}

tasks.configureEach {
    if (name.contains("Production") && name != "verifyProductionFirebaseConfig") {
        dependsOn(verifyProductionFirebaseConfig)
    }
    if (name.contains("ProductionRelease") && name != "verifyProductionReleaseConfig") {
        dependsOn(verifyProductionReleaseConfig)
    }
    if (name.contains("ProductionIntegration") && name != "verifyProductionIntegrationConfig") {
        dependsOn(verifyProductionIntegrationConfig)
    }
    // The integration variant contains Firebase App Check Debug and LevelPlay's
    // test-suite flag. Do not allow it to produce an app bundle by mistake.
    if (name.startsWith("bundleProductionIntegration")) enabled = false
    if (name.startsWith("processDemo") && name.endsWith("GoogleServices")) enabled = false
}

// The official Pangle AAR also brings optional TikTok App Events / IAP code.
// Ads-only integration does not use those APIs; exclude that optional module.
configurations.configureEach {
    exclude(group = "com.pangle.global", module = "tiktok-business-android-sdk-comp")
}
