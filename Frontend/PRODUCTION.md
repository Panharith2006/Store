Production build & deploy notes

Environment variables:
- NEXT_PUBLIC_API_BASE_URL: full backend API base URL (e.g. https://api.example.com/api)
- NEXT_IGNORE_TS_ERRORS: when 'false', TypeScript build errors will fail the build. Default: (local) true to avoid blocking; set to 'false' in CI/production to enforce types.
- FORCE_STANDALONE: when set (any value), forces Next.js `output: 'standalone'` even on Windows. Useful for CI/docker deployments.

Build commands:

```powershell
pnpm install
pnpm build
```

If you want a standalone build on CI (recommended), set `FORCE_STANDALONE=1` in CI env. Ensure the deployment environment supports symlinks (Linux/macOS) or run inside Docker.

Notes:
- `NEXT_IGNORE_TS_ERRORS` should be left unset or set to 'false' in CI to fail the build on type errors.
- For Windows local development we avoid `standalone` by default to prevent symlink EPERM errors.

Deployment:
- After `pnpm build`, deploy the `.next` output according to your hosting provider's docs (Vercel, Docker, etc.).
