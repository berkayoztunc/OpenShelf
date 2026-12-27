import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth } from "./lib/auth";
import { Layout } from "./components/Layout";
import { Loading } from "./components/ui";
import { LoginPage } from "./pages/Login";
import { SetupPage } from "./pages/Setup";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Products = lazy(() => import("./pages/Products"));
const ProductEdit = lazy(() => import("./pages/ProductEdit"));
const Categories = lazy(() => import("./pages/Categories"));
const Orders = lazy(() => import("./pages/Orders"));
const OrderDetail = lazy(() => import("./pages/OrderDetail"));
const Customers = lazy(() => import("./pages/Customers"));
const Invoices = lazy(() => import("./pages/Invoices"));
const InvoiceEditor = lazy(() => import("./pages/InvoiceEditor"));
const Shipments = lazy(() => import("./pages/Shipments"));
const ShipmentNew = lazy(() => import("./pages/ShipmentNew"));
const Emails = lazy(() => import("./pages/Emails"));
const EmailCompose = lazy(() => import("./pages/EmailCompose"));
const PrintPage = lazy(() => import("./pages/print/PrintPage"));
const OauthConsent = lazy(() => import("./pages/OauthConsent"));
const Coupons = lazy(() => import("./pages/Coupons"));
const ProductGroups = lazy(() => import("./pages/ProductGroups"));
const Promotions = lazy(() => import("./pages/Promotions"));
const Settings = lazy(() => import("./pages/settings/Settings"));
const Media = lazy(() => import("./pages/Media"));
const Storefront = lazy(() => import("./pages/storefront/Storefront"));
const Integrations = lazy(() => import("./pages/Integrations"));
const IntegrationEvents = lazy(() => import("./pages/IntegrationEvents"));
const MockInbox = lazy(() => import("./pages/MockInbox"));
const Security = lazy(() => import("./pages/Security"));
const Audit = lazy(() => import("./pages/Audit"));
const StockMovements = lazy(() => import("./pages/StockMovements"));
const XmlFeeds = lazy(() => import("./pages/XmlFeeds"));
const XmlFeedEdit = lazy(() => import("./pages/XmlFeedEdit"));
const DataPage = lazy(() => import("./pages/Data"));
const Help = lazy(() => import("./pages/Help"));
const Trendyol = lazy(() => import("./pages/trendyol/Trendyol"));
const Geliver = lazy(() => import("./pages/Geliver"));
const Efaturam = lazy(() => import("./pages/Efaturam"));
const Sms = lazy(() => import("./pages/Sms"));
const OrderBoard = lazy(() => import("./pages/OrderBoard"));
const Profit = lazy(() => import("./pages/Profit"));
const CampaignList = lazy(() => import("./pages/Campaigns").then((m) => ({ default: m.CampaignList })));
const CampaignEditor = lazy(() => import("./pages/Campaigns").then((m) => ({ default: m.CampaignEditor })));

export function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="print/:kind" element={<RequireAuth><PrintPage /></RequireAuth>} />
        <Route path="oauth/authorize" element={<RequireAuth><OauthConsent /></RequireAuth>} />
        <Route element={<RequireAuth><Layout /></RequireAuth>}>
          <Route index element={<Dashboard />} />
          <Route path="products" element={<Products />} />
          <Route path="products/new" element={<ProductEdit />} />
          <Route path="products/:id" element={<ProductEdit />} />
          <Route path="categories" element={<Categories />} />
          <Route path="media" element={<Media />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:id" element={<OrderDetail />} />
          <Route path="order-board" element={<OrderBoard />} />
          <Route path="profit" element={<Profit />} />
          <Route path="invoices" element={<Invoices />} />
          <Route path="invoices/new" element={<InvoiceEditor />} />
          <Route path="invoices/:id" element={<InvoiceEditor />} />
          <Route path="shipments" element={<Shipments />} />
          <Route path="shipments/new" element={<ShipmentNew />} />
          <Route path="emails" element={<Emails />} />
          <Route path="emails/compose" element={<EmailCompose />} />
          <Route path="customers" element={<Customers />} />
          <Route path="coupons" element={<Coupons />} />
          <Route path="product-groups" element={<ProductGroups />} />
          <Route path="promotions" element={<Promotions />} />
          <Route path="settings" element={<Navigate to="/settings/general" replace />} />
          <Route path="settings/integrations" element={<Navigate to="/integrations" replace />} />
          <Route path="settings/menu" element={<Navigate to="/storefront/menu" replace />} />
          <Route path="settings/merchandising" element={<Navigate to="/storefront/order" replace />} />
          <Route path="storefront" element={<Navigate to="/storefront/home" replace />} />
          <Route path="storefront/:tab" element={<Storefront />} />
          <Route path="settings/:tab" element={<Settings />} />
          <Route path="integrations" element={<Integrations />} />
          <Route path="integration-events" element={<IntegrationEvents />} />
          <Route path="mock-inbox" element={<MockInbox />} />
          <Route path="security" element={<Security />} />
          <Route path="audit" element={<Audit />} />
          <Route path="stock-movements" element={<StockMovements />} />
          <Route path="xml-feeds" element={<XmlFeeds />} />
          <Route path="xml-feeds/new" element={<XmlFeedEdit />} />
          <Route path="xml-feeds/:id" element={<XmlFeedEdit />} />
          <Route path="data" element={<DataPage />} />
          <Route path="trendyol/*" element={<Trendyol />} />
          <Route path="geliver" element={<Geliver />} />
          <Route path="efaturam" element={<Efaturam />} />
          <Route path="campaigns" element={<CampaignList />} />
          <Route path="campaigns/new" element={<CampaignEditor />} />
          <Route path="campaigns/:id" element={<CampaignEditor />} />
          <Route path="sms" element={<Sms />} />
          <Route path="help" element={<Help />} />
          <Route path="help/:section" element={<Help />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
