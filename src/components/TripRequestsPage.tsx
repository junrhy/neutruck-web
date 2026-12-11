import { useState, useRef, useEffect } from "react";
import {
  TripRequest,
  TripRequestStatus,
  TripType,
  DispatchJob,
  TruckVehicle,
  DriverProfile,
  HelperProfile,
  ClientShipper,
  RoroRoute,
  PickupOrigin,
  DropoffDestination,
} from "../types";
import { useAuth } from "../hooks/useAuth";
import { useDialog } from "./common/CustomDialogModal";
import CreateDispatchWizardModal from "./CreateDispatchWizardModal";
import { getAppNowString } from "../utils/dateUtils";

interface TripRequestsPageProps {
  requests: TripRequest[];
  jobs: DispatchJob[];
  vehicles: TruckVehicle[];
  drivers?: DriverProfile[];
  helpers?: HelperProfile[];
  clients: ClientShipper[];
  roroRoutes?: RoroRoute[];
  origins?: PickupOrigin[];
  destinations?: DropoffDestination[];
  onAddRequest: (req: TripRequest) => Promise<void>;
  onUpdateRequest: (req: TripRequest) => Promise<void>;
  onDeleteRequest: (id: string) => Promise<void>;
  onAddJob: (job: DispatchJob) => Promise<void>;
  onUpdateJob?: (job: DispatchJob) => Promise<void>;
  onUpdateJobLocation?: (id: string, currentLocation: string) => Promise<void>;
  onReloadData?: () => void;
  onOpenClientsPage?: () => void;
  onOpenRoroPage?: () => void;
  onOpenDestinationsPage?: () => void;
}

const STATUS_BADGE: Record<TripRequestStatus | "Completed", { bg: string; color: string; border: string; icon: string }> = {
  "Pending Confirmation": {
    bg: "rgba(245, 158, 11, 0.14)",
    color: "#d97706",
    border: "rgba(245, 158, 11, 0.35)",
    icon: "⏳",
  },
  Confirmed: {
    bg: "rgba(16, 185, 129, 0.14)",
    color: "#059669",
    border: "rgba(16, 185, 129, 0.35)",
    icon: "✅",
  },
  Dispatched: {
    bg: "rgba(2, 132, 199, 0.14)",
    color: "#0284c7",
    border: "rgba(2, 132, 199, 0.35)",
    icon: "🚛",
  },
  Completed: {
    bg: "rgba(16, 185, 129, 0.18)",
    color: "#047857",
    border: "rgba(16, 185, 129, 0.45)",
    icon: "🏁",
  },
  Cancelled: {
    bg: "rgba(239, 68, 68, 0.14)",
    color: "#dc2626",
    border: "rgba(239, 68, 68, 0.35)",
    icon: "❌",
  },
};

interface ComboboxOption {
  id: string;
  label: string;
  sublabel?: string;
}

