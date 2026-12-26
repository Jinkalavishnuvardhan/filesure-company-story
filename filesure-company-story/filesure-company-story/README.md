# FileSure – Company Story Dashboard

A responsive, static financial storytelling dashboard built from the supplied fictional filing dataset for **Tarangini Packaging Private Limited**.

> **Important:** The company and every figure in this sample dataset are fictional. This dashboard is an educational demonstration, not a verified company report or legal/financial opinion.

## Features

- Company profile and filing snapshot
- Revenue and profit charts in INR lakhs
- Financial-year comparison, including visible missing years
- Chronological filing timeline with type filter
- Data-quality findings with severity, detection and handling notes
- Filing explorer with search, filters, sorting and original-record detail view
- Responsive layout for desktop, tablet and mobile
- Loading, empty-data and invalid-data error handling

## Technology

- HTML5, CSS3 and vanilla JavaScript
- Chart.js 4 (CDN)
- Google Fonts (optional network dependency)
- No backend, build step, database or login

## Folder structure

```text
filesure-company-story/
├── index.html
├── style.css
├── script.js
├── filings.json
├── assets/
│   ├── favicon.svg
│   └── logo.svg
├── ai-chats/
│   └── README.md
├── screenshots/
│   └── README.md
├── README.md
└── .gitignore
```

## Run locally

Do not open `index.html` directly using a `file://` URL: browsers commonly block `fetch()` for local JSON files.

**Using VS Code (recommended):**
1. Open this folder in VS Code.
2. Install the **Live Server** extension if it is not already installed.
3. Right-click `index.html`.
4. Choose **Open with Live Server**.
5. The dashboard should open in your browser.

Alternative: if Python is installed, open a terminal in this folder and run:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Dataset source and integrity

The project uses `filings.json` as the single source of truth. The source dataset was supplied with the assignment prompt and contains fictional data. The original filing values, IDs and date strings are preserved in that JSON. The application does not rewrite the file.

## Calculation methodology

All accounts are normalized to INR lakhs:

- Rupees → lakhs: divide by 100,000
- Lakhs → lakhs: multiply by 1
- Crores → lakhs: multiply by 100

Metrics:

- Revenue growth = `(current revenue - previous revenue) / previous revenue × 100`
- Profit margin = `profit / revenue × 100`

Calculations return N/A when the required values are missing or the denominator is zero. A missing financial year is displayed as a gap, never as zero.

For a financial year with multiple accounts records, a filing explicitly marked `Revised` is selected for the headline view. Other records remain available in the filing explorer. Duplicate filing IDs are flagged. The source rows are not removed from the explorer.

## Data-quality observations encoded in the dashboard

- Duplicate filing ID `S1081` (two date representations for the same accounts values)
- Revised FY 2021–22 accounts (`S1171`) selected as the main view; original filing remains in the source records
- Missing accounts year FY 2020–21
- Mixed units (rupees, lakhs and crores)
- Unusually large reported revenue movement from FY 2022–23 to FY 2023–24; flagged for investigation, not corrected
- ISO and DD/MM/YYYY date parsing
- Loan repayment filing date precedes loan registration filing date; flagged for verification

These are observations from the supplied dataset, not proof of misconduct or proof that any particular figure is wrong.

## Testing checklist

- [ ] Open using Live Server or a local HTTP server
- [ ] Confirm all 19 source filing rows appear in Filing Explorer
- [ ] Confirm both `S1081` records remain visible
- [ ] Confirm revenue and profit values normalize to INR lakhs
- [ ] Confirm revised FY 2021–22 filing is selected for the financial summary
- [ ] Confirm FY 2020–21 is shown as missing, not zero
- [ ] Confirm negative profit is displayed for FY 2016–17 and FY 2019–20
- [ ] Confirm FY 2023–24 revenue movement is flagged
- [ ] Confirm both date formats sort chronologically
- [ ] Confirm loan chronology is flagged
- [ ] Test filing search, year/type filters, sorting and clear filters
- [ ] Open and close filing detail dialog
- [ ] Test at 1440px, 1024px, 768px, 375px and 320px widths
- [ ] Test empty `filings` array and invalid JSON in a temporary copy
- [ ] Check browser console and network panel for errors
- [ ] Verify the deployed website loads JSON and charts without login

## Deploy to Netlify

1. Create a public GitHub repository named `filesure-company-story`.
2. Push this complete folder to the repository.
3. Sign in to Netlify and choose **Add new site → Import an existing project**.
4. Connect GitHub and select `filesure-company-story`.
5. Leave **Build command** blank.
6. Set **Publish directory** to `.` (the project root).
7. Deploy the site.
8. Open the public URL and verify the JSON, charts, navigation and mobile layout.

No environment variables or secret keys are required.

## GitHub commands

Run these commands from the project folder (replace the URL with your own GitHub repository URL):

```bash
git init
git add .
git commit -m "Build FileSure company story dashboard"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/filesure-company-story.git
git push -u origin main
```

## Submission placeholders

- Live website: `[add your Netlify URL]`
- GitHub repository: `[add your public GitHub URL]`
- AI conversation exports: add your actual, unedited exports under `ai-chats/`
- AI chat share links: `[add your actual share links]`
- Walkthrough video: `[add your video link]`

## Five-minute walkthrough topics

1. Explain the problem the dashboard solves.
2. Show the company snapshot and financial charts.
3. Explain unit normalization and one financial calculation.
4. Show the filing timeline and explorer.
5. Explain duplicate, revised, missing-year and chronology findings.
6. Demonstrate mobile responsiveness.
7. Describe what you tested and what you learned.
8. Point out one real AI-generated mistake you found and corrected, if applicable.

## Limitations and future improvements

- The sample is fictional and is not cross-checked against MCA or other external records.
- The dashboard relies on CDN-hosted Chart.js and Google Fonts; charts and fonts may not load offline.
- The current revised-filing rule recognizes a `note` or `status` value containing “Revised”. More complex revision chains would need explicit version metadata.
- A production system could add automated tests, downloadable reports, accessibility audits and source-document links when authoritative source files are available.
