# HisabKitab

> Every rupee has a job.

HisabKitab is a comic-styled Android money manager for Pakistani rupees. Record income and expenses, organize money into funds, and understand what is available without losing track of the details.

[Visit the website](https://hisabkitab-a0c26.web.app) · [Download the latest published APK](https://github.com/muneeb-anjum0/hisabKitab/releases/latest) · [Report an issue](https://github.com/muneeb-anjum0/hisabKitab/issues)

The website introduces the app and links to its Android download. The application itself runs in the APK. Use the latest release for the current stable Android build.

## Screenshots

[See the screenshots on the website](https://hisabkitab-a0c26.web.app/#screenshots)

### Light theme

<p>
  <img src="website/screenshots/home-light.webp" alt="Home · Light in HisabKitab" width="150" />
  <img src="website/screenshots/quick-actions-light.webp" alt="Quick actions · Light in HisabKitab" width="150" />
  <img src="website/screenshots/add-expense.webp" alt="Add an expense in HisabKitab" width="150" />
  <img src="website/screenshots/funds-light.webp" alt="Funds · Light in HisabKitab" width="150" />
</p>

<p>
  <img src="website/screenshots/create-fund.webp" alt="Create a fund in HisabKitab" width="150" />
  <img src="website/screenshots/funds-off.webp" alt="Funds mode off in HisabKitab" width="150" />
  <img src="website/screenshots/activity-light.webp" alt="Transactions · Light in HisabKitab" width="150" />
  <img src="website/screenshots/activity-filters.webp" alt="Transaction filters in HisabKitab" width="150" />
</p>

<p>
  <img src="website/screenshots/activity-month.webp" alt="Transaction month picker in HisabKitab" width="150" />
  <img src="website/screenshots/recap.webp" alt="Monthly recap in HisabKitab" width="150" />
  <img src="website/screenshots/recap-breakdown.webp" alt="Spending breakdown in HisabKitab" width="150" />
  <img src="website/screenshots/profile-light.webp" alt="Profile · Light in HisabKitab" width="150" />
</p>

<p>
  <img src="website/screenshots/recurring.webp" alt="Recurring money in HisabKitab" width="150" />
  <img src="website/screenshots/nayapay.webp" alt="NayaPay auto-log in HisabKitab" width="150" />
</p>

### AMOLED theme

<p>
  <img src="website/screenshots/sign-in.webp" alt="Sign in · AMOLED in HisabKitab" width="150" />
  <img src="website/screenshots/home-dark.webp" alt="Home · AMOLED in HisabKitab" width="150" />
  <img src="website/screenshots/quick-actions-dark.webp" alt="Quick actions · AMOLED in HisabKitab" width="150" />
  <img src="website/screenshots/funds-dark.webp" alt="Funds · AMOLED in HisabKitab" width="150" />
</p>

<p>
  <img src="website/screenshots/activity-dark.webp" alt="Transactions · AMOLED in HisabKitab" width="150" />
  <img src="website/screenshots/profile-dark.webp" alt="Profile · AMOLED in HisabKitab" width="150" />
</p>

## What you can do

- See your available balance, this month's income and spending, and add an expense from the home screen.
- Set a monthly **Safe to Spend** percentage. The estimate uses this month's income and spending in active funds, limited to your available balance; carried-forward money is not new income. It is a guide and does not lock money.
- Create personal or shared funds, record income and expenses, move money between funds, and review money lots.
- Let the app create an **All in One Fund** when you add income without choosing a fund. When recording an expense, a single available fund is selected automatically; with several funds, choose one.
- Browse transactions by month, search and filter them, and view details. Archived funds' entries are hidden from the Transactions screen until restored. Transfers are hidden if either fund is archived; split income shows the portion allocated to active funds.
- View monthly and per-fund summaries and export Excel workbooks.
- Manage categories, recurring entries, optional Android reminders, account backups, and dark mode from Profile. Recurring entries are recorded when the app is next opened after their due date; optional Android reminders notify you before an upcoming payment.
- Configure bank notification review on Android. Add banking app names and separate keywords for money spent and received, choose a fund, and enable notification access in Profile. Matching notifications wait privately on your device until you review and save them. Two distinct matching words are enough, even when wording changes. During review, correct the entry type or description, or save without details. The chosen destination fund stays saved when capture is turned off.
- Work offline; supported changes are cached and queued for synchronization when connectivity returns.

## Installing and protecting your data

Download an APK from the releases page and open it on your Android device. Android may ask you to allow installation from the browser or file manager. An update must be signed with the same key as the installed app; otherwise Android requires an uninstall. Sync and export a backup before uninstalling.

Bank notification review requires Android notification access, which can expose notifications from other apps to HisabKitab. The listener matches the banking app names and keywords you configure. Matches in both direction lists are flagged for review; notifications containing multiple currency amounts are skipped. Parsed transaction details are stored privately on the device until imported. Notification delivery and matching are not guaranteed, and distinct or updated notifications may result in duplicates. Review your ledger. Google Play Protect may block internet-sideloaded APKs requesting notification-listener access in certain markets.

Your account data is stored in Firebase and access to a shared fund is limited to its members. Export a backup from Profile regularly. Restore is intended for the same account into an empty account; the backup reconstructs other members' shared contributions because their private income records are not included.

Archiving a fund preserves its history. The app only permits permanent deletion of empty funds; a bulk deletion feature is not currently available. Dark mode is saved per account and cached on the device.

## Development

The Android app uses React, Vite, Capacitor, and Firebase. The public website is a separate Vite entry point. Start with the [developer guide](docs/DEVELOPMENT.md) for setup, tests, Android builds, Firebase rules, and repository structure. See [contributing](.github/CONTRIBUTING.md) and [security](.github/SECURITY.md) for project policies.

## Future ideas

Possible improvements include more flexible recurring schedules, richer spending insights, receipt attachments, stronger accessibility, optional app lock, and Play Store distribution. These are ideas rather than promised features or dates.

Built and maintained by [Muneeb Anjum](https://github.com/muneeb-anjum0).
