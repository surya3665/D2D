import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { QRCodeSVG } from "qrcode.react";
import { GripVertical, Phone } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { TbIroningSteam, TbWashMachine } from "react-icons/tb";
import { MdDryCleaning, MdLocalLaundryService } from "react-icons/md";
import type { Catalog, LaundryItem, LaundryPrice, LaundryService } from "./types";
import {
  downloadCatalog,
  loadAdminDraft,
  loadPublishedCatalog,
  makeId,
  normalizeCatalog,
  saveAdminDraft,
  SESSION_KEY,
  STORAGE_KEY,
} from "./lib/catalog";

type View = "prices" | "admin";
type AdminTab = "overview" | "services" | "items";
const API_PASSWORD_SESSION_KEY = "day-to-day-admin-api-password";

const serviceIconComponents = {
  sparkles: TbIroningSteam,
  package: TbWashMachine,
  shirt: MdDryCleaning,
  basket: MdLocalLaundryService,
};
const itemDisplayName = (item: LaundryItem) => item.tamilName?.trim() ? `${item.name} (${item.tamilName.trim()})` : item.name;
const whatsappUrl = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;

const money = (value: string) => {
  if (!value || value === "—") return "—";
  return value.startsWith("₹") ? value : `₹${value}`;
};

function ServiceIcon({ icon, serviceName }: { icon: string; serviceName?: string }) {
  const imageByService: Record<string, string> = {
    "steam ironing": "steam-ironing.png",
    "wash & ironing": "wash-ironing.png",
    "dry cleaning": "dry-cleaning.png",
    "household laundry": "Household-Laundry.png",
    "wash & starch": "wash-starch.png",
    starch: "starch.png",
  };
  const image = serviceName ? imageByService[serviceName.trim().toLowerCase()] : undefined;
  if (image) return <img className="service-asset-icon" src={`${import.meta.env.BASE_URL}${image}`} alt="" />;
  if (icon === "spray") return <img className="service-asset-icon" src={`${import.meta.env.BASE_URL}wash-starch.png`} alt="" />;
  const Icon = serviceIconComponents[icon as keyof typeof serviceIconComponents];
  return Icon ? <Icon aria-hidden="true" /> : <span aria-hidden="true">{icon}</span>;
}

function SortableItemRow({ item, serviceNames, onEdit, onDelete }: {
  item: LaundryItem;
  serviceNames: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <div ref={setNodeRef} className={`managed-row item-row sortable-item-row${isDragging ? " is-dragging" : ""}`} style={{ transform: CSS.Transform.toString(transform), transition }}>
      <button type="button" className="drag-handle" {...attributes} {...listeners} aria-label={`Reorder ${item.name}`} title="Drag to reorder"><GripVertical aria-hidden="true" /></button>
      <div className="managed-main"><strong>{itemDisplayName(item)}{item.active ? "" : " · Hidden"}</strong><small>{item.group === "household" ? "Household" : "Clothing"} · Services: {serviceNames || "None"}</small></div>
      <button className="small-action" onClick={onEdit}>Edit</button><button className="small-action delete" onClick={onDelete}>Delete</button>
    </div>
  );
}

