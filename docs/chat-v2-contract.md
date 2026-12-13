# Chat v2 contract (server and app agree on this)

Base path: /api/v2/chat. All responses are JSON. Errors: { "error": "message" } with an HTTP status.
Auth: the existing MathLab session cookie. Anonymous requests get 401. Pending accounts get 403.
Roles: owner, admin, moderator, member (stored on the account).

## Limits
- Message text: max 2000 characters. Markdown subset: **bold**, *italic*, `code`, ```code blocks```, [text](https://...) (http/https only).
- Files: member max 25 MB. owner and admin unlimited. Allowed types: png, jpg, gif, webp, mp4, webm, pdf, txt, zip. Stored in the database.
- Voice: a voice message is an audio file, max 2 minutes for members. admins and owners unlimited.
- Timed mutes: minutes. Bans: minutes, or null for permanent.

## Channels
- GET /channels -> { channels: [{ id, name, topic, postMode: "all" | "admins" }] }
- POST /channels (admin or owner) { name, topic, postMode } -> { channel }
- Defaults on first run: general (all), off-topic (all), announcements (admins can post).

## Messages
- GET /channels/:id/messages?before=<id>&limit=50 -> { messages: [Message] } (oldest first)
- POST /channels/:id/messages { text, replyTo?, attachments?: [fileId] } -> { message }
- PUT /messages/:id { text } (author only; sets editedAt)
- DELETE /messages/:id (author, or moderator and above)
- POST /messages/:id/reactions { emoji } and DELETE /messages/:id/reactions/:emoji
- POST /messages/:id/pin and DELETE /messages/:id/pin (author, or moderator and above)
- GET /search?q=<text>&channel=<id>&limit=50 -> { results } (only channels and DMs the user can read; max 200 char query)

Message shape:
{ id, channelId | dmId, author: { id, name, displayName, avatarFileId, role }, text, html, replyTo, attachments: [File], reactions: { emoji: [userId] }, pinned, editedAt, createdAt, filtered }

## Direct messages (friends only)
- GET /friends -> { friends: [User], requests: { incoming: [...], outgoing: [...] } }
- POST /friends/requests { userId } -> { request }
- POST /friends/requests/:id/accept and /decline
- DELETE /friends/:userId
- GET /dms -> { dms: [{ id, with: User, lastMessageAt, unread }] }
- GET /dms/:userId/messages?before=<id>&limit=50 and POST /dms/:userId/messages (same body as channels)
- POST /dms/:userId/read (read receipt)

## Files
- POST /files (raw body, Content-Type = file type, X-File-Name header) -> { file: { id, name, mime, kind, size } }
- GET /files/:id (inline, with correct Content-Type; checks the caller can see the message or DM)
- kind is one of: image, video, document, archive, voice

## Profiles and presence
- GET /users/:id -> { user: { id, name, displayName, status, pronouns, avatarFileId, role, online } }
- PUT /me/profile { displayName, status, pronouns, avatarFileId } -> { user }
- WebSocket /ws/chat (the existing WS path) events:
  message, edit, delete, reaction, pin, typing { channelId|dmId, userId }, presence { online: [userId, ...] } (full snapshot on each change), read { dmId, userId, messageId }
  All events that carry a message send { type, message: Message }. The message field holds the full message shape.

## Moderation
- POST /messages/:id/report { reason } -> { report }
- GET /mod/reports (moderator and above) -> { reports } ; POST /mod/reports/:id/resolve { action: "dismiss" | "delete" | "mute" , minutes? }
- POST /mod/users/:id/mute { minutes } (moderator and above)
- POST /mod/users/:id/ban { minutes | null } (admin and owner)
- GET /admin/audit (admin and owner) -> { entries }
- Every moderation action writes an audit entry: { at, by, action, target, detail }.
- Word filter: the masking from chat-filter.js is applied to text on send and edit. The message is marked filtered; it is not blocked.

## Retention
- Weekly purge (as now): removes unpinned messages and their files. Pinned messages are kept.
