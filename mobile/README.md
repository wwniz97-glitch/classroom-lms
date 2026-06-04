# Mobile build

This project uses Capacitor to wrap the existing LMS PWA into native iOS and Android projects.

## Local commands

```bash
npm install
MOBILE_API_BASE=https://your-api-domain.example npm run build:mobile-web
npm run mobile:sync:android
npm run mobile:sync:ios
npm run mobile:ios
npm run mobile:android
```

## Notes

- iOS builds require Xcode on macOS and an Apple Developer account for TestFlight/App Store.
- Android builds require Android Studio and a Google Play Console account for Play Store.
- The current `webDir` is `school-app`, so the app shell is bundled from the existing web/PWA files.
- For production, set `MOBILE_API_BASE` to the hosted backend/domain instead of a temporary tunnel.
