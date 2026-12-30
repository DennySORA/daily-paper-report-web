import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Writes script and styles into index.html, so the build is one file that opens with a double click. A backend can serve it too. */
const oneFile: Plugin = {
  name: "one-file",
  transformIndexHtml: (html) => html.replace(/<script data-source>.*?<\/script>/su, ""),
  generateBundle: {
    order: "post", // Vite completes the lazy imports in this step too
    handler(_, bundle) {
      const page = bundle["index.html"];
      if (page?.type !== "asset") throw new Error("the build has no index.html");
      let html = String(page.source);
      for (const [name, item] of Object.entries(bundle)) {
        let inline: string;
        if (item.type === "chunk") {
          inline = `<script type="module">${item.code.replaceAll("</script", String.raw`<\/script`)}</script>`;
        } else if (name.endsWith(".css")) inline = `<style>${String(item.source)}</style>`;
        else continue;
        // A function, because code holds $ signs that a replacement text would read as groups.
        html = html.replace(new RegExp(`<(script|link)[^>]*${name}[^>]*>(</script>)?`), () => inline);
        Reflect.deleteProperty(bundle, name);
      }
      page.source = html;
    },
  },
};

const host = process.env["HOST"] ?? (process.platform === "linux" ? "0.0.0.0" : "127.0.0.1");
const open = process.platform === "darwin";

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [react(), tailwindcss(), oneFile],
  server: { host, open },
  preview: { host, open },
  build: {
    outDir: "docs",
    emptyOutDir: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    chunkSizeWarningLimit: 2500,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
