# QBrowse Android R8 / ProGuard rules

# Native JNI bridge (Rust libqbrowse_mobile_ffi.so)
-keep class com.qbrowse.android.nativecore.** { *; }
-keep class com.qbrowse.android.media.** { *; }
-keepclasseswithmembernames class * {
    native <methods>;
}

# Kotlinx Serialization
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.qbrowse.android.model.**$$serializer { *; }
-keepclassmembers class com.qbrowse.android.model.** {
    *** Companion;
}
-keepclasseswithmembers class com.qbrowse.android.model.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep enum com.qbrowse.android.model.** { *; }
-keep,includedescriptorclasses class com.qbrowse.android.data.StoredWebPushSubscription$$serializer { *; }
-keepclassmembers class com.qbrowse.android.data.StoredWebPushSubscription {
    *** Companion;
}
-keepclasseswithmembers class com.qbrowse.android.data.StoredWebPushSubscription {
    kotlinx.serialization.KSerializer serializer(...);
}

# Room / WorkManager (R8 full mode strips no-arg <init>() on RoomDatabase_Impl subclasses)
-keep class * extends androidx.room.RoomDatabase {
    public <init>();
}
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class androidx.work.** { *; }
-keep class com.qbrowse.android.data.QSyncNotificationWorker { *; }
-keep class com.qbrowse.android.data.QSyncFirebaseMessagingService { *; }
-keep class com.google.firebase.messaging.** { *; }
-dontwarn com.google.firebase.messaging.**

# Mozilla GeckoView
-keep class org.mozilla.geckoview.** { *; }
-keep class org.mozilla.gecko.** { *; }
-dontwarn org.mozilla.geckoview.**
-dontwarn org.mozilla.gecko.**

# Tor Android / JNI
-keep class org.torproject.** { *; }
-dontwarn org.torproject.**
-keep class net.freehaven.tor.** { *; }
-dontwarn net.freehaven.tor.**

# Haze GPU Blur
-keep class dev.chrisbanes.haze.** { *; }
-dontwarn dev.chrisbanes.haze.**

# Media3 / ExoPlayer, Coil, OkHttp, Biometric, Credentials, WorkManager, GenAI
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**
-dontwarn okhttp3.**
-dontwarn okio.**
-keep class com.google.mediapipe.** { *; }
-dontwarn com.google.mediapipe.**
-keep class com.google.mlkit.** { *; }
-dontwarn com.google.mlkit.**
-keep class androidx.credentials.** { *; }
-dontwarn androidx.credentials.**

# CameraX & ZXing (Omnibox QR Scanner)
-keep class androidx.camera.** { *; }
-dontwarn androidx.camera.**
-keep class com.google.zxing.** { *; }
-dontwarn com.google.zxing.**

# Play Services FIDO2 / WebAuthn & SafeParcelables (used by GeckoView WebAuthnTokenManager)
-keep class com.google.android.gms.fido.** { *; }
-dontwarn com.google.android.gms.fido.**
-keep class com.google.android.gms.common.internal.safeparcel.** { *; }
-keepclassmembers class * implements android.os.Parcelable {
    public static final ** CREATOR;
}
