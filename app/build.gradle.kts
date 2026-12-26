import groovy.json.JsonSlurper
import groovy.json.JsonOutput
import java.io.File
import javax.inject.Inject
import org.gradle.api.file.ConfigurableFileCollection
import org.gradle.api.file.DirectoryProperty
import org.gradle.api.file.FileSystemOperations
import org.gradle.api.tasks.InputFiles
import org.gradle.api.tasks.OutputDirectory
import org.gradle.api.tasks.PathSensitive
import org.gradle.api.tasks.PathSensitivity
import org.gradle.api.tasks.TaskAction

plugins {
    id("com.android.application")
}

// Keep the canonical chamber UI in its existing location for debug and backend source checks.
// Only these presentation/policy files are copied into the generated production Kotlin source set.
abstract class PrepareLiveChamberSources : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val chamberSources: ConfigurableFileCollection
    @get:OutputDirectory
    abstract val outputDirectory: DirectoryProperty
    @get:Inject
    abstract val fileOperations: FileSystemOperations

    @TaskAction
    fun prepare() {
        val expected = setOf("SharedAllianceActivity.kt", "SharedSectorMap.kt", "CorpsCommandSnapshot.kt",
            "MilitaryReportSnapshot.kt", "RecoveryPresentation.kt", "PendingOperationPolicy.kt")
        check(chamberSources.files.map { it.name }.toSet() == expected && chamberSources.files.all { it.isFile && it.length() > 0 }) {
            "Incomplete shared chamber source upload"
        }
        val forbidden = Regex("""\b(BackendDemoClient|EmulatorStrategyGateway|LocalCouncilTransport|DemoSessionJournal|StageCallableTransport|StageSession)\b""")
        check(chamberSources.files.none { forbidden.containsMatchIn(it.readText()) }) {
            "Shared production UI must not depend on a preview transport"
        }
        fileOperations.sync {
            from(chamberSources) { into("com/zeekoltd/breakthethrones") }
            into(outputDirectory.get().asFile)
        }
    }
}



val bttOfflinePreview = providers.gradleProperty("bttOfflinePreview").orNull == "true"
val bttStagePreview = providers.gradleProperty("bttStagePreview").orNull == "true"
val bttStageRelease = providers.gradleProperty("bttStageRelease").orNull == "true"
require(!bttStageRelease || bttStagePreview) { "Connected release requires isolated Stage mode" }
require(!bttStagePreview || !bttOfflinePreview) { "Select only one preview mode" }
val stageConfig: Map<String, String> = if (bttStagePreview) {
    val config = JsonSlurper().parse(file("btt-stage-google-services.json")) as Map<*, *>
    val projectInfo = config["project_info"] as Map<*, *>
    val project = projectInfo["project_id"] as String
    val number = projectInfo["project_number"] as String
    require(Regex("btt-stage-[a-z0-9](?:[a-z0-9-]{0,18}[a-z0-9])?").matches(project)) { "Stage project must be isolated" }
    val client = (config["client"] as List<*>).map { it as Map<*, *> }.single {
        val info = it["client_info"] as Map<*, *>
        (info["android_client_info"] as Map<*, *>)["package_name"] == "com.zeekoltd.breakthethrones.stagepreview"
    }
    val appId = (client["client_info"] as Map<*, *>)["mobilesdk_app_id"] as String
    val key = ((client["api_key"] as List<*>).single() as Map<*, *>)["current_key"] as String
    require(number.matches(Regex("[0-9]+")) && appId.startsWith("1:$number:android:") && key.isNotBlank())
    mapOf("PROJECT" to project, "APP_ID" to appId, "API_KEY" to key)
} else emptyMap()
val googleServicesFile = file("google-services.json")
val firebasePackageIsCorrect = googleServicesFile.exists() && runCatching {
    val config = JsonSlurper().parse(googleServicesFile) as Map<*, *>
    val projectInfo = config["project_info"] as? Map<*, *>
    require(projectInfo?.get("project_id") == "break-the-thrones" && projectInfo?.get("project_number") == "695103021887")
    val clients = config["client"] as? List<*> ?: emptyList<Any>()
    clients.any { client ->
        val info = (client as? Map<*, *>)?.get("client_info") as? Map<*, *>
        val android = info?.get("android_client_info") as? Map<*, *>
        android?.get("package_name") == "com.zeekoltd.breakthethrones" && info?.get("mobilesdk_app_id") == "1:695103021887:android:b0395c33bde3d222f9e98a"
    }
}.getOrDefault(false)

