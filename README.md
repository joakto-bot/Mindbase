<div align="center">
  <img src="server/brand/mindbase-192.png" width="80" alt="">
  <h1>Mindbase</h1>
  <p><strong>Switch AI models without re-explaining your project.</strong></p>
  <p><a href="#quick-start">Quick start</a> · <a href="docs/GUIDE.md">User guide</a> · <a href="docs/DEVELOPMENT.md">Development</a> · <a href="docs/EXTENSIONS.md">Extensions</a></p>
</div>

Mindbase is a free Windows app for building software with AI. **Your project keeps the context.** Goals and open tasks live in `PROJECT.md`. Decisions and their reasons live in searchable Markdown notes you can read, edit and version with your code.

Say you decide that a bike repair booking needs both a free mechanic and a free workbench. Save that rule once. Next week, open a fresh chat with a different model and ask it to test the booking flow. Mindbase retrieves relevant notes locally so the new agent can check both constraints without you digging through old chats.

## From brief to working software

Imagine you're building a booking page for a bike workshop. Start with a prompt like this in **Plan** mode.

> Customers should be able to choose a repair, see available times and book from a phone. Inspect the existing project, identify the scheduling rules we need to decide and propose a test for double bookings.

1. **Define the work.** Review the proposed rules and record the ones you accept as project decisions. Track the booking form and scheduling logic as separate tasks.
2. **Design the interface.** Explore the layout in Designer. Use UI Quality to capture screenshots and check the page at different screen sizes.
3. **Implement and test.** Ask one agent to build the feature, or use Multi to let a lead agent delegate work such as writing tests. Follow the changes in the editor and run the test suite in the terminal.
4. **Review and recover.** Inspect the Git diff before you commit. If a design experiment goes in the wrong direction, restore a file checkpoint and try another approach.

## What's in the workbench

| Area | What you can do |
| --- | --- |
| AI providers | Connect a subscription account. Configure API models or run a local model through Ollama. |
| Project memory | Search notes by keyword or meaning using local embeddings. Keep shared preferences in `USER.md`. |
| Editor and terminal | The desktop app opens VSCodium with Open VSX, native files, debugging and terminals. Press Ctrl+Alt+M to return to Mindbase or search for Mindbase in the command palette. |
| Skills and tools | Choose skills and plugins per project, let Auto-pick select relevant tools, or extend Mindbase with custom views and commands. |
| Automation | Schedule recurring prompts and project check-ins. Mindbase can keep running in the Windows tray. |

## Quick start

Use **Windows 10 or 11 (x64)** with [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 26, the version used in CI. Run these commands in PowerShell.

```powershell
git clone https://github.com/joakto-bot/Mindbase.git
cd Mindbase
npm ci
npm start
```

Open a project folder and connect your preferred provider. Setup and costs vary by provider. Available tools vary by provider.

**Where your data goes.** Mindbase indexes project notes locally. When you use a hosted model, prompts and relevant project context are sent to that provider. See [data storage](docs/GUIDE.md#data) for file locations.

## Development

Mindbase uses Electron, React, Vite and a Node.js server. SQLite stores the local memory index.

| Command | Purpose |
| --- | --- |
| `npm run app` | Reopen the last build |
| `npm test` | Run the automated tests |
| `npm run build` | Build the interface |
| `npm run dist` | Build the Windows installer in `release/` |

Read the [development guide](docs/DEVELOPMENT.md) for troubleshooting, explore the [memory engine](docs/MEMORY.md), or [build an extension](docs/EXTENSIONS.md).
