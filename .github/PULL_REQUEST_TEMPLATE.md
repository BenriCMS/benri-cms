Use a plain Conventional Commit title, such as `fix(builder): preserve image
position`. Do not use emojis in the title or commit messages. See
[commit conventions](../CONTRIBUTING.md#commit-messages-and-pull-request-titles).

## Problem and result

Describe the concrete problem and the resulting behavior. Link a relevant issue.

## Scope and compatibility

Note saved-content/API changes, database migrations, permissions, configuration,
new dependencies or assets, and updated documentation. Write "none" where useful.

## Verification

List exact commands and outcomes. Separate checks passed from those skipped,
failed, or blocked. For visual changes, include evidence from the real Builder
and saved public page; identify isolated fixtures as such. Use sample data.

- [ ] New or changed component UIs follow the [plugin UI guidelines](../docs/plugin-ui-guidelines.md),
      with outcomes from the [UI review checklist](../docs/plugin-ui-guidelines.md#verification-and-review),
      or this PR has no component UI changes. Identify deviations and blocked checks.

## Remaining limits

Identify unresolved issues or follow-up work. Do not include secrets or user data.

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the review expectations.
