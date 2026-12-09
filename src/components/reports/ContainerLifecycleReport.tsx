import React, { useState } from "react";
import { DispatchJob } from "../../types";
import { ReportHeader, isDateInRange } from "./reportUtils";
import { getWaybillStatusLabel } from "../../utils/statusLabels";

interface ContainerLifecycleReportProps {
  jobs: DispatchJob[];
}

type TripTypeKey =
  | "Withdrawal"
  | "Delivery"
  | "Withdrawal-Delivery"
  | "Pull Out"
  | "Returned"
  | "Pull Out-Returned";
type TripTypeFilter = "all" | TripTypeKey;
type ViewMode = "cards" | "table";

const STAGES: { key: TripTypeKey; num: number; label: string; icon: string }[] = [
  { key: "Withdrawal", num: 1, label: "WITHDRAWAL", icon: "⚓" },
  { key: "Delivery", num: 2, label: "DELIVERY", icon: "🚚" },
  { key: "Withdrawal-Delivery", num: 3, label: "WITHDRAWAL-DELIVERY", icon: "🔄" },
  { key: "Pull Out", num: 4, label: "PULL OUT", icon: "🟠" },
  { key: "Returned", num: 5, label: "RETURNED", icon: "💚" },
  { key: "Pull Out-Returned", num: 6, label: "PULL OUT-RETURNED", icon: "🔁" },
];

const formatMovementDateTime = (dateStr?: string) => {
  if (!dateStr) return "—";
  const cleanStr = dateStr.includes(" ") && !dateStr.includes("T") ? dateStr.replace(" ", "T") : dateStr;
  const d = new Date(cleanStr);
  if (isNaN(d.getTime())) return dateStr;

  const dateFormatted = d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const hasExplicitTime =
    dateStr.includes(":") ||
    dateStr.includes("T") ||
    (dateStr.includes(" ") && (dateStr.includes("AM") || dateStr.includes("PM")));

  if (hasExplicitTime) {
    const timeFormatted = d.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    return `${dateFormatted} ${timeFormatted}`;
  }
  return dateFormatted;
};

const getJobTripType = (j: DispatchJob): TripTypeKey => {
  if (
    j.tripType === "Withdrawal" ||
    j.tripType === "Delivery" ||
    j.tripType === "Withdrawal-Delivery" ||
    j.tripType === "Pull Out" ||
    j.tripType === "Returned" ||
    j.tripType === "Pull Out-Returned"
  ) {
    return j.tripType;
  }
  return "Delivery";
};

const isJobCompleted = (j: DispatchJob) => j.deliveryStatus === "Delivered";

