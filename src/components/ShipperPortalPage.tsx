import { useState, useEffect, useCallback } from "react";
import Database from "@tauri-apps/plugin-sql";
import { invoke } from "@tauri-apps/api/core";
import { TripRequest, TripRequestStatus, TripType, PickupOrigin, DropoffDestination } from "../types";
import { getAppNowString } from "../utils/dateUtils";

function getPublicDeliveryStatusLabel(status?: string): string {
  if (!status || status === "Pending" || status === "Dispatched") return "In Progress";
  if (status === "Delivered") return "Completed";
  if (status === "Cancelled") return "Cancelled";
  if (status === "Onboard RoRo") return "Onboard Ferry (RoRo)";
  if (status === "Port Queueing") return "At Port / Queueing";
  if (status === "In Transit" || status === "Returning / En Route Garage") return "In Transit";
  return status;
}

interface ShipperSession {
  id: string;
  clientId: string;
  companyName: string;
  contactName: string;
  username: string;
  clientPhone?: string;
  defaultPickupLocation?: string;
}

interface LinkedJobSummary {
  id: string;
  waybillNumber?: string;
  truckPlate: string;
  driverName: string;
  deliveryStatus: string;
  currentLocation?: string;
  dispatchDate?: string;
  updatedAt?: string;
}

function formatRunningDuration(dispatchDate?: string, endDate?: string): string | null {
  if (!dispatchDate) return null;
  const start = new Date(dispatchDate.includes(" ") && !dispatchDate.includes("T") ? dispatchDate.replace(" ", "T") : dispatchDate);
  if (isNaN(start.getTime())) return null;
  const end = endDate ? new Date(endDate) : new Date();
  if (isNaN(end.getTime())) return null;
  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) return null;
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

const SESSION_KEY = "neutruck_shipper_session";

const STATUS_STYLE: Record<string, { bg: string; color: string; border: string; icon: string }> = {
  "Pending Confirmation": { bg: "rgba(245, 158, 11, 0.14)", color: "#d97706", border: "rgba(245, 158, 11, 0.35)", icon: "⏳" },
  Confirmed: { bg: "rgba(16, 185, 129, 0.14)", color: "#059669", border: "rgba(16, 185, 129, 0.35)", icon: "✅" },
  Dispatched: { bg: "rgba(2, 132, 199, 0.14)", color: "#0284c7", border: "rgba(2, 132, 199, 0.35)", icon: "🚛" },
  Completed: { bg: "rgba(16, 185, 129, 0.18)", color: "#047857", border: "rgba(16, 185, 129, 0.45)", icon: "🏁" },
  Cancelled: { bg: "rgba(239, 68, 68, 0.14)", color: "#dc2626", border: "rgba(239, 68, 68, 0.35)", icon: "❌" },
};

