import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../test/loadSource.ts";
import { configureViewer, listenToViewer, openPreview, type ViewerWindow } from "./mozilla.ts";

const { PdfViewer } = loadSource("shared/pdf/PdfViewer") as typeof import("./PdfViewer");
const { DraftFullscreen } = loadSource("shared/pdf/DraftFullscreen") as typeof import("./DraftFullscreen");
const { translate } = loadSource("i18n") as typeof import("../../i18n");

function viewer() {
  const options = { localeProperties: { lang: "" }, supportsPrinting: false, supportsDownloading: false,
    enableScripting: true, annotationEditorMode: 0 };
  const app = {
    pdfViewer: { pagesCount: 1, pageViewsReady: true, pagesPromise: Promise.resolve() },
    initialBookmark: null,
    findBar: { opened: false },
    overlayManager: { active: null },
    async open() {},
    async triggerPrinting() {},
    async _initializeAutoPrint() { assert.fail("automatic print"); },
    async downloadOrSave() { assert.fail("browser download"); },
  };
  const source = Object.assign(new EventTarget(), {
    PDFViewerApplication: app,
    PDFViewerApplicationOptions: { setAll(values: object) { Object.assign(options, values); } },
    document: { querySelector: () => ({ hash: "#page=2&zoom=125,0,500" }) },
  }) as unknown as ViewerWindow;
  return { source, options, app };
}

test("the offline viewer includes Mozilla's toolbar, matching worker and all four languages", async t => {
  const { preparePdfViewer } = await import(new URL("./assets.mjs", import.meta.url).href);
  const root = resolve(import.meta.dirname, "../../..");
  const publicDir = await mkdtemp(join(tmpdir(), "kompress-viewer-"));
  t.after(() => rm(publicDir, { recursive: true, force: true }));
  await preparePdfViewer({ root, publicDir });
  const dir = join(publicDir, "pdfjs");
  const html = await readFile(join(dir, "web/viewer.html"), "utf8");
  for (const id of ["toolbarViewerRight", "viewFindButton", "zoomInButton", "pageNumber"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /connect-src 'self' blob: data:/);
  assert.match(html, /href="kompress.css"/);
  const { version } = JSON.parse(await readFile(join(root, "node_modules/pdfjs-dist/package.json"), "utf8"));
  for (const script of ["web/viewer.mjs", "build/pdf.mjs", "build/pdf.worker.mjs"]) {
    assert.ok((await readFile(join(dir, script), "utf8")).includes(`pdfjsVersion = ${version}`), script);
  }
  const locales = JSON.parse(await readFile(join(dir, "web/locale/locale.json"), "utf8"));
  for (const lang of ["en", "sk", "cs", "hu"] as const) {
    const { source, options } = viewer();
    configureViewer(source, lang, false);
    const key = options.localeProperties.lang.toLowerCase();
    assert.equal(key, lang === "en" ? "en-us" : lang);
    assert.match(await readFile(join(dir, "web/locale", locales[key]), "utf8"), /pdfjs-zoom-in-button/);
  }
  for (const file of ["viewer.css", "kompress.css", "images/toolbarButton-zoomIn.svg",
    "cmaps/78-EUC-H.bcmap", "standard_fonts/LiberationSans-Regular.ttf", "wasm/openjpeg.wasm"]) {
    assert.ok((await stat(join(dir, "web", file))).size > 0, file);
  }
});

test("PDF previews use the local viewer and only issued invoices allow output", async () => {
  for (const allowOutput of [false, true]) {
    const html = renderToStaticMarkup(createElement(PdfViewer, {
      url: "blob:invoice", title: "Invoice", className: "w-full", allowOutput,
    }));
    assert.match(html, /<iframe[^>]+title="Invoice"[^>]+src="\/pdfjs\/web\/viewer\.html\?file="/);
    assert.doesNotMatch(html, /blob:invoice|<canvas|<object/);
    const { source, options, app } = viewer();
    let saves = 0;
    configureViewer(source, "sk", allowOutput, () => { saves++; });
    await app._initializeAutoPrint();
    await app.downloadOrSave();
    assert.equal(saves, allowOutput ? 1 : 0);
    assert.equal(options.supportsDownloading, allowOutput);
    assert.equal(options.supportsPrinting, allowOutput);
    assert.doesNotMatch(html, /allow-downloads|allow-top-navigation/);
    assert.equal(html.includes("allow-modals"), allowOutput);
    assert.equal(options.enableScripting, false);
    assert.equal(options.annotationEditorMode, -1);
  }
});

test("layout changes keep the Mozilla bookmark and hide Save without an app save action", async () => {
  const { source, options, app } = viewer();
  configureViewer(source, "en", true);
  assert.equal(options.supportsDownloading, false);
  await openPreview(source, "blob:layout", new AbortController().signal);
  assert.equal(app.initialBookmark, "page=2&zoom=125,0,500");
});

test("only the current PDF can print after its pages load", async () => {
  const { source, app } = viewer();
  let prints = 0;
  app.triggerPrinting = async () => { prints++; };
  const previous = new AbortController();
  const current = new AbortController();
  let finish!: () => void;
  app.pdfViewer.pagesPromise = new Promise<void>(resolve => { finish = resolve; });
  const pending = openPreview(source, "blob:old", previous.signal);
  await Promise.resolve();
  previous.abort();
  finish();
  assert.equal(await pending, undefined);
  app.pdfViewer.pagesCount = 0;
  assert.equal(await openPreview(source, "blob:empty", current.signal), undefined);
  app.pdfViewer.pagesCount = 2;
  app.pdfViewer.pageViewsReady = false;
  assert.equal(await openPreview(source, "blob:incomplete", current.signal), undefined);
  app.pdfViewer.pageViewsReady = true;
  const printer = await openPreview(source, "blob:new", current.signal);
  assert.ok(printer);
  await printer.print();
  assert.equal(prints, 1);
});

test("Escape dismisses Find before fullscreen and closing the viewer removes the listener", () => {
  const { source, app } = viewer();
  const controller = new AbortController();
  let exits = 0;
  listenToViewer(source, () => { exits++; }, controller.signal);
  const escape = () => source.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));
  app.findBar.opened = true;
  escape();
  assert.equal(exits, 0);
  app.findBar.opened = false;
  escape();
  assert.equal(exits, 1);
  controller.abort();
  escape();
  assert.equal(exits, 1);
});

test("image drafts offer fullscreen only with pages and never open the PDF viewer", () => {
  assert.equal(renderToStaticMarkup(createElement(DraftFullscreen, { pages: [] })), "");
  const html = renderToStaticMarkup(createElement(DraftFullscreen, { pages: ["blob:page"] }));
  assert.ok(html.includes(`aria-label="${translate("pdf-fullscreen")}"`));
  assert.match(html, /aria-haspopup="dialog"/);
  assert.doesNotMatch(html, /<iframe|<canvas|download/);
});
