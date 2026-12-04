# Use Intellect without a browser extension

You do not need an extension for occasional, manual analysis. Open the [bookmarklet setup page](https://anthonye4259.github.io/intellect/bookmarklet.html), drag **Send current page to Intellect** into your bookmarks bar, and click it whenever you want to analyze the page you are reading.

The bookmarklet sends the page title, URL, and up to 6,000 characters of visible text to the Intellect phone web app. Analysis and saved memory still run locally in that browser profile, and a model remains optional.

This fallback is intentionally limited by browser security:

- It does not watch every tab.
- It does not draw highlights over the page.
- It requires a click on each page.
- Protected pages such as `chrome://` and the Chrome Web Store remain unavailable.

Install the extension once when you want automatic awareness, dynamic-feed updates, page highlights, or the Intellect panel inside Chrome. The Chrome Web Store would make that one-time install easier, but it cannot remove the browser permission itself.
