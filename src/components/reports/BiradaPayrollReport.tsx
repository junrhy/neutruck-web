import React, { useState } from "react";
import { DispatchJob, ClientShipper, DriverProfile, HelperProfile } from "../../types";
import { ReportHeader, isDateInRange } from "./reportUtils";
import { formatAppDateTime } from "../../utils/dateUtils";

interface BiradaPayrollReportProps {
  jobs: DispatchJob[];
  drivers?: DriverProfile[];
  helpers?: HelperProfile[];
  clients?: ClientShipper[];
  companyName: string;
  companyLogo?: string;
}

function getDispatchDateKey(dateStr?: string): string {
  if (!dateStr) return "unknown";
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.substring(0, 10);
  }
  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return trimmed;
}

const fmtCurrency = (val: number) =>
  val.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const BiradaPayrollReport: React.FC<BiradaPayrollReportProps> = ({
  jobs,
  drivers = [],
  helpers = [],
  companyName,
  companyLogo,
}) => {
  const [dateRange, setDateRange] = useState("365_days");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"drivers" | "helpers" | "log">("drivers");

  // Lookup maps by normalized name for Basic Pay resolution
  const driverBasicPayByName = new Map<string, number>();
  drivers.forEach((d) => {
    if (d.name?.trim()) {
      driverBasicPayByName.set(d.name.trim().toLowerCase(), Number(d.basicPay || 0));
    }
  });

  const helperBasicPayByName = new Map<string, number>();
  helpers.forEach((h) => {
    if (h.name?.trim()) {
      helperBasicPayByName.set(h.name.trim().toLowerCase(), Number(h.basicPay || 0));
    }
  });

  const getDriverDailyRate = (name?: string) =>
    name?.trim() ? driverBasicPayByName.get(name.trim().toLowerCase()) || 0 : 0;

  const getHelperDailyRate = (name?: string) =>
    name?.trim() ? helperBasicPayByName.get(name.trim().toLowerCase()) || 0 : 0;

  // Filter valid jobs (non-cancelled, non-draft) in date range
  const filteredJobs = jobs.filter((j) => {
    if (j.deliveryStatus === "Cancelled" || j.deliveryStatus === "Draft") return false;
    if (!isDateInRange(j.dispatchDate, dateRange, customStartDate, customEndDate)) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchDriver = (j.driverName || "").toLowerCase().includes(q);
      const matchHelper = (j.helperName || "").toLowerCase().includes(q);
      const matchWb = (j.waybillNumber || "").toLowerCase().includes(q);
      const matchTruck = (j.truckPlate || "").toLowerCase().includes(q) || (j.truckId || "").toLowerCase().includes(q);
      if (!matchDriver && !matchHelper && !matchWb && !matchTruck) return false;
    }

    return true;
  });

  // Aggregate Driver Payroll Summary
  const driverSummaryMap: Record<
    string,
    {
      driverName: string;
      tripCount: number;
      dateSet: Set<string>;
      dailyRate: number;
      totalCommission: number;
      totalOtHours: number;
    }
  > = {};

  filteredJobs.forEach((j) => {
    const dName = j.driverName?.trim() || "Unassigned Driver";
    const key = dName.toLowerCase();
    if (!driverSummaryMap[key]) {
      driverSummaryMap[key] = {
        driverName: dName,
        tripCount: 0,
        dateSet: new Set<string>(),
        dailyRate: getDriverDailyRate(dName),
        totalCommission: 0,
        totalOtHours: 0,
      };
    }
    driverSummaryMap[key].tripCount += 1;
    driverSummaryMap[key].dateSet.add(getDispatchDateKey(j.dispatchDate));
    driverSummaryMap[key].totalCommission += Number(j.driverRate || 0);
    driverSummaryMap[key].totalOtHours += Number(j.driverOvertimeHours || 0);
  });

  const driverSummaries = Object.values(driverSummaryMap)
    .map((ds) => {
      const daysWorked = ds.dateSet.size;
      const hourlyRate = ds.dailyRate / 8;
      const totalBasicPay = ds.dailyRate * daysWorked;
      const totalOtPay = hourlyRate * ds.totalOtHours;
      const totalPayroll = totalBasicPay + totalOtPay + ds.totalCommission;
      return {
        ...ds,
        daysWorked,
        hourlyRate,
        totalBasicPay,
        totalOtPay,
        totalPayroll,
      };
    })
    .sort((a, b) => b.totalPayroll - a.totalPayroll);

  // Aggregate Helper Payroll Summary
  const helperSummaryMap: Record<
    string,
    {
      helperName: string;
      tripCount: number;
      dateSet: Set<string>;
      dailyRate: number;
      totalCommission: number;
      totalOtHours: number;
    }
  > = {};

  filteredJobs.forEach((j) => {
    if (!j.helperName || !j.helperName.trim()) return;
    const hName = j.helperName.trim();
    const key = hName.toLowerCase();
    if (!helperSummaryMap[key]) {
      helperSummaryMap[key] = {
        helperName: hName,
        tripCount: 0,
        dateSet: new Set<string>(),
        dailyRate: getHelperDailyRate(hName),
        totalCommission: 0,
        totalOtHours: 0,
      };
    }
    helperSummaryMap[key].tripCount += 1;
    helperSummaryMap[key].dateSet.add(getDispatchDateKey(j.dispatchDate));
    helperSummaryMap[key].totalCommission += Number(j.helperCommission || 0);
    helperSummaryMap[key].totalOtHours += Number(j.helperOvertimeHours || 0);
  });

  const helperSummaries = Object.values(helperSummaryMap)
    .map((hs) => {
      const daysWorked = hs.dateSet.size;
      const hourlyRate = hs.dailyRate / 8;
      const totalBasicPay = hs.dailyRate * daysWorked;
      const totalOtPay = hourlyRate * hs.totalOtHours;
      const totalPayroll = totalBasicPay + totalOtPay + hs.totalCommission;
      return {
        ...hs,
        daysWorked,
        hourlyRate,
        totalBasicPay,
        totalOtPay,
        totalPayroll,
      };
    })
    .sort((a, b) => b.totalPayroll - a.totalPayroll);

  // Totals across Drivers & Helpers
  const totalDriverDays = driverSummaries.reduce((s, d) => s + d.daysWorked, 0);
  const totalDriverBasicPay = driverSummaries.reduce((s, d) => s + d.totalBasicPay, 0);
  const totalDriverOtHours = driverSummaries.reduce((s, d) => s + d.totalOtHours, 0);
  const totalDriverOtPay = driverSummaries.reduce((s, d) => s + d.totalOtPay, 0);
  const totalDriverCommission = driverSummaries.reduce((s, d) => s + d.totalCommission, 0);
  const totalDriverPayroll = driverSummaries.reduce((s, d) => s + d.totalPayroll, 0);

  const totalHelperDays = helperSummaries.reduce((s, h) => s + h.daysWorked, 0);
  const totalHelperTrips = helperSummaries.reduce((s, h) => s + h.tripCount, 0);
  const totalHelperBasicPay = helperSummaries.reduce((s, h) => s + h.totalBasicPay, 0);
  const totalHelperOtHours = helperSummaries.reduce((s, h) => s + h.totalOtHours, 0);
  const totalHelperOtPay = helperSummaries.reduce((s, h) => s + h.totalOtPay, 0);
  const totalHelperCommission = helperSummaries.reduce((s, h) => s + h.totalCommission, 0);
  const totalHelperPayroll = helperSummaries.reduce((s, h) => s + h.totalPayroll, 0);

  const totalCombinedBasicPay = totalDriverBasicPay + totalHelperBasicPay;
  const totalCombinedOtHours = totalDriverOtHours + totalHelperOtHours;
  const totalCombinedOtPay = totalDriverOtPay + totalHelperOtPay;
  const totalCombinedCommission = totalDriverCommission + totalHelperCommission;
  const totalGrossPayroll = totalDriverPayroll + totalHelperPayroll;
  const totalTripsCount = filteredJobs.length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      <ReportHeader
        title="💵 Driver & Helper Payroll Report"
        subtitle={`Basic pay, overtime, and commissions per driver and helper (${companyName}).`}
        dateRange={dateRange}
        setDateRange={setDateRange}
        customStartDate={customStartDate}
        setCustomStartDate={setCustomStartDate}
        customEndDate={customEndDate}
        setCustomEndDate={setCustomEndDate}
        printElementId="driver-helper-payroll-paper-sheet"
        pdfFilenamePrefix="Driver_Helper_Payroll_Report"
      />

      {/* Main Stat KPI Summary Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
        {/* Combined Gross Payroll */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "1.2rem", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8rem", color: "var(--text-dim)", textTransform: "uppercase", fontWeight: 700 }}>Total Gross Payroll</span>
            <span style={{ fontSize: "1.2rem" }}>💵</span>
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 900, color: "#10b981" }}>
            ₱{fmtCurrency(totalGrossPayroll)}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: "0.4rem" }}>
            Basic: <strong>₱{fmtCurrency(totalCombinedBasicPay)}</strong> • OT: <strong>₱{fmtCurrency(totalCombinedOtPay)}</strong> • Comm: <strong>₱{fmtCurrency(totalCombinedCommission)}</strong>
          </div>
        </div>

        {/* Driver Gross Payroll */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "1.2rem", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8rem", color: "var(--text-dim)", textTransform: "uppercase", fontWeight: 700 }}>Driver Total Payroll</span>
            <span style={{ fontSize: "1.2rem" }}>🧑‍✈️</span>
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 900, color: "#00d4ff" }}>
            ₱{fmtCurrency(totalDriverPayroll)}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: "0.4rem" }}>
            <strong>{driverSummaries.length}</strong> drivers • <strong>{totalDriverDays}</strong> work days • <strong>{totalTripsCount}</strong> trips
          </div>
        </div>

        {/* Helper Gross Payroll */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "1.2rem", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8rem", color: "var(--text-dim)", textTransform: "uppercase", fontWeight: 700 }}>Helper Total Payroll</span>
            <span style={{ fontSize: "1.2rem" }}>🤝</span>
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 900, color: "#f59e0b" }}>
            ₱{fmtCurrency(totalHelperPayroll)}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: "0.4rem" }}>
            <strong>{helperSummaries.length}</strong> helpers • <strong>{totalHelperDays}</strong> work days • <strong>{totalHelperTrips}</strong> trips
          </div>
        </div>

        {/* Total Overtime Pay & Hours */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "1.2rem", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8rem", color: "var(--text-dim)", textTransform: "uppercase", fontWeight: 700 }}>Total Overtime Payout</span>
            <span style={{ fontSize: "1.2rem" }}>⏱️</span>
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 900, color: "var(--text-main)" }}>
            ₱{fmtCurrency(totalCombinedOtPay)}{" "}
            <span style={{ fontSize: "0.85rem", color: "var(--primary)", fontWeight: 700 }}>
              ({totalCombinedOtHours} hrs)
            </span>
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: "0.4rem" }}>
            Drivers: <strong>{totalDriverOtHours}h</strong> • Helpers: <strong>{totalHelperOtHours}h</strong> (Daily ÷ 8h)
          </div>
        </div>
      </div>

      {/* Filter & View Switcher Row */}
      <div
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          padding: "0.85rem 1.25rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1.25rem",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button
            onClick={() => setActiveTab("drivers")}
            className={`btn btn-sm ${activeTab === "drivers" ? "btn-primary" : "btn-outline"}`}
          >
            🧑‍✈️ Driver Payroll Summary ({driverSummaries.length})
          </button>
          <button
            onClick={() => setActiveTab("helpers")}
            className={`btn btn-sm ${activeTab === "helpers" ? "btn-primary" : "btn-outline"}`}
          >
            🤝 Helper Payroll Summary ({helperSummaries.length})
          </button>
          <button
            onClick={() => setActiveTab("log")}
            className={`btn btn-sm ${activeTab === "log" ? "btn-primary" : "btn-outline"}`}
          >
            📑 Trip-by-Trip Payroll Audit ({filteredJobs.length})
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: "240px" }}>
          <span style={{ fontSize: "1.1rem" }}>🔍</span>
          <input
            type="text"
            className="form-input"
            placeholder="Search Driver, Helper, Waybill or Truck Plate..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: "100%", fontSize: "0.85rem" }}
          />
        </div>
      </div>

      {/* Printable Paper Sheet View */}
      <div
        id="driver-helper-payroll-paper-sheet"
        style={{
          background: "var(--bg-card)",
          border: "2px solid var(--border)",
          borderRadius: "var(--radius)",
          padding: "1.75rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.5rem",
          boxShadow: "0 8px 24px rgba(0,0,0,0.15)",
        }}
      >
        {/* Paper Sheet Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "1.25rem", borderBottom: "2px solid var(--border)", paddingBottom: "1rem" }}>
          {companyLogo && (
            <img
              src={companyLogo}
              alt="Company Logo"
              style={{ maxHeight: "65px", maxWidth: "140px", objectFit: "contain", borderRadius: "4px" }}
            />
          )}
          <div style={{ textAlign: companyLogo ? "left" : "center" }}>
            <h2 style={{ margin: 0, textTransform: "uppercase", letterSpacing: "1px", color: "var(--text-main)", fontSize: "1.4rem" }}>
              {companyName}
            </h2>
            <h3 style={{ margin: "0.25rem 0 0 0", color: "var(--primary)", textTransform: "uppercase", fontSize: "1.05rem" }}>
              DRIVER &amp; HELPER PAYROLL REPORT
            </h3>
          </div>
        </div>

        {/* TAB 1: DRIVER PAYROLL SUMMARY */}
        {activeTab === "drivers" && (
          <div>
            <h4 style={{ margin: "0 0 0.75rem 0", color: "var(--primary)", fontSize: "1rem", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              🧑‍✈️ Driver Payroll Summary (Basic Pay, Overtime &amp; Commissions)
            </h4>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
                <thead>
                  <tr style={{ background: "var(--location-bg)", borderBottom: "2px solid var(--border)" }}>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "left" }}>DRIVER NAME</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "center" }}>DAYS / TRIPS</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>DAILY RATE (₱)</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>BASIC PAY (₱)</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "center" }}>OT HOURS</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>OT PAY (₱)</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>COMMISSION (₱)</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>TOTAL PAYROLL (₱)</th>
                  </tr>
                </thead>
                <tbody>
                  {driverSummaries.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ padding: "1.5rem", textAlign: "center", color: "var(--text-dim)" }}>
                        No driver trip records found in selected range.
                      </td>
                    </tr>
                  ) : (
                    driverSummaries.map((ds) => (
                      <tr key={ds.driverName} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "0.65rem 0.75rem", fontWeight: 800, color: "var(--text-main)" }}>
                          {ds.driverName}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "center", fontWeight: 700 }}>
                          {ds.daysWorked}d <span style={{ color: "var(--text-dim)", fontWeight: 500 }}>({ds.tripCount} trips)</span>
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", color: ds.dailyRate > 0 ? "var(--text-main)" : "var(--text-dim)" }}>
                          {ds.dailyRate > 0 ? `₱${fmtCurrency(ds.dailyRate)}` : "—"}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", fontWeight: 700 }}>
                          ₱{fmtCurrency(ds.totalBasicPay)}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "center" }}>
                          <span style={{ fontWeight: 700 }}>{ds.totalOtHours}h</span>
                          {ds.totalOtHours > 0 && ds.hourlyRate > 0 && (
                            <div style={{ fontSize: "0.7rem", color: "var(--text-dim)" }}>
                              @ ₱{fmtCurrency(ds.hourlyRate)}/h
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", fontWeight: 700, color: "var(--primary)" }}>
                          ₱{fmtCurrency(ds.totalOtPay)}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", fontWeight: 700, color: "#00d4ff" }}>
                          ₱{fmtCurrency(ds.totalCommission)}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", fontWeight: 900, color: "#10b981", fontSize: "0.92rem" }}>
                          ₱{fmtCurrency(ds.totalPayroll)}
                        </td>
                      </tr>
                    ))
                  )}
                  {driverSummaries.length > 0 && (
                    <tr style={{ background: "var(--location-bg)", fontWeight: 900 }}>
                      <td style={{ padding: "0.75rem" }}>TOTAL DRIVER PAYROLL</td>
                      <td style={{ padding: "0.75rem", textAlign: "center" }}>
                        {totalDriverDays}d ({totalTripsCount} trips)
                      </td>
                      <td style={{ padding: "0.75rem", textAlign: "right" }}>—</td>
                      <td style={{ padding: "0.75rem", textAlign: "right", fontFamily: "monospace" }}>
                        ₱{fmtCurrency(totalDriverBasicPay)}
                      </td>
                      <td style={{ padding: "0.75rem", textAlign: "center" }}>{totalDriverOtHours}h</td>
                      <td style={{ padding: "0.75rem", textAlign: "right", fontFamily: "monospace", color: "var(--primary)" }}>
                        ₱{fmtCurrency(totalDriverOtPay)}
                      </td>
                      <td style={{ padding: "0.75rem", textAlign: "right", fontFamily: "monospace", color: "#00d4ff" }}>
                        ₱{fmtCurrency(totalDriverCommission)}
                      </td>
                      <td style={{ padding: "0.75rem", textAlign: "right", fontFamily: "monospace", color: "#10b981", fontSize: "0.95rem" }}>
                        ₱{fmtCurrency(totalDriverPayroll)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: HELPER PAYROLL SUMMARY */}
        {activeTab === "helpers" && (
          <div>
            <h4 style={{ margin: "0 0 0.75rem 0", color: "var(--primary)", fontSize: "1rem", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              🤝 Helper Payroll Summary (Basic Pay, Overtime &amp; Commissions)
            </h4>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
                <thead>
                  <tr style={{ background: "var(--location-bg)", borderBottom: "2px solid var(--border)" }}>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "left" }}>HELPER NAME</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "center" }}>DAYS / TRIPS</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>DAILY RATE (₱)</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>BASIC PAY (₱)</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "center" }}>OT HOURS</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>OT PAY (₱)</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>COMMISSION (₱)</th>
                    <th style={{ padding: "0.65rem 0.75rem", textAlign: "right" }}>TOTAL PAYROLL (₱)</th>
                  </tr>
                </thead>
                <tbody>
                  {helperSummaries.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ padding: "1.5rem", textAlign: "center", color: "var(--text-dim)" }}>
                        No helper trip records found in selected range.
                      </td>
                    </tr>
                  ) : (
                    helperSummaries.map((hs) => (
                      <tr key={hs.helperName} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "0.65rem 0.75rem", fontWeight: 800, color: "var(--text-main)" }}>
                          {hs.helperName}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "center", fontWeight: 700 }}>
                          {hs.daysWorked}d <span style={{ color: "var(--text-dim)", fontWeight: 500 }}>({hs.tripCount} trips)</span>
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", color: hs.dailyRate > 0 ? "var(--text-main)" : "var(--text-dim)" }}>
                          {hs.dailyRate > 0 ? `₱${fmtCurrency(hs.dailyRate)}` : "—"}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", fontWeight: 700 }}>
                          ₱{fmtCurrency(hs.totalBasicPay)}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "center" }}>
                          <span style={{ fontWeight: 700 }}>{hs.totalOtHours}h</span>
                          {hs.totalOtHours > 0 && hs.hourlyRate > 0 && (
                            <div style={{ fontSize: "0.7rem", color: "var(--text-dim)" }}>
                              @ ₱{fmtCurrency(hs.hourlyRate)}/h
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", fontWeight: 700, color: "var(--primary)" }}>
                          ₱{fmtCurrency(hs.totalOtPay)}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", fontWeight: 700, color: "#f59e0b" }}>
                          ₱{fmtCurrency(hs.totalCommission)}
                        </td>
                        <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontFamily: "monospace", fontWeight: 900, color: "#10b981", fontSize: "0.92rem" }}>
                          ₱{fmtCurrency(hs.totalPayroll)}
                        </td>
                      </tr>
                    ))
                  )}
                  {helperSummaries.length > 0 && (
                    <tr style={{ background: "var(--location-bg)", fontWeight: 900 }}>
                      <td style={{ padding: "0.75rem" }}>TOTAL HELPER PAYROLL</td>
                      <td style={{ padding: "0.75rem", textAlign: "center" }}>
                        {totalHelperDays}d ({totalHelperTrips} trips)
                      </td>
                      <td style={{ padding: "0.75rem", textAlign: "right" }}>—</td>
                      <td style={{ padding: "0.75rem", textAlign: "right", fontFamily: "monospace" }}>
                        ₱{fmtCurrency(totalHelperBasicPay)}
                      </td>
                      <td style={{ padding: "0.75rem", textAlign: "center" }}>{totalHelperOtHours}h</td>
                      <td style={{ padding: "0.75rem", textAlign: "right", fontFamily: "monospace", color: "var(--primary)" }}>
                        ₱{fmtCurrency(totalHelperOtPay)}
                      </td>
                      <td style={{ padding: "0.75rem", textAlign: "right", fontFamily: "monospace", color: "#f59e0b" }}>
                        ₱{fmtCurrency(totalHelperCommission)}
                      </td>
                      <td style={{ padding: "0.75rem", textAlign: "right", fontFamily: "monospace", color: "#10b981", fontSize: "0.95rem" }}>
                        ₱{fmtCurrency(totalHelperPayroll)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: TRIP-BY-TRIP PAYROLL AUDIT LOG */}
        {activeTab === "log" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.75rem" }}>
              <h4 style={{ margin: 0, color: "var(--primary)", fontSize: "1rem", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                📑 Trip-by-Trip Commission &amp; Overtime Audit Log
              </h4>
              <span style={{ fontSize: "0.74rem", color: "var(--text-dim)" }}>
                Note: Daily Basic Pay (Daily Rate × Unique Dispatch Dates) is aggregated in the Driver &amp; Helper Summary tabs.
              </span>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.81rem" }}>
                <thead>
                  <tr style={{ background: "var(--location-bg)", borderBottom: "2px solid var(--border)" }}>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "left" }}>DISPATCH DATE</th>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "left" }}>WAYBILL NO.</th>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "left" }}>TRUCK</th>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "left" }}>DRIVER</th>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "right" }}>DRIVER COMM.</th>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "right" }}>DRIVER OT</th>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "left" }}>HELPER</th>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "right" }}>HELPER COMM.</th>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "right" }}>HELPER OT</th>
                    <th style={{ padding: "0.5rem 0.6rem", textAlign: "right" }}>TRIP COMM. + OT</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredJobs.length === 0 ? (
                    <tr>
                      <td colSpan={10} style={{ padding: "1.5rem", textAlign: "center", color: "var(--text-dim)" }}>
                        No dispatch trip records found for selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredJobs.map((j) => {
                      const dRate = Number(j.driverRate || 0);
                      const dOtHrs = Number(j.driverOvertimeHours || 0);
                      const dOtPay = (getDriverDailyRate(j.driverName) / 8) * dOtHrs;

                      const hRate = Number(j.helperCommission || 0);
                      const hOtHrs = Number(j.helperOvertimeHours || 0);
                      const hOtPay = (getHelperDailyRate(j.helperName) / 8) * hOtHrs;

                      const totalTripVarPay = dRate + dOtPay + hRate + hOtPay;

                      return (
                        <tr key={j.id} style={{ borderBottom: "1px solid var(--border)" }}>
                          <td style={{ padding: "0.45rem 0.6rem", whiteSpace: "nowrap", fontWeight: 600 }}>
                            {formatAppDateTime(j.dispatchDate)}
                          </td>
                          <td style={{ padding: "0.45rem 0.6rem", fontWeight: 800, color: "var(--primary)" }}>
                            {j.waybillNumber}
                          </td>
                          <td style={{ padding: "0.45rem 0.6rem" }}>
                            <strong>{j.truckPlate}</strong>
                          </td>
                          <td style={{ padding: "0.45rem 0.6rem", fontWeight: 700 }}>
                            {j.driverName || "Unassigned"}
                          </td>
                          <td style={{ padding: "0.45rem 0.6rem", textAlign: "right", fontFamily: "monospace", fontWeight: 700, color: "#00d4ff" }}>
                            ₱{fmtCurrency(dRate)}
                          </td>
                          <td style={{ padding: "0.45rem 0.6rem", textAlign: "right", fontFamily: "monospace" }}>
                            {dOtHrs > 0 ? (
                              <span>
                                <strong>₱{fmtCurrency(dOtPay)}</strong>{" "}
                                <span style={{ fontSize: "0.72rem", color: "var(--text-dim)" }}>({dOtHrs}h)</span>
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={{ padding: "0.45rem 0.6rem" }}>
                            {j.helperName || "—"}
                          </td>
                          <td style={{ padding: "0.45rem 0.6rem", textAlign: "right", fontFamily: "monospace", fontWeight: 700, color: "#f59e0b" }}>
                            ₱{fmtCurrency(hRate)}
                          </td>
                          <td style={{ padding: "0.45rem 0.6rem", textAlign: "right", fontFamily: "monospace" }}>
                            {hOtHrs > 0 ? (
                              <span>
                                <strong>₱{fmtCurrency(hOtPay)}</strong>{" "}
                                <span style={{ fontSize: "0.72rem", color: "var(--text-dim)" }}>({hOtHrs}h)</span>
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={{ padding: "0.45rem 0.6rem", textAlign: "right", fontFamily: "monospace", fontWeight: 900, color: "#10b981" }}>
                            ₱{fmtCurrency(totalTripVarPay)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
