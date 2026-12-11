# Contributing

HisabKitab's planned scope is complete. Bug fixes, accessibility improvements, and focused suggestions are welcome. For a larger feature, open an issue first to discuss how it fits the app.

Keep the comic style consistent, forms compact, and labels easy to understand. Changes involving money should preserve ledger history, transfer pairs, split income, and shared-fund access.

## Before opening a pull request

1. Follow the [development guide](../docs/DEVELOPMENT.md) for setup. Run `npm run check` and the additional native or rules checks relevant to your change.
2. Add focused tests for changed ledger calculations, notification matching, or data behavior.
3. Test affected phone flows in light and dark themes, including the keyboard and small screens.
4. Explain the problem, resulting behavior, and validation in the pull request.

Do not commit credentials, signing keys, personal ledger data, or generated build folders. `releases/HisabKitab.apk` is updated only when publishing an official signed release. Use [private reporting](SECURITY.md) for security issues.
