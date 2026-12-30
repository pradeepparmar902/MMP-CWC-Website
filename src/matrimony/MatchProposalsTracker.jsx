import React, { useEffect, useMemo, useRef, useState } from "react";
import { exportProposalsExcel, exportProposalsJson } from "./matrimonyApi";

const RESPONSE_META = {
  pending: { label: "⏳ Pending", bg: "#FEF3C7", color: "#92400E", border: "#FCD34D" },
  yes: { label: "✅ Yes", bg: "#DCFCE7", color: "#166534", border: "#86EFAC" },
  no: { label: "❌ No", bg: "#FEE2E2", color: "#991B1B", border: "#FCA5A5" },
  on_hold: { label: "⏸️ On Hold", bg: "#E0F2FE", color: "#0369A1", border: "#7DD3FC" }
};

const formatShortDate = (iso) => {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return String(iso);
  }
};

export default function MatchProposalsTracker({
  proposals = [],
  profiles = [],
  initialCandidateId = "",
  saving = false,
  onUpdateProposal,
  onDeleteProposal,
  onProposeReverse,
  onConfirmMatch,
  onViewProfile,
  onOpenMatchmakingFor,
  onLoadTestProfiles,
  onRefresh,
  refreshing = false
}) {
  const [selectedCandidateId, setSelectedCandidateId] = useState(initialCandidateId || "");
  useEffect(() => {
    if (initialCandidateId) setSelectedCandidateId(initialCandidateId);
  }, [initialCandidateId]);
  const [candidateSearch, setCandidateSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tableSearch, setTableSearch] = useState("");
  const [commentDrafts, setCommentDrafts] = useState({});
  const [proposerCommentDrafts, setProposerCommentDrafts] = useState({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmPartnerId, setConfirmPartnerId] = useState("");
  const [confirmOutsideName, setConfirmOutsideName] = useState("");
  const [confirmDate, setConfirmDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [confirmNote, setConfirmNote] = useState("");
  const [confirmMsg, setConfirmMsg] = useState("");
  const confirmBoxRef = useRef(null);
  const confirmedListRef = useRef(null);

  const confirmedProfiles = useMemo(() => {
    return (profiles || [])
      .filter((p) => p.status === "engaged_app" || p.status === "engaged_outside" || p.status === "married")
      .sort((a, b) => String(b.closedAt || b.closedDate || "").localeCompare(String(a.closedAt || a.closedDate || "")));
  }, [profiles]);

  useEffect(() => {
    setConfirmOpen(false);
    setConfirmPartnerId("");
    setConfirmOutsideName("");
    setConfirmNote("");
    setConfirmMsg("");
  }, [selectedCandidateId]);

  const profileMap = useMemo(() => {
    const map = new Map();
    (profiles || []).forEach((p) => {
      if (p?.profileId) map.set(p.profileId, p);
    });
    return map;
  }, [profiles]);

  const getProfileLabel = (pid) => {
    const p = profileMap.get(pid);
    if (!p) return pid || "-";
    return `${p.profileId} — ${p.fullName || p.surname || "Profile"}`;
  };

  // Detect mutual Yes pairs (A said Yes to B AND B said Yes to A)
  const mutualYesPairSet = useMemo(() => {
    const yesPairs = new Set();
    const mutual = new Set();
    (proposals || []).forEach((mp) => {
      if (mp.response === "yes") {
        yesPairs.add(`${mp.toProfileId}__${mp.proposedProfileId}`);
      }
    });
    (proposals || []).forEach((mp) => {
      if (
        mp.response === "yes" &&
        yesPairs.has(`${mp.proposedProfileId}__${mp.toProfileId}`)
      ) {
        mutual.add(`${mp.toProfileId}__${mp.proposedProfileId}`);
      }
    });
    return mutual;
  }, [proposals]);

  const isMutualYes = (mp) => mutualYesPairSet.has(`${mp.toProfileId}__${mp.proposedProfileId}`);

  const stats = useMemo(() => {
    const all = proposals || [];
    const scoped = selectedCandidateId
      ? all.filter((mp) => mp.toProfileId === selectedCandidateId || mp.proposedProfileId === selectedCandidateId)
      : all;
    let pending = 0;
    let yes = 0;
    let no = 0;
    let onHold = 0;
    const mutualUniquePairs = new Set();
    scoped.forEach((mp) => {
      if (mp.response === "yes") yes++;
      else if (mp.response === "no") no++;
      else if (mp.response === "on_hold") onHold++;
      else pending++;
      if (isMutualYes(mp)) {
        const pairKey = [mp.toProfileId, mp.proposedProfileId].sort().join("__");
        mutualUniquePairs.add(pairKey);
      }
    });
    return {
      total: scoped.length,
      globalTotal: all.length,
      pending,
      yes,
      no,
      onHold,
      mutual: mutualUniquePairs.size
    };
  }, [proposals, mutualYesPairSet, selectedCandidateId]);

  // Candidate options sorted by those with proposals first
  const candidateOptions = useMemo(() => {
    const counts = new Map();
    (proposals || []).forEach((mp) => {
      counts.set(mp.toProfileId, (counts.get(mp.toProfileId) || 0) + 1);
      counts.set(mp.proposedProfileId, (counts.get(mp.proposedProfileId) || 0) + 1);
    });
    const q = candidateSearch.trim().toLowerCase();
    return (profiles || [])
      .filter((p) => {
        if (!q) return true;
        const text = `${p.profileId || ""} ${p.fullName || ""} ${p.surname || ""} ${p.city || ""}`.toLowerCase();
        return text.includes(q);
      })
      .sort((a, b) => {
        const ca = counts.get(a.profileId) || 0;
        const cb = counts.get(b.profileId) || 0;
        if (cb !== ca) return cb - ca;
        return String(a.profileId || "").localeCompare(String(b.profileId || ""));
      });
  }, [profiles, proposals, candidateSearch]);

  const selectedProfile = selectedCandidateId ? profileMap.get(selectedCandidateId) : null;

  // Rule:
  // mp.toProfileId       = Sender / Proposer (Column 1 Selected Candidate, e.g. Rohan)
  // mp.proposedProfileId = Receiver / Proposed Match (Column 2/3 Match, e.g. Priya, Nidhi)
  const proposedBySelected = useMemo(() => {
    if (!selectedCandidateId) return [];
    return (proposals || [])
      .filter((mp) => mp.toProfileId === selectedCandidateId)
      .sort((a, b) => String(b.informedAt || "").localeCompare(String(a.informedAt || "")));
  }, [proposals, selectedCandidateId]);

  const receivedBySelected = useMemo(() => {
    if (!selectedCandidateId) return [];
    return (proposals || [])
      .filter((mp) => mp.proposedProfileId === selectedCandidateId)
      .sort((a, b) => String(b.informedAt || "").localeCompare(String(a.informedAt || "")));
  }, [proposals, selectedCandidateId]);

  const filteredTableRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return (proposals || [])
      .filter((mp) => {
        if (statusFilter === "mutual") {
          if (!isMutualYes(mp)) return false;
        } else if (statusFilter !== "all") {
          if ((mp.response || "pending") !== statusFilter) return false;
        }
        if (!q) return true;
        const toP = profileMap.get(mp.toProfileId);
        const propP = profileMap.get(mp.proposedProfileId);
        const hay = `${mp.toProfileId} ${toP?.fullName || ""} ${toP?.surname || ""} ${mp.proposedProfileId} ${propP?.fullName || ""} ${propP?.surname || ""} ${mp.proposerComment || ""} ${mp.responseComment || ""} ${mp.channel || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => String(b.informedAt || "").localeCompare(String(a.informedAt || "")));
  }, [proposals, statusFilter, tableSearch, profileMap, mutualYesPairSet]);

  const handleSaveComment = (mp) => {
    if (!onUpdateProposal) return;
    const draft = commentDrafts[mp.id];
    if (draft === undefined || draft === (mp.responseComment || "")) return;
    onUpdateProposal(mp.id, { responseComment: draft });
  };

  const handleSaveProposerComment = (mp) => {
    if (!onUpdateProposal) return;
    const draft = proposerCommentDrafts[mp.id];
    if (draft === undefined || draft === (mp.proposerComment || "")) return;
    onUpdateProposal(mp.id, { proposerComment: draft });
  };

  const renderProposalCard = (mp, direction) => {
    // direction === "proposedTo": selected candidate sent proposal to mp.proposedProfileId (receiver responds)
    // direction === "receivedFrom": selected candidate received proposal from mp.toProfileId (selected candidate responds)
    const otherPid = direction === "proposedTo" ? mp.proposedProfileId : mp.toProfileId;
    const otherP = profileMap.get(otherPid);
    const senderP = profileMap.get(mp.toProfileId);
    const receiverP = profileMap.get(mp.proposedProfileId);
    const senderName = senderP?.fullName || senderP?.surname || mp.toProfileId;
    const receiverName = receiverP?.fullName || receiverP?.surname || mp.proposedProfileId;
    const meta = RESPONSE_META[mp.response || "pending"] || RESPONSE_META.pending;
    const curProposerComment =
      proposerCommentDrafts[mp.id] !== undefined ? proposerCommentDrafts[mp.id] : mp.proposerComment || "";
    const curComment = commentDrafts[mp.id] !== undefined ? commentDrafts[mp.id] : mp.responseComment || "";
    const mutual = isMutualYes(mp);
    const reverseMp = (proposals || []).find(
      (p) => p.toProfileId === mp.proposedProfileId && p.proposedProfileId === mp.toProfileId
    );

    return (
      <div
        key={mp.id}
        style={{
          background: "#FFFFFF",
          border: `1.5px solid ${mutual ? "#15803D" : meta.border}`,
          borderRadius: 10,
          padding: "10px 12px",
          display: "flex",
          flexDirection: "column",
          gap: 7
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
          <div>
            <button
              type="button"
              onClick={() => setSelectedCandidateId(otherPid)}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                cursor: "pointer",
                textAlign: "left",
                fontWeight: 800,
                fontSize: "0.86rem",
                color: "#0D4B5E",
                textDecoration: "underline"
              }}
              title="Click to inspect this candidate's two-way proposal history"
            >
              {otherP ? `${otherP.fullName || otherP.surname} (${otherP.profileId})` : otherPid}
            </button>
            {otherP && (
              <div style={{ fontSize: "0.73rem", color: "#475569", marginTop: 2 }}>
                {otherP.surname || "-"} • {otherP.city || "-"} ({otherP.nativeVillage || "-"}) • {otherP.education || "-"}
              </div>
            )}
            <div style={{ fontSize: "0.7rem", color: "#64748B", marginTop: 2 }}>
              {mp.channel || "Manual"} • {formatShortDate(mp.informedAt)} {mp.informedBy ? `by ${mp.informedBy}` : ""}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
            {mutual && (
              <span
                style={{
                  background: "#15803D",
                  color: "#FFFFFF",
                  fontSize: "0.68rem",
                  fontWeight: 800,
                  padding: "2px 7px",
                  borderRadius: 999
                }}
              >
                🤝 Mutual Yes!
              </span>
            )}
            <span
              style={{
                background: meta.bg,
                color: meta.color,
                border: `1px solid ${meta.border}`,
                fontSize: "0.71rem",
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 999
              }}
            >
              {meta.label}
            </span>
            {otherP && onViewProfile && (
              <button
                type="button"
                className="mat-btn mat-btn-outline mat-btn-sm"
                style={{ padding: "2px 7px", fontSize: "0.7rem" }}
                onClick={() => onViewProfile(otherP)}
                title="View full biodata"
              >
                👁️
              </button>
            )}
            {direction === "receivedFrom" &&
              onProposeReverse &&
              selectedProfile &&
              otherP &&
              !(proposals || []).some(
                (p) => p.toProfileId === selectedProfile.profileId && p.proposedProfileId === otherP.profileId
              ) && (
                <button
                  type="button"
                  className="mat-btn mat-btn-outline mat-btn-sm"
                  style={{
                    padding: "2px 8px",
                    fontSize: "0.69rem",
                    borderColor: "#15803D",
                    color: "#166534",
                    background: "#DCFCE7",
                    fontWeight: 700
                  }}
                  disabled={saving}
                  onClick={() => onProposeReverse(selectedProfile, otherP)}
                  title={`Also propose ${selectedProfile.fullName || selectedProfile.profileId} back to ${otherP.fullName || otherP.profileId}`}
                >
                  ⇄ Also Propose Back
                </button>
              )}
            {direction === "proposedTo" &&
              onProposeReverse &&
              selectedProfile &&
              otherP &&
              !(proposals || []).some(
                (p) => p.toProfileId === otherP.profileId && p.proposedProfileId === selectedProfile.profileId
              ) && (
                <button
                  type="button"
                  className="mat-btn mat-btn-outline mat-btn-sm"
                  style={{
                    padding: "2px 8px",
                    fontSize: "0.69rem",
                    borderColor: "#0284C7",
                    color: "#0369A1",
                    background: "#E0F2FE",
                    fontWeight: 700
                  }}
                  disabled={saving}
                  onClick={() => onProposeReverse(otherP, selectedProfile)}
                  title={`Also log reverse proposal from ${otherP.fullName || otherP.profileId} to ${selectedProfile.fullName || selectedProfile.profileId}`}
                >
                  ⇄ Also Log Reverse
                </button>
              )}
            {onConfirmMatch && selectedProfile && otherP && (
              selectedProfile.status === "engaged_app" && selectedProfile.closedPartnerId === otherP.profileId ? (
                <span
                  style={{
                    background: "#059669",
                    color: "#FFFFFF",
                    fontSize: "0.69rem",
                    fontWeight: 800,
                    padding: "2px 8px",
                    borderRadius: 999
                  }}
                >
                  💍 Confirmed Match!
                </span>
              ) : (
                <button
                  type="button"
                  className="mat-btn mat-btn-outline mat-btn-sm"
                  style={{
                    padding: "2px 8px",
                    fontSize: "0.69rem",
                    borderColor: "#D97706",
                    color: "#92400E",
                    background: "#FEF3C7",
                    fontWeight: 700
                  }}
                  disabled={saving}
                  onClick={() => {
                    setConfirmPartnerId(otherP.profileId);
                    setConfirmOpen(true);
                    setConfirmMsg("");
                    setTimeout(() => {
                      confirmBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }, 50);
                  }}
                  title={`Confirm engagement / marriage between ${selectedProfile.fullName || selectedProfile.profileId} and ${otherP.fullName || otherP.profileId}`}
                >
                  💍 Confirm
                </button>
              )
            )}
            {onDeleteProposal && (
              <button
                type="button"
                className="mat-btn mat-btn-outline mat-btn-sm"
                style={{ padding: "2px 7px", fontSize: "0.7rem", borderColor: "#FECACA", color: "#DC2626" }}
                disabled={saving}
                onClick={() => {
                  if (window.confirm("Remove this proposal tracking entry?")) onDeleteProposal(mp.id);
                }}
                title="Delete proposal record"
              >
                🗑️
              </button>
            )}
          </div>
        </div>

        {/* 1-Click Yes / No / On Hold / Pending Response Buttons */}
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: "0.71rem", fontWeight: 700, color: "#475569" }}>
            {direction === "receivedFrom"
              ? `${selectedProfile?.fullName || selectedCandidateId}'s Response:`
              : `${otherP?.fullName || otherPid}'s Response:`}
          </span>
          {["yes", "no", "on_hold", "pending"].map((respKey) => {
            const rMeta = RESPONSE_META[respKey];
            const active = (mp.response || "pending") === respKey;
            return (
              <button
                key={respKey}
                type="button"
                disabled={saving}
                onClick={() => onUpdateProposal && onUpdateProposal(mp.id, { response: respKey })}
                style={{
                  border: `1px solid ${active ? rMeta.color : "#CBD5E1"}`,
                  background: active ? rMeta.bg : "#F8FAFC",
                  color: active ? rMeta.color : "#475569",
                  fontWeight: active ? 800 : 600,
                  fontSize: "0.7rem",
                  borderRadius: 999,
                  padding: "2px 8px",
                  cursor: "pointer"
                }}
              >
                {rMeta.label}
              </button>
            );
          })}
        </div>

        {/* Two-Line Remarks: Line 1 = Proposer's Remark, Line 2 = Receiver's / Proposee's Remark */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 2 }}>
          <div>
            <div style={{ fontSize: "0.69rem", fontWeight: 700, color: "#0F766E", marginBottom: 2 }}>
              ✍️ Remark by {senderName} (Proposer):
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                type="text"
                className="mat-input"
                style={{ padding: "5px 8px", fontSize: "0.78rem", flex: 1, background: "#F0FDFA", borderColor: "#99F6E4" }}
                placeholder={`Remark by ${senderName} (e.g. Liked education / family background)...`}
                value={curProposerComment}
                onChange={(e) => setProposerCommentDrafts((prev) => ({ ...prev, [mp.id]: e.target.value }))}
                onBlur={() => handleSaveProposerComment(mp)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSaveProposerComment(mp);
                  }
                }}
              />
              {proposerCommentDrafts[mp.id] !== undefined &&
                proposerCommentDrafts[mp.id] !== (mp.proposerComment || "") && (
                  <button
                    type="button"
                    className="mat-btn mat-btn-success mat-btn-sm"
                    style={{ padding: "4px 9px", fontSize: "0.72rem" }}
                    disabled={saving}
                    onClick={() => handleSaveProposerComment(mp)}
                  >
                    💾 Save
                  </button>
                )}
            </div>
          </div>

          <div>
            <div style={{ fontSize: "0.69rem", fontWeight: 700, color: "#1D4ED8", marginBottom: 2 }}>
              💬 Remark for / by {receiverName} (Proposee Response):
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                type="text"
                className="mat-input"
                style={{ padding: "5px 8px", fontSize: "0.78rem", flex: 1, background: "#EFF6FF", borderColor: "#BFDBFE" }}
                placeholder={`Response remark by ${receiverName} (e.g. Family liked profile, Ready to meet)...`}
                value={curComment}
                onChange={(e) => setCommentDrafts((prev) => ({ ...prev, [mp.id]: e.target.value }))}
                onBlur={() => handleSaveComment(mp)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSaveComment(mp);
                  }
                }}
              />
              {commentDrafts[mp.id] !== undefined && commentDrafts[mp.id] !== (mp.responseComment || "") && (
                <button
                  type="button"
                  className="mat-btn mat-btn-success mat-btn-sm"
                  style={{ padding: "4px 9px", fontSize: "0.72rem" }}
                  disabled={saving}
                  onClick={() => handleSaveComment(mp)}
                >
                  💾 Save
                </button>
              )}
            </div>
          </div>

          {/* When BOTH proposed to each other, also show remarks from the reverse proposal */}
          {reverseMp && (reverseMp.proposerComment || reverseMp.responseComment) && (
            <div
              style={{
                background: "#FEFCE8",
                border: "1px dashed #F59E0B",
                borderRadius: 8,
                padding: "6px 9px",
                fontSize: "0.72rem",
                color: "#78350F",
                display: "flex",
                flexDirection: "column",
                gap: 3
              }}
            >
              <div style={{ fontWeight: 800, color: "#92400E" }}>
                ⇄ Two-Way Proposal Remarks ({receiverName} → {senderName} •{" "}
                {(RESPONSE_META[reverseMp.response || "pending"] || RESPONSE_META.pending).label}):
              </div>
              {reverseMp.proposerComment && (
                <div>
                  <strong>{receiverName}:</strong> {reverseMp.proposerComment}
                </div>
              )}
              {reverseMp.responseComment && (
                <div>
                  <strong>{senderName}:</strong> {reverseMp.responseComment}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="mat-card" style={{ borderTop: "4px solid #7C3AED", marginTop: 18 }}>
      <h3 className="mat-card-title">
        <span>🤝 Matchmaking Proposal Tracker (Admin Two-Way Dashboard)</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {onLoadTestProfiles && (
            <button
              type="button"
              className="mat-btn mat-btn-outline mat-btn-sm"
              style={{ borderColor: "#7C3AED", color: "#5B21B6", background: "#F5F3FF", fontWeight: 700 }}
              disabled={saving}
              onClick={onLoadTestProfiles}
              title="Add 5 Male + 5 Female approved dummy profiles (without affecting real entries) to test Matchmaking & Proposal Tracker"
            >
              🧪 Add 5M + 5F Dummy Profiles
            </button>
          )}
          <button
            type="button"
            className="mat-btn mat-btn-outline mat-btn-sm"
            style={{ borderColor: "#15803D", color: "#166534", fontWeight: 700 }}
            onClick={() => {
              const scoped = selectedCandidateId
                ? (proposals || []).filter((mp) => mp.toProfileId === selectedCandidateId || mp.proposedProfileId === selectedCandidateId)
                : proposals || [];
              const fname = selectedCandidateId
                ? `Matrimony_Proposals_${selectedCandidateId}.xlsx`
                : "Matrimony_All_Proposals.xlsx";
              exportProposalsExcel(scoped, profiles, fname);
            }}
            title={selectedCandidateId ? "Export this candidate's proposals to Excel" : "Export all proposals to Excel"}
          >
            📊 Excel {selectedCandidateId ? `(${selectedCandidateId})` : "(All)"}
          </button>
          <button
            type="button"
            className="mat-btn mat-btn-outline mat-btn-sm"
            style={{ borderColor: "#0284C7", color: "#0369A1", fontWeight: 700 }}
            onClick={() => {
              const scoped = selectedCandidateId
                ? (proposals || []).filter((mp) => mp.toProfileId === selectedCandidateId || mp.proposedProfileId === selectedCandidateId)
                : proposals || [];
              const fname = selectedCandidateId
                ? `Matrimony_Proposals_${selectedCandidateId}.json`
                : "Matrimony_All_Proposals.json";
              exportProposalsJson(scoped, profiles, fname);
            }}
            title={selectedCandidateId ? "Export this candidate's proposals to JSON" : "Export all proposals to JSON"}
          >
            📦 JSON {selectedCandidateId ? `(${selectedCandidateId})` : "(All)"}
          </button>
          {onRefresh && (
            <button
              type="button"
              className="mat-btn mat-btn-outline mat-btn-sm"
              disabled={refreshing}
              onClick={onRefresh}
            >
              {refreshing ? "⏳ Refreshing..." : "🔄 Refresh"}
            </button>
          )}
        </div>
      </h3>

      {/* Active Candidate Scope Indicator */}
      {selectedCandidateId && selectedProfile && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            background: "#FDF2F8",
            border: "1px solid #FBCFE8",
            borderRadius: 9,
            padding: "6px 11px",
            marginBottom: 10,
            fontSize: "0.76rem",
            color: "#881337",
            fontWeight: 700
          }}
        >
          <span>
            📊 Dashboard filtered for: <strong>{selectedProfile.fullName || selectedProfile.surname} ({selectedProfile.profileId})</strong> —{" "}
            📤 Proposed To: {proposedBySelected.length} • 📥 Proposal Received: {receivedBySelected.length} (Portal Total: {stats.globalTotal})
          </span>
          <button
            type="button"
            className="mat-btn mat-btn-outline mat-btn-sm"
            style={{ padding: "2px 8px", fontSize: "0.7rem" }}
            onClick={() => setSelectedCandidateId("")}
          >
            Show All Portal Stats
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))",
          gap: 10,
          marginBottom: 16
        }}
      >
        {[
          { label: "Total Proposed", val: stats.total, bg: "#F5F3FF", color: "#5B21B6", border: "#DDD6FE", filter: "all" },
          { label: "⏳ Pending", val: stats.pending, bg: "#FFFBEB", color: "#92400E", border: "#FDE68A", filter: "pending" },
          { label: "✅ Yes (Interested)", val: stats.yes, bg: "#F0FDF4", color: "#166534", border: "#BBF7D0", filter: "yes" },
          { label: "❌ No", val: stats.no, bg: "#FEF2F2", color: "#991B1B", border: "#FECACA", filter: "no" },
          { label: "⏸️ On Hold", val: stats.onHold, bg: "#F0F9FF", color: "#0369A1", border: "#BAE6FD", filter: "on_hold" },
          { label: "🤝 Mutual Yes", val: stats.mutual, bg: "#DCFCE7", color: "#14532D", border: "#4ADE80", filter: "mutual" },
          { label: "💍 Confirmed / Married", val: confirmedProfiles.length, bg: "#FEF3C7", color: "#92400E", border: "#F59E0B", filter: "confirmed" }
        ].map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => {
              if (k.filter === "confirmed") {
                confirmedListRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                return;
              }
              setSelectedCandidateId("");
              setStatusFilter(k.filter);
            }}
            style={{
              textAlign: "left",
              background: k.bg,
              border: `1.5px solid ${statusFilter === k.filter && !selectedCandidateId ? k.color : k.border}`,
              borderRadius: 10,
              padding: "9px 12px",
              cursor: "pointer"
            }}
          >
            <div style={{ fontSize: "0.72rem", fontWeight: 700, color: k.color }}>{k.label}</div>
            <div style={{ fontSize: "1.35rem", fontWeight: 800, color: k.color, marginTop: 2 }}>{k.val}</div>
          </button>
        ))}
      </div>

      {/* Candidate Two-Way Selector Bar */}
      <div
        style={{
          background: "#F8FAFC",
          border: "1.5px solid #CBD5E1",
          borderRadius: 10,
          padding: "10px 12px",
          marginBottom: 14,
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "center"
        }}
      >
        <span style={{ fontWeight: 800, fontSize: "0.82rem", color: "#0D4B5E" }}>
          🔍 Candidate Two-Way View:
        </span>
        <input
          type="text"
          className="mat-input"
          style={{ flex: "1 1 160px", minWidth: 0, maxWidth: "100%", padding: "6px 9px", fontSize: "0.8rem" }}
          placeholder="Filter candidate list..."
          value={candidateSearch}
          onChange={(e) => setCandidateSearch(e.target.value)}
        />
        <select
          className="mat-select"
          style={{ flex: "2 1 200px", minWidth: 0, maxWidth: "100%", padding: "6px 10px", fontSize: "0.82rem" }}
          value={selectedCandidateId}
          onChange={(e) => setSelectedCandidateId(e.target.value)}
        >
          <option value="">-- All Proposals Log ({proposals.length}) --</option>
          {candidateOptions.map((p) => {
            const proposedToCount = (proposals || []).filter((mp) => mp.toProfileId === p.profileId).length;
            const receivedCount = (proposals || []).filter((mp) => mp.proposedProfileId === p.profileId).length;
            return (
              <option key={p.profileId} value={p.profileId}>
                {p.profileId} — {p.fullName || p.surname} ({p.gender || "-"}, {p.city || "-"})
                {proposedToCount || receivedCount ? ` [Proposed To: ${proposedToCount} | Received: ${receivedCount}]` : ""}
              </option>
            );
          })}
        </select>
        {selectedCandidateId && (
          <>
            {onConfirmMatch && selectedProfile && (
              <button
                type="button"
                className="mat-btn mat-btn-sm"
                style={{
                  background: confirmOpen ? "#B45309" : "linear-gradient(135deg, #D97706, #B45309)",
                  color: "#FFFFFF",
                  border: "none",
                  fontWeight: 800
                }}
                onClick={() => {
                  setConfirmOpen((prev) => !prev);
                  setConfirmMsg("");
                }}
              >
                💍 {confirmOpen ? "Close Confirm" : "Confirm / Married"}
              </button>
            )}
            {onOpenMatchmakingFor && selectedProfile && (
              <button
                type="button"
                className="mat-btn mat-btn-primary mat-btn-sm"
                onClick={() => onOpenMatchmakingFor(selectedProfile)}
              >
                💞 Open in Matchmaking
              </button>
            )}
            <button
              type="button"
              className="mat-btn mat-btn-outline mat-btn-sm"
              onClick={() => setSelectedCandidateId("")}
            >
              Show All Proposals
            </button>
          </>
        )}
      </div>

      {/* Confirmed / Engaged / Married Status Banner for Selected Candidate */}
      {selectedProfile &&
        (selectedProfile.status === "engaged_app" ||
          selectedProfile.status === "engaged_outside" ||
          selectedProfile.status === "married") && (
          <div
            style={{
              background: "#ECFDF5",
              border: "2px solid #10B981",
              borderRadius: 10,
              padding: "9px 12px",
              marginBottom: 12,
              fontSize: "0.82rem",
              color: "#065F46",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8
            }}
          >
            <span>
              💍 Confirmed / Engaged:{" "}
              <strong>{selectedProfile.fullName || selectedProfile.profileId}</strong>{" "}
              {selectedProfile.status === "engaged_app" ? (
                <>
                  with{" "}
                  <strong>
                    {selectedProfile.closedPartnerName || selectedProfile.closedPartnerId || "Portal Match"}
                    {selectedProfile.closedPartnerId ? ` (${selectedProfile.closedPartnerId})` : ""}
                  </strong>{" "}
                  (Portal Match)
                </>
              ) : (
                <>
                  with{" "}
                  <strong>
                    {selectedProfile.closedPartnerName || "Other Candidate / Outside List"}
                  </strong>{" "}
                  (Outside List)
                </>
              )}
              {selectedProfile.closedDate ? ` • ${selectedProfile.closedDate}` : ""}
              {selectedProfile.closedNote ? ` — ${selectedProfile.closedNote}` : ""}
            </span>
          </div>
        )}

      {/* Confirm / Married Inline Dropdown Panel */}
      {confirmOpen && selectedProfile && onConfirmMatch && (() => {
        const proposedIdsSet = new Set([
          ...proposedBySelected.map((mp) => mp.proposedProfileId),
          ...receivedBySelected.map((mp) => mp.toProfileId)
        ]);
        const proposedCandidates = (profiles || []).filter(
          (p) => p.profileId !== selectedProfile.profileId && proposedIdsSet.has(p.profileId)
        );
        const otherPortalCandidates = (profiles || []).filter(
          (p) =>
            p.profileId !== selectedProfile.profileId &&
            !proposedIdsSet.has(p.profileId) &&
            (p.status === "approved" || p.status === "pending")
        );

        const handleSubmitConfirm = async () => {
          if (!confirmPartnerId) {
            setConfirmMsg("⚠️ Please select whom the match is confirmed with (or choose Other Candidate / Not from this list).");
            return;
          }
          if (confirmPartnerId === "__OUTSIDE__") {
            await onConfirmMatch({
              candidateId: selectedProfile.profileId,
              type: "engaged_outside",
              outsideName: confirmOutsideName.trim() || "Other Candidate (Outside List)",
              date: confirmDate,
              note: confirmNote.trim()
            });
            setConfirmMsg(`✅ Confirmed ${selectedProfile.fullName || selectedProfile.profileId} with Other Candidate / Outside List.`);
          } else {
            const partnerObj = profileMap.get(confirmPartnerId);
            await onConfirmMatch({
              candidateId: selectedProfile.profileId,
              type: "engaged_app",
              partnerId: confirmPartnerId,
              date: confirmDate,
              note: confirmNote.trim()
            });
            setConfirmMsg(
              `✅ Confirmed ${selectedProfile.fullName || selectedProfile.profileId} with ${partnerObj?.fullName || confirmPartnerId} (Both marked Engaged via Portal).`
            );
          }
          setConfirmOpen(false);
        };

        return (
          <div
            ref={confirmBoxRef}
            style={{
              background: "#FFFBEB",
              border: "2px solid #F59E0B",
              borderRadius: 12,
              padding: "12px 14px",
              marginBottom: 14,
              display: "flex",
              flexDirection: "column",
              gap: 10
            }}
          >
            <div style={{ fontWeight: 800, fontSize: "0.88rem", color: "#92400E" }}>
              💍 Confirm Engagement / Marriage for {selectedProfile.fullName || selectedProfile.surname} ({selectedProfile.profileId})
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 700, color: "#78350F", marginBottom: 4 }}>
                  Confirmed / Married With *
                </label>
                <select
                  className="mat-select"
                  style={{ width: "100%", padding: "7px 10px", fontSize: "0.82rem" }}
                  value={confirmPartnerId}
                  onChange={(e) => {
                    setConfirmPartnerId(e.target.value);
                    setConfirmMsg("");
                  }}
                >
                  <option value="">-- Select Confirmed Candidate --</option>
                  {proposedCandidates.length > 0 && (
                    <optgroup label="📌 Shortlisted / Proposed Matches">
                      {proposedCandidates.map((p) => (
                        <option key={p.profileId} value={p.profileId}>
                          {p.profileId} — {p.fullName || p.surname} ({p.city || "-"})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherPortalCandidates.length > 0 && (
                    <optgroup label="👥 Other Candidates in Portal">
                      {otherPortalCandidates.map((p) => (
                        <option key={p.profileId} value={p.profileId}>
                          {p.profileId} — {p.fullName || p.surname} ({p.gender || "-"}, {p.city || "-"})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="🌐 Outside Portal">
                    <option value="__OUTSIDE__">🌐 Other Candidate / Not from this list</option>
                  </optgroup>
                </select>
              </div>

              {confirmPartnerId === "__OUTSIDE__" && (
                <div>
                  <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 700, color: "#78350F", marginBottom: 4 }}>
                    Outside Candidate Name / Details (Optional)
                  </label>
                  <input
                    type="text"
                    className="mat-input"
                    style={{ width: "100%", padding: "7px 10px", fontSize: "0.82rem" }}
                    placeholder="e.g. Partner name, village / city..."
                    value={confirmOutsideName}
                    onChange={(e) => setConfirmOutsideName(e.target.value)}
                  />
                </div>
              )}

              <div>
                <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 700, color: "#78350F", marginBottom: 4 }}>
                  Date (Engagement / Marriage)
                </label>
                <input
                  type="date"
                  className="mat-input"
                  style={{ width: "100%", padding: "6px 10px", fontSize: "0.82rem" }}
                  value={confirmDate}
                  onChange={(e) => setConfirmDate(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 700, color: "#78350F", marginBottom: 4 }}>
                  Remark / Note (Optional)
                </label>
                <input
                  type="text"
                  className="mat-input"
                  style={{ width: "100%", padding: "7px 10px", fontSize: "0.82rem" }}
                  placeholder="e.g. Engaged / Married, families finalised..."
                  value={confirmNote}
                  onChange={(e) => setConfirmNote(e.target.value)}
                />
              </div>
            </div>

            {confirmMsg && (
              <div style={{ fontSize: "0.78rem", fontWeight: 700, color: confirmMsg.startsWith("⚠️") ? "#B91C1C" : "#15803D" }}>
                {confirmMsg}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="mat-btn mat-btn-success mat-btn-sm"
                disabled={saving || !confirmPartnerId}
                onClick={handleSubmitConfirm}
              >
                {saving ? "⏳ Saving..." : "✅ Save Confirmation"}
              </button>
              <button
                type="button"
                className="mat-btn mat-btn-outline mat-btn-sm"
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        );
      })()}

      {confirmMsg && !confirmOpen && (
        <div
          style={{
            background: "#F0FDF4",
            border: "1px solid #86EFAC",
            borderRadius: 8,
            padding: "7px 11px",
            marginBottom: 12,
            fontSize: "0.78rem",
            fontWeight: 700,
            color: "#166534"
          }}
        >
          {confirmMsg}
        </div>
      )}

      {/* MODE 1: TWO-WAY CANDIDATE VIEW */}
      {selectedCandidateId ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))",
            gap: 14
          }}
        >
          {/* LEFT: Proposed To (This candidate sent proposal to other candidates) */}
          <div
            style={{
              background: "#F0FDF4",
              border: "2px solid #86EFAC",
              borderTop: "5px solid #15803D",
              borderRadius: 12,
              padding: 12
            }}
          >
            <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "#14532D", marginBottom: 4 }}>
              📤 Proposed To ({proposedBySelected.length})
            </div>
            <div style={{ fontSize: "0.74rem", color: "#15803D", marginBottom: 10 }}>
              Proposals sent by <strong>{selectedProfile?.fullName || selectedCandidateId}</strong> to other candidates:
            </div>
            {proposedBySelected.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "#64748B", padding: "12px 4px" }}>
                No proposals sent to other candidates yet.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {proposedBySelected.map((mp) => renderProposalCard(mp, "proposedTo"))}
              </div>
            )}
          </div>

          {/* RIGHT: Proposal Received (This candidate received proposal from other candidates) */}
          <div
            style={{
              background: "#F0F9FF",
              border: "2px solid #7DD3FC",
              borderTop: "5px solid #0369A1",
              borderRadius: 12,
              padding: 12
            }}
          >
            <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "#0C4A6E", marginBottom: 4 }}>
              📥 Proposal Received ({receivedBySelected.length})
            </div>
            <div style={{ fontSize: "0.74rem", color: "#0369A1", marginBottom: 10 }}>
              Proposals received by <strong>{selectedProfile?.fullName || selectedCandidateId}</strong> from other candidates:
            </div>
            {receivedBySelected.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "#64748B", padding: "12px 4px" }}>
                No proposals received from other candidates yet.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {receivedBySelected.map((mp) => renderProposalCard(mp, "receivedFrom"))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* MODE 2: ALL PROPOSALS TABLE */
        <div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
            <input
              type="text"
              className="mat-input"
              style={{ flex: "1 1 180px", minWidth: 0, maxWidth: "100%", padding: "6px 10px", fontSize: "0.82rem" }}
              placeholder="Search by candidate name, ID, surname, or comment..."
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
            />
            {["all", "pending", "yes", "no", "on_hold", "mutual"].map((st) => (
              <button
                key={st}
                type="button"
                className={`mat-btn mat-btn-sm ${statusFilter === st ? "mat-btn-primary" : "mat-btn-outline"}`}
                style={{ padding: "4px 10px", fontSize: "0.74rem" }}
                onClick={() => setStatusFilter(st)}
              >
                {st === "all"
                  ? "All"
                  : st === "mutual"
                  ? "🤝 Mutual Yes"
                  : RESPONSE_META[st]?.label || st}
              </button>
            ))}
          </div>

          {filteredTableRows.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "24px 12px",
                background: "#F8FAFC",
                borderRadius: 10,
                border: "1px dashed #CBD5E1",
                color: "#64748B",
                fontSize: "0.84rem"
              }}
            >
              {proposals.length === 0
                ? "No matchmaking proposals tracked yet. Open Matchmaking View and click WhatsApp Text, Send PDF, Send Image, or Shortlist & Log to start tracking!"
                : "No proposals match the current filter."}
            </div>
          ) : (
            <div className="mat-table-wrap">
              <table className="mat-table">
                <thead>
                  <tr>
                    <th>📤 Proposed By (From)</th>
                    <th>📥 Proposed To (Received By)</th>
                    <th>Channel &amp; Date</th>
                    <th>Receiver&apos;s Response</th>
                    <th>Remarks (Proposer &amp; Receiver)</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTableRows.map((mp) => {
                    const meta = RESPONSE_META[mp.response || "pending"] || RESPONSE_META.pending;
                    const curComment =
                      commentDrafts[mp.id] !== undefined ? commentDrafts[mp.id] : mp.responseComment || "";
                    const mutual = isMutualYes(mp);
                    return (
                      <tr key={mp.id}>
                        <td>
                          <button
                            type="button"
                            onClick={() => setSelectedCandidateId(mp.toProfileId)}
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              cursor: "pointer",
                              fontWeight: 700,
                              color: "#0D4B5E",
                              textDecoration: "underline",
                              textAlign: "left"
                            }}
                          >
                            {getProfileLabel(mp.toProfileId)}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => setSelectedCandidateId(mp.proposedProfileId)}
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              cursor: "pointer",
                              fontWeight: 700,
                              color: "#15803D",
                              textDecoration: "underline",
                              textAlign: "left"
                            }}
                          >
                            {getProfileLabel(mp.proposedProfileId)}
                          </button>
                          {mutual && (
                            <span
                              style={{
                                marginLeft: 6,
                                background: "#15803D",
                                color: "#FFFFFF",
                                fontSize: "0.66rem",
                                fontWeight: 800,
                                padding: "1px 6px",
                                borderRadius: 999
                              }}
                            >
                              🤝 Mutual Yes
                            </span>
                          )}
                        </td>
                        <td style={{ fontSize: "0.76rem", color: "#475569" }}>
                          <div style={{ fontWeight: 700, color: "#1E293B" }}>{mp.channel || "Manual"}</div>
                          <div>{formatShortDate(mp.informedAt)}</div>
                        </td>
                        <td>
                          <select
                            className="mat-select"
                            disabled={saving}
                            value={mp.response || "pending"}
                            onChange={(e) =>
                              onUpdateProposal && onUpdateProposal(mp.id, { response: e.target.value })
                            }
                            style={{
                              padding: "4px 8px",
                              fontSize: "0.78rem",
                              fontWeight: 700,
                              background: meta.bg,
                              color: meta.color,
                              borderColor: meta.border,
                              minWidth: 120
                            }}
                          >
                            <option value="pending">⏳ Pending</option>
                            <option value="yes">✅ Yes (Interested)</option>
                            <option value="no">❌ No (Not Interested)</option>
                            <option value="on_hold">⏸️ On Hold</option>
                          </select>
                        </td>
                        <td style={{ minWidth: 230 }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                              <input
                                type="text"
                                className="mat-input"
                                style={{ padding: "4px 7px", fontSize: "0.76rem", flex: 1, background: "#F0FDFA" }}
                                placeholder="Proposer remark..."
                                value={
                                  proposerCommentDrafts[mp.id] !== undefined
                                    ? proposerCommentDrafts[mp.id]
                                    : mp.proposerComment || ""
                                }
                                onChange={(e) =>
                                  setProposerCommentDrafts((prev) => ({ ...prev, [mp.id]: e.target.value }))
                                }
                                onBlur={() => handleSaveProposerComment(mp)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleSaveProposerComment(mp);
                                  }
                                }}
                              />
                              {proposerCommentDrafts[mp.id] !== undefined &&
                                proposerCommentDrafts[mp.id] !== (mp.proposerComment || "") && (
                                  <button
                                    type="button"
                                    className="mat-btn mat-btn-success mat-btn-sm"
                                    style={{ padding: "3px 7px", fontSize: "0.7rem" }}
                                    onClick={() => handleSaveProposerComment(mp)}
                                  >
                                    💾
                                  </button>
                                )}
                            </div>
                            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                              <input
                                type="text"
                                className="mat-input"
                                style={{ padding: "4px 7px", fontSize: "0.76rem", flex: 1, background: "#EFF6FF" }}
                                placeholder="Receiver response remark..."
                                value={curComment}
                                onChange={(e) =>
                                  setCommentDrafts((prev) => ({ ...prev, [mp.id]: e.target.value }))
                                }
                                onBlur={() => handleSaveComment(mp)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleSaveComment(mp);
                                  }
                                }}
                              />
                              {commentDrafts[mp.id] !== undefined &&
                                commentDrafts[mp.id] !== (mp.responseComment || "") && (
                                  <button
                                    type="button"
                                    className="mat-btn mat-btn-success mat-btn-sm"
                                    style={{ padding: "3px 7px", fontSize: "0.7rem" }}
                                    onClick={() => handleSaveComment(mp)}
                                  >
                                    💾
                                  </button>
                                )}
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                            {onConfirmMatch && (
                              <button
                                type="button"
                                className="mat-btn mat-btn-outline mat-btn-sm"
                                style={{
                                  padding: "3px 7px",
                                  fontSize: "0.72rem",
                                  borderColor: "#D97706",
                                  color: "#92400E",
                                  background: "#FEF3C7",
                                  fontWeight: 700
                                }}
                                disabled={saving}
                                onClick={() => {
                                  setSelectedCandidateId(mp.toProfileId);
                                  setTimeout(() => {
                                    setConfirmPartnerId(mp.proposedProfileId);
                                    setConfirmOpen(true);
                                  }, 0);
                                }}
                                title="Confirm engagement / marriage for this pair"
                              >
                                💍
                              </button>
                            )}
                            {onDeleteProposal && (
                            <button
                              type="button"
                              className="mat-btn mat-btn-outline mat-btn-sm"
                              style={{ padding: "3px 7px", fontSize: "0.74rem", borderColor: "#FECACA", color: "#DC2626" }}
                              disabled={saving}
                              onClick={() => {
                                if (window.confirm("Remove this proposal tracking record?")) {
                                  onDeleteProposal(mp.id);
                                }
                              }}
                              title="Delete proposal"
                            >
                              🗑️
                            </button>
                          )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CONFIRMED / MARRIED CANDIDATES LIST (Always visible right inside Proposals Tracker) */}
      <div
        ref={confirmedListRef}
        style={{
          marginTop: 18,
          background: "#FFFBEB",
          border: "2px solid #F59E0B",
          borderTop: "5px solid #D97706",
          borderRadius: 12,
          padding: 12
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 10
          }}
        >
          <div style={{ fontWeight: 800, fontSize: "0.94rem", color: "#92400E" }}>
            💍 Confirmed / Married Candidates List ({confirmedProfiles.length})
          </div>
          <span style={{ fontSize: "0.74rem", color: "#78350F", fontWeight: 600 }}>
            Portal Matches: {confirmedProfiles.filter((p) => p.status === "engaged_app").length} • Outside List:{" "}
            {confirmedProfiles.filter((p) => p.status !== "engaged_app").length}
          </span>
        </div>

        {confirmedProfiles.length === 0 ? (
          <div style={{ fontSize: "0.8rem", color: "#78350F", padding: "10px 4px" }}>
            No candidates confirmed yet. Select any candidate above and click <strong>💍 Confirm / Married</strong> to record who they are confirmed with.
          </div>
        ) : (
          <div className="mat-table-wrap">
            <table className="mat-table">
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Confirmed / Married With</th>
                  <th>Match Type</th>
                  <th>Date</th>
                  <th>Remark / Note</th>
                </tr>
              </thead>
              <tbody>
                {confirmedProfiles.map((cp) => (
                  <tr key={cp.profileId}>
                    <td>
                      <button
                        type="button"
                        onClick={() => setSelectedCandidateId(cp.profileId)}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          cursor: "pointer",
                          fontWeight: 800,
                          color: "#0D4B5E",
                          textDecoration: "underline",
                          textAlign: "left"
                        }}
                      >
                        {cp.profileId} — {cp.fullName || cp.surname}
                      </button>
                      <div style={{ fontSize: "0.72rem", color: "#64748B" }}>
                        {cp.gender || "-"} • {cp.city || "-"} ({cp.nativeVillage || "-"})
                      </div>
                    </td>
                    <td>
                      {cp.status === "engaged_app" && cp.closedPartnerId ? (
                        <button
                          type="button"
                          onClick={() => setSelectedCandidateId(cp.closedPartnerId)}
                          style={{
                            background: "none",
                            border: "none",
                            padding: 0,
                            cursor: "pointer",
                            fontWeight: 800,
                            color: "#065F46",
                            textDecoration: "underline",
                            textAlign: "left"
                          }}
                        >
                          💍 {cp.closedPartnerId} — {cp.closedPartnerName || profileMap.get(cp.closedPartnerId)?.fullName || "Portal Match"}
                        </button>
                      ) : (
                        <span style={{ fontWeight: 700, color: "#6D28D9" }}>
                          🌐 {cp.closedPartnerName || "Other Candidate / Not from this list"}
                        </span>
                      )}
                    </td>
                    <td>
                      {cp.status === "engaged_app" ? (
                        <span
                          style={{
                            background: "#DCFCE7",
                            color: "#166534",
                            border: "1px solid #86EFAC",
                            borderRadius: 999,
                            padding: "2px 8px",
                            fontSize: "0.72rem",
                            fontWeight: 700
                          }}
                        >
                          🤝 Portal Match
                        </span>
                      ) : (
                        <span
                          style={{
                            background: "#F3E8FF",
                            color: "#6B21A8",
                            border: "1px solid #D8B4FE",
                            borderRadius: 999,
                            padding: "2px 8px",
                            fontSize: "0.72rem",
                            fontWeight: 700
                          }}
                        >
                          🌐 Outside List
                        </span>
                      )}
                    </td>
                    <td style={{ fontSize: "0.78rem", fontWeight: 600 }}>{cp.closedDate || "-"}</td>
                    <td style={{ fontSize: "0.78rem", color: "#334155" }}>{cp.closedNote || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
