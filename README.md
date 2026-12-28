# Precise Way Progress Claims

Precise Way Progress Claims is a private workspace for managing construction projects, contract work, variations and cumulative progress claims. Team members enter job information once; the app carries it into calculations and browser-generated documents.

## Platform and file handling

- Firebase Authentication provides email and password sign-in.
- Cloud Firestore stores workspace accounts, projects, variations and claims.
- The app does not use Firebase Storage, Cloudinary or file uploads.
- Users type attachment names into a claim. The names appear on the generated payment claim PDF; no attachment file is sent anywhere.
- PDFs are rendered in the browser. Use **Print / Save PDF** and choose a local destination in the browser print dialog.
- Microsoft sign-in is not connected yet.

## Sign-in and account access

There is no public sign-up page. An administrator provisions people and assigns their workspace role. Firebase user profiles live at `users/{uid}` and include `role` (`admin` or `user`) and an optional `disabled` flag. The account management functions use the Firebase Admin SDK; browser clients cannot write user profiles or change roles.

The Firebase Authentication **Email/Password** provider must be enabled. Password reset uses Firebase Authentication's email reset flow. Microsoft's provider can be enabled and wired to the login page later.

## Projects

An administrator creates a project with:

- Project name, code, contract/order number, respondent/builder and site details.
- Original contract value excluding GST, GST rate, retention rate and contract dates.
- One of three retention bases: **Contract value**, **Claimed work and variations**, or **Completed work only**. New projects default to **Contract value**; editing older projects keeps their existing basis.
- Claimant and respondent contact details printed on the payment claim PDF.
- Contract work lines, each with reference, description and ex-GST value.
- Team accounts allowed to use the project.

The project form shows the contract-line total and warns if it differs from the original contract value.

### Opening balances

For an existing project, the administrator can set the next claim number, previously certified net amount excluding GST, retention withheld to date and retention released to date. Enter the previous cumulative percentage on each contract line. Set an existing variation's opening cumulative percentage in the variation register. Those values seed the first claim created in this app.

## Variations

Create a variation quote with **Omit / Deduct** and **Add** sections. Each row stores a description, quantity, unit, rate and calculated item total. Omit/Deduct rows subtract from the quote; Add rows increase it. The net ex-GST result becomes the submitted variation value.

The register shows submission date, days outstanding for Submitted items, status, approval reference and approved amount. Submitted variations at 21 days or more are counted and highlighted. The register shows totals by status. Available statuses are Submitted, Approved, No cost, Costs withheld / noted, Being assessed, Reserving right to claim and Withdrawn.

An administrator may enter an approved amount. When the variation is Approved, claims use that amount; if it is blank, claims use the quote amount. No cost variations add no amount to a claim. An approved amount or status change applies to future draft claims. A submitted claim has a stored calculation snapshot so later variation changes do not recalculate that claim.

Each variation has a **Print quote** action. The quote PDF includes the line items, net value, client signature and date fields, and asks the client to approve and return it within seven days. **Print register PDF** produces a printable register with status, aging, approval references and values. Both use the browser print dialog and create no uploaded file.

## Progress claims

Create a draft against a project and choose its claim period. Claim numbers use the project's sequence and opening next-claim number. Drafts do not provide carry-forward values to new claims.

For each contract line and approved variation, the editor displays previous and current cumulative progress, this-period progress and dollar values. The previous values come from the last non-draft claim: its assessed cumulative percentages if assessed, or its submitted percentages if not assessed. If there is no such claim, the opening balances are used. The app does not copy values from a draft.

Submitted claims are locked for normal team members. Administrators can assess or reopen claims. A submitted claim stores its calculation and the project/variation calculation inputs used at submission. Later project or variation changes therefore do not silently recalculate a newly submitted claim.

## Claim calculation

All values are ex GST unless the row says including GST. Amounts are rounded to cents.

| Ref | Meaning |
| --- | --- |
| A | Cumulative original contract work, using each line's value and cumulative percentage. |
| B | Cumulative approved variations. Uses an approved amount if the administrator entered one; otherwise uses the quote amount. |
| D | Cumulative submitted variation values selected as unapproved claims. Their assessed values carry forward after assessment; an approved variation moves into B and a no-cost variation contributes zero. |
| E | Gross cumulative amount: `A + B + D`. |
| F | Cumulative retention withheld. It is never lower than the previous withheld amount unless a manual override is entered. |
| G | Cumulative retention released: earlier releases plus the release on this claim. |
| H | Cumulative net: `E - F + G`. |
| Current claim | `H - previously certified amount`. |
| GST / total | GST at the project's rate, then ex-GST current claim plus GST. |

For **Contract value**, retention is the rate multiplied by the original contract value plus the full value of every approved variation and every submitted variation claimed as unapproved, regardless of its completion percentage. For **Claimed work and variations**, the retention base is cumulative gross E. For **Completed work only**, the retention base is cumulative A plus B; D remains in E but is left out of F. A draft can enter a cumulative retention override, with a reason required.