function SearchableCombobox({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: string;
  onChange: (val: string) => void;
  options: ComboboxOption[];
  placeholder: string;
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
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          style={{ width: "100%", minHeight: "42px", paddingRight: value ? "3.6rem" : "2.1rem" }}
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              setOpen(true);
            }}
            aria-label="Clear"
            style={{
              position: "absolute",
              right: "2rem",
              background: "none",
              border: "none",
              color: "var(--text-dim)",
              cursor: "pointer",
              fontSize: "0.82rem",
              padding: "0.25rem 0.35rem",
            }}
          >
            ✕
          </button>
        )}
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
            fontSize: "0.78rem",
            padding: "0.35rem 0.45rem",
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform 0.15s ease",
          }}
        >
          ▼
        </button>
      </div>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            zIndex: 50,
            maxHeight: "210px",
            overflowY: "auto",
            background: "var(--bg-card, #ffffff)",
            border: "1px solid var(--border)",
            borderRadius: "10px",
            boxShadow: "0 10px 25px rgba(0, 0, 0, 0.18)",
            padding: "0.25rem",
          }}
        >
          {filtered.length === 0 ? (
            <div style={{ padding: "0.6rem 0.75rem", fontSize: "0.8rem", color: "var(--text-dim)" }}>
              No saved matches — press Save to use "{value.trim()}"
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
                    padding: "0.55rem 0.75rem",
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
                  <span style={{ fontSize: "0.86rem", fontWeight: isSelected ? 800 : 600 }}>{opt.label}</span>
                  {opt.sublabel && (
                    <span style={{ fontSize: "0.73rem", color: "var(--text-dim)" }}>{opt.sublabel}</span>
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

export default function TripRequestsPage({
  requests,
  jobs,
  vehicles,
  drivers = [],
  helpers = [],
  clients,
  roroRoutes = [],
  origins = [],
  destinations = [],
  onAddRequest,
  onUpdateRequest,
  onDeleteRequest,
  onAddJob,
  onUpdateJob,
  onUpdateJobLocation,
  onReloadData,
  onOpenClientsPage,
  onOpenRoroPage,
  onOpenDestinationsPage,
}: TripRequestsPageProps) {
  const { user, hasPermission } = useAuth();
  const canIssueDispatch =
    !user || user.username === "admin" || user.permissions?.includes("*") || hasPermission("dispatch");
  const { showConfirm } = useDialog();

  const [statusTab, setStatusTab] = useState<TripRequestStatus | "Completed" | "All">("Pending Confirmation");
  const [dateRange, setDateRange] = useState<string>("6m");
  const [customStartDate, setCustomStartDate] = useState<string>("");
  const [customEndDate, setCustomEndDate] = useState<string>("");
  const [search, setSearch] = useState("");
  const [isReloading, setIsReloading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCardKey, setCopiedCardKey] = useState<string | null>(null);

  const copyCardText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCardKey(key);
    setTimeout(() => setCopiedCardKey((prev) => (prev === key ? null : prev)), 2200);
  };

  // Add / Edit Request Modal state
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [editingRequest, setEditingRequest] = useState<TripRequest | null>(null);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [tripType, setTripType] = useState<TripType>("Delivery");
  const [pickupLocation, setPickupLocation] = useState("");
  const [dropoffLocation, setDropoffLocation] = useState("");
  const [requestedDate, setRequestedDate] = useState(() => getAppNowString());
  const [vanSize, setVanSize] = useState("");
  const [containerNumber, setContainerNumber] = useState("");
  const [sealNumber, setSealNumber] = useState("");
  const [waybillNumber, setWaybillNumber] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [cargoDescription, setCargoDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Quick inline container # edit state
  const [editingContainerId, setEditingContainerId] = useState<string | null>(null);
  const [inlineContainerValue, setInlineContainerValue] = useState("");

  // Quick inline GPS location update state (for Dispatched requests)
  const [editingLocationJobId, setEditingLocationJobId] = useState<string | null>(null);
  const [inlineLocationValue, setInlineLocationValue] = useState("");

  // Cancel reason modal state
  const [cancellingRequest, setCancellingRequest] = useState<TripRequest | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  // Issue Dispatch Wizard state
  const [dispatchingRequest, setDispatchingRequest] = useState<TripRequest | null>(null);

  const openNewRequestModal = () => {
    setEditingRequest(null);
    setClientName("");
    setClientPhone("");
    setTripType("Delivery");
    setPickupLocation("");
    setDropoffLocation("");
    setRequestedDate(getAppNowString());
    setVanSize("");
    setContainerNumber("");
    setSealNumber("");
    setWaybillNumber("");
    setReferenceNumber("");
    setCargoDescription("");
    setNotes("");
    setFormError(null);
    setShowRequestModal(true);
  };

  const openEditRequestModal = (req: TripRequest) => {
    setEditingRequest(req);
    setClientName(req.clientName);
    setClientPhone(req.clientPhone || "");
    setTripType(req.tripType);
    setPickupLocation(req.pickupLocation);
    setDropoffLocation(req.dropoffLocation);
    setRequestedDate(req.requestedDate || getAppNowString());
    setVanSize(req.vanSize || "");
    setContainerNumber(req.containerNumber || "");
    setSealNumber(req.sealNumber || "");
    setWaybillNumber(req.waybillNumber || "");
    setReferenceNumber(req.referenceNumber || "");
    setCargoDescription(req.cargoDescription || "");
    setNotes(req.notes || "");
    setFormError(null);
    setShowRequestModal(true);
  };

  const handleClientNameChange = (val: string) => {
    setClientName(val);
    const matched = clients.find((c) => c.companyName.toLowerCase() === val.trim().toLowerCase());
    if (matched) {
      if (matched.contactPhone) setClientPhone(matched.contactPhone);
      if (!pickupLocation && matched.defaultPickupLocation) {
        setPickupLocation(matched.defaultPickupLocation);
      }
    }
  };

  const handleSaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!clientName.trim()) {
      setFormError("Please enter a Client / Shipper name.");
      return;
    }
    if (!pickupLocation.trim()) {
      setFormError("Please enter a Pickup Origin.");
      return;
    }
    if (!dropoffLocation.trim()) {
      setFormError("Please enter a Dropoff Destination.");
      return;
    }

    const now = new Date();
    const yymmdd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const shortRand = Math.floor(100 + Math.random() * 900);
    const nowStr = now.toISOString();
    const payload: TripRequest = {
      id: editingRequest?.id || `REQ-${yymmdd}-${shortRand}`,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim() || undefined,
      tripType,
      pickupLocation: pickupLocation.trim(),
      dropoffLocation: dropoffLocation.trim(),
      requestedDate: requestedDate || getAppNowString(),
      vanSize: vanSize.trim() || undefined,
      containerNumber: containerNumber.trim().toUpperCase() || undefined,
      sealNumber: sealNumber.trim().toUpperCase() || undefined,
      waybillNumber: waybillNumber.trim() || undefined,
      referenceNumber: referenceNumber.trim() || undefined,
      cargoDescription: cargoDescription.trim() || undefined,
      notes: notes.trim() || undefined,
      status: editingRequest?.status || "Pending Confirmation",
      cancellationReason: editingRequest?.cancellationReason,
      linkedJobId: editingRequest?.linkedJobId,
      createdBy: editingRequest?.createdBy || user?.username || "Monitoring",
      createdAt: editingRequest?.createdAt || nowStr,
      updatedAt: nowStr,
    };

    if (editingRequest) {
      await onUpdateRequest(payload);
    } else {
      await onAddRequest(payload);
    }

    setShowRequestModal(false);
    setEditingRequest(null);
  };

  const handleStatusChange = async (req: TripRequest, nextStatus: TripRequestStatus, reason?: string) => {
    await onUpdateRequest({
      ...req,
      status: nextStatus,
      cancellationReason: nextStatus === "Cancelled" ? reason?.trim() || undefined : undefined,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveInlineContainer = async (req: TripRequest) => {
    await onUpdateRequest({
      ...req,
      containerNumber: inlineContainerValue.trim().toUpperCase() || undefined,
      updatedAt: new Date().toISOString(),
    });
    setEditingContainerId(null);
    setInlineContainerValue("");
  };

  const handleReload = () => {
    setIsReloading(true);
    if (onReloadData) onReloadData();
    setTimeout(() => setIsReloading(false), 700);
  };

  const isRequestInDateRange = (dateStr?: string) => {
    if (dateRange === "all" || !dateStr) return true;
    const clean = dateStr.includes(" ") && !dateStr.includes("T") ? dateStr.replace(" ", "T") : dateStr;
    const d = new Date(clean);
    if (isNaN(d.getTime())) return true;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (dateRange === "today") {
      return d >= startOfToday;
    }
    if (dateRange === "7d") {
      const cutoff = new Date(startOfToday);
      cutoff.setDate(cutoff.getDate() - 7);
      return d >= cutoff;
    }
    if (dateRange === "30d") {
      const cutoff = new Date(startOfToday);
      cutoff.setDate(cutoff.getDate() - 30);
      return d >= cutoff;
    }
    if (dateRange === "6m") {
      const cutoff = new Date(startOfToday);
      cutoff.setMonth(cutoff.getMonth() - 6);
      return d >= cutoff;
    }
    if (dateRange === "year") {
      return d.getFullYear() === now.getFullYear();
    }
    if (dateRange === "custom") {
      if (customStartDate) {
        const s = new Date(`${customStartDate}T00:00:00`);
        if (d < s) return false;
      }
      if (customEndDate) {
        const e = new Date(`${customEndDate}T23:59:59`);
        if (d > e) return false;
      }
      return true;
    }
    return true;
  };

  const dateFilteredRequests = requests.filter((r) => isRequestInDateRange(r.requestedDate || r.createdAt));

  const getEffectiveStatus = (r: TripRequest): TripRequestStatus | "Completed" => {
    if (r.status === "Dispatched" && r.linkedJobId) {
      const job = jobs.find((j) => j.id === r.linkedJobId);
      if (job?.deliveryStatus === "Delivered") return "Completed";
    }
    return r.status;
  };

  const filteredRequests = dateFilteredRequests.filter((r) => {
    if (statusTab !== "All" && getEffectiveStatus(r) !== statusTab) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.id.toLowerCase().includes(q) ||
      r.clientName.toLowerCase().includes(q) ||
      r.pickupLocation.toLowerCase().includes(q) ||
      r.dropoffLocation.toLowerCase().includes(q) ||
      (r.containerNumber && r.containerNumber.toLowerCase().includes(q)) ||
      (r.sealNumber && r.sealNumber.toLowerCase().includes(q)) ||
      (r.waybillNumber && r.waybillNumber.toLowerCase().includes(q)) ||
      (r.referenceNumber && r.referenceNumber.toLowerCase().includes(q)) ||
      (r.vanSize && r.vanSize.toLowerCase().includes(q)) ||
      (r.notes && r.notes.toLowerCase().includes(q)) ||
      r.tripType.toLowerCase().includes(q)
    );
  });

  const countByStatus = (st: TripRequestStatus | "Completed") =>
    dateFilteredRequests.filter((r) => getEffectiveStatus(r) === st).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem", paddingBottom: "2rem" }}>
      {/* Header Row */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 800, display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span>📥</span> Trip Requests
          </h2>
          <p style={{ margin: "0.2rem 0 0 0", fontSize: "0.82rem", color: "var(--text-dim)" }}>
            Log, confirm, and dispatch shipper requests.
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "nowrap" }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openNewRequestModal}
            style={{ minHeight: "38px", padding: "0 0.85rem", fontWeight: 800, fontSize: "0.82rem", whiteSpace: "nowrap" }}
          >
            + New Request
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              const url = `${window.location.origin}${window.location.pathname}?mode=trip-request`;
              navigator.clipboard?.writeText(url).catch(() => {});
              setCopiedLink(true);
              setTimeout(() => setCopiedLink(false), 2500);
            }}
            style={{ minHeight: "38px", padding: "0 0.75rem", fontWeight: 700, fontSize: "0.8rem", whiteSpace: "nowrap" }}
            title="Copy Request Form Link"
          >
            {copiedLink ? "✅ Copied!" : "🔗 Form Link"}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={handleReload}
            style={{ minHeight: "38px", padding: "0 0.65rem", fontWeight: 700, fontSize: "0.85rem", whiteSpace: "nowrap" }}
            title="Reload Trip Requests"
            aria-label="Reload Trip Requests"
          >
            {isReloading ? "⏳" : "🔄"}
          </button>
        </div>
      </div>

      {/* Status Filter Tabs (Compact wrap on mobile) */}
      <div
        style={{
          display: "flex",
          gap: "0.35rem",
          flexWrap: "wrap",
        }}
      >
        {(["Pending Confirmation", "Confirmed", "Dispatched", "Completed", "Cancelled", "All"] as const).map((tab) => {
          const isActive = statusTab === tab;
          const count = tab === "All" ? dateFilteredRequests.length : countByStatus(tab);
          const badgeMeta = tab === "All" ? null : STATUS_BADGE[tab];
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusTab(tab)}
              style={{
                minHeight: "34px",
                padding: "0.3rem 0.65rem",
                borderRadius: "8px",
                border: isActive ? "1px solid var(--primary)" : "1px solid var(--border)",
                background: isActive ? "var(--primary)" : "var(--bg-card)",
                color: isActive ? "#ffffff" : "var(--text-main)",
                fontWeight: 700,
                fontSize: "0.76rem",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
              }}
            >
              {badgeMeta && <span>{badgeMeta.icon}</span>}
              <span>{tab === "Pending Confirmation" ? "Pending" : tab}</span>
              <span
                style={{
                  background: isActive ? "rgba(255,255,255,0.25)" : "rgba(148, 163, 184, 0.18)",
                  color: isActive ? "#ffffff" : "var(--text-dim)",
                  padding: "0.05rem 0.38rem",
                  borderRadius: "10px",
                  fontSize: "0.68rem",
                  fontWeight: 800,
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Date Filter Bar */}
      <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap", alignItems: "center" }}>
        <input
          type="text"
          className="form-input"
          placeholder="🔍 Search shipper, route, container #, waybill #..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: "1 1 200px", minWidth: 0, minHeight: "38px", fontSize: "0.85rem", boxSizing: "border-box" }}
        />

        <select
          className="form-select"
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value)}
          style={{ flex: "0 1 160px", minWidth: "140px", minHeight: "38px", fontWeight: 700, fontSize: "0.8rem", boxSizing: "border-box" }}
          aria-label="Filter by date range"
        >
          <option value="today">📅 Today</option>
          <option value="7d">📅 Last 7 Days</option>
          <option value="30d">📅 Last 30 Days</option>
          <option value="6m">📅 Last 6 Months</option>
          <option value="year">📅 This Year</option>
          <option value="all">🌐 All Time</option>
          <option value="custom">🗓️ Custom Range</option>
        </select>

        {dateRange === "custom" && (
          <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="date"
              className="form-input"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              style={{ minHeight: "42px", fontSize: "0.84rem" }}
            />
            <span style={{ color: "var(--text-dim)", fontSize: "0.8rem" }}>to</span>
            <input
              type="date"
              className="form-input"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              style={{ minHeight: "42px", fontSize: "0.84rem" }}
            />
          </div>
        )}
      </div>

      {/* Request Cards Grid */}
      {filteredRequests.length === 0 ? (
        <div
          style={{
            padding: "2.5rem 1.25rem",
            textAlign: "center",
            background: "var(--bg-card)",
            borderRadius: "12px",
            border: "1px dashed var(--border)",
            color: "var(--text-dim)",
          }}
        >
          <div style={{ fontSize: "1.6rem", marginBottom: "0.4rem" }}>📭</div>
          <div style={{ fontWeight: 700, marginBottom: "0.25rem" }}>No trip requests in "{statusTab}"</div>
          <div style={{ fontSize: "0.82rem" }}>Tap "+ New Trip Request" to log a shipper booking.</div>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))",
            gap: "0.75rem",
          }}
        >
          {filteredRequests.map((req) => {
            const effectiveStatus = getEffectiveStatus(req);
            const st = STATUS_BADGE[effectiveStatus];
            const linkedJob = req.linkedJobId ? jobs.find((j) => j.id === req.linkedJobId) : undefined;
            const isEditingContainer = editingContainerId === req.id;

            return (
              <div
                key={req.id}
                style={{
                  background: "var(--bg-card)",
                  border: "1px solid var(--border)",
                  borderLeft: `4px solid ${st.color}`,
                  borderRadius: "12px",
                  padding: "0.85rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.55rem",
                  minWidth: 0,
                  wordBreak: "break-word",
                }}
              >
                {/* Top Row: Status + Trip Type + Edit */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                    <span
                      style={{
                        background: st.bg,
                        color: st.color,
                        border: `1px solid ${st.border}`,
                        padding: "0.18rem 0.55rem",
                        borderRadius: "999px",
                        fontSize: "0.72rem",
                        fontWeight: 800,
                      }}
                    >
                      {st.icon} {effectiveStatus}
                    </span>
                    <span
                      style={{
                        background: "var(--primary-alpha, rgba(2,132,199,0.12))",
                        color: "var(--primary)",
                        padding: "0.18rem 0.55rem",
                        borderRadius: "999px",
                        fontSize: "0.72rem",
                        fontWeight: 700,
                      }}
                    >
                      {req.tripType}
                    </span>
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
                        padding: "0.14rem 0.45rem",
                        borderRadius: "6px",
                        textDecoration: "none",
                      }}
                    >
                      📍 {req.id}
                    </a>
                  </div>

                  {req.status !== "Dispatched" && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => openEditRequestModal(req)}
                      style={{ padding: "0.25rem 0.55rem", fontSize: "0.74rem" }}
                    >
                      ✏️ Edit
                    </button>
                  )}
                </div>

                {/* Client & Requested Date */}
                <div>
                  <div style={{ fontSize: "1rem", fontWeight: 800, color: "var(--text-main)" }}>
                    {req.clientName}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--text-dim)", display: "flex", gap: "0.75rem", flexWrap: "wrap", marginTop: "0.15rem" }}>
                    <span>📅 {req.requestedDate}</span>
                    {req.clientPhone && <span>📞 {req.clientPhone}</span>}
                  </div>
                </div>

                {/* Route Box */}
                <div
                  style={{
                    background: "var(--bg-main)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    padding: "0.55rem 0.75rem",
                    fontSize: "0.84rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.2rem",
                  }}
                >
                  <div>
                    <span style={{ color: "var(--text-dim)", fontSize: "0.72rem", fontWeight: 700 }}>PICKUP: </span>
                    <strong>{req.pickupLocation}</strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-dim)", fontSize: "0.72rem", fontWeight: 700 }}>DROPOFF: </span>
                    <strong>{req.dropoffLocation}</strong>
                  </div>
                </div>

                {/* Van Size, Waybill, Seal, Ref & Container # */}
                <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem", fontSize: "0.8rem", color: "var(--text-main)" }}>
                  {req.vanSize && (
                    <div><span style={{ color: "var(--text-dim)" }}>Van Size:</span> <strong>{req.vanSize}</strong></div>
                  )}
                  {req.waybillNumber && (
                    <div><span style={{ color: "var(--text-dim)" }}>Waybill #:</span> <strong>{req.waybillNumber}</strong></div>
                  )}
                  {req.sealNumber && (
                    <div><span style={{ color: "var(--text-dim)" }}>Seal #:</span> <strong>{req.sealNumber}</strong></div>
                  )}
                  {req.referenceNumber && (
                    <div><span style={{ color: "var(--text-dim)" }}>Ref #:</span> <strong>{req.referenceNumber}</strong></div>
                  )}

                  {isEditingContainer ? (
                    <div style={{ display: "flex", gap: "0.35rem", marginTop: "0.15rem" }}>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Enter Container #"
                        value={inlineContainerValue}
                        onChange={(e) => setInlineContainerValue(e.target.value)}
                        style={{ flex: 1, padding: "0.3rem 0.5rem", fontSize: "0.8rem" }}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSaveInlineContainer(req)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setEditingContainerId(null)}
                      >
                        ✕
                      </button>
                    </div>
                  ) : req.containerNumber ? (
                    <div
                      onClick={() => {
                        if (req.status !== "Dispatched") {
                          setEditingContainerId(req.id);
                          setInlineContainerValue(req.containerNumber || "");
                        }
                      }}
                      style={{ cursor: req.status !== "Dispatched" ? "pointer" : "default" }}
                      title={req.status !== "Dispatched" ? "Tap to update Container #" : undefined}
                    >
                      <span style={{ color: "var(--text-dim)" }}>Container #:</span> <strong>{req.containerNumber}</strong>
                    </div>
                  ) : (
                    req.status !== "Dispatched" &&
                    req.status !== "Cancelled" && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingContainerId(req.id);
                          setInlineContainerValue("");
                        }}
                        style={{
                          alignSelf: "flex-start",
                          marginTop: "0.15rem",
                          background: "transparent",
                          border: "1px dashed var(--border)",
                          color: "var(--text-dim)",
                          padding: "0.2rem 0.55rem",
                          borderRadius: "6px",
                          fontSize: "0.76rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        + Add Container #
                      </button>
                    )
                  )}
                </div>

                {/* Notes / Cancellation Reason / Linked Job */}
                {req.notes && (
                  <div style={{ fontSize: "0.78rem", color: "var(--text-dim)", fontStyle: "italic" }}>
                    📝 {req.notes}
                  </div>
                )}

                {req.status === "Cancelled" && req.cancellationReason && (
                  <div
                    style={{
                      fontSize: "0.78rem",
                      color: "#dc2626",
                      background: "rgba(239, 68, 68, 0.08)",
                      padding: "0.4rem 0.6rem",
                      borderRadius: "6px",
                    }}
                  >
                    <strong>Cancel Reason:</strong> {req.cancellationReason}
                  </div>
                )}

                {req.status === "Dispatched" && (
                  <div
                    style={{
                      fontSize: "0.78rem",
                      color: "#0284c7",
                      background: "rgba(2, 132, 199, 0.08)",
                      padding: "0.45rem 0.6rem",
                      borderRadius: "6px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.35rem",
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>
                      🚛 Issued Dispatch: {linkedJob ? `${linkedJob.waybillNumber || linkedJob.id} (${linkedJob.truckPlate})` : req.linkedJobId || "Linked"}
                    </div>

                    {linkedJob && (
                      editingLocationJobId === linkedJob.id ? (
                        <div style={{ display: "flex", gap: "0.35rem" }}>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. Passing Mandaue / At Pier 4"
                            value={inlineLocationValue}
                            onChange={(e) => setInlineLocationValue(e.target.value)}
                            style={{ flex: 1, padding: "0.3rem 0.5rem", fontSize: "0.8rem" }}
                            autoFocus
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={async () => {
                              if (onUpdateJobLocation && inlineLocationValue.trim()) {
                                await onUpdateJobLocation(linkedJob.id, inlineLocationValue.trim());
                              }
                              setEditingLocationJobId(null);
                              setInlineLocationValue("");
                            }}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setEditingLocationJobId(null)}
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                          <span style={{ color: "var(--text-main)", fontSize: "0.76rem" }}>
                            📍 <strong>Location:</strong> {linkedJob.currentLocation || "Not updated yet"}
                          </span>
                          {onUpdateJobLocation && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => {
                                setEditingLocationJobId(linkedJob.id);
                                setInlineLocationValue(linkedJob.currentLocation || "");
                              }}
                              style={{ fontSize: "0.72rem", padding: "0.2rem 0.5rem" }}
                            >
                              📍 Update Location
                            </button>
                          )}
                        </div>
                      )
                    )}
                  </div>
                )}

                {/* Quick Share Row (Copy Viber/SMS Status & Driver Container Link) */}
                <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      const baseUrl = `${window.location.origin}${window.location.pathname}`;
                      const trackUrl = `${baseUrl}?mode=track&req=${encodeURIComponent(req.id)}`;
                      const lines = [
                        `📦 Trip Update (${req.id}) — ${req.clientName}`,
                        `Type: ${req.tripType}`,
                        `Route: ${req.pickupLocation} -> ${req.dropoffLocation}`,
                        `Status: ${req.status}${linkedJob ? ` (${linkedJob.truckPlate} / ${linkedJob.driverName})` : ""}`,
                        req.containerNumber ? `Container #: ${req.containerNumber}` : "",
                        `Track live: ${trackUrl}`,
                      ].filter(Boolean);
                      copyCardText(`status-${req.id}`, lines.join("\n"));
                    }}
                    style={{ fontSize: "0.74rem", padding: "0.25rem 0.55rem" }}
                  >
                    {copiedCardKey === `status-${req.id}` ? "✅ Status Copied!" : "📋 Copy Status"}
                  </button>

                  {req.status !== "Cancelled" && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        const baseUrl = `${window.location.origin}${window.location.pathname}`;
                        const driverUrl = `${baseUrl}?mode=driver-container&req=${encodeURIComponent(req.id)}`;
                        copyCardText(`driver-${req.id}`, driverUrl);
                      }}
                      style={{ fontSize: "0.74rem", padding: "0.25rem 0.55rem" }}
                      title="Send this link to the driver so they can enter the Container # on site"
                    >
                      {copiedCardKey === `driver-${req.id}` ? "✅ Driver Link Copied!" : "📦 Driver Link"}
                    </button>
                  )}
                </div>

                {/* Action Buttons (Large touch targets for mobile) */}
                <div style={{ display: "flex", gap: "0.5rem", marginTop: "auto", paddingTop: "0.4rem", borderTop: "1px solid var(--border)", flexWrap: "wrap" }}>
                  {req.status === "Pending Confirmation" && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(req, "Confirmed")}
                        style={{
                          flex: 1,
                          minHeight: "40px",
                          borderRadius: "8px",
                          border: "none",
                          background: "#10b981",
                          color: "#ffffff",
                          fontWeight: 800,
                          fontSize: "0.84rem",
                          cursor: "pointer",
                        }}
                      >
                        ✅ Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCancellingRequest(req);
                          setCancelReason("");
                        }}
                        style={{
                          minHeight: "40px",
                          padding: "0 0.85rem",
                          borderRadius: "8px",
                          border: "1px solid rgba(239, 68, 68, 0.35)",
                          background: "rgba(239, 68, 68, 0.1)",
                          color: "#dc2626",
                          fontWeight: 700,
                          fontSize: "0.82rem",
                          cursor: "pointer",
                        }}
                      >
                        ❌ Cancel
                      </button>
                    </>
                  )}

                  {req.status === "Confirmed" && (
                    <>
                      {canIssueDispatch && (
                        <button
                          type="button"
                          onClick={() => setDispatchingRequest(req)}
                          style={{
                            flex: 1,
                            minHeight: "42px",
                            borderRadius: "8px",
                            border: "none",
                            background: "var(--primary)",
                            color: "#ffffff",
                            fontWeight: 800,
                            fontSize: "0.86rem",
                            cursor: "pointer",
                          }}
                        >
                          🚛 Issue Dispatch
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCancellingRequest(req);
                          setCancelReason("");
                        }}
                        style={{
                          minHeight: "42px",
                          padding: "0 0.8rem",
                          borderRadius: "8px",
                          border: "1px solid rgba(239, 68, 68, 0.35)",
                          background: "rgba(239, 68, 68, 0.1)",
                          color: "#dc2626",
                          fontWeight: 700,
                          fontSize: "0.8rem",
                          cursor: "pointer",
                        }}
                      >
                        ❌ Cancel
                      </button>
                    </>
                  )}

                  {req.status === "Cancelled" && (
                    <>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => handleStatusChange(req, "Pending Confirmation")}
                        style={{ flex: 1, minHeight: "38px", fontWeight: 700 }}
                      >
                        🔄 Reopen
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await showConfirm(
                            `Delete cancelled request for ${req.clientName}?`,
                            "Delete Trip Request"
                          );
                          if (ok) await onDeleteRequest(req.id);
                        }}
                        style={{
                          minHeight: "38px",
                          padding: "0 0.8rem",
                          borderRadius: "8px",
                          border: "1px solid rgba(239, 68, 68, 0.35)",
                          background: "rgba(239, 68, 68, 0.1)",
                          color: "#dc2626",
                          fontWeight: 700,
                          fontSize: "0.8rem",
                          cursor: "pointer",
                        }}
                      >
                        🗑️ Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick-Add / Edit Trip Request Modal */}
      {showRequestModal && (
        <div className="modal-overlay">
          <div className="modal-container" style={{ maxWidth: "560px", maxHeight: "92vh", overflowY: "auto" }}>
            <div
              style={{
                padding: "1rem 1.25rem",
                borderBottom: "1px solid var(--border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <h3 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 800 }}>
                {editingRequest ? "✏️ Edit Trip Request" : "📥 New Trip Request"}
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowRequestModal(false)}
              >
                ✕ Close
              </button>
            </div>

            <form onSubmit={handleSaveRequest} style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.9rem" }}>
              {formError && (
                <div
                  style={{
                    padding: "0.65rem 0.85rem",
                    background: "rgba(239, 68, 68, 0.12)",
                    border: "1px solid rgba(239, 68, 68, 0.35)",
                    borderRadius: "8px",
                    color: "#dc2626",
                    fontSize: "0.82rem",
                    fontWeight: 700,
                  }}
                >
                  ⚠️ {formError}
                </div>
              )}

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Client / Shipper *</label>
                <SearchableCombobox
                  value={clientName}
                  onChange={handleClientNameChange}
                  placeholder="Select or type shipper name"
                  options={clients.map((c) => ({
                    id: c.id,
                    label: c.companyName,
                    sublabel: c.contactPhone || c.address || undefined,
                  }))}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "0.75rem" }}>
                <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                  <label className="form-label">Trip Type *</label>
                  <select
                    className="form-select"
                    value={tripType}
                    onChange={(e) => setTripType(e.target.value as TripType)}
                    style={{ width: "100%", minHeight: "42px", boxSizing: "border-box" }}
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
                  <label className="form-label">Requested Date &amp; Time *</label>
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
                    style={{ width: "100%", minHeight: "42px", boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Pickup Origin *</label>
                <SearchableCombobox
                  value={pickupLocation}
                  onChange={setPickupLocation}
                  placeholder="Select or type pickup origin"
                  options={origins.map((o) => ({
                    id: o.id,
                    label: o.hubName,
                    sublabel: o.cityProvince || undefined,
                  }))}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Dropoff Destination *</label>
                <SearchableCombobox
                  value={dropoffLocation}
                  onChange={setDropoffLocation}
                  placeholder="Select or type dropoff destination"
                  options={destinations.map((d) => ({
                    id: d.id,
                    label: d.hubName,
                    sublabel: d.cityProvince || undefined,
                  }))}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "0.75rem" }}>
                <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                  <label className="form-label">Van / Truck Size (Optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. 20ft, 40ft, 10W"
                    value={vanSize}
                    onChange={(e) => setVanSize(e.target.value)}
                    style={{ width: "100%", minHeight: "42px", boxSizing: "border-box" }}
                  />
                </div>

                <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                  <label className="form-label">Container # (Optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Can add later"
                    value={containerNumber}
                    onChange={(e) => setContainerNumber(e.target.value)}
                    style={{ width: "100%", minHeight: "42px", boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "0.75rem" }}>
                <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                  <label className="form-label">Seal Number (Optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. SEAL-12345"
                    value={sealNumber}
                    onChange={(e) => setSealNumber(e.target.value)}
                    style={{ width: "100%", minHeight: "42px", boxSizing: "border-box" }}
                  />
                </div>

                <div className="form-group" style={{ margin: 0, minWidth: 0 }}>
                  <label className="form-label">Waybill Number (Optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. WB-12345 (Can add later)"
                    value={waybillNumber}
                    onChange={(e) => setWaybillNumber(e.target.value)}
                    style={{ width: "100%", minHeight: "42px", boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Reference Number (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. PO# / DR# / Booking Ref"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  style={{ width: "100%", minHeight: "42px", boxSizing: "border-box" }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Notes / Instructions (Optional)</label>
                <textarea
                  className="form-input"
                  rows={2}
                  placeholder="e.g. Call consignee 1 hr before arrival, gate pass needed..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div style={{ display: "flex", gap: "0.6rem", justifyContent: "flex-end", paddingTop: "0.5rem" }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowRequestModal(false)}
                  style={{ minHeight: "42px" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ minHeight: "42px", padding: "0 1.4rem", fontWeight: 800 }}
                >
                  {editingRequest ? "💾 Save Changes" : "📥 Save Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Reason Modal */}
      {cancellingRequest && (
        <div className="modal-overlay">
          <div className="modal-container" style={{ maxWidth: "420px" }}>
            <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--border)" }}>
              <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>❌ Cancel Trip Request</h3>
            </div>
            <div style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
              <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-dim)" }}>
                Mark request for <strong>{cancellingRequest.clientName}</strong> as Cancelled?
              </p>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Cancellation Reason (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Shipper rescheduled, cargo not ready..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  autoFocus
                />
              </div>
              <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setCancellingRequest(null)}
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await handleStatusChange(cancellingRequest, "Cancelled", cancelReason);
                    setCancellingRequest(null);
                  }}
                  style={{
                    padding: "0.5rem 1rem",
                    borderRadius: "8px",
                    border: "none",
                    background: "#dc2626",
                    color: "#ffffff",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  Confirm Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* One-Click Convert to Dispatch Modal */}
      {dispatchingRequest && (
        <CreateDispatchWizardModal
          prefillJob={{
            clientName: dispatchingRequest.clientName,
            clientPhone: dispatchingRequest.clientPhone,
            tripType: dispatchingRequest.tripType,
            pickupLocation: dispatchingRequest.pickupLocation,
            dropoffLocation: dispatchingRequest.dropoffLocation,
            vanSize: dispatchingRequest.vanSize,
            containerNumber: dispatchingRequest.containerNumber,
            sealNumber: dispatchingRequest.sealNumber,
            waybillNumber: dispatchingRequest.waybillNumber,
            referenceNumber: dispatchingRequest.referenceNumber,
            cargoDescription: dispatchingRequest.cargoDescription || "General Cargo",
          }}
          jobs={jobs}
          vehicles={vehicles}
          drivers={drivers}
          helpers={helpers}
          clients={clients}
          roroRoutes={roroRoutes}
          origins={origins}
          destinations={destinations}
          onClose={() => setDispatchingRequest(null)}
          onOpenClientsPage={onOpenClientsPage}
          onOpenRoroPage={onOpenRoroPage}
          onOpenDestinationsPage={onOpenDestinationsPage}
          hideSaveDraft
          onSubmit={async (newJob) => {
            const exists = jobs.some((j) => j.id === newJob.id);
            if (exists && onUpdateJob) {
              await onUpdateJob(newJob);
            } else {
              await onAddJob(newJob);
            }
            await onUpdateRequest({
              ...dispatchingRequest,
              status: "Dispatched",
              linkedJobId: newJob.id,
              updatedAt: new Date().toISOString(),
            });
            setDispatchingRequest(null);
          }}
        />
      )}
    </div>
  );
}
