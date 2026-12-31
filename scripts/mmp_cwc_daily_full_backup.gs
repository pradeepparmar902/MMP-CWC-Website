/**
 * MMP-CWC DAILY FULL DATABASE BACKUP (Matrimony + Event Registrations + Entire App)
 * ----------------------------------------------------------------------------------
 * What it backs up automatically every day:
 *   1. Matrimony_Backup_YYYY-MM-DD.json (directly re-importable in Matrimony Admin -> Upload JSON)
 *   2. Event_Registrations_Backup_YYYY-MM-DD.json (ALL Event & Education Registrations, full pagination)
 *   3. Event_Registrations_Backup_YYYY-MM-DD.csv (Excel-ready spreadsheet of ALL Event Registrations)
 *   4. MMP_CWC_Full_Database_Backup_YYYY-MM-DD.zip (EVERY JSON in Google Drive Database_Collections
 *      + ALL Hostinger MySQL collections: registrations, donations, volunteers, contacts, site config)
 *
 * Also saves the full daily ZIP inside Google Drive -> Website_Databse_storage / Daily_Backups
 * and automatically keeps the last 30 days of backups.
 *
 * ONE-TIME SETUP (1 Minute):
 *   1. In your existing Apps Script project ("MMP-CWC Website data storage"),
 *      open "DailyBackup.gs" (or click "+" next to Files -> Script -> name it "DailyBackup")
 *      -> paste this entire file -> Save (Ctrl+S).
 *   2. Select "runDailyFullBackup" in the top toolbar -> click Run -> verify the email arrives in Gmail!
 *   3. Select "setupDailyBackupTrigger" in the top toolbar -> click Run -> done!
 *      (Automatically runs every night between 11:00 PM and 12:00 AM IST.)
 */

var BACKUP_CONFIG = {
  ROOT_FOLDER_NAME: "Website_Databse_storage",
  ROOT_FOLDER_ID: "", // Optional: auto-found by folder name above
  DB_SUBFOLDER_NAME: "Database_Collections",
  ARCHIVE_SUBFOLDER_NAME: "Daily_Backups",
  HOSTINGER_API_BASE: "https://mmp-cwc.com/api.php",
  RECIPIENT_EMAILS: "cwcmmp@gmail.com", // Comma-separated for multiple emails
  KEEP_DRIVE_DAYS: 30,
  DAILY_HOUR_IST: 23 // 11:00 PM IST
};

