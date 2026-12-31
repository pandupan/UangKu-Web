import { cloudflare } from "@cloudflare/vite-plugin";
import { staticAssetsAdapter } from "@vinext/cloudflare/cache/static-assets-adapter";
import vinext from "vinext";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    vinext({
      // Semua halaman statis dirender saat build lalu disajikan dari Static
      // Assets, jadi Worker tidak perlu merender HTML. Data tetap lewat /api.
      prerender: true,
      cache: { cdn: staticAssetsAdapter() },
    }),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
      remoteBindings: process.env.CLOUDFLARE_REMOTE_BINDINGS === "true",
    }),
  ],
  environments: {
    rsc: {
      optimizeDeps: {
        include: [
          "better-auth",
          "better-auth/adapters/prisma",
          "@prisma/adapter-d1",
          "zod",
        ],
      },
    },
  },
});
