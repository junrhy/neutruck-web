import { useState } from "react";
import { PickupOrigin, DispatchJob } from "../types";
import { useAuth } from "../hooks/useAuth";
import { useDialog } from "./common/CustomDialogModal";

interface PickupOriginsPageProps {
  origins: PickupOrigin[];
  jobs: DispatchJob[];
  onAddOrigin: (origin: Omit<PickupOrigin, "id">) => void;
  onUpdateOrigin: (origin: PickupOrigin) => void;
  onDeleteOrigin: (id: string) => void;
}

export default function PickupOriginsPage({
  origins,
  jobs,
  onAddOrigin,
  onUpdateOrigin,
  onDeleteOrigin,
}: PickupOriginsPageProps) {
  const { user } = useAuth();
  const { showConfirm } = useDialog();
  const [showForm, setShowForm] = useState(false);
  const [editingOrigin, setEditingOrigin] = useState<PickupOrigin | null>(null);
  const [hubName, setHubName] = useState("");
  const [cityProvince, setCityProvince] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState("");

  const handleOpenAdd = () => {
    setEditingOrigin(null);
    setHubName("");
    setCityProvince("");
    setContactPerson("");
    setContactPhone("");
    setNotes("");
    setShowForm(true);
  };

  const handleOpenEdit = (origin: PickupOrigin) => {
    setEditingOrigin(origin);
    setHubName(origin.hubName);
    setCityProvince(origin.cityProvince);
    setContactPerson(origin.contactPerson || "");
    setContactPhone(origin.contactPhone || "");
    setNotes(origin.notes || "");
    setShowForm(true);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingOrigin(null);
    setHubName("");
    setCityProvince("");
    setContactPerson("");
    setContactPhone("");
    setNotes("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hubName.trim() || !cityProvince.trim()) return;

    if (editingOrigin) {
      onUpdateOrigin({
        id: editingOrigin.id,
        hubName: hubName.trim(),
        cityProvince: cityProvince.trim(),
        contactPerson: contactPerson.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    } else {
      onAddOrigin({
        hubName: hubName.trim(),
        cityProvince: cityProvince.trim(),
        contactPerson: contactPerson.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    }

    handleCloseForm();
  };

  const filteredOrigins = origins.filter(
    (o) =>
      o.hubName.toLowerCase().includes(search.toLowerCase()) ||
      o.cityProvince.toLowerCase().includes(search.toLowerCase()) ||
      (o.contactPerson && o.contactPerson.toLowerCase().includes(search.toLowerCase())) ||
      (o.contactPhone && o.contactPhone.includes(search)) ||
      (o.notes && o.notes.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Top Banner */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h2 style={{ margin: "0 0 0.25rem 0", color: "var(--text-main)" }}>📍 Pickup Origins Directory</h2>
          <p style={{ margin: 0, color: "var(--text-dim)", fontSize: "0.85rem" }}>
            Directory of recurring pickup warehouses, port piers, and loading yards for dispatch auto-fill.
          </p>
        </div>

        {user && !showForm && (
          <button className="btn btn-primary" onClick={handleOpenAdd}>
            ➕ Register Pickup Origin
          </button>
        )}
      </div>

      {/* Summary Metrics */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">📍</div>
          <div className="stat-info">
            <span className="stat-title">Registered Origins</span>
            <span className="stat-number">{origins.length}</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">📦</div>
          <div className="stat-info">
            <span className="stat-title">Total Dispatch Trips</span>
            <span className="stat-number">{jobs.length}</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">📞</div>
          <div className="stat-info">
            <span className="stat-title">With Contact Info</span>
            <span className="stat-number" style={{ color: "var(--primary)" }}>
              {origins.filter((o) => o.contactPerson || o.contactPhone).length}
            </span>
          </div>
        </div>
      </div>

      {/* Add / Edit Form */}
      {showForm && (
        <div style={{ padding: "1.75rem", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
            <h3 style={{ margin: 0, fontSize: "1.2rem", color: "var(--primary)" }}>
              {editingOrigin ? "✏️ Edit Pickup Origin Hub" : "📍 Register New Pickup Origin Hub"}
            </h3>
            <button className="btn btn-outline btn-sm" onClick={handleCloseForm}>
              ✕ Cancel
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.25rem" }}>
              <div className="form-group">
                <label className="form-label">Origin Warehouse / Port / Hub Name *</label>
                <input
                  type="text"
                  required
                  className="form-input"
                  placeholder="e.g. Cebu International Port Pier 4 Harbor Yard"
                  value={hubName}
                  onChange={(e) => setHubName(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">City / Province Location *</label>
                <input
                  type="text"
                  required
                  className="form-input"
                  placeholder="e.g. Cebu City, Cebu"
                  value={cityProvince}
                  onChange={(e) => setCityProvince(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Contact Person / Dispatcher</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Juan Santos (Yard Supervisor)"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Contact Mobile Phone</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. 09171234567"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ gridColumn: "span 2" }}>
                <label className="form-label">Notes / Gate / Dock Instructions</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Gate 3, bring gate pass & container EIR"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end", marginTop: "0.5rem" }}>
              <button type="button" className="btn btn-outline" onClick={handleCloseForm}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {editingOrigin ? "💾 Update Pickup Origin" : "💾 Save Pickup Origin"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Directory Table */}
      <div className="table-card">
        <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700 }}>📋 Registered Pickup Origins Directory ({origins.length})</div>
          <input
            type="text"
            className="form-input"
            style={{ width: "320px", padding: "0.4rem 0.75rem", fontSize: "0.8rem" }}
            placeholder="Search Origin Name, City, Contact, Phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <table style={{ minWidth: "850px" }}>
          <thead>
            <tr>
              <th>Origin Hub Name</th>
              <th>City / Province</th>
              <th>Contact Person</th>
              <th>Contact Phone</th>
              <th>Notes</th>
              <th style={{ textAlign: "right" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredOrigins.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "3rem", color: "var(--text-muted)" }}>
                  No pickup origins registered yet. Click "+ Register Pickup Origin" above to add one.
                </td>
              </tr>
            ) : (
              filteredOrigins.map((o) => (
                <tr key={o.id}>
                  <td style={{ fontWeight: 700, color: "var(--text-main)" }}>📍 {o.hubName}</td>
                  <td>{o.cityProvince}</td>
                  <td>{o.contactPerson || "—"}</td>
                  <td style={{ fontFamily: "monospace", color: "var(--purple)", fontWeight: 600 }}>{o.contactPhone || "—"}</td>
                  <td style={{ fontSize: "0.82rem", color: "var(--text-dim)" }}>{o.notes || "—"}</td>
                  <td style={{ textAlign: "right" }}>
                    {user ? (
                      <div style={{ display: "flex", gap: "0.4rem", justifyContent: "flex-end" }}>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => handleOpenEdit(o)}
                        >
                          ✏️ Edit
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={async () => {
                            const confirmed = await showConfirm(
                              `Are you sure you want to remove pickup origin "${o.hubName}"?`,
                              "Delete Pickup Origin",
                              { confirmLabel: "Delete Origin", type: "danger" }
                            );
                            if (confirmed) {
                              onDeleteOrigin(o.id);
                            }
                          }}
                        >
                          🗑️ Delete
                        </button>
                      </div>
                    ) : (
                      <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontStyle: "italic" }}>Read-Only</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

