# Myro

Myro is a collaborative canvas for drawing architecture diagrams, adding sticky notes and comments, and planning together in real time.

It is built on [Laravel for Rust](https://github.com/laravel/rust) with an Inertia + React + TypeScript + Tailwind frontend.

![Two people editing the same board, with live cursors, a comment thread and a comment badge](docs/screenshots/04-board-second-user.png)

<table>
  <tr>
    <td><img src="docs/screenshots/02-boards-templates.png" alt="Template picker on the boards page"></td>
    <td><img src="docs/screenshots/06-cloud-layout-template.png" alt="Cloud network layout template"></td>
  </tr>
  <tr>
    <td align="center">Pick a template to start a board</td>
    <td align="center">Cloud network layout template</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/07-drawing-from-scratch.png" alt="Shapes, a labelled connector and a sticky note drawn on a blank board"></td>
    <td><img src="docs/screenshots/03-board-collaboration.png" alt="Selected element with the properties bar and a collaborator's cursor"></td>
  </tr>
  <tr>
    <td align="center">Drawing from a blank board</td>
    <td align="center">Properties bar and a teammate's live cursor</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/08-version-history.png" alt="Version history panel with two named snapshots and a restore confirmation"></td>
    <td><img src="docs/screenshots/09-restored-for-collaborator.png" alt="A collaborator's view after the board was restored to its first snapshot"></td>
  </tr>
  <tr>
    <td align="center">Named snapshots in the version history</td>
    <td align="center">A restore reaches collaborators live</td>
  </tr>
</table>

## Features

- **Diagram canvas**: rectangles, service boxes, ellipses, decisions, gateways (hexagons), databases (cylinders), clouds, actors, text, and frames that group and move their contents.
- **Connectors**: drag from the blue dots on a selected shape to another shape. If you drop on empty canvas, Myro creates a linked copy of the shape. Connectors can have labels, arrows at one end, both ends or neither, dashed lines and elbow routing.
- **Sticky notes**: double-click empty canvas to add one, and pick from six colours.
- **Comments**: threads on any element or on the whole board. A badge on each element shows its comment count.
- **Templates**: blank, system architecture, flowchart, cloud network layout, event-driven services and planning retro.
- **Realtime**: live edits, cursors and presence avatars. New comments appear without a refresh.
- **Follow mode**: click a teammate's avatar to follow their view as they pan and zoom. Pan or zoom yourself to stop.
- **Presentation mode**: **Present** steps through the board's frames full screen, in reading order. Everyone else on the board follows along automatically, and can leave and rejoin.
- **Sharing**: an invite link adds anyone who is signed in to the board.
- **Version history**: save named snapshots of a board and restore any of them for everyone. A restore is one undo step.
- **Editing**: per-person undo and redo that never reverts a collaborator's edits, duplicate, copy and paste, arrow-key nudging, snap to grid, zoom and pan, and fit to content.
- **Export**: download the board as a PNG image, SVG vector or one-page PDF, cropped to its shapes.
- **Import**: bring in a draw.io (`.drawio`) file or paste a Mermaid flowchart. Mermaid has no positions, so Myro lays it out in ranks, with a frame around each subgraph.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `V` / `H` | Select / pan (or hold `Space`) |
| `S` `T` `R` `B` `O` `D` `X` `Y` `U` `P` `F` | Sticky, text, rectangle, service box, ellipse, decision, hexagon, database, cloud, actor, frame |
| `C` | Connector tool |
| `Enter` / double-click | Edit text or a connector label |
| `⌘Z` / `⇧⌘Z` | Undo / redo |
| `⌘D`, `⌘C` / `⌘V` | Duplicate, copy / paste |
| `⌫` | Delete (also removes attached connectors) |
| `⌘` + scroll | Zoom |
| `→` / `←`, `Space`, `Home` / `End`, `Esc` | Next / previous slide, first / last, exit (while presenting) |

## How it works

- **Boards** store their elements as a `jsonb` map keyed by element ID. The browser sends only the elements it changed to `PATCH /boards/{board}/elements`, and Postgres merges them in a single statement (`elements || upserts - deletes`). Two people editing different elements never overwrite each other. If two people edit the same element, the last write wins.
- **Realtime** runs on Reverb, the WebSocket server built into Laravel for Rust (`reverb:start`). Each board has a presence channel, `boards.{id}`, which is authorized in `src/routes/channels.rs` for board members only.
  - Edits and cursor positions travel between browsers as client events (whispers). This keeps dragging smooth without a round trip to the server. Saves are debounced and batched.
  - Follow and presentation modes are whispers too. Each tab sends the board area it shows (`view`) only while someone follows it or while it presents, and followers fit that area to their own screen.
  - Comments are stored over HTTP and broadcast as `CommentPosted` and `CommentDeleted` events through the queue.
- **Undo** is per person (`resources/js/lib/useUndoHistory.ts`). Each step remembers the before and after state of the elements you touched. Undo and redo only move an element that still matches what you left, so anything a collaborator has changed since is skipped, and a step with nothing left to revert is passed over.
- **Snapshots** are rows in `snapshots` holding a validated copy of the elements the member sees when they save, including collaborators' edits that are still on their way to the server. The panel loads them 30 at a time. Restoring fetches the snapshot and applies the difference as an ordinary change, so it syncs live, saves like any edit and can be undone.
- **Import** happens on the server (`POST /boards/{board}/imports`, code in `src/support/diagrams/`). It returns elements without saving them; the editor places them beside the existing shapes with fresh IDs and saves them like any other edit, so they sync and can be undone.
- **Export** happens in the browser (`resources/js/lib/exporting.ts`). HTML labels are rewritten as SVG `<text>` so the file opens in other tools and Safari can draw it onto a canvas for PNG and PDF.
- **Templates** live in `resources/js/lib/templates.ts`. They are sent as the board's initial elements when the board is created.

| Where | What |
| --- | --- |
| `src/models/` | `Board` (with the SQL merge and membership checks), `Comment` (threads and replies), `Notification`, `Snapshot`, `User` |
| `src/http/handlers/` | `boards`, `board_elements`, `board_snapshots`, `comments`, `comment_resolutions`, `notifications`, `notification_reads`, `board_invites`, `sessions`, `registrations` |
| `src/events/mod.rs` | Comment and notification broadcast events |
| `resources/js/components/board/Editor.tsx` | Canvas, tools, selection, connectors |
| `resources/js/lib/useUndoHistory.ts` | Per-person undo and redo, snapshot restore |
| `resources/js/components/board/HistoryPanel.tsx` | Version history panel |
| `resources/js/lib/useBoardSync.ts` | Realtime sync and persistence |

## Running locally

You need Rust 1.99 or later, Node 22 or later, and PostgreSQL. Redis is optional.

```sh
cp .env.example .env            # then set DATABASE_URL and REVERB_APP_SECRET
createdb myro
npm install
cargo run -- key:generate
cargo run -- migrate
```

Run the app, queue worker and Vite together, and start Reverb in a second terminal:

```sh
npm run dev
cargo run -- reverb:start
```

Open http://localhost:8000, create an account and pick a template. To try collaboration, click **Share**, then open the copied link in a private window signed in as a second user.

## Tests

```sh
cargo test                 # HTTP feature tests (auth, boards, element merging, comments, invites, snapshots, imports)
npm run types:check
npm run check
```

## Known limits of this MVP

- Concurrent edits to the same element use last write wins. There is no CRDT.
- Undo history covers only your own changes in the current session. Snapshots are kept until someone deletes them.
- Anyone with a board's invite link who is signed in can join it, and there are no read-only roles yet.
- `reverb:start` is meant for development. In production, use managed Reverb, for example on Laravel Cloud.