function runDailyFullBackup() {
  var now = new Date();
  var dateTag = Utilities.formatDate(now, "Asia/Kolkata", "yyyy-MM-dd");
  var timeLabel = Utilities.formatDate(now, "Asia/Kolkata", "dd/MM/yyyy hh:mm a 'IST'");

  var rootFolder = null;
  if (BACKUP_CONFIG.ROOT_FOLDER_ID) {
    try { rootFolder = DriveApp.getFolderById(BACKUP_CONFIG.ROOT_FOLDER_ID); } catch (e) {}
  }
  if (!rootFolder) {
    var byName = DriveApp.getFoldersByName(BACKUP_CONFIG.ROOT_FOLDER_NAME || "Website_Databse_storage");
    if (byName.hasNext()) rootFolder = byName.next();
  }
  if (!rootFolder) {
    throw new Error("Could not find folder 'Website_Databse_storage' in Google Drive.");
  }
  var dbFolder = _backupGetOrCreateSubfolder(rootFolder, BACKUP_CONFIG.DB_SUBFOLDER_NAME);
  var archiveFolder = _backupGetOrCreateSubfolder(rootFolder, BACKUP_CONFIG.ARCHIVE_SUBFOLDER_NAME);

  var zipBlobs = [];
  var summaryRows = [];
  var matrimonyStandaloneBlob = null;
  var registrationsJsonBlob = null;
  var registrationsCsvBlob = null;
  var includeEventRegistrations = true;

  // ── 1. Collect ALL Google Drive Database_Collections JSON files ──
  var files = dbFolder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    var fName = f.getName();
    if (!/\.json$/i.test(fName)) continue;

    var rawText = f.getBlob().getDataAsString("UTF-8");
    var sizeKb = Math.max(1, Math.round(rawText.length / 1024));
    zipBlobs.push(Utilities.newBlob(rawText, "application/json", "gdrive_" + fName));

    var extraNote = sizeKb + " KB";
    // Extract clean re-importable Matrimony backup JSON
    if (/^matrimony/i.test(fName)) {
      try {
        var parsedMat = _extractMatrimonyPayload(rawText);
        if (parsedMat && parsedMat.settings && parsedMat.settings.dailyFullBackupEnabled === false) {
          Logger.log("⏸️ Daily Full Backup is turned OFF in Admin Settings — skipping tonight's backup.");
          return;
        }
        if (parsedMat && parsedMat.settings && parsedMat.settings.dailyEventRegBackupEnabled === false) {
          includeEventRegistrations = false;
        }
        if (parsedMat && Array.isArray(parsedMat.profiles)) {
          extraNote = parsedMat.profiles.length + " profile(s) • " + sizeKb + " KB";
          var importableMat = {
            exportedAt: now.toISOString(),
            source: "MMP-CWC Daily Auto Backup",
            profiles: parsedMat.profiles,
            matchProposals: parsedMat.matchProposals || [],
            contactRequests: parsedMat.contactRequests || [],
            settings: parsedMat.settings || {},
            masterData: parsedMat.masterData || {},
            masterTables: parsedMat.masterTables || {},
            customFields: parsedMat.customFields || [],
            customSections: parsedMat.customSections || [],
            sectionOrder: parsedMat.sectionOrder || [],
            sectionTitles: parsedMat.sectionTitles || {},
            formFieldOrder: parsedMat.formFieldOrder || {},
            formFieldConfig: parsedMat.formFieldConfig || {}
          };
          matrimonyStandaloneBlob = Utilities.newBlob(
            JSON.stringify(importableMat, null, 2),
            "application/json",
            "Matrimony_Backup_" + dateTag + ".json"
          );
        }
      } catch (e) {}
    }

    summaryRows.push(["Google Drive • " + fName, extraNote]);
  }

  // ── 2. Collect Full Website Config first (also checks Event Registrations Daily Backup toggle) ──
  try {
    var cfgResp = UrlFetchApp.fetch(BACKUP_CONFIG.HOSTINGER_API_BASE + "/site/config", {
      method: "get",
      muteHttpExceptions: true
    });
    if (cfgResp.getResponseCode() >= 200 && cfgResp.getResponseCode() < 300) {
      var cfgText = cfgResp.getContentText("UTF-8");
      var cfgKb = Math.max(1, Math.round(cfgText.length / 1024));
      zipBlobs.push(Utilities.newBlob(cfgText, "application/json", "hostinger_site_config.json"));
      summaryRows.push(["Hostinger • Website & Events Config", cfgKb + " KB"]);
      try {
        var cfgDoc = JSON.parse(cfgText);
        var cfgRaw = cfgDoc && cfgDoc.fields && cfgDoc.fields.data && cfgDoc.fields.data.stringValue;
        var parsedSiteCfg = cfgRaw ? JSON.parse(cfgRaw) : cfgDoc;
        if (parsedSiteCfg && parsedSiteCfg.eventRegDailyBackupEnabled === false) {
          includeEventRegistrations = false;
        }
      } catch (e) {}
    } else {
      summaryRows.push(["Hostinger • Website & Events Config", "Skipped (HTTP " + cfgResp.getResponseCode() + ")"]);
    }
  } catch (err) {
    summaryRows.push(["Hostinger • Website & Events Config", "Error: " + err.message]);
  }

  // ── 3. Collect ALL Paginated Hostinger MySQL Collections (Event Registrations, Donations, Volunteers, Contacts) ──
  var paginatedCollections = [
    { key: "registrations", label: "Event & Education Registrations" },
    { key: "donations", label: "Donations" },
    { key: "volunteers", label: "Volunteers" },
    { key: "contacts", label: "Contact Messages" }
  ];

  for (var i = 0; i < paginatedCollections.length; i++) {
    var col = paginatedCollections[i];
    if (col.key === "registrations" && !includeEventRegistrations) {
      summaryRows.push(["Hostinger • " + col.label, "⏸️ Paused in Event Registrations Admin"]);
      continue;
    }
    try {
      var fetched = _fetchAllPaginatedHostingerDocs(col.key);
      var docs = fetched.documents || [];
      var flatRecords = _flattenHostingerDocs(docs);
      var payloadObj = {
        exportedAt: now.toISOString(),
        collection: col.key,
        totalRecords: docs.length,
        records: flatRecords,
        rawDocuments: docs
      };
      var jsonStr = JSON.stringify(payloadObj, null, 2);
      var kb = Math.max(1, Math.round(jsonStr.length / 1024));

      zipBlobs.push(Utilities.newBlob(jsonStr, "application/json", "hostinger_" + col.key + ".json"));

      if (col.key === "registrations") {
        registrationsJsonBlob = Utilities.newBlob(
          jsonStr,
          "application/json",
          "Event_Registrations_Backup_" + dateTag + ".json"
        );
        var csvStr = _recordsToUtf8Csv(flatRecords);
        registrationsCsvBlob = Utilities.newBlob(
          csvStr,
          "text/csv",
          "Event_Registrations_Backup_" + dateTag + ".csv"
        );
        zipBlobs.push(registrationsCsvBlob);
      }

      summaryRows.push(["Hostinger • " + col.label, docs.length + " record(s) • " + kb + " KB"]);
    } catch (err) {
      summaryRows.push(["Hostinger • " + col.label, "Error: " + err.message]);
    }
  }

  // ── 4. Bundle Full App Database ZIP & Save to Google Drive Daily_Backups ──
  // Ensure every filename inside the ZIP is unique (Google Drive allows duplicate file names in the same folder)
  var usedZipNames = {};
  for (var z = 0; z < zipBlobs.length; z++) {
    var zName = zipBlobs[z].getName() || ("file_" + z + ".json");
    if (usedZipNames[zName]) {
      usedZipNames[zName]++;
      var dotIdx = zName.lastIndexOf(".");
      var uniqueName =
        dotIdx > 0
          ? zName.slice(0, dotIdx) + "_" + usedZipNames[zName] + zName.slice(dotIdx)
          : zName + "_" + usedZipNames[zName];
      zipBlobs[z].setName(uniqueName);
    } else {
      usedZipNames[zName] = 1;
    }
  }
  var fullZipBlob = Utilities.zip(zipBlobs, "MMP_CWC_Full_Database_Backup_" + dateTag + ".zip");
  var savedZipFile = archiveFolder.createFile(fullZipBlob);
  var zipDriveUrl = savedZipFile.getUrl();

  // Clean up old backups beyond KEEP_DRIVE_DAYS
  _cleanupOldBackups(archiveFolder, BACKUP_CONFIG.KEEP_DRIVE_DAYS);

  // ── 5. Email Daily Digest + Restore-Ready Attachments to Gmail ──
  var attachments = [];
  if (matrimonyStandaloneBlob) attachments.push(matrimonyStandaloneBlob);
  if (registrationsCsvBlob) attachments.push(registrationsCsvBlob);
  if (registrationsJsonBlob) attachments.push(registrationsJsonBlob);

  var totalBytes = 0;
  for (var a = 0; a < attachments.length; a++) totalBytes += attachments[a].getBytes().length;
  var zipAttached = false;
  if (totalBytes + fullZipBlob.getBytes().length < 22 * 1024 * 1024) {
    attachments.push(fullZipBlob);
    zipAttached = true;
  }

  var htmlRows = summaryRows
    .map(function (r) {
      return (
        '<tr>' +
        '<td style="padding:6px 10px;border:1px solid #E2E8F0;background:#F8FAFC;font-weight:700;color:#0F172A;">' + r[0] + '</td>' +
        '<td style="padding:6px 10px;border:1px solid #E2E8F0;color:#1E293B;">' + r[1] + '</td>' +
        '</tr>'
      );
    })
    .join("");

  var htmlBody =
    '<div style="font-family:Segoe UI,Arial,sans-serif;max-width:680px;margin:0 auto;border:1px solid #CBD5E1;border-radius:10px;overflow:hidden;">' +
    '  <div style="background:#083344;color:#FFFFFF;padding:14px 18px;border-bottom:4px solid #F59E0B;">' +
    '    <div style="font-size:12px;color:#FDE68A;font-weight:700;">MUMBAI MEGHWAL PANCHAYAT (CWC) • DAILY FULL BACKUP</div>' +
    '    <div style="font-size:18px;font-weight:800;margin-top:4px;">Matrimony, Event Registrations &amp; Full App Backup — ' + dateTag + '</div>' +
    '  </div>' +
    '  <div style="padding:16px 18px;background:#FFFFFF;">' +
    '    <p style="margin:0 0 12px;font-size:13px;color:#334155;">Backup completed at <strong>' + timeLabel + '</strong>.</p>' +
    '    <table style="width:100%;border-collapse:collapse;font-size:13px;">' + htmlRows + '</table>' +
    '    <p style="margin:14px 0 6px;font-size:13px;"><strong>☁️ Google Drive Archive Copy:</strong> <a href="' + zipDriveUrl + '" target="_blank">Open ' + savedZipFile.getName() + '</a></p>' +
    '    <p style="margin:6px 0 0;font-size:12px;color:#64748B;">' +
    '      📎 Attached: <strong>Matrimony_Backup_' + dateTag + '.json</strong> (directly re-importable in Matrimony Admin → Upload Excel / CSV / JSON), ' +
    '      <strong>Event_Registrations_Backup_' + dateTag + '.csv</strong> (Excel-ready), ' +
    '      <strong>Event_Registrations_Backup_' + dateTag + '.json</strong>' +
    (zipAttached ? ', and <strong>MMP_CWC_Full_Database_Backup_' + dateTag + '.zip</strong> (entire app database).' : ' (Full ZIP saved to Google Drive link above).') +
    '    </p>' +
    '  </div>' +
    '</div>';

  MailApp.sendEmail({
    to: BACKUP_CONFIG.RECIPIENT_EMAILS,
    subject: "[MMP-CWC Daily Backup] Matrimony, Event Registrations & Full DB — " + dateTag,
    body: "MMP-CWC Daily Full Database Backup (" + timeLabel + "). Drive Archive: " + zipDriveUrl,
    htmlBody: htmlBody,
    attachments: attachments
  });

  Logger.log("✅ Daily Full Backup completed and emailed to " + BACKUP_CONFIG.RECIPIENT_EMAILS);
}

