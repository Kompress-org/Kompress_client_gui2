# Mozilla PDF.js viewer

The ZIP contains unmodified files from Mozilla's [6.5.438 legacy release](https://github.com/mozilla/pdf.js/releases/tag/v6.5.438), including its Apache 2.0 license. The pinned `pdfjs-dist` package supplies the matching engine, workers, fonts, decoders, color profiles and images. It omits the viewer application and its translations.

To reproduce the archive, run these commands in this directory.

```sh
curl -fL https://github.com/mozilla/pdf.js/releases/download/v6.5.438/pdfjs-6.5.438-legacy-dist.zip -o /tmp/pdfjs.zip
echo "55138aa33b5f1f6f68809895338b947f395f344eb6381d424b2420d6daa6a844  /tmp/pdfjs.zip" | sha256sum -c -
zip -U /tmp/pdfjs.zip LICENSE web/viewer.html web/viewer.css web/viewer.mjs web/locale/locale.json \
  web/locale/en-US/viewer.ftl web/locale/sk/viewer.ftl web/locale/cs/viewer.ftl web/locale/hu/viewer.ftl \
  --out pdfjs-6.5.438-legacy-viewer.zip
```

Update the release, checksum, archive and package version together. Vite assembles the local viewer for development and packaging. The generated copy of the HTML loads Kompress toolbar styles and restricts connections to local resources.
