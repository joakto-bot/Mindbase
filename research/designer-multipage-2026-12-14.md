# Designer study and browser trial

The [Claude Design guide](https://support.claude.com/en/articles/14604416-get-started-with-claude-design) describes artboards, direct editing, inline feedback and conversation for larger revisions. Mindbase already had pinned feedback. The missing pieces were a view of the entire journey and permission for AI to change composition during a redesign.

[Relume’s learning library](https://resources.relume.io/) covers sitemap generation and a separate style guide workflow. Mindbase can use a short list of destinations to define the scope before page details are settled. A shared palette keeps that journey recognizable when different pages need different layouts.

## Trial

An AI agent used the revised skill to design a fictional ceramics studio in Polish. The [editable design](designer-trial.design.json) and [HTML preview](designer-trial.html) include an introduction, collection and contact page. Prices and the example email are fictional.

The Electron smoke test exercised creation, palette changes, overview, switching, rename, delete, undo, save, reload and AI request composition with a simulated host bridge. The exported HTML ran in Chromium at 390, 768 and 1280 pixels. All nine page and viewport combinations navigated without horizontal overflow. Network fonts were disabled. This trial covers one brief and does not measure output consistency across providers.

Run `node extensions/designer/skills/designer/export.mjs research/designer-trial.design.json research/designer-trial.html`, then `npx electron scripts/designer-site-smoke.cjs research/designer-trial.html` with ELECTRON_RUN_AS_NODE unset.
