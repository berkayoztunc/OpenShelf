import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { applyBrandTheme } from "@openshelf/ui";
import { Truck, ShoppingBag, BookOpen, BarChart3, ChevronRight, ClipboardList, Database, LayoutDashboard, LogOut, Menu, Package, Plug, Settings, ShieldCheck, Tags, Ticket, BadgePercent, Users, X, Zap, Inbox, FileText, Mail, Megaphone, MessageSquare, LayoutTemplate, Images, Receipt, SquareKanban, Calculator } from "lucide-react";
import { FileCode2, History, Palette, PanelLeftClose, PanelLeftOpen, Send } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api } from "../lib/api";
import { useAdmin } from "../lib/auth";
import { mediaUrl } from "../lib/media";
import { useSettings } from "../lib/settings";
import { unhealthyCount, useIntegrations } from "../lib/integrations";
import { cx } from "./ui";
import { CommandPalette } from "./CommandPalette";
import { useT, type MessageKey } from "../i18n";
import { enumLabel } from "../lib/format";
import { LocaleSwitch } from "./LocaleSwitch";
import { MockBanner } from "./MockBanner";
import { ThemeMenu } from "./ThemeMenu";

/** `badge: "integrations"` shows a red dot when an enabled integration is failing. Add new pages by appending to an `items` array. */
interface NavItem { to: string; labelKey: MessageKey; icon: LucideIcon; mockOnly?: boolean; badge?: "integrations" }
/** Sidebar structure. A group without `titleKey` renders without a heading (the dashboard on top). Groups whose items are all hidden are not shown. */
export const NAV_GROUPS: { id: string; titleKey?: MessageKey; items: NavItem[] }[] = [
  { id: "home", items: [
    { to: "/", labelKey: "nav.dashboard", icon: LayoutDashboard },
  ] },
  { id: "sales", titleKey: "nav.group.sales", items: [
    { to: "/orders", labelKey: "nav.orders", icon: ClipboardList },
    { to: "/order-board", labelKey: "nav.orderBoard", icon: SquareKanban },
    { to: "/customers", labelKey: "nav.customers", icon: Users },
    { to: "/shipments", labelKey: "nav.shipments", icon: Send },
    { to: "/invoices", labelKey: "nav.invoices", icon: FileText },
  ] },
  { id: "catalog", titleKey: "nav.group.catalog", items: [
    { to: "/products", labelKey: "nav.products", icon: Package },
    { to: "/categories", labelKey: "nav.categories", icon: Tags },
    { to: "/product-groups", labelKey: "nav.productGroups", icon: Palette },
    { to: "/stock-movements", labelKey: "nav.stockMovements", icon: History },
    { to: "/media", labelKey: "nav.media", icon: Images },
  ] },
  { id: "marketing", titleKey: "nav.group.marketing", items: [
    { to: "/coupons", labelKey: "nav.coupons", icon: Ticket },
    { to: "/promotions", labelKey: "nav.promotions", icon: BadgePercent },
    { to: "/campaigns", labelKey: "nav.campaigns", icon: Megaphone },
    { to: "/emails", labelKey: "nav.emails", icon: Mail },
    { to: "/sms", labelKey: "nav.sms", icon: MessageSquare },
  ] },
  { id: "store", titleKey: "nav.group.store", items: [
    { to: "/storefront", labelKey: "nav.storefront", icon: LayoutTemplate },
    { to: "/xml-feeds", labelKey: "nav.xmlFeeds", icon: FileCode2 },
  ] },
  { id: "channels", titleKey: "nav.group.channels", items: [
    { to: "/trendyol", labelKey: "nav.trendyol", icon: ShoppingBag },
    { to: "/geliver", labelKey: "nav.geliver", icon: Truck },
    { to: "/efaturam", labelKey: "nav.efaturam", icon: Receipt },
    { to: "/integrations", labelKey: "nav.integrations", icon: Plug, badge: "integrations" },
    { to: "/integration-events", labelKey: "nav.integrationEvents", icon: Zap },
    { to: "/mock-inbox", labelKey: "nav.mockInbox", icon: Inbox, mockOnly: true },
  ] },
  { id: "reports", titleKey: "nav.group.reports", items: [
    { to: "/profit", labelKey: "nav.profit", icon: Calculator },
    { to: "/audit", labelKey: "nav.audit", icon: BarChart3 },
  ] },
  { id: "administration", titleKey: "nav.group.administration", items: [
    { to: "/settings", labelKey: "nav.settings", icon: Settings },
    { to: "/security", labelKey: "nav.security", icon: ShieldCheck },
    { to: "/data", labelKey: "nav.data", icon: Database },
    { to: "/help", labelKey: "nav.help", icon: BookOpen },
  ] },
];
const TITLE_KEYS: Record<string, MessageKey> = Object.fromEntries(NAV_GROUPS.flatMap((g) => g.items.map((i) => [i.to.slice(1), i.labelKey])));

