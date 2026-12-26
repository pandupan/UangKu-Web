# Use vinext for Next.js on Cloudflare Workers

We build and deploy the Next.js application on Cloudflare Workers using `vinext` (Cloudflare's Vite-based Next.js reimplementation) to get native `workerd` local dev, direct `cloudflare:workers` `env` access for D1/R2/Workers AI bindings, and faster builds.

## Considered Options

- **`@opennextjs/cloudflare` (OpenNext Adapter)**: Kept strictly as a documented fallback if early verification uncovers a parity blocker with Prisma v7 D1 or Better Auth.
