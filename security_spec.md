# Security Specification (Updated for Option 1: Direct No-Login Team Access)

## Context
The app owner explicitly requested Option 1: allowing duty officers to open the web app and auto-save/sync daily reports on Firebase Firestore **without signing in with a Google account**.

## Data Invariants
1. **Default Deny**: All paths outside `/reports/{reportId}` and `/admins/{adminUid}` return `PERMISSION_DENIED`. Legacy `/teamMembers` and `/joinRequests` (and their `/private` PII subcollections) are completely locked.
2. **Scoped Public Reports**: `/reports/{reportId}` enforces `reportId` matching `^[0-9]{4}-[0-9]{2}-[0-9]{2}$`, `id == reportId`, `dateIso == reportId`, and immutable `teamId == 'r151'`.
3. **Strict Schema & Bounds**: `isValidReport` enforces exact allowed keys (`hasAll` + `hasOnly`), max string lengths, `commanderItems`/`deputyItems` max length `20`, integer counts `0..999`, and server timestamps (`request.time`).
4. **Action-Based Updates & Immutability**: `id`, `dateIso`, `teamId`, `ownerId`, `createdAt` cannot change on update; non-listed shadow fields are rejected.
5. **Admin-Only Deletion**: Permanent report deletion requires verified admin (`hafefe2010@gmail.com` with `email_verified == true` or `/admins/{uid}` grant) to protect history from accidental wipes.
6. **Zero PII**: No emails, phone numbers, or addresses are stored or exposed on `/reports/{reportId}`.

## Honest Security Trade-Off Notice
Because Google Sign-In is disabled for report reads/writes per owner request, anyone possessing the web app URL or Firestore project config can read, create, and edit `/reports/{reportId}` documents (within schema/size rules). Consider enabling Firebase App Check or restoring Google Sign-In / Anonymous Auth + team rules if stricter access control is needed later.
