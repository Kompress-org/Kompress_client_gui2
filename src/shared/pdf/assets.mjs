import { copyFile, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import extract from "extract-zip";

export async function preparePdfViewer({ root, publicDir }) {
  const source = join(root, "src/shared/pdf");
  const dist = join(root, "node_modules/pdfjs-dist");
  const { version } = JSON.parse(await readFile(join(dist, "package.json"), "utf8"));
  const target = join(publicDir, "pdfjs");
  const web = join(target, "web");
  await extract(join(source, "vendor", `pdfjs-${version}-legacy-viewer.zip`), { dir: target });
  await mkdir(join(target, "build"), { recursive: true });
  for (const file of ["pdf.mjs", "pdf.worker.mjs", "pdf.renderer.mjs", "pdf.sandbox.mjs"]) {
    await copyFile(join(dist, "legacy/build", file), join(target, "build", file));
  }
  for (const dir of ["cmaps", "iccs", "standard_fonts", "wasm", "web/images"]) {
    await cp(join(dist, dir), join(web, basename(dir)), { recursive: true });
  }
  await copyFile(join(source, "kompress.css"), join(web, "kompress.css"));
  const page = join(web, "viewer.html");
  const html = await readFile(page, "utf8");
  await writeFile(page, html
    .replace("<head>", "<head>\n    <!-- Kompress added toolbar styles and restricted the connection policy to local resources. -->")
    .replace("connect-src *", "connect-src 'self'")
    .replace("</head>", '<link rel="stylesheet" href="kompress.css" />\n  </head>'));
}
