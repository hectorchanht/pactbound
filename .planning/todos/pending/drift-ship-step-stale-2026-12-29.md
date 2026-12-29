# README ship step is stale and can overwrite repo edits (high)
Source: .planning/audits/drift-2026-12-29.md F1. Evidence: `README.md:9-14`, `README.en.md:11-16`.
Do: Decide whether the repo or the artifact export is the source. If the repo: replace the `gh-push-dist.py` step with the normal git flow in both READMEs. If the export: say how direct edits are carried back into it.
Done when: both READMEs describe a ship step that works on the current machine and cannot drop commits already on `main`.
