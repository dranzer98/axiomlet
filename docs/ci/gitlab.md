# GitLab CI

Template: [`integrations/gitlab/axiomlet.gitlab-ci.yml`](../../integrations/gitlab/axiomlet.gitlab-ci.yml).

Minimal include/copy:

```yaml
include:
  - local: path/to/axiomlet.gitlab-ci.yml   # or copy the job into your project

variables:
  AXIOMLET_VERSION: "0.4.1"
```

The job installs `axiomlet@${AXIOMLET_VERSION}`, fetches the MR target branch when present, runs `axiomlet check --base`, and stores `axiomlet.sarif` as an artifact.

Use `GIT_DEPTH: 0` so `--base` can resolve refs. See [CI overview](./index.md) for shared tips.
