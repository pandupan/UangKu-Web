# Pin Prisma v7 for Cloudflare D1 Compatibility

_Amended by ADR 0008: API code now queries D1 directly._

We use Cloudflare D1 as our sole relational database and pin `prisma`, `@prisma/client`, and `@prisma/adapter-d1` to v7 (`7.10.1`) with `runtime = "cloudflare"`. Although Prisma v8 (`8.0.1`) is available, it currently targets PostgreSQL first and does not yet publish a v8 `@prisma/adapter-d1` package.

## Considered Options

- **Prisma v8 + external PostgreSQL (via Hyperdrive)**: Rejected to honor the all-Cloudflare infrastructure requirement without adding an external database vendor.
- **Cloudflare D1 + Drizzle ORM**: Rejected because the team explicitly standardized on Prisma for schema modeling and migrations.

## Consequences

- Avoid interactive transactions on D1 (`transaction: false` where applicable, e.g. in auth adapters) and use batched statements or explicit application-level invariants for multi-row balance updates.
- Upgrade to Prisma v8 once `@prisma/adapter-d1@8` is released.
