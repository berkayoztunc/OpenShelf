export { factory, manifest, TrendyolProvider, TrendyolError, trendyolConfigSchema, mapPackage, mapContent, flattenCategoryTree } from "./adapter";
export { mapTrendyolStatus, TRENDYOL_PACKAGE_STATUSES, isImportableStatus } from "./status";
export {
  buildRequest, execute, mapError, runCall, ConsoleError, opAvailableOn, userAgentFor, basicAuth, MAX_BODY_BYTES, MAX_RESPONSE_BYTES, CALL_TIMEOUT_MS,
  type ConsoleCreds, type BuiltRequest, type ExecResponse, type FetchLike, type RunDeps, type ConsoleErrorCode,
} from "./console";
export { hostFor, RATE_LIMIT as TRENDYOL_RATE_LIMIT, MAX_INVENTORY_BATCH, MAX_QUANTITY } from "./endpoints";
export { computeStockDrift, type DriftInput, type DriftItem } from "./drift";
export { stockDriftReport, importTrendyolOrder, upsertTrendyolShipment, ORDERS_CURSOR_KEY, applyTrendyolProducts, loadImportStatus, PRODUCTS_STATUS_KEY, loadMissingReport, MISSING_KEY, enqueueImport, importRunning, type MissingProduct, type MissingReport, slugify, applyFollowedProducts, hasFollowedProducts, verifyListings, NOT_LISTED, PENDING_APPROVAL, type VerifyTotals, type PullTotals, type ImportStatus, type ImportTotals, type SuspectLink, type JobHandler } from "./handlers";

import { stockCheckJob } from "./stockCheck";
export { compareStock, loadStockCheck, STOCK_CHECK_KEY, type StockCheck, type StockCheckItem } from "./stockCheck";
import { importProducts, pullProducts, reconcileOrders, stockPush, verifyListingsJob, type JobHandler } from "./handlers";
export const jobHandlers: Record<string, JobHandler> = {
  "trendyol.stock_push": stockPush,
  "trendyol.reconcile_orders": reconcileOrders,
  "trendyol.import_products": importProducts,
  "trendyol.pull_products": pullProducts,
  "trendyol.verify_listings": verifyListingsJob,
  "trendyol.stock_check": stockCheckJob,
};
export { TRENDYOL_OPERATIONS, TRENDYOL_MOCKS, getOperation, loadProducts, saveProducts, loadList, saveList, pageOf, seedProducts, type MockProduct } from "./catalog";
export { htmlToText, decodeEntities, looksLikeHtml } from "./html";
