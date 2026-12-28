chrome.action.onClicked.addListener(async (tab) => {
    // Cannot inject scripts into internal chrome:// or edge:// pages
    if (
        !tab.url ||
        tab.url.startsWith("chrome://") ||
        tab.url.startsWith("chrome-extension://")
    ) {
        await chrome.storage.local.set({
            lastResult: {
                status: "manual",
                message:
                    "Opened from a restricted browser page. Paste your JSON below."
            }
        });
        chrome.tabs.create({ url: chrome.runtime.getURL("index.html") });
        return;
    }

    try {
        // Read the raw text directly from the active tab (avoids CORS & re-fetching)
        const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
                const pre =
                    document.body.children.length === 1 &&
                    document.body.firstElementChild.tagName === "PRE";
                return pre
                    ? document.body.firstElementChild.textContent.trim()
                    : document.body.innerText.trim();
            }
        });

        const rawText = results[0]?.result || "";

        // Check if it looks like and parses as valid JSON
        if (rawText.startsWith("{") || rawText.startsWith("[")) {
            JSON.parse(rawText); // Will throw if invalid
            await chrome.storage.local.set({
                lastResult: { status: "ok", sourceUrl: tab.url, json: rawText }
            });
        } else {
            throw new Error("Not JSON");
        }
    } catch (err) {
        await chrome.storage.local.set({
            lastResult: {
                status: "error",
                sourceUrl: tab.url,
                message:
                    "The current page does not contain valid JSON. You can paste raw JSON below instead."
            }
        });
    }

    chrome.tabs.create({ url: chrome.runtime.getURL("index.html") });
});
