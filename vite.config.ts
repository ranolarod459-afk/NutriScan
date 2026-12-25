import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const ortRuntimeModule = "ort-wasm-simd-threaded.jsep.mjs";
const ortRuntimeModulePath = resolve("node_modules/onnxruntime-web/dist", ortRuntimeModule);

const serveOrtRuntimeModule = {
  name: "serve-ort-runtime-module",
  configureServer(server: import("vite").ViteDevServer) {
    server.middlewares.use((request, response, next) => {
      if (request.url !== `/assets/${ortRuntimeModule}`) {
        next();
        return;
      }
      readFile(ortRuntimeModulePath)
        .then((content) => {
          response.setHeader("Content-Type", "text/javascript");
          response.end(content);
        })
        .catch(next);
    });
  },
  async writeBundle(outputOptions: { dir?: string }) {
    const assetsDirectory = resolve(outputOptions.dir ?? "dist", "assets");
    await mkdir(assetsDirectory, { recursive: true });
    await copyFile(ortRuntimeModulePath, resolve(assetsDirectory, ortRuntimeModule));
  },
};

export default defineConfig({
  plugins: [react(), serveOrtRuntimeModule],
  server: { host: "0.0.0.0" },
  build: {
    target: "es2022",
    rolldownOptions: {
      output: {
        assetFileNames: (asset) => asset.names.some((name) => name.endsWith(".wasm"))
          ? "assets/[name][extname]"
          : "assets/[name]-[hash][extname]",
      },
    },
  },
});
