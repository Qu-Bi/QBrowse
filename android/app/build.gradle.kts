plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.compose.compiler)
  alias(libs.plugins.kotlin.serialization)
}

if (file("google-services.json").exists()) {
  apply(plugin = "com.google.gms.google-services")
}

android {
  namespace = "com.qbrowse.android"
  compileSdk = 36

  val envMap = mutableMapOf<String, String>()
  val envFile = rootProject.file("../.env")
  if (envFile.exists()) {
    envFile.readLines().forEach { line ->
      val trimmed = line.trim()
      if (trimmed.isNotEmpty() && !trimmed.startsWith("#") && trimmed.contains("=")) {
        val idx = trimmed.indexOf('=')
        val k = trimmed.substring(0, idx).trim()
        val v = trimmed.substring(idx + 1).trim().trim('"').trim('\'')
        envMap[k] = v
      }
    }
  }
  val firebaseApiKey = envMap["VITE_FIREBASE_API_KEY"]?.takeIf { it.isNotBlank() } ?: System.getenv("VITE_FIREBASE_API_KEY") ?: ""
  val firebaseProjectId = envMap["VITE_FIREBASE_PROJECT_ID"]?.takeIf { it.isNotBlank() } ?: System.getenv("VITE_FIREBASE_PROJECT_ID") ?: ""

  val geckoViewVersion = "153.0.20260810162159"

  defaultConfig {
    applicationId = "com.qbrowse.android"
    minSdk = 26
    targetSdk = 36
    val ciVersionCode = project.findProperty("appVersionCode")?.toString()?.toIntOrNull() ?: 1
    val ciVersionName = project.findProperty("appVersionName")?.toString()?.takeIf { it.isNotBlank() } ?: "1.6.0"
    versionCode = ciVersionCode
    versionName = ciVersionName
    resourceConfigurations += listOf("en", "pl", "fr", "de", "es", "pt", "zh", "ja", "ru", "it", "uk", "ko")
    buildConfigField("String", "FIREBASE_API_KEY", "\"$firebaseApiKey\"")
    buildConfigField("String", "FIREBASE_PROJECT_ID", "\"$firebaseProjectId\"")
    buildConfigField("String", "GECKO_VERSION", "\"${geckoViewVersion.substringBefore('.')}\"")
    buildConfigField("String", "UPDATE_REPO", "\"Qu-Bi/QBrowse\"")
  }

  val releaseKeystoreFile = (project.findProperty("releaseKeystorePath")?.toString()
    ?: System.getenv("ANDROID_RELEASE_KEYSTORE_PATH"))
    ?.trim()?.takeIf { it.isNotEmpty() }?.let { file(it) }?.takeIf { it.exists() }
  val releaseKeystorePassword = (project.findProperty("releaseKeystorePassword")?.toString()
    ?: System.getenv("ANDROID_RELEASE_KEYSTORE_PASSWORD"))?.trim().orEmpty()
  val releaseKeyAlias = (project.findProperty("releaseKeyAlias")?.toString()
    ?: System.getenv("ANDROID_RELEASE_KEY_ALIAS"))?.trim().orEmpty()
  val releaseKeyPassword = (project.findProperty("releaseKeyPassword")?.toString()
    ?: System.getenv("ANDROID_RELEASE_KEY_PASSWORD"))?.trim().orEmpty()
  val hasReleaseSigning = releaseKeystoreFile != null &&
    releaseKeystorePassword.isNotEmpty() &&
    releaseKeyAlias.isNotEmpty() &&
    releaseKeyPassword.isNotEmpty()

  val testingKeystoreFile = project.findProperty("testingKeystorePath")?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let { file(it) }?.takeIf { it.exists() }

  signingConfigs {
    if (hasReleaseSigning) {
      create("release") {
        storeFile = releaseKeystoreFile
        storePassword = releaseKeystorePassword
        keyAlias = releaseKeyAlias
        keyPassword = releaseKeyPassword
      }
    }
    if (testingKeystoreFile != null) {
      create("testing") {
        storeFile = testingKeystoreFile
        storePassword = "android"
        keyAlias = "androiddebugkey"
        keyPassword = "android"
      }
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = true
      isShrinkResources = true
      signingConfig = when {
        hasReleaseSigning -> signingConfigs.getByName("release")
        testingKeystoreFile != null -> signingConfigs.getByName("testing")
        else -> signingConfigs.getByName("debug")
      }
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
  buildFeatures {
    compose = true
    aidl = false
    buildConfig = true
    shaders = false
  }

  packaging {
    jniLibs {
      useLegacyPackaging = false
    }
    resources {
      excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
  }

  splits {
    abi {
      isEnable = true
      reset()
      val requestedAbi = project.findProperty("targetAbi")?.toString()?.trim()
      if (!requestedAbi.isNullOrEmpty()) {
        include(*requestedAbi.split(",").map { it.trim() }.filter { it.isNotEmpty() }.toTypedArray())
      } else {
        include("arm64-v8a", "x86_64")
      }
      isUniversalApk = false
    }
  }
}

kotlin {
  jvmToolchain(17)
}

dependencies {
  val composeBom = platform(libs.androidx.compose.bom)
  implementation(composeBom)
  androidTestImplementation(composeBom)

  // Core Android dependencies
  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.lifecycle.runtime.ktx)
  implementation(libs.androidx.activity.compose)

  // Arch Components
  implementation(libs.androidx.lifecycle.runtime.compose)
  implementation(libs.androidx.lifecycle.viewmodel.compose)

  // Compose
  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.tooling.preview)
  implementation(libs.androidx.compose.material3)
  implementation("androidx.compose.material:material-icons-extended")

  // Browser, Persistence, Biometrics, Serialization, Network & Favicons
  implementation("org.mozilla.geckoview:geckoview:153.0.20260810162159")
  implementation("androidx.datastore:datastore-preferences:1.1.1")
  implementation("androidx.biometric:biometric:1.1.0")
  implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.0")
  implementation("com.squareup.okhttp3:okhttp:4.12.0")
  implementation("io.coil-kt:coil-compose:2.7.0")
  implementation("io.coil-kt:coil-gif:2.7.0")
  implementation("androidx.media3:media3-exoplayer:1.5.1")
  implementation("dev.chrisbanes.haze:haze:1.6.10")
  implementation("info.guardianproject:tor-android:0.4.8.22")
  implementation("androidx.localbroadcastmanager:localbroadcastmanager:1.1.0")
  implementation("androidx.credentials:credentials:1.5.0")
  implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
  implementation("androidx.browser:browser:1.8.0")
  implementation("androidx.work:work-runtime-ktx:2.10.0")
  implementation("com.google.mlkit:genai-prompt:1.0.0")
  implementation("com.google.mediapipe:tasks-genai:0.10.35")
  implementation(platform("com.google.firebase:firebase-bom:35.3.0"))
  implementation("com.google.firebase:firebase-messaging")

  // CameraX + ZXing for built-in Omnibox QR & Barcode Scanner
  implementation("androidx.camera:camera-core:1.4.2")
  implementation("androidx.camera:camera-camera2:1.4.2")
  implementation("androidx.camera:camera-lifecycle:1.4.2")
  implementation("androidx.camera:camera-view:1.4.2")
  implementation("com.google.zxing:core:3.5.3")
  // Tooling
  debugImplementation(libs.androidx.compose.ui.tooling)
  // Instrumented tests
  androidTestImplementation(libs.androidx.compose.ui.test.junit4)
  debugImplementation(libs.androidx.compose.ui.test.manifest)

  // Local tests: jUnit, coroutines, Android runner
  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)

  // Instrumented tests: jUnit rules and runners
  androidTestImplementation(libs.androidx.test.core)
  androidTestImplementation(libs.androidx.test.ext.junit)
  androidTestImplementation(libs.androidx.test.runner)
  androidTestImplementation(libs.androidx.test.espresso.core)

  // Navigation
  implementation(libs.androidx.navigation3.ui)
  implementation(libs.androidx.navigation3.runtime)
  implementation(libs.androidx.lifecycle.viewmodel.navigation3)
}
