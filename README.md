# Kingsfall Backgammon

Use Node 24 and npm ci. Run npm run dev for Vite, npm run lint and npm test for local checks, then npm run build to type-check and create dist. Serve dist over HTTPS. Both the web and Android builds use relative URLs. Keep the existing Android origin and the root index path for the billing bridge.

## Architecture

- src/main.tsx owns RTL navigation, settings and the mode carousel. Jewel uses a procedural Three.js mesh and an interactive CSS fallback.
- src/Game.tsx, src/Board.tsx, src/BoardScene.tsx and rules.js handle the board, local turns and AI. Online moves and rolls are submitted through src/useMatch.ts and network.js. Only server snapshots advance an online match.
- src/Account.tsx and src/billing.js use the existing Supabase session and native Bazaar bridge. The client never grants tokens. Guest and browser purchases remain disabled.
- The additive migration 20261204190500_nard_personal_history.sql requires separate review and deployment. Until then purchase history is unavailable and match history uses local results. Do not replay older migrations on an existing database.

## Android test build

Build dist first. With an installed Android SDK 35, build tools 35.0.0, JDK 17 or 21 and Gradle 8.9, run gradle -p android assembleDebug -PnardBillingEnabled=true. Verify assets in the APK match dist and use apksigner verify. The debug certificate cannot replace a store-signed installation. Use a separate device or emulator. Keep release keys, provider credentials and server gates outside source control. Verify both products, cancellation, recovery, idempotent settlement, WebView and reconnection on a dedicated test environment before release.

The home and match environments use original generated artwork, procedural geometry, Vazirmatn (OFL), Lucide (ISC) and GSAP under its standard license. See package-lock.json for pinned software licenses.

## League, tournament and publishing

The competitions menu opens league fixtures, tournament registration and match history. The foreground match watcher follows the authenticated server assignment. League and tournament matches join by assigned ID and have no quick-play rematch. The countdown uses server time. Admin format controls require both the existing role check and server authorization.

Run npm run pages before publishing main. It type-checks and builds the application from web/ and updates the tracked site/ bundle for GitHub Pages, which serves main at the repository root. Commit that bundle together with source changes. The root entry files preserve old URLs including the password recovery fragment. Use node scripts-pages.mjs --verify to check the published bundle matches dist. Android and Vercel consume dist directly.
