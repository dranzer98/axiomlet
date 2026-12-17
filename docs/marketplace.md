# GitHub Marketplace listing checklist

Publishing the Axiomlet GitHub Action to the [GitHub Marketplace](https://github.com/marketplace) is a **manual maintainer step**. CI in this repository does not submit or update a Marketplace listing. Do not attempt submission unless you have maintainer access to the `dranzer98/axiomlet` repository (or the org that owns the Action) and GitHub account permissions to publish Actions.

Consumers can already use the Action from the repository by tag or SHA without a Marketplace listing. See [ci.md](./ci.md) and [action/README.md](../action/README.md).

## Preconditions

| Check | Notes |
| --- | --- |
| Action manifest | `action/action.yml` exists with `name`, `description`, `author`, and `branding` (`icon` + `color`) |
| Release tag | Annotated tag such as `v0.2.0` that includes `action/action.yml` |
| GitHub Release | Release created for that tag (Marketplace publish is started from a Release) |
| npm package | Prefer publishing matching `axiomlet@x.y.z` so the Action `version` input pin works |
| Branding | Current branding: `icon: shield`, `color: blue` (allowed Marketplace values only) |
| Credentials | Maintainer GitHub login with permission to publish; no agent/CI secret automates Marketplace submit today |

## Listing steps

1. Confirm `action/action.yml` fields (`name`, `description`, `branding`) match what you want on the listing card.
2. Ensure the release tag contains the Action path consumers will use: `dranzer98/axiomlet/action@vX.Y.Z`.
3. Open the GitHub Release for that tag.
4. Choose **Publish this Action to the GitHub Marketplace** (wording may vary slightly in the GitHub UI).
5. Complete the Marketplace form: category, short description, and any required acknowledgements.
6. Document the consumer pin in README / release notes:

```yaml
- uses: dranzer98/axiomlet/action@v0.2.0
  with:
    version: "0.2.0"
    base: origin/main
```

7. After publish, spot-check the Marketplace page and a fresh workflow that installs the listed Action.

## What not to automate here

- Do not store Marketplace publisher credentials in this repo or in Cloud Agent secrets for unattended submit.
- Do not treat a green CI run as Marketplace publication.
- Do not bump the npm package version solely for a listing change; docs and Action tags can update independently when the package API is unchanged.

## Verification after listing

- Marketplace search or direct URL shows Axiomlet with the expected branding.
- A scratch workflow using `uses: dranzer98/axiomlet/action@vX.Y.Z` installs `axiomlet@X.Y.Z` and exits `0` on a clean repo.
- SARIF upload example in [action/README.md](../action/README.md) still matches the published inputs.

## Related docs

- [ci.md](./ci.md) - GitHub Actions and GitLab CI usage
- [action/README.md](../action/README.md) - Action inputs and SARIF upload
- [compatibility.md](./compatibility.md) - Version pinning guidance
