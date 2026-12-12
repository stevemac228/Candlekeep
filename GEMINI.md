Read GEMINI.md and inspect the current project files in the workspace.
Confirm your understanding of the four domains (music, watch, books, games), storage/backup conventions, and core invariants (no cost/price fields, no "Shelf of Shame" logic, DLC sub-row roll-ups and collapse state, Dust Score aging including game purchase date, and backward-compatible JSON backup/import).
Do not make edits yet—summarize the current structure and propose a clean plan for running and iterating on the app locally in VS Code.
```[cite: 1, 2]

### 2. Building the Local Frontend + Backend Web App
Use this prompt when you want Antigravity to scaffold the local server + frontend structure so you can run it on `localhost` and later deploy to your home server:

```text
Set up a local frontend + backend structure for Dust Collector in this workspace that runs cleanly on localhost.
Use a lightweight backend (Node.js or Python FastAPI) with SQLite persistence, server-side metadata/API lookup routes (MusicBrainz/Cover Art Archive, TMDB/Jikan, Open Library, Steam/RAWG) so secrets and external calls stay off the client, and a frontend served over HTTP that preserves the dark editorial UI (#121212 bg, #1a1a1a/#222222 panels, #7a8fa6 accent, #d4a259 amber) and unified JSON backup/import compatibility.
List every file you create or modify and give me the exact terminal commands to start the backend and frontend locally.
```[cite: 1, 2]

### 3. Adding or Updating a Feature in One Pass
Swap in your exact domain and feature details so Antigravity wires everything end-to-end without leaving loose ends:

```text
In the [music / watch / books / games] module, add [describe feature, e.g., quick-add auto-fetch or filter/edit behavior].
Wire it end-to-end across:
1. Data model / hydration / SQLite or localStorage persistence
2. Quick-add / edit modal and controls
3. Table / tier list / queue / roulette rendering & sorting
4. Unified JSON backup/import compatibility
Keep all existing invariants intact and summarize what changed and what I should test in the browser.
```[cite: 1, 2]

### 4. Fixing a Bug From Local Testing
After testing in your browser and checking the VS Code terminal and DevTools Console/Network tabs, paste this with your exact observations:

```text
While testing locally in [domain / view, e.g., Games Library or Music Spin List], I did [exact steps] and saw [actual behavior / console or network error] instead of [expected behavior].
Trace the root cause across the data calculation, state/API layer, and UI rendering, apply a surgical fix without touching unrelated features, and tell me what to re-test.
```[cite: 1, 2]

### 5. Pre-Commit Check & Checkpoint Summary
Before committing a working milestone in Git:

```text
Review my recent changes in this workspace and check for any broken references, missing event bindings, regressions in existing filters/sorting/backups, or violations of GEMINI.md invariants.
Keep the response concise and give me a short git commit message for this checkpoint.
```[cite: 1, 2]