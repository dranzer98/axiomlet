# GitLab CI

Template: [`integrations/gitlab/axiomlet.gitlab-ci.yml`](../../integrations/gitlab/axiomlet.gitlab-ci.yml).

Minimal include/copy:

```yaml
include:
  - local: path/to/axiomlet.gitlab-ci.yml   # or copy the job into your project

variables:
  AXIOMLET_VERSION: "0.4.2"
```

The job installs `axiomlet@${AXIOMLET_VERSION}`, runs `axiomlet check --base`, and stores `axiomlet.sarif` as an artifact.

Merge request pipelines fetch `CI_MERGE_REQUEST_TARGET_BRANCH_NAME` and compare against `origin/<target>`.

Default-branch pipelines compare against `CI_COMMIT_BEFORE_SHA`, the previous tip. They do not compare `origin/<default-branch>` to itself. After a push, that self-comparison is an empty range and `axiomlet check` would report 0 files and exit 0. If `CI_COMMIT_BEFORE_SHA` is missing or the all-zero SHA, if `AXIOMLET_BASE` resolves to the current tip, or if the default-branch range has no changed files, the job fails closed with exit 2. Set `AXIOMLET_BASE` only to a previous SHA that is not `HEAD`.

Use `GIT_DEPTH: 0` so `--base` can resolve refs. See [CI overview](./index.md) for shared tips.
