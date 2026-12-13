# Chat API (v2)

Base path: `/api/v2/chat`

All responses are JSON. Errors: `{ "error": "message" }` with an HTTP status code.

**Auth:** the MathLab session cookie. Anonymous requests get `401`. Pending accounts get `403`.

**Roles:** `owner`, `admin`, `moderator`, `member` (stored on the account).

---

## Limits

| Resource | Limit |
|---|---|
| Message text | 2000 characters |
| File upload (member) | 25 MB |
| File upload (admin/owner) | Unlimited |
| Allowed file types | png, jpg, gif, webp, mp4, webm, pdf, txt, zip |
| Voice message (member) | 2 minutes |
| Voice message (admin/owner) | Unlimited |
| Search query | 200 characters |

Markdown subset: `**bold**`, `*italic*`, `` `code` ``, ` ```code blocks``` `, `[text](https://...)` (http/https only).

---

## Channels

```
GET  /channels
     -> { channels: [{ id, name, topic, postMode: "all" | "admins" }] }

POST /channels   (admin or owner)
     body: { name, topic, postMode }
     -> { channel }
```

Defaults on first run: `general` (all), `off-topic` (all), `announcements` (admins can post).

---

## Messages

```
GET  /channels/:id/messages?before=<id>&limit=50
     -> { messages: [Message] }   (oldest first)

POST /channels/:id/messages
     body: { text, replyTo?, attachments?: [fileId] }
     -> { message }

PUT  /messages/:id
     body: { text }   (author only; sets editedAt)

DELETE /messages/:id   (author, or moderator and above)

POST /messages/:id/reactions
     body: { emoji }

DELETE /messages/:id/reactions/:emoji

POST   /messages/:id/pin     (author, or moderator and above)
DELETE /messages/:id/pin

GET  /search?q=<text>&channel=<id>&limit=50
     -> { results }   (channels and DMs the caller can read)
```

### Message shape

```json
{
  "id": "...",
  "channelId": "...",
  "author": { "id": "...", "name": "...", "displayName": "...", "avatarFileId": "...", "role": "member" },
  "text": "...",
  "html": "...",
  "replyTo": null,
  "attachments": [],
  "reactions": { "👍": ["userId1"] },
  "pinned": false,
  "editedAt": null,
  "createdAt": 1700000000000,
  "filtered": false
}
```

---

## Direct messages

Direct messages are only available between friends.

```
GET  /friends
     -> { friends: [User], requests: { incoming: [...], outgoing: [...] } }

POST /friends/requests
     body: { userId }
     -> { request }

POST /friends/requests/:id/accept
POST /friends/requests/:id/decline

DELETE /friends/:userId

GET  /dms
     -> { dms: [{ id, with: User, lastMessageAt, unread }] }

GET  /dms/:userId/messages?before=<id>&limit=50
POST /dms/:userId/messages   (same body as channel messages)

POST /dms/:userId/read   (read receipt)
```

---

## Files

```
POST /files
     Raw body, Content-Type = file MIME type, X-File-Name header
     -> { file: { id, name, mime, kind, size } }

GET  /files/:id   (inline; checks the caller can see the message or DM)
```

`kind` is one of: `image`, `video`, `document`, `archive`, `voice`.

---

## Profiles and presence

```
GET /users/:id
    -> { user: { id, name, displayName, status, pronouns, avatarFileId, role, online } }

PUT /me/profile
    body: { displayName, status, pronouns, avatarFileId }
    -> { user }
```

### WebSocket events

Connect to the existing WebSocket path `/ws/chat`.

| Event type | Payload |
|---|---|
| `message` | `{ type, message: Message }` |
| `edit` | `{ type, message: Message }` |
| `delete` | `{ type, message: Message }` |
| `reaction` | `{ type, message: Message }` |
| `pin` | `{ type, message: Message }` |
| `typing` | `{ type, channelId \| dmId, userId }` |
| `presence` | `{ type, online: [userId, ...] }` (full snapshot on each change) |
| `read` | `{ type, dmId, userId, messageId }` |

---

## Moderation

```
POST /messages/:id/report
     body: { reason }
     -> { report }

GET  /mod/reports   (moderator and above)
     -> { reports }

POST /mod/reports/:id/resolve   (moderator and above)
     body: { action: "dismiss" | "delete" | "mute", minutes? }

POST /mod/users/:id/mute   (moderator and above)
     body: { minutes }

POST /mod/users/:id/ban   (admin and owner)
     body: { minutes | null }   (null = permanent)

GET  /admin/audit   (admin and owner)
     -> { entries }
```

Every moderation action writes an audit entry: `{ at, by, action, target, detail }`.

The word filter from `chat-filter.js` is applied to message text on send and edit. Filtered messages are marked `filtered: true` but not blocked.

---

## Retention

A weekly purge removes unpinned messages and their files. Pinned messages are kept indefinitely.
