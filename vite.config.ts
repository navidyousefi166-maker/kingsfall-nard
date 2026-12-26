import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copyFileSync } from "node:fs";
export default defineConfig({
  base: "./",
  root: "web",
  publicDir: "../public",
  server: { fs: { allow: [".."] } },
  plugins: [
    react(),
    {
      name: "dev-web-entries",
      apply: "serve",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return html
            .replaceAll("../src/", "/@fs/" + resolve("src") + "/")
            .replace(
              "../password-recovery.js",
              "/@fs/" + resolve("password-recovery.js"),
            );
        },
      },
    },
    {
      name: "native-config",
      writeBundle() {
        copyFileSync(
          "bazaar-billing-config.json",
          "dist/bazaar-billing-config.json",
        );
      },
    },
  ],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2020",
    assetsDir: "",
    rollupOptions: {
      output: { chunkFileNames: "chunk-[hash].js" },
      input: [resolve("web/index.html"), resolve("web/password-recovery.html")],
    },
  },
});
