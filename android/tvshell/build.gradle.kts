// android/tvshell/build.gradle.kts
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Build setup for the TV shell: the Android library both apps' Android TV apps are made from.

// Included by each app's Android TV project (settings.gradle.kts), whose build.gradle.kts gives
// the plugins' versions.
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "org.playfish.tvshell"
    compileSdk = 34

    defaultConfig {
        minSdk = 24
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}
