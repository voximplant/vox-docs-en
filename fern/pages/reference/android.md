# Overview

Welcome to the **Voximplant Android SDK v3 reference**. This SDK enables native Android applications to establish real-time voice and video calls, join multi-party conferences, and stream WebRTC media.

Android SDK v3 uses a modular architecture managed through a centralized Bill of Materials (BOM), delivering first-class support for modern Kotlin conventions and Jetpack Compose.

---

## SDK architecture

The SDK is divided into focused modules so you only bundle the dependencies your application needs:

* **`android-sdk-core`**: Core runtime for initialization, socket connection to Voximplant cloud nodes, and user authentication.
* **`android-sdk-calls`**: Audio and video call management, WebRTC media streaming, DTMF tones, and quality telemetry.
* **`android-sdk-renderer-compose`**: Declarative Jetpack Compose components and utilities for rendering local and remote camera feeds.

The Android SDK runtime follows modern Kotlin patterns with singleton controllers and asynchronous callbacks:

* **Core initialization**: [VICore](/reference/androidsdk3/android/sdk/core/vicore) prepares global native libraries and requires initialization once in your `Application.onCreate()`.
* **Client singleton**: The [Client](/reference/androidsdk3/android/sdk/core/client) object controls cloud connectivity, user sessions, and global network listeners ([ClientSessionListener](/reference/androidsdk3/android/sdk/core/clientsessionlistener)).
* **Call interface**: The [Call](/reference/androidsdk3/android/sdk/calls/call) interface provides methods to answer, hold, mute, send DTMF tones, and track call quality events via [CallListener](/reference/androidsdk3/android/sdk/calls/calllistener).

---

## Reference categories

Explore detailed API documentation across these core areas:

* **[Core and connection reference](/reference/androidsdk3/android/sdk/core/overview)** — Detailed docs for `VICore`, `Client`, connection parameters, and authentication callbacks.
* **[Calls and conferences reference](/reference/androidsdk3/android/sdk/calls/overview)** — API references for `Call`, call settings, conference management, and DTMF signaling.
* **[Audio device management](/reference/androidsdk3/android/sdk/core/audio/overview)** — Automatic and manual audio routing across speakerphone, earpiece, wired headsets, and Bluetooth devices.
* **[Video rendering and Compose]()** — UI components for displaying video streams in Jetpack Compose and traditional Android Views.
* **[Call quality and statistics](/reference/androidsdk3/android/sdk/calls/stats/overview)** — Telemetry events for packet loss, network latency, codec mismatches, and connection degradation.