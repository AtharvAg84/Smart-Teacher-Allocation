# DPS Ranipur
## Smart Timetable & Substitute Management System

A light-themed, browser-based timetable and substitute management app for DPS Ranipur. It reads the school timetable from Excel and manages teacher absences, substitute allocations, and finalized class timetables.

> **Static website:** built with HTML, CSS, and vanilla JavaScript. Excel import and export use SheetJS in the browser. There is no application backend or server-side data processing.

## Contents

- [Features](#features)
- [Project structure](#project-structure)
- [Run locally](#run-locally)
- [Deploy to GitHub Pages](#deploy-to-github-pages)
- [Using the application](#using-the-application)
- [Workbook and data](#workbook-and-data)
- [Browser storage and privacy](#browser-storage-and-privacy)
- [Known limitations](#known-limitations)

## Features

- **Excel timetable import:** load the bundled workbook or preview and validate a replacement workbook before importing it.
- **Teacher absence management:** select absent teachers and review their occupied periods.
- **Substitute allocation:** view each absent teacher's P1–P8 timetable, see eligible substitutes for a specific period, and assign, change, remove, or undo allocations.
- **Finalized Report:** review a printable arrangement sheet after every occupied absence period is allocated, with PDF, PNG, Excel, and WhatsApp exports.
- **Allocation safeguards:** candidates are checked against availability, absence status, daily teaching limits, consecutive-period limits, and current assignments.
- **Finalized class timetables:** review daily or weekly schedules for Classes IX–XII and manage class finalization.
- **Excel export:** download class timetables and a selected-date substitution summary.
- **Light, color-coded interface:** page and allocation statuses use distinct, readable colors.

## Project structure

```text
.
├── index.html                 # App entry point
├── README.md
├── css/
│   └── style.css              # Light theme and responsive layout
├── js/
│   ├── engine.js              # Workbook parsing and allocation rules
│   └── script.js              # UI, import/export, and browser storage
└── data/
    └── Time_Table_SW.xlsx     # Bundled default timetable
```

## Run locally

Serve the project root using any static HTTP server. For example:

```bash
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in a browser. The server only serves static files; the application runs in the browser.

Opening `index.html` directly from disk may prevent the browser from fetching the default workbook. Use a local static server or choose **Import timetable** to select an Excel file manually.

## Deploy to GitHub Pages

1. Push the project folders and files to the repository.
2. In GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select the `main` branch and the repository root (`/`), then save.
5. Wait for deployment and open the published URL.

The app uses relative paths and is structured for static hosting. SheetJS is loaded from a CDN, so Excel import and export require an internet connection. This workspace has not been deployed to GitHub Pages.

## Using the application

1. **Choose a working date.** Timetable days are Monday through Friday.
2. **Mark absences.** Search or filter teachers grouped by subject, then select one or more absent teachers.
3. **Proceed to substitution.** Select **PROCEED TO SUBSTITUTION** to open the selected date's affected periods and allocate eligible substitutes.
4. **Review the Finalized Report.** Once every occupied period is allocated, open **FINALIZED REPORT** to review the arrangement sheet and copy or download the shareable output.
5. **Review class timetables.** Inspect daily or weekly views and finalize classes when ready.
6. **Export when needed.** Download finalized timetables and the selected-date substitution summary.

The navigation sidebar can be collapsed with the menu button and reopened from the top bar. Its desktop collapsed preference is saved in this browser.

The allocation settings default to a maximum of **5 occupied periods per day** and **2 consecutive occupied periods**. Same-subject preference affects recommendation ranking but does not exclude other eligible teachers.

## Workbook and data

The bundled workbook is `data/Time_Table_SW.xlsx`. It contains the **Table 1** worksheet, titled **TEACHERS TIME TABLE SENIOR WING JULY 2026**. The importer reads teacher initials, subjects, class-teacher assignments, and weekday period allocations from the workbook. It validates ambiguous or malformed entries for review rather than guessing missing information.

Use the top **Import timetable** button or **Settings → Import / replace timetable** to load an `.xlsx` or `.xls` file. Review the parsed teachers and validation warnings before confirming a replacement. Replacing the timetable clears saved absences and allocations.

The exported workbook includes:

| Worksheet | Contents |
| --- | --- |
| Class IX | Class IX schedules |
| Class X | Class X schedules |
| Class XI | Class XI schedules |
| Class XII | Class XII schedules |
| Substitution Summary | Date, day, absent teacher, subject, class, period, substitute, and allocation status |

Substituted and pending periods include explicit status text as well as color markers, so the information remains readable without color. The bundled SheetJS Community Edition does not write Excel cell-fill styles.

## Browser storage and privacy

Imported timetable data, settings, absences, allocations, assignment history, and finalization records are saved in this browser's `localStorage`. They are specific to the browser and site origin and do not sync between computers.

- **Reset [date] allocations** clears absences, allocations, history, and finalization records for the selected date. It preserves the imported timetable and settings.
- **Clear all saved data** removes the timetable, settings, and all date-specific records after confirmation.
- Use the Excel export as a selected-date backup.

## Known limitations

- Browser storage does not sync between browsers or devices.
- Some workbook entries, including ambiguous bare `XI` class labels and suspicious subject/zero-period rows, are flagged for administrator review and are not corrected automatically.
- GitHub Pages deployment must be enabled by an administrator with access to the repository.
