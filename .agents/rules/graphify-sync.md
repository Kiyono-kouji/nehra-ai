# Graphify Knowledge Graph Maintenance Rule

Nehra AI uses **Graphify** (`graphify-out/graph.json`, `graphify-out/GRAPH_REPORT.md`) to maintain an always-current structural map of the codebase and docs.

## Mandatory Sync Workflow

1. **Before cross-cutting refactors**: Check `graphify-out/GRAPH_REPORT.md` to inspect module boundaries, god nodes, and key dependencies before editing multiple files.
2. **After any structural change** (adding/renaming/deleting routes, components, `lib/` modules, migrations, or docs): Run:
   ```powershell
   pnpm.cmd run graphify:update
   ```
3. **Full rebuild** when dependencies or repo layout shift significantly:
   ```powershell
   pnpm.cmd run graphify:build
   ```
4. **Automated Git hook**: A `post-commit` hook runs `graphify update .` automatically on every commit so the knowledge graph stays synchronized. Never disable or bypass the hook without re-running `graphify:update`.
5. **Never manually edit** generated files inside `graphify-out/`.
