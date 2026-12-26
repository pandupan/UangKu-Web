# Better Auth on Cloudflare Workers and D1

We handle application authentication with Better Auth running directly inside Cloudflare Workers and backed by Cloudflare D1 (email/password credentials and secure HTTP-only session cookies), instantiated per request against `env.DB` with database transactions disabled for D1 compatibility. All identity and session records stay 100% inside our own Cloudflare D1 database with zero third-party auth vendors.

## Considered Options

- **Cloudflare Access (Zero Trust)**: Rejected because it enforces perimeter authentication for whitelisted internal users rather than self-serve couple onboarding and custom-themed registration/login flows.
- **External B2C Auth SaaS (Clerk, Auth0)**: Rejected to keep authentication data and runtime entirely on Cloudflare infrastructure.
