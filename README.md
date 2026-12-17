<p align="center"><img src="assets/icon.png" width="96" height="96" alt="Usage Monitor for Claude icon"></p>

<h1 align="center">Usage Monitor for Claude · Web</h1>

<p align="center"><b>Unofficial. Not affiliated with, endorsed by or sponsored by Anthropic.</b></p>

<p align="center">View statistics from your claude.ai data export, <b>entirely in your browser</b>.<br>Nothing is uploaded or stored.</p>

<p align="center"><a href="https://thomaspixelsof.github.io/Usage-Monitor-for-Claude-Web/"><b>Open the tool</b></a></p>

## Screenshots

*Made with a generated sample export: no real account or conversation.*

| Home | Overview |
|---|---|
| ![Home: drop your export, nothing is uploaded](assets/screenshots/site-home.png) | ![Overview: conversations, messages, active days, estimated tokens and activity calendar](assets/screenshots/site-overview.png) |
| **Habits** | **Tools & files** |
| ![Habits: sessions, streaks, reply time and activity by hour](assets/screenshots/site-habits.png) | ![Tools and files used by Claude](assets/screenshots/site-tools.png) |

## How to use

1. On claude.ai, open **Settings → Privacy → Export data** and download the archive from the email you receive.
2. Unzip it once.
3. Open the tool and drop `conversations-000.zip` (and optionally `frames-000.zip` for artifacts).

## What you get

- **Overview**: conversations, messages and replies, active days, busiest day, period, regenerations and edits, thinking and tool calls, files and artifacts, activity calendar.
- **Activity**: messages per day, cumulative messages, by month, by day of week, day × hour heatmap.
- **Habits**: sessions (split by pauses over 30 minutes), average and longest session, longest streak, Claude's median reply time.
- **Conversations**: sortable table (start, messages, duration, estimated tokens, tool calls, files, regenerations). Titles are hidden by default and never stored.
- **Content**: average message and reply length, context re-sent with each reply, estimated tokens per day (input, output, context).
- **Tools & files**: tool calls by family and by tool, file types and sizes, artifacts and their views.
- Downloads: statistics as JSON (without titles) and a per-day CSV.

Counted values are exact; tokens are estimates, because the export contains no token counts. The export does not say which model was used: for per-model figures, usage rate and API-equivalent cost, use the browser extension [Usage Monitor for Claude](https://github.com/ThomasPixelsOf/Claude-Web-Extension-Monitor).

## Privacy

- The export is read in memory by the page's own code; nothing leaves your device.
- The page's Content-Security-Policy (`connect-src 'none'`) blocks every network request. Check it in your browser's developer tools (Network tab), or go offline before dropping your file.
- No cookies, trackers, analytics or external scripts. Optional « keep on this device » stores numbers only, in your browser.

Full details on the website: [Privacy](https://thomaspixelsof.github.io/Usage-Monitor-for-Claude-Web/#privacy) · [Terms & legal notice](https://thomaspixelsof.github.io/Usage-Monitor-for-Claude-Web/#terms).

## Development

Plain HTML, CSS and JavaScript modules, no build step and no dependencies. Open `index.html` through any static server (for example `python3 -m http.server`).

## License

[MIT](LICENSE). « Claude » is a trademark of Anthropic, used only to describe compatibility.
