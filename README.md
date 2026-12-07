# Reorder Playlist

A small Vue 3 + TypeScript web app for reordering YouTube playlists. Load a playlist, rearrange it
(drag and drop, keyboard, buttons, or multi-column sort), remove items, and push the result back to
YouTube with **Apply Changes**. Nothing is changed on YouTube until you apply.

## Modes

- **Live (default):** signs in with your Google account and works on your real playlists.
- **Fixture:** uses a small built-in playlist, with no sign-in or API calls. Enable it with
  `VITE_YT_MODE=dev`.

The current mode is shown next to the playlist picker.

## Prerequisites

- Node.js 26 LTS recommended (pinned in `.nvmrc` for nvm / fnm); 22.12+ is the minimum the
  tooling supports
- npm 10+

```powershell
npm ci
```

## Running the app

### Live mode

```powershell
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173/), click **Refresh** to sign in and list
your playlists, pick one, and click **Load**.

### Fixture mode

Set `VITE_YT_MODE=dev` for one run:

```powershell
$env:VITE_YT_MODE = 'dev'; npm run dev
```

```bash
VITE_YT_MODE=dev npm run dev
```

Or make it the default on your machine by creating `.env.local` in the repo root (it is
git-ignored):

```
VITE_YT_MODE=dev
```

In fixture mode the playlist is listed and loaded automatically.

## Using it

| Action                        | How                                                 |
| ----------------------------- | --------------------------------------------------- |
| Select previous / next item   | Up / Down                                           |
| Select first / last item      | Home / End                                          |
| Move selected item up / down  | Ctrl+Up / Ctrl+Down, or Move Up / Move Down         |
| Move to top / bottom          | Move To Top / Move To Bottom                        |
| Move to a specific position   | Move To Position…                                   |
| Move by mouse                 | Drag an item and drop it where you want it          |
| Sort by several fields        | Multi-Sort, add rules in priority order, Apply Sort |
| Remove item from the playlist | Delete key or the Delete button                     |
| Undo the last change          | Undo (one level)                                    |
| Show help                     | ? or Help                                           |

Deleting removes the item from the playlist, not the video. Deletions are staged and listed until
you apply, and you're asked to confirm them.

### How Apply works

1. Staged deletions are sent first.
2. The current playlist order is read back from YouTube. If its items no longer match the ones you
   loaded (the playlist was changed elsewhere), Apply stops and asks you to reload.
3. Only the items that actually need to move are updated, using the fewest possible moves.
4. The playlist is reloaded.

If a request fails part-way, **Retry** sends only what is still needed.

**Quota:** each moved item costs 50 units of the YouTube Data API quota (10,000 units/day by
default), so moving one item is cheap but a full re-sort of a large playlist may not fit in a day.

## Development

| Command             | What it does                      |
| ------------------- | --------------------------------- |
| `npm run dev`       | Start the Vite dev server         |
| `npm test`          | Run the unit tests (Vitest)       |
| `npm run typecheck` | Type-check with `vue-tsc`         |
| `npm run lint`      | Lint with ESLint                  |
| `npm run format`    | Format with Prettier              |
| `npm run build`     | Type-check, then build to `dist/` |
| `npm run preview`   | Serve the production build        |

### Project layout

```
src/
  App.vue                       UI: controls, list, dialogs, messages
  components/                   MultiSortPanel, PositionPrompt
  composables/usePlaylistEditor.ts
                                Working copy of a playlist: edits, undo, staged deletes, load/apply
  services/                     Pure logic: moves, multi-sort, minimal move planning
  lib/playlistFacade.ts         Picks the live or fixture facade (+ the fixture data)
  lib/playlistFacade.live.ts    YouTube Data API calls
  lib/youtubeAuth.ts            Google Identity Services sign-in and token storage
  models/types.ts               Shared types
tests/unit/                     Vitest specs
public/                         Privacy policy and terms pages
```

## Configuration

- **Mode:** `VITE_YT_MODE=dev` selects fixture mode; anything else (or unset) is live.
- **Google OAuth client ID:** hardcoded in `src/lib/youtubeAuth.ts`. It is a public identifier
  and safe to ship. To use your own, replace the constant and restrict the client's authorized
  origins in Google Cloud Console. Never put client secrets or API keys in frontend code.
- **Scope:** `https://www.googleapis.com/auth/youtube`, needed to list, reorder, and remove
  playlist items.

## Troubleshooting

- **Engine warnings on install:** your Node is older than 22.12; switch to Node 26 LTS (e.g.
  `nvm use` in the repo root).
- **No playlists listed in live mode:** make sure the Google account has a YouTube channel and you
  accepted the requested permission, then click **Refresh** again. Allow pop-ups for the site if
  the sign-in window doesn't appear.
- **"The playlist changed externally":** the playlist was edited elsewhere since you loaded it.
  Click **Load** and redo your changes.
- **"Quota exceeded":** the daily API quota is used up; try again after it resets (midnight
  Pacific time).