function App() {
  const [published, setPublished] = useState<Catalog | null>(null);
  const [draft, setDraft] = useState<Catalog | null>(null);
  const [view, setView] = useState<View>(() => window.location.hash.includes("/admin") ? "admin" : "prices");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loggedIn, setLoggedIn] = useState(() => sessionStorage.getItem(SESSION_KEY) === "1");
  const [needsInitialSync, setNeedsInitialSync] = useState(false);

  useEffect(() => {
    const onHash = () => setView(window.location.hash.includes("/admin") ? "admin" : "prices");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    loadPublishedCatalog()
      .then((data) => {
        setPublished(data);
        const localDraft = loadAdminDraft(data);
        setDraft(localDraft);
        setNeedsInitialSync(JSON.stringify(localDraft) !== JSON.stringify(data));
      })
      .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : "Unable to load price list"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (draft) saveAdminDraft(draft);
  }, [draft]);

  useEffect(() => {
    if (!published) return;
    const timer = window.setInterval(() => {
      loadPublishedCatalog().then((remote) => {
        setPublished(remote);
        if (!needsInitialSync) setDraft(remote);
      }).catch(() => undefined);
    }, 20000);
    return () => window.clearInterval(timer);
  }, [!!published, needsInitialSync]);

  const publicUrl = `${window.location.origin}${window.location.pathname}#/prices`;

  const login = (username: string, password: string) => {
    if (username === "admin" && password === "D2D") {
      sessionStorage.setItem(SESSION_KEY, "1");
      sessionStorage.setItem(API_PASSWORD_SESSION_KEY, password);
      setLoggedIn(true);
      return true;
    }
    return false;
  };

  const logout = () => {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(API_PASSWORD_SESSION_KEY);
    setLoggedIn(false);
    window.location.hash = "/prices";
  };

  const updateDraft = (value: Catalog) => {
    setDraft({ ...value, updatedAt: new Date().toISOString() });
    setNeedsInitialSync(true);
  };
  const publishCatalog = async (catalog: Catalog, password: string) => {
    const response = await fetch(`${import.meta.env.BASE_URL}api/catalog`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-admin-password": password },
      body: JSON.stringify(catalog),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Could not sync catalogue to other browsers.");
    const updatedAt = typeof result.updatedAt === "string" ? result.updatedAt : new Date().toISOString();
    const syncedCatalog = { ...catalog, updatedAt };
    setPublished(syncedCatalog);
    setDraft(syncedCatalog);
    setNeedsInitialSync(false);
    return updatedAt;
  };

  if (loading) return <div className="loading-screen"><div className="spinner" /><p>Loading DAY TO DAY price list…</p></div>;
  if (!published || !draft) return <div className="load-error"><h1>Unable to open price list</h1><p>{loadError}</p><p>Check that <code>public/catalog.json</code> exists and run the app again.</p></div>;

  if (view === "admin") {
    if (!loggedIn) return <Login onLogin={login} onBack={() => { window.location.hash = "/prices"; }} />;
    return (
      <Admin
        catalog={draft}
        setCatalog={updateDraft}
        publicUrl={publicUrl}
        onLogout={logout}
        onPublish={publishCatalog}
        adminPassword={sessionStorage.getItem(API_PASSWORD_SESSION_KEY) ?? "D2D"}
        needsInitialSync={needsInitialSync}
        onReset={() => {
          const fresh = structuredClone(published);
          setDraft(fresh);
          setNeedsInitialSync(false);
          localStorage.removeItem(STORAGE_KEY);
        }}
      />
    );
  }

  return <CustomerPage catalog={published} />;
}

function BrandHeader({ catalog, compact = false }: { catalog: Catalog; compact?: boolean }) {
  const services = [
    { label: "Steam Ironing", icon: "sparkles" },
    { label: "Wash & Ironing", icon: "package" },
    { label: "Dry Cleaning", icon: "shirt" },
    { label: "Household Laundry", icon: "basket" },
    { label: "Wash & Starch", icon: "spray" },
    { label: "Starch", icon: "spray" },
  ];

  return (
    <header className={`brand-header ${compact ? "compact" : ""}`}>
      <div className="brand-logo-panel">
        <img className="brand-mark" src={`${import.meta.env.BASE_URL}logo.png`} alt="DAY TO DAY logo" />
      </div>
      <div className="brand-copy">
        <div className="brand-name" aria-label="DAY TO DAY">DAY <span>TO</span> DAY</div>
        <div className="brand-tagline">{catalog.business.tagline}</div>
      </div>
      <div className="brand-divider" aria-hidden="true" />
      <nav className="service-icons" aria-label="Laundry services">
        {services.map(({ label, icon }) => <div className="service-icon" key={label} title={label} aria-label={label}><ServiceIcon icon={icon} serviceName={label} /><span>{label}</span></div>)}
      </nav>
      <div className="phone-actions">
        <a className="phone-chip" href={`tel:${catalog.business.phone}`} aria-label={`Call us at ${catalog.business.phone}`}>
          <span className="phone-icon"><Phone aria-hidden="true" fill="currentColor" /></span>
          <span className="phone-copy"><span>Call us</span><strong>{catalog.business.phone}</strong></span>
        </a>
        <a className="whatsapp-chip" href={whatsappUrl(catalog.business.phone)} target="_blank" rel="noreferrer" aria-label={`Message us on WhatsApp at ${catalog.business.phone}`}>
          <FaWhatsapp aria-hidden="true" /><span>WhatsApp</span>
        </a>
      </div>
    </header>
  );
}

