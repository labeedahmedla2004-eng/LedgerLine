import { useState } from 'react';
import { FilePlus2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { ClientRecord, CurrencyCode, GeoPoint, Invoice } from '../types/invoice';
import { calculateInvoiceTotals, formatCurrency, generateId } from '../utils/calculations';
import { ClientMapPanel } from './ClientMapPanel';
import { PlaceAddressAutocomplete } from './PlaceAddressAutocomplete';

interface ClientsDirectoryProps {
  clients: ClientRecord[];
  invoices: Invoice[];
  defaultCurrency: CurrencyCode;
  mapsEnabled?: boolean;
  onSaveClient: (client: ClientRecord) => void;
  onDeleteClient: (id: string) => void;
  onCreateInvoiceForClient: (client: ClientRecord) => void;
}

const EMPTY_CLIENT: Omit<ClientRecord, 'id'> = {
  name: '',
  contactName: '',
  email: '',
  phone: '',
  address: '',
  taxId: '',
  notes: '',
};

export function ClientsDirectory({
  clients,
  invoices,
  defaultCurrency,
  mapsEnabled = false,
  onSaveClient,
  onDeleteClient,
  onCreateInvoiceForClient,
}: ClientsDirectoryProps) {
  const [editing, setEditing] = useState<ClientRecord | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleAssignClientLocation = (clientId: string, address: string, location: GeoPoint) => {
    const existing = clients.find((c) => c.id === clientId);
    if (!existing) return;
    onSaveClient({
      ...existing,
      address: address || existing.address,
      location,
    });
  };

  const openNew = () => {
    setEditing({ id: generateId('cli'), ...EMPTY_CLIENT });
    setIsCreating(true);
  };

  const openEdit = (client: ClientRecord) => {
    setEditing({ ...client });
    setIsCreating(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    onSaveClient({ ...editing, name: editing.name.trim() });
    setEditing(null);
    setIsCreating(false);
  };

  const getClientStats = (client: ClientRecord) => {
    const matched = invoices.filter(
      (inv) =>
        inv.billTo.name.trim().toLowerCase() === client.name.trim().toLowerCase() ||
        (client.email && inv.billTo.email.trim().toLowerCase() === client.email.trim().toLowerCase())
    );
    const totalPaid = matched
      .filter((i) => i.status === 'paid')
      .reduce((acc, i) => acc + calculateInvoiceTotals(i).total, 0);
    const currency = matched[0]?.currency ?? defaultCurrency;
    return {
      count: matched.length,
      totalPaid: formatCurrency(totalPaid, currency),
    };
  };

  const inputBase =
    'w-full rounded-md border border-line bg-input px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15';

  return (
    <div className="max-w-7xl mx-auto w-full px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
      <div className="bg-card border border-line rounded-lg overflow-hidden">
        <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-line flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-ink tracking-tight">
              Clients
            </h1>
            <p className="text-sm text-ink-muted mt-0.5">
              Save billing contacts for one-click auto-fill inside the invoice editor.
            </p>
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Client</span>
          </button>
        </div>

        {editing && (
          <form
            onSubmit={handleSave}
            className="px-4 sm:px-6 py-5 sm:py-6 bg-subtle border-b border-line space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-ink">
                {isCreating ? 'New Client' : `Edit ${editing.name}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-ink-faint hover:text-ink-secondary rounded"
                aria-label="Close form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Company / Client Name *
                </label>
                <input
                  required
                  type="text"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Acme Studio LLC"
                  className={inputBase}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={editing.contactName}
                  onChange={(e) => setEditing({ ...editing, contactName: e.target.value })}
                  placeholder="Alex Morgan"
                  className={inputBase}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Billing Email
                </label>
                <input
                  type="email"
                  value={editing.email}
                  onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                  placeholder="billing@client.com"
                  className={inputBase}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Phone</label>
                <input
                  type="tel"
                  value={editing.phone}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  className={inputBase}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Tax / VAT ID
                </label>
                <input
                  type="text"
                  value={editing.taxId}
                  onChange={(e) => setEditing({ ...editing, taxId: e.target.value })}
                  className={`${inputBase} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Notes</label>
                <input
                  type="text"
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  placeholder="Preferred payment terms, PO rules..."
                  className={inputBase}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 space-y-2">
                <label className="block text-xs font-medium text-ink-secondary">
                  Billing Address
                </label>
                {mapsEnabled && (
                  <PlaceAddressAutocomplete
                    placeholder="Search street address via Google Places..."
                    onPlaceSelect={(place) =>
                      setEditing({
                        ...editing,
                        address: place.formattedAddress,
                        location: place.location,
                        name: editing.name.trim() ? editing.name : place.displayName,
                      })
                    }
                  />
                )}
                <textarea
                  rows={2}
                  value={editing.address}
                  onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                  className={inputBase}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-2 text-xs font-medium text-ink-secondary bg-card border border-line rounded-md hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Save Client
              </button>
            </div>
          </form>
        )}

        {clients.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm font-medium text-ink">No saved clients yet</p>
            <p className="text-xs text-ink-muted mt-1 mb-4">
              Add recurring clients here or save them directly while editing an invoice.
            </p>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add First Client</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-subtle text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
                  <th className="py-2.5 px-6">Client</th>
                  <th className="py-2.5 px-4">Contact</th>
                  <th className="py-2.5 px-4">Address</th>
                  <th className="py-2.5 px-4 text-right">Invoices</th>
                  <th className="py-2.5 px-4 text-right">Collected</th>
                  <th className="py-2.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle text-sm">
                {clients.map((client) => {
                  const stats = getClientStats(client);
                  const isConfirming = confirmDeleteId === client.id;
                  return (
                    <tr key={client.id} className="hover:bg-subtle transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="font-medium text-ink">{client.name}</div>
                        {client.notes && (
                          <div className="text-xs text-ink-muted mt-0.5 max-w-xs truncate">
                            {client.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink-muted">
                        <div className="font-medium text-ink-secondary">
                          {client.contactName || '—'}
                        </div>
                        <div>{client.email || '—'}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink-muted max-w-xs whitespace-pre-line">
                        {client.address || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-ink-secondary tabular-nums">
                        {stats.count}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-ink tabular-nums">
                        {stats.totalPaid}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteClient(client.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-xs font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs font-medium text-ink-secondary bg-muted-surface rounded hover:bg-surface-hover"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onCreateInvoiceForClient(client)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-brand-ink bg-brand-soft hover:bg-brand-soft-hover rounded transition-colors"
                            >
                              <FilePlus2 className="w-3.5 h-3.5" />
                              <span>Bill</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(client)}
                              title="Edit client"
                              className="p-1.5 text-ink-muted hover:text-ink rounded hover:bg-surface-hover"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(client.id)}
                              title="Delete client"
                              className="p-1.5 text-ink-faint hover:text-red-600 dark:hover:text-red-400 rounded hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {mapsEnabled && (
        <ClientMapPanel
          clients={clients}
          onAssignClientLocation={handleAssignClientLocation}
          onCreateInvoiceForClient={onCreateInvoiceForClient}
        />
      )}
    </div>
  );
}