if (firebasePackageIsCorrect && !bttOfflinePreview && !bttStagePreview) {
    apply(plugin = "com.google.gms.google-services")
}

val releaseStorePath = System.getenv("BTT_KEYSTORE_PATH")
val releaseStorePassword = System.getenv("KEYSTORE_PASSWORD")
val releaseKeyAlias = System.getenv("KEY_ALIAS")
val releaseKeyPassword = System.getenv("KEY_PASSWORD")
// Distributed offline previews use the existing owner key from GitHub Secrets.
// Local-only debug builds may still use the workstation debug key.
val bttStablePreviewSigning = providers.gradleProperty("bttStablePreviewSigning").orNull == "true"
require(!bttStablePreviewSigning || bttOfflinePreview || bttStagePreview) { "Stable preview signing requires an isolated preview mode" }
val previewStorePath = System.getenv("BTT_PREVIEW_KEYSTORE_PATH")
val previewStorePassword = System.getenv("BTT_PREVIEW_KEYSTORE_PASSWORD")
val previewKeyAlias = System.getenv("BTT_PREVIEW_KEY_ALIAS")
val previewKeyPassword = System.getenv("BTT_PREVIEW_KEY_PASSWORD")
val bttSealedPreview = providers.gradleProperty("bttSealedPreview").orNull == "true"
require(!bttSealedPreview || bttOfflinePreview && bttStablePreviewSigning) { "Sealed preview requires offline mode and stable signing" }
require(System.getenv("BTT_PREVIEW_SIGNING_SOURCE") != "existing_owner" || bttSealedPreview) { "Owner key is permitted only for sealed offline preview" }
val bttMinimumVersionCode = 116
val bttVersionOverride = providers.gradleProperty("bttVersionCode").orNull
val bttVersionCode = bttVersionOverride?.toIntOrNull() ?: bttMinimumVersionCode
require(bttVersionOverride == null || bttVersionOverride.toIntOrNull() != null) { "Invalid bttVersionCode" }
require(bttVersionCode in bttMinimumVersionCode..2100000000) { "bttVersionCode must not be below the project version code" }

// Measurement builds are opt-in and isolated to a separate Gradle build directory.
// The normal production configuration remains minified and resource-shrunk.
val bttReferenceMeasurement = providers.gradleProperty("bttReferenceMeasurement").orNull == "true"
providers.gradleProperty("bttBuildDir").orNull?.let { layout.buildDirectory.set(file(it)) }

