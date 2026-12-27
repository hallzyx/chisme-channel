# Contributing

Issues and pull requests are welcome. Reports of which agent clients work (or don't) are especially useful.

1. Fork, then create a branch.
2. Follow the local setup in the [README](README.md#development).
3. Keep platform code in `adapters/`; `core/` must stay platform-neutral.
4. If you change the Worker, run `npm run build` and commit `dist/`.
5. Run `npm run check` and `npm test`.
6. Use [Conventional Commits](https://www.conventionalcommits.org/) in English.

Never include real tokens, URLs with tokens, or secrets in issues, commits or screenshots.
