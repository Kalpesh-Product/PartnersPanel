import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Search, type LucideIcon } from "lucide-react";
import { Skeleton } from "../ui/Skeleton";

export type SupportColumn<Row> = {
  key: string;
  header: string;
  render?: (row: Row, index: number) => ReactNode;
  className?: string;
};

// When the data itself is paged from the server (lazy-loaded one page at a
// time instead of fetching the whole collection), pass this instead of
// relying on the table's own client-side slicing below.
export type ServerPagination = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
};

const PAGE_SIZE_OPTIONS = [8, 15, 25];

const SupportDataTable = <Row,>({
  columns, rows, rowKey, loading = false, emptyText = "No records found.",
  emptyIcon: EmptyIcon, searchValue, onSearchChange, searchPlaceholder = "Search...",
  filters, toolbarActions, actions, compact = false, onRowClick,
  paginate = !compact, pageSize: initialPageSize = 8, serverPagination,
}: {
  columns: SupportColumn<Row>[]; rows: Row[]; rowKey: (row: Row) => string;
  loading?: boolean; emptyText?: string; emptyIcon?: LucideIcon;
  searchValue?: string; onSearchChange?: (value: string) => void; searchPlaceholder?: string;
  filters?: ReactNode; toolbarActions?: ReactNode; actions?: (row: Row, index: number) => ReactNode;
  compact?: boolean; onRowClick?: (row: Row) => void;
  paginate?: boolean; pageSize?: number; serverPagination?: ServerPagination;
}) => {
  const [clientPage, setClientPage] = useState(1);
  const [clientPageSize, setClientPageSize] = useState(initialPageSize);

  // Filtering or changing the page size starts again from the first page. Doing
  // it during render keeps it out of an effect and avoids a frame of stale rows.
  // Server-driven pagination skips this — the caller already owns the page.
  const signature = `${rows.length}:${searchValue ?? ""}:${clientPageSize}`;
  const [lastSignature, setLastSignature] = useState(signature);
  if (!serverPagination && signature !== lastSignature) {
    setLastSignature(signature);
    setClientPage(1);
  }

  const totalRows = serverPagination ? serverPagination.total : rows.length;
  const pageSize = serverPagination ? serverPagination.pageSize : clientPageSize;
  const pageCount = Math.max(1, Math.ceil(totalRows / pageSize));
  const currentPage = serverPagination ? serverPagination.page : Math.min(clientPage, pageCount);
  const visibleRows = serverPagination ? rows : paginate ? rows.slice((currentPage - 1) * pageSize, currentPage * pageSize) : rows;
  const setPage = serverPagination ? serverPagination.onPageChange : setClientPage;
  const setPageSize = serverPagination?.onPageSizeChange ?? setClientPageSize;

  const firstRow = totalRows ? (currentPage - 1) * pageSize + 1 : 0;
  const lastRow = Math.min(currentPage * pageSize, totalRows);
  let firstPage = Math.max(1, currentPage - 2);
  const lastPage = Math.min(pageCount, firstPage + 4);
  firstPage = Math.max(1, lastPage - 4);
  const pageNumbers = Array.from({ length: lastPage - firstPage + 1 }, (_, index) => firstPage + index);

  const pageButtonClass = (active: boolean) =>
    `flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-[11px] font-pmedium transition ${
      active ? "bg-[#2563EB] text-white shadow-sm" : "bg-slate-100 text-slate-500 hover:bg-slate-200/70"
    }`;

  return (
    <div data-tour="data-table" className={`flex flex-col overflow-hidden bg-white/80 backdrop-blur-md ${compact ? "min-h-0" : "min-h-[500px] rounded-2xl border border-slate-100 shadow-sm"}`}>
      {(onSearchChange || filters || toolbarActions) ? (
        <div className="flex flex-col items-stretch gap-3 border-b border-slate-100/60 bg-slate-50/50 p-3 sm:flex-row sm:items-center sm:p-4 lg:p-5">
          {onSearchChange ? (
            <div className="relative min-w-[180px] flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
              <input type="search" value={searchValue || ""} onChange={(event) => onSearchChange(event.target.value)}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-slate-200/60 bg-white py-2.5 pl-9 pr-4 text-[12px] font-pmedium text-[#0F172A] outline-none placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20" />
            </div>
          ) : <div className="flex-1" />}
          <div className="flex min-w-0 items-center justify-end gap-2 overflow-x-auto">
            {filters}{toolbarActions}
          </div>
        </div>
      ) : null}
      <div className="flex-1 overflow-x-auto">
        <table className="w-full min-w-[900px] text-left">
          <thead className="border-b border-slate-100/60 bg-slate-50/50 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
            <tr>
              {columns.map((column) => <th key={column.key} className={`whitespace-nowrap px-5 py-4 ${column.className || ""}`}>{column.header}</th>)}
              {actions ? <th className="sticky right-0 z-20 border-l border-slate-100 bg-slate-50 px-5 py-4 text-center shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.25)]">Action</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100/60">
            {loading ? Array.from({ length: Math.min(pageSize, 8) }).map((_, rowIndex) => (
                <tr key={`skeleton-${rowIndex}`}>
                  {columns.map((column) => (
                    <td key={column.key} className={`px-5 py-4 ${column.className || ""}`}>
                      <Skeleton className="h-4 w-full max-w-[160px]" />
                    </td>
                  ))}
                  {actions ? <td className="px-5 py-4 text-center"><Skeleton className="mx-auto h-7 w-7 rounded-lg" /></td> : null}
                </tr>
              ))
              : visibleRows.length ? visibleRows.map((row, index) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`group transition-colors hover:bg-slate-50/50 ${onRowClick ? "cursor-pointer" : ""}`}
                >
                  {columns.map((column) => <td key={column.key} className={`whitespace-nowrap px-5 py-4 text-[12px] font-pmedium text-slate-600 ${column.className || ""}`}>{column.render ? column.render(row, index) : null}</td>)}
                  {actions ? <td className="sticky right-0 z-10 border-l border-slate-100 bg-white px-5 py-4 text-center shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.25)] group-hover:bg-slate-50" onClick={onRowClick ? (event) => event.stopPropagation() : undefined}><div className="flex items-center justify-center gap-1.5">{actions(row, index)}</div></td> : null}
                </tr>
              )) : <tr><td colSpan={columns.length + (actions ? 1 : 0)} className="px-5 py-20 text-center">
                {EmptyIcon ? <EmptyIcon className="mx-auto mb-3 text-slate-300" size={28} /> : null}
                <p className="text-[12px] font-pmedium text-slate-400">{emptyText}</p>
              </td></tr>}
          </tbody>
        </table>
      </div>

      {paginate && totalRows > 0 ? (
        <div className="flex flex-col gap-3 border-t border-slate-100/70 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[10px] font-pmedium uppercase tracking-[0.08em] text-slate-500">
            Showing {firstRow}–{lastRow} of {totalRows}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={pageSize}
              onChange={(event) => setPageSize(Number(event.target.value))}
              disabled={Boolean(serverPagination && !serverPagination.onPageSizeChange)}
              aria-label="Rows per page"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-pmedium text-slate-600 outline-none focus:border-[#2563EB] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>{size} / page</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setPage(Math.max(1, currentPage - 1))}
              disabled={currentPage === 1}
              aria-label="Previous page"
              className={`${pageButtonClass(false)} disabled:cursor-not-allowed disabled:opacity-40`}
            >
              <ChevronLeft size={14} />
            </button>
            {pageNumbers.map((pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                onClick={() => setPage(pageNumber)}
                aria-label={`Page ${pageNumber}`}
                aria-current={pageNumber === currentPage ? "page" : undefined}
                className={pageButtonClass(pageNumber === currentPage)}
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPage(Math.min(pageCount, currentPage + 1))}
              disabled={currentPage === pageCount}
              aria-label="Next page"
              className={`${pageButtonClass(false)} disabled:cursor-not-allowed disabled:opacity-40`}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default SupportDataTable;
