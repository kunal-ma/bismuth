<h1 align="center">Bismuth</h1>

<p align="center">
A Chrome extension that allows you to visualize, analyze, and compare JSON data directly in your browser. Simply click on the extension icon to explore JSON through interactive graphs and tables, pattern analysis, and side-by-side comparisons.
</p>

## Getting Started

1. Clone the repository or download the zip file from [this link](https://github.com/kunal-ma/bismuth/archive/refs/heads/main.zip) and extract its contents.

    ```sh
    git clone https://github.com/kunal-ma/bismuth.git
    ```

2. Open Chrome/Edge and navigate to `chrome://extensions`.

3. Toggle **Developer mode** in the top right corner (bottom left for Edge).

4. Click on "**Load unpacked**" and select the extracted folder from the previous step.

5. For quick access, open the extensions menu and pin Bismuth to your toolbar.

6. Click the **Bismuth** icon while on a page containing raw JSON to automatically load and analyze its contents. Alternatively, open the extension from any page, paste your JSON manually, and click **Load & Analyze**.

7. Explore your JSON using the three available views:

    - **Graph:** Navigate nested objects and arrays through an interactive graph with breadcrumb navigation and search, including regular expressions and `key:value` queries.
    - **Table & Patterns:** Explore collections in sortable and filterable tables, analyze field statistics, and identify anomalies such as mixed data types, missing values, and whitespace issues.
    - **Comparison:** Compare two objects within the loaded JSON or against another JSON document using a side-by-side diff that highlights added, removed, and modified lines.

## Acknowledgements

Distributed under the GNU Affero General Public License v3.0. See <a href="https://github.com/kunal-ma/bismuth/blob/main/LICENSE">`LICENSE`</a> for more information.