android {
    signingConfigs {
        if (bttStablePreviewSigning) {
            create("stablePreview") {
                if (!previewStorePath.isNullOrBlank()) storeFile = file(previewStorePath)
                if (!previewStorePassword.isNullOrBlank()) storePassword = previewStorePassword
                if (!previewKeyAlias.isNullOrBlank()) keyAlias = previewKeyAlias
                if (!previewKeyPassword.isNullOrBlank()) keyPassword = previewKeyPassword
            }
        }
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
        versionCode = bttVersionCode
        versionName = if (bttOfflinePreview || bttStagePreview) "0.5.$bttMinimumVersionCode" else "1.0.0"
        testInstrumentationRunner = "com.zeekoltd.breakthethrones.BackendSmokeRunner"
    }

    // Shared canonical city/chamber sources are compiled into the real Release as well.
    // No debug assets, emulator policy or debug manifest is merged into production.
    sourceSets.getByName("release").res.srcDir("src/stage/res")
    if (bttStageRelease) {
        // Historical isolated Stage path (not used by original production).
        sourceSets.getByName("release").java.setSrcDirs(listOf("src/debug/java"))
        sourceSets.getByName("release").manifest.srcFile("src/stage/AndroidManifest.xml")
    } else {
        sourceSets.getByName("release").manifest.srcFile("src/live/AndroidManifest.xml")
    }

    buildTypes {
        debug {
            if (bttSealedPreview) isDebuggable = false
            if (bttStablePreviewSigning) signingConfig = signingConfigs.getByName("stablePreview")
            if (bttStagePreview) {
                applicationIdSuffix = ".stagepreview"
                versionNameSuffix = "-stage"
            } else if (bttOfflinePreview) {
                applicationIdSuffix = ".preview"
                versionNameSuffix = "-offline"
            }
            buildConfigField("boolean", "BTT_LIVE_SERVER", "false")
            buildConfigField("boolean", "BTT_OFFLINE_PREVIEW", bttOfflinePreview.toString())
            buildConfigField("boolean", "BTT_STAGE_PREVIEW", bttStagePreview.toString())
            listOf("PROJECT", "APP_ID", "API_KEY").forEach {
                buildConfigField("String", "BTT_STAGE_"+it, JsonOutput.toJson(stageConfig[it].orEmpty()))
            }
        }
        release {
            buildConfigField("boolean", "BTT_LIVE_SERVER", (!bttStageRelease).toString())
            buildConfigField("boolean", "BTT_OFFLINE_PREVIEW", "false")
            if (bttStageRelease) {
                applicationIdSuffix = ".stagepreview"
                versionNameSuffix = "-stage"
                buildConfigField("boolean", "BTT_STAGE_PREVIEW", "true")
                listOf("PROJECT", "APP_ID", "API_KEY").forEach {
                    buildConfigField("String", "BTT_STAGE_"+it, JsonOutput.toJson(stageConfig.getValue(it)))
                }
            } else {
                buildConfigField("boolean", "BTT_STAGE_PREVIEW", "false")
                listOf("PROJECT", "APP_ID", "API_KEY").forEach {
                    buildConfigField("String", "BTT_STAGE_"+it, JsonOutput.toJson(""))
                }
            }
            signingConfig = signingConfigs.getByName("production")
            isMinifyEnabled = bttStageRelease || !bttReferenceMeasurement
            isShrinkResources = bttStageRelease || !bttReferenceMeasurement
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

// AGP 9 built-in Kotlin must use the Kotlin variant source API, not java.setSrcDirs.
// Do not include the debug source directory: only six explicitly selected UI/policy files.
androidComponents {
    onVariants(selector().withBuildType("release")) { variant ->
        if (!bttStageRelease) {
            val selected = listOf("SharedAllianceActivity.kt", "SharedSectorMap.kt", "CorpsCommandSnapshot.kt",
                "MilitaryReportSnapshot.kt", "RecoveryPresentation.kt", "PendingOperationPolicy.kt")
            val prepare = tasks.register<PrepareLiveChamberSources>("prepareLiveChamberSources") {
                chamberSources.from(selected.map { file("src/debug/java/com/zeekoltd/breakthethrones/$it") })
                outputDirectory.set(layout.buildDirectory.dir("generated/bttLiveChamber"))
            }
            variant.sources.kotlin!!.addGeneratedSourceDirectory(prepare, PrepareLiveChamberSources::outputDirectory)
        }
    }
}

tasks.register("verifyFirebaseConfigForRelease") {
    doLast {
        if (bttStageRelease) {
            require(bttStagePreview && !bttOfflinePreview && stageConfig.isNotEmpty()) { "Invalid Stage release configuration" }
            return@doLast
        }
        if (bttOfflinePreview || bttStagePreview) throw GradleException("Preview cannot be built as release")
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

tasks.register("verifyStablePreviewSigning") {
    doLast {
        if (bttStablePreviewSigning) {
            if (previewStorePath.isNullOrBlank() || !File(previewStorePath).isFile ||
                listOf(previewStorePassword, previewKeyAlias, previewKeyPassword).any { it.isNullOrBlank() }) {
                throw GradleException("Stable preview signing blocked: configure the owner's persistent PREVIEW signing secrets. Never replace the key between updates.")
            }
        }
    }
}

tasks.configureEach {
    if (bttStablePreviewSigning && (name.startsWith("assembleDebug") || name.startsWith("packageDebug"))) {
        dependsOn("verifyStablePreviewSigning")
    }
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
