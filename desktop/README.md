# The desktop app

The same app as `npm start`, in a window of its own, with several accounts. `src/main.ts` holds the window and the connections, `src/backend.ts` runs `app/chat/server.ts` for the open connection.

## Build

    (cd desktop && npm ci)
    desktop/build-runner.sh          once: the model runner, needs Xcode and cmake
    node desktop/build.ts            desktop/out/SFMC-Local-AI-<version>-arm64.dmg

The version is in `desktop/package.json`. The model files are not in Git: `npm run models` downloads them. The build stops if they are not the tested ones. Only files named in `build.ts` get in, and the result is searched for names, IDs and paths of the computer it was built on.

## Check

    node --test desktop/connections.test.ts      connections, modes, addresses
    node desktop/build.ts --test --dir           a build for the next line only, never give it to anybody
    node desktop/app-check.ts                    drives the app window against a made-up account
    node desktop/installer-check.ts              the finished .dmg, with an empty home folder

The test build uses a stand-in for the Keychain. The real one has to be tried by hand.

## Signing

Without a certificate the app is not signed. macOS then blocks the first start: System Settings, Privacy & Security, Open Anyway. After an update macOS also asks for the Keychain password again, because it sees another program. Both end with an Apple Developer ID. When there is one, set these before building, and the app is signed and notarized:

    CSC_LINK, CSC_KEY_PASSWORD                              the certificate
    APPLE_API_KEY, APPLE_API_KEY_ID, APPLE_API_ISSUER       for notarization

This path has not been run yet, because there is no certificate.

## Windows, later

Paths, the secure storage and the build settings are ready for it. Missing: a runner built for Windows, and tests there.
