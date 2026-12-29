# CI runs no game test before a push to main deploys (medium)
Source: .planning/audits/drift-2026-12-29.md F3. Evidence: `.github/workflows/dawn-publish.yml:17-30`.
Do: Add a workflow that installs Playwright and runs `npm run test:all` on push and pull request. Add the `dawn-analytics` inline check there too.
Done when: a deliberately broken rule on a branch turns the check red.
