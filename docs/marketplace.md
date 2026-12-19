# GitHub Marketplace listing checklist

Publishing the Axiomlet GitHub Action to the [GitHub Marketplace](https://github.com/marketplace) is a **manual maintainer step**. CI in this repository does not submit or update a Marketplace listing. Do not attempt submission unless you have maintainer access to the `dranzer98/axiomlet` repository and GitHub account permissions to publish Actions (including 2FA and accepting the GitHub Marketplace Developer Agreement).

Consumers can already use the Action from the repository by tag or SHA without a Marketplace listing. See [ci.md](./ci/index.md) and [action/README.md](../action/README.md).

## Preconditions

| Check | Notes |
| --- | --- |
| Root Action manifest | Repository-root `action.yml` (required for Marketplace). Must include `name`, `description`, `author`, and `branding` (`icon` + `color`) |
| Path Action copy | `action/action.yml` stays byte-identical to root so `uses: dranzer98/axiomlet/action@...` keeps working |
| Release tag | Annotated tag (for example `v0.4.2`) whose tree includes **root** `action.yml`. Prefer a tag that matches the published npm version |
| GitHub Release | Release created for that tag (Marketplace publish is started from a Release) |
| npm package | Prefer publishing matching `axiomlet@x.y.z` so the Action `version` input pin works (`0.4.2` today) |
| Branding | Current branding: `icon: check-square`, `color: blue`. Marketplace badges use a Feather icon name plus a named color only (not emoji, not a custom PNG path). Repo avatar / favicon PNGs under `docs/assets/brand/` are separate. |
| Name uniqueness | `name` in `action.yml` is `Axiomlet Policy Check` (must stay unique on Marketplace; cannot match another Action, a GitHub user/org you do not own, or a Marketplace category) |
| Credentials | Maintainer GitHub login with permission to publish; no agent/CI secret automates Marketplace submit today |

Official docs: [Publishing actions in GitHub Marketplace](https://docs.github.com/en/actions/creating-actions/publishing-actions-in-github-marketplace).

## Listing steps (GitHub UI)

1. Confirm root `action.yml` fields (`name`, `description`, `branding`) match the listing card. Keep `action/action.yml` in sync (tests enforce this).
2. Merge the readiness change to `main`, then create an annotated release tag whose commit includes root `action.yml` (prefer the tag that matches the published npm version; `v0.4.2` is the current published listing).
3. Open **https://github.com/dranzer98/axiomlet/releases/new** (or **Releases** → **Draft a new release**).
4. Choose the new tag (or create it in the UI from `main`). Set a release title.
5. If the **Publish this Action to the GitHub Marketplace** checkbox is locked, open the linked **GitHub Marketplace Developer Agreement**, accept it as the repository owner, then return and re-select the tag (accepting the agreement can clear the tag field).
6. Check **Publish this Action to the GitHub Marketplace**.
7. Fix any metadata warnings GitHub shows until you see that everything looks good.
8. Pick a **Primary Category** (recommended: **Code quality** or **Continuous integration**). Optionally add a secondary category.
9. Complete remaining release fields and click **Publish release** (2FA required).
10. Document the consumer pins in README / release notes:

```yaml
# Marketplace / root Action (preferred after listing)
- uses: dranzer98/axiomlet@v0.4.2
  with:
    version: "0.4.2"
    base: origin/main

# Path Action (still supported; same manifest)
- uses: dranzer98/axiomlet/action@v0.4.2
  with:
    version: "0.4.2"
    base: origin/main
```

11. After publish, spot-check the Marketplace page (expected pattern: `https://github.com/marketplace/actions/<slug>`) and a fresh workflow that installs the listed Action.

## What not to automate here

- Do not store Marketplace publisher credentials in this repo or in Cloud Agent secrets for unattended submit.
- Do not treat a green CI run as Marketplace publication.
- Do not bump the npm package version solely for a listing change; docs and Action tags can update independently when the package API is unchanged.

## Verification after listing

- Marketplace search or direct URL shows **Axiomlet Policy Check** with the Feather `check-square` icon on a blue badge (from `action.yml` branding, not `icon-512.png`).
- The live listing is https://github.com/marketplace/actions/axiomlet-policy-check and currently shows `v0.4.2` as Latest.
- A scratch workflow using `uses: dranzer98/axiomlet@v0.4.2` installs `axiomlet@0.4.2` (or the pinned `version`) and exits `0` on a clean repo.
- SARIF upload example in [action/README.md](../action/README.md) still matches the published inputs.
- This repository's CI does not run the published Action. Listing updates remain a manual maintainer step.

## Related docs

- [ci.md](./ci/index.md) - GitHub Actions and GitLab CI usage
- [action/README.md](../action/README.md) - Action inputs and SARIF upload
- [compatibility.md](./compatibility.md) - Version pinning guidance
