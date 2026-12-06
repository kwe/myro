# Myro

Myro is a collaborative canvas for drawing architecture diagrams, adding sticky notes and comments, and planning together in real time.

It is built on [Laravel for Rust](https://github.com/laravel/rust) with an Inertia + React + TypeScript + Tailwind frontend.

![Two people editing the same board, with a teammate's live cursor, presence avatars and the properties bar](docs/screenshots/collaboration.png)

## See it in action

![Demo: searching the dashboard, adding a read replica and a connector while a teammate edits live, @mentioning them in a comment, then opening the AWS shape library](docs/demo.gif)

A 40 second tour: search the dashboard, open a board a teammate is already editing, add a database and connect it, @mention them in a comment, then browse the AWS shape library. [Download the MP4](docs/demo.mp4) for the full-quality version.

## Features

### Boards and the dashboard

- **Templates**: blank, system architecture, flowchart, cloud network layout, event-driven services, C4 system context, C4 containers, sequence diagram, AWS serverless app, Kubernetes deployment and planning retro.
- **Dashboard**: every board you own or were invited to, with its element count, owner and last update.
- **Search** across board names, tags and the text inside shapes and connector labels. Matching text is highlighted on each card.
- **Folders** are personal, so you can file a shared board your own way. Star boards as **favorites** and open them from the Favorites filter. **Tags** are shared by everyone on the board.

<table>
  <tr>
    <td><img src="docs/screenshots/templates.png" alt="Template picker on the boards page"></td>
    <td><img src="docs/screenshots/dashboard.png" alt="Dashboard with folders, tags and favorites"></td>
  </tr>
  <tr>
    <td align="center">Start from a template</td>
    <td align="center">Folders, tags and favorites</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/search.png" alt="Search results highlighting PostgreSQL inside the boards that mention it"></td>
  </tr>
  <tr>
    <td colspan="2" align="center">Search finds text inside shapes, not just board names</td>
  </tr>
</table>

### Drawing

- **Shapes**: rectangles, service boxes, ellipses, decisions, gateways (hexagons), databases (cylinders), clouds, actors, text, sticky notes in six colours, and frames that group and move their contents.
- **Cloud shape libraries**: AWS, Google Cloud, Azure, Kubernetes and general icons, searchable, added with a click or by dragging onto the board (`L`). The icons are Myro's own glyphs, because the vendors' icon terms don't allow redistribution inside a product.
- **Smart connectors** route around shapes and pick the best sides of each shape. Drag a connector end onto a shape's top, right, bottom or left port to pin it there. Connectors can also be elbow or straight, with labels, arrows at either or both ends, and dashed lines. Drag from a selected shape's blue dot onto empty canvas to create a linked copy.
- **Auto-layout** arranges the selected shapes, or the whole board, left to right (`⇧L`) or top to bottom, following the connectors.
- **Group and ungroup** (`⌘G` / `⇧⌘G`, the properties bar or the right-click menu). Clicking a grouped shape selects the whole group, and Alt-click picks out one member.
- **Layering**: bring to front and send to back. A shape sent to back sits beneath frames and connectors, so you can put a big background shape behind a whole diagram.
- **Editing**: per-person undo and redo that never reverts a collaborator's edits, duplicate, copy and paste, arrow-key nudging, snap to grid, zoom and pan, and fit to content.

<table>
  <tr>
    <td><img src="docs/screenshots/cloud-template.png" alt="AWS serverless app template built from the AWS shape library"></td>
    <td><img src="docs/screenshots/shape-library.png" alt="Shape libraries panel with AWS icons"></td>
  </tr>
  <tr>
    <td align="center">AWS serverless app template</td>
    <td align="center">Searchable cloud shape libraries</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/auto-layout-before.png" alt="A flowchart with shapes dragged out of place"></td>
    <td><img src="docs/screenshots/auto-layout-after.png" alt="The same flowchart after auto-layout left to right"></td>
  </tr>
  <tr>
    <td align="center">Before auto-layout</td>
    <td align="center">After auto-layout, left to right</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/smart-connector.png" alt="A selected smart connector routed around shapes"></td>
    <td><img src="docs/screenshots/group-menu.png" alt="Right-click menu offering Group for two selected databases"></td>
  </tr>
  <tr>
    <td align="center">Smart connector routing</td>
    <td align="center">Group from the right-click menu</td>
  </tr>
</table>

### Working together

- **Realtime**: live edits, cursors and presence avatars.
- **Roles**: invite people as viewers, commenters or editors, change their role or remove them at any time. Viewers and commenters can't change the board.
- **Public read-only link**: share a board with anyone, without an account. You can turn the link off again.
- **Comment threads** on any element or on the whole board, with replies, **@mentions**, resolve and reopen. A badge on each element shows its open threads.
- **Notifications**: a bell shows mentions and replies to your threads as they happen.
- **Follow mode**: click a teammate's avatar to follow their view as they pan and zoom. Pan or zoom yourself to stop.
- **Presentation mode**: **Present** steps through the board's frames full screen, in reading order. Everyone else on the board follows along automatically, and can leave and rejoin.
- **Version history**: save named snapshots of a board and restore any of them for everyone. A restore is one undo step.
- The comments and history panels slide in beside the canvas instead of covering it.

<table>
  <tr>
    <td><img src="docs/screenshots/comment-mention.png" alt="Typing @Gr in a comment suggests Grace Hopper"></td>
    <td><img src="docs/screenshots/notifications.png" alt="Grace's notification bell showing Ada's mention"></td>
  </tr>
  <tr>
    <td align="center">@mention a teammate on an element</td>
    <td align="center">They get a notification straight away</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/comment-thread.png" alt="A comment thread with a reply and a Resolve button"></td>
    <td><img src="docs/screenshots/share.png" alt="Share dialog with invite link, public link and member roles"></td>
  </tr>
  <tr>
    <td align="center">Threads with replies and resolve</td>
    <td align="center">Invite link, public link and roles</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/follow.png" alt="Following a teammate's view, with an orange frame and a Stop following button"></td>
    <td><img src="docs/screenshots/version-history.png" alt="Version history panel with two named snapshots"></td>
  </tr>
  <tr>
    <td align="center">Follow a teammate's view</td>
    <td align="center">Named snapshots in the version history</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/present.png" alt="Presenting the second frame of a retro board"></td>
    <td><img src="docs/screenshots/present-follower.png" alt="A teammate's view following the presentation"></td>
  </tr>
  <tr>
    <td align="center">Presenting frame by frame</td>
    <td align="center">Everyone on the board follows along</td>
  </tr>
</table>

### Import and export

- **Export** the board as a PNG image, SVG vector or one-page PDF, cropped to its shapes.
- **Import** a draw.io (`.drawio`) file, or paste draw.io XML or a Mermaid flowchart. Mermaid has no positions, so Myro lays it out in ranks with a frame around each subgraph. Imported connectors use smart routing, except plain straight lines from draw.io.

<table>
  <tr>
    <td><img src="docs/screenshots/import-mermaid.png" alt="Import dialog with a pasted Mermaid flowchart"></td>
    <td><img src="docs/screenshots/import-result.png" alt="The imported flowchart laid out with a Storefront frame"></td>
  </tr>
  <tr>
    <td align="center">Paste a Mermaid flowchart</td>
    <td align="center">Laid out with smart connectors</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/export.png" alt="Export menu offering PNG, SVG and PDF"></td>
  </tr>
  <tr>
    <td colspan="2" align="center">Export to PNG, SVG or PDF</td>
  </tr>
</table>

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `V` / `H` | Select / pan (or hold `Space`) |
| `S` `T` `R` `B` `O` `D` `X` `Y` `U` `P` `F` | Sticky, text, rectangle, service box, ellipse, decision, hexagon, database, cloud, actor, frame |
| `C` | Connector tool |
| `L` | Shape libraries |
| `⇧L` | Auto-layout left to right |
| `Enter` / double-click | Edit text or a connector label |
| `⌘Z` / `⇧⌘Z` | Undo / redo |
| `⌘D`, `⌘C` / `⌘V`, `⌘A` | Duplicate, copy / paste, select all |
| `⌘G` / `⇧⌘G` | Group / ungroup |
| Alt-click | Select one shape inside a group |
| `⌫` | Delete (also removes attached connectors) |
| `⌘` + scroll | Zoom |
| `→` / `←`, `Space`, `Home` / `End`, `Esc` | Next / previous slide, first / last, exit (while presenting) |

## How it works

- **Boards** store their elements as a `jsonb` map keyed by element ID. The browser sends only the elements it changed to `PATCH /boards/{board}/elements`, and Postgres merges them in a single statement (`elements || upserts - deletes`). Two people editing different elements never overwrite each other. If two people edit the same element, the last write wins. The server validates every element in `src/support/elements.rs`.
- **Realtime** runs on Reverb, the WebSocket server built into Laravel for Rust (`reverb:start`). Each board has a presence channel, authorized in `src/routes/channels.rs` for board members only. Its name includes an epoch that changes when someone is removed, so they lose access straight away.
  - Edits and cursor positions travel between browsers as client events (whispers). This keeps dragging smooth without a round trip to the server. Saves are debounced and batched. Reverb can't authorize whispers per member, so each browser ignores edits from anyone who isn't an editor.
  - Follow and presentation modes are whispers too. Each tab sends the board area it shows (`view`) only while someone follows it or while it presents, and followers fit that area to their own screen.
  - Comments, notifications and membership changes are stored over HTTP and broadcast as events through the queue.
- **Roles** live on `board_user` (`viewer`, `commenter`, `editor`); the board's owner is always an editor. The public link page polls for a new version instead of joining the presence channel.
- **Undo** is per person (`resources/js/lib/useUndoHistory.ts`). Each step remembers the before and after state of the elements you touched. Undo and redo only move an element that still matches what you left, so anything a collaborator has changed since is skipped.
- **Snapshots** are rows in `snapshots` holding a validated copy of the board. Restoring fetches the snapshot and applies the difference as an ordinary change, so it syncs live, saves like any edit and can be undone.
- **Smart connectors** are routed in the browser (`resources/js/lib/routing.ts`) and cached by geometry; **auto-layout** is in `resources/js/lib/layout.ts`, and **grouping** in `resources/js/lib/grouping.ts`.
- **Import** happens on the server (`POST /boards/{board}/imports`, code in `src/support/diagrams/`). It returns elements without saving them; the editor places them beside the existing shapes with fresh IDs and saves them like any other edit.
- **Export** happens in the browser (`resources/js/lib/exporting.ts`). HTML labels are rewritten as SVG `<text>` so the file opens in other tools and Safari can draw it onto a canvas for PNG and PDF.
- **Templates** live in `resources/js/lib/templates.ts` and the shape libraries in `resources/js/lib/shapeLibraries.ts`.

| Where | What |
| --- | --- |
| `src/models/` | `Board` (SQL merge, roles and membership), `Comment`, `Folder`, `Notification`, `Snapshot`, `User` |
| `src/http/handlers/` | Boards and their elements, members, invites, public links, folders, favorites, tags, snapshots, imports, comments, notifications and auth |
| `src/support/` | Element validation, @mention parsing, draw.io and Mermaid import |
| `src/events/mod.rs` | Comment, notification and membership broadcast events |
| `resources/js/components/board/Editor.tsx` | Canvas, tools, selection, connectors, context menu |
| `resources/js/components/board/` | Comments, history, share, import and shape library panels |
| `resources/js/lib/useBoardSync.ts` | Realtime sync and persistence |
| `resources/js/lib/useFollow.ts` | Follow and presentation modes |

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
cargo test                 # HTTP feature tests (auth, boards, sharing, dashboard, comments, notifications, snapshots, imports)
npm test                   # frontend unit tests (routing, layout, grouping, follow mode)
npm run types:check
npm run check
```

## Known limits

- Concurrent edits to the same element use last write wins. There is no CRDT.
- Undo history covers only your own changes in the current session. Snapshots are kept until someone deletes them.
- Groups are flat: a group can't contain another group.
- `reverb:start` is meant for development. In production, use managed Reverb, for example on Laravel Cloud.
