import { useState, useEffect, useRef } from "react";
import Database from "@tauri-apps/plugin-sql";
import { invoke } from "@tauri-apps/api/core";
import { ClientShipper, PickupOrigin, DropoffDestination, TripType } from "../types";
import { getAppNowString } from "../utils/dateUtils";

interface ComboboxOption {
  id: string;
  label: string;
  sublabel?: string;
}

function MobileCombobox({
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  hasError = false,
}: {
  value: string;
  onChange: (val: string) => void;
  options: ComboboxOption[];
  placeholder: string;
  disabled?: boolean;
  hasError?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const query = value.trim().toLowerCase();
  const filtered = query
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(query) ||
          (o.sublabel && o.sublabel.toLowerCase().includes(query))
      )
    : options;

  return (
    <div ref={containerRef} style={{ position: "relative" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <input
          type="text"
          className="form-input"
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onFocus={() => !disabled && setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          style={{
            width: "100%",
            minHeight: "38px",
            fontSize: "0.88rem",
            padding: "0.4rem 0.65rem",
            paddingRight: disabled ? "0.65rem" : value ? "3.4rem" : "2rem",
            opacity: disabled ? 0.85 : 1,
            boxSizing: "border-box",
            borderColor: hasError ? "#dc2626" : undefined,
            boxShadow: hasError ? "0 0 0 2px rgba(220, 38, 38, 0.15)" : undefined,
          }}
        />
        {!disabled && value && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              setOpen(true);
            }}
            aria-label="Clear"
            style={{
              position: "absolute",
              right: "2.1rem",
              background: "none",
              border: "none",
              color: "var(--text-dim)",
              cursor: "pointer",
              fontSize: "0.85rem",
              padding: "0.3rem 0.4rem",
            }}
          >
            ✕
          </button>
        )}
        {!disabled && (
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-label="Toggle options"
            style={{
              position: "absolute",
              right: "0.35rem",
              background: "none",
              border: "none",
              color: "var(--text-dim)",
              cursor: "pointer",
              fontSize: "0.8rem",
              padding: "0.4rem 0.5rem",
              transform: open ? "rotate(180deg)" : "none",
              transition: "transform 0.15s ease",
            }}
          >
            ▼
          </button>
        )}
      </div>

      {open && !disabled && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            zIndex: 50,
            maxHeight: "220px",
            overflowY: "auto",
            background: "var(--bg-card, #ffffff)",
            border: "1px solid var(--border)",
            borderRadius: "10px",
            boxShadow: "0 10px 25px rgba(0, 0, 0, 0.18)",
            padding: "0.25rem",
          }}
        >
          {filtered.length === 0 ? (
            <div style={{ padding: "0.65rem 0.75rem", fontSize: "0.82rem", color: "var(--text-dim)" }}>
              No saved matches — submit to use "{value.trim()}"
            </div>
          ) : (
            filtered.map((opt) => {
              const isSelected = opt.label.toLowerCase() === query;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(opt.label);
                    setOpen(false);
                  }}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "0.65rem 0.75rem",
                    border: "none",
                    borderRadius: "7px",
                    background: isSelected ? "var(--primary-alpha, rgba(245, 158, 11, 0.14))" : "transparent",
                    color: "var(--text-main)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.1rem",
                  }}
                >
                  <span style={{ fontSize: "0.9rem", fontWeight: isSelected ? 800 : 600 }}>{opt.label}</span>
                  {opt.sublabel && (
                    <span style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>{opt.sublabel}</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export default function PublicTripRequestPage() {
  const params = new URLSearchParams(window.location.search);
  const clientParam = params.get("client")?.trim() || "";

  const [db, setDb] = useState<Database | null>(null);
  const [isPg, setIsPg] = useState(true);
  const [companyName, setCompanyName] = useState(() => localStorage.getItem("neutruck_company_name") || "NeuTruck");
  const [companyLogo, setCompanyLogo] = useState(() => localStorage.getItem("neutruck_company_logo") || "");
  const [clients, setClients] = useState<ClientShipper[]>([]);
  const [origins, setOrigins] = useState<PickupOrigin[]>([]);
  const [destinations, setDestinations] = useState<DropoffDestination[]>([]);
  const [loading, setLoading] = useState(true);

  // Form fields
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [lockedClient, setLockedClient] = useState(false);
  const [tripType, setTripType] = useState<TripType>("Delivery");
  const [pickupLocation, setPickupLocation] = useState("");
  const [dropoffLocation, setDropoffLocation] = useState("");
  const [requestedDate, setRequestedDate] = useState(() => getAppNowString());
  const [vanSize, setVanSize] = useState("");
  const [containerNumber, setContainerNumber] = useState("");
  const [sealNumber, setSealNumber] = useState("");
  const [waybillNumber, setWaybillNumber] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [submittedBy, setSubmittedBy] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [copiedTrackLink, setCopiedTrackLink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    clientName?: string;
    pickupLocation?: string;
    dropoffLocation?: string;
  }>({});
  const clientFieldRef = useRef<HTMLDivElement>(null);
  const pickupFieldRef = useRef<HTMLDivElement>(null);
  const dropoffFieldRef = useRef<HTMLDivElement>(null);
  const [submittedSummary, setSubmittedSummary] = useState<{
    id: string;
    clientName: string;
    tripType: string;
    route: string;
  } | null>(null);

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
            await dbInstance.select("SELECT 1 FROM neutruck.client_shippers LIMIT 1");
            pg = true;
          } catch {
            pg = false;
          }
        }
        setIsPg(pg);
        const schemaPrefix = pg ? "neutruck." : "";

        const [dbClients, dbOrigins, dbDestinations, dbProfile] = await Promise.all([
          dbInstance.select<any[]>(`SELECT * FROM ${schemaPrefix}client_shippers ORDER BY company_name ASC`).catch(() => []),
          dbInstance.select<any[]>(`SELECT * FROM ${schemaPrefix}pickup_origins ORDER BY id ASC`).catch(() => []),
          dbInstance.select<any[]>(`SELECT * FROM ${schemaPrefix}dropoff_destinations ORDER BY id ASC`).catch(() => []),
          dbInstance.select<any[]>(`SELECT * FROM ${schemaPrefix}company_profile WHERE id = 1`).catch(() => []),
        ]);

        if (cancelled) return;

        if (dbProfile && dbProfile.length > 0) {
          if (dbProfile[0].company_name) setCompanyName(dbProfile[0].company_name);
          if (dbProfile[0].company_logo) setCompanyLogo(dbProfile[0].company_logo);
        }

        const mappedClients: ClientShipper[] = (dbClients || []).map((c) => ({
          id: c.id,
          companyName: c.company_name,
          contactPerson: c.contact_person || "",
          contactPhone: c.contact_phone || "",
          address: c.address || undefined,
          defaultPickupLocation: c.default_pickup_location || undefined,
        }));
        setClients(mappedClients);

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

        if (clientParam) {
          const matched = mappedClients.find(
            (c) =>
              c.id.toLowerCase() === clientParam.toLowerCase() ||
              c.companyName.toLowerCase() === clientParam.toLowerCase()
          );
          if (matched) {
            setClientName(matched.companyName);
            setClientPhone(matched.contactPhone || "");
            if (matched.defaultPickupLocation) setPickupLocation(matched.defaultPickupLocation);
            setLockedClient(true);
          } else {
            setClientName(clientParam);
            setLockedClient(true);
          }
        }
      } catch (err) {
        console.error("[PublicTripRequest] Init error:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [clientParam]);

  const handleClientChange = (val: string) => {
    setClientName(val);
    if (val.trim() && fieldErrors.clientName) {
      setFieldErrors((prev) => ({ ...prev, clientName: undefined }));
    }
    const matched = clients.find((c) => c.companyName.toLowerCase() === val.trim().toLowerCase());
    if (matched) {
      if (matched.contactPhone) setClientPhone(matched.contactPhone);
      if (!pickupLocation && matched.defaultPickupLocation) {
        setPickupLocation(matched.defaultPickupLocation);
        setFieldErrors((prev) => ({ ...prev, pickupLocation: undefined }));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const nextFieldErrors: {
      clientName?: string;
      pickupLocation?: string;
      dropoffLocation?: string;
    } = {};

    if (!clientName.trim()) {
      nextFieldErrors.clientName = "Client / Shipper is required.";
    }
    if (!pickupLocation.trim()) {
      nextFieldErrors.pickupLocation = "Pickup Origin is required.";
    }
    if (!dropoffLocation.trim()) {
      nextFieldErrors.dropoffLocation = "Dropoff Destination is required.";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      const missingCount = Object.keys(nextFieldErrors).length;
      setError(`Please fill in the ${missingCount} required field${missingCount > 1 ? "s" : ""} highlighted in red.`);
      const firstInvalidRef = nextFieldErrors.clientName
        ? clientFieldRef
        : nextFieldErrors.pickupLocation
          ? pickupFieldRef
          : dropoffFieldRef;
      firstInvalidRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    setFieldErrors({});

    setSubmitting(true);
    try {
      const now = new Date();
      const yymmdd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
      const id = `REQ-${yymmdd}-${Math.floor(100 + Math.random() * 900)}`;
      const createdByLabel = submittedBy.trim() || (lockedClient ? `${clientName.trim()} (Shipper)` : "Monitoring Mobile");

      if (db) {
        const sql = isPg
          ? `INSERT INTO neutruck.trip_requests (
              id, client_name, client_phone, trip_type, pickup_location, dropoff_location,
              requested_date, van_size, container_number, seal_number, waybill_number, reference_number, cargo_description, notes,
              status, cancellation_reason, linked_job_id, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`
          : `INSERT INTO trip_requests (
              id, client_name, client_phone, trip_type, pickup_location, dropoff_location,
              requested_date, van_size, container_number, seal_number, waybill_number, reference_number, cargo_description, notes,
              status, cancellation_reason, linked_job_id, created_by
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

        await db.execute(sql, [
          id,
          clientName.trim(),
          clientPhone.trim() || null,
          tripType,
          pickupLocation.trim(),
          dropoffLocation.trim(),
          requestedDate || getAppNowString(),
          vanSize.trim() || null,
          containerNumber.trim().toUpperCase() || null,
          sealNumber.trim().toUpperCase() || null,
          waybillNumber.trim() || null,
          referenceNumber.trim() || null,
          null,
          notes.trim() || null,
          "Pending Confirmation",
          null,
          null,
          createdByLabel,
        ]);
      }

      setSubmittedSummary({
        id,
        clientName: clientName.trim(),
        tripType,
        route: `${pickupLocation.trim()} ➔ ${dropoffLocation.trim()}`,
      });
    } catch (err: any) {
      console.error("[PublicTripRequest] Save error:", err);
      setError(`Could not submit request: ${err?.message || String(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  const resetForAnother = () => {
    if (!lockedClient) {
      setClientName("");
      setClientPhone("");
    }
    setTripType("Delivery");
    setPickupLocation("");
    setDropoffLocation("");
    setRequestedDate(getAppNowString());
    setVanSize("");
    setContainerNumber("");
    setSealNumber("");
    setWaybillNumber("");
    setReferenceNumber("");
    setNotes("");
    setError(null);
    setSubmittedSummary(null);
  };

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
        {/* Brand Header */}
        <div
          style={{
            padding: "0.75rem 1rem",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            alignItems: "center",
            gap: "0.6rem",
            background: "var(--bg-main)",
          }}
        >
          {companyLogo ? (
            <img src={companyLogo} alt={companyName} style={{ width: "30px", height: "30px", borderRadius: "6px", objectFit: "contain" }} />
          ) : (
            <span style={{ fontSize: "1.25rem" }}>📥</span>
          )}
          <div>
            <div style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--text-main)", lineHeight: 1.2 }}>
              {companyName} — Trip Request
            </div>
            <div style={{ fontSize: "0.72rem", color: "var(--text-dim)" }}>
              Quick mobile booking intake
            </div>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: "2.5rem 1.25rem", textAlign: "center", color: "var(--text-dim)", fontSize: "0.9rem" }}>
            ⏳ Loading form...
          </div>
        ) : submittedSummary ? (
          <div style={{ padding: "2rem 1.25rem", textAlign: "center", display: "flex", flexDirection: "column", gap: "0.9rem", alignItems: "center" }}>
            <div style={{ fontSize: "2.5rem" }}>✅</div>
            <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800 }}>Trip Request Submitted!</h3>
            <div
              style={{
                width: "100%",
                background: "var(--bg-main)",
                border: "1px solid var(--border)",
                borderRadius: "10px",
                padding: "0.85rem 1rem",
                textAlign: "left",
                fontSize: "0.86rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.25rem",
              }}
            >
              <div>
                <strong>Request ID:</strong>{" "}
                <a
                  href={`${window.location.origin}${window.location.pathname}?mode=track&req=${encodeURIComponent(submittedSummary.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontFamily: "monospace", color: "var(--primary)", fontWeight: 700, textDecoration: "none" }}
                >
                  📍 {submittedSummary.id}
                </a>
              </div>
              <div><strong>Shipper:</strong> {submittedSummary.clientName}</div>
              <div><strong>Trip Type:</strong> {submittedSummary.tripType}</div>
              <div><strong>Route:</strong> {submittedSummary.route}</div>
              <div><strong>Status:</strong> ⏳ Pending Confirmation</div>
            </div>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                const trackUrl = `${window.location.origin}${window.location.pathname}?mode=track&req=${encodeURIComponent(submittedSummary.id)}`;
                navigator.clipboard?.writeText(trackUrl).catch(() => {});
                setCopiedTrackLink(true);
                setTimeout(() => setCopiedTrackLink(false), 2200);
              }}
              style={{ width: "100%", minHeight: "42px", fontWeight: 700, fontSize: "0.88rem" }}
            >
              {copiedTrackLink ? "✅ Tracking Link Copied!" : "📍 Copy Live Tracking Link"}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={resetForAnother}
              style={{ width: "100%", minHeight: "46px", fontWeight: 800, fontSize: "0.95rem" }}
            >
              + Submit Another Request
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ padding: "0.85rem 1rem", display: "flex", flexDirection: "column", gap: "0.6rem" }}>
            {error && (
              <div
                style={{
                  padding: "0.7rem 0.9rem",
                  background: "rgba(239, 68, 68, 0.12)",
                  border: "1px solid rgba(239, 68, 68, 0.35)",
                  borderRadius: "8px",
                  color: "#dc2626",
                  fontSize: "0.84rem",
                  fontWeight: 700,
                }}
              >
                ⚠️ {error}
              </div>
            )}

            <div ref={clientFieldRef} className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Client / Shipper *</label>
              <MobileCombobox
                value={clientName}
                onChange={handleClientChange}
                placeholder="Select or type shipper name"
                disabled={lockedClient}
                hasError={!!fieldErrors.clientName}
                options={clients.map((c) => ({
                  id: c.id,
                  label: c.companyName,
                  sublabel: c.contactPhone || c.address || undefined,
                }))}
              />
              {fieldErrors.clientName && (
                <div style={{ color: "#dc2626", fontSize: "0.74rem", fontWeight: 700, marginTop: "0.2rem" }}>
                  ⚠️ {fieldErrors.clientName}
                </div>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.6rem" }}>
              <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Trip Type *</label>
                <select
                  className="form-select"
                  value={tripType}
                  onChange={(e) => setTripType(e.target.value as TripType)}
                  style={{ width: "100%", minHeight: "38px", fontSize: "0.86rem", padding: "0.35rem 0.6rem", boxSizing: "border-box" }}
                >
                  <option value="Withdrawal">⚓ Withdrawal</option>
                  <option value="Delivery">🚚 Delivery</option>
                  <option value="Withdrawal-Delivery">🔄 Withdrawal-Delivery</option>
                  <option value="Pull Out">🟠 Pull Out</option>
                  <option value="Returned">💚 Returned</option>
                  <option value="Pull Out-Returned">🔁 Pull Out-Returned</option>
                </select>
              </div>

              <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Requested Date &amp; Time *</label>
                <input
                  type="datetime-local"
                  className="form-input"
                  value={
                    requestedDate
                      ? requestedDate.includes("T")
                        ? requestedDate.substring(0, 16)
                        : requestedDate.replace(" ", "T").substring(0, 16)
                      : ""
                  }
                  onChange={(e) => setRequestedDate(e.target.value.replace("T", " "))}
                  style={{ width: "100%", minHeight: "38px", fontSize: "0.84rem", padding: "0.35rem 0.6rem", boxSizing: "border-box" }}
                />
              </div>
            </div>

            <div ref={pickupFieldRef} className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Pickup Origin *</label>
              <MobileCombobox
                value={pickupLocation}
                onChange={(val) => {
                  setPickupLocation(val);
                  if (val.trim() && fieldErrors.pickupLocation) {
                    setFieldErrors((prev) => ({ ...prev, pickupLocation: undefined }));
                  }
                }}
                placeholder="Select or type pickup origin"
                hasError={!!fieldErrors.pickupLocation}
                options={origins.map((o) => ({
                  id: o.id,
                  label: o.hubName,
                  sublabel: o.cityProvince || undefined,
                }))}
              />
              {fieldErrors.pickupLocation && (
                <div style={{ color: "#dc2626", fontSize: "0.74rem", fontWeight: 700, marginTop: "0.2rem" }}>
                  ⚠️ {fieldErrors.pickupLocation}
                </div>
              )}
            </div>

            <div ref={dropoffFieldRef} className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Dropoff Destination *</label>
              <MobileCombobox
                value={dropoffLocation}
                onChange={(val) => {
                  setDropoffLocation(val);
                  if (val.trim() && fieldErrors.dropoffLocation) {
                    setFieldErrors((prev) => ({ ...prev, dropoffLocation: undefined }));
                  }
                }}
                placeholder="Select or type dropoff destination"
                hasError={!!fieldErrors.dropoffLocation}
                options={destinations.map((d) => ({
                  id: d.id,
                  label: d.hubName,
                  sublabel: d.cityProvince || undefined,
                }))}
              />
              {fieldErrors.dropoffLocation && (
                <div style={{ color: "#dc2626", fontSize: "0.74rem", fontWeight: 700, marginTop: "0.2rem" }}>
                  ⚠️ {fieldErrors.dropoffLocation}
                </div>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.6rem" }}>
              <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Van / Truck Size</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. 20ft, 40ft, 10W"
                  value={vanSize}
                  onChange={(e) => setVanSize(e.target.value)}
                  style={{ width: "100%", minHeight: "38px", fontSize: "0.86rem", padding: "0.35rem 0.6rem", boxSizing: "border-box" }}
                />
              </div>

              <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Container #</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Optional"
                  value={containerNumber}
                  onChange={(e) => setContainerNumber(e.target.value)}
                  style={{ width: "100%", minHeight: "38px", fontSize: "0.86rem", padding: "0.35rem 0.6rem", boxSizing: "border-box" }}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.6rem" }}>
              <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Seal Number</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Optional"
                  value={sealNumber}
                  onChange={(e) => setSealNumber(e.target.value)}
                  style={{ width: "100%", minHeight: "38px", fontSize: "0.86rem", padding: "0.35rem 0.6rem", boxSizing: "border-box" }}
                />
              </div>

              <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Waybill Number</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. WB-12345"
                  value={waybillNumber}
                  onChange={(e) => setWaybillNumber(e.target.value)}
                  style={{ width: "100%", minHeight: "38px", fontSize: "0.86rem", padding: "0.35rem 0.6rem", boxSizing: "border-box" }}
                />
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Reference Number (Optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. PO# / DR# / Booking Ref"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                style={{ width: "100%", minHeight: "38px", fontSize: "0.86rem", padding: "0.35rem 0.6rem", boxSizing: "border-box" }}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Submitted By (Optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="Your name (Monitoring / Shipper)"
                value={submittedBy}
                onChange={(e) => setSubmittedBy(e.target.value)}
                style={{ width: "100%", minHeight: "38px", fontSize: "0.86rem", padding: "0.35rem 0.6rem", boxSizing: "border-box" }}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: "0.76rem", marginBottom: "0.2rem" }}>Notes / Instructions (Optional)</label>
              <textarea
                className="form-input"
                rows={2}
                placeholder="e.g. Call consignee 1 hr before arrival..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                style={{ width: "100%", fontSize: "0.86rem", padding: "0.4rem 0.6rem", boxSizing: "border-box" }}
              />
            </div>

            {error && (
              <div
                style={{
                  padding: "0.55rem 0.75rem",
                  background: "rgba(239, 68, 68, 0.12)",
                  border: "1px solid rgba(239, 68, 68, 0.35)",
                  borderRadius: "8px",
                  color: "#dc2626",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                }}
              >
                ⚠️ {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn btn-primary"
              style={{
                width: "100%",
                minHeight: "42px",
                fontWeight: 800,
                fontSize: "0.92rem",
                marginTop: "0.15rem",
              }}
            >
              {submitting ? "⏳ Submitting..." : "📥 Submit Trip Request"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
