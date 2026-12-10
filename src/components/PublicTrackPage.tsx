import { useState, useEffect, useCallback } from "react";
import Database from "@tauri-apps/plugin-sql";
import { invoke } from "@tauri-apps/api/core";
import { getWaybillStatusLabel } from "../utils/statusLabels";

interface TrackedRequest {
  id: string;
  clientName: string;
  tripType: string;
  pickupLocation: string;
  dropoffLocation: string;
  requestedDate: string;
  vanSize?: string;
  containerNumber?: string;
  notes?: string;
  status: "Pending Confirmation" | "Confirmed" | "Dispatched" | "Cancelled";
  cancellationReason?: string;
  linkedJobId?: string;
}

interface LinkedDispatchInfo {
  id: string;
  waybillNumber?: string;
  truckPlate: string;
  driverName: string;
  deliveryStatus: string;
  currentLocation?: string;
}

export default function PublicTrackPage({ mode }: { mode: "track" | "driver-container" }) {
  const params = new URLSearchParams(window.location.search);
  const reqId = params.get("req")?.trim() || "";

  const [db, setDb] = useState<Database | null>(null);
  const [isPg, setIsPg] = useState(true);
  const [companyName, setCompanyName] = useState(() => localStorage.getItem("neutruck_company_name") || "NeuTruck");
  const [companyLogo, setCompanyLogo] = useState(() => localStorage.getItem("neutruck_company_logo") || "");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<TrackedRequest | null>(null);
  const [linkedJob, setLinkedJob] = useState<LinkedDispatchInfo | null>(null);

  // Driver container update state
  const [containerInput, setContainerInput] = useState("");
  const [savingContainer, setSavingContainer] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const loadRecord = useCallback(
    async (dbInstance: Database, pg: boolean) => {
      if (!reqId) {
        setError("Missing request reference ID in link.");
        setLoading(false);
        return;
      }

      const schemaPrefix = pg ? "neutruck." : "";
      const placeholder = pg ? "$1" : "?";

      const rows = await dbInstance
        .select<any[]>(`SELECT * FROM ${schemaPrefix}trip_requests WHERE id = ${placeholder} LIMIT 1`, [reqId])
        .catch(() => []);

      if (!rows || rows.length === 0) {
        setError(`Trip request "${reqId}" was not found.`);
        setRequest(null);
        setLinkedJob(null);
        return;
      }

      const r = rows[0];
      const mapped: TrackedRequest = {
        id: r.id,
        clientName: r.client_name,
        tripType: r.trip_type || "Delivery",
        pickupLocation: r.pickup_location,
        dropoffLocation: r.dropoff_location,
        requestedDate: r.requested_date,
        vanSize: r.van_size || undefined,
        containerNumber: r.container_number || undefined,
        notes: r.notes || undefined,
        status: (r.status || "Pending Confirmation") as any,
        cancellationReason: r.cancellation_reason || undefined,
        linkedJobId: r.linked_job_id || undefined,
      };
      setRequest(mapped);
      setContainerInput(mapped.containerNumber || "");
      setError(null);

      if (mapped.linkedJobId) {
        const jobRows = await dbInstance
          .select<any[]>(`SELECT * FROM ${schemaPrefix}dispatch_jobs WHERE id = ${placeholder} LIMIT 1`, [mapped.linkedJobId])
          .catch(() => []);
        if (jobRows && jobRows.length > 0) {
          const j = jobRows[0];
          setLinkedJob({
            id: j.id,
            waybillNumber: j.waybill_number || undefined,
            truckPlate: j.truck_plate || "",
            driverName: j.driver_name || "",
            deliveryStatus: j.delivery_status || "Pending",
            currentLocation: j.current_location || undefined,
          });
        } else {
          setLinkedJob(null);
        }
      } else {
        setLinkedJob(null);
      }
    },
    [reqId]
  );

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const configuredPath = await invoke<string>("get_current_db_path").catch(() => "trucking_logistics.db");
        let cleanPath = (configuredPath || "").trim();
        if (cleanPath.startsWith("postgresql://")) {
          cleanPath = "postgres://" + cleanPath.substring("postgresql://".length);
        }
        if (cleanPath.includes("?")) {
          cleanPath = cleanPath.split("?")[0];
        }
        const dbTarget = cleanPath.startsWith("postgres://")
          ? cleanPath
          : cleanPath.startsWith("sqlite:")
            ? cleanPath
            : `sqlite:${cleanPath}`;

        const dbInstance = await Database.load(dbTarget);
        if (cancelled || !dbInstance) return;
        setDb(dbInstance);

        let pg = dbTarget.startsWith("postgres://");
        if (!pg) {
          try {
            await dbInstance.select("SELECT 1 FROM neutruck.trip_requests LIMIT 1");
            pg = true;
          } catch {
            pg = false;
          }
        }
        setIsPg(pg);
        const schemaPrefix = pg ? "neutruck." : "";

        const dbProfile = await dbInstance
          .select<any[]>(`SELECT company_name, company_logo FROM ${schemaPrefix}company_profile WHERE id = 1`)
          .catch(() => []);
        if (!cancelled && dbProfile && dbProfile.length > 0) {
          if (dbProfile[0].company_name) setCompanyName(dbProfile[0].company_name);
          if (dbProfile[0].company_logo) setCompanyLogo(dbProfile[0].company_logo);
        }

        await loadRecord(dbInstance, pg);
      } catch (err: any) {
        if (!cancelled) setError(err?.message || "Failed to load trip status.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [loadRecord]);

  const handleRefresh = async () => {
    if (!db) return;
    setRefreshing(true);
    await loadRecord(db, isPg);
    setTimeout(() => setRefreshing(false), 350);
  };

  const handleSaveDriverContainer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !request) return;
    const cleaned = containerInput.trim().toUpperCase();
    if (!cleaned) {
      setError("Please enter the Container #.");
      return;
    }
    setError(null);
    setSavingContainer(true);
    try {
      const schemaPrefix = isPg ? "neutruck." : "";
      const sqlReq = isPg
        ? `UPDATE ${schemaPrefix}trip_requests SET container_number = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`
        : `UPDATE trip_requests SET container_number = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
      await db.execute(sqlReq, [cleaned, request.id]);

      if (request.linkedJobId) {
        const sqlJob = isPg
          ? `UPDATE ${schemaPrefix}dispatch_jobs SET container_number = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`
          : `UPDATE dispatch_jobs SET container_number = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
        await db.execute(sqlJob, [cleaned, request.linkedJobId]);
      }

      setRequest((prev) => (prev ? { ...prev, containerNumber: cleaned } : prev));
      setSavedSuccess(true);
    } catch (err: any) {
      setError(`Could not save Container #: ${err?.message || String(err)}`);
    } finally {
      setSavingContainer(false);
    }
  };

  // Compute progress step index (0..3)
  const isCompleted = linkedJob?.deliveryStatus === "Delivered";
  const activeStepIndex =
    request?.status === "Cancelled"
      ? -1
      : isCompleted
        ? 3
        : request?.status === "Dispatched"
          ? 2
          : request?.status === "Confirmed"
            ? 1
            : 0;

  const steps = [
    { label: "Pending", icon: "⏳" },
    { label: "Confirmed", icon: "✅" },
    { label: "Dispatched", icon: "🚛" },
    { label: "Completed", icon: "🏁" },
  ];

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg-main, #f1f5f9)",
        padding: "0.5rem",
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "480px",
          background: "var(--bg-card, #ffffff)",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          boxShadow: "0 8px 24px rgba(0, 0, 0, 0.08)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "0.75rem 1rem",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.6rem",
            background: "var(--bg-main)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
            {companyLogo ? (
              <img src={companyLogo} alt={companyName} style={{ width: "30px", height: "30px", borderRadius: "6px", objectFit: "contain" }} />
            ) : (
              <span style={{ fontSize: "1.25rem" }}>{mode === "driver-container" ? "📦" : "📍"}</span>
            )}
            <div>
              <div style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--text-main)", lineHeight: 1.2 }}>
                {companyName}
              </div>
              <div style={{ fontSize: "0.72rem", color: "var(--text-dim)" }}>
                {mode === "driver-container" ? "Driver Container # Update" : "Live Trip Request Tracker"}
              </div>
            </div>
          </div>

          {mode === "track" && request && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleRefresh}
              disabled={refreshing}
              style={{ fontSize: "0.76rem", padding: "0.3rem 0.6rem" }}
            >
              {refreshing ? "⏳" : "🔄 Refresh"}
            </button>
          )}
        </div>

        {loading ? (
          <div style={{ padding: "2rem 1rem", textAlign: "center", color: "var(--text-dim)", fontSize: "0.88rem" }}>
            ⏳ Loading trip details...
          </div>
        ) : !request ? (
          <div style={{ padding: "2rem 1rem", textAlign: "center", color: "#dc2626", fontSize: "0.88rem", fontWeight: 700 }}>
            ⚠️ {error || "Trip request not found."}
          </div>
        ) : (
          <div style={{ padding: "0.95rem 1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {/* Status Stepper (Track mode) */}
            {mode === "track" && (
              request.status === "Cancelled" ? (
                <div
                  style={{
                    padding: "0.75rem",
                    borderRadius: "8px",
                    background: "rgba(239, 68, 68, 0.1)",
                    border: "1px solid rgba(239, 68, 68, 0.35)",
                    color: "#dc2626",
                    fontSize: "0.84rem",
                  }}
                >
                  <strong>❌ Request Cancelled</strong>
                  {request.cancellationReason && (
                    <div style={{ marginTop: "0.2rem", fontSize: "0.8rem" }}>Reason: {request.cancellationReason}</div>
                  )}
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "0.35rem" }}>
                  {steps.map((s, idx) => {
                    const done = idx <= activeStepIndex;
                    return (
                      <div
                        key={s.label}
                        style={{
                          textAlign: "center",
                          padding: "0.45rem 0.25rem",
                          borderRadius: "8px",
                          background: done ? "rgba(16, 185, 129, 0.14)" : "var(--bg-main)",
                          border: done ? "1px solid rgba(16, 185, 129, 0.4)" : "1px solid var(--border)",
                          color: done ? "#059669" : "var(--text-dim)",
                        }}
                      >
                        <div style={{ fontSize: "0.95rem" }}>{s.icon}</div>
                        <div style={{ fontSize: "0.68rem", fontWeight: done ? 800 : 600, marginTop: "0.1rem" }}>{s.label}</div>
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {/* Trip Summary Card */}
            <div
              style={{
                background: "var(--bg-main)",
                border: "1px solid var(--border)",
                borderRadius: "10px",
                padding: "0.75rem 0.85rem",
                fontSize: "0.84rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.3rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <div>
                  <strong style={{ fontSize: "0.94rem" }}>{request.clientName}</strong>
                  <div style={{ fontFamily: "monospace", fontSize: "0.72rem", color: "var(--text-dim)" }}>{request.id}</div>
                </div>
                <span
                  style={{
                    background: "var(--primary-alpha, rgba(2,132,199,0.12))",
                    color: "var(--primary)",
                    padding: "0.12rem 0.5rem",
                    borderRadius: "999px",
                    fontSize: "0.72rem",
                    fontWeight: 800,
                  }}
                >
                  {request.tripType}
                </span>
              </div>
              <div>
                <span style={{ color: "var(--text-dim)", fontSize: "0.72rem", fontWeight: 700 }}>PICKUP: </span>
                <strong>{request.pickupLocation}</strong>
              </div>
              <div>
                <span style={{ color: "var(--text-dim)", fontSize: "0.72rem", fontWeight: 700 }}>DROPOFF: </span>
                <strong>{request.dropoffLocation}</strong>
              </div>
              <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", fontSize: "0.78rem", color: "var(--text-dim)", marginTop: "0.15rem" }}>
                <span>📅 {request.requestedDate}</span>
                {request.vanSize && <span>🚚 {request.vanSize}</span>}
                {request.containerNumber && <span style={{ color: "var(--primary)", fontWeight: 800 }}>📦 {request.containerNumber}</span>}
              </div>
              {request.notes && (
                <div style={{ fontSize: "0.76rem", color: "var(--text-dim)", fontStyle: "italic", marginTop: "0.1rem" }}>
                  📝 {request.notes}
                </div>
              )}
            </div>

            {/* Linked Dispatch Details (Track mode) */}
            {mode === "track" && linkedJob && (
              <div
                style={{
                  background: "rgba(2, 132, 199, 0.06)",
                  border: "1px solid rgba(2, 132, 199, 0.25)",
                  borderRadius: "10px",
                  padding: "0.75rem 0.85rem",
                  fontSize: "0.84rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.25rem",
                }}
              >
                <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "#0284c7", textTransform: "uppercase" }}>
                  🚛 Assigned Dispatch Details
                </div>
                {linkedJob.waybillNumber && (
                  <div><strong>Waybill #:</strong> {linkedJob.waybillNumber}</div>
                )}
                <div><strong>Truck Plate:</strong> {linkedJob.truckPlate}</div>
                <div><strong>Driver:</strong> {linkedJob.driverName}</div>
                <div><strong>Status:</strong> {getWaybillStatusLabel(linkedJob.deliveryStatus)}</div>
                {linkedJob.currentLocation && (
                  <div><strong>Last Location:</strong> {linkedJob.currentLocation}</div>
                )}
              </div>
            )}

            {/* Driver Container # Update Form */}
            {mode === "driver-container" && (
              <form onSubmit={handleSaveDriverContainer} style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                {savedSuccess && (
                  <div
                    style={{
                      padding: "0.65rem 0.8rem",
                      borderRadius: "8px",
                      background: "rgba(16, 185, 129, 0.14)",
                      border: "1px solid rgba(16, 185, 129, 0.35)",
                      color: "#059669",
                      fontSize: "0.84rem",
                      fontWeight: 700,
                    }}
                  >
                    ✅ Container # updated to <strong>{request.containerNumber}</strong>!
                  </div>
                )}

                {error && (
                  <div
                    style={{
                      padding: "0.55rem 0.75rem",
                      borderRadius: "8px",
                      background: "rgba(239, 68, 68, 0.12)",
                      border: "1px solid rgba(239, 68, 68, 0.35)",
                      color: "#dc2626",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                    }}
                  >
                    ⚠️ {error}
                  </div>
                )}

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: "0.78rem", marginBottom: "0.25rem" }}>
                    Container Number *
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. MSCU-882910-4"
                    value={containerInput}
                    onChange={(e) => {
                      setContainerInput(e.target.value.toUpperCase());
                      setSavedSuccess(false);
                    }}
                    style={{ width: "100%", minHeight: "44px", fontSize: "1rem", fontWeight: 700, letterSpacing: "0.04em", boxSizing: "border-box" }}
                    autoFocus
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingContainer}
                  className="btn btn-primary"
                  style={{ width: "100%", minHeight: "44px", fontWeight: 800, fontSize: "0.94rem" }}
                >
                  {savingContainer ? "⏳ Saving..." : "📦 Save Container #"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

