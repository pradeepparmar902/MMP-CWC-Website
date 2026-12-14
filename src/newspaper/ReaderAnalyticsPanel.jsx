import { useEffect, useMemo, useState } from "react";
import { exportNewspaperViewsExcel, loadNewspaperViews } from "./newspaperApi";

const formatViewTimestamp = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    });
  } catch {
    return iso;
  }
};

export default function ReaderAnalyticsPanel({ adminAuth, editions = [] }) {
  const [views, setViews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editionFilter, setEditionFilter] = useState("all");
  const [deviceFilter, setDeviceFilter] = useState("all");
  const [rangeFilter, setRangeFilter] = useState("all"); // 'all' | 'today' | '7d' | '30d'
  const [search, setSearch] = useState("");

  const fetchViews = async () => {
    setLoading(true);
    const list = await loadNewspaperViews(adminAuth?.idToken || "");
    setViews(Array.isArray(list) ? list : []);
    setLoading(false);
  };

  useEffect(() => {
    fetchViews();
  }, [adminAuth?.idToken]);

  const filteredViews = useMemo(() => {
    const now = Date.now();
    const q = search.trim().toLowerCase();

    return views.filter((v) => {
      if (editionFilter !== "all" && v.editionId !== editionFilter) return false;
      if (deviceFilter !== "all" && v.deviceType !== deviceFilter) return false;

      if (rangeFilter !== "all" && v.openedAt) {
        const ts = new Date(v.openedAt).getTime();
        if (!Number.isNaN(ts)) {
          if (rangeFilter === "today") {
            const startOfToday = new Date();
            startOfToday.setHours(0, 0, 0, 0);
            if (ts < startOfToday.getTime()) return false;
          } else if (rangeFilter === "7d") {
            if (now - ts > 7 * 24 * 60 * 60 * 1000) return false;
          } else if (rangeFilter === "30d") {
            if (now - ts > 30 * 24 * 60 * 60 * 1000) return false;
          }
        }
      }

      if (!q) return true;
      return (
        String(v.readerName || "").toLowerCase().includes(q) ||
        String(v.mobile || "").toLowerCase().includes(q) ||
        String(v.email || "").toLowerCase().includes(q) ||
        String(v.location || "").toLowerCase().includes(q) ||
        String(v.city || "").toLowerCase().includes(q) ||
        String(v.ip || "").toLowerCase().includes(q) ||
        String(v.editionSubject || "").toLowerCase().includes(q) ||
        String(v.visitorId || "").toLowerCase().includes(q)
      );
    });
  }, [views, editionFilter, deviceFilter, rangeFilter, search]);

  const stats = useMemo(() => {
    const uniqueKeys = new Set();
    let identifiedCount = 0;
    let mobileCount = 0;
    const cityCounts = new Map();
    const editionCounts = new Map();

    filteredViews.forEach((v) => {
      const uKey = (v.mobile || v.email || v.visitorId || v.id || "").toLowerCase();
      if (uKey) uniqueKeys.add(uKey);
      if (v.mobile || v.email) identifiedCount += 1;
      if (v.deviceType === "Mobile") mobileCount += 1;

      const loc = v.city || v.location || "Unknown";
      cityCounts.set(loc, (cityCounts.get(loc) || 0) + 1);

      const edName = v.editionSubject || "Edition";
      editionCounts.set(edName, (editionCounts.get(edName) || 0) + 1);
    });

    const topLocations = Array.from(cityCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const editionBreakdown = Array.from(editionCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const mobilePct =
      filteredViews.length > 0 ? Math.round((mobileCount / filteredViews.length) * 100) : 0;

    return {
      totalOpens: filteredViews.length,
      uniqueReaders: uniqueKeys.size,
      identifiedCount,
      mobilePct,
      topLocations,
      editionBreakdown
    };
  }, [filteredViews]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* KPI Cards */}
      <div className="mp-nd-stats">
        <div className="mp-nd-stat">
          <span className="mp-nd-stat-num">{stats.totalOpens}</span>
          <span className="mp-nd-stat-label">👁️ Total Edition Opens</span>
        </div>
        <div className="mp-nd-stat">
          <span className="mp-nd-stat-num">{stats.uniqueReaders}</span>
          <span className="mp-nd-stat-label">👤 Unique Readers</span>
        </div>
        <div className="mp-nd-stat">
          <span className="mp-nd-stat-num">{stats.identifiedCount}</span>
          <span className="mp-nd-stat-label">📱 With Mobile / Email</span>
        </div>
        <div className="mp-nd-stat">
          <span className="mp-nd-stat-num">{stats.mobilePct}%</span>
          <span className="mp-nd-stat-label">📲 Mobile Readers</span>
        </div>
      </div>

      {/* Edition Breakdown & Top Locations */}
      {(stats.editionBreakdown.length > 0 || stats.topLocations.length > 0) && (
        <div className="mp-form-grid">
          <section className="mp-card" style={{ padding: "16px 18px" }}>
            <h2 style={{ fontSize: "0.96rem", marginBottom: 10 }}>📰 Opens by Edition</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {stats.editionBreakdown.map(([edName, cnt]) => (
                <div
                  key={edName}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "0.84rem",
                    paddingBottom: 6,
                    borderBottom: "1px dashed #efe4d4"
                  }}
                >
                  <span style={{ fontWeight: 600, color: "#102a36" }}>{edName}</span>
                  <span className="mp-count-pill">{cnt}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="mp-card" style={{ padding: "16px 18px" }}>
            <h2 style={{ fontSize: "0.96rem", marginBottom: 10 }}>📍 Top Reader Locations</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {stats.topLocations.map(([loc, cnt]) => (
                <div
                  key={loc}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "0.84rem",
                    paddingBottom: 6,
                    borderBottom: "1px dashed #efe4d4"
                  }}
                >
                  <span style={{ fontWeight: 600, color: "#102a36" }}>{loc}</span>
                  <span className="mp-count-pill">{cnt}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Detailed Reader Log Table */}
      <section className="mp-card">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: 14
          }}
        >
          <div>
            <h2 style={{ margin: 0 }}>📊 Reader Activity Log ({filteredViews.length})</h2>
            <p style={{ margin: "3px 0 0", fontSize: "0.78rem", color: "#64748b" }}>
              Logged-in community members &amp; admins automatically record Name, Mobile &amp; Email.
              Guest visitors from WhatsApp record approximate City/Location, Device, OS &amp; Time.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="mp-btn mp-btn-outline"
              onClick={fetchViews}
              disabled={loading}
            >
              {loading ? "⏳ Refreshing..." : "🔄 Refresh"}
            </button>
            <button
              type="button"
              className="mp-btn mp-btn-accent"
              disabled={filteredViews.length === 0}
              onClick={() => exportNewspaperViewsExcel(filteredViews)}
            >
              📥 Export Excel (.xlsx)
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mp-nd-filters">
          <input
            type="text"
            className="mp-search-input"
            style={{ flex: 1, minWidth: 200 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, mobile, email, city, IP, edition..."
          />

          <select
            className="mp-select"
            style={{ width: "auto", minWidth: 170 }}
            value={editionFilter}
            onChange={(e) => setEditionFilter(e.target.value)}
          >
            <option value="all">All Editions</option>
            {editions.map((ed) => (
              <option key={ed.id} value={ed.id}>
                {ed.subject}
              </option>
            ))}
          </select>

          <select
            className="mp-select"
            style={{ width: "auto", minWidth: 130 }}
            value={deviceFilter}
            onChange={(e) => setDeviceFilter(e.target.value)}
          >
            <option value="all">All Devices</option>
            <option value="Mobile">📲 Mobile</option>
            <option value="Desktop">💻 Desktop</option>
            <option value="Tablet">📱 Tablet</option>
          </select>

          <select
            className="mp-select"
            style={{ width: "auto", minWidth: 135 }}
            value={rangeFilter}
            onChange={(e) => setRangeFilter(e.target.value)}
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
        </div>

        {loading ? (
          <p style={{ color: "#64748b", fontSize: "0.88rem", margin: 0 }}>
            Loading reader tracker logs...
          </p>
        ) : filteredViews.length === 0 ? (
          <p style={{ color: "#64748b", fontSize: "0.88rem", margin: 0 }}>
            No edition views recorded yet for this filter. Views appear automatically as soon as
            readers open Meghu Pushp editions.
          </p>
        ) : (
          <div className="mp-admin-table-wrap">
            <table className="mp-admin-table">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>Edition</th>
                  <th>Reader / Mobile / Email</th>
                  <th>Location &amp; IP</th>
                  <th>Device &amp; Browser</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {filteredViews.map((v) => (
                  <tr key={v.id}>
                    <td style={{ whiteSpace: "nowrap", fontSize: "0.8rem" }}>
                      {formatViewTimestamp(v.openedAt)}
                    </td>
                    <td>
                      <strong>{v.editionSubject}</strong>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <div>
                          <strong>{v.readerName || "Guest Reader"}</strong>{" "}
                          <span
                            className={`mp-badge ${
                              v.memberType === "Guest" ? "is-draft" : "is-published"
                            }`}
                            style={{ fontSize: "0.66rem", padding: "1px 6px" }}
                          >
                            {v.memberType || "Guest"}
                          </span>
                        </div>
                        {v.mobile && (
                          <span style={{ fontSize: "0.78rem", color: "#0f172a" }}>
                            📞 {v.mobile}
                          </span>
                        )}
                        {v.email && (
                          <span style={{ fontSize: "0.78rem", color: "#475569" }}>
                            ✉️ {v.email}
                          </span>
                        )}
                        {!v.mobile && !v.email && v.visitorId && (
                          <span style={{ fontSize: "0.73rem", color: "#94a3b8" }}>
                            ID: {v.visitorId}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <span>📍 {v.location || "Unknown"}</span>
                        {v.ip && (
                          <span style={{ fontSize: "0.73rem", color: "#64748b" }}>
                            IP: {v.ip}
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ fontSize: "0.8rem" }}>
                      <div>
                        <strong>{v.deviceType || "Unknown"}</strong> • {v.os || ""}
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                        {v.browser || ""}
                        {v.screen ? ` (${v.screen})` : ""}
                      </div>
                    </td>
                    <td style={{ fontSize: "0.78rem", color: "#475569" }}>
                      {v.source || "Direct"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
