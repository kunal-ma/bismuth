document.addEventListener("DOMContentLoaded", async () => {
    let currentData = null;
    let useRegex = false;
    let graphSearchQuery = "";
    let graphSearchHits = [];
    let activeSearchHitIdx = -1;

    let currentGraphPath = [];
    let activeTableRows = [];
    let activeTableKeys = [];
    let tableSort = { key: null, dir: "asc" };
    let tableFilters = {};
    let indexedObjects = [];

    const banner = document.getElementById("status-banner");
    const statsBar = document.getElementById("stats-bar");
    const statsMetrics = document.getElementById("stats-metrics");
    const statsSource = document.getElementById("stats-source");
    const inputPanel = document.getElementById("input-panel");
    const inputEl = document.getElementById("json-input");

    const graphSearchInput = document.getElementById("graph-search-input");
    const btnGraphRegex = document.getElementById("btn-graph-regex");
    const graphSearchMeta = document.getElementById("graph-search-meta");
    const graphSearchResults = document.getElementById("graph-search-results");

    // --- Tabs ---
    document.querySelectorAll(".tab").forEach((tab) => {
        tab.addEventListener("click", () => {
            document
                .querySelectorAll(".tab")
                .forEach((t) => t.classList.remove("active"));
            document
                .querySelectorAll(".view-pane")
                .forEach((p) => p.classList.remove("active"));
            tab.classList.add("active");
            document
                .getElementById(`view-${tab.dataset.view}`)
                .classList.add("active");
            if (tab.dataset.view === "graph" && currentData !== null) {
                requestAnimationFrame(drawGraphEdges);
            }
        });
    });

    // --- Helpers ---
    function showBanner(text, type = "info") {
        banner.textContent = text;
        banner.className = `banner ${type}`;
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function formatBytes(bytes) {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }

    function getValueAtPath(obj, pathArr) {
        return pathArr.reduce(
            (acc, key) =>
                acc !== null && acc !== undefined ? acc[key] : undefined,
            obj
        );
    }

    // --- Core Loader ---
    function loadJson(rawText, sourceUrl = "") {
        if (!rawText.trim()) return;
        try {
            currentData = JSON.parse(rawText);
            currentGraphPath = [];
            graphSearchHits = [];
            activeSearchHitIdx = -1;
            inputEl.value = JSON.stringify(currentData, null, 2);
            document.getElementById("diff-base-preview").value = inputEl.value;
            renderStats(currentData, rawText, sourceUrl);
            renderGraph();
            renderPatternsAndTable(currentData);
            populateDiffObjects(currentData);
            runGraphSearch();
        } catch (err) {
            showBanner(`Invalid JSON: ${err.message}`, "error");
        }
    }

    // --- Global Statistics ---
    function renderStats(data, rawText, sourceUrl) {
        const bytes = new Blob([rawText]).size;
        let objects = 0,
            arrays = 0,
            keys = 0,
            primitives = 0,
            maxDepth = 0;

        function walk(val, depth) {
            if (depth > maxDepth) maxDepth = depth;
            if (val !== null && typeof val === "object") {
                if (Array.isArray(val)) {
                    arrays++;
                    val.forEach((item) => walk(item, depth + 1));
                } else {
                    objects++;
                    const entries = Object.entries(val);
                    keys += entries.length;
                    entries.forEach(([, v]) => walk(v, depth + 1));
                }
            } else {
                primitives++;
            }
        }

        walk(data, 0);
        statsBar.classList.remove("hidden");
        statsMetrics.innerHTML = `
      <span><strong>Size:</strong> ${formatBytes(bytes)}</span>
      <span><strong>Objects:</strong> ${objects.toLocaleString()}</span>
      <span><strong>Arrays:</strong> ${arrays.toLocaleString()}</span>
      <span><strong>Keys:</strong> ${keys.toLocaleString()}</span>
      <span><strong>Primitives:</strong> ${primitives.toLocaleString()}</span>
      <span><strong>Depth:</strong> ${maxDepth}</span>
    `;
        if (sourceUrl) {
            statsSource.textContent = `Loaded from: ${sourceUrl}`;
            statsSource.title = sourceUrl;
        } else {
            statsSource.textContent = "Source: Manual Input";
            statsSource.title = "Pasted manually";
        }
    }

    // --- Integrated Graph Search (Full JSON Dataset) ---
    function makeMatcher(pattern) {
        if (!pattern) return null;
        try {
            return useRegex
                ? new RegExp(pattern, "i")
                : new RegExp(
                      pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                      "i"
                  );
        } catch {
            return null;
        }
    }

    function runGraphSearch() {
        graphSearchHits = [];
        activeSearchHitIdx = -1;
        graphSearchResults.innerHTML = "";

        if (!currentData || !graphSearchQuery.trim()) {
            graphSearchMeta.textContent = "Type to search all objects";
            return;
        }

        const colonIdx = graphSearchQuery.indexOf(":");
        const isKeyVal = colonIdx > 0;
        const keyMatcher = isKeyVal
            ? makeMatcher(graphSearchQuery.slice(0, colonIdx).trim())
            : null;
        const valMatcher = isKeyVal
            ? makeMatcher(graphSearchQuery.slice(colonIdx + 1).trim())
            : makeMatcher(graphSearchQuery.trim());

        const MAX_RESULTS = 200;

        function scan(node, pathArr) {
            if (graphSearchHits.length >= MAX_RESULTS) return;
            if (node === null || typeof node !== "object") return;

            Object.entries(node).forEach(([k, v]) => {
                if (graphSearchHits.length >= MAX_RESULTS) return;
                const isObj = v !== null && typeof v === "object";
                const vStr = isObj
                    ? Array.isArray(v)
                        ? `Array(${v.length})`
                        : "Object"
                    : String(v);

                let matched = false;
                if (isKeyVal) {
                    matched =
                        (!keyMatcher || keyMatcher.test(k)) &&
                        (!valMatcher || valMatcher.test(vStr));
                } else if (valMatcher) {
                    matched =
                        valMatcher.test(k) || (!isObj && valMatcher.test(vStr));
                }

                if (matched) {
                    graphSearchHits.push({
                        parentPath: [...pathArr],
                        targetPath: isObj ? [...pathArr, k] : [...pathArr],
                        key: k,
                        value: vStr,
                        isObj
                    });
                }

                if (isObj) scan(v, [...pathArr, k]);
            });
        }

        scan(currentData, []);

        if (graphSearchHits.length === 0) {
            graphSearchMeta.textContent = "0 matches found";
            return;
        }

        graphSearchMeta.textContent = `${graphSearchHits.length}${graphSearchHits.length >= MAX_RESULTS ? "+" : ""} matches — click to view`;

        graphSearchHits.forEach((hit, idx) => {
            const item = document.createElement("button");
            item.className = "search-result-item";
            const displayPath = ["root", ...hit.parentPath].join(".");
            item.innerHTML = `
        <div class="sr-path">${escapeHtml(displayPath)}</div>
        <div class="sr-kv">
          <span class="sr-key">${escapeHtml(hit.key)}</span>:
          <span class="sr-val">${escapeHtml(hit.value.length > 60 ? hit.value.slice(0, 60) + "…" : hit.value)}</span>
        </div>
      `;
            item.addEventListener("click", () => {
                activeSearchHitIdx = idx;
                graphSearchResults
                    .querySelectorAll(".search-result-item")
                    .forEach((el) => el.classList.remove("active"));
                item.classList.add("active");
                currentGraphPath = [...hit.targetPath];
                renderGraph(hit.key);
            });
            graphSearchResults.appendChild(item);
        });
    }

    graphSearchInput.addEventListener("input", (e) => {
        graphSearchQuery = e.target.value;
        runGraphSearch();
    });

    btnGraphRegex.addEventListener("click", () => {
        useRegex = !useRegex;
        btnGraphRegex.classList.toggle("active", useRegex);
        runGraphSearch();
    });

    // --- 3-Column Drill-Down Graph ---
    function renderGraph(highlightKey = null) {
        const breadcrumbsEl = document.getElementById("graph-breadcrumbs");
        const nodesContainer = document.getElementById("graph-nodes");
        breadcrumbsEl.innerHTML = "";
        nodesContainer.innerHTML = "";

        if (!currentData) return;

        const rootCrumb = document.createElement("button");
        rootCrumb.className = "crumb";
        rootCrumb.textContent = "root";
        rootCrumb.onclick = () => {
            currentGraphPath = [];
            renderGraph();
        };
        breadcrumbsEl.appendChild(rootCrumb);

        currentGraphPath.forEach((segment, idx) => {
            const sep = document.createElement("span");
            sep.className = "crumb-sep";
            sep.textContent = "/";
            breadcrumbsEl.appendChild(sep);

            const btn = document.createElement("button");
            btn.className = "crumb";
            btn.textContent = segment;
            btn.onclick = () => {
                currentGraphPath = currentGraphPath.slice(0, idx + 1);
                renderGraph();
            };
            breadcrumbsEl.appendChild(btn);
        });

        const focusedData = getValueAtPath(currentData, currentGraphPath);
        const col1 = document.createElement("div");
        const col2 = document.createElement("div");
        const col3 = document.createElement("div");
        col1.className = col2.className = col3.className = "graph-col";

        const focusId = "graph-focus-card";
        const focusLabel = currentGraphPath.length
            ? currentGraphPath[currentGraphPath.length - 1]
            : "root";

        const focusCard = createGraphCard(
            focusId,
            focusLabel,
            focusedData,
            null,
            true,
            highlightKey,
            (key) => {
                currentGraphPath.push(key);
                renderGraph();
            }
        );
        col1.appendChild(focusCard);

        let hasCol2 = false;
        let hasCol3 = false;

        if (focusedData !== null && typeof focusedData === "object") {
            const childEntries = Object.entries(focusedData).filter(
                ([, v]) => v !== null && typeof v === "object"
            );
            const MAX_COL2 = 12;
            const MAX_COL3 = 18;
            let col3Count = 0;

            childEntries.slice(0, MAX_COL2).forEach(([k, v]) => {
                hasCol2 = true;
                const cid = `graph-c2-${Math.random().toString(36).slice(2, 8)}`;
                const card2 = createGraphCard(
                    cid,
                    k,
                    v,
                    focusId,
                    false,
                    null,
                    (subKey) => {
                        currentGraphPath =
                            subKey !== undefined && subKey !== k
                                ? [...currentGraphPath, k, subKey]
                                : [...currentGraphPath, k];
                        renderGraph();
                    }
                );
                col2.appendChild(card2);

                const grandEntries = Object.entries(v).filter(
                    ([, gv]) => gv !== null && typeof gv === "object"
                );
                grandEntries.slice(0, 3).forEach(([gk, gv]) => {
                    if (col3Count >= MAX_COL3) return;
                    hasCol3 = true;
                    col3Count++;
                    const gid = `graph-c3-${Math.random().toString(36).slice(2, 8)}`;
                    const card3 = createGraphCard(
                        gid,
                        `${k}.${gk}`,
                        gv,
                        cid,
                        false,
                        null,
                        (ggk) => {
                            currentGraphPath =
                                ggk !== undefined && ggk !== `${k}.${gk}`
                                    ? [...currentGraphPath, k, gk, ggk]
                                    : [...currentGraphPath, k, gk];
                            renderGraph();
                        }
                    );
                    col3.appendChild(card3);
                });
            });

            if (childEntries.length > MAX_COL2) {
                const more = document.createElement("div");
                more.className = "graph-card more-card";
                more.innerHTML = `<div class="card-body" style="padding:12px;">+${childEntries.length - MAX_COL2} more nested objects. Click a link on the Focus card or use the search sidebar to jump directly.</div>`;
                col2.appendChild(more);
            }
        }

        nodesContainer.appendChild(col1);
        if (hasCol2) nodesContainer.appendChild(col2);
        if (hasCol3) nodesContainer.appendChild(col3);

        requestAnimationFrame(drawGraphEdges);
    }

    function createGraphCard(
        id,
        label,
        val,
        parentId,
        isFocus,
        highlightKey,
        onDrill
    ) {
        const card = document.createElement("div");
        card.className = `graph-card ${isFocus ? "focus-card" : "child-card"}`;
        card.id = id;
        if (parentId) card.dataset.parent = parentId;

        const isObj = val !== null && typeof val === "object";
        const isArray = Array.isArray(val);
        const badge = isArray
            ? `ARRAY (${val.length})`
            : isObj
              ? `OBJECT (${Object.keys(val).length})`
              : typeof val;

        const header = document.createElement("div");
        header.className = "card-header";
        header.innerHTML = `<span class="card-title">${escapeHtml(label)}</span><span class="card-badge">${badge}</span>`;
        if (!isFocus) {
            header.style.cursor = "pointer";
            header.title = "Click to focus this object";
            header.addEventListener("click", () => onDrill(label));
        }
        card.appendChild(header);

        const body = document.createElement("div");
        body.className = "card-body";

        if (!isObj) {
            body.innerHTML = `<div class="card-row"><span class="row-val">${escapeHtml(String(val))}</span></div>`;
        } else {
            Object.entries(val).forEach(([k, v]) => {
                const row = document.createElement("div");
                const isHit = highlightKey !== null && k === highlightKey;
                if (v !== null && typeof v === "object") {
                    row.className = `card-row ref clickable-row ${isHit ? "search-hit-active" : ""}`;
                    const labelVal = Array.isArray(v)
                        ? `Array(${v.length})`
                        : "Object";
                    row.innerHTML = `<span class="row-key">${escapeHtml(k)}</span><span class="row-ref">${labelVal} →</span>`;
                    row.addEventListener("click", () => onDrill(k));
                } else {
                    row.className = `card-row ${isHit ? "search-hit-active" : ""}`;
                    row.innerHTML = `<span class="row-key">${escapeHtml(k)}</span><span class="row-val">${escapeHtml(String(v))}</span>`;
                }
                body.appendChild(row);
            });
        }

        card.appendChild(body);
        return card;
    }

    function drawGraphEdges() {
        const svg = document.getElementById("graph-edges");
        const canvas = document.getElementById("graph-canvas");
        const canvasRect = canvas.getBoundingClientRect();
        svg.innerHTML = "";

        let maxRight = 0,
            maxBottom = 0;
        document.querySelectorAll(".graph-card").forEach((c) => {
            const r = c.getBoundingClientRect();
            maxRight = Math.max(maxRight, r.right - canvasRect.left + 40);
            maxBottom = Math.max(maxBottom, r.bottom - canvasRect.top + 40);
        });
        svg.setAttribute("width", maxRight);
        svg.setAttribute("height", maxBottom);

        document
            .querySelectorAll(".graph-card[data-parent]")
            .forEach((child) => {
                const parent = document.getElementById(child.dataset.parent);
                if (!parent) return;
                const pRect = parent.getBoundingClientRect();
                const cRect = child.getBoundingClientRect();

                const x1 = pRect.right - canvasRect.left;
                const y1 = pRect.top - canvasRect.top + pRect.height / 2;
                const x2 = cRect.left - canvasRect.left;
                const y2 = cRect.top - canvasRect.top + cRect.height / 2;
                const midX = (x1 + x2) / 2;

                const path = document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "path"
                );
                path.setAttribute(
                    "d",
                    `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`
                );
                path.setAttribute("stroke", "#3b4a59");
                path.setAttribute("stroke-width", "1.75");
                path.setAttribute("fill", "none");
                svg.appendChild(path);
            });
    }

    window.addEventListener("resize", () => {
        if (
            document.getElementById("view-graph").classList.contains("active")
        ) {
            drawGraphEdges();
        }
    });

    // --- Full-Width Table + Always-Open Pattern Report ---
    function findObjectArrays(obj, path = "root", found = []) {
        if (
            Array.isArray(obj) &&
            obj.length > 0 &&
            typeof obj[0] === "object" &&
            obj[0] !== null
        ) {
            found.push({ path, data: obj });
        } else if (obj !== null && typeof obj === "object") {
            Object.entries(obj).forEach(([k, v]) =>
                findObjectArrays(v, `${path}.${k}`, found)
            );
        }
        return found;
    }

    function renderPatternsAndTable(data) {
        const selector = document.getElementById("array-selector");
        const tableContainer = document.getElementById("table-container");
        const reportContainer = document.getElementById("patterns-report");
        selector.innerHTML = "";

        const arrays = findObjectArrays(data);
        if (arrays.length === 0) {
            tableContainer.innerHTML =
                '<p class="muted">No arrays of objects found to tabulate.</p>';
            renderFieldAnalysis(
                Array.isArray(data) ? data : [data],
                reportContainer
            );
            return;
        }

        arrays.forEach((arr, idx) => {
            selector.add(
                new Option(`${arr.path} (${arr.data.length} items)`, idx)
            );
        });

        const loadCollection = (idx) => {
            activeTableRows = arrays[idx].data;
            activeTableKeys = Array.from(
                new Set(
                    activeTableRows.flatMap((item) =>
                        item && typeof item === "object"
                            ? Object.keys(item)
                            : []
                    )
                )
            );
            tableSort = { key: null, dir: "asc" };
            tableFilters = {};
            renderInteractiveTable();
            renderFieldAnalysis(activeTableRows, reportContainer);
        };

        selector.onchange = (e) => loadCollection(e.target.value);
        loadCollection(0);
    }

    function renderInteractiveTable() {
        const container = document.getElementById("table-container");

        let rows = activeTableRows.filter((row) => {
            return activeTableKeys.every((k) => {
                const filterVal = (tableFilters[k] || "").trim().toLowerCase();
                if (!filterVal) return true;
                const cellVal = row?.[k];
                const strVal = (
                    cellVal !== null && typeof cellVal === "object"
                        ? JSON.stringify(cellVal)
                        : String(cellVal ?? "")
                ).toLowerCase();
                return strVal.includes(filterVal);
            });
        });

        if (tableSort.key) {
            const k = tableSort.key;
            const mult = tableSort.dir === "asc" ? 1 : -1;
            rows = [...rows].sort((a, b) => {
                const va = a?.[k];
                const vb = b?.[k];
                if (typeof va === "number" && typeof vb === "number")
                    return (va - vb) * mult;
                return String(va ?? "").localeCompare(String(vb ?? "")) * mult;
            });
        }

        let html = `<div class="table-meta">Showing ${rows.length} of ${activeTableRows.length} rows</div>`;
        html += `<table class="data-table"><thead><tr>`;
        activeTableKeys.forEach((k) => {
            const indicator =
                tableSort.key === k
                    ? tableSort.dir === "asc"
                        ? " ▲"
                        : " ▼"
                    : "";
            html += `<th class="sortable-th" data-key="${escapeHtml(k)}">${escapeHtml(k)}${indicator}</th>`;
        });
        html += `</tr><tr class="filter-row">`;
        activeTableKeys.forEach((k) => {
            html += `<th><input type="text" class="col-filter" data-key="${escapeHtml(k)}" value="${escapeHtml(tableFilters[k] || "")}" placeholder="Filter..." /></th>`;
        });
        html += `</tr></thead><tbody>`;

        rows.slice(0, 200).forEach((row) => {
            html +=
                "<tr>" +
                activeTableKeys
                    .map((k) => {
                        const val = row?.[k];
                        const display =
                            val !== null && typeof val === "object"
                                ? JSON.stringify(val)
                                : String(val ?? "");
                        return `<td>${escapeHtml(display)}</td>`;
                    })
                    .join("") +
                "</tr>";
        });
        html += `</tbody></table>`;
        container.innerHTML = html;

        container.querySelectorAll(".sortable-th").forEach((th) => {
            th.addEventListener("click", () => {
                const k = th.dataset.key;
                tableSort =
                    tableSort.key === k
                        ? {
                              key: k,
                              dir: tableSort.dir === "asc" ? "desc" : "asc"
                          }
                        : { key: k, dir: "asc" };
                renderInteractiveTable();
            });
        });

        container.querySelectorAll(".col-filter").forEach((input) => {
            input.addEventListener("input", (e) => {
                tableFilters[input.dataset.key] = e.target.value;
                const caretPos = e.target.selectionStart;
                const activeKey = input.dataset.key;
                renderInteractiveTable();
                const refocused = container.querySelector(
                    `.col-filter[data-key="${CSS.escape(activeKey)}"]`
                );
                if (refocused) {
                    refocused.focus();
                    refocused.setSelectionRange(caretPos, caretPos);
                }
            });
        });
    }

    function renderFieldAnalysis(items, container) {
        const keys = Array.from(
            new Set(
                items.flatMap((item) =>
                    item && typeof item === "object" ? Object.keys(item) : []
                )
            )
        );
        let html = "";

        keys.forEach((key) => {
            const values = items.map((i) => i?.[key]);
            const types = new Set(
                values.map((v) =>
                    v === null
                        ? "null"
                        : v === undefined
                          ? "missing"
                          : Array.isArray(v)
                            ? "array"
                            : typeof v
                )
            );
            const nonNull = values.filter((v) => v !== null && v !== undefined);
            const nullRate = Math.round(
                ((values.length - nonNull.length) / values.length) * 100
            );

            const freq = new Map();
            nonNull.forEach((v) => {
                const s = typeof v === "object" ? JSON.stringify(v) : String(v);
                freq.set(s, (freq.get(s) || 0) + 1);
            });
            const distinctSorted = [...freq.entries()].sort(
                (a, b) => b[1] - a[1]
            );

            const strings = nonNull.filter((v) => typeof v === "string");
            let textHtml = "";
            if (strings.length > 0) {
                const lengths = strings.map((s) => s.length);
                const minLen = Math.min(...lengths);
                const maxLen = Math.max(...lengths);
                const avgLen = (
                    lengths.reduce((a, b) => a + b, 0) / lengths.length
                ).toFixed(1);
                const emptyCount = strings.filter(
                    (s) => s.trim() === ""
                ).length;
                const wsWarn = strings.filter((s) => s !== s.trim()).length;
                textHtml = `<div class="detail-section"><strong>Text:</strong> Len ${minLen} / avg ${avgLen} / max ${maxLen} • Empty: ${emptyCount} • Whitespace issues: ${wsWarn}</div>`;
            }

            const nums = nonNull.filter((v) => typeof v === "number");
            let numHtml = "";
            if (nums.length > 0) {
                const min = Math.min(...nums);
                const max = Math.max(...nums);
                const avg = (
                    nums.reduce((a, b) => a + b, 0) / nums.length
                ).toFixed(2);
                numHtml = `<div class="detail-section"><strong>Numeric:</strong> Min ${min} / Avg ${avg} / Max ${max}</div>`;
            }

            const anomaly =
                types.size > 1
                    ? `<span class="badge warn">Mixed types</span>`
                    : "";
            const distinctPills = distinctSorted
                .slice(0, 25)
                .map(
                    ([val, count]) =>
                        `<span class="distinct-pill" title="${escapeHtml(val)}">${escapeHtml(val.length > 26 ? val.slice(0, 26) + "…" : val)} <em>(${count})</em></span>`
                )
                .join("");
            const moreDistinct =
                distinctSorted.length > 25
                    ? `<span class="muted small">+${distinctSorted.length - 25} more</span>`
                    : "";

            html += `
        <div class="pattern-row">
          <div class="pattern-summary">
            <span class="pattern-key">${escapeHtml(key)}</span>
            <span class="pattern-meta">${distinctSorted.length} distinct • ${nullRate}% null ${anomaly}</span>
          </div>
          <div class="pattern-details">
            <div class="detail-section"><strong>Types:</strong> ${[...types].join(", ")}</div>
            ${numHtml}
            ${textHtml}
            <div class="detail-section">
              <strong>Distinct Values:</strong>
              <div class="distinct-list">${distinctPills}${moreDistinct}</div>
            </div>
          </div>
        </div>`;
        });

        container.innerHTML =
            html || '<p class="muted">No fields to analyze.</p>';
    }

    // --- VS Code-Style Split Diff ---
    function populateDiffObjects(data) {
        indexedObjects = [];
        const selA = document.getElementById("diff-obj-a");
        const selB = document.getElementById("diff-obj-b");
        selA.innerHTML = "";
        selB.innerHTML = "";

        function collect(val, path) {
            if (
                val !== null &&
                typeof val === "object" &&
                !Array.isArray(val)
            ) {
                indexedObjects.push({ path, val });
            }
            if (
                val !== null &&
                typeof val === "object" &&
                indexedObjects.length < 300
            ) {
                Object.entries(val).forEach(([k, v]) =>
                    collect(v, `${path}.${k}`)
                );
            }
        }

        collect(data, "root");
        indexedObjects.forEach((item, idx) => {
            selA.add(new Option(item.path, idx));
            selB.add(new Option(item.path, idx));
        });
        if (indexedObjects.length > 1) selB.selectedIndex = 1;
    }

    document.getElementById("diff-mode").addEventListener("change", (e) => {
        const isInternal = e.target.value === "internal";
        document
            .getElementById("diff-internal-pickers")
            .classList.toggle("hidden", !isInternal);
        document
            .getElementById("diff-external-panel")
            .classList.toggle("hidden", isInternal);
    });

    function buildAlignedDiffLines(a, b) {
        const linesA = JSON.stringify(a, null, 2).split("\n");
        const linesB = JSON.stringify(b, null, 2).split("\n");
        const maxLen = Math.max(linesA.length, linesB.length);
        const aligned = [];
        let added = 0,
            removed = 0,
            changed = 0;

        for (let i = 0; i < maxLen; i++) {
            const la = linesA[i];
            const lb = linesB[i];
            if (la === lb) {
                aligned.push({
                    num: i + 1,
                    left: la ?? "",
                    right: lb ?? "",
                    type: "same"
                });
            } else if (la === undefined) {
                added++;
                aligned.push({
                    num: i + 1,
                    left: "",
                    right: lb,
                    type: "added"
                });
            } else if (lb === undefined) {
                removed++;
                aligned.push({
                    num: i + 1,
                    left: la,
                    right: "",
                    type: "removed"
                });
            } else {
                changed++;
                aligned.push({
                    num: i + 1,
                    left: la,
                    right: lb,
                    type: "changed"
                });
            }
        }
        return { aligned, added, removed, changed };
    }

    document.getElementById("btn-run-diff").addEventListener("click", () => {
        const out = document.getElementById("diff-output");
        const summary = document.getElementById("diff-summary");
        const mode = document.getElementById("diff-mode").value;

        if (currentData === null) {
            out.innerHTML = '<div class="json-error">Load JSON first.</div>';
            return;
        }

        try {
            let objA = currentData;
            let objB = null;
            let labelA = "Baseline";
            let labelB = "JSON B";

            if (mode === "internal") {
                const idxA = document.getElementById("diff-obj-a").value;
                const idxB = document.getElementById("diff-obj-b").value;
                objA = indexedObjects[idxA]?.val;
                objB = indexedObjects[idxB]?.val;
                labelA = indexedObjects[idxA]?.path || "Object A";
                labelB = indexedObjects[idxB]?.path || "Object B";
            } else {
                objB = JSON.parse(
                    document.getElementById("diff-target-input").value
                );
            }

            const { aligned, added, removed, changed } = buildAlignedDiffLines(
                objA,
                objB
            );
            summary.classList.remove("hidden");
            summary.innerHTML = `
        <span class="diff-stat-same">${aligned.length - added - removed - changed} unchanged</span>
        <span class="diff-stat-changed">~ ${changed} modified lines</span>
        <span class="diff-stat-added">+ ${added} added lines</span>
        <span class="diff-stat-removed">- ${removed} removed lines</span>
      `;

            let html = `
        <div class="split-diff-header">
          <div>${escapeHtml(labelA)}</div>
          <div>${escapeHtml(labelB)}</div>
        </div>
        <div class="split-diff-body">`;

            aligned.forEach((row) => {
                const leftCls =
                    row.type === "removed" || row.type === "changed"
                        ? "diff-cell-removed"
                        : "";
                const rightCls =
                    row.type === "added" || row.type === "changed"
                        ? "diff-cell-added"
                        : "";
                html += `
          <div class="split-diff-row">
            <div class="diff-pane-cell ${leftCls}">
              <span class="diff-ln">${row.left !== "" ? row.num : ""}</span>
              <span class="diff-code">${escapeHtml(row.left)}</span>
            </div>
            <div class="diff-pane-cell ${rightCls}">
              <span class="diff-ln">${row.right !== "" ? row.num : ""}</span>
              <span class="diff-code">${escapeHtml(row.right)}</span>
            </div>
          </div>`;
            });

            html += `</div>`;
            out.innerHTML = html;
        } catch (err) {
            summary.classList.add("hidden");
            out.innerHTML = `<div class="json-error">Diff error: ${err.message}</div>`;
        }
    });

    // --- Controls ---
    document
        .getElementById("btn-toggle-input")
        .addEventListener("click", () => {
            inputPanel.classList.toggle("hidden");
        });

    document.getElementById("btn-visualize").addEventListener("click", () => {
        banner.classList.add("hidden");
        loadJson(inputEl.value, "");
        inputPanel.classList.add("hidden");
    });

    document.getElementById("btn-clear").addEventListener("click", () => {
        currentData = null;
        inputEl.value = "";
        graphSearchInput.value = "";
        graphSearchResults.innerHTML = "";
        graphSearchMeta.textContent = "Type to search all objects";
        statsBar.classList.add("hidden");
        document.getElementById("graph-nodes").innerHTML = "";
        document.getElementById("graph-edges").innerHTML = "";
        document.getElementById("graph-breadcrumbs").innerHTML = "";
        document.getElementById("table-container").innerHTML = "";
        document.getElementById("patterns-report").innerHTML = "";
        document.getElementById("diff-output").innerHTML = "";
        document.getElementById("diff-summary").classList.add("hidden");
        inputPanel.classList.remove("hidden");
    });

    // --- Initial Load ---
    const { lastResult } = await chrome.storage.local.get("lastResult");
    if (lastResult) {
        if (lastResult.status === "ok") {
            loadJson(lastResult.json, lastResult.sourceUrl || "");
        } else {
            showBanner(lastResult.message, lastResult.status);
            inputPanel.classList.remove("hidden");
        }
        await chrome.storage.local.remove("lastResult");
    } else {
        inputPanel.classList.remove("hidden");
    }
});
