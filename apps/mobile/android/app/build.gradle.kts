import java.util.Properties

plugins {
    id("com.android.application")
    // START: FlutterFire Configuration
    id("com.google.gms.google-services")
    // END: FlutterFire Configuration
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Release signing (INF-10). The upload key is never in the repo or in CI.
// It comes from a key.properties file kept outside version control, or from
// environment variables. See docs/specifications/android-release-runbook.md.
//
// key.properties lookup: the path in ANDROID_KEY_PROPERTIES, else
// android/key.properties. A relative storeFile is resolved against the
// directory that holds key.properties. Fields: storeFile, storePassword,
// keyAlias, keyPassword.
//
// Any field missing from the file falls back to its environment variable:
// ANDROID_KEYSTORE_FILE, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS,
// ANDROID_KEY_PASSWORD.
val keyPropertiesFile: File? =
    (System.getenv("ANDROID_KEY_PROPERTIES")?.takeIf { it.isNotBlank() }?.let { File(it) }
        ?: rootProject.file("key.properties"))
        .takeIf { it.isFile }

val keyProperties = Properties().apply {
    keyPropertiesFile?.inputStream()?.use { load(it) }
}

fun signingValue(property: String, env: String): String? =
    (keyProperties.getProperty(property) ?: System.getenv(env))?.takeIf { it.isNotBlank() }

val releaseStoreFile: File? =
    signingValue("storeFile", "ANDROID_KEYSTORE_FILE")?.let { path ->
        val f = File(path)
        if (f.isAbsolute) f else (keyPropertiesFile?.parentFile ?: rootProject.projectDir).resolve(path)
    }
val releaseStorePassword = signingValue("storePassword", "ANDROID_KEYSTORE_PASSWORD")
val releaseKeyAlias = signingValue("keyAlias", "ANDROID_KEY_ALIAS")
val releaseKeyPassword = signingValue("keyPassword", "ANDROID_KEY_PASSWORD")
val hasReleaseSigning =
    releaseStoreFile?.isFile == true &&
        releaseStorePassword != null &&
        releaseKeyAlias != null &&
        releaseKeyPassword != null

// Debug builds and `flutter run` don't need the key. Building a release
// artifact without one fails here; it never falls back to the debug key.
gradle.taskGraph.whenReady {
    val releaseBuild = allTasks.any {
        it.project == project &&
            Regex("^(assemble|bundle|package)(Dev|Prod)?Release$").matches(it.name)
    }
    if (releaseBuild && !hasReleaseSigning) {
        throw GradleException(
            "Release signing is not configured. Create android/key.properties " +
                "(or set ANDROID_KEY_PROPERTIES to its path) with storeFile, " +
                "storePassword, keyAlias and keyPassword, or set " +
                "ANDROID_KEYSTORE_FILE, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS " +
                "and ANDROID_KEY_PASSWORD. Release builds are never signed with the " +
                "debug key. See docs/specifications/android-release-runbook.md."
        )
    }
}

android {
    namespace = "com.brianrhonea.frisbee_app"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "com.brianrhonea.frisbee_app"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    // dev and prod apps (audit Q14). prod keeps the permanent store id; dev
    // installs beside it. Each flavor reads its own Firebase config from
    // src/<flavor>/google-services.json (git-ignored; the owner places them,
    // see docs/specifications/android-release-runbook.md). Both flavors'
    // release builds use the same upload key.
    flavorDimensions += "env"
    productFlavors {
        create("dev") {
            dimension = "env"
            applicationIdSuffix = ".dev"
            manifestPlaceholders["appLabel"] = "Stall 10 Dev"
        }
        create("prod") {
            dimension = "env"
            manifestPlaceholders["appLabel"] = "Stall 10"
        }
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = releaseStoreFile
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            // Only ever the upload key. It is null, and the build fails (see
            // the check above), when the key isn't configured. R8 and
            // proguard-rules.pro are applied by the Flutter Gradle plugin.
            signingConfig = signingConfigs.findByName("release")
        }
    }
}

flutter {
    source = "../.."
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}
