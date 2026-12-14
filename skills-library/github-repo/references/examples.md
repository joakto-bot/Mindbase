# Choose the proof before the layout

These are illustrative writing patterns. Replace every detail with evidence from the target project.

## Desktop app

“An all-in-one AI workbench” could describe dozens of products. For a project with portable memory, try “Switch models halfway through a feature. Your next agent can read the decisions behind the code.”

Show a saved scheduling rule next to the regression test that enforces it. A generic empty chat screenshot would hide the reason to try it. Link to the Windows build if it exists. Otherwise lead to source setup. Keep extension development further down.

## CLI

For a tool that checks repository links, lead with “Find README images that work locally but disappear on GitHub.” Demonstrate a missing tracked image, the fix and the successful rerun. This gives a reader a reason to run the command before asking them to install anything.

## Library

For a parser, pick an awkward input that common approaches mishandle. Show the exact value returned, then link to a runnable example testing that edge case. Put the complete option table in API documentation.

## Editorial decisions from existing projects

- [Zed](https://github.com/zed-industries/zed#installation) separates installing from developing. Give a user with a packaged app the shortest route.
- [Ollama](https://github.com/ollama/ollama#download) groups routes by platform. Split only where the commands actually change.
- [Aider](https://github.com/Aider-AI/aider#readme) ties capabilities to work in a terminal. Choose the surface where the user sees the outcome.
- [VS Code](https://github.com/microsoft/vscode#readme) explains the relationship between the source and distribution. Be precise about what a clone provides.
- [Neovim](https://github.com/neovim/neovim#readme) gives migrating users a dedicated route. Add migration guidance when switching costs are a real barrier.
