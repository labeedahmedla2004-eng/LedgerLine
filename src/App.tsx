import { useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { type User } from 'firebase/auth';
import { Check, FilePlus2, X } from 'lucide-react';
import { AssistantWorkspace } from './components/AssistantWorkspace';
import { BusinessProfileView } from './components/BusinessProfileView';
import { ClientsDirectory } from './components/ClientsDirectory';
import { InvoiceEditor } from './components/InvoiceEditor';
import { InvoiceTracker } from './components/InvoiceTracker';
import { SendInvoiceModal, SentDeliveryRecord } from './components/SendInvoiceModal';
import { ThemeSelector } from './components/ThemeSelector';
import {
  DEFAULT_BUSINESS_PROFILE,
  INITIAL_CLIENTS,
  INITIAL_INVOICES,
} from './data/seedData';
import {
  AppTheme,
  BusinessProfile,
  ClientRecord,
  Invoice,
  InvoiceStatus,
  WorkspaceView,
} from './types/invoice';
import {
  addDaysToIsoDate,
  generateId,
  getNextInvoiceNumber,
  getTodayIsoDate,
} from './utils/calculations';
import {
  getGmailAccessToken,
  initGmailAuth,
  signInWithGoogleForGmail,
  signOutGoogle,
} from './utils/googleAuth';
import {
  applyDocumentTheme,
  loadActiveInvoiceId,
  loadBusinessProfile,
  loadClients,
  loadInvoices,
  loadTheme,
  saveActiveInvoiceId,
  saveBusinessProfile,
  saveClients,
  saveInvoices,
  saveTheme,
} from './utils/storage';

export default function App() {
  const [invoices, setInvoices] = useState<Invoice[]>(() => loadInvoices());
  const [clients, setClients] = useState<ClientRecord[]>(() => loadClients());
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(() =>
    loadBusinessProfile()
  );
  const [activeInvoiceId, setActiveInvoiceId] = useState<string>(() =>
    loadActiveInvoiceId(loadInvoices())
  );
  const [view, setView] = useState<WorkspaceView>('editor');
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    () => import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
  );
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [gmailUser, setGmailUser] = useState<User | null>(null);
  const [hasGmailToken, setHasGmailToken] = useState(false);
  const [pendingSendIds, setPendingSendIds] = useState<string[] | null>(null);
  const [sendSuccessBanner, setSendSuccessBanner] = useState<string | null>(null);
  const [theme, setTheme] = useState<AppTheme>(() => loadTheme());

  useEffect(() => {
    applyDocumentTheme(theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    const unsubscribe = initGmailAuth(
      (user) => {
        setGmailUser(user);
        setHasGmailToken(Boolean(getGmailAccessToken()));
      },
      (user) => {
        setGmailUser(user);
        setHasGmailToken(false);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  useEffect(() => {
    if (mapsApiKey) return;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { mapsApiKey?: string } | null) => {
        if (data?.mapsApiKey) {
          setMapsApiKey(data.mapsApiKey);
        }
      })
      .catch(() => {
        // Ignore config fetch failure when offline
      });
  }, [mapsApiKey]);

  useEffect(() => {
    saveInvoices(invoices);
  }, [invoices]);

  useEffect(() => {
    saveClients(clients);
  }, [clients]);

  useEffect(() => {
    saveBusinessProfile(businessProfile);
  }, [businessProfile]);

  useEffect(() => {
    if (activeInvoiceId) {
      saveActiveInvoiceId(activeInvoiceId);
    }
  }, [activeInvoiceId]);

  const activeInvoice = useMemo(
    () => invoices.find((inv) => inv.id === activeInvoiceId) ?? invoices[0] ?? null,
    [invoices, activeInvoiceId]
  );

  const createNewInvoice = (prefillClient?: ClientRecord) => {
    const today = getTodayIsoDate();
    const nextNumber = getNextInvoiceNumber(invoices, businessProfile.invoicePrefix);
    const fresh: Invoice = {
      id: generateId('inv'),
      invoiceNumber: nextNumber,
      status: 'draft',
      issueDate: today,
      dueDate: addDaysToIsoDate(today, 14),
      currency: businessProfile.defaultCurrency,
      accentColor: businessProfile.defaultAccentColor,
      from: {
        name: businessProfile.name,
        contactName: businessProfile.contactName,
        email: businessProfile.email,
        phone: businessProfile.phone,
        address: businessProfile.address,
        taxId: businessProfile.taxId,
      },
      billTo: prefillClient
        ? {
            name: prefillClient.name,
            contactName: prefillClient.contactName,
            email: prefillClient.email,
            phone: prefillClient.phone,
            address: prefillClient.address,
            taxId: prefillClient.taxId,
          }
        : {
            name: '',
            contactName: '',
            email: '',
            phone: '',
            address: '',
            taxId: '',
          },
      items: [
        {
          id: generateId('li'),
          description: '',
          details: '',
          quantity: 1,
          unit: 'hrs',
          rate: 0,
        },
      ],
      discountType: 'percentage',
      discountValue: 0,
      taxLabel: businessProfile.defaultTaxLabel,
      taxRate: businessProfile.defaultTaxRate,
      notes: businessProfile.defaultNotes,
      paymentTerms: businessProfile.defaultPaymentTerms,
      showStatusStamp: false,
      updatedAt: new Date().toISOString(),
    };

    setInvoices((prev) => [fresh, ...prev]);
    setActiveInvoiceId(fresh.id);
    setView('editor');
  };

  const handleUpdateInvoice = (updated: Invoice) => {
    setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
  };

  const handleDuplicateInvoice = (source: Invoice) => {
    const today = getTodayIsoDate();
    const copy: Invoice = {
      ...source,
      id: generateId('inv'),
      invoiceNumber: getNextInvoiceNumber(invoices, businessProfile.invoicePrefix),
      status: 'draft',
      issueDate: today,
      dueDate: addDaysToIsoDate(today, 14),
      paidDate: undefined,
      items: source.items.map((item) => ({ ...item, id: generateId('li') })),
      updatedAt: new Date().toISOString(),
    };
    setInvoices((prev) => [copy, ...prev]);
    setActiveInvoiceId(copy.id);
    setView('editor');
  };

  const handleUpdateStatus = (id: string, status: InvoiceStatus) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== id) return inv;
        return {
          ...inv,
          status,
          paidDate: status === 'paid' ? inv.paidDate || getTodayIsoDate() : inv.paidDate,
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const handleBulkUpdateStatus = (ids: string[], status: InvoiceStatus) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const today = getTodayIsoDate();
    const now = new Date().toISOString();
    setInvoices((prev) =>
      prev.map((inv) => {
        if (!idSet.has(inv.id)) return inv;
        return {
          ...inv,
          status,
          paidDate: status === 'paid' ? inv.paidDate || today : inv.paidDate,
          updatedAt: now,
        };
      })
    );
  };

  const handleGoogleSignIn = async () => {
    const { user } = await signInWithGoogleForGmail();
    setGmailUser(user);
    setHasGmailToken(true);
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogle();
    setGmailUser(null);
    setHasGmailToken(false);
  };

  const handleRequestSendInvoices = (targetInvoices: Invoice[]) => {
    if (targetInvoices.length === 0) return;
    setPendingSendIds(targetInvoices.map((inv) => inv.id));
  };

  const handleEmailSentSuccess = (sentRecords: SentDeliveryRecord[]) => {
    const recordMap: Record<string, string> = {};
    for (const rec of sentRecords) {
      recordMap[rec.id] = rec.email;
    }
    const now = new Date().toISOString();
    setInvoices((prev) =>
      prev.map((inv) => {
        const sentEmail = recordMap[inv.id];
        if (!sentEmail) return inv;
        return {
          ...inv,
          status: 'sent',
          sentAt: now,
          sentToEmail: sentEmail,
          billTo: {
            ...inv.billTo,
            email: sentEmail,
          },
          updatedAt: now,
        };
      })
    );
    setPendingSendIds(null);
    if (sentRecords.length === 1) {
      const matched = invoices.find((i) => i.id === sentRecords[0].id);
      setSendSuccessBanner(
        `Sent ${matched?.invoiceNumber || 'invoice'} to ${sentRecords[0].email} via Gmail.`
      );
    } else {
      setSendSuccessBanner(
        `Sent ${sentRecords.length} invoices to customers via Gmail.`
      );
    }
    window.setTimeout(() => setSendSuccessBanner(null), 5000);
  };

  const pendingSendInvoices = useMemo(() => {
    if (!pendingSendIds || pendingSendIds.length === 0) return [];
    const idSet = new Set(pendingSendIds);
    return invoices.filter((inv) => idSet.has(inv.id));
  }, [invoices, pendingSendIds]);

  const handleDeleteInvoice = (id: string) => {
    setInvoices((prev) => {
      const remaining = prev.filter((inv) => inv.id !== id);
      if (activeInvoiceId === id) {
        setActiveInvoiceId(remaining[0]?.id ?? '');
      }
      return remaining;
    });
  };

  const handleSaveClientFromEditor = (clientData: Omit<ClientRecord, 'id'>) => {
    setClients((prev) => {
      const existingIndex = prev.findIndex(
        (c) => c.name.trim().toLowerCase() === clientData.name.trim().toLowerCase()
      );
      if (existingIndex >= 0) {
        const next = [...prev];
        next[existingIndex] = { ...next[existingIndex], ...clientData };
        return next;
      }
      return [{ id: generateId('cli'), ...clientData }, ...prev];
    });
  };

  const handleSaveClientRecord = (client: ClientRecord) => {
    setClients((prev) => {
      const idx = prev.findIndex((c) => c.id === client.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = client;
        return next;
      }
      return [client, ...prev];
    });
  };

  const handleDeleteClient = (id: string) => {
    setClients((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSaveProfileFromInvoice = (from: Invoice['from']) => {
    setBusinessProfile((prev) => ({
      ...prev,
      ...from,
    }));
  };

  const handleImportBackup = (data: {
    invoices?: Invoice[];
    clients?: ClientRecord[];
    profile?: BusinessProfile;
  }) => {
    if (data.invoices) {
      setInvoices(data.invoices);
      setActiveInvoiceId(data.invoices[0]?.id ?? '');
    }
    if (data.clients) {
      setClients(data.clients);
    }
    if (data.profile) {
      setBusinessProfile({ ...DEFAULT_BUSINESS_PROFILE, ...data.profile });
    }
  };

  const handleResetSampleData = () => {
    setInvoices(INITIAL_INVOICES);
    setClients(INITIAL_CLIENTS);
    setBusinessProfile(DEFAULT_BUSINESS_PROFILE);
    setActiveInvoiceId(INITIAL_INVOICES[0].id);
  };

  const navItems: { key: WorkspaceView; label: string }[] = [
    { key: 'editor', label: 'Editor' },
    { key: 'tracker', label: 'Invoices' },
    { key: 'clients', label: 'Clients' },
    { key: 'assistant', label: 'Assistant' },
    { key: 'profile', label: 'Settings' },
  ];

  const mapsEnabled = Boolean(mapsApiKey);

  const activeNavLabel = navItems.find((item) => item.key === view)?.label ?? 'Workspace';

  const appShell = (
    <div className="min-h-screen lg:h-screen flex flex-col bg-canvas text-ink overflow-x-clip">
      {mapsQuotaExceeded && (
        <div className="no-print bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 dark:text-amber-100 hover:text-amber-800 dark:hover:text-white"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {/* Top Bar (3-zone contract: Wordmark — Nav Links — Primary Action) */}
      <header className="no-print bg-card border-b border-line px-3 sm:px-6 h-14 flex items-center justify-between gap-3 sm:gap-8 shrink-0">
        <button
          type="button"
          onClick={() => setView('editor')}
          className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 hover:text-brand-ink transition-colors"
        >
          Ledgerline
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden sm:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = view === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setView(item.key)}
                className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-blue-600 text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => createNewInvoice()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Invoice</span>
          </button>
        </div>
      </header>

      {/* Mobile Navigation Strip */}
      <nav
        aria-label="Mobile navigation"
        className="no-print sm:hidden bg-card border-b border-line px-4 flex items-center justify-between gap-2 overflow-x-auto shrink-0"
      >
        {navItems.map((item) => {
          const active = view === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setView(item.key)}
              className={`py-2.5 px-2 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 ${
                active
                  ? 'border-blue-600 text-ink'
                  : 'border-transparent text-ink-muted'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Workspace Sub-Bar */}
      <div className="no-print bg-subtle border-b border-line px-3 sm:px-6 min-h-9 py-1 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
        <span className="text-[11px] font-medium text-ink-muted truncate min-w-0">
          {businessProfile.name || 'Ledgerline Workspace'} · {activeNavLabel}
        </span>
        <div className="shrink-0">
          <ThemeSelector value={theme} onChange={setTheme} compact />
        </div>
      </div>

      {/* Active View */}
      <main className="flex-1 flex flex-col min-h-0">
        {view === 'editor' && (
          activeInvoice ? (
            <InvoiceEditor
              invoice={activeInvoice}
              allInvoices={invoices}
              clients={clients}
              businessProfile={businessProfile}
              mapsEnabled={mapsEnabled}
              onChange={handleUpdateInvoice}
              onSelectInvoice={(id) => setActiveInvoiceId(id)}
              onDuplicateInvoice={handleDuplicateInvoice}
              onSaveClient={handleSaveClientFromEditor}
              onSaveProfileFromInvoice={handleSaveProfileFromInvoice}
              onOpenTracker={() => setView('tracker')}
              onRequestSendInvoice={(inv) => handleRequestSendInvoices([inv])}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center p-8">
              <div className="bg-card border border-line rounded-lg p-8 text-center max-w-md">
                <h2 className="font-display text-lg font-bold text-ink">
                  No Active Invoice
                </h2>
                <p className="text-sm text-ink-muted mt-1 mb-5">
                  Create a new invoice to start adding client details, line items, discounts, and
                  tax.
                </p>
                <button
                  type="button"
                  onClick={() => createNewInvoice()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
                >
                  <FilePlus2 className="w-4 h-4" />
                  <span>Create First Invoice</span>
                </button>
              </div>
            </div>
          )
        )}

        {view === 'tracker' && (
          <div className="flex-1 overflow-y-auto studio-scroll">
            <InvoiceTracker
              invoices={invoices}
              primaryCurrency={businessProfile.defaultCurrency}
              onEditInvoice={(id) => {
                setActiveInvoiceId(id);
                setView('editor');
              }}
              onCreateInvoice={() => createNewInvoice()}
              onDuplicateInvoice={handleDuplicateInvoice}
              onUpdateStatus={handleUpdateStatus}
              onBulkUpdateStatus={handleBulkUpdateStatus}
              onRequestSendInvoices={handleRequestSendInvoices}
              onDeleteInvoice={handleDeleteInvoice}
            />
          </div>
        )}

        {view === 'clients' && (
          <div className="flex-1 overflow-y-auto studio-scroll">
            <ClientsDirectory
              clients={clients}
              invoices={invoices}
              defaultCurrency={businessProfile.defaultCurrency}
              mapsEnabled={mapsEnabled}
              onSaveClient={handleSaveClientRecord}
              onDeleteClient={handleDeleteClient}
              onCreateInvoiceForClient={(client) => createNewInvoice(client)}
            />
          </div>
        )}

        {view === 'assistant' && <AssistantWorkspace invoices={invoices} />}

        {view === 'profile' && (
          <div className="flex-1 overflow-y-auto studio-scroll">
            <BusinessProfileView
              profile={businessProfile}
              invoices={invoices}
              clients={clients}
              theme={theme}
              onThemeChange={setTheme}
              gmailUser={gmailUser}
              hasGmailToken={hasGmailToken}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleSignOut={handleGoogleSignOut}
              onSaveProfile={setBusinessProfile}
              onImportBackup={handleImportBackup}
              onResetSampleData={handleResetSampleData}
            />
          </div>
        )}
      </main>

      {sendSuccessBanner && (
        <div
          role="status"
          className="no-print fixed bottom-4 left-3 right-3 sm:left-auto sm:bottom-5 sm:right-5 sm:max-w-md z-50 bg-slate-900 dark:bg-card dark:border dark:border-line-strong text-white px-4 py-2.5 rounded-md shadow-lg text-xs font-medium flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="break-words">{sendSuccessBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSendSuccessBanner(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white ml-1 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pendingSendInvoices.length > 0 && (
        <SendInvoiceModal
          invoices={pendingSendInvoices}
          gmailUser={gmailUser}
          hasGmailToken={hasGmailToken}
          onGoogleSignIn={handleGoogleSignIn}
          onMarkSentWithoutEmail={(ids) => {
            handleBulkUpdateStatus(ids, 'sent');
            setPendingSendIds(null);
          }}
          onEmailSentSuccess={handleEmailSentSuccess}
          onClose={() => setPendingSendIds(null)}
        />
      )}
    </div>
  );

  if (mapsApiKey) {
    return (
      <APIProvider
        apiKey={mapsApiKey}
        libraries={['places']}
        language="en"
        region="US"
      >
        {appShell}
      </APIProvider>
    );
  }

  return appShell;
}
