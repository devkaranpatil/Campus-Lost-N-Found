# Refound redesign

Approved by Karan on 2026-12-31. The custody rules do not change; this is the name, look, navigation, home page and settings.

## Goal
A clear, modern prototype to demo: one brand, one colour system, and navigation that shows where everything is.

## Brand
- Name: **Refound**. Logo: two offset half circles, the lost report (blue) and the found item (yellow), meeting.
- Colours: cool grey and white surfaces, ink `#151a33`, blue `#2746d8` for actions, yellow `#ffc53d` only for the brand and pickup codes. Green, amber and red only show status. Dark mode has a matching set.
- Type: Bricolage Grotesque for headings, Onest for the rest. Sizes in `rem`, so the text size setting works.

## Home
- Header: full-width bar that stays on scroll. How it works, Features, Check a receipt, theme, Sign in, Get started. A menu on phones.
- Hero: the two halves of the logo tell one sample story and join.
- How it works (four steps), then features shown as small working pieces of the app.
- Footer: guard desk message, receipt button, grouped links to real pages, prototype notice.

## Signed-in shell
- The left panel lists every page of a role in groups; the tab strips go. Addresses stay the same (`/admin?tab=items`), so alerts and bookmarks work.
- Removed: the "PICT ..." heading, the "Found something?" box, Profile in the panel, the floating helper.
- Phones: a top bar, a bottom bar with the main pages, and More for the rest.
- After sign-in the logo joins and moves to the left panel, under a second, never blocking clicks, skipped with reduced motion.

## Screens
- Ask: "Describe it in your own words" fills in the form. Saved roll and phone numbers are filled in.
- Log item: photos beside the form; the result looks like the label to write. Hand over: look up, check, done.
- Case: student facts across the top, the answers beside the owner-only marks, the decision always in reach. The match is described in words, not as "100% alike".
- Items: a table on desktop, cards on phones. Log: "Case opened" hidden unless asked for.

## Settings (`/account?tab=`)
Profile, Security, Notifications, Appearance (light, dark, system; text size; less motion), Privacy and data, College rules (staff, read only), Help.

## Data
New table `campus.saved_contacts` (roll and contact number). It is separate from `profiles` because admins and the principal can read every profile, and nobody but the student should read this. It is part of "Download my data" and is deleted when the student leaves.

## Not included
Billing, API keys, two-step sign-in, email alerts, new custody rules.
