# 🎩 Ottavio

[![test](https://github.com/whisperingspecter/Ottavio/actions/workflows/test.yml/badge.svg)](https://github.com/whisperingspecter/Ottavio/actions/workflows/test.yml)
[![.NET 10](https://img.shields.io/badge/.NET-10-512BD4)](https://dotnet.microsoft.com/)
[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4)](#requirements)
[![MIT license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**A voice-driven digital butler for Windows.** Talk to him and he finds your notes, answers questions about them and, if you ask, takes care of your computer too. Bow tie included.

*[Leggi in italiano](README.it.md)* · The code and docs are in English; Ottavio himself speaks Italian, because his voice commands and personality do.

![The notes drawn as a 3D map, with one note selected and its links lit up](docs/preview.jpg)

*The notes in the picture are made up: they are the demo vault that ships with the project.*

## What it does
Ottavio has two pages, each in its own window.

**Notes** (cyan)
- Draws a folder of Markdown files, such as an Obsidian vault, as a 3D map: every note is a star, every link a glowing thread.
- Runs simple commands at once, spoken or typed: «mostrami il piano orto» (show me the garden plan), «isola il settore cucina», «prendi nota: comprare i semi».
- Passes real questions to Claude, such as «quando semino il basilico?», and highlights on the map the note it is talking about.

**PC** (brass)
- Opens programs and web sites, finds and tidies files, checks the state of the system.
- Lists every command while it runs, with a Stop button always at hand.
- Speaks up when the battery or disk space runs low.

It can also be added to the Claude desktop app as an extension, so you can talk to Ottavio from there.

## Requirements
- Windows 10 (2004) or 11, with Microsoft Edge
- [Claude Code](https://claude.com/claude-code) with an account that includes it. Questions count against that account's limits. Without Claude the map and the simple commands still work.

## Download
The [Releases](https://github.com/whisperingspecter/Ottavio/releases) page has a zip with `Ottavio.exe`, which does not need .NET installed. Extract it to a folder that will stay where it is, then run it. To add desktop shortcuts:

```powershell
.\Ottavio.exe install
```

## Run from source
You need the [.NET 10 SDK](https://dotnet.microsoft.com/download).

```powershell
dotnet run --project src/Ottavio -c Release
```

This opens the notes page on the demo vault. Other commands go at the end, after `--`:

| Command | What it does |
|---|---|
| `notes` | opens the notes page (default) |
| `pc` | opens the PC page |
| `serve` | runs only the server, with no window |
| `login` | signs in to Claude |
| `install` | creates the shortcuts, with Ctrl+Alt+O and Ctrl+Alt+P. With `--autostart` the server starts with Windows |
| `uninstall` | removes the shortcuts |
| `extension [file]` | creates `Ottavio.mcpb` for the Claude desktop app |

Before `install` and `extension`, publish the program to a folder that will stay put, because the shortcuts point there:

```powershell
dotnet publish src/Ottavio -c Release -o C:/Programs/Ottavio
```

## Use your own notes
The first run creates `%LOCALAPPDATA%\Ottavio\settings.json`. Point it at your folder, with forward slashes:

```json
{
  "notesFolder": "C:/Users/name/Documents/Notes",
  "port": 5320,
  "sectorFolders": ["lavoro"],
  "programs": { "calcolatrice": "calc.exe" }
}
```

`programs` holds the only programs the notes page may open, keyed by the name you say out loud.

The voices are Edge's own. If you have an Azure Speech or ElevenLabs key you can put it in `voices.json`, in the same folder. These are external services with their own limits and prices:

```json
{ "azure": { "key": "…", "region": "westeurope" } }
```

## Before you use it
- **The PC page really acts on your computer.** Claude runs in auto mode: it is told to ask for confirmation before anything sensitive, but that is an instruction, not a lock. Keep an eye on the action list and keep a backup.
- **The notes page is read-only** until you switch on editing in its settings. It can never run commands.
- **What leaves your computer:** questions, and the parts of notes Claude reads, go to Anthropic. With the microphone on, your voice goes through Edge's speech recognition, and the «Natural» voices read text through Microsoft's servers. Fonts load from Google Fonts.
- **The server only answers this computer**, and only its own pages: each page has a secret token, and requests from other sites are rejected. Details, and how to report a problem, are in [SECURITY.md](SECURITY.md).

## How it is built
The server is C# on ASP.NET Core and keeps one Claude Code process warm per page, so answers start sooner. The pages are plain ES modules: no libraries, no build step.

```mermaid
flowchart LR
    N[Notes page] -- notes token --> S
    P[PC page] -- PC token --> S
    D[Claude desktop app] -- MCP --> S
    S[Local server<br/>ASP.NET Core] --> M[Note map<br/>Markdown files]
    S -- one JSON line per message --> A[Claude Code<br/>one process per page]
    S --> V[Cloud voices<br/>optional]
```

Design notes:
- **Claude stays alive between questions.** The first word arrives within seconds; after 20 minutes with no page open the process shuts itself down.
- **A new question interrupts the one in progress**, using Claude Code's own interrupt request; if it does not stop within 8 seconds the process is closed.
- **Dependencies are injected**: the tests swap in a fake Claude, a fake clock and a fake program launcher without touching the code.
- **The build enforces quality**: code analysis at the recommended level, warnings as errors, formatting checked on every push, package versions pinned in a single file.
- **One language per audience**: code, comments and docs in English; everything the user sees or hears in Italian. Claude's instructions are written in English and tell it to answer in Italian.

```
src/Ottavio/
├── Core/         settings, paths, file logging
├── Notes/        reads Markdown files and builds the map
├── Claude/       the Claude process: permissions, interrupts, resume
├── Speech/       cloud voices and foreign words
├── Machine/      PC status and allowed launches
├── Web/          local server, request guard and endpoints
├── Extension/    MCP server for the Claude desktop app
├── Desktop/      windows, shortcuts, sign-in
├── Prompts/      Ottavio's character and rules
├── Pages/        the two HTML pages
└── wwwroot/js/   shared/ (voice and listening), notes/ (map), pc/
test/Ottavio.Tests/   68 tests: the real server with a fake Claude, and the pages' logic
vault-demo/           the made-up notes
```

```powershell
dotnet test
```

## License
[MIT](LICENSE). A personal, independent project, not affiliated with Anthropic, Microsoft or Obsidian.