/** Persistent (non-dismissible) banner for owner/admin accounts that have not enrolled TOTP yet. */
/** List pages that benefit from the full screen width (many columns). */
const WIDE_ROUTES = new Set(["/", "/orders", "/products", "/order-board", "/profit"]);

export function MfaBanner() {
  const admin = useAdmin();
  const { t } = useT();
  if (!admin?.mfaEnrollmentRequired) return null;
  return (
    <div role="alert" className="border-b border-warn-line bg-warn-soft px-4 py-2 text-sm text-warn">
      {t("shell.mfa.required")} <NavLink to="/security" className="font-semibold underline">{t("shell.mfa.link")}</NavLink>
    </div>
  );
}

function Crumbs() {
  const { t, td } = useT();
  const { pathname } = useLocation();
  const parts = pathname.split("/").filter(Boolean);
  if (!parts.length) return <span className="text-sm font-medium">{t("nav.dashboard")}</span>;
  return (
    <nav aria-label={t("shell.breadcrumb")} className="flex min-w-0 items-center gap-1.5 text-sm">
      <Link to="/" className="text-muted transition hover:text-ink">{t("nav.crumb.home")}</Link>
      {parts.map((p, i) => {
        const label = TITLE_KEYS[p] ? t(TITLE_KEYS[p]!) : td(`nav.crumb.${p}`) !== `nav.crumb.${p}` ? td(`nav.crumb.${p}`) : p.length > 14 ? td("nav.crumb.details") : p.replace(/[-_]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
        const last = i === parts.length - 1;
        return (
          <span key={i} className="flex min-w-0 items-center gap-1.5">
            <ChevronRight size={14} className="shrink-0 text-muted" aria-hidden />
            {last ? <span aria-current="page" className="truncate font-medium">{label}</span> : <Link to={"/" + parts.slice(0, i + 1).join("/")} className="text-muted transition hover:text-ink">{label}</Link>}
          </span>
        );
      })}
    </nav>
  );
}

function UserMenu({ onLogout }: { onLogout: () => void }) {
  const admin = useAdmin();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", click); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", click); document.removeEventListener("keydown", key); };
  }, [open]);
  const initial = (admin?.name || admin?.email || "?").charAt(0).toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={t("shell.user.menu")}
        className="flex items-center gap-2 rounded-lg p-1 pr-2 transition hover:bg-hover">
        <span className="grid size-8 place-items-center rounded-full bg-brand-600 text-sm font-semibold text-white">{initial}</span>
        <span className="hidden text-left leading-tight sm:block"><span className="block max-w-36 truncate text-[13px] font-medium">{admin?.name || admin?.email}</span><span className="block text-[11px] text-muted">{admin?.role ? enumLabel("role", admin.role) : ""}</span></span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-2 w-60 overflow-hidden rounded-xl border border-line bg-raised shadow-lift">
          <div className="border-b border-line px-4 py-3"><p className="truncate text-sm font-medium">{admin?.name}</p><p className="truncate text-xs text-muted">{admin?.email}</p></div>
          <Link role="menuitem" to="/security" onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-4 py-2.5 text-sm transition hover:bg-hover"><ShieldCheck size={16} className="text-muted" />{t("shell.user.security")}</Link>
          <button role="menuitem" onClick={onLogout} className="flex w-full items-center gap-2.5 border-t border-line px-4 py-2.5 text-left text-sm text-danger transition hover:bg-danger-soft"><LogOut size={16} />{t("shell.user.signOut")}</button>
        </div>
      )}
    </div>
  );
}

