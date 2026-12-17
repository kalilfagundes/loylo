# GEN fork of Loylo

This fork runs the loyalty cards of the GEN group (GEN Barber, GEN Beauty, GEN Podologia and
others, one program each). It stays close to [upstream](https://github.com/AdrienADV/loylo) so
that changes useful to every Loylo user can go back as pull requests.

## Branches

| Branch | What it holds | Rules |
| --- | --- | --- |
| `main` | An exact copy of upstream `main` | Never commit here. Update it with GitHub's "Sync fork" button or `git fetch upstream && git push origin upstream/main:main`. |
| `feat/*`, `fix/*` | One change any Loylo user could want | Cut from `main`. Follows `AGENTS.md`: English, Conventional Commits, tests. Can become an upstream pull request as it is. |
| `gen/*` | One change only GEN needs (Portuguese copy, GEN branding) | Cut from `gen`. |
| `gen` | What GEN deploys: `main`, the generic branches and the GEN-only ones | Changes arrive through pull requests in this fork. |

A change goes in a `feat/*` branch unless it only makes sense for GEN. When in doubt, make the
generic part a `feat/*` branch (for example, translations support) and keep only the GEN part
(for example, GEN's wording) in a `gen/*` branch.

## Workflow

New generic change:

```bash
git switch main && git pull
git switch -c feat/some-change
# work, commit, push
gh pr create --repo kalilfagundes/loylo --base gen --head feat/some-change
```

The pull request targets `gen`. Its branch stays based on `main`, so it can also be proposed
upstream without carrying GEN's other changes.

Upstream released something:

```bash
git fetch upstream
git push origin upstream/main:main
git switch gen && git merge main
```

Proposing a change upstream: open an issue first and ask whether the maintainer wants it. Rebase
the `feat/*` branch on upstream `main` and squash it into one commit before opening the pull
request.

## In `gen`

| Branch | Change | Upstream |
| --- | --- | --- |
| `feat/variable-stamp-card-size` | Each stamp program picks its card size, 3 to 20 | Not proposed yet |
| `feat/store-locations` | Up to 10 stores per program; wallets show the card near them | Not proposed yet |

## Local development on Windows

- Supabase's default ports (54321–54329) fall in ranges Windows reserves. Start it with other
  ports: `SUPABASE_API_PORT=44321 SUPABASE_DB_PORT=44322 SUPABASE_DB_SHADOW_PORT=44320
  SUPABASE_DB_POOLER_PORT=44329 SUPABASE_STUDIO_PORT=44323 SUPABASE_INBUCKET_PORT=44324
  SUPABASE_LOCAL_SMTP_PORT=44324 SUPABASE_ANALYTICS_PORT=44327 bunx supabase start`.
- The Workers test pool (`bun run test`) does not start on Windows. Run the unit tests in Node
  with `bunx vitest run --config vitest.node.config.ts`.
- Set `git config core.autocrlf input`: the repository uses LF line endings.
