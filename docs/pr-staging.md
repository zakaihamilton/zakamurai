# Pull request staging

Each Vercel preview deployment for an open pull request can receive two custom aliases derived
from its Git branch:

- IDE: `<branch-slug>-pr-<number>.staging.zakamurai.com`
- Isolated preview: `<branch-slug>-pr-<number>.preview.staging.zakamurai.com`

The alias workflow normalizes the branch to a DNS label, adds the PR number to prevent collisions,
and truncates long labels to the DNS limit. It only aliases successful Vercel deployments whose
commit is still the head of an open pull request from this repository. This prevents an older
deployment status from moving the branch URL backward and avoids publishing aliases for fork PRs.

## Vercel and GitHub setup

The Vercel project needs both wildcard domains attached and verified:

- `*.staging.zakamurai.com`
- `*.preview.staging.zakamurai.com`

Wildcard TLS certificates require the domain to use Vercel nameservers. The repository workflow
`.github/workflows/pr-staging-aliases.yml` listens for successful Vercel `deployment_status` events
and assigns the two aliases to that preview deployment. Add a `VERCEL_TOKEN` Actions secret with
permission to create deployment aliases in the Vercel team. The workflow does not need a checkout
or execute code from the pull request.

After this workflow is merged to the repository's default branch and the secret is configured,
future successful Vercel preview deployments are aliased automatically. The stable
`staging.zakamurai.com` and `preview.staging.zakamurai.com` aliases remain available for the
currently pinned branch.
