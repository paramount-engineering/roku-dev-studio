/**
 * The app's single configured GitHub repository — the one place that knows where Roku Dev Studio
 * lives on GitHub. Used for update checks (auto-updater), crash-report issue creation, the About
 * dialog, and agent Tool Requests (prefilled issue URL + issue-link validation). A fork that builds
 * RDS against its own repository changes these two values and every flow follows automatically.
 *
 * Top-level `shared/` file: auto-emitted into renderer/dist/shared by the build, importable from
 * main, preload, and renderer alike. Keep it dependency-free.
 */
export const GITHUB_OWNER = 'paramount-engineering';
export const GITHUB_REPO = 'roku-dev-studio';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const GITHUB_API_REPO_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
