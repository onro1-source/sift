# Sift

Sift reads any table of numbers and tells you what stands out: trends, leaders, odd values, gaps and duplicates, in plain sentences with charts. It is a Chrome and Edge extension, with a website version for trying it out.

- Reads tables on web pages, Excel, CSV, TSV and JSON files, or pasted numbers
- Answers questions such as "top 3 products by revenue"
- Runs on your computer. Only the optional Claude chat sends data out, using your own API key

**Try it in your browser:** https://onro1-source.github.io/sift/

## Install the extension

1. On this page, choose **Code**, then **Download ZIP**, and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `sift` folder inside the unzipped project. The picker shows only folders, so it can look nearly empty. That is normal.

More on using it, the chat and privacy: [sift/README.md](sift/README.md).

## Project layout

- `sift/`: the extension
- `web/`: the files that differ on the website. `node web/build.mjs` assembles the site into `docs/`
- `build/`: bundles the Anthropic SDK into `sift/vendor/`
- `tests/`: `node --test tests/*.test.mjs` for the analysis code. The `.cjs` files are browser tests and need Playwright

## License and disclaimer

Sift is free to use, change and share under the [MIT License](LICENSE). Keep the license notice with any copy.

**Use Sift at your own risk.** It is provided as is, with no warranty. To the extent the law allows, the author is not responsible for any problem, loss or damage that comes from using it, including problems with your computer, browser, files or data, charges on your API account, or decisions based on its results. Results can be wrong, so check anything important. Sift is not financial, legal, medical or other professional advice.

The bundled Anthropic SDK (Apache 2.0) and the packages it uses have their own licenses: [sift/vendor/THIRD-PARTY-LICENSES.txt](sift/vendor/THIRD-PARTY-LICENSES.txt). Sift is an independent project, not made or endorsed by Anthropic.