function CustomerPage({ catalog }: { catalog: Catalog }) {
  const [query, setQuery] = useState("");
  const [activeServiceId, setActiveServiceId] = useState("all");
  const services = catalog.services.filter((service) => service.active).sort((a, b) => a.displayOrder - b.displayOrder);
  const activeService = services.find((service) => service.id === activeServiceId);
  const visibleServiceLists = useMemo(() => {
    const q = query.trim().toLowerCase();
    const selectedServices = activeService ? [activeService] : services;
    return selectedServices.map((service) => {
      const items = catalog.items
        .filter((item) => item.active && item.applicableServiceIds.includes(service.id) && (!q || `${item.name} ${item.tamilName}`.toLowerCase().includes(q)))
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((item) => ({ item, price: catalog.prices.find((price) => price.serviceId === service.id && price.itemId === item.id) }));
      return { service, items };
    }).filter((entry): entry is NonNullable<typeof entry> => !!entry && (entry.items.length > 0 || !q));
  }, [catalog.items, catalog.prices, services, activeService, query]);

  return (
    <main className="customer-page">
      <div className="customer-shell">
        <BrandHeader catalog={catalog} />
        <section className="welcome-panel">
          <div>
            <span className="eyebrow">CLEAN • FRESH • READY</span>
            <h1>Your Laundry, <em>Our Care.</em></h1>
            <p>Check our latest laundry and ironing service prices.</p>
          </div>
          <div className="laundry-illustration" aria-hidden="true">🧺</div>
        </section>

        <div className="price-tools">
          <label className="search-box">
            <span>⌕</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search in English or Tamil…" />
          </label>
          <div className="service-filters" role="tablist" aria-label="Filter prices by service">
            <button type="button" role="tab" aria-selected={activeServiceId === "all"} className={`service-filter ${activeServiceId === "all" ? "active" : ""}`} onClick={() => setActiveServiceId("all")}><span className="service-filter-icon">◎</span><span>All Prices</span></button>
            {services.map((service) => {
              return <button type="button" role="tab" aria-selected={activeServiceId === service.id} className={`service-filter ${activeServiceId === service.id ? "active" : ""}`} key={service.id} onClick={() => setActiveServiceId(service.id)}><span className="service-filter-icon"><ServiceIcon icon={service.icon} serviceName={service.name} /></span><span>{service.name}</span></button>;
            })}
          </div>
        </div>

        <div className="price-list-title"><span className="eyebrow">PRICE LIST</span><h2>{activeService?.name ?? "All Prices"}</h2><p>{activeService ? `Showing ${activeService.name} prices` : "Clothing and household prices"}</p></div>

        {visibleServiceLists.map(({ service, items }) => {
          return (
            <section className="service-price-card" key={service.id}>
              <header className="service-price-heading">
                <span className="service-price-icon" aria-hidden="true"><ServiceIcon icon={service.icon} serviceName={service.name} /></span>
                <div className="service-price-copy"><h2>{service.name}</h2><p>{service.id === "household-laundry" ? "Household laundry prices" : "Clothing service prices"}</p></div>
                <span className="service-item-count">{items.length} {items.length === 1 ? "item" : "items"}</span>
              </header>
              <div className="service-price-table-wrap">
                <table className="service-price-table">
                  <thead><tr><th scope="col">Item</th><th scope="col">Price</th></tr></thead>
                  <tbody>
                    {items.map(({ item, price }) => <tr key={item.id}><td className="service-price-item">{itemDisplayName(item)}</td><td className="service-price-value">{money(price?.amount ?? "—")}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}

        {visibleServiceLists.length === 0 && <div className="empty-state">No matching items. Try another search.</div>}

        <footer className="customer-footer">
          <div className="footer-top"><div><strong>{catalog.business.doorDelivery}</strong><p>Call or WhatsApp us for bookings and enquiries.</p></div><div className="footer-contact-actions"><a href={`tel:${catalog.business.phone}`} className="footer-call" aria-label={`Call ${catalog.business.phone}`}>☎ {catalog.business.phone}</a><a href={whatsappUrl(catalog.business.phone)} target="_blank" rel="noreferrer" className="footer-whatsapp" aria-label={`Message us on WhatsApp at ${catalog.business.phone}`}><FaWhatsapp aria-hidden="true" /> WhatsApp</a></div></div>
          <div className="address-block"><span>📍</span><div><p>{catalog.business.address}</p><p className="tamil-address">{catalog.business.tamilAddress}</p></div></div>
          <div className="footer-bottom"><span>Thank you for choosing DAY TO DAY</span></div>
        </footer>
      </div>
    </main>
  );
}

function Login({ onLogin, onBack }: { onLogin: (u: string, p: string) => boolean; onBack: () => void }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!onLogin(username, password)) setError("Incorrect username or password.");
  };
  return (
    <main className="login-page">
      <form className="login-card" onSubmit={submit}>
        <img className="login-logo" src={`${import.meta.env.BASE_URL}logo.png`} alt="DAY TO DAY logo" />
        <span className="eyebrow">DAY TO DAY</span>
        <h1>Admin Login</h1>
        <p>Sign in to manage services, items and prices.</p>
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
        {error && <div className="form-error">{error}</div>}
        <button className="primary-button full" type="submit">Login to Admin</button>
        <button className="text-button" type="button" onClick={onBack}>← Back to customer price list</button>
        <small>Default login: admin / D2D</small>
      </form>
    </main>
  );
}

function Admin({ catalog, setCatalog, publicUrl, onLogout, onReset, onPublish, adminPassword, needsInitialSync }: {
  catalog: Catalog;
  setCatalog: (value: Catalog) => void;
  publicUrl: string;
  onLogout: () => void;
  onReset: () => void;
  onPublish: (catalog: Catalog, password: string) => Promise<string>;
  adminPassword: string;
  needsInitialSync: boolean;
}) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [serviceName, setServiceName] = useState("");
  const [serviceIcon, setServiceIcon] = useState("sparkles");
  const [serviceOrder, setServiceOrder] = useState(String(catalog.services.length));
  const [serviceActive, setServiceActive] = useState(true);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [itemName, setItemName] = useState("");
  const [itemTamilName, setItemTamilName] = useState("");
  const [itemGroup, setItemGroup] = useState<"clothing" | "household">("clothing");
  const [itemActive, setItemActive] = useState(true);
  const [itemServiceIds, setItemServiceIds] = useState<string[]>([]);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [showQR, setShowQR] = useState(false);
  const [importError, setImportError] = useState("");
  const [syncStatus, setSyncStatus] = useState("");
  const itemSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const syncNow = async () => {
    setSyncStatus("Syncing changes to other browsers…");
    try {
      await onPublish(catalog, adminPassword);
      setSyncStatus("Changes synced to the shared price list.");
    } catch (error) {
      setSyncStatus(error instanceof Error ? error.message : "Could not sync changes.");
    }
  };

  useEffect(() => {
    if (!needsInitialSync) return;
    const timer = window.setTimeout(async () => {
      setSyncStatus("Syncing changes to other browsers…");
      try {
        await onPublish(catalog, adminPassword);
        setSyncStatus("Changes synced to the shared price list.");
      } catch (error) {
        setSyncStatus(error instanceof Error ? error.message : "Could not sync changes.");
      }
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [catalog, needsInitialSync]);

  const totalPrices = catalog.prices.length;
  const recentlyUpdated = [
    ...catalog.services.map((entry) => ({ id: entry.id, label: entry.name, kind: "Service", updatedAt: entry.updatedAt })),
    ...catalog.items.map((entry) => ({ id: entry.id, label: itemDisplayName(entry), kind: "Item", updatedAt: entry.updatedAt })),
  ].filter((entry) => entry.updatedAt).sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")).slice(0, 5);

  const resetServiceForm = () => { setServiceName(""); setServiceIcon("sparkles"); setServiceOrder(String(catalog.services.length)); setServiceActive(true); setEditingServiceId(null); };
  const saveService = (event: FormEvent) => {
    event.preventDefault();
    const name = serviceName.trim();
    if (!name) return;
    if (catalog.services.some((service) => service.id !== editingServiceId && service.name.toLowerCase() === name.toLowerCase())) {
      setNotice("A service with this name already exists.");
      return;
    }
    const now = new Date().toISOString();
    const service: LaundryService = { id: editingServiceId ?? makeId(name), name, icon: serviceIcon, active: serviceActive, displayOrder: Number(serviceOrder) || 0, updatedAt: now };
    setCatalog({ ...catalog, services: editingServiceId ? catalog.services.map((entry) => entry.id === editingServiceId ? service : entry) : [...catalog.services, service] });
    setNotice(editingServiceId ? "Service updated." : "Service added.");
    resetServiceForm();
  };

  const editService = (service: LaundryService) => {
    setEditingServiceId(service.id); setServiceName(service.name); setServiceIcon(service.icon); setServiceOrder(String(service.displayOrder)); setServiceActive(service.active);
    document.getElementById("service-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const deleteService = (service: LaundryService) => {
    const linkedPrices = catalog.prices.filter((price) => price.serviceId === service.id).length;
    if (!window.confirm(`Delete “${service.name}” and its ${linkedPrices} prices?`)) return;
    setCatalog({
      ...catalog,
      services: catalog.services.filter((entry) => entry.id !== service.id),
      items: catalog.items.map((item) => ({ ...item, applicableServiceIds: item.applicableServiceIds.filter((id) => id !== service.id) })),
      prices: catalog.prices.filter((price) => price.serviceId !== service.id),
    });
    if (editingServiceId === service.id) resetServiceForm();
    setNotice("Service and its prices deleted.");
  };

  const resetItemForm = () => { setItemName(""); setItemTamilName(""); setItemGroup("clothing"); setItemActive(true); setItemServiceIds([]); setEditingItemId(null); };
  const saveItem = (event: FormEvent) => {
    event.preventDefault();
    const name = itemName.trim();
    if (!name) return;
    if (catalog.items.some((item) => item.id !== editingItemId && item.group === itemGroup && item.name.toLowerCase() === name.toLowerCase())) {
      setNotice("An item with this name already exists in this group.");
      return;
    }
    const current = catalog.items.find((item) => item.id === editingItemId);
    const item: LaundryItem = {
      id: editingItemId ?? makeId(name), name, tamilName: itemTamilName.trim(), group: itemGroup, active: itemActive,
      sortOrder: current?.sortOrder ?? (catalog.items.length ? Math.max(...catalog.items.map((entry) => entry.sortOrder)) + 1 : 0),
      applicableServiceIds: [...new Set(itemServiceIds)], updatedAt: new Date().toISOString(),
    };
    setCatalog({
      ...catalog,
      items: editingItemId ? catalog.items.map((entry) => entry.id === editingItemId ? item : entry) : [...catalog.items, item],
      prices: catalog.prices,
    });
    setNotice(editingItemId ? "Item updated." : "Item added.");
    resetItemForm();
  };

  const editItem = (item: LaundryItem) => {
    setEditingItemId(item.id); setItemName(item.name); setItemTamilName(item.tamilName); setItemGroup(item.group); setItemActive(item.active); setItemServiceIds([...item.applicableServiceIds]);
    document.getElementById("item-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const deleteItem = (item: LaundryItem) => {
    if (!window.confirm(`Delete “${item.name}” and all its prices?`)) return;
    const remainingItems = sortedItems.filter((entry) => entry.id !== item.id).map((entry, sortOrder) => ({ ...entry, sortOrder }));
    setCatalog({ ...catalog, items: remainingItems, prices: catalog.prices.filter((price) => price.itemId !== item.id) });
    if (editingItemId === item.id) resetItemForm();
    setNotice("Item and its prices deleted.");
  };

  const toggleItemService = (serviceId: string, checked: boolean) => {
    setItemServiceIds((ids) => checked ? [...new Set([...ids, serviceId])] : ids.filter((id) => id !== serviceId));
  };

  const reorderItems = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sortedItems.findIndex((item) => item.id === active.id);
    const newIndex = sortedItems.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const updatedAt = new Date().toISOString();
    const items = arrayMove(sortedItems, oldIndex, newIndex).map((item, sortOrder) => ({ ...item, sortOrder, updatedAt }));
    setCatalog({ ...catalog, items });
  };

  const updatePrice = (serviceId: string, itemId: string, rawValue: string) => {
    const value = rawValue.trim();
    const now = new Date().toISOString();
    const pairMatches = (price: LaundryPrice) => price.serviceId === serviceId && price.itemId === itemId;
    if (!value || value === "—") {
      setCatalog({ ...catalog, prices: catalog.prices.filter((price) => !pairMatches(price)) });
      return;
    }
    const priceType: LaundryPrice["priceType"] = /\bper\s+kg\b/i.test(value) ? "perKg" : /\+/.test(value) ? "starting" : "fixed";
    const unit = /\bper\s+kg\b/i.test(value) ? "kg" : /\bper\s+(?:piece|pieces|item|items)\b/i.test(value) ? "piece" : undefined;
    const price: LaundryPrice = { id: `${serviceId}:${itemId}`, serviceId, itemId, amount: value, priceType, unit, updatedAt: now };
    setCatalog({
      ...catalog,
      prices: [...catalog.prices.filter((entry) => !pairMatches(entry)), price],
      items: catalog.items.map((item) => item.id === itemId ? { ...item, applicableServiceIds: item.applicableServiceIds.includes(serviceId) ? item.applicableServiceIds : [...item.applicableServiceIds, serviceId], updatedAt: now } : item),
      services: catalog.services.map((service) => service.id === serviceId ? { ...service, updatedAt: now } : service),
    });
  };

  const importCatalog = async (file?: File) => {
    if (!file) return;
    try {
      setCatalog(normalizeCatalog(JSON.parse(await file.text())));
      setImportError(""); setNotice("Catalogue imported.");
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Could not import this file.");
    }
  };

  const configuredPricesByService = (serviceId: string) => catalog.prices.filter((price) => price.serviceId === serviceId).length;
  const sortedServices = [...catalog.services].sort((a, b) => a.displayOrder - b.displayOrder);
  const sortedItems = [...catalog.items].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-topbar">
          <div className="admin-brand"><img className="admin-brand-mark" src={`${import.meta.env.BASE_URL}logo.png`} alt="DAY TO DAY logo" /><div><strong>DAY TO DAY</strong><small>Price list management</small></div></div>
          <div className="admin-actions"><a href="#/prices" className="outline-button">View customer page</a><button className="dark-button" onClick={onLogout}>Logout</button></div>
        </header>

        <div className="admin-heading"><div><span className="eyebrow">ADMIN PANEL</span><h1>Manage your price list</h1><p>Changes save here and sync to customer browsers automatically when online.</p>{syncStatus && <p role="status" className="sync-status">{syncStatus}</p>}</div><button className="primary-button" onClick={() => downloadCatalog(catalog)}>↓ Export catalogue</button></div>
        {notice && <div className="notice-bar">{notice}<button onClick={() => setNotice("")}>×</button></div>}

        <nav className="admin-tabs">
          {(["overview", "services", "items"] as AdminTab[]).map((value) => <button key={value} className={tab === value ? "selected" : ""} onClick={() => setTab(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}
        </nav>

        {tab === "overview" && (
          <div className="admin-content">
            <div className="stats-grid">
              <Stat label="Services" value={catalog.services.length} icon="🧺" />
              <Stat label="Items" value={catalog.items.length} icon="👕" />
              <Stat label="Configured prices" value={totalPrices} icon="₹" />
            </div>
            <section className="admin-card"><h2>Recently updated</h2>{recentlyUpdated.length ? <div className="managed-list">{recentlyUpdated.map((entry) => <div className="managed-row" key={`${entry.kind}-${entry.id}`}><div className="managed-main"><strong>{entry.label}</strong><small>{entry.kind} · {new Date(entry.updatedAt!).toLocaleString()}</small></div></div>)}</div> : <p>No recent service or item edits yet.</p>}</section>
            <div className="admin-card publish-card">
              <div><span className="eyebrow">QR CODE</span><h2>Customer price-list QR</h2><p>Print this QR code on the back of your visiting card. It opens the public price-list page.</p></div>
              <button className="secondary-button" onClick={() => setShowQR((value) => !value)}>{showQR ? "Hide QR code" : "Generate QR code"}</button>
              {showQR && <div className="qr-panel"><div className="qr-white"><QRCodeSVG id="day-to-day-price-qr" value={publicUrl} size={240} level="H" includeMargin /></div><strong>Scan to view price list</strong><code>{publicUrl}</code><div className="button-row"><button className="outline-button" onClick={downloadQrSvg}>↓ Download QR SVG</button><button className="outline-button" onClick={() => navigator.clipboard.writeText(publicUrl)}>Copy public URL</button></div></div>}
            </div>
            <div className="admin-card">
              <h2>Publish changes for customers</h2>
              <p>Admin changes sync through the shared catalogue. Other open customer pages refresh automatically within 20 seconds.</p>
              <div className="button-row"><button className="secondary-button" onClick={() => void syncNow()}>↻ Sync now</button><button className="secondary-button" onClick={() => downloadCatalog(catalog)}>↓ Download catalog backup</button><label className="upload-button">↑ Import catalog.json<input type="file" accept="application/json,.json" onChange={(e) => void importCatalog(e.target.files?.[0])} /></label><button className="text-button danger-text" onClick={() => { if (window.confirm("Discard local draft and reload the currently published catalogue?")) onReset(); }}>Reset local draft</button></div>
              {importError && <div className="form-error">{importError}</div>}
            </div>
            <div className="admin-card warning-card"><strong>Admin access</strong><p>The default login is a front-end gate, not secure authentication. Protect the Vercel server token and do not share the admin password.</p></div>
          </div>
        )}

        {tab === "services" && (
          <div className="admin-content">
            <div className="two-column-admin">
              <section className="admin-card">
                <h2>{editingServiceId ? "Edit service" : "Add service"}</h2>
                <form id="service-form" onSubmit={saveService} className="admin-form">
                  <label>Service name<input value={serviceName} onChange={(event) => setServiceName(event.target.value)} placeholder="e.g. Steam Ironing" required /></label>
                  <label>Icon<select value={serviceIcon} onChange={(event) => setServiceIcon(event.target.value)}><option value="sparkles">Steam Ironing</option><option value="package">Wash & Ironing</option><option value="shirt">Dry Cleaning</option><option value="basket">Household Laundry</option><option value="spray">Wash & Starch</option></select></label>
                  <label>Display order<input type="number" value={serviceOrder} onChange={(event) => setServiceOrder(event.target.value)} /></label>
                  <label className="checkbox-label"><input type="checkbox" checked={serviceActive} onChange={(event) => setServiceActive(event.target.checked)} /> Show service to customers</label>
                  <div className="button-row"><button className="primary-button" type="submit">{editingServiceId ? "Save service" : "Add service"}</button>{editingServiceId && <button type="button" className="outline-button" onClick={resetServiceForm}>Cancel</button>}</div>
                </form>
              </section>
              <section className="admin-card"><h2>Services ({catalog.services.length})</h2><div className="managed-list">{sortedServices.map((service) => <div className="managed-row" key={service.id}><span className="managed-icon"><ServiceIcon icon={service.icon} serviceName={service.name} /></span><div className="managed-main"><strong>{service.name}{service.active ? "" : " · Hidden"}</strong><small>Order {service.displayOrder} · {configuredPricesByService(service.id)} configured prices</small></div><button className="small-action" onClick={() => editService(service)}>Edit</button><button className="small-action delete" onClick={() => deleteService(service)}>Delete</button></div>)}</div></section>
            </div>
            <h2 className="admin-section-title">Service-wise item prices</h2>
            {sortedServices.map((service) => <details className="admin-card service-price-manager" key={service.id}><summary><strong>{service.name}</strong><span>{configuredPricesByService(service.id)} configured prices</span></summary><div className="service-price-admin-list">{sortedItems.map((item) => { const price = catalog.prices.find((entry) => entry.serviceId === service.id && entry.itemId === item.id); return <div className="service-price-admin-row" key={item.id}><div className="managed-main"><strong>{itemDisplayName(item)}</strong><small>{item.group === "household" ? "Household item" : "Clothing item"}{item.active ? "" : " · Hidden from customers"}</small></div><label className="service-price-input-label"><span className="sr-only">{service.name} price for {item.name}</span><input value={price?.amount ?? ""} onChange={(event) => updatePrice(service.id, item.id, event.target.value)} placeholder="— / ₹40+ / ₹150 per kg" /></label>{price && <button className="small-action delete" onClick={() => updatePrice(service.id, item.id, "")}>Clear</button>}</div>; })}</div></details>)}
          </div>
        )}

        {tab === "items" && (
          <div className="admin-content two-column-admin">
            <section className="admin-card">
              <h2>{editingItemId ? "Edit item" : "Add item"}</h2>
              <form id="item-form" onSubmit={saveItem} className="admin-form">
                <label>English Item Name<input value={itemName} onChange={(event) => setItemName(event.target.value)} placeholder="e.g. Shirt" required /></label>
                <label>Tamil Item Name<input value={itemTamilName} onChange={(event) => setItemTamilName(event.target.value)} placeholder="e.g. ஷர்ட்" lang="ta" /></label>
                <label>Item group<select value={itemGroup} onChange={(event) => setItemGroup(event.target.value as "clothing" | "household")}><option value="clothing">Clothing</option><option value="household">Household</option></select></label>
                <label className="checkbox-label"><input type="checkbox" checked={itemActive} onChange={(event) => setItemActive(event.target.checked)} /> Show item to customers</label>
                <fieldset className="service-assignment"><legend>Applicable services</legend>{sortedServices.map((service) => <label className="checkbox-label" key={service.id}><input type="checkbox" checked={itemServiceIds.includes(service.id)} onChange={(event) => toggleItemService(service.id, event.target.checked)} /> {service.name}</label>)}</fieldset>
                <div className="button-row"><button className="primary-button" type="submit">{editingItemId ? "Save item" : "Add item"}</button>{editingItemId && <button type="button" className="outline-button" onClick={resetItemForm}>Cancel</button>}</div>
              </form>
            </section>
            <section className="admin-card"><h2>Items ({catalog.items.length})</h2><p className="item-sort-hint">Drag the handle to change the order shown to customers.</p><DndContext sensors={itemSensors} collisionDetection={closestCenter} onDragEnd={reorderItems}><SortableContext items={sortedItems.map((item) => item.id)} strategy={verticalListSortingStrategy}><div className="managed-list item-managed-list">{sortedItems.map((item) => <SortableItemRow key={item.id} item={item} serviceNames={item.applicableServiceIds.map((id) => catalog.services.find((service) => service.id === id)?.name).filter(Boolean).join(", ")} onEdit={() => editItem(item)} onDelete={() => deleteItem(item)} />)}</div></SortableContext></DndContext></section>
          </div>
        )}
        <footer className="admin-footer">DAY TO DAY · Static website · No backend / no database</footer>
      </div>
    </main>
  );
}

function downloadQrSvg() {
  const svg = document.getElementById("day-to-day-price-qr");
  if (!svg) return;
  const source = new XMLSerializer().serializeToString(svg);
  const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "day-to-day-price-list-qr.svg";
  anchor.click();
  URL.revokeObjectURL(url);
}

function Stat({ label, value, icon }: { label: string; value: number; icon: string }) {
  return <div className="stat-card"><span>{icon}</span><div><strong>{value}</strong><small>{label}</small></div></div>;
}

export default App;