export default function ShipperPortalPage() {
  const [db, setDb] = useState<Database | null>(null);
  const [isPg, setIsPg] = useState(true);
  const [companyName, setCompanyName] = useState(() => localStorage.getItem("neutruck_company_name") || "NeuTruck");
  const [companyLogo, setCompanyLogo] = useState(() => localStorage.getItem("neutruck_company_logo") || "");
  const [initializing, setInitializing] = useState(true);

  const [session, setSession] = useState<ShipperSession | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  // Login form state
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Portal data state
  const [requests, setRequests] = useState<TripRequest[]>([]);
  const [linkedJobsMap, setLinkedJobsMap] = useState<Record<string, LinkedJobSummary>>({});
  const [origins, setOrigins] = useState<PickupOrigin[]>([]);
  const [destinations, setDestinations] = useState<DropoffDestination[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [refreshing, setRefreshing] = useState(false);

  // New Booking Modal state
  const [showNewModal, setShowNewModal] = useState(false);
  const [tripType, setTripType] = useState<TripType>("Delivery");
  const [pickupLocation, setPickupLocation] = useState("");
  const [dropoffLocation, setDropoffLocation] = useState("");
  const [requestedDate, setRequestedDate] = useState(() => getAppNowString());
  const [vanSize, setVanSize] = useState("");
  const [containerNumber, setContainerNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Cancel modal state
  const [cancellingReq, setCancellingReq] = useState<TripRequest | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const loadShipperData = useCallback(async (dbInstance: Database, pg: boolean, activeSession: ShipperSession) => {
    const schemaPrefix = pg ? "neutruck." : "";
    const p1 = pg ? "$1" : "?";

    const [reqRows, dbOrigins, dbDestinations] = await Promise.all([
      dbInstance
        .select<any[]>(
          `SELECT * FROM ${schemaPrefix}trip_requests WHERE LOWER(client_name) = LOWER(${p1}) ORDER BY created_at DESC`,
          [activeSession.companyName]
        )
        .catch(() => []),
      dbInstance.select<any[]>(`SELECT * FROM ${schemaPrefix}pickup_origins ORDER BY id ASC`).catch(() => []),
      dbInstance.select<any[]>(`SELECT * FROM ${schemaPrefix}dropoff_destinations ORDER BY id ASC`).catch(() => []),
    ]);

    const mappedReqs: TripRequest[] = (reqRows || []).map((r) => ({
      id: r.id,
      clientName: r.client_name,
      clientPhone: r.client_phone || undefined,
      tripType: (r.trip_type || "Delivery") as TripType,
      pickupLocation: r.pickup_location,
      dropoffLocation: r.dropoff_location,
      requestedDate: r.requested_date,
      vanSize: r.van_size || undefined,
      containerNumber: r.container_number || undefined,
      sealNumber: r.seal_number || undefined,
      waybillNumber: r.waybill_number || undefined,
      referenceNumber: r.reference_number || undefined,
      cargoDescription: r.cargo_description || undefined,
      notes: r.notes || undefined,
      status: (r.status || "Pending Confirmation") as TripRequestStatus,
      cancellationReason: r.cancellation_reason || undefined,
      linkedJobId: r.linked_job_id || undefined,
      createdBy: r.created_by || undefined,
      createdAt: r.created_at || undefined,
      updatedAt: r.updated_at || undefined,
    }));
    setRequests(mappedReqs);

    setOrigins(
      (dbOrigins || []).map((o) => ({
        id: o.id,
        hubName: o.hub_name,
        cityProvince: o.city_province || "",
      }))
    );
    setDestinations(
      (dbDestinations || []).map((d) => ({
        id: d.id,
        hubName: d.hub_name,
        cityProvince: d.city_province || "",
      }))
    );

    // Fetch linked dispatch jobs for dispatched requests
    const linkedIds = mappedReqs.map((r) => r.linkedJobId).filter(Boolean) as string[];
    if (linkedIds.length > 0) {
      const jobRows = await dbInstance
        .select<any[]>(
          `SELECT id, waybill_number, truck_plate, driver_name, delivery_status, current_location, dispatch_date, updated_at FROM ${schemaPrefix}dispatch_jobs WHERE LOWER(client_name) = LOWER(${p1})`,
          [activeSession.companyName]
        )
        .catch(() => []);
      const map: Record<string, LinkedJobSummary> = {};
      (jobRows || []).forEach((j) => {
        map[j.id] = {
          id: j.id,
          waybillNumber: j.waybill_number || undefined,
          truckPlate: j.truck_plate || "",
          driverName: j.driver_name || "",
          deliveryStatus: j.delivery_status || "Pending",
          currentLocation: j.current_location || undefined,
          dispatchDate: j.dispatch_date || undefined,
          updatedAt: j.updated_at || undefined,
        };
      });
      setLinkedJobsMap(map);
    } else {
      setLinkedJobsMap({});
    }
  }, []);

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
            await dbInstance.select("SELECT 1 FROM neutruck.shipper_accounts LIMIT 1");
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

        if (session && !cancelled) {
          await loadShipperData(dbInstance, pg, session);
        }
      } catch (err) {
        console.error("[ShipperPortal] Init error:", err);
      } finally {
        if (!cancelled) setInitializing(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [session, loadShipperData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!db) {
      setLoginError("Database connection not ready.");
      return;
    }
    if (!username.trim() || !password) {
      setLoginError("Please enter your username and password.");
      return;
    }

    setLoggingIn(true);
    try {
      const schemaPrefix = isPg ? "neutruck." : "";
      const p1 = isPg ? "$1" : "?";
      const rows = await db.select<any[]>(
        `SELECT * FROM ${schemaPrefix}shipper_accounts WHERE LOWER(username) = LOWER(${p1}) LIMIT 1`,
        [username.trim()]
      );

      if (!rows || rows.length === 0) {
        setLoginError("Invalid shipper username or password.");
        return;
      }

      const acc = rows[0];
      if (!acc.is_active) {
        setLoginError("This shipper portal account is deactivated. Please contact dispatch.");
        return;
      }
      if (acc.password_hash !== password) {
        setLoginError("Invalid shipper username or password.");
        return;
      }

      // Fetch shipper contact phone / default pickup
      const clientRows = await db
        .select<any[]>(`SELECT contact_phone, default_pickup_location FROM ${schemaPrefix}client_shippers WHERE id = ${p1} LIMIT 1`, [acc.client_id])
        .catch(() => []);

      const nextSession: ShipperSession = {
        id: acc.id,
        clientId: acc.client_id,
        companyName: acc.company_name,
        contactName: acc.contact_name,
        username: acc.username,
        clientPhone: clientRows?.[0]?.contact_phone || undefined,
        defaultPickupLocation: clientRows?.[0]?.default_pickup_location || undefined,
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
      setSession(nextSession);
      setPassword("");
      await loadShipperData(db, isPg, nextSession);
    } catch (err: any) {
      setLoginError(err?.message || "Login failed.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(SESSION_KEY);
    setSession(null);
    setRequests([]);
    setLinkedJobsMap({});
  };

  const handleRefresh = async () => {
    if (!db || !session) return;
    setRefreshing(true);
    await loadShipperData(db, isPg, session);
    setTimeout(() => setRefreshing(false), 350);
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !session) return;
    setFormError(null);
    if (!pickupLocation.trim() || !dropoffLocation.trim()) {
      setFormError("Please enter both Pickup Origin and Dropoff Destination.");
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date();
      const yymmdd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
      const id = `REQ-${yymmdd}-${Math.floor(100 + Math.random() * 900)}`;
      const sql = isPg
        ? `INSERT INTO neutruck.trip_requests (
            id, client_name, client_phone, trip_type, pickup_location, dropoff_location,
            requested_date, van_size, container_number, cargo_description, notes,
            status, cancellation_reason, linked_job_id, created_by
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`
        : `INSERT INTO trip_requests (
            id, client_name, client_phone, trip_type, pickup_location, dropoff_location,
            requested_date, van_size, container_number, cargo_description, notes,
            status, cancellation_reason, linked_job_id, created_by
          ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

      await db.execute(sql, [
        id,
        session.companyName,
        session.clientPhone || null,
        tripType,
        pickupLocation.trim(),
        dropoffLocation.trim(),
        requestedDate || getAppNowString(),
        vanSize.trim() || null,
        containerNumber.trim().toUpperCase() || null,
        null,
        notes.trim() || null,
        "Pending Confirmation",
        null,
        null,
        `${session.contactName} (Shipper Portal)`,
      ]);

      setShowNewModal(false);
      setPickupLocation(session.defaultPickupLocation || "");
      setDropoffLocation("");
      setVanSize("");
      setContainerNumber("");
      setNotes("");
      await loadShipperData(db, isPg, session);
    } catch (err: any) {
      setFormError(err?.message || "Failed to submit booking.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!db || !session || !cancellingReq) return;
    const schemaPrefix = isPg ? "neutruck." : "";
    const sql = isPg
      ? `UPDATE ${schemaPrefix}trip_requests SET status = 'Cancelled', cancellation_reason = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`
      : `UPDATE trip_requests SET status = 'Cancelled', cancellation_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
    await db.execute(sql, [cancelReason.trim() || "Cancelled by shipper", cancellingReq.id]);
    setCancellingReq(null);
    setCancelReason("");
    await loadShipperData(db, isPg, session);
  };

  const getDisplayStatus = (req: TripRequest): string => {
    const job = req.linkedJobId ? linkedJobsMap[req.linkedJobId] : undefined;
    if (req.status === "Dispatched" && job?.deliveryStatus === "Delivered") {
      return "Completed";
    }
    return req.status;
  };

  const filteredRequests = requests.filter((r) => {
    if (statusFilter === "All") return true;
    return getDisplayStatus(r) === statusFilter;
  });

  if (initializing) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg-main, #f1f5f9)", color: "var(--text-dim)" }}>
        ⏳ Loading Shipper Booking Portal...
      </div>
    );
  }

  // Login Screen
  if (!session) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--bg-main, #f1f5f9)", padding: "1rem", display: "flex", justifyContent: "center", alignItems: "center" }}>
        <div
          style={{
            width: "100%",
            maxWidth: "400px",
            background: "var(--bg-card, #ffffff)",
            border: "1px solid var(--border)",
            borderRadius: "14px",
            boxShadow: "0 10px 28px rgba(0,0,0,0.08)",
            overflow: "hidden",
          }}
        >
          <div style={{ padding: "1.15rem 1.25rem", borderBottom: "1px solid var(--border)", background: "var(--bg-main)", display: "flex", alignItems: "center", gap: "0.65rem" }}>
            {companyLogo ? (
              <img src={companyLogo} alt={companyName} style={{ width: "34px", height: "34px", borderRadius: "8px", objectFit: "contain" }} />
            ) : (
              <span style={{ fontSize: "1.4rem" }}>🚛</span>
            )}
            <div>
              <div style={{ fontSize: "1rem", fontWeight: 800 }}>{companyName}</div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>Shipper Booking Portal</div>
            </div>
          </div>

          <form onSubmit={handleLogin} style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
            {loginError && (
              <div style={{ padding: "0.6rem 0.75rem", borderRadius: "8px", background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.35)", color: "#dc2626", fontSize: "0.82rem", fontWeight: 700 }}>
                ⚠️ {loginError}
              </div>
            )}

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Shipper Username</label>
              <input
                type="text"
                className="form-input"
                placeholder="Enter your portal username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                style={{ width: "100%", minHeight: "42px", boxSizing: "border-box" }}
                autoFocus
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Password</label>
              <input
                type="password"
                className="form-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ width: "100%", minHeight: "42px", boxSizing: "border-box" }}
              />
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="btn btn-primary"
              style={{ width: "100%", minHeight: "44px", fontWeight: 800, fontSize: "0.94rem", marginTop: "0.25rem" }}
            >
              {loggingIn ? "⏳ Signing in..." : "🔐 Sign In to Booking Portal"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Authenticated Shipper Dashboard
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-main, #f1f5f9)", padding: "0.75rem", display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: "960px", display: "flex", flexDirection: "column", gap: "0.9rem" }}>
        {/* Top Bar */}
        <div
          style={{
            background: "var(--bg-card, #ffffff)",
            border: "1px solid var(--border)",
            borderRadius: "12px",
            padding: "0.85rem 1rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
            {companyLogo ? (
              <img src={companyLogo} alt={companyName} style={{ width: "32px", height: "32px", borderRadius: "6px", objectFit: "contain" }} />
            ) : (
              <span style={{ fontSize: "1.3rem" }}>🚛</span>
            )}
            <div>
              <div style={{ fontSize: "0.98rem", fontWeight: 800 }}>{session.companyName}</div>
              <div style={{ fontSize: "0.74rem", color: "var(--text-dim)" }}>
                Signed in as {session.contactName} • {companyName} Booking Portal
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleRefresh} disabled={refreshing}>
              {refreshing ? "⏳" : "🔄 Refresh"}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setPickupLocation(session.defaultPickupLocation || "");
                setRequestedDate(getAppNowString());
                setFormError(null);
                setShowNewModal(true);
              }}
              style={{ fontWeight: 800 }}
            >
              + New Booking
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
              🚪 Logout
            </button>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div style={{ display: "flex", gap: "0.4rem", overflowX: "auto", paddingBottom: "0.2rem" }}>
          {["All", "Pending Confirmation", "Confirmed", "Dispatched", "Completed", "Cancelled"].map((tab) => {
            const count = tab === "All" ? requests.length : requests.filter((r) => getDisplayStatus(r) === tab).length;
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                style={{
                  flexShrink: 0,
                  padding: "0.4rem 0.8rem",
                  borderRadius: "9px",
                  border: active ? "1px solid var(--primary)" : "1px solid var(--border)",
                  background: active ? "var(--primary)" : "var(--bg-card)",
                  color: active ? "#ffffff" : "var(--text-main)",
                  fontWeight: 700,
                  fontSize: "0.8rem",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                }}
              >
                <span>{tab}</span>
                <span
                  style={{
                    background: active ? "rgba(255,255,255,0.25)" : "rgba(148,163,184,0.18)",
                    padding: "0.05rem 0.4rem",
                    borderRadius: "10px",
                    fontSize: "0.7rem",
                    fontWeight: 800,
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Bookings List */}
        {filteredRequests.length === 0 ? (
          <div style={{ padding: "2.25rem 1rem", textAlign: "center", background: "var(--bg-card)", borderRadius: "12px", border: "1px dashed var(--border)", color: "var(--text-dim)" }}>
            <div style={{ fontSize: "1.5rem", marginBottom: "0.3rem" }}>📭</div>
            <div style={{ fontWeight: 700 }}>No bookings in "{statusFilter}"</div>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "0.85rem" }}>
            {filteredRequests.map((req) => {
              const displayStatus = getDisplayStatus(req);
              const st = STATUS_STYLE[displayStatus] || STATUS_STYLE["Pending Confirmation"];
              const linkedJob = req.linkedJobId ? linkedJobsMap[req.linkedJobId] : undefined;

              return (
                <div
                  key={req.id}
                  style={{
                    background: "var(--bg-card)",
                    border: "1px solid var(--border)",
                    borderLeft: `4px solid ${st.color}`,
                    borderRadius: "12px",
                    padding: "0.95rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.55rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                    <span style={{ background: st.bg, color: st.color, border: `1px solid ${st.border}`, padding: "0.15rem 0.55rem", borderRadius: "999px", fontSize: "0.72rem", fontWeight: 800 }}>
                      {st.icon} {displayStatus}
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                      <a
                        href={`${window.location.origin}${window.location.pathname}?mode=track&req=${encodeURIComponent(req.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open live tracking page for this request"
                        style={{
                          fontFamily: "monospace",
                          fontSize: "0.72rem",
                          fontWeight: 700,
                          color: "var(--primary)",
                          background: "var(--bg-main)",
                          border: "1px solid var(--border)",
                          padding: "0.12rem 0.45rem",
                          borderRadius: "6px",
                          textDecoration: "none",
                        }}
                      >
                        📍 {req.id}
                      </a>
                      <span style={{ background: "var(--primary-alpha, rgba(2,132,199,0.12))", color: "var(--primary)", padding: "0.15rem 0.5rem", borderRadius: "999px", fontSize: "0.72rem", fontWeight: 700 }}>
                        {req.tripType}
                      </span>
                    </div>
                  </div>

                  <div style={{ background: "var(--bg-main)", border: "1px solid var(--border)", borderRadius: "8px", padding: "0.55rem 0.7rem", fontSize: "0.82rem", display: "flex", flexDirection: "column", gap: "0.15rem" }}>
                    <div><span style={{ color: "var(--text-dim)", fontSize: "0.7rem", fontWeight: 700 }}>PICKUP: </span><strong>{req.pickupLocation}</strong></div>
                    <div><span style={{ color: "var(--text-dim)", fontSize: "0.7rem", fontWeight: 700 }}>DROPOFF: </span><strong>{req.dropoffLocation}</strong></div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "0.18rem", fontSize: "0.78rem", color: "var(--text-main)" }}>
                    <div><span style={{ color: "var(--text-dim)" }}>Requested:</span> {req.requestedDate}</div>
                    {req.vanSize && <div><span style={{ color: "var(--text-dim)" }}>Van Size:</span> <strong>{req.vanSize}</strong></div>}
                    {req.waybillNumber && <div><span style={{ color: "var(--text-dim)" }}>Waybill #:</span> <strong>{req.waybillNumber}</strong></div>}
                    {req.sealNumber && <div><span style={{ color: "var(--text-dim)" }}>Seal #:</span> <strong>{req.sealNumber}</strong></div>}
                    {req.referenceNumber && <div><span style={{ color: "var(--text-dim)" }}>Ref #:</span> <strong>{req.referenceNumber}</strong></div>}
                    {req.containerNumber && <div><span style={{ color: "var(--text-dim)" }}>Container #:</span> <strong>{req.containerNumber}</strong></div>}
                  </div>

                  {req.notes && <div style={{ fontSize: "0.76rem", color: "var(--text-dim)", fontStyle: "italic" }}>📝 {req.notes}</div>}

                  {linkedJob && (
                    <div style={{ background: "rgba(2,132,199,0.06)", border: "1px solid rgba(2,132,199,0.22)", borderRadius: "8px", padding: "0.5rem 0.65rem", fontSize: "0.78rem", display: "flex", flexDirection: "column", gap: "0.15rem" }}>
                      <div><strong>Truck:</strong> {linkedJob.truckPlate} • <strong>Driver:</strong> {linkedJob.driverName}</div>
                      {linkedJob.waybillNumber && <div><strong>Waybill #:</strong> {linkedJob.waybillNumber}</div>}
                      <div><strong>Delivery Status:</strong> {getPublicDeliveryStatusLabel(linkedJob.deliveryStatus)}</div>
                      {linkedJob.currentLocation && <div><strong>📍 Current Location:</strong> {linkedJob.currentLocation}</div>}
                      {(() => {
                        const dur = formatRunningDuration(
                          linkedJob.dispatchDate,
                          linkedJob.deliveryStatus === "Delivered" ? linkedJob.updatedAt : undefined
                        );
                        if (!dur) return null;
                        return (
                          <div>
                            <strong>{linkedJob.deliveryStatus === "Delivered" ? "⏱️ Total Trip Time:" : "⏱️ Running Time:"}</strong>{" "}
                            {dur}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {req.status === "Cancelled" && req.cancellationReason && (
                    <div style={{ fontSize: "0.76rem", color: "#dc2626", background: "rgba(239,68,68,0.08)", padding: "0.35rem 0.55rem", borderRadius: "6px" }}>
                      <strong>Reason:</strong> {req.cancellationReason}
                    </div>
                  )}

                  {req.status === "Pending Confirmation" && (
                    <div style={{ marginTop: "auto", paddingTop: "0.35rem", borderTop: "1px solid var(--border)" }}>
                      <button
                        type="button"
                        onClick={() => {
                          setCancellingReq(req);
                          setCancelReason("");
                        }}
                        style={{
                          width: "100%",
                          minHeight: "36px",
                          borderRadius: "8px",
                          border: "1px solid rgba(239,68,68,0.35)",
                          background: "rgba(239,68,68,0.08)",
                          color: "#dc2626",
                          fontWeight: 700,
                          fontSize: "0.8rem",
                          cursor: "pointer",
                        }}
                      >
                        ❌ Cancel Request
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* New Booking Modal */}
        {showNewModal && (
          <div className="modal-overlay">
            <div className="modal-container" style={{ maxWidth: "480px", maxHeight: "92vh", overflowY: "auto" }}>
              <div style={{ padding: "0.9rem 1.1rem", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>📥 New Trip Booking</h3>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowNewModal(false)}>✕ Close</button>
              </div>
              <form onSubmit={handleCreateBooking} style={{ padding: "1rem 1.1rem", display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                {formError && (
                  <div style={{ padding: "0.55rem 0.75rem", background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.35)", borderRadius: "8px", color: "#dc2626", fontSize: "0.8rem", fontWeight: 700 }}>
                    ⚠️ {formError}
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.6rem" }}>
                  <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.76rem" }}>Trip Type *</label>
                    <select className="form-select" value={tripType} onChange={(e) => setTripType(e.target.value as TripType)} style={{ width: "100%", minHeight: "38px", boxSizing: "border-box" }}>
                      <option value="Withdrawal">⚓ Withdrawal</option>
                      <option value="Delivery">🚚 Delivery</option>
                      <option value="Withdrawal-Delivery">🔄 Withdrawal-Delivery</option>
                      <option value="Pull Out">🟠 Pull Out</option>
                      <option value="Returned">💚 Returned</option>
                      <option value="Pull Out-Returned">🔁 Pull Out-Returned</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.76rem" }}>Requested Date &amp; Time *</label>
                    <input
                      type="datetime-local"
                      className="form-input"
                      value={requestedDate ? (requestedDate.includes("T") ? requestedDate.substring(0, 16) : requestedDate.replace(" ", "T").substring(0, 16)) : ""}
                      onChange={(e) => setRequestedDate(e.target.value.replace("T", " "))}
                      style={{ width: "100%", minHeight: "38px", boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: "0.76rem" }}>Pickup Origin *</label>
                  <input type="text" list="sp-origins" className="form-input" placeholder="Enter pickup location" value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)} style={{ width: "100%", minHeight: "38px", boxSizing: "border-box" }} />
                  <datalist id="sp-origins">{origins.map((o) => <option key={o.id} value={o.hubName} />)}</datalist>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: "0.76rem" }}>Dropoff Destination *</label>
                  <input type="text" list="sp-destinations" className="form-input" placeholder="Enter dropoff destination" value={dropoffLocation} onChange={(e) => setDropoffLocation(e.target.value)} style={{ width: "100%", minHeight: "38px", boxSizing: "border-box" }} />
                  <datalist id="sp-destinations">{destinations.map((d) => <option key={d.id} value={d.hubName} />)}</datalist>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.6rem" }}>
                  <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.76rem" }}>Van / Truck Size</label>
                    <input type="text" className="form-input" placeholder="e.g. 20ft, 40ft" value={vanSize} onChange={(e) => setVanSize(e.target.value)} style={{ width: "100%", minHeight: "38px", boxSizing: "border-box" }} />
                  </div>
                  <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.76rem" }}>Container # (Optional)</label>
                    <input type="text" className="form-input" placeholder="Optional" value={containerNumber} onChange={(e) => setContainerNumber(e.target.value)} style={{ width: "100%", minHeight: "38px", boxSizing: "border-box" }} />
                  </div>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: "0.76rem" }}>Notes / Instructions</label>
                  <textarea className="form-input" rows={2} placeholder="Special instructions..." value={notes} onChange={(e) => setNotes(e.target.value)} style={{ width: "100%", boxSizing: "border-box" }} />
                </div>

                <button type="submit" disabled={submitting} className="btn btn-primary" style={{ width: "100%", minHeight: "42px", fontWeight: 800 }}>
                  {submitting ? "⏳ Submitting..." : "📥 Submit Booking Request"}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Cancel Booking Modal */}
        {cancellingReq && (
          <div className="modal-overlay">
            <div className="modal-container" style={{ maxWidth: "400px" }}>
              <div style={{ padding: "0.9rem 1.1rem", borderBottom: "1px solid var(--border)" }}>
                <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>❌ Cancel Booking Request</h3>
              </div>
              <div style={{ padding: "1rem 1.1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Reason (Optional)</label>
                  <input type="text" className="form-input" placeholder="e.g. Rescheduled" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} autoFocus />
                </div>
                <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                  <button type="button" className="btn btn-outline" onClick={() => setCancellingReq(null)}>Back</button>
                  <button type="button" onClick={handleCancelBooking} style={{ padding: "0.45rem 0.95rem", borderRadius: "8px", border: "none", background: "#dc2626", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
                    Confirm Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