const COLLAPSE_KEY = "os_admin_sidebar_collapsed";
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; } };
/** Titled sidebar groups are unfolded by default; this remembers the ones the user folded (per browser). The current page's group is unfolded on navigation. */
const CLOSED_GROUPS_KEY = "os_admin_nav_closed";
const readClosedGroups = (): string[] => { try { const v = JSON.parse(localStorage.getItem(CLOSED_GROUPS_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; } };
const saveClosedGroups = (ids: string[]) => { try { localStorage.setItem(CLOSED_GROUPS_KEY, JSON.stringify(ids)); } catch { /* private mode */ } };
/** Group id of the page at `pathname` (deep pages such as /orders/123 belong to /orders). */
export const groupOf = (pathname: string) => NAV_GROUPS.find((g) => g.items.some((i) => i.to === "/" ? pathname === "/" : pathname === i.to || pathname.startsWith(i.to + "/")))?.id;

export function Layout() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  /** Desktop only: hide the side menu to give the page the full width. Remembered per browser. */
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggleCollapsed = () => setCollapsed((c) => { try { localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1"); } catch { /* private mode */ } return !c; });
  const loc = useLocation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const settings = useSettings();
  const admin = useAdmin();
  const integrations = useIntegrations(admin?.role !== "staff");
  const badges = { integrations: unhealthyCount(integrations.data ?? [], !!settings.data?.system?.mockMode) };

  const [closedGroups, setClosedGroups] = useState<string[]>(readClosedGroups);
  const toggleGroup = (id: string) => setClosedGroups((cur) => { const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]; saveClosedGroups(next); return next; });
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    const g = groupOf(loc.pathname);
    if (g) setClosedGroups((cur) => { if (!cur.includes(g)) return cur; const next = cur.filter((x) => x !== g); saveClosedGroups(next); return next; });
  }, [loc.pathname]);
  useEffect(() => { if (settings.data?.branding) applyBrandTheme(settings.data.branding); }, [settings.data?.branding]);

  const logout = useMutation({
    mutationFn: () => api.post("/api/admin/auth/logout"),
    onSettled: () => { api.setCsrf(null); qc.clear(); nav("/login", { replace: true }); },
  });

  const name = settings.data?.general.storeName ?? "OpenShelf";
  const logoId = settings.data?.branding?.logoMediaId;
  return (
    <div className={cx("min-h-screen lg:grid", collapsed ? "lg:grid-cols-[1fr]" : "lg:grid-cols-[15rem_1fr]")} data-sidebar={collapsed ? "collapsed" : "expanded"}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">{t("shell.skip")}</a>
      <aside data-app-chrome className={cx("fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-line bg-surface transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0", open ? "translate-x-0 shadow-lift" : "-translate-x-full", collapsed && "lg:hidden")}
        aria-label={t("shell.nav.primary")}>
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            {logoId ? <img src={mediaUrl(logoId)} alt="" className="size-8 shrink-0 rounded-lg bg-canvas object-contain" /> : <img src={`${import.meta.env.BASE_URL}openshelf-mark.png`} alt="" className="size-8 shrink-0 object-contain" />}
            <span className="min-w-0 leading-tight"><span className="block truncate font-display text-[15px] font-semibold">{name}</span><span className="block text-[11px] text-muted">{t("shell.caption")}</span></span>
          </Link>
          <button className="grid size-8 place-items-center rounded-lg text-muted hover:bg-hover lg:hidden" aria-label={t("shell.nav.close")} onClick={() => setOpen(false)}><X size={18} /></button>
          <button className="hidden size-8 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-hover hover:text-ink lg:grid" aria-label={t("shell.nav.collapse")} title={t("shell.nav.collapse")} onClick={toggleCollapsed}><PanelLeftClose size={18} /></button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((g) => {
            const items = g.items.filter((n) => !n.mockOnly || settings.data?.system?.mockMode);
            if (items.length === 0) return null;
            const unfolded = !g.titleKey || !closedGroups.includes(g.id);
            const alert = !unfolded && items.some((n) => n.badge === "integrations" && badges.integrations > 0);
            const listId = `nav-group-${g.id}`;
            return (
              <div key={g.id} data-nav-group={g.id} data-open={unfolded ? "true" : "false"} className={g.titleKey ? "" : "pb-2"}>
                {g.titleKey && (
                  <button type="button" onClick={() => toggleGroup(g.id)} aria-expanded={unfolded} aria-controls={listId}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted transition hover:bg-hover hover:text-ink">
                    <ChevronRight size={14} aria-hidden className={cx("shrink-0 transition-transform", unfolded && "rotate-90")} />
                    <span className="min-w-0 flex-1 truncate">{t(g.titleKey)}</span>
                    {alert && <span aria-hidden className="size-1.5 rounded-full bg-data-bad" />}
                  </button>
                )}
                {unfolded && <div id={listId} className={cx("space-y-0.5", g.titleKey && "pb-2")}>
                  {items.map((n) => (
                    <NavLink key={n.to} to={n.to} end={n.to === "/"}
                      className={({ isActive }) => cx("group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
                        isActive ? "bg-brand-50 text-brand-700 dark:text-brand-ink" : "text-muted hover:bg-hover hover:text-ink")}>
                      {({ isActive }) => (<>
                        {isActive && <span aria-hidden className="absolute -left-3 top-1.5 h-6 w-1 rounded-r bg-brand-600" />}
                        <n.icon size={17} className={cx("shrink-0 transition-colors", isActive ? "text-brand-ink" : "text-muted group-hover:text-ink")} />{t(n.labelKey)}
                        {n.badge === "integrations" && badges.integrations > 0 && <span data-testid="integrations-alert" className="ml-auto inline-flex items-center gap-1 rounded-full bg-danger-soft px-1.5 py-0.5 text-[11px] font-semibold leading-none text-danger ring-1 ring-inset ring-danger-line"><span aria-hidden className="size-1.5 rounded-full bg-data-bad" />{badges.integrations}<span className="sr-only">{t("shell.integrationsFailing")}</span></span>}
                      </>)}
                    </NavLink>
                  ))}
                </div>}
              </div>
            );
          })}
        </nav>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-[var(--os-scrim)] backdrop-blur-[2px] lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <div className="min-w-0">
        <header data-app-chrome className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-[var(--os-glass)] px-4 backdrop-blur-xl sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button className="grid size-9 place-items-center rounded-lg text-ink transition hover:bg-hover lg:hidden" aria-expanded={open} aria-label={t("shell.nav.toggle")} onClick={() => setOpen((o) => !o)}><Menu size={20} /></button>
            {collapsed && <button className="hidden size-9 shrink-0 place-items-center rounded-lg text-ink transition hover:bg-hover lg:grid" aria-label={t("shell.nav.expand")} title={t("shell.nav.expand")} onClick={toggleCollapsed}><PanelLeftOpen size={20} /></button>}
            <Crumbs />
          </div>
          <div className="flex items-center gap-1">
            <CommandPalette />
            <LocaleSwitch className="mr-1 hidden sm:inline-flex" />
            <ThemeMenu />
            <UserMenu onLogout={() => logout.mutate()} />
          </div>
        </header>
        <MockBanner />
        <MfaBanner />
        <main id="main" tabIndex={-1} className={`page-in mx-auto p-4 outline-none sm:p-6 lg:p-8 ${WIDE_ROUTES.has(loc.pathname) ? (collapsed ? "max-w-none" : "max-w-[110rem]") : collapsed ? "max-w-[90rem]" : "max-w-6xl"}`} key={loc.pathname.split("/")[1] ?? ""}><Outlet /></main>
      </div>
    </div>
  );
}
