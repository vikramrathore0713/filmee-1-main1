# Preview and publishing workflow

- For new work, create a preview branch from the latest `main`.
- When continuing an existing, unmerged preview branch, add commits to that same
  branch and preserve its earlier changes.
- Publish only using the GitHub account `vikramrathore0713`.
- Every preview handoff must include the preview URL, branch name, latest commit
  ID, and test results. If deployment is blocked, report the blocker explicitly.
- Do not change `main` directly or merge until the user approves the preview.
- After approval, merge the approved preview branch into the latest `main`.
