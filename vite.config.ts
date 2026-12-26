import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    vinext(),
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