/**
 * Run this ONCE to schedule automatic daily backup every night at 11:00 PM IST.
 */
function setupDailyBackupTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === "runDailyFullBackup") {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
  ScriptApp.newTrigger("runDailyFullBackup")
    .timeBased()
    .everyDays(1)
    .atHour(BACKUP_CONFIG.DAILY_HOUR_IST)
    .inTimezone("Asia/Kolkata")
    .create();
  Logger.log("✅ Daily backup trigger scheduled for every day around " + BACKUP_CONFIG.DAILY_HOUR_IST + ":00 IST.");
}

function _fetchAllPaginatedHostingerDocs(collectionName) {
  var allDocs = [];
  var pageToken = "";
  var guard = 0;
  while (guard < 50) {
    guard++;
    var url =
      BACKUP_CONFIG.HOSTINGER_API_BASE +
      "/" +
      collectionName +
      "?pageSize=300" +
      (pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : "");
    var resp = UrlFetchApp.fetch(url, { method: "get", muteHttpExceptions: true });
    var code = resp.getResponseCode();
    if (code < 200 || code >= 300) {
      if (allDocs.length > 0) break;
      throw new Error("HTTP " + code);
    }
    var parsed = JSON.parse(resp.getContentText("UTF-8") || "{}");
    if (Array.isArray(parsed.documents) && parsed.documents.length > 0) {
      allDocs = allDocs.concat(parsed.documents);
    } else if (Array.isArray(parsed) && parsed.length > 0) {
      allDocs = allDocs.concat(parsed);
      break;
    }
    if (parsed.nextPageToken) {
      pageToken = parsed.nextPageToken;
    } else {
      break;
    }
  }
  return { documents: allDocs };
}

