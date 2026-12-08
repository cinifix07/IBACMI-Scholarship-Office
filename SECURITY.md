# Security hardening report

This report describes the application state after the security review. The Convex backend changes were deployed to the configured **development** deployment. A production deployment was not performed.

## Findings addressed

- Unauthenticated Convex calls could read all grantee rows, activity logs, and archive entries. Several admin operations could also modify grantee data, clear logs, restore archive records, or permanently delete archived records without an admin check. These endpoints now require an active administrator session; the admin UI passes its session token.
- The public grantee search returned complete database documents, including private file references. It now returns only fields used by the public results table and rejects search strings over 120 characters.
- Google Drive file downloads now require an active administrator bearer session and verify the requested Drive file ID is referenced by an official grantee or applicant record before the server forwards it to Apps Script.
- A public administrator bootstrap mutation contained and returned a hardcoded administrator password and could reset the account to that password. The mutation has been removed from the active code and archived source copies. The designated bootstrap administrator account is disabled on login if it still has a legacy plaintext password and must be securely reprovisioned.
- New and reset passwords are stored as salted PBKDF2-SHA-256 hashes. Existing plaintext passwords migrate to hashes after a successful sign-in. Administrator sessions now expire after eight hours; student sessions retain their existing 30-day duration. Sign-in attempts are throttled per hashed email or School ID after eight failures in 15 minutes.
- Password reset previously returned its OTP to the browser, which defeated the phone verification. OTP delivery now happens through a server-side HTTPS webhook to the email stored on the same active `admins` record; the submitted email/School ID and phone must match that record. Only an OTP hash is stored and the code is never returned to the client. Requests are limited to one per account per minute and five per hour; each code is invalidated after five incorrect attempts.
- Public quick-action submissions now validate and bound fields, fix their source/status server-side, and allow at most one submission per email each minute.
- Applicant submission now bounds and validates input fields server-side. Submitted documents are read from Convex Storage and checked for PDF metadata, size, `%PDF-` header, and `%%EOF` marker before any applicant record is written.
- Vercel response headers now include HSTS, `nosniff`, clickjacking protection, a referrer policy, a restrictive permissions policy, and CSP directives for framing, plugins, and the base URL.
- `.env` files are ignored, `.env.example` contains placeholders, and Vite-prefixed values are limited to public deployment addresses and the optional public Turnstile site key.

## Password and account migration

New registrations and password resets receive PBKDF2 hashes. Existing accounts are upgraded the next time they sign in successfully. Accounts that have not signed in since this change may still have a legacy plaintext password in the Convex database and need a successful sign-in or password reset before they are migrated.

The former default administrator credential was present in source code, so treat it as compromised. The public bootstrap function that could recreate it is gone. If an account still uses that exact legacy default, it is disabled on a login attempt and must be reset through an authorized administrator provisioning process.

## Required server configuration

Set these values only in Convex deployment environment variables. Never put them in `VITE_*` variables or commit real values:

```powershell
npx convex env set OTP_DELIVERY_URL "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec"
npx convex env set OTP_DELIVERY_SECRET "<server-only webhook secret>"
npx convex env set GOOGLE_DRIVE_UPLOAD_URL "<configured Apps Script URL>"
npx convex env set GOOGLE_DRIVE_UPLOAD_SECRET "<server-only upload secret>"
```

For Gmail delivery, create a Google Apps Script web app using [`scripts/gmailOtpWebhook.gs`](scripts/gmailOtpWebhook.gs). In Apps Script project settings, add a Script Property named `OTP_DELIVERY_SECRET` with the same random value used in Convex. Deploy it as a Web app that executes as the deploying Gmail account; grant access to anyone so Convex can call it. The webhook checks the secret, sends the message to the registered email address using `MailApp`, and returns success only after Gmail accepts the message. Keep the endpoint URL and secret in Convex environment variables only. Until both are configured, password recovery intentionally fails closed and directs users to the Scholarship Office. Google Apps Script email quotas apply.

The browser may contain `VITE_CONVEX_URL`, `VITE_CONVEX_SITE_URL`, `VITE_BASE_PATH`, and `VITE_TURNSTILE_SITE_KEY`; these are public settings, not secrets. The actual Turnstile site key is not configured in this project.

## HTTPS and deployment

`vercel.json` adds security headers. Vercel handles HTTPS for its deployments; confirm the production domain has HTTPS enabled and test its HTTP-to-HTTPS redirect. If publishing through GitHub Pages instead, enable **Enforce HTTPS** in the repository's Pages settings. These headers do not change local Vite HTTP development.

## Turnstile status

Turnstile is **not active**. A widget-only change would be bypassable, so each public submission must be routed through a backend action that validates the single-use token with Cloudflare Siteverify before calling its mutation. Add the public site key to the production frontend configuration and the secret key only to the Convex deployment, then integrate and verify every public form (registration, applicant submission, public support/contact forms, and password recovery). Cloudflare requires server-side validation; tokens expire after five minutes and cannot be reused. Follow the [Cloudflare server-side validation guide](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).

## Verification

- `npm run lint`: passed.
- `npm run build`: passed; Vite still reports the existing large JavaScript chunk warning. This is a performance warning, not evidence of a leaked secret.
- `node --test tests/*.test.mjs`: 89 passed, 0 failed.
- `npm audit --audit-level=high`: 0 vulnerabilities across production and development dependencies. Updated Convex/Vite and PDF.js/DOMPurify dependencies; pinned transitive `ws` to the patched 8.23 line.
- Credential-pattern scan of app source, Convex functions, public assets, and production bundle: no matching private-key, common secret-token, or secret-named Vite variable patterns found. This is a pattern scan, not proof that no secret of any kind exists.
- The production site’s HTTPS redirect and response headers require a live deployment check.
- Turnstile and Gmail OTP delivery require real provider configuration and end-to-end verification.

## Remaining risks and release checklist

1. Deploy the Gmail Apps Script webhook, configure its matching secret in Apps Script and Convex, and verify delivery, expiry, single-use behavior, wrong-phone responses, and resend cooldown.
2. Complete server-verified Turnstile integration on all public submission paths. Identifier-based login throttling does not replace IP-based edge throttling.
3. Rotate every previously exposed secret, including the former default administrator password and any upload secrets that may have been committed or shared. This report does not print or infer secret values.
4. Arrange migration/reset for accounts that have not yet transitioned from legacy plaintext passwords.
5. Verify production HTTPS redirects, HSTS, and headers on the actual hosting provider and custom domain.
6. Run the full automated suite and production build; recheck dependency advisories and deployed Convex access controls before production.

This hardening significantly closes the identified access-control and credential handling issues, but it is not a claim that every OWASP risk or external deployment control has been fully verified.