export const ContainerLifecycleReport: React.FC<ContainerLifecycleReportProps> = ({ jobs }) => {
  const [containerSearch, setContainerSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [tripTypeFilter, setTripTypeFilter] = useState<TripTypeFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("cards");
  const [dateRange, setDateRange] = useState("all");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");

  // Filter jobs based on date range, status, trip type & search
  const filteredJobs = jobs.filter((j) => {
    if (!isDateInRange(j.dispatchDate, dateRange, customStartDate, customEndDate)) return false;

    if (statusFilter === "Delivered" && j.deliveryStatus !== "Delivered") return false;
    if (statusFilter === "Pending" && j.deliveryStatus === "Delivered") return false;

    const tType = getJobTripType(j);
    if (tripTypeFilter !== "all" && tType !== tripTypeFilter) return false;

    if (!containerSearch.trim()) return true;
    const q = containerSearch.toLowerCase();
    return (
      (j.containerNumber && j.containerNumber.toLowerCase().includes(q)) ||
      (j.waybillNumber && j.waybillNumber.toLowerCase().includes(q)) ||
      (j.referenceNumber && j.referenceNumber.toLowerCase().includes(q)) ||
      (j.clientName && j.clientName.toLowerCase().includes(q)) ||
      (j.driverName && j.driverName.toLowerCase().includes(q)) ||
      (j.truckPlate && j.truckPlate.toLowerCase().includes(q)) ||
      (j.pickupLocation && j.pickupLocation.toLowerCase().includes(q)) ||
      (j.dropoffLocation && j.dropoffLocation.toLowerCase().includes(q))
    );
  });

  // Sort filtered waybills newest first (for Visual Cards)
  const sortedJobs = [...filteredJobs].sort((a, b) =>
    (b.dispatchDate || "").localeCompare(a.dispatchDate || "")
  );

  // Group filtered waybills by Container No. (for Matrix Table: 1 row per container across 4 stages)
  interface ContainerMatrixRow {
    key: string;
    containerNumber?: string;
    clientName: string;
    latestDate: string;
    stages: Partial<Record<TripTypeKey, DispatchJob>>;
  }

  const matrixMap = new Map<string, ContainerMatrixRow>();
  sortedJobs.forEach((j) => {
    const cleanContainer = j.containerNumber?.trim().toUpperCase();
    const key = cleanContainer ? `CONT::${cleanContainer}` : `JOB::${j.id}`;
    const tType = getJobTripType(j);

    let row = matrixMap.get(key);
    if (!row) {
      row = {
        key,
        containerNumber: cleanContainer || undefined,
        clientName: j.clientName,
        latestDate: j.dispatchDate || "",
        stages: {},
      };
      matrixMap.set(key, row);
    }
    if ((j.dispatchDate || "") > row.latestDate) {
      row.latestDate = j.dispatchDate || "";
    }
    if (!row.stages[tType]) {
      row.stages[tType] = j;
    }
  });

  const matrixRows = Array.from(matrixMap.values()).sort((a, b) =>
    (b.latestDate || "").localeCompare(a.latestDate || "")
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* Dedicated Per-Page Report Header */}
      <ReportHeader
        title="📦 Per Trip Delivery &amp; Container Movement Report"
        subtitle="Per-waybill trip breakdown by movement type (Withdrawal, Delivery, Pull Out, Returned)."
        dateRange={dateRange}
        setDateRange={setDateRange}
        customStartDate={customStartDate}
        setCustomStartDate={setCustomStartDate}
        customEndDate={customEndDate}
        setCustomEndDate={setCustomEndDate}
        printElementId="container-lifecycle-report-sheet"
        pdfFilenamePrefix="Container_Movement_Report"
      />

      {/* Controls & Search Toolbar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "1rem",
          flexWrap: "wrap",
          background: "var(--bg-card)",
          padding: "0.85rem 1rem",
          borderRadius: "var(--radius)",
          border: "1px solid var(--border)",
        }}
      >
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="text"
            className="form-input"
            style={{ width: "250px", fontSize: "0.85rem" }}
            placeholder="🔍 Search Container, Waybill #, Client, Driver..."
            value={containerSearch}
            onChange={(e) => setContainerSearch(e.target.value)}
          />

          {/* Waybill Status Filter */}
          <select
            className="form-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ fontSize: "0.82rem", minWidth: "145px" }}
            title="Filter by Waybill Status"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Delivered">Completed</option>
          </select>

          {/* Trip Type Filter Chips */}
          <div
            style={{
              display: "flex",
              gap: "0.3rem",
              background: "var(--location-bg)",
              padding: "0.25rem",
              borderRadius: "var(--radius)",
              border: "1px solid var(--border)",
              flexWrap: "wrap",
            }}
          >
            <button
              className="btn btn-sm"
              onClick={() => setTripTypeFilter("all")}
              style={{
                fontSize: "0.75rem",
                padding: "0.3rem 0.7rem",
                borderRadius: "4px",
                border: "none",
                fontWeight: 700,
                background: tripTypeFilter === "all" ? "var(--primary)" : "transparent",
                color: tripTypeFilter === "all" ? "#000" : "var(--text-main)",
              }}
            >
              All ({filteredJobs.length})
            </button>
            {STAGES.map((st) => (
              <button
                key={st.key}
                className="btn btn-sm"
                onClick={() => setTripTypeFilter(st.key)}
                style={{
                  fontSize: "0.75rem",
                  padding: "0.3rem 0.7rem",
                  borderRadius: "4px",
                  border: "none",
                  fontWeight: 700,
                  background: tripTypeFilter === st.key ? "var(--primary)" : "transparent",
                  color: tripTypeFilter === st.key ? "#000" : "var(--text-main)",
                }}
              >
                {st.icon} {st.key}
              </button>
            ))}
          </div>
        </div>

        {/* View Mode Switcher */}
        <div
          style={{
            display: "flex",
            gap: "0.3rem",
            background: "var(--location-bg)",
            padding: "0.25rem",
            borderRadius: "var(--radius)",
            border: "1px solid var(--border)",
          }}
        >
          <button
            className="btn btn-sm"
            onClick={() => setViewMode("cards")}
            style={{
              fontSize: "0.78rem",
              padding: "0.3rem 0.75rem",
              borderRadius: "4px",
              border: "none",
              fontWeight: 700,
              background: viewMode === "cards" ? "var(--primary)" : "transparent",
              color: viewMode === "cards" ? "#000" : "var(--text-main)",
            }}
          >
            🗂️ Visual Cards
          </button>
          <button
            className="btn btn-sm"
            onClick={() => setViewMode("table")}
            style={{
              fontSize: "0.78rem",
              padding: "0.3rem 0.75rem",
              borderRadius: "4px",
              border: "none",
              fontWeight: 700,
              background: viewMode === "table" ? "var(--primary)" : "transparent",
              color: viewMode === "table" ? "#000" : "var(--text-main)",
            }}
          >
            📊 Matrix Table
          </button>
        </div>
      </div>

      {/* Main Printable Report Sheet */}
      <div id="container-lifecycle-report-sheet" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        {filteredJobs.length === 0 ? (
          <div
            style={{
              padding: "3rem",
              textAlign: "center",
              background: "var(--bg-card)",
              borderRadius: "var(--radius)",
              border: "1px solid var(--border)",
              color: "var(--text-dim)",
            }}
          >
            No waybill or container movement records match the current filters.
          </div>
        ) : viewMode === "cards" ? (
          /* ONE CLEAN CARD PER WAYBILL */
          sortedJobs.map((j) => {
            const tType = getJobTripType(j);
            const stageMeta = STAGES.find((s) => s.key === tType);
            const done = isJobCompleted(j);
            const topBorderColor = done ? "var(--success, #10b981)" : "var(--warning, #f59e0b)";

            return (
              <div
                key={j.id}
                style={{
                  background: "var(--bg-card)",
                  border: "1px solid var(--border)",
                  borderTop: `4px solid ${topBorderColor}`,
                  borderRadius: "var(--radius)",
                  padding: "1.1rem 1.25rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.85rem",
                  boxShadow: "0 4px 12px rgba(0, 0, 0, 0.06)",
                }}
              >
                {/* Card Header */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "1.05rem", fontWeight: 900, color: "var(--primary)", fontFamily: "monospace" }}>
                        #{j.waybillNumber}
                      </span>
                      <span className="badge badge-primary" style={{ fontSize: "0.74rem", padding: "0.18rem 0.55rem", fontWeight: 700 }}>
                        {stageMeta?.icon} {tType}
                      </span>
                      {j.containerNumber && (
                        <span className="badge badge-purple" style={{ fontSize: "0.74rem", padding: "0.18rem 0.55rem", fontFamily: "monospace" }}>
                          📦 {j.containerNumber}
                        </span>
                      )}
                      {j.referenceNumber && (
                        <span style={{ fontSize: "0.75rem", color: "var(--text-dim)", fontWeight: 600 }}>
                          🔖 Ref: {j.referenceNumber}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "0.85rem", color: "var(--text-main)", fontWeight: 700 }}>
                      🏢 {j.clientName}{" "}
                      <span style={{ fontWeight: 400, color: "var(--text-dim)", fontSize: "0.78rem" }}>
                        (Shipper / Consignee)
                      </span>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
                    <span
                      className={`badge ${done ? "badge-success" : "badge-warning"}`}
                      style={{ fontSize: "0.76rem", padding: "0.28rem 0.7rem", fontWeight: 700 }}
                    >
                      {done ? "✅ Completed" : "⏳ Pending"}
                    </span>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontSize: "0.66rem", fontWeight: 700, color: "var(--text-dim)", textTransform: "uppercase" }}>
                        DISPATCH DATE
                      </div>
                      <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "var(--text-main)", fontFamily: "monospace" }}>
                        {formatMovementDateTime(j.dispatchDate)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Route Strip */}
                <div
                  style={{
                    padding: "0.55rem 0.85rem",
                    background: "var(--location-bg)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    fontSize: "0.82rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ color: "var(--text-dim)" }}>📍 Pickup:</span>
                  <strong style={{ color: "var(--text-main)" }}>{j.pickupLocation}</strong>
                  <span style={{ color: "var(--primary)", fontWeight: 800 }}>➔</span>
                  <span style={{ color: "var(--text-dim)" }}>🏁 Dropoff:</span>
                  <strong style={{ color: "var(--text-main)" }}>{j.dropoffLocation}</strong>
                </div>

                {/* Details Row */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.75rem", fontSize: "0.8rem" }}>
                  <div>
                    <span style={{ display: "block", fontSize: "0.68rem", fontWeight: 700, color: "var(--text-dim)", textTransform: "uppercase" }}>
                      Assigned Truck
                    </span>
                    <strong style={{ color: "var(--text-main)" }}>🚛 {j.truckPlate}</strong>
                  </div>
                  <div>
                    <span style={{ display: "block", fontSize: "0.68rem", fontWeight: 700, color: "var(--text-dim)", textTransform: "uppercase" }}>
                      Driver &amp; Helper
                    </span>
                    <strong style={{ color: "var(--text-main)" }}>{j.driverName}</strong>
                    {j.helperName && <span style={{ color: "var(--text-dim)" }}> • {j.helperName}</span>}
                  </div>
                  <div>
                    <span style={{ display: "block", fontSize: "0.68rem", fontWeight: 700, color: "var(--text-dim)", textTransform: "uppercase" }}>
                      Cargo / Equipment
                    </span>
                    <strong style={{ color: "var(--text-main)" }}>{j.cargoDescription || "General Cargo"}</strong>
                    {j.sealNumber && <span style={{ color: "var(--text-dim)" }}> • Seal: {j.sealNumber}</span>}
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          /* MATRIX TABLE VIEW (1 Row per Container across 4 Stages) */
          <div className="table-card" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
              <thead>
                <tr style={{ background: "var(--location-bg)", borderBottom: "2px solid var(--border)" }}>
                  <th style={{ padding: "0.65rem 0.75rem", textAlign: "left" }}>CONTAINER NO.</th>
                  <th style={{ padding: "0.65rem 0.75rem", textAlign: "left" }}>CLIENT</th>
                  {STAGES.map((st) => (
                    <th key={st.key} style={{ padding: "0.65rem 0.75rem", textAlign: "left" }}>
                      {st.icon} {st.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrixRows.map((row) => (
                  <tr key={row.key} style={{ borderBottom: "1px solid var(--border)", verticalAlign: "top" }}>
                    <td style={{ padding: "0.6rem 0.75rem", fontFamily: "monospace", fontWeight: 800, whiteSpace: "nowrap" }}>
                      {row.containerNumber ? (
                        <span className="badge badge-purple" style={{ fontSize: "0.75rem", padding: "0.18rem 0.5rem" }}>
                          📦 {row.containerNumber}
                        </span>
                      ) : (
                        <span style={{ color: "var(--text-dim)" }}>No Container</span>
                      )}
                    </td>
                    <td style={{ padding: "0.6rem 0.75rem", fontWeight: 700, minWidth: "130px" }}>
                      {row.clientName}
                    </td>
                    {STAGES.map((st) => {
                      const stageJob = row.stages[st.key];
                      if (!stageJob) {
                        return (
                          <td key={st.key} style={{ padding: "0.6rem 0.75rem", color: "var(--text-muted)" }}>
                            —
                          </td>
                        );
                      }
                      const done = isJobCompleted(stageJob);
                      return (
                        <td key={st.key} style={{ padding: "0.6rem 0.75rem", minWidth: "165px" }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: "0.18rem" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
                              <span style={{ fontFamily: "monospace", fontWeight: 800, color: "var(--primary)" }}>
                                {stageJob.waybillNumber}
                              </span>
                              <span
                                className={`badge ${done ? "badge-success" : "badge-warning"}`}
                                style={{ fontSize: "0.64rem", padding: "0.08rem 0.38rem" }}
                              >
                                {getWaybillStatusLabel(stageJob.deliveryStatus)}
                              </span>
                            </div>
                            <div style={{ fontSize: "0.72rem", color: "var(--text-main)" }}>
                              {formatMovementDateTime(stageJob.dispatchDate)}
                            </div>
                            <div style={{ fontSize: "0.71rem", color: "var(--text-dim)" }}>
                              🚛 {stageJob.truckPlate} • {stageJob.driverName}
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
