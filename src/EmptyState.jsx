/** Guided empty panel — one primary CTA, optional secondary and extra jumps. */
export default function EmptyState({
  title,
  body,
  actionHref,
  actionLabel,
  secondaryHref,
  secondaryLabel,
  extraHref,
  extraLabel,
}) {
  return (
    <div className="empty-state" role="status">
      <p className="empty-state-title">{title}</p>
      {body ? <p className="empty-state-body">{body}</p> : null}
      {(actionHref && actionLabel) || (secondaryHref && secondaryLabel) ? (
        <div className="empty-state-actions">
          {actionHref && actionLabel ? (
            <a className="button" href={actionHref}>{actionLabel}</a>
          ) : null}
          {secondaryHref && secondaryLabel ? (
            <a className="button ghost" href={secondaryHref}>{secondaryLabel}</a>
          ) : null}
          {extraHref && extraLabel ? (
            <a className="button ghost" href={extraHref}>{extraLabel}</a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
