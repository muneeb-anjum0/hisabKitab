# HisabKitab

<p>
  <img src="app/public/brand-emblem.png" alt="HisabKitab emblem" width="96" />
</p>

> Every rupee has a job.

[![Build and tests](https://github.com/muneeb-anjum0/hisabKitab/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/muneeb-anjum0/hisabKitab/actions/workflows/quality.yml)
[![Latest release](https://img.shields.io/github/v/release/muneeb-anjum0/hisabKitab?color=f3d52e&label=Android%20release)](https://github.com/muneeb-anjum0/hisabKitab/releases/latest)

A comic-styled Android money manager built for everyday life in Pakistan. Track money coming in, remember what went out, and give your money a purpose without turning your personal finances into a spreadsheet chore.

**Status: Completed · v1.3.0**

The planned app and public website are complete. Feedback and bug reports are still welcome; future additions are optional improvements.

[Website](https://hisabkitab-a0c26.web.app) · [Download the latest APK](https://github.com/muneeb-anjum0/hisabKitab/releases/latest/download/HisabKitab.apk) · [Release notes](https://github.com/muneeb-anjum0/hisabKitab/releases/latest) · [Report an issue](https://github.com/muneeb-anjum0/hisabKitab/issues)

[Features](#what-makes-it-useful) · [Screenshots](#screenshots) · [Install](#install-and-use) · [Development](docs/DEVELOPMENT.md) · [Changelog](CHANGELOG.md)

## Why I built it

Knowing your balance does not always tell you what your money is for, or where it went. A bank notification might tell you that Rs. 600 left your account, but it will not remind you whether it was groceries, a bill, or money sent to a friend.

I wanted a money book that felt personal and approachable: clear amounts, useful context, and a bit of character. HisabKitab grew through months of designing, building, testing on my phone, and reworking the parts that felt confusing in daily use.

**Mission:** Help people record and understand everyday money with less effort.

**Vision:** Make keeping track of money a habit that feels manageable, whether you use one simple book or separate funds for home, hobbies, and shared expenses.

## What makes it useful

- **One book or separate funds.** Keep things simple with funds off, or organize and share funds when you need them.
- **Bank alerts with a human review.** Configure multiple banking apps and their notification patterns. Captured entries wait for you to add a sender or purpose, correct the type or fund, save, or ignore them. Unknown money alerts can become new rules after review.
- **A spending plan you control.** Safe to Spend applies your chosen percentage to this month's income, subtracts spending, and respects your available balance. A live preview shows what changing the plan means. It does not move or lock money.
- **Monthly books that add up.** See income and spending trends, money carried forward, and relevant fund or category breakdowns. Export a formatted Excel workbook with a summary, ledger, and running balance.
- **Everyday essentials.** Searchable transactions, money lots, categories, recurring entries, optional reminders, backups, and offline changes queued for sync.
- **A consistent comic style.** Bold type, framed cards, light and AMOLED themes, compact forms, and animated balances.

## How I built it

The interface is written in **JavaScript with React**, styled with CSS, and built with Vite. **Capacitor** packages it as an Android app. Native **Java** handles Android integrations such as bank notification capture and home-screen widgets. **Firebase Authentication and Firestore** provide accounts, shared ledger access, and synchronization.

The landing page lives separately from the ledger application, in the same repository. The website introduces the app and downloads the signed Android APK from GitHub Releases.

## What I learned along the way

- **Money needs careful rules.** Splitting income, moving money between funds, archiving history, and carrying balances forward must not count the same money twice. Ledger and access-rule tests help protect those relationships.
- **Automation needs context.** Bank notifications change wording. Configurable matching and a review queue let the user decide what a payment actually meant before it enters the book.
- **A smaller form can be more useful.** Repeated phone testing led to stacked fields, optional details under Advanced, and popup headers that scroll away when the keyboard is open.
- **A balance and a budget answer different questions.** Safe to Spend needed clearer labels and a preview so a zero estimate did not look like missing money.
- **Shipping is part of building.** Offline sync, Android dark-mode text selection, real Excel formatting, release signing, and reliable download links all needed attention beyond the main screens.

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

## Install and use

**Requires Android 7.0 or newer.**

Download [HisabKitab.apk](https://github.com/muneeb-anjum0/hisabKitab/releases/latest/download/HisabKitab.apk), open it on Android, and allow installation from your browser or file manager if prompted. Install updates over the existing app to keep local data; official releases use the same signing key.

Enable bank notification access only if you want notification capture. Pending notifications stay on your device until you save them. Matching and delivery can vary, so check entries before saving. Regularly export an account backup from Profile, especially before uninstalling. Restoring a backup is intended for the same account into an empty ledger.

Safe to Spend uses income received this month; money carried from an earlier month remains in your available balance but does not increase that month's spending plan.

## For developers

See the [development guide](docs/DEVELOPMENT.md) for setup, architecture, tests, builds, and release steps. Run `npm ci` and `npm run dev` to start the landing page. The developer guide includes the separate Android UI command and Firebase setup.

Read [contributing](.github/CONTRIBUTING.md) before sending changes and the [security policy](.github/SECURITY.md) for private vulnerability reporting.

Built by [Muneeb Anjum](https://github.com/muneeb-anjum0). If the app is useful to you, try it, share feedback, or give the repository a star.