function _flattenHostingerDocs(docs) {
  var out = [];
  for (var i = 0; i < docs.length; i++) {
    var doc = docs[i];
    try {
      var rawStr = doc && doc.fields && doc.fields.data && doc.fields.data.stringValue;
      var parsed = rawStr ? JSON.parse(rawStr) : doc;
      var flat = parsed && parsed.formData ? _mergeShallow(parsed, parsed.formData) : _mergeShallow({}, parsed);
      delete flat.formData;
      var docId = doc && doc.name ? String(doc.name).split("/").pop() : "";
      var submittedAt = doc && doc.fields && doc.fields.submittedAt && doc.fields.submittedAt.timestampValue;
      flat._docId = docId;
      if (submittedAt && !flat._submittedAt) flat._submittedAt = submittedAt;
      out.push(flat);
    } catch (e) {
      out.push(doc);
    }
  }
  return out;
}

function _mergeShallow(a, b) {
  var res = {};
  var k;
  if (a && typeof a === "object") {
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) res[k] = a[k];
  }
  if (b && typeof b === "object") {
    for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) res[k] = b[k];
  }
  return res;
}

function _recordsToUtf8Csv(records) {
  if (!records || records.length === 0) return "\uFEFFNo Records\n";
  var colMap = {};
  var cols = [];
  for (var i = 0; i < records.length; i++) {
    var r = records[i];
    if (!r || typeof r !== "object") continue;
    for (var k in r) {
      if (!Object.prototype.hasOwnProperty.call(r, k)) continue;
      if (!colMap[k]) {
        colMap[k] = true;
        cols.push(k);
      }
    }
  }
  var lines = [cols.map(_csvEscape).join(",")];
  for (var j = 0; j < records.length; j++) {
    var row = records[j] || {};
    var cells = [];
    for (var c = 0; c < cols.length; c++) {
      var val = row[cols[c]];
      if (val && typeof val === "object") {
        try { val = JSON.stringify(val); } catch (e) { val = String(val); }
      }
      cells.push(_csvEscape(val));
    }
    lines.push(cells.join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}

function _csvEscape(val) {
  var s = val === null || val === undefined ? "" : String(val);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function _backupGetOrCreateSubfolder(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function _extractMatrimonyPayload(rawText) {
  var outer = JSON.parse(rawText);
  if (outer && Array.isArray(outer.profiles)) return outer;
  if (outer && outer.main) {
    var m = outer.main;
    if (m.fields && m.fields.data && m.fields.data.stringValue) {
      return JSON.parse(m.fields.data.stringValue);
    }
    if (typeof m.data === "string") return JSON.parse(m.data);
    if (Array.isArray(m.profiles)) return m;
  }
  return null;
}

function _cleanupOldBackups(folder, keepDays) {
  var cutoffMs = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.getDateCreated().getTime() < cutoffMs) {
      f.setTrashed(true);
    }
  }
}