The workbook sample has contract value `$126,200`, previous work `$88,340`, previous retention `$6,310`, previously certified `$82,030` and a `$4,480` claimed variation. At 5% retention, `$6,534` is withheld. With a `$3,267` current release, the claim total is `$49,921.30` including 10% GST. An assessment with `$126,200` work, `$1,400` approved variation, `$6,534` retention and no release is `$42,939.60` including GST; this assessment uses a manual cumulative retention override to preserve the supplied figure.

## Assessment and payment records

An administrator can enter assessed cumulative progress percentages for contract lines and approved variations, assessment amounts and a reason for a difference per line. The next claim carries the assessed cumulative percentages. The claim record also stores the builder invoice number, payment date and amount paid. These are records on the claim, not a builder-issued payment schedule.

## Payment claim PDF

The **Documents** page lists saved claims and generates the claimant's payment claim. The PDF includes claim and project details, claimant/respondent contact details, cumulative totals, contract work and variation breakdown, typed attachment names, and (for assessed claims) the assessment/payment record. It is not the builder's Payment Schedule and it is not an RCTI. The app does not generate either of those builder documents.

## Firestore collections and rules

| Collection | Stored information |
| --- | --- |
| `users` | Account display name, email, role and disabled state. Browser writes are denied. |
| `projects` | Project and contact details, contract settings, opening balances, work lines, team access and numbering counters. |
| `variations` | Quote line items, amount, status, approval details and opening cumulative percentage. |
| `claims` | Claim progress, prior balances, retention, calculation snapshot, attachments by name, assessment and payment records. |

Generated PDFs are not stored in a collection. The `documents` collection is not used by the current Documents screen.

`firestore.rules` checks that a normal user is active and currently assigned to the project's team for project, claim and variation access. User profile writes are denied. Team members can edit only their own draft claims, and cannot write assessment fields or change a submitted claim. Administrators can manage workspace data. Disabled users have no client access.

## Local development

Requirements: Node.js 20 or later, npm, Firebase CLI and JDK 21 or later for the Firestore emulator used by the current Firebase CLI. Install the Firebase CLI once with `npm install --global firebase-tools`.

1. Copy `.env.example` to `.env.local` (create it if the example is not present) and add the Firebase web app settings. Do not commit `.env.local`.
2. Install dependencies:

   ```powershell
   npm ci
   npm --prefix functions ci
   ```

3. Run the calculation and variation model tests:

   ```powershell
   npm run test:claims
   ```

4. Run the Firestore rules tests in the local emulator:

   ```powershell
   npm run test:rules
   ```

5. Start the website:

   ```powershell
   npm run dev
   ```

6. Open `http://127.0.0.1:5173`. To create a production bundle, run `npm run build`.

## Firebase deployment

Use the Firebase project that owns the app. The steps below deploy the functions, Firestore rules and web app; they do not configure Firebase Storage.

1. Make sure the Firebase project has Cloud Firestore created and Email/Password enabled in Authentication.
2. Put the web app configuration in `.env.local` using `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID` and `VITE_FIREBASE_APP_ID`. `VITE_FIREBASE_MEASUREMENT_ID` is optional.
3. Install and verify dependencies/builds:

   ```powershell
   npm ci
   npm --prefix functions ci
   npm run test:claims
   npm run test:rules
   npm run build
   npm --prefix functions run build
   ```

4. Install Firebase CLI if it is not already installed, then sign in and select the correct project:

   ```powershell
   npm install --global firebase-tools
   firebase login
   firebase use --add
   ```

   Select the Firebase project and save the alias as `default`. Confirm it with `firebase use`.

5. Deploy all three parts:

   ```powershell
   firebase deploy --only functions,firestore:rules,hosting
   ```

6. Open the Hosting URL printed by Firebase CLI. Confirm email/password sign-in, project access and claim/variation operations. In the Firebase console, verify the deployed rules are the contents of this repository's `firestore.rules`.

The Cloud Functions are in `functions/src/index.ts` and deploy to the configured project. They handle account administration and block public sign-up. They do not upload or generate documents.

## Source map

- `src/App.tsx` — workspace shell and navigation.
- `src/auth/AuthContext.tsx` — Firebase sign-in session and role/profile lookup.
- `src/ProjectsPage.tsx` — project editor, work lines and opening balances.
- `src/VariationsPage.tsx` — variation quote entry and register.
- `src/VariationPdf.tsx` — printable variation quote and register.
- `src/ClaimsPages.tsx` — claims, progress entry and assessment/payment records.
- `src/claim-model.ts` — claim calculations, variation pricing and carry-forward helpers.
- `src/DocumentsPage.tsx` and `src/ClaimPdf.tsx` — browser-generated claimant payment claim.
- `tests/claim-model.test.mjs` — calculation tests.
- `tests/firestore-rules.test.mjs` — emulator security tests.
- `firestore.rules` — client-side Firestore access policy.
- `functions/src/index.ts` — account-management functions.
