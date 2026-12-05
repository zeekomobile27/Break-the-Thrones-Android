buildscript {
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        // Firebase 35.x libraries publish Kotlin 2.4 metadata; align AGP 9.5 built-in Kotlin.
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.20")
    }
}

plugins {
    id("com.android.application") version "9.5.1" apply false
    id("com.google.gms.google-services") version "4.6.0" apply false
    id("com.google.firebase.crashlytics") version "3.0.8" apply false
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
