import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

android {
    compileSdk = 36
    ndkVersion = "27.2.12479018"
    namespace = "com.kompress.client"
    defaultConfig {
        manifestPlaceholders["usesCleartextTraffic"] = "false"
        applicationId = "com.kompress.client"
        minSdk = 24
        targetSdk = 36
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    packaging {
        jniLibs {
            // Deflate-compress native libraries inside the APK instead of storing them uncompressed.
            useLegacyPackaging = true
        }
    }
    buildTypes {
        getByName("debug") {
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            isDebuggable = true
            isJniDebuggable = false
            isMinifyEnabled = false
        }
        getByName("release") {
            if (project.findProperty("kompress.cleartext")?.toString()?.toBoolean() == true) {
                manifestPlaceholders["usesCleartextTraffic"] = "true"
            }
            isMinifyEnabled = true
            isShrinkResources = true
            // Fall back to the debug keystore when no release signing config is provided so
            // local `yarn tauri android build --apk` produces a directly installable APK.
            signingConfig = signingConfigs.getByName("debug")
            proguardFiles(
                *fileTree(".") { include("**/*.pro") }
                    .plus(getDefaultProguardFile("proguard-android-optimize.txt"))
                    .toList().toTypedArray()
            )
        }
    }
    kotlinOptions {
        jvmTarget = "1.8"
    }
    buildFeatures {
        buildConfig = true
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-process:2.10.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = "tauri.build.gradle.kts")

// Delete any previous APK before package* tasks are snapshotted so AGP runs a clean
// full repackage (preserving res/ entries and avoiding zipflinger dead-space holes).
val apkOutputDir = layout.buildDirectory.dir("outputs/apk")
val clearStaleApks = tasks.register<Delete>("clearStaleApks") {
    delete(fileTree(apkOutputDir) { include("**/*.apk") })
}
tasks.matching {
    it.name.startsWith("package") && (it.name.endsWith("Debug") || it.name.endsWith("Release"))
}.configureEach {
    dependsOn(clearStaleApks)
}
