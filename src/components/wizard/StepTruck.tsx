import React, { useState, useRef, useEffect } from "react";
import { DispatchJob, TruckVehicle, DriverProfile, HelperProfile } from "../../types";

interface StepTruckProps {
  jobs?: DispatchJob[];
  vehicles: TruckVehicle[];
  drivers: DriverProfile[];
  helpers?: HelperProfile[];
  selectedTruckId: string;
  setSelectedTruckId: (val: string) => void;
  selectedDriverName: string;
  setSelectedDriverName: (val: string) => void;
  selectedDriverPhone: string;
  setSelectedDriverPhone: (val: string) => void;
  driverRate: number | string;
  setDriverRate: (val: number | string) => void;
  driverOvertimeHours: number | string;
  setDriverOvertimeHours: (val: number | string) => void;
  helperName: string;
  setHelperName: (val: string) => void;
  helperPhone: string;
  setHelperPhone: (val: string) => void;
  helperCommission: number | string;
  setHelperCommission: (val: number | string) => void;
  helperOvertimeHours: number | string;
  setHelperOvertimeHours: (val: number | string) => void;
  initialJobTruckId?: string;
}

export const StepTruck: React.FC<StepTruckProps> = ({
  jobs = [],
  vehicles,
  drivers,
  helpers = [],
  selectedTruckId,
  setSelectedTruckId,
  selectedDriverName,
  setSelectedDriverName,
  selectedDriverPhone,
  setSelectedDriverPhone,
  driverRate,
  setDriverRate,
  driverOvertimeHours,
  setDriverOvertimeHours,
  helperName,
  setHelperName,
  helperPhone,
  setHelperPhone,
  helperCommission,
  setHelperCommission,
  helperOvertimeHours,
  setHelperOvertimeHours,
  initialJobTruckId,
}) => {
  const [truckDropdownOpen, setTruckDropdownOpen] = useState(false);
  const [truckSearch, setTruckSearch] = useState("");
  const [truckStatusFilter, setTruckStatusFilter] = useState<"ALL" | "Available" | "Reserved" | "In Transit">("ALL");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setTruckDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (truckDropdownOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [truckDropdownOpen]);

  const activeVehicles = vehicles.filter(
    (v) =>
      (!v.isArchived &&
        v.status !== "Maintenance" &&
        v.status !== "Decommissioned") ||
      v.id === selectedTruckId ||
      v.id === initialJobTruckId
  );

  const filteredVehicles = activeVehicles.filter((v) => {
    if (truckStatusFilter !== "ALL" && v.status !== truckStatusFilter) return false;
    const q = truckSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      v.plateNumber.toLowerCase().includes(q) ||
      (v.modelType || "").toLowerCase().includes(q) ||
      (v.driverName || "").toLowerCase().includes(q) ||
      (v.helperName || "").toLowerCase().includes(q) ||
      v.status.toLowerCase().includes(q)
    );
  });

  const handleSelectTruck = (truckId: string) => {
    setSelectedTruckId(truckId);
    const matchedTruck = vehicles.find((v) => v.id === truckId);
    if (matchedTruck) {
      if (matchedTruck.driverName) setSelectedDriverName(matchedTruck.driverName);
      if (matchedTruck.driverPhone) setSelectedDriverPhone(matchedTruck.driverPhone);
      if (matchedTruck.helperName) setHelperName(matchedTruck.helperName);
      if (matchedTruck.helperPhone) setHelperPhone(matchedTruck.helperPhone);
    }
    setTruckDropdownOpen(false);
    setTruckSearch("");
  };

  const activeWaybillCountByTruck = new Map<string, number>();
  jobs.forEach((j) => {
    if (
      !j.truckId ||
      j.isArchived ||
      j.deliveryStatus === "Delivered" ||
      j.deliveryStatus === "Cancelled" ||
      j.deliveryStatus === "Draft"
    ) {
      return;
    }
    activeWaybillCountByTruck.set(j.truckId, (activeWaybillCountByTruck.get(j.truckId) || 0) + 1);
  });

  const getTruckBadgeLabel = (v: TruckVehicle) => {
    const count = activeWaybillCountByTruck.get(v.id) || 0;
    if (count > 0) {
      const wbText = `${count} ${count === 1 ? "Waybill" : "Waybills"}`;
      return v.status === "In Transit" ? `In Transit • ${wbText}` : wbText;
    }
    return v.status;
  };

  const selectedTruck = vehicles.find((v) => v.id === selectedTruckId);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* 1. Fleet Vehicle Selection Section */}
      <div style={{ padding: "1.25rem", background: "rgba(255, 255, 255, 0.03)", borderRadius: "10px", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: "1rem" }}>
        <div style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--primary)", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border)", paddingBottom: "0.5rem" }}>
          <span>🚛 1. Fleet Vehicle Assignment</span>
          {selectedTruck && (
            <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--success)", background: "rgba(16, 185, 129, 0.1)", padding: "0.2rem 0.55rem", borderRadius: "6px", border: "1px solid rgba(16, 185, 129, 0.25)" }}>
              {selectedTruck.modelType || "Truck"} ({selectedTruck.capacityTons} Tons Cap)
            </span>
          )}
        </div>

        <div className="form-group" ref={dropdownRef} style={{ position: "relative" }}>
          <label className="form-label">Select Fleet Truck Unit *</label>
          <button
            type="button"
            className="form-input"
            onClick={() => setTruckDropdownOpen((o) => !o)}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
              cursor: "pointer",
              textAlign: "left",
              background: "var(--bg-main)",
              borderColor: truckDropdownOpen ? "var(--primary)" : undefined,
            }}
          >
            {selectedTruck ? (
              <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap", minWidth: 0 }}>
                <span style={{ fontWeight: 800, color: "var(--text-main)" }}>🚛 {selectedTruck.plateNumber}</span>
                <span style={{ fontSize: "0.8rem", color: "var(--text-dim)" }}>
                  {selectedTruck.modelType} — {selectedTruck.capacityTons}T
                </span>
                <span
                  className={`badge ${
                    selectedTruck.status === "Available"
                      ? "badge-success"
                      : selectedTruck.status === "In Transit"
                        ? "badge-primary"
                        : "badge-warning"
                  }`}
                  style={{ fontSize: "0.68rem", padding: "0.12rem 0.45rem" }}
                >
                  {getTruckBadgeLabel(selectedTruck)}
                </span>
              </div>
            ) : (
              <span style={{ color: "var(--text-dim)" }}>
                -- Search &amp; Select Fleet Unit Plate Number ({activeVehicles.length} trucks) --
              </span>
            )}
            <span style={{ fontSize: "0.75rem", color: "var(--text-dim)", flexShrink: 0 }}>
              {truckDropdownOpen ? "▲" : "▼"}
            </span>
          </button>

          {truckDropdownOpen && (
            <div
              style={{
                position: "absolute",
                top: "calc(100% + 4px)",
                left: 0,
                right: 0,
                zIndex: 50,
                background: "var(--bg-card)",
                border: "1px solid var(--primary)",
                borderRadius: "10px",
                boxShadow: "0 12px 28px rgba(0, 0, 0, 0.25)",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
              }}
            >
              {/* Search Bar + Quick Status Filter Pills */}
              <div style={{ padding: "0.65rem", borderBottom: "1px solid var(--border)", background: "var(--bg-main)", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <span style={{ position: "absolute", left: "0.65rem", fontSize: "0.85rem", color: "var(--text-dim)", pointerEvents: "none" }}>
                    🔍
                  </span>
                  <input
                    ref={searchInputRef}
                    type="text"
                    className="form-input"
                    placeholder="Search plate number, model, or default driver..."
                    value={truckSearch}
                    onChange={(e) => setTruckSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setTruckDropdownOpen(false);
                      } else if (e.key === "Enter" && filteredVehicles.length > 0) {
                        e.preventDefault();
                        handleSelectTruck(filteredVehicles[0].id);
                      }
                    }}
                    style={{ width: "100%", paddingLeft: "2.1rem", paddingRight: truckSearch ? "2rem" : "0.75rem", fontSize: "0.84rem" }}
                  />
                  {truckSearch && (
                    <button
                      type="button"
                      onClick={() => setTruckSearch("")}
                      style={{ position: "absolute", right: "0.6rem", background: "none", border: "none", color: "var(--text-dim)", cursor: "pointer", fontSize: "0.8rem" }}
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap", alignItems: "center" }}>
                  {(["ALL", "Available", "Reserved", "In Transit"] as const).map((st) => {
                    const count = st === "ALL" ? activeVehicles.length : activeVehicles.filter((v) => v.status === st).length;
                    const isActive = truckStatusFilter === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setTruckStatusFilter(st)}
                        style={{
                          padding: "0.18rem 0.55rem",
                          borderRadius: "12px",
                          fontSize: "0.72rem",
                          fontWeight: isActive ? 700 : 500,
                          border: isActive ? "1px solid var(--primary)" : "1px solid var(--border)",
                          background: isActive ? "var(--primary-alpha)" : "transparent",
                          color: isActive ? "var(--primary)" : "var(--text-dim)",
                          cursor: "pointer",
                        }}
                      >
                        {st === "ALL" ? "All" : st} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable Truck List */}
              <div style={{ maxHeight: "240px", overflowY: "auto", display: "flex", flexDirection: "column" }}>
                {filteredVehicles.length === 0 ? (
                  <div style={{ padding: "1.25rem", textAlign: "center", fontSize: "0.82rem", color: "var(--text-dim)" }}>
                    No matching trucks found.
                  </div>
                ) : (
                  filteredVehicles.map((v) => {
                    const isSelected = v.id === selectedTruckId;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => handleSelectTruck(v.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "0.75rem",
                          padding: "0.6rem 0.85rem",
                          border: "none",
                          borderBottom: "1px solid var(--border)",
                          background: isSelected ? "var(--primary-alpha)" : "transparent",
                          color: "var(--text-main)",
                          cursor: "pointer",
                          textAlign: "left",
                          width: "100%",
                        }}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.12rem", minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                            <span style={{ fontWeight: 800, fontSize: "0.88rem", color: isSelected ? "var(--primary)" : "var(--text-main)" }}>
                              🚛 {v.plateNumber}
                            </span>
                            <span style={{ fontSize: "0.76rem", color: "var(--text-dim)" }}>
                              {v.modelType} • {v.capacityTons}T
                            </span>
                          </div>
                          {v.driverName && (
                            <span style={{ fontSize: "0.72rem", color: "var(--text-dim)" }}>
                              👨‍✈️ Default Driver: {v.driverName}
                            </span>
                          )}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexShrink: 0 }}>
                          <span
                            className={`badge ${
                              v.status === "Available"
                                ? "badge-success"
                                : v.status === "In Transit"
                                  ? "badge-primary"
                                  : "badge-warning"
                            }`}
                            style={{ fontSize: "0.68rem", padding: "0.14rem 0.45rem" }}
                          >
                            {getTruckBadgeLabel(v)}
                          </span>
                          {isSelected && <span style={{ color: "var(--primary)", fontWeight: 800 }}>✓</span>}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. Driver Details Section */}
      <div style={{ padding: "1.25rem", background: "rgba(255, 255, 255, 0.03)", borderRadius: "10px", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: "1rem" }}>
        <div style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--primary)", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border)", paddingBottom: "0.5rem" }}>
          <span>👨‍✈️ 2. Primary Driver Details &amp; Rate</span>
          {drivers.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-dim)" }}>⚡ Auto Fill:</span>
              <select
                className="form-select"
                style={{ width: "170px", fontSize: "0.78rem", padding: "0.25rem 1.6rem 0.25rem 0.6rem" }}
                defaultValue=""
                onChange={(e) => {
                  const drv = drivers.find((d) => d.id === e.target.value);
                  if (drv) {
                    setSelectedDriverName(drv.name);
                    setSelectedDriverPhone(drv.phone);
                  }
                }}
              >
                <option value="" disabled>Select Driver Profile...</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    👨‍✈️ {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.25rem" }}>
          <div className="form-group">
            <label className="form-label">Assigned Driver Name *</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Juan Dela Cruz"
              value={selectedDriverName}
              onChange={(e) => setSelectedDriverName(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Driver Phone Number</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. 09171234567"
              value={selectedDriverPhone}
              onChange={(e) => setSelectedDriverPhone(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Driver Rate / Commission (₱) *</label>
            <input
              type="number"
              className="form-input"
              placeholder="e.g. 1500"
              value={driverRate}
              onChange={(e) => setDriverRate(e.target.value === "" ? "" : Number(e.target.value))}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Driver Overtime (Hours)</label>
            <input
              type="number"
              min="0"
              step="any"
              className="form-input"
              placeholder="e.g. 2"
              value={driverOvertimeHours}
              onChange={(e) => setDriverOvertimeHours(e.target.value === "" ? "" : Number(e.target.value))}
            />
          </div>
        </div>
      </div>

      {/* 3. Truck Helper / Assistant Section */}
      <div style={{ padding: "1.25rem", background: "rgba(255, 255, 255, 0.03)", borderRadius: "10px", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: "1rem" }}>
        <div style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--primary)", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border)", paddingBottom: "0.5rem" }}>
          <span>🧑‍🔧 3. Helper / Assistant Crew (Optional)</span>
          {helpers.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-dim)" }}>⚡ Auto Fill:</span>
              <select
                className="form-select"
                style={{ width: "170px", fontSize: "0.78rem", padding: "0.25rem 1.6rem 0.25rem 0.6rem" }}
                defaultValue=""
                onChange={(e) => {
                  const hlp = helpers.find((h) => h.id === e.target.value);
                  if (hlp) {
                    setHelperName(hlp.name);
                    setHelperPhone(hlp.phone);
                  }
                }}
              >
                <option value="" disabled>Select Helper Profile...</option>
                {helpers.map((h) => (
                  <option key={h.id} value={h.id}>
                    🧑‍🔧 {h.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.25rem" }}>
          <div className="form-group">
            <label className="form-label">Helper Name</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Pedro Penduko"
              value={helperName}
              onChange={(e) => setHelperName(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Helper Phone Number</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. 09189876543"
              value={helperPhone}
              onChange={(e) => setHelperPhone(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Helper Trip Commission (₱)</label>
            <input
              type="number"
              className="form-input"
              placeholder="e.g. 500"
              value={helperCommission}
              onChange={(e) => setHelperCommission(e.target.value === "" ? "" : Number(e.target.value))}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Helper Overtime (Hours)</label>
            <input
              type="number"
              min="0"
              step="any"
              className="form-input"
              placeholder="e.g. 2"
              value={helperOvertimeHours}
              onChange={(e) => setHelperOvertimeHours(e.target.value === "" ? "" : Number(e.target.value))}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
