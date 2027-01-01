import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Isinya sudah digabung ke /llms.txt.
  redirects: async () => [
    { source: "/llms-full.txt", destination: "/llms.txt", permanent: true },
  ],
};

export default nextConfig;
