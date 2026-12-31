import React, { useEffect, useMemo, useRef, useState } from "react";
import "./matrimony.css";
import { MATRIMONY_TRANSLATIONS } from "./translations";
import MultiSelectFilter from "./MultiSelectFilter";
import MasterDataAndFormBuilder from "./MasterDataAndFormBuilder";
import MatchProposalsTracker from "./MatchProposalsTracker";
import ColumnHeaderFilter, { ActiveTableFiltersBar, useTableFilterSort } from "./ColumnHeaderFilter";
import { UserLoginModal } from "../CharitableTrust";
import PortalTeamView from "../components/PortalTeamView";
import PortalGalleryView from "../components/PortalGalleryView";
import PortalLinkSettings from "../components/PortalLinkSettings";
import { usePortalLinks } from "../components/usePortalLinks";
import {
  DEFAULT_MASTER_DATA,
  DEFAULT_MATRIMONY_DATA,
  DUMMY_CONTACT_REQUESTS,
  DUMMY_MATRIMONY_PROFILES,
  calculateAge,
  downloadProfilesImportTemplate,
  ensureMatrimonyStorageConfigLoaded,
  expandCustomFieldDescriptors,
  exportDirectoryPdf,
  exportMasterExcel,
  exportProfilesJson,
  exportSingleBiodataPdf,
  setActivePdfFooterSettings,
  setActivePdfHiddenFieldKeys,
  sendSubmissionBackupEmail,
  exportSurnameSummaryExcel,
  findDuplicateProfileByNameCombo,
  generateNextProfileId,
  getMatrimonyStorageInfo,
  getStoredAccessRoles,
  getStoredAdminAuth,
  hasMatrimonyAdminAccess,
  importProfilesFromJson,
  importProfilesFromSpreadsheet,
  loadMatrimonyData,
  openProposedMatchesWhatsAppText,
  saveMatrimonyData,
  sendSubmittedBiodataToUserWhatsApp,
  shareOrSendProposedMatchesImage,
  shareOrSendProposedMatchesPdf,
  shareSingleBiodataImage,
  shareSingleBiodataPdf,
  shareSingleBiodataWhatsAppText,
  signInMatrimonyAdmin,
  signOutMatrimonyAdmin,
  translateMatrimonyText,
  uploadMatrimonyPhoto
} from "./matrimonyApi";

const AGE_BUCKETS = [
  { id: "18-23", label: "18 - 23", min: 18, max: 23 },
  { id: "24-27", label: "24 - 27", min: 24, max: 27 },
  { id: "28-31", label: "28 - 31", min: 28, max: 31 },
  { id: "32-35", label: "32 - 35", min: 32, max: 35 },
  { id: "36+", label: "36+", min: 36, max: 120 }
];

const CORE_LOCKED_FIELDS = new Set(["fullName", "surname", "gender", "dob", "mobile"]);

const DEFAULT_MENU_ORDER = [
  "dashboard",
  "register",
  "surnameTable",
  "adminProfiles",
  "adminMatcher",
  "adminProposals",
  "adminClosed",
  "adminMasterData",
  "adminRequests",
  "adminReports"
];

const DEFAULT_SECTION_FIELD_ORDER = {
  personal: ["fullName", "surname", "gender", "dob", "height", "maritalStatus", "diet", "photo"],
  community: ["city", "nativeVillage", "mosalSurname", "mosalVillage", "gotra", "currentAddress", "isNri"],
  career: ["education", "occupation", "income", "company"],
  family: ["fatherName", "motherName", "siblings", "notes", "managedBy", "mobile", "alternateMobile", "email"],
  extra: []
};

const FAMILY_OCCUPATION_OPTIONS = [
  { value: "Service (Private)", gu: "નોકરી (ખાનગી)" },
  { value: "Government Service", gu: "સરકારી નોકરી" },
  { value: "Business", gu: "વ્યવસાય / ધંધો" },
  { value: "Self-Employed / Professional", gu: "સ્વરોજગાર / વ્યાવસાયિક" },
  { value: "Farming / Agriculture", gu: "ખેતી" },
  { value: "Homemaker", gu: "ગૃહિણી" },
  { value: "Retired", gu: "નિવૃત્ત" },
  { value: "Student", gu: "વિદ્યાર્થી" },
  { value: "Other", gu: "અન્ય" }
];

const SIBLING_RELATION_OPTIONS = [
  { value: "Brother", gu: "ભાઈ" },
  { value: "Elder Brother", gu: "મોટા ભાઈ" },
  { value: "Younger Brother", gu: "નાના ભાઈ" },
  { value: "Sister", gu: "બહેન" },
  { value: "Elder Sister", gu: "મોટી બહેન" },
  { value: "Younger Sister", gu: "નાની બહેન" }
];

const SIBLING_MARITAL_OPTIONS = [
  { value: "Unmarried", gu: "અપરિણીત" },
  { value: "Married", gu: "પરિણીત" }
];

const EMPTY_FAMILY_PERSON = {
  name: "",
  nameGu: "",
  firstName: "",
  firstNameGu: "",
  grandfatherName: "",
  grandfatherNameGu: "",
  occupation: "",
  orgName: "",
  orgNameGu: ""
};

const createEmptySibling = () => ({
  id: `sib_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  relation: "Brother",
  maritalStatus: "Unmarried",
  name: "",
  nameGu: "",
  occupation: "",
  orgName: "",
  orgNameGu: ""
});

const formatFamilyPersonSummary = (d, langMode = "en") => {
  if (!d) return "";
  const nm = String(langMode === "gu" ? d.nameGu || d.name : d.name || d.nameGu || "").trim();
  const rawOcc = String(d.occupation || "").replace(/^OT-/i, "").trim();
  const occObj = FAMILY_OCCUPATION_OPTIONS.find((o) => o.value === rawOcc);
  const occ =
    langMode === "gu"
      ? String(d.occupationGu || "").replace(/^OT-/i, "").trim() || (occObj ? occObj.gu : rawOcc)
      : occObj
      ? occObj.value
      : rawOcc;
  const org = String(langMode === "gu" ? d.orgNameGu || d.orgName : d.orgName || d.orgNameGu || "").trim();
  if (!nm && !occ && !org) return "";
  const jobPart = occ && org ? `${occ} (${org})` : occ || org;
  if (nm && jobPart) return `${nm} — ${jobPart}`;
  return nm || jobPart;
};

const formatSiblingsListSummary = (list = [], langMode = "en") => {
  if (!Array.isArray(list) || list.length === 0) return "";
  const bmCount = list.filter((s) => s.relation === "Brother" && s.maritalStatus === "Married").length;
  const buCount = list.filter((s) => s.relation === "Brother" && s.maritalStatus !== "Married").length;
  const smCount = list.filter((s) => s.relation === "Sister" && s.maritalStatus === "Married").length;
  const suCount = list.filter((s) => s.relation === "Sister" && s.maritalStatus !== "Married").length;
  const countParts = [];
  if (bmCount > 0) {
    countParts.push(
      langMode === "gu"
        ? `${bmCount} ભાઈ (પરિણીત)`
        : `${bmCount} ${bmCount === 1 ? "Brother" : "Brothers"} (Married)`
    );
  }
  if (buCount > 0) {
    countParts.push(
      langMode === "gu"
        ? `${buCount} ભાઈ (અપરિણીત)`
        : `${buCount} ${buCount === 1 ? "Brother" : "Brothers"} (Unmarried)`
    );
  }
  if (smCount > 0) {
    countParts.push(
      langMode === "gu"
        ? `${smCount} બહેન (પરિણીત)`
        : `${smCount} ${smCount === 1 ? "Sister" : "Sisters"} (Married)`
    );
  }
  if (suCount > 0) {
    countParts.push(
      langMode === "gu"
        ? `${suCount} બહેન (અપરિણીત)`
        : `${suCount} ${suCount === 1 ? "Sister" : "Sisters"} (Unmarried)`
    );
  }
  const countHeader = countParts.join(", ");

  const detailItems = list
    .map((s, idx) => {
      const relObj = SIBLING_RELATION_OPTIONS.find((r) => r.value === s.relation);
      const rel = relObj ? (langMode === "gu" ? relObj.gu : relObj.value) : s.relation || "";
      const marObj = SIBLING_MARITAL_OPTIONS.find((m) => m.value === s.maritalStatus);
      const mar = marObj ? (langMode === "gu" ? marObj.gu : marObj.value) : s.maritalStatus || "";
      const nm = String(langMode === "gu" ? s.nameGu || s.name : s.name || s.nameGu || "").trim();
      const rawOcc = String(s.occupation || "").replace(/^OT-/i, "").trim();
      const occObj = FAMILY_OCCUPATION_OPTIONS.find((o) => o.value === rawOcc);
      const occ =
        langMode === "gu"
          ? String(s.occupationGu || "").replace(/^OT-/i, "").trim() || (occObj ? occObj.gu : rawOcc)
          : occObj
          ? occObj.value
          : rawOcc;
      const org = String(langMode === "gu" ? s.orgNameGu || s.orgName : s.orgName || s.orgNameGu || "").trim();
      if (!nm && !occ && !org) return "";
      const head = `${idx + 1}. ${rel}${mar ? ` (${mar})` : ""}`;
      const details = [nm, occ && org ? `${occ} (${org})` : occ || org].filter(Boolean).join(" — ");
      return details ? `${head}: ${details}` : head;
    })
    .filter(Boolean);

  if (detailItems.length === 0) return countHeader;
  return countHeader ? `${countHeader} | ${detailItems.join("; ")}` : detailItems.join("; ");
};

const parseFullNameParts = (fullName = "", surname = "") => {
  const cleanFull = String(fullName || "").trim();
  const cleanSur = String(surname || "").replace(/^OT-/i, "").trim();
  if (!cleanFull) return { firstName: "", middleName: "" };
  const tokens = cleanFull.split(/\s+/).filter(Boolean);
  if (
    cleanSur &&
    tokens.length >= 2 &&
    tokens[tokens.length - 1].toLowerCase() === cleanSur.toLowerCase()
  ) {
    tokens.pop();
  }
  const firstName = tokens[0] || "";
  const middleName = tokens.slice(1).join(" ");
  return { firstName, middleName };
};

const EMPTY_FORM = {
  fullName: "",
  firstName: "",
  middleName: "",
  grandfatherName: "",
  surname: "",
  gender: "Male",
  dob: "",
  height: "",
  maritalStatus: "Never Married",
  diet: "Vegetarian",
  photo: "",
  nativeVillage: "",
  mosal: "",
  mosalSurname: "",
  mosalVillage: "",
  gotra: "",
  city: "",
  currentAddress: "",
  isNri: false,
  education: "",
  occupation: "",
  company: "",
  income: "",
  fatherName: "",
  fatherDetails: { ...EMPTY_FAMILY_PERSON },
  motherName: "",
  motherDetails: { ...EMPTY_FAMILY_PERSON },
  siblings: "",
  siblingsList: [],
  managedBy: "Parent",
  mobile: "",
  alternateMobile: "",
  alternateMobileRelation: "Father",
  email: "",
  notes: "",
  paymentUtr: "",
  customFields: {},
  guFields: {}
};

const GU_OPTION_LABELS = {
  // Marital Status
  "Never Married": "અપરિણીત",
  "Divorced": "છૂટાછેડા લીધેલ",
  "Widowed": "વિધુર / વિધવા",
  "Awaiting Divorce": "છૂટાછેડા પ્રક્રિયામાં",
  // Diet
  "Vegetarian": "શાકાહારી",
  "Jain": "જૈન",
  "Eggetarian": "ઈંડાહારી",
  "Non-Vegetarian": "માંસાહારી",
  // Managed By
  "Parent": "માતા-પિતા",
  "Self": "પોતે",
  "Sibling": "ભાઈ / બહેન",
  "Relative": "સંબંધી"
};

const GU_SUBFIELD_LABELS = {
  "name": "નામ",
  "first name": "પ્રથમ નામ",
  "middle name": "મધ્યમ નામ",
  "father name": "પિતાનું નામ",
  "father's name": "પિતાનું નામ",
  "husband/father name": "પતિ / પિતાનું નામ",
  "husband name": "પતિનું નામ",
  "mother name": "માતાનું નામ",
  "surname": "અટક",
  "last name": "અટક"
};

const getSubFieldDisplayLabel = (subCfg, lang = "en") => {
  if (lang === "gu") {
    if (subCfg?.labelGu && String(subCfg.labelGu).trim()) return String(subCfg.labelGu).trim();
    const key = String(subCfg?.label || "").trim().toLowerCase();
    if (GU_SUBFIELD_LABELS[key]) return GU_SUBFIELD_LABELS[key];
  }
  return subCfg?.label || "";
};

// Reusable Searchable Master-Data-powered Dropdown with optional Admin-controlled "Other" free-text input
function MasterSelectInput({
  value,
  onChange,
  options = [],
  required = false,
  hasError = false,
  placeholder = "Select...",
  allowOther = false,
  lang = "en",
  optionLabels = null,
  bilingualDisplay = false, // false | "enFirst" | "guFirst"
  noSpaces = false,
  guValue = "",
  onGuChange = null,
  autoTranslateEnabled = true
}) {
  const list = Array.isArray(options) ? options : [];
  const rawVal = String(value || "");
  const stripOtherPrefix = (v) => String(v || "").replace(/^OT-/i, "").replace(/\s*\*$/, "").trim();
  const isExplicitOther = /^OT-/i.test(rawVal.trim());
  const cleanVal = stripOtherPrefix(rawVal);
  const matchedOption = isExplicitOther
    ? ""
    : list.find((opt) => opt.toLowerCase() === cleanVal.toLowerCase()) || "";
  const isInList = !cleanVal || Boolean(matchedOption);
  const [otherSelected, setOtherSelected] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [otherTranslating, setOtherTranslating] = useState(false);
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);
  const otherTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (otherTimerRef.current) clearTimeout(otherTimerRef.current);
    };
  }, []);

  const runOtherTranslate = async (srcText, dir) => {
    if (!onGuChange) return;
    const cleanSrc = String(srcText || "").trim();
    if (!cleanSrc) return;
    setOtherTranslating(true);
    try {
      const targetLang = dir === "enToGu" ? "gu" : "en";
      const sourceLang = dir === "enToGu" ? "en" : "gu";
      const res = await translateMatrimonyText(cleanSrc, targetLang, sourceLang);
      const out = noSpaces ? String(res || "").replace(/\s+/g, "") : String(res || "").trim();
      if (out) {
        if (dir === "enToGu") {
          onGuChange(out);
        } else {
          onChange(`OT-${out}`);
        }
      }
    } catch {
      // ignore transient translate errors
    } finally {
      setOtherTranslating(false);
    }
  };

  const scheduleOtherTranslate = (srcText, dir) => {
    if (!onGuChange || !autoTranslateEnabled) return;
    if (otherTimerRef.current) clearTimeout(otherTimerRef.current);
    const cleanSrc = String(srcText || "").trim();
    if (!cleanSrc) {
      if (dir === "enToGu") onGuChange("");
      return;
    }
    otherTimerRef.current = setTimeout(() => {
      runOtherTranslate(cleanSrc, dir);
    }, 450);
  };

  useEffect(() => {
    if (!allowOther && otherSelected) setOtherSelected(false);
  }, [allowOther, otherSelected]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setQuery("");
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open && searchInputRef.current) {
      setTimeout(() => {
        try {
          searchInputRef.current?.focus();
        } catch {}
      }, 20);
    }
  }, [open]);

  const showFreeBox = allowOther && (otherSelected || isExplicitOther || (!isInList && cleanVal !== ""));
  const tr = MATRIMONY_TRANSLATIONS[lang] || MATRIMONY_TRANSLATIONS.en;
  const getGuForOpt = (opt) => {
    const clean = String(opt || "").trim();
    if (!clean) return "";
    if (optionLabels) {
      if (optionLabels[clean]) return optionLabels[clean];
      if (optionLabels[clean.toUpperCase()]) return optionLabels[clean.toUpperCase()];
    }
    if (GU_OPTION_LABELS[clean]) return GU_OPTION_LABELS[clean];
    return "";
  };
  const displayOption = (opt) => {
    const gu = getGuForOpt(opt);
    if (bilingualDisplay === "enFirst") return gu ? `${opt} (${gu})` : opt;
    if (bilingualDisplay === "guFirst") return gu ? `${gu} (${opt})` : opt;
    if (lang === "gu" && gu) return gu;
    return opt;
  };

  const normalizedQuery = query.trim().toLowerCase();
  const filteredList = normalizedQuery
    ? list.filter((opt) => {
        const enMatch = String(opt || "").toLowerCase().includes(normalizedQuery);
        const guMatch = String(getGuForOpt(opt) || "").toLowerCase().includes(normalizedQuery);
        const dispMatch = String(displayOption(opt) || "").toLowerCase().includes(normalizedQuery);
        return enMatch || guMatch || dispMatch;
      })
    : list;

  const selectedDisplayText = showFreeBox
    ? tr.otherOption || "Other"
    : matchedOption
    ? displayOption(matchedOption)
    : !allowOther && cleanVal
    ? displayOption(rawVal)
    : "";

  const handleSelectOption = (nextVal) => {
    if (nextVal === "__OTHER__") {
      setOtherSelected(true);
      const qVal = noSpaces ? query.replace(/\s+/g, "") : query.trim();
      onChange(qVal ? `OT-${qVal}` : "");
    } else {
      setOtherSelected(false);
      onChange(nextVal);
    }
    setOpen(false);
    setQuery("");
  };

  return (
    <div
      ref={containerRef}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        position: "relative",
        zIndex: open ? 2000 : "auto"
      }}
    >
      <button
        type="button"
        className="mat-select"
        onClick={() => {
          setOpen((prev) => !prev);
          if (open) setQuery("");
        }}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          textAlign: "left",
          cursor: "pointer",
          background: open
            ? "linear-gradient(180deg, #FFF1F2 0%, #FEF3C7 100%)"
            : selectedDisplayText
            ? "linear-gradient(180deg, #FFF1F2 0%, #FFFBEB 100%)"
            : "linear-gradient(180deg, #FFFFFF 0%, #FFFDF5 100%)",
          borderColor: open ? "#BE185D" : selectedDisplayText ? "#F472B6" : "#F9A8D4",
          color: selectedDisplayText ? "#881337" : "#64748B",
          fontWeight: selectedDisplayText ? 700 : 500,
          width: "100%",
          paddingRight: 10,
          ...(hasError && !showFreeBox
            ? { borderColor: "#DC2626", boxShadow: "0 0 0 2px rgba(220,38,38,0.18)" }
            : {})
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
          {selectedDisplayText || `-- ${placeholder} --`}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {selectedDisplayText && (
            <span
              role="button"
              tabIndex={0}
              title="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                setOtherSelected(false);
                onChange("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  setOtherSelected(false);
                  onChange("");
                }
              }}
              style={{
                fontSize: "0.75rem",
                color: "#94A3B8",
                padding: "0 4px",
                lineHeight: 1,
                borderRadius: 4
              }}
            >
              ✕
            </span>
          )}
          <span style={{ fontSize: "0.72rem", color: "#475569" }}>{open ? "▲" : "▼"}</span>
        </span>
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            zIndex: 2500,
            backgroundColor: "#FFFDF7",
            opacity: 1,
            border: "2px solid #BE185D",
            borderRadius: 12,
            boxShadow: "0 14px 36px rgba(136, 19, 55, 0.25)",
            overflow: "hidden"
          }}
        >
          <div
            style={{
              padding: "8px 9px",
              borderBottom: "1.5px solid #FBCFE8",
              background: "linear-gradient(90deg, #FFF1F2 0%, #FEF3C7 100%)"
            }}
          >
            <input
              ref={searchInputRef}
              type="text"
              className="mat-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === "gu" ? "🔍 શોધો (English / ગુજરાતી)..." : "🔍 Search (English / ગુજરાતી)..."}
              style={{ padding: "7px 10px", fontSize: "0.84rem", width: "100%", background: "#FFFFFF", borderColor: "#F472B6" }}
            />
          </div>
          <div style={{ maxHeight: 240, overflowY: "auto" }}>
            <button
              type="button"
              onClick={() => handleSelectOption("")}
              style={{
                width: "100%",
                textAlign: "left",
                padding: "9px 12px",
                border: "none",
                borderBottom: "1px solid #FCE7F3",
                background: !selectedDisplayText ? "#FFF1F2" : "#FFFFFF",
                color: "#9D174D",
                fontWeight: 600,
                fontSize: "0.84rem",
                cursor: "pointer"
              }}
            >
              -- {placeholder} --
            </button>
            {allowOther && (
              <button
                type="button"
                onClick={() => handleSelectOption("__OTHER__")}
                style={{
                  width: "100%",
                  textAlign: "left",
                  padding: "9px 12px",
                  border: "none",
                  borderBottom: "1.5px solid #FDE68A",
                  background: showFreeBox ? "#FEF3C7" : "#FFFBEB",
                  color: "#92400E",
                  fontWeight: 800,
                  fontSize: "0.84rem",
                  cursor: "pointer"
                }}
              >
                ➕ {tr.otherOption || "Other"}
                {query.trim() ? ` — "${query.trim()}"` : ""}
              </button>
            )}
            {filteredList.length === 0 ? (
              <div style={{ padding: "12px", fontSize: "0.82rem", color: "#9D174D", textAlign: "center", background: "#FFFDF7" }}>
                {lang === "gu" ? "કોઈ પરિણામ મળ્યું નથી" : "No matching options found"}
              </div>
            ) : (
              filteredList.map((opt, optIdx) => {
                const isSel = !showFreeBox && matchedOption.toLowerCase() === opt.toLowerCase();
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleSelectOption(opt)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "9px 12px",
                      border: "none",
                      borderBottom: "1px solid #FCE7F3",
                      background: isSel ? "#FCE7F3" : optIdx % 2 === 0 ? "#FFFFFF" : "#FFFBEB",
                      color: isSel ? "#881337" : "#1F2937",
                      fontWeight: isSel ? 800 : 600,
                      fontSize: "0.86rem",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 6
                    }}
                  >
                    <span>{displayOption(opt)}</span>
                    {isSel && <span style={{ color: "#BE185D", fontWeight: 800 }}>✓</span>}
                  </button>
                );
              })
            )}
            {!allowOther && !isInList && cleanVal && (
              <button
                type="button"
                onClick={() => handleSelectOption(rawVal)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  padding: "8px 11px",
                  border: "none",
                  background: "#E0F2FE",
                  color: "#083344",
                  fontWeight: 700,
                  fontSize: "0.84rem",
                  cursor: "pointer"
                }}
              >
                {displayOption(rawVal)} ✓
              </button>
            )}
          </div>
        </div>
      )}

      {showFreeBox && (
        <div
          style={{
            background: hasError && !cleanVal ? "#FEF2F2" : "#FFFBEB",
            border: `1.5px solid ${hasError && !cleanVal ? "#DC2626" : required ? "#F59E0B" : "#FDE68A"}`,
            borderRadius: 8,
            padding: "8px 10px"
          }}
        >
          <div
            style={{
              fontSize: "0.74rem",
              fontWeight: 700,
              color: hasError && !cleanVal ? "#B91C1C" : "#92400E",
              marginBottom: 4
            }}
          >
            {lang === "gu" ? "અન્ય વિગત લખો" : `Specify Other ${placeholder}`}
            {required && <span style={{ color: "#DC2626", fontWeight: 800 }}> *</span>}
            {required && (
              <span style={{ marginLeft: 6, fontSize: "0.68rem", color: "#B91C1C" }}>
                ({lang === "gu" ? "ફરજિયાત" : "Mandatory"})
              </span>
            )}
          </div>
          {onGuChange ? (() => {
            const isEnPrimaryOther = lang !== "gu";
            const enTyped = rawVal.replace(/^OT-/i, "").replace(/\s*\*$/, "");
            const guTyped = String(guValue || "").replace(/^OT-/i, "").trim();
            const firstVal = isEnPrimaryOther ? enTyped : guTyped;
            const secondVal = isEnPrimaryOther ? guTyped : enTyped;
            const handleFirstOtherChange = (rawIn) => {
              const cleaned = noSpaces
                ? String(rawIn || "").replace(/^OT-/i, "").replace(/\s+/g, "")
                : String(rawIn || "").replace(/^OT-/i, "");
              if (isEnPrimaryOther) {
                onChange(cleaned.trim() ? `OT-${cleaned}` : "");
                scheduleOtherTranslate(cleaned, "enToGu");
              } else {
                onGuChange(cleaned);
                if (!cleaned.trim()) onChange("");
                scheduleOtherTranslate(cleaned, "guToEn");
              }
            };
            const handleSecondOtherChange = (rawIn) => {
              const cleaned = noSpaces
                ? String(rawIn || "").replace(/^OT-/i, "").replace(/\s+/g, "")
                : String(rawIn || "").replace(/^OT-/i, "");
              if (isEnPrimaryOther) {
                onGuChange(cleaned);
              } else {
                onChange(cleaned.trim() ? `OT-${cleaned}` : "");
              }
            };
            const triggerManualTranslate = () => {
              if (String(firstVal).trim()) {
                runOtherTranslate(firstVal, isEnPrimaryOther ? "enToGu" : "guToEn");
              } else if (String(secondVal).trim()) {
                runOtherTranslate(secondVal, isEnPrimaryOther ? "guToEn" : "enToGu");
              }
            };
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <input
                  className="mat-input"
                  required={required}
                  value={firstVal}
                  onKeyDown={(e) => {
                    if (noSpaces && e.key === " ") e.preventDefault();
                  }}
                  onChange={(e) => handleFirstOtherChange(e.target.value)}
                  onBlur={() => {
                    if (autoTranslateEnabled && String(firstVal).trim() && !String(secondVal).trim()) {
                      runOtherTranslate(firstVal, isEnPrimaryOther ? "enToGu" : "guToEn");
                    }
                  }}
                  style={
                    hasError && !cleanVal
                      ? { borderColor: "#DC2626", boxShadow: "0 0 0 2px rgba(220,38,38,0.18)" }
                      : { borderColor: "#7DD3FC", background: "#FFFFFF" }
                  }
                  placeholder={
                    isEnPrimaryOther
                      ? `English: Enter other ${placeholder.toLowerCase()}...`
                      : `ગુજરાતી: અન્ય ${placeholder} લખો...`
                  }
                />
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <input
                    className="mat-input"
                    value={secondVal}
                    onKeyDown={(e) => {
                      if (noSpaces && e.key === " ") e.preventDefault();
                    }}
                    onChange={(e) => handleSecondOtherChange(e.target.value)}
                    style={{
                      flex: 1,
                      padding: "6px 8px",
                      fontSize: "0.82rem",
                      borderColor: "#FDE68A",
                      background: "#FFFDF5"
                    }}
                    placeholder={
                      isEnPrimaryOther
                        ? "ગુજરાતી (ઓટો — સુધારી શકાય)"
                        : "English (Auto — editable)"
                    }
                  />
                  <button
                    type="button"
                    onClick={triggerManualTranslate}
                    title="Translate now"
                    style={{
                      border: "1px solid #F59E0B",
                      background: "#FEF3C7",
                      color: "#92400E",
                      borderRadius: 6,
                      padding: "6px 8px",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      flexShrink: 0
                    }}
                  >
                    {otherTranslating ? "⏳" : "🌐"}
                  </button>
                </div>
              </div>
            );
          })() : (
            <input
              className="mat-input"
              required={required}
              value={rawVal.replace(/^OT-/i, "").replace(/\s*\*$/, "")}
              onKeyDown={(e) => {
                if (noSpaces && e.key === " ") e.preventDefault();
              }}
              onChange={(e) => {
                const rawTyped = e.target.value.replace(/^OT-/i, "");
                const typed = noSpaces ? rawTyped.replace(/\s+/g, "") : rawTyped;
                onChange(typed.trim() ? `OT-${typed}` : "");
              }}
              style={
                hasError && !cleanVal
                  ? { borderColor: "#DC2626", boxShadow: "0 0 0 2px rgba(220,38,38,0.18)" }
                  : undefined
              }
              placeholder={`${tr.phOtherPrefix || "Enter other"} ${placeholder.toLowerCase()}...`}
            />
          )}
          {hasError && !cleanVal && (
            <div style={{ fontSize: "0.72rem", color: "#DC2626", marginTop: 4, fontWeight: 700 }}>
              ⚠️ {lang === "gu" ? "અન્ય વિગત ભરવી ફરજિયાત છે" : 'Please fill in this mandatory "Other" field'}
            </div>
          )}
          <div style={{ fontSize: "0.7rem", color: "#92400E", marginTop: 3, fontWeight: 600 }}>
            ℹ️ {tr.otherSavedHint || 'Custom "Other" entry will be saved in database with "OT-" prefix'}
            {cleanVal ? <> (<strong>OT-{cleanVal}</strong>)</> : null}
          </div>
        </div>
      )}
    </div>
  );
}

// Reusable Searchable Candidate Dropdown (for Matchmaking Base Candidate & large candidate lists)
function SearchableCandidateSelect({
  profiles = [],
  value = "",
  onChange,
  yrsLabel = "Yrs",
  placeholder = "-- Select Candidate --"
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
    };
  }, [open]);

  useEffect(() => {
    if (open && searchInputRef.current) {
      const id = setTimeout(() => searchInputRef.current?.focus(), 20);
      return () => clearTimeout(id);
    }
  }, [open]);

  const formatLabel = (p) => {
    if (!p) return "";
    const age = calculateAge(p.dob);
    const details = [p.gender, `${age ?? "-"} ${yrsLabel}`, p.surname, p.city].filter(Boolean).join(", ");
    return `${p.profileId} — ${p.fullName || p.surname || "Profile"} (${details})`;
  };

  const selectedProf = (profiles || []).find((p) => p.profileId === value) || null;
  const q = query.trim().toLowerCase();
  const filtered = q
    ? (profiles || []).filter((p) => {
        const hay = `${p.profileId || ""} ${p.fullName || ""} ${p.guFields?.fullName || ""} ${p.surname || ""} ${p.city || ""} ${p.nativeVillage || ""} ${p.gender || ""} ${p.mobile || ""}`.toLowerCase();
        return hay.includes(q);
      })
    : profiles || [];

  return (
    <div ref={containerRef} style={{ position: "relative", zIndex: open ? 2600 : "auto" }}>
      <button
        type="button"
        className="mat-select"
        onClick={() => {
          setOpen((prev) => !prev);
          if (open) setQuery("");
        }}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          textAlign: "left",
          cursor: "pointer",
          fontWeight: 700,
          borderColor: open ? "#BE185D" : "#0D4B5E",
          background: open ? "#FFF1F2" : "#F0F9FF",
          color: "#0C4A6E"
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
          {selectedProf ? formatLabel(selectedProf) : placeholder}
        </span>
        <span style={{ fontSize: "0.75rem", flexShrink: 0 }}>{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            background: "#FFFFFF",
            border: "2px solid #BE185D",
            borderRadius: 12,
            boxShadow: "0 14px 32px rgba(136, 19, 55, 0.22)",
            zIndex: 2700,
            overflow: "hidden"
          }}
        >
          <div style={{ padding: 8, borderBottom: "1.5px solid #FBCFE8", background: "#FFF1F2", display: "flex", alignItems: "center", gap: 6 }}>
            <input
              ref={searchInputRef}
              type="text"
              className="mat-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setOpen(false);
                  setQuery("");
                }
              }}
              placeholder="🔍 Search by name, ID, surname, city, mobile..."
              style={{ flex: 1, padding: "7px 10px", fontSize: "0.84rem", background: "#FFFFFF", borderColor: "#F472B6" }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                style={{
                  border: "1px solid #F472B6",
                  background: "#FFFFFF",
                  color: "#881337",
                  borderRadius: 6,
                  padding: "5px 8px",
                  fontSize: "0.76rem",
                  fontWeight: 700,
                  cursor: "pointer"
                }}
                title="Clear search"
              >
                ✕
              </button>
            )}
          </div>
          <div style={{ padding: "4px 10px", fontSize: "0.7rem", fontWeight: 700, color: "#9D174D", background: "#FFFDF7", borderBottom: "1px solid #FCE7F3" }}>
            Showing {filtered.length} of {(profiles || []).length} candidates
          </div>
          <div style={{ maxHeight: 280, overflowY: "auto", background: "#FFFFFF" }}>
            {filtered.length === 0 ? (
              <div style={{ padding: 14, textAlign: "center", fontSize: "0.82rem", color: "#9D174D" }}>
                No matching candidates found.
              </div>
            ) : (
              filtered.map((p, idx) => {
                const isSel = p.profileId === value;
                return (
                  <button
                    key={p.profileId}
                    type="button"
                    onClick={() => {
                      onChange(p.profileId);
                      setOpen(false);
                      setQuery("");
                    }}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "9px 12px",
                      border: "none",
                      borderBottom: "1px solid #FCE7F3",
                      background: isSel ? "#FCE7F3" : idx % 2 === 0 ? "#FFFFFF" : "#FFFBEB",
                      color: isSel ? "#881337" : "#1F2937",
                      fontWeight: isSel ? 800 : 600,
                      fontSize: "0.84rem",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {formatLabel(p)}
                    </span>
                    {isSel && <span style={{ color: "#BE185D", fontWeight: 800, flexShrink: 0 }}>✓</span>}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const DEFAULT_COMPOSITE_SUBFIELDS = [
  { label: "Name", labelGu: "નામ", type: "text", masterKey: "", supportTableId: "", sourceColumn: "", options: [], allowOther: false, hidden: false, syncToField: "" },
  { label: "Father Name", labelGu: "પિતાનું નામ", type: "text", masterKey: "", supportTableId: "", sourceColumn: "", options: [], allowOther: false, hidden: false, syncToField: "" },
  { label: "Surname", labelGu: "અટક", type: "dropdown", masterKey: "surnames", supportTableId: "", sourceColumn: "", options: [], allowOther: true, hidden: false, syncToField: "" }
];

const normalizeCompositeSubFields = (rawList) => {
  if (!Array.isArray(rawList) || rawList.length < 2) {
    return DEFAULT_COMPOSITE_SUBFIELDS.map((s) => ({ ...s, options: [...s.options] }));
  }
  return rawList.map((item, idx) => {
    if (typeof item === "string") {
      return {
        label: item.trim() || `Part ${idx + 1}`,
        labelGu: "",
        type: "text",
        masterKey: "",
        supportTableId: "",
        sourceColumn: "",
        options: [],
        allowOther: false,
        hidden: false,
        syncToField: ""
      };
    }
    return {
      label: String(item?.label || "").trim() || `Part ${idx + 1}`,
      labelGu: String(item?.labelGu || "").trim(),
      type: item?.type === "dropdown" ? "dropdown" : "text",
      masterKey: item?.masterKey || "",
      supportTableId: item?.supportTableId || "",
      sourceColumn: item?.sourceColumn || "",
      options: Array.isArray(item?.options) ? [...item.options] : [],
      inlineOptionsText: Array.isArray(item?.options) ? item.options.join(", ") : item?.inlineOptionsText || "",
      allowOther: Boolean(item?.allowOther),
      hidden: Boolean(item?.hidden),
      syncToField: item?.syncToField || ""
    };
  });
};

// Reusable Multi-Part / Composite Sub-Fields Input (e.g. Name + Father Name + Surname → combined formatted string)
function CompositeSubFieldsInput({
  value = "",
  onChange,
  subFields = DEFAULT_COMPOSITE_SUBFIELDS,
  separator = " ",
  autoTitleCase = true,
  required = false,
  resolveSubFieldOptions,
  lang = "en"
}) {
  const allItems = normalizeCompositeSubFields(subFields);
  const visibleOnly = allItems.filter((it) => !it.hidden);
  const items = visibleOnly.length > 0 ? visibleOnly : allItems;
  const sep = separator !== undefined && separator !== null ? String(separator) : " ";

  const toTitleCase = (str) =>
    String(str || "")
      .trim()
      .replace(/\s+/g, " ")
      .replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());

  const formatPartForCombine = (rawVal, idx) => {
    const clean = String(rawVal || "").trim();
    if (!clean) return "";
    const subCfg = items[idx];
    if (subCfg?.type === "dropdown") {
      if (subCfg.allowOther && typeof resolveSubFieldOptions === "function") {
        const opts = resolveSubFieldOptions(subCfg) || [];
        const base = clean.replace(/^OT-/i, "").replace(/\s*\*$/, "").trim();
        if (!base) return "";
        const matched = opts.find((o) => String(o).toLowerCase() === base.toLowerCase());
        return matched || `OT-${autoTitleCase ? toTitleCase(base) : base}`;
      }
      return clean;
    }
    return autoTitleCase ? toTitleCase(clean) : clean;
  };

  const combine = (arr) =>
    arr
      .map((p, idx) => formatPartForCombine(p, idx))
      .filter(Boolean)
      .join(sep);

  const splitValue = (str) => {
    const clean = String(str || "").trim();
    const out = Array(items.length).fill("");
    if (!clean) return out;
    if (sep.trim()) {
      const chunks = clean.split(sep.trim()).map((s) => s.trim());
      for (let i = 0; i < items.length; i++) {
        out[i] = i === items.length - 1 ? chunks.slice(i).join(sep) : chunks[i] || "";
      }
      return out;
    }
    const tokens = clean.split(/\s+/).filter(Boolean);
    if (tokens.length <= items.length) {
      tokens.forEach((tk, i) => {
        out[i] = tk;
      });
    } else if (items.length === 2) {
      out[0] = tokens.slice(0, -1).join(" ");
      out[1] = tokens[tokens.length - 1];
    } else {
      out[0] = tokens[0];
      out[items.length - 1] = tokens[tokens.length - 1];
      const middleTokens = tokens.slice(1, -1);
      const midSlots = items.length - 2;
      for (let m = 0; m < midSlots; m++) {
        out[m + 1] = m === midSlots - 1 ? middleTokens.slice(m).join(" ") : middleTokens[m] || "";
      }
    }
    return out;
  };

  const [parts, setParts] = useState(() => splitValue(value));
  const subSig = items.map((it) => `${it.label}:${it.type}:${it.masterKey}:${it.supportTableId}`).join("|");

  useEffect(() => {
    const currentCombined = combine(parts);
    const incoming = String(value || "").trim();
    if (incoming !== currentCombined) {
      setParts(splitValue(incoming));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, subSig, sep, autoTitleCase]);

  const buildSyncedMap = (arr) => {
    const map = {};
    items.forEach((subCfg, idx) => {
      if (subCfg?.syncToField) {
        map[subCfg.syncToField] = formatPartForCombine(arr[idx], idx);
      }
    });
    return map;
  };

  const handlePartChange = (idx, nextText) => {
    const nextParts = [...parts];
    while (nextParts.length < items.length) nextParts.push("");
    nextParts[idx] = nextText;
    setParts(nextParts);
    onChange(combine(nextParts), buildSyncedMap(nextParts));
  };

  const handlePartBlur = (idx) => {
    if (!autoTitleCase || items[idx]?.type === "dropdown") return;
    const nextParts = [...parts];
    nextParts[idx] = toTitleCase(nextParts[idx] || "");
    setParts(nextParts);
    onChange(combine(nextParts), buildSyncedMap(nextParts));
  };

  const combinedPreview = combine(parts);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div
        className="mat-composite-grid"
        style={{ "--mat-sub-cols": items.length }}
      >
        {items.map((subCfg, idx) => {
          const opts =
            subCfg.type === "dropdown" && typeof resolveSubFieldOptions === "function"
              ? resolveSubFieldOptions(subCfg)
              : subCfg.options || [];
          const subDisplayLabel = getSubFieldDisplayLabel(subCfg, lang);
          return (
            <div key={`${subCfg.label}_${idx}`} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <span style={{ fontSize: "0.7rem", fontWeight: 600, color: "#475569" }}>
                {subDisplayLabel} {required ? "*" : ""}
              </span>
              {subCfg.type === "dropdown" ? (
                <MasterSelectInput
                  value={parts[idx] || ""}
                  onChange={(nextVal) => handlePartChange(idx, nextVal)}
                  options={opts}
                  required={required}
                  placeholder={subDisplayLabel}
                  allowOther={Boolean(subCfg.allowOther)}
                  lang={lang}
                />
              ) : (
                <input
                  type="text"
                  className="mat-input"
                  required={required}
                  placeholder={subDisplayLabel}
                  value={parts[idx] || ""}
                  onChange={(e) => handlePartChange(idx, e.target.value)}
                  onBlur={() => handlePartBlur(idx)}
                />
              )}
            </div>
          );
        })}
      </div>
      {combinedPreview && (
        <div
          style={{
            fontSize: "0.72rem",
            color: "#0D4B5E",
            background: "#F0F9FF",
            border: "1px solid #BAE6FD",
            borderRadius: 6,
            padding: "3px 8px",
            fontWeight: 600
          }}
        >
          ✓ {(MATRIMONY_TRANSLATIONS[lang] || MATRIMONY_TRANSLATIONS.en).savedAs || "Saved as:"}{" "}
          <strong>{combinedPreview}</strong>
        </div>
      )}
    </div>
  );
}

export default function MatrimonyPage({ onBack, lang: propLang, onToggleLang }) {
  const [lang, setLang] = useState(() => {
    if (propLang === "gu" || propLang === "en") return propLang;
    try {
      return (
        localStorage.getItem("community_portal_lang") ||
        localStorage.getItem("matrimony_lang") ||
        "en"
      );
    } catch {
      return "en";
    }
  });

  useEffect(() => {
    if (propLang === "gu" || propLang === "en") {
      setLang(propLang);
    }
  }, [propLang]);

  const handleSetLang = (nextLang) => {
    const resolved = nextLang === "gu" ? "gu" : "en";
    if (resolved === lang) return;
    setLang(resolved);
    try {
      localStorage.setItem("matrimony_lang", resolved);
      localStorage.setItem("community_portal_lang", resolved);
    } catch {}
    if (typeof onToggleLang === "function" && propLang !== resolved) {
      onToggleLang();
    }
  };

  const handleToggleLanguage = () => handleSetLang(lang === "en" ? "gu" : "en");

  const t = MATRIMONY_TRANSLATIONS[lang] || MATRIMONY_TRANSLATIONS.en;

  const [store, setStore] = useState(DEFAULT_MATRIMONY_DATA);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Reusable Our Team & Photo Gallery linkage
  const {
    mainConfig,
    setMainConfig,
    linkConfig: matrimonyLinks,
    portalView: matrimonyInitialView
  } = usePortalLinks("matrimony");

  useEffect(() => {
    if (matrimonyInitialView === "team" && matrimonyLinks.showTeam) setActiveTab("portalTeam");
    else if (matrimonyInitialView === "gallery" && matrimonyLinks.showGallery) setActiveTab("portalGallery");
  }, [matrimonyInitialView, matrimonyLinks.showTeam, matrimonyLinks.showGallery]);

  // Admin auth + Main Portal Access Control roles
  const [adminAuth, setAdminAuth] = useState(() => getStoredAdminAuth());
  const [accessRoles, setAccessRoles] = useState(() => getStoredAccessRoles());
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);

  // Instantly sync Admin & Access Control state whenever user signs in/out via CommunityShell sidebar or another tab
  useEffect(() => {
    const syncAuthFromShell = () => {
      const nextAuth = getStoredAdminAuth();
      const nextRoles = getStoredAccessRoles();
      setAdminAuth((prev) => {
        const prevKey = `${prev?.email || ""}|${prev?.idToken || ""}`;
        const nextKey = `${nextAuth?.email || ""}|${nextAuth?.idToken || ""}`;
        return prevKey === nextKey ? prev : nextAuth;
      });
      setAccessRoles(nextRoles);
      try {
        setPublicAuthToken(localStorage.getItem("trustPublicAuthToken") || "");
        setPublicUser(JSON.parse(localStorage.getItem("trustPublicProfile") || "null"));
      } catch {}
    };
    window.addEventListener("trust-auth-changed", syncAuthFromShell);
    window.addEventListener("storage", syncAuthFromShell);
    window.addEventListener("focus", syncAuthFromShell);
    return () => {
      window.removeEventListener("trust-auth-changed", syncAuthFromShell);
      window.removeEventListener("storage", syncAuthFromShell);
      window.removeEventListener("focus", syncAuthFromShell);
    };
  }, []);

  // Public Member Auth (reuses main portal's SMS OTP UserLoginModal & session)
  const [publicAuthToken, setPublicAuthToken] = useState(() => {
    try {
      return localStorage.getItem("trustPublicAuthToken") || "";
    } catch {
      return "";
    }
  });
  const [publicUser, setPublicUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("trustPublicProfile") || "null");
    } catch {
      return null;
    }
  });
  const [showPublicLogin, setShowPublicLogin] = useState(false);
  const [pendingLoginAction, setPendingLoginAction] = useState(null);
  const isPublicLoggedIn = Boolean(publicAuthToken && publicUser);
  const isAdmin = Boolean(
    (adminAuth?.email && hasMatrimonyAdminAccess(adminAuth.email, accessRoles)) ||
    (isPublicLoggedIn && publicUser?.email && hasMatrimonyAdminAccess(publicUser.email, accessRoles))
  );
  const isSignedInWithoutMatrimonyAdmin = Boolean(
    adminAuth?.email && !hasMatrimonyAdminAccess(adminAuth.email, accessRoles)
  );
  const isAuthenticatedForAction = isAdmin || isPublicLoggedIn;

  const handlePublicLoginSuccess = (token, profile) => {
    setPublicAuthToken(token || "");
    setPublicUser(profile || null);
    try {
      if (token) localStorage.setItem("trustPublicAuthToken", token);
      if (profile) localStorage.setItem("trustPublicProfile", JSON.stringify(profile));
    } catch {
      // ignore storage errors
    }
    // Pre-fill mobile/email in biodata form if currently blank
    setForm((prev) => ({
      ...prev,
      mobile: prev.mobile || profile?.mobile || "",
      email: prev.email || profile?.email || ""
    }));
    // Execute pending action (e.g. Request Info or Submit Biodata) immediately after login
    if (pendingLoginAction?.type === "request" && pendingLoginAction.profile) {
      setContactModalProfile(pendingLoginAction.profile);
      setContactSent(false);
      setContactForm((prev) => ({
        ...prev,
        name: prev.name || profile?.name || "",
        mobile: prev.mobile || profile?.mobile || ""
      }));
    } else if (pendingLoginAction?.type === "register") {
      setActiveTab("register");
    }
    setPendingLoginAction(null);
    setShowPublicLogin(false);
  };

  const handlePublicLogout = () => {
    setPublicAuthToken("");
    setPublicUser(null);
    try {
      localStorage.removeItem("trustPublicAuthToken");
      localStorage.removeItem("trustPublicProfile");
    } catch {
      // ignore
    }
  };

  // Active tab
  const [activeTab, setActiveTab] = useState("dashboard");
  const [mobileTabsExpanded, setMobileTabsExpanded] = useState(false);

  // Public / Directory filters (multi-select arrays; empty = All)
  const [filterGender, setFilterGender] = useState("All");
  const [filterAgeBuckets, setFilterAgeBuckets] = useState([]);
  const [filterMinAge, setFilterMinAge] = useState("");
  const [filterMaxAge, setFilterMaxAge] = useState("");
  const [filterSurnames, setFilterSurnames] = useState([]);
  const [filterEducations, setFilterEducations] = useState([]);
  const [filterOccupations, setFilterOccupations] = useState([]);
  const [filterCities, setFilterCities] = useState([]);
  const [filterVillages, setFilterVillages] = useState([]);
  const [filterMaritals, setFilterMaritals] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");

  // Admin filters
  const [adminStatusFilter, setAdminStatusFilter] = useState("all");
  const [adminGenderFilter, setAdminGenderFilter] = useState("All");
  const [adminSearch, setAdminSearch] = useState("");

  // Admin 3-Column Matchmaker state (multi-select arrays; empty = All)
  const [matchBaseId, setMatchBaseId] = useState("");
  const [matchSelectedId, setMatchSelectedId] = useState("");
  const [matchCheckedIds, setMatchCheckedIds] = useState([]);
  const [matchShareNotice, setMatchShareNotice] = useState("");

  // Admin Closed / Engaged Status Management state
  const [closedCandidateId, setClosedCandidateId] = useState("");
  const [closedType, setClosedType] = useState("engaged_app"); // "engaged_app" | "engaged_outside"
  const [closedPartnerId, setClosedPartnerId] = useState("");
  const [closedOutsideName, setClosedOutsideName] = useState("");
  const [closedDate, setClosedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [closedNote, setClosedNote] = useState("");
  const [closedSearch, setClosedSearch] = useState("");
  const [closedFeedback, setClosedFeedback] = useState("");
  const [menuReorderOpen, setMenuReorderOpen] = useState(false);
  const [menuOrderDraft, setMenuOrderDraft] = useState([]);
  const [formViewMode, setFormViewMode] = useState("split"); // "split" (default bilingual) | "labels"
  const [bilingualLabelsDraft, setBilingualLabelsDraft] = useState(null);
  const [bilingualLabelsSavedMsg, setBilingualLabelsSavedMsg] = useState("");
  const [autoTranslateEnabled, setAutoTranslateEnabled] = useState(true);
  const [bilingualPrimaryLang, setBilingualPrimaryLang] = useState(() => (lang === "gu" ? "gu" : "en")); // "en" | "gu"

  useEffect(() => {
    setBilingualPrimaryLang(lang === "gu" ? "gu" : "en");
  }, [lang]);
  const [translatingFields, setTranslatingFields] = useState({});
  const autoTranslateTimersRef = useRef({});
  const autoTranslateSeqRef = useRef({});

  const scheduleAutoTranslate = (timerKey, sourceText, direction, applyResult) => {
    if (!autoTranslateEnabled) return;
    if (autoTranslateTimersRef.current[timerKey]) {
      clearTimeout(autoTranslateTimersRef.current[timerKey]);
    }
    const trimmed = String(sourceText || "").trim();
    if (!trimmed) {
      applyResult("");
      setTranslatingFields((prev) => {
        if (!prev[timerKey]) return prev;
        const next = { ...prev };
        delete next[timerKey];
        return next;
      });
      return;
    }
    const nextSeq = (autoTranslateSeqRef.current[timerKey] || 0) + 1;
    autoTranslateSeqRef.current[timerKey] = nextSeq;
    setTranslatingFields((prev) => ({ ...prev, [timerKey]: true }));

    autoTranslateTimersRef.current[timerKey] = setTimeout(async () => {
      try {
        const targetLang = direction === "enToGu" ? "gu" : "en";
        const sourceLang = direction === "enToGu" ? "en" : "gu";
        const translated = await translateMatrimonyText(trimmed, targetLang, sourceLang);
        if (autoTranslateSeqRef.current[timerKey] === nextSeq && translated) {
          applyResult(translated);
        }
      } catch {
        // Silent fallback if offline
      } finally {
        if (autoTranslateSeqRef.current[timerKey] === nextSeq) {
          setTranslatingFields((prev) => {
            const next = { ...prev };
            delete next[timerKey];
            return next;
          });
        }
      }
    }, 450);
  };

  useEffect(() => {
    const timers = autoTranslateTimersRef.current;
    return () => {
      Object.values(timers).forEach((id) => clearTimeout(id));
    };
  }, []);
  const [matchGender, setMatchGender] = useState("Opposite");
  const [matchAgeBuckets, setMatchAgeBuckets] = useState([]);
  const [matchMinAge, setMatchMinAge] = useState("");
  const [matchMaxAge, setMatchMaxAge] = useState("");
  const [matchSurnames, setMatchSurnames] = useState([]);
  const [matchEducations, setMatchEducations] = useState([]);
  const [matchOccupations, setMatchOccupations] = useState([]);
  const [matchCities, setMatchCities] = useState([]);
  const [matchVillages, setMatchVillages] = useState([]);
  const [matchDiets, setMatchDiets] = useState([]);
  const [matchHeights, setMatchHeights] = useState([]);
  const [matchMosals, setMatchMosals] = useState([]);
  const [matchGotras, setMatchGotras] = useState([]);
  const [matchCompanies, setMatchCompanies] = useState([]);
  const [matchIncomes, setMatchIncomes] = useState([]);
  const [matchManagedBys, setMatchManagedBys] = useState([]);
  const [matchPaymentFilter, setMatchPaymentFilter] = useState("All");
  const [matchPhotoFilter, setMatchPhotoFilter] = useState("All");
  const [matchExcludeSameSurname, setMatchExcludeSameSurname] = useState(true);
  const [matchMaritals, setMatchMaritals] = useState([]);
  const [matchNriFilter, setMatchNriFilter] = useState("All");
  const [matchStatusFilter, setMatchStatusFilter] = useState("approved");
  const [matchSearch, setMatchSearch] = useState("");
  const [matchCustomFilters, setMatchCustomFilters] = useState({});
  const [showMoreMatchFilters, setShowMoreMatchFilters] = useState(false);

  const activeMasterData = store.masterData || DEFAULT_MASTER_DATA;
  const activeMasterTables = useMemo(
    () => (store.masterTables && typeof store.masterTables === "object" ? store.masterTables : {}),
    [store.masterTables]
  );
  const activeSupportTables = useMemo(
    () => (Array.isArray(store.supportTables) ? store.supportTables : []),
    [store.supportTables]
  );
  const activeCustomFields = useMemo(
    () => (Array.isArray(store.customFields) ? store.customFields : []),
    [store.customFields]
  );
  const expandedCustomDescriptors = useMemo(
    () =>
      expandCustomFieldDescriptors(
        activeCustomFields,
        activeSupportTables,
        activeMasterTables,
        store.formFieldConfig || {}
      ),
    [activeCustomFields, activeSupportTables, activeMasterTables, store.formFieldConfig]
  );
  const publicCustomColumns = useMemo(
    () => expandedCustomDescriptors.filter((d) => d.visibility === "public" && d.type !== "file"),
    [expandedCustomDescriptors]
  );

  // Registration Form state
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingProfileId, setEditingProfileId] = useState(null);
  const [selfEditMode, setSelfEditMode] = useState(false);
  const [selfEditError, setSelfEditError] = useState("");
  const [selfEditClosed, setSelfEditClosed] = useState(false);
  const selfEditHandledRef = useRef(false);
  const [editingReturnTab, setEditingReturnTab] = useState("adminProfiles");
  const [adminEditNote, setAdminEditNote] = useState("");
  const [adminEditSavedMsg, setAdminEditSavedMsg] = useState("");
  const [formError, setFormError] = useState("");
  const [validationErrors, setValidationErrors] = useState({});
  const [submittedProfileId, setSubmittedProfileId] = useState("");
  const [submittedProfileObj, setSubmittedProfileObj] = useState(null);
  const [reorderMode, setReorderMode] = useState(false);
  const [orderDraft, setOrderDraft] = useState({});
  const [fieldConfigDraft, setFieldConfigDraft] = useState({});
  const [editingFieldKey, setEditingFieldKey] = useState(null);
  const [dragFieldInfo, setDragFieldInfo] = useState(null);
  const [dragOverInfo, setDragOverInfo] = useState(null);
  const [orderSavedMsg, setOrderSavedMsg] = useState("");
  const [showQuickAddField, setShowQuickAddField] = useState(false);
  const [editingModalFieldKey, setEditingModalFieldKey] = useState(null);
  const [showResetLayoutModal, setShowResetLayoutModal] = useState(false);
  const [resetPass1, setResetPass1] = useState("");
  const [resetPass2, setResetPass2] = useState("");
  const [resetPassError, setResetPassError] = useState("");
  const [resetPassVerifying, setResetPassVerifying] = useState(false);
  const [showSectionModal, setShowSectionModal] = useState(false);
  const [editingSectionId, setEditingSectionId] = useState(null);
  const [sectionTitleEn, setSectionTitleEn] = useState("");
  const [sectionTitleGu, setSectionTitleGu] = useState("");
  const [submitCollapsedSections, setSubmitCollapsedSections] = useState({});
  const [matcherOpenSections, setMatcherOpenSections] = useState(() => {
    const isMobile = typeof window !== "undefined" && window.innerWidth <= 768;
    return {
      filters: true,
      base: !isMobile,
      list: true,
      target: true
    };
  });
  const [quickFieldDraft, setQuickFieldDraft] = useState({
    labelEn: "",
    labelGu: "",
    placeholder: "",
    section: "personal",
    type: "dropdown",
    masterKey: "",
    supportTableId: "",
    sourceColumn: "",
    extractColumns: [],
    showExtractedOnForm: false,
    allowOther: false,
    inlineOptionsText: "",
    subFieldsConfig: normalizeCompositeSubFields(DEFAULT_COMPOSITE_SUBFIELDS),
    subFieldSeparator: " ",
    autoTitleCase: true,
    required: false,
    visibility: "public",
    filterable: true
  });

  // Modals
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const [contactModalProfile, setContactModalProfile] = useState(null);
  const [contactForm, setContactForm] = useState({ name: "", mobile: "", senderProfileId: "", message: "" });
  const [contactSent, setContactSent] = useState(false);

  const [adminViewProfile, setAdminViewProfile] = useState(null);
  const [adminActionPopupProfile, setAdminActionPopupProfile] = useState(null);
  const [editLinkTargetMobile, setEditLinkTargetMobile] = useState("");

  // Admin Settings Draft
  const [settingsDraft, setSettingsDraft] = useState(DEFAULT_MATRIMONY_DATA.settings);
  useEffect(() => {
    setActivePdfFooterSettings(store?.settings || DEFAULT_MATRIMONY_DATA.settings);
  }, [store?.settings]);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState("");
  const [testEmailStatus, setTestEmailStatus] = useState("");
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  // Persist language preference
  useEffect(() => {
    try {
      localStorage.setItem("matrimony_lang", lang);
    } catch {}
  }, [lang]);

  // Initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      await ensureMatrimonyStorageConfigLoaded();
      if (mounted) setAccessRoles(getStoredAccessRoles());
      const { data } = await loadMatrimonyData();
      if (mounted) {
        setStore(data);
        setSettingsDraft(data.settings);
        setAccessRoles(getStoredAccessRoles());
        setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshData = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const { data } = await loadMatrimonyData(adminAuth?.idToken || "");
      setStore(data);
      setSettingsDraft(data.settings);
    } catch {}
    setRefreshing(false);
  };

  // Auto-refresh latest data when tab regains focus (so mobile submissions appear immediately on Desktop)
  useEffect(() => {
    const handleFocusRefresh = async () => {
      if (reorderMode || editingProfileId || saving) return;
      try {
        const res = await loadMatrimonyData(adminAuth?.idToken || "");
        if (res?.data && res.source !== "local" && res.source !== "seeded") {
          setStore(res.data);
          setSettingsDraft(res.data.settings);
        }
      } catch {}
    };
    window.addEventListener("focus", handleFocusRefresh);
    return () => window.removeEventListener("focus", handleFocusRefresh);
  }, [reorderMode, editingProfileId, saving, adminAuth?.idToken]);

  const persistStore = async (nextData) => {
    setSaving(true);
    setStore(nextData);
    const res = await saveMatrimonyData(nextData, adminAuth?.idToken || "");
    setStore(res.data);
    setSaving(false);
    return res;
  };

  // Approved active profiles (used for public dashboard, age distribution, surname table, public directory)
  const approvedProfiles = useMemo(
    () => (store.profiles || []).filter((p) => p.status === "approved"),
    [store.profiles]
  );

  // KPIs
  const kpis = useMemo(() => {
    const all = store.profiles || [];
    const approved = approvedProfiles;
    const male = approved.filter((p) => p.gender === "Male").length;
    const female = approved.filter((p) => p.gender === "Female").length;
    const pending = all.filter((p) => p.status === "pending").length;
    const married = all.filter((p) => p.status === "married").length;
    const engagedApp = all.filter((p) => p.status === "engaged_app").length;
    const engagedOutside = all.filter((p) => p.status === "engaged_outside").length;
    const totalClosed = engagedApp + engagedOutside + married;
    const surnameSet = new Set(approved.map((p) => (p.surname || "").trim().toUpperCase()).filter(Boolean));
    const openRequests = (store.contactRequests || []).filter((r) => r.status !== "closed").length;
    return {
      totalActive: approved.length,
      male,
      female,
      surnamesCount: surnameSet.size,
      pending,
      married,
      engagedApp,
      engagedOutside,
      totalClosed,
      openRequests
    };
  }, [store.profiles, store.contactRequests, approvedProfiles]);

  // Age-wise breakdown (Male vs Female)
  const ageBreakdown = useMemo(() => {
    return AGE_BUCKETS.map((b) => {
      let male = 0;
      let female = 0;
      for (const p of approvedProfiles) {
        const age = calculateAge(p.dob);
        if (age !== null && age >= b.min && age <= b.max) {
          if (p.gender === "Male") male++;
          else if (p.gender === "Female") female++;
        }
      }
      return { ...b, male, female, total: male + female };
    });
  }, [approvedProfiles]);

  // Surname-wise summary table (Both Male & Female)
  const surnameSummary = useMemo(() => {
    const map = new Map();
    for (const p of approvedProfiles) {
      const raw = (p.surname || "Other").trim();
      const key = raw.toUpperCase();
      if (!map.has(key)) {
        map.set(key, { surname: raw, male: 0, female: 0, total: 0 });
      }
      const entry = map.get(key);
      if (p.gender === "Male") entry.male++;
      else if (p.gender === "Female") entry.female++;
      entry.total++;
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total || a.surname.localeCompare(b.surname));
  }, [approvedProfiles]);

  // Helper to build sorted multi-select options with counts
  const buildFacetOptions = (list, field) => {
    const map = new Map();
    for (const p of list || []) {
      const raw = String(p?.[field] || "").trim();
      if (!raw) continue;
      const key = raw.toUpperCase();
      if (!map.has(key)) map.set(key, { value: raw, label: raw, count: 0 });
      map.get(key).count++;
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  };

  const matchesMulti = (selectedArr, fieldVal) => {
    if (!selectedArr || selectedArr.length === 0) return true;
    const norm = String(fieldVal || "").trim().toUpperCase();
    return selectedArr.some((s) => String(s).trim().toUpperCase() === norm);
  };

  const matchesAgeBuckets = (selectedBucketIds, age) => {
    if (!selectedBucketIds || selectedBucketIds.length === 0) return true;
    if (age === null) return false;
    return selectedBucketIds.some((id) => {
      const b = AGE_BUCKETS.find((x) => x.id === id);
      return b && age >= b.min && age <= b.max;
    });
  };

  // Public facet options (from approved profiles)
  const publicFacets = useMemo(
    () => ({
      surnames: buildFacetOptions(approvedProfiles, "surname"),
      educations: buildFacetOptions(approvedProfiles, "education"),
      occupations: buildFacetOptions(approvedProfiles, "occupation"),
      cities: buildFacetOptions(approvedProfiles, "city"),
      villages: buildFacetOptions(approvedProfiles, "nativeVillage"),
      maritals: buildFacetOptions(approvedProfiles, "maritalStatus")
    }),
    [approvedProfiles]
  );

  // Admin matchmaker facet options (from all profiles — covers every column)
  const adminFacets = useMemo(
    () => ({
      surnames: buildFacetOptions(store.profiles || [], "surname"),
      educations: buildFacetOptions(store.profiles || [], "education"),
      occupations: buildFacetOptions(store.profiles || [], "occupation"),
      cities: buildFacetOptions(store.profiles || [], "city"),
      villages: buildFacetOptions(store.profiles || [], "nativeVillage"),
      maritals: buildFacetOptions(store.profiles || [], "maritalStatus"),
      diets: buildFacetOptions(store.profiles || [], "diet"),
      heights: buildFacetOptions(store.profiles || [], "height"),
      mosals: buildFacetOptions(store.profiles || [], "mosal"),
      gotras: buildFacetOptions(store.profiles || [], "gotra"),
      companies: buildFacetOptions(store.profiles || [], "company"),
      incomes: buildFacetOptions(store.profiles || [], "income"),
      managedBys: buildFacetOptions(store.profiles || [], "managedBy")
    }),
    [store.profiles]
  );

  const moreMatchFiltersActiveCount = useMemo(() => {
    let n = 0;
    if (matchOccupations.length) n++;
    if (matchVillages.length) n++;
    if (matchMaritals.length) n++;
    if (matchDiets.length) n++;
    if (matchHeights.length) n++;
    if (matchMosals.length) n++;
    if (matchGotras.length) n++;
    if (matchCompanies.length) n++;
    if (matchIncomes.length) n++;
    if (matchManagedBys.length) n++;
    if (matchMinAge !== "" || matchMaxAge !== "") n++;
    if (matchNriFilter !== "All") n++;
    if (matchStatusFilter !== "approved") n++;
    if (matchPaymentFilter !== "All") n++;
    if (matchPhotoFilter !== "All") n++;
    for (const arr of Object.values(matchCustomFilters || {})) {
      if (Array.isArray(arr) && arr.length > 0) n++;
    }
    return n;
  }, [
    matchOccupations,
    matchVillages,
    matchMaritals,
    matchDiets,
    matchHeights,
    matchMosals,
    matchGotras,
    matchCompanies,
    matchIncomes,
    matchManagedBys,
    matchMinAge,
    matchMaxAge,
    matchNriFilter,
    matchStatusFilter,
    matchPaymentFilter,
    matchPhotoFilter,
    matchCustomFilters
  ]);

  // Filtered Public Profiles (Restricted: only approved, no name/mobile/photo exposed)
  const filteredPublicProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minA = filterMinAge !== "" ? Number(filterMinAge) : null;
    const maxA = filterMaxAge !== "" ? Number(filterMaxAge) : null;

    return approvedProfiles.filter((p) => {
      if (filterGender !== "All" && p.gender !== filterGender) return false;
      if (!matchesMulti(filterSurnames, p.surname)) return false;
      if (!matchesMulti(filterEducations, p.education)) return false;
      if (!matchesMulti(filterOccupations, p.occupation)) return false;
      if (!matchesMulti(filterCities, p.city)) return false;
      if (!matchesMulti(filterVillages, p.nativeVillage)) return false;
      if (!matchesMulti(filterMaritals, p.maritalStatus)) return false;

      const age = calculateAge(p.dob);
      if (minA !== null && (age === null || age < minA)) return false;
      if (maxA !== null && (age === null || age > maxA)) return false;
      if (minA === null && maxA === null && !matchesAgeBuckets(filterAgeBuckets, age)) return false;

      if (q) {
        // Notice: deliberately do NOT match against fullName or mobile in public search so private fields cannot be probed
        const searchable = [
          p.profileId,
          p.surname,
          p.education,
          p.occupation,
          p.city,
          p.nativeVillage,
          p.mosal,
          p.maritalStatus
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!searchable.includes(q)) return false;
      }
      return true;
    });
  }, [
    approvedProfiles,
    filterGender,
    filterAgeBuckets,
    filterMinAge,
    filterMaxAge,
    filterSurnames,
    filterEducations,
    filterOccupations,
    filterCities,
    filterVillages,
    filterMaritals,
    searchQuery
  ]);

  // Filtered Admin Profiles (Full access)
  const filteredAdminProfiles = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    return (store.profiles || []).filter((p) => {
      if (adminStatusFilter !== "all" && p.status !== adminStatusFilter) return false;
      if (adminGenderFilter !== "All" && p.gender !== adminGenderFilter) return false;
      if (q) {
        const searchable = [
          p.profileId,
          p.fullName,
          p.surname,
          p.mobile,
          p.email,
          p.city,
          p.nativeVillage,
          p.education,
          p.occupation,
          p.fatherName
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!searchable.includes(q)) return false;
      }
      return true;
    });
  }, [store.profiles, adminStatusFilter, adminGenderFilter, adminSearch]);

  // ── EXCEL-STYLE COLUMN DROPDOWN FILTER & SORT FOR ALL 4 TABLES ──
  const publicTableGetters = useMemo(() => {
    const map = {
      profileId: (p) => p.profileId || "",
      gender: (p) => p.gender || "",
      surname: (p) => p.surname || "",
      age: (p) => {
        const a = calculateAge(p.dob);
        return a !== null ? String(a) : "";
      },
      height: (p) => p.height || "",
      maritalStatus: (p) => p.maritalStatus || "",
      education: (p) => p.education || "",
      occupation: (p) => p.occupation || "",
      nativeVillage: (p) => p.nativeVillage || "",
      city: (p) => (p.city ? `${p.city}${p.isNri ? " (NRI)" : ""}` : "")
    };
    for (const col of publicCustomColumns) {
      map[`cf_${col.key}`] = (p) => {
        const raw = p.customFields?.[col.key];
        if (Array.isArray(raw)) return raw.join(", ");
        if (typeof raw === "boolean") return raw ? "Yes" : "No";
        return raw || "";
      };
    }
    return map;
  }, [publicCustomColumns]);

  const publicTable = useTableFilterSort(filteredPublicProfiles, publicTableGetters);

  const surnameTableGetters = useMemo(
    () => ({
      surname: (r) => r.surname || "",
      male: (r) => String(r.male ?? 0),
      female: (r) => String(r.female ?? 0),
      total: (r) => String(r.total ?? 0)
    }),
    []
  );
  const surnameTableState = useTableFilterSort(surnameSummary, surnameTableGetters);

  const adminProfilesGetters = useMemo(
    () => ({
      profileId: (p) => p.profileId || "",
      fullName: (p) => p.fullName || "",
      surname: (p) => p.surname || "",
      genderAge: (p) => {
        const a = calculateAge(p.dob);
        return `${p.gender || ""}${a !== null ? ` • ${a}` : ""}`;
      },
      mobile: (p) => p.mobile || "",
      eduCity: (p) => [p.education, p.city].filter(Boolean).join(" / "),
      status: (p) => p.status || "",
      submittedBy: (p) => p.submittedBy || "",
      updatedBy: (p) => p.updatedBy || "",
      verifiedBy: (p) => p.verifiedBy || "",
      approvedBy: (p) => p.approvedBy || ""
    }),
    []
  );
  const adminProfilesTable = useTableFilterSort(filteredAdminProfiles, adminProfilesGetters);

  const adminRequestsGetters = useMemo(
    () => ({
      date: (req) => (req.createdAt ? new Date(req.createdAt).toLocaleDateString() : ""),
      targetProfile: (req) => {
        const target = (store.profiles || []).find((p) => p.profileId === req.targetProfileId);
        return target ? `${req.targetProfileId} - ${target.fullName}` : `${req.targetProfileId || ""} ${req.targetSurname || ""}`.trim();
      },
      requesterName: (req) => req.requesterName || "",
      requesterMobile: (req) => req.requesterMobile || "",
      message: (req) => req.message || "",
      status: (req) => req.status || "open"
    }),
    [store.profiles]
  );
  const adminRequestsTable = useTableFilterSort(store.contactRequests || [], adminRequestsGetters);

  const resetPublicFilters = () => {
    setFilterGender("All");
    setFilterAgeBuckets([]);
    setFilterMinAge("");
    setFilterMaxAge("");
    setFilterSurnames([]);
    setFilterEducations([]);
    setFilterOccupations([]);
    setFilterCities([]);
    setFilterVillages([]);
    setFilterMaritals([]);
    setSearchQuery("");
  };

  // Base candidate (Column 1) — defaults to first profile if none picked yet
  const matchBaseProfile = useMemo(() => {
    const all = store.profiles || [];
    if (!all.length) return null;
    if (matchBaseId) {
      const found = all.find((p) => p.profileId === matchBaseId);
      if (found) return found;
    }
    return all.find((p) => p.status === "approved") || all[0];
  }, [store.profiles, matchBaseId]);

  // Proposed matching candidates (Column 2) using extended multi-select filters
  const matchCandidates = useMemo(() => {
    const all = store.profiles || [];
    const base = matchBaseProfile;
    const q = matchSearch.trim().toLowerCase();
    const minA = matchMinAge !== "" ? Number(matchMinAge) : null;
    const maxA = matchMaxAge !== "" ? Number(matchMaxAge) : null;

    return all.filter((p) => {
      if (base && p.profileId === base.profileId) return false;
      if (matchStatusFilter !== "all" && p.status !== matchStatusFilter) return false;

      if (matchGender === "Opposite" && base) {
        const opp = base.gender === "Male" ? "Female" : "Male";
        if (p.gender !== opp) return false;
      } else if (matchGender === "Male" || matchGender === "Female") {
        if (p.gender !== matchGender) return false;
      }

      if (
        matchExcludeSameSurname &&
        base?.surname &&
        (p.surname || "").trim().toUpperCase() === base.surname.trim().toUpperCase()
      ) {
        return false;
      }

      if (!matchesMulti(matchSurnames, p.surname)) return false;
      if (!matchesMulti(matchEducations, p.education)) return false;
      if (!matchesMulti(matchOccupations, p.occupation)) return false;
      if (!matchesMulti(matchCities, p.city)) return false;
      if (!matchesMulti(matchVillages, p.nativeVillage)) return false;
      if (!matchesMulti(matchMaritals, p.maritalStatus)) return false;
      if (!matchesMulti(matchDiets, p.diet)) return false;
      if (!matchesMulti(matchHeights, p.height)) return false;
      if (!matchesMulti(matchMosals, p.mosal)) return false;
      if (!matchesMulti(matchGotras, p.gotra)) return false;
      if (!matchesMulti(matchCompanies, p.company)) return false;
      if (!matchesMulti(matchIncomes, p.income)) return false;
      if (!matchesMulti(matchManagedBys, p.managedBy)) return false;

      if (matchPaymentFilter !== "All" && (p.paymentMode || "free") !== matchPaymentFilter) return false;
      if (matchPhotoFilter === "with" && !p.photo) return false;
      if (matchPhotoFilter === "without" && p.photo) return false;

      // Custom field multi-select filters (supports single values, booleans, and multiselect arrays)
      for (const [cfId, selArr] of Object.entries(matchCustomFilters || {})) {
        if (!Array.isArray(selArr) || selArr.length === 0) continue;
        const rawVal = p.customFields?.[cfId];
        if (Array.isArray(rawVal)) {
          const anyMatch = rawVal.some((item) => matchesMulti(selArr, String(item || "")));
          if (!anyMatch) return false;
        } else {
          const strVal = typeof rawVal === "boolean" ? (rawVal ? "Yes" : "No") : String(rawVal || "");
          if (!matchesMulti(selArr, strVal)) return false;
        }
      }

      if (matchNriFilter === "NRI" && !p.isNri) return false;
      if (matchNriFilter === "India" && p.isNri) return false;

      const age = calculateAge(p.dob);
      if (minA !== null && (age === null || age < minA)) return false;
      if (maxA !== null && (age === null || age > maxA)) return false;
      if (minA === null && maxA === null && !matchesAgeBuckets(matchAgeBuckets, age)) return false;

      if (q) {
        const searchable = [
          p.profileId,
          p.fullName,
          p.surname,
          p.education,
          p.occupation,
          p.company,
          p.city,
          p.nativeVillage,
          p.mosal,
          p.gotra,
          p.fatherName,
          p.mobile
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!searchable.includes(q)) return false;
      }
      return true;
    });
  }, [
    store.profiles,
    matchBaseProfile,
    matchStatusFilter,
    matchGender,
    matchExcludeSameSurname,
    matchSurnames,
    matchEducations,
    matchOccupations,
    matchCities,
    matchVillages,
    matchMaritals,
    matchDiets,
    matchHeights,
    matchMosals,
    matchGotras,
    matchCompanies,
    matchIncomes,
    matchManagedBys,
    matchPaymentFilter,
    matchPhotoFilter,
    matchCustomFilters,
    matchNriFilter,
    matchAgeBuckets,
    matchMinAge,
    matchMaxAge,
    matchSearch
  ]);

  // Selected proposed match (Column 3)
  const matchSelectedProfile = useMemo(() => {
    if (!matchCandidates.length) return null;
    if (matchSelectedId) {
      const found = matchCandidates.find((p) => p.profileId === matchSelectedId);
      if (found) return found;
    }
    return matchCandidates[0];
  }, [matchCandidates, matchSelectedId]);

  const resetMatchFilters = () => {
    setMatchGender("Opposite");
    setMatchAgeBuckets([]);
    setMatchMinAge("");
    setMatchMaxAge("");
    setMatchSurnames([]);
    setMatchEducations([]);
    setMatchOccupations([]);
    setMatchCities([]);
    setMatchVillages([]);
    setMatchDiets([]);
    setMatchHeights([]);
    setMatchMosals([]);
    setMatchGotras([]);
    setMatchCompanies([]);
    setMatchIncomes([]);
    setMatchManagedBys([]);
    setMatchPaymentFilter("All");
    setMatchPhotoFilter("All");
    setMatchCustomFilters({});
    setMatchExcludeSameSurname(true);
    setMatchMaritals([]);
    setMatchNriFilter("All");
    setMatchStatusFilter("approved");
    setMatchSearch("");
  };

  const openInMatcher = (profileId) => {
    setMatchBaseId(profileId);
    setMatchSelectedId("");
    setMatchCheckedIds([]);
    setMatchGender("Opposite");
    setActiveTab("adminMatcher");
  };

  const checkedMatchProfiles = useMemo(() => {
    if (!matchCheckedIds.length) return [];
    const set = new Set(matchCheckedIds);
    return matchCandidates.filter((p) => set.has(p.profileId));
  }, [matchCandidates, matchCheckedIds]);

  const toggleMatchChecked = (profileId) => {
    setMatchCheckedIds((prev) =>
      prev.includes(profileId) ? prev.filter((id) => id !== profileId) : [...prev, profileId]
    );
  };

  const flashMatchShareNotice = (msg) => {
    setMatchShareNotice(msg);
    setTimeout(() => setMatchShareNotice(""), 6000);
  };

  const handleLogMatchProposals = async (baseProfile, profilesToLog = [], channel = "Shortlisted / Manual") => {
    if (!isAdmin || !baseProfile?.profileId || !profilesToLog?.length) return;
    const nowIso = new Date().toISOString();
    const actor = getCurrentActorLabel();
    const existing = Array.isArray(store.matchProposals) ? [...store.matchProposals] : [];
    let addedOrUpdated = 0;

    for (const target of profilesToLog) {
      if (!target?.profileId || target.profileId === baseProfile.profileId) continue;
      const idx = existing.findIndex(
        (mp) => mp.toProfileId === baseProfile.profileId && mp.proposedProfileId === target.profileId
      );
      if (idx !== -1) {
        existing[idx] = {
          ...existing[idx],
          channel,
          informedAt: nowIso,
          informedBy: actor
        };
      } else {
        existing.unshift({
          id: `PROP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          toProfileId: baseProfile.profileId,
          proposedProfileId: target.profileId,
          channel,
          informedAt: nowIso,
          informedBy: actor,
          response: "pending",
          responseComment: "",
          respondedAt: "",
          updatedBy: actor
        });
      }
      addedOrUpdated++;
    }
    if (addedOrUpdated > 0) {
      await persistStore({
        ...store,
        matchProposals: existing
      });
    }
  };

  const handleUpdateMatchProposal = async (proposalId, patch = {}) => {
    if (!isAdmin || !proposalId) return;
    const nowIso = new Date().toISOString();
    const actor = getCurrentActorLabel();
    const existing = Array.isArray(store.matchProposals) ? store.matchProposals : [];
    const nextProposals = existing.map((mp) =>
      mp.id === proposalId
        ? {
            ...mp,
            ...patch,
            respondedAt: patch.response !== undefined ? nowIso : mp.respondedAt || nowIso,
            updatedBy: actor
          }
        : mp
    );
    await persistStore({
      ...store,
      matchProposals: nextProposals
    });
  };

  const handleDeleteMatchProposal = async (proposalId) => {
    if (!isAdmin || !proposalId) return;
    const existing = Array.isArray(store.matchProposals) ? store.matchProposals : [];
    const nextProposals = existing.filter((mp) => mp.id !== proposalId);
    await persistStore({
      ...store,
      matchProposals: nextProposals
    });
  };

  const handleSendMatchesWhatsAppText = (profilesToSend) => {
    if (!matchBaseProfile || !profilesToSend?.length) return;
    const res = openProposedMatchesWhatsAppText(
      matchBaseProfile,
      profilesToSend,
      activeCustomFields,
      activeSupportTables,
      activeMasterTables
    );
    if (res?.ok) {
      handleLogMatchProposals(matchBaseProfile, profilesToSend, "WhatsApp Text");
      flashMatchShareNotice(
        res.hasPhone
          ? `✅ Opened WhatsApp chat for ${matchBaseProfile.fullName} & logged ${profilesToSend.length} proposal(s) for tracking.`
          : `✅ Opened WhatsApp & logged ${profilesToSend.length} proposal(s). Select ${matchBaseProfile.fullName} in WhatsApp.`
      );
    }
  };

  const handleSendMatchesWhatsAppPdf = async (profilesToSend) => {
    if (!matchBaseProfile || !profilesToSend?.length) return;
    const res = await shareOrSendProposedMatchesPdf(
      matchBaseProfile,
      profilesToSend,
      activeCustomFields,
      activeSupportTables,
      activeMasterTables
    );
    if (res?.ok) {
      await handleLogMatchProposals(matchBaseProfile, profilesToSend, "WhatsApp PDF");
      if (res.mode === "native-share") {
        flashMatchShareNotice(`✅ Shared PDF (${res.fileName}) & logged ${profilesToSend.length} proposal(s) for tracking.`);
      } else {
        flashMatchShareNotice(
          `📄 Downloaded "${res.fileName}", opened WhatsApp for ${matchBaseProfile.fullName}, & logged ${profilesToSend.length} proposal(s)!`
        );
      }
    }
  };

  const handleSendMatchesWhatsAppImage = async (profilesToSend) => {
    if (!matchBaseProfile || !profilesToSend?.length) return;
    const res = await shareOrSendProposedMatchesImage(
      matchBaseProfile,
      profilesToSend,
      activeCustomFields,
      activeSupportTables,
      activeMasterTables
    );
    if (res?.ok) {
      await handleLogMatchProposals(matchBaseProfile, profilesToSend, "WhatsApp Image");
      if (res.mode === "native-share") {
        flashMatchShareNotice(`✅ Shared ${res.count || 1} biodata image(s) & logged ${profilesToSend.length} proposal(s) for tracking.`);
      } else {
        flashMatchShareNotice(
          `🖼️ Downloaded ${res.count || 1} biodata image(s), opened WhatsApp for ${matchBaseProfile.fullName}, & logged ${profilesToSend.length} proposal(s)!`
        );
      }
    }
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setSaving(true);
      const uploadedUrl = await uploadMatrimonyPhoto(file, adminAuth?.idToken || "");
      setForm((prev) => ({ ...prev, photo: uploadedUrl }));
    } catch {
      setFormError("Could not process image. Please try a JPG or PNG file.");
    } finally {
      setSaving(false);
    }
  };

  const getCurrentActorLabel = () => {
    if (isAdmin) return adminAuth?.name || adminAuth?.email || "Admin";
    if (publicUser?.name) return publicUser.name;
    if (publicUser?.mobile) return publicUser.mobile;
    return "Member";
  };

  const formatAuditDateTime = (iso) => {
    if (!iso) return "-";
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return String(iso);
    }
  };

  const handleSubmitProfile = async (e) => {
    e.preventDefault();
    setFormError("");
    setValidationErrors({});

    if (!isAuthenticatedForAction) {
      setPendingLoginAction({ type: "register" });
      setShowPublicLogin(true);
      return;
    }

    if (selfEditClosed && !isAdmin) {
      setSelfEditError(
        lang === "gu"
          ? "🔒 એડિટ વિકલ્પ બંધ છે (Edit option is closed). કૃપા કરીને એડમિનનો સંપર્ક કરો."
          : "🔒 Edit option is closed — This biodata edit link has been closed by the Admin."
      );
      return;
    }

    // Fallback: if Surname was synced/hidden and form.surname is empty, derive from composite Candidate Full Name if present
    let effectiveSurname = String(form.surname || "").trim();
    if (!effectiveSurname && activeFieldConfig?.fullName?.type === "composite") {
      const fnSubs = normalizeCompositeSubFields(activeFieldConfig.fullName.subFields).filter((s) => !s.hidden);
      const surIdx = fnSubs.findIndex(
        (s) => s.syncToField === "surname" || /surname/i.test(s.label || "")
      );
      const sep = activeFieldConfig.fullName.subFieldSeparator ?? " ";
      const rawName = String(form.fullName || "").trim();
      if (rawName && surIdx !== -1) {
        const parts = sep.trim() ? rawName.split(sep.trim()).map((x) => x.trim()) : rawName.split(/\s+/);
        if (surIdx === fnSubs.length - 1 && parts.length >= 2) {
          effectiveSurname = parts[parts.length - 1];
        } else if (parts[surIdx]) {
          effectiveSurname = parts[surIdx];
        }
      }
    }

    // Validate all visible required fields and collect missing keys for red highlight
    const missingMap = {};
    const BUILTIN_DEFAULT_REQ = {
      fullName: true,
      surname: true,
      gender: true,
      dob: true,
      maritalStatus: true,
      nativeVillage: true,
      city: true,
      mobile: true
    };
    const BUILTIN_LABEL_MAP = {
      fullName: getBuiltInLabel("fullName", t.lblFullName),
      surname: getBuiltInLabel("surname", t.lblSurname),
      gender: getBuiltInLabel("gender", t.lblGender),
      dob: getBuiltInLabel("dob", t.lblDob),
      height: getBuiltInLabel("height", t.lblHeight),
      maritalStatus: getBuiltInLabel("maritalStatus", t.lblMarital),
      diet: getBuiltInLabel("diet", t.lblDiet),
      photo: getBuiltInLabel("photo", t.lblPhoto),
      nativeVillage: getBuiltInLabel("nativeVillage", t.lblNativeVillage),
      mosalSurname: getBuiltInLabel("mosalSurname", t.lblMosalSurname),
      mosalVillage: getBuiltInLabel("mosalVillage", t.lblMosalVillage),
      mosal: getBuiltInLabel("mosal", t.lblMosal),
      gotra: getBuiltInLabel("gotra", t.lblGotra),
      city: getBuiltInLabel("city", t.lblCity),
      currentAddress: getBuiltInLabel("currentAddress", t.lblCurrentAddress),
      education: getBuiltInLabel("education", t.lblEducation),
      occupation: getBuiltInLabel("occupation", t.lblOccupation),
      company: getBuiltInLabel("company", t.lblCompany),
      income: getBuiltInLabel("income", t.lblIncome),
      fatherName: getBuiltInLabel("fatherName", t.lblFatherName),
      motherName: getBuiltInLabel("motherName", t.lblMotherName),
      siblings: getBuiltInLabel("siblings", t.lblSiblings),
      managedBy: getBuiltInLabel("managedBy", t.lblManagedBy),
      mobile: getBuiltInLabel("mobile", t.lblMobile),
      alternateMobile: getBuiltInLabel("alternateMobile", "Alternate Mobile Number"),
      email: getBuiltInLabel("email", t.lblEmail),
      notes: getBuiltInLabel("notes", t.lblNotes)
    };

    const isCompositeIncomplete = (rawVal, subFields, sep = " ") => {
      const clean = String(rawVal || "").trim();
      if (!clean) return true;
      const visibleSubs = normalizeCompositeSubFields(subFields).filter((s) => !s.hidden);
      if (visibleSubs.length <= 1) return false;
      const tokens = sep.trim()
        ? clean.split(sep.trim()).map((x) => x.trim()).filter(Boolean)
        : clean.split(/\s+/).filter(Boolean);
      return tokens.length < visibleSubs.length;
    };

    for (const [bKey, bLabel] of Object.entries(BUILTIN_LABEL_MAP)) {
      if (isFieldHidden(bKey)) continue;
      const isReq = isBuiltInRequired(bKey, Boolean(BUILTIN_DEFAULT_REQ[bKey]));
      if (!isReq) continue;
      const cfg = activeFieldConfig?.[bKey];
      const val = bKey === "surname" ? effectiveSurname : form?.[bKey];
      if (cfg?.type === "composite") {
        if (isCompositeIncomplete(val, cfg.subFields, cfg.subFieldSeparator ?? " ")) {
          missingMap[bKey] = String(bLabel || bKey).replace(/\s*\*$/, "").trim();
        }
      } else if (!String(val || "").replace(/^OT-/i, "").trim()) {
        missingMap[bKey] = String(bLabel || bKey).replace(/\s*\*$/, "").trim();
      }
    }

    // If Surname is hidden because it's synced from Candidate Full Name, still make sure we got a surname
    if (isFieldHidden("surname") && isSurnameSyncedFromComposite && isBuiltInRequired("surname") && !effectiveSurname) {
      missingMap.fullName = `${String(BUILTIN_LABEL_MAP.fullName || "Candidate Full Name").replace(/\s*\*$/, "").trim()} (Surname)`;
    }

    for (const cf of activeCustomFields) {
      if (!cf.required || isFieldHidden(cf.id)) continue;
      const val = form.customFields?.[cf.id];
      const cfLabel = (lang === "gu" ? cf.labelGu || cf.labelEn : cf.labelEn) || cf.id;
      if (cf.type === "checkbox") {
        if (!val) missingMap[cf.id] = cfLabel;
      } else if (cf.type === "multiselect") {
        if (!Array.isArray(val) || val.length === 0) missingMap[cf.id] = cfLabel;
      } else if (cf.type === "composite") {
        if (isCompositeIncomplete(val, cf.subFields, cf.subFieldSeparator ?? " ")) {
          missingMap[cf.id] = cfLabel;
        }
      } else if (!String(val || "").replace(/^OT-/i, "").trim()) {
        missingMap[cf.id] = cfLabel;
      }
    }

    if (store.settings.isPaidMode && !isAdmin && !String(form.paymentUtr || "").trim()) {
      missingMap.paymentUtr = "Payment Transaction ID / UTR";
    }

    const missingKeys = Object.keys(missingMap);
    if (missingKeys.length > 0) {
      setValidationErrors(missingMap);
      setSubmitCollapsedSections({});
      const missingListText = Object.values(missingMap).join(", ");
      setFormError(
        lang === "en"
          ? `Please fill all required fields marked in red: ${missingListText}`
          : `કૃપા કરીને લાલ રંગથી દર્શાવેલ બધી જરૂરી વિગતો ભરો: ${missingListText}`
      );
      setTimeout(() => {
        const firstEl = document.querySelector(`[data-field-key="${missingKeys[0]}"]`);
        if (firstEl) {
          firstEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 80);
      return;
    }

    // Guarantee all dependent/supporting columns from linked Master/Support Tables are extracted directly into transaction data
    const resolvedCustomFields = { ...(form.customFields || {}) };
    for (const cf of activeCustomFields) {
      if (cf.type !== "dropdown") continue;
      const tbl = getLinkedTableForSource(cf.masterKey, cf.supportTableId);
      if (!tbl || !Array.isArray(tbl.columns) || tbl.columns.length <= 1) continue;
      const sourceCol = cf.sourceColumn || tbl.primaryColumn || tbl.columns[0];
      const extractCols = Array.isArray(cf.extractColumns)
        ? cf.extractColumns.filter((c) => tbl.columns.includes(c) && c !== sourceCol)
        : [];
      if (!extractCols.length) continue;
      const selectedVal = String(resolvedCustomFields[cf.id] || "").trim();
      const matchedRow = selectedVal
        ? (tbl.rows || []).find(
            (r) => String(r?.[sourceCol] || "").trim().toUpperCase() === selectedVal.toUpperCase()
          )
        : null;
      for (const colName of extractCols) {
        resolvedCustomFields[`${cf.id}__${colName}`] = matchedRow ? matchedRow[colName] || "" : "";
      }
    }

    // Also extract dependent columns for any built-in field connected to a Support/Master table via formFieldConfig
    for (const [bKey, cfg] of Object.entries(store.formFieldConfig || {})) {
      if (!cfg || (!cfg.supportTableId && !cfg.masterKey)) continue;
      const tbl = getLinkedTableForSource(cfg.masterKey, cfg.supportTableId);
      if (!tbl || !Array.isArray(tbl.columns) || tbl.columns.length <= 1) continue;
      const sourceCol = cfg.sourceColumn || tbl.primaryColumn || tbl.columns[0];
      const extractCols = Array.isArray(cfg.extractColumns)
        ? cfg.extractColumns.filter((c) => tbl.columns.includes(c) && c !== sourceCol)
        : [];
      if (!extractCols.length) continue;
      const selectedVal = String(bKey === "surname" ? effectiveSurname : form?.[bKey] || "").trim();
      const matchedRow = selectedVal
        ? (tbl.rows || []).find(
            (r) => String(r?.[sourceCol] || "").trim().toUpperCase() === selectedVal.toUpperCase()
          )
        : null;
      for (const colName of extractCols) {
        resolvedCustomFields[`bf_${bKey}__${colName}`] = matchedRow ? matchedRow[colName] || "" : "";
      }
    }

    // Apply "OT-" prefix to custom "Other" entries on dropdowns where Master Table or field allowOther is enabled
    const resolvedForm = { ...form, surname: effectiveSurname };
    const BUILTIN_MASTER_KEYS = {
      surname: "surnames",
      mosalSurname: "surnames",
      mosalVillage: "nativeVillages",
      height: "heights",
      maritalStatus: "maritalStatuses",
      diet: "diets",
      nativeVillage: "nativeVillages",
      gotra: "gotras",
      city: "cities",
      education: "educations",
      occupation: "occupations",
      income: "incomes",
      managedBy: "managedBys"
    };
    const masterAllowOtherMap = store.masterTables?.__allowOther || {};

    for (const cf of activeCustomFields) {
      const cfAllowOther = Boolean(cf.allowOther || (cf.masterKey && masterAllowOtherMap[cf.masterKey]));
      if (cf.type !== "dropdown" || !cfAllowOther) continue;
      const rawVal = String(resolvedCustomFields[cf.id] || "").trim();
      if (!rawVal) continue;
      const cleanVal = rawVal.replace(/^OT-/i, "").replace(/\s*\*$/, "").trim();
      const opts = getCustomFieldOptions(cf);
      const inList = opts.some((o) => String(o).trim().toLowerCase() === cleanVal.toLowerCase());
      if (!inList && cleanVal) {
        resolvedCustomFields[cf.id] = `OT-${cleanVal}`;
      }
    }

    const allBuiltInKeysToCheck = new Set([
      ...Object.keys(BUILTIN_MASTER_KEYS),
      ...Object.keys(store.formFieldConfig || {})
    ]);
    for (const bKey of allBuiltInKeysToCheck) {
      const cfg = store.formFieldConfig?.[bKey] || {};
      const mKey = cfg.masterKey || BUILTIN_MASTER_KEYS[bKey] || "";
      const bAllowOther = Boolean(cfg.allowOther || (mKey && masterAllowOtherMap[mKey]));
      if (!bAllowOther) continue;
      const rawVal = String(resolvedForm[bKey] || "").trim();
      if (!rawVal) continue;
      const cleanVal = rawVal.replace(/^OT-/i, "").replace(/\s*\*$/, "").trim();
      let opts = [];
      if (cfg.masterKey || cfg.supportTableId || (Array.isArray(cfg.options) && cfg.options.length > 0)) {
        const tbl = getLinkedTableForSource(cfg.masterKey, cfg.supportTableId);
        const sourceCol = tbl ? cfg.sourceColumn || tbl.primaryColumn || tbl.columns?.[0] : "";
        opts = getCustomFieldOptions({
          masterKey: cfg.masterKey || "",
          supportTableId: cfg.supportTableId || "",
          sourceColumn: sourceCol,
          options: Array.isArray(cfg.options) ? cfg.options : []
        });
      } else if (BUILTIN_MASTER_KEYS[bKey]) {
        opts = activeMasterData[BUILTIN_MASTER_KEYS[bKey]] || [];
      }
      const inList = opts.some((o) => String(o).trim().toLowerCase() === cleanVal.toLowerCase());
      if (!inList && cleanVal) {
        resolvedForm[bKey] = `OT-${cleanVal}`;
      }
    }
    if (resolvedForm.mosalSurname || resolvedForm.mosalVillage) {
      resolvedForm.mosal = formatCombinedMosal(resolvedForm.mosalSurname, resolvedForm.mosalVillage);
    }

    if (editingProfileId) {
      const latestRes = await loadMatrimonyData(adminAuth?.idToken || "");
      const baseStore =
        latestRes?.data && latestRes.source !== "local" && latestRes.source !== "seeded"
          ? latestRes.data
          : store;
      const nowIso = new Date().toISOString();
      const savedId = editingProfileId;
      const isSelfEdit = selfEditMode && !isAdmin;
      if (isSelfEdit) {
        const liveTarget = (baseStore.profiles || []).find((p) => p.profileId === editingProfileId);
        if (!liveTarget || !liveTarget.editToken || liveTarget.editLinkEnabled === false) {
          setEditingProfileId(null);
          setSelfEditMode(false);
          setSelfEditClosed(true);
          setSelfEditError(
            lang === "gu"
              ? "🔒 એડિટ વિકલ્પ બંધ છે (Edit option is closed). કૃપા કરીને એડમિનનો સંપર્ક કરો."
              : "🔒 Edit option is closed — This biodata edit link has been closed by the Admin."
          );
          return;
        }
      }
      const actor = isSelfEdit ? "Candidate (Edit Link)" : getCurrentActorLabel();
      let updatedSnapshot = null;
      const updatedProfiles = (baseStore.profiles || []).map((p) => {
        if (p.profileId !== editingProfileId) return p;
        const nextStatus = isSelfEdit ? p.status || "pending" : resolvedForm.status || p.status || "approved";
        const becameApproved = !isSelfEdit && nextStatus === "approved" && p.status !== "approved";
        const nextProf = {
          ...p,
          ...resolvedForm,
          customFields: resolvedCustomFields,
          surname: String(resolvedForm.surname || "").trim(),
          fullName: String(resolvedForm.fullName || "").trim(),
          status: nextStatus,
          submittedBy: p.submittedBy || actor,
          submittedAt: p.submittedAt || p.createdAt || nowIso,
          updatedBy: actor,
          updatedAt: nowIso,
          ...(becameApproved
            ? {
                approvedBy: actor,
                approvedAt: nowIso,
                verifiedBy: p.verifiedBy || actor,
                verifiedAt: p.verifiedAt || nowIso
              }
            : {}),
          lastEditedByAdminAt: isAdmin ? nowIso : p.lastEditedByAdminAt,
          editHistory: [
            {
              editedAt: nowIso,
              by: actor,
              note:
                adminEditNote.trim() ||
                (isSelfEdit
                  ? "Profile updated by Candidate via Edit Link"
                  : isAdmin
                  ? "Profile details updated by Admin"
                  : "Profile updated by Member")
            },
            ...(Array.isArray(p.editHistory) ? p.editHistory : [])
          ].slice(0, 20)
        };
        updatedSnapshot = nextProf;
        return nextProf;
      });
      await persistStore({ ...baseStore, profiles: updatedProfiles });
      setEditingProfileId(null);
      setSelfEditMode(false);
      setSelfEditError("");
      setAdminEditNote("");
      setForm(EMPTY_FORM);
      if (isSelfEdit) {
        if (
          updatedSnapshot &&
          baseStore.settings?.autoEmailBackupEnabled !== false &&
          baseStore.settings?.autoEmailBackupOnEdit !== false
        ) {
          sendSubmissionBackupEmail({
            profile: updatedSnapshot,
            eventType: "edit",
            recipientEmail: baseStore.settings?.autoEmailBackupTo || DEFAULT_MATRIMONY_DATA.settings.autoEmailBackupTo,
            customFields: activeCustomFields,
            supportTables: activeSupportTables,
            masterTables: activeMasterTables
          }).catch(() => {});
        }
        try {
          window.history.replaceState(null, "", "#/matrimony");
        } catch {}
        setSubmittedProfileId(savedId);
        if (updatedSnapshot) setSubmittedProfileSnapshot(updatedSnapshot);
        setActiveTab("register");
      } else {
        setActiveTab(editingReturnTab || "adminProfiles");
        setAdminEditSavedMsg(`Profile ${savedId} updated successfully!`);
        setTimeout(() => setAdminEditSavedMsg(""), 4000);
      }
      return;
    }

    // Always pull latest server store before appending a new profile so mobile/desktop submissions never overwrite each other
    const latestRes = await loadMatrimonyData(adminAuth?.idToken || "");
    const baseStore =
      latestRes?.data && latestRes.source !== "local" && latestRes.source !== "seeded"
        ? latestRes.data
        : store;

    // Duplicate control: block new entry if (Name + Father Name + Surname) already exists in database
    const duplicateExisting = findDuplicateProfileByNameCombo(baseStore.profiles || [], resolvedForm, "");
    if (duplicateExisting) {
      const dupName = resolvedForm.fullName || [resolvedForm.firstName, resolvedForm.middleName, resolvedForm.surname].filter(Boolean).join(" ");
      const dupMsgEn = `Duplicate entry blocked: "${dupName}" already exists in the database under Profile ID ${duplicateExisting.profileId}. Duplicate entries are not allowed.`;
      const dupMsgGu = `ડુપ્લિકેટ એન્ટ્રી: "${dupName}" પહેલાથી જ પ્રોફાઇલ નંબર ${duplicateExisting.profileId} થી ડેટાબેઝમાં નોંધાયેલ છે. ફરીથી એન્ટ્રી કરી શકાશે નહીં.`;
      setValidationErrors({ fullName: true, surname: true });
      setFormError(lang === "gu" ? `${dupMsgGu} (${dupMsgEn})` : `${dupMsgEn} (${dupMsgGu})`);
      try {
        window.alert(lang === "gu" ? `${dupMsgGu}\n\n${dupMsgEn}` : `${dupMsgEn}\n\n${dupMsgGu}`);
        const el = document.querySelector('[data-field-key="fullName"]');
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch {}
      return;
    }

    const nowIso = new Date().toISOString();
    const actor = getCurrentActorLabel();
    const newId = generateNextProfileId(baseStore.profiles);
    const newProfile = {
      ...resolvedForm,
      customFields: resolvedCustomFields,
      profileId: newId,
      fullName: String(resolvedForm.fullName || "").trim(),
      surname: String(resolvedForm.surname || "").trim(),
      status: isAdmin ? "approved" : "pending",
      paymentMode: baseStore.settings.isPaidMode ? "paid" : "free",
      feeAmount: baseStore.settings.isPaidMode ? Number(baseStore.settings.feeAmount || 0) : 0,
      submittedBy: actor,
      submittedByMobile: publicUser?.mobile || "",
      submittedAt: nowIso,
      updatedBy: actor,
      updatedAt: nowIso,
      ...(isAdmin
        ? {
            verifiedBy: actor,
            verifiedAt: nowIso,
            approvedBy: actor,
            approvedAt: nowIso
          }
        : {
            verifiedBy: "",
            verifiedAt: "",
            approvedBy: "",
            approvedAt: ""
          }),
      createdAt: nowIso
    };

    const saveRes = await persistStore({
      ...baseStore,
      profiles: [newProfile, ...(baseStore.profiles || [])]
    });

    if (saveRes?.synced === "local") {
      setFormError(
        lang === "en"
          ? "Could not save to the server database (network or storage error). Please check your internet connection and click Submit again."
          : "સર્વર ડેટાબેઝમાં સેવ થઈ શક્યું નથી (નેટવર્ક અથવા સ્ટોરેજ ખામી). કૃપા કરીને ઇન્ટરનેટ તપાસો અને ફરી સબમિટ કરો."
      );
      return;
    }

    if (baseStore.settings?.autoEmailBackupEnabled !== false) {
      sendSubmissionBackupEmail({
        profile: newProfile,
        eventType: "new",
        recipientEmail: baseStore.settings?.autoEmailBackupTo || DEFAULT_MATRIMONY_DATA.settings.autoEmailBackupTo,
        customFields: activeCustomFields,
        supportTables: activeSupportTables,
        masterTables: activeMasterTables
      }).catch(() => {});
    }

    setForm(EMPTY_FORM);
    setSubmittedProfileId(newId);
    setSubmittedProfileObj(newProfile);
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {}
  };

  const handleAdminStatusChange = async (profileId, newStatus) => {
    const nowIso = new Date().toISOString();
    const actor = getCurrentActorLabel();
    let updatedTarget = null;
    const updated = (store.profiles || []).map((p) => {
      if (p.profileId !== profileId) return p;
      const patch = {
        ...p,
        status: newStatus,
        updatedBy: actor,
        updatedAt: nowIso
      };
      if (newStatus === "approved") {
        patch.approvedBy = actor;
        patch.approvedAt = nowIso;
        if (!p.verifiedBy) {
          patch.verifiedBy = actor;
          patch.verifiedAt = nowIso;
        }
      } else if (newStatus === "rejected") {
        patch.rejectedBy = actor;
        patch.rejectedAt = nowIso;
      } else if (newStatus === "married") {
        patch.marriedMarkedBy = actor;
        patch.marriedMarkedAt = nowIso;
      }
      updatedTarget = patch;
      return patch;
    });
    await persistStore({ ...store, profiles: updated });
    if (adminViewProfile?.profileId === profileId && updatedTarget) {
      setAdminViewProfile(updatedTarget);
    }
  };

  const handleCloseCandidateProfile = async (overrideOpts = null) => {
    const targetId = overrideOpts?.candidateId ?? closedCandidateId;
    const type = overrideOpts?.type ?? closedType;
    const partnerId = overrideOpts?.partnerId ?? closedPartnerId;
    const outsideName = (overrideOpts?.outsideName ?? closedOutsideName).trim();
    const dateVal = overrideOpts?.date ?? closedDate;
    const noteVal = (overrideOpts?.note ?? closedNote).trim();

    if (!targetId) {
      setClosedFeedback("⚠️ Please select a candidate first.");
      return;
    }
    if (type === "engaged_app") {
      if (!partnerId) {
        setClosedFeedback("⚠️ Please select the matched partner candidate from this app's list.");
        return;
      }
      if (partnerId === targetId) {
        setClosedFeedback("⚠️ Candidate and matched partner cannot be the same profile.");
        return;
      }
    }

    const allProfiles = store.profiles || [];
    const primary = allProfiles.find((p) => p.profileId === targetId);
    const partner = type === "engaged_app" ? allProfiles.find((p) => p.profileId === partnerId) : null;
    if (!primary) return;

    const nowIso = new Date().toISOString();
    const actor = getCurrentActorLabel();

    const updated = allProfiles.map((p) => {
      if (p.profileId === targetId) {
        return {
          ...p,
          status: type,
          closedType: type,
          closedPartnerId: type === "engaged_app" ? partner?.profileId || partnerId : "",
          closedPartnerName: type === "engaged_app" ? partner?.fullName || "" : outsideName,
          closedDate: dateVal || nowIso.slice(0, 10),
          closedNote: noteVal,
          closedBy: actor,
          closedAt: nowIso,
          updatedBy: actor,
          updatedAt: nowIso
        };
      }
      // Auto-mark the linked app partner as engaged_app too so both are unavailable
      if (type === "engaged_app" && p.profileId === partnerId) {
        return {
          ...p,
          status: "engaged_app",
          closedType: "engaged_app",
          closedPartnerId: primary.profileId,
          closedPartnerName: primary.fullName || "",
          closedDate: dateVal || nowIso.slice(0, 10),
          closedNote: noteVal,
          closedBy: actor,
          closedAt: nowIso,
          updatedBy: actor,
          updatedAt: nowIso
        };
      }
      return p;
    });

    await persistStore({ ...store, profiles: updated });

    if (!overrideOpts) {
      setClosedCandidateId("");
      setClosedPartnerId("");
      setClosedOutsideName("");
      setClosedNote("");
    }
    const msg =
      type === "engaged_app"
        ? `✅ Marked ${primary.profileId} (${primary.fullName}) & ${partner?.profileId || partnerId} (${partner?.fullName || ""}) as Engaged via Portal Match (Unavailable).`
        : `✅ Marked ${primary.profileId} (${primary.fullName}) as Engaged Outside List (Unavailable).`;
    setClosedFeedback(msg);
    setTimeout(() => setClosedFeedback(""), 6000);
  };

  const handleReopenClosedProfile = async (profileId) => {
    const target = (store.profiles || []).find((p) => p.profileId === profileId);
    if (!target) return;
    const linkedPartnerId = target.status === "engaged_app" ? target.closedPartnerId : "";
    const confirmMsg = linkedPartnerId
      ? `Reopen ${target.profileId} (${target.fullName}) as Available?\nNote: Linked partner ${linkedPartnerId} will remain unchanged unless you reopen them too.`
      : `Reopen ${target.profileId} (${target.fullName}) as Available (Approved)?`;
    if (!window.confirm(confirmMsg)) return;

    const nowIso = new Date().toISOString();
    const actor = getCurrentActorLabel();
    const updated = (store.profiles || []).map((p) => {
      if (p.profileId !== profileId) return p;
      return {
        ...p,
        status: "approved",
        closedType: "",
        closedPartnerId: "",
        closedPartnerName: "",
        closedDate: "",
        closedNote: "",
        updatedBy: actor,
        updatedAt: nowIso
      };
    });
    await persistStore({ ...store, profiles: updated });
    setClosedFeedback(`✅ Reopened ${target.profileId} (${target.fullName}) as Available.`);
    setTimeout(() => setClosedFeedback(""), 5000);
  };

  const handleAdminVerifyProfile = async (profileId) => {
    const nowIso = new Date().toISOString();
    const actor = getCurrentActorLabel();
    let updatedTarget = null;
    const updated = (store.profiles || []).map((p) => {
      if (p.profileId !== profileId) return p;
      const patch = {
        ...p,
        verifiedBy: actor,
        verifiedAt: nowIso,
        updatedBy: actor,
        updatedAt: nowIso
      };
      updatedTarget = patch;
      return patch;
    });
    await persistStore({ ...store, profiles: updated });
    if (adminViewProfile?.profileId === profileId && updatedTarget) {
      setAdminViewProfile(updatedTarget);
    }
  };

  const handleAdminDeleteProfile = async (profileId) => {
    if (!window.confirm(`Delete profile ${profileId}? This cannot be undone.`)) return;
    const updated = (store.profiles || []).filter((p) => p.profileId !== profileId);
    await persistStore({ ...store, profiles: updated });
    if (adminViewProfile?.profileId === profileId) setAdminViewProfile(null);
  };

  const handleBulkUploadProfilesFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isAdmin) return;
    try {
      // Pull latest server store first so duplicate checks always compare against live database
      const latestRes = await loadMatrimonyData(adminAuth?.idToken || "");
      const baseStore =
        latestRes?.data && latestRes.source !== "local" && latestRes.source !== "seeded"
          ? latestRes.data
          : store;
      const isJsonFile =
        String(file.name || "").toLowerCase().endsWith(".json") ||
        String(file.type || "").toLowerCase().includes("json");
      const uploadRes = isJsonFile
        ? await importProfilesFromJson(file, baseStore.profiles || [], getCurrentActorLabel())
        : await importProfilesFromSpreadsheet(
            file,
            baseStore.profiles || [],
            activeCustomFields,
            activeSupportTables,
            activeMasterTables,
            getCurrentActorLabel(),
            activeMasterData
          );
      const {
        nextProfiles,
        addedCount,
        updatedCount,
        skippedCount,
        duplicateSkippedCount = 0,
        duplicateDetails = [],
        unmatchedWarnings = []
      } = uploadRes;
      if (addedCount === 0 && updatedCount === 0) {
        const dupListTxt = duplicateDetails.length ? `\n\n${duplicateDetails.slice(0, 12).join("\n")}` : "";
        alert(
          duplicateSkippedCount > 0
            ? `Blocked: All ${duplicateSkippedCount} row(s) were skipped because those Name + Father Name + Surname combinations already exist in the database.${dupListTxt}`
            : isJsonFile
            ? "No valid profiles were found in the uploaded JSON file."
            : "No valid profile rows were found in the uploaded file. Please check column headers or use the Sample Template."
        );
        return;
      }
      await persistStore({ ...baseStore, profiles: nextProfiles, demoCleared: false });
      const summaryLine = `${isJsonFile ? "JSON Import" : "Database Upload"} Complete: ${addedCount} added, ${updatedCount} updated${skippedCount ? `, ${skippedCount} skipped` : ""}${unmatchedWarnings.length ? ` • ${unmatchedWarnings.length} unmatched dropdown value(s) auto-tagged OT-` : ""}!`;
      setAdminEditSavedMsg(summaryLine);
      setTimeout(() => setAdminEditSavedMsg(""), 8000);
      if (unmatchedWarnings.length > 0 || duplicateSkippedCount > 0) {
        const dupTxt =
          duplicateDetails.length > 0
            ? `• Skipped ${duplicateSkippedCount} duplicate row(s):\n${duplicateDetails.slice(0, 10).join("\n")}${duplicateDetails.length > 10 ? `\n...and ${duplicateDetails.length - 10} more.` : ""}\n\n`
            : duplicateSkippedCount > 0
            ? `• Skipped ${duplicateSkippedCount} duplicate row(s) (Name + Father Name + Surname already in database).\n\n`
            : "";
        const preview = unmatchedWarnings.slice(0, 12).join("\n");
        const more = unmatchedWarnings.length > 12 ? `\n...and ${unmatchedWarnings.length - 12} more.` : "";
        alert(
          `${summaryLine}\n\n` +
            dupTxt +
            (unmatchedWarnings.length > 0
              ? `• Dropdown values not in Master Data were auto-tagged with "OT-":\n${preview}${more}`
              : "")
        );
      }
    } catch (err) {
      alert(`Upload failed: ${err?.message || "Invalid Excel / CSV / JSON file"}`);
    }
  };

  const handleExportFullDatabaseJson = () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `Matrimony_Full_Database_Backup_${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreDatabaseJson = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isAdmin) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.profiles)) {
        alert("Invalid Matrimony database JSON backup file (missing profiles list).");
        return;
      }
      if (
        !window.confirm(
          `Restore full Matrimony database from "${file.name}"?\n\nThis will load ${parsed.profiles.length} profiles, master tables, custom fields, and settings.`
        )
      ) {
        return;
      }
      await persistStore({
        ...DEFAULT_MATRIMONY_DATA,
        ...parsed,
        settings: { ...DEFAULT_MATRIMONY_DATA.settings, ...(parsed.settings || {}) }
      });
      setAdminEditSavedMsg(`Full Database restored (${parsed.profiles.length} profiles loaded)!`);
      setTimeout(() => setAdminEditSavedMsg(""), 6000);
    } catch (err) {
      alert(`JSON restore failed: ${err?.message || "Invalid JSON file"}`);
    }
  };

  const parseLegacyMosal = (mosalStr = "") => {
    const raw = String(mosalStr || "").trim();
    if (!raw) return { mosalSurname: "", mosalVillage: "" };
    const m = raw.match(/^([^(]+?)\s*\(([^)]+)\)$/);
    if (m) return { mosalSurname: m[1].trim(), mosalVillage: m[2].trim() };
    return { mosalSurname: raw, mosalVillage: "" };
  };

  const formatCombinedMosal = (ms = "", mv = "") => {
    const s = String(ms || "").trim();
    const v = String(mv || "").trim();
    if (s && v) return `${s} (${v})`;
    return s || v || "";
  };

  const handleMosalPartChange = (partKey, nextVal) => {
    setForm((prev) => {
      const nextSurname = partKey === "mosalSurname" ? nextVal : prev.mosalSurname || "";
      const nextVillage = partKey === "mosalVillage" ? nextVal : prev.mosalVillage || "";
      return {
        ...prev,
        [partKey]: nextVal,
        mosal: formatCombinedMosal(nextSurname, nextVillage)
      };
    });
  };

  const updateFamilyPerson = (who, patch) => {
    const detailsKey = who === "father" ? "fatherDetails" : "motherDetails";
    const summaryKey = who === "father" ? "fatherName" : "motherName";
    setForm((prev) => {
      const nextDetails = { ...EMPTY_FAMILY_PERSON, ...(prev[detailsKey] || {}), ...patch };
      return {
        ...prev,
        [detailsKey]: nextDetails,
        [summaryKey]: formatFamilyPersonSummary(nextDetails, "en"),
        guFields: {
          ...(prev.guFields || {}),
          [summaryKey]: formatFamilyPersonSummary(nextDetails, "gu")
        }
      };
    });
  };

  const handleFamilyPersonText = (who, propBase, sideLang, val, isBilingualMode, primaryL) => {
    const targetProp = sideLang === "gu" ? `${propBase}Gu` : propBase;
    const otherProp = sideLang === "gu" ? propBase : `${propBase}Gu`;
    updateFamilyPerson(who, { [targetProp]: val });
    if (!isBilingualMode || !autoTranslateEnabled) return;
    const detailsKey = who === "father" ? "fatherDetails" : "motherDetails";
    const currentOther = form[detailsKey]?.[otherProp] || "";
    if (sideLang === primaryL || !String(currentOther).trim()) {
      const dir = sideLang === "en" ? "enToGu" : "guToEn";
      scheduleAutoTranslate(`fam_${who}_${propBase}`, val, dir, (translated) => {
        updateFamilyPerson(who, { [otherProp]: translated });
      });
    }
  };

  const updateSiblingsList = (updater) => {
    setForm((prev) => {
      const curList = Array.isArray(prev.siblingsList) ? prev.siblingsList : [];
      const nextList = typeof updater === "function" ? updater(curList) : updater;
      return {
        ...prev,
        siblingsList: nextList,
        siblings: formatSiblingsListSummary(nextList, "en"),
        guFields: {
          ...(prev.guFields || {}),
          siblings: formatSiblingsListSummary(nextList, "gu")
        }
      };
    });
  };

  const handleSiblingText = (sibId, propBase, sideLang, val, isBilingualMode, primaryL) => {
    const targetProp = sideLang === "gu" ? `${propBase}Gu` : propBase;
    const otherProp = sideLang === "gu" ? propBase : `${propBase}Gu`;
    updateSiblingsList((list) =>
      list.map((s) => (s.id === sibId ? { ...s, [targetProp]: val } : s))
    );
    if (!isBilingualMode || !autoTranslateEnabled) return;
    const curSib = (form.siblingsList || []).find((s) => s.id === sibId);
    const currentOther = curSib?.[otherProp] || "";
    if (sideLang === primaryL || !String(currentOther).trim()) {
      const dir = sideLang === "en" ? "enToGu" : "guToEn";
      scheduleAutoTranslate(`sib_${sibId}_${propBase}`, val, dir, (translated) => {
        updateSiblingsList((list) =>
          list.map((s) => (s.id === sibId ? { ...s, [otherProp]: translated } : s))
        );
      });
    }
  };

  const renderFamilyPersonCard = (who, { bilingual = false, primaryL = "en" } = {}) => {
    const enT = MATRIMONY_TRANSLATIONS.en;
    const guT = MATRIMONY_TRANSLATIONS.gu;
    const activeL = bilingual ? primaryL : lang;
    const isEnFirst = activeL === "en";
    const detailsKey = who === "father" ? "fatherDetails" : "motherDetails";
    const d = { ...EMPTY_FAMILY_PERSON, ...(form[detailsKey] || {}) };
    const titleEn = who === "father" ? getBuiltInLabel("fatherName", enT.lblFatherName, "en") : getBuiltInLabel("motherName", enT.lblMotherName, "en");
    const titleGu = who === "father" ? getBuiltInLabel("fatherName", guT.lblFatherName, "gu") : getBuiltInLabel("motherName", guT.lblMotherName, "gu");
    const heading = bilingual ? (isEnFirst ? `${titleEn}  •  ${titleGu}` : `${titleGu}  •  ${titleEn}`) : (lang === "gu" ? titleGu : titleEn);

    const renderDualInput = (propBase, labelEn, labelGu, phEn, phGu) => {
      const busy = Boolean(translatingFields[`fam_${who}_${propBase}`]);
      if (!bilingual) {
        const side = lang === "gu" ? "gu" : "en";
        const val = side === "gu" ? (d[`${propBase}Gu`] || d[propBase] || "") : (d[propBase] || "");
        return (
          <div className="mat-field">
            <label className="mat-label">{lang === "gu" ? labelGu : labelEn}</label>
            <input
              className="mat-input"
              value={val}
              placeholder={lang === "gu" ? phGu : phEn}
              onChange={(e) => {
                const v = e.target.value;
                if (side === "gu") updateFamilyPerson(who, { [`${propBase}Gu`]: v, ...(d[propBase] ? {} : { [propBase]: v }) });
                else updateFamilyPerson(who, { [propBase]: v });
              }}
            />
          </div>
        );
      }
      const sides = isEnFirst ? ["en", "gu"] : ["gu", "en"];
      return (
        <div className="mat-bf-pair-card" style={{ padding: "8px 10px" }}>
          <div className="mat-bf-pair-head" style={{ fontSize: "0.76rem" }}>
            <span>{isEnFirst ? `${labelEn}  •  ${labelGu}` : `${labelGu}  •  ${labelEn}`}</span>
          </div>
          <div className="mat-bf-pair-inputs">
            {sides.map((side, idx) => {
              const isPrimaryBox = idx === 0;
              const val = side === "en" ? d[propBase] || "" : d[`${propBase}Gu`] || "";
              const tag =
                side === "en"
                  ? isPrimaryBox ? "🇬🇧 English (Primary)" : "🇬🇧 English (Auto — edit)"
                  : isPrimaryBox ? "🇮🇳 ગુજરાતી (મુખ્ય)" : "🇮🇳 ગુજરાતી (ઓટો — સુધારો)";
              return (
                <div key={side} className={`mat-bf-lang-box ${isPrimaryBox ? "primary" : "secondary"}`}>
                  <div className={`mat-bf-lang-tag ${isPrimaryBox ? "primary" : "secondary"}`}>
                    <span>{tag}</span>
                    {!isPrimaryBox && busy && <span>⏳</span>}
                  </div>
                  <input
                    className="mat-input"
                    value={val}
                    placeholder={side === "en" ? phEn : phGu}
                    onChange={(e) => handleFamilyPersonText(who, propBase, side, e.target.value, true, primaryL)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      );
    };

    const occLabel = bilingual
      ? (isEnFirst ? "Occupation  •  વ્યવસાય / નોકરી" : "વ્યવસાય / નોકરી  •  Occupation")
      : (lang === "gu" ? "વ્યવસાય / નોકરી" : "Occupation (Service / Business / etc.)");

    const fieldKeyForCard = who === "father" ? "fatherName" : "motherName";
    if (!canShowFieldInBilingualForm(fieldKeyForCard)) return null;
    return (
      <div
        className={`mat-bf-pair-card${validationErrors?.[fieldKeyForCard] ? " mat-field-invalid" : ""}`}
        data-field-key={fieldKeyForCard}
        style={{
          background: who === "father" ? "#F0F9FF" : "#FDF2F8",
          borderColor: who === "father" ? "#BAE6FD" : "#FBCFE8",
          ...(getAdminHiddenStyle(fieldKeyForCard) || {})
        }}
      >
        <div className="mat-bf-pair-head" style={{ color: who === "father" ? "#0C4A6E" : "#9D174D" }}>
          <span>
            {who === "father" ? "👨" : "👩"} {heading.replace(/\s*\*$/, "")}
            {isBuiltInRequired(who === "father" ? "fatherName" : "motherName") && (
              <span style={{ color: "#DC2626", fontWeight: 800 }}> *</span>
            )}
            {renderAdminMandatoryPill(who === "father" ? "fatherName" : "motherName")}
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {who === "father" && bilingual ? (
            (() => {
              const surLabelsMap = getMasterOptionLabels("surnames");
              const cleanSurEn = String(form.surname || "").replace(/^OT-/i, "").trim();
              const cleanSurGu = cleanSurEn
                ? surLabelsMap?.[cleanSurEn] || surLabelsMap?.[cleanSurEn.toUpperCase()] || cleanSurEn
                : "";
              const fEn = String(form.middleName || d.firstName || "").trim();
              const fGu = String(form.guFields?.middleName || d.firstNameGu || "").trim();
              const gfEn = String(form.grandfatherName || d.grandfatherName || "").trim();
              const gfGu = String(form.guFields?.grandfatherName || d.grandfatherNameGu || "").trim();
              const displayEn = [fEn, gfEn, cleanSurEn].filter(Boolean).join(" ") || d.name || "";
              const displayGu = [fGu, gfGu, cleanSurGu].filter(Boolean).join(" ") || d.nameGu || "";

              return (
                <div
                  style={{
                    background: "#FFFFFF",
                    border: "1.5px dashed #38BDF8",
                    borderRadius: 10,
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4
                  }}
                >
                  <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#0369A1" }}>
                    {isEnFirst ? "Father Full Name • પિતાનું પૂરું નામ" : "પિતાનું પૂરું નામ • Father Full Name"}
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 800, color: displayEn || displayGu ? "#0C4A6E" : "#94A3B8" }}>
                    {displayEn || displayGu ? (
                      <>
                        {displayEn || "-"}
                        {displayGu && displayGu !== displayEn ? `  •  ${displayGu}` : ""}
                      </>
                    ) : isEnFirst ? (
                      "Father Full Name"
                    ) : (
                      "પિતાનું પૂરું નામ"
                    )}
                  </div>
                </div>
              );
            })()
          ) : who === "mother" && bilingual ? (
            (() => {
              const surLabelsMap = getMasterOptionLabels("surnames");
              const cleanSurEn = String(form.surname || "").replace(/^OT-/i, "").trim();
              const cleanSurGu = cleanSurEn
                ? surLabelsMap?.[cleanSurEn] || surLabelsMap?.[cleanSurEn.toUpperCase()] || cleanSurEn
                : "";
              const mEn = String(form.motherFirstName || d.firstName || "").trim();
              const mGu = String(form.guFields?.motherFirstName || d.firstNameGu || "").trim();
              const fEn = String(form.middleName || "").trim();
              const fGu = String(form.guFields?.middleName || "").trim();
              const displayEn = [mEn, fEn, cleanSurEn].filter(Boolean).join(" ") || d.name || "";
              const displayGu = [mGu, fGu, cleanSurGu].filter(Boolean).join(" ") || d.nameGu || "";

              return (
                <div
                  style={{
                    background: "#FFFFFF",
                    border: "1.5px dashed #F472B6",
                    borderRadius: 10,
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4
                  }}
                >
                  <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#9D174D" }}>
                    {isEnFirst ? "Mother Full Name • માતાનું પૂરું નામ" : "માતાનું પૂરું નામ • Mother Full Name"}
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 800, color: displayEn || displayGu ? "#831843" : "#94A3B8" }}>
                    {displayEn || displayGu ? (
                      <>
                        {displayEn || "-"}
                        {displayGu && displayGu !== displayEn ? `  •  ${displayGu}` : ""}
                      </>
                    ) : isEnFirst ? (
                      "Mother Full Name"
                    ) : (
                      "માતાનું પૂરું નામ"
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            renderDualInput(
              "name",
              who === "father" ? "Father's Name" : "Mother's Name",
              who === "father" ? "પિતાનું નામ" : "માતાનું નામ",
              who === "father" ? "e.g. Rameshbhai Parmar" : "e.g. Gitaben Parmar",
              who === "father" ? "દા.ત. રમેશભાઈ પરમાર" : "દા.ત. ગીતાબેન પરમાર"
            )
          )}
          <div className="mat-field">
            <label className="mat-label">{occLabel}</label>
            <MasterSelectInput
              value={d.occupation || ""}
              onChange={(val) => {
                const occLabels = getMasterOptionLabels("occupations");
                const cleanKey = String(val || "").replace(/^OT-/i, "").trim();
                const mappedGu =
                  !/^OT-/i.test(String(val || "").trim()) && cleanKey
                    ? occLabels?.[cleanKey] || occLabels?.[cleanKey.toUpperCase()] || ""
                    : d.occupationGu || "";
                updateFamilyPerson(who, { occupation: val, ...(mappedGu ? { occupationGu: mappedGu } : !val ? { occupationGu: "" } : {}) });
              }}
              guValue={d.occupationGu || ""}
              onGuChange={(v) => updateFamilyPerson(who, { occupationGu: v })}
              autoTranslateEnabled={autoTranslateEnabled}
              options={activeMasterData.occupations}
              placeholder={isEnFirst ? enT.occupation : guT.occupation}
              allowOther={isMasterAllowOther("occupations", "occupation")}
              lang={activeL}
              optionLabels={getMasterOptionLabels("occupations")}
              bilingualDisplay={bilingual ? (isEnFirst ? "enFirst" : "guFirst") : false}
            />
          </div>
          {renderDualInput(
            "orgName",
            "Company / Business / Govt. Institute Name",
            "કંપની / ધંધા / સરકારી સંસ્થાનું નામ",
            "e.g. Parmar Traders / SBI / Govt. School",
            "દા.ત. પરમાર ટ્રેડર્સ / SBI / સરકારી શાળા"
          )}
        </div>
      </div>
    );
  };

  const renderSiblingsRepeaterCard = ({ bilingual = false, primaryL = "en" } = {}) => {
    const enT = MATRIMONY_TRANSLATIONS.en;
    const guT = MATRIMONY_TRANSLATIONS.gu;
    const activeL = bilingual ? primaryL : lang;
    const isEnFirst = activeL === "en";
    const list = Array.isArray(form.siblingsList) ? form.siblingsList : [];
    const broMarriedCount = list.filter((s) => s.relation === "Brother" && s.maritalStatus === "Married").length;
    const broUnmarriedCount = list.filter((s) => s.relation === "Brother" && s.maritalStatus !== "Married").length;
    const sisMarriedCount = list.filter((s) => s.relation === "Sister" && s.maritalStatus === "Married").length;
    const sisUnmarriedCount = list.filter((s) => s.relation === "Sister" && s.maritalStatus !== "Married").length;
    const isNoSiblings = list.length === 0 && /^no\s+brother\s+or\s+sister$/i.test(String(form.siblings || "").trim());

    const handleSetSiblingBucketCount = (relationType, maritalType, rawNextCount) => {
      const target = Math.max(0, Math.min(10, Number(rawNextCount) || 0));
      updateSiblingsList((prev) => {
        const curList = Array.isArray(prev) ? prev : [];
        const bm = curList.filter((s) => s.relation === "Brother" && s.maritalStatus === "Married");
        const bu = curList.filter((s) => s.relation === "Brother" && s.maritalStatus !== "Married");
        const sm = curList.filter((s) => s.relation === "Sister" && s.maritalStatus === "Married");
        const su = curList.filter((s) => s.relation === "Sister" && s.maritalStatus !== "Married");
        const others = curList.filter((s) => s.relation !== "Brother" && s.relation !== "Sister");
        const adjust = (arr, rel, mar) => {
          if (arr.length === target) return arr;
          if (arr.length > target) return arr.slice(0, target);
          const extra = [];
          for (let i = arr.length; i < target; i++) {
            extra.push({
              ...createEmptySibling(),
              id: `sib_${Date.now()}_${rel}_${mar}_${i}_${Math.random().toString(36).slice(2, 5)}`,
              relation: rel,
              maritalStatus: mar
            });
          }
          return [...arr, ...extra];
        };
        const nextBm = relationType === "Brother" && maritalType === "Married" ? adjust(bm, "Brother", "Married") : bm;
        const nextBu = relationType === "Brother" && maritalType === "Unmarried" ? adjust(bu, "Brother", "Unmarried") : bu;
        const nextSm = relationType === "Sister" && maritalType === "Married" ? adjust(sm, "Sister", "Married") : sm;
        const nextSu = relationType === "Sister" && maritalType === "Unmarried" ? adjust(su, "Sister", "Unmarried") : su;
        return [...nextBm, ...nextBu, ...nextSm, ...nextSu, ...others];
      });
    };

    const handleToggleNoSiblings = () => {
      if (isNoSiblings) {
        setForm((prev) => ({
          ...prev,
          siblingsList: [],
          siblings: "",
          guFields: { ...(prev.guFields || {}), siblings: "" }
        }));
      } else {
        setForm((prev) => ({
          ...prev,
          siblingsList: [],
          siblings: "No Brother or Sister",
          guFields: { ...(prev.guFields || {}), siblings: "કોઈ ભાઈ-બહેન નથી" }
        }));
      }
    };
    const heading = bilingual
      ? (isEnFirst ? `${enT.lblSiblings}  •  ${guT.lblSiblings}` : `${guT.lblSiblings}  •  ${enT.lblSiblings}`)
      : (lang === "gu" ? guT.lblSiblings : enT.lblSiblings);

    if (!canShowFieldInBilingualForm("siblings")) return null;
    return (
      <div
        className={`mat-bf-pair-card${validationErrors?.siblings ? " mat-field-invalid" : ""}`}
        data-field-key="siblings"
        style={{
          background: "#FFFBEB",
          borderColor: "#FDE68A",
          ...(getAdminHiddenStyle("siblings") || {})
        }}
      >
        <div className="mat-bf-pair-head" style={{ color: "#92400E" }}>
          <span>
            👨‍👩‍👧‍👦 {heading.replace(/\s*\*$/, "")} ({list.length})
            {isBuiltInRequired("siblings") && (
              <span style={{ color: "#DC2626", fontWeight: 800 }}> *</span>
            )}
            {renderAdminMandatoryPill("siblings")}
          </span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              className="mat-btn mat-btn-outline mat-btn-sm"
              style={{
                padding: "4px 10px",
                fontSize: "0.75rem",
                fontWeight: 700,
                borderColor: isNoSiblings ? "#15803D" : "#94A3B8",
                background: isNoSiblings ? "#DCFCE7" : "#FFFFFF",
                color: isNoSiblings ? "#166534" : "#334155"
              }}
              onClick={handleToggleNoSiblings}
            >
              {isNoSiblings ? "✓ " : ""}
              {bilingual
                ? (isEnFirst ? "No Sibling (કોઈ ભાઈ-બહેન નથી)" : "કોઈ ભાઈ-બહેન નથી (No Sibling)")
                : (lang === "gu" ? "કોઈ ભાઈ-બહેન નથી" : "No Sibling")}
            </button>
            <button
              type="button"
              className="mat-btn mat-btn-primary mat-btn-sm"
              style={{ padding: "4px 10px", fontSize: "0.75rem" }}
              onClick={() => updateSiblingsList((prev) => [...prev, createEmptySibling()])}
            >
              {bilingual
                ? (isEnFirst ? "+ Add Brother / Sister (+ ભાઈ / બહેન)" : "+ ભાઈ / બહેન ઉમેરો (+ Add)")
                : (lang === "gu" ? "+ ભાઈ / બહેન ઉમેરો" : "+ Add Brother / Sister")}
            </button>
          </div>
        </div>

        {/* Quick Sibling Count Selector (Married & Unmarried Brothers / Sisters) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 8,
            background: "#FFFFFF",
            border: "1.5px solid #FDE68A",
            borderRadius: 10,
            padding: "9px 11px",
            marginBottom: 8
          }}
        >
          {[
            {
              rel: "Brother",
              mar: "Married",
              count: broMarriedCount,
              icon: "👦",
              color: "#0C4A6E",
              bg: "#F0F9FF",
              border: "#BAE6FD",
              label: bilingual ? (isEnFirst ? "Brother (Married • પરિણીત)" : "ભાઈ (પરિણીત • Married)") : lang === "gu" ? "ભાઈ (પરિણીત)" : "Brother (Married)"
            },
            {
              rel: "Brother",
              mar: "Unmarried",
              count: broUnmarriedCount,
              icon: "👦",
              color: "#0369A1",
              bg: "#F8FAFC",
              border: "#CBD5E1",
              label: bilingual ? (isEnFirst ? "Brother (Unmarried • અપરિણીત)" : "ભાઈ (અપરિણીત • Unmarried)") : lang === "gu" ? "ભાઈ (અપરિણીત)" : "Brother (Unmarried)"
            },
            {
              rel: "Sister",
              mar: "Married",
              count: sisMarriedCount,
              icon: "👧",
              color: "#9D174D",
              bg: "#FDF2F8",
              border: "#FBCFE8",
              label: bilingual ? (isEnFirst ? "Sister (Married • પરિણીત)" : "બહેન (પરિણીત • Married)") : lang === "gu" ? "બહેન (પરિણીત)" : "Sister (Married)"
            },
            {
              rel: "Sister",
              mar: "Unmarried",
              count: sisUnmarriedCount,
              icon: "👧",
              color: "#BE185D",
              bg: "#FFF1F2",
              border: "#FECDD3",
              label: bilingual ? (isEnFirst ? "Sister (Unmarried • અપરિણીત)" : "બહેન (અપરિણીત • Unmarried)") : lang === "gu" ? "બહેન (અપરિણીત)" : "Sister (Unmarried)"
            }
          ].map((b) => (
            <div
              key={`${b.rel}_${b.mar}`}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                background: b.bg,
                border: `1px solid ${b.border}`,
                borderRadius: 8,
                padding: "6px 8px"
              }}
            >
              <span style={{ fontWeight: 700, fontSize: "0.74rem", color: b.color }}>
                {b.icon} {b.label}
              </span>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                <button
                  type="button"
                  className="mat-btn mat-btn-outline mat-btn-sm"
                  style={{ padding: "2px 7px", fontWeight: 800 }}
                  disabled={b.count === 0}
                  onClick={() => handleSetSiblingBucketCount(b.rel, b.mar, b.count - 1)}
                >
                  −
                </button>
                <select
                  className="mat-select"
                  style={{ width: 52, padding: "3px 4px", fontWeight: 800, textAlign: "center", fontSize: "0.82rem" }}
                  value={b.count}
                  onChange={(e) => handleSetSiblingBucketCount(b.rel, b.mar, e.target.value)}
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="mat-btn mat-btn-outline mat-btn-sm"
                  style={{ padding: "2px 7px", fontWeight: 800 }}
                  disabled={b.count >= 10}
                  onClick={() => handleSetSiblingBucketCount(b.rel, b.mar, b.count + 1)}
                >
                  +
                </button>
              </div>
            </div>
          ))}
          {list.length > 0 && (
            <div
              style={{
                gridColumn: "1 / -1",
                background: "#FEF3C7",
                color: "#92400E",
                border: "1px solid #F59E0B",
                borderRadius: 8,
                padding: "5px 10px",
                fontSize: "0.76rem",
                fontWeight: 800
              }}
            >
              ✓ {formatSiblingsListSummary(list, "en").split(" | ")[0]}
              {"  •  "}
              {formatSiblingsListSummary(list, "gu").split(" | ")[0]}
            </div>
          )}
        </div>

        {list.length === 0 ? (
          isNoSiblings ? (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "#DCFCE7",
                border: "1px solid #86EFAC",
                color: "#166534",
                borderRadius: 8,
                padding: "7px 12px",
                fontSize: "0.82rem",
                fontWeight: 700
              }}
            >
              <span>✓ No Brother or Sister  •  કોઈ ભાઈ-બહેન નથી</span>
            </div>
          ) : (
            <div style={{ fontSize: "0.8rem", color: "#78350F", padding: "6px 2px" }}>
              {lang === "gu" && !bilingual
                ? "ભાઈ કે બહેનની વિગત ઉમેરવા માટે '+ ભાઈ / બહેન ઉમેરો' અથવા જો કોઈ ભાઈ-બહેન ન હોય તો 'કોઈ ભાઈ-બહેન નથી' દબાવો."
                : "Click '+ Add Brother / Sister' to add siblings, or click 'No Sibling' if the candidate has no brother or sister."}
              {form.siblings && (
                <div style={{ marginTop: 4, fontSize: "0.76rem", color: "#475569" }}>
                  <strong>Saved Note:</strong> {form.siblings}
                </div>
              )}
            </div>
          )
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {list.map((sib, idx) => {
              const renderSibDual = (propBase, labelEn, labelGu, phEn, phGu) => {
                const busy = Boolean(translatingFields[`sib_${sib.id}_${propBase}`]);
                if (!bilingual) {
                  const side = lang === "gu" ? "gu" : "en";
                  const val = side === "gu" ? (sib[`${propBase}Gu`] || sib[propBase] || "") : (sib[propBase] || "");
                  return (
                    <div className="mat-field">
                      <label className="mat-label">{lang === "gu" ? labelGu : labelEn}</label>
                      <input
                        className="mat-input"
                        value={val}
                        placeholder={lang === "gu" ? phGu : phEn}
                        onChange={(e) => {
                          const v = e.target.value;
                          updateSiblingsList((prev) =>
                            prev.map((x) =>
                              x.id === sib.id
                                ? side === "gu"
                                  ? { ...x, [`${propBase}Gu`]: v, ...(x[propBase] ? {} : { [propBase]: v }) }
                                  : { ...x, [propBase]: v }
                                : x
                            )
                          );
                        }}
                      />
                    </div>
                  );
                }
                const sides = isEnFirst ? ["en", "gu"] : ["gu", "en"];
                return (
                  <div className="mat-bf-pair-card" style={{ padding: "7px 9px", background: "#FFFFFF" }}>
                    <div className="mat-bf-pair-head" style={{ fontSize: "0.75rem" }}>
                      <span>{isEnFirst ? `${labelEn}  •  ${labelGu}` : `${labelGu}  •  ${labelEn}`}</span>
                    </div>
                    <div className="mat-bf-pair-inputs">
                      {sides.map((side, sIdx) => {
                        const isPrimaryBox = sIdx === 0;
                        const val = side === "en" ? sib[propBase] || "" : sib[`${propBase}Gu`] || "";
                        const tag =
                          side === "en"
                            ? isPrimaryBox ? "🇬🇧 English (Primary)" : "🇬🇧 English (Auto — edit)"
                            : isPrimaryBox ? "🇮🇳 ગુજરાતી (મુખ્ય)" : "🇮🇳 ગુજરાતી (ઓટો — સુધારો)";
                        return (
                          <div key={side} className={`mat-bf-lang-box ${isPrimaryBox ? "primary" : "secondary"}`}>
                            <div className={`mat-bf-lang-tag ${isPrimaryBox ? "primary" : "secondary"}`}>
                              <span>{tag}</span>
                              {!isPrimaryBox && busy && <span>⏳</span>}
                            </div>
                            <input
                              className="mat-input"
                              value={val}
                              placeholder={side === "en" ? phEn : phGu}
                              onChange={(e) => handleSiblingText(sib.id, propBase, side, e.target.value, true, primaryL)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              };

              return (
                <div
                  key={sib.id}
                  style={{
                    background: "#FFFFFF",
                    border: "1px solid #FCD34D",
                    borderRadius: 10,
                    padding: 10,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ fontWeight: 800, fontSize: "0.78rem", color: "#92400E" }}>
                      #{idx + 1} {lang === "gu" && !bilingual ? "ભાઈ / બહેન" : "Sibling"}
                    </span>
                    <button
                      type="button"
                      className="mat-btn mat-btn-danger mat-btn-sm"
                      style={{ padding: "2px 8px", fontSize: "0.72rem" }}
                      onClick={() => updateSiblingsList((prev) => prev.filter((x) => x.id !== sib.id))}
                    >
                      ✕ {lang === "gu" && !bilingual ? "દૂર કરો" : "Remove"}
                    </button>
                  </div>

                  <div className="mat-bf-shared-grid">
                    <div className="mat-field">
                      <label className="mat-label">
                        {bilingual
                          ? (isEnFirst ? "Brother / Sister  •  ભાઈ / બહેન" : "ભાઈ / બહેન  •  Brother / Sister")
                          : (lang === "gu" ? "ભાઈ / બહેન" : "Brother / Sister")}
                      </label>
                      <select
                        className="mat-select"
                        value={sib.relation || "Brother"}
                        onChange={(e) =>
                          updateSiblingsList((prev) =>
                            prev.map((x) => (x.id === sib.id ? { ...x, relation: e.target.value } : x))
                          )
                        }
                      >
                        {SIBLING_RELATION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {bilingual
                              ? (isEnFirst ? `${opt.value} (${opt.gu})` : `${opt.gu} (${opt.value})`)
                              : (lang === "gu" ? opt.gu : opt.value)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="mat-field">
                      <label className="mat-label">
                        {bilingual
                          ? (isEnFirst ? "Marital Status  •  વૈવાહિક સ્થિતિ" : "વૈવાહિક સ્થિતિ  •  Marital Status")
                          : (lang === "gu" ? "વૈવાહિક સ્થિતિ" : "Marital Status")}
                      </label>
                      <select
                        className="mat-select"
                        value={sib.maritalStatus || "Unmarried"}
                        onChange={(e) =>
                          updateSiblingsList((prev) =>
                            prev.map((x) => (x.id === sib.id ? { ...x, maritalStatus: e.target.value } : x))
                          )
                        }
                      >
                        {SIBLING_MARITAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {bilingual
                              ? (isEnFirst ? `${opt.value} (${opt.gu})` : `${opt.gu} (${opt.value})`)
                              : (lang === "gu" ? opt.gu : opt.value)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="mat-field">
                      <label className="mat-label">
                        {bilingual
                          ? (isEnFirst ? "Occupation  •  વ્યવસાય / નોકરી" : "વ્યવસાય / નોકરી  •  Occupation")
                          : (lang === "gu" ? "વ્યવસાય / નોકરી" : "Occupation")}
                      </label>
                      <MasterSelectInput
                        value={sib.occupation || ""}
                        onChange={(val) => {
                          const occLabels = getMasterOptionLabels("occupations");
                          const cleanKey = String(val || "").replace(/^OT-/i, "").trim();
                          const mappedGu =
                            !/^OT-/i.test(String(val || "").trim()) && cleanKey
                              ? occLabels?.[cleanKey] || occLabels?.[cleanKey.toUpperCase()] || ""
                              : sib.occupationGu || "";
                          updateSiblingsList((prev) =>
                            prev.map((x) =>
                              x.id === sib.id
                                ? { ...x, occupation: val, ...(mappedGu ? { occupationGu: mappedGu } : !val ? { occupationGu: "" } : {}) }
                                : x
                            )
                          );
                        }}
                        guValue={sib.occupationGu || ""}
                        onGuChange={(v) =>
                          updateSiblingsList((prev) =>
                            prev.map((x) => (x.id === sib.id ? { ...x, occupationGu: v } : x))
                          )
                        }
                        autoTranslateEnabled={autoTranslateEnabled}
                        options={activeMasterData.occupations}
                        placeholder={isEnFirst ? enT.occupation : guT.occupation}
                        allowOther={isMasterAllowOther("occupations", "occupation")}
                        lang={activeL}
                        optionLabels={getMasterOptionLabels("occupations")}
                        bilingualDisplay={bilingual ? (isEnFirst ? "enFirst" : "guFirst") : false}
                      />
                    </div>
                  </div>

                  {renderSibDual("name", "Sibling Name", "ભાઈ / બહેનનું નામ", "e.g. Rajeshbhai Parmar", "દા.ત. રાજેશભાઈ પરમાર")}
                  {renderSibDual(
                    "orgName",
                    "Company / Business / Govt. Institute Name",
                    "કંપની / ધંધા / સરકારી સંસ્થાનું નામ",
                    "e.g. TCS / Own Shop / Govt. Hospital",
                    "દા.ત. TCS / પોતાની દુકાન / સરકારી હોસ્પિટલ"
                  )}
                </div>
              );
            })}
            <div>
              <button
                type="button"
                className="mat-btn mat-btn-outline mat-btn-sm"
                style={{ borderColor: "#D97706", color: "#92400E", background: "#FFFFFF" }}
                onClick={() => updateSiblingsList((prev) => [...prev, createEmptySibling()])}
              >
                {bilingual
                  ? (isEnFirst ? "+ Add Another Sibling (+ વધુ ભાઈ / બહેન ઉમેરો)" : "+ વધુ ભાઈ / બહેન ઉમેરો (+ Add More)")
                  : (lang === "gu" ? "+ વધુ ભાઈ / બહેન ઉમેરો" : "+ Add Another Sibling")}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const handleStartEditProfile = (profile, opts = {}) => {
    const allowSelfEdit = Boolean(opts?.allowSelfEdit);
    if ((!isAdmin && !allowSelfEdit) || !profile) return;
    const parsedLegacy = parseLegacyMosal(profile.mosal);
    const parsedEnName = parseFullNameParts(profile.fullName, profile.surname);
    const parsedGuName = parseFullNameParts(profile.guFields?.fullName || "", "");
    setForm({
      ...EMPTY_FORM,
      ...profile,
      firstName: profile.firstName || parsedEnName.firstName,
      middleName: profile.middleName || parsedEnName.middleName,
      grandfatherName:
        profile.grandfatherName ||
        profile.fatherDetails?.grandfatherName ||
        parseFullNameParts(profile.fatherDetails?.name || profile.fatherName || "", profile.surname).middleName,
      motherFirstName:
        profile.motherFirstName ||
        profile.motherDetails?.firstName ||
        parseFullNameParts(profile.motherDetails?.name || profile.motherName || "", profile.surname).firstName,
      mosalSurname: profile.mosalSurname || parsedLegacy.mosalSurname,
      mosalVillage: profile.mosalVillage || parsedLegacy.mosalVillage,
      fatherDetails: (() => {
        const baseF = profile.fatherDetails
          ? { ...EMPTY_FAMILY_PERSON, ...profile.fatherDetails }
          : { ...EMPTY_FAMILY_PERSON, name: profile.fatherName || "", nameGu: profile.guFields?.fatherName || "" };
        const parsedFEn = parseFullNameParts(baseF.name, profile.surname);
        const parsedFGu = parseFullNameParts(baseF.nameGu, "");
        return {
          ...baseF,
          firstName: baseF.firstName || parsedFEn.firstName,
          grandfatherName: baseF.grandfatherName || parsedFEn.middleName,
          firstNameGu: baseF.firstNameGu || parsedFGu.firstName,
          grandfatherNameGu: baseF.grandfatherNameGu || parsedFGu.middleName
        };
      })(),
      motherDetails: (() => {
        const baseM = profile.motherDetails
          ? { ...EMPTY_FAMILY_PERSON, ...profile.motherDetails }
          : { ...EMPTY_FAMILY_PERSON, name: profile.motherName || "", nameGu: profile.guFields?.motherName || "" };
        const parsedMEn = parseFullNameParts(baseM.name, profile.surname);
        const parsedMGu = parseFullNameParts(baseM.nameGu, "");
        return {
          ...baseM,
          firstName: baseM.firstName || parsedMEn.firstName,
          firstNameGu: baseM.firstNameGu || parsedMGu.firstName
        };
      })(),
      siblingsList: Array.isArray(profile.siblingsList) ? profile.siblingsList : [],
      customFields: { ...(profile.customFields || {}) },
      guFields: {
        ...(profile.guFields || {}),
        firstName: profile.guFields?.firstName || parsedGuName.firstName,
        middleName: profile.guFields?.middleName || parsedGuName.middleName,
        grandfatherName:
          profile.guFields?.grandfatherName ||
          profile.fatherDetails?.grandfatherNameGu ||
          parseFullNameParts(profile.fatherDetails?.nameGu || profile.guFields?.fatherName || "", "").middleName,
        motherFirstName:
          profile.guFields?.motherFirstName ||
          profile.motherDetails?.firstNameGu ||
          parseFullNameParts(profile.motherDetails?.nameGu || profile.guFields?.motherName || "", "").firstName
      }
    });
    setEditingProfileId(profile.profileId);
    setSelfEditMode(allowSelfEdit);
    setSelfEditError("");
    setSelfEditClosed(false);
    setEditingReturnTab(allowSelfEdit ? "register" : activeTab === "register" ? "adminProfiles" : activeTab);
    setAdminEditNote("");
    setSubmittedProfileId("");
    setAdminViewProfile(null);
    setActiveTab("register");
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      // ignore
    }
  };

  // Generate (or reuse) a private per-profile Edit Link so Admin can share it with the candidate to self-update
  const ensureCandidateEditLink = async (profile) => {
    if (!profile?.profileId) return "";
    let token = String(profile.editToken || "").trim();
    const needsEnable = !token || profile.editLinkEnabled === false;
    if (!token) {
      token = `${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-6)}`;
    }
    if (needsEnable) {
      const nextProfiles = (store.profiles || []).map((p) =>
        p.profileId === profile.profileId
          ? { ...p, editToken: token, editLinkEnabled: true, editLinkUpdatedAt: new Date().toISOString() }
          : p
      );
      await persistStore({ ...store, profiles: nextProfiles });
    }
    const baseOrigin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://mmp-cwc.com";
    return `${baseOrigin}/#/matrimony?edit=${encodeURIComponent(profile.profileId)}&token=${encodeURIComponent(token)}`;
  };

  const handleToggleCandidateEditLink = async (profile, nextEnabled) => {
    if (!profile?.profileId) return;
    let token = String(profile.editToken || "").trim();
    if (nextEnabled && !token) {
      token = `${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-6)}`;
    }
    const nowIso = new Date().toISOString();
    const nextProfiles = (store.profiles || []).map((p) =>
      p.profileId === profile.profileId
        ? {
            ...p,
            editToken: token || p.editToken || "",
            editLinkEnabled: Boolean(nextEnabled),
            editLinkUpdatedAt: nowIso
          }
        : p
    );
    await persistStore({ ...store, profiles: nextProfiles });
    setAdminActionPopupProfile((prev) =>
      prev && prev.profileId === profile.profileId
        ? { ...prev, editToken: token || prev.editToken || "", editLinkEnabled: Boolean(nextEnabled), editLinkUpdatedAt: nowIso }
        : prev
    );
    setAdminEditSavedMsg(
      nextEnabled
        ? `🔓 Edit Link OPENED for ${profile.profileId} (${profile.fullName}) — candidate can now edit their biodata.`
        : `🔒 Edit Link CLOSED for ${profile.profileId} (${profile.fullName}) — candidate can no longer edit via link.`
    );
    setTimeout(() => setAdminEditSavedMsg(""), 5000);
  };

  const handleCopyCandidateEditLink = async (profile) => {
    const url = await ensureCandidateEditLink(profile);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setAdminEditSavedMsg(`🔗 Edit link copied for ${profile.profileId} (${profile.fullName})!`);
      setTimeout(() => setAdminEditSavedMsg(""), 5000);
    } catch {
      window.prompt(`Copy private edit link for ${profile.profileId} (${profile.fullName}):`, url);
    }
  };

  const handleSendCandidateEditLinkWhatsApp = async (profile, customMobile = "") => {
    const url = await ensureCandidateEditLink(profile);
    if (!url) return;
    const name = profile.fullName || profile.surname || profile.profileId;
    const msg =
      `Namaste ${name} (${profile.profileId}),\n` +
      `Please use this private link to review & update your Matrimony Biodata on Mumbai Meghwal Panchayat (CWC):\n${url}\n\n` +
      `નમસ્તે ${name} (${profile.profileId}),\n` +
      `તમારો મેટ્રિમોની બાયોડેટા સુધારવા / અપડેટ કરવા માટે નીચેની લિંક પર ક્લિક કરો:\n${url}`;
    const rawTarget = String(customMobile || profile.mobile || "").trim();
    const digits = rawTarget.replace(/\D/g, "");
    const waNum = digits.length === 10 ? `91${digits}` : digits;
    const waUrl = waNum
      ? `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  };

  // Auto-open Candidate Self-Edit form when visiting a private ?edit=MAT-XXXX&token=... link
  useEffect(() => {
    if (loading || selfEditHandledRef.current) return;
    try {
      const hashStr = String(window.location.hash || "");
      const qIdx = hashStr.indexOf("?");
      const queryStr = qIdx !== -1 ? hashStr.slice(qIdx + 1) : String(window.location.search || "").replace(/^\?/, "");
      if (!queryStr) return;
      const params = new URLSearchParams(queryStr);
      const editId = String(params.get("edit") || "").trim();
      const token = String(params.get("token") || "").trim();
      if (!editId || !token) return;

      selfEditHandledRef.current = true;
      const matched = (store.profiles || []).find(
        (p) => String(p.profileId || "").trim().toUpperCase() === editId.toUpperCase()
      );
      if (matched && matched.editToken && String(matched.editToken).trim() === token) {
        if (matched.editLinkEnabled === false) {
          setActiveTab("register");
          setSelfEditClosed(true);
          setSelfEditError(
            lang === "gu"
              ? "🔒 એડિટ વિકલ્પ બંધ છે (Edit option is closed). કૃપા કરીને એડમિનનો સંપર્ક કરો."
              : "🔒 Edit option is closed — This biodata edit link has been closed by the Admin."
          );
        } else {
          setSelfEditClosed(false);
          handleStartEditProfile(matched, { allowSelfEdit: true });
        }
      } else {
        setActiveTab("register");
        setSelfEditClosed(true);
        setSelfEditError(
          lang === "gu"
            ? "🔒 એડિટ વિકલ્પ બંધ છે અથવા લિંક અમાન્ય છે (Edit option is closed)."
            : "🔒 Edit option is closed — This biodata edit link is invalid or closed."
        );
      }
    } catch {
      // ignore malformed URL params
    }
  }, [loading, store.profiles]);

  const handleContactRequestSubmit = async (e) => {
    e.preventDefault();
    if (!isAuthenticatedForAction) {
      setPendingLoginAction({ type: "request", profile: contactModalProfile });
      setShowPublicLogin(true);
      return;
    }
    if (!contactModalProfile || !contactForm.name.trim() || !contactForm.mobile.trim()) return;
    const newReq = {
      id: `REQ-${Date.now()}`,
      targetProfileId: contactModalProfile.profileId,
      targetSurname: contactModalProfile.surname,
      targetGender: contactModalProfile.gender,
      requesterName: contactForm.name.trim(),
      requesterMobile: contactForm.mobile.trim(),
      requesterProfileId: contactForm.senderProfileId.trim(),
      message: contactForm.message.trim(),
      status: "new",
      createdAt: new Date().toISOString()
    };
    await persistStore({
      ...store,
      contactRequests: [newReq, ...(store.contactRequests || [])]
    });
    setContactSent(true);
    setContactForm({ name: "", mobile: "", senderProfileId: "", message: "" });
  };

  const handleUpdateRequestStatus = async (reqId, status) => {
    const updated = (store.contactRequests || []).map((r) => (r.id === reqId ? { ...r, status } : r));
    await persistStore({ ...store, contactRequests: updated });
  };

  const handleAdminLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const authObj = await signInMatrimonyAdmin(loginEmail, loginPass);
      setAdminAuth(authObj);
      setAccessRoles(getStoredAccessRoles());
      try {
        window.dispatchEvent(new Event("trust-auth-changed"));
      } catch {}
      setShowAdminLogin(false);
      setLoginEmail("");
      setLoginPass("");
      setActiveTab("adminProfiles");
    } catch (err) {
      setLoginError(err.message || "Login failed");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleAdminLogout = () => {
    signOutMatrimonyAdmin();
    setAdminAuth(null);
    try {
      window.dispatchEvent(new Event("trust-auth-changed"));
    } catch {}
    if (activeTab.startsWith("admin")) setActiveTab("dashboard");
  };

  const handleTogglePaidModeImmediate = async (checked) => {
    const nextSettings = { ...settingsDraft, isPaidMode: checked };
    setSettingsDraft(nextSettings);
    await persistStore({ ...store, settings: nextSettings });
    setSettingsSavedMsg(t.settingsSaved);
    setTimeout(() => setSettingsSavedMsg(""), 2500);
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    await persistStore({ ...store, settings: settingsDraft });
    setSettingsSavedMsg(t.settingsSaved);
    setTimeout(() => setSettingsSavedMsg(""), 2500);
  };

  const handleSaveMasterData = async (nextMasterData) => {
    await persistStore({ ...store, masterData: nextMasterData });
  };

  const handleSaveMasterTables = async (nextMasterTables, nextMasterData = null) => {
    await persistStore({
      ...store,
      masterTables: nextMasterTables,
      ...(nextMasterData ? { masterData: nextMasterData } : {})
    });
  };

  // Auto-fill linked secondary columns when a standard Master Data dropdown has a multi-column table (e.g. surnames -> Surname Category)
  const handleMasterFieldSelect = (fieldName, masterKey, nextVal) => {
    setForm((prev) => {
      const nextCustom = { ...(prev.customFields || {}) };
      const tbl = activeMasterTables?.[masterKey];
      if (tbl && Array.isArray(tbl.columns) && tbl.columns.length > 1) {
        const pCol = tbl.primaryColumn;
        const secondaryCols = tbl.columns.filter((c) => c !== pCol);
        const matchedRow = (tbl.rows || []).find(
          (r) =>
            String(r?.[pCol] || "").trim().toUpperCase() ===
            String(nextVal || "").trim().toUpperCase()
        );
        for (const colName of secondaryCols) {
          nextCustom[`mt_${masterKey}__${colName}`] = matchedRow ? matchedRow[colName] || "" : "";
        }
      }
      return { ...prev, [fieldName]: nextVal, customFields: nextCustom };
    });
  };

  const renderMasterLinkedPreview = (masterKey, currentVal) => {
    const tbl = activeMasterTables?.[masterKey];
    if (!tbl || !Array.isArray(tbl.columns) || tbl.columns.length <= 1 || !currentVal) return null;
    const secondaryCols = tbl.columns.filter((c) => c !== tbl.primaryColumn);
    return (
      <div
        style={{
          marginTop: 5,
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
          background: "#F0FDF4",
          border: "1px solid #BBF7D0",
          borderRadius: 8,
          padding: "4px 8px",
          fontSize: "0.74rem",
          color: "#166534",
          fontWeight: 600
        }}
      >
        {secondaryCols.map((colName) => (
          <span key={colName}>
            {colName}: <strong>{form.customFields?.[`mt_${masterKey}__${colName}`] || "-"}</strong>
          </span>
        ))}
      </div>
    );
  };

  const handleSaveSupportTables = async (nextSupportTables) => {
    await persistStore({ ...store, supportTables: nextSupportTables });
  };

  const handleSaveCustomFields = async (nextCustomFields) => {
    await persistStore({ ...store, customFields: nextCustomFields });
  };

  const getLinkedTableForSource = (masterKey, supportTableId) => {
    if (supportTableId) {
      return activeSupportTables.find((t) => t.id === supportTableId) || null;
    }
    if (masterKey && activeMasterTables?.[masterKey]?.columns?.length > 0) {
      return activeMasterTables[masterKey];
    }
    return null;
  };

  const getCustomFieldOptions = (cf) => {
    const tbl = getLinkedTableForSource(cf.masterKey, cf.supportTableId);
    if (tbl && Array.isArray(tbl.rows) && tbl.rows.length > 0) {
      const col = cf.sourceColumn || tbl.primaryColumn || tbl.columns?.[0];
      const seen = new Set();
      const opts = [];
      for (const r of tbl.rows) {
        const v = String(r?.[col] || "").trim();
        if (v && !seen.has(v.toUpperCase())) {
          seen.add(v.toUpperCase());
          opts.push(v);
        }
      }
      if (opts.length) return opts.sort((a, b) => a.localeCompare(b));
    }
    if (cf.masterKey && Array.isArray(activeMasterData?.[cf.masterKey])) {
      return activeMasterData[cf.masterKey];
    }
    return Array.isArray(cf.options) ? cf.options : [];
  };

  const handleCustomFileUpload = async (file, setVal) => {
    if (!file) return;
    try {
      setSaving(true);
      if (file.type.startsWith("image/")) {
        const uploadedUrl = await uploadMatrimonyPhoto(file, adminAuth?.idToken || "");
        setVal(uploadedUrl);
      } else {
        const reader = new FileReader();
        reader.onload = (ev) => setVal(ev.target.result || "");
        reader.readAsDataURL(file);
      }
    } catch {
      setFormError("Could not upload file. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const renderCustomFieldsForSection = (sectionKey, { bilingual = false, primaryL = "en" } = {}) => {
    const fields = activeCustomFields.filter(
      (f) => (f.section || "extra") === sectionKey && (isAdmin || !isFieldHidden(f.id))
    );
    if (!fields.length) return null;
    const isEnFirst = primaryL === "en";
    return fields.map((cf) => {
      const enLbl = String(cf.labelEn || cf.id || "").replace(/\s*\*+\s*$/g, "").trim();
      const guLbl = String(cf.labelGu || "").replace(/\s*\*+\s*$/g, "").trim();
      const lbl = bilingual
        ? guLbl && guLbl !== enLbl
          ? isEnFirst
            ? `${enLbl}  •  ${guLbl}`
            : `${guLbl}  •  ${enLbl}`
          : enLbl
        : lang === "gu"
        ? guLbl || enLbl
        : enLbl;
      const val = form.customFields?.[cf.id];
      const setVal = (nextVal) =>
        setForm((prev) => ({
          ...prev,
          customFields: { ...(prev.customFields || {}), [cf.id]: nextVal }
        }));

      const renderCfLabelContent = () => (
        <>
          <span>{lbl}</span>
          {cf.required && <span style={{ color: "#DC2626", fontWeight: 800 }}> *</span>}
          {isAdmin && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 6, verticalAlign: "middle" }}>
              <button
                type="button"
                disabled={saving}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleToggleCustomFieldMandatory(cf.id);
                }}
                title={cf.required ? "Currently Mandatory — click to make Optional" : "Currently Optional — click to make Mandatory"}
                style={{
                  padding: "1px 6px",
                  fontSize: "0.65rem",
                  fontWeight: 700,
                  borderRadius: 999,
                  cursor: "pointer",
                  lineHeight: 1.3,
                  border: cf.required ? "1px solid #DC2626" : "1px solid #94A3B8",
                  background: cf.required ? "#FEF2F2" : "#F8FAFC",
                  color: cf.required ? "#B91C1C" : "#475569"
                }}
              >
                {cf.required ? "* Mandatory" : "Optional"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleToggleFieldHidden(cf.id);
                }}
                title={isFieldHidden(cf.id) ? "Hidden from users — click to Unhide" : "Visible to users — click to Hide"}
                style={{
                  padding: "1px 6px",
                  fontSize: "0.65rem",
                  fontWeight: 700,
                  borderRadius: 999,
                  cursor: "pointer",
                  lineHeight: 1.3,
                  border: isFieldHidden(cf.id) ? "1px solid #B91C1C" : "1px solid #0D9488",
                  background: isFieldHidden(cf.id) ? "#FEE2E2" : "#F0FDFA",
                  color: isFieldHidden(cf.id) ? "#991B1B" : "#0F766E"
                }}
              >
                {isFieldHidden(cf.id) ? "🙈 Show" : "👁️ Hide"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleOpenEditFieldModal(cf.id, sectionKey);
                }}
                title={`Edit "${enLbl}" field settings`}
                style={{
                  padding: "1px 5px",
                  fontSize: "0.66rem",
                  borderRadius: 6,
                  cursor: "pointer",
                  border: "1px solid #CBD5E1",
                  background: "#FFFFFF",
                  color: "#0D4B5E"
                }}
              >
                ✏️
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDeleteCustomFieldInline(cf.id);
                }}
                title={`Delete "${enLbl}" field`}
                style={{
                  padding: "1px 5px",
                  fontSize: "0.66rem",
                  borderRadius: 6,
                  cursor: "pointer",
                  border: "1px solid #FECACA",
                  background: "#FEF2F2",
                  color: "#DC2626"
                }}
              >
                🗑️
              </button>
            </span>
          )}
        </>
      );

      if (cf.type === "composite") {
        return (
          <div key={cf.id} className={`mat-field${validationErrors?.[cf.id] ? " mat-field-invalid" : ""}`} data-field-key={cf.id}>
            <label className="mat-label">{renderCfLabelContent()}</label>
            <CompositeSubFieldsInput
              value={val || ""}
              onChange={(combined, syncedMap = {}) => {
                setForm((prev) => ({
                  ...prev,
                  ...syncedMap,
                  customFields: { ...(prev.customFields || {}), [cf.id]: combined }
                }));
              }}
              subFields={Array.isArray(cf.subFields) && cf.subFields.length >= 2 ? cf.subFields : DEFAULT_COMPOSITE_SUBFIELDS}
              separator={cf.subFieldSeparator !== undefined ? cf.subFieldSeparator : " "}
              autoTitleCase={cf.autoTitleCase !== false}
              required={Boolean(cf.required)}
              resolveSubFieldOptions={getCustomFieldOptions}
              lang={bilingual ? primaryL : lang}
            />
          </div>
        );
      }

      if (cf.type === "checkbox") {
        return (
          <div key={cf.id} className={`mat-field${validationErrors?.[cf.id] ? " mat-field-invalid" : ""}`} data-field-key={cf.id} style={{ justifyContent: "center" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem", fontWeight: 600, flexWrap: "wrap" }}>
              <input type="checkbox" checked={Boolean(val)} onChange={(e) => setVal(e.target.checked)} />
              {renderCfLabelContent()}
            </label>
          </div>
        );
      }

      if (cf.type === "dropdown") {
        const linkedTable = getLinkedTableForSource(cf.masterKey, cf.supportTableId);
        const sourceCol = linkedTable ? cf.sourceColumn || linkedTable.primaryColumn || linkedTable.columns?.[0] : "";
        const secondaryCols = linkedTable
          ? Array.isArray(cf.extractColumns)
            ? cf.extractColumns.filter((c) => linkedTable.columns.includes(c) && c !== sourceCol)
            : (linkedTable.columns || []).filter((c) => c !== sourceCol)
          : [];

        const handleDropdownChange = (nextVal) => {
          setForm((prev) => {
            const nextCustom = { ...(prev.customFields || {}), [cf.id]: nextVal };
            if (linkedTable && secondaryCols.length > 0) {
              const matchedRow = (linkedTable.rows || []).find(
                (r) =>
                  String(r?.[sourceCol] || "").trim().toUpperCase() ===
                  String(nextVal || "").trim().toUpperCase()
              );
              for (const colName of secondaryCols) {
                nextCustom[`${cf.id}__${colName}`] = matchedRow ? matchedRow[colName] || "" : "";
              }
            }
            return { ...prev, customFields: nextCustom };
          });
        };

        return (
          <div key={cf.id} className={`mat-field${validationErrors?.[cf.id] ? " mat-field-invalid" : ""}`} data-field-key={cf.id}>
            <label className="mat-label">{renderCfLabelContent()}</label>
            <MasterSelectInput
              value={val || ""}
              onChange={handleDropdownChange}
              options={getCustomFieldOptions(cf)}
              required={cf.required}
              hasError={Boolean(validationErrors?.[cf.id])}
              placeholder={cf.placeholder || lbl}
              allowOther={isMasterAllowOther(cf.masterKey) || Boolean(cf.allowOther)}
              lang={bilingual ? primaryL : lang}
              optionLabels={getMasterOptionLabels(cf.masterKey)}
              bilingualDisplay={bilingual ? (isEnFirst ? "enFirst" : "guFirst") : undefined}
            />
            {linkedTable && secondaryCols.length > 0 && val && cf.showExtractedOnForm && (
              <div
                style={{
                  marginTop: 6,
                  display: "flex",
                  gap: 6,
                  flexWrap: "wrap",
                  background: "#F0FDF4",
                  border: "1px solid #BBF7D0",
                  borderRadius: 8,
                  padding: "5px 8px",
                  fontSize: "0.75rem",
                  color: "#166534",
                  fontWeight: 600
                }}
              >
                {secondaryCols.map((colName) => (
                  <span key={colName}>
                    {colName}: <strong>{form.customFields?.[`${cf.id}__${colName}`] || "-"}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      }

      if (cf.type === "multiselect") {
        const opts = getCustomFieldOptions(cf);
        const arr = Array.isArray(val) ? val : [];
        const toggleOpt = (opt) => {
          if (arr.includes(opt)) setVal(arr.filter((x) => x !== opt));
          else setVal([...arr, opt]);
        };
        return (
          <div key={cf.id} className={`mat-field${validationErrors?.[cf.id] ? " mat-field-invalid" : ""}`} data-field-key={cf.id}>
            <label className="mat-label">{renderCfLabelContent()}</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "6px 0" }}>
              {opts.map((opt) => {
                const checked = arr.includes(opt);
                return (
                  <label
                    key={opt}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "5px 10px",
                      borderRadius: 999,
                      border: `1px solid ${checked ? "#D97706" : "#CBD5E1"}`,
                      background: checked ? "#FFFBEB" : "#FFFFFF",
                      fontSize: "0.8rem",
                      fontWeight: checked ? 700 : 500,
                      cursor: "pointer"
                    }}
                  >
                    <input type="checkbox" checked={checked} onChange={() => toggleOpt(opt)} />
                    {opt}
                  </label>
                );
              })}
            </div>
          </div>
        );
      }

      if (cf.type === "radio") {
        const opts = getCustomFieldOptions(cf);
        return (
          <div key={cf.id} className={`mat-field${validationErrors?.[cf.id] ? " mat-field-invalid" : ""}`} data-field-key={cf.id}>
            <label className="mat-label">{renderCfLabelContent()}</label>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", padding: "6px 0" }}>
              {opts.map((opt) => (
                <label
                  key={opt}
                  style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.83rem", fontWeight: 600, cursor: "pointer" }}
                >
                  <input
                    type="radio"
                    name={`cf_radio_${cf.id}`}
                    required={cf.required}
                    checked={val === opt}
                    onChange={() => setVal(opt)}
                  />
                  {opt}
                </label>
              ))}
            </div>
          </div>
        );
      }

      if (cf.type === "file") {
        const isImg = typeof val === "string" && (val.startsWith("data:image") || /\.(jpg|jpeg|png|webp)/i.test(val) || val.includes("drive.google.com/thumbnail"));
        return (
          <div key={cf.id} className={`mat-field${validationErrors?.[cf.id] ? " mat-field-invalid" : ""}`} data-field-key={cf.id}>
            <label className="mat-label">{renderCfLabelContent()}</label>
            <input
              type="file"
              accept="image/*,.pdf"
              className="mat-input"
              required={cf.required && !val}
              onChange={(e) => handleCustomFileUpload(e.target.files?.[0], setVal)}
            />
            {val && (
              <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
                {isImg ? (
                  <img src={val} alt={lbl} className="mat-thumb" />
                ) : (
                  <span className="mat-badge approved">📎 File Attached</span>
                )}
                <button type="button" className="mat-btn mat-btn-outline mat-btn-sm" onClick={() => setVal("")}>
                  Remove
                </button>
              </div>
            )}
          </div>
        );
      }

      if (cf.type === "textarea") {
        return (
          <div key={cf.id} className={`mat-field${validationErrors?.[cf.id] ? " mat-field-invalid" : ""}`} data-field-key={cf.id}>
            <label className="mat-label">{renderCfLabelContent()}</label>
            <textarea
              rows={2}
              className="mat-textarea"
              required={cf.required}
              placeholder={cf.placeholder || ""}
              value={val || ""}
              onChange={(e) => setVal(e.target.value)}
            />
          </div>
        );
      }

      const inputTypeMap = {
        number: "number",
        date: "date",
        time: "time",
        phone: "tel",
        email: "email",
        url: "url",
        text: "text"
      };

      return (
        <div key={cf.id} className={`mat-field${validationErrors?.[cf.id] ? " mat-field-invalid" : ""}`} data-field-key={cf.id}>
          <label className="mat-label">{renderCfLabelContent()}</label>
          <input
            type={inputTypeMap[cf.type] || "text"}
            className="mat-input"
            required={cf.required}
            placeholder={cf.placeholder || ""}
            value={val || ""}
            onChange={(e) => setVal(e.target.value)}
          />
        </div>
      );
    });
  };

  // ── FORM FIELD EDIT / HIDE / REORDER HELPERS (Admin Drag & Drop + Inline Edit/Delete) ──
  const activeFieldConfig = reorderMode ? fieldConfigDraft : store.formFieldConfig || {};

  const getMasterOptionLabels = (masterKey) => {
    if (!masterKey) return null;
    return activeMasterTables?.__gujarati?.[masterKey] || null;
  };

  const isMasterAllowOther = (masterKey, fieldKey = "") => {
    if (masterKey && Boolean(activeMasterTables?.__allowOther?.[masterKey])) return true;
    if (fieldKey && Boolean(activeFieldConfig?.[fieldKey]?.allowOther)) return true;
    return false;
  };

  const getBuiltInLabel = (fieldKey, fallbackLabel, overrideLang = null) => {
    const activeL = overrideLang || lang;
    const cfg = activeFieldConfig?.[fieldKey];
    if (cfg) {
      if (activeL === "gu") {
        if (cfg.labelGu && String(cfg.labelGu).trim()) return cfg.labelGu;
        return fallbackLabel;
      }
      if (cfg.labelEn && String(cfg.labelEn).trim()) return cfg.labelEn;
    }
    return fallbackLabel;
  };

  const BUILTIN_LABEL_KEYS = [
    { key: "fullName", tKey: "lblFullName" },
    { key: "surname", tKey: "lblSurname" },
    { key: "gender", tKey: "lblGender" },
    { key: "dob", tKey: "lblDob" },
    { key: "height", tKey: "lblHeight" },
    { key: "maritalStatus", tKey: "lblMarital" },
    { key: "diet", tKey: "lblDiet" },
    { key: "photo", tKey: "lblPhoto" },
    { key: "city", tKey: "lblCity" },
    { key: "currentAddress", tKey: "lblCurrentAddress" },
    { key: "nativeVillage", tKey: "lblNativeVillage" },
    { key: "mosalSurname", tKey: "lblMosalSurname" },
    { key: "mosalVillage", tKey: "lblMosalVillage" },
    { key: "gotra", tKey: "lblGotra" },
    { key: "isNri", tKey: "lblNri" },
    { key: "education", tKey: "lblEducation" },
    { key: "occupation", tKey: "lblOccupation" },
    { key: "company", tKey: "lblCompany" },
    { key: "income", tKey: "lblIncome" },
    { key: "fatherName", tKey: "lblFatherName" },
    { key: "motherName", tKey: "lblMotherName" },
    { key: "siblings", tKey: "lblSiblings" },
    { key: "managedBy", tKey: "lblManagedBy" },
    { key: "mobile", tKey: "lblMobile" },
    { key: "email", tKey: "lblEmail" }
  ];

  const handleOpenBilingualLabels = () => {
    const enT = MATRIMONY_TRANSLATIONS.en;
    const guT = MATRIMONY_TRANSLATIONS.gu;
    const curCfg = store.formFieldConfig || {};
    const builtIn = {};
    BUILTIN_LABEL_KEYS.forEach(({ key, tKey }) => {
      const c = curCfg[key] || {};
      builtIn[key] = {
        labelEn: c.labelEn || enT[tKey] || key,
        labelGu: c.labelGu || guT[tKey] || "",
        subFields:
          c.type === "composite" && Array.isArray(c.subFields)
            ? normalizeCompositeSubFields(c.subFields)
            : null
      };
    });
    const custom = (store.customFields || []).map((cf) => ({
      id: cf.id,
      labelEn: cf.labelEn || "",
      labelGu: cf.labelGu || "",
      subFields:
        cf.type === "composite" && Array.isArray(cf.subFields)
          ? normalizeCompositeSubFields(cf.subFields)
          : null
    }));
    const sections = (store.customSections || []).map((s) => ({
      id: s.id,
      titleEn: stripLeadingSectionNumber(s.titleEn || ""),
      titleGu: stripLeadingSectionNumber(s.titleGu || "")
    }));
    setBilingualLabelsDraft({ builtIn, custom, sections });
    setBilingualLabelsSavedMsg("");
    setFormViewMode("labels");
  };

  const handleSaveBilingualLabels = async () => {
    if (!bilingualLabelsDraft) return;
    const nextFieldConfig = { ...(store.formFieldConfig || {}) };
    Object.entries(bilingualLabelsDraft.builtIn || {}).forEach(([key, entry]) => {
      const prev = nextFieldConfig[key] || {};
      const next = {
        ...prev,
        labelEn: String(entry.labelEn || "").trim(),
        labelGu: String(entry.labelGu || "").trim()
      };
      if (Array.isArray(entry.subFields) && prev.type === "composite") {
        next.subFields = entry.subFields.map((sf) => ({
          ...sf,
          label: String(sf.label || "").trim(),
          labelGu: String(sf.labelGu || "").trim()
        }));
      }
      nextFieldConfig[key] = next;
    });

    const customById = new Map((bilingualLabelsDraft.custom || []).map((c) => [c.id, c]));
    const nextCustomFields = (store.customFields || []).map((cf) => {
      const ed = customById.get(cf.id);
      if (!ed) return cf;
      const next = {
        ...cf,
        labelEn: String(ed.labelEn || "").trim() || cf.labelEn,
        labelGu: String(ed.labelGu || "").trim()
      };
      if (Array.isArray(ed.subFields) && cf.type === "composite") {
        next.subFields = ed.subFields.map((sf) => ({
          ...sf,
          label: String(sf.label || "").trim(),
          labelGu: String(sf.labelGu || "").trim()
        }));
      }
      return next;
    });

    const secById = new Map((bilingualLabelsDraft.sections || []).map((s) => [s.id, s]));
    const nextCustomSections = (store.customSections || []).map((s) => {
      const ed = secById.get(s.id);
      if (!ed) return s;
      return {
        ...s,
        titleEn: String(ed.titleEn || "").trim() || s.titleEn,
        titleGu: String(ed.titleGu || "").trim()
      };
    });

    await persistStore({
      ...store,
      formFieldConfig: nextFieldConfig,
      customFields: nextCustomFields,
      customSections: nextCustomSections
    });
    setBilingualLabelsSavedMsg("✅ Saved all English & Gujarati labels!");
    setTimeout(() => setBilingualLabelsSavedMsg(""), 4000);
  };

  const isSurnameSyncedFromComposite = useMemo(() => {
    const fnCfg = activeFieldConfig?.fullName;
    if (fnCfg?.type === "composite" && Array.isArray(fnCfg.subFields)) {
      if (normalizeCompositeSubFields(fnCfg.subFields).some((sf) => !sf.hidden && sf.syncToField === "surname")) {
        return true;
      }
    }
    return activeCustomFields.some(
      (cf) =>
        cf.type === "composite" &&
        Array.isArray(cf.subFields) &&
        normalizeCompositeSubFields(cf.subFields).some((sf) => !sf.hidden && sf.syncToField === "surname")
    );
  }, [activeFieldConfig, activeCustomFields]);

  const isCoreLockedField = (fieldKey) => {
    if (fieldKey === "surname" && isSurnameSyncedFromComposite) return false;
    return CORE_LOCKED_FIELDS.has(fieldKey);
  };

  const BUILTIN_DEFAULT_REQUIRED = {
    fullName: true,
    surname: true,
    gender: true,
    dob: true,
    maritalStatus: true,
    nativeVillage: true,
    city: true,
    mobile: true
  };

  const isBuiltInRequired = (fieldKey, defaultReq) => {
    const cfg = activeFieldConfig?.[fieldKey];
    if (cfg && typeof cfg.required === "boolean") return cfg.required;
    if (typeof defaultReq === "boolean") return defaultReq;
    return Boolean(BUILTIN_DEFAULT_REQUIRED[fieldKey]);
  };

  const handleToggleFieldMandatory = async (fieldKey) => {
    if (!isAdmin || !fieldKey) return;
    const curReq = isBuiltInRequired(fieldKey);
    const nextReq = !curReq;
    const nextFieldConfig = {
      ...activeFieldConfig,
      [fieldKey]: {
        ...(activeFieldConfig?.[fieldKey] || {}),
        required: nextReq
      }
    };
    await persistStore({
      ...store,
      formFieldConfig: nextFieldConfig
    });
    setOrderSavedMsg(nextReq ? `Marked field as Mandatory (*)` : `Marked field as Optional`);
    setTimeout(() => setOrderSavedMsg(""), 3000);
  };

  const handleToggleCustomFieldMandatory = async (fieldId) => {
    if (!isAdmin || !fieldId) return;
    const nextCustomFields = activeCustomFields.map((f) =>
      f.id === fieldId ? { ...f, required: !f.required } : f
    );
    await persistStore({
      ...store,
      customFields: nextCustomFields
    });
    const updated = nextCustomFields.find((f) => f.id === fieldId);
    setOrderSavedMsg(updated?.required ? `Marked "${updated.labelEn || fieldId}" as Mandatory (*)` : `Marked "${updated?.labelEn || fieldId}" as Optional`);
    setTimeout(() => setOrderSavedMsg(""), 3000);
  };

  const handleToggleFieldHidden = async (fieldKey) => {
    if (!isAdmin || !fieldKey) return;
    const curHidden = isFieldHidden(fieldKey);
    const nextHidden = !curHidden;
    const nextFieldConfig = {
      ...activeFieldConfig,
      [fieldKey]: {
        ...(activeFieldConfig?.[fieldKey] || {}),
        hidden: nextHidden
      }
    };
    let nextMasterTables = activeMasterTables;
    // If unhiding a field whose linked Master Table was hidden, also unhide that master key
    if (!nextHidden) {
      const linkedMasterKey =
        FIELD_TO_MASTER_KEY[fieldKey] ||
        (() => {
          const cf = activeCustomFields.find((f) => f.id === fieldKey);
          return cf && cf.dataSource === "master" ? cf.dataSourceKey || cf.masterKey : null;
        })();
      if (linkedMasterKey && hiddenMasterKeySet.has(linkedMasterKey)) {
        nextMasterTables = {
          ...activeMasterTables,
          __hiddenKeys: (activeMasterTables?.__hiddenKeys || []).filter((k) => k !== linkedMasterKey)
        };
      }
    }
    await persistStore({
      ...store,
      formFieldConfig: nextFieldConfig,
      ...(nextMasterTables !== activeMasterTables ? { masterTables: nextMasterTables } : {})
    });
    setOrderSavedMsg(nextHidden ? `🙈 Hidden field from user form` : `👁️ Unhidden field on user form`);
    setTimeout(() => setOrderSavedMsg(""), 3000);
  };

  const renderAdminMandatoryPill = (fieldKey) => {
    if (!isAdmin) return null;
    const isReq = isBuiltInRequired(fieldKey);
    const isHid = isFieldHidden(fieldKey);
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 6, verticalAlign: "middle", flexWrap: "wrap" }}>
        <button
          type="button"
          disabled={saving}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleToggleFieldMandatory(fieldKey);
          }}
          title={isReq ? "Currently Mandatory — click to make Optional" : "Currently Optional — click to make Mandatory"}
          style={{
            padding: "1px 7px",
            fontSize: "0.66rem",
            fontWeight: 700,
            borderRadius: 999,
            cursor: "pointer",
            lineHeight: 1.35,
            border: isReq ? "1px solid #DC2626" : "1px solid #94A3B8",
            background: isReq ? "#FEF2F2" : "#F8FAFC",
            color: isReq ? "#B91C1C" : "#475569"
          }}
        >
          {isReq ? "* Mandatory" : "Optional"}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleToggleFieldHidden(fieldKey);
          }}
          title={isHid ? "Hidden from users — click to Unhide" : "Visible to users — click to Hide"}
          style={{
            padding: "1px 7px",
            fontSize: "0.66rem",
            fontWeight: 700,
            borderRadius: 999,
            cursor: "pointer",
            lineHeight: 1.35,
            border: isHid ? "1px solid #B91C1C" : "1px solid #0D9488",
            background: isHid ? "#FEE2E2" : "#F0FDFA",
            color: isHid ? "#991B1B" : "#0F766E"
          }}
        >
          {isHid ? "🙈 Hidden (Show)" : "👁️ Hide"}
        </button>
      </span>
    );
  };

  const FIELD_TO_MASTER_KEY = {
    surname: "surnames",
    mosalSurname: "surnames",
    nativeVillage: "nativeVillages",
    mosalVillage: "nativeVillages",
    education: "educations",
    occupation: "occupations",
    city: "cities",
    height: "heights",
    maritalStatus: "maritalStatuses",
    diet: "diets",
    income: "incomes",
    gotra: "gotras",
    managedBy: "managedBys"
  };

  const hiddenMasterKeySet = useMemo(
    () => new Set(Array.isArray(activeMasterTables?.__hiddenKeys) ? activeMasterTables.__hiddenKeys : []),
    [activeMasterTables]
  );

  const isFieldHidden = (fieldKey) => {
    const linkedMasterKey = FIELD_TO_MASTER_KEY[fieldKey];
    if (linkedMasterKey && hiddenMasterKeySet.has(linkedMasterKey)) return true;
    const cf = activeCustomFields.find((f) => f.id === fieldKey);
    if (cf && cf.dataSource === "master" && hiddenMasterKeySet.has(cf.dataSourceKey || cf.masterKey)) {
      return true;
    }
    return Boolean(activeFieldConfig?.[fieldKey]?.hidden);
  };

  // Keep PDF / Image / WhatsApp biodata exports synced with active (unhidden) fields dynamically
  useEffect(() => {
    const allKeys = [
      ...Object.values(DEFAULT_SECTION_FIELD_ORDER).flat(),
      ...activeCustomFields.map((f) => f.id)
    ];
    const hiddenKeys = allKeys.filter((k) => isFieldHidden(k));
    setActivePdfHiddenFieldKeys(hiddenKeys);
  }, [activeFieldConfig, activeMasterTables, activeCustomFields]);

  // In Normal Bilingual Form: hide completely for regular users, but keep visible (muted) for Admins so they can 1-click Unhide
  const canShowFieldInBilingualForm = (fieldKey) => isAdmin || !isFieldHidden(fieldKey);
  const getAdminHiddenStyle = (fieldKey) =>
    isAdmin && isFieldHidden(fieldKey)
      ? { background: "#F1F5F9", border: "1.5px dashed #94A3B8", borderRadius: 10, padding: "6px 8px" }
      : undefined;

  const stripLeadingSectionNumber = (title = "") =>
    String(title || "")
      .trim()
      .replace(/^[\d૦૧૨૩૪૫૬૭૮૯]+\s*[.\-)]\s*/, "")
      .trim();

  const activeCustomSections = useMemo(
    () => (Array.isArray(store.customSections) ? store.customSections : []),
    [store.customSections]
  );

  const allSectionKeys = useMemo(
    () => [...Object.keys(DEFAULT_SECTION_FIELD_ORDER), ...activeCustomSections.map((s) => s.id)],
    [activeCustomSections]
  );

  const orderedSectionIds = useMemo(() => {
    const defaultIds = ["personal", "community", "career", "family", ...activeCustomSections.map((s) => s.id), "extra"];
    const validSet = new Set(defaultIds);
    const saved = Array.isArray(store.sectionOrder) ? store.sectionOrder.filter((id) => validSet.has(id)) : [];
    const result = [...saved];
    for (const id of defaultIds) {
      if (!result.includes(id)) {
        // Insert new custom sections right before "extra" if "extra" is already placed
        const extraIdx = result.indexOf("extra");
        if (id !== "extra" && extraIdx !== -1) {
          result.splice(extraIdx, 0, id);
        } else {
          result.push(id);
        }
      }
    }
    return result;
  }, [store.sectionOrder, activeCustomSections]);

  const getSectionBaseTitle = (secId, forceLang = null) => {
    const activeL = forceLang || lang;
    const savedBuiltIn = store.sectionTitles?.[secId];
    if (savedBuiltIn && (savedBuiltIn.titleEn || savedBuiltIn.titleGu)) {
      const raw = activeL === "gu" ? (savedBuiltIn.titleGu || savedBuiltIn.titleEn) : (savedBuiltIn.titleEn || savedBuiltIn.titleGu);
      return stripLeadingSectionNumber(raw);
    }
    const trObj = MATRIMONY_TRANSLATIONS[activeL] || t;
    if (secId === "personal") return stripLeadingSectionNumber(trObj.secPersonal);
    if (secId === "community") return stripLeadingSectionNumber(trObj.secCommunity);
    if (secId === "career") return stripLeadingSectionNumber(trObj.secCareer);
    if (secId === "family") return stripLeadingSectionNumber(trObj.secFamily);
    if (secId === "extra") return activeL === "gu" ? "વધારાની માહિતી" : "Additional Details";
    const secObj = activeCustomSections.find((s) => s.id === secId);
    if (secObj) {
      const raw = activeL === "gu" ? (secObj.titleGu || secObj.titleEn) : secObj.titleEn;
      return stripLeadingSectionNumber(raw);
    }
    return secId;
  };

  const handleMoveSection = async (secId, direction, visibleIds = null) => {
    const list = [...orderedSectionIds];
    const fromIdx = list.indexOf(secId);
    if (fromIdx === -1) return;

    let toIdx = fromIdx + direction;
    if (Array.isArray(visibleIds) && visibleIds.length > 0) {
      const visIdx = visibleIds.indexOf(secId);
      const targetVisIdx = visIdx + direction;
      if (visIdx === -1 || targetVisIdx < 0 || targetVisIdx >= visibleIds.length) return;
      const targetSecId = visibleIds[targetVisIdx];
      toIdx = list.indexOf(targetSecId);
      if (toIdx === -1) return;
    } else if (toIdx < 0 || toIdx >= list.length) {
      return;
    }

    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    await persistStore({
      ...store,
      sectionOrder: list
    });
    setOrderSavedMsg(`Moved "${getSectionBaseTitle(secId)}" — section numbers updated automatically!`);
    setTimeout(() => setOrderSavedMsg(""), 3000);
  };

  const handleOpenAddSectionModal = () => {
    setEditingSectionId(null);
    setSectionTitleEn("");
    setSectionTitleGu("");
    setShowSectionModal(true);
  };

  const handleOpenEditSectionModal = (secObjOrId) => {
    if (typeof secObjOrId === "string") {
      const secId = secObjOrId;
      const customMatch = activeCustomSections.find((s) => s.id === secId);
      if (customMatch) {
        setEditingSectionId(customMatch.id);
        setSectionTitleEn(stripLeadingSectionNumber(customMatch.titleEn || ""));
        setSectionTitleGu(stripLeadingSectionNumber(customMatch.titleGu || ""));
      } else {
        setEditingSectionId(secId);
        setSectionTitleEn(getSectionBaseTitle(secId, "en"));
        setSectionTitleGu(getSectionBaseTitle(secId, "gu"));
      }
      setShowSectionModal(true);
      return;
    }
    setEditingSectionId(secObjOrId.id);
    setSectionTitleEn(stripLeadingSectionNumber(secObjOrId.titleEn || ""));
    setSectionTitleGu(stripLeadingSectionNumber(secObjOrId.titleGu || ""));
    setShowSectionModal(true);
  };

  const handleSaveSectionModal = async (e) => {
    e.preventDefault();
    const cleanEn = stripLeadingSectionNumber(sectionTitleEn);
    if (!cleanEn) return;
    const cleanGu = stripLeadingSectionNumber(sectionTitleGu) || cleanEn;
    if (editingSectionId) {
      const isCustom = activeCustomSections.some((s) => s.id === editingSectionId);
      if (isCustom) {
        const nextSections = activeCustomSections.map((s) =>
          s.id === editingSectionId
            ? {
                ...s,
                titleEn: cleanEn,
                titleGu: cleanGu
              }
            : s
        );
        await persistStore({ ...store, customSections: nextSections });
      } else {
        await persistStore({
          ...store,
          sectionTitles: {
            ...(store.sectionTitles || {}),
            [editingSectionId]: { titleEn: cleanEn, titleGu: cleanGu }
          }
        });
      }
      setOrderSavedMsg(`Renamed section to "${cleanEn}"!`);
    } else {
      const newSec = {
        id: `sec_${Date.now()}`,
        titleEn: cleanEn,
        titleGu: cleanGu
      };
      const nextSections = [...activeCustomSections, newSec];
      const nextSectionOrder = [...orderedSectionIds];
      const extraIdx = nextSectionOrder.indexOf("extra");
      if (extraIdx !== -1) {
        nextSectionOrder.splice(extraIdx, 0, newSec.id);
      } else {
        nextSectionOrder.push(newSec.id);
      }
      const currentOrders = computeAllSectionOrders(reorderMode ? orderDraft : store.formFieldOrder);
      const nextOrders = { ...currentOrders, [newSec.id]: [] };
      await persistStore({
        ...store,
        customSections: nextSections,
        sectionOrder: nextSectionOrder,
        formFieldOrder: nextOrders
      });
      if (reorderMode) setOrderDraft(nextOrders);
      setOrderSavedMsg(`Added new section "${newSec.titleEn}" — use ⬆️ / ⬇️ to reorder!`);
    }
    setShowSectionModal(false);
    setEditingSectionId(null);
    setSectionTitleEn("");
    setSectionTitleGu("");
    setTimeout(() => setOrderSavedMsg(""), 4000);
  };

  const handleDeleteCustomSection = async (secObj) => {
    const cleanTitle = stripLeadingSectionNumber(secObj.titleEn);
    if (!window.confirm(`Delete section "${cleanTitle}"?\n\nAny fields currently inside this section will safely move to "Additional Details".`)) {
      return;
    }
    const nextSections = activeCustomSections.filter((s) => s.id !== secObj.id);
    const nextSectionOrder = orderedSectionIds.filter((id) => id !== secObj.id);
    const currentOrders = computeAllSectionOrders(reorderMode ? orderDraft : store.formFieldOrder);
    const orphanKeys = currentOrders[secObj.id] || [];
    const nextOrders = { ...currentOrders };
    delete nextOrders[secObj.id];
    nextOrders.extra = [...(nextOrders.extra || []), ...orphanKeys];
    const nextCustomFields = activeCustomFields.map((cf) =>
      cf.section === secObj.id ? { ...cf, section: "extra" } : cf
    );
    await persistStore({
      ...store,
      customSections: nextSections,
      sectionOrder: nextSectionOrder,
      customFields: nextCustomFields,
      formFieldOrder: nextOrders
    });
    if (reorderMode) setOrderDraft(nextOrders);
    setOrderSavedMsg(`Deleted section "${cleanTitle}".`);
    setTimeout(() => setOrderSavedMsg(""), 3500);
  };

  // Compute unified section orders so EVERY field (built-in + custom) belongs to exactly 1 section and can be dragged across sections!
  const computeAllSectionOrders = (sourceOrderMap) => {
    const sections = allSectionKeys;
    const allBuiltIn = Object.keys(DEFAULT_SECTION_FIELD_ORDER).flatMap((s) => DEFAULT_SECTION_FIELD_ORDER[s]);
    const allCustom = activeCustomFields.map((f) => f.id);
    const validSet = new Set([...allBuiltIn, ...allCustom]);

    const result = {};
    const placed = new Set();

    // 1. Place keys already saved in sourceOrderMap (preserving cross-section moves)
    for (const sec of sections) {
      const arr = Array.isArray(sourceOrderMap?.[sec]) ? sourceOrderMap[sec] : [];
      result[sec] = [];
      for (const k of arr) {
        if (k === "mosal") {
          for (const mk of ["mosalSurname", "mosalVillage"]) {
            if (validSet.has(mk) && !placed.has(mk)) {
              result[sec].push(mk);
              placed.add(mk);
            }
          }
          continue;
        }
        if (validSet.has(k) && !placed.has(k)) {
          result[sec].push(k);
          placed.add(k);
        }
      }
    }

    // 2. Append any unplaced built-in fields to their default section
    // Special case: place newly added "alternateMobile" right after "mobile" in whichever section "mobile" lives
    for (const sec of Object.keys(DEFAULT_SECTION_FIELD_ORDER)) {
      for (const k of DEFAULT_SECTION_FIELD_ORDER[sec]) {
        if (!placed.has(k)) {
          if (k === "alternateMobile") {
            let inserted = false;
            for (const targetSec of sections) {
              const mIdx = (result[targetSec] || []).indexOf("mobile");
              if (mIdx !== -1) {
                result[targetSec].splice(mIdx + 1, 0, k);
                inserted = true;
                break;
              }
            }
            if (!inserted) result[sec].push(k);
          } else {
            result[sec].push(k);
          }
          placed.add(k);
        }
      }
    }

    // 3. Append any unplaced custom fields to their configured section
    for (const cf of activeCustomFields) {
      if (!placed.has(cf.id)) {
        const targetSec = result[cf.section] ? cf.section : "extra";
        result[targetSec].push(cf.id);
        placed.add(cf.id);
      }
    }

    return result;
  };

  const effectiveOrders = useMemo(
    () => computeAllSectionOrders(reorderMode ? orderDraft : store.formFieldOrder),
    [reorderMode, orderDraft, store.formFieldOrder, activeCustomFields, allSectionKeys]
  );

  const getEffectiveSectionOrder = (sectionKey) => effectiveOrders[sectionKey] || [];

  const moveFieldAcrossSections = (fromSec, fromIdx, toSec, toIdx = null) => {
    const next = {};
    for (const sec of allSectionKeys) {
      next[sec] = [...(effectiveOrders[sec] || [])];
    }
    if (!next[fromSec] || !next[toSec]) return;
    if (fromIdx < 0 || fromIdx >= next[fromSec].length) return;
    if (fromSec === toSec && toIdx !== null && fromIdx === toIdx) return;

    const [movedKey] = next[fromSec].splice(fromIdx, 1);
    if (!movedKey) return;

    if (toIdx === null || toIdx >= next[toSec].length) {
      next[toSec].push(movedKey);
    } else {
      const safeIdx = Math.max(0, toIdx);
      next[toSec].splice(safeIdx, 0, movedKey);
    }
    setOrderDraft(next);
  };

  const moveSectionField = (sectionKey, fromIdx, toIdx) => {
    moveFieldAcrossSections(sectionKey, fromIdx, sectionKey, toIdx);
  };

  const handleToggleReorderMode = () => {
    if (!reorderMode) {
      setOrderDraft(computeAllSectionOrders(store.formFieldOrder));
      setFieldConfigDraft(JSON.parse(JSON.stringify(store.formFieldConfig || {})));
      setEditingFieldKey(null);
      setReorderMode(true);
    } else {
      setReorderMode(false);
      setEditingFieldKey(null);
      setDragFieldInfo(null);
      setDragOverInfo(null);
    }
  };

  const handleSaveFieldOrder = async () => {
    // Also sync customFields' section property if any custom field was dragged to another section
    const nextCustomFields = activeCustomFields.map((cf) => {
      for (const sec of allSectionKeys) {
        if ((orderDraft?.[sec] || []).includes(cf.id)) {
          return { ...cf, section: sec };
        }
      }
      return cf;
    });
    await persistStore({
      ...store,
      formFieldOrder: orderDraft,
      formFieldConfig: fieldConfigDraft,
      customFields: nextCustomFields
    });
    setReorderMode(false);
    setEditingFieldKey(null);
    setDragFieldInfo(null);
    setDragOverInfo(null);
    setOrderSavedMsg("Form layout, section moves & field edits saved!");
    setTimeout(() => setOrderSavedMsg(""), 3000);
  };

  const handleOpenResetLayoutModal = () => {
    setResetPass1("");
    setResetPass2("");
    setResetPassError("");
    setShowResetLayoutModal(true);
  };

  const handleConfirmResetFieldOrder = async (e) => {
    e.preventDefault();
    setResetPassError("");
    if (!resetPass1.trim() || !resetPass2.trim()) {
      setResetPassError("Please enter your Admin Password in both fields to confirm.");
      return;
    }
    if (resetPass1 !== resetPass2) {
      setResetPassError("Both password entries do not match. Please re-enter the same Admin Password twice.");
      return;
    }
    if (!adminAuth?.email) {
      setResetPassError("Admin session not found. Please log in again as Admin.");
      return;
    }

    setResetPassVerifying(true);
    try {
      await signInMatrimonyAdmin(adminAuth.email, resetPass1);
      await persistStore({ ...store, formFieldOrder: {}, formFieldConfig: {}, sectionOrder: [] });
      setOrderDraft({});
      setFieldConfigDraft({});
      setEditingFieldKey(null);
      setReorderMode(false);
      setShowResetLayoutModal(false);
      setResetPass1("");
      setResetPass2("");
      setAdminEditSavedMsg("Form layout, custom labels, visibility & widths have been reset to factory defaults!");
      setTimeout(() => setAdminEditSavedMsg(""), 6000);
    } catch {
      setResetPassError("Incorrect Admin Password. Reset cancelled for your safety.");
    } finally {
      setResetPassVerifying(false);
    }
  };

  const handleHideField = (fieldKey) => {
    setFieldConfigDraft((prev) => ({
      ...prev,
      [fieldKey]: { ...(prev[fieldKey] || {}), hidden: true }
    }));
    if (editingFieldKey === fieldKey) setEditingFieldKey(null);
  };

  const handleDeleteCustomFieldInline = async (fieldKey) => {
    const customField = activeCustomFields.find((f) => f.id === fieldKey);
    if (!customField) return;
    if (!window.confirm(`Permanently delete custom field "${customField.labelEn}" from the form?`)) return;
    await handleSaveCustomFields(activeCustomFields.filter((f) => f.id !== fieldKey));
    if (editingFieldKey === fieldKey) setEditingFieldKey(null);
  };

  const handleRestoreHiddenField = (fieldKey) => {
    setFieldConfigDraft((prev) => ({
      ...prev,
      [fieldKey]: { ...(prev[fieldKey] || {}), hidden: false }
    }));
  };

  const handleUpdateInlineFieldMeta = (fieldKey, patch) => {
    const customField = activeCustomFields.find((f) => f.id === fieldKey);
    if (customField) {
      const updated = activeCustomFields.map((f) => (f.id === fieldKey ? { ...f, ...patch } : f));
      handleSaveCustomFields(updated);
    } else {
      setFieldConfigDraft((prev) => ({
        ...prev,
        [fieldKey]: { ...(prev[fieldKey] || {}), ...patch }
      }));
    }
  };

  const DEFAULT_QUICK_FIELD_DRAFT = {
    labelEn: "",
    labelGu: "",
    placeholder: "",
    section: "personal",
    type: "dropdown",
    masterKey: "",
    supportTableId: "",
    sourceColumn: "",
    extractColumns: [],
    showExtractedOnForm: false,
    allowOther: false,
    inlineOptionsText: "",
    subFieldsConfig: normalizeCompositeSubFields(DEFAULT_COMPOSITE_SUBFIELDS),
    subFieldSeparator: " ",
    autoTitleCase: true,
    required: false,
    visibility: "public",
    filterable: true,
    colSpan: "1"
  };

  const handleOpenAddFieldModal = (defaultSection = "personal") => {
    setEditingModalFieldKey(null);
    setQuickFieldDraft({
      ...DEFAULT_QUICK_FIELD_DRAFT,
      section: typeof defaultSection === "string" && defaultSection ? defaultSection : "personal"
    });
    setShowQuickAddField(true);
  };

  const handleOpenEditFieldModal = (fieldKey, currentSection = "personal") => {
    const customObj = activeCustomFields.find((f) => f.id === fieldKey);
    const cfg = activeFieldConfig?.[fieldKey] || {};

    if (customObj) {
      setQuickFieldDraft({
        labelEn: customObj.labelEn || "",
        labelGu: customObj.labelGu || "",
        placeholder: customObj.placeholder || "",
        section: currentSection || customObj.section || "extra",
        type: customObj.type || "text",
        masterKey: customObj.masterKey || "",
        supportTableId: customObj.supportTableId || "",
        sourceColumn: customObj.sourceColumn || "",
        extractColumns: Array.isArray(customObj.extractColumns) ? customObj.extractColumns : [],
        showExtractedOnForm: Boolean(customObj.showExtractedOnForm),
        allowOther: Boolean(customObj.allowOther),
        inlineOptionsText: Array.isArray(customObj.options) ? customObj.options.join(", ") : "",
        subFieldsConfig: normalizeCompositeSubFields(customObj.subFields),
        subFieldSeparator: customObj.subFieldSeparator !== undefined ? customObj.subFieldSeparator : " ",
        autoTitleCase: customObj.autoTitleCase !== false,
        required: Boolean(customObj.required),
        visibility: customObj.visibility || "public",
        filterable: customObj.filterable !== false,
        colSpan: customObj.colSpan || "1"
      });
    } else {
      const enT = MATRIMONY_TRANSLATIONS.en || {};
      const guT = MATRIMONY_TRANSLATIONS.gu || {};
      const BUILTIN_T_KEY = {
        fullName: "lblFullName",
        surname: "lblSurname",
        gender: "lblGender",
        dob: "lblDob",
        height: "lblHeight",
        maritalStatus: "lblMarital",
        diet: "lblDiet",
        photo: "lblPhoto",
        nativeVillage: "lblNativeVillage",
        mosalSurname: "lblMosalSurname",
        mosalVillage: "lblMosalVillage",
        mosal: "lblMosal",
        gotra: "lblGotra",
        city: "lblCity",
        currentAddress: "lblCurrentAddress",
        isNri: "lblNri",
        education: "lblEducation",
        occupation: "lblOccupation",
        company: "lblCompany",
        income: "lblIncome",
        fatherName: "lblFatherName",
        motherName: "lblMotherName",
        siblings: "lblSiblings",
        managedBy: "lblManagedBy",
        mobile: "lblMobile",
        email: "lblEmail"
      };
      const BUILTIN_DEFAULT_TYPE = {
        fullName: "text",
        surname: "dropdown",
        gender: "dropdown",
        dob: "date",
        height: "dropdown",
        maritalStatus: "dropdown",
        diet: "dropdown",
        photo: "file",
        nativeVillage: "dropdown",
        mosalSurname: "dropdown",
        mosalVillage: "dropdown",
        mosal: "text",
        gotra: "dropdown",
        city: "dropdown",
        currentAddress: "textarea",
        isNri: "checkbox",
        education: "dropdown",
        occupation: "dropdown",
        company: "text",
        income: "dropdown",
        fatherName: "text",
        motherName: "text",
        siblings: "text",
        managedBy: "dropdown",
        mobile: "phone",
        alternateMobile: "phone",
        email: "email"
      };
      const BUILTIN_DEFAULT_MASTER = {
        surname: "surnames",
        height: "heights",
        maritalStatus: "maritalStatuses",
        diet: "diets",
        nativeVillage: "nativeVillages",
        gotra: "gotras",
        city: "cities",
        education: "educations",
        occupation: "occupations",
        income: "incomes",
        managedBy: "managedBys"
      };
      const tKey = BUILTIN_T_KEY[fieldKey];
      const defEn = tKey && enT[tKey] ? String(enT[tKey]).replace(/\s*\*$/, "").trim() : fieldKey;
      const defGu = tKey && guT[tKey] ? String(guT[tKey]).replace(/\s*\*$/, "").trim() : defEn;
      const defType = BUILTIN_DEFAULT_TYPE[fieldKey] || "text";
      const resolvedMaster =
        cfg.masterKey !== undefined
          ? cfg.masterKey
          : cfg.supportTableId
          ? ""
          : BUILTIN_DEFAULT_MASTER[fieldKey] || "";

      setQuickFieldDraft({
        labelEn: cfg.labelEn || defEn,
        labelGu: cfg.labelGu || defGu,
        placeholder: cfg.placeholder || "",
        section: currentSection || "personal",
        type: cfg.type || defType,
        masterKey: resolvedMaster,
        supportTableId: cfg.supportTableId || "",
        sourceColumn: cfg.sourceColumn || "",
        extractColumns: Array.isArray(cfg.extractColumns) ? cfg.extractColumns : [],
        showExtractedOnForm: Boolean(cfg.showExtractedOnForm),
        allowOther: Boolean(cfg.allowOther),
        inlineOptionsText: Array.isArray(cfg.options) ? cfg.options.join(", ") : "",
        subFieldsConfig: normalizeCompositeSubFields(cfg.subFields),
        subFieldSeparator: cfg.subFieldSeparator !== undefined ? cfg.subFieldSeparator : " ",
        autoTitleCase: cfg.autoTitleCase !== false,
        required: isBuiltInRequired(fieldKey, false),
        visibility:
          cfg.visibility ||
          (["fullName", "mobile", "email", "photo", "fatherName", "motherName", "siblings"].includes(fieldKey)
            ? "admin"
            : "public"),
        filterable: cfg.filterable !== false,
        colSpan: cfg.colSpan || "1"
      });
    }

    setEditingFieldKey(null);
    setEditingModalFieldKey(fieldKey);
    setShowQuickAddField(true);
  };

  const handleDuplicateField = async (fieldKey, currentSection = "personal") => {
    const customObj = activeCustomFields.find((f) => f.id === fieldKey);
    const cfg = activeFieldConfig?.[fieldKey] || {};
    const newId = `cf_${Date.now()}`;

    let duplicated;
    if (customObj) {
      duplicated = {
        ...customObj,
        id: newId,
        labelEn: `${customObj.labelEn || "Field"} (Copy)`,
        labelGu: `${customObj.labelGu || customObj.labelEn || "Field"} (Copy)`,
        section: currentSection || customObj.section || "extra",
        extractColumns: Array.isArray(customObj.extractColumns) ? [...customObj.extractColumns] : [],
        options: Array.isArray(customObj.options) ? [...customObj.options] : [],
        subFields: Array.isArray(customObj.subFields)
          ? customObj.subFields.map((sf) =>
              sf && typeof sf === "object" ? { ...sf, options: Array.isArray(sf.options) ? [...sf.options] : [] } : sf
            )
          : []
      };
    } else {
      const enT = MATRIMONY_TRANSLATIONS.en || {};
      const guT = MATRIMONY_TRANSLATIONS.gu || {};
      const BUILTIN_T_KEY = {
        fullName: "lblFullName", surname: "lblSurname", gender: "lblGender", dob: "lblDob",
        height: "lblHeight", maritalStatus: "lblMarital", diet: "lblDiet", photo: "lblPhoto",
        nativeVillage: "lblNativeVillage", mosalSurname: "lblMosalSurname", mosalVillage: "lblMosalVillage", mosal: "lblMosal", gotra: "lblGotra", city: "lblCity", currentAddress: "lblCurrentAddress",
        isNri: "lblNri", education: "lblEducation", occupation: "lblOccupation", company: "lblCompany",
        income: "lblIncome", fatherName: "lblFatherName", motherName: "lblMotherName",
        siblings: "lblSiblings", managedBy: "lblManagedBy", mobile: "lblMobile", email: "lblEmail"
      };
      const BUILTIN_DEFAULT_TYPE = {
        fullName: "text", surname: "dropdown", gender: "dropdown", dob: "date",
        height: "dropdown", maritalStatus: "dropdown", diet: "dropdown", photo: "file",
        nativeVillage: "dropdown", mosalSurname: "dropdown", mosalVillage: "dropdown", mosal: "text", gotra: "dropdown", city: "dropdown", currentAddress: "textarea",
        isNri: "checkbox", education: "dropdown", occupation: "dropdown", company: "text",
        income: "dropdown", fatherName: "text", motherName: "text", siblings: "text",
        managedBy: "dropdown", mobile: "phone", alternateMobile: "phone", email: "email"
      };
      const BUILTIN_DEFAULT_MASTER = {
        surname: "surnames", height: "heights", maritalStatus: "maritalStatuses", diet: "diets",
        nativeVillage: "nativeVillages", gotra: "gotras", city: "cities", education: "educations",
        occupation: "occupations", income: "incomes", managedBy: "managedBys"
      };
      const tKey = BUILTIN_T_KEY[fieldKey];
      const baseEn = cfg.labelEn || (tKey && enT[tKey] ? String(enT[tKey]).replace(/\s*\*$/, "").trim() : fieldKey);
      const baseGu = cfg.labelGu || (tKey && guT[tKey] ? String(guT[tKey]).replace(/\s*\*$/, "").trim() : baseEn);
      const resolvedType = cfg.type || BUILTIN_DEFAULT_TYPE[fieldKey] || "text";
      const resolvedMaster =
        cfg.masterKey !== undefined
          ? cfg.masterKey
          : cfg.supportTableId
          ? ""
          : BUILTIN_DEFAULT_MASTER[fieldKey] || "";

      duplicated = {
        id: newId,
        labelEn: `${baseEn} (Copy)`,
        labelGu: `${baseGu} (Copy)`,
        placeholder: cfg.placeholder || "",
        section: currentSection || "personal",
        type: resolvedType,
        masterKey: resolvedType === "dropdown" && !cfg.supportTableId ? resolvedMaster : "",
        supportTableId: resolvedType === "dropdown" ? cfg.supportTableId || "" : "",
        sourceColumn: cfg.sourceColumn || "",
        extractColumns: Array.isArray(cfg.extractColumns) ? [...cfg.extractColumns] : [],
        showExtractedOnForm: Boolean(cfg.showExtractedOnForm),
        allowOther: resolvedType === "dropdown" ? Boolean(cfg.allowOther) : false,
        options: Array.isArray(cfg.options) ? [...cfg.options] : [],
        subFields:
          resolvedType === "composite" && Array.isArray(cfg.subFields)
            ? cfg.subFields.map((sf) =>
                sf && typeof sf === "object" ? { ...sf, options: Array.isArray(sf.options) ? [...sf.options] : [] } : sf
              )
            : [],
        subFieldSeparator: resolvedType === "composite" ? (cfg.subFieldSeparator !== undefined ? cfg.subFieldSeparator : " ") : " ",
        autoTitleCase: resolvedType === "composite" ? cfg.autoTitleCase !== false : true,
        required: false,
        visibility: cfg.visibility || "public",
        filterable: cfg.filterable !== false,
        colSpan: cfg.colSpan || "1"
      };
    }

    const nextFields = [...activeCustomFields, duplicated];
    const currentOrders = computeAllSectionOrders(reorderMode ? orderDraft : store.formFieldOrder);
    const secList = [...(currentOrders[currentSection] || [])];
    const origIdx = secList.indexOf(fieldKey);
    if (origIdx !== -1) {
      secList.splice(origIdx + 1, 0, newId);
    } else {
      secList.push(newId);
    }
    const nextOrders = { ...currentOrders, [currentSection]: secList };

    await persistStore({
      ...store,
      customFields: nextFields,
      formFieldOrder: nextOrders
    });

    if (reorderMode) {
      setOrderDraft(nextOrders);
    }
    setOrderSavedMsg(`Duplicated "${duplicated.labelEn}" — click ✏️ to rename!`);
    setTimeout(() => setOrderSavedMsg(""), 3500);
  };

  const handleQuickAddFieldSubmit = async (e) => {
    e.preventDefault();
    if (!quickFieldDraft.labelEn.trim()) return;
    const isChoice = ["dropdown", "multiselect", "radio"].includes(quickFieldDraft.type);
    const hasSupportTable = quickFieldDraft.type === "dropdown" && Boolean(quickFieldDraft.supportTableId);
    const inlineOpts = Array.from(
      new Set(
        (quickFieldDraft.inlineOptionsText || "")
          .split(/[\n,]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    const isComposite = quickFieldDraft.type === "composite";
    const resolvedSubFields = isComposite
      ? normalizeCompositeSubFields(quickFieldDraft.subFieldsConfig).map((sf, idx) => {
          const isDd = sf.type === "dropdown";
          const sfInlineOpts = Array.from(
            new Set(
              String(sf.inlineOptionsText || (Array.isArray(sf.options) ? sf.options.join(", ") : ""))
                .split(/[\n,]+/)
                .map((s) => s.trim())
                .filter(Boolean)
            )
          );
          return {
            label: String(sf.label || "").trim() || `Part ${idx + 1}`,
            labelGu: String(sf.labelGu || "").trim(),
            type: isDd ? "dropdown" : "text",
            masterKey: isDd && !sf.supportTableId ? sf.masterKey || "" : "",
            supportTableId: isDd ? sf.supportTableId || "" : "",
            sourceColumn: isDd ? sf.sourceColumn || "" : "",
            options: isDd && !sf.masterKey && !sf.supportTableId ? sfInlineOpts : [],
            allowOther: isDd ? Boolean(sf.allowOther) : false,
            hidden: Boolean(sf.hidden),
            syncToField: sf.syncToField || ""
          };
        })
      : [];
    const resolvedSubSeparator = isComposite
      ? quickFieldDraft.subFieldSeparator !== undefined
        ? quickFieldDraft.subFieldSeparator
        : " "
      : " ";
    const resolvedAutoTitleCase = isComposite ? quickFieldDraft.autoTitleCase !== false : true;

    const linkedTbl = getLinkedTableForSource(
      isChoice && !hasSupportTable ? quickFieldDraft.masterKey : "",
      hasSupportTable ? quickFieldDraft.supportTableId : ""
    );
    const resolvedSourceCol = linkedTbl
      ? quickFieldDraft.sourceColumn || linkedTbl.primaryColumn || linkedTbl.columns?.[0] || ""
      : "";
    const resolvedExtractCols = linkedTbl
      ? Array.isArray(quickFieldDraft.extractColumns)
        ? quickFieldDraft.extractColumns.filter((c) => linkedTbl.columns.includes(c) && c !== resolvedSourceCol)
        : linkedTbl.columns.filter((c) => c !== resolvedSourceCol)
      : [];

    const targetSec = quickFieldDraft.section || "personal";
    const currentOrders = computeAllSectionOrders(reorderMode ? orderDraft : store.formFieldOrder);

    // ── EDIT EXISTING FIELD MODE (BOTH CUSTOM & DEFAULT/BUILT-IN FIELDS) ──
    if (editingModalFieldKey) {
      const existingCustom = activeCustomFields.find((f) => f.id === editingModalFieldKey);
      const nextOrders = {};
      for (const sec of allSectionKeys) {
        nextOrders[sec] = (currentOrders[sec] || []).filter((k) => k !== editingModalFieldKey);
      }
      const wasInTarget = (currentOrders[targetSec] || []).includes(editingModalFieldKey);
      if (wasInTarget) {
        nextOrders[targetSec] = [...(currentOrders[targetSec] || [])];
      } else {
        nextOrders[targetSec] = [...(nextOrders[targetSec] || []), editingModalFieldKey];
      }

      if (existingCustom) {
        const updatedCustom = {
          ...existingCustom,
          labelEn: quickFieldDraft.labelEn.trim(),
          labelGu: quickFieldDraft.labelGu.trim() || quickFieldDraft.labelEn.trim(),
          placeholder: (quickFieldDraft.placeholder || "").trim(),
          section: targetSec,
          type: quickFieldDraft.type || "text",
          masterKey: isChoice && !hasSupportTable ? quickFieldDraft.masterKey || "" : "",
          supportTableId: hasSupportTable ? quickFieldDraft.supportTableId : "",
          sourceColumn: resolvedSourceCol,
          extractColumns: resolvedExtractCols,
          showExtractedOnForm: Boolean(quickFieldDraft.showExtractedOnForm),
          allowOther: quickFieldDraft.type === "dropdown" ? Boolean(quickFieldDraft.allowOther) : false,
          options: isChoice && !hasSupportTable && !quickFieldDraft.masterKey ? inlineOpts : [],
          subFields: resolvedSubFields,
          subFieldSeparator: resolvedSubSeparator,
          autoTitleCase: resolvedAutoTitleCase,
          required: Boolean(quickFieldDraft.required),
          visibility: quickFieldDraft.visibility || "public",
          filterable: quickFieldDraft.type === "file" ? false : Boolean(quickFieldDraft.filterable),
          colSpan: quickFieldDraft.colSpan || "1"
        };
        const nextFields = activeCustomFields.map((f) =>
          f.id === editingModalFieldKey ? updatedCustom : f
        );
        await persistStore({
          ...store,
          customFields: nextFields,
          formFieldOrder: nextOrders
        });
        if (reorderMode) setOrderDraft(nextOrders);
        setOrderSavedMsg(`Updated "${updatedCustom.labelEn}"!`);
      } else {
        const isFixedSpecial = ["photo", "dob", "gender", "isNri"].includes(editingModalFieldKey);
        const existingCfg = (reorderMode ? fieldConfigDraft : store.formFieldConfig)?.[editingModalFieldKey] || {};
        const nextCfgItem = {
          ...existingCfg,
          labelEn: quickFieldDraft.labelEn.trim(),
          labelGu: quickFieldDraft.labelGu.trim() || quickFieldDraft.labelEn.trim(),
          placeholder: (quickFieldDraft.placeholder || "").trim(),
          visibility: quickFieldDraft.visibility || existingCfg.visibility || "public",
          filterable: Boolean(quickFieldDraft.filterable),
          colSpan: quickFieldDraft.colSpan || "1",
          ...(!isCoreLockedField(editingModalFieldKey) ? { required: Boolean(quickFieldDraft.required) } : {}),
          ...(!isFixedSpecial
            ? {
                type: quickFieldDraft.type || "text",
                masterKey: isChoice && !hasSupportTable ? quickFieldDraft.masterKey || "" : "",
                supportTableId: hasSupportTable ? quickFieldDraft.supportTableId : "",
                sourceColumn: resolvedSourceCol,
                extractColumns: resolvedExtractCols,
                showExtractedOnForm: Boolean(quickFieldDraft.showExtractedOnForm),
                allowOther: quickFieldDraft.type === "dropdown" ? Boolean(quickFieldDraft.allowOther) : false,
                options: isChoice && !hasSupportTable && !quickFieldDraft.masterKey ? inlineOpts : [],
                subFields: resolvedSubFields,
                subFieldSeparator: resolvedSubSeparator,
                autoTitleCase: resolvedAutoTitleCase
              }
            : {})
        };
        const baseConfig = reorderMode ? fieldConfigDraft : store.formFieldConfig || {};
        const nextFieldConfig = {
          ...baseConfig,
          [editingModalFieldKey]: nextCfgItem
        };
        await persistStore({
          ...store,
          formFieldConfig: nextFieldConfig,
          formFieldOrder: nextOrders
        });
        if (reorderMode) {
          setFieldConfigDraft(nextFieldConfig);
          setOrderDraft(nextOrders);
        }
        setOrderSavedMsg(`Updated "${nextCfgItem.labelEn}"!`);
      }

      setShowQuickAddField(false);
      setEditingModalFieldKey(null);
      setTimeout(() => setOrderSavedMsg(""), 3500);
      return;
    }

    // ── ADD NEW FIELD MODE ──
    const newField = {
      id: `cf_${Date.now()}`,
      labelEn: quickFieldDraft.labelEn.trim(),
      labelGu: quickFieldDraft.labelGu.trim() || quickFieldDraft.labelEn.trim(),
      placeholder: (quickFieldDraft.placeholder || "").trim(),
      section: targetSec,
      type: quickFieldDraft.type || "dropdown",
      masterKey: isChoice && !hasSupportTable ? quickFieldDraft.masterKey || "" : "",
      supportTableId: hasSupportTable ? quickFieldDraft.supportTableId : "",
      sourceColumn: resolvedSourceCol,
      extractColumns: resolvedExtractCols,
      showExtractedOnForm: Boolean(quickFieldDraft.showExtractedOnForm),
      allowOther: quickFieldDraft.type === "dropdown" ? Boolean(quickFieldDraft.allowOther) : false,
      options: isChoice && !hasSupportTable && !quickFieldDraft.masterKey ? inlineOpts : [],
      subFields: resolvedSubFields,
      subFieldSeparator: resolvedSubSeparator,
      autoTitleCase: resolvedAutoTitleCase,
      required: Boolean(quickFieldDraft.required),
      visibility: quickFieldDraft.visibility || "public",
      filterable: quickFieldDraft.type === "file" ? false : Boolean(quickFieldDraft.filterable),
      colSpan: quickFieldDraft.colSpan || "1"
    };

    const nextFields = [...activeCustomFields, newField];
    const nextOrders = {
      ...currentOrders,
      [targetSec]: [...(currentOrders[targetSec] || []), newField.id]
    };

    await persistStore({
      ...store,
      customFields: nextFields,
      formFieldOrder: nextOrders
    });

    if (reorderMode) {
      setOrderDraft(nextOrders);
    }
    setShowQuickAddField(false);
    setEditingModalFieldKey(null);
    setQuickFieldDraft({ ...DEFAULT_QUICK_FIELD_DRAFT, section: targetSec });
    setOrderSavedMsg(`Added "${newField.labelEn}" — drag & drop to position!`);
    setTimeout(() => setOrderSavedMsg(""), 3500);
  };

  const hiddenFieldKeys = useMemo(() => {
    const allKeys = [
      ...Object.values(DEFAULT_SECTION_FIELD_ORDER).flat(),
      ...activeCustomFields.map((f) => f.id)
    ];
    return allKeys.filter((k) => Boolean(activeFieldConfig?.[k]?.hidden));
  }, [activeFieldConfig, activeCustomFields, isSurnameSyncedFromComposite]);

  const getMasterKeyLabel = (k) => {
    const prettyMap = {
      surnames: "Surnames",
      nativeVillages: "Native Villages (Vatan)",
      educations: "Educations",
      occupations: "Occupations",
      cities: "Current Cities",
      heights: "Heights",
      maritalStatuses: "Marital Statuses",
      diets: "Diets",
      incomes: "Annual Incomes",
      gotras: "Gotra / Kuldevi",
      managedBys: "Profile Managed By"
    };
    const base =
      prettyMap[k] ||
      String(k || "")
        .replace(/^custom_/, "")
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
    const tbl = activeMasterTables?.[k];
    const count = tbl?.rows?.length ?? (activeMasterData?.[k] || []).length;
    if (tbl && Array.isArray(tbl.columns) && tbl.columns.length > 1) {
      const sec = tbl.columns.filter((c) => c !== tbl.primaryColumn).join(", ");
      return `📊 ${base} (${count} rows: ${tbl.primaryColumn} → ${sec})`;
    }
    return `${base} (${count} items)`;
  };

  const renderMasterSourceDropdown = ({ masterKey, supportTableId, onSelect, allowSupport = true, compact = false }) => {
    const allMasterKeys = Array.from(
      new Set([...Object.keys(activeMasterData || {}), ...Object.keys(activeMasterTables || {})])
    ).filter((k) => !String(k).startsWith("__"));
    const val = supportTableId ? `st::${supportTableId}` : masterKey ? `md::${masterKey}` : "";
    return (
      <select
        className="mat-select"
        style={compact ? { padding: "5px 8px", fontSize: "0.76rem" } : undefined}
        value={val}
        onChange={(e) => {
          const v = e.target.value;
          if (v.startsWith("st::")) onSelect({ supportTableId: v.slice(4), masterKey: "" });
          else if (v.startsWith("md::")) onSelect({ masterKey: v.slice(4), supportTableId: "" });
          else onSelect({ masterKey: "", supportTableId: "" });
        }}
      >
        <option value="">-- Use Inline Options / None --</option>
        {allowSupport && activeSupportTables.length > 0 && (
          <optgroup label="📊 Support Lookup Tables (CSV / Excel)">
            {activeSupportTables.map((tbl) => (
              <option key={tbl.id} value={`st::${tbl.id}`}>
                📊 {tbl.name} ({(tbl.rows || []).length} rows: {tbl.primaryColumn} →{" "}
                {tbl.columns.filter((c) => c !== tbl.primaryColumn).join(", ") || "1 col"})
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="📚 Master Data Tables & Lists">
          {allMasterKeys.map((k) => (
            <option key={k} value={`md::${k}`}>
              {getMasterKeyLabel(k)}
            </option>
          ))}
        </optgroup>
      </select>
    );
  };

  const renderSupportingColumnsConfig = ({
    masterKey,
    supportTableId,
    sourceColumn,
    extractColumns,
    showExtractedOnForm,
    onChangeConfig,
    compact = false
  }) => {
    const tbl = getLinkedTableForSource(masterKey, supportTableId);
    if (!tbl || !Array.isArray(tbl.columns) || tbl.columns.length <= 1) return null;
    const activeSourceCol = sourceColumn && tbl.columns.includes(sourceColumn) ? sourceColumn : tbl.primaryColumn || tbl.columns[0];
    const otherCols = tbl.columns.filter((c) => c !== activeSourceCol);
    const activeExtract = Array.isArray(extractColumns) ? extractColumns : otherCols;
    const isAutoExtractMode = activeExtract.length > 0;

    const toggleExtractCol = (colName) => {
      const exists = activeExtract.includes(colName);
      const next = exists ? activeExtract.filter((c) => c !== colName) : [...activeExtract, colName];
      onChangeConfig({ extractColumns: next });
    };

    return (
      <div
        style={{
          gridColumn: compact ? undefined : "1 / -1",
          background: "#F0FDF4",
          border: "1px solid #86EFAC",
          borderRadius: 8,
          padding: compact ? "7px 8px" : "10px 12px",
          fontSize: compact ? "0.73rem" : "0.8rem",
          display: "flex",
          flexDirection: "column",
          gap: 8
        }}
      >
        <div style={{ fontWeight: 700, color: "#166534" }}>
          🔗 Master Table Column Mode ({tbl.columns.length} columns)
        </div>

        {/* Dropdown Column Picker (Always Unique Values) */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontWeight: 600, color: "#334155" }}>Dropdown Column (Unique Values):</span>
          <select
            className="mat-select"
            style={{ width: "auto", padding: "4px 8px", fontSize: compact ? "0.74rem" : "0.8rem" }}
            value={activeSourceCol}
            onChange={(e) => {
              const nextSrc = e.target.value;
              const nextOther = isAutoExtractMode ? tbl.columns.filter((c) => c !== nextSrc) : [];
              onChangeConfig({ sourceColumn: nextSrc, extractColumns: nextOther });
            }}
          >
            {tbl.columns.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {/* 2-Mode Switch: Normal Dropdown Only vs Auto-Extract Dependent Columns */}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer", fontWeight: 600 }}>
            <input
              type="radio"
              checked={!isAutoExtractMode}
              onChange={() => onChangeConfig({ extractColumns: [], showExtractedOnForm: false })}
            />
            Normal Dropdown Only (Unique Values)
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer", fontWeight: 600, color: "#166534" }}>
            <input
              type="radio"
              checked={isAutoExtractMode}
              onChange={() => onChangeConfig({ extractColumns: otherCols, showExtractedOnForm: false })}
            />
            Auto-Extract Dependent Columns → DB &amp; Dashboard (Hidden on Form)
          </label>
        </div>

        {isAutoExtractMode && (
          <>
            <div>
              <div style={{ fontWeight: 600, color: "#334155", marginBottom: 4 }}>
                Select Dependent Column(s) to Auto-Extract Directly to Transaction Data:
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {otherCols.map((col) => (
                  <label
                    key={col}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      background: "#FFFFFF",
                      border: "1px solid #BBF7D0",
                      borderRadius: 999,
                      padding: "3px 8px",
                      cursor: "pointer",
                      fontWeight: 600
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={activeExtract.includes(col)}
                      onChange={() => toggleExtractCol(col)}
                    />
                    {col}
                  </label>
                ))}
              </div>
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", color: "#475569" }}>
              <input
                type="checkbox"
                checked={Boolean(showExtractedOnForm)}
                onChange={(e) => onChangeConfig({ showExtractedOnForm: e.target.checked })}
              />
              Show extracted value preview on Submit Form (leave unchecked to keep hidden on form)
            </label>
          </>
        )}
      </div>
    );
  };

  const getReadableFieldName = (fieldKey) => {
    const customObj = activeCustomFields.find((f) => f.id === fieldKey);
    if (customObj) return customObj.labelEn || fieldKey;
    return activeFieldConfig?.[fieldKey]?.labelEn || fieldKey;
  };

  // If Admin changed a built-in field's Data Type (e.g. Mosal -> Dropdown) or connected a Master/Support Table, render it dynamically!
  const BUILTIN_DEFAULT_LABELS = {
    fullName: t.lblFullName,
    surname: t.lblSurname,
    gender: t.lblGender,
    dob: t.lblDob,
    height: t.lblHeight,
    maritalStatus: t.lblMarital,
    diet: t.lblDiet,
    photo: t.lblPhoto,
    nativeVillage: t.lblNativeVillage,
    mosalSurname: t.lblMosalSurname,
    mosalVillage: t.lblMosalVillage,
    mosal: t.lblMosal,
    gotra: t.lblGotra,
    city: t.lblCity,
    currentAddress: t.lblCurrentAddress,
    isNri: t.lblNri,
    education: t.lblEducation,
    occupation: t.lblOccupation,
    company: t.lblCompany,
    income: t.lblIncome,
    fatherName: t.lblFatherName,
    motherName: t.lblMotherName,
    siblings: t.lblSiblings,
    managedBy: t.lblManagedBy,
    mobile: t.lblMobile,
    alternateMobile: "Alternate Mobile Number",
    email: t.lblEmail
  };

  const renderBuiltInWithOverrides = (fieldKey, defaultNode) => {
    const cfg = activeFieldConfig?.[fieldKey];
    if (!cfg || (!cfg.type && !cfg.supportTableId && !cfg.masterKey)) {
      return defaultNode;
    }
    const effectiveType = cfg.type || "dropdown";
    const lbl = getBuiltInLabel(fieldKey, BUILTIN_DEFAULT_LABELS[fieldKey] || fieldKey);
    const req = isBuiltInRequired(fieldKey, false);
    const val = form?.[fieldKey] ?? "";

    if (effectiveType === "dropdown") {
      const tbl = getLinkedTableForSource(cfg.masterKey, cfg.supportTableId);
      const sourceCol = tbl ? cfg.sourceColumn || tbl.primaryColumn || tbl.columns?.[0] : "";
      const extractCols = tbl
        ? Array.isArray(cfg.extractColumns)
          ? cfg.extractColumns.filter((c) => tbl.columns.includes(c) && c !== sourceCol)
          : []
        : [];
      const opts = getCustomFieldOptions({
        masterKey: cfg.masterKey || "",
        supportTableId: cfg.supportTableId || "",
        sourceColumn: sourceCol,
        options: Array.isArray(cfg.options) ? cfg.options : []
      });

      const handleChange = (nextVal) => {
        setForm((prev) => {
          const nextCustom = { ...(prev.customFields || {}) };
          if (tbl && extractCols.length > 0) {
            const matchedRow = (tbl.rows || []).find(
              (r) => String(r?.[sourceCol] || "").trim().toUpperCase() === String(nextVal || "").trim().toUpperCase()
            );
            for (const colName of extractCols) {
              nextCustom[`bf_${fieldKey}__${colName}`] = matchedRow ? matchedRow[colName] || "" : "";
            }
          }
          return { ...prev, [fieldKey]: nextVal, customFields: nextCustom };
        });
      };

      return (
        <div className="mat-field">
          <label className="mat-label">
            {lbl} {req && !String(lbl).includes("*") ? "*" : ""}
          </label>
          <MasterSelectInput
            required={req}
            value={val}
            onChange={handleChange}
            options={opts}
            placeholder={lbl}
            allowOther={isMasterAllowOther(cfg.masterKey, fieldKey)}
          />
          {tbl && extractCols.length > 0 && val && cfg.showExtractedOnForm && (
            <div
              style={{
                marginTop: 5,
                display: "flex",
                gap: 6,
                flexWrap: "wrap",
                background: "#F0FDF4",
                border: "1px solid #BBF7D0",
                borderRadius: 8,
                padding: "4px 8px",
                fontSize: "0.74rem",
                color: "#166534",
                fontWeight: 600
              }}
            >
              {extractCols.map((colName) => (
                <span key={colName}>
                  {colName}: <strong>{form.customFields?.[`bf_${fieldKey}__${colName}`] || "-"}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (effectiveType === "composite") {
      return (
        <div className="mat-field">
          <label className="mat-label">
            {lbl} {req && !String(lbl).includes("*") ? "*" : ""}
          </label>
          <CompositeSubFieldsInput
            value={val}
            onChange={(combined, syncedMap = {}) => {
              setForm((prev) => ({
                ...prev,
                ...syncedMap,
                [fieldKey]: combined
              }));
            }}
            subFields={Array.isArray(cfg.subFields) && cfg.subFields.length >= 2 ? cfg.subFields : DEFAULT_COMPOSITE_SUBFIELDS}
            separator={cfg.subFieldSeparator !== undefined ? cfg.subFieldSeparator : " "}
            autoTitleCase={cfg.autoTitleCase !== false}
            required={req}
            resolveSubFieldOptions={getCustomFieldOptions}
            lang={lang}
          />
        </div>
      );
    }

    if (effectiveType === "textarea") {
      return (
        <div className="mat-field">
          <label className="mat-label">
            {lbl} {req && !String(lbl).includes("*") ? "*" : ""}
          </label>
          <textarea
            rows={2}
            className="mat-textarea"
            required={req}
            value={val}
            onChange={(e) => setForm({ ...form, [fieldKey]: e.target.value })}
          />
        </div>
      );
    }

    const inputMap = { number: "number", date: "date", time: "time", phone: "tel", email: "email", url: "url", text: "text" };
    return (
      <div className="mat-field">
        <label className="mat-label">
          {lbl} {req && !String(lbl).includes("*") ? "*" : ""}
        </label>
        <input
          type={inputMap[effectiveType] || "text"}
          className="mat-input"
          required={req}
          value={val}
          onChange={(e) => setForm({ ...form, [fieldKey]: e.target.value })}
        />
      </div>
    );
  };

  const renderOrderedSectionFields = (sectionKey, allBuiltInMap = {}) => {
    // Build unified custom node map across ALL sections so any custom field dragged into this section renders here!
    const allCustomMap = {};
    for (const sec of allSectionKeys) {
      const list = renderCustomFieldsForSection(sec) || [];
      for (const node of list) {
        if (node?.key) allCustomMap[node.key] = node;
      }
    }

    const keys = getEffectiveSectionOrder(sectionKey);
    const hasFullNameInReorderSec = keys.includes("fullName");
    const defaultFullSpanKeys = new Set(["fullName", "currentAddress", "company", "fatherName", "motherName", "siblings", "notes"]);
    const renderedCards = keys.map((fieldKey, idx) => {
      if (fieldKey === "surname" && hasFullNameInReorderSec) return null;
      const fieldIsHidden = isFieldHidden(fieldKey);
      if (fieldIsHidden && !(isAdmin && reorderMode)) return null;
      const node = allBuiltInMap[fieldKey]
        ? renderBuiltInWithOverrides(fieldKey, allBuiltInMap[fieldKey])
        : allCustomMap[fieldKey];
      if (!node) return null;

      const customObj = activeCustomFields.find((f) => f.id === fieldKey);
      const fieldSpan = customObj
        ? customObj.colSpan || "1"
        : activeFieldConfig?.[fieldKey]?.colSpan || (defaultFullSpanKeys.has(fieldKey) ? "full" : "1");
      const spanClass =
        fieldSpan === "full" ? "mat-span-full" : fieldSpan === "2" ? "mat-span-2" : "";

      if (!isAdmin || !reorderMode) {
        const hasFieldErr = Boolean(validationErrors[fieldKey]);
        return (
          <div
            key={fieldKey}
            data-field-key={fieldKey}
            className={`${spanClass} ${hasFieldErr ? "mat-field-invalid" : ""}`.trim()}
          >
            {node}
            {hasFieldErr && (
              <div className="mat-field-err-msg">
                ⚠️ {lang === "gu" ? "આ વિગત ભરવી ફરજિયાત છે" : "This mandatory field is required"}
              </div>
            )}
          </div>
        );
      }

      const isCore = isCoreLockedField(fieldKey);
      const isEditingThis = editingFieldKey === fieldKey;
      const isDragging = dragFieldInfo?.sectionKey === sectionKey && dragFieldInfo?.idx === idx;
      const isDragOver =
        dragOverInfo?.sectionKey === sectionKey &&
        dragOverInfo?.idx === idx &&
        Boolean(dragFieldInfo) &&
        !(dragFieldInfo.sectionKey === sectionKey && dragFieldInfo.idx === idx);

      const curLabelEn = customObj ? customObj.labelEn : fieldConfigDraft?.[fieldKey]?.labelEn || "";
      const curLabelGu = customObj ? customObj.labelGu : fieldConfigDraft?.[fieldKey]?.labelGu || "";
      const curReq = customObj ? Boolean(customObj.required) : isBuiltInRequired(fieldKey, false);

      return (
        <div
          key={fieldKey}
          className={spanClass}
          draggable={!isEditingThis}
          onDragStart={(e) => {
            if (isEditingThis) return;
            e.dataTransfer.effectAllowed = "move";
            try {
              e.dataTransfer.setData("text/plain", `${sectionKey}:${idx}:${fieldKey}`);
            } catch {}
            setDragFieldInfo({ sectionKey, idx, fieldKey });
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            if (dragFieldInfo) setDragOverInfo({ sectionKey, idx });
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (dragFieldInfo && (dragOverInfo?.sectionKey !== sectionKey || dragOverInfo?.idx !== idx)) {
              setDragOverInfo({ sectionKey, idx });
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (dragFieldInfo) {
              moveFieldAcrossSections(dragFieldInfo.sectionKey, dragFieldInfo.idx, sectionKey, idx);
            }
            setDragFieldInfo(null);
            setDragOverInfo(null);
          }}
          onDragEnd={() => {
            setDragFieldInfo(null);
            setDragOverInfo(null);
          }}
          style={{
            border: isDragOver
              ? "2.5px solid #0D4B5E"
              : fieldIsHidden
              ? "2px dashed #F87171"
              : `2px dashed ${isDragging ? "#0284C7" : "#F59E0B"}`,
            borderRadius: 10,
            padding: 8,
            background: isDragOver ? "#E0F2FE" : isDragging ? "#F0F9FF" : fieldIsHidden ? "#FEF2F2" : "#FFFBEB",
            opacity: isDragging ? 0.55 : 1,
            transform: isDragOver ? "scale(1.02)" : "none",
            boxShadow: isDragOver ? "0 6px 18px rgba(13, 75, 94, 0.22)" : "none",
            cursor: isEditingThis ? "default" : isDragging ? "grabbing" : "grab",
            transition: "all 0.14s ease"
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 4,
              marginBottom: 6,
              paddingBottom: 4,
              borderBottom: fieldIsHidden ? "1px solid #FECACA" : "1px solid #FDE68A"
            }}
          >
            <span style={{ fontSize: "0.72rem", fontWeight: 700, color: isDragOver ? "#0D4B5E" : fieldIsHidden ? "#B91C1C" : "#92400E" }}>
              {isDragOver ? "⬇ Drop Here" : `⋮⋮ #${idx + 1}${fieldIsHidden ? " • 🙈 Hidden" : ""}`}
            </span>
            <div style={{ display: "flex", gap: 3, alignItems: "center" }}>
              <button
                type="button"
                className="mat-btn mat-btn-outline mat-btn-sm"
                style={{ padding: "2px 6px", fontSize: "0.7rem" }}
                disabled={idx === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  moveSectionField(sectionKey, idx, idx - 1);
                }}
                title="Move Left / Up"
              >
                ◀
              </button>
              <button
                type="button"
                className="mat-btn mat-btn-outline mat-btn-sm"
                style={{ padding: "2px 6px", fontSize: "0.7rem" }}
                disabled={idx === keys.length - 1}
                onClick={(e) => {
                  e.stopPropagation();
                  moveSectionField(sectionKey, idx, idx + 1);
                }}
                title="Move Right / Down"
              >
                ▶
              </button>
              <button
                type="button"
                className={`mat-btn mat-btn-sm ${editingModalFieldKey === fieldKey ? "mat-btn-teal" : "mat-btn-outline"}`}
                style={{ padding: "2px 6px", fontSize: "0.7rem" }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenEditFieldModal(fieldKey, sectionKey);
                }}
                title="Edit Field (Label, Type, Master Table, Other Option, Section)"
              >
                ✏️
              </button>
              <button
                type="button"
                className="mat-btn mat-btn-outline mat-btn-sm"
                style={{ padding: "2px 6px", fontSize: "0.7rem" }}
                disabled={saving}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDuplicateField(fieldKey, sectionKey);
                }}
                title="Duplicate Field (creates a copy right next to this field)"
              >
                📋
              </button>
                <>
                  <button
                    type="button"
                    className="mat-btn mat-btn-outline mat-btn-sm"
                    style={{
                      padding: "2px 6px",
                      fontSize: "0.7rem",
                      color: fieldIsHidden ? "#166534" : "#92400E",
                      borderColor: fieldIsHidden ? "#86EFAC" : "#FCD34D",
                      background: fieldIsHidden ? "#DCFCE7" : "transparent"
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (fieldIsHidden) handleRestoreHiddenField(fieldKey);
                      else handleHideField(fieldKey);
                    }}
                    title={fieldIsHidden ? "Show / Unhide Field on Form" : "Hide Field from Form (can be restored anytime)"}
                  >
                    {fieldIsHidden ? "👁️ Show" : "🙈"}
                  </button>
                  {customObj && (
                    <button
                      type="button"
                      className="mat-btn mat-btn-danger mat-btn-sm"
                      style={{ padding: "2px 6px", fontSize: "0.7rem" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteCustomFieldInline(fieldKey);
                      }}
                      title="Permanently Delete Custom Field"
                    >
                      🗑️
                    </button>
                  )}
                </>
            </div>
          </div>

          {isEditingThis ? (
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid #CBD5E1",
                borderRadius: 8,
                padding: 8,
                display: "flex",
                flexDirection: "column",
                gap: 6
              }}
            >
              <input
                className="mat-input"
                style={{ padding: "5px 8px", fontSize: "0.78rem" }}
                placeholder="Custom Label (English)"
                value={curLabelEn}
                onChange={(e) => handleUpdateInlineFieldMeta(fieldKey, { labelEn: e.target.value })}
              />
              <input
                className="mat-input"
                style={{ padding: "5px 8px", fontSize: "0.78rem" }}
                placeholder="Custom Label (Gujarati)"
                value={curLabelGu}
                onChange={(e) => handleUpdateInlineFieldMeta(fieldKey, { labelGu: e.target.value })}
              />
              <select
                className="mat-select"
                style={{ padding: "5px 8px", fontSize: "0.76rem" }}
                value={sectionKey}
                onChange={(e) => {
                  const targetSec = e.target.value;
                  if (targetSec !== sectionKey) {
                    moveFieldAcrossSections(sectionKey, idx, targetSec, null);
                  }
                }}
              >
                {orderedSectionIds.map((secId, secIdx) => (
                  <option key={secId} value={secId}>
                    {secIdx + 1}. {getSectionBaseTitle(secId)}
                  </option>
                ))}
              </select>
              {(() => {
                const isFixedSpecialBuiltIn = ["photo", "dob", "gender", "isNri"].includes(fieldKey);
                if (isFixedSpecialBuiltIn) return null;

                const curType = customObj ? customObj.type || "text" : fieldConfigDraft?.[fieldKey]?.type || "";
                const curMasterKey = customObj ? customObj.masterKey || "" : fieldConfigDraft?.[fieldKey]?.masterKey || "";
                const curSupportId = customObj ? customObj.supportTableId || "" : fieldConfigDraft?.[fieldKey]?.supportTableId || "";
                const curSourceCol = customObj ? customObj.sourceColumn || "" : fieldConfigDraft?.[fieldKey]?.sourceColumn || "";
                const curExtractCols = customObj ? customObj.extractColumns : fieldConfigDraft?.[fieldKey]?.extractColumns;
                const curShowExtracted = customObj ? customObj.showExtractedOnForm : fieldConfigDraft?.[fieldKey]?.showExtractedOnForm;
                const curAllowOther = customObj
                  ? Boolean(customObj.allowOther)
                  : Boolean(fieldConfigDraft?.[fieldKey]?.allowOther);
                const curOptionsText = customObj
                  ? Array.isArray(customObj.options) ? customObj.options.join(", ") : ""
                  : Array.isArray(fieldConfigDraft?.[fieldKey]?.options)
                  ? fieldConfigDraft[fieldKey].options.join(", ")
                  : "";

                const isBuiltInDropdown =
                  !customObj &&
                  !curType &&
                  ["surname", "height", "maritalStatus", "diet", "nativeVillage", "gotra", "city", "education", "occupation", "income", "managedBy"].includes(fieldKey);
                const isDropdownField = curType === "dropdown" || isBuiltInDropdown;
                const isChoiceType =
                  ["dropdown", "multiselect", "radio"].includes(curType) || isBuiltInDropdown;

                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div>
                      <div style={{ fontSize: "0.69rem", fontWeight: 700, color: "#475569", marginBottom: 2 }}>
                        Field Data Type:
                      </div>
                      <select
                        className="mat-select"
                        style={{ padding: "5px 8px", fontSize: "0.76rem" }}
                        value={curType}
                        onChange={(e) => handleUpdateInlineFieldMeta(fieldKey, { type: e.target.value })}
                      >
                        {!customObj && <option value="">Default Built-in Type</option>}
                        <option value="dropdown">Dropdown (Single Select)</option>
                        <option value="text">Text (Single Line)</option>
                        <option value="textarea">Long Text (Paragraph)</option>
                        <option value="number">Number</option>
                        <option value="date">Date Picker</option>
                        <option value="time">Time Picker</option>
                        <option value="phone">Phone / WhatsApp</option>
                        <option value="email">Email Address</option>
                        <option value="url">Website / URL</option>
                        {customObj && <option value="multiselect">Multi-Select Checkboxes</option>}
                        {customObj && <option value="radio">Radio Buttons</option>}
                        {customObj && <option value="checkbox">Checkbox (Yes / No)</option>}
                        {customObj && <option value="file">File / Image Upload</option>}
                      </select>
                    </div>

                    {isChoiceType && (
                      <>
                        <div>
                          <div style={{ fontSize: "0.69rem", fontWeight: 700, color: "#475569", marginBottom: 2 }}>
                            Master File / Table Connection:
                          </div>
                          {renderMasterSourceDropdown({
                            masterKey: curMasterKey,
                            supportTableId: curSupportId,
                            allowSupport: true,
                            compact: true,
                            onSelect: (patch) => {
                              const tbl = getLinkedTableForSource(patch.masterKey, patch.supportTableId);
                              const pCol = tbl ? tbl.primaryColumn || tbl.columns?.[0] || "" : "";
                              const otherCols = tbl ? (tbl.columns || []).filter((c) => c !== pCol) : [];
                              handleUpdateInlineFieldMeta(fieldKey, {
                                ...patch,
                                ...(!customObj && !curType ? { type: "dropdown" } : {}),
                                sourceColumn: pCol,
                                extractColumns: otherCols
                              });
                            }
                          })}
                        </div>

                        {!curMasterKey && !curSupportId && (
                          <input
                            className="mat-input"
                            style={{ padding: "5px 8px", fontSize: "0.76rem" }}
                            placeholder="Inline options (comma-separated, e.g. Opt 1, Opt 2)"
                            value={curOptionsText}
                            onChange={(e) => {
                              const opts = e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean);
                              handleUpdateInlineFieldMeta(fieldKey, { options: opts });
                            }}
                          />
                        )}

                        {renderSupportingColumnsConfig({
                          masterKey: curMasterKey,
                          supportTableId: curSupportId,
                          sourceColumn: curSourceCol,
                          extractColumns: curExtractCols,
                          showExtractedOnForm: curShowExtracted,
                          compact: true,
                          onChangeConfig: (cfgPatch) => handleUpdateInlineFieldMeta(fieldKey, cfgPatch)
                        })}

                        {isDropdownField && (
                          <label
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              background: "#FFFBEB",
                              border: "1px solid #FDE68A",
                              borderRadius: 6,
                              padding: "5px 8px",
                              color: "#92400E",
                              cursor: "pointer"
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={curAllowOther}
                              onChange={(e) =>
                                handleUpdateInlineFieldMeta(fieldKey, { allowOther: e.target.checked })
                              }
                            />
                            Allow &quot;Other&quot; option (free-text + * mark)
                          </label>
                        )}
                      </>
                    )}
                  </div>
                );
              })()}
              {!isCore && (
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.76rem", fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={curReq}
                    onChange={(e) => handleUpdateInlineFieldMeta(fieldKey, { required: e.target.checked })}
                  />
                  Required Field (*)
                </label>
              )}
              <button
                type="button"
                className="mat-btn mat-btn-teal mat-btn-sm"
                onClick={() => setEditingFieldKey(null)}
              >
                Done
              </button>
            </div>
          ) : (
            <div style={{ pointerEvents: "none", userSelect: "none" }}>{node}</div>
          )}
        </div>
      );
    });

    // In Reorder Mode, add an explicit Cross-Section Drop Zone at the end of every section!
    if (isAdmin && reorderMode) {
      const isZoneOver = dragOverInfo?.sectionKey === sectionKey && dragOverInfo?.idx === "END";
      renderedCards.push(
        <div
          key={`__dropzone_${sectionKey}`}
          onDragEnter={(e) => {
            e.preventDefault();
            if (dragFieldInfo) setDragOverInfo({ sectionKey, idx: "END" });
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (dragFieldInfo && (dragOverInfo?.sectionKey !== sectionKey || dragOverInfo?.idx !== "END")) {
              setDragOverInfo({ sectionKey, idx: "END" });
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (dragFieldInfo) {
              moveFieldAcrossSections(dragFieldInfo.sectionKey, dragFieldInfo.idx, sectionKey, null);
            }
            setDragFieldInfo(null);
            setDragOverInfo(null);
          }}
          style={{
            border: isZoneOver ? "2.5px dashed #0D4B5E" : "2px dashed #CBD5E1",
            borderRadius: 10,
            minHeight: 74,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            padding: 10,
            fontSize: "0.78rem",
            fontWeight: 700,
            color: isZoneOver ? "#0D4B5E" : "#64748B",
            background: isZoneOver ? "#E0F2FE" : "#F8FAFC",
            transition: "all 0.15s ease"
          }}
        >
          {isZoneOver ? "⬇ Release to Move Field Here" : "➕ Drop any field here"}
        </div>
      );
    }

    return renderedCards;
  };

  const hasDemoData = useMemo(
    () => (store.profiles || []).some((p) => p.isDemo) || (store.contactRequests || []).some((r) => r.isDemo),
    [store.profiles, store.contactRequests]
  );

  const handleLoadDemoData = async () => {
    const existingIds = new Set((store.profiles || []).map((p) => p.profileId));
    const mergedProfiles = [
      ...(store.profiles || []),
      ...DUMMY_MATRIMONY_PROFILES.filter((d) => !existingIds.has(d.profileId))
    ];
    const existingReqIds = new Set((store.contactRequests || []).map((r) => r.id));
    const mergedRequests = [
      ...(store.contactRequests || []),
      ...DUMMY_CONTACT_REQUESTS.filter((d) => !existingReqIds.has(d.id))
    ];
    const res = await persistStore({
      ...store,
      profiles: mergedProfiles,
      contactRequests: mergedRequests,
      demoCleared: false
    });
    setSettingsSavedMsg(
      `Loaded 12 demo profiles & 2 sample requests (${res.synced === "gdrive" ? "Synced to Google Drive" : res.synced === "hostinger" ? "Synced to Hostinger" : "Saved locally"})!`
    );
    setTimeout(() => setSettingsSavedMsg(""), 4000);
  };

  const handleLoad5x5TestProfiles = async () => {
    const existingIds = new Set((store.profiles || []).map((p) => p.profileId));
    const maleFive = DUMMY_MATRIMONY_PROFILES.filter((p) => p.gender === "Male").slice(0, 5);
    const femaleFive = DUMMY_MATRIMONY_PROFILES.filter((p) => p.gender === "Female").slice(0, 5);
    const tenProfiles = [...maleFive, ...femaleFive]
      .filter((d) => !existingIds.has(d.profileId))
      .map((d) => ({ ...d, status: "approved", isDemo: true }));
    if (tenProfiles.length === 0) {
      setAdminEditSavedMsg("ℹ️ All 5 Male + 5 Female dummy profiles are already loaded!");
      setTimeout(() => setAdminEditSavedMsg(""), 3500);
      return;
    }
    const res = await persistStore({
      ...store,
      profiles: [...(store.profiles || []), ...tenProfiles],
      demoCleared: false
    });
    setAdminEditSavedMsg(
      `✅ Added ${tenProfiles.length} approved dummy profiles (5 Male + 5 Female) for Matchmaking & Proposal Tracker testing! (${res.synced === "gdrive" ? "Synced to Google Drive" : "Saved"})`
    );
    setTimeout(() => setAdminEditSavedMsg(""), 4500);
  };

  const handleClearDemoData = async () => {
    if (!window.confirm("Remove all demo test profiles, demo contact requests, and demo proposals? Real profiles will remain untouched.")) {
      return;
    }
    const demoIds = new Set((store.profiles || []).filter((p) => p.isDemo).map((p) => p.profileId));
    const cleanProfiles = (store.profiles || []).filter((p) => !p.isDemo);
    const cleanRequests = (store.contactRequests || []).filter((r) => !r.isDemo);
    const cleanProposals = (store.matchProposals || []).filter(
      (mp) => !demoIds.has(mp.toProfileId) && !demoIds.has(mp.proposedProfileId)
    );
    await persistStore({
      ...store,
      profiles: cleanProfiles,
      contactRequests: cleanRequests,
      matchProposals: cleanProposals,
      demoCleared: true
    });
    setSettingsSavedMsg("All demo test data cleared!");
    setTimeout(() => setSettingsSavedMsg(""), 3000);
  };

  const formatStatusBadge = (status) => {
    if (status === "approved") return <span className="mat-badge approved">✓ {t.statusApproved}</span>;
    if (status === "rejected") return <span className="mat-badge rejected">✕ {t.statusRejected}</span>;
    if (status === "engaged_app") return <span className="mat-badge engaged-app">🤝 Engaged (Portal)</span>;
    if (status === "engaged_outside") return <span className="mat-badge engaged-outside">🌐 Engaged (Outside)</span>;
    if (status === "married") return <span className="mat-badge married">💍 {t.statusMarried}</span>;
    return <span className="mat-badge pending">⏳ {t.statusPending}</span>;
  };

  // Shared full-profile sheet used identically in Matchmaker Column 1 (Base) and Column 3 (Selected Match)
  const renderFullProfileSheet = (p, { compactActions = false } = {}) => {
    if (!p) return null;
    const age = calculateAge(p.dob);
    const cleanPhone = String(p.mobile || "").replace(/\D/g, "");
    const specs = [
      { label: t.surname, val: p.surname },
      { label: `${t.age} / DOB`, val: `${age !== null ? `${age} ${t.yrs}` : "-"} (${p.dob || "-"})` },
      { label: t.height, val: p.height || "-" },
      { label: t.maritalStatus, val: p.maritalStatus || "-" },
      { label: t.education, val: p.education || "-" },
      { label: t.occupation, val: p.occupation || "-" },
      { label: t.lblCompany, val: p.company || "-" },
      { label: t.lblIncome, val: p.income || "-" },
      { label: t.nativeVillage, val: p.nativeVillage || "-" },
      { label: t.mosal, val: p.mosal || "-" },
      { label: t.lblGotra, val: p.gotra || "-" },
      { label: t.city, val: `${p.city || "-"}${p.isNri ? " (NRI)" : ""}` },
      ...(p.currentAddress ? [{ label: t.lblCurrentAddress, val: p.currentAddress }] : []),
      { label: t.lblDiet, val: p.diet || "-" },
      { label: t.lblManagedBy, val: p.managedBy || "-" },
      { label: t.lblFatherName, val: p.fatherName || "-" },
      { label: t.lblMotherName, val: p.motherName || "-" },
      { label: t.lblSiblings, val: p.siblings || "-" },
      { label: t.lblEmail, val: p.email || "-" },
      ...expandedCustomDescriptors.map((desc) => {
        const raw = p.customFields?.[desc.key];
        let display = "-";
        if (Array.isArray(raw)) display = raw.length ? raw.join(", ") : "-";
        else if (typeof raw === "boolean") display = raw ? "Yes" : "No";
        else if (desc.type === "file" && raw) {
          display = (
            <a href={raw} target="_blank" rel="noreferrer" style={{ color: "#0284C7", fontWeight: 700 }}>
              📎 View Attachment
            </a>
          );
        } else if (desc.type === "url" && raw) {
          display = (
            <a href={raw} target="_blank" rel="noreferrer" style={{ color: "#0284C7", fontWeight: 700 }}>
              🔗 Open Link
            </a>
          );
        } else if (raw) {
          display = String(raw);
        }
        return { label: lang === "gu" ? desc.labelGu || desc.labelEn : desc.labelEn, val: display };
      })
    ];

    return (
      <div className="mat-profile-sheet">
        <div className="mat-profile-hero">
          {p.photo ? (
            <img src={p.photo} alt={p.fullName} className="mat-profile-avatar" />
          ) : (
            <div className="mat-profile-avatar">{p.gender === "Female" ? "👩" : "👨"}</div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
              <span style={{ fontWeight: 800, color: "#0D4B5E", fontSize: "0.78rem" }}>{p.profileId}</span>
              <span className={`mat-badge ${p.gender === "Male" ? "male" : "female"}`}>
                {p.gender === "Male" ? `♂ ${t.maleShort}` : `♀ ${t.femaleShort}`}
              </span>
              {formatStatusBadge(p.status)}
            </div>
            <div style={{ fontWeight: 800, fontSize: "1.02rem", color: "#0F172A", lineHeight: 1.25 }}>
              {p.fullName}
            </div>
            <div style={{ fontSize: "0.8rem", color: "#334155", marginTop: 4, fontWeight: 600 }}>
              📞 {p.mobile || "-"}
            </div>
            {p.alternateMobile && (
              <div style={{ fontSize: "0.75rem", color: "#475569", marginTop: 2, fontWeight: 600 }}>
                📱 {p.alternateMobileRelation ? `${p.alternateMobileRelation}: ` : "Alt: "}
                {p.alternateMobile}
              </div>
            )}
            <div
              style={{
                display: "flex",
                gap: 5,
                flexWrap: "nowrap",
                overflowX: "auto",
                marginTop: 8,
                paddingBottom: 2
              }}
            >
              {cleanPhone && (
                <>
                  <a
                    href={`tel:${cleanPhone}`}
                    className="mat-btn mat-btn-outline mat-btn-sm"
                    style={{ textDecoration: "none", padding: "4px 8px", fontSize: "0.72rem", whiteSpace: "nowrap" }}
                  >
                    📞 {t.call}
                  </a>
                  <a
                    href={`https://wa.me/91${cleanPhone.slice(-10)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mat-btn mat-btn-success mat-btn-sm"
                    style={{ textDecoration: "none", padding: "4px 8px", fontSize: "0.72rem", whiteSpace: "nowrap" }}
                  >
                    💬 Chat
                  </a>
                </>
              )}
              <button
                type="button"
                className="mat-btn mat-btn-outline mat-btn-sm"
                style={{ padding: "4px 8px", fontSize: "0.72rem", whiteSpace: "nowrap" }}
                onClick={() => handleStartEditProfile(p)}
                title="Edit & Correct Profile Data"
              >
                ✏️ {t.edit}
              </button>
              {!compactActions && (
                <>
                  <button
                    type="button"
                    className="mat-btn mat-btn-teal mat-btn-sm"
                    style={{ padding: "4px 8px", fontSize: "0.72rem", whiteSpace: "nowrap" }}
                    onClick={() => shareSingleBiodataPdf(p, activeCustomFields, activeSupportTables, activeMasterTables)}
                    title="Share / Download Bilingual PDF"
                  >
                    📄 PDF
                  </button>
                  <button
                    type="button"
                    className="mat-btn mat-btn-outline mat-btn-sm"
                    style={{ borderColor: "#B45309", color: "#92400E", background: "#FFFBEB", fontWeight: 700, padding: "4px 8px", fontSize: "0.72rem", whiteSpace: "nowrap" }}
                    onClick={() => shareSingleBiodataImage(p, activeCustomFields, activeSupportTables, activeMasterTables)}
                    title="Share Biodata as Image on WhatsApp (visible directly in chat)"
                  >
                    🖼️ Image
                  </button>
                  <button
                    type="button"
                    className="mat-btn mat-btn-success mat-btn-sm"
                    style={{ padding: "4px 8px", fontSize: "0.72rem", whiteSpace: "nowrap" }}
                    onClick={() => shareSingleBiodataWhatsAppText(p, activeCustomFields, activeSupportTables, activeMasterTables)}
                    title="Share Biodata on WhatsApp as English & Gujarati Text"
                  >
                    📤 WA
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="mat-spec-grid">
          {specs.map((item) => (
            <div key={item.label} className="mat-spec-item">
              <div className="mat-spec-label">{item.label}</div>
              <div className="mat-spec-val">{item.val}</div>
            </div>
          ))}
        </div>

        {p.notes && (
          <div
            style={{
              marginTop: 10,
              background: "#FFFBEB",
              border: "1px solid #FDE68A",
              borderRadius: 8,
              padding: "8px 10px",
              fontSize: "0.78rem",
              color: "#78350F"
            }}
          >
            <strong>{t.lblNotes}:</strong> {p.notes}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mat-page">
      {/* Compact Single-Row Top Header */}
      <header className="mat-header">
        <div className="mat-header-inner">
          <div className="mat-brand">
            <div className="mat-brand-icon">💍</div>
            <div style={{ minWidth: 0 }}>
              <div className="mat-brand-title">{t.portalTitle}</div>
              <div className="mat-brand-sub">{t.portalSubtitle}</div>
            </div>
          </div>

          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              className="mat-header-menu-trigger"
              onClick={handleToggleLanguage}
              title={lang === "en" ? "Switch to Gujarati (ગુજરાતી)" : "Switch to English"}
              style={{ padding: "7px 11px", fontSize: "0.8rem" }}
            >
              <span>🌐 {t.langToggle}</span>
            </button>

          <div className="mat-header-menu-wrap">
            <button
              type="button"
              className={`mat-header-menu-trigger ${headerMenuOpen ? "open" : ""}`}
              onClick={() => setHeaderMenuOpen((prev) => !prev)}
              aria-expanded={headerMenuOpen}
              title="Open Portal Actions & Account Menu"
            >
              <span>☰ {lang === "gu" ? "મેનુ" : "Menu"}</span>
              {isAdmin && <span className="mat-header-status-dot admin" title="Admin Mode Active" />}
              {!isAdmin && isPublicLoggedIn && <span className="mat-header-status-dot member" title="Member Logged In" />}
              <span style={{ fontSize: "0.7rem", opacity: 0.85 }}>{headerMenuOpen ? "▴" : "▾"}</span>
            </button>

            {headerMenuOpen && (
              <>
                <div
                  className="mat-header-menu-backdrop"
                  onClick={() => setHeaderMenuOpen(false)}
                />
                <div className="mat-header-menu-dropdown">
                  {/* Status Banner */}
                  {isAdmin ? (
                    <div className="mat-header-menu-status admin">
                      🛡️ {t.adminActive}
                      <div style={{ fontSize: "0.7rem", fontWeight: 500, opacity: 0.85 }}>
                        {adminAuth?.email || publicUser?.email || "Admin"}
                      </div>
                    </div>
                  ) : isPublicLoggedIn ? (
                    <div className="mat-header-menu-status member">
                      👤 {publicUser?.name || publicUser?.mobile || "Member"}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    className="mat-header-menu-item primary"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setEditingProfileId(null);
                      setForm({
                        ...EMPTY_FORM,
                        mobile: publicUser?.mobile || "",
                        email: publicUser?.email || ""
                      });
                      setSubmittedProfileId("");
                      setActiveTab("register");
                      if (!isAuthenticatedForAction) {
                        setPendingLoginAction({ type: "register" });
                        setShowPublicLogin(true);
                      }
                    }}
                  >
                    <span>➕</span>
                    <span>{t.registerBtn}</span>
                  </button>

                  <button
                    type="button"
                    className="mat-header-menu-item"
                    disabled={refreshing}
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      handleRefreshData();
                    }}
                  >
                    <span>{refreshing ? "⏳" : "🔄"}</span>
                    <span>{refreshing ? (lang === "gu" ? "લોડ થઈ રહ્યું છે..." : "Refreshing...") : (lang === "gu" ? "ડેટા રિફ્રેશ કરો" : "Refresh Data")}</span>
                  </button>

                  <button
                    type="button"
                    className="mat-header-menu-item"
                    onClick={() => {
                      handleToggleLanguage();
                      setHeaderMenuOpen(false);
                    }}
                  >
                    <span>🌐</span>
                    <span>{t.langToggle}</span>
                  </button>

                  {onBack && (
                    <button
                      type="button"
                      className="mat-header-menu-item"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onBack();
                      }}
                    >
                      <span>←</span>
                      <span>{t.backToPortal}</span>
                    </button>
                  )}

                  <div className="mat-header-menu-divider" />

                  {!isAdmin && (
                    isPublicLoggedIn ? (
                      <button
                        type="button"
                        className="mat-header-menu-item danger"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          handlePublicLogout();
                        }}
                      >
                        <span>🚪</span>
                        <span>{t.logout}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="mat-header-menu-item"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          setPendingLoginAction(null);
                          setShowPublicLogin(true);
                        }}
                      >
                        <span>👤</span>
                        <span>Member Login</span>
                      </button>
                    )
                  )}

                  {isAdmin ? (
                    <button
                      type="button"
                      className="mat-header-menu-item danger"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        if (adminAuth) handleAdminLogout();
                        else handlePublicLogout();
                      }}
                    >
                      <span>🚪</span>
                      <span>{t.logout}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="mat-header-menu-item"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setShowAdminLogin(true);
                      }}
                    >
                      <span>🔐</span>
                      <span>{t.adminLogin}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          </div>
        </div>
      </header>

      <main className="mat-container">
        {adminEditSavedMsg && (
          <div
            style={{
              background: "#DCFCE7",
              color: "#166534",
              border: "1px solid #86EFAC",
              borderRadius: 10,
              padding: "10px 14px",
              marginBottom: 14,
              fontSize: "0.86rem",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between"
            }}
          >
            <span>✓ {adminEditSavedMsg}</span>
            <button
              type="button"
              style={{ background: "none", border: "none", color: "#166534", cursor: "pointer", fontWeight: 800 }}
              onClick={() => setAdminEditSavedMsg("")}
            >
              ✕
            </button>
          </div>
        )}
        {/* Navigation Tabs (Desktop full row + Mobile 2-button Expand/Collapse menu + Admin Reorder) */}
        {(() => {
          const allNavMap = {
            dashboard: { id: "dashboard", icon: "📊", label: t.tabDashboard, badge: 0, adminOnly: false },
            register: { id: "register", icon: "📝", label: t.tabRegister, badge: 0, adminOnly: false },
            surnameTable: { id: "surnameTable", icon: "📋", label: t.tabSurnameTable, badge: 0, adminOnly: false },
            ...(matrimonyLinks.showTeam
              ? { portalTeam: { id: "portalTeam", icon: "👥", label: lang === "gu" ? "અમારી ટીમ" : "Our Team", badge: 0, adminOnly: false } }
              : {}),
            ...(matrimonyLinks.showGallery
              ? { portalGallery: { id: "portalGallery", icon: "🖼️", label: lang === "gu" ? "ફોટો ગેલેરી" : "Gallery", badge: 0, adminOnly: false } }
              : {}),
            adminProfiles: { id: "adminProfiles", icon: "🛡️", label: t.tabAdminProfiles, badge: kpis.pending || 0, adminOnly: true },
            adminMatcher: { id: "adminMatcher", icon: "💘", label: t.tabAdminMatcher, badge: 0, adminOnly: true },
            adminProposals: {
              id: "adminProposals",
              icon: "🤝",
              label: lang === "gu" ? "પ્રસ્તાવ ટ્રેકર" : "Proposals Tracker",
              badge: (store.matchProposals || []).length,
              adminOnly: true
            },
            adminClosed: { id: "adminClosed", icon: "🔒", label: lang === "gu" ? "બંધ / સગાઈ" : "Closed / Engaged", badge: kpis.totalClosed || 0, adminOnly: true },
            adminMasterData: { id: "adminMasterData", icon: "📚", label: t.tabAdminMasterData, badge: 0, adminOnly: true },
            adminRequests: { id: "adminRequests", icon: "📩", label: t.tabAdminRequests, badge: kpis.openRequests || 0, adminOnly: true },
            adminReports: { id: "adminReports", icon: "⚙️", label: t.tabAdminReports, badge: 0, adminOnly: true }
          };

          const extraPortalIds = [
            ...(matrimonyLinks.showTeam ? ["portalTeam"] : []),
            ...(matrimonyLinks.showGallery ? ["portalGallery"] : [])
          ];
          const savedOrder = Array.isArray(store?.settings?.menuOrder) && store.settings.menuOrder.length > 0
            ? store.settings.menuOrder
            : DEFAULT_MENU_ORDER;
          const resolvedOrder = [
            ...savedOrder.filter((id) => Boolean(allNavMap[id])),
            ...DEFAULT_MENU_ORDER.filter((id) => !savedOrder.includes(id)),
            ...extraPortalIds.filter((id) => !savedOrder.includes(id))
          ];

          const navTabs = resolvedOrder
            .map((id) => allNavMap[id])
            .filter((tb) => tb && (!tb.adminOnly || isAdmin));

          const handleSelectNavTab = (tabId) => {
            if (tabId === "register") setSubmittedProfileId("");
            setActiveTab(tabId);
            setMobileTabsExpanded(false);
          };

          const handleOpenMenuReorder = () => {
            setMenuOrderDraft(resolvedOrder);
            setMenuReorderOpen(true);
            setMobileTabsExpanded(false);
          };

          const handleMoveMenuDraft = (idx, dir) => {
            const targetIdx = idx + dir;
            if (targetIdx < 0 || targetIdx >= menuOrderDraft.length) return;
            setMenuOrderDraft((prev) => {
              const next = [...prev];
              const tmp = next[idx];
              next[idx] = next[targetIdx];
              next[targetIdx] = tmp;
              return next;
            });
          };

          const handleSaveMenuOrder = async () => {
            const nextSettings = { ...(store.settings || {}), menuOrder: menuOrderDraft };
            setSettingsDraft(nextSettings);
            await persistStore({ ...store, settings: nextSettings });
            setMenuReorderOpen(false);
          };

          // For collapsed mobile bar: always show 2 tabs including the currently active tab
          const collapsedTabs = (() => {
            const firstTwo = navTabs.slice(0, 2);
            if (firstTwo.some((item) => item.id === activeTab)) return firstTwo;
            const activeItem = navTabs.find((item) => item.id === activeTab);
            return activeItem ? [navTabs[0], activeItem] : firstTwo;
          })();
          const hiddenCount = Math.max(0, navTabs.length - 2);
          const totalHiddenBadges = navTabs
            .filter((tb) => !collapsedTabs.some((ct) => ct.id === tb.id))
            .reduce((sum, tb) => sum + (tb.badge || 0), 0);

          return (
            <>
              {/* Desktop Tabs */}
              <div className="mat-tabs mat-tabs-desktop">
                {navTabs.map((tb) => (
                  <button
                    key={tb.id}
                    type="button"
                    className={`mat-tab ${activeTab === tb.id ? "active" : ""}`}
                    onClick={() => handleSelectNavTab(tb.id)}
                  >
                    {tb.icon} {tb.label}
                    {tb.badge > 0 && <span className="mat-tab-badge">{tb.badge}</span>}
                  </button>
                ))}
                {isAdmin && (
                  <button
                    type="button"
                    className="mat-tab"
                    style={{
                      marginLeft: "auto",
                      background: menuReorderOpen ? "#FEF3C7" : "#F8FAFC",
                      border: "1px dashed #D97706",
                      color: "#92400E"
                    }}
                    title="Reorder menu items for Desktop and Mobile"
                    onClick={() => (menuReorderOpen ? setMenuReorderOpen(false) : handleOpenMenuReorder())}
                  >
                    🔀 Reorder Menu
                  </button>
                )}
              </div>

              {/* Mobile Expand / Collapse Menu */}
              <div className="mat-tabs-mobile">
                <div className="mat-tabs-mobile-grid">
                  {(mobileTabsExpanded ? navTabs : collapsedTabs).map((tb) => (
                    <button
                      key={tb.id}
                      type="button"
                      className={`mat-tab-mobile-btn ${activeTab === tb.id ? "active" : ""}`}
                      onClick={() => handleSelectNavTab(tb.id)}
                    >
                      <span className="mat-tab-mobile-label">
                        {tb.icon} {tb.label}
                      </span>
                      {tb.badge > 0 && <span className="mat-tab-badge">{tb.badge}</span>}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: hiddenCount > 0 || isAdmin ? 6 : 0 }}>
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      className={`mat-tabs-mobile-toggle ${mobileTabsExpanded ? "expanded" : ""}`}
                      style={{ flex: 1, marginTop: 0 }}
                      onClick={() => setMobileTabsExpanded((prev) => !prev)}
                    >
                      {mobileTabsExpanded ? (
                        <>▴ Collapse Menu</>
                      ) : (
                        <>
                          ☰ More Menu (+{hiddenCount}) ▾
                          {totalHiddenBadges > 0 && (
                            <span className="mat-tab-badge" style={{ marginLeft: 4 }}>
                              {totalHiddenBadges}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      className="mat-btn mat-btn-outline mat-btn-sm"
                      style={{
                        borderColor: "#D97706",
                        color: "#92400E",
                        background: menuReorderOpen ? "#FEF3C7" : "#FFFBEB",
                        whiteSpace: "nowrap"
                      }}
                      onClick={() => (menuReorderOpen ? setMenuReorderOpen(false) : handleOpenMenuReorder())}
                    >
                      🔀 Reorder
                    </button>
                  )}
                </div>
              </div>

              {/* Admin Menu Reorder Panel */}
              {isAdmin && menuReorderOpen && (
                <div
                  className="mat-card"
                  style={{
                    marginTop: 8,
                    marginBottom: 14,
                    border: "2px solid #F59E0B",
                    background: "#FFFBEB",
                    padding: "14px 16px"
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 8,
                      marginBottom: 10
                    }}
                  >
                    <div>
                      <strong style={{ color: "#92400E", fontSize: "0.95rem" }}>
                        🔀 Reorder Portal Menu Items
                      </strong>
                      <div style={{ fontSize: "0.76rem", color: "#78350F" }}>
                        Use ⬆️ / ⬇️ to move menu items up or down. The top 2 visible items appear on the first line on Mobile.
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="mat-btn mat-btn-outline mat-btn-sm"
                        onClick={() => setMenuOrderDraft(DEFAULT_MENU_ORDER)}
                      >
                        ↺ Reset Default
                      </button>
                      <button
                        type="button"
                        className="mat-btn mat-btn-success mat-btn-sm"
                        disabled={saving}
                        onClick={handleSaveMenuOrder}
                      >
                        💾 Save Menu Order
                      </button>
                      <button
                        type="button"
                        className="mat-btn mat-btn-outline mat-btn-sm"
                        onClick={() => setMenuReorderOpen(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {menuOrderDraft.map((id, idx) => {
                      const item = allNavMap[id];
                      if (!item) return null;
                      const publicRank = !item.adminOnly
                        ? menuOrderDraft.slice(0, idx + 1).filter((k) => !allNavMap[k]?.adminOnly).length
                        : null;
                      return (
                        <div
                          key={id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            background: "#FFFFFF",
                            border: "1px solid #FDE68A",
                            borderRadius: 8,
                            padding: "7px 10px"
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span
                              style={{
                                fontWeight: 800,
                                fontSize: "0.76rem",
                                color: "#92400E",
                                background: "#FEF3C7",
                                borderRadius: 6,
                                padding: "2px 7px"
                              }}
                            >
                              #{idx + 1}
                            </span>
                            <span style={{ fontWeight: 700, fontSize: "0.86rem", color: "#0F172A" }}>
                              {item.icon} {item.label}
                            </span>
                            {item.adminOnly ? (
                              <span
                                style={{
                                  fontSize: "0.68rem",
                                  fontWeight: 700,
                                  background: "#E2E8F0",
                                  color: "#475569",
                                  padding: "1px 6px",
                                  borderRadius: 999
                                }}
                              >
                                Admin Only
                              </span>
                            ) : (
                              <span
                                style={{
                                  fontSize: "0.68rem",
                                  fontWeight: 700,
                                  background: publicRank <= 2 ? "#DCFCE7" : "#F1F5F9",
                                  color: publicRank <= 2 ? "#15803D" : "#64748B",
                                  padding: "1px 6px",
                                  borderRadius: 999
                                }}
                              >
                                {publicRank <= 2 ? "📱 Row 1 on Mobile (Public)" : "Public Menu"}
                              </span>
                            )}
                          </div>
                          <div style={{ display: "inline-flex", gap: 4 }}>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              style={{ padding: "3px 8px" }}
                              disabled={idx === 0}
                              onClick={() => handleMoveMenuDraft(idx, -1)}
                              title="Move Up"
                            >
                              ⬆️
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              style={{ padding: "3px 8px" }}
                              disabled={idx === menuOrderDraft.length - 1}
                              onClick={() => handleMoveMenuDraft(idx, 1)}
                              title="Move Down"
                            >
                              ⬇️
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          );
        })()}

        {loading ? (
          <div className="mat-card" style={{ textAlign: "center", padding: 48, color: "#64748B" }}>
            Loading Matrimony Portal...
          </div>
        ) : (
          <>
            {/* ── TAB 1: PUBLIC DASHBOARD & RESTRICTED DIRECTORY ── */}
            {activeTab === "dashboard" && (
              <>
                {/* KPI Cards */}
                <div className="mat-kpi-grid">
                  <div className="mat-kpi-card total">
                    <span className="mat-kpi-label">{t.kpiTotal}</span>
                    <span className="mat-kpi-val">{kpis.totalActive}</span>
                  </div>
                  <div className="mat-kpi-card male">
                    <span className="mat-kpi-label">♂️ {t.kpiMale}</span>
                    <span className="mat-kpi-val" style={{ color: "#0284C7" }}>{kpis.male}</span>
                  </div>
                  <div className="mat-kpi-card female">
                    <span className="mat-kpi-label">♀️ {t.kpiFemale}</span>
                    <span className="mat-kpi-val" style={{ color: "#DB2777" }}>{kpis.female}</span>
                  </div>
                  <div className="mat-kpi-card amber">
                    <span className="mat-kpi-label">🏷️ {t.kpiSurnames}</span>
                    <span className="mat-kpi-val">{kpis.surnamesCount}</span>
                  </div>
                  <div
                    className="mat-kpi-card teal-closed"
                    style={isAdmin ? { cursor: "pointer" } : undefined}
                    onClick={() => isAdmin && setActiveTab("adminClosed")}
                    title={isAdmin ? "Click to view Engaged (Portal Match) candidates" : "Candidates engaged through this portal"}
                  >
                    <span className="mat-kpi-label">🤝 {lang === "gu" ? "સગાઈ (પોર્ટલ)" : "Engaged (Portal)"}</span>
                    <span className="mat-kpi-val" style={{ color: "#0D9488" }}>{kpis.engagedApp}</span>
                  </div>
                  <div
                    className="mat-kpi-card purple-closed"
                    style={isAdmin ? { cursor: "pointer" } : undefined}
                    onClick={() => isAdmin && setActiveTab("adminClosed")}
                    title={isAdmin ? "Click to view Engaged (Outside List) candidates" : "Candidates engaged outside this list"}
                  >
                    <span className="mat-kpi-label">🌐 {lang === "gu" ? "સગાઈ (બહાર)" : "Engaged (Outside)"}</span>
                    <span className="mat-kpi-val" style={{ color: "#7C3AED" }}>{kpis.engagedOutside}</span>
                  </div>
                  {isAdmin && (
                    <div
                      className="mat-kpi-card green"
                      style={{ cursor: "pointer" }}
                      onClick={() => setActiveTab("adminProfiles")}
                      title="Click to review Pending Approval profiles"
                    >
                      <span className="mat-kpi-label">⏳ {t.kpiPending}</span>
                      <span className="mat-kpi-val">{kpis.pending}</span>
                    </div>
                  )}
                  {isAdmin && (
                    <div
                      className="mat-kpi-card purple-closed"
                      style={{ cursor: "pointer" }}
                      onClick={() => setActiveTab("adminProposals")}
                      title="Click to open Matchmaking Proposals Tracker"
                    >
                      <span className="mat-kpi-label">📌 {lang === "gu" ? "શોર્ટલિસ્ટ / પ્રસ્તાવ" : "Proposals Tracked"}</span>
                      <span className="mat-kpi-val" style={{ color: "#7C3AED" }}>{(store.matchProposals || []).length}</span>
                    </div>
                  )}
                </div>

                {/* Age-Wise Distribution (Clickable Multi-Select Filter) */}
                <div className="mat-card">
                  <h3 className="mat-card-title">
                    <span>📈 {t.ageBreakdownTitle}</span>
                    {filterAgeBuckets.length > 0 && (
                      <button
                        className="mat-btn mat-btn-outline mat-btn-sm"
                        onClick={() => setFilterAgeBuckets([])}
                      >
                        {t.ageAll} ({filterAgeBuckets.length})
                      </button>
                    )}
                  </h3>
                  <div className="mat-age-grid">
                    {ageBreakdown.map((b) => {
                      const malePct = b.total > 0 ? Math.round((b.male / b.total) * 100) : 0;
                      const femalePct = b.total > 0 ? 100 - malePct : 0;
                      const isActive = filterAgeBuckets.includes(b.id);
                      return (
                        <div
                          key={b.id}
                          className={`mat-age-box ${isActive ? "active" : ""}`}
                          onClick={() => {
                            setFilterMinAge("");
                            setFilterMaxAge("");
                            setFilterAgeBuckets((prev) =>
                              prev.includes(b.id) ? prev.filter((x) => x !== b.id) : [...prev, b.id]
                            );
                          }}
                        >
                          <div className="mat-age-label">
                            {b.label} {t.yrs} ({b.total})
                          </div>
                          <div className="mat-age-counts">
                            <span style={{ color: "#0284C7" }}>♂ {b.male}</span>
                            <span style={{ color: "#DB2777" }}>♀ {b.female}</span>
                          </div>
                          <div className="mat-age-bar">
                            <div style={{ width: `${malePct}%`, background: "#0284C7" }} />
                            <div style={{ width: `${femalePct}%`, background: "#DB2777" }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Filters Card (Multi-Select Checkboxes on Each Filter) */}
                <div className="mat-card">
                  <h3 className="mat-card-title">
                    <span>🔍 {t.filterTitle}</span>
                    <button className="mat-btn mat-btn-outline mat-btn-sm" onClick={resetPublicFilters}>
                      ↺ {t.clearFilters}
                    </button>
                  </h3>
                  <div className="mat-filter-row">
                    <div className="mat-field">
                      <label className="mat-label">{t.gender}</label>
                      <select
                        className="mat-select"
                        value={filterGender}
                        onChange={(e) => setFilterGender(e.target.value)}
                      >
                        <option value="All">{t.genderAll}</option>
                        <option value="Male">{t.genderMale}</option>
                        <option value="Female">{t.genderFemale}</option>
                      </select>
                    </div>

                    <MultiSelectFilter
                      label={t.surnameFilter}
                      options={publicFacets.surnames}
                      selected={filterSurnames}
                      onChange={setFilterSurnames}
                      allLabel={t.allSurnames}
                    />

                    <MultiSelectFilter
                      label={t.education}
                      options={publicFacets.educations}
                      selected={filterEducations}
                      onChange={setFilterEducations}
                      allLabel={t.allMarital}
                    />

                    <MultiSelectFilter
                      label={t.occupation}
                      options={publicFacets.occupations}
                      selected={filterOccupations}
                      onChange={setFilterOccupations}
                      allLabel={t.allMarital}
                    />

                    <MultiSelectFilter
                      label={t.city}
                      options={publicFacets.cities}
                      selected={filterCities}
                      onChange={setFilterCities}
                      allLabel={t.allMarital}
                    />

                    <MultiSelectFilter
                      label={t.nativeVillage}
                      options={publicFacets.villages}
                      selected={filterVillages}
                      onChange={setFilterVillages}
                      allLabel={t.allMarital}
                    />

                    <MultiSelectFilter
                      label={t.maritalFilter}
                      options={publicFacets.maritals}
                      selected={filterMaritals}
                      onChange={setFilterMaritals}
                      allLabel={t.allMarital}
                    />

                    <div className="mat-field">
                      <label className="mat-label">{t.minAge}</label>
                      <input
                        type="number"
                        min="18"
                        max="80"
                        className="mat-input"
                        placeholder="18"
                        value={filterMinAge}
                        onChange={(e) => {
                          setFilterAgeBuckets([]);
                          setFilterMinAge(e.target.value);
                        }}
                      />
                    </div>

                    <div className="mat-field">
                      <label className="mat-label">{t.maxAge}</label>
                      <input
                        type="number"
                        min="18"
                        max="80"
                        className="mat-input"
                        placeholder="45"
                        value={filterMaxAge}
                        onChange={(e) => {
                          setFilterAgeBuckets([]);
                          setFilterMaxAge(e.target.value);
                        }}
                      />
                    </div>

                    <div className="mat-field" style={{ gridColumn: "span 2" }}>
                      <label className="mat-label">Search</label>
                      <input
                        type="text"
                        className="mat-input"
                        placeholder={t.searchPlaceholder}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                {/* Privacy-Protected Directory Table (NO Name, NO Mobile, NO Photo!) */}
                <div className="mat-card">
                  <h3 className="mat-card-title">
                    <span>👥 {t.directoryTitle}</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: "0.82rem", fontWeight: 600, color: "#64748B" }}>
                        {t.showingCount} {publicTable.rows.length} {t.ofCount} {approvedProfiles.length}{" "}
                        {t.profilesWord}
                      </span>
                      <button
                        type="button"
                        className="mat-btn mat-btn-outline mat-btn-sm"
                        disabled={refreshing}
                        onClick={handleRefreshData}
                        title="Refresh latest profiles from server"
                      >
                        {refreshing ? "⏳ Refreshing..." : `🔄 ${lang === "gu" ? "રિફ્રેશ" : "Refresh"}`}
                      </button>
                    </div>
                  </h3>

                  <ActiveTableFiltersBar
                    tableState={publicTable}
                    labels={{
                      profileId: t.profileId,
                      gender: t.gender,
                      surname: t.surname,
                      age: t.age,
                      height: t.height,
                      maritalStatus: t.maritalStatus,
                      education: t.education,
                      occupation: t.occupation,
                      nativeVillage: t.nativeVillage,
                      city: t.city,
                      ...Object.fromEntries(
                        publicCustomColumns.map((col) => [`cf_${col.key}`, lang === "gu" ? col.labelGu : col.labelEn])
                      )
                    }}
                  />

                  {filteredPublicProfiles.length === 0 ? (
                    <div style={{ textAlign: "center", padding: 36, color: "#64748B" }}>
                      {t.noProfilesMatch}
                    </div>
                  ) : (
                    <div className="mat-table-wrap">
                      <table className="mat-table">
                        <thead>
                          <tr>
                            <th style={{ width: 54, textAlign: "center" }}>{lang === "gu" ? "ક્રમ" : "Sr. No."}</th>
                            <th><ColumnHeaderFilter label={t.profileId} colKey="profileId" tableState={publicTable} /></th>
                            <th><ColumnHeaderFilter label={t.gender} colKey="gender" tableState={publicTable} /></th>
                            <th><ColumnHeaderFilter label={t.surname} colKey="surname" tableState={publicTable} /></th>
                            <th><ColumnHeaderFilter label={t.age} colKey="age" tableState={publicTable} /></th>
                            <th><ColumnHeaderFilter label={t.height} colKey="height" tableState={publicTable} /></th>
                            <th><ColumnHeaderFilter label={t.maritalStatus} colKey="maritalStatus" tableState={publicTable} /></th>
                            <th><ColumnHeaderFilter label={t.education} colKey="education" tableState={publicTable} /></th>
                            <th><ColumnHeaderFilter label={t.occupation} colKey="occupation" tableState={publicTable} /></th>
                            <th><ColumnHeaderFilter label={t.nativeVillage} colKey="nativeVillage" tableState={publicTable} /></th>
                            <th><ColumnHeaderFilter label={t.city} colKey="city" tableState={publicTable} /></th>
                            {publicCustomColumns.map((col) => (
                              <th key={col.key}>
                                <ColumnHeaderFilter
                                  label={lang === "gu" ? col.labelGu : col.labelEn}
                                  colKey={`cf_${col.key}`}
                                  tableState={publicTable}
                                />
                              </th>
                            ))}
                            <th>{t.colAction}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {publicTable.rows.length === 0 ? (
                            <tr>
                              <td colSpan={12 + publicCustomColumns.length} style={{ textAlign: "center", padding: 28, color: "#64748B" }}>
                                {t.noProfilesMatch}
                              </td>
                            </tr>
                          ) : (
                          publicTable.rows.map((p, rowIdx) => {
                            const age = calculateAge(p.dob);
                            return (
                              <tr key={p.profileId}>
                                <td style={{ textAlign: "center", fontWeight: 700, color: "#64748B" }}>{rowIdx + 1}</td>
                                <td style={{ fontWeight: 700, color: "#0D4B5E" }}>
                                <div>{p.profileId}</div>
                                {isAdmin && p.editToken && (
                                  <div
                                    style={{
                                      display: "inline-block",
                                      marginTop: 3,
                                      padding: "1px 6px",
                                      borderRadius: 999,
                                      fontSize: "0.66rem",
                                      fontWeight: 700,
                                      background: p.editLinkEnabled === false ? "#FEE2E2" : "#DCFCE7",
                                      color: p.editLinkEnabled === false ? "#991B1B" : "#166534",
                                      border: p.editLinkEnabled === false ? "1px solid #FECACA" : "1px solid #86EFAC"
                                    }}
                                    title={
                                      p.editLinkEnabled === false
                                        ? "Candidate Edit Link is CLOSED (click ⋮ Action menu to reopen)"
                                        : "Candidate Edit Link is OPEN (click ⋮ Action menu to close)"
                                    }
                                  >
                                    {p.editLinkEnabled === false ? "🔒 Edit Closed" : "🔓 Edit Open"}
                                  </div>
                                )}
                              </td>
                                <td>
                                  <span className={`mat-badge ${p.gender === "Male" ? "male" : "female"}`}>
                                    {p.gender === "Male" ? `♂ ${t.maleShort}` : `♀ ${t.femaleShort}`}
                                  </span>
                                </td>
                                <td style={{ fontWeight: 700 }}>{p.surname}</td>
                                <td>{age !== null ? `${age} ${t.yrs}` : "-"}</td>
                                <td>{p.height || "-"}</td>
                                <td>{p.maritalStatus || "-"}</td>
                                <td>{p.education || "-"}</td>
                                <td>{p.occupation || "-"}</td>
                                <td>{p.nativeVillage || "-"}</td>
                                <td>
                                  {p.city || "-"}
                                  {p.isNri && (
                                    <span className="mat-badge pending" style={{ marginLeft: 4 }}>
                                      NRI
                                    </span>
                                  )}
                                </td>
                                {publicCustomColumns.map((col) => {
                                  const raw = p.customFields?.[col.key];
                                  const txt = Array.isArray(raw)
                                    ? raw.join(", ") || "-"
                                    : typeof raw === "boolean"
                                    ? raw
                                      ? "Yes"
                                      : "No"
                                    : raw || "-";
                                  return <td key={col.key}>{txt}</td>;
                                })}
                                <td>
                                  <div style={{ display: "flex", gap: 6, flexWrap: "nowrap" }}>
                                    <button
                                      className="mat-btn mat-btn-teal mat-btn-sm"
                                      onClick={() => {
                                        if (!isAuthenticatedForAction) {
                                          setPendingLoginAction({ type: "request", profile: p });
                                          setShowPublicLogin(true);
                                          return;
                                        }
                                        setContactModalProfile(p);
                                        setContactSent(false);
                                        setContactForm((prev) => ({
                                          ...prev,
                                          name: prev.name || publicUser?.name || "",
                                          mobile: prev.mobile || publicUser?.mobile || ""
                                        }));
                                      }}
                                    >
                                      📩 {t.requestContact}
                                    </button>
                                    {isAdmin && (
                                      <button
                                        className="mat-btn mat-btn-outline mat-btn-sm"
                                        onClick={() => handleStartEditProfile(p)}
                                        title="Edit & Correct Profile Data"
                                      >
                                        ✏️ {t.edit}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Admin-Only Two-Way Matchmaking Proposals Tracker */}
                {isAdmin && (
                  <MatchProposalsTracker
                    proposals={store.matchProposals || []}
                    profiles={store.profiles || []}
                    saving={saving}
                    refreshing={refreshing}
                    onRefresh={handleRefreshData}
                    onUpdateProposal={handleUpdateMatchProposal}
                    onDeleteProposal={handleDeleteMatchProposal}
                    onProposeReverse={(toProf, propProf) => handleLogMatchProposals(toProf, [propProf], "Shortlisted / Two-Way")}
                    onConfirmMatch={handleCloseCandidateProfile}
                    onViewProfile={(prof) => setAdminViewProfile(prof)}
                    onLoadTestProfiles={handleLoad5x5TestProfiles}
                    onOpenMatchmakingFor={(prof) => {
                      setMatchBaseId(prof.profileId);
                      setActiveTab("adminMatcher");
                    }}
                  />
                )}
              </>
            )}

            {/* ── TAB 2: SURNAME-WISE TABLE (BOTH MALE & FEMALE) ── */}
            {activeTab === "surnameTable" && (
              <div className="mat-card">
                <h3 className="mat-card-title">
                  <span>📋 {t.surnameTableTitle}</span>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      type="button"
                      className="mat-btn mat-btn-outline mat-btn-sm"
                      disabled={refreshing}
                      onClick={handleRefreshData}
                      title="Refresh latest surname counts from server"
                    >
                      {refreshing ? "⏳ Refreshing..." : `🔄 ${lang === "gu" ? "રિફ્રેશ" : "Refresh"}`}
                    </button>
                    {isAdmin && (
                      <button
                        className="mat-btn mat-btn-outline mat-btn-sm"
                        onClick={() => exportSurnameSummaryExcel(surnameSummary)}
                      >
                        📥 {t.exportSurnameExcel}
                      </button>
                    )}
                  </div>
                </h3>
                <p className="mat-card-sub">{t.surnameTableSubtitle}</p>

                <ActiveTableFiltersBar
                  tableState={surnameTableState}
                  labels={{
                    surname: t.colSurname,
                    male: t.colMaleCount,
                    female: t.colFemaleCount,
                    total: t.colTotalCount
                  }}
                />

                {surnameSummary.length === 0 ? (
                  <div style={{ textAlign: "center", padding: 36, color: "#64748B" }}>
                    {t.noSurnames}
                  </div>
                ) : (
                  <div className="mat-table-wrap">
                    <table className="mat-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th><ColumnHeaderFilter label={t.colSurname} colKey="surname" tableState={surnameTableState} /></th>
                          <th><ColumnHeaderFilter label={`♂️ ${t.colMaleCount}`} colKey="male" tableState={surnameTableState} /></th>
                          <th><ColumnHeaderFilter label={`♀️ ${t.colFemaleCount}`} colKey="female" tableState={surnameTableState} /></th>
                          <th><ColumnHeaderFilter label={t.colTotalCount} colKey="total" tableState={surnameTableState} /></th>
                          <th>{t.colAction}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {surnameTableState.rows.length === 0 ? (
                          <tr>
                            <td colSpan={6} style={{ textAlign: "center", padding: 28, color: "#64748B" }}>
                              {t.noSurnames}
                            </td>
                          </tr>
                        ) : (
                          surnameTableState.rows.map((row, idx) => (
                            <tr key={row.surname}>
                              <td>{idx + 1}</td>
                              <td style={{ fontWeight: 700, color: "#0D4B5E" }}>{row.surname}</td>
                              <td>
                                <span className="mat-badge male">{row.male}</span>
                              </td>
                              <td>
                                <span className="mat-badge female">{row.female}</span>
                              </td>
                              <td style={{ fontWeight: 700 }}>{row.total}</td>
                              <td>
                                <button
                                  className="mat-btn mat-btn-outline mat-btn-sm"
                                  onClick={() => {
                                    resetPublicFilters();
                                    setFilterSurnames([row.surname]);
                                    setActiveTab("dashboard");
                                  }}
                                >
                                  {t.viewProfiles} →
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={2}>{t.grandTotal}</td>
                          <td>{surnameTableState.rows.reduce((s, r) => s + (r.male || 0), 0)}</td>
                          <td>{surnameTableState.rows.reduce((s, r) => s + (r.female || 0), 0)}</td>
                          <td>{surnameTableState.rows.reduce((s, r) => s + (r.total || 0), 0)}</td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 3: BIODATA REGISTRATION FORM ── */}
            {activeTab === "register" && (
              <div className="mat-card">
                {submittedProfileId ? (
                  <div style={{ textAlign: "center", padding: "28px 16px" }}>
                    <div style={{ fontSize: "2.8rem", marginBottom: 8 }}>🎉</div>
                    <h2 style={{ color: "#15803D", margin: "0 0 8px 0" }}>{t.submitSuccessTitle}</h2>
                    <p style={{ fontSize: "1.05rem", margin: "0 0 10px 0" }}>
                      {t.submitSuccessMsg}:{" "}
                      <strong
                        style={{
                          color: "#0D4B5E",
                          fontSize: "1.2rem",
                          background: "#E0F2FE",
                          padding: "3px 10px",
                          borderRadius: 8
                        }}
                      >
                        {submittedProfileId}
                      </strong>
                    </p>
                    <p style={{ color: "#64748B", maxWidth: 560, margin: "0 auto 18px auto", fontSize: "0.86rem", lineHeight: 1.5 }}>
                      {t.submitSuccessNote}
                    </p>

                    {/* 1-Tap Save / Send Copy to User (WhatsApp & Bilingual PDF) */}
                    {submittedProfileObj && (
                      <div
                        style={{
                          maxWidth: 680,
                          margin: "0 auto 20px auto",
                          background: "#F0FDF4",
                          border: "1.5px solid #86EFAC",
                          borderRadius: 12,
                          padding: "14px 16px",
                          textAlign: "left"
                        }}
                      >
                        <div style={{ fontWeight: 800, color: "#166534", fontSize: "0.9rem", marginBottom: 10, textAlign: "center" }}>
                          📲 {lang === "gu" ? "તમારા બાયોડેટાની કોપી અને પ્રોફાઇલ ID સાચવો / મોકલો" : "Save or Send Your Submitted Biodata Copy & Profile ID"}
                        </div>
                        <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginBottom: 14 }}>
                          <button
                            type="button"
                            className="mat-btn mat-btn-success"
                            onClick={() =>
                              sendSubmittedBiodataToUserWhatsApp(
                                submittedProfileObj,
                                activeCustomFields,
                                activeSupportTables,
                                activeMasterTables
                              )
                            }
                          >
                            💬 {lang === "gu" ? "મારા WhatsApp પર મોકલો" : "Send Copy to My WhatsApp"}
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-teal"
                            onClick={() =>
                              exportSingleBiodataPdf(
                                submittedProfileObj,
                                activeCustomFields,
                                activeSupportTables,
                                activeMasterTables
                              )
                            }
                          >
                            📄 {lang === "gu" ? "મારો બાયોડેટા PDF ડાઉનલોડ કરો" : "Download My Biodata PDF"}
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline"
                            style={{ borderColor: "#0D9488", color: "#0F766E", background: "#FFFFFF", fontWeight: 700 }}
                            onClick={() =>
                              shareSingleBiodataPdf(
                                submittedProfileObj,
                                activeCustomFields,
                                activeSupportTables,
                                activeMasterTables
                              )
                            }
                          >
                            📤 {lang === "gu" ? "WhatsApp પર PDF શેર કરો" : "Share PDF to WhatsApp"}
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline"
                            style={{ borderColor: "#B45309", color: "#92400E", background: "#FFFBEB", fontWeight: 700 }}
                            onClick={() =>
                              shareSingleBiodataImage(
                                submittedProfileObj,
                                activeCustomFields,
                                activeSupportTables,
                                activeMasterTables
                              )
                            }
                          >
                            🖼️ {lang === "gu" ? "WhatsApp પર ઈમેજ શેર કરો" : "Share Image to WhatsApp"}
                          </button>
                        </div>

                        {/* Compact Submitted Summary Preview */}
                        <div
                          style={{
                            background: "#FFFFFF",
                            border: "1px solid #CBD5E1",
                            borderRadius: 10,
                            padding: "10px 12px",
                            fontSize: "0.8rem",
                            color: "#1E293B",
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                            gap: "6px 14px"
                          }}
                        >
                          <div><strong>Profile ID:</strong> {submittedProfileObj.profileId}</div>
                          <div><strong>Name:</strong> {submittedProfileObj.fullName}{submittedProfileObj.guFields?.fullName ? ` (${submittedProfileObj.guFields.fullName})` : ""}</div>
                          <div><strong>Surname:</strong> {submittedProfileObj.surname || "-"}</div>
                          <div><strong>Gender / DOB:</strong> {submittedProfileObj.gender} • {submittedProfileObj.dob || "-"}</div>
                          <div><strong>Current City:</strong> {submittedProfileObj.city || "-"}</div>
                          <div><strong>Native Village:</strong> {submittedProfileObj.nativeVillage || "-"}</div>
                          <div><strong>Education:</strong> {submittedProfileObj.education || "-"}</div>
                          <div><strong>Occupation:</strong> {submittedProfileObj.occupation || "-"}</div>
                          <div><strong>Mobile:</strong> {submittedProfileObj.mobile || "-"}</div>
                          {submittedProfileObj.fatherName && (
                            <div style={{ gridColumn: "1 / -1" }}><strong>Father:</strong> {submittedProfileObj.fatherName}</div>
                          )}
                          {submittedProfileObj.motherName && (
                            <div style={{ gridColumn: "1 / -1" }}><strong>Mother:</strong> {submittedProfileObj.motherName}</div>
                          )}
                          {submittedProfileObj.siblings && (
                            <div style={{ gridColumn: "1 / -1" }}><strong>Siblings:</strong> {submittedProfileObj.siblings}</div>
                          )}
                        </div>
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                      <button
                        className="mat-btn mat-btn-primary"
                        onClick={() => {
                          setSubmittedProfileId("");
                          setSubmittedProfileObj(null);
                          setForm(EMPTY_FORM);
                        }}
                      >
                        + {t.registerAnother}
                      </button>
                      <button className="mat-btn mat-btn-outline" onClick={() => setActiveTab("dashboard")}>
                        {t.tabDashboard}
                      </button>
                    </div>
                  </div>
                ) : !isAuthenticatedForAction ? (
                  <div style={{ textAlign: "center", padding: "36px 18px" }}>
                    <div style={{ fontSize: "2.6rem", marginBottom: 10 }}>🔐</div>
                    <h3 style={{ color: "#0D4B5E", margin: "0 0 8px 0", fontSize: "1.2rem" }}>
                      {lang === "en" ? "Member Login Required" : "મેમ્બર લોગિન ફરજિયાત છે"}
                    </h3>
                    <p style={{ color: "#475569", maxWidth: 460, margin: "0 auto 18px auto", fontSize: "0.9rem", lineHeight: 1.5 }}>
                      {lang === "en"
                        ? "Please login with your verified Mobile Number (SMS OTP) to submit or update a Matrimony Biodata form."
                        : "મેટ્રિમોની બાયોડેટા ફોર્મ સબમિટ અથવા અપડેટ કરવા માટે કૃપા કરીને તમારા મોબાઇલ નંબર (SMS OTP) થી લોગિન કરો."}
                    </p>
                    <button
                      type="button"
                      className="mat-btn mat-btn-primary"
                      style={{ padding: "11px 22px", fontSize: "0.92rem" }}
                      onClick={() => {
                        setPendingLoginAction({ type: "register" });
                        setShowPublicLogin(true);
                      }}
                    >
                      📱 {lang === "en" ? "Login / Register via Mobile OTP" : "મોબાઇલ OTP થી લોગિન / રજીસ્ટર કરો"}
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSubmitProfile}
                    noValidate
                  >
                    <h3 className="mat-card-title">
                      <span>
                        📝 {editingProfileId ? `${t.edit}: ${editingProfileId}` : t.regFormTitle}
                      </span>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        {orderSavedMsg && (
                          <span style={{ fontSize: "0.78rem", color: "#15803D", fontWeight: 700 }}>
                            ✓ {orderSavedMsg}
                          </span>
                        )}
                        {isAdmin && !reorderMode && (
                          <>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              style={{
                                borderColor: "#D97706",
                                color: formViewMode === "labels" ? "#FFFFFF" : "#B45309",
                                background: formViewMode === "labels" ? "#D97706" : "#FFFBEB"
                              }}
                              onClick={() =>
                                formViewMode === "labels" ? setFormViewMode("split") : handleOpenBilingualLabels()
                              }
                              title="Edit all English & Gujarati form labels side-by-side"
                            >
                              🏷️ {formViewMode === "labels" ? "Back to Form" : "Edit Labels"}
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-primary mat-btn-sm"
                              onClick={handleOpenAddFieldModal}
                            >
                              {t.addNewField || "+ Add New Field"}
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              onClick={handleOpenAddSectionModal}
                            >
                              {t.addSection || "+ Add Section"}
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-teal mat-btn-sm"
                              onClick={() => {
                                setFormViewMode("split");
                                handleToggleReorderMode();
                              }}
                            >
                              ⚙️ {t.editReorderFields || "Edit / Reorder Fields"}
                            </button>
                          </>
                        )}
                        {isAdmin && reorderMode && (
                          <>
                            <button
                              type="button"
                              className="mat-btn mat-btn-success mat-btn-sm"
                              disabled={saving}
                              onClick={handleSaveFieldOrder}
                            >
                              💾 {t.saveLayout || "Save Layout"}
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              onClick={handleToggleReorderMode}
                            >
                              {t.cancel}
                            </button>
                          </>
                        )}
                        {editingProfileId && (
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            onClick={() => {
                              setEditingProfileId(null);
                              setAdminEditNote("");
                              setForm(EMPTY_FORM);
                              setActiveTab(editingReturnTab || "adminProfiles");
                            }}
                          >
                            {t.cancel}
                          </button>
                        )}
                      </div>
                    </h3>
                    <p className="mat-card-sub">{t.regFormSubtitle}</p>

                    {selfEditError && (
                      <div
                        style={{
                          background: "#FEF2F2",
                          border: "1.5px solid #FCA5A5",
                          borderLeft: "4px solid #DC2626",
                          borderRadius: 10,
                          padding: "10px 14px",
                          marginBottom: 14,
                          color: "#991B1B",
                          fontWeight: 700,
                          fontSize: "0.86rem"
                        }}
                      >
                        {selfEditError}
                      </div>
                    )}

                    {selfEditMode && !isAdmin && editingProfileId && (
                      <div
                        style={{
                          background: "#ECFDF5",
                          border: "1.5px solid #6EE7B7",
                          borderLeft: "4px solid #059669",
                          borderRadius: 10,
                          padding: "12px 14px",
                          marginBottom: 16
                        }}
                      >
                        <div style={{ fontWeight: 800, color: "#065F46", fontSize: "0.92rem" }}>
                          ✏️ {lang === "gu" ? `તમારો બાયોડેટા અપડેટ કરો — ${editingProfileId}` : `Update Your Biodata — ${editingProfileId}`}
                        </div>
                        <div style={{ fontSize: "0.8rem", color: "#047857", marginTop: 4 }}>
                          {lang === "gu"
                            ? "નીચેની વિગતો તપાસો અને જરૂરી સુધારા કરીને અંતે 'Update Biodata' બટન દબાવો."
                            : "Please review your details below, make any needed corrections or add a photo, and click 'Save Changes' at the bottom."}
                        </div>
                      </div>
                    )}

                    {isAdmin && editingProfileId && (
                      <div
                        style={{
                          background: "#EFF6FF",
                          border: "1px solid #93C5FD",
                          borderLeft: "4px solid #0284C7",
                          borderRadius: 10,
                          padding: "12px 14px",
                          marginBottom: 16
                        }}
                      >
                        <div style={{ fontWeight: 800, color: "#0369A1", fontSize: "0.9rem", marginBottom: 8 }}>
                          ✏️ Admin Data Correction Mode — Editing Profile {editingProfileId}
                        </div>
                        <div className="mat-form-grid" style={{ gap: 10 }}>
                          <div className="mat-field">
                            <label className="mat-label">Profile Status</label>
                            <select
                              className="mat-select"
                              value={form.status || "approved"}
                              onChange={(e) => setForm({ ...form, status: e.target.value })}
                            >
                              <option value="pending">{t.statusPending}</option>
                              <option value="approved">{t.statusApproved}</option>
                              <option value="engaged_app">🤝 Engaged (Portal Match)</option>
                              <option value="engaged_outside">🌐 Engaged (Outside List)</option>
                              <option value="married">{t.statusMarried}</option>
                              <option value="rejected">{t.statusRejected}</option>
                            </select>
                          </div>
                          <div className="mat-field" style={{ gridColumn: "span 2" }}>
                            <label className="mat-label">Admin Correction Note (Optional Audit Log)</label>
                            <input
                              className="mat-input"
                              placeholder="e.g. Corrected Date of Birth / Updated Education / Fixed Spelling"
                              value={adminEditNote}
                              onChange={(e) => setAdminEditNote(e.target.value)}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {isAdmin && reorderMode && (
                      <div className="mat-reorder-sticky-bar">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                          <span>
                            ⚙️ <strong>Edit &amp; Cross-Section Reorder Mode:</strong> Drag cards across sections, click <strong>✏️</strong> to edit, or <strong>🙈</strong> to hide.
                          </span>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="mat-btn mat-btn-primary mat-btn-sm"
                              onClick={handleOpenAddFieldModal}
                            >
                              + Add New Field
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              style={{ background: "#FFFFFF" }}
                              onClick={handleOpenAddSectionModal}
                            >
                              + Add Section
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-success mat-btn-sm"
                              disabled={saving}
                              onClick={handleSaveFieldOrder}
                            >
                              💾 Save Layout
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              onClick={handleToggleReorderMode}
                            >
                              {t.cancel}
                            </button>
                          </div>
                        </div>
                        {hiddenFieldKeys.length > 0 && (
                          <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", paddingTop: 8, borderTop: "1px solid #FDE68A" }}>
                            <span style={{ fontSize: "0.78rem", color: "#78350F", fontWeight: 700 }}>
                              🙈 Hidden Fields ({hiddenFieldKeys.length}) — Click to Unhide:
                            </span>
                            {hiddenFieldKeys.map((k) => (
                              <button
                                key={k}
                                type="button"
                                className="mat-btn mat-btn-outline mat-btn-sm"
                                style={{ padding: "3px 9px", fontSize: "0.75rem", background: "#FFFFFF" }}
                                onClick={() => handleRestoreHiddenField(k)}
                              >
                                👁️ Unhide {getReadableFieldName(k)}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {formError && (
                      <div
                        style={{
                          background: "#FEE2E2",
                          color: "#991B1B",
                          padding: "10px 14px",
                          borderRadius: 8,
                          fontSize: "0.84rem",
                          marginBottom: 14,
                          fontWeight: 600
                        }}
                      >
                        ⚠️ {formError}
                      </div>
                    )}

                    {/* MODE A: ADMIN SIDE-BY-SIDE ENGLISH (LEFT) & GUJARATI (RIGHT) LABELS EDITOR */}
                    {isAdmin && formViewMode === "labels" && bilingualLabelsDraft ? (
                      <div
                        style={{
                          background: "#F8FAFC",
                          border: "2px solid #F59E0B",
                          borderRadius: 12,
                          padding: 16,
                          marginBottom: 16
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: 10,
                            marginBottom: 12
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 800, color: "#0D4B5E", fontSize: "1rem" }}>
                              🏷️ Side-by-Side Form Labels — Left: English | Right: ગુજરાતી
                            </div>
                            <div style={{ fontSize: "0.78rem", color: "#475569" }}>
                              Update both English and Gujarati labels for every field and section at the same time, then click Save.
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                            <button
                              type="button"
                              className={`mat-btn mat-btn-sm ${autoTranslateEnabled ? "mat-btn-success" : "mat-btn-outline"}`}
                              style={{ padding: "4px 10px", fontSize: "0.74rem" }}
                              onClick={() => setAutoTranslateEnabled((p) => !p)}
                            >
                              {autoTranslateEnabled ? "⚡ Auto-Translate: ON" : "⏸️ Auto-Translate: OFF"}
                            </button>
                            {bilingualLabelsSavedMsg && (
                              <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#15803D" }}>
                                {bilingualLabelsSavedMsg}
                              </span>
                            )}
                            <button
                              type="button"
                              className="mat-btn mat-btn-success mat-btn-sm"
                              disabled={saving}
                              onClick={handleSaveBilingualLabels}
                            >
                              💾 Save All EN &amp; ગુજરાતી Labels
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              onClick={() => setFormViewMode("split")}
                            >
                              ← Back to Form
                            </button>
                          </div>
                        </div>

                        {/* Column Headers */}
                        <div
                          className="mat-bilingual-label-row"
                          style={{
                            background: "#0D4B5E",
                            color: "#FFFFFF",
                            fontWeight: 800,
                            fontSize: "0.8rem",
                            marginBottom: 8
                          }}
                        >
                          <span>Field / Section</span>
                          <span>🇬🇧 Left — English Label</span>
                          <span>🇮🇳 Right — ગુજરાતી લેબલ</span>
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {BUILTIN_LABEL_KEYS.map(({ key }) => {
                            const row = bilingualLabelsDraft.builtIn?.[key] || { labelEn: "", labelGu: "" };
                            return (
                              <React.Fragment key={key}>
                                <div className="mat-bilingual-label-row">
                                  <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "#334155" }}>
                                    {key}
                                  </span>
                                  <input
                                    className="mat-input"
                                    style={{ padding: "6px 9px", fontSize: "0.82rem" }}
                                    value={row.labelEn}
                                    onChange={(e) => {
                                      const nextVal = e.target.value;
                                      setBilingualLabelsDraft((prev) => ({
                                        ...prev,
                                        builtIn: {
                                          ...prev.builtIn,
                                          [key]: { ...prev.builtIn[key], labelEn: nextVal }
                                        }
                                      }));
                                      scheduleAutoTranslate(`lbl_bi_${key}`, nextVal, "enToGu", (guOut) => {
                                        setBilingualLabelsDraft((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                builtIn: {
                                                  ...prev.builtIn,
                                                  [key]: { ...prev.builtIn[key], labelGu: guOut }
                                                }
                                              }
                                            : prev
                                        );
                                      });
                                    }}
                                  />
                                  <input
                                    className="mat-input"
                                    style={{ padding: "6px 9px", fontSize: "0.82rem", borderColor: "#FCD34D" }}
                                    value={row.labelGu}
                                    placeholder="ગુજરાતી લેબલ..."
                                    onChange={(e) => {
                                      const nextVal = e.target.value;
                                      setBilingualLabelsDraft((prev) => ({
                                        ...prev,
                                        builtIn: {
                                          ...prev.builtIn,
                                          [key]: { ...prev.builtIn[key], labelGu: nextVal }
                                        }
                                      }));
                                      scheduleAutoTranslate(`lbl_bi_${key}`, nextVal, "guToEn", (enOut) => {
                                        setBilingualLabelsDraft((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                builtIn: {
                                                  ...prev.builtIn,
                                                  [key]: { ...prev.builtIn[key], labelEn: enOut }
                                                }
                                              }
                                            : prev
                                        );
                                      });
                                    }}
                                  />
                                </div>
                                {Array.isArray(row.subFields) &&
                                  row.subFields.map((sf, sIdx) => (
                                    <div
                                      key={`${key}_sub_${sIdx}`}
                                      className="mat-bilingual-label-row"
                                      style={{ background: "#F0F9FF", marginLeft: 16 }}
                                    >
                                      <span style={{ fontSize: "0.73rem", fontWeight: 600, color: "#0369A1" }}>
                                        ↳ Sub-Field #{sIdx + 1}
                                      </span>
                                      <input
                                        className="mat-input"
                                        style={{ padding: "5px 8px", fontSize: "0.8rem" }}
                                        value={sf.label || ""}
                                        onChange={(e) =>
                                          setBilingualLabelsDraft((prev) => {
                                            const nextSubs = row.subFields.map((x, i) =>
                                              i === sIdx ? { ...x, label: e.target.value } : x
                                            );
                                            return {
                                              ...prev,
                                              builtIn: {
                                                ...prev.builtIn,
                                                [key]: { ...row, subFields: nextSubs }
                                              }
                                            };
                                          })
                                        }
                                      />
                                      <input
                                        className="mat-input"
                                        style={{ padding: "5px 8px", fontSize: "0.8rem", borderColor: "#FCD34D" }}
                                        value={sf.labelGu || ""}
                                        placeholder="ગુજરાતી સબ-ફીલ્ડ..."
                                        onChange={(e) =>
                                          setBilingualLabelsDraft((prev) => {
                                            const nextSubs = row.subFields.map((x, i) =>
                                              i === sIdx ? { ...x, labelGu: e.target.value } : x
                                            );
                                            return {
                                              ...prev,
                                              builtIn: {
                                                ...prev.builtIn,
                                                [key]: { ...row, subFields: nextSubs }
                                              }
                                            };
                                          })
                                        }
                                      />
                                    </div>
                                  ))}
                              </React.Fragment>
                            );
                          })}

                          {(bilingualLabelsDraft.custom || []).length > 0 && (
                            <div style={{ fontWeight: 800, fontSize: "0.82rem", color: "#0D4B5E", marginTop: 10 }}>
                              Custom Fields ({bilingualLabelsDraft.custom.length})
                            </div>
                          )}
                          {(bilingualLabelsDraft.custom || []).map((cf, cIdx) => (
                            <React.Fragment key={cf.id}>
                              <div className="mat-bilingual-label-row">
                                <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "#0D4B5E" }}>
                                  ✨ {cf.labelEn || cf.id}
                                </span>
                                <input
                                  className="mat-input"
                                  style={{ padding: "6px 9px", fontSize: "0.82rem" }}
                                  value={cf.labelEn}
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    setBilingualLabelsDraft((prev) => ({
                                      ...prev,
                                      custom: prev.custom.map((item, i) =>
                                        i === cIdx ? { ...item, labelEn: nextVal } : item
                                      )
                                    }));
                                    scheduleAutoTranslate(`lbl_cf_${cf.id}`, nextVal, "enToGu", (guOut) => {
                                      setBilingualLabelsDraft((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              custom: prev.custom.map((item, i) =>
                                                i === cIdx ? { ...item, labelGu: guOut } : item
                                              )
                                            }
                                          : prev
                                      );
                                    });
                                  }}
                                />
                                <input
                                  className="mat-input"
                                  style={{ padding: "6px 9px", fontSize: "0.82rem", borderColor: "#FCD34D" }}
                                  value={cf.labelGu}
                                  placeholder="ગુજરાતી લેબલ..."
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    setBilingualLabelsDraft((prev) => ({
                                      ...prev,
                                      custom: prev.custom.map((item, i) =>
                                        i === cIdx ? { ...item, labelGu: nextVal } : item
                                      )
                                    }));
                                    scheduleAutoTranslate(`lbl_cf_${cf.id}`, nextVal, "guToEn", (enOut) => {
                                      setBilingualLabelsDraft((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              custom: prev.custom.map((item, i) =>
                                                i === cIdx ? { ...item, labelEn: enOut } : item
                                              )
                                            }
                                          : prev
                                      );
                                    });
                                  }}
                                />
                              </div>
                              {Array.isArray(cf.subFields) &&
                                cf.subFields.map((sf, sIdx) => (
                                  <div
                                    key={`${cf.id}_sub_${sIdx}`}
                                    className="mat-bilingual-label-row"
                                    style={{ background: "#F0F9FF", marginLeft: 16 }}
                                  >
                                    <span style={{ fontSize: "0.73rem", fontWeight: 600, color: "#0369A1" }}>
                                      ↳ Sub-Field #{sIdx + 1}
                                    </span>
                                    <input
                                      className="mat-input"
                                      style={{ padding: "5px 8px", fontSize: "0.8rem" }}
                                      value={sf.label || ""}
                                      onChange={(e) =>
                                        setBilingualLabelsDraft((prev) => ({
                                          ...prev,
                                          custom: prev.custom.map((item, i) =>
                                            i === cIdx
                                              ? {
                                                  ...item,
                                                  subFields: item.subFields.map((x, j) =>
                                                    j === sIdx ? { ...x, label: e.target.value } : x
                                                  )
                                                }
                                              : item
                                          )
                                        }))
                                      }
                                    />
                                    <input
                                      className="mat-input"
                                      style={{ padding: "5px 8px", fontSize: "0.8rem", borderColor: "#FCD34D" }}
                                      value={sf.labelGu || ""}
                                      placeholder="ગુજરાતી સબ-ફીલ્ડ..."
                                      onChange={(e) =>
                                        setBilingualLabelsDraft((prev) => ({
                                          ...prev,
                                          custom: prev.custom.map((item, i) =>
                                            i === cIdx
                                              ? {
                                                  ...item,
                                                  subFields: item.subFields.map((x, j) =>
                                                    j === sIdx ? { ...x, labelGu: e.target.value } : x
                                                  )
                                                }
                                              : item
                                          )
                                        }))
                                      }
                                    />
                                  </div>
                                ))}
                            </React.Fragment>
                          ))}

                          {(bilingualLabelsDraft.sections || []).length > 0 && (
                            <div style={{ fontWeight: 800, fontSize: "0.82rem", color: "#0D4B5E", marginTop: 10 }}>
                              Custom Sections ({bilingualLabelsDraft.sections.length})
                            </div>
                          )}
                          {(bilingualLabelsDraft.sections || []).map((sec, sIdx) => (
                            <div key={sec.id} className="mat-bilingual-label-row">
                              <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "#7C3AED" }}>
                                📂 Section
                              </span>
                              <input
                                className="mat-input"
                                style={{ padding: "6px 9px", fontSize: "0.82rem" }}
                                value={sec.titleEn}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setBilingualLabelsDraft((prev) => ({
                                    ...prev,
                                    sections: prev.sections.map((item, i) =>
                                      i === sIdx ? { ...item, titleEn: nextVal } : item
                                    )
                                  }));
                                  scheduleAutoTranslate(`lbl_sec_${sec.id}`, nextVal, "enToGu", (guOut) => {
                                    setBilingualLabelsDraft((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            sections: prev.sections.map((item, i) =>
                                              i === sIdx ? { ...item, titleGu: guOut } : item
                                            )
                                          }
                                        : prev
                                    );
                                  });
                                }}
                              />
                              <input
                                className="mat-input"
                                style={{ padding: "6px 9px", fontSize: "0.82rem", borderColor: "#FCD34D" }}
                                value={sec.titleGu}
                                placeholder="વિભાગનું ગુજરાતી નામ..."
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setBilingualLabelsDraft((prev) => ({
                                    ...prev,
                                    sections: prev.sections.map((item, i) =>
                                      i === sIdx ? { ...item, titleGu: nextVal } : item
                                    )
                                  }));
                                  scheduleAutoTranslate(`lbl_sec_${sec.id}`, nextVal, "guToEn", (enOut) => {
                                    setBilingualLabelsDraft((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            sections: prev.sections.map((item, i) =>
                                              i === sIdx ? { ...item, titleEn: enOut } : item
                                            )
                                          }
                                        : prev
                                    );
                                  });
                                }}
                              />
                            </div>
                          ))}
                        </div>

                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
                          <button
                            type="button"
                            className="mat-btn mat-btn-success"
                            disabled={saving}
                            onClick={handleSaveBilingualLabels}
                          >
                            💾 Save All EN &amp; ગુજરાતી Labels
                          </button>
                        </div>
                      </div>
                    ) : !reorderMode && formViewMode === "split" ? (
                      /* MODE B: UNIFIED FIELD-BY-FIELD BILINGUAL FORM (PRIMARY + TRANSLATED SIDE-BY-SIDE ON DESKTOP, PAIRED ON MOBILE) */
                      (() => {
                        const enT = MATRIMONY_TRANSLATIONS.en;
                        const guT = MATRIMONY_TRANSLATIONS.gu;
                        const isEnPrimary = bilingualPrimaryLang === "en";
                        const primaryLang = isEnPrimary ? "en" : "gu";
                        const setGuField = (k, v) =>
                          setForm((prev) => ({
                            ...prev,
                            guFields: { ...(prev.guFields || {}), [k]: v }
                          }));
                        const guVal = (k) => form.guFields?.[k] || "";
                        const stripStar = (str) => String(str || "").replace(/\s*\*+\s*$/g, "").trim();
                        const biLabel = (fieldKey, enFb, guFb) => {
                          const eL = stripStar(getBuiltInLabel(fieldKey, enFb, "en"));
                          const gL = stripStar(getBuiltInLabel(fieldKey, guFb, "gu"));
                          const isReq = isBuiltInRequired(fieldKey);
                          const text = isEnPrimary ? `${eL}  •  ${gL}` : `${gL}  •  ${eL}`;
                          return (
                            <>
                              <span>{text}</span>
                              {isReq && <span style={{ color: "#DC2626", fontWeight: 800 }}> *</span>}
                              {renderAdminMandatoryPill(fieldKey)}
                            </>
                          );
                        };

                        const handlePairedChange = (fieldKey, sideLang, val) => {
                          const isPrimaryInput = sideLang === primaryLang;
                          if (sideLang === "en") {
                            setForm((prev) => ({ ...prev, [fieldKey]: val }));
                          } else {
                            setGuField(fieldKey, val);
                          }

                          if (!autoTranslateEnabled) return;

                          // Primary input always auto-translates to secondary.
                          // Secondary input allows direct manual correction without overwriting primary (unless primary is blank).
                          const otherVal = sideLang === "en" ? guVal(fieldKey) : form[fieldKey] || "";
                          if (isPrimaryInput || !String(otherVal).trim()) {
                            const dir = sideLang === "en" ? "enToGu" : "guToEn";
                            scheduleAutoTranslate(`split_${fieldKey}`, val, dir, (translated) => {
                              if (sideLang === "en") {
                                setForm((prev) => ({
                                  ...prev,
                                  guFields: { ...(prev.guFields || {}), [fieldKey]: translated }
                                }));
                              } else {
                                setForm((prev) => ({ ...prev, [fieldKey]: translated }));
                              }
                            });
                          }
                        };

                        const renderPairedTextField = (
                          fieldKey,
                          enFb,
                          guFb,
                          enPh,
                          guPh,
                          opts = {}
                        ) => {
                          const { multiline = false, isNotes = false } = opts;
                          const isReq = isBuiltInRequired(fieldKey);
                          const eLabel = stripStar(isNotes ? enFb : getBuiltInLabel(fieldKey, enFb, "en"));
                          const gLabel = stripStar(isNotes ? guFb : getBuiltInLabel(fieldKey, guFb, "gu"));
                          const isBusy = Boolean(translatingFields[`split_${fieldKey}`]);

                          const firstSide = isEnPrimary ? "en" : "gu";
                          const secondSide = isEnPrimary ? "gu" : "en";

                          const renderSideBox = (side, isPrimaryBox) => {
                            const val = side === "en" ? form[fieldKey] || "" : guVal(fieldKey);
                            const ph = side === "en" ? enPh : guPh;
                            const tagText =
                              side === "en"
                                ? isPrimaryBox
                                  ? "🇬🇧 English (Primary)"
                                  : "🇬🇧 English (Auto — edit to correct)"
                                : isPrimaryBox
                                ? "🇮🇳 ગુજરાતી (મુખ્ય ભાષા)"
                                : "🇮🇳 ગુજરાતી (ઓટો — સુધારી શકાય)";
                            const triggerManualTranslate = () => {
                              const srcSide = side === "en" ? "gu" : "en";
                              const srcVal = srcSide === "en" ? form[fieldKey] || "" : guVal(fieldKey);
                              if (!String(srcVal).trim()) return;
                              const dir = srcSide === "en" ? "enToGu" : "guToEn";
                              scheduleAutoTranslate(`split_${fieldKey}`, srcVal, dir, (translated) => {
                                if (srcSide === "en") {
                                  setForm((prev) => ({
                                    ...prev,
                                    guFields: { ...(prev.guFields || {}), [fieldKey]: translated }
                                  }));
                                } else {
                                  setForm((prev) => ({ ...prev, [fieldKey]: translated }));
                                }
                              });
                            };
                            const handleBlurEnsureTranslate = () => {
                              if (!isPrimaryBox || !autoTranslateEnabled) return;
                              const curPrimary = side === "en" ? form[fieldKey] || "" : guVal(fieldKey);
                              const curOther = side === "en" ? guVal(fieldKey) : form[fieldKey] || "";
                              if (String(curPrimary).trim() && !String(curOther).trim()) {
                                const dir = side === "en" ? "enToGu" : "guToEn";
                                scheduleAutoTranslate(`split_${fieldKey}`, curPrimary, dir, (translated) => {
                                  if (side === "en") {
                                    setForm((prev) => ({
                                      ...prev,
                                      guFields: { ...(prev.guFields || {}), [fieldKey]: translated }
                                    }));
                                  } else {
                                    setForm((prev) => ({ ...prev, [fieldKey]: translated }));
                                  }
                                });
                              }
                            };
                            return (
                              <div className={`mat-bf-lang-box ${isPrimaryBox ? "primary" : "secondary"}`}>
                                <div className={`mat-bf-lang-tag ${isPrimaryBox ? "primary" : "secondary"}`}>
                                  <span>{tagText}</span>
                                  {!isPrimaryBox && (
                                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                      {isBusy ? (
                                        <span>⏳</span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={triggerManualTranslate}
                                          title="Translate now"
                                          style={{
                                            border: "1px solid #F59E0B",
                                            background: "#FEF3C7",
                                            color: "#92400E",
                                            borderRadius: 6,
                                            padding: "1px 6px",
                                            fontSize: "0.68rem",
                                            fontWeight: 700,
                                            cursor: "pointer"
                                          }}
                                        >
                                          🌐 Translate
                                        </button>
                                      )}
                                    </span>
                                  )}
                                </div>
                                {multiline ? (
                                  <textarea
                                    rows={2}
                                    className="mat-textarea"
                                    value={val}
                                    onChange={(e) => handlePairedChange(fieldKey, side, e.target.value)}
                                    onBlur={handleBlurEnsureTranslate}
                                    placeholder={ph}
                                  />
                                ) : (
                                  <input
                                    className="mat-input"
                                    required={isReq && side === "en"}
                                    value={val}
                                    onChange={(e) => handlePairedChange(fieldKey, side, e.target.value)}
                                    onBlur={handleBlurEnsureTranslate}
                                    placeholder={ph}
                                  />
                                )}
                              </div>
                            );
                          };

                          if (!canShowFieldInBilingualForm(fieldKey)) return null;
                          return (
                            <div
                              className={`mat-bf-pair-card${validationErrors?.[fieldKey] ? " mat-field-invalid" : ""}`}
                              key={fieldKey}
                              data-field-key={fieldKey}
                              style={getAdminHiddenStyle(fieldKey)}
                            >
                              <div className="mat-bf-pair-head">
                                <span>
                                  {isEnPrimary ? `${eLabel}  •  ${gLabel}` : `${gLabel}  •  ${eLabel}`}
                                  {isReq && <span style={{ color: "#DC2626", fontWeight: 800 }}> *</span>}
                                  {renderAdminMandatoryPill(fieldKey)}
                                </span>
                              </div>
                              <div className="mat-bf-pair-inputs">
                                {renderSideBox(firstSide, true)}
                                {renderSideBox(secondSide, false)}
                              </div>
                            </div>
                          );
                        };

                        const isAnyTranslating = Object.keys(translatingFields).some((k) =>
                          k.startsWith("split_")
                        );

                        return (
                          <div style={{ marginBottom: 16 }}>
                            {/* Primary Language + Auto-Translate Control Bar */}
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                flexWrap: "wrap",
                                gap: 10,
                                padding: "10px 12px",
                                marginBottom: 14,
                                borderRadius: 10,
                                background: "#F0F9FF",
                                border: "1.5px solid #7DD3FC"
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "#0C4A6E" }}>
                                  🌐 Primary Language:
                                </span>
                                <div
                                  role="group"
                                  aria-label="Primary Typing Language"
                                  style={{
                                    display: "inline-flex",
                                    border: "1px solid #0284C7",
                                    borderRadius: 8,
                                    overflow: "hidden",
                                    background: "#FFFFFF"
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBilingualPrimaryLang("en");
                                      handleSetLang("en");
                                    }}
                                    style={{
                                      border: "none",
                                      padding: "4px 10px",
                                      fontSize: "0.76rem",
                                      fontWeight: 700,
                                      cursor: "pointer",
                                      background: isEnPrimary ? "#0369A1" : "transparent",
                                      color: isEnPrimary ? "#FFFFFF" : "#0369A1"
                                    }}
                                  >
                                    English → ગુજરાતી
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBilingualPrimaryLang("gu");
                                      handleSetLang("gu");
                                    }}
                                    style={{
                                      border: "none",
                                      borderLeft: "1px solid #0284C7",
                                      padding: "4px 10px",
                                      fontSize: "0.76rem",
                                      fontWeight: 700,
                                      cursor: "pointer",
                                      background: !isEnPrimary ? "#D97706" : "transparent",
                                      color: !isEnPrimary ? "#FFFFFF" : "#B45309"
                                    }}
                                  >
                                    ગુજરાતી → English
                                  </button>
                                </div>
                              </div>

                              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                <button
                                  type="button"
                                  className={`mat-btn mat-btn-sm ${autoTranslateEnabled ? "mat-btn-success" : "mat-btn-outline"}`}
                                  style={{ padding: "4px 10px", fontSize: "0.74rem" }}
                                  onClick={() => setAutoTranslateEnabled((p) => !p)}
                                >
                                  {autoTranslateEnabled ? "⚡ Auto-Translate: ON" : "⏸️ Auto-Translate: OFF"}
                                </button>
                                {isAnyTranslating && (
                                  <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "#0369A1" }}>
                                    ⏳ Translating...
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* DYNAMIC MIRRORED SECTIONS (Synced 1:1 with Edit / Reorder Fields) */}
                            {(() => {
                              const fullNameNode = (() => {
                                if (!canShowFieldInBilingualForm("fullName")) return null;
                                const surnameLabelsMap = getMasterOptionLabels("surnames");
                                const lookupSurGu = (rawSur, customSurGu = "") => {
                                  const rawStr = String(rawSur || "").trim();
                                  const clean = rawStr.replace(/^OT-/i, "").trim();
                                  if (!clean) return "";
                                  if (/^OT-/i.test(rawStr)) {
                                    const guCustom = String(customSurGu || form.guFields?.surname || "").replace(/^OT-/i, "").trim();
                                    if (guCustom) return guCustom;
                                  }
                                  return (
                                    surnameLabelsMap?.[clean] ||
                                    surnameLabelsMap?.[clean.toUpperCase()] ||
                                    clean
                                  );
                                };
                                const rebuildCombinedNames = (
                                  nextFirstEn,
                                  nextMidEn,
                                  nextGfEn,
                                  nextSur,
                                  nextFirstGu,
                                  nextMidGu,
                                  nextGfGu
                                ) => {
                                  const cleanSurEn = String(nextSur || "").replace(/^OT-/i, "").trim();
                                  const cleanSurGu = lookupSurGu(nextSur);
                                  const combinedEn = [nextFirstEn, nextMidEn, cleanSurEn]
                                    .map((s) => String(s || "").trim())
                                    .filter(Boolean)
                                    .join(" ");
                                  const combinedGu = [nextFirstGu, nextMidGu, cleanSurGu]
                                    .map((s) => String(s || "").trim())
                                    .filter(Boolean)
                                    .join(" ");
                                  const fatherEn = [nextMidEn, nextGfEn, cleanSurEn]
                                    .map((s) => String(s || "").trim())
                                    .filter(Boolean)
                                    .join(" ");
                                  const fatherGu = [nextMidGu, nextGfGu, cleanSurGu]
                                    .map((s) => String(s || "").trim())
                                    .filter(Boolean)
                                    .join(" ");
                                  return { combinedEn, combinedGu, fatherEn, fatherGu };
                                };

                                const applyNamePartsState = (prev, overrides = {}) => {
                                  const nextFirstEn = overrides.firstNameEn !== undefined ? overrides.firstNameEn : prev.firstName || "";
                                  const nextMidEn = overrides.middleNameEn !== undefined ? overrides.middleNameEn : prev.middleName || "";
                                  const nextGfEn = overrides.grandfatherNameEn !== undefined ? overrides.grandfatherNameEn : prev.grandfatherName || "";
                                  const nextSur = overrides.surname !== undefined ? overrides.surname : prev.surname || "";
                                  const nextFirstGu = overrides.firstNameGu !== undefined ? overrides.firstNameGu : prev.guFields?.firstName || "";
                                  const nextMidGu = overrides.middleNameGu !== undefined ? overrides.middleNameGu : prev.guFields?.middleName || "";
                                  const nextGfGu = overrides.grandfatherNameGu !== undefined ? overrides.grandfatherNameGu : prev.guFields?.grandfatherName || "";

                                  const { combinedEn, combinedGu, fatherEn, fatherGu } = rebuildCombinedNames(
                                    nextFirstEn,
                                    nextMidEn,
                                    nextGfEn,
                                    nextSur,
                                    nextFirstGu,
                                    nextMidGu,
                                    nextGfGu
                                  );
                                  const nextFatherDetails = {
                                    ...EMPTY_FAMILY_PERSON,
                                    ...(prev.fatherDetails || {}),
                                    firstName: nextMidEn,
                                    firstNameGu: nextMidGu,
                                    grandfatherName: nextGfEn,
                                    grandfatherNameGu: nextGfGu,
                                    name: fatherEn,
                                    nameGu: fatherGu
                                  };
                                  const prevM = { ...EMPTY_FAMILY_PERSON, ...(prev.motherDetails || {}) };
                                  const nextMotherFirstEn =
                                    overrides.motherFirstNameEn !== undefined
                                      ? overrides.motherFirstNameEn
                                      : prev.motherFirstName ?? prevM.firstName ?? "";
                                  const nextMotherFirstGu =
                                    overrides.motherFirstNameGu !== undefined
                                      ? overrides.motherFirstNameGu
                                      : prev.guFields?.motherFirstName ?? prevM.firstNameGu ?? "";
                                  const hasMotherFirst = Boolean(nextMotherFirstEn || nextMotherFirstGu);
                                  const cleanSurEn = String(nextSur || "").replace(/^OT-/i, "").trim();
                                  const cleanSurGu = lookupSurGu(nextSur);
                                  const nextMotherDetails = {
                                    ...prevM,
                                    firstName: nextMotherFirstEn,
                                    firstNameGu: nextMotherFirstGu,
                                    name: hasMotherFirst
                                      ? [nextMotherFirstEn, nextMidEn, cleanSurEn].map((s) => String(s || "").trim()).filter(Boolean).join(" ")
                                      : "",
                                    nameGu: hasMotherFirst
                                      ? [nextMotherFirstGu, nextMidGu, cleanSurGu].map((s) => String(s || "").trim()).filter(Boolean).join(" ")
                                      : ""
                                  };
                                  return {
                                    ...prev,
                                    firstName: nextFirstEn,
                                    middleName: nextMidEn,
                                    grandfatherName: nextGfEn,
                                    motherFirstName: nextMotherFirstEn,
                                    surname: nextSur,
                                    fullName: combinedEn,
                                    fatherDetails: nextFatherDetails,
                                    fatherName: formatFamilyPersonSummary(nextFatherDetails, "en"),
                                    motherDetails: nextMotherDetails,
                                    motherName: formatFamilyPersonSummary(nextMotherDetails, "en"),
                                    guFields: {
                                      ...(prev.guFields || {}),
                                      firstName: nextFirstGu,
                                      middleName: nextMidGu,
                                      grandfatherName: nextGfGu,
                                      motherFirstName: nextMotherFirstGu,
                                      fullName: combinedGu,
                                      fatherName: formatFamilyPersonSummary(nextFatherDetails, "gu"),
                                      motherName: formatFamilyPersonSummary(nextMotherDetails, "gu")
                                    }
                                  };
                                };

                                const handleNamePartChange = (partKey, sideLang, rawInputVal) => {
                                  const val = String(rawInputVal || "").replace(/\s+/g, "");
                                  const isPrimaryInput = sideLang === primaryLang;
                                  const overrideKey = `${partKey}${sideLang === "en" ? "En" : "Gu"}`;
                                  setForm((prev) => applyNamePartsState(prev, { [overrideKey]: val }));

                                  if (!autoTranslateEnabled) return;
                                  const otherVal = sideLang === "en" ? guVal(partKey) : form[partKey] || "";
                                  if (isPrimaryInput || !String(otherVal).trim()) {
                                    const dir = sideLang === "en" ? "enToGu" : "guToEn";
                                    const targetOverrideKey = `${partKey}${sideLang === "en" ? "Gu" : "En"}`;
                                    scheduleAutoTranslate(`split_${partKey}`, val, dir, (translated) => {
                                      const cleanTranslated = String(translated || "").replace(/\s+/g, "");
                                      setForm((prev) => applyNamePartsState(prev, { [targetOverrideKey]: cleanTranslated }));
                                    });
                                  }
                                };

                                const handleStructuredSurnameChange = (nextSur) => {
                                  handleMasterFieldSelect("surname", "surnames", nextSur);
                                  setForm((prev) => applyNamePartsState(prev, { surname: nextSur }));
                                };

                                const firstSide = isEnPrimary ? "en" : "gu";
                                const secondSide = isEnPrimary ? "gu" : "en";
                                const isNameInvalid = Boolean(validationErrors?.fullName || validationErrors?.surname);

                                const renderNameCol = (partKey, colNum, enTitle, guTitle, enPh, guPh) => {
                                  const isBusy = Boolean(translatingFields[`split_${partKey}`]);
                                  const triggerPartTranslate = () => {
                                    const srcVal = firstSide === "en" ? form[partKey] || "" : guVal(partKey);
                                    if (!String(srcVal).trim()) return;
                                    const dir = firstSide === "en" ? "enToGu" : "guToEn";
                                    const targetOverrideKey = `${partKey}${firstSide === "en" ? "Gu" : "En"}`;
                                    scheduleAutoTranslate(`split_${partKey}`, srcVal, dir, (translated) => {
                                      setForm((prev) => applyNamePartsState(prev, { [targetOverrideKey]: translated }));
                                    });
                                  };
                                  const primaryVal = firstSide === "en" ? form[partKey] || "" : guVal(partKey);
                                  const secondaryVal = secondSide === "en" ? form[partKey] || "" : guVal(partKey);

                                  return (
                                    <div
                                      style={{
                                        background: "#F8FAFC",
                                        border: "1px solid #CBD5E1",
                                        borderRadius: 10,
                                        padding: "8px 10px",
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 6
                                      }}
                                    >
                                      <div style={{ fontWeight: 700, fontSize: "0.78rem", color: "#0D4B5E" }}>
                                        {colNum}. {isEnPrimary ? `${enTitle} • ${guTitle}` : `${guTitle} • ${enTitle}`}
                                        {partKey === "firstName" && isBuiltInRequired("fullName") && (
                                          <span style={{ color: "#DC2626", fontWeight: 800 }}> *</span>
                                        )}
                                      </div>
                                      <input
                                        className="mat-input"
                                        style={{ padding: "7px 9px", fontSize: "0.84rem", borderColor: "#7DD3FC", background: "#FFFFFF" }}
                                        value={primaryVal}
                                        onKeyDown={(e) => {
                                          if (e.key === " ") e.preventDefault();
                                        }}
                                        onChange={(e) => handleNamePartChange(partKey, firstSide, e.target.value)}
                                        onBlur={() => {
                                          if (autoTranslateEnabled && String(primaryVal).trim() && !String(secondaryVal).trim()) {
                                            triggerPartTranslate();
                                          }
                                        }}
                                        placeholder={firstSide === "en" ? enPh : guPh}
                                      />
                                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                        <input
                                          className="mat-input"
                                          style={{ flex: 1, padding: "6px 8px", fontSize: "0.8rem", borderColor: "#FDE68A", background: "#FFFDF5" }}
                                          value={secondaryVal}
                                          onKeyDown={(e) => {
                                            if (e.key === " ") e.preventDefault();
                                          }}
                                          onChange={(e) => handleNamePartChange(partKey, secondSide, e.target.value)}
                                          placeholder={secondSide === "en" ? `${enPh} (Auto)` : `${guPh} (ઓટો)`}
                                        />
                                        <button
                                          type="button"
                                          onClick={triggerPartTranslate}
                                          title="Translate now"
                                          style={{
                                            border: "1px solid #F59E0B",
                                            background: "#FEF3C7",
                                            color: "#92400E",
                                            borderRadius: 6,
                                            padding: "5px 7px",
                                            fontSize: "0.72rem",
                                            fontWeight: 700,
                                            cursor: "pointer"
                                          }}
                                        >
                                          {isBusy ? "⏳" : "🌐"}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                };

                                return (
                                  <div
                                    className={`mat-bf-pair-card${isNameInvalid ? " mat-field-invalid" : ""}`}
                                    data-field-key="fullName"
                                    style={getAdminHiddenStyle("fullName")}
                                  >
                                    <div className="mat-bf-pair-head">
                                      <span>
                                        {isEnPrimary
                                          ? `${stripStar(getBuiltInLabel("fullName", enT.lblFullName, "en"))}  •  ${stripStar(getBuiltInLabel("fullName", guT.lblFullName, "gu"))}`
                                          : `${stripStar(getBuiltInLabel("fullName", guT.lblFullName, "gu"))}  •  ${stripStar(getBuiltInLabel("fullName", enT.lblFullName, "en"))}`}
                                        {isBuiltInRequired("fullName") && <span style={{ color: "#DC2626", fontWeight: 800 }}> *</span>}
                                        {renderAdminMandatoryPill("fullName")}
                                      </span>
                                    </div>
                                    <div
                                      style={{
                                        display: "grid",
                                        gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))",
                                        gap: 10
                                      }}
                                    >
                                      {renderNameCol("firstName", 1, "Name", "નામ", "e.g. Chandani", "દા.ત. ચાંદની")}
                                      {renderNameCol("middleName", 2, "Father Name", "પિતાનું નામ", "e.g. Rameshbhai", "દા.ત. રમેશભાઈ")}
                                      {renderNameCol("grandfatherName", 3, "Grandfather Name", "દાદાનું નામ", "e.g. Muljibhai", "દા.ત. મુળજીભાઈ")}
                                      {canShowFieldInBilingualForm("surname") && (
                                        <div
                                          data-field-key="surname"
                                          style={{
                                            background: "#F8FAFC",
                                            border: validationErrors?.surname ? "2.5px solid #991B1B" : "1px solid #CBD5E1",
                                            borderRadius: 10,
                                            padding: "8px 10px",
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: 6,
                                            ...(getAdminHiddenStyle("surname") || {})
                                          }}
                                        >
                                          <div style={{ fontWeight: 700, fontSize: "0.78rem", color: "#0D4B5E" }}>
                                            4. {biLabel("surname", enT.lblSurname, guT.lblSurname)}
                                          </div>
                                          <MasterSelectInput
                                            required={isBuiltInRequired("surname")}
                                            hasError={Boolean(validationErrors?.surname)}
                                            value={form.surname}
                                            onChange={handleStructuredSurnameChange}
                                            noSpaces={true}
                                            guValue={guVal("surname")}
                                            onGuChange={(v) => {
                                              setGuField("surname", v);
                                              setForm((prev) => applyNamePartsState({ ...prev, guFields: { ...(prev.guFields || {}), surname: v } }, {}));
                                            }}
                                            autoTranslateEnabled={autoTranslateEnabled}
                                            options={activeMasterData.surnames}
                                            placeholder={isEnPrimary ? enT.surname : guT.surname}
                                            allowOther={isMasterAllowOther("surnames", "surname")}
                                            lang={primaryLang}
                                            optionLabels={surnameLabelsMap}
                                            bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                          />
                                          {form.surname && (
                                            <div style={{ fontSize: "0.72rem", color: "#0F766E", fontWeight: 700 }}>
                                              🇮🇳 {lookupSurGu(form.surname)}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                      {renderNameCol("motherFirstName", 5, "Mother Name", "માતાનું નામ", "e.g. Gitaben", "દા.ત. ગીતાબેન")}
                                    </div>
                                    {(form.fullName || form.guFields?.fullName) && (
                                      <div
                                        style={{
                                          marginTop: 8,
                                          padding: "6px 10px",
                                          background: "#F0FDF4",
                                          border: "1px solid #BBF7D0",
                                          borderRadius: 8,
                                          fontSize: "0.8rem",
                                          color: "#166534",
                                          fontWeight: 700
                                        }}
                                      >
                                        ✓ {isEnPrimary ? "Combined Full Name" : "પૂરું નામ"}:{" "}
                                        <span>{form.fullName || "-"}</span>
                                        {form.guFields?.fullName ? `  •  ${form.guFields.fullName}` : ""}
                                      </div>
                                    )}
                                    {(() => {
                                      const liveDup = findDuplicateProfileByNameCombo(
                                        store.profiles || [],
                                        form,
                                        editingProfileId || ""
                                      );
                                      if (!liveDup) return null;
                                      return (
                                        <div
                                          style={{
                                            marginTop: 8,
                                            padding: "8px 11px",
                                            background: "#FEF2F2",
                                            border: "2px solid #DC2626",
                                            borderRadius: 8,
                                            fontSize: "0.8rem",
                                            color: "#991B1B",
                                            fontWeight: 800
                                          }}
                                        >
                                          ⚠️{" "}
                                          {isEnPrimary
                                            ? `This Name + Father Name + Surname already exists in the database under Profile ID ${liveDup.profileId}. Duplicate entry is not allowed.`
                                            : `આ નામ + પિતાનું નામ + અટક પહેલાથી જ પ્રોફાઇલ નંબર ${liveDup.profileId} થી ડેટાબેઝમાં નોંધાયેલ છે. ડુપ્લિકેટ એન્ટ્રી કરી શકાશે નહીં.`}
                                        </div>
                                      );
                                    })()}
                                  </div>
                                );
                              })();

                              const bilingualFieldNodes = {
                                fullName: fullNameNode,
                                surname: canShowFieldInBilingualForm("surname") ? (
                                  <div className={`mat-field${validationErrors?.surname ? " mat-field-invalid" : ""}`} data-field-key="surname" style={getAdminHiddenStyle("surname")}>
                                    <label className="mat-label">{biLabel("surname", enT.lblSurname, guT.lblSurname)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("surname")}
                                      hasError={Boolean(validationErrors?.surname)}
                                      value={form.surname}
                                      onChange={(val) => handleMasterFieldSelect("surname", "surnames", val)}
                                      noSpaces={true}
                                      guValue={guVal("surname")}
                                      onGuChange={(v) => setGuField("surname", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.surnames}
                                      placeholder={isEnPrimary ? enT.surname : guT.surname}
                                      allowOther={isMasterAllowOther("surnames", "surname")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("surnames")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                gender: canShowFieldInBilingualForm("gender") ? (
                                  <div className={`mat-field${validationErrors?.gender ? " mat-field-invalid" : ""}`} data-field-key="gender" style={getAdminHiddenStyle("gender")}>
                                    <label className="mat-label">{biLabel("gender", enT.lblGender, guT.lblGender)}</label>
                                    <select
                                      className="mat-select"
                                      value={form.gender}
                                      onChange={(e) => setForm({ ...form, gender: e.target.value })}
                                    >
                                      <option value="Male">{enT.genderMale} / {guT.genderMale}</option>
                                      <option value="Female">{enT.genderFemale} / {guT.genderFemale}</option>
                                    </select>
                                  </div>
                                ) : null,
                                dob: canShowFieldInBilingualForm("dob") ? (
                                  <div className={`mat-field${validationErrors?.dob ? " mat-field-invalid" : ""}`} data-field-key="dob" style={getAdminHiddenStyle("dob")}>
                                    <label className="mat-label">
                                      {biLabel("dob", enT.lblDob, guT.lblDob)}{" "}
                                      {form.dob && calculateAge(form.dob) !== null && (
                                        <span style={{ color: "#0D4B5E" }}>({calculateAge(form.dob)} {isEnPrimary ? enT.yrs : guT.yrs})</span>
                                      )}
                                    </label>
                                    <input
                                      type="date"
                                      className="mat-input"
                                      required={isBuiltInRequired("dob")}
                                      value={form.dob}
                                      onChange={(e) => setForm({ ...form, dob: e.target.value })}
                                    />
                                  </div>
                                ) : null,
                                height: canShowFieldInBilingualForm("height") ? (
                                  <div className={`mat-field${validationErrors?.height ? " mat-field-invalid" : ""}`} data-field-key="height" style={getAdminHiddenStyle("height")}>
                                    <label className="mat-label">{biLabel("height", enT.lblHeight, guT.lblHeight)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("height")}
                                      hasError={Boolean(validationErrors?.height)}
                                      value={form.height}
                                      onChange={(val) => setForm({ ...form, height: val })}
                                      guValue={guVal("height")}
                                      onGuChange={(v) => setGuField("height", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.heights}
                                      placeholder={isEnPrimary ? enT.height : guT.height}
                                      allowOther={isMasterAllowOther("heights", "height")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("heights")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                maritalStatus: canShowFieldInBilingualForm("maritalStatus") ? (
                                  <div className={`mat-field${validationErrors?.maritalStatus ? " mat-field-invalid" : ""}`} data-field-key="maritalStatus" style={getAdminHiddenStyle("maritalStatus")}>
                                    <label className="mat-label">{biLabel("maritalStatus", enT.lblMarital, guT.lblMarital)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("maritalStatus")}
                                      hasError={Boolean(validationErrors?.maritalStatus)}
                                      value={form.maritalStatus}
                                      onChange={(val) => setForm({ ...form, maritalStatus: val })}
                                      guValue={guVal("maritalStatus")}
                                      onGuChange={(v) => setGuField("maritalStatus", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.maritalStatuses}
                                      placeholder={isEnPrimary ? enT.maritalStatus : guT.maritalStatus}
                                      allowOther={isMasterAllowOther("maritalStatuses", "maritalStatus")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("maritalStatuses")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                diet: canShowFieldInBilingualForm("diet") ? (
                                  <div className={`mat-field${validationErrors?.diet ? " mat-field-invalid" : ""}`} data-field-key="diet" style={getAdminHiddenStyle("diet")}>
                                    <label className="mat-label">{biLabel("diet", enT.lblDiet, guT.lblDiet)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("diet")}
                                      hasError={Boolean(validationErrors?.diet)}
                                      value={form.diet}
                                      onChange={(val) => setForm({ ...form, diet: val })}
                                      guValue={guVal("diet")}
                                      onGuChange={(v) => setGuField("diet", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.diets}
                                      placeholder={isEnPrimary ? enT.lblDiet : guT.lblDiet}
                                      allowOther={isMasterAllowOther("diets", "diet")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("diets")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                photo: canShowFieldInBilingualForm("photo") ? (
                                  <div className={`mat-field${validationErrors?.photo ? " mat-field-invalid" : ""}`} data-field-key="photo" style={getAdminHiddenStyle("photo")}>
                                    <label className="mat-label">{biLabel("photo", enT.lblPhoto, guT.lblPhoto)}</label>
                                    <input type="file" accept="image/*" className="mat-input" onChange={handlePhotoUpload} />
                                    {form.photo && (
                                      <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
                                        <img src={form.photo} alt="Preview" className="mat-thumb" />
                                        <button
                                          type="button"
                                          className="mat-btn mat-btn-outline mat-btn-sm"
                                          onClick={() => setForm({ ...form, photo: "" })}
                                        >
                                          {isEnPrimary ? enT.removePhoto : guT.removePhoto}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ) : null,
                                city: canShowFieldInBilingualForm("city") ? (
                                  <div className={`mat-field${validationErrors?.city ? " mat-field-invalid" : ""}`} data-field-key="city" style={getAdminHiddenStyle("city")}>
                                    <label className="mat-label">{biLabel("city", enT.lblCity, guT.lblCity)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("city")}
                                      hasError={Boolean(validationErrors?.city)}
                                      value={form.city}
                                      onChange={(val) => handleMasterFieldSelect("city", "cities", val)}
                                      guValue={guVal("city")}
                                      onGuChange={(v) => setGuField("city", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.cities}
                                      placeholder={isEnPrimary ? enT.city : guT.city}
                                      allowOther={isMasterAllowOther("cities", "city")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("cities")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                nativeVillage: canShowFieldInBilingualForm("nativeVillage") ? (
                                  <div className={`mat-field${validationErrors?.nativeVillage ? " mat-field-invalid" : ""}`} data-field-key="nativeVillage" style={getAdminHiddenStyle("nativeVillage")}>
                                    <label className="mat-label">{biLabel("nativeVillage", enT.lblNativeVillage, guT.lblNativeVillage)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("nativeVillage")}
                                      hasError={Boolean(validationErrors?.nativeVillage)}
                                      value={form.nativeVillage}
                                      onChange={(val) => handleMasterFieldSelect("nativeVillage", "nativeVillages", val)}
                                      guValue={guVal("nativeVillage")}
                                      onGuChange={(v) => setGuField("nativeVillage", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.nativeVillages}
                                      placeholder={isEnPrimary ? enT.nativeVillage : guT.nativeVillage}
                                      allowOther={isMasterAllowOther("nativeVillages", "nativeVillage")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("nativeVillages")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                mosalSurname: canShowFieldInBilingualForm("mosalSurname") ? (
                                  <div className={`mat-field${validationErrors?.mosalSurname ? " mat-field-invalid" : ""}`} data-field-key="mosalSurname" style={getAdminHiddenStyle("mosalSurname")}>
                                    <label className="mat-label">{biLabel("mosalSurname", enT.lblMosalSurname, guT.lblMosalSurname)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("mosalSurname")}
                                      hasError={Boolean(validationErrors?.mosalSurname)}
                                      value={form.mosalSurname}
                                      onChange={(val) => handleMosalPartChange("mosalSurname", val)}
                                      guValue={guVal("mosalSurname")}
                                      onGuChange={(v) => setGuField("mosalSurname", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.surnames}
                                      placeholder={isEnPrimary ? enT.mosalSurname : guT.mosalSurname}
                                      allowOther={isMasterAllowOther("surnames", "mosalSurname")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("surnames")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                mosalVillage: canShowFieldInBilingualForm("mosalVillage") ? (
                                  <div className={`mat-field${validationErrors?.mosalVillage ? " mat-field-invalid" : ""}`} data-field-key="mosalVillage" style={getAdminHiddenStyle("mosalVillage")}>
                                    <label className="mat-label">{biLabel("mosalVillage", enT.lblMosalVillage, guT.lblMosalVillage)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("mosalVillage")}
                                      hasError={Boolean(validationErrors?.mosalVillage)}
                                      value={form.mosalVillage}
                                      onChange={(val) => handleMosalPartChange("mosalVillage", val)}
                                      guValue={guVal("mosalVillage")}
                                      onGuChange={(v) => setGuField("mosalVillage", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.nativeVillages}
                                      placeholder={isEnPrimary ? enT.mosalVillage : guT.mosalVillage}
                                      allowOther={isMasterAllowOther("nativeVillages", "mosalVillage")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("nativeVillages")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                gotra: canShowFieldInBilingualForm("gotra") ? (
                                  <div className={`mat-field${validationErrors?.gotra ? " mat-field-invalid" : ""}`} data-field-key="gotra" style={getAdminHiddenStyle("gotra")}>
                                    <label className="mat-label">{biLabel("gotra", enT.lblGotra, guT.lblGotra)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("gotra")}
                                      hasError={Boolean(validationErrors?.gotra)}
                                      value={form.gotra}
                                      onChange={(val) => handleMasterFieldSelect("gotra", "gotras", val)}
                                      guValue={guVal("gotra")}
                                      onGuChange={(v) => setGuField("gotra", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.gotras}
                                      placeholder={isEnPrimary ? enT.lblGotra : guT.lblGotra}
                                      allowOther={isMasterAllowOther("gotras", "gotra")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("gotras")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                currentAddress: renderPairedTextField("currentAddress", enT.lblCurrentAddress, guT.lblCurrentAddress, enT.phCurrentAddress, guT.phCurrentAddress, { multiline: true }),
                                isNri: canShowFieldInBilingualForm("isNri") ? (
                                  <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.84rem", fontWeight: 600, ...(getAdminHiddenStyle("isNri") || {}) }}>
                                    <input
                                      type="checkbox"
                                      checked={Boolean(form.isNri)}
                                      onChange={(e) => setForm({ ...form, isNri: e.target.checked })}
                                    />
                                    🌍 {biLabel("isNri", enT.lblNri, guT.lblNri)}
                                  </label>
                                ) : null,
                                education: canShowFieldInBilingualForm("education") ? (
                                  <div className={`mat-field${validationErrors?.education ? " mat-field-invalid" : ""}`} data-field-key="education" style={getAdminHiddenStyle("education")}>
                                    <label className="mat-label">{biLabel("education", enT.lblEducation, guT.lblEducation)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("education")}
                                      hasError={Boolean(validationErrors?.education)}
                                      value={form.education}
                                      onChange={(val) => handleMasterFieldSelect("education", "educations", val)}
                                      guValue={guVal("education")}
                                      onGuChange={(v) => setGuField("education", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.educations}
                                      placeholder={isEnPrimary ? enT.education : guT.education}
                                      allowOther={isMasterAllowOther("educations", "education")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("educations")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                occupation: canShowFieldInBilingualForm("occupation") ? (
                                  <div className={`mat-field${validationErrors?.occupation ? " mat-field-invalid" : ""}`} data-field-key="occupation" style={getAdminHiddenStyle("occupation")}>
                                    <label className="mat-label">{biLabel("occupation", enT.lblOccupation, guT.lblOccupation)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("occupation")}
                                      hasError={Boolean(validationErrors?.occupation)}
                                      value={form.occupation}
                                      onChange={(val) => handleMasterFieldSelect("occupation", "occupations", val)}
                                      guValue={guVal("occupation")}
                                      onGuChange={(v) => setGuField("occupation", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.occupations}
                                      placeholder={isEnPrimary ? enT.occupation : guT.occupation}
                                      allowOther={isMasterAllowOther("occupations", "occupation")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("occupations")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                income: canShowFieldInBilingualForm("income") ? (
                                  <div className={`mat-field${validationErrors?.income ? " mat-field-invalid" : ""}`} data-field-key="income" style={getAdminHiddenStyle("income")}>
                                    <label className="mat-label">{biLabel("income", enT.lblIncome, guT.lblIncome)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("income")}
                                      hasError={Boolean(validationErrors?.income)}
                                      value={form.income}
                                      onChange={(val) => setForm({ ...form, income: val })}
                                      guValue={guVal("income")}
                                      onGuChange={(v) => setGuField("income", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.incomes}
                                      placeholder={isEnPrimary ? enT.lblIncome : guT.lblIncome}
                                      allowOther={isMasterAllowOther("incomes", "income")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("incomes")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                company: renderPairedTextField("company", enT.lblCompany, guT.lblCompany, enT.phCompany, guT.phCompany),
                                fatherName: renderFamilyPersonCard("father", { bilingual: true, primaryL: primaryLang }),
                                motherName: renderFamilyPersonCard("mother", { bilingual: true, primaryL: primaryLang }),
                                siblings: renderSiblingsRepeaterCard({ bilingual: true, primaryL: primaryLang }),
                                notes: renderPairedTextField("notes", enT.lblNotes, guT.lblNotes, enT.phNotes, guT.phNotes, { multiline: true, isNotes: true }),
                                managedBy: canShowFieldInBilingualForm("managedBy") ? (
                                  <div className={`mat-field${validationErrors?.managedBy ? " mat-field-invalid" : ""}`} data-field-key="managedBy" style={getAdminHiddenStyle("managedBy")}>
                                    <label className="mat-label">{biLabel("managedBy", enT.lblManagedBy, guT.lblManagedBy)}</label>
                                    <MasterSelectInput
                                      required={isBuiltInRequired("managedBy")}
                                      hasError={Boolean(validationErrors?.managedBy)}
                                      value={form.managedBy}
                                      onChange={(val) => setForm({ ...form, managedBy: val })}
                                      guValue={guVal("managedBy")}
                                      onGuChange={(v) => setGuField("managedBy", v)}
                                      autoTranslateEnabled={autoTranslateEnabled}
                                      options={activeMasterData.managedBys}
                                      placeholder={isEnPrimary ? enT.lblManagedBy : guT.lblManagedBy}
                                      allowOther={isMasterAllowOther("managedBys", "managedBy")}
                                      lang={primaryLang}
                                      optionLabels={getMasterOptionLabels("managedBys")}
                                      bilingualDisplay={isEnPrimary ? "enFirst" : "guFirst"}
                                    />
                                  </div>
                                ) : null,
                                mobile: canShowFieldInBilingualForm("mobile") ? (
                                  <div className={`mat-field${validationErrors?.mobile ? " mat-field-invalid" : ""}`} data-field-key="mobile" style={getAdminHiddenStyle("mobile")}>
                                    <label className="mat-label">{biLabel("mobile", enT.lblMobile, guT.lblMobile)}</label>
                                    <input
                                      type="tel"
                                      className="mat-input"
                                      required={isBuiltInRequired("mobile")}
                                      value={form.mobile}
                                      onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                                      placeholder={isEnPrimary ? enT.phMobile : guT.phMobile}
                                    />
                                  </div>
                                ) : null,
                                alternateMobile: canShowFieldInBilingualForm("alternateMobile") ? (
                                  <div className={`mat-field${validationErrors?.alternateMobile ? " mat-field-invalid" : ""}`} data-field-key="alternateMobile" style={getAdminHiddenStyle("alternateMobile")}>
                                    <label className="mat-label">
                                      {biLabel("alternateMobile", "Alternate Mobile Number", "વૈકલ્પિક મોબાઇલ નંબર")}
                                    </label>
                                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                      <select
                                        className="mat-select"
                                        style={{ width: 145, flexShrink: 0 }}
                                        value={form.alternateMobileRelation || "Father"}
                                        onChange={(e) => setForm({ ...form, alternateMobileRelation: e.target.value })}
                                      >
                                        <option value="Father">Father • પિતા</option>
                                        <option value="Mother">Mother • માતા</option>
                                        <option value="Self">Self • પોતે</option>
                                        <option value="Brother">Brother • ભાઈ</option>
                                        <option value="Sister">Sister • બહેન</option>
                                        <option value="Relative">Relative • સંબંધી</option>
                                      </select>
                                      <input
                                        type="tel"
                                        className="mat-input"
                                        style={{ flex: 1, minWidth: 150 }}
                                        required={isBuiltInRequired("alternateMobile", false)}
                                        value={form.alternateMobile || ""}
                                        onChange={(e) => setForm({ ...form, alternateMobile: e.target.value })}
                                        placeholder={isEnPrimary ? "10-digit Alternate Mobile (Optional)" : "૧૦ અંકનો વૈકલ્પિક મોબાઇલ (વૈકલ્પિક)"}
                                      />
                                    </div>
                                  </div>
                                ) : null,
                                email: canShowFieldInBilingualForm("email") ? (
                                  <div className={`mat-field${validationErrors?.email ? " mat-field-invalid" : ""}`} data-field-key="email" style={getAdminHiddenStyle("email")}>
                                    <label className="mat-label">{biLabel("email", enT.lblEmail, guT.lblEmail)}</label>
                                    <input
                                      type="email"
                                      className="mat-input"
                                      value={form.email}
                                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                                      placeholder={isEnPrimary ? enT.phEmail : guT.phEmail}
                                    />
                                  </div>
                                ) : null
                              };

                              const allCustomBilingualMap = {};
                              for (const secKey of allSectionKeys) {
                                const list = renderCustomFieldsForSection(secKey, { bilingual: true, primaryL: primaryLang }) || [];
                                for (const node of list) {
                                  if (node?.key) allCustomBilingualMap[node.key] = node;
                                }
                              }

                              const fullWidthBilingualKeys = new Set([
                                "fullName",
                                "currentAddress",
                                "isNri",
                                "company",
                                "fatherName",
                                "motherName",
                                "siblings",
                                "notes"
                              ]);

                              const getBilingualSectionTitle = (secId, displayNum) => {
                                const eT = getSectionBaseTitle(secId, "en");
                                const gT = getSectionBaseTitle(secId, "gu");
                                if (gT && gT !== eT) {
                                  return isEnPrimary
                                    ? `${displayNum}. ${eT}  •  ${gT}`
                                    : `${displayNum}. ${gT}  •  ${eT}`;
                                }
                                return `${displayNum}. ${eT}`;
                              };

                              const visibleBilingualSectionIds = orderedSectionIds.filter((secId) => {
                                if (["personal", "community", "career", "family"].includes(secId)) return true;
                                const keys = getEffectiveSectionOrder(secId);
                                const hasAny = keys.some((k) => {
                                  if (!isAdmin && isFieldHidden(k)) return false;
                                  return Boolean(bilingualFieldNodes[k] || allCustomBilingualMap[k]);
                                });
                                if (secId === "extra") return hasAny;
                                return isAdmin || hasAny;
                              });

                              return visibleBilingualSectionIds.map((secId, visIdx) => {
                                const displayNum = visIdx + 1;
                                const sectionKeys = getEffectiveSectionOrder(secId);
                                const hasFullNameInSec = sectionKeys.includes("fullName") && canShowFieldInBilingualForm("fullName");
                                const items = [];
                                for (const fieldKey of sectionKeys) {
                                  // Surname is embedded inside the 5-column Candidate Full Name card when in the same section
                                  if (fieldKey === "surname" && hasFullNameInSec) continue;
                                  const node = bilingualFieldNodes[fieldKey] || allCustomBilingualMap[fieldKey];
                                  if (!node) continue;
                                  const customObj = activeCustomFields.find((f) => f.id === fieldKey);
                                  const isFull =
                                    fullWidthBilingualKeys.has(fieldKey) ||
                                    customObj?.colSpan === "full" ||
                                    activeFieldConfig?.[fieldKey]?.colSpan === "full";
                                  items.push(
                                    <div key={fieldKey} style={isFull ? { gridColumn: "1 / -1" } : undefined}>
                                      {node}
                                    </div>
                                  );
                                }
                                return (
                                  <div className="mat-bf-section" key={secId}>
                                    <div className="mat-bf-section-title" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                      <span>{getBilingualSectionTitle(secId, displayNum)}</span>
                                      {isAdmin && (
                                        <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                                          <button
                                            type="button"
                                            className="mat-btn mat-btn-outline mat-btn-sm"
                                            style={{ padding: "2px 8px", fontSize: "0.72rem", borderColor: "#D97706", color: "#92400E", background: "#FFFBEB" }}
                                            onClick={() => handleOpenEditSectionModal(secId)}
                                            title="Rename this section (English & Gujarati)"
                                          >
                                            ✏️ Rename
                                          </button>
                                          <button
                                            type="button"
                                            className="mat-btn mat-btn-outline mat-btn-sm"
                                            style={{ padding: "2px 9px", fontSize: "0.72rem", borderColor: "#0D9488", color: "#0F766E", background: "#F0FDFA" }}
                                            onClick={() => handleOpenAddFieldModal(secId)}
                                          >
                                            + Add Field
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                    {items.length > 0 ? (
                                      <div className="mat-bf-shared-grid">{items}</div>
                                    ) : (
                                      <div style={{ fontSize: "0.8rem", color: "#64748B", padding: "4px 2px" }}>
                                        Click <strong>+ Add Field</strong> above to add fields to this section.
                                      </div>
                                    )}
                                  </div>
                                );
                              });
                            })()}
                          </div>
                        );
                      })()
                    ) : (
                    /* Unified Built-In Field Nodes Map (enables cross-section drag & drop for ALL fields!) */
                    (() => {
                      const allBuiltInNodes = {
                        fullName: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("fullName", t.lblFullName)}</label>
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                                gap: 8
                              }}
                            >
                              <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: 8, padding: "6px 8px" }}>
                                <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#0D4B5E", marginBottom: 4 }}>1. Name • નામ *</div>
                                <input className="mat-input" style={{ padding: "5px 8px", fontSize: "0.8rem" }} readOnly value={form.firstName || ""} placeholder="e.g. Chandani" />
                              </div>
                              <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: 8, padding: "6px 8px" }}>
                                <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#0D4B5E", marginBottom: 4 }}>2. Father Name • પિતાનું નામ</div>
                                <input className="mat-input" style={{ padding: "5px 8px", fontSize: "0.8rem" }} readOnly value={form.middleName || ""} placeholder="e.g. Rameshbhai" />
                              </div>
                              <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: 8, padding: "6px 8px" }}>
                                <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#0D4B5E", marginBottom: 4 }}>3. Grandfather Name • દાદાનું નામ</div>
                                <input className="mat-input" style={{ padding: "5px 8px", fontSize: "0.8rem" }} readOnly value={form.grandfatherName || ""} placeholder="e.g. Muljibhai" />
                              </div>
                              <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: 8, padding: "6px 8px" }}>
                                <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#0D4B5E", marginBottom: 4 }}>4. Surname • અટક *</div>
                                <input className="mat-input" style={{ padding: "5px 8px", fontSize: "0.8rem" }} readOnly value={form.surname || ""} placeholder="-- Surname --" />
                              </div>
                              <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: 8, padding: "6px 8px" }}>
                                <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#0D4B5E", marginBottom: 4 }}>5. Mother Name • માતાનું નામ</div>
                                <input className="mat-input" style={{ padding: "5px 8px", fontSize: "0.8rem" }} readOnly value={form.motherFirstName || ""} placeholder="e.g. Gitaben" />
                              </div>
                            </div>
                          </div>
                        ),
                        surname: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("surname", t.lblSurname)}</label>
                            <MasterSelectInput
                              required
                              value={form.surname}
                              onChange={(val) => handleMasterFieldSelect("surname", "surnames", val)}
                              options={activeMasterData.surnames}
                              placeholder={t.surname}
                              allowOther={isMasterAllowOther("surnames", "surname")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("surnames")}
                            />
                            {renderMasterLinkedPreview("surnames", form.surname)}
                          </div>
                        ),
                        gender: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("gender", t.lblGender)}</label>
                            <select
                              className="mat-select"
                              value={form.gender}
                              onChange={(e) => setForm({ ...form, gender: e.target.value })}
                            >
                              <option value="Male">{t.genderMale}</option>
                              <option value="Female">{t.genderFemale}</option>
                            </select>
                          </div>
                        ),
                        dob: (
                          <div className="mat-field">
                            <label className="mat-label">
                              {getBuiltInLabel("dob", t.lblDob)}{" "}
                              {form.dob && calculateAge(form.dob) !== null && (
                                <span style={{ color: "#0D4B5E" }}>({calculateAge(form.dob)} {t.yrs})</span>
                              )}
                            </label>
                            <input
                              type="date"
                              className="mat-input"
                              required
                              value={form.dob}
                              onChange={(e) => setForm({ ...form, dob: e.target.value })}
                            />
                          </div>
                        ),
                        height: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("height", t.lblHeight)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("height", false)}
                              value={form.height}
                              onChange={(val) => setForm({ ...form, height: val })}
                              options={activeMasterData.heights}
                              placeholder={t.height}
                              allowOther={isMasterAllowOther("heights", "height")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("heights")}
                            />
                          </div>
                        ),
                        maritalStatus: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("maritalStatus", t.lblMarital)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("maritalStatus", true)}
                              value={form.maritalStatus}
                              onChange={(val) => setForm({ ...form, maritalStatus: val })}
                              options={activeMasterData.maritalStatuses}
                              placeholder={t.maritalStatus}
                              allowOther={isMasterAllowOther("maritalStatuses", "maritalStatus")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("maritalStatuses")}
                            />
                          </div>
                        ),
                        diet: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("diet", t.lblDiet)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("diet", false)}
                              value={form.diet}
                              onChange={(val) => setForm({ ...form, diet: val })}
                              options={activeMasterData.diets}
                              placeholder={t.lblDiet}
                              allowOther={isMasterAllowOther("diets", "diet")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("diets")}
                            />
                          </div>
                        ),
                        photo: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("photo", t.lblPhoto)}</label>
                            <input type="file" accept="image/*" className="mat-input" onChange={handlePhotoUpload} />
                            {form.photo && (
                              <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
                                <img src={form.photo} alt="Preview" className="mat-thumb" />
                                <button
                                  type="button"
                                  className="mat-btn mat-btn-outline mat-btn-sm"
                                  onClick={() => setForm({ ...form, photo: "" })}
                                >
                                  {t.removePhoto || "Remove"}
                                </button>
                              </div>
                            )}
                          </div>
                        ),
                        nativeVillage: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("nativeVillage", t.lblNativeVillage)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("nativeVillage", true)}
                              value={form.nativeVillage}
                              onChange={(val) => handleMasterFieldSelect("nativeVillage", "nativeVillages", val)}
                              options={activeMasterData.nativeVillages}
                              placeholder={t.nativeVillage}
                              allowOther={isMasterAllowOther("nativeVillages", "nativeVillage")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("nativeVillages")}
                            />
                            {renderMasterLinkedPreview("nativeVillages", form.nativeVillage)}
                          </div>
                        ),
                        mosalSurname: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("mosalSurname", t.lblMosalSurname)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("mosalSurname", false)}
                              value={form.mosalSurname}
                              onChange={(val) => handleMosalPartChange("mosalSurname", val)}
                              options={activeMasterData.surnames}
                              placeholder={t.mosalSurname || t.surname}
                              allowOther={isMasterAllowOther("surnames", "mosalSurname")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("surnames")}
                            />
                          </div>
                        ),
                        mosalVillage: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("mosalVillage", t.lblMosalVillage)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("mosalVillage", false)}
                              value={form.mosalVillage}
                              onChange={(val) => handleMosalPartChange("mosalVillage", val)}
                              options={activeMasterData.nativeVillages}
                              placeholder={t.mosalVillage || t.nativeVillage}
                              allowOther={isMasterAllowOther("nativeVillages", "mosalVillage")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("nativeVillages")}
                            />
                          </div>
                        ),
                        mosal: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("mosal", t.lblMosal)}</label>
                            <input
                              className="mat-input"
                              required={isBuiltInRequired("mosal", false)}
                              value={form.mosal}
                              onChange={(e) => setForm({ ...form, mosal: e.target.value })}
                              placeholder={t.phMosal || ""}
                            />
                          </div>
                        ),
                        gotra: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("gotra", t.lblGotra)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("gotra", false)}
                              value={form.gotra}
                              onChange={(val) => handleMasterFieldSelect("gotra", "gotras", val)}
                              options={activeMasterData.gotras}
                              placeholder={t.lblGotra}
                              allowOther={isMasterAllowOther("gotras", "gotra")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("gotras")}
                            />
                            {renderMasterLinkedPreview("gotras", form.gotra)}
                          </div>
                        ),
                        city: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("city", t.lblCity)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("city", true)}
                              value={form.city}
                              onChange={(val) => handleMasterFieldSelect("city", "cities", val)}
                              options={activeMasterData.cities}
                              placeholder={t.city}
                              allowOther={isMasterAllowOther("cities", "city")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("cities")}
                            />
                            {renderMasterLinkedPreview("cities", form.city)}
                          </div>
                        ),
                        currentAddress: (
                          <div className="mat-field mat-span-2">
                            <label className="mat-label">{getBuiltInLabel("currentAddress", t.lblCurrentAddress)}</label>
                            <textarea
                              rows={2}
                              className="mat-textarea"
                              required={isBuiltInRequired("currentAddress", false)}
                              value={form.currentAddress}
                              onChange={(e) => setForm({ ...form, currentAddress: e.target.value })}
                              placeholder={t.phCurrentAddress || "Flat / House No., Society, Area, Pin Code..."}
                            />
                          </div>
                        ),
                        isNri: (
                          <div className="mat-field" style={{ justifyContent: "center" }}>
                            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem", fontWeight: 600 }}>
                              <input
                                type="checkbox"
                                checked={Boolean(form.isNri)}
                                onChange={(e) => setForm({ ...form, isNri: e.target.checked })}
                              />
                              🌍 {getBuiltInLabel("isNri", t.lblNri)}
                            </label>
                          </div>
                        ),
                        education: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("education", t.lblEducation)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("education", true)}
                              value={form.education}
                              onChange={(val) => handleMasterFieldSelect("education", "educations", val)}
                              options={activeMasterData.educations}
                              placeholder={t.education}
                              allowOther={isMasterAllowOther("educations", "education")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("educations")}
                            />
                            {renderMasterLinkedPreview("educations", form.education)}
                          </div>
                        ),
                        occupation: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("occupation", t.lblOccupation)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("occupation", true)}
                              value={form.occupation}
                              onChange={(val) => handleMasterFieldSelect("occupation", "occupations", val)}
                              options={activeMasterData.occupations}
                              placeholder={t.occupation}
                              allowOther={isMasterAllowOther("occupations", "occupation")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("occupations")}
                            />
                            {renderMasterLinkedPreview("occupations", form.occupation)}
                          </div>
                        ),
                        company: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("company", t.lblCompany)}</label>
                            <input
                              className="mat-input"
                              required={isBuiltInRequired("company", false)}
                              value={form.company}
                              onChange={(e) => setForm({ ...form, company: e.target.value })}
                              placeholder={t.phCompany || ""}
                            />
                          </div>
                        ),
                        income: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("income", t.lblIncome)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("income", false)}
                              value={form.income}
                              onChange={(val) => setForm({ ...form, income: val })}
                              options={activeMasterData.incomes}
                              placeholder={t.lblIncome}
                              allowOther={isMasterAllowOther("incomes", "income")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("incomes")}
                            />
                          </div>
                        ),
                        fatherName: (
                          <div className="mat-field mat-span-full">
                            {renderFamilyPersonCard("father", { bilingual: false })}
                          </div>
                        ),
                        motherName: (
                          <div className="mat-field mat-span-full">
                            {renderFamilyPersonCard("mother", { bilingual: false })}
                          </div>
                        ),
                        siblings: (
                          <div className="mat-field mat-span-full">
                            {renderSiblingsRepeaterCard({ bilingual: false })}
                          </div>
                        ),
                        managedBy: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("managedBy", t.lblManagedBy)}</label>
                            <MasterSelectInput
                              required={isBuiltInRequired("managedBy", false)}
                              value={form.managedBy}
                              onChange={(val) => setForm({ ...form, managedBy: val })}
                              options={activeMasterData.managedBys}
                              placeholder={t.lblManagedBy}
                              allowOther={isMasterAllowOther("managedBys", "managedBy")}
                              lang={lang}
                              optionLabels={getMasterOptionLabels("managedBys")}
                            />
                          </div>
                        ),
                        mobile: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("mobile", t.lblMobile)}</label>
                            <input
                              type="tel"
                              className="mat-input"
                              required
                              value={form.mobile}
                              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                              placeholder={t.phMobile || "10-digit Mobile / WhatsApp"}
                            />
                          </div>
                        ),
                        alternateMobile: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("alternateMobile", "Alternate Mobile Number")}</label>
                            <div style={{ display: "flex", gap: 6 }}>
                              <select
                                className="mat-select"
                                style={{ width: 130, flexShrink: 0 }}
                                value={form.alternateMobileRelation || "Father"}
                                onChange={(e) => setForm({ ...form, alternateMobileRelation: e.target.value })}
                              >
                                <option value="Father">Father</option>
                                <option value="Mother">Mother</option>
                                <option value="Self">Self</option>
                                <option value="Brother">Brother</option>
                                <option value="Sister">Sister</option>
                                <option value="Relative">Relative</option>
                              </select>
                              <input
                                type="tel"
                                className="mat-input"
                                required={isBuiltInRequired("alternateMobile", false)}
                                value={form.alternateMobile || ""}
                                onChange={(e) => setForm({ ...form, alternateMobile: e.target.value })}
                                placeholder="10-digit Alternate Mobile"
                              />
                            </div>
                          </div>
                        ),
                        email: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("email", t.lblEmail)}</label>
                            <input
                              type="email"
                              className="mat-input"
                              required={isBuiltInRequired("email", false)}
                              value={form.email}
                              onChange={(e) => setForm({ ...form, email: e.target.value })}
                              placeholder={t.phEmail || ""}
                            />
                          </div>
                        ),
                        notes: (
                          <div className="mat-field">
                            <label className="mat-label">{getBuiltInLabel("notes", t.lblNotes)}</label>
                            <textarea
                              className="mat-textarea"
                              rows={2}
                              value={form.notes}
                              onChange={(e) => setForm({ ...form, notes: e.target.value })}
                              placeholder={t.phNotes || ""}
                            />
                          </div>
                        )
                      };

                      const visibleSectionIds = orderedSectionIds.filter((secId) => {
                        if (["personal", "community", "career", "family"].includes(secId)) return true;
                        const hasVisibleFields = getEffectiveSectionOrder(secId).some((k) => !isFieldHidden(k));
                        if (secId === "extra") return (isAdmin && reorderMode) || hasVisibleFields;
                        return isAdmin || hasVisibleFields;
                      });

                      const paymentSectionNumber = visibleSectionIds.length + 1;

                      return (
                        <>
                          {visibleSectionIds.map((secId, visIdx) => {
                            const secObj = activeCustomSections.find((s) => s.id === secId);
                            const isCustomSec = Boolean(secObj);
                            const hasVisibleFields = getEffectiveSectionOrder(secId).some((k) => !isFieldHidden(k));
                            const displayNum = visIdx + 1;
                            const isCollapsed = Boolean(submitCollapsedSections[secId]);

                            return (
                              <React.Fragment key={secId}>
                                <div
                                  className="mat-form-section"
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    flexWrap: "wrap"
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSubmitCollapsedSections((prev) => ({ ...prev, [secId]: !prev[secId] }))
                                    }
                                    style={{
                                      background: "none",
                                      border: "none",
                                      padding: 0,
                                      cursor: "pointer",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 6,
                                      color: "inherit",
                                      font: "inherit",
                                      textAlign: "left"
                                    }}
                                    title={isCollapsed ? "Expand section" : "Collapse section"}
                                  >
                                    <span style={{ fontSize: "0.78rem", color: "#0D4B5E" }}>
                                      {isCollapsed ? "▸" : "▾"}
                                    </span>
                                    <span>
                                      {displayNum}. {getSectionBaseTitle(secId)}
                                    </span>
                                  </button>
                                  <div style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                                    <button
                                      type="button"
                                      className="mat-btn mat-btn-outline mat-btn-sm"
                                      style={{ padding: "2px 8px", fontSize: "0.72rem" }}
                                      onClick={() =>
                                        setSubmitCollapsedSections((prev) => ({ ...prev, [secId]: !prev[secId] }))
                                      }
                                    >
                                      {isCollapsed ? `▸ ${t.expand || "Expand"}` : `▾ ${t.collapse || "Collapse"}`}
                                    </button>
                                    {isAdmin && (
                                      <>
                                        <button
                                          type="button"
                                          className="mat-btn mat-btn-outline mat-btn-sm"
                                          title="Move Section Up"
                                          disabled={visIdx === 0 || saving}
                                          style={{ padding: "2px 7px", fontSize: "0.74rem" }}
                                          onClick={() => handleMoveSection(secId, -1, visibleSectionIds)}
                                        >
                                          ⬆️
                                        </button>
                                        <button
                                          type="button"
                                          className="mat-btn mat-btn-outline mat-btn-sm"
                                          title="Move Section Down"
                                          disabled={visIdx === visibleSectionIds.length - 1 || saving}
                                          style={{ padding: "2px 7px", fontSize: "0.74rem" }}
                                          onClick={() => handleMoveSection(secId, 1, visibleSectionIds)}
                                        >
                                          ⬇️
                                        </button>
                                        <button
                                          type="button"
                                          className="mat-btn mat-btn-outline mat-btn-sm"
                                          title="Rename Section (English & Gujarati)"
                                          style={{ padding: "2px 8px", fontSize: "0.74rem" }}
                                          onClick={() => handleOpenEditSectionModal(isCustomSec ? secObj : secId)}
                                        >
                                          ✏️ Rename
                                        </button>
                                        {isCustomSec && (
                                          <button
                                            type="button"
                                            className="mat-btn mat-btn-danger mat-btn-sm"
                                            title="Delete Section (fields move to Additional Details)"
                                            style={{ padding: "2px 8px", fontSize: "0.74rem" }}
                                            onClick={() => handleDeleteCustomSection(secObj)}
                                          >
                                            🗑️ Delete
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                                <div
                                  className="mat-form-grid"
                                  style={isCollapsed ? { display: "none" } : undefined}
                                >
                                  {renderOrderedSectionFields(secId, allBuiltInNodes)}
                                  {isCustomSec && isAdmin && !reorderMode && !hasVisibleFields && (
                                    <div
                                      className="mat-span-full"
                                      style={{
                                        fontSize: "0.8rem",
                                        color: "#64748B",
                                        background: "#F8FAFC",
                                        border: "1px dashed #CBD5E1",
                                        borderRadius: 8,
                                        padding: "10px 14px"
                                      }}
                                    >
                                      No fields in this section yet — click <strong>+ Add New Field</strong> or <strong>✏️ Edit / Reorder Form</strong> to drag fields here. (Hidden from public until at least 1 field is added.)
                                    </div>
                                  )}
                                </div>
                              </React.Fragment>
                            );
                          })}

                          {/* Dynamic Fee Section (Auto-Numbered) */}
                          <div className="mat-form-section">
                            {paymentSectionNumber}. {stripLeadingSectionNumber(t.secPayment)}
                          </div>
                        </>
                      );
                    })())}
                    {formViewMode !== "labels" && (store.settings.isPaidMode ? (
                      <div
                        style={{
                          background: "#FFF7ED",
                          border: "1px solid #FDBA74",
                          borderRadius: 10,
                          padding: 16,
                          marginBottom: 16
                        }}
                      >
                        <div style={{ fontWeight: 700, color: "#9A3412", marginBottom: 6 }}>
                          💳 {t.paidBadge}: ₹{store.settings.feeAmount}
                        </div>
                        {store.settings.upiId && (
                          <div style={{ fontSize: "0.86rem", marginBottom: 6 }}>
                            <strong>UPI ID:</strong> <code>{store.settings.upiId}</code>
                          </div>
                        )}
                        <div style={{ fontSize: "0.82rem", color: "#7C2D12", marginBottom: 10 }}>
                          {lang === "gu"
                            ? store.settings.paymentNoteGu || store.settings.paymentNote
                            : store.settings.paymentNote}
                        </div>
                        <div
                          data-field-key="paymentUtr"
                          className={`mat-field ${validationErrors.paymentUtr ? "mat-field-invalid" : ""}`}
                          style={{ maxWidth: 360 }}
                        >
                          <label className="mat-label">{t.lblUtr}</label>
                          <input
                            className="mat-input"
                            required={!isAdmin}
                            value={form.paymentUtr}
                            onChange={(e) => setForm({ ...form, paymentUtr: e.target.value })}
                            placeholder="Enter 12-digit UTR / Transaction ID"
                          />
                          {validationErrors.paymentUtr && (
                            <div className="mat-field-err-msg">
                              ⚠️ {lang === "gu" ? "આ વિગત ભરવી ફરજિયાત છે" : "This mandatory field is required"}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div
                        style={{
                          background: "#F0FDF4",
                          border: "1px solid #86EFAC",
                          borderRadius: 10,
                          padding: "12px 16px",
                          color: "#166534",
                          fontWeight: 700,
                          fontSize: "0.88rem",
                          marginBottom: 18
                        }}
                      >
                        ✨ {t.freeBadge}
                      </div>
                    ))}

                    {formViewMode !== "labels" && formError && (
                      <div
                        style={{
                          background: "#FEF2F2",
                          border: "1.5px solid #DC2626",
                          color: "#991B1B",
                          padding: "10px 14px",
                          borderRadius: 10,
                          marginBottom: 14,
                          fontSize: "0.84rem",
                          fontWeight: 700,
                          lineHeight: 1.45
                        }}
                      >
                        ⚠️ {formError}
                      </div>
                    )}

                    {formViewMode !== "labels" && (
                      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                        <button
                          type="submit"
                          className="mat-btn mat-btn-primary"
                          disabled={saving || (selfEditClosed && !isAdmin)}
                          style={
                            selfEditClosed && !isAdmin
                              ? { background: "#94A3B8", borderColor: "#94A3B8", color: "#FFFFFF", cursor: "not-allowed", opacity: 0.75 }
                              : undefined
                          }
                        >
                          {selfEditClosed && !isAdmin
                            ? "🔒 Edit option is closed"
                            : saving
                            ? t.submitting
                            : editingProfileId
                            ? `💾 ${t.saveChanges}`
                            : `✅ ${t.submitBiodata}`}
                        </button>
                        {selfEditClosed && !isAdmin && (
                          <span style={{ color: "#B91C1C", fontWeight: 700, fontSize: "0.86rem" }}>
                            {lang === "gu"
                              ? "🔒 એડિટ વિકલ્પ બંધ છે (Edit option is closed)"
                              : "🔒 Edit option is closed"}
                          </span>
                        )}
                      </div>
                    )}
                  </form>
                )}
              </div>
            )}

            {/* ── TAB 4: ADMIN FULL PROFILES MANAGEMENT ── */}
            {isAdmin && activeTab === "adminProfiles" && (
              <div className="mat-card">
                <h3 className="mat-card-title">
                  <span>🛡️ {t.tabAdminProfiles} ({filteredAdminProfiles.length})</span>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="mat-btn mat-btn-outline mat-btn-sm"
                      disabled={refreshing}
                      onClick={handleRefreshData}
                      title="Refresh latest profiles from server"
                    >
                      {refreshing ? "⏳ Refreshing..." : `🔄 ${lang === "gu" ? "રિફ્રેશ" : "Refresh"}`}
                    </button>
                    <button
                      className="mat-btn mat-btn-primary mat-btn-sm"
                      onClick={() => {
                        setEditingProfileId(null);
                        setForm(EMPTY_FORM);
                        setSubmittedProfileId("");
                        setActiveTab("register");
                      }}
                    >
                      + {t.addOfflineProfile}
                    </button>
                    {hasDemoData && (
                      <button
                        className="mat-btn mat-btn-danger mat-btn-sm"
                        disabled={saving}
                        onClick={handleClearDemoData}
                      >
                        🗑️ Clear Demo Data
                      </button>
                    )}
                    <label
                      className="mat-btn mat-btn-success mat-btn-sm"
                      style={{ cursor: "pointer", margin: 0 }}
                      title="Bulk upload new profiles or update existing profiles by Profile ID from Excel, CSV, or JSON (with photos)"
                    >
                      📥 Upload Excel / CSV / JSON
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv,.json"
                        style={{ display: "none" }}
                        disabled={saving}
                        onChange={handleBulkUploadProfilesFile}
                      />
                    </label>
                    <button
                      type="button"
                      className="mat-btn mat-btn-outline mat-btn-sm"
                      onClick={() => {
                        const activeOrderedKeys = orderedSectionIds
                          .flatMap((secId) => getEffectiveSectionOrder(secId))
                          .filter((k) => !isFieldHidden(k));
                        downloadProfilesImportTemplate(
                          activeCustomFields,
                          activeSupportTables,
                          activeMasterTables,
                          { fieldConfig: activeFieldConfig, orderedKeys: activeOrderedKeys, masterData: activeMasterData }
                        );
                      }}
                      title="Download dynamic Excel template containing ONLY currently active (unhidden) form columns"
                    >
                      📄 Template
                    </button>
                    <button
                      className="mat-btn mat-btn-outline mat-btn-sm"
                      onClick={() =>
                        exportMasterExcel(
                          adminProfilesTable.hasActive ? adminProfilesTable.rows : store.profiles || [],
                          adminProfilesTable.hasActive
                            ? "Matrimony_Filtered_Profiles.xlsx"
                            : "Matrimony_Master_Report.xlsx",
                          activeCustomFields,
                          activeSupportTables,
                          activeMasterTables
                        )
                      }
                    >
                      📊 {adminProfilesTable.hasActive ? `Export Filtered (${adminProfilesTable.rows.length})` : t.exportExcel}
                    </button>
                    <button
                      className="mat-btn mat-btn-outline mat-btn-sm"
                      style={{ borderColor: "#0284C7", color: "#0369A1", fontWeight: 700 }}
                      onClick={() =>
                        exportProfilesJson(
                          adminProfilesTable.hasActive ? adminProfilesTable.rows : store.profiles || [],
                          adminProfilesTable.hasActive
                            ? "Matrimony_Filtered_Profiles.json"
                            : "Matrimony_All_Profiles.json"
                        )
                      }
                      title="Export all (or filtered) profiles as a JSON file"
                    >
                      📦 {adminProfilesTable.hasActive ? `JSON (${adminProfilesTable.rows.length})` : "Export JSON"}
                    </button>
                  </div>
                </h3>

                {/* Admin Filters */}
                <div className="mat-filter-row" style={{ marginBottom: 16 }}>
                  <div className="mat-field">
                    <label className="mat-label">{t.status}</label>
                    <select
                      className="mat-select"
                      value={adminStatusFilter}
                      onChange={(e) => setAdminStatusFilter(e.target.value)}
                    >
                      <option value="all">All ({(store.profiles || []).length})</option>
                      <option value="pending">{t.statusPending} ({kpis.pending})</option>
                      <option value="approved">{t.statusApproved} ({kpis.totalActive})</option>
                      <option value="engaged_app">🤝 Engaged (Portal) ({kpis.engagedApp})</option>
                      <option value="engaged_outside">🌐 Engaged (Outside) ({kpis.engagedOutside})</option>
                      <option value="married">{t.statusMarried} ({kpis.married})</option>
                      <option value="rejected">{t.statusRejected}</option>
                    </select>
                  </div>

                  <div className="mat-field">
                    <label className="mat-label">{t.gender}</label>
                    <select
                      className="mat-select"
                      value={adminGenderFilter}
                      onChange={(e) => setAdminGenderFilter(e.target.value)}
                    >
                      <option value="All">{t.genderAll}</option>
                      <option value="Male">{t.genderMale}</option>
                      <option value="Female">{t.genderFemale}</option>
                    </select>
                  </div>

                  <div className="mat-field" style={{ gridColumn: "span 2" }}>
                    <label className="mat-label">Admin Search</label>
                    <input
                      className="mat-input"
                      placeholder={t.adminSearchPlaceholder}
                      value={adminSearch}
                      onChange={(e) => setAdminSearch(e.target.value)}
                    />
                  </div>
                </div>

                <ActiveTableFiltersBar
                  tableState={adminProfilesTable}
                  labels={{
                    profileId: t.profileId,
                    fullName: t.fullName,
                    surname: t.surname,
                    genderAge: `${t.gender} / ${t.age}`,
                    mobile: t.mobile,
                    eduCity: `${t.education} / ${t.city}`,
                    status: t.status,
                    submittedBy: "Submitted By",
                    updatedBy: "Updated By",
                    verifiedBy: "Verified By",
                    approvedBy: "Approved By"
                  }}
                />

                <div className="mat-table-wrap">
                  <table className="mat-table">
                    <thead>
                      <tr>
                        <th style={{ width: 54, textAlign: "center" }}>{lang === "gu" ? "ક્રમ" : "Sr. No."}</th>
                        <th style={{ width: 64, textAlign: "center" }}>Action</th>
                        <th>{t.photo}</th>
                        <th><ColumnHeaderFilter label={t.profileId} colKey="profileId" tableState={adminProfilesTable} /></th>
                        <th><ColumnHeaderFilter label={t.fullName} colKey="fullName" tableState={adminProfilesTable} /></th>
                        <th><ColumnHeaderFilter label={t.surname} colKey="surname" tableState={adminProfilesTable} /></th>
                        <th><ColumnHeaderFilter label={`${t.gender} / ${t.age}`} colKey="genderAge" tableState={adminProfilesTable} /></th>
                        <th><ColumnHeaderFilter label={t.mobile} colKey="mobile" tableState={adminProfilesTable} /></th>
                        <th><ColumnHeaderFilter label={`${t.education} / ${t.city}`} colKey="eduCity" tableState={adminProfilesTable} /></th>
                        <th><ColumnHeaderFilter label={t.status} colKey="status" tableState={adminProfilesTable} /></th>
                        <th><ColumnHeaderFilter label="Submitted By" colKey="submittedBy" tableState={adminProfilesTable} /></th>
                        <th><ColumnHeaderFilter label="Updated By" colKey="updatedBy" tableState={adminProfilesTable} /></th>
                        <th><ColumnHeaderFilter label="Verified / Approved By" colKey="approvedBy" tableState={adminProfilesTable} /></th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminProfilesTable.rows.length === 0 ? (
                        <tr>
                          <td colSpan={13} style={{ textAlign: "center", padding: 30, color: "#64748B" }}>
                            {t.noProfilesMatch}
                          </td>
                        </tr>
                      ) : (
                        adminProfilesTable.rows.map((p, rowIdx) => {
                          const age = calculateAge(p.dob);
                          const cleanPhone = String(p.mobile || "").replace(/\D/g, "");
                          return (
                            <tr key={p.profileId}>
                              <td style={{ textAlign: "center", fontWeight: 700, color: "#64748B" }}>{rowIdx + 1}</td>
                              <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                                <button
                                  type="button"
                                  className="mat-btn mat-btn-teal mat-btn-sm"
                                  style={{ padding: "5px 9px", fontSize: "0.76rem", fontWeight: 700 }}
                                  onClick={() => {
                                    setEditLinkTargetMobile(p.mobile || p.alternateMobile || "");
                                    setAdminActionPopupProfile(p);
                                  }}
                                  title={`Actions for ${p.profileId} (${p.fullName})`}
                                >
                                  ⋮
                                </button>
                              </td>
                              <td>
                                {p.photo ? (
                                  <img
                                    src={p.photo}
                                    alt={p.fullName}
                                    className="mat-thumb"
                                    style={{ cursor: "pointer" }}
                                    onClick={() => setAdminViewProfile(p)}
                                  />
                                ) : (
                                  <div
                                    className="mat-thumb"
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      background: "#F1F5F9",
                                      color: "#94A3B8",
                                      fontSize: "1.1rem"
                                    }}
                                  >
                                    👤
                                  </div>
                                )}
                              </td>
                              <td style={{ fontWeight: 700, color: "#0D4B5E" }}>
                                <div>{p.profileId}</div>
                                {isAdmin && p.editToken && (
                                  <div
                                    style={{
                                      display: "inline-block",
                                      marginTop: 3,
                                      padding: "1px 6px",
                                      borderRadius: 999,
                                      fontSize: "0.66rem",
                                      fontWeight: 700,
                                      background: p.editLinkEnabled === false ? "#FEE2E2" : "#DCFCE7",
                                      color: p.editLinkEnabled === false ? "#991B1B" : "#166534",
                                      border: p.editLinkEnabled === false ? "1px solid #FECACA" : "1px solid #86EFAC"
                                    }}
                                    title={
                                      p.editLinkEnabled === false
                                        ? "Candidate Edit Link is CLOSED (click ⋮ Action menu to reopen)"
                                        : "Candidate Edit Link is OPEN (click ⋮ Action menu to close)"
                                    }
                                  >
                                    {p.editLinkEnabled === false ? "🔒 Edit Closed" : "🔓 Edit Open"}
                                  </div>
                                )}
                              </td>
                              <td style={{ fontWeight: 700 }}>{p.fullName}</td>
                              <td>{p.surname}</td>
                              <td>
                                <span className={`mat-badge ${p.gender === "Male" ? "male" : "female"}`}>
                                  {p.gender === "Male" ? "♂" : "♀"} {age ?? "-"} {t.yrs}
                                </span>
                              </td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{p.mobile}</div>
                                {cleanPhone && (
                                  <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                                    <a
                                      href={`tel:${cleanPhone}`}
                                      style={{ fontSize: "0.72rem", color: "#0284C7", fontWeight: 600 }}
                                    >
                                      📞 {t.call}
                                    </a>
                                    <a
                                      href={`https://wa.me/91${cleanPhone.slice(-10)}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      style={{ fontSize: "0.72rem", color: "#15803D", fontWeight: 600 }}
                                    >
                                      💬 {t.whatsapp}
                                    </a>
                                  </div>
                                )}
                                {p.alternateMobile && (() => {
                                  const cleanAlt = String(p.alternateMobile || "").replace(/\D/g, "");
                                  return (
                                    <div style={{ marginTop: 6, paddingTop: 5, borderTop: "1px dashed #E2E8F0", fontSize: "0.76rem" }}>
                                      <div style={{ fontWeight: 600, color: "#475569" }}>
                                        {p.alternateMobileRelation ? `${p.alternateMobileRelation}: ` : "Alt: "}
                                        {p.alternateMobile}
                                      </div>
                                      {cleanAlt && (
                                        <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
                                          <a href={`tel:${cleanAlt}`} style={{ fontSize: "0.7rem", color: "#0284C7", fontWeight: 600 }}>
                                            📞 {t.call}
                                          </a>
                                          <a
                                            href={`https://wa.me/91${cleanAlt.slice(-10)}`}
                                            target="_blank"
                                            rel="noreferrer"
                                            style={{ fontSize: "0.7rem", color: "#15803D", fontWeight: 600 }}
                                          >
                                            💬 {t.whatsapp}
                                          </a>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{p.education || "-"}</div>
                                <div style={{ fontSize: "0.75rem", color: "#64748B" }}>
                                  {p.city || "-"} ({p.nativeVillage || "-"})
                                </div>
                              </td>
                              <td>{formatStatusBadge(p.status)}</td>
                              <td style={{ fontSize: "0.74rem", color: "#334155", whiteSpace: "nowrap" }}>
                                <div style={{ fontWeight: 700 }}>{p.submittedBy || "-"}</div>
                                <div style={{ color: "#64748B" }}>{formatAuditDateTime(p.submittedAt || p.createdAt)}</div>
                              </td>
                              <td style={{ fontSize: "0.74rem", color: "#334155", whiteSpace: "nowrap" }}>
                                <div style={{ fontWeight: 700 }}>{p.updatedBy || "-"}</div>
                                <div style={{ color: "#64748B" }}>{formatAuditDateTime(p.updatedAt)}</div>
                              </td>
                              <td style={{ fontSize: "0.74rem", color: "#334155", whiteSpace: "nowrap" }}>
                                <div>
                                  <strong>Ver:</strong> {p.verifiedBy || "-"}
                                  {p.verifiedAt && (
                                    <span style={{ color: "#64748B" }}> ({new Date(p.verifiedAt).toLocaleDateString()})</span>
                                  )}
                                </div>
                                <div>
                                  <strong>App:</strong> {p.approvedBy || "-"}
                                  {p.approvedAt && (
                                    <span style={{ color: "#64748B" }}> ({new Date(p.approvedAt).toLocaleDateString()})</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Compact Row Action Popup (All Buttons in One Horizontal Row + Close) */}
                {adminActionPopupProfile && (() => {
                  const ap =
                    (store.profiles || []).find((x) => x.profileId === adminActionPopupProfile.profileId) ||
                    adminActionPopupProfile;
                  const closePopup = () => setAdminActionPopupProfile(null);
                  return (
                    <div
                      onClick={closePopup}
                      style={{
                        position: "fixed",
                        inset: 0,
                        background: "rgba(15, 23, 42, 0.45)",
                        zIndex: 950,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 16
                      }}
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          background: "#FFFFFF",
                          borderRadius: 14,
                          border: "2px solid #0D4B5E",
                          boxShadow: "0 16px 40px rgba(15, 23, 42, 0.28)",
                          padding: "14px 16px",
                          maxWidth: 720,
                          width: "100%"
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            paddingBottom: 10,
                            marginBottom: 12,
                            borderBottom: "1px solid #E2E8F0",
                            flexWrap: "wrap"
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong style={{ color: "#0D4B5E", fontSize: "0.95rem" }}>{ap.profileId}</strong>
                            <span style={{ fontWeight: 700, color: "#0F172A", fontSize: "0.92rem" }}>
                              {ap.fullName}
                            </span>
                            {formatStatusBadge(ap.status)}
                          </div>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ padding: "4px 10px", fontSize: "0.78rem", fontWeight: 700 }}
                            onClick={closePopup}
                          >
                            ✕ {t.close || "Close"}
                          </button>
                        </div>

                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <button
                            type="button"
                            className="mat-btn mat-btn-primary mat-btn-sm"
                            onClick={() => {
                              closePopup();
                              openInMatcher(ap.profileId);
                            }}
                            title="Find Matches in 3-Column View"
                          >
                            💘 Match
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            onClick={() => {
                              closePopup();
                              setAdminViewProfile(ap);
                            }}
                          >
                            👁️ View
                          </button>
                          {ap.status !== "approved" && (
                            <button
                              type="button"
                              className="mat-btn mat-btn-success mat-btn-sm"
                              onClick={() => {
                                handleAdminStatusChange(ap.profileId, "approved");
                                closePopup();
                              }}
                              title={t.approve}
                            >
                              ✓ {t.approve}
                            </button>
                          )}
                          {ap.status !== "engaged_app" && ap.status !== "engaged_outside" && (
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              style={{ borderColor: "#7C3AED", color: "#6D28D9", fontWeight: 700 }}
                              onClick={() => {
                                setClosedCandidateId(ap.profileId);
                                setClosedType("engaged_app");
                                setClosedPartnerId("");
                                closePopup();
                                setActiveTab("adminClosed");
                              }}
                              title="Mark Closed / Engaged (Portal or Outside)"
                            >
                              🔒 Engaged
                            </button>
                          )}
                          {ap.status !== "married" && (
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              onClick={() => {
                                handleAdminStatusChange(ap.profileId, "married");
                                closePopup();
                              }}
                              title={t.markMarried}
                            >
                              💍 {t.markMarried}
                            </button>
                          )}
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ borderColor: "#0284C7", color: "#0369A1", fontWeight: 700 }}
                            onClick={() => {
                              closePopup();
                              handleStartEditProfile(ap);
                            }}
                            title="Edit & Correct Profile Data"
                          >
                            ✏️ {t.edit}
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-teal mat-btn-sm"
                            onClick={() => {
                              exportSingleBiodataPdf(ap, activeCustomFields, activeSupportTables, activeMasterTables);
                              closePopup();
                            }}
                            title={t.downloadBiodata}
                          >
                            📄 PDF
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ borderColor: "#15803D", color: "#166534", fontWeight: 700 }}
                            onClick={() => {
                              const safeName = String(ap.fullName || ap.profileId || "Profile").replace(/[^a-zA-Z0-9_-]+/g, "_");
                              exportMasterExcel(
                                [ap],
                                `${ap.profileId}_${safeName}.xlsx`,
                                activeCustomFields,
                                activeSupportTables,
                                activeMasterTables
                              );
                              closePopup();
                            }}
                            title="Export this individual candidate as Excel (.xlsx)"
                          >
                            📊 Excel
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ borderColor: "#0284C7", color: "#0369A1", fontWeight: 700 }}
                            onClick={() => {
                              const safeName = String(ap.fullName || ap.profileId || "Profile").replace(/[^a-zA-Z0-9_-]+/g, "_");
                              exportProfilesJson([ap], `${ap.profileId}_${safeName}.json`);
                              closePopup();
                            }}
                            title="Export this individual candidate as JSON (.json)"
                          >
                            📦 JSON
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-success mat-btn-sm"
                            onClick={() => {
                              shareSingleBiodataWhatsAppText(ap, activeCustomFields, activeSupportTables, activeMasterTables);
                              closePopup();
                            }}
                            title="Share Biodata on WhatsApp as English & Gujarati Text"
                          >
                            📤 Share WA Text
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ borderColor: "#0D9488", color: "#0F766E", fontWeight: 700 }}
                            onClick={() => {
                              shareSingleBiodataPdf(ap, activeCustomFields, activeSupportTables, activeMasterTables);
                              closePopup();
                            }}
                            title="Share Bilingual PDF via WhatsApp / Device Share"
                          >
                            📤 Share PDF
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ borderColor: "#B45309", color: "#92400E", background: "#FFFBEB", fontWeight: 700 }}
                            onClick={() => {
                              shareSingleBiodataImage(ap, activeCustomFields, activeSupportTables, activeMasterTables);
                              closePopup();
                            }}
                            title="Share Biodata as Image on WhatsApp (visible directly in chat)"
                          >
                            🖼️ Share Image
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-danger mat-btn-sm"
                            onClick={() => {
                              closePopup();
                              handleAdminDeleteProfile(ap.profileId);
                            }}
                            title={t.delete}
                          >
                            🗑️ {t.delete}
                          </button>
                        </div>

                        {/* Dedicated Candidate Edit Link Box: Share to given mobile number & Open/Close toggle */}
                        <div
                          style={{
                            marginTop: 14,
                            padding: "10px 12px",
                            borderRadius: 10,
                            background: "#F5F3FF",
                            border: "1.5px solid #DDD6FE"
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                            <div style={{ fontWeight: 800, fontSize: "0.8rem", color: "#5B21B6", display: "flex", alignItems: "center", gap: 6 }}>
                              <span>🔗 Candidate Edit Link</span>
                              {ap.editToken && (
                                <span
                                  style={{
                                    padding: "1px 7px",
                                    borderRadius: 999,
                                    fontSize: "0.68rem",
                                    fontWeight: 700,
                                    background: ap.editLinkEnabled === false ? "#FEE2E2" : "#DCFCE7",
                                    color: ap.editLinkEnabled === false ? "#991B1B" : "#166534",
                                    border: ap.editLinkEnabled === false ? "1px solid #FECACA" : "1px solid #86EFAC"
                                  }}
                                >
                                  {ap.editLinkEnabled === false ? "🔒 Closed" : "🔓 Open"}
                                </span>
                              )}
                            </div>
                            {ap.editToken && ap.editLinkEnabled !== false ? (
                              <button
                                type="button"
                                className="mat-btn mat-btn-outline mat-btn-sm"
                                style={{ borderColor: "#DC2626", color: "#B91C1C", background: "#FEF2F2", fontWeight: 700, padding: "3px 9px", fontSize: "0.74rem" }}
                                disabled={saving}
                                onClick={() => handleToggleCandidateEditLink(ap, false)}
                              >
                                🔒 Close Edit Link
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="mat-btn mat-btn-outline mat-btn-sm"
                                style={{ borderColor: "#059669", color: "#047857", background: "#ECFDF5", fontWeight: 700, padding: "3px 9px", fontSize: "0.74rem" }}
                                disabled={saving}
                                onClick={() => handleToggleCandidateEditLink(ap, true)}
                              >
                                🔓 Open Edit Link
                              </button>
                            )}
                          </div>

                          {(ap.mobile || ap.alternateMobile) && (
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 7 }}>
                              {ap.mobile && (
                                <button
                                  type="button"
                                  onClick={() => setEditLinkTargetMobile(ap.mobile)}
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 999,
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    border: editLinkTargetMobile === ap.mobile ? "1.5px solid #5B21B6" : "1px solid #CBD5E1",
                                    background: editLinkTargetMobile === ap.mobile ? "#EDE9FE" : "#FFFFFF",
                                    color: "#334155"
                                  }}
                                >
                                  📞 Primary: {ap.mobile}
                                </button>
                              )}
                              {ap.alternateMobile && (
                                <button
                                  type="button"
                                  onClick={() => setEditLinkTargetMobile(ap.alternateMobile)}
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 999,
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    border: editLinkTargetMobile === ap.alternateMobile ? "1.5px solid #5B21B6" : "1px solid #CBD5E1",
                                    background: editLinkTargetMobile === ap.alternateMobile ? "#EDE9FE" : "#FFFFFF",
                                    color: "#334155"
                                  }}
                                >
                                  📱 {ap.alternateMobileRelation || "Alt"}: {ap.alternateMobile}
                                </button>
                              )}
                            </div>
                          )}

                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                            <input
                              type="tel"
                              className="mat-input"
                              style={{ flex: 1, minWidth: 150, padding: "6px 10px", fontSize: "0.82rem", background: "#FFFFFF" }}
                              value={editLinkTargetMobile}
                              onChange={(e) => setEditLinkTargetMobile(e.target.value)}
                              placeholder="Enter mobile number to share link..."
                            />
                            <button
                              type="button"
                              className="mat-btn mat-btn-success mat-btn-sm"
                              disabled={saving || !String(editLinkTargetMobile || "").replace(/\D/g, "")}
                              onClick={async () => {
                                await handleSendCandidateEditLinkWhatsApp(ap, editLinkTargetMobile);
                                closePopup();
                              }}
                              title="Send private edit link to the entered mobile number on WhatsApp"
                            >
                              💬 Share on WA
                            </button>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              style={{ borderColor: "#7C3AED", color: "#5B21B6", background: "#FFFFFF", fontWeight: 700 }}
                              disabled={saving}
                              onClick={async () => {
                                await handleCopyCandidateEditLink(ap);
                                closePopup();
                              }}
                              title="Copy private edit link"
                            >
                              🔗 Copy Link
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* ── TAB 4B: ADMIN 3-COLUMN MATCHMAKING WORKSPACE ── */}
            {isAdmin && activeTab === "adminMatcher" && (
              <>
                {/* Compact Primary Filter Bar + Collapsible "More Filters" for All Remaining Columns */}
                <div className="mat-card mat-matcher-filters-card" style={{ marginBottom: 14, padding: "14px 18px" }}>
                  <h3 className="mat-card-title mat-matcher-filters-head" style={{ marginBottom: matcherOpenSections.filters ? 12 : -14 }}>
                    <span>💘 {t.tabAdminMatcher} — Side-by-Side Comparison</span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <button
                        type="button"
                        className="mat-btn mat-btn-outline mat-btn-sm"
                        style={{ padding: "4px 9px", fontSize: "0.75rem" }}
                        disabled={refreshing}
                        onClick={handleRefreshData}
                        title="Refresh latest profiles from server"
                      >
                        {refreshing ? "⏳ Refreshing..." : `🔄 ${lang === "gu" ? "રિફ્રેશ" : "Refresh"}`}
                      </button>
                      <button
                        type="button"
                        className="mat-btn mat-btn-outline mat-btn-sm"
                        style={{ padding: "4px 9px", fontSize: "0.75rem" }}
                        onClick={() =>
                          setMatcherOpenSections((prev) => ({ ...prev, filters: !prev.filters }))
                        }
                      >
                        {matcherOpenSections.filters ? "▾ Hide Filters" : "▸ Show Filters"}
                      </button>
                      <button
                        type="button"
                        className="mat-btn mat-btn-outline mat-btn-sm"
                        style={{ padding: "4px 9px", fontSize: "0.75rem" }}
                        onClick={() =>
                          setMatcherOpenSections({ filters: true, base: true, list: true, target: true })
                        }
                      >
                        ▾ Expand All
                      </button>
                      <button
                        type="button"
                        className="mat-btn mat-btn-outline mat-btn-sm"
                        style={{ padding: "4px 9px", fontSize: "0.75rem" }}
                        onClick={() =>
                          setMatcherOpenSections({ filters: false, base: false, list: false, target: false })
                        }
                      >
                        ▸ Collapse All
                      </button>
                      {matcherOpenSections.filters && (
                        <>
                          <button
                            type="button"
                            className={`mat-btn mat-btn-sm ${
                              showMoreMatchFilters || moreMatchFiltersActiveCount > 0 ? "mat-btn-primary" : "mat-btn-teal"
                            }`}
                            onClick={() => setShowMoreMatchFilters((prev) => !prev)}
                          >
                            🎛️ {showMoreMatchFilters ? "Hide More Filters" : "More Filters"}
                            {moreMatchFiltersActiveCount > 0 && ` (${moreMatchFiltersActiveCount})`}
                          </button>
                          <button className="mat-btn mat-btn-outline mat-btn-sm" onClick={resetMatchFilters}>
                            ↺ {t.clearFilters}
                          </button>
                        </>
                      )}
                    </div>
                  </h3>

                  {!matcherOpenSections.filters && (
                    <div style={{ fontSize: "0.78rem", color: "#475569", marginTop: 6 }}>
                      Base: <strong>{matchBaseProfile ? `${matchBaseProfile.profileId} — ${matchBaseProfile.fullName}` : "None"}</strong> •{" "}
                      <strong>{matchCandidates.length}</strong> proposed matches
                    </div>
                  )}

                  {matcherOpenSections.filters && (
                    <>
                      {/* Primary Compact Row (1 clean row so 3 columns stay visible!) */}
                  <div className="mat-filter-row" style={{ marginBottom: 10 }}>
                    <div className="mat-field" style={{ gridColumn: "span 2" }}>
                      <label className="mat-label">1. Select Base Candidate (Column 1)</label>
                      <SearchableCandidateSelect
                        profiles={store.profiles || []}
                        value={matchBaseProfile?.profileId || ""}
                        yrsLabel={t.yrs}
                        onChange={(nextId) => {
                          setMatchBaseId(nextId);
                          setMatchSelectedId("");
                          setMatchCheckedIds([]);
                        }}
                      />
                    </div>

                    <div className="mat-field">
                      <label className="mat-label">Match Gender</label>
                      <select
                        className="mat-select"
                        value={matchGender}
                        onChange={(e) => setMatchGender(e.target.value)}
                      >
                        <option value="Opposite">
                          Opposite ({matchBaseProfile?.gender === "Male" ? "Female" : "Male"})
                        </option>
                        <option value="Male">{t.genderMale}</option>
                        <option value="Female">{t.genderFemale}</option>
                        <option value="All">{t.genderAll}</option>
                      </select>
                    </div>

                    <MultiSelectFilter
                      label={t.surnameFilter}
                      options={adminFacets.surnames}
                      selected={matchSurnames}
                      onChange={setMatchSurnames}
                      allLabel={t.allSurnames}
                    />

                    <MultiSelectFilter
                      label={t.education}
                      options={adminFacets.educations}
                      selected={matchEducations}
                      onChange={setMatchEducations}
                      allLabel={t.allMarital}
                    />

                    <MultiSelectFilter
                      label={t.city}
                      options={adminFacets.cities}
                      selected={matchCities}
                      onChange={setMatchCities}
                      allLabel={t.allMarital}
                    />

                    <div className="mat-field">
                      <label className="mat-label">Search</label>
                      <input
                        className="mat-input"
                        placeholder="Name, ID, Mobile..."
                        value={matchSearch}
                        onChange={(e) => setMatchSearch(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Collapsible "More Filters" Panel — Every Remaining Profile Column */}
                  {showMoreMatchFilters && (
                    <div
                      style={{
                        background: "#F8FAFC",
                        border: "1px solid #CBD5E1",
                        borderRadius: 10,
                        padding: 14,
                        marginBottom: 10
                      }}
                    >
                      <div
                        style={{
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          color: "#0D4B5E",
                          marginBottom: 10,
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center"
                        }}
                      >
                        <span>🎛️ Additional Column Filters (Multi-Select)</span>
                        <button
                          type="button"
                          className="mat-ms-link"
                          onClick={() => setShowMoreMatchFilters(false)}
                        >
                          Done ▲
                        </button>
                      </div>

                      <div className="mat-filter-row">
                        <MultiSelectFilter
                          label={t.occupation}
                          options={adminFacets.occupations}
                          selected={matchOccupations}
                          onChange={setMatchOccupations}
                          allLabel={t.allMarital}
                        />

                        <MultiSelectFilter
                          label={t.nativeVillage}
                          options={adminFacets.villages}
                          selected={matchVillages}
                          onChange={setMatchVillages}
                          allLabel={t.allMarital}
                        />

                        <MultiSelectFilter
                          label={t.maritalFilter}
                          options={adminFacets.maritals}
                          selected={matchMaritals}
                          onChange={setMatchMaritals}
                          allLabel={t.allMarital}
                        />

                        <MultiSelectFilter
                          label={t.lblDiet}
                          options={adminFacets.diets}
                          selected={matchDiets}
                          onChange={setMatchDiets}
                          allLabel={t.allMarital}
                        />

                        <MultiSelectFilter
                          label={t.height}
                          options={adminFacets.heights}
                          selected={matchHeights}
                          onChange={setMatchHeights}
                          allLabel={t.allMarital}
                        />

                        <MultiSelectFilter
                          label={t.mosal}
                          options={adminFacets.mosals}
                          selected={matchMosals}
                          onChange={setMatchMosals}
                          allLabel={t.allMarital}
                        />

                        <MultiSelectFilter
                          label={t.lblGotra}
                          options={adminFacets.gotras}
                          selected={matchGotras}
                          onChange={setMatchGotras}
                          allLabel={t.allMarital}
                        />

                        <MultiSelectFilter
                          label={t.lblCompany}
                          options={adminFacets.companies}
                          selected={matchCompanies}
                          onChange={setMatchCompanies}
                          allLabel={t.allMarital}
                        />

                        <MultiSelectFilter
                          label={t.lblIncome}
                          options={adminFacets.incomes}
                          selected={matchIncomes}
                          onChange={setMatchIncomes}
                          allLabel={t.allMarital}
                        />

                        <MultiSelectFilter
                          label={t.lblManagedBy}
                          options={adminFacets.managedBys}
                          selected={matchManagedBys}
                          onChange={setMatchManagedBys}
                          allLabel={t.allMarital}
                        />

                        <div className="mat-field">
                          <label className="mat-label">{t.minAge}</label>
                          <input
                            type="number"
                            min="18"
                            max="80"
                            className="mat-input"
                            placeholder="18"
                            value={matchMinAge}
                            onChange={(e) => {
                              setMatchAgeBuckets([]);
                              setMatchMinAge(e.target.value);
                            }}
                          />
                        </div>

                        <div className="mat-field">
                          <label className="mat-label">{t.maxAge}</label>
                          <input
                            type="number"
                            min="18"
                            max="80"
                            className="mat-input"
                            placeholder="45"
                            value={matchMaxAge}
                            onChange={(e) => {
                              setMatchAgeBuckets([]);
                              setMatchMaxAge(e.target.value);
                            }}
                          />
                        </div>

                        <div className="mat-field">
                          <label className="mat-label">Location / NRI</label>
                          <select
                            className="mat-select"
                            value={matchNriFilter}
                            onChange={(e) => setMatchNriFilter(e.target.value)}
                          >
                            <option value="All">All Locations</option>
                            <option value="India">India Only</option>
                            <option value="NRI">NRI Only</option>
                          </select>
                        </div>

                        <div className="mat-field">
                          <label className="mat-label">{t.status}</label>
                          <select
                            className="mat-select"
                            value={matchStatusFilter}
                            onChange={(e) => setMatchStatusFilter(e.target.value)}
                          >
                            <option value="approved">{t.statusApproved} Only</option>
                            <option value="all">All Statuses</option>
                            <option value="pending">{t.statusPending}</option>
                            <option value="engaged_app">🤝 Engaged (Portal)</option>
                            <option value="engaged_outside">🌐 Engaged (Outside)</option>
                            <option value="married">{t.statusMarried}</option>
                          </select>
                        </div>

                        <div className="mat-field">
                          <label className="mat-label">Payment Mode</label>
                          <select
                            className="mat-select"
                            value={matchPaymentFilter}
                            onChange={(e) => setMatchPaymentFilter(e.target.value)}
                          >
                            <option value="All">All</option>
                            <option value="free">Free</option>
                            <option value="paid">Paid</option>
                          </select>
                        </div>

                        <div className="mat-field">
                          <label className="mat-label">Profile Photo</label>
                          <select
                            className="mat-select"
                            value={matchPhotoFilter}
                            onChange={(e) => setMatchPhotoFilter(e.target.value)}
                          >
                            <option value="All">All</option>
                            <option value="with">With Photo Only</option>
                            <option value="without">Without Photo</option>
                          </select>
                        </div>

                        {expandedCustomDescriptors
                          .filter((desc) => desc.filterable)
                          .map((desc) => {
                            const optsMap = new Map();
                            for (const p of store.profiles || []) {
                              const raw = p.customFields?.[desc.key];
                              if (raw === undefined || raw === null || raw === "") continue;
                              const vals = Array.isArray(raw)
                                ? raw
                                : [typeof raw === "boolean" ? (raw ? "Yes" : "No") : String(raw).trim()];
                              for (const item of vals) {
                                const str = String(item || "").trim();
                                if (!str) continue;
                                const key = str.toUpperCase();
                                if (!optsMap.has(key)) optsMap.set(key, { value: str, label: str, count: 0 });
                                optsMap.get(key).count++;
                              }
                            }
                            const opts = Array.from(optsMap.values()).sort((a, b) => a.label.localeCompare(b.label));
                            return (
                              <MultiSelectFilter
                                key={desc.key}
                                label={lang === "gu" ? desc.labelGu || desc.labelEn : desc.labelEn}
                                options={opts}
                                selected={matchCustomFilters[desc.key] || []}
                                onChange={(vals) =>
                                  setMatchCustomFilters((prev) => ({ ...prev, [desc.key]: vals }))
                                }
                                allLabel={t.allMarital}
                              />
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Quick Multi-Select Age Bracket Pills + Exclude Same Surname Toggle */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 10
                    }}
                  >
                    <div className="mat-age-pill-row" style={{ marginTop: 0 }}>
                      <button
                        type="button"
                        className={`mat-age-pill ${matchAgeBuckets.length === 0 && !matchMinAge && !matchMaxAge ? "active" : ""}`}
                        onClick={() => {
                          setMatchAgeBuckets([]);
                          setMatchMinAge("");
                          setMatchMaxAge("");
                        }}
                      >
                        {t.ageAll}
                      </button>
                      {AGE_BUCKETS.map((b) => {
                        const isActive = matchAgeBuckets.includes(b.id);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            className={`mat-age-pill ${isActive ? "active" : ""}`}
                            onClick={() => {
                              setMatchMinAge("");
                              setMatchMaxAge("");
                              setMatchAgeBuckets((prev) =>
                                prev.includes(b.id) ? prev.filter((x) => x !== b.id) : [...prev, b.id]
                              );
                            }}
                          >
                            {isActive ? "✓ " : ""}
                            {b.label} {t.yrs}
                          </button>
                        );
                      })}
                    </div>

                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: "0.8rem",
                        fontWeight: 700,
                        color: "#0D4B5E",
                        cursor: "pointer"
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={matchExcludeSameSurname}
                        onChange={(e) => setMatchExcludeSameSurname(e.target.checked)}
                      />
                      Exclude Same Surname {matchBaseProfile?.surname ? `(${matchBaseProfile.surname})` : ""}
                    </label>
                  </div>
                    </>
                  )}
                </div>

                {/* 3-Column Comparison Grid */}
                <div className="mat-matcher-grid">
                  {/* COLUMN 1: SELECTED BASE CANDIDATE */}
                  <div className="mat-matcher-col base-col">
                    <div
                      className="mat-matcher-col-head"
                      style={{ cursor: "pointer" }}
                      onClick={() =>
                        setMatcherOpenSections((prev) => ({ ...prev, base: !prev.base }))
                      }
                    >
                      <span className="mat-matcher-col-title">
                        {matcherOpenSections.base ? "▾" : "▸"} 1️⃣ Selected Candidate
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        {matchBaseProfile && (
                          <span className="mat-badge male">{matchBaseProfile.profileId}</span>
                        )}
                        <button
                          type="button"
                          className="mat-btn mat-btn-outline mat-btn-sm"
                          style={{ padding: "2px 8px", fontSize: "0.72rem" }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMatcherOpenSections((prev) => ({ ...prev, base: !prev.base }));
                          }}
                        >
                          {matcherOpenSections.base ? "Collapse" : "Expand"}
                        </button>
                      </div>
                    </div>
                    {matcherOpenSections.base ? (
                      matchBaseProfile ? (
                        renderFullProfileSheet(matchBaseProfile)
                      ) : (
                        <div style={{ padding: 30, textAlign: "center", color: "#64748B" }}>
                          No candidate selected.
                        </div>
                      )
                    ) : (
                      <div style={{ padding: "10px 14px", fontSize: "0.8rem", color: "#475569", background: "#F8FAFC" }}>
                        {matchBaseProfile ? (
                          <>
                            <strong>{matchBaseProfile.fullName}</strong> • {calculateAge(matchBaseProfile.dob) ?? "-"} {t.yrs}
                            {matchBaseProfile.city ? ` • ${matchBaseProfile.city}` : ""}
                          </>
                        ) : (
                          "No candidate selected."
                        )}
                      </div>
                    )}
                  </div>

                  {/* COLUMN 2: PROPOSED SELECTION BOXES */}
                  <div className="mat-matcher-col list-col">
                    <div
                      className="mat-matcher-col-head"
                      style={{ cursor: "pointer" }}
                      onClick={() =>
                        setMatcherOpenSections((prev) => ({ ...prev, list: !prev.list }))
                      }
                    >
                      <span className="mat-matcher-col-title">
                        {matcherOpenSections.list ? "▾" : "▸"} 2️⃣ Proposed Matches
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span className="mat-badge pending">{matchCandidates.length} Found</span>
                        <button
                          type="button"
                          className="mat-btn mat-btn-outline mat-btn-sm"
                          style={{ padding: "2px 8px", fontSize: "0.72rem" }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMatcherOpenSections((prev) => ({ ...prev, list: !prev.list }));
                          }}
                        >
                          {matcherOpenSections.list ? "Collapse" : "Expand"}
                        </button>
                      </div>
                    </div>

                    {matcherOpenSections.list && (
                    <>
                    {/* Multi-Select & WhatsApp Batch Send Toolbar */}
                    {matchCandidates.length > 0 && matchBaseProfile && (
                      <div
                        style={{
                          padding: "8px 10px",
                          background: "#FEF9E7",
                          borderBottom: "1px solid #FDE68A",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "#92400E" }}>
                            ☑ {checkedMatchProfiles.length} selected for {matchBaseProfile.fullName?.split(" ")[0] || matchBaseProfile.profileId}
                          </span>
                          <div style={{ display: "inline-flex", gap: 4 }}>
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              style={{ padding: "2px 7px", fontSize: "0.7rem" }}
                              onClick={() => setMatchCheckedIds(matchCandidates.map((c) => c.profileId))}
                            >
                              Select All
                            </button>
                            {checkedMatchProfiles.length > 0 && (
                              <button
                                type="button"
                                className="mat-btn mat-btn-outline mat-btn-sm"
                                style={{ padding: "2px 7px", fontSize: "0.7rem" }}
                                onClick={() => setMatchCheckedIds([])}
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="mat-btn mat-btn-success mat-btn-sm"
                            style={{ flex: 1, minWidth: 115, padding: "5px 8px", fontSize: "0.74rem", justifyContent: "center" }}
                            disabled={checkedMatchProfiles.length === 0}
                            title={
                              checkedMatchProfiles.length === 0
                                ? "Tick 1 or more Proposed Matches below first"
                                : `Send ${checkedMatchProfiles.length} selected match(es) to ${matchBaseProfile.fullName} on WhatsApp as text`
                            }
                            onClick={() => handleSendMatchesWhatsAppText(checkedMatchProfiles)}
                          >
                            💬 WhatsApp Text ({checkedMatchProfiles.length})
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-teal mat-btn-sm"
                            style={{ flex: 1, minWidth: 105, padding: "5px 8px", fontSize: "0.74rem", justifyContent: "center" }}
                            disabled={checkedMatchProfiles.length === 0}
                            title={
                              checkedMatchProfiles.length === 0
                                ? "Tick 1 or more Proposed Matches below first"
                                : `Send ${checkedMatchProfiles.length} selected match(es) to ${matchBaseProfile.fullName} as combined PDF`
                            }
                            onClick={() => handleSendMatchesWhatsAppPdf(checkedMatchProfiles)}
                          >
                            📄 Send PDF ({checkedMatchProfiles.length})
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ flex: 1, minWidth: 105, padding: "5px 8px", fontSize: "0.74rem", justifyContent: "center", borderColor: "#B45309", color: "#92400E", background: "#FFFBEB", fontWeight: 700 }}
                            disabled={checkedMatchProfiles.length === 0}
                            title={
                              checkedMatchProfiles.length === 0
                                ? "Tick 1 or more Proposed Matches below first"
                                : `Send ${checkedMatchProfiles.length} selected match(es) to ${matchBaseProfile.fullName} as Biodata Image(s)`
                            }
                            onClick={() => handleSendMatchesWhatsAppImage(checkedMatchProfiles)}
                          >
                            🖼️ Send Image ({checkedMatchProfiles.length})
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ flex: 1, minWidth: 105, padding: "5px 8px", fontSize: "0.74rem", justifyContent: "center", borderColor: "#7C3AED", color: "#5B21B6", background: "#F5F3FF", fontWeight: 700 }}
                            disabled={checkedMatchProfiles.length === 0 || saving}
                            title="Log selected match(es) as Shortlisted / Informed without opening WhatsApp"
                            onClick={async () => {
                              await handleLogMatchProposals(matchBaseProfile, checkedMatchProfiles, "Shortlisted / Manual");
                              flashMatchShareNotice(`📌 Logged ${checkedMatchProfiles.length} shortlisted proposal(s) for ${matchBaseProfile.fullName} in Dashboard Tracker!`);
                            }}
                          >
                            📌 Shortlist &amp; Log ({checkedMatchProfiles.length})
                          </button>
                        </div>
                        {matchShareNotice && (
                          <div
                            style={{
                              fontSize: "0.72rem",
                              background: "#DCFCE7",
                              color: "#166534",
                              border: "1px solid #86EFAC",
                              borderRadius: 6,
                              padding: "5px 8px",
                              lineHeight: 1.35
                            }}
                          >
                            {matchShareNotice}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="mat-matcher-list">
                      {matchCandidates.length === 0 ? (
                        <div style={{ padding: 26, textAlign: "center", color: "#64748B", fontSize: "0.82rem" }}>
                          No matching candidates for current filters. Try adjusting Age, Surname, or Status filters above.
                        </div>
                      ) : (
                        matchCandidates.map((cand) => {
                          const age = calculateAge(cand.dob);
                          const isSelected = matchSelectedProfile?.profileId === cand.profileId;
                          const isChecked = matchCheckedIds.includes(cand.profileId);
                          return (
                            <div
                              key={cand.profileId}
                              role="button"
                              tabIndex={0}
                              className={`mat-match-box ${isSelected ? "selected" : ""}`}
                              style={
                                isChecked
                                  ? { boxShadow: "0 0 0 2px #16A34A", borderColor: "#16A34A" }
                                  : undefined
                              }
                              onClick={() => {
                                setMatchSelectedId(cand.profileId);
                                setMatcherOpenSections((prev) => ({ ...prev, target: true }));
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setMatchSelectedId(cand.profileId);
                                  setMatcherOpenSections((prev) => ({ ...prev, target: true }));
                                }
                              }}
                            >
                              <div className="mat-match-box-top">
                                <label
                                  onClick={(e) => e.stopPropagation()}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    cursor: "pointer",
                                    padding: "2px 2px 2px 0",
                                    flexShrink: 0
                                  }}
                                  title="Select this match to send via WhatsApp"
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleMatchChecked(cand.profileId)}
                                    style={{ width: 17, height: 17, accentColor: "#16A34A", cursor: "pointer" }}
                                  />
                                </label>
                                {cand.photo ? (
                                  <img src={cand.photo} alt={cand.fullName} className="mat-thumb" />
                                ) : (
                                  <div
                                    className="mat-thumb"
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      background: "#F1F5F9",
                                      fontSize: "1.1rem",
                                      flexShrink: 0
                                    }}
                                  >
                                    {cand.gender === "Female" ? "👩" : "👨"}
                                  </div>
                                )}
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="mat-match-box-name">{cand.fullName}</div>
                                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 2 }}>
                                    <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "#0D4B5E" }}>
                                      {cand.profileId}
                                    </span>
                                    <span style={{ fontSize: "0.7rem", color: "#64748B" }}>
                                      • {age ?? "-"} {t.yrs} {cand.height ? `• ${cand.height}` : ""}
                                    </span>
                                    {isChecked && (
                                      <span
                                        style={{
                                          fontSize: "0.65rem",
                                          fontWeight: 700,
                                          background: "#DCFCE7",
                                          color: "#15803D",
                                          padding: "1px 5px",
                                          borderRadius: 999
                                        }}
                                      >
                                        ✓ Selected
                                      </span>
                                    )}
                                    {(() => {
                                      const existingProp = (store.matchProposals || []).find(
                                        (mp) =>
                                          mp.toProfileId === matchBaseProfile?.profileId &&
                                          mp.proposedProfileId === cand.profileId
                                      );
                                      if (!existingProp) return null;
                                      const resp = existingProp.response || "pending";
                                      const stStyle =
                                        resp === "yes"
                                          ? { bg: "#DCFCE7", color: "#166534", txt: "✅ Yes" }
                                          : resp === "no"
                                          ? { bg: "#FEE2E2", color: "#991B1B", txt: "❌ No" }
                                          : resp === "on_hold"
                                          ? { bg: "#E0F2FE", color: "#0369A1", txt: "⏸️ Hold" }
                                          : { bg: "#FEF3C7", color: "#92400E", txt: "📤 Sent" };
                                      return (
                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                          <span
                                            title={existingProp.responseComment || `Proposed via ${existingProp.channel || "Manual"}`}
                                            style={{
                                              fontSize: "0.65rem",
                                              fontWeight: 700,
                                              background: stStyle.bg,
                                              color: stStyle.color,
                                              padding: "1px 6px",
                                              borderRadius: 999
                                            }}
                                          >
                                            {stStyle.txt}
                                          </span>
                                          <button
                                            type="button"
                                            disabled={saving}
                                            title={`Unshortlist ${cand.fullName} from ${matchBaseProfile?.fullName}`}
                                            onClick={async (e) => {
                                              e.stopPropagation();
                                              if (!window.confirm(`Unshortlist ${cand.fullName} (${cand.profileId}) from ${matchBaseProfile?.fullName}?`)) return;
                                              await handleDeleteMatchProposal(existingProp.id);
                                              flashMatchShareNotice(`✖️ Unshortlisted ${cand.fullName} from ${matchBaseProfile?.fullName}.`);
                                            }}
                                            style={{
                                              border: "1px solid #FCA5A5",
                                              background: "#FEF2F2",
                                              color: "#B91C1C",
                                              borderRadius: 999,
                                              padding: "0px 5px",
                                              fontSize: "0.64rem",
                                              fontWeight: 800,
                                              cursor: "pointer",
                                              lineHeight: 1.4
                                            }}
                                          >
                                            ✕
                                          </button>
                                        </span>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </div>
                              <div className="mat-match-box-meta">
                                <div>🎓 {cand.education || "-"}</div>
                                <div>💼 {cand.occupation || "-"}</div>
                                <div>
                                  📍 {cand.city || "-"} {cand.nativeVillage ? `(${cand.nativeVillage})` : ""}
                                  {cand.isNri && (
                                    <span className="mat-badge pending" style={{ marginLeft: 4, fontSize: "0.65rem" }}>
                                      NRI
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                    </>
                    )}
                  </div>

                  {/* COLUMN 3: FULL DETAILS OF CLICKED PROPOSED MATCH */}
                  <div className="mat-matcher-col target-col">
                    <div
                      className="mat-matcher-col-head"
                      style={{ cursor: "pointer" }}
                      onClick={() =>
                        setMatcherOpenSections((prev) => ({ ...prev, target: !prev.target }))
                      }
                    >
                      <span className="mat-matcher-col-title">
                        {matcherOpenSections.target ? "▾" : "▸"} 3️⃣ Proposed Match Details
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        {matchSelectedProfile && (
                          <span className="mat-badge approved">{matchSelectedProfile.profileId}</span>
                        )}
                        <button
                          type="button"
                          className="mat-btn mat-btn-outline mat-btn-sm"
                          style={{ padding: "2px 8px", fontSize: "0.72rem" }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMatcherOpenSections((prev) => ({ ...prev, target: !prev.target }));
                          }}
                        >
                          {matcherOpenSections.target ? "Collapse" : "Expand"}
                        </button>
                      </div>
                    </div>

                    {!matcherOpenSections.target && (
                      <div style={{ padding: "10px 14px", fontSize: "0.8rem", color: "#475569", background: "#F8FAFC" }}>
                        {matchSelectedProfile ? (
                          <>
                            <strong>{matchSelectedProfile.fullName}</strong> • {calculateAge(matchSelectedProfile.dob) ?? "-"} {t.yrs}
                            {matchSelectedProfile.city ? ` • ${matchSelectedProfile.city}` : ""}
                          </>
                        ) : (
                          "Tap any proposed match to view details."
                        )}
                      </div>
                    )}

                    {matcherOpenSections.target && (
                    <>
                    {matchBaseProfile && matchSelectedProfile && (() => {
                      const age1 = calculateAge(matchBaseProfile.dob);
                      const age2 = calculateAge(matchSelectedProfile.dob);
                      const ageDiff = age1 !== null && age2 !== null ? Math.abs(age1 - age2) : null;
                      const diffSurname =
                        (matchBaseProfile.surname || "").trim().toUpperCase() !==
                        (matchSelectedProfile.surname || "").trim().toUpperCase();
                      const sameCity =
                        matchBaseProfile.city &&
                        matchSelectedProfile.city &&
                        matchBaseProfile.city.trim().toLowerCase() === matchSelectedProfile.city.trim().toLowerCase();
                      const sameMarital = matchBaseProfile.maritalStatus === matchSelectedProfile.maritalStatus;

                      return (
                        <div className="mat-compat-strip">
                          {ageDiff !== null && (
                            <span className={`mat-compat-pill ${ageDiff > 6 ? "warn" : ""}`}>
                              🎂 Age Gap: {ageDiff} {t.yrs}
                            </span>
                          )}
                          <span className={`mat-compat-pill ${diffSurname ? "" : "warn"}`}>
                            {diffSurname ? "✓ Different Surname" : "⚠️ Same Surname"}
                          </span>
                          {sameCity && <span className="mat-compat-pill">✓ Same City ({matchSelectedProfile.city})</span>}
                          {sameMarital && <span className="mat-compat-pill">✓ {matchSelectedProfile.maritalStatus}</span>}
                        </div>
                      );
                    })()}

                    {matchBaseProfile && matchSelectedProfile && (
                      <div
                        style={{
                          padding: "8px 12px",
                          background: "#ECFDF5",
                          borderBottom: "1px solid #A7F3D0",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          flexWrap: "wrap"
                        }}
                      >
                        <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "#065F46", width: "100%" }}>
                          📤 Send {matchSelectedProfile.profileId} to {matchBaseProfile.fullName}:
                        </span>
                        <div style={{ display: "flex", gap: 5, flexWrap: "nowrap", overflowX: "auto", width: "100%", paddingBottom: 2 }}>
                          <button
                            type="button"
                            className="mat-btn mat-btn-success mat-btn-sm"
                            style={{ padding: "4px 8px", fontSize: "0.72rem", whiteSpace: "nowrap" }}
                            onClick={() => handleSendMatchesWhatsAppText([matchSelectedProfile])}
                            title="Send as WhatsApp Text & log proposal"
                          >
                            💬 WA Text
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-teal mat-btn-sm"
                            style={{ padding: "4px 8px", fontSize: "0.72rem", whiteSpace: "nowrap" }}
                            onClick={() => handleSendMatchesWhatsAppPdf([matchSelectedProfile])}
                            title="Send as Bilingual PDF & log proposal"
                          >
                            📄 PDF
                          </button>
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ padding: "4px 8px", fontSize: "0.72rem", borderColor: "#B45309", color: "#92400E", background: "#FFFBEB", fontWeight: 700, whiteSpace: "nowrap" }}
                            onClick={() => handleSendMatchesWhatsAppImage([matchSelectedProfile])}
                            title="Send Biodata as Image on WhatsApp (visible directly in chat) & log proposal"
                          >
                            🖼️ Image
                          </button>
                          {(() => {
                            const existingCol3Prop = (store.matchProposals || []).find(
                              (mp) =>
                                mp.toProfileId === matchBaseProfile?.profileId &&
                                mp.proposedProfileId === matchSelectedProfile?.profileId
                            );
                            if (existingCol3Prop) {
                              return (
                                <button
                                  type="button"
                                  className="mat-btn mat-btn-outline mat-btn-sm"
                                  style={{ padding: "4px 8px", fontSize: "0.72rem", borderColor: "#DC2626", color: "#B91C1C", background: "#FEF2F2", fontWeight: 700, whiteSpace: "nowrap" }}
                                  disabled={saving}
                                  onClick={async () => {
                                    if (!window.confirm(`Unshortlist ${matchSelectedProfile.fullName} from ${matchBaseProfile.fullName}?`)) return;
                                    await handleDeleteMatchProposal(existingCol3Prop.id);
                                    flashMatchShareNotice(`✖️ Unshortlisted ${matchSelectedProfile.fullName} from ${matchBaseProfile.fullName}.`);
                                  }}
                                  title="Remove this candidate from the shortlist / Proposal Tracker"
                                >
                                  ✖️ Unshortlist
                                </button>
                              );
                            }
                            return (
                              <button
                                type="button"
                                className="mat-btn mat-btn-outline mat-btn-sm"
                                style={{ padding: "4px 8px", fontSize: "0.72rem", borderColor: "#7C3AED", color: "#5B21B6", background: "#F5F3FF", fontWeight: 700, whiteSpace: "nowrap" }}
                                disabled={saving}
                                onClick={async () => {
                                  await handleLogMatchProposals(matchBaseProfile, [matchSelectedProfile], "Shortlisted / Manual");
                                  flashMatchShareNotice(`📌 Shortlisted ${matchSelectedProfile.fullName} for ${matchBaseProfile.fullName} in Proposals Tracker!`);
                                }}
                                title="Log this match as Shortlisted / Informed in Proposal Tracker"
                              >
                                📌 Shortlist
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            className="mat-btn mat-btn-outline mat-btn-sm"
                            style={{ padding: "4px 8px", fontSize: "0.72rem", borderColor: "#0D9488", color: "#0F766E", fontWeight: 700, whiteSpace: "nowrap" }}
                            title="Mark both candidates as Engaged (Portal Match) and move to Closed section"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Mark BOTH ${matchBaseProfile.profileId} (${matchBaseProfile.fullName}) and ${matchSelectedProfile.profileId} (${matchSelectedProfile.fullName}) as Engaged via Portal Match (Unavailable)?`
                                )
                              ) {
                                handleCloseCandidateProfile({
                                  candidateId: matchBaseProfile.profileId,
                                  type: "engaged_app",
                                  partnerId: matchSelectedProfile.profileId,
                                  date: new Date().toISOString().slice(0, 10),
                                  note: "Matched via Matchmaking View"
                                });
                              }
                            }}
                          >
                            🤝 Engaged
                          </button>
                        </div>
                      </div>
                    )}

                    {matchSelectedProfile ? (
                      renderFullProfileSheet(matchSelectedProfile, { compactActions: true })
                    ) : (
                      <div style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: "0.86rem" }}>
                        Click any candidate box in Column 2 to view complete side-by-side details here.
                      </div>
                    )}
                    </>
                    )}
                  </div>
                </div>

                {/* Quick link to open the separate Proposals Tracker tab */}
                <div
                  style={{
                    marginTop: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 10,
                    background: "#F5F3FF",
                    border: "1.5px solid #DDD6FE",
                    borderRadius: 12,
                    padding: "10px 14px"
                  }}
                >
                  <span style={{ fontSize: "0.84rem", fontWeight: 700, color: "#5B21B6" }}>
                    🤝 Track shortlisted proposals, responses &amp; confirmations in the dedicated Proposals Tracker tab.
                  </span>
                  <button
                    type="button"
                    className="mat-btn mat-btn-primary mat-btn-sm"
                    onClick={() => setActiveTab("adminProposals")}
                  >
                    🤝 Open Proposals Tracker ({(store.matchProposals || []).length})
                  </button>
                </div>
              </>
            )}

            {/* ── TAB 4B1: DEDICATED ADMIN PROPOSALS TRACKER TAB ── */}
            {isAdmin && activeTab === "adminProposals" && (
              <MatchProposalsTracker
                proposals={store.matchProposals || []}
                profiles={store.profiles || []}
                initialCandidateId={matchBaseProfile?.profileId || ""}
                saving={saving}
                refreshing={refreshing}
                onRefresh={handleRefreshData}
                onUpdateProposal={handleUpdateMatchProposal}
                onDeleteProposal={handleDeleteMatchProposal}
                onProposeReverse={(toProf, propProf) => handleLogMatchProposals(toProf, [propProf], "Shortlisted / Two-Way")}
                onConfirmMatch={handleCloseCandidateProfile}
                onViewProfile={(prof) => setAdminViewProfile(prof)}
                onLoadTestProfiles={handleLoad5x5TestProfiles}
                onOpenMatchmakingFor={(prof) => {
                  setMatchBaseId(prof.profileId);
                  setActiveTab("adminMatcher");
                }}
              />
            )}

            {/* ── TAB 4B2: ADMIN CLOSED / ENGAGED STATUS (2 PARTS: PORTAL MATCH vs OUTSIDE LIST) ── */}
            {isAdmin && activeTab === "adminClosed" && (() => {
              const allProfs = store.profiles || [];
              const availableForClose = allProfs.filter(
                (p) => p.status === "approved" || p.status === "pending"
              );
              const selectedPrimary = allProfs.find((p) => p.profileId === closedCandidateId) || null;
              const partnerOptions = allProfs
                .filter((p) => p.profileId !== closedCandidateId && (p.status === "approved" || p.status === "pending"))
                .sort((a, b) => {
                  if (selectedPrimary?.gender) {
                    const aOpp = a.gender !== selectedPrimary.gender ? 0 : 1;
                    const bOpp = b.gender !== selectedPrimary.gender ? 0 : 1;
                    if (aOpp !== bOpp) return aOpp - bOpp;
                  }
                  return String(a.profileId || "").localeCompare(String(b.profileId || ""));
                });

              const q = closedSearch.trim().toLowerCase();
              const matchesSearch = (p) => {
                if (!q) return true;
                return [p.profileId, p.fullName, p.surname, p.closedPartnerId, p.closedPartnerName, p.closedNote, p.city]
                  .filter(Boolean)
                  .some((v) => String(v).toLowerCase().includes(q));
              };

              const portalEngagedList = allProfs.filter((p) => p.status === "engaged_app" && matchesSearch(p));
              const outsideEngagedList = allProfs.filter(
                (p) => (p.status === "engaged_outside" || p.status === "married") && matchesSearch(p)
              );

              return (
                <>
                  {/* Quick Action Card: Mark Candidate Closed / Engaged */}
                  <div className="mat-card" style={{ borderTop: "5px solid #0D4B5E", marginBottom: 16 }}>
                    <h3 className="mat-card-title">
                      <span>🔒 Closed / Engaged Status Management</span>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <span className="mat-badge approved">✓ Available: {kpis.totalActive}</span>
                        <span className="mat-badge engaged-app">🤝 Portal: {kpis.engagedApp}</span>
                        <span className="mat-badge engaged-outside">🌐 Outside: {kpis.engagedOutside}</span>
                        <button
                          type="button"
                          className="mat-btn mat-btn-outline mat-btn-sm"
                          disabled={refreshing}
                          onClick={handleRefreshData}
                          title="Refresh latest profiles from server"
                        >
                          {refreshing ? "⏳ Refreshing..." : `🔄 ${lang === "gu" ? "રિફ્રેશ" : "Refresh"}`}
                        </button>
                      </div>
                    </h3>
                    <p className="mat-card-sub">
                      Mark a candidate as <strong>Unavailable / Closed</strong> either by linking them with a selected candidate from this app or marking them engaged outside the list. Closed candidates are automatically hidden from the Available Directory.
                    </p>

                    {/* 2-Part Mode Switcher */}
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
                      <button
                        type="button"
                        className={`mat-btn ${closedType === "engaged_app" ? "mat-btn-teal" : "mat-btn-outline"}`}
                        style={{ flex: 1, minWidth: 220, justifyContent: "center" }}
                        onClick={() => setClosedType("engaged_app")}
                      >
                        🤝 Part 1: Engaged with App Selected Candidate
                      </button>
                      <button
                        type="button"
                        className={`mat-btn ${closedType === "engaged_outside" ? "mat-btn-primary" : "mat-btn-outline"}`}
                        style={{ flex: 1, minWidth: 220, justifyContent: "center" }}
                        onClick={() => setClosedType("engaged_outside")}
                      >
                        🌐 Part 2: Engaged Outside List
                      </button>
                    </div>

                    <div className="mat-form-grid" style={{ gap: 12 }}>
                      <div className="mat-field">
                        <label className="mat-label">Select Candidate to Close *</label>
                        <select
                          className="mat-select"
                          value={closedCandidateId}
                          onChange={(e) => {
                            setClosedCandidateId(e.target.value);
                            if (e.target.value === closedPartnerId) setClosedPartnerId("");
                          }}
                        >
                          <option value="">-- Choose Available Candidate --</option>
                          {availableForClose.map((p) => (
                            <option key={p.profileId} value={p.profileId}>
                              {p.profileId} — {p.fullName} ({p.gender}, {calculateAge(p.dob) ?? "-"} Yrs, {p.surname})
                            </option>
                          ))}
                        </select>
                      </div>

                      {closedType === "engaged_app" ? (
                        <div className="mat-field">
                          <label className="mat-label">Select Matched Partner from This App *</label>
                          <select
                            className="mat-select"
                            value={closedPartnerId}
                            onChange={(e) => setClosedPartnerId(e.target.value)}
                          >
                            <option value="">-- Choose Portal Partner (Both will be marked Engaged) --</option>
                            {partnerOptions.map((p) => (
                              <option key={p.profileId} value={p.profileId}>
                                {p.profileId} — {p.fullName} ({p.gender}, {calculateAge(p.dob) ?? "-"} Yrs, {p.surname})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="mat-field">
                          <label className="mat-label">Outside Partner Name / City (Optional)</label>
                          <input
                            type="text"
                            className="mat-input"
                            placeholder="e.g. Engaged outside list / Family details"
                            value={closedOutsideName}
                            onChange={(e) => setClosedOutsideName(e.target.value)}
                          />
                        </div>
                      )}

                      <div className="mat-field">
                        <label className="mat-label">Engagement / Closed Date</label>
                        <input
                          type="date"
                          className="mat-input"
                          value={closedDate}
                          onChange={(e) => setClosedDate(e.target.value)}
                        />
                      </div>

                      <div className="mat-field">
                        <label className="mat-label">Admin Remark / Note (Optional)</label>
                        <input
                          type="text"
                          className="mat-input"
                          placeholder="e.g. Confirmed by parents"
                          value={closedNote}
                          onChange={(e) => setClosedNote(e.target.value)}
                        />
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
                      <button
                        type="button"
                        className="mat-btn mat-btn-success"
                        disabled={saving || !closedCandidateId || (closedType === "engaged_app" && !closedPartnerId)}
                        onClick={() => handleCloseCandidateProfile()}
                      >
                        {closedType === "engaged_app"
                          ? "🤝 Save — Mark Both Engaged (Portal Match)"
                          : "🌐 Save — Mark Engaged (Outside List)"}
                      </button>
                      <input
                        type="text"
                        className="mat-input"
                        style={{ maxWidth: 260, marginLeft: "auto" }}
                        placeholder="🔍 Search closed candidates..."
                        value={closedSearch}
                        onChange={(e) => setClosedSearch(e.target.value)}
                      />
                    </div>

                    {closedFeedback && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: "8px 12px",
                          borderRadius: 8,
                          fontSize: "0.84rem",
                          fontWeight: 600,
                          background: closedFeedback.startsWith("⚠️") ? "#FEF3C7" : "#DCFCE7",
                          color: closedFeedback.startsWith("⚠️") ? "#92400E" : "#166534",
                          border: `1px solid ${closedFeedback.startsWith("⚠️") ? "#FCD34D" : "#86EFAC"}`
                        }}
                      >
                        {closedFeedback}
                      </div>
                    )}
                  </div>

                  {/* PART 1: ENGAGED WITH APP SELECTED CANDIDATES */}
                  <div
                    className="mat-card"
                    style={{
                      background: "#F0FDFA",
                      border: "2px solid #5EEAD4",
                      borderTop: "5px solid #0D9488",
                      marginBottom: 16
                    }}
                  >
                    <h3 className="mat-card-title" style={{ color: "#0F766E" }}>
                      <span>🤝 Part 1: Engaged with App Selected Candidates ({portalEngagedList.length})</span>
                      <span className="mat-badge engaged-app">Not Available — Portal Match</span>
                    </h3>
                    {portalEngagedList.length === 0 ? (
                      <div style={{ textAlign: "center", padding: 24, color: "#64748B", fontSize: "0.86rem" }}>
                        No candidates marked as Engaged with Portal Selected Candidates yet.
                      </div>
                    ) : (
                      <div className="mat-table-wrap">
                        <table className="mat-table">
                          <thead>
                            <tr>
                              <th>Profile ID</th>
                              <th>Candidate Name</th>
                              <th>Gender / Age</th>
                              <th>Matched Portal Partner</th>
                              <th>Date</th>
                              <th>Note</th>
                              <th>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {portalEngagedList.map((p) => (
                              <tr key={p.profileId}>
                                <td style={{ fontWeight: 700, color: "#0D4B5E" }}>
                                <div>{p.profileId}</div>
                                {isAdmin && p.editToken && (
                                  <div
                                    style={{
                                      display: "inline-block",
                                      marginTop: 3,
                                      padding: "1px 6px",
                                      borderRadius: 999,
                                      fontSize: "0.66rem",
                                      fontWeight: 700,
                                      background: p.editLinkEnabled === false ? "#FEE2E2" : "#DCFCE7",
                                      color: p.editLinkEnabled === false ? "#991B1B" : "#166534",
                                      border: p.editLinkEnabled === false ? "1px solid #FECACA" : "1px solid #86EFAC"
                                    }}
                                    title={
                                      p.editLinkEnabled === false
                                        ? "Candidate Edit Link is CLOSED (click ⋮ Action menu to reopen)"
                                        : "Candidate Edit Link is OPEN (click ⋮ Action menu to close)"
                                    }
                                  >
                                    {p.editLinkEnabled === false ? "🔒 Edit Closed" : "🔓 Edit Open"}
                                  </div>
                                )}
                              </td>
                                <td style={{ fontWeight: 700 }}>
                                  {p.fullName}
                                  <div style={{ fontSize: "0.74rem", color: "#64748B", fontWeight: 500 }}>
                                    {p.surname} • {p.city || "-"}
                                  </div>
                                </td>
                                <td>
                                  <span className={`mat-badge ${p.gender === "Male" ? "male" : "female"}`}>
                                    {p.gender === "Male" ? "♂" : "♀"} {calculateAge(p.dob) ?? "-"} {t.yrs}
                                  </span>
                                </td>
                                <td>
                                  <span className="mat-badge engaged-app" style={{ fontWeight: 700 }}>
                                    🤝 {p.closedPartnerId || "-"} {p.closedPartnerName ? `— ${p.closedPartnerName}` : ""}
                                  </span>
                                </td>
                                <td style={{ whiteSpace: "nowrap", fontSize: "0.82rem" }}>{p.closedDate || "-"}</td>
                                <td style={{ fontSize: "0.82rem", color: "#475569" }}>{p.closedNote || "-"}</td>
                                <td>
                                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      className="mat-btn mat-btn-outline mat-btn-sm"
                                      onClick={() => setAdminViewProfile(p)}
                                      title="View Profile"
                                    >
                                      👁️
                                    </button>
                                    <button
                                      type="button"
                                      className="mat-btn mat-btn-success mat-btn-sm"
                                      onClick={() => handleReopenClosedProfile(p.profileId)}
                                      title="Reopen as Available (Approved)"
                                    >
                                      ↩ Reopen
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* PART 2: ENGAGED OUTSIDE LIST */}
                  <div
                    className="mat-card"
                    style={{
                      background: "#FAF5FF",
                      border: "2px solid #D8B4FE",
                      borderTop: "5px solid #7C3AED"
                    }}
                  >
                    <h3 className="mat-card-title" style={{ color: "#6B21A8" }}>
                      <span>🌐 Part 2: Engaged Outside List ({outsideEngagedList.length})</span>
                      <span className="mat-badge engaged-outside">Not Available — Outside List</span>
                    </h3>
                    {outsideEngagedList.length === 0 ? (
                      <div style={{ textAlign: "center", padding: 24, color: "#64748B", fontSize: "0.86rem" }}>
                        No candidates marked as Engaged Outside List yet.
                      </div>
                    ) : (
                      <div className="mat-table-wrap">
                        <table className="mat-table">
                          <thead>
                            <tr>
                              <th>Profile ID</th>
                              <th>Candidate Name</th>
                              <th>Gender / Age</th>
                              <th>Status / Outside Details</th>
                              <th>Date</th>
                              <th>Note</th>
                              <th>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {outsideEngagedList.map((p) => (
                              <tr key={p.profileId}>
                                <td style={{ fontWeight: 700, color: "#0D4B5E" }}>
                                <div>{p.profileId}</div>
                                {isAdmin && p.editToken && (
                                  <div
                                    style={{
                                      display: "inline-block",
                                      marginTop: 3,
                                      padding: "1px 6px",
                                      borderRadius: 999,
                                      fontSize: "0.66rem",
                                      fontWeight: 700,
                                      background: p.editLinkEnabled === false ? "#FEE2E2" : "#DCFCE7",
                                      color: p.editLinkEnabled === false ? "#991B1B" : "#166534",
                                      border: p.editLinkEnabled === false ? "1px solid #FECACA" : "1px solid #86EFAC"
                                    }}
                                    title={
                                      p.editLinkEnabled === false
                                        ? "Candidate Edit Link is CLOSED (click ⋮ Action menu to reopen)"
                                        : "Candidate Edit Link is OPEN (click ⋮ Action menu to close)"
                                    }
                                  >
                                    {p.editLinkEnabled === false ? "🔒 Edit Closed" : "🔓 Edit Open"}
                                  </div>
                                )}
                              </td>
                                <td style={{ fontWeight: 700 }}>
                                  {p.fullName}
                                  <div style={{ fontSize: "0.74rem", color: "#64748B", fontWeight: 500 }}>
                                    {p.surname} • {p.city || "-"}
                                  </div>
                                </td>
                                <td>
                                  <span className={`mat-badge ${p.gender === "Male" ? "male" : "female"}`}>
                                    {p.gender === "Male" ? "♂" : "♀"} {calculateAge(p.dob) ?? "-"} {t.yrs}
                                  </span>
                                </td>
                                <td>
                                  <div>{formatStatusBadge(p.status)}</div>
                                  {p.closedPartnerName && (
                                    <div style={{ fontSize: "0.76rem", color: "#5B21B6", marginTop: 3, fontWeight: 600 }}>
                                      {p.closedPartnerName}
                                    </div>
                                  )}
                                </td>
                                <td style={{ whiteSpace: "nowrap", fontSize: "0.82rem" }}>{p.closedDate || (p.marriedMarkedAt ? new Date(p.marriedMarkedAt).toLocaleDateString() : "-")}</td>
                                <td style={{ fontSize: "0.82rem", color: "#475569" }}>{p.closedNote || "-"}</td>
                                <td>
                                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      className="mat-btn mat-btn-outline mat-btn-sm"
                                      onClick={() => setAdminViewProfile(p)}
                                      title="View Profile"
                                    >
                                      👁️
                                    </button>
                                    <button
                                      type="button"
                                      className="mat-btn mat-btn-success mat-btn-sm"
                                      onClick={() => handleReopenClosedProfile(p.profileId)}
                                      title="Reopen as Available (Approved)"
                                    >
                                      ↩ Reopen
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {/* ── TAB 4C: ADMIN MASTER DATA & STANDALONE FORM BUILDER ── */}
            {isAdmin && activeTab === "adminMasterData" && (
              <MasterDataAndFormBuilder
                masterData={activeMasterData}
                masterTables={activeMasterTables}
                supportTables={activeSupportTables}
                customFields={activeCustomFields}
                profiles={store.profiles || []}
                saving={saving}
                refreshing={refreshing}
                onRefresh={handleRefreshData}
                onSaveMasterData={handleSaveMasterData}
                onSaveMasterTables={handleSaveMasterTables}
                onSaveSupportTables={handleSaveSupportTables}
                onSaveCustomFields={handleSaveCustomFields}
              />
            )}

            {/* ── TAB 5: ADMIN CONTACT REQUESTS ── */}
            {isAdmin && activeTab === "adminRequests" && (
              <div className="mat-card">
                <h3 className="mat-card-title">
                  <span>📩 {t.tabAdminRequests} ({(store.contactRequests || []).length})</span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    {(store.contactRequests || []).length > 0 && (
                      <button
                        type="button"
                        className="mat-btn mat-btn-danger mat-btn-sm"
                        disabled={saving}
                        onClick={async () => {
                          if (!window.confirm(`Permanently delete ALL ${(store.contactRequests || []).length} contact requests?`)) return;
                          await persistStore({ ...store, contactRequests: [] });
                        }}
                        title="Delete all contact requests"
                      >
                        🗑️ Clear All
                      </button>
                    )}
                    <button
                      type="button"
                      className="mat-btn mat-btn-outline mat-btn-sm"
                      disabled={refreshing}
                      onClick={handleRefreshData}
                      title="Refresh latest contact requests from server"
                    >
                      {refreshing ? "⏳ Refreshing..." : `🔄 ${lang === "gu" ? "રિફ્રેશ" : "Refresh"}`}
                    </button>
                  </div>
                </h3>
                <ActiveTableFiltersBar
                  tableState={adminRequestsTable}
                  labels={{
                    date: "Date",
                    targetProfile: "Target Profile",
                    requesterName: "Requester Name",
                    requesterMobile: "Requester Mobile",
                    message: "Message",
                    status: "Status"
                  }}
                />

                {(store.contactRequests || []).length === 0 ? (
                  <div style={{ textAlign: "center", padding: 36, color: "#64748B" }}>
                    No contact requests yet.
                  </div>
                ) : (
                  <div className="mat-table-wrap">
                    <table className="mat-table">
                      <thead>
                        <tr>
                          <th style={{ width: 54, textAlign: "center" }}>{lang === "gu" ? "ક્રમ" : "Sr. No."}</th>
                          <th><ColumnHeaderFilter label="Date" colKey="date" tableState={adminRequestsTable} /></th>
                          <th><ColumnHeaderFilter label="Target Profile" colKey="targetProfile" tableState={adminRequestsTable} /></th>
                          <th><ColumnHeaderFilter label="Requester Name" colKey="requesterName" tableState={adminRequestsTable} /></th>
                          <th><ColumnHeaderFilter label="Requester Mobile" colKey="requesterMobile" tableState={adminRequestsTable} /></th>
                          <th><ColumnHeaderFilter label="Message" colKey="message" tableState={adminRequestsTable} /></th>
                          <th><ColumnHeaderFilter label="Status" colKey="status" tableState={adminRequestsTable} /></th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adminRequestsTable.rows.length === 0 ? (
                          <tr>
                            <td colSpan={8} style={{ textAlign: "center", padding: 28, color: "#64748B" }}>
                              No matching requests.
                            </td>
                          </tr>
                        ) : (
                        adminRequestsTable.rows.map((req, rowIdx) => {
                          const target = (store.profiles || []).find((p) => p.profileId === req.targetProfileId);
                          return (
                            <tr key={req.id}>
                              <td style={{ textAlign: "center", fontWeight: 700, color: "#64748B" }}>{rowIdx + 1}</td>
                              <td style={{ fontSize: "0.78rem", color: "#64748B" }}>
                                {req.createdAt ? new Date(req.createdAt).toLocaleDateString() : "-"}
                              </td>
                              <td>
                                <div style={{ fontWeight: 700, color: "#0D4B5E" }}>{req.targetProfileId}</div>
                                <div style={{ fontSize: "0.76rem" }}>
                                  {target ? `${target.fullName} (${target.mobile})` : req.targetSurname}
                                </div>
                              </td>
                              <td style={{ fontWeight: 600 }}>
                                {req.requesterName}
                                {req.requesterProfileId && (
                                  <div style={{ fontSize: "0.74rem", color: "#64748B" }}>
                                    ID: {req.requesterProfileId}
                                  </div>
                                )}
                              </td>
                              <td>
                                <a href={`tel:${req.requesterMobile}`} style={{ fontWeight: 700, color: "#0284C7" }}>
                                  {req.requesterMobile}
                                </a>
                              </td>
                              <td style={{ maxWidth: 240, fontSize: "0.8rem" }}>{req.message || "-"}</td>
                              <td>
                                <span
                                  className={`mat-badge ${
                                    req.status === "closed"
                                      ? "approved"
                                      : req.status === "connected"
                                      ? "married"
                                      : "pending"
                                  }`}
                                >
                                  {req.status}
                                </span>
                              </td>
                              <td>
                                <div style={{ display: "flex", gap: 4 }}>
                                  <button
                                    className="mat-btn mat-btn-outline mat-btn-sm"
                                    onClick={() => handleUpdateRequestStatus(req.id, "connected")}
                                  >
                                    Connected
                                  </button>
                                  <button
                                    className="mat-btn mat-btn-success mat-btn-sm"
                                    onClick={() => handleUpdateRequestStatus(req.id, "closed")}
                                  >
                                    Close
                                  </button>
                                  <button
                                    type="button"
                                    className="mat-btn mat-btn-danger mat-btn-sm"
                                    disabled={saving}
                                    onClick={async () => {
                                      if (!window.confirm(`Delete contact request from ${req.requesterName || req.requesterMobile || "this requester"}?`)) return;
                                      const nextReqs = (store.contactRequests || []).filter((r) => r.id !== req.id);
                                      await persistStore({ ...store, contactRequests: nextReqs });
                                    }}
                                    title="Delete this contact request"
                                  >
                                    🗑️ Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── LINKED OUR TEAM VIEW ── */}
            {activeTab === "portalTeam" && (
              <PortalTeamView
                mainConfig={mainConfig}
                committeeName={matrimonyLinks.teamCommittee}
                title={matrimonyLinks.teamTitle}
                lang={lang}
                portalLabel={lang === "gu" ? "લગ્ન પરિચય" : "Matrimony"}
              />
            )}

            {/* ── LINKED PHOTO & VIDEO GALLERY VIEW ── */}
            {activeTab === "portalGallery" && (
              <PortalGalleryView
                mainConfig={mainConfig}
                galleryTags={matrimonyLinks.galleryTags}
                title={matrimonyLinks.galleryTitle}
                lang={lang}
                portalLabel={lang === "gu" ? "લગ્ન પરિચય" : "Matrimony"}
              />
            )}

            {/* ── TAB 6: ADMIN REPORTS & FREE/PAID FEE TOGGLE SETTINGS ── */}
            {isAdmin && activeTab === "adminReports" && (
              <>
                <PortalLinkSettings
                  portalId="matrimony"
                  portalLabel="Matrimony"
                  mainConfig={mainConfig}
                  idToken={adminAuth?.idToken}
                  onSaved={(updatedMain) => setMainConfig(updatedMain)}
                />

                {/* Active Storage Routing Info Card */}
                {(() => {
                  const st = getMatrimonyStorageInfo();
                  return (
                    <div className="mat-card" style={{ borderLeft: "4px solid #0D4B5E" }}>
                      <h3 className="mat-card-title">
                        <span>☁️ Active Matrimony Storage Routing</span>
                        <span className={`mat-badge ${st.dataProvider === "gdrive" ? "approved" : "male"}`}>
                          DB: {st.dataProvider === "gdrive" ? "Google Drive" : "Hostinger MySQL"}
                        </span>
                      </h3>
                      <p className="mat-card-sub" style={{ marginBottom: 8 }}>
                        Database Records Target:{" "}
                        <strong>{st.dataProvider === "gdrive" ? "☁️ Google Drive DB" : "🏢 Hostinger MySQL (`matrimony` table)"}</strong>{" "}
                        • Profile Photos Target:{" "}
                        <strong>{st.mediaProvider === "gdrive" ? `☁️ Google Drive (/${st.folderName}/)` : `🏢 Hostinger (/uploads/${st.folderName}/)`}</strong>
                      </p>
                      <div style={{ fontSize: "0.8rem", color: "#64748B" }}>
                        To switch between <strong>Google Drive</strong> and <strong>Hostinger</strong> or move existing rows/photos in one click, open{" "}
                        <strong>Trust Admin → Storage Routing → Community Matrimony & Biodata</strong>.
                      </div>
                    </div>
                  );
                })()}

                {/* Fee Toggle Card */}
                <div className="mat-card">
                  <h3 className="mat-card-title">
                    <span>💳 {t.feeSettingsTitle}</span>
                    {settingsSavedMsg && (
                      <span style={{ fontSize: "0.8rem", color: "#15803D", fontWeight: 700 }}>
                        ✓ {settingsSavedMsg}
                      </span>
                    )}
                  </h3>

                  <div className="mat-switch-row" style={{ marginBottom: 16 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#0D4B5E" }}>
                        {t.feeToggleLabel}
                      </div>
                      <div style={{ fontSize: "0.8rem", color: "#64748B", marginTop: 2 }}>
                        {settingsDraft.isPaidMode ? t.feeCurrentlyPaid : t.feeCurrentlyFree}
                      </div>
                    </div>
                    <label className="mat-switch" title="Toggle Free / Paid Registration">
                      <input
                        type="checkbox"
                        checked={Boolean(settingsDraft.isPaidMode)}
                        onChange={(e) => handleTogglePaidModeImmediate(e.target.checked)}
                      />
                      <span className="mat-slider" />
                    </label>
                  </div>

                  {settingsDraft.isPaidMode && (
                    <form onSubmit={handleSaveSettings}>
                      <div className="mat-form-grid" style={{ marginBottom: 14 }}>
                        <div className="mat-field">
                          <label className="mat-label">{t.feeAmountLabel}</label>
                          <input
                            type="number"
                            min="0"
                            className="mat-input"
                            value={settingsDraft.feeAmount}
                            onChange={(e) =>
                              setSettingsDraft({ ...settingsDraft, feeAmount: Number(e.target.value) })
                            }
                          />
                        </div>
                        <div className="mat-field">
                          <label className="mat-label">{t.upiIdLabel}</label>
                          <input
                            className="mat-input"
                            value={settingsDraft.upiId}
                            onChange={(e) => setSettingsDraft({ ...settingsDraft, upiId: e.target.value })}
                            placeholder="e.g. trustname@upi"
                          />
                        </div>
                        <div className="mat-field">
                          <label className="mat-label">{t.paymentNoteLabel} (EN)</label>
                          <input
                            className="mat-input"
                            value={settingsDraft.paymentNote}
                            onChange={(e) => setSettingsDraft({ ...settingsDraft, paymentNote: e.target.value })}
                          />
                        </div>
                        <div className="mat-field">
                          <label className="mat-label">{t.paymentNoteLabel} (GU)</label>
                          <input
                            className="mat-input"
                            value={settingsDraft.paymentNoteGu || ""}
                            onChange={(e) => setSettingsDraft({ ...settingsDraft, paymentNoteGu: e.target.value })}
                          />
                        </div>
                      </div>
                      <button type="submit" className="mat-btn mat-btn-teal" disabled={saving}>
                        💾 {t.saveSettings}
                      </button>
                    </form>
                  )}
                </div>

                {/* PDF & Image Biodata Footer Card */}
                <div className="mat-card" style={{ borderLeft: "4px solid #4338CA" }}>
                  <h3 className="mat-card-title">
                    <span>📄 PDF &amp; Image Biodata Footer</span>
                    {settingsSavedMsg && (
                      <span style={{ fontSize: "0.8rem", color: "#15803D", fontWeight: 700 }}>
                        ✓ {settingsSavedMsg}
                      </span>
                    )}
                  </h3>
                  <p className="mat-card-sub" style={{ marginBottom: 12 }}>
                    Customize the office address, contact number, and email shown at the bottom of every exported Biodata PDF, Proposed Match PDF, and Biodata Image.
                  </p>
                  <form onSubmit={handleSaveSettings}>
                    <div className="mat-switch-row" style={{ marginBottom: 12 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#1E3A5F" }}>
                          Show Custom Footer on PDF &amp; Image Biodata
                        </div>
                        <div style={{ fontSize: "0.78rem", color: "#64748B", marginTop: 2 }}>
                          {settingsDraft.pdfFooterEnabled !== false
                            ? "Enabled — your footer bar will appear at the bottom of every biodata page."
                            : "Disabled — custom footer strip is hidden on exported PDFs and images."}
                        </div>
                      </div>
                      <label className="mat-switch" title="Show or hide custom PDF footer">
                        <input
                          type="checkbox"
                          checked={settingsDraft.pdfFooterEnabled !== false}
                          onChange={(e) =>
                            setSettingsDraft({ ...settingsDraft, pdfFooterEnabled: e.target.checked })
                          }
                        />
                        <span className="mat-slider" />
                      </label>
                    </div>

                    <div className="mat-field" style={{ marginBottom: 12 }}>
                      <label className="mat-label">Footer Text (Multi-line supported — press Enter for each new line)</label>
                      <textarea
                        className="mat-textarea"
                        rows={4}
                        value={
                          settingsDraft.pdfFooterText !== undefined
                            ? settingsDraft.pdfFooterText
                            : DEFAULT_MATRIMONY_DATA.settings.pdfFooterText
                        }
                        onChange={(e) =>
                          setSettingsDraft({ ...settingsDraft, pdfFooterText: e.target.value })
                        }
                        placeholder={"Line 1: For More Information & Status Contact: J.K. Maru - 98336 45623\nLine 2: Office: C/o. B - 4, Sant Veer Meghmaya Marg, Tulsiwadi, Mahalaxmi, Mumbai - 400034 • Mob. 97692 13507 • E-mail: mmpcwc13507@gmail.com"}
                      />
                    </div>

                    {settingsDraft.pdfFooterEnabled !== false && String(settingsDraft.pdfFooterText || "").trim() && (
                      <div style={{ marginBottom: 14 }}>
                        <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#64748B", marginBottom: 5 }}>
                          Live PDF Footer Preview:
                        </div>
                        <div
                          style={{
                            background: "#F8FAFC",
                            borderTop: "1.5px solid #4338CA",
                            borderBottom: "2.5px solid #4338CA",
                            padding: "8px 12px",
                            textAlign: "center",
                            color: "#312E81",
                            fontWeight: 700,
                            fontSize: "0.82rem",
                            lineHeight: 1.55,
                            whiteSpace: "pre-line"
                          }}
                        >
                          {String(settingsDraft.pdfFooterText || "")
                            .split(/\r?\n/)
                            .map((ln) => ln.trim())
                            .filter(Boolean)
                            .join("\n")}
                        </div>
                      </div>
                    )}

                    <button type="submit" className="mat-btn mat-btn-teal" disabled={saving}>
                      💾 Save PDF Footer
                    </button>
                  </form>
                </div>

                {/* Instant Email Backup on Biodata Submission Card */}
                <div className="mat-card" style={{ borderLeft: "4px solid #059669" }}>
                  <h3 className="mat-card-title">
                    <span>📧 Instant Email Backup on Biodata Submission</span>
                    {settingsSavedMsg && (
                      <span style={{ fontSize: "0.8rem", color: "#15803D", fontWeight: 700 }}>
                        ✓ {settingsSavedMsg}
                      </span>
                    )}
                  </h3>
                  <p className="mat-card-sub" style={{ marginBottom: 12 }}>
                    Whenever a candidate submits a new biodata (or updates via Edit Link), automatically email a formatted summary + re-importable JSON backup file to your Admin Gmail.
                  </p>
                  <form onSubmit={handleSaveSettings}>
                    <div className="mat-switch-row" style={{ marginBottom: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#065F46" }}>
                          Auto-Email Backup on New Submission
                        </div>
                        <div style={{ fontSize: "0.78rem", color: "#64748B", marginTop: 2 }}>
                          {settingsDraft.autoEmailBackupEnabled !== false
                            ? "Enabled — instant backup email is sent immediately when a biodata is submitted."
                            : "Disabled — no automatic email will be sent on new submissions."}
                        </div>
                      </div>
                      <label className="mat-switch" title="Toggle instant email backup on new submission">
                        <input
                          type="checkbox"
                          checked={settingsDraft.autoEmailBackupEnabled !== false}
                          onChange={async (e) => {
                            const nextSettings = { ...settingsDraft, autoEmailBackupEnabled: e.target.checked };
                            setSettingsDraft(nextSettings);
                            await persistStore({ ...store, settings: nextSettings });
                            setSettingsSavedMsg(e.target.checked ? "Instant Email Backup ON" : "Instant Email Backup OFF");
                            setTimeout(() => setSettingsSavedMsg(""), 2500);
                          }}
                        />
                        <span className="mat-slider" />
                      </label>
                    </div>

                    <div className="mat-switch-row" style={{ marginBottom: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "0.86rem", color: "#1E3A5F" }}>
                          Also Email on Candidate Edit Link Updates
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "#64748B", marginTop: 2 }}>
                          Sends an updated backup email when a candidate edits their profile via private Edit Link.
                        </div>
                      </div>
                      <label className="mat-switch" title="Toggle backup email on candidate edit link update">
                        <input
                          type="checkbox"
                          checked={settingsDraft.autoEmailBackupOnEdit !== false}
                          onChange={async (e) => {
                            const nextSettings = { ...settingsDraft, autoEmailBackupOnEdit: e.target.checked };
                            setSettingsDraft(nextSettings);
                            await persistStore({ ...store, settings: nextSettings });
                            setSettingsSavedMsg(e.target.checked ? "Edit Link Backup ON" : "Edit Link Backup OFF");
                            setTimeout(() => setSettingsSavedMsg(""), 2500);
                          }}
                        />
                        <span className="mat-slider" />
                      </label>
                    </div>

                    <div className="mat-switch-row" style={{ marginBottom: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "#4338CA" }}>
                          🌙 Daily 11:00 PM Full App Backup (Master Switch)
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "#64748B", marginTop: 2 }}>
                          {settingsDraft.dailyFullBackupEnabled !== false
                            ? "ON — nightly full backup will run and email automatically at 11:00 PM IST."
                            : "OFF — nightly full backup is paused until you turn this switch back ON."}
                        </div>
                      </div>
                      <label className="mat-switch" title="Turn Daily Full Backup ON or OFF">
                        <input
                          type="checkbox"
                          checked={settingsDraft.dailyFullBackupEnabled !== false}
                          onChange={async (e) => {
                            const nextSettings = { ...settingsDraft, dailyFullBackupEnabled: e.target.checked };
                            setSettingsDraft(nextSettings);
                            await persistStore({ ...store, settings: nextSettings });
                            setSettingsSavedMsg(e.target.checked ? "Daily Full Backup ON" : "Daily Full Backup PAUSED");
                            setTimeout(() => setSettingsSavedMsg(""), 2500);
                          }}
                        />
                        <span className="mat-slider" />
                      </label>
                    </div>

                    <div className="mat-switch-row" style={{ marginBottom: 12 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "#B45309" }}>
                          📋 Event &amp; Education Registrations Daily Backup (JSON + Excel CSV)
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "#64748B", marginTop: 2 }}>
                          {settingsDraft.dailyEventRegBackupEnabled !== false
                            ? "ON — includes all Event & Education Registrations (JSON + CSV) in the nightly backup email."
                            : "OFF — Event Registrations backup is paused (other app backups continue)."}
                        </div>
                      </div>
                      <label className="mat-switch" title="Turn Event Registration Daily Backup ON or OFF">
                        <input
                          type="checkbox"
                          checked={settingsDraft.dailyEventRegBackupEnabled !== false}
                          onChange={async (e) => {
                            const nextSettings = { ...settingsDraft, dailyEventRegBackupEnabled: e.target.checked };
                            setSettingsDraft(nextSettings);
                            await persistStore({ ...store, settings: nextSettings });
                            setSettingsSavedMsg(
                              e.target.checked ? "Event Registration Backup ON" : "Event Registration Backup PAUSED"
                            );
                            setTimeout(() => setSettingsSavedMsg(""), 2500);
                          }}
                        />
                        <span className="mat-slider" />
                      </label>
                    </div>

                    <div className="mat-field" style={{ marginBottom: 12 }}>
                      <label className="mat-label">Backup Recipient Email(s) (comma-separated for multiple)</label>
                      <input
                        type="text"
                        className="mat-input"
                        value={
                          settingsDraft.autoEmailBackupTo !== undefined
                            ? settingsDraft.autoEmailBackupTo
                            : DEFAULT_MATRIMONY_DATA.settings.autoEmailBackupTo
                        }
                        onChange={(e) =>
                          setSettingsDraft({ ...settingsDraft, autoEmailBackupTo: e.target.value })
                        }
                        placeholder="e.g. mmpcwc13507@gmail.com, admin2@gmail.com"
                      />
                    </div>

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <button type="submit" className="mat-btn mat-btn-teal" disabled={saving}>
                        💾 Save Email Backup Settings
                      </button>
                      <button
                        type="button"
                        className="mat-btn mat-btn-outline"
                        style={{ borderColor: "#059669", color: "#047857", fontWeight: 700 }}
                        disabled={sendingTestEmail}
                        onClick={async () => {
                          setSendingTestEmail(true);
                          setTestEmailStatus("");
                          const res = await sendSubmissionBackupEmail({
                            eventType: "test",
                            recipientEmail:
                              settingsDraft.autoEmailBackupTo || DEFAULT_MATRIMONY_DATA.settings.autoEmailBackupTo
                          });
                          setSendingTestEmail(false);
                          if (res.ok) {
                            setTestEmailStatus(`✅ Test backup email sent to ${res.sentTo}!`);
                          } else {
                            setTestEmailStatus(`⚠️ ${res.error}`);
                          }
                        }}
                      >
                        {sendingTestEmail ? "⏳ Sending..." : "📧 Send Test Email"}
                      </button>
                    </div>
                    {testEmailStatus && (
                      <div
                        style={{
                          marginTop: 10,
                          fontSize: "0.82rem",
                          fontWeight: 700,
                          color: testEmailStatus.startsWith("✅") ? "#15803D" : "#B91C1C"
                        }}
                      >
                        {testEmailStatus}
                      </div>
                    )}
                  </form>
                </div>

                {/* Database Upload, Export & Backup Card */}
                <div className="mat-card" style={{ borderLeft: "4px solid #0D4B5E" }}>
                  <h3 className="mat-card-title">💾 Database Upload, Export &amp; Full Backup</h3>
                  <p className="mat-card-sub">
                    Bulk upload profiles from Excel/CSV (leave Profile ID blank to add new, or include existing Profile ID to bulk-update), or export &amp; restore full database backups.
                  </p>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <label className="mat-btn mat-btn-success" style={{ cursor: "pointer", margin: 0 }}>
                      📥 Upload Profiles (Excel / CSV / JSON)
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv,.json"
                        style={{ display: "none" }}
                        disabled={saving}
                        onChange={handleBulkUploadProfilesFile}
                      />
                    </label>
                    <button
                      type="button"
                      className="mat-btn mat-btn-outline"
                      onClick={() => {
                        const activeOrderedKeys = orderedSectionIds
                          .flatMap((secId) => getEffectiveSectionOrder(secId))
                          .filter((k) => !isFieldHidden(k));
                        downloadProfilesImportTemplate(
                          activeCustomFields,
                          activeSupportTables,
                          activeMasterTables,
                          { fieldConfig: activeFieldConfig, orderedKeys: activeOrderedKeys, masterData: activeMasterData }
                        );
                      }}
                    >
                      📄 Download Excel Template
                    </button>
                    <button
                      type="button"
                      className="mat-btn mat-btn-teal"
                      onClick={handleExportFullDatabaseJson}
                    >
                      💾 Export Full Backup (JSON)
                    </button>
                    <label className="mat-btn mat-btn-outline" style={{ cursor: "pointer", margin: 0 }}>
                      ♻️ Restore Full Backup (JSON)
                      <input
                        type="file"
                        accept=".json"
                        style={{ display: "none" }}
                        disabled={saving}
                        onChange={handleRestoreDatabaseJson}
                      />
                    </label>
                  </div>
                </div>

                {/* Admin Exports Card */}
                <div className="mat-card">
                  <h3 className="mat-card-title">📊 Admin Reports & Exports</h3>
                  <p className="mat-card-sub">
                    Download Excel sheets or printable PDF directories for committee meetings and Parichay Sammelans.
                  </p>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button
                      className="mat-btn mat-btn-success"
                      onClick={() => exportMasterExcel(store.profiles || [], "Matrimony_Master_Report.xlsx", activeCustomFields, activeSupportTables, activeMasterTables)}
                    >
                      📗 {t.exportExcel}
                    </button>
                    <button
                      className="mat-btn mat-btn-outline"
                      onClick={() => exportSurnameSummaryExcel(surnameSummary)}
                    >
                      📋 {t.exportSurnameExcel}
                    </button>
                    <button
                      className="mat-btn mat-btn-teal"
                      onClick={() =>
                        exportDirectoryPdf(store.profiles || [], {
                          includePrivate: true,
                          title: "Community Matrimony - Admin Full Directory"
                        })
                      }
                    >
                      📄 {t.exportAdminPdf}
                    </button>
                    <button
                      className="mat-btn mat-btn-primary"
                      onClick={() =>
                        exportDirectoryPdf(approvedProfiles, {
                          includePrivate: false,
                          title: "Community Matrimony - Public Summary Directory"
                        })
                      }
                    >
                      🔒 {t.exportPublicPdf}
                    </button>
                  </div>
                </div>

                {hasDemoData && (
                  <div className="mat-card" style={{ borderLeft: "4px solid #DC2626" }}>
                    <h3 className="mat-card-title">🗑️ Remove Legacy Demo Data</h3>
                    <p className="mat-card-sub">
                      Legacy sample/demo entries are present. Click below to remove demo entries only (your real entries will not be touched).
                    </p>
                    <button
                      className="mat-btn mat-btn-danger"
                      disabled={saving}
                      onClick={handleClearDemoData}
                    >
                      🗑️ Clear Demo Data Only
                    </button>
                  </div>
                )}

                {/* Danger Zone: Reset Submit Form Layout (Double Password Protected) */}
                <div className="mat-card" style={{ borderLeft: "4px solid #DC2626", background: "#FFFBFB" }}>
                  <h3 className="mat-card-title" style={{ color: "#991B1B" }}>
                    ⚠️ Reset Submit Form Layout (Password Protected)
                  </h3>
                  <p className="mat-card-sub">
                    Resets all Submit Biodata form sections, field order, renamed built-in labels, hidden fields, and layout widths back to factory defaults. Candidate profiles and custom fields are preserved. Requires entering your Admin Password twice.
                  </p>
                  <button
                    type="button"
                    className="mat-btn mat-btn-danger"
                    disabled={saving}
                    onClick={handleOpenResetLayoutModal}
                  >
                    🔐 ↺ Reset Form Layout to Default
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {/* Privacy Notice + Free/Paid Status Banner (positioned at bottom to keep top clean) */}
        <div className="mat-privacy-banner" style={{ marginTop: 22, marginBottom: 0 }}>
          <div>
            <div className="mat-privacy-title">
              🔒 {t.privacyTitle}
            </div>
            <div className="mat-privacy-desc">{t.privacyDesc}</div>
          </div>
          <div>
            {store.settings.isPaidMode ? (
              <span className="mat-fee-pill paid">
                💳 {t.paidBadge}: ₹{store.settings.feeAmount}
              </span>
            ) : (
              <span className="mat-fee-pill free">
                ✨ {t.freeBadge}
              </span>
            )}
          </div>
        </div>
      </main>

      {/* ── MODAL: ADMIN LOGIN ── */}
      {showAdminLogin && (
        <div className="mat-modal-backdrop" onClick={() => setShowAdminLogin(false)}>
          <div className="mat-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mat-modal-header">
              <h3 className="mat-modal-title">🔐 {t.adminLoginTitle}</h3>
              <button className="mat-close-btn" onClick={() => setShowAdminLogin(false)}>
                ✕
              </button>
            </div>
            <p className="mat-card-sub">{t.adminLoginSubtitle}</p>
            {loginError && (
              <div
                style={{
                  background: "#FEE2E2",
                  color: "#991B1B",
                  padding: "8px 12px",
                  borderRadius: 8,
                  fontSize: "0.82rem",
                  marginBottom: 12
                }}
              >
                ⚠️ {loginError}
              </div>
            )}
            <form onSubmit={handleAdminLoginSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="mat-field">
                <label className="mat-label">{t.adminEmail}</label>
                <input
                  type="email"
                  required
                  className="mat-input"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                />
              </div>
              <div className="mat-field">
                <label className="mat-label">{t.adminPassword}</label>
                <input
                  type="password"
                  required
                  className="mat-input"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                />
              </div>
              <button type="submit" className="mat-btn mat-btn-teal" disabled={loginLoading}>
                {loginLoading ? t.signingIn : t.signIn}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: ADD / EDIT FORM FIELD (BOTH DEFAULT & CUSTOM FIELDS) ── */}
      {isAdmin && showQuickAddField && (
        <div
          className="mat-modal-backdrop"
          onClick={() => {
            setShowQuickAddField(false);
            setEditingModalFieldKey(null);
          }}
        >
          <div className="mat-modal wide" onClick={(e) => e.stopPropagation()}>
            <div className="mat-modal-header">
              <h3 className="mat-modal-title">
                {editingModalFieldKey
                  ? `✏️ Edit Field: ${quickFieldDraft.labelEn || editingModalFieldKey}`
                  : "➕ Add New Field to Submit Form"}
              </h3>
              <button
                className="mat-close-btn"
                onClick={() => {
                  setShowQuickAddField(false);
                  setEditingModalFieldKey(null);
                }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleQuickAddFieldSubmit}>
              <div className="mat-form-grid" style={{ marginBottom: 12 }}>
                <div className="mat-field">
                  <label className="mat-label">Field Label (English) *</label>
                  <input
                    className="mat-input"
                    required
                    placeholder="e.g. Location / Birth Time / Manglik"
                    value={quickFieldDraft.labelEn}
                    onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, labelEn: e.target.value })}
                  />
                </div>
                <div className="mat-field">
                  <label className="mat-label">Field Label (Gujarati)</label>
                  <input
                    className="mat-input"
                    placeholder="દા.ત. લોકેશન / જન્મ સમય"
                    value={quickFieldDraft.labelGu}
                    onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, labelGu: e.target.value })}
                  />
                </div>
                <div className="mat-field">
                  <label className="mat-label">Place in Section</label>
                  <select
                    className="mat-select"
                    value={quickFieldDraft.section}
                    onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, section: e.target.value })}
                  >
                    {orderedSectionIds.map((secId, secIdx) => (
                      <option key={secId} value={secId}>
                        {secIdx + 1}. {getSectionBaseTitle(secId)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mat-field">
                  <label className="mat-label">Field Data Type</label>
                  <select
                    className="mat-select"
                    disabled={Boolean(editingModalFieldKey && ["photo", "dob", "gender", "isNri"].includes(editingModalFieldKey))}
                    value={quickFieldDraft.type}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      setQuickFieldDraft({
                        ...quickFieldDraft,
                        type: nextType,
                        colSpan:
                          nextType === "composite" && (quickFieldDraft.colSpan || "1") === "1"
                            ? "2"
                            : quickFieldDraft.colSpan || "1"
                      });
                    }}
                  >
                    <option value="dropdown">Dropdown (Single Select)</option>
                    <option value="text">Text (Single Line)</option>
                    <option value="composite">Multi-Part Sub-Fields (e.g. Name + Father Name + Surname)</option>
                    <option value="textarea">Long Text (Paragraph)</option>
                    <option value="number">Number</option>
                    <option value="multiselect">Multi-Select Checkboxes</option>
                    <option value="radio">Radio Buttons (Single Choice)</option>
                    <option value="checkbox">Checkbox (Yes / No)</option>
                    <option value="date">Date Picker</option>
                    <option value="time">Time Picker (e.g. Birth Time)</option>
                    <option value="phone">Phone / WhatsApp Number</option>
                    <option value="email">Email Address</option>
                    <option value="url">Website / Social URL</option>
                    <option value="file">File / Image Upload</option>
                  </select>
                </div>
                <div className="mat-field">
                  <label className="mat-label">Placeholder / Hint (Optional)</label>
                  <input
                    className="mat-input"
                    placeholder="Optional helper text..."
                    value={quickFieldDraft.placeholder}
                    onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, placeholder: e.target.value })}
                  />
                </div>
                <div className="mat-field">
                  <label className="mat-label">Privacy Visibility</label>
                  <select
                    className="mat-select"
                    value={quickFieldDraft.visibility}
                    onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, visibility: e.target.value })}
                  >
                    <option value="admin">🔒 Admin Only (Private)</option>
                    <option value="public">🌐 Public Directory &amp; Admin</option>
                  </select>
                </div>
                <div className="mat-field">
                  <label className="mat-label">Field Layout Width</label>
                  <select
                    className="mat-select"
                    value={quickFieldDraft.colSpan || "1"}
                    onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, colSpan: e.target.value })}
                  >
                    <option value="1">Normal (1 Column — Compact)</option>
                    <option value="2">Medium (2 Columns — Half Row)</option>
                    <option value="full">Full Width (Entire Row)</option>
                  </select>
                </div>

                {quickFieldDraft.type === "composite" && (() => {
                  const subList = normalizeCompositeSubFields(quickFieldDraft.subFieldsConfig);
                  const updateSubAt = (idx, patch) => {
                    const next = subList.map((item, i) => (i === idx ? { ...item, ...patch } : item));
                    setQuickFieldDraft({ ...quickFieldDraft, subFieldsConfig: next });
                  };
                  const addSubRow = () => {
                    const next = [
                      ...subList,
                      {
                        label: `Part ${subList.length + 1}`,
                        type: "text",
                        masterKey: "",
                        supportTableId: "",
                        sourceColumn: "",
                        options: [],
                        inlineOptionsText: "",
                        allowOther: false
                      }
                    ];
                    setQuickFieldDraft({ ...quickFieldDraft, subFieldsConfig: next });
                  };
                  const removeSubAt = (idx) => {
                    if (subList.length <= 2) return;
                    setQuickFieldDraft({
                      ...quickFieldDraft,
                      subFieldsConfig: subList.filter((_, i) => i !== idx)
                    });
                  };

                  return (
                    <div
                      style={{
                        gridColumn: "1 / -1",
                        background: "#F0F9FF",
                        border: "1px solid #7DD3FC",
                        borderRadius: 10,
                        padding: "12px 14px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 10
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <div style={{ fontWeight: 700, fontSize: "0.84rem", color: "#0369A1" }}>
                          🧩 Multi-Part Sub-Fields Configuration (Text or Master Data Dropdown per Sub-Field)
                        </div>
                        <button
                          type="button"
                          className="mat-btn mat-btn-teal mat-btn-sm"
                          style={{ padding: "3px 9px", fontSize: "0.73rem" }}
                          onClick={addSubRow}
                        >
                          + Add Sub-Field
                        </button>
                      </div>

                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "#475569" }}>Quick Presets:</span>
                        <button
                          type="button"
                          className="mat-btn mat-btn-outline mat-btn-sm"
                          style={{ padding: "3px 8px", fontSize: "0.73rem" }}
                          onClick={() =>
                            setQuickFieldDraft({
                              ...quickFieldDraft,
                              subFieldsConfig: normalizeCompositeSubFields([
                                { label: "Name", type: "text" },
                                { label: "Father Name", type: "text" },
                                { label: "Surname", type: "dropdown", masterKey: "surnames", allowOther: true }
                              ]),
                              subFieldSeparator: " ",
                              autoTitleCase: true
                            })
                          }
                        >
                          Name + Father + Surname (Dropdown)
                        </button>
                        <button
                          type="button"
                          className="mat-btn mat-btn-outline mat-btn-sm"
                          style={{ padding: "3px 8px", fontSize: "0.73rem" }}
                          onClick={() =>
                            setQuickFieldDraft({
                              ...quickFieldDraft,
                              subFieldsConfig: normalizeCompositeSubFields([
                                { label: "First Name", type: "text" },
                                { label: "Surname", type: "dropdown", masterKey: "surnames", allowOther: true }
                              ]),
                              subFieldSeparator: " ",
                              autoTitleCase: true
                            })
                          }
                        >
                          First Name + Surname (Dropdown)
                        </button>
                        <button
                          type="button"
                          className="mat-btn mat-btn-outline mat-btn-sm"
                          style={{ padding: "3px 8px", fontSize: "0.73rem" }}
                          onClick={() =>
                            setQuickFieldDraft({
                              ...quickFieldDraft,
                              subFieldsConfig: normalizeCompositeSubFields([
                                { label: "Name", type: "text" },
                                { label: "Husband / Father Name", type: "text" },
                                { label: "Surname", type: "dropdown", masterKey: "surnames", allowOther: true }
                              ]),
                              subFieldSeparator: " ",
                              autoTitleCase: true
                            })
                          }
                        >
                          Name + Husband/Father + Surname
                        </button>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {subList.map((sf, idx) => {
                          const linkedSubTbl =
                            sf.type === "dropdown"
                              ? getLinkedTableForSource(sf.masterKey, sf.supportTableId)
                              : null;
                          const visibleCount = subList.filter((x) => !x.hidden).length;
                          const isLastVisible = !sf.hidden && visibleCount <= 1;
                          return (
                            <div
                              key={idx}
                              style={{
                                background: sf.hidden ? "#F8FAFC" : "#FFFFFF",
                                border: sf.hidden ? "1px dashed #CBD5E1" : "1px solid #BAE6FD",
                                borderRadius: 8,
                                padding: "8px 10px",
                                display: "flex",
                                flexDirection: "column",
                                gap: 8,
                                opacity: sf.hidden ? 0.72 : 1
                              }}
                            >
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "minmax(110px, 1fr) minmax(110px, 1fr) minmax(110px, 0.9fr) auto",
                                  gap: 8,
                                  alignItems: "end"
                                }}
                              >
                                <div className="mat-field">
                                  <label className="mat-label" style={{ fontSize: "0.72rem" }}>
                                    Sub-Field #{idx + 1} (English) *{" "}
                                    {sf.hidden && (
                                      <span style={{ color: "#92400E", fontWeight: 700 }}>(Hidden)</span>
                                    )}
                                  </label>
                                  <input
                                    className="mat-input"
                                    style={{ padding: "6px 8px", fontSize: "0.8rem" }}
                                    placeholder={`e.g. ${idx === 0 ? "Name" : idx === 1 ? "Father Name" : "Surname"}`}
                                    value={sf.label}
                                    onChange={(e) => updateSubAt(idx, { label: e.target.value })}
                                  />
                                </div>
                                <div className="mat-field">
                                  <label className="mat-label" style={{ fontSize: "0.72rem" }}>
                                    Sub-Field #{idx + 1} (ગુજરાતી)
                                  </label>
                                  <input
                                    className="mat-input"
                                    style={{ padding: "6px 8px", fontSize: "0.8rem" }}
                                    placeholder={`દા.ત. ${idx === 0 ? "નામ" : idx === 1 ? "પિતાનું નામ" : "અટક"}`}
                                    value={sf.labelGu || ""}
                                    onChange={(e) => updateSubAt(idx, { labelGu: e.target.value })}
                                  />
                                </div>
                                <div className="mat-field">
                                  <label className="mat-label" style={{ fontSize: "0.72rem" }}>
                                    Input Type
                                  </label>
                                  <select
                                    className="mat-select"
                                    style={{ padding: "6px 8px", fontSize: "0.8rem" }}
                                    value={sf.type || "text"}
                                    onChange={(e) => updateSubAt(idx, { type: e.target.value })}
                                  >
                                    <option value="text">Text Input</option>
                                    <option value="dropdown">Dropdown (Master Data)</option>
                                  </select>
                                </div>
                                <div style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
                                  <button
                                    type="button"
                                    className="mat-btn mat-btn-outline mat-btn-sm"
                                    disabled={isLastVisible}
                                    title={
                                      sf.hidden
                                        ? "Unhide this sub-field on the form"
                                        : isLastVisible
                                        ? "At least 1 sub-field must remain visible"
                                        : "Hide this sub-field (keeps settings saved)"
                                    }
                                    style={{
                                      padding: "6px 8px",
                                      fontSize: "0.76rem",
                                      borderColor: sf.hidden ? "#0D4B5E" : "#CBD5E1",
                                      color: sf.hidden ? "#0D4B5E" : "#475569",
                                      background: sf.hidden ? "#E0F2FE" : "#FFFFFF",
                                      opacity: isLastVisible ? 0.45 : 1
                                    }}
                                    onClick={() => updateSubAt(idx, { hidden: !sf.hidden })}
                                  >
                                    {sf.hidden ? "👁️ Unhide" : "🙈 Hide"}
                                  </button>
                                  <button
                                    type="button"
                                    className="mat-btn mat-btn-danger mat-btn-sm"
                                    disabled={subList.length <= 2}
                                    title="Remove Sub-Field (min 2 required)"
                                    style={{ padding: "6px 8px", fontSize: "0.76rem", opacity: subList.length <= 2 ? 0.45 : 1 }}
                                    onClick={() => removeSubAt(idx)}
                                  >
                                    🗑️
                                  </button>
                                </div>
                              </div>

                              {sf.type === "dropdown" && (
                                <div
                                  style={{
                                    display: "grid",
                                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                                    gap: 8,
                                    paddingTop: 4,
                                    borderTop: "1px dashed #E2E8F0"
                                  }}
                                >
                                  <div className="mat-field">
                                    <label className="mat-label" style={{ fontSize: "0.72rem" }}>
                                      Connect to Master File / Support Table
                                    </label>
                                    {renderMasterSourceDropdown({
                                      masterKey: sf.masterKey,
                                      supportTableId: sf.supportTableId,
                                      allowSupport: true,
                                      compact: true,
                                      onSelect: (patch) => {
                                        const tbl = getLinkedTableForSource(patch.masterKey, patch.supportTableId);
                                        const pCol = tbl ? tbl.primaryColumn || tbl.columns?.[0] || "" : "";
                                        updateSubAt(idx, { ...patch, sourceColumn: pCol });
                                      }
                                    })}
                                  </div>

                                  {linkedSubTbl && Array.isArray(linkedSubTbl.columns) && linkedSubTbl.columns.length > 1 && (
                                    <div className="mat-field">
                                      <label className="mat-label" style={{ fontSize: "0.72rem" }}>
                                        Dropdown Column
                                      </label>
                                      <select
                                        className="mat-select"
                                        style={{ padding: "5px 8px", fontSize: "0.76rem" }}
                                        value={sf.sourceColumn || linkedSubTbl.primaryColumn || linkedSubTbl.columns[0]}
                                        onChange={(e) => updateSubAt(idx, { sourceColumn: e.target.value })}
                                      >
                                        {linkedSubTbl.columns.map((c) => (
                                          <option key={c} value={c}>
                                            {c}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  )}

                                  {!sf.masterKey && !sf.supportTableId && (
                                    <div className="mat-field">
                                      <label className="mat-label" style={{ fontSize: "0.72rem" }}>
                                        Inline Options (comma-separated)
                                      </label>
                                      <input
                                        className="mat-input"
                                        style={{ padding: "5px 8px", fontSize: "0.76rem" }}
                                        placeholder="e.g. Parmar, Chauhan, Gohil"
                                        value={sf.inlineOptionsText || ""}
                                        onChange={(e) => updateSubAt(idx, { inlineOptionsText: e.target.value })}
                                      />
                                    </div>
                                  )}

                                  <label
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 6,
                                      fontSize: "0.74rem",
                                      fontWeight: 600,
                                      color: "#92400E",
                                      background: "#FFFBEB",
                                      border: "1px solid #FDE68A",
                                      borderRadius: 6,
                                      padding: "5px 8px",
                                      cursor: "pointer",
                                      alignSelf: "end"
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={Boolean(sf.allowOther)}
                                      onChange={(e) => updateSubAt(idx, { allowOther: e.target.checked })}
                                    />
                                    Allow &quot;Other&quot; option (+ * mark)
                                  </label>
                                </div>
                              )}

                              {/* Link / Auto-Sync this sub-field to a Database / Reporting field (e.g. Surname) */}
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  flexWrap: "wrap",
                                  paddingTop: 4,
                                  borderTop: "1px dashed #E2E8F0"
                                }}
                              >
                                <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "#0D4B5E" }}>
                                  🔗 Sync to Database / Report Field:
                                </span>
                                <select
                                  className="mat-select"
                                  style={{ width: "auto", padding: "4px 8px", fontSize: "0.75rem" }}
                                  value={sf.syncToField || ""}
                                  onChange={(e) => updateSubAt(idx, { syncToField: e.target.value })}
                                >
                                  <option value="">-- None (Combined Only) --</option>
                                  <option value="surname">Surname (Database &amp; Surname-Wise Reports)</option>
                                  <option value="fatherName">Father&apos;s Name</option>
                                  <option value="motherName">Mother&apos;s Name</option>
                                  <option value="gotra">Gotra / Kuldevi</option>
                                  <option value="nativeVillage">Native Village (Vatan)</option>
                                  <option value="city">Current City</option>
                                  <option value="mosal">Mosal</option>
                                </select>
                                {sf.syncToField === "surname" && (
                                  <span
                                    style={{
                                      fontSize: "0.71rem",
                                      fontWeight: 700,
                                      color: "#166534",
                                      background: "#DCFCE7",
                                      padding: "2px 8px",
                                      borderRadius: 999
                                    }}
                                  >
                                    ✓ Auto-fills DB Surname &amp; unlocks hiding standalone Surname card
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                        <div className="mat-field">
                          <label className="mat-label">Combine Separator</label>
                          <select
                            className="mat-select"
                            value={quickFieldDraft.subFieldSeparator !== undefined ? quickFieldDraft.subFieldSeparator : " "}
                            onChange={(e) =>
                              setQuickFieldDraft({ ...quickFieldDraft, subFieldSeparator: e.target.value })
                            }
                          >
                            <option value=" ">Space (e.g. Rohan Rameshbhai Parmar)</option>
                            <option value=", ">Comma + Space (e.g. Part 1, Part 2)</option>
                            <option value=" - ">Dash (e.g. Part 1 - Part 2)</option>
                          </select>
                        </div>
                        <label
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: "0.8rem",
                            fontWeight: 600,
                            color: "#0F172A",
                            cursor: "pointer",
                            alignSelf: "end",
                            paddingBottom: 6
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={quickFieldDraft.autoTitleCase !== false}
                            onChange={(e) =>
                              setQuickFieldDraft({ ...quickFieldDraft, autoTitleCase: e.target.checked })
                            }
                          />
                          Auto Title-Case for text sub-fields
                        </label>
                      </div>
                    </div>
                  );
                })()}

                {["dropdown", "multiselect", "radio"].includes(quickFieldDraft.type) && (
                  <>
                    <div className="mat-field">
                      <label className="mat-label">Connect to Master File / Support Table</label>
                      {renderMasterSourceDropdown({
                        masterKey: quickFieldDraft.masterKey,
                        supportTableId: quickFieldDraft.supportTableId,
                        allowSupport: quickFieldDraft.type === "dropdown",
                        onSelect: (patch) => {
                          const tbl = getLinkedTableForSource(patch.masterKey, patch.supportTableId);
                          const pCol = tbl ? tbl.primaryColumn || tbl.columns?.[0] || "" : "";
                          const otherCols = tbl ? (tbl.columns || []).filter((c) => c !== pCol) : [];
                          setQuickFieldDraft({
                            ...quickFieldDraft,
                            ...patch,
                            sourceColumn: pCol,
                            extractColumns: otherCols
                          });
                        }
                      })}
                    </div>

                    {!quickFieldDraft.masterKey && !quickFieldDraft.supportTableId && (
                      <div className="mat-field">
                        <label className="mat-label">Inline Options (comma-separated)</label>
                        <input
                          className="mat-input"
                          placeholder="e.g. Yes, No, Partial"
                          value={quickFieldDraft.inlineOptionsText}
                          onChange={(e) =>
                            setQuickFieldDraft({ ...quickFieldDraft, inlineOptionsText: e.target.value })
                          }
                        />
                      </div>
                    )}

                    {quickFieldDraft.type === "dropdown" &&
                      renderSupportingColumnsConfig({
                        masterKey: quickFieldDraft.masterKey,
                        supportTableId: quickFieldDraft.supportTableId,
                        sourceColumn: quickFieldDraft.sourceColumn,
                        extractColumns: quickFieldDraft.extractColumns,
                        showExtractedOnForm: quickFieldDraft.showExtractedOnForm,
                        onChangeConfig: (cfgPatch) =>
                          setQuickFieldDraft({ ...quickFieldDraft, ...cfgPatch })
                      })}
                  </>
                )}
              </div>

              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.84rem", fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={quickFieldDraft.required}
                    onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, required: e.target.checked })}
                  />
                  Required Field (*)
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.84rem", fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={quickFieldDraft.filterable}
                    onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, filterable: e.target.checked })}
                  />
                  Include in Matchmaker 🎛️ More Filters
                </label>
                {quickFieldDraft.type === "dropdown" && (
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: "0.84rem",
                      fontWeight: 600,
                      color: "#92400E",
                      background: "#FFFBEB",
                      border: "1px solid #FDE68A",
                      borderRadius: 6,
                      padding: "4px 10px",
                      cursor: "pointer"
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(quickFieldDraft.allowOther)}
                      onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, allowOther: e.target.checked })}
                    />
                    Allow &quot;Other&quot; option (shows blank free-text box &amp; saves value with * mark)
                  </label>
                )}
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" className="mat-btn mat-btn-primary" disabled={saving}>
                  {editingModalFieldKey ? "💾 Save Field Changes" : "+ Add Field to Form"}
                </button>
                <button
                  type="button"
                  className="mat-btn mat-btn-outline"
                  onClick={() => {
                    setShowQuickAddField(false);
                    setEditingModalFieldKey(null);
                  }}
                >
                  {t.cancel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: PUBLIC CONTACT REQUEST ── */}
      {contactModalProfile && (
        <div className="mat-modal-backdrop" onClick={() => setContactModalProfile(null)}>
          <div className="mat-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mat-modal-header">
              <h3 className="mat-modal-title">
                📩 {t.reqModalTitle} ({contactModalProfile.profileId})
              </h3>
              <button className="mat-close-btn" onClick={() => setContactModalProfile(null)}>
                ✕
              </button>
            </div>

            {contactSent ? (
              <div style={{ textAlign: "center", padding: "20px 10px" }}>
                <div style={{ fontSize: "2.4rem", marginBottom: 8 }}>✅</div>
                <p style={{ fontWeight: 700, color: "#15803D" }}>{t.reqSuccess}</p>
                <button className="mat-btn mat-btn-teal" onClick={() => setContactModalProfile(null)}>
                  {t.close}
                </button>
              </div>
            ) : (
              <form onSubmit={handleContactRequestSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <p className="mat-card-sub" style={{ marginBottom: 4 }}>
                  {t.reqModalSubtitle}
                </p>
                <div
                  style={{
                    background: "#F8FAFC",
                    border: "1px solid #E2E8F0",
                    borderRadius: 8,
                    padding: "8px 12px",
                    fontSize: "0.82rem"
                  }}
                >
                  <strong>{contactModalProfile.profileId}</strong> • {contactModalProfile.surname} •{" "}
                  {contactModalProfile.gender} • {calculateAge(contactModalProfile.dob) ?? "-"} {t.yrs} •{" "}
                  {contactModalProfile.city}
                </div>
                <div className="mat-field">
                  <label className="mat-label">{t.reqYourName}</label>
                  <input
                    className="mat-input"
                    required
                    value={contactForm.name}
                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                  />
                </div>
                <div className="mat-field">
                  <label className="mat-label">{t.reqYourMobile}</label>
                  <input
                    type="tel"
                    className="mat-input"
                    required
                    value={contactForm.mobile}
                    onChange={(e) => setContactForm({ ...contactForm, mobile: e.target.value })}
                  />
                </div>
                <div className="mat-field">
                  <label className="mat-label">{t.reqYourProfileId}</label>
                  <input
                    className="mat-input"
                    value={contactForm.senderProfileId}
                    onChange={(e) => setContactForm({ ...contactForm, senderProfileId: e.target.value })}
                    placeholder="e.g. MAT-1002"
                  />
                </div>
                <div className="mat-field">
                  <label className="mat-label">{t.reqMessage}</label>
                  <textarea
                    rows={3}
                    className="mat-textarea"
                    value={contactForm.message}
                    onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                  />
                </div>
                <button type="submit" className="mat-btn mat-btn-primary" disabled={saving}>
                  {t.reqSubmit}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: ADMIN FULL PROFILE DETAIL VIEW ── */}
      {isAdmin && adminViewProfile && (
        <div className="mat-modal-backdrop" onClick={() => setAdminViewProfile(null)}>
          <div className="mat-modal wide" onClick={(e) => e.stopPropagation()}>
            <div className="mat-modal-header">
              <h3 className="mat-modal-title">
                🛡️ {adminViewProfile.fullName} ({adminViewProfile.profileId})
              </h3>
              <button className="mat-close-btn" onClick={() => setAdminViewProfile(null)}>
                ✕
              </button>
            </div>

            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginBottom: 18 }}>
              {adminViewProfile.photo ? (
                <img src={adminViewProfile.photo} alt={adminViewProfile.fullName} className="mat-thumb-lg" />
              ) : (
                <div
                  className="mat-thumb-lg"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "#F1F5F9",
                    fontSize: "2.5rem"
                  }}
                >
                  👤
                </div>
              )}
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ marginBottom: 8 }}>{formatStatusBadge(adminViewProfile.status)}</div>
                <div style={{ fontSize: "0.9rem", lineHeight: 1.7 }}>
                  <div><strong>{t.surname}:</strong> {adminViewProfile.surname}</div>
                  <div>
                    <strong>{t.gender} / {t.age}:</strong> {adminViewProfile.gender} •{" "}
                    {calculateAge(adminViewProfile.dob) ?? "-"} {t.yrs} ({adminViewProfile.dob})
                  </div>
                  <div><strong>{t.mobile}:</strong> {adminViewProfile.mobile}</div>
                  <div><strong>{t.lblEmail}:</strong> {adminViewProfile.email || "-"}</div>
                  <div>
                    <strong>Payment:</strong>{" "}
                    {adminViewProfile.paymentMode === "paid"
                      ? `Paid ₹${adminViewProfile.feeAmount} (UTR: ${adminViewProfile.paymentUtr || "-"})`
                      : "Free"}
                  </div>
                </div>
              </div>
            </div>

            <div className="mat-form-grid" style={{ fontSize: "0.84rem", lineHeight: 1.65 }}>
              <div><strong>{t.height}:</strong> {adminViewProfile.height || "-"}</div>
              <div><strong>{t.maritalStatus}:</strong> {adminViewProfile.maritalStatus || "-"}</div>
              <div><strong>{t.lblDiet}:</strong> {adminViewProfile.diet || "-"}</div>
              <div><strong>{t.nativeVillage}:</strong> {adminViewProfile.nativeVillage || "-"}</div>
              <div><strong>{t.mosal}:</strong> {adminViewProfile.mosal || "-"}</div>
              <div><strong>{t.lblGotra}:</strong> {adminViewProfile.gotra || "-"}</div>
              <div>
                <strong>{t.city}:</strong> {adminViewProfile.city || "-"}{" "}
                {adminViewProfile.isNri ? "(NRI)" : ""}
              </div>
              <div><strong>{t.education}:</strong> {adminViewProfile.education || "-"}</div>
              <div><strong>{t.occupation}:</strong> {adminViewProfile.occupation || "-"}</div>
              <div><strong>{t.lblCompany}:</strong> {adminViewProfile.company || "-"}</div>
              <div><strong>{t.lblIncome}:</strong> {adminViewProfile.income || "-"}</div>
              <div><strong>{t.lblFatherName}:</strong> {adminViewProfile.fatherName || "-"}</div>
              <div><strong>{t.lblMotherName}:</strong> {adminViewProfile.motherName || "-"}</div>
              <div><strong>{t.lblSiblings}:</strong> {adminViewProfile.siblings || "-"}</div>
              <div><strong>{t.lblManagedBy}:</strong> {adminViewProfile.managedBy || "-"}</div>
            </div>

            {adminViewProfile.notes && (
              <div
                style={{
                  marginTop: 14,
                  background: "#F8FAFC",
                  padding: 12,
                  borderRadius: 8,
                  fontSize: "0.84rem"
                }}
              >
                <strong>{t.lblNotes}:</strong> {adminViewProfile.notes}
              </div>
            )}

            {/* Audit & Tracking Log */}
            <div
              style={{
                marginTop: 14,
                background: "#F8FAFC",
                border: "1px solid #CBD5E1",
                borderRadius: 10,
                padding: 12,
                fontSize: "0.8rem",
                lineHeight: 1.65
              }}
            >
              <div style={{ fontWeight: 800, color: "#0D4B5E", marginBottom: 6 }}>
                📋 Audit &amp; Tracking Details
              </div>
              <div className="mat-form-grid" style={{ gap: 6 }}>
                <div>
                  <strong>Submitted By:</strong> {adminViewProfile.submittedBy || "-"}{" "}
                  <span style={{ color: "#64748B" }}>
                    ({formatAuditDateTime(adminViewProfile.submittedAt || adminViewProfile.createdAt)})
                  </span>
                </div>
                <div>
                  <strong>Last Updated By:</strong> {adminViewProfile.updatedBy || "-"}{" "}
                  <span style={{ color: "#64748B" }}>({formatAuditDateTime(adminViewProfile.updatedAt)})</span>
                </div>
                <div>
                  <strong>Verified By:</strong> {adminViewProfile.verifiedBy || "-"}{" "}
                  {adminViewProfile.verifiedAt && (
                    <span style={{ color: "#15803D" }}>({formatAuditDateTime(adminViewProfile.verifiedAt)})</span>
                  )}
                </div>
                <div>
                  <strong>Approved By:</strong> {adminViewProfile.approvedBy || "-"}{" "}
                  {adminViewProfile.approvedAt && (
                    <span style={{ color: "#15803D" }}>({formatAuditDateTime(adminViewProfile.approvedAt)})</span>
                  )}
                </div>
              </div>
              {Array.isArray(adminViewProfile.editHistory) && adminViewProfile.editHistory.length > 0 && (
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed #CBD5E1" }}>
                  <div style={{ fontWeight: 700, fontSize: "0.74rem", color: "#475569", marginBottom: 4 }}>
                    Recent Edit History:
                  </div>
                  {adminViewProfile.editHistory.slice(0, 5).map((h, i) => (
                    <div key={i} style={{ fontSize: "0.74rem", color: "#334155" }}>
                      • <strong>{h.by}</strong> ({formatAuditDateTime(h.editedAt)}): {h.note}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 18 }}>
              {!adminViewProfile.verifiedBy && (
                <button
                  className="mat-btn mat-btn-teal"
                  onClick={() => handleAdminVerifyProfile(adminViewProfile.profileId)}
                >
                  ✅ Mark Verified
                </button>
              )}
              {adminViewProfile.status !== "approved" && (
                <button
                  className="mat-btn mat-btn-success"
                  onClick={() => handleAdminStatusChange(adminViewProfile.profileId, "approved")}
                >
                  ✓ {t.approve}
                </button>
              )}
              {adminViewProfile.status !== "rejected" && (
                <button
                  className="mat-btn mat-btn-danger"
                  onClick={() => handleAdminStatusChange(adminViewProfile.profileId, "rejected")}
                >
                  ✕ {t.reject}
                </button>
              )}
              {adminViewProfile.status !== "married" && (
                <button
                  className="mat-btn mat-btn-outline"
                  onClick={() => handleAdminStatusChange(adminViewProfile.profileId, "married")}
                >
                  💍 {t.markMarried}
                </button>
              )}
              <button className="mat-btn mat-btn-outline" onClick={() => handleStartEditProfile(adminViewProfile)}>
                ✏️ {t.edit}
              </button>
              <button className="mat-btn mat-btn-teal" onClick={() => exportSingleBiodataPdf(adminViewProfile, activeCustomFields, activeSupportTables, activeMasterTables)}>
                📄 {t.downloadBiodata}
              </button>
              <button
                type="button"
                className="mat-btn mat-btn-success"
                onClick={() => shareSingleBiodataWhatsAppText(adminViewProfile, activeCustomFields, activeSupportTables, activeMasterTables)}
                title="Share Biodata on WhatsApp as English & Gujarati Text"
              >
                📤 Share WA Text
              </button>
              <button
                type="button"
                className="mat-btn mat-btn-outline"
                style={{ borderColor: "#0D9488", color: "#0F766E", fontWeight: 700 }}
                onClick={() => shareSingleBiodataPdf(adminViewProfile, activeCustomFields, activeSupportTables, activeMasterTables)}
                title="Share Bilingual PDF via WhatsApp / Device Share"
              >
                📤 Share PDF
              </button>
              <button
                type="button"
                className="mat-btn mat-btn-outline"
                style={{ borderColor: "#B45309", color: "#92400E", background: "#FFFBEB", fontWeight: 700 }}
                onClick={() => shareSingleBiodataImage(adminViewProfile, activeCustomFields, activeSupportTables, activeMasterTables)}
                title="Share Biodata as Image on WhatsApp (visible directly in chat)"
              >
                🖼️ Share Image
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: ADD / RENAME CUSTOM SECTION ── */}
      {isAdmin && showSectionModal && (
        <div className="mat-modal-backdrop" onClick={() => setShowSectionModal(false)}>
          <div className="mat-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mat-modal-header">
              <h3 className="mat-modal-title">
                {editingSectionId ? "✏️ Rename Form Section" : "➕ Add New Form Section"}
              </h3>
              <button className="mat-close-btn" onClick={() => setShowSectionModal(false)}>
                ✕
              </button>
            </div>
            <p className="mat-card-sub">
              Create a new heading section on the Submit Biodata form (e.g., <strong>Medical History</strong>, <strong>Partner Preferences</strong>, or <strong>Horoscope / Kundali Details</strong>). Section numbers (1., 2., 3. ...) are assigned automatically based on order, and you can reorder sections anytime using ⬆️ / ⬇️.
            </p>
            <form onSubmit={handleSaveSectionModal} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="mat-field">
                <label className="mat-label">Section Title (English) *</label>
                <input
                  className="mat-input"
                  required
                  placeholder="e.g. Medical History (no need to type section number)"
                  value={sectionTitleEn}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setSectionTitleEn(nextVal);
                    if (autoTranslateEnabled) {
                      scheduleAutoTranslate("section_modal_en", nextVal, "enToGu", (guOut) => {
                        if (guOut) setSectionTitleGu(guOut);
                      });
                    }
                  }}
                />
              </div>
              <div className="mat-field">
                <label className="mat-label">Section Title (Gujarati — Auto / Editable)</label>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    className="mat-input"
                    style={{ flex: 1, background: "#FFFDF5", borderColor: "#FDE68A" }}
                    placeholder="દા.ત. મેડિકલ હિસ્ટ્રી"
                    value={sectionTitleGu}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setSectionTitleGu(nextVal);
                      if (autoTranslateEnabled && !String(sectionTitleEn || "").trim()) {
                        scheduleAutoTranslate("section_modal_gu", nextVal, "guToEn", (enOut) => {
                          if (enOut) setSectionTitleEn(enOut);
                        });
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="mat-btn mat-btn-outline mat-btn-sm"
                    style={{ borderColor: "#F59E0B", background: "#FEF3C7", color: "#92400E", fontWeight: 700, flexShrink: 0 }}
                    disabled={Boolean(translatingFields.section_modal_en)}
                    onClick={() => {
                      const src = String(sectionTitleEn || "").trim();
                      if (!src) return;
                      scheduleAutoTranslate("section_modal_en", src, "enToGu", (guOut) => {
                        if (guOut) setSectionTitleGu(guOut);
                      });
                    }}
                    title="Translate English title to Gujarati"
                  >
                    {translatingFields.section_modal_en ? "⏳" : "🌐 Translate"}
                  </button>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button type="submit" className="mat-btn mat-btn-primary" disabled={saving}>
                  {editingSectionId ? "💾 Save Section Title" : "+ Add Section to Form"}
                </button>
                <button
                  type="button"
                  className="mat-btn mat-btn-outline"
                  onClick={() => setShowSectionModal(false)}
                >
                  {t.cancel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: PASSWORD-PROTECTED RESET FORM LAYOUT (DOUBLE PASSWORD) ── */}
      {isAdmin && showResetLayoutModal && (
        <div
          className="mat-modal-backdrop"
          onClick={() => !resetPassVerifying && setShowResetLayoutModal(false)}
        >
          <div className="mat-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mat-modal-header">
              <h3 className="mat-modal-title" style={{ color: "#991B1B" }}>
                🔐 Confirm Reset Form Layout
              </h3>
              <button
                className="mat-close-btn"
                disabled={resetPassVerifying}
                onClick={() => setShowResetLayoutModal(false)}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                background: "#FEF2F2",
                border: "1px solid #FCA5A5",
                borderLeft: "4px solid #DC2626",
                borderRadius: 8,
                padding: "10px 12px",
                marginBottom: 14,
                fontSize: "0.82rem",
                color: "#991B1B",
                lineHeight: 1.5
              }}
            >
              <strong>⚠️ Warning Notification:</strong> You are about to reset all Submit Biodata sections, field ordering, renamed built-in labels, hidden fields, and layout widths back to factory defaults. Submitted candidate profiles will remain safe.
              <div style={{ marginTop: 4, fontWeight: 700 }}>
                To prevent accidental resets, please enter your Admin Password twice below ({adminAuth?.email}).
              </div>
            </div>

            {resetPassError && (
              <div
                style={{
                  background: "#FEE2E2",
                  color: "#991B1B",
                  padding: "8px 12px",
                  borderRadius: 8,
                  fontSize: "0.82rem",
                  marginBottom: 12,
                  fontWeight: 600
                }}
              >
                ⚠️ {resetPassError}
              </div>
            )}

            <form onSubmit={handleConfirmResetFieldOrder} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="mat-field">
                <label className="mat-label">Admin Password (1st Entry) *</label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  className="mat-input"
                  placeholder="Enter your Admin Password"
                  value={resetPass1}
                  onChange={(e) => setResetPass1(e.target.value)}
                />
              </div>
              <div className="mat-field">
                <label className="mat-label">Re-enter Admin Password (2nd Confirmation) *</label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  className="mat-input"
                  placeholder="Re-enter the same Admin Password"
                  value={resetPass2}
                  onChange={(e) => setResetPass2(e.target.value)}
                />
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button
                  type="submit"
                  className="mat-btn mat-btn-danger"
                  disabled={resetPassVerifying || saving}
                >
                  {resetPassVerifying ? "Verifying Password..." : "🔐 Verify & Reset to Default"}
                </button>
                <button
                  type="button"
                  className="mat-btn mat-btn-outline"
                  disabled={resetPassVerifying}
                  onClick={() => setShowResetLayoutModal(false)}
                >
                  {t.cancel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: EXISTING PORTAL MEMBER LOGIN (SMS OTP) ── */}
      {showPublicLogin && (
        <UserLoginModal
          subtitle={
            pendingLoginAction?.type === "request"
              ? "Login via Mobile OTP to request contact information for this profile."
              : "Login via Mobile OTP to submit or update your Matrimony Biodata."
          }
          onClose={() => {
            setShowPublicLogin(false);
            setPendingLoginAction(null);
          }}
          onPublicLogin={handlePublicLoginSuccess}
        />
      )}
    </div>
  );
}
