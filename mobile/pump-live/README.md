# POKOBOT iPhone companion (free preview)

This is a native React Native WebView shell for iPhone. It loads the actual POKOBOT site and actual Pump.fun board as separate top-level WKWebView pages. It does not iframe Pump.fun or proxy/alter Pump.fun response headers.

## Run without a Mac

1. Install **Expo Go** from the iPhone App Store (free).
2. Open the POKOBOT website and choose **PUMP LIVE → Open native iPhone view**.
3. The launcher creates an anonymous Expo Snack and opens it in Expo Go.
4. Use the POKOBOT / PUMP LIVE switch in the app. Both web views remain mounted so the page and scroll state can stay in place while switching.

Expo SDK 58 / react-native-webview 14.0.1. The native WebView module is included in Expo Go.

## Important

This is a free preview running inside Expo Go, not a separately branded App Store app. The iPhone must have internet access. Pump.fun login and wallet flows remain subject to Pump.fun's own compatibility and security checks.