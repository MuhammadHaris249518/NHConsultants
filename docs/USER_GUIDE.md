# NHEC User Guide

## Open the system

Open `http://localhost:4780` in Chrome or Edge. The service starts automatically after Windows starts.

## First login

The first person must create the initial administrator account using the first-run setup screen. Use a strong password of at least 12 characters. No default account is included.

## Students

- Use **Students** to create Bachelor/Diploma or Master/PhD profiles.
- Required fields are marked in the form.
- CNIC and passport values are masked until **Reveal** is selected.
- Save creates an audit entry and updates the profile mirror.
- Soft delete does not permanently remove the record.

## Documents

- Upload files in the selected student's document panel.
- Tag a document by its document type.
- If a replacement is uploaded, the earlier file remains as a version.
- Files copied directly into `D:\NHEC_Data\students` are detected by the folder watcher.
- Use **Refresh documents** if a file was copied while the app was unavailable.

## Applications

- Use **Applications** to add each university and program.
- Add status updates and attach PNG, JPEG, or WebP screenshots.
- Rejected status updates require a reason.

## Excel import

- Download the template for the selected level.
- Fill recognized English or registry header names.
- Preview first; red/error rows prevent the batch from committing.
- Review duplicate matches before confirming.

## Messages

- Select a student and language in **Messages**.
- Review the generated text and completeness score.
- Use **Copy and log** to copy the text. The app does not send WhatsApp messages.

## Export

- Export all or selected students from **Export / Backup**.
- Use **Include internal documents** only when staff permission is confirmed.
- Internal items are excluded by default.

## Backup

- The app creates an app-start backup and a backup on the first write of each day.
- **Backup now** creates an additional backup in `D:\NHEC_Backup`.
