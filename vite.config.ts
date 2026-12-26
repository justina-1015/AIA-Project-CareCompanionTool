import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import nextConfig from "./next.config.ts";

export default defineConfig({
  plugins: [
    vinext({
      // Workers 部署使用 Cloudflare Vite plugin 輸出，移除僅供 Node server.js 使用的 standalone 模式
      nextConfig: (phase) => {
        const config = nextConfig(phase);
        return {
          reactStrictMode: config.reactStrictMode,
          images: config.images,
          transpilePackages: config.transpilePackages,
        };
      },
    }),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
