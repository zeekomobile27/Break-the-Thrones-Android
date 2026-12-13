import groovy.json.JsonSlurper
import java.io.File

plugins {
    id("com.android.application")
}

val bttOfflinePreview = providers.gradleProperty("bttOfflinePreview").orNull == "true"
val googleServicesFile = file("google-services.json")
val firebasePackageIsCorrect = googleServicesFile.exists() && runCatching {
    val config = JsonSlurper().parse(googleServicesFile) as Map<*, *>
    val clients = config["client"] as? List<*> ?: emptyList<Any>()
    clients.any { client ->
        val info = (client as? Map<*, *>)?.get("client_info") as? Map<*, *>
        val android = info?.get("android_client_info") as? Map<*, *>
        android?.get("package_name") == "com.zeekoltd.breakthethrones"
    }
}.getOrDefault(false)

if (firebasePackageIsCorrect && !bttOfflinePreview) {
    apply(plugin = "com.google.gms.google-services")
}

val releaseStorePath = System.getenv("BTT_KEYSTORE_PATH")
val releaseStorePassword = System.getenv("KEYSTORE_PASSWORD")
val releaseKeyAlias = System.getenv("KEY_ALIAS")
val releaseKeyPassword = System.getenv("KEY_PASSWORD")
// Measurement builds are opt-in and isolated to a separate Gradle build directory.
// The normal production configuration remains minified and resource-shrunk.
val bttReferenceMeasurement = providers.gradleProperty("bttReferenceMeasurement").orNull == "true"
providers.gradleProperty("bttBuildDir").orNull?.let { layout.buildDirectory.set(file(it)) }

android {
    signingConfigs {
        create("production") {
            if (!releaseStorePath.isNullOrBlank()) storeFile = file(releaseStorePath)
            if (!releaseStorePassword.isNullOrBlank()) storePassword = releaseStorePassword
            if (!releaseKeyAlias.isNullOrBlank()) keyAlias = releaseKeyAlias
            if (!releaseKeyPassword.isNullOrBlank()) keyPassword = releaseKeyPassword
        }
    }
    namespace = "com.zeekoltd.breakthethrones"
    compileSdk {
        version = release(37) {
            minorApiLevel = 0
        }
    }

    defaultConfig {
        applicationId = "com.zeekoltd.breakthethrones"
        minSdk = 26
        targetSdk = 37
        versionCode = 7
        versionName = "1.0.0"
        testInstrumentationRunner = "com.zeekoltd.breakthethrones.BackendSmokeRunner"
    }

    buildTypes {
        debug {
            if (bttOfflinePreview) {
                applicationIdSuffix = ".preview"
                versionNameSuffix = "-offline"
            }
            buildConfigField("boolean", "BTT_OFFLINE_PREVIEW", bttOfflinePreview.toString())
        }
        release {
            buildConfigField("boolean", "BTT_OFFLINE_PREVIEW", "false")
            signingConfig = signingConfigs.getByName("production")
            isMinifyEnabled = !bttReferenceMeasurement
            isShrinkResources = !bttReferenceMeasurement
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
}

tasks.register("verifyFirebaseConfigForRelease") {
    doLast {
        if (bttOfflinePreview) throw GradleException("Offline preview cannot be built as release")
        if (!firebasePackageIsCorrect) {
            throw GradleException("Production build blocked: add the Firebase google-services.json registered for com.zeekoltd.breakthethrones to app/google-services.json. The attached file was for the old package and was removed.")
        }
    }
}

tasks.register("verifyProductionSigning") {
    doLast {
        val path = System.getenv("BTT_KEYSTORE_PATH")
        val fields = listOf("KEYSTORE_PASSWORD", "KEY_ALIAS", "KEY_PASSWORD")
        if (path.isNullOrBlank() || !File(path).isFile || fields.any { System.getenv(it).isNullOrBlank() }) {
            throw GradleException("Production signing blocked: provide the owner's existing keystore and KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD. Unsigned Play artifacts are not produced.")
        }
    }
}

tasks.configureEach {
    if ((name.contains("Release", ignoreCase = true) && name.startsWith("assemble", ignoreCase = true)) ||
        (name.contains("Release", ignoreCase = true) && name.startsWith("bundle", ignoreCase = true))) {
        dependsOn("verifyFirebaseConfigForRelease", "verifyProductionSigning")
    }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("com.google.android.material:material:1.13.0")
    implementation("androidx.constraintlayout:constraintlayout:2.2.1")
    implementation("androidx.browser:browser:1.9.0")
    implementation("androidx.activity:activity-ktx:1.12.0")
    implementation("com.google.android.play:app-update:2.1.0")

    implementation(platform("com.google.firebase:firebase-bom:35.2.0"))
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-firestore")

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")

    testImplementation("junit:junit:4.13.2")

    implementation("com.unity3d.ads-mediation:mediation-sdk:9.8.0")
    implementation("com.unity3d.ads-mediation:unityads-adapter:5.17.0")
    implementation("com.unity3d.ads-mediation:pangle-adapter:5.30.0")
}
