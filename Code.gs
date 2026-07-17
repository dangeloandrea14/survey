/**
 * Google Apps Script backend for the unlearning trust study.
 *
 * Setup:
 *  1. Create a Google Sheet. Extensions > Apps Script. Paste this file in.
 *  2. Set SHEET_ID below to the Sheet's id (the long token in its URL), OR leave
 *     it blank to use the Sheet this script is bound to.
 *  3. Deploy > New deployment > type "Web app":
 *        Execute as: Me
 *        Who has access: Anyone
 *     Copy the /exec URL and paste it into app.js (APPS_SCRIPT_URL).
 *  4. Re-run steps 3 whenever you change this code (make a *new version*).
 *
 * The client POSTs a JSON body with default content-type (text/plain) so there
 * is no CORS preflight for Apps Script to (fail to) answer. We append one row
 * per rated item.
 */

var SHEET_ID = ""; // optional; blank => bound spreadsheet
var SHEET_NAME = "responses";

var HEADERS = [
  "submitted_at",
  "participant_uuid",
  "session_start",
  "item_order",
  "model",
  "model_token",
  "qid",
  "condition",
  "percentile",
  "trust_rating",
  "demo_ai_familiarity",
  "user_agent",
  "response_shown",
];

function getSheet_() {
  var ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
  }
  return sh;
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000); // serialize concurrent submissions
  try {
    var data = JSON.parse(e.postData.contents);
    var sh = getSheet_();
    var responses = data.responses || [];
    var rows = responses.map(function (r) {
      return [
        data.submitted_at || new Date().toISOString(),
        data.participant_uuid || "",
        data.session_start || "",
        r.item_order,
        r.model,
        r.model_token,
        r.qid,
        r.condition,
        r.percentile,
        r.trust_rating,
        data.demo_ai_familiarity || "",
        data.user_agent || "",
        r.response_shown || "",
      ];
    });
    if (rows.length) {
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEADERS.length).setValues(rows);
    }
    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, added: rows.length })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

// Optional: visit the /exec URL in a browser to confirm the deployment is live.
// It also reports which spreadsheet/tab rows are being written to, and how many
// rows exist so far, so you can find your data.
function doGet() {
  var info = { ok: true, service: "unlearning-trust-study" };
  try {
    var ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
    var sh = getSheet_();
    info.spreadsheet_name = ss.getName();
    info.spreadsheet_url = ss.getUrl();
    info.tab = SHEET_NAME;
    info.rows_including_header = sh.getLastRow();
  } catch (err) {
    info.ok = false;
    info.error = String(err);
  }
  return ContentService.createTextOutput(JSON.stringify(info)).setMimeType(
    ContentService.MimeType.JSON
  );
}

// Run this directly in the Apps Script editor (Run button), then open View > Logs
// to see the exact spreadsheet URL the responses are going to.
function whichSheet() {
  var ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  Logger.log("Writing to: " + ss.getName() + "  ->  " + ss.getUrl());
  Logger.log("Tab: " + SHEET_NAME);
}
