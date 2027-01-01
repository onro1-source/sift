# Sift

A Chrome extension that analyzes the table on any web page, or any Excel, CSV, TSV or JSON file.

## Install

1. Unzip, and keep the `sift` folder somewhere permanent.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the `sift` folder.
5. Pin Sift from the puzzle-piece menu.

## Use

- On a page with a table, click the Sift icon (or press Alt+Shift+S), then **Read this page**.
- Or drop in a file (each sheet of an Excel workbook is listed at the top), or paste rows from a spreadsheet.
- Click a finding to see its chart, or ask things like "top 5 product by revenue" or "revenue over time in West".

The question box matches words to your column names and values, for free and on your computer.

## Chat with Claude (optional)

For open questions such as "why did revenue dip in May?". It needs an API key from
https://platform.claude.com/settings/keys, and answers are billed to that account. A claude.ai
subscription does not cover it. Set a spending limit in the Console.

Claude works from a summary and asks Sift to do the calculations. Each lookup is listed above the answer.

## Privacy

Without chat, Sift sends nothing anywhere. It can read a tab only after you click its icon there.

When you send a chat message, Anthropic receives your question, the table's name, column names, summary
and findings, and the totals or rows Claude looks up (up to 50 rows at a time). The Claude model used
requires 30-day data retention. The key is stored unencrypted in this browser's extension storage.
**Remove key** deletes it.

## Changing the code

`vendor/anthropic.js` is the official Anthropic SDK, bundled from `build/` with `npm install && npm run build`.

## Disclaimer

Use Sift at your own risk. It comes with no warranty, and the author is not responsible for problems, losses or damage from using it. See [LICENSE](LICENSE).
