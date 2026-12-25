"use client";

import { useMemo, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { PromptDialog } from "@/components/ui/PromptDialog";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { ResourceFormModal } from "@/components/data/ResourceFormModal";
import { useResourceActions } from "@/components/data/useResourceActions";
import { useResourceList } from "@/components/data/useResourceList";
import { ResourceActions } from "@/components/data/resource/ResourceActions";
import { ResourceCards } from "@/components/data/resource/ResourceCards";
import { ResourceDetailPanel } from "@/components/data/resource/ResourceDetailPanel";
import { ResourcePagination } from "@/components/data/resource/ResourcePagination";
import { ResourceTable } from "@/components/data/resource/ResourceTable";
import { ResourceToolbar } from "@/components/data/resource/ResourceToolbar";
import type {
  Column,
  CreateConfig,
  EditConfig,
  FilterConfig,
  FilterOption,
  MutateConfig,
  MutationToastConfig,
  RowAction
} from "@/components/data/resource/types";
import { recordKey } from "@/lib/api/record-key";
import { useDictionary, useLocale } from "@/lib/i18n/useDictionary";
import type { AnyRecord } from "@/types/api";

export type {
  Column,
  CreateConfig,
  EditConfig,
  FilterConfig,
  FilterOption,
  MutateConfig,
  MutationToastConfig,
  RowAction
};

/**
 * Endpoint-driven list page: search/filter/sort/paginate, a record detail
 * modal with row actions, and create/edit/delete forms.
 *
 * This module is composition only. List state lives in `useResourceList`,
 * mutation/dialog state in `useResourceActions`, pure formatting and payload
 * rules in `lib/ui/format-value.ts` and `lib/ui/resource-actions.ts`, and the
 * markup in `components/data/resource/*`.
 */
export function ResourcePage({
  title,
  description,
  endpoint,
  columns,
  filters = [],
  rowActions = [],
  createConfig,
  editConfig,
  allowDelete,
  deleteConfirm,
  hydrateDetail = false,
  detailOmitKeys = [],
  renderDetailExtra,
  defaultOrdering = "-created_at",
  pageSize = 20,
  mutationToasts,
  emptyState,
  /** Opt-in: render card/list at ≤768px using columns marked with `mobile`. */
  mobileCards = false,
  orderingOptions,
  hideDefaultDetail = false,
  detailTitle,
  createLabel
}: {
  title: string;
  description: string;
  endpoint: string;
  columns: Column[];
  filters?: FilterConfig[];
  rowActions?: RowAction[];
  createConfig?: MutateConfig;
  editConfig?: MutateConfig;
  allowDelete?: boolean | ((row: AnyRecord) => boolean);
  deleteConfirm?: string;
  /** When opening details, fetch GET {endpoint}{id}/ for full record. */
  hydrateDetail?: boolean;
  detailOmitKeys?: string[];
  renderDetailExtra?: (
    row: AnyRecord,
    helpers: { refreshDetail: () => Promise<void>; detailLoading: boolean }
  ) => ReactNode;
  defaultOrdering?: string;
  pageSize?: number;
  /** When set, create/update/delete show toast feedback instead of inline API errors. */
  mutationToasts?: MutationToastConfig;
  /**
   * What an empty list means *here*. "No data" is true of every resource
   * and useful for none: a manager with no classes yet and a filter that
   * matched nothing need different sentences and different next steps.
   */
  emptyState?: { title: string; description: string };
  mobileCards?: boolean;
  /** Override the default created_at/id ordering menu when the resource uses other fields. */
  orderingOptions?: FilterOption[];
  /** Skip the raw field dump when the page supplies a custom detail layout. */
  hideDefaultDetail?: boolean;
  detailTitle?: (row: AnyRecord) => string;
  /** Header create button. Defaults to the generic "Create" label. */
  createLabel?: string;
}) {
  const dictionary = useDictionary();
  const locale = useLocale();
  const list = useResourceList({ endpoint, pageSize, defaultOrdering, orderingOptions, dictionary });
  const actions = useResourceActions({
    endpoint,
    rowActions,
    createConfig,
    editConfig,
    allowDelete,
    hydrateDetail,
    mutationToasts,
    reload: list.reload
  });

  const mobileTitleColumn = useMemo(
    () => (mobileCards ? columns.find((column) => column.mobile === "title") : undefined),
    [columns, mobileCards]
  );
  const mobileFields = useMemo(
    () => (mobileCards ? columns.filter((column) => column.mobile === true) : []),
    [columns, mobileCards]
  );
  const showMobileCards = Boolean(mobileCards && (mobileTitleColumn || mobileFields.length));
  const selected = actions.selected;

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            {createConfig ? (
              <Button onClick={actions.openCreate}>{createLabel ?? dictionary.createRecord}</Button>
            ) : null}
            <Button variant="secondary" onClick={list.reload}>
              <Icon name="refresh" />
              {dictionary.refresh}
            </Button>
          </>
        }
      />
      <Card className={showMobileCards ? "resource-panel resource-panel--cards" : "resource-panel"}>
        {actions.actionError ? (
          <div className="inline-error" role="alert">
            {actions.actionError}
          </div>
        ) : null}
        <ResourceToolbar
          dictionary={dictionary}
          searchInput={list.searchInput}
          onSearchInputChange={list.setSearchInput}
          onSearchSubmit={list.submitSearch}
          filters={filters}
          filterValues={list.filterValues}
          onFilterChange={list.changeFilter}
          ordering={list.ordering}
          orderingOptions={list.sortOptions}
          onOrderingChange={list.changeOrdering}
        />
        {list.loading ? (
          // Shaped like the table it replaces: no jump when the rows land,
          // and the reader already knows where to look.
          <TableSkeleton columns={columns.length + 1} rows={Math.min(pageSize, 6)} label={dictionary.loading} />
        ) : list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.data.results.length === 0 ? (
          <EmptyState
            title={list.filtered ? dictionary.emptyTitle : emptyState?.title}
            description={list.filtered ? dictionary.emptyDescription : emptyState?.description}
            // The create action is offered only when the list is genuinely
            // empty. Under an active filter the fix is to clear the filter,
            // not to add a record the operator may already have.
            action={
              !list.filtered && createConfig
                ? { label: createConfig.title, onClick: actions.openCreate }
                : undefined
            }
          />
        ) : (
          <>
            <ResourceTable
              columns={columns}
              rows={list.data.results}
              dictionary={dictionary}
              locale={locale}
              onOpenDetail={actions.openDetail}
            />
            {showMobileCards ? (
              <ResourceCards
                titleColumn={mobileTitleColumn}
                fields={mobileFields}
                rows={list.data.results}
                dictionary={dictionary}
                locale={locale}
                onOpenDetail={actions.openDetail}
              />
            ) : null}
          </>
        )}
        <ResourcePagination
          count={list.data.count}
          page={list.page}
          pages={list.pages}
          dictionary={dictionary}
          locale={locale}
          onPrevious={list.previousPage}
          onNext={list.nextPage}
        />
      </Card>

      <ResourceDetailPanel
        selected={selected}
        title={selected && detailTitle ? detailTitle(selected) : dictionary.recordDetails}
        detailLoading={actions.detailLoading}
        omitKeys={detailOmitKeys}
        hideDefaultDetail={hideDefaultDetail}
        dictionary={dictionary}
        locale={locale}
        onClose={actions.closeDetail}
        renderExtra={(row) =>
          renderDetailExtra?.(row, {
            refreshDetail: () => actions.refreshDetail(row),
            detailLoading: actions.detailLoading
          })
        }
        renderActions={(row) => (
          <ResourceActions
            row={row}
            actions={actions.visibleActions}
            canEdit={actions.canEdit}
            canDelete={actions.canDelete}
            busyKey={actions.actionBusy}
            dictionary={dictionary}
            onEdit={actions.openEdit}
            onDelete={actions.requestDelete}
            onAction={actions.requestAction}
          />
        )}
      />

      {createConfig ? (
        <ResourceFormModal
          open={actions.createOpen}
          title={createConfig.title}
          fields={createConfig.fields}
          submitLabel={dictionary.createRecord}
          busy={actions.formBusy}
          error={actions.formError}
          onClose={actions.closeCreate}
          onSubmit={actions.submitCreate}
        />
      ) : null}

      {editConfig && selected ? (
        <ResourceFormModal
          open={actions.editOpen}
          title={editConfig.title}
          fields={editConfig.fields}
          initialValues={actions.editInitialValues}
          recordKey={selected ? recordKey(selected) : undefined}
          submitLabel={dictionary.saveChanges}
          busy={actions.formBusy}
          error={actions.formError}
          onClose={actions.closeEdit}
          onSubmit={actions.submitEdit}
        />
      ) : null}

      {actions.compose?.action.compose ? (
        <ResourceFormModal
          open
          title={actions.compose.action.compose.title}
          fields={[
            {
              key: "message",
              label: actions.compose.action.compose.label,
              type: "textarea",
              required: true,
              placeholder: actions.compose.action.compose.placeholder
            }
          ]}
          submitLabel={dictionary.sendReply}
          busy={actions.formBusy}
          error={actions.formError}
          onClose={actions.closeCompose}
          onSubmit={actions.submitCompose}
        />
      ) : null}

      {actions.formAction?.action.form ? (
        <ResourceFormModal
          open
          title={actions.formAction.action.form.title}
          fields={actions.formAction.action.form.fields}
          submitLabel={actions.formAction.action.form.submitLabel ?? actions.formAction.action.label}
          busy={actions.formBusy}
          error={actions.formError}
          onClose={actions.closeFormAction}
          onSubmit={actions.submitFormAction}
        />
      ) : null}

      {actions.confirmAction?.action.confirm ? (
        <ConfirmDialog
          open
          message={actions.confirmAction.action.confirm}
          confirmLabel={dictionary.confirm}
          tone={actions.confirmAction.action.variant === "danger" ? "danger" : "primary"}
          onConfirm={actions.acceptActionConfirm}
          onCancel={actions.cancelActionConfirm}
        />
      ) : null}

      {actions.promptAction?.action.ask ? (
        <PromptDialog
          open
          message={actions.promptAction.action.ask.message}
          defaultValue={actions.promptAction.action.ask.defaultValue}
          error={actions.promptError}
          onSubmit={actions.submitActionPrompt}
          onCancel={actions.cancelActionPrompt}
        />
      ) : null}

      {actions.deleteOpen ? (
        <ConfirmDialog
          open
          message={deleteConfirm ?? dictionary.deleteConfirm}
          confirmLabel={dictionary.deleteRecord}
          tone="danger"
          busy={actions.actionBusy === "delete"}
          onConfirm={() => void actions.confirmDelete()}
          onCancel={actions.cancelDelete}
        />
      ) : null}
    </>
  );
}
