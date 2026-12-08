# Global Scholarship Guide

One `ScholarshipGuideProvider` is mounted inside the existing shared `App` and Convex/error providers. `GlobalScholarshipGuide` and its tour overlay are lazy-loaded. Landing, Student and Admin register navigation adapters rather than mounting additional guide instances. This application uses component state for interface/module navigation, so adapters publish the actual active page, including administrative modal modules, rather than relying on URL paths alone.

## Behavior

- Default Bisaya greetings and role-specific quick replies; English is selectable for subsequent answers. Existing messages retain their original language.
- Structured workflow knowledge answers common questions and supplies allowlisted navigation shortcuts. This is a **knowledge-based website guide**, not an external generative-model integration. No AI provider key, new dependency, or external conversation service is required. Unknown answers refer users to the Scholarship Office.
- Student advice reads only missing-field labels, lock state, and recorded scholarship status from the existing authorized profile and its current form validation. Snapshots are bound to the server-verified account ID. It does not fetch other students' profiles or infer approval from completion.
- The three tours highlight real, visible elements, scroll them into view, and offer Next, Previous, Skip, Finish and restart controls. Hidden or absent targets are excluded. Tours pause when another application modal is open.
- Navigation opens existing UI only. No guide action writes records, uploads files, finalizes reports, deletes/restores items, or sends staff messages. Existing form validation and confirmations remain in control.
- Guide messages are separate from visitor/student/staff support chat. Support shortcuts open that existing chat without copying or submitting guide messages.
- Chat messages, timestamps and minimized/expanded state survive interface/module navigation. The current conversation is kept in memory, capped at 80 messages, and cleared when the verified account or interface scope changes. It is not persisted to browser storage or Convex. Refresh starts a new guide conversation.
- Bottom-left launcher, soft orange/maroon/white panel, supplied character avatar, subtle animation, keyboard controls, Escape, reduced-motion support, responsive layout and visual-viewport sizing. The compact layout keeps the composer accessible in short viewports. On small screens the existing support launcher is hidden while the guide panel is open; opening support closes the guide. Application modals temporarily hide the guide and preserve its state.
- Admin positioning accommodates the collapsed/pinned sidebar. The expanded chat is intentionally an overlay and can be minimized to access underlying page/footer content.

## Authentication and privacy

`scholarshipGuide.identity` checks `supportSessions`, session expiry, role agreement, and an active linked account. Its response contains only role, account ID and expiry. Missing/invalid credentials receive visitor scope. Browser role claims alone cannot enable role-specific guide actions. Expiry timers handle the application's 30-day sessions without exceeding JavaScript's timer limit; navigation also checks expiry at the moment of action.

The guide does not expose credentials, log chat text, or send prompts/student information to an AI provider. Existing Convex endpoint permissions continue to apply independently of the guide UI. Role guidance is procedural, not an authorization grant.

## Character avatar

The supplied `Anime Character 20-Frame Sticker Sheet.png` is saved unchanged as `src/assets/scholarship-guide-character-sheet.png`; source and copied SHA256 hashes match. `GuideAvatar.jsx` selects poses from its original five-column/four-row layout using CSS, without editing the image. Circular framing excludes the sheet's labels and frame numbers.

The shared avatar replaces the temporary logo in the launcher, loading state and chat header, and appears in tour cards. Poses respond to greeting, thinking, search, information, upload, student status, encouragement, support and tour states. Gentle launcher movement respects reduced-motion preferences; unrelated poses are not played as a continuous video. The original sheet remains available for future pose additions. Pre-change UI files are backed up in `backups/guide-character-20261029-183519/`.

## Verification

- 31 tests passed across guide identity/knowledge, Student Accounts, student profiles and error handling.
- Full `App` browser flow tested with real handler logic and a synthetic isolated database: visitor → student → admin → visitor, role-isolated history, actual profile validation/status, scoped shortcuts, all three tours, and no guide-triggered mutations. Tests also cover chat widths 320/375/768/1024/1440, mobile tours and compact composer positioning.
- `tests/scholarship-guide-access-check.mjs` confirmed the live development identity API grants only visitor scope for missing/invalid credentials and returns no private profile fields.
- ESLint and production build checked; the existing large-bundle advisory remains. The guide and tour are separate lazy chunks.
- Screenshots: `tmp/scholarship-guide-check/`. No real student records were edited during verification.
- Development Convex updated. Public frontend has not been published.

Pre-change backup: `backups/global-scholarship-guide-20261029-180100/manifest.json` contains verified SHA256 hashes for 25 files. No database schema, dependency, or unrelated workflow changes were needed.
