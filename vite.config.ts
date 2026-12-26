import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copyFileSync } from "node:fs";
export default defineConfig({
  base: "./",
  plugins: [
    react(),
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
    target: "es2020",
    assetsDir: "",
    rollupOptions: {
      output: { chunkFileNames: "chunk-[hash].js" },
      input: ["index.html", "password-recovery.html"],
    },
  },
});
